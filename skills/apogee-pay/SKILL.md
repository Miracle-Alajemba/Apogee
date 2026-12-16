---
name: apogee-pay
description: Pay x402 and MPP (Machine Payments Protocol) APIs on Stellar autonomously using a policy-guarded Apogee Smart Account session key with on-chain daily budget and merchant allowlist guardrails.
---

# Apogee Agent Payment Skill (`stellar-apogee`)

Use this skill whenever you need to call an HTTP API that returns `402 Payment Required` (**x402 v2** or **MPP `WWW-Authenticate: Payment`** on Stellar) using your scoped Apogee session key, without holding XLM or master owner keys.

## Commands

### 1. Check Remaining On-Chain Budget & Approved Merchants
```bash
stellar-apogee status --json
```
Always check remaining budget before running a multi-step paid API loop.

### 2. Pay an x402 Endpoint
```bash
stellar-apogee pay https://api.example.com/x402/resource --json
```
- Automatically negotiates the HTTP `402` challenge (`PAYMENT-REQUIRED`).
- Signs a detached Soroban `AuthEntry` (`OpenZeppelin v0.8 AuthDigestPreimage`) with your scoped Ed25519 session key.
- Settles gaslessly via OpenZeppelin Channels on Stellar.

## Handling On-Chain Policy Rejections
If the command exits with code `2`, inspect `policyError.code` in the JSON output:
- **`#4005 MerchantNotAllowed`**: Stop retrying. Inform the human owner of the merchant address so they can approve it in Apogee Mission Control (Just-in-Time approval).
- **`#4004 DailyApogeeExceeded`**: Stop retrying. Your rolling 24-hour spending ceiling has been reached.
- **`#4003 PerCallCapExceeded`**: The endpoint price exceeds your single-request cap.
- **`#4001 OrbitFrozen`**: The human owner triggered the emergency kill-switch. Halt all paid calls.
