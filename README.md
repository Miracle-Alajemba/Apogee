# Apogee - Bounded Autonomy for AI Agent Payments on Stellar

> *In orbital mechanics, **apogee** is the hard outer limit of an orbit. In Web3, it is the hard on-chain limit of what your AI agent is allowed to spend.*

**Built for Stellar Hacks: Full Orbit (2026).**

- **Live Demo (Mission Control):** https://apogee-stellar.vercel.app
- **Live Backend Health (x402 + MPP + OpenZeppelin Channels):** https://apogee-api-ice1.onrender.com/api/health
- **GitHub Repository:** https://github.com/Miracle-Alajemba/Apogee

---

## The Problem & Why Existing Approaches Fall Short

AI agents can now pay for APIs, data, and compute autonomously over HTTP using **x402** and **MPP**, no API keys, no credit cards, no subscriptions. The catch? Giving an AI agent a wallet key today is giving it a blank check. If the agent hallucinates, loops infinitely, or falls for a prompt injection, it can drain the entire wallet in seconds.

Existing workarounds all break down in production:
- **Client-side SDK spend limits (`@x402/fetch` wrappers):** Enforced inside the same runtime as the AI agent, trivially bypassed if the agent process or prompt context is compromised.
- **Centralized custodial middleware:** Reintroduces trusted third-party custody, API keys, and single points of failure, defeating the point of permissionless Stellar settlement.
- **Fragmented burner `G...` wallets:** Forces developers to split USDC across dozens of separate accounts, fund every single agent with XLM for gas, and manually monitor balances.

---

## What Apogee Brings to Stellar

Apogee is a buyer-side cryptographic spend firewall combining four 2026 Stellar launches into one cohesive runtime:

1. **Unbypassable On-Chain `ApogeePolicy` on OpenZeppelin Smart Accounts `v0.8`:** A custom Soroban Rust `Policy` contract invoked atomically inside `__check_auth` on every SEP-41 `transfer(from, to, amount)`, enforcing:
   - **`#4004 DailyApogeeExceeded`** - Rolling 24-hour (`17,280`-ledger) cumulative spending ceiling.
   - **`#4003 PerCallCapExceeded`** - Maximum single-request payment cap.
   - **`#4005 MerchantNotAllowed`** - Fail-closed recipient destination allowlist.
   - **`#4002 SessionExpired`** - Automatic on-chain session expiration.
   - **`#4001 OrbitFrozen`** - Instant single-ledger emergency kill-switch.
2. **Unified `x402` + `MPP` Agent Checkout:** `@apogee/sdk`, the `stellar-apogee` CLI plugin, and `skills/apogee-pay/SKILL.md` auto-detect **both** `x402` v2 (`PAYMENT-REQUIRED`) and `MPP` (`WWW-Authenticate: Payment`) HTTP `402` challenges seamlessly.
3. **Gasless Multi-Agent Orbits via OpenZeppelin Channels:** One funded Smart Account vault governs multiple isolated agent session keys (`Signer::External` Ed25519). Every agent holds **0 XLM**, fees are sponsored gaslessly through `@openzeppelin/relayer-plugin-channels`.
4. **Human-in-the-Loop Governance (Mission Control):** Live on-chain `set_limits`, `remove_merchant`, emergency `set_frozen`, and **1-click Just-in-Time `add_merchant` approval** when an agent escalates a `#4005` block.

### Target Users
- **AI Agent Developers** giving Claude Code, Cursor, Codex, or custom autonomous bots safe spending power for paid APIs and inference.
- **Multi-Agent Engineering Teams** running fleets of specialized agents from a single funded USDC treasury without burner-wallet sprawl.
- **Treasury & Ops Leads** requiring cryptographic, auditable spend ceilings and instant kill-switches before funding autonomous workflows.

---

## Architecture

- **`contracts/apogee-policy` (Rust / Soroban):** Custom OpenZeppelin `stellar-accounts = "=0.8.0"` `Policy` contract implementing `install`, `enforce`, `uninstall`, owner-authorized mutators (`add_merchant`, `remove_merchant`, `set_limits`, `set_frozen`), live `get_orbit_status`, and structured Soroban events.
- **`contracts/apogee-account` (Rust / Soroban):** OpenZeppelin v0.8 `SmartAccount` + `CustomAccountInterface` with atomic `__constructor` owner setup and Protocol 30 `AuthDigestPreimage` (`auth_digest`).
- **`contracts/ed25519-verifier` (Rust / Soroban):** OpenZeppelin v0.8 `Verifier` enabling `Signer::External` Ed25519 owner and agent session keys with single-entry `x402`/`MPP` compatibility.
- **`contracts/demo-usdc` (Rust / Soroban):** SEP-41 `Apogee Testnet USD (aUSDC)` token (`stellar-tokens = "=0.8.0"`) with a capped Testnet `faucet` so judges never hit external faucet rate limits.
- **`packages/sdk` (`@apogee/sdk`):** TypeScript v0.8 `AuthDigestPreimage` signer (Protocol 30 `sorobanCredentialsAddressV2` compatible), vault/orbit admin helpers (`createAgentOrbit`, `approveMerchantOnChain`, `removeMerchantOnChain`, `setLimitsOnChain`, `setOrbitFrozenOnChain`, `provisionEphemeralJudgeVault`), deterministic `#4001–#4013` error parser, and dual-protocol `apogeeFetch` (`x402` v2 + `MPP` auto-detection).
- **`packages/cli` (`stellar-apogee`) + `skills/apogee-pay/SKILL.md`:** Native CLI (`stellar-apogee pay <url> --json`, `status`, `skill`) supporting both `x402` and `MPP`, plus a drop-in AI agent skill.
- **`apps/demo-server` (`@apogee/demo-server`):** `x402` v2 and `MPP` paid endpoints (`/x402/market-oracle`, `/mpp/ai-inference`, `/x402/rogue-exfil`) + OpenZeppelin Channels relayer settler + Multi-Agent Orbit & telemetry API.
- **`apps/mission-control` (`@apogee/mission-control`):** React + Vite Dark/Light Command Workstation featuring an agentic `Overview` briefing, **1-Click Judge Sandbox** (zero-key Friendbot auto-provisioning), **Autonomous Agent Workspace** with JIT escalation, **Orbit Spend Gauge**, live `set_limits`/`remove_merchant`/kill-switch controls, and cryptographic audit feed.

---

## Verified Stellar Testnet Deployment

| Component | Testnet Contract ID / Hash |
| :--- | :--- |
| **`ApogeePolicy`** | [`CAFS3JVMV5OSXASS5IZECCQGDZGAAXIZ55ODUBL7M6QIRCYI6YEVNWMW`](https://stellar.expert/explorer/testnet/contract/CAFS3JVMV5OSXASS5IZECCQGDZGAAXIZ55ODUBL7M6QIRCYI6YEVNWMW) |
| **`ApogeeAccount` Default Vault** | [`CB245QZVTKOBID6R3AGVPJD5NQHWYBLIBWPHOH6JD4EAUZAGSP4K6M6D`](https://stellar.expert/explorer/testnet/contract/CB245QZVTKOBID6R3AGVPJD5NQHWYBLIBWPHOH6JD4EAUZAGSP4K6M6D) |
| **`Ed25519Verifier`** | [`CCU7UIGC5H3LDMBQVIEPYD26F4REW2J5B576BVAFPQKSGRDSN6W2YBBZ`](https://stellar.expert/explorer/testnet/contract/CCU7UIGC5H3LDMBQVIEPYD26F4REW2J5B576BVAFPQKSGRDSN6W2YBBZ) |
| **`DemoUsdc` (`aUSDC`)** | [`CAV4ENX7ZIHGMTNKFMD6GAAFF2WOGKWJA6PEAYRQCEPZHZFDLJV67AYE`](https://stellar.expert/explorer/testnet/contract/CAV4ENX7ZIHGMTNKFMD6GAAFF2WOGKWJA6PEAYRQCEPZHZFDLJV67AYE) |
| **`ApogeeAccount` WASM Hash** | `b68209a62362956629666c1744b9a2db728be4a4c5996b8d71e042413a268f53` |

### Verified Live Testnet Transactions (via OpenZeppelin Channels Relayer)
- **Install Agent Orbit (`add_context_rule` + `ApogeePolicy.install`):** [`fbeaf8ea...`](https://stellar.expert/explorer/testnet/tx/fbeaf8ea287955caa3580a033719244a3e45654e7995820517bb9ad1556da77c)
- **Scenario 1 - Approved `x402` Spend (`0.25 aUSDC` -> `200 OK`, gasless OZ Channels):** [`77fbce3a...`](https://stellar.expert/explorer/testnet/tx/77fbce3ac31b17563d89f12ac6702af63a79a4964b097858e171f4d6548cd592)
- **Scenario 2 - Approved `MPP` Spend (`0.15 aUSDC` -> `200 OK`, gasless OZ Channels):** [`480a4792...`](https://stellar.expert/explorer/testnet/tx/480a4792d5bc4c96d534702e25e48d9f9284e6225885ae4154b5b82516bd52bf)
- **Scenario 3B - Owner Updates Limits On-Chain (`set_limits` -> `0.75 aUSDC`):** [`a30cb96d...`](https://stellar.expert/explorer/testnet/tx/a30cb96d077027d588ea9f805e5ff634b9cdf3171d721c5b8932a74200b9de14)
- **Scenario 3B - Owner JIT Merchant Approval (`add_merchant`):** [`00f9d75a...`](https://stellar.expert/explorer/testnet/tx/00f9d75ac7f34d9c02c84e30458716eae1de6e3fc87ecda3193e6a2a16032975)
- **Scenario 3B - Retry `x402` Spend After JIT Approval (`0.30 aUSDC` -> `200 OK`, gasless OZ Channels):** [`321021c7...`](https://stellar.expert/explorer/testnet/tx/321021c7b1d7f85a9ce0b26dc20cf65eceddc7db631fbad5d7551eb411dd7db8)

---

## How to Run

### Prerequisites
- **Node.js `>= 22`** (tested on `v24.12.0`)
- *(Optional, only if rebuilding Rust contracts)* Rust with `wasm32v1-none` target and `stellar` CLI

### Quickstart (One Command - Zero API Keys Required)
```bash
npm install
npm run demo
```
Open **http://127.0.0.1:5173** (or deep-link directly to **http://127.0.0.1:5173/?view=console**) and click **Initialize 1-Click Judge Sandbox** to run all live Stellar Testnet scenarios.

### Automated Contract & Live Testnet Verification
```bash
# 1. Rust unit + full OZ v0.8 SmartAccount E2E tests (10/10 passing)
cargo test

# 2. Live Stellar Testnet E2E verification (x402 + MPP + set_limits + JIT + #4005 + #4004 + CLI)
npm run verify:e2e
```

---

## Verification & Radical Honesty: Live vs. Fallback / Stretch

- **100% Live on Stellar Testnet:** All four Soroban contracts (`ApogeePolicy`, `ApogeeAccount`, `Ed25519Verifier`, `DemoUsdc`), `AuthDigestPreimage` v0.8 signature verification, **both `x402` v2 and `MPP` (`WWW-Authenticate: Payment`)** payment settlement, rolling 24h cap (`#4004`), per-call cap (`#4003`), merchant allowlist (`#4005`), live `set_limits`, JIT `add_merchant` / `remove_merchant`, and emergency kill-switch (`#4001`) execute live on Stellar Testnet.
- **Relayer & Zero-Key Judge Sandbox:** When `OZ_CHANNELS_API_KEY` is set in `.env`, `apps/demo-server` relays detached Soroban `{ func, auth }` payloads through **OpenZeppelin Channels** (`https://channels.openzeppelin.com/testnet`). When a judge clones with no `.env` or local Stellar keys, `apps/demo-server` transparently provisions an ephemeral Friendbot-funded Testnet owner + fresh `ApogeeAccount` vault (`provisionEphemeralJudgeVault`) and settles via `settlementMode: "testnet-sponsor-fallback"` so every live Testnet flow works out-of-the-box.
- **Demo Token (`aUSDC`):** Uses our deployed SEP-41 `DemoUsdc` contract so the 1-Click Judge Sandbox never hits external Testnet USDC faucet rate limits. `ApogeePolicy` works identically with any SEP-41 token or Circle Testnet/Mainnet USDC SAC.
- **Autonomous Agent Workspace Planner:** The browser's multi-step task planner runs deterministically with zero external LLM API keys required while executing real HTTP `402` -> Soroban Testnet settlements and pausing for real on-chain JIT owner approvals.
- **Not Yet Implemented (Future Stretch):** WebAuthn `secp256r1` Passkey browser signer (currently uses Ed25519 `Signer::External` via `Ed25519Verifier`) and Stellar Registry reproducible publish.
