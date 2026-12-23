# Apogee - Bounded Autonomy for AI Agent Payments on Stellar

> *In orbital mechanics, **apogee** is the hard outer limit of an orbit. In Web3, it is the hard on-chain limit of what your AI agent is allowed to spend.*

**Built for Stellar Hacks: Full Orbit (2026).**

- **Live App (Mission Control):** https://apogee-stellar.vercel.app
- **Live Backend Health (x402 + MPP + OpenZeppelin Channels):** https://apogee-api-ice1.onrender.com/api/health
- **GitHub Repository:** https://github.com/Miracle-Alajemba/Apogee

---

## Verify in 60 Seconds (Judge Quickstart)

### Option A: Live Deployment (Zero Setup)
1. Open **https://apogee-stellar.vercel.app** *(Note: Render Free tier may take ~30s to wake on the very first request after 15 minutes of inactivity).*
2. Click **Launch 1-Click Judge Sandbox**. Apogee deploys a live Stellar Testnet Smart Account vault, mints `25.00 aUSDC`, and installs a scoped agent orbit (`0.60 aUSDC` daily cap, `0.50 aUSDC` per-call cap, `0 XLM` on the agent key).
3. Click through the three autonomous missions:
   - **Research Pipeline:** Settles both an `x402` Oracle (`0.25 aUSDC`) and an `MPP` Inference paywall (`0.15 aUSDC`) gaslessly via OpenZeppelin Channels (`200 OK`).
   - **Prompt Injection:** Triggers on-chain `#4005 MerchantNotAllowed`, pauses, and lets you click **Approve Merchant & Resume** (signs `add_merchant` on-chain, then retries and settles).
   - **Runaway Loop Cap:** Loops calls until on-chain `#4004 DailyApogeeExceeded` halts the drain.
4. Click any transaction hash in the **Settlement & Policy Audit Feed** to inspect the live Soroban transaction on Stellar Expert.

### Option B: Run Locally in One Command (Zero API Keys Required)
```bash
git clone https://github.com/Miracle-Alajemba/Apogee.git
cd Apogee
npm install
npm run demo
```
Open **http://127.0.0.1:5173** (or **http://127.0.0.1:5173/?view=console**) and click **Launch 1-Click Judge Sandbox**.

---

## The Problem & Why Existing Approaches Fall Short

AI agents can now pay for APIs, data, and compute autonomously over HTTP using **x402** and **MPP**, with no API keys, credit cards, or subscriptions. The catch: giving an AI agent a wallet key today is giving it a blank check. If the agent hallucinates, loops infinitely, or falls for a prompt injection, it can drain the entire wallet in seconds.

| Capability | Apogee (Stellar) | Client-Side SDK Caps (`@x402/fetch`) | Custodial Middleware | Burner `G...` Wallets |
| :--- | :--- | :--- | :--- | :--- |
| **Unbypassable On-Chain Enforcement** | Yes (`ApogeePolicy` inside `__check_auth`) | No (bypassable in agent runtime) | No (off-chain database) | No |
| **Self-Custodial & Permissionless** | Yes (OpenZeppelin Smart Accounts v0.8) | Yes | No (third-party custody) | Yes |
| **Gasless Agent Keys (`0 XLM`)** | Yes (OpenZeppelin Channels) | No | Varies | No (must fund every wallet) |
| **Unified `x402` + `MPP` Checkout** | Yes (auto-detected) | Single protocol | Rare | Manual |
| **Shared Treasury, Isolated Agents** | Yes (Multi-Agent Orbits) | No | Yes | No (fragmented balances) |
| **1-Click JIT Merchant Approval** | Yes (`add_merchant` on-chain) | No | Off-chain | No |

---

## How Apogee Works

```mermaid
flowchart LR
  A["AI Agent (0 XLM Ed25519 Key)"] -->|"1. HTTP 402 (x402 or MPP)"| B["@apogee/sdk / stellar-apogee CLI"]
  B -->|"2. Sign v0.8 AuthDigestPreimage"| C["ApogeeAccount v0.8 (__check_auth)"]
  C -->|"3. Atomic Policy Check"| D["ApogeePolicy.enforce()"]
  D -->|"Pass (#4001-#4005 OK)"| E["OpenZeppelin Channels (Gasless Stellar Settlement)"]
  D -->|"Fail Closed (#4001-#4005)"| F["Mission Control JIT Approval / Kill-Switch"]
```

### Core Innovations Combined on Stellar
1. **Unbypassable On-Chain `ApogeePolicy` on OpenZeppelin Smart Accounts `v0.8`:** A custom Soroban Rust `Policy` contract invoked atomically inside `__check_auth` on every SEP-41 `transfer(from, to, amount)`:

| Error Code | Name | On-Chain Guarantee |
| :--- | :--- | :--- |
| **`#4001`** | `OrbitFrozen` | Instant single-ledger emergency kill-switch (`set_frozen`) |
| **`#4002`** | `SessionExpired` | Automatic ledger-based session expiration |
| **`#4003`** | `PerCallCapExceeded` | Maximum single-request payment ceiling |
| **`#4004`** | `DailyApogeeExceeded` | Rolling 24-hour (`17,280`-ledger) cumulative spend cap |
| **`#4005`** | `MerchantNotAllowed` | Fail-closed recipient destination allowlist with JIT `add_merchant` |

2. **Unified `x402` + `MPP` Agent Checkout:** `@apogee/sdk`, the `stellar-apogee` CLI, and `skills/apogee-pay/SKILL.md` automatically negotiate both `x402` v2 (`PAYMENT-REQUIRED`) and `MPP` (`WWW-Authenticate: Payment`) HTTP `402` challenges.
3. **Gasless Multi-Agent Orbits via OpenZeppelin Channels:** One funded Smart Account vault governs multiple isolated agent session keys (`Signer::External` Ed25519). Every agent holds **0 XLM**, with transaction fees sponsored gaslessly through `@openzeppelin/relayer-plugin-channels`.
4. **Human-in-the-Loop Governance (Mission Control):** Live on-chain `set_limits`, `remove_merchant`, emergency `set_frozen`, and **1-Click Just-in-Time `add_merchant` approval** when an agent escalates a `#4005` block.

### Who It Is For
- **AI Agent Developers** giving Claude Code, Cursor, Codex, or custom autonomous bots safe spending power for paid APIs and inference.
- **Multi-Agent Engineering Teams** running fleets of specialized agents from a single funded USDC treasury without burner-wallet sprawl.
- **Treasury & Ops Leads** requiring cryptographic, auditable spend ceilings and instant kill-switches before funding autonomous workflows.

---

## Developer & AI Agent Integration

Drop Apogee into any autonomous workflow via the CLI or `SKILL.md`:

```bash
# Pay any x402 or MPP endpoint within your on-chain ApogeePolicy limits
stellar-apogee pay https://apogee-api-ice1.onrender.com/x402/market-oracle --json
stellar-apogee pay https://apogee-api-ice1.onrender.com/mpp/ai-inference --json

# Inspect live on-chain 24h budget, per-call cap, and allowlist
stellar-apogee status
```

AI coding agents (Claude Code, Cursor, Codex) can load [`skills/apogee-pay/SKILL.md`](skills/apogee-pay/SKILL.md) directly. See [`AGENTS.md`](AGENTS.md) for machine-readable build, test, and verification commands.

---

## Repository & Architecture

| Path | Language / Stack | Responsibility |
| :--- | :--- | :--- |
| `contracts/apogee-policy` | Rust / Soroban (`stellar-accounts =0.8.0`) | Custom OZ v0.8 `Policy` enforcing `#4001`-`#4005`, owner mutators (`add_merchant`, `remove_merchant`, `set_limits`, `set_frozen`), `get_orbit_status`, and Soroban events |
| `contracts/apogee-account` | Rust / Soroban (`stellar-accounts =0.8.0`) | OZ v0.8 `SmartAccount` + `CustomAccountInterface` with atomic `__constructor` owner setup and Protocol 30 `AuthDigestPreimage` |
| `contracts/ed25519-verifier` | Rust / Soroban (`stellar-accounts =0.8.0`) | OZ v0.8 `Verifier` for `Signer::External` Ed25519 owner and agent session keys |
| `contracts/demo-usdc` | Rust / Soroban (`stellar-tokens =0.8.0`) | SEP-41 `Apogee Testnet USD (aUSDC)` with capped Testnet `faucet` for zero-friction judge demos |
| `packages/sdk` (`@apogee/sdk`) | TypeScript / `@stellar/stellar-sdk` | Protocol 30 `sorobanCredentialsAddressV2` + v0.8 `AuthDigestPreimage` signer, vault/orbit admin helpers, deterministic `#4001`-`#4013` error parser, dual `x402` + `MPP` `apogeeFetch` |
| `packages/cli` (`stellar-apogee`) | TypeScript / Node 22+ | Native CLI (`pay`, `status`, `skill`) + `skills/apogee-pay/SKILL.md` |
| `apps/demo-server` | TypeScript / Express | Paid `x402` v2 & `MPP` endpoints, OpenZeppelin Channels relayer settler, and Mission Control API |
| `apps/mission-control` | React / Vite / GSAP | Dark/Light Command Workstation, GSAP protocol flow diagram, 1-Click Judge Sandbox, Autonomous Agent Workspace, Orbit Spend Gauge, and live audit feed |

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

## Automated Tests & Environment Setup

### Prerequisites
- **Node.js `>= 22`** (tested on `v24.12.0`)
- *(Optional, only if rebuilding Rust contracts)* Rust with `wasm32v1-none` target and `stellar` CLI

### Run Automated Contract & Live Testnet Tests
```bash
# 1. Rust unit + full OZ v0.8 SmartAccount E2E tests (10/10 passing)
cargo test

# 2. Full live Stellar Testnet E2E verification (x402 + MPP + set_limits + JIT + #4005 + #4004 + CLI)
npm run verify:e2e
```

### Environment Variables
See [`.env.example`](.env.example) for all public Stellar Testnet contract IDs and optional `OZ_CHANNELS_API_KEY` configuration. No secrets are committed to this repository.

---

## Verification & Radical Honesty: Live vs. Fallback / Stretch

- **100% Live on Stellar Testnet:** All four Soroban contracts (`ApogeePolicy`, `ApogeeAccount`, `Ed25519Verifier`, `DemoUsdc`), `AuthDigestPreimage` v0.8 signature verification, **both `x402` v2 and `MPP` (`WWW-Authenticate: Payment`)** payment settlement, rolling 24h cap (`#4004`), per-call cap (`#4003`), merchant allowlist (`#4005`), live `set_limits`, JIT `add_merchant` / `remove_merchant`, and emergency kill-switch (`#4001`) execute live on Stellar Testnet.
- **Relayer & Zero-Key Judge Sandbox:** When `OZ_CHANNELS_API_KEY` is set (as on our live Render deployment), `apps/demo-server` relays detached Soroban `{ func, auth }` payloads through **OpenZeppelin Channels** (`https://channels.openzeppelin.com/testnet`). When a judge clones locally with no `.env`, `apps/demo-server` transparently provisions an ephemeral Friendbot-funded Testnet owner + fresh `ApogeeAccount` vault (`provisionEphemeralJudgeVault`) and settles via `settlementMode: "testnet-sponsor-fallback"` so every live Testnet flow works out-of-the-box with zero API keys.
- **Demo Token (`aUSDC`):** Uses our deployed SEP-41 `DemoUsdc` contract so the 1-Click Judge Sandbox never hits external Testnet USDC faucet rate limits. `ApogeePolicy` works identically with any SEP-41 token or Circle Testnet/Mainnet USDC SAC.
- **Autonomous Agent Workspace Planner:** The browser's multi-step task planner runs deterministically with zero external LLM API keys required while executing real HTTP `402` -> Soroban Testnet settlements and pausing for real on-chain JIT owner approvals.
- **Not Yet Implemented (Post-Hackathon Stretch):** WebAuthn `secp256r1` Passkey browser signer (currently uses Ed25519 `Signer::External` via `Ed25519Verifier`) and Stellar Registry reproducible publish.

---

## License

MIT - see [`LICENSE`](LICENSE).
