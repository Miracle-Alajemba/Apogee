# Apogee — Bounded Autonomy for AI Agent Payments on Stellar

> *In orbital mechanics, **apogee** is the hard outer limit of an orbit. In Web3, it is the hard on-chain limit of what your AI agent is allowed to spend.*

**Built for Stellar Hacks: Full Orbit (2026).**

AI agents can now pay for APIs, data, and compute autonomously over HTTP using **x402**—no API keys, no credit cards, no subscriptions. The catch? Giving an AI agent a wallet key today is giving it a blank check. If the agent hallucinates, loops infinitely, or falls for a prompt injection, it can drain the entire wallet in seconds.

**Apogee** is a policy-guarded **OpenZeppelin v0.8 Smart Account** wallet, **`stellar-apogee` CLI**, and **Mission Control** dashboard on Stellar that puts AI agents on a hard, verifiable on-chain leash:
1. **Rolling 24-Hour Daily Budget Cap (`#4004 DailyApogeeExceeded`)** + **Per-Call Ceiling (`#4003 PerCallCapExceeded`)**.
2. **Merchant Destination Allowlist (`#4005 MerchantNotAllowed`)** with **1-Click Just-in-Time Merchant Approval (`add_merchant`)**.
3. **Emergency Kill-Switch (`#4001 OrbitFrozen`)** and **Session Expiry (`#4002 SessionExpired`)**.
4. **Gasless `x402` v2 Settlement** via **OpenZeppelin Channels** (`@openzeppelin/relayer-plugin-channels`), so the AI agent never holds XLM or master keys.

---

## Architecture

- **`contracts/apogee-policy` (Rust / Soroban):** Custom OpenZeppelin `stellar-accounts = "=0.8.0"` `Policy` contract implementing `install`, `enforce`, `uninstall`, owner-authorized mutators (`add_merchant`, `remove_merchant`, `set_limits`, `set_frozen`), live `get_orbit_status`, and structured Soroban events.
- **`contracts/apogee-account` (Rust / Soroban):** OpenZeppelin v0.8 `SmartAccount` + `CustomAccountInterface` with atomic `__constructor` owner setup and `AuthDigestPreimage` (`auth_digest`).
- **`contracts/ed25519-verifier` (Rust / Soroban):** OpenZeppelin v0.8 `Verifier` enabling `Signer::External` Ed25519 owner and agent session keys with single-entry `x402` compatibility.
- **`contracts/demo-usdc` (Rust / Soroban):** SEP-41 `Apogee Testnet USD (aUSDC)` token (`stellar-tokens = "=0.8.0"`) with a capped Testnet `faucet` so judges never hit external faucet rate limits.
- **`packages/sdk` (`@apogee/sdk`):** TypeScript v0.8 `AuthDigestPreimage` signer (Protocol 30 `sorobanCredentialsAddressV2` compatible), vault/orbit admin helpers, deterministic `#4001–#4013` error parser, and `apogeeFetch` `x402` v2 client.
- **`packages/cli` (`stellar-apogee`) + `skills/apogee-pay/SKILL.md`:** Native CLI (`stellar-apogee pay <url> --json`, `status`, `skill`) and drop-in AI agent skill.
- **`apps/demo-server` (`@apogee/demo-server`):** `x402` v2 paid endpoints (`/x402/market-oracle` approved, `/x402/rogue-exfil` unapproved) + OpenZeppelin Channels relayer settler + Mission Control telemetry API.
- **`apps/mission-control` (`@apogee/mission-control`):** React + Vite Orbital Telemetry dashboard with **1-Click Judge Sandbox**, **Orbit Spend Gauge**, **3-Scenario Live Testnet Simulator**, **Just-in-Time Merchant Approval**, and **Emergency Kill-Switch**.

---

## Verified Stellar Testnet Deployment

| Component | Testnet Contract ID / Hash |
| :--- | :--- |
| **`ApogeePolicy`** | [`CCVQTHN5BJ4X672VRCKQ57IQV4XCBDFFBG7BLGYMSL2BTUONB3SFPMYP`](https://stellar.expert/explorer/testnet/contract/CCVQTHN5BJ4X672VRCKQ57IQV4XCBDFFBG7BLGYMSL2BTUONB3SFPMYP) |
| **`ApogeeAccount` Default Vault** | [`CALZKDRHYKWQ6Y3RL5DNLC5U5NSS32KHJTI7GL3H4MREB3KZCSO4XOXA`](https://stellar.expert/explorer/testnet/contract/CALZKDRHYKWQ6Y3RL5DNLC5U5NSS32KHJTI7GL3H4MREB3KZCSO4XOXA) |
| **`Ed25519Verifier`** | [`CCJNA6KKA6UASANLB5DXGG5MQTNS2AIRFOTN5GVFVI3YSRUVH7FRAW3Q`](https://stellar.expert/explorer/testnet/contract/CCJNA6KKA6UASANLB5DXGG5MQTNS2AIRFOTN5GVFVI3YSRUVH7FRAW3Q) |
| **`DemoUsdc` (`aUSDC`)** | [`CASCT2FVSME2UAD7AG5WX6IXSW2HOOAOB24AKRHXCJQZ26UO5O5JHVJ3`](https://stellar.expert/explorer/testnet/contract/CASCT2FVSME2UAD7AG5WX6IXSW2HOOAOB24AKRHXCJQZ26UO5O5JHVJ3) |
| **`ApogeeAccount` WASM Hash** | `b68209a62362956629666c1744b9a2db728be4a4c5996b8d71e042413a268f53` |

### Verified Live Testnet Transactions (via OpenZeppelin Channels Relayer)
- **Install Agent Orbit (`add_context_rule` + `ApogeePolicy.install`):** [`0820096b...`](https://stellar.expert/explorer/testnet/tx/0820096b42a5698a8f8395f6fc1f6316c9708209f63ce6bba15cddfc9686ed41)
- **Scenario 1 — Approved `x402` Spend (`0.25 aUSDC` -> `200 OK`, gasless OZ Channels):** [`e3acb4ec...`](https://stellar.expert/explorer/testnet/tx/e3acb4ec119ffa71d508afab9579e8bb2b9090234898eea41e3538430af5f6f0)
- **Scenario 2B — Owner JIT Merchant Approval (`add_merchant`):** [`194917e8...`](https://stellar.expert/explorer/testnet/tx/194917e8c8b7dad61dbcf005cd9a76407b6154094fbf3666f08e2f9f50bce81a)
- **Scenario 2B — Retry `x402` Spend After JIT Approval (`0.30 aUSDC` -> `200 OK`, gasless OZ Channels):** [`5e4706a3...`](https://stellar.expert/explorer/testnet/tx/5e4706a35e89ceb086b6e3d9b47f3c91ec88f3c8e0dea339e11345e83adb63d5)

---

## How to Run

### Prerequisites
- **Node.js `>= 22`** (tested on `v24.12.0`)
- *(Optional, only if rebuilding Rust contracts)* Rust with `wasm32v1-none` target and `stellar` CLI

### Quickstart (One Command)
```bash
npm install
cp .env.example .env
# Optional: set OZ_CHANNELS_API_KEY in .env to settle via OpenZeppelin Channels
npm run demo
```
Then open **http://127.0.0.1:5173** and click **1-Click Judge Sandbox** to test all 3 live Stellar Testnet scenarios.

### Run Automated Contract & Live Testnet Verification
```bash
# Rust unit + full OZ v0.8 SmartAccount E2E tests (10/10 passing)
cargo test

# Live Stellar Testnet E2E test of all 3 scenarios + CLI status
npm run verify:e2e
```

---

## Transparency: What Is Live vs. Fallback / Stretch

- **100% Live on Stellar Testnet:** All four Soroban contracts (`ApogeePolicy`, `ApogeeAccount`, `Ed25519Verifier`, `DemoUsdc`), `AuthDigestPreimage` v0.8 signature verification, `x402` v2 payment settlement, rolling 24h cap (`#4004`), merchant allowlist (`#4005`), JIT `add_merchant`, and emergency kill-switch (`#4001`) execute live on Stellar Testnet.
- **Relayer Mode:** When `OZ_CHANNELS_API_KEY` is set in `.env`, `apps/demo-server` submits detached Soroban `{ func, auth }` payloads directly through **OpenZeppelin Channels** (`https://channels.openzeppelin.com/testnet`). When judges clone without an OZ key, `apps/demo-server` transparently falls back to a local Testnet fee sponsor (`settlementMode: "testnet-sponsor-fallback"`) so the demo still runs end-to-end without requiring third-party credentials.
- **Demo Token (`aUSDC`):** Uses our deployed SEP-41 `DemoUsdc` contract (`CASCT2FV...`) so the 1-Click Judge Sandbox never hits external Testnet USDC faucet rate limits. `ApogeePolicy` works identically with any SEP-41 token or Circle Testnet/Mainnet USDC SAC.
- **Not Yet Implemented (Future Stretch):** `MPP` (`WWW-Authenticate: Payment`) protocol adapter, WebAuthn `secp256r1` Passkey browser signer (currently uses Ed25519 `Signer::External` via `Ed25519Verifier`), and Stellar Registry reproducible publish.
