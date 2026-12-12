# Apogee — Bounded Autonomy for AI Agent Payments on Stellar

> *In orbital mechanics, **apogee** is the hard outer limit of an orbit. In Web3, it is the hard on-chain limit of what your AI agent is allowed to spend.*

**Built for Stellar Hacks: Full Orbit (2026).**

---

## The Problem & Why Existing Approaches Fall Short

AI agents can now pay for APIs, data, and compute autonomously over HTTP using **x402** and **MPP**—no API keys, no credit cards, no subscriptions. The catch? Giving an AI agent a wallet key today is giving it a blank check. If the agent hallucinates, loops infinitely, or falls for a prompt injection, it can drain the entire wallet in seconds.

Existing workarounds all break down in production:
- **Client-side SDK spend limits (`@x402/fetch` wrappers):** Enforced inside the same runtime as the AI agent—trivially bypassed if the agent process or prompt context is compromised.
- **Centralized custodial middleware:** Reintroduces trusted third-party custody, API keys, and single points of failure—defeating the point of permissionless Stellar settlement.
- **Fragmented burner `G...` wallets:** Forces developers to split USDC across dozens of separate accounts, fund every single agent with XLM for gas, and manually monitor balances.

---

## What Apogee Brings to Stellar

Apogee is a buyer-side cryptographic spend firewall combining four 2026 Stellar launches into one cohesive runtime:

1. **Unbypassable On-Chain `ApogeePolicy` on OpenZeppelin Smart Accounts `v0.8`:** A custom Soroban Rust `Policy` contract invoked atomically inside `__check_auth` on every SEP-41 `transfer(from, to, amount)`, enforcing:
   - **`#4004 DailyApogeeExceeded`** — Rolling 24-hour (`17,280`-ledger) cumulative spending ceiling.
   - **`#4003 PerCallCapExceeded`** — Maximum single-request payment cap.
   - **`#4005 MerchantNotAllowed`** — Fail-closed recipient destination allowlist.
   - **`#4002 SessionExpired`** — Automatic on-chain session expiration.
   - **`#4001 OrbitFrozen`** — Instant single-ledger emergency kill-switch.
2. **Unified `x402` + `MPP` Agent Checkout:** `@apogee/sdk`, the `stellar-apogee` CLI plugin, and `skills/apogee-pay/SKILL.md` auto-detect **both** `x402` v2 (`PAYMENT-REQUIRED`) and `MPP` (`WWW-Authenticate: Payment`) HTTP `402` challenges seamlessly.
3. **Gasless Multi-Agent Orbits via OpenZeppelin Channels:** One funded Smart Account vault governs multiple isolated agent session keys (`Signer::External` Ed25519). Every agent holds **0 XLM**—fees are sponsored gaslessly through `@openzeppelin/relayer-plugin-channels`.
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
| **`ApogeePolicy`** | [`CCVQTHN5BJ4X672VRCKQ57IQV4XCBDFFBG7BLGYMSL2BTUONB3SFPMYP`](https://stellar.expert/explorer/testnet/contract/CCVQTHN5BJ4X672VRCKQ57IQV4XCBDFFBG7BLGYMSL2BTUONB3SFPMYP) |
| **`ApogeeAccount` Default Vault** | [`CALZKDRHYKWQ6Y3RL5DNLC5U5NSS32KHJTI7GL3H4MREB3KZCSO4XOXA`](https://stellar.expert/explorer/testnet/contract/CALZKDRHYKWQ6Y3RL5DNLC5U5NSS32KHJTI7GL3H4MREB3KZCSO4XOXA) |
| **`Ed25519Verifier`** | [`CCJNA6KKA6UASANLB5DXGG5MQTNS2AIRFOTN5GVFVI3YSRUVH7FRAW3Q`](https://stellar.expert/explorer/testnet/contract/CCJNA6KKA6UASANLB5DXGG5MQTNS2AIRFOTN5GVFVI3YSRUVH7FRAW3Q) |
| **`DemoUsdc` (`aUSDC`)** | [`CASCT2FVSME2UAD7AG5WX6IXSW2HOOAOB24AKRHXCJQZ26UO5O5JHVJ3`](https://stellar.expert/explorer/testnet/contract/CASCT2FVSME2UAD7AG5WX6IXSW2HOOAOB24AKRHXCJQZ26UO5O5JHVJ3) |
| **`ApogeeAccount` WASM Hash** | `b68209a62362956629666c1744b9a2db728be4a4c5996b8d71e042413a268f53` |

### Verified Live Testnet Transactions (via OpenZeppelin Channels Relayer)
- **Install Agent Orbit (`add_context_rule` + `ApogeePolicy.install`):** [`0a4852d0...`](https://stellar.expert/explorer/testnet/tx/0a4852d0e5fdd52c552db7736360d184fd5ae545011951cdc7fdfe4d0744a7d7)
- **Scenario 1 — Approved `x402` Spend (`0.25 aUSDC` -> `200 OK`, gasless OZ Channels):** [`9f80aeda...`](https://stellar.expert/explorer/testnet/tx/9f80aedafd97fd6be9272598b369b342542ef0b51eada7ac5d99d90833ba75df)
- **Scenario 2 — Approved `MPP` Spend (`0.15 aUSDC` -> `200 OK`, gasless OZ Channels):** [`317bb0bd...`](https://stellar.expert/explorer/testnet/tx/317bb0bdfdca4d5b4d0168b5476418e532377132fff6e7774bdde3b299958dbd)
- **Scenario 3B — Owner Updates Limits On-Chain (`set_limits` -> `0.75 aUSDC`):** [`7a491bf5...`](https://stellar.expert/explorer/testnet/tx/7a491bf56c8cf908dc389d3eb596e4abd370939fac6cbf77938636c9b6ba90e6)
- **Scenario 3B — Owner JIT Merchant Approval (`add_merchant`):** [`037bba26...`](https://stellar.expert/explorer/testnet/tx/037bba267dca02b24dfe1276fa53e3af3de8be35415d5de037a286fbe5286ba4)
- **Scenario 3B — Retry `x402` Spend After JIT Approval (`0.30 aUSDC` -> `200 OK`, gasless OZ Channels):** [`f8c71a6b...`](https://stellar.expert/explorer/testnet/tx/f8c71a6b25f588dc0b2b7ca0e096e3d3662623fd1b67fb80ac69f9dcd91877f2)

---

## How to Run

### Prerequisites
- **Node.js `>= 22`** (tested on `v24.12.0`)
- *(Optional, only if rebuilding Rust contracts)* Rust with `wasm32v1-none` target and `stellar` CLI

### Quickstart (One Command — Zero API Keys Required)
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
