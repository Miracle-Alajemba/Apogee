extern crate std;

use apogee_account::{ApogeeAccount, ApogeeAccountClient};
use demo_usdc::{DemoUsdc, DemoUsdcClient};
use ed25519_dalek::{Signer as DalekSigner, SigningKey};
use ed25519_verifier::Ed25519Verifier;
use soroban_sdk::{
    auth::{Context, ContractContext},
    map, symbol_short,
    testutils::{Address as _, Ledger},
    vec,
    xdr::{
        Hash as XdrHash, HashIdPreimage, HashIdPreimageSorobanAuthorization, InvokeContractArgs,
        Limits, ScSymbol, ScVal, SorobanAddressCredentials, SorobanAuthorizationEntry,
        SorobanAuthorizedFunction, SorobanAuthorizedInvocation, SorobanCredentials, VecM, WriteXdr,
    },
    Address, Bytes, BytesN, Env, Error as SorobanError, IntoVal, Map, String, TryFromVal, Val, Vec,
};
use stellar_accounts::smart_account::{
    AuthDigestPreimage, AuthPayload, ContextRule, ContextRuleType, Signer,
};

use crate::{
    storage::{ApogeeInstallParams, DAY_IN_LEDGERS},
    ApogeeError, ApogeePolicy, ApogeePolicyClient,
};

const ONE_USDC: i128 = 1_0000000;
const OWNER_SK: [u8; 32] = [7u8; 32];
const AGENT_SK: [u8; 32] = [42u8; 32];

fn make_rule(e: &Env, id: u32, token: &Address, signer: &Signer) -> ContextRule {
    ContextRule {
        id,
        context_type: ContextRuleType::CallContract(token.clone()),
        name: String::from_str(e, "agent-orbit"),
        signers: vec![e, signer.clone()],
        signer_ids: vec![e, 0u32],
        policies: Vec::new(e),
        policy_ids: Vec::new(e),
        valid_until: None,
    }
}

fn contract_err(err: ApogeeError) -> SorobanError {
    SorobanError::from_contract_error(err as u32)
}

fn transfer_context(
    e: &Env,
    token: &Address,
    from: &Address,
    to: &Address,
    amount: i128,
) -> Context {
    Context::Contract(ContractContext {
        contract: token.clone(),
        fn_name: symbol_short!("transfer"),
        args: vec![
            e,
            from.into_val(e),
            to.into_val(e),
            amount.into_val(e),
        ],
    })
}

fn setup_unit() -> (
    Env,
    ApogeePolicyClient<'static>,
    Address,
    Address,
    Address,
    Address,
    Signer,
    ContextRule,
) {
    let e = Env::default();
    e.mock_all_auths();
    e.ledger().set_sequence_number(100);
    e.ledger().set_timestamp(1_700_000_000);

    let policy_id = e.register(ApogeePolicy, ());
    let client = ApogeePolicyClient::new(&e, &policy_id);
    let smart_account = Address::generate(&e);
    let token = Address::generate(&e);
    let merchant_ok = Address::generate(&e);
    let merchant_bad = Address::generate(&e);
    let signer = Signer::Delegated(Address::generate(&e));
    let rule = make_rule(&e, 1, &token, &signer);

    let params = ApogeeInstallParams {
        daily_cap: ONE_USDC,          // 1.00 USDC / 24h
        per_call_cap: ONE_USDC / 2,   // 0.50 USDC / call
        period_ledgers: DAY_IN_LEDGERS,
        enforce_allowlist: true,
        allowed_merchants: vec![&e, merchant_ok.clone()],
        expires_at: 1_700_086_400,
    };

    client.install(&params, &rule, &smart_account);

    (
        e,
        client,
        smart_account,
        token,
        merchant_ok,
        merchant_bad,
        signer,
        rule,
    )
}

#[test]
fn install_and_status_succeeds() {
    let (e, client, sa, _token, merchant_ok, merchant_bad, _signer, rule) = setup_unit();

    let status = client.get_orbit_status(&sa, &rule.id);
    assert_eq!(status.daily_cap, ONE_USDC);
    assert_eq!(status.per_call_cap, ONE_USDC / 2);
    assert_eq!(status.spent_in_window, 0);
    assert_eq!(status.remaining_budget, ONE_USDC);
    assert!(!status.frozen);
    assert!(client.is_merchant_allowed(&sa, &rule.id, &merchant_ok));
    assert!(!client.is_merchant_allowed(&sa, &rule.id, &merchant_bad));
    let _ = e;
}

#[test]
fn enforce_allows_approved_merchant_within_limits() {
    let (e, client, sa, token, merchant_ok, _merchant_bad, signer, rule) = setup_unit();

    let ctx = transfer_context(&e, &token, &sa, &merchant_ok, 250_0000); // 0.25 USDC
    client.enforce(&ctx, &vec![&e, signer.clone()], &rule, &sa);

    let status = client.get_orbit_status(&sa, &rule.id);
    assert_eq!(status.spent_in_window, 250_0000);
    assert_eq!(status.remaining_budget, 750_0000);
}

#[test]
fn enforce_blocks_unapproved_merchant_and_jit_approval_unblocks() {
    let (e, client, sa, token, _merchant_ok, merchant_bad, signer, rule) = setup_unit();

    let ctx = transfer_context(&e, &token, &sa, &merchant_bad, 200_0000);
    let res = client.try_enforce(&ctx, &vec![&e, signer.clone()], &rule, &sa);
    assert_eq!(res, Err(Ok(contract_err(ApogeeError::MerchantNotAllowed))));

    // Owner performs 1-click Just-in-Time approval
    client.add_merchant(&sa, &rule.id, &merchant_bad);
    assert!(client.is_merchant_allowed(&sa, &rule.id, &merchant_bad));

    // Retry now succeeds
    client.enforce(&ctx, &vec![&e, signer], &rule, &sa);
    assert_eq!(client.get_orbit_status(&sa, &rule.id).spent_in_window, 200_0000);
}

#[test]
fn enforce_blocks_per_call_cap_exceeded() {
    let (e, client, sa, token, merchant_ok, _merchant_bad, signer, rule) = setup_unit();

    // 0.60 USDC > 0.50 USDC per_call_cap
    let ctx = transfer_context(&e, &token, &sa, &merchant_ok, 600_0000);
    let res = client.try_enforce(&ctx, &vec![&e, signer], &rule, &sa);
    assert_eq!(res, Err(Ok(contract_err(ApogeeError::PerCallCapExceeded))));
}

#[test]
fn enforce_blocks_daily_apogee_and_recovers_after_rolling_window() {
    let (e, client, sa, token, merchant_ok, _merchant_bad, signer, rule) = setup_unit();

    let ctx = transfer_context(&e, &token, &sa, &merchant_ok, 400_0000); // 0.40 USDC
    client.enforce(&ctx, &vec![&e, signer.clone()], &rule, &sa);
    client.enforce(&ctx, &vec![&e, signer.clone()], &rule, &sa);
    // 0.80 USDC spent so far; another 0.40 USDC hits 1.20 > 1.00 Apogee!
    let res = client.try_enforce(&ctx, &vec![&e, signer.clone()], &rule, &sa);
    assert_eq!(res, Err(Ok(contract_err(ApogeeError::DailyApogeeExceeded))));

    // Advance ledger past the rolling 24h window -> budget recovers!
    e.ledger().set_sequence_number(100 + DAY_IN_LEDGERS + 1);
    assert_eq!(client.get_orbit_status(&sa, &rule.id).remaining_budget, ONE_USDC);

    client.enforce(&ctx, &vec![&e, signer], &rule, &sa);
    assert_eq!(client.get_orbit_status(&sa, &rule.id).spent_in_window, 400_0000);
}

#[test]
fn enforce_blocks_when_frozen_and_recovers_when_unfrozen() {
    let (e, client, sa, token, merchant_ok, _merchant_bad, signer, rule) = setup_unit();

    client.set_frozen(&sa, &rule.id, &true);
    let ctx = transfer_context(&e, &token, &sa, &merchant_ok, 100_0000);
    let res = client.try_enforce(&ctx, &vec![&e, signer.clone()], &rule, &sa);
    assert_eq!(res, Err(Ok(contract_err(ApogeeError::OrbitFrozen))));

    client.set_frozen(&sa, &rule.id, &false);
    client.enforce(&ctx, &vec![&e, signer], &rule, &sa);
    assert_eq!(client.get_orbit_status(&sa, &rule.id).spent_in_window, 100_0000);
}

#[test]
fn enforce_blocks_when_session_expired() {
    let (e, client, sa, token, merchant_ok, _merchant_bad, signer, rule) = setup_unit();

    e.ledger().set_timestamp(1_700_086_401);
    let ctx = transfer_context(&e, &token, &sa, &merchant_ok, 100_0000);
    let res = client.try_enforce(&ctx, &vec![&e, signer], &rule, &sa);
    assert_eq!(res, Err(Ok(contract_err(ApogeeError::SessionExpired))));
}

#[test]
fn enforce_rejects_non_transfer_function_context() {
    let (e, client, sa, token, merchant_ok, _merchant_bad, signer, rule) = setup_unit();

    let approve_ctx = Context::Contract(ContractContext {
        contract: token,
        fn_name: symbol_short!("approve"),
        args: vec![&e, sa.into_val(&e), merchant_ok.into_val(&e), 100_0000i128.into_val(&e)],
    });
    let res = client.try_enforce(&approve_ctx, &vec![&e, signer], &rule, &sa);
    assert_eq!(res, Err(Ok(contract_err(ApogeeError::UnauthorizedContext))));
}

#[test]
fn install_rejects_default_context_rule_type() {
    let e = Env::default();
    e.mock_all_auths();

    let policy_id = e.register(ApogeePolicy, ());
    let client = ApogeePolicyClient::new(&e, &policy_id);
    let sa = Address::generate(&e);
    let default_rule = ContextRule {
        id: 0,
        context_type: ContextRuleType::Default,
        name: String::from_str(&e, "bad-rule"),
        signers: vec![&e, Signer::Delegated(Address::generate(&e))],
        signer_ids: vec![&e, 0u32],
        policies: Vec::new(&e),
        policy_ids: Vec::new(&e),
        valid_until: None,
    };
    let params = ApogeeInstallParams {
        daily_cap: ONE_USDC,
        per_call_cap: ONE_USDC,
        period_ledgers: DAY_IN_LEDGERS,
        enforce_allowlist: false,
        allowed_merchants: Vec::new(&e),
        expires_at: 0,
    };

    let res = client.try_install(&params, &default_rule, &sa);
    assert_eq!(res, Err(Ok(contract_err(ApogeeError::OnlyCallContractAllowed))));
}

// =========================================================================
// Full End-to-End Integration Test: Real OZ v0.8 SmartAccount + Ed25519
// Verifier + AuthDigestPreimage Signing + DemoUsdc + ApogeePolicy
// =========================================================================

fn to_scval<T: IntoVal<Env, Val>>(e: &Env, v: T) -> ScVal {
    ScVal::try_from_val(e, &v.into_val(e)).unwrap()
}

fn build_transfer_invocation(
    e: &Env,
    token: &Address,
    from: &Address,
    to: &Address,
    amount: i128,
) -> SorobanAuthorizedInvocation {
    let args = std::vec![
        to_scval(e, from.clone()),
        to_scval(e, to.clone()),
        to_scval(e, amount),
    ];
    SorobanAuthorizedInvocation {
        function: SorobanAuthorizedFunction::ContractFn(InvokeContractArgs {
            contract_address: token.try_into().unwrap(),
            function_name: ScSymbol("transfer".try_into().unwrap()),
            args: VecM::try_from(args).unwrap(),
        }),
        sub_invocations: VecM::default(),
    }
}

fn sign_smart_account_entry(
    e: &Env,
    account: &Address,
    signer: &Signer,
    signing_key: &SigningKey,
    rule_id: u32,
    nonce: i64,
    expiration_ledger: u32,
    root_invocation: SorobanAuthorizedInvocation,
) -> SorobanAuthorizationEntry {
    let preimage_xdr = HashIdPreimage::SorobanAuthorization(HashIdPreimageSorobanAuthorization {
        network_id: XdrHash(e.ledger().network_id().to_array()),
        nonce,
        signature_expiration_ledger: expiration_ledger,
        invocation: root_invocation.clone(),
    });
    let sig_payload: BytesN<32> = e
        .crypto()
        .sha256(&Bytes::from_slice(
            e,
            &preimage_xdr.to_xdr(Limits::none()).unwrap(),
        ))
        .into();

    let digest_preimage = AuthDigestPreimage {
        account: account.clone(),
        signature_payload: sig_payload,
        context_rule_ids: vec![e, rule_id],
    };
    let digest = digest_preimage.digest(e);
    let sig = Bytes::from_array(e, &signing_key.sign(&digest.to_array()).to_bytes());

    let auth_payload = AuthPayload {
        signers: map![e, (signer.clone(), sig)],
        context_rule_ids: vec![e, rule_id],
    };

    SorobanAuthorizationEntry {
        credentials: SorobanCredentials::Address(SorobanAddressCredentials {
            address: account.try_into().unwrap(),
            nonce,
            signature_expiration_ledger: expiration_ledger,
            signature: to_scval(e, auth_payload),
        }),
        root_invocation,
    }
}

#[test]
fn e2e_smart_account_x402_transfer_with_real_ed25519_auth_digest() {
    let e = Env::default();
    e.ledger().set_sequence_number(50);
    e.ledger().set_timestamp(1_700_000_000);

    let verifier_id = e.register(Ed25519Verifier, ());
    let policy_id = e.register(ApogeePolicy, ());
    let usdc_id = e.register(DemoUsdc, ());
    let usdc = DemoUsdcClient::new(&e, &usdc_id);

    let owner_sk = SigningKey::from_bytes(&OWNER_SK);
    let owner_pk = Bytes::from_array(&e, owner_sk.verifying_key().as_bytes());
    let owner_signer = Signer::External(verifier_id.clone(), owner_pk);

    let agent_sk = SigningKey::from_bytes(&AGENT_SK);
    let agent_pk = Bytes::from_array(&e, agent_sk.verifying_key().as_bytes());
    let agent_signer = Signer::External(verifier_id.clone(), agent_pk);

    let account_id = e.register(
        ApogeeAccount,
        (vec![&e, owner_signer], Map::<Address, Val>::new(&e)),
    );
    let account = ApogeeAccountClient::new(&e, &account_id);

    // Fund Smart Account with 10.00 aUSDC
    usdc.faucet(&account_id, &(10 * ONE_USDC));
    assert_eq!(usdc.balance(&account_id), 10 * ONE_USDC);

    let merchant_approved = Address::generate(&e);
    let merchant_blocked = Address::generate(&e);

    // Owner installs an Agent Orbit ContextRule scoped ONLY to DemoUsdc + ApogeePolicy
    let install_params = ApogeeInstallParams {
        daily_cap: ONE_USDC,        // 1.00 aUSDC daily limit
        per_call_cap: 500_0000,     // 0.50 aUSDC max per request
        period_ledgers: DAY_IN_LEDGERS,
        enforce_allowlist: true,
        allowed_merchants: vec![&e, merchant_approved.clone()],
        expires_at: 0,
    };
    let policies: Map<Address, Val> = map![&e, (policy_id.clone(), install_params.into_val(&e))];

    e.mock_all_auths();
    let rule = account.add_context_rule(
        &ContextRuleType::CallContract(usdc_id.clone()),
        &String::from_str(&e, "x402-agent"),
        &None,
        &vec![&e, agent_signer.clone()],
        &policies,
    );

    // 1) REAL Ed25519 AuthDigestPreimage signature -> Approved merchant within budget SUCCEEDS!
    let ok_inv = build_transfer_invocation(&e, &usdc_id, &account_id, &merchant_approved, 400_0000);
    let ok_entry = sign_smart_account_entry(
        &e,
        &account_id,
        &agent_signer,
        &agent_sk,
        rule.id,
        1,
        200,
        ok_inv,
    );
    e.set_auths(&[ok_entry]);
    usdc.transfer(&account_id, &merchant_approved, &400_0000);
    assert_eq!(usdc.balance(&merchant_approved), 400_0000);
    assert_eq!(usdc.balance(&account_id), 9_600_0000);

    // 2) REAL Ed25519 signature -> Unapproved merchant FAILS CLOSED on-chain!
    let rogue_inv =
        build_transfer_invocation(&e, &usdc_id, &account_id, &merchant_blocked, 200_0000);
    let rogue_entry = sign_smart_account_entry(
        &e,
        &account_id,
        &agent_signer,
        &agent_sk,
        rule.id,
        2,
        200,
        rogue_inv,
    );
    e.set_auths(&[rogue_entry]);
    let rogue_res = usdc.try_transfer(&account_id, &merchant_blocked, &200_0000);
    assert!(rogue_res.is_err());
    assert_eq!(usdc.balance(&merchant_blocked), 0);

    // 3) REAL Ed25519 signature -> Second valid transfer (0.40 -> total 0.80), then 3rd (0.40 -> 1.20 > 1.00) FAILS CLOSED!
    let ok_inv_2 =
        build_transfer_invocation(&e, &usdc_id, &account_id, &merchant_approved, 400_0000);
    let ok_entry_2 = sign_smart_account_entry(
        &e,
        &account_id,
        &agent_signer,
        &agent_sk,
        rule.id,
        3,
        200,
        ok_inv_2,
    );
    e.set_auths(&[ok_entry_2]);
    usdc.transfer(&account_id, &merchant_approved, &400_0000);
    assert_eq!(usdc.balance(&merchant_approved), 800_0000);

    let over_inv =
        build_transfer_invocation(&e, &usdc_id, &account_id, &merchant_approved, 400_0000);
    let over_entry = sign_smart_account_entry(
        &e,
        &account_id,
        &agent_signer,
        &agent_sk,
        rule.id,
        4,
        200,
        over_inv,
    );
    e.set_auths(&[over_entry]);
    let over_res = usdc.try_transfer(&account_id, &merchant_approved, &400_0000);
    assert!(over_res.is_err());
    assert_eq!(usdc.balance(&merchant_approved), 800_0000);
}
