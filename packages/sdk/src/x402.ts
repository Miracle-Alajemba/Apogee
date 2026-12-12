import { Keypair, rpc } from "@stellar/stellar-sdk";
import { buildTransferHostFunction, signSmartAccountAuthEntry } from "./auth.js";
import { ParsedApogeeError, parseApogeeError } from "./errors.js";

export type PaymentProtocol = "x402" | "mpp";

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

export interface MppChargeRequest {
  amount: string;
  asset: string;
  recipient: string;
  network: string;
  description?: string;
}

export interface MppPaymentCredential {
  challengeId: string;
  method: "stellar";
  intent: "charge";
  payload: {
    func: string;
    auth: string[];
    smartAccount: string;
    contextRuleId: number;
    asset: string;
    recipient: string;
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
  protocol?: PaymentProtocol;
  data: T | null;
  challenge?: X402PaymentRequirement;
  settlement?: {
    txHash: string;
    explorerUrl: string;
    settlementMode: string;
    amount: string;
    payTo: string;
    protocol: PaymentProtocol;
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

export function encodeBase64UrlJson(obj: unknown): string {
  return Buffer.from(JSON.stringify(obj), "utf8").toString("base64url");
}

export function decodeBase64UrlJson<T = unknown>(value: string): T {
  const json = Buffer.from(value, "base64url").toString("utf8");
  return JSON.parse(json) as T;
}

/**
 * Formats an HTTP `WWW-Authenticate: Payment ...` header per the Machine Payments Protocol (MPP).
 */
export function buildMppAuthenticateHeader(params: {
  challengeId: string;
  realm: string;
  request: MppChargeRequest;
}): string {
  const encodedReq = encodeBase64UrlJson(params.request);
  return `Payment id="${params.challengeId}", realm="${params.realm}", method="stellar", intent="charge", request="${encodedReq}"`;
}

/**
 * Parses an HTTP `WWW-Authenticate: Payment ...` MPP challenge header.
 */
export function parseMppAuthenticateHeader(headerValue: string): {
  challengeId: string;
  realm: string;
  method: string;
  intent: string;
  request: MppChargeRequest;
} | null {
  if (!headerValue.trim().toLowerCase().startsWith("payment ")) return null;
  const params: Record<string, string> = {};
  const regex = /(\w+)="([^"]*)"/g;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(headerValue)) !== null) {
    params[m[1]] = m[2];
  }
  if (!params.id || !params.request) return null;
  const request = decodeBase64UrlJson<MppChargeRequest>(params.request);
  return {
    challengeId: params.id,
    realm: params.realm || "apogee",
    method: params.method || "stellar",
    intent: params.intent || "charge",
    request,
  };
}

/**
 * Performs an HTTP request to either an `x402` v2 OR an `MPP` (`WWW-Authenticate: Payment`)
 * protected endpoint using an Apogee Smart Account's scoped agent session key
 * (zero XLM required by the agent).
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

  // 2) Auto-detect protocol: MPP (`WWW-Authenticate: Payment ...`) vs x402 (`PAYMENT-REQUIRED`)
  const wwwAuth = initialRes.headers.get("www-authenticate");
  const mppChallenge = wwwAuth ? parseMppAuthenticateHeader(wwwAuth) : null;

  let protocol: PaymentProtocol;
  let requirement: X402PaymentRequirement;

  if (mppChallenge) {
    protocol = "mpp";
    requirement = {
      scheme: "exact",
      network: mppChallenge.request.network,
      asset: mppChallenge.request.asset,
      amount: mppChallenge.request.amount,
      payTo: mppChallenge.request.recipient,
      resource: url,
      description: mppChallenge.request.description,
    };
  } else {
    protocol = "x402";
    const reqHeader = initialRes.headers.get("payment-required");
    const challengeBody: X402ChallengeBody | null = reqHeader
      ? decodeX402Header<X402ChallengeBody>(reqHeader)
      : await safeJson<X402ChallengeBody>(initialRes);

    const req0 = challengeBody?.accepts?.[0];
    if (!req0) {
      return {
        status: 402,
        ok: false,
        paid: false,
        data: null,
        rawError: "Received HTTP 402 without a valid x402 v2 or MPP payment challenge.",
      };
    }
    requirement = req0;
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

  // 4) Attach protocol-specific payment proof header and retry
  const headers = new Headers(init.headers);
  if (protocol === "mpp" && mppChallenge) {
    const credential: MppPaymentCredential = {
      challengeId: mppChallenge.challengeId,
      method: "stellar",
      intent: "charge",
      payload: {
        func: hostFunctionXdr,
        auth: [authEntryXdr],
        smartAccount: session.smartAccountId,
        contextRuleId: session.contextRuleId,
        asset: requirement.asset,
        recipient: requirement.payTo,
        amount: requirement.amount,
      },
    };
    headers.set("Authorization", `Payment ${encodeBase64UrlJson(credential)}`);
  } else {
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
    headers.set("PAYMENT-SIGNATURE", encodeX402Header(proof));
  }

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
      protocol,
      data: body as T | null,
      challenge: requirement,
      policyError,
      rawError: errText,
    };
  }

  const mppReceiptHeader = paidRes.headers.get("payment-receipt");
  const x402RespHeader = paidRes.headers.get("payment-response");
  const settlementMeta = mppReceiptHeader
    ? decodeBase64UrlJson<{ txHash: string; settlementMode: string }>(mppReceiptHeader)
    : x402RespHeader
      ? decodeX402Header<{ txHash: string; settlementMode: string }>(x402RespHeader)
      : (body?._settlement as { txHash?: string; settlementMode?: string } | undefined);

  const txHash = settlementMeta?.txHash ?? "";
  return {
    status: paidRes.status,
    ok: true,
    paid: true,
    protocol,
    data: body as T,
    challenge: requirement,
    settlement: txHash
      ? {
          txHash,
          explorerUrl: `https://stellar.expert/explorer/testnet/tx/${txHash}`,
          settlementMode: settlementMeta?.settlementMode ?? "openzeppelin-channels",
          amount: requirement.amount,
          payTo: requirement.payTo,
          protocol,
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
