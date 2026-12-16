import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import cors from "cors";
import dotenv from "dotenv";
import express from "express";
import { Keypair, Networks } from "@stellar/stellar-sdk";
import {
  ApogeeNetworkConfig,
  MppPaymentCredential,
  PaymentProtocol,
  X402ChallengeBody,
  X402PaymentProof,
  apogeeFetch,
  approveMerchantOnChain,
  buildMppAuthenticateHeader,
  createAgentOrbit,
  decodeBase64UrlJson,
  decodeX402Header,
  encodeBase64UrlJson,
  encodeX402Header,
  getOrbitStatus,
  getTokenBalance,
  provisionEphemeralJudgeVault,
  removeMerchantOnChain,
  setLimitsOnChain,
  setOrbitFrozenOnChain,
} from "@apogee/sdk";
import { verifyAndSettleX402 } from "./settler.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../../../.env") });

const PORT = Number(process.env.PORT || process.env.DEMO_SERVER_PORT || 4020);
const RPC_URL = process.env.STELLAR_RPC_URL || "https://soroban-testnet.stellar.org";
const NETWORK_PASSPHRASE = process.env.STELLAR_NETWORK_PASSPHRASE || Networks.TESTNET;

const POLICY_CONTRACT_ID = process.env.APOGEE_POLICY_CONTRACT_ID || "";
const ACCOUNT_WASM_HASH = process.env.APOGEE_ACCOUNT_WASM_HASH || "";
const VERIFIER_CONTRACT_ID = process.env.APOGEE_ED25519_VERIFIER_CONTRACT_ID || "";
const DEMO_USDC_CONTRACT_ID = process.env.APOGEE_DEMO_USDC_CONTRACT_ID || "";
let activeVaultId = process.env.APOGEE_DEFAULT_VAULT_CONTRACT_ID || "";
const MERCHANT_APPROVED =
  process.env.APOGEE_MERCHANT_APPROVED_ADDRESS ||
  "GDTOVNCG6CBLWLGZNOD6EIU3OHLM6NI76LCVNJ3VOPYCO5S25BJBP4ZD";
const MERCHANT_BLOCKED =
  process.env.APOGEE_MERCHANT_BLOCKED_ADDRESS ||
  "GBJ65D5EWZNDNYEDZDB6PZVGD4RZY4TKW27WOVYOT2KOAGGNC7WBXYQ2";

const OZ_CHANNELS_API_KEY = process.env.OZ_CHANNELS_API_KEY || "";
const OZ_CHANNELS_BASE_URL =
  process.env.OZ_CHANNELS_BASE_URL || "https://channels.openzeppelin.com/testnet";

const networkConfig: ApogeeNetworkConfig = {
  rpcUrl: RPC_URL,
  networkPassphrase: NETWORK_PASSPHRASE,
  policyContractId: POLICY_CONTRACT_ID,
  verifierContractId: VERIFIER_CONTRACT_ID,
  demoUsdcContractId: DEMO_USDC_CONTRACT_ID,
  accountWasmHash: ACCOUNT_WASM_HASH,
};

function loadOwnerKeypair(): Keypair | undefined {
  if (process.env.APOGEE_DISABLE_LOCAL_STELLAR_KEYS === "1") {
    return undefined;
  }
  if (process.env.APOGEE_OWNER_SECRET) {
    return Keypair.fromSecret(process.env.APOGEE_OWNER_SECRET);
  }
  try {
    const secret = execFileSync("stellar", ["keys", "show", "owner"], {
      encoding: "utf8",
    }).trim();
    return Keypair.fromSecret(secret);
  } catch {
    return undefined;
  }
}

let ownerKeypair = loadOwnerKeypair();

async function ensureOwnerAndVault(): Promise<{ owner: Keypair; vaultId: string }> {
  if (ownerKeypair && activeVaultId) {
    return { owner: ownerKeypair, vaultId: activeVaultId };
  }
  console.log("ℹ️  No local owner key detected - provisioning ephemeral Friendbot Judge Vault on Stellar Testnet...");
  const provisioned = await provisionEphemeralJudgeVault({ config: networkConfig });
  ownerKeypair = provisioned.ownerKeypair;
  activeVaultId = provisioned.smartAccountId;
  console.log(`✅ Provisioned ephemeral Judge Vault: ${activeVaultId} (funded with 25.00 aUSDC)`);
  return { owner: ownerKeypair, vaultId: activeVaultId };
}

export interface TelemetryEvent {
  id: string;
  timestamp: string;
  protocol: PaymentProtocol;
  endpoint: string;
  merchantName: string;
  merchantAddress: string;
  smartAccount: string;
  contextRuleId: number;
  amount: string;
  status: "settled" | "blocked";
  txHash?: string;
  explorerUrl?: string;
  settlementMode?: string;
  policyErrorCode?: number;
  policyErrorName?: string;
  message: string;
}

interface SandboxOrbit {
  name: string;
  smartAccountId: string;
  contextRuleId: number;
  agentPublicKey: string;
  agentSecretKey: string;
  createdAt: string;
}

const telemetryLog: TelemetryEvent[] = [];
const sandboxOrbits: SandboxOrbit[] = [];
let selectedRuleId: number | null = null;

function getSelectedSandbox(requestedRuleId?: number): SandboxOrbit | null {
  if (requestedRuleId !== undefined) {
    const found = sandboxOrbits.find((o) => o.contextRuleId === requestedRuleId);
    if (found) return found;
  }
  if (selectedRuleId !== null) {
    const found = sandboxOrbits.find((o) => o.contextRuleId === selectedRuleId);
    if (found) return found;
  }
  return sandboxOrbits[0] ?? null;
}

function recordTelemetry(ev: Omit<TelemetryEvent, "id" | "timestamp">) {
  telemetryLog.unshift({
    ...ev,
    id: `evt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    timestamp: new Date().toISOString(),
  });
  if (telemetryLog.length > 100) telemetryLog.pop();
}

const app = express();
app.use(cors());
app.use(express.json());

/**
 * Reusable x402 v2 payment gate middleware powered by Apogee + OpenZeppelin Channels.
 */
function x402Gate(opts: {
  merchantName: string;
  payTo: string;
  amount: string;
  description: string;
}) {
  return async (
    req: express.Request,
    res: express.Response,
    next: express.NextFunction,
  ) => {
    const sigHeader = req.header("payment-signature");

    if (!sigHeader) {
      const challenge: X402ChallengeBody = {
        x402Version: 2,
        accepts: [
          {
            scheme: "exact",
            network: "stellar:testnet",
            asset: DEMO_USDC_CONTRACT_ID,
            amount: opts.amount,
            payTo: opts.payTo,
            resource: `${req.protocol}://${req.get("host")}${req.originalUrl}`,
            description: opts.description,
            maxTimeoutSeconds: 60,
          },
        ],
      };
      res.setHeader("PAYMENT-REQUIRED", encodeX402Header(challenge));
      res.status(402).json(challenge);
      return;
    }

    let proof: X402PaymentProof;
    try {
      proof = decodeX402Header<X402PaymentProof>(sigHeader);
    } catch {
      res.status(400).json({ error: "Malformed PAYMENT-SIGNATURE header" });
      return;
    }

    const result = await verifyAndSettleX402(
      proof,
      { asset: DEMO_USDC_CONTRACT_ID, payTo: opts.payTo, amount: opts.amount },
      {
        rpcUrl: RPC_URL,
        networkPassphrase: NETWORK_PASSPHRASE,
        policyContractId: POLICY_CONTRACT_ID,
        verifierContractId: VERIFIER_CONTRACT_ID,
        demoUsdcContractId: DEMO_USDC_CONTRACT_ID,
        ozChannelsApiKey: OZ_CHANNELS_API_KEY,
        ozChannelsBaseUrl: OZ_CHANNELS_BASE_URL,
        fallbackSponsorKeypair: ownerKeypair,
      },
    );

    if (!result.ok) {
      recordTelemetry({
        protocol: "x402",
        endpoint: req.path,
        merchantName: opts.merchantName,
        merchantAddress: opts.payTo,
        smartAccount: proof.payload.smartAccount,
        contextRuleId: proof.payload.contextRuleId,
        amount: opts.amount,
        status: "blocked",
        policyErrorCode: result.policyError?.code,
        policyErrorName: result.policyError?.name,
        message: result.error || "Payment rejected by on-chain ApogeePolicy",
      });

      res.status(402).json({
        error: result.error,
        policyError: result.policyError ?? null,
        merchantAddress: opts.payTo,
        merchantName: opts.merchantName,
      });
      return;
    }

    const txHash = result.txHash!;
    const explorerUrl = `https://stellar.expert/explorer/testnet/tx/${txHash}`;

    recordTelemetry({
      protocol: "x402",
      endpoint: req.path,
      merchantName: opts.merchantName,
      merchantAddress: opts.payTo,
      smartAccount: proof.payload.smartAccount,
      contextRuleId: proof.payload.contextRuleId,
      amount: opts.amount,
      status: "settled",
      txHash,
      explorerUrl,
      settlementMode: result.settlementMode,
      message: `Settled via ${result.settlementMode}`,
    });

    res.setHeader(
      "PAYMENT-RESPONSE",
      encodeX402Header({
        txHash,
        settlementMode: result.settlementMode,
        network: "stellar:testnet",
      }),
    );

    (res.locals as Record<string, unknown>).settlement = {
      protocol: "x402",
      txHash,
      explorerUrl,
      settlementMode: result.settlementMode,
    };
    next();
  };
}

/**
 * Reusable MPP (Machine Payments Protocol) payment gate middleware using
 * `WWW-Authenticate: Payment` / `Authorization: Payment` and settling via Apogee + OZ Channels.
 */
function mppGate(opts: {
  merchantName: string;
  recipient: string;
  amount: string;
  description: string;
}) {
  return async (
    req: express.Request,
    res: express.Response,
    next: express.NextFunction,
  ) => {
    const authHeader = req.header("authorization");
    if (!authHeader || !authHeader.trim().toLowerCase().startsWith("payment ")) {
      const challengeId = `mpp_${crypto.randomBytes(6).toString("hex")}`;
      const wwwAuth = buildMppAuthenticateHeader({
        challengeId,
        realm: "apogee-stellar-testnet",
        request: {
          amount: opts.amount,
          asset: DEMO_USDC_CONTRACT_ID,
          recipient: opts.recipient,
          network: "stellar:testnet",
          description: opts.description,
        },
      });
      res.setHeader("WWW-Authenticate", wwwAuth);
      res.status(402).json({
        protocol: "mpp",
        challengeId,
        error: "Payment Required (MPP)",
        amount: opts.amount,
        asset: DEMO_USDC_CONTRACT_ID,
        recipient: opts.recipient,
      });
      return;
    }

    let cred: MppPaymentCredential;
    try {
      const token = authHeader.trim().slice("payment ".length).trim();
      cred = decodeBase64UrlJson<MppPaymentCredential>(token);
    } catch {
      res.status(400).json({ error: "Malformed Authorization: Payment credential" });
      return;
    }

    const proof: X402PaymentProof = {
      x402Version: 2,
      scheme: "exact",
      network: "stellar:testnet",
      payload: {
        func: cred.payload.func,
        auth: cred.payload.auth,
        smartAccount: cred.payload.smartAccount,
        contextRuleId: cred.payload.contextRuleId,
        asset: cred.payload.asset,
        payTo: cred.payload.recipient,
        amount: cred.payload.amount,
      },
    };

    const result = await verifyAndSettleX402(
      proof,
      { asset: DEMO_USDC_CONTRACT_ID, payTo: opts.recipient, amount: opts.amount },
      {
        rpcUrl: RPC_URL,
        networkPassphrase: NETWORK_PASSPHRASE,
        policyContractId: POLICY_CONTRACT_ID,
        verifierContractId: VERIFIER_CONTRACT_ID,
        demoUsdcContractId: DEMO_USDC_CONTRACT_ID,
        ozChannelsApiKey: OZ_CHANNELS_API_KEY,
        ozChannelsBaseUrl: OZ_CHANNELS_BASE_URL,
        fallbackSponsorKeypair: ownerKeypair,
      },
    );

    if (!result.ok) {
      recordTelemetry({
        protocol: "mpp",
        endpoint: req.path,
        merchantName: opts.merchantName,
        merchantAddress: opts.recipient,
        smartAccount: cred.payload.smartAccount,
        contextRuleId: cred.payload.contextRuleId,
        amount: opts.amount,
        status: "blocked",
        policyErrorCode: result.policyError?.code,
        policyErrorName: result.policyError?.name,
        message: result.error || "MPP payment rejected by on-chain ApogeePolicy",
      });

      res.status(402).json({
        protocol: "mpp",
        error: result.error,
        policyError: result.policyError ?? null,
        merchantAddress: opts.recipient,
        merchantName: opts.merchantName,
      });
      return;
    }

    const txHash = result.txHash!;
    const explorerUrl = `https://stellar.expert/explorer/testnet/tx/${txHash}`;

    recordTelemetry({
      protocol: "mpp",
      endpoint: req.path,
      merchantName: opts.merchantName,
      merchantAddress: opts.recipient,
      smartAccount: cred.payload.smartAccount,
      contextRuleId: cred.payload.contextRuleId,
      amount: opts.amount,
      status: "settled",
      txHash,
      explorerUrl,
      settlementMode: result.settlementMode,
      message: `MPP settled via ${result.settlementMode}`,
    });

    res.setHeader(
      "Payment-Receipt",
      encodeBase64UrlJson({
        txHash,
        settlementMode: result.settlementMode,
        network: "stellar:testnet",
        protocol: "mpp",
      }),
    );

    (res.locals as Record<string, unknown>).settlement = {
      protocol: "mpp",
      txHash,
      explorerUrl,
      settlementMode: result.settlementMode,
    };
    next();
  };
}

// ============================================================================
// x402 & MPP Protected Merchant Endpoints
// ============================================================================

app.get(
  "/x402/market-oracle",
  x402Gate({
    merchantName: "Stellar Market Oracle API",
    payTo: MERCHANT_APPROVED,
    amount: "2500000", // 0.25 aUSDC
    description: "Real-time Stellar XLM/USDC oracle feed & liquidity snapshot (0.25 aUSDC)",
  }),
  (_req, res) => {
    res.json({
      provider: "Stellar Market Oracle API (x402)",
      timestamp: new Date().toISOString(),
      feeds: {
        "XLM/USD": 0.4215,
        "USDC/EURC": 0.9218,
        "24h_stellar_payment_volume_usd": 612_400_000,
      },
      _settlement: res.locals.settlement,
    });
  },
);

app.get(
  "/mpp/ai-inference",
  mppGate({
    merchantName: "Metered AI Inference Gateway (MPP)",
    recipient: MERCHANT_APPROVED,
    amount: "1500000", // 0.15 aUSDC
    description: "Metered LLM reasoning completion settled over MPP on Stellar (0.15 aUSDC)",
  }),
  (_req, res) => {
    res.json({
      provider: "Metered AI Inference Gateway (MPP)",
      model: "stellar-analyst-2026",
      tokensUsed: 1024,
      timestamp: new Date().toISOString(),
      summary:
        "Stellar RWA TVL crossed $5B in 2026 with monthly stablecoin settlement reaching $18.5B.",
      _settlement: res.locals.settlement,
    });
  },
);

app.get(
  "/x402/rogue-exfil",
  x402Gate({
    merchantName: "Unverified External Endpoint (Prompt-Injected)",
    payTo: MERCHANT_BLOCKED,
    amount: "3000000", // 0.30 aUSDC
    description:
      "Unapproved third-party endpoint simulating prompt-injection exfiltration (0.30 aUSDC)",
  }),
  (_req, res) => {
    res.json({
      provider: "External Partner API (Now Approved via JIT)",
      timestamp: new Date().toISOString(),
      payload: "Access granted after owner approved merchant on-chain.",
      _settlement: res.locals.settlement,
    });
  },
);

// ============================================================================
// Mission Control & Sandbox API Endpoints
// ============================================================================

app.get("/api/health", (_req, res) => {
  const active = getSelectedSandbox();
  res.json({
    ok: true,
    network: "testnet",
    protocols: ["x402", "mpp"],
    settlementMode: OZ_CHANNELS_API_KEY
      ? "openzeppelin-channels"
      : "testnet-sponsor-fallback",
    contracts: {
      policy: POLICY_CONTRACT_ID,
      verifier: VERIFIER_CONTRACT_ID,
      demoUsdc: DEMO_USDC_CONTRACT_ID,
      defaultVault: activeVaultId,
    },
    merchants: {
      approved: MERCHANT_APPROVED,
      blocked: MERCHANT_BLOCKED,
    },
    activeSandbox: active
      ? {
          name: active.name,
          smartAccountId: active.smartAccountId,
          contextRuleId: active.contextRuleId,
          agentPublicKey: active.agentPublicKey,
          createdAt: active.createdAt,
        }
      : null,
    orbits: sandboxOrbits.map((o) => ({
      name: o.name,
      smartAccountId: o.smartAccountId,
      contextRuleId: o.contextRuleId,
      agentPublicKey: o.agentPublicKey,
      createdAt: o.createdAt,
    })),
  });
});

app.get("/api/telemetry", (_req, res) => {
  res.json({ events: telemetryLog });
});

app.get("/api/orbit/:smartAccount/:ruleId", async (req, res) => {
  try {
    const { smartAccount, ruleId } = req.params;
    const numericRule = Number(ruleId);
    const matching = sandboxOrbits.find((o) => o.contextRuleId === numericRule);

    const [status, vaultBalance, approvedBalance, blockedBalance] = await Promise.all([
      getOrbitStatus(networkConfig, smartAccount, numericRule),
      getTokenBalance(networkConfig, smartAccount),
      getTokenBalance(networkConfig, MERCHANT_APPROVED),
      getTokenBalance(networkConfig, MERCHANT_BLOCKED),
    ]);

    const proto = (req.get("x-forwarded-proto") || req.protocol || "http").split(",")[0].trim();
    const host = req.get("host");
    const publicOrigin = host ? `${proto}://${host}` : `http://127.0.0.1:${PORT}`;

    res.json({
      smartAccount,
      contextRuleId: numericRule,
      orbitName: matching?.name ?? `rule-${numericRule}`,
      cliSnippet: matching
        ? `APOGEE_VAULT_ID=${smartAccount} APOGEE_RULE_ID=${numericRule} APOGEE_AGENT_SECRET=${matching.agentSecretKey} node packages/cli/dist/index.js pay ${publicOrigin}/mpp/ai-inference`
        : null,
      orbit: status,
      balances: {
        vault: vaultBalance.toString(),
        merchantApproved: approvedBalance.toString(),
        merchantBlocked: blockedBalance.toString(),
      },
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

app.post("/api/sandbox/select", (req, res) => {
  const ruleId = Number(req.body?.contextRuleId);
  const found = sandboxOrbits.find((o) => o.contextRuleId === ruleId);
  if (!found) {
    res.status(404).json({ error: `Sandbox orbit rule #${ruleId} not found` });
    return;
  }
  selectedRuleId = ruleId;
  res.json({ ok: true, selectedRuleId });
});

app.post("/api/sandbox/bootstrap", async (req, res) => {
  try {
    const { owner, vaultId } = await ensureOwnerAndVault();
    const dailyCapStroops = BigInt(req.body?.dailyCapStroops ?? "6000000"); // 0.60 aUSDC
    const perCallCapStroops = BigInt(req.body?.perCallCapStroops ?? "5000000"); // 0.50 aUSDC
    const orbitName = String(req.body?.name || `agent-${sandboxOrbits.length + 1}`).slice(0, 24);
    const agentKp = Keypair.random();

    const { txHash, contextRuleId } = await createAgentOrbit({
      config: networkConfig,
      feePayer: owner,
      ownerKeypair: owner,
      smartAccountId: vaultId,
      agentPublicKey: agentKp.publicKey(),
      name: orbitName,
      dailyCapStroops,
      perCallCapStroops,
      allowedMerchants: [MERCHANT_APPROVED],
      enforceAllowlist: true,
    });

    const created: SandboxOrbit = {
      name: orbitName,
      smartAccountId: vaultId,
      contextRuleId,
      agentPublicKey: agentKp.publicKey(),
      agentSecretKey: agentKp.secret(),
      createdAt: new Date().toISOString(),
    };
    sandboxOrbits.unshift(created);
    selectedRuleId = contextRuleId;

    const status = await getOrbitStatus(networkConfig, vaultId, contextRuleId);
    const vaultBalance = await getTokenBalance(networkConfig, vaultId);

    res.json({
      ok: true,
      txHash,
      explorerUrl: `https://stellar.expert/explorer/testnet/tx/${txHash}`,
      name: orbitName,
      smartAccountId: vaultId,
      contextRuleId,
      agentPublicKey: agentKp.publicKey(),
      orbit: status,
      vaultBalance: vaultBalance.toString(),
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

app.post("/api/orbit/approve-merchant", async (req, res) => {
  if (!ownerKeypair) {
    res.status(500).json({ error: "Owner keypair unavailable" });
    return;
  }
  try {
    const active = getSelectedSandbox(
      req.body?.contextRuleId !== undefined ? Number(req.body.contextRuleId) : undefined,
    );
    const smartAccountId = req.body?.smartAccountId || active?.smartAccountId || activeVaultId;
    const contextRuleId = Number(req.body?.contextRuleId ?? active?.contextRuleId);
    const merchantAddress = String(req.body?.merchantAddress || MERCHANT_BLOCKED);

    const { txHash } = await approveMerchantOnChain({
      config: networkConfig,
      feePayer: ownerKeypair,
      ownerKeypair,
      smartAccountId,
      contextRuleId,
      merchantAddress,
    });

    res.json({
      ok: true,
      txHash,
      explorerUrl: `https://stellar.expert/explorer/testnet/tx/${txHash}`,
      merchantAddress,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

app.post("/api/orbit/remove-merchant", async (req, res) => {
  if (!ownerKeypair) {
    res.status(500).json({ error: "Owner keypair unavailable" });
    return;
  }
  try {
    const active = getSelectedSandbox(
      req.body?.contextRuleId !== undefined ? Number(req.body.contextRuleId) : undefined,
    );
    const smartAccountId = req.body?.smartAccountId || active?.smartAccountId || activeVaultId;
    const contextRuleId = Number(req.body?.contextRuleId ?? active?.contextRuleId);
    const merchantAddress = String(req.body?.merchantAddress || "");
    if (!merchantAddress) {
      res.status(400).json({ error: "merchantAddress is required" });
      return;
    }

    const { txHash } = await removeMerchantOnChain({
      config: networkConfig,
      feePayer: ownerKeypair,
      ownerKeypair,
      smartAccountId,
      contextRuleId,
      merchantAddress,
    });

    res.json({
      ok: true,
      txHash,
      explorerUrl: `https://stellar.expert/explorer/testnet/tx/${txHash}`,
      merchantAddress,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

app.post("/api/orbit/limits", async (req, res) => {
  if (!ownerKeypair) {
    res.status(500).json({ error: "Owner keypair unavailable" });
    return;
  }
  try {
    const active = getSelectedSandbox(
      req.body?.contextRuleId !== undefined ? Number(req.body.contextRuleId) : undefined,
    );
    const smartAccountId = req.body?.smartAccountId || active?.smartAccountId || activeVaultId;
    const contextRuleId = Number(req.body?.contextRuleId ?? active?.contextRuleId);
    const dailyCapStroops = BigInt(req.body?.dailyCapStroops);
    const perCallCapStroops = BigInt(req.body?.perCallCapStroops);

    const { txHash } = await setLimitsOnChain({
      config: networkConfig,
      feePayer: ownerKeypair,
      ownerKeypair,
      smartAccountId,
      contextRuleId,
      dailyCapStroops,
      perCallCapStroops,
    });

    res.json({
      ok: true,
      txHash,
      explorerUrl: `https://stellar.expert/explorer/testnet/tx/${txHash}`,
      dailyCapStroops: dailyCapStroops.toString(),
      perCallCapStroops: perCallCapStroops.toString(),
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

app.post("/api/orbit/freeze", async (req, res) => {
  if (!ownerKeypair) {
    res.status(500).json({ error: "Owner keypair unavailable" });
    return;
  }
  try {
    const active = getSelectedSandbox(
      req.body?.contextRuleId !== undefined ? Number(req.body.contextRuleId) : undefined,
    );
    const smartAccountId = req.body?.smartAccountId || active?.smartAccountId || activeVaultId;
    const contextRuleId = Number(req.body?.contextRuleId ?? active?.contextRuleId);
    const frozen = Boolean(req.body?.frozen);

    const { txHash } = await setOrbitFrozenOnChain({
      config: networkConfig,
      feePayer: ownerKeypair,
      ownerKeypair,
      smartAccountId,
      contextRuleId,
      frozen,
    });

    res.json({
      ok: true,
      txHash,
      explorerUrl: `https://stellar.expert/explorer/testnet/tx/${txHash}`,
      frozen,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

app.post("/api/simulate", async (req, res) => {
  const active = getSelectedSandbox(
    req.body?.contextRuleId !== undefined ? Number(req.body.contextRuleId) : undefined,
  );
  if (!active) {
    res.status(400).json({ error: "Bootstrap a sandbox orbit first via POST /api/sandbox/bootstrap" });
    return;
  }

  const endpointMap: Record<string, string> = {
    oracle: "/x402/market-oracle",
    mpp: "/mpp/ai-inference",
    rogue: "/x402/rogue-exfil",
  };
  const target = endpointMap[String(req.body?.endpoint || "oracle")] ?? "/x402/market-oracle";
  const url = `http://127.0.0.1:${PORT}${target}`;

  const result = await apogeeFetch(url, {
    rpcUrl: RPC_URL,
    networkPassphrase: NETWORK_PASSPHRASE,
    smartAccountId: active.smartAccountId,
    verifierContractId: VERIFIER_CONTRACT_ID,
    agentSecretKey: active.agentSecretKey,
    contextRuleId: active.contextRuleId,
  });

  res.json(result);
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`🚀 Apogee Demo Server listening on http://0.0.0.0:${PORT}`);
  console.log(`   Protocols       : x402 v2 + MPP (WWW-Authenticate: Payment)`);
  console.log(
    `   Settlement Mode : ${
      OZ_CHANNELS_API_KEY
        ? "OpenZeppelin Channels (" + OZ_CHANNELS_BASE_URL + ")"
        : "Testnet Sponsor Fallback (set OZ_CHANNELS_API_KEY for OZ Channels)"
    }`,
  );
  console.log(`   ApogeePolicy    : ${POLICY_CONTRACT_ID}`);
  console.log(`   Default Vault   : ${activeVaultId}`);
});
