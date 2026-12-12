export type PaymentProtocol = "x402" | "mpp";

export interface SandboxOrbitSummary {
  name: string;
  smartAccountId: string;
  contextRuleId: number;
  agentPublicKey: string;
  createdAt: string;
}

export interface HealthResponse {
  ok: boolean;
  network: string;
  protocols?: PaymentProtocol[];
  settlementMode: "openzeppelin-channels" | "testnet-sponsor-fallback";
  contracts: {
    policy: string;
    verifier: string;
    demoUsdc: string;
    defaultVault: string;
  };
  merchants: {
    approved: string;
    blocked: string;
  };
  activeSandbox: SandboxOrbitSummary | null;
  orbits: SandboxOrbitSummary[];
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

export interface OrbitSnapshot {
  smartAccount: string;
  contextRuleId: number;
  orbitName?: string;
  cliSnippet?: string | null;
  orbit: OrbitStatus;
  balances: {
    vault: string;
    merchantApproved: string;
    merchantBlocked: string;
  };
}

export interface TelemetryEvent {
  id: string;
  timestamp: string;
  protocol?: PaymentProtocol;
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

export function formatUsdc(stroops: string | number | bigint): string {
  const value = BigInt(stroops || "0");
  const whole = value / 10_000_000n;
  const frac = (value % 10_000_000n).toString().padStart(7, "0").slice(0, 2);
  return `${whole}.${frac}`;
}

export function shortAddr(addr: string): string {
  if (!addr || addr.length <= 12) return addr;
  return `${addr.slice(0, 6)}…${addr.slice(-6)}`;
}
