import { ChannelsClient } from "@openzeppelin/relayer-plugin-channels";
import {
  Address,
  Keypair,
  Operation,
  TransactionBuilder,
  rpc,
  scValToNative,
  xdr,
} from "@stellar/stellar-sdk";
import {
  APOGEE_ERROR_CODES,
  ApogeeNetworkConfig,
  ParsedApogeeError,
  X402PaymentProof,
  getOrbitStatus,
  parseApogeeError,
} from "@apogee/sdk";

export interface SettlementConfig {
  rpcUrl: string;
  networkPassphrase: string;
  policyContractId: string;
  verifierContractId: string;
  demoUsdcContractId: string;
  ozChannelsApiKey?: string;
  ozChannelsBaseUrl: string;
  fallbackSponsorKeypair?: Keypair;
}

export interface SettlementResult {
  ok: boolean;
  txHash?: string;
  settlementMode?: "openzeppelin-channels" | "testnet-sponsor-fallback";
  policyError?: ParsedApogeeError | null;
  error?: string;
}

/**
 * Verifies that the signed HostFunction strictly calls
 * `asset.transfer(smartAccount, expectedPayTo, expectedAmount)`.
 */
function verifyHostFunctionMatchesRequirement(
  funcXdr: string,
  expectedAsset: string,
  expectedPayTo: string,
  expectedAmount: string,
  expectedSmartAccount: string,
): void {
  const hostFn = xdr.HostFunction.fromXDR(funcXdr, "base64");
  if (hostFn.type !== "hostFunctionTypeInvokeContract") {
    throw new Error("HostFunction must be InvokeContract");
  }
  const invoke = hostFn.invokeContract;
  const contractId = Address.fromScAddress(invoke.contractAddress).toString();
  const fnName = invoke.functionName.toString();
  const args = invoke.args;

  if (contractId !== expectedAsset) {
    throw new Error(`Asset mismatch: got ${contractId}, expected ${expectedAsset}`);
  }
  if (fnName !== "transfer") {
    throw new Error(`Function mismatch: got ${fnName}, expected transfer`);
  }
  if (args.length < 3) {
    throw new Error("Invalid transfer arguments");
  }

  const from = String(scValToNative(args[0]));
  const to = String(scValToNative(args[1]));
  const amount = BigInt(scValToNative(args[2]));

  if (from !== expectedSmartAccount) {
    throw new Error(`Sender mismatch: got ${from}, expected ${expectedSmartAccount}`);
  }
  if (to !== expectedPayTo) {
    throw new Error(`Recipient mismatch: got ${to}, expected ${expectedPayTo}`);
  }
  if (amount < BigInt(expectedAmount)) {
    throw new Error(`Underpayment: got ${amount}, expected >= ${expectedAmount}`);
  }
}

/**
 * Verifies & settles an x402 payment proof on Stellar Testnet.
 * 1) Validates host function parameters against the endpoint's 402 quote.
 * 2) Runs preflight Soroban simulation to surface exact ApogeePolicy errors (#4001-#4005).
 * 3) Submits gaslessly via OpenZeppelin Channels when OZ_CHANNELS_API_KEY is set,
 *    or falls back to a local Testnet fee sponsor if running without an OZ key.
 */
export async function verifyAndSettleX402(
  proof: X402PaymentProof,
  expected: { asset: string; payTo: string; amount: string },
  config: SettlementConfig,
): Promise<SettlementResult> {
  try {
    verifyHostFunctionMatchesRequirement(
      proof.payload.func,
      expected.asset,
      expected.payTo,
      expected.amount,
      proof.payload.smartAccount,
    );
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }

  // Preflight simulation against Soroban RPC to catch ApogeePolicy rejections deterministically
  const server = new rpc.Server(config.rpcUrl);
  const hostFn = xdr.HostFunction.fromXDR(proof.payload.func, "base64");
  const authEntries = proof.payload.auth.map((a) =>
    xdr.SorobanAuthorizationEntry.fromXDR(a, "base64"),
  );

  const simSourcePub =
    config.fallbackSponsorKeypair?.publicKey() ??
    "GDKARJM2GKSMXW6DGVNI2SZX2PYMNFQRGX3CMM6PKHSXGD4TMARCDV3M";
  const simAccount = await server.getAccount(simSourcePub);

  const simTx = new TransactionBuilder(simAccount, {
    fee: "100000",
    networkPassphrase: config.networkPassphrase,
  })
    .addOperation(Operation.invokeHostFunction({ func: hostFn, auth: authEntries }))
    .setTimeout(60)
    .build();

  const sim = await server.simulateTransaction(simTx);
  if (rpc.Api.isSimulationError(sim)) {
    const diagText = [
      sim.error,
      ...(sim.events ?? []).map((ev) => {
        try {
          return ev.toXDR("base64");
        } catch {
          return String(ev);
        }
      }),
    ].join(" ");

    let policyError = parseApogeeError(diagText);

    // Soroban wraps __check_auth panics as Error(Auth, InvalidAction) at the top level;
    // when the contract error code is elided, classify deterministically from live on-chain OrbitStatus.
    if (!policyError && sim.error.includes("Error(Auth, InvalidAction)")) {
      policyError = await classifyRejectionFromOnChainState(
        {
          rpcUrl: config.rpcUrl,
          networkPassphrase: config.networkPassphrase,
          policyContractId: config.policyContractId,
          verifierContractId: config.verifierContractId,
          demoUsdcContractId: config.demoUsdcContractId,
        },
        proof.payload.smartAccount,
        proof.payload.contextRuleId,
        expected.payTo,
        BigInt(expected.amount),
        sim.error,
      );
    }

    return {
      ok: false,
      policyError,
      error: policyError
        ? `ApogeePolicy rejected (#${policyError.code} ${policyError.name}): ${policyError.description}`
        : `Simulation failed: ${sim.error}`,
    };
  }

  // Primary path: OpenZeppelin Channels Testnet Relayer (gasless, parallel channel accounts)
  if (config.ozChannelsApiKey && config.ozChannelsApiKey.trim().length > 0) {
    try {
      const channels = new ChannelsClient({
        baseUrl: config.ozChannelsBaseUrl,
        apiKey: config.ozChannelsApiKey.trim(),
      });
      const res = await channels.submitSorobanTransaction({
        func: proof.payload.func,
        auth: proof.payload.auth,
      });

      if (!res.hash) {
        return {
          ok: false,
          error: `OpenZeppelin Channels returned no tx hash (status=${res.status ?? "unknown"})`,
        };
      }

      return {
        ok: true,
        txHash: res.hash,
        settlementMode: "openzeppelin-channels",
      };
    } catch (err) {
      const policyError = parseApogeeError(err);
      return {
        ok: false,
        policyError,
        error: policyError
          ? `ApogeePolicy rejected (#${policyError.code} ${policyError.name}): ${policyError.description}`
          : `OpenZeppelin Channels submission failed: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }

  // Transparent fallback for judges running locally without an OZ_CHANNELS_API_KEY
  if (!config.fallbackSponsorKeypair) {
    return {
      ok: false,
      error:
        "No OZ_CHANNELS_API_KEY configured and no local Testnet sponsor key available. Set OZ_CHANNELS_API_KEY in .env.",
    };
  }

  try {
    const prepared = await server.prepareTransaction(simTx);
    prepared.sign(config.fallbackSponsorKeypair);
    const sent = await server.sendTransaction(prepared);
    if (sent.status === "ERROR") {
      return {
        ok: false,
        error: `Sponsor sendTransaction error: ${sent.errorResult?.toXDR("base64") ?? JSON.stringify(sent)}`,
      };
    }

    for (let i = 0; i < 40; i++) {
      const status = await server.getTransaction(sent.hash);
      if (status.status === "SUCCESS") {
        return {
          ok: true,
          txHash: sent.hash,
          settlementMode: "testnet-sponsor-fallback",
        };
      }
      if (status.status === "FAILED") {
        return { ok: false, error: `Transaction ${sent.hash} failed on-chain` };
      }
      await new Promise((r) => setTimeout(r, 1200));
    }

    return { ok: false, error: `Timed out waiting for transaction ${sent.hash}` };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

async function classifyRejectionFromOnChainState(
  config: ApogeeNetworkConfig,
  smartAccount: string,
  contextRuleId: number,
  payTo: string,
  amount: bigint,
  raw: string,
): Promise<ParsedApogeeError | null> {
  try {
    const orbit = await getOrbitStatus(config, smartAccount, contextRuleId);
    const makeErr = (code: number): ParsedApogeeError => ({
      code,
      name: APOGEE_ERROR_CODES[code].name,
      description: APOGEE_ERROR_CODES[code].description,
      raw,
    });

    if (orbit.frozen) return makeErr(4001);
    if (orbit.expiresAt > 0 && Math.floor(Date.now() / 1000) > orbit.expiresAt) {
      return makeErr(4002);
    }
    if (orbit.enforceAllowlist && !orbit.allowedMerchants.includes(payTo)) {
      return makeErr(4005);
    }
    if (amount > BigInt(orbit.perCallCap)) {
      return makeErr(4003);
    }
    if (BigInt(orbit.spentInWindow) + amount > BigInt(orbit.dailyCap)) {
      return makeErr(4004);
    }
    return null;
  } catch {
    return null;
  }
}
