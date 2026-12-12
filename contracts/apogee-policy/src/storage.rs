use soroban_sdk::{contracttype, Address, Vec};

pub const DAY_IN_LEDGERS: u32 = 17_280;
pub const POLICY_EXTEND_AMOUNT: u32 = 30 * DAY_IN_LEDGERS;
pub const POLICY_TTL_THRESHOLD: u32 = POLICY_EXTEND_AMOUNT - DAY_IN_LEDGERS;
/// Mirrors OpenZeppelin's ledger entry size guard (~65 KiB mainnet cap).
pub const MAX_HISTORY_ENTRIES: u32 = 815;
pub const MAX_MERCHANTS: u32 = 64;

#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct ApogeeInstallParams {
    /// Maximum cumulative spend in a rolling `period_ledgers` window (stroops).
    pub daily_cap: i128,
    /// Maximum single-request spend (stroops).
    pub per_call_cap: i128,
    /// Rolling window duration in ledgers (17,280 ≈ 24h on Stellar).
    pub period_ledgers: u32,
    /// When true, destination `to` must exist in `allowed_merchants`.
    pub enforce_allowlist: bool,
    /// Initial approved merchant addresses.
    pub allowed_merchants: Vec<Address>,
    /// Optional Unix timestamp expiry (0 = no timestamp expiry).
    pub expires_at: u64,
}

#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct SpendEntry {
    pub amount: i128,
    pub ledger_sequence: u32,
}

#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct OrbitConfig {
    pub daily_cap: i128,
    pub per_call_cap: i128,
    pub period_ledgers: u32,
    pub enforce_allowlist: bool,
    pub allowed_merchants: Vec<Address>,
    pub expires_at: u64,
    pub frozen: bool,
    pub spending_history: Vec<SpendEntry>,
    pub cached_total_spent: i128,
}

#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct OrbitStatus {
    pub daily_cap: i128,
    pub per_call_cap: i128,
    pub period_ledgers: u32,
    pub spent_in_window: i128,
    pub remaining_budget: i128,
    pub enforce_allowlist: bool,
    pub allowed_merchants: Vec<Address>,
    pub expires_at: u64,
    pub frozen: bool,
}

#[contracttype]
#[derive(Clone, Debug)]
pub enum StorageKey {
    Orbit(Address, u32),
}
