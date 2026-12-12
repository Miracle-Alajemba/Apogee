export const APOGEE_ERROR_CODES: Record<number, { name: string; description: string }> = {
  4001: {
    name: "OrbitFrozen",
    description: "Agent orbit is frozen by the vault owner (emergency kill-switch active).",
  },
  4002: {
    name: "SessionExpired",
    description: "Agent session has passed its on-chain expiration timestamp.",
  },
  4003: {
    name: "PerCallCapExceeded",
    description: "Requested payment exceeds the agent's maximum per-request ceiling.",
  },
  4004: {
    name: "DailyApogeeExceeded",
    description: "Requested payment exceeds the agent's rolling 24-hour Apogee budget cap.",
  },
  4005: {
    name: "MerchantNotAllowed",
    description: "Destination merchant address is not on the smart account's on-chain allowlist.",
  },
  4006: {
    name: "UnauthorizedContext",
    description: "Policy only permits SEP-41 token transfer() calls with valid arguments.",
  },
  4007: {
    name: "InvalidAmount",
    description: "Transfer amount must be non-negative.",
  },
  4008: {
    name: "HistoryCapacityExceeded",
    description: "Rolling spend history buffer reached maximum capacity.",
  },
  4009: {
    name: "NotInstalled",
    description: "ApogeePolicy is not installed on this smart account context rule.",
  },
  4010: {
    name: "AlreadyInstalled",
    description: "ApogeePolicy is already installed on this context rule.",
  },
  4011: {
    name: "InvalidConfig",
    description: "Invalid ApogeePolicy configuration (caps or rolling period).",
  },
  4012: {
    name: "OnlyCallContractAllowed",
    description: "ApogeePolicy can only be attached to CallContract context rules.",
  },
  4013: {
    name: "MerchantListFull",
    description: "Maximum merchant allowlist capacity reached.",
  },
};

export interface ParsedApogeeError {
  code: number;
  name: string;
  description: string;
  raw: string;
}

/**
 * Extracts deterministic ApogeePolicy contract error codes (#4001-#4013) from
 * Soroban RPC simulation errors or OpenZeppelin Channels execution errors.
 */
export function parseApogeeError(err: unknown): ParsedApogeeError | null {
  const raw = typeof err === "string" ? err : err instanceof Error ? err.message : JSON.stringify(err);
  const match = raw.match(/Error\(Contract,\s*#(\d+)\)/);
  if (!match) return null;
  const code = Number(match[1]);
  const known = APOGEE_ERROR_CODES[code];
  if (!known) return null;
  return {
    code,
    name: known.name,
    description: known.description,
    raw,
  };
}

export function formatUsdc(stroops: bigint | string | number): string {
  const value = typeof stroops === "bigint" ? stroops : BigInt(stroops);
  const negative = value < 0n;
  const abs = negative ? -value : value;
  const whole = abs / 10_000_000n;
  const frac = (abs % 10_000_000n).toString().padStart(7, "0").slice(0, 2);
  return `${negative ? "-" : ""}${whole}.${frac}`;
}
