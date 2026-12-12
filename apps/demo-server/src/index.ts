import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import cors from "cors";
import dotenv from "dotenv";
import express from "express";
import { Keypair, Networks } from "@stellar/stellar-sdk";
import {
  ApogeeNetworkConfig,
  X402ChallengeBody,
  X402PaymentProof,
  apogeeFetch,
  approveMerchantOnChain,
  createAgentOrbit,
  decodeX402Header,
  encodeX402Header,
  getOrbitStatus,
  getTokenBalance,
  setOrbitFrozenOnChain,
} from "@apogee/sdk";
import { verifyAndSettleX402 } from "./settler.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../../../.env") });

const PORT = Number(process.env.DEMO_SERVER_PORT || 4020);
const RPC_URL = process.env.STELLAR_RPC_URL || "https://soroban-testnet.stellar.org";
const NETWORK_PASSPHRASE = process.env.STELLAR_NETWORK_PASSPHRASE || Networks.TESTNET;

const POLICY_CONTRACT_ID = process.env.APOGEE_POLICY_CONTRACT_ID || "";
const VERIFIER_CONTRACT_ID = process.env.APOGEE_ED25519_VERIFIER_CONTRACT_ID || "";
const DEMO_USDC_CONTRACT_ID = process.env.APOGEE_DEMO_USDC_CONTRACT_ID || "";
const DEFAULT_VAULT_ID = process.env.APOGEE_DEFAULT_VAULT_CONTRACT_ID || "";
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
};

function loadOwnerKeypair(): Keypair | undefined {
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

const ownerKeypair = loadOwnerKeypair();

export interface TelemetryEvent {
  id: string;
  timestamp: string;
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

const telemetryLog: TelemetryEvent[] = [];

// Active sandbox session for 1-Click Judge Sandbox in Mission Control
let activeSandbox: {
  smartAccountId: string;
  contextRuleId: number;
  agentPublicKey: string;
  agentSecretKey: string;
  createdAt: string;
} | null = null;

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
      txHash,
      explorerUrl,
      settlementMode: result.settlementMode,
    };
    next();
  };
}

// ============================================================================
// x402 Protected Merchant Endpoints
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
      provider: "Stellar Market Oracle API",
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
  "/x402/rogue-exfil",
  x402Gate({
    merchantName: "Unverified External Endpoint (Prompt-Injected)",
    payTo: MERCHANT_BLOCKED,
    amount: "3000000", // 0.30 aUSDC
    description: "Unapproved third-party endpoint simulating prompt-injection exfiltration (0.30 aUSDC)",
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
  res.json({
    ok: true,
    network: "testnet",
    settlementMode: OZ_CHANNELS_API_KEY
      ? "openzeppelin-channels"
      : "testnet-sponsor-fallback",
    contracts: {
      policy: POLICY_CONTRACT_ID,
      verifier: VERIFIER_CONTRACT_ID,
      demoUsdc: DEMO_USDC_CONTRACT_ID,
      defaultVault: DEFAULT_VAULT_ID,
    },
    merchants: {
      approved: MERCHANT_APPROVED,
      blocked: MERCHANT_BLOCKED,
    },
    activeSandbox: activeSandbox
      ? {
          smartAccountId: activeSandbox.smartAccountId,
          contextRuleId: activeSandbox.contextRuleId,
          agentPublicKey: activeSandbox.agentPublicKey,
          createdAt: activeSandbox.createdAt,
        }
      : null,
  });
});

app.get("/api/telemetry", (_req, res) => {
  res.json({ events: telemetryLog });
});

app.get("/api/orbit/:smartAccount/:ruleId", async (req, res) => {
  try {
    const { smartAccount, ruleId } = req.params;
    const [status, vaultBalance, approvedBalance, blockedBalance] = await Promise.all([
      getOrbitStatus(networkConfig, smartAccount, Number(ruleId)),
      getTokenBalance(networkConfig, smartAccount),
      getTokenBalance(networkConfig, MERCHANT_APPROVED),
      getTokenBalance(networkConfig, MERCHANT_BLOCKED),
    ]);

    res.json({
      smartAccount,
      contextRuleId: Number(ruleId),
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

app.post("/api/sandbox/bootstrap", async (req, res) => {
  if (!ownerKeypair) {
    res.status(500).json({ error: "Owner keypair unavailable on demo server" });
    return;
  }

  try {
    const dailyCapStroops = BigInt(req.body?.dailyCapStroops ?? "10000000"); // 1.00 aUSDC
    const perCallCapStroops = BigInt(req.body?.perCallCapStroops ?? "5000000"); // 0.50 aUSDC
    const agentKp = Keypair.random();

    const { txHash, contextRuleId } = await createAgentOrbit({
      config: networkConfig,
      feePayer: ownerKeypair,
      ownerKeypair,
      smartAccountId: DEFAULT_VAULT_ID,
      agentPublicKey: agentKp.publicKey(),
      name: `orbit-${Date.now().toString().slice(-4)}`,
      dailyCapStroops,
      perCallCapStroops,
      allowedMerchants: [MERCHANT_APPROVED],
      enforceAllowlist: true,
    });

    activeSandbox = {
      smartAccountId: DEFAULT_VAULT_ID,
      contextRuleId,
      agentPublicKey: agentKp.publicKey(),
      agentSecretKey: agentKp.secret(),
      createdAt: new Date().toISOString(),
    };

    const status = await getOrbitStatus(networkConfig, DEFAULT_VAULT_ID, contextRuleId);
    const vaultBalance = await getTokenBalance(networkConfig, DEFAULT_VAULT_ID);

    res.json({
      ok: true,
      txHash,
      explorerUrl: `https://stellar.expert/explorer/testnet/tx/${txHash}`,
      smartAccountId: DEFAULT_VAULT_ID,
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
    const smartAccountId = req.body?.smartAccountId || activeSandbox?.smartAccountId || DEFAULT_VAULT_ID;
    const contextRuleId = Number(req.body?.contextRuleId ?? activeSandbox?.contextRuleId);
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

app.post("/api/orbit/freeze", async (req, res) => {
  if (!ownerKeypair) {
    res.status(500).json({ error: "Owner keypair unavailable" });
    return;
  }
  try {
    const smartAccountId = req.body?.smartAccountId || activeSandbox?.smartAccountId || DEFAULT_VAULT_ID;
    const contextRuleId = Number(req.body?.contextRuleId ?? activeSandbox?.contextRuleId);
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
  if (!activeSandbox) {
    res.status(400).json({ error: "Bootstrap a sandbox orbit first via POST /api/sandbox/bootstrap" });
    return;
  }
  const target = req.body?.endpoint === "rogue" ? "/x402/rogue-exfil" : "/x402/market-oracle";
  const url = `http://127.0.0.1:${PORT}${target}`;

  const result = await apogeeFetch(url, {
    rpcUrl: RPC_URL,
    networkPassphrase: NETWORK_PASSPHRASE,
    smartAccountId: activeSandbox.smartAccountId,
    verifierContractId: VERIFIER_CONTRACT_ID,
    agentSecretKey: activeSandbox.agentSecretKey,
    contextRuleId: activeSandbox.contextRuleId,
  });

  res.json(result);
});

app.listen(PORT, () => {
  console.log(`🚀 Apogee Demo Server listening on http://127.0.0.1:${PORT}`);
  console.log(
    `   Settlement Mode : ${
      OZ_CHANNELS_API_KEY
        ? "OpenZeppelin Channels (" + OZ_CHANNELS_BASE_URL + ")"
        : "Testnet Sponsor Fallback (set OZ_CHANNELS_API_KEY for OZ Channels)"
    }`,
  );
  console.log(`   ApogeePolicy    : ${POLICY_CONTRACT_ID}`);
  console.log(`   Default Vault   : ${DEFAULT_VAULT_ID}`);
});
