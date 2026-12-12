use soroban_sdk::{contractevent, Address};

#[contractevent]
#[derive(Clone, Debug)]
pub struct ApogeeInstalled {
    #[topic]
    pub smart_account: Address,
    pub context_rule_id: u32,
    pub daily_cap: i128,
    pub per_call_cap: i128,
    pub period_ledgers: u32,
    pub enforce_allowlist: bool,
    pub expires_at: u64,
}

#[contractevent]
#[derive(Clone, Debug)]
pub struct ApogeeSpendEnforced {
    #[topic]
    pub smart_account: Address,
    pub context_rule_id: u32,
    pub merchant: Address,
    pub amount: i128,
    pub spent_in_window: i128,
    pub daily_cap: i128,
    pub remaining_budget: i128,
}

#[contractevent]
#[derive(Clone, Debug)]
pub struct ApogeeMerchantUpdated {
    #[topic]
    pub smart_account: Address,
    pub context_rule_id: u32,
    pub merchant: Address,
    pub allowed: bool,
}

#[contractevent]
#[derive(Clone, Debug)]
pub struct ApogeeLimitsUpdated {
    #[topic]
    pub smart_account: Address,
    pub context_rule_id: u32,
    pub daily_cap: i128,
    pub per_call_cap: i128,
}

#[contractevent]
#[derive(Clone, Debug)]
pub struct ApogeeFreezeToggled {
    #[topic]
    pub smart_account: Address,
    pub context_rule_id: u32,
    pub frozen: bool,
}

#[contractevent]
#[derive(Clone, Debug)]
pub struct ApogeeUninstalled {
    #[topic]
    pub smart_account: Address,
    pub context_rule_id: u32,
}
