import crypto from "node:crypto";
import {
  Account,
  Address,
  Contract,
  Keypair,
  Networks,
  Operation,
  StrKey,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  scValToNative,
  xdr,
} from "@stellar/stellar-sdk";

export const DEFAULT_PERIOD_LEDGERS = 17_280; // ~24 hours at 5s/ledger

export interface ApogeeNetworkConfig {
  rpcUrl: string;
  networkPassphrase: string;
  policyContractId: string;
  verifierContractId: string;
  demoUsdcContractId: string;
  accountWasmHash?: string;
}

export interface OrbitStatus {
  dailyCap: string;
  perCallCap: string;
  periodLedgers: number;
  spentInWindow: string;
  remainingBudget: string;
  enforceAllowlist: boolean;
  allowedMerchants: string[];
  expiresAt: number;
  frozen: boolean;
}

export interface SignAuthEntryParams {
  smartAccountId: string;
  verifierContractId: string;
  signerKeypair: Keypair;
  contextRuleId: number;
  rootInvocation: xdr.SorobanAuthorizedInvocation;
  networkPassphrase: string;
  expirationLedger: number;
  nonce?: bigint;
}

/**
 * Encodes OpenZeppelin v0.8 `Signer::External(Address, Bytes)` as Soroban ScVal.
 */
export function buildExternalSignerScVal(
  verifierContractId: string,
  rawPubkey32: Uint8Array,
): xdr.ScVal {
  return xdr.ScVal.scvVec([
    xdr.ScVal.scvSymbol("External"),
    Address.fromString(verifierContractId).toScVal(),
    xdr.ScVal.scvBytes(Buffer.from(rawPubkey32)),
  ]);
}

/**
 * Builds the Soroban HostFunction and matching root SorobanAuthorizedInvocation
 * for a SEP-41 `transfer(from, to, amount)` call.
 */
export function buildTransferHostFunction(
  tokenContractId: string,
  fromSmartAccount: string,
  toMerchant: string,
  amountStroops: bigint,
): {
  hostFunction: xdr.HostFunction;
  hostFunctionXdr: string;
  rootInvocation: xdr.SorobanAuthorizedInvocation;
} {
  const args = [
    Address.fromString(fromSmartAccount).toScVal(),
    Address.fromString(toMerchant).toScVal(),
    nativeToScVal(amountStroops, { type: "i128" }),
  ];

  const invokeArgs = new xdr.InvokeContractArgs({
    contractAddress: Address.fromString(tokenContractId).toScAddress(),
    functionName: "transfer",
    args,
  });

  const hostFunction = xdr.HostFunction.hostFunctionTypeInvokeContract(invokeArgs);
  const rootInvocation = new xdr.SorobanAuthorizedInvocation({
    function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(invokeArgs),
    subInvocations: [],
  });

  return {
    hostFunction,
    hostFunctionXdr: hostFunction.toXDR("base64"),
    rootInvocation,
  };
}

/**
 * Computes OpenZeppelin v0.8 `AuthDigestPreimage::digest`:
 *   SHA-256(XDR(ScVal::Map {
 *     "account": Address,
 *     "context_rule_ids": Vec<u32>,
 *     "signature_payload": BytesN<32>,
 *   }))
 * Keys are sorted lexicographically per Soroban `#[contracttype]` struct encoding.
 */
export function computeAuthDigestV08(
  smartAccountId: string,
  signaturePayload32: Buffer,
  contextRuleIds: number[],
): Buffer {
  const preimageScVal = xdr.ScVal.scvMap([
    new xdr.ScMapEntry({
      key: xdr.ScVal.scvSymbol("account"),
      val: Address.fromString(smartAccountId).toScVal(),
    }),
    new xdr.ScMapEntry({
      key: xdr.ScVal.scvSymbol("context_rule_ids"),
      val: xdr.ScVal.scvVec(contextRuleIds.map((id) => xdr.ScVal.scvU32(id))),
    }),
    new xdr.ScMapEntry({
      key: xdr.ScVal.scvSymbol("signature_payload"),
      val: xdr.ScVal.scvBytes(signaturePayload32),
    }),
  ]);

  return crypto.createHash("sha256").update(preimageScVal.toXDR()).digest();
}

function countInvocations(inv: xdr.SorobanAuthorizedInvocation): number {
  const subs = inv.subInvocations ?? [];
  return 1 + subs.reduce((acc, sub) => acc + countInvocations(sub), 0);
}

/**
 * Signs a detached `SorobanAuthorizationEntry` for an OpenZeppelin v0.8 Smart Account
 * using an Ed25519 `Signer::External` keypair (owner admin key or scoped agent key).
 */
export function signSmartAccountAuthEntry(params: SignAuthEntryParams): {
  authEntry: xdr.SorobanAuthorizationEntry;
  authEntryXdr: string;
  nonce: bigint;
  expirationLedger: number;
} {
  const nonce = params.nonce ?? BigInt(crypto.randomBytes(7).readUIntBE(0, 6));
  const networkId = crypto.createHash("sha256").update(params.networkPassphrase).digest();
  const contextCount = countInvocations(params.rootInvocation);
  const contextRuleIds = Array.from({ length: contextCount }, () => params.contextRuleId);

  const preimage = xdr.HashIdPreimage.envelopeTypeSorobanAuthorization(
    new xdr.HashIdPreimageSorobanAuthorization({
      networkId,
      nonce: xdr.Int64.fromString(nonce.toString()),
      signatureExpirationLedger: params.expirationLedger,
      invocation: params.rootInvocation,
    }),
  );

  const signaturePayload = crypto.createHash("sha256").update(preimage.toXDR()).digest();
  const digest = computeAuthDigestV08(
    params.smartAccountId,
    signaturePayload,
    contextRuleIds,
  );

  const sigBytes = params.signerKeypair.sign(digest);
  const rawPubkey32 = StrKey.decodeEd25519PublicKey(params.signerKeypair.publicKey());
  const signerScVal = buildExternalSignerScVal(params.verifierContractId, rawPubkey32);

  // AuthPayload struct: fields sorted lexicographically ("context_rule_ids", "signers")
  const authPayloadScVal = xdr.ScVal.scvMap([
    new xdr.ScMapEntry({
      key: xdr.ScVal.scvSymbol("context_rule_ids"),
      val: xdr.ScVal.scvVec(contextRuleIds.map((id) => xdr.ScVal.scvU32(id))),
    }),
    new xdr.ScMapEntry({
      key: xdr.ScVal.scvSymbol("signers"),
      val: xdr.ScVal.scvMap([
        new xdr.ScMapEntry({
          key: signerScVal,
          val: xdr.ScVal.scvBytes(sigBytes),
        }),
      ]),
    }),
  ]);

  const authEntry = new xdr.SorobanAuthorizationEntry({
    credentials: xdr.SorobanCredentials.sorobanCredentialsAddress(
      new xdr.SorobanAddressCredentials({
        address: Address.fromString(params.smartAccountId).toScAddress(),
        nonce: xdr.Int64.fromString(nonce.toString()),
        signatureExpirationLedger: params.expirationLedger,
        signature: authPayloadScVal,
      }),
    ),
    rootInvocation: params.rootInvocation,
  });

  return {
    authEntry,
    authEntryXdr: authEntry.toXDR("base64"),
    nonce,
    expirationLedger: params.expirationLedger,
  };
}

/**
 * Encodes `ApogeeInstallParams` struct in canonical lexicographical field order.
 */
export function buildApogeeInstallParamsScVal(params: {
  dailyCap: bigint;
  perCallCap: bigint;
  periodLedgers: number;
  enforceAllowlist: boolean;
  allowedMerchants: string[];
  expiresAt: number;
}): xdr.ScVal {
  return xdr.ScVal.scvMap([
    new xdr.ScMapEntry({
      key: xdr.ScVal.scvSymbol("allowed_merchants"),
      val: xdr.ScVal.scvVec(params.allowedMerchants.map((m) => Address.fromString(m).toScVal())),
    }),
    new xdr.ScMapEntry({
      key: xdr.ScVal.scvSymbol("daily_cap"),
      val: nativeToScVal(params.dailyCap, { type: "i128" }),
    }),
    new xdr.ScMapEntry({
      key: xdr.ScVal.scvSymbol("enforce_allowlist"),
      val: xdr.ScVal.scvBool(params.enforceAllowlist),
    }),
    new xdr.ScMapEntry({
      key: xdr.ScVal.scvSymbol("expires_at"),
      val: xdr.ScVal.scvU64(xdr.Uint64.fromString(String(params.expiresAt))),
    }),
    new xdr.ScMapEntry({
      key: xdr.ScVal.scvSymbol("per_call_cap"),
      val: nativeToScVal(params.perCallCap, { type: "i128" }),
    }),
    new xdr.ScMapEntry({
      key: xdr.ScVal.scvSymbol("period_ledgers"),
      val: xdr.ScVal.scvU32(params.periodLedgers),
    }),
  ]);
}

async function submitAndWait(
  server: rpc.Server,
  tx: ReturnType<TransactionBuilder["build"]>,
  feePayer: Keypair,
): Promise<{ hash: string; response: rpc.Api.GetSuccessfulTransactionResponse }> {
  const prepared = await server.prepareTransaction(tx);
  prepared.sign(feePayer);
  const sent = await server.sendTransaction(prepared);
  if (sent.status === "ERROR") {
    throw new Error(`sendTransaction error: ${sent.errorResult?.toXDR("base64") ?? JSON.stringify(sent)}`);
  }

  for (let i = 0; i < 40; i++) {
    const res = await server.getTransaction(sent.hash);
    if (res.status === "SUCCESS") {
      return { hash: sent.hash, response: res };
    }
    if (res.status === "FAILED") {
      throw new Error(`Transaction ${sent.hash} failed`);
    }
    await new Promise((r) => setTimeout(r, 1200));
  }
  throw new Error(`Timed out waiting for transaction ${sent.hash}`);
}

/**
 * Helper to execute an owner-authorized Smart Account or ApogeePolicy call
 * where the Smart Account itself authorizes via `ownerKeypair` on rule 0.
 */
export async function invokeAsVaultOwner(params: {
  config: ApogeeNetworkConfig;
  feePayer: Keypair;
  ownerKeypair: Keypair;
  smartAccountId: string;
  targetContractId: string;
  method: string;
  args: xdr.ScVal[];
  ownerRuleId?: number;
}): Promise<{ hash: string; returnValue?: unknown }> {
  const server = new rpc.Server(params.config.rpcUrl);
  const latestLedger = (await server.getLatestLedger()).sequence;
  const expirationLedger = latestLedger + 100;

  const invokeArgs = new xdr.InvokeContractArgs({
    contractAddress: Address.fromString(params.targetContractId).toScAddress(),
    functionName: params.method,
    args: params.args,
  });

  // First simulate with unsigned op so Soroban tells us exact sub-invocations (e.g. policy.install!)
  const sourceAccount = await server.getAccount(params.feePayer.publicKey());
  const simTx = new TransactionBuilder(sourceAccount, {
    fee: "100000",
    networkPassphrase: params.config.networkPassphrase,
  })
    .addOperation(
      Operation.invokeHostFunction({
        func: xdr.HostFunction.hostFunctionTypeInvokeContract(invokeArgs),
        auth: [],
      }),
    )
    .setTimeout(60)
    .build();

  const sim = await server.simulateTransaction(simTx);
  if (!rpc.Api.isSimulationSuccess(sim)) {
    throw new Error(`Simulation failed for ${params.method}: ${sim.error}`);
  }

  const simulatedAuths = sim.result?.auth ?? [];
  const signedAuths = simulatedAuths.map((entry) => {
    const creds = entry.credentials;
    const rawAddr =
      creds.type === "sorobanCredentialsAddress"
        ? creds.address.address
        : creds.type === "sorobanCredentialsAddressV2"
          ? creds.addressV2.address
          : null;
    if (rawAddr) {
      const addrStr = Address.fromScAddress(rawAddr).toString();
      if (addrStr === params.smartAccountId) {
        return signSmartAccountAuthEntry({
          smartAccountId: params.smartAccountId,
          verifierContractId: params.config.verifierContractId,
          signerKeypair: params.ownerKeypair,
          contextRuleId: params.ownerRuleId ?? 0,
          rootInvocation: entry.rootInvocation,
          networkPassphrase: params.config.networkPassphrase,
          expirationLedger,
        }).authEntry;
      }
    }
    return entry;
  });

  const finalAccount = await server.getAccount(params.feePayer.publicKey());
  const tx = new TransactionBuilder(finalAccount, {
    fee: "100000",
    networkPassphrase: params.config.networkPassphrase,
  })
    .addOperation(
      Operation.invokeHostFunction({
        func: xdr.HostFunction.hostFunctionTypeInvokeContract(invokeArgs),
        auth: signedAuths,
      }),
    )
    .setTimeout(60)
    .build();

  const { hash, response } = await submitAndWait(server, tx, params.feePayer);
  return {
    hash,
    returnValue: response.returnValue ? scValToNative(response.returnValue) : undefined,
  };
}

/**
 * Provisions a brand-new ephemeral Friendbot-funded Testnet owner + fresh
 * ApogeeAccount vault + 25.00 aUSDC faucet so judges with zero local keys
 * or .env secrets can run the full live Testnet demo out-of-the-box.
 */
export async function provisionEphemeralJudgeVault(params: {
  config: ApogeeNetworkConfig;
}): Promise<{ ownerKeypair: Keypair; smartAccountId: string; deployTxHash: string }> {
  if (!params.config.accountWasmHash) {
    throw new Error("APOGEE_ACCOUNT_WASM_HASH is required for zero-key judge provisioning");
  }
  const ownerKeypair = Keypair.random();
  const friendbotRes = await fetch(
    `https://friendbot.stellar.org?addr=${encodeURIComponent(ownerKeypair.publicKey())}`,
  );
  if (!friendbotRes.ok) {
    throw new Error(`Friendbot funding failed (HTTP ${friendbotRes.status})`);
  }

  const server = new rpc.Server(params.config.rpcUrl);
  const ownerPubkey32 = StrKey.decodeEd25519PublicKey(ownerKeypair.publicKey());
  const ownerSignerScVal = buildExternalSignerScVal(
    params.config.verifierContractId,
    ownerPubkey32,
  );
  const salt = crypto.randomBytes(32);

  const account = await server.getAccount(ownerKeypair.publicKey());
  const deployTx = new TransactionBuilder(account, {
    fee: "100000",
    networkPassphrase: params.config.networkPassphrase,
  })
    .addOperation(
      Operation.createCustomContract({
        address: Address.fromString(ownerKeypair.publicKey()),
        wasmHash: Buffer.from(params.config.accountWasmHash, "hex"),
        salt,
        constructorArgs: [xdr.ScVal.scvVec([ownerSignerScVal]), xdr.ScVal.scvMap([])],
      }),
    )
    .setTimeout(60)
    .build();

  const { hash: deployTxHash, response } = await submitAndWait(server, deployTx, ownerKeypair);
  const smartAccountId = String(scValToNative(response.returnValue!));

  // Mint 25.00 aUSDC into the new judge vault via public DemoUsdc faucet
  const faucetAccount = await server.getAccount(ownerKeypair.publicKey());
  const token = new Contract(params.config.demoUsdcContractId);
  const faucetTx = new TransactionBuilder(faucetAccount, {
    fee: "100000",
    networkPassphrase: params.config.networkPassphrase,
  })
    .addOperation(
      token.call(
        "faucet",
        Address.fromString(smartAccountId).toScVal(),
        nativeToScVal(25_0000000n, { type: "i128" }),
      ),
    )
    .setTimeout(60)
    .build();
  await submitAndWait(server, faucetTx, ownerKeypair);

  return { ownerKeypair, smartAccountId, deployTxHash };
}

/**
 * Installs a new scoped AI Agent Orbit (ContextRule + ApogeePolicy) on the Smart Account.
 */
export async function createAgentOrbit(params: {
  config: ApogeeNetworkConfig;
  feePayer: Keypair;
  ownerKeypair: Keypair;
  smartAccountId: string;
  agentPublicKey: string;
  name: string;
  dailyCapStroops: bigint;
  perCallCapStroops: bigint;
  allowedMerchants: string[];
  enforceAllowlist?: boolean;
  periodLedgers?: number;
  expiresAt?: number;
}): Promise<{ txHash: string; contextRuleId: number }> {
  const agentPubkey32 = StrKey.decodeEd25519PublicKey(params.agentPublicKey);
  const agentSignerScVal = buildExternalSignerScVal(params.config.verifierContractId, agentPubkey32);

  const contextTypeScVal = xdr.ScVal.scvVec([
    xdr.ScVal.scvSymbol("CallContract"),
    Address.fromString(params.config.demoUsdcContractId).toScVal(),
  ]);

  const installParamsScVal = buildApogeeInstallParamsScVal({
    dailyCap: params.dailyCapStroops,
    perCallCap: params.perCallCapStroops,
    periodLedgers: params.periodLedgers ?? DEFAULT_PERIOD_LEDGERS,
    enforceAllowlist: params.enforceAllowlist ?? true,
    allowedMerchants: params.allowedMerchants,
    expiresAt: params.expiresAt ?? 0,
  });

  const policiesMapScVal = xdr.ScVal.scvMap([
    new xdr.ScMapEntry({
      key: Address.fromString(params.config.policyContractId).toScVal(),
      val: installParamsScVal,
    }),
  ]);

  const res = await invokeAsVaultOwner({
    config: params.config,
    feePayer: params.feePayer,
    ownerKeypair: params.ownerKeypair,
    smartAccountId: params.smartAccountId,
    targetContractId: params.smartAccountId,
    method: "add_context_rule",
    args: [
      contextTypeScVal,
      xdr.ScVal.scvString(params.name),
      xdr.ScVal.scvVoid(), // valid_until: None
      xdr.ScVal.scvVec([agentSignerScVal]),
      policiesMapScVal,
    ],
  });

  const rule = res.returnValue as { id: number };
  return { txHash: res.hash, contextRuleId: Number(rule.id) };
}

/**
 * Owner-authorized: approves a merchant address for an existing Agent Orbit (JIT Approval).
 */
export async function approveMerchantOnChain(params: {
  config: ApogeeNetworkConfig;
  feePayer: Keypair;
  ownerKeypair: Keypair;
  smartAccountId: string;
  contextRuleId: number;
  merchantAddress: string;
}): Promise<{ txHash: string }> {
  const res = await invokeAsVaultOwner({
    config: params.config,
    feePayer: params.feePayer,
    ownerKeypair: params.ownerKeypair,
    smartAccountId: params.smartAccountId,
    targetContractId: params.config.policyContractId,
    method: "add_merchant",
    args: [
      Address.fromString(params.smartAccountId).toScVal(),
      xdr.ScVal.scvU32(params.contextRuleId),
      Address.fromString(params.merchantAddress).toScVal(),
    ],
  });
  return { txHash: res.hash };
}

/**
 * Owner-authorized: removes a merchant address from an existing Agent Orbit allowlist.
 */
export async function removeMerchantOnChain(params: {
  config: ApogeeNetworkConfig;
  feePayer: Keypair;
  ownerKeypair: Keypair;
  smartAccountId: string;
  contextRuleId: number;
  merchantAddress: string;
}): Promise<{ txHash: string }> {
  const res = await invokeAsVaultOwner({
    config: params.config,
    feePayer: params.feePayer,
    ownerKeypair: params.ownerKeypair,
    smartAccountId: params.smartAccountId,
    targetContractId: params.config.policyContractId,
    method: "remove_merchant",
    args: [
      Address.fromString(params.smartAccountId).toScVal(),
      xdr.ScVal.scvU32(params.contextRuleId),
      Address.fromString(params.merchantAddress).toScVal(),
    ],
  });
  return { txHash: res.hash };
}

/**
 * Owner-authorized: updates daily cap and per-call cap on an existing Agent Orbit.
 */
export async function setLimitsOnChain(params: {
  config: ApogeeNetworkConfig;
  feePayer: Keypair;
  ownerKeypair: Keypair;
  smartAccountId: string;
  contextRuleId: number;
  dailyCapStroops: bigint;
  perCallCapStroops: bigint;
}): Promise<{ txHash: string }> {
  const res = await invokeAsVaultOwner({
    config: params.config,
    feePayer: params.feePayer,
    ownerKeypair: params.ownerKeypair,
    smartAccountId: params.smartAccountId,
    targetContractId: params.config.policyContractId,
    method: "set_limits",
    args: [
      Address.fromString(params.smartAccountId).toScVal(),
      xdr.ScVal.scvU32(params.contextRuleId),
      nativeToScVal(params.dailyCapStroops, { type: "i128" }),
      nativeToScVal(params.perCallCapStroops, { type: "i128" }),
    ],
  });
  return { txHash: res.hash };
}

/**
 * Owner-authorized: toggles the emergency kill-switch freeze on an Agent Orbit.
 */
export async function setOrbitFrozenOnChain(params: {
  config: ApogeeNetworkConfig;
  feePayer: Keypair;
  ownerKeypair: Keypair;
  smartAccountId: string;
  contextRuleId: number;
  frozen: boolean;
}): Promise<{ txHash: string }> {
  const res = await invokeAsVaultOwner({
    config: params.config,
    feePayer: params.feePayer,
    ownerKeypair: params.ownerKeypair,
    smartAccountId: params.smartAccountId,
    targetContractId: params.config.policyContractId,
    method: "set_frozen",
    args: [
      Address.fromString(params.smartAccountId).toScVal(),
      xdr.ScVal.scvU32(params.contextRuleId),
      xdr.ScVal.scvBool(params.frozen),
    ],
  });
  return { txHash: res.hash };
}

const SIMULATION_DUMMY_ACCOUNT = new Account(
  "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF",
  "0",
);

/**
 * Read-only Soroban simulation to fetch live OrbitStatus from ApogeePolicy.
 */
export async function getOrbitStatus(
  config: ApogeeNetworkConfig,
  smartAccountId: string,
  contextRuleId: number,
): Promise<OrbitStatus> {
  const server = new rpc.Server(config.rpcUrl);
  const policy = new Contract(config.policyContractId);
  const tx = new TransactionBuilder(SIMULATION_DUMMY_ACCOUNT, {
    fee: "100",
    networkPassphrase: config.networkPassphrase || Networks.TESTNET,
  })
    .addOperation(
      policy.call(
        "get_orbit_status",
        Address.fromString(smartAccountId).toScVal(),
        xdr.ScVal.scvU32(contextRuleId),
      ),
    )
    .setTimeout(30)
    .build();

  const sim = await server.simulateTransaction(tx);
  if (!rpc.Api.isSimulationSuccess(sim) || !sim.result?.retval) {
    throw new Error(`get_orbit_status failed: ${rpc.Api.isSimulationError(sim) ? sim.error : "no retval"}`);
  }

  const raw = scValToNative(sim.result.retval) as {
    daily_cap: bigint;
    per_call_cap: bigint;
    period_ledgers: number;
    spent_in_window: bigint;
    remaining_budget: bigint;
    enforce_allowlist: boolean;
    allowed_merchants: string[];
    expires_at: bigint;
    frozen: boolean;
  };

  return {
    dailyCap: raw.daily_cap.toString(),
    perCallCap: raw.per_call_cap.toString(),
    periodLedgers: Number(raw.period_ledgers),
    spentInWindow: raw.spent_in_window.toString(),
    remainingBudget: raw.remaining_budget.toString(),
    enforceAllowlist: Boolean(raw.enforce_allowlist),
    allowedMerchants: raw.allowed_merchants.map(String),
    expiresAt: Number(raw.expires_at),
    frozen: Boolean(raw.frozen),
  };
}

/**
 * Read-only balance query for any address on DemoUsdc (SEP-41).
 */
export async function getTokenBalance(
  config: ApogeeNetworkConfig,
  holderAddress: string,
): Promise<bigint> {
  const server = new rpc.Server(config.rpcUrl);
  const token = new Contract(config.demoUsdcContractId);
  const tx = new TransactionBuilder(SIMULATION_DUMMY_ACCOUNT, {
    fee: "100",
    networkPassphrase: config.networkPassphrase || Networks.TESTNET,
  })
    .addOperation(token.call("balance", Address.fromString(holderAddress).toScVal()))
    .setTimeout(30)
    .build();

  const sim = await server.simulateTransaction(tx);
  if (!rpc.Api.isSimulationSuccess(sim) || !sim.result?.retval) {
    throw new Error(`balance() failed: ${rpc.Api.isSimulationError(sim) ? sim.error : "no retval"}`);
  }
  return BigInt(scValToNative(sim.result.retval));
}
