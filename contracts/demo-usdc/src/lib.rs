#![no_std]

use soroban_sdk::{
    contract, contracterror, contractimpl, panic_with_error, Address, Env, MuxedAddress, String,
};
use stellar_tokens::fungible::{Base, FungibleToken};

/// Maximum amount mintable per single faucet call: 1,000.0000000 aUSDC (7 decimals).
const MAX_FAUCET_AMOUNT: i128 = 1_000_0000000;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum DemoUsdcError {
    InvalidAmount = 1,
    FaucetCapExceeded = 2,
}

#[contract]
pub struct DemoUsdc;

#[contractimpl]
impl DemoUsdc {
    pub fn __constructor(e: &Env) {
        Base::set_metadata(
            e,
            7,
            String::from_str(e, "Apogee Testnet USD"),
            String::from_str(e, "aUSDC"),
        );
    }

    /// Public Testnet faucet so judges and the 1-Click Sandbox can mint demo
    /// USD without external faucet throttling.
    pub fn faucet(e: &Env, to: Address, amount: i128) {
        if amount <= 0 {
            panic_with_error!(e, DemoUsdcError::InvalidAmount);
        }
        if amount > MAX_FAUCET_AMOUNT {
            panic_with_error!(e, DemoUsdcError::FaucetCapExceeded);
        }
        Base::mint(e, &to, amount);
    }
}

#[contractimpl(contracttrait)]
impl FungibleToken for DemoUsdc {
    type ContractType = Base;
}
