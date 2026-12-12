#![no_std]

pub mod events;
pub mod storage;

#[cfg(test)]
mod test;

use soroban_sdk::{
    auth::{Context, ContractContext},
    contract, contracterror, contractimpl, panic_with_error, symbol_short, Address, Env,
    TryFromVal, Vec,
};
use stellar_accounts::{
    policies::Policy,
    smart_account::{ContextRule, ContextRuleType, Signer},
};

use crate::{
    events::{
        ApogeeFreezeToggled, ApogeeInstalled, ApogeeLimitsUpdated, ApogeeMerchantUpdated,
        ApogeeSpendEnforced, ApogeeUninstalled,
    },
    storage::{
        ApogeeInstallParams, OrbitConfig, OrbitStatus, SpendEntry, StorageKey,
        MAX_HISTORY_ENTRIES, MAX_MERCHANTS, POLICY_EXTEND_AMOUNT, POLICY_TTL_THRESHOLD,
    },
};

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum ApogeeError {
    OrbitFrozen = 4001,
    SessionExpired = 4002,
    PerCallCapExceeded = 4003,
    DailyApogeeExceeded = 4004,
    MerchantNotAllowed = 4005,
    UnauthorizedContext = 4006,
    InvalidAmount = 4007,
    HistoryCapacityExceeded = 4008,
    NotInstalled = 4009,
    AlreadyInstalled = 4010,
    InvalidConfig = 4011,
    OnlyCallContractAllowed = 4012,
    MerchantListFull = 4013,
}

#[contract]
pub struct ApogeePolicy;

#[contractimpl]
impl Policy for ApogeePolicy {
    type AccountParams = ApogeeInstallParams;

    fn install(
        e: &Env,
        install_params: ApogeeInstallParams,
        context_rule: ContextRule,
        smart_account: Address,
    ) {
        smart_account.require_auth();

        match context_rule.context_type {
            ContextRuleType::CallContract(_) => {}
            _ => panic_with_error!(e, ApogeeError::OnlyCallContractAllowed),
        }

        validate_limits(e, install_params.daily_cap, install_params.per_call_cap);
        if install_params.period_ledgers == 0 {
            panic_with_error!(e, ApogeeError::InvalidConfig);
        }
        if install_params.allowed_merchants.len() > MAX_MERCHANTS {
            panic_with_error!(e, ApogeeError::MerchantListFull);
        }

        let key = StorageKey::Orbit(smart_account.clone(), context_rule.id);
        if e.storage().persistent().has(&key) {
            panic_with_error!(e, ApogeeError::AlreadyInstalled);
        }

        let deduped = dedupe_merchants(e, &install_params.allowed_merchants);
        let config = OrbitConfig {
            daily_cap: install_params.daily_cap,
            per_call_cap: install_params.per_call_cap,
            period_ledgers: install_params.period_ledgers,
            enforce_allowlist: install_params.enforce_allowlist,
            allowed_merchants: deduped,
            expires_at: install_params.expires_at,
            frozen: false,
            spending_history: Vec::new(e),
            cached_total_spent: 0,
        };

        e.storage().persistent().set(&key, &config);
        e.storage()
            .persistent()
            .extend_ttl(&key, POLICY_TTL_THRESHOLD, POLICY_EXTEND_AMOUNT);

        ApogeeInstalled {
            smart_account,
            context_rule_id: context_rule.id,
            daily_cap: config.daily_cap,
            per_call_cap: config.per_call_cap,
            period_ledgers: config.period_ledgers,
            enforce_allowlist: config.enforce_allowlist,
            expires_at: config.expires_at,
        }
        .publish(e);
    }

    fn enforce(
        e: &Env,
        context: Context,
        authenticated_signers: Vec<Signer>,
        context_rule: ContextRule,
        smart_account: Address,
    ) {
        smart_account.require_auth();

        if authenticated_signers.is_empty() {
            panic_with_error!(e, ApogeeError::UnauthorizedContext);
        }

        let key = StorageKey::Orbit(smart_account.clone(), context_rule.id);
        let mut config = load_orbit(e, &key);

        if config.frozen {
            panic_with_error!(e, ApogeeError::OrbitFrozen);
        }

        if config.expires_at > 0 && e.ledger().timestamp() > config.expires_at {
            panic_with_error!(e, ApogeeError::SessionExpired);
        }

        let (merchant, amount) = match context {
            Context::Contract(ContractContext { fn_name, args, .. }) => {
                if fn_name != symbol_short!("transfer") {
                    panic_with_error!(e, ApogeeError::UnauthorizedContext);
                }
                let to_val = args
                    .get(1)
                    .unwrap_or_else(|| panic_with_error!(e, ApogeeError::UnauthorizedContext));
                let amount_val = args
                    .get(2)
                    .unwrap_or_else(|| panic_with_error!(e, ApogeeError::UnauthorizedContext));

                let merchant = Address::try_from_val(e, &to_val)
                    .unwrap_or_else(|_| panic_with_error!(e, ApogeeError::UnauthorizedContext));
                let amount = i128::try_from_val(e, &amount_val)
                    .unwrap_or_else(|_| panic_with_error!(e, ApogeeError::InvalidAmount));
                (merchant, amount)
            }
            _ => panic_with_error!(e, ApogeeError::UnauthorizedContext),
        };

        if amount < 0 {
            panic_with_error!(e, ApogeeError::InvalidAmount);
        }

        if config.enforce_allowlist && !contains_merchant(&config.allowed_merchants, &merchant) {
            panic_with_error!(e, ApogeeError::MerchantNotAllowed);
        }

        if amount == 0 {
            return;
        }

        if amount > config.per_call_cap {
            panic_with_error!(e, ApogeeError::PerCallCapExceeded);
        }

        let current_ledger = e.ledger().sequence();
        let removed = evict_expired_entries(
            &mut config.spending_history,
            current_ledger,
            config.period_ledgers,
        );
        config.cached_total_spent -= removed;

        let new_total = config
            .cached_total_spent
            .checked_add(amount)
            .unwrap_or_else(|| panic_with_error!(e, ApogeeError::DailyApogeeExceeded));

        if new_total > config.daily_cap {
            panic_with_error!(e, ApogeeError::DailyApogeeExceeded);
        }

        if config.spending_history.len() >= MAX_HISTORY_ENTRIES {
            panic_with_error!(e, ApogeeError::HistoryCapacityExceeded);
        }

        config.spending_history.push_back(SpendEntry {
            amount,
            ledger_sequence: current_ledger,
        });
        config.cached_total_spent = new_total;

        e.storage().persistent().set(&key, &config);
        e.storage()
            .persistent()
            .extend_ttl(&key, POLICY_TTL_THRESHOLD, POLICY_EXTEND_AMOUNT);

        let remaining = config.daily_cap - config.cached_total_spent;
        ApogeeSpendEnforced {
            smart_account,
            context_rule_id: context_rule.id,
            merchant,
            amount,
            spent_in_window: config.cached_total_spent,
            daily_cap: config.daily_cap,
            remaining_budget: remaining,
        }
        .publish(e);
    }

    fn uninstall(e: &Env, context_rule: ContextRule, smart_account: Address) {
        smart_account.require_auth();

        let key = StorageKey::Orbit(smart_account.clone(), context_rule.id);
        if !e.storage().persistent().has(&key) {
            panic_with_error!(e, ApogeeError::NotInstalled);
        }
        e.storage().persistent().remove(&key);

        ApogeeUninstalled {
            smart_account,
            context_rule_id: context_rule.id,
        }
        .publish(e);
    }
}

#[contractimpl]
impl ApogeePolicy {
    /// Owner-authorized: approves a merchant destination address (powers JIT approval).
    pub fn add_merchant(
        e: &Env,
        smart_account: Address,
        context_rule_id: u32,
        merchant: Address,
    ) {
        smart_account.require_auth();

        let key = StorageKey::Orbit(smart_account.clone(), context_rule_id);
        let mut config = load_orbit(e, &key);

        if !contains_merchant(&config.allowed_merchants, &merchant) {
            if config.allowed_merchants.len() >= MAX_MERCHANTS {
                panic_with_error!(e, ApogeeError::MerchantListFull);
            }
            config.allowed_merchants.push_back(merchant.clone());
            e.storage().persistent().set(&key, &config);
        }

        ApogeeMerchantUpdated {
            smart_account,
            context_rule_id,
            merchant,
            allowed: true,
        }
        .publish(e);
    }

    /// Owner-authorized: removes a merchant destination address from the allowlist.
    pub fn remove_merchant(
        e: &Env,
        smart_account: Address,
        context_rule_id: u32,
        merchant: Address,
    ) {
        smart_account.require_auth();

        let key = StorageKey::Orbit(smart_account.clone(), context_rule_id);
        let mut config = load_orbit(e, &key);

        let mut updated = Vec::new(e);
        for m in config.allowed_merchants.iter() {
            if m != merchant {
                updated.push_back(m);
            }
        }
        config.allowed_merchants = updated;
        e.storage().persistent().set(&key, &config);

        ApogeeMerchantUpdated {
            smart_account,
            context_rule_id,
            merchant,
            allowed: false,
        }
        .publish(e);
    }

    /// Owner-authorized: updates daily cap and per-call cap.
    pub fn set_limits(
        e: &Env,
        smart_account: Address,
        context_rule_id: u32,
        daily_cap: i128,
        per_call_cap: i128,
    ) {
        smart_account.require_auth();
        validate_limits(e, daily_cap, per_call_cap);

        let key = StorageKey::Orbit(smart_account.clone(), context_rule_id);
        let mut config = load_orbit(e, &key);
        config.daily_cap = daily_cap;
        config.per_call_cap = per_call_cap;
        e.storage().persistent().set(&key, &config);

        ApogeeLimitsUpdated {
            smart_account,
            context_rule_id,
            daily_cap,
            per_call_cap,
        }
        .publish(e);
    }

    /// Owner-authorized: emergency kill-switch to freeze/unfreeze an agent orbit.
    pub fn set_frozen(e: &Env, smart_account: Address, context_rule_id: u32, frozen: bool) {
        smart_account.require_auth();

        let key = StorageKey::Orbit(smart_account.clone(), context_rule_id);
        let mut config = load_orbit(e, &key);
        config.frozen = frozen;
        e.storage().persistent().set(&key, &config);

        ApogeeFreezeToggled {
            smart_account,
            context_rule_id,
            frozen,
        }
        .publish(e);
    }

    /// Owner-authorized: toggles strict merchant allowlist enforcement.
    pub fn set_enforce_allowlist(
        e: &Env,
        smart_account: Address,
        context_rule_id: u32,
        enforce: bool,
    ) {
        smart_account.require_auth();

        let key = StorageKey::Orbit(smart_account.clone(), context_rule_id);
        let mut config = load_orbit(e, &key);
        config.enforce_allowlist = enforce;
        e.storage().persistent().set(&key, &config);
    }

    /// Read-only view: returns live rolling-window spend and remaining budget.
    pub fn get_orbit_status(
        e: &Env,
        smart_account: Address,
        context_rule_id: u32,
    ) -> OrbitStatus {
        let key = StorageKey::Orbit(smart_account, context_rule_id);
        let config = load_orbit(e, &key);
        let current_ledger = e.ledger().sequence();
        let spent_in_window = active_spent(&config, current_ledger);
        let remaining_budget = if config.daily_cap > spent_in_window {
            config.daily_cap - spent_in_window
        } else {
            0
        };

        OrbitStatus {
            daily_cap: config.daily_cap,
            per_call_cap: config.per_call_cap,
            period_ledgers: config.period_ledgers,
            spent_in_window,
            remaining_budget,
            enforce_allowlist: config.enforce_allowlist,
            allowed_merchants: config.allowed_merchants,
            expires_at: config.expires_at,
            frozen: config.frozen,
        }
    }

    /// Read-only view: checks whether a merchant address is approved for this orbit.
    pub fn is_merchant_allowed(
        e: &Env,
        smart_account: Address,
        context_rule_id: u32,
        merchant: Address,
    ) -> bool {
        let key = StorageKey::Orbit(smart_account, context_rule_id);
        let config = load_orbit(e, &key);
        !config.enforce_allowlist || contains_merchant(&config.allowed_merchants, &merchant)
    }
}

fn load_orbit(e: &Env, key: &StorageKey) -> OrbitConfig {
    e.storage()
        .persistent()
        .get(key)
        .inspect(|_| {
            e.storage()
                .persistent()
                .extend_ttl(key, POLICY_TTL_THRESHOLD, POLICY_EXTEND_AMOUNT);
        })
        .unwrap_or_else(|| panic_with_error!(e, ApogeeError::NotInstalled))
}

fn validate_limits(e: &Env, daily_cap: i128, per_call_cap: i128) {
    if daily_cap <= 0 || per_call_cap <= 0 || per_call_cap > daily_cap {
        panic_with_error!(e, ApogeeError::InvalidConfig);
    }
}

fn contains_merchant(list: &Vec<Address>, target: &Address) -> bool {
    for addr in list.iter() {
        if &addr == target {
            return true;
        }
    }
    false
}

fn dedupe_merchants(e: &Env, merchants: &Vec<Address>) -> Vec<Address> {
    let mut result = Vec::new(e);
    for m in merchants.iter() {
        if !contains_merchant(&result, &m) {
            result.push_back(m);
        }
    }
    result
}

fn evict_expired_entries(
    history: &mut Vec<SpendEntry>,
    current_ledger: u32,
    period_ledgers: u32,
) -> i128 {
    let cutoff = current_ledger.saturating_sub(period_ledgers);
    let mut removed: i128 = 0;

    while let Some(front) = history.first() {
        if front.ledger_sequence <= cutoff {
            removed += front.amount;
            history.pop_front();
        } else {
            break;
        }
    }
    removed
}

fn active_spent(config: &OrbitConfig, current_ledger: u32) -> i128 {
    let cutoff = current_ledger.saturating_sub(config.period_ledgers);
    let mut expired: i128 = 0;
    for entry in config.spending_history.iter() {
        if entry.ledger_sequence <= cutoff {
            expired += entry.amount;
        } else {
            break;
        }
    }
    config.cached_total_spent - expired
}
