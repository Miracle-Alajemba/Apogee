import { Keypair, rpc } from "@stellar/stellar-sdk";
import { buildTransferHostFunction, signSmartAccountAuthEntry } from "./auth.js";
import { ParsedApogeeError, parseApogeeError } from "./errors.js";

export interface X402PaymentRequirement {
  scheme: "exact";
  network: string;
  asset: string;
  amount: string;
  payTo: string;
  resource: string;
  description?: string;
  maxTimeoutSeconds?: number;
}

export interface X402ChallengeBody {
  x402Version: 2;
  accepts: X402PaymentRequirement[];
  error?: string;
}

export interface X402PaymentProof {
  x402Version: 2;
  scheme: "exact";
  network: string;
  payload: {
    func: string;
    auth: string[];
    smartAccount: string;
    contextRuleId: number;
    asset: string;
    payTo: string;
    amount: string;
  };
}

export interface ApogeeAgentSession {
  rpcUrl: string;
  networkPassphrase: string;
  smartAccountId: string;
  verifierContractId: string;
  agentSecretKey: string;
  contextRuleId: number;
}

export interface ApogeeFetchResult<T = unknown> {
  status: number;
  ok: boolean;
  paid: boolean;
  data: T | null;
  challenge?: X402PaymentRequirement;
  settlement?: {
    txHash: string;
    explorerUrl: string;
    settlementMode: string;
    amount: string;
    payTo: string;
  };
  policyError?: ParsedApogeeError | null;
  rawError?: string;
}

export function encodeX402Header(obj: unknown): string {
  return Buffer.from(JSON.stringify(obj), "utf8").toString("base64");
}

export function decodeX402Header<T = unknown>(headerValue: string): T {
  const json = Buffer.from(headerValue, "base64").toString("utf8");
  return JSON.parse(json) as T;
}

/**
 * Performs an HTTP request to an x402-protected endpoint using an Apogee
 * Smart Account's scoped agent session key (zero XLM required by the agent).
 */
export async function apogeeFetch<T = unknown>(
  url: string,
  session: ApogeeAgentSession,
  init: RequestInit = {},
): Promise<ApogeeFetchResult<T>> {
  // 1) Initial request (expect 200 if free or 402 Payment Required)
  const initialRes = await fetch(url, init);
  if (initialRes.status !== 402) {
    const data = await safeJson<T>(initialRes);
    return { status: initialRes.status, ok: initialRes.ok, paid: false, data };
  }

  // 2) Parse x402 v2 challenge from PAYMENT-REQUIRED header or JSON body
  const reqHeader = initialRes.headers.get("payment-required");
  const challengeBody: X402ChallengeBody | null = reqHeader
    ? decodeX402Header<X402ChallengeBody>(reqHeader)
    : await safeJson<X402ChallengeBody>(initialRes);

  const requirement = challengeBody?.accepts?.[0];
  if (!requirement) {
    return {
      status: 402,
      ok: false,
      paid: false,
      data: null,
      rawError: "Received HTTP 402 without a valid x402 v2 payment requirement.",
    };
  }

  // 3) Build SEP-41 transfer(smartAccount -> payTo, amount) and sign detached AuthEntry
  const server = new rpc.Server(session.rpcUrl);
  const latestLedger = (await server.getLatestLedger()).sequence;
  const expirationLedger = latestLedger + 60;

  const { hostFunctionXdr, rootInvocation } = buildTransferHostFunction(
    requirement.asset,
    session.smartAccountId,
    requirement.payTo,
    BigInt(requirement.amount),
  );

  const agentKeypair = Keypair.fromSecret(session.agentSecretKey);
  const { authEntryXdr } = signSmartAccountAuthEntry({
    smartAccountId: session.smartAccountId,
    verifierContractId: session.verifierContractId,
    signerKeypair: agentKeypair,
    contextRuleId: session.contextRuleId,
    rootInvocation,
    networkPassphrase: session.networkPassphrase,
    expirationLedger,
  });

  const proof: X402PaymentProof = {
    x402Version: 2,
    scheme: "exact",
    network: requirement.network,
    payload: {
      func: hostFunctionXdr,
      auth: [authEntryXdr],
      smartAccount: session.smartAccountId,
      contextRuleId: session.contextRuleId,
      asset: requirement.asset,
      payTo: requirement.payTo,
      amount: requirement.amount,
    },
  };

  // 4) Retry with PAYMENT-SIGNATURE header
  const headers = new Headers(init.headers);
  headers.set("PAYMENT-SIGNATURE", encodeX402Header(proof));

  const paidRes = await fetch(url, { ...init, headers });
  const body = await safeJson<Record<string, unknown>>(paidRes);

  if (!paidRes.ok) {
    const errText =
      (body && typeof body.error === "string" ? body.error : undefined) ||
      JSON.stringify(body ?? {});
    const policyError =
      (body && body.policyError ? (body.policyError as ParsedApogeeError) : null) ||
      parseApogeeError(errText);

    return {
      status: paidRes.status,
      ok: false,
      paid: false,
      data: body as T | null,
      challenge: requirement,
      policyError,
      rawError: errText,
    };
  }

  const paymentRespHeader = paidRes.headers.get("payment-response");
  const settlementMeta = paymentRespHeader
    ? decodeX402Header<{ txHash: string; settlementMode: string }>(paymentRespHeader)
    : (body?._settlement as { txHash?: string; settlementMode?: string } | undefined);

  const txHash = settlementMeta?.txHash ?? "";
  return {
    status: paidRes.status,
    ok: true,
    paid: true,
    data: body as T,
    challenge: requirement,
    settlement: txHash
      ? {
          txHash,
          explorerUrl: `https://stellar.expert/explorer/testnet/tx/${txHash}`,
          settlementMode: settlementMeta?.settlementMode ?? "openzeppelin-channels",
          amount: requirement.amount,
          payTo: requirement.payTo,
        }
      : undefined,
  };
}

async function safeJson<T>(res: Response): Promise<T | null> {
  try {
    return (await res.json()) as T;
  } catch {
    return null;
  }
}
