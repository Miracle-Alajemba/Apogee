# Apogee — Master Architecture & Hackathon Build Plan

**Tagline:** *Bounded Autonomy for AI Agent Payments on Stellar.*  
*(In orbital mechanics, apogee is the hard outer limit of an orbit. In Web3, it is the hard on-chain limit of what your AI agent is allowed to spend.)*

> **Hackathon Timing & Git Hygiene (`Stellar Hacks: Full Orbit`)**  
> Pre-registration opened **December 10, 2026**, **Submissions Open on December 14, 2026 (16:00 UTC)**, and the **Deadline is December 29, 2026 (20:00 UTC)**. Because judging states *"only work done during the hackathon is scored"*, initialize the public Git commit history cleanly inside the official hackathon window and keep every contract deployment + transaction hash verifiable on Stellar Testnet.

---

## 1. Strategic Positioning & 100-Point Rubric Mapping

Everyone building in the AI agent track builds *seller-side* `x402` paywalls or agent marketplaces (both explicitly flagged by SDF under **"Already built (a lot)"**). Nobody wants to fund an AI agent wallet with real stablecoins if a prompt injection or infinite retry loop can drain the entire balance in seconds.

**Apogee** builds the missing **buyer-side cryptographic firewall + CLI checkout + live spend monitor**, combining **four 2026 Stellar Mixtape launches** into one focused product:

- **Working Product (30 pts + tie-breaker):** Single command (`npm run demo`) boots Mission Control, local `x402` + `MPP` demo merchants, and fee-sponsoring facilitator connected to **live Stellar Testnet**. Includes a **1-Click Judge Sandbox** (auto-funded via Friendbot + Testnet USDC faucet) so judges verify approved & blocked transactions on Stellar Expert in under 45 seconds with **zero external API keys or wallet extensions required**.
- **Innovation (25 pts):** Custom Soroban v0.8 **`ApogeePolicy` contract** (rolling 24h cap + per-call cap + merchant destination allowlist + emergency freeze + structured telemetry events), unifying **both `x402` and `MPP`** in a native **`stellar-apogee` CLI plugin**, plus **Passkey (`secp256r1`) Just-in-Time Merchant Approval**.
- **Market Fit (25 pts):** **One funded Smart Account vault** safely governing multiple isolated agent session keys without splitting funds across burner `G...` wallets.
- **Code Quality (20 pts):** Clean Rust + TypeScript monorepo built on **OpenZeppelin Stellar Smart Accounts v0.8**, thorough Rust attack-vector unit tests (`cargo test`), reproducible WASM build published to **Stellar Registry**, and complete `README.md` + `AGENTS.md` + `SKILL.md`.

---

## 2. Monorepo Directory Layout

```text
apogee/
├── contracts/
│   ├── apogee-policy/          # Custom OpenZeppelin v0.8 Policy contract (Rust)
│   └── demo-usdc/              # SEP-41 Testnet Faucet USDC token for frictionless judge testing
├── packages/
│   ├── sdk/                    # @apogee/sdk: Smart Account setup, AuthEntry builder, x402 + MPP adapters
│   └── cli/                    # stellar-apogee binary (`stellar apogee pay <url> --json`, `status`, `skill`)
├── apps/
│   ├── demo-server/            # Fee-sponsoring Facilitator + /x402/oracle, /mpp/inference, /x402/rogue-exfil
│   └── mission-control/        # React + Vite UI: Passkeys, 1-Click Judge Sandbox, Orbit Gauge, Attack Simulator
├── skills/
│   └── apogee-pay/SKILL.md     # Drop-in agent skill for Claude Code, Antigravity, Cursor, Codex
├── scripts/
│   ├── deploy-testnet.sh       # Deploys contracts, publishes to Stellar Registry, writes .env.testnet
│   └── start-demo.mjs          # Single-command judge launcher (`npm run demo`)
├── AGENTS.md                   # Judge & AI-agent quickstart + reproducible verification commands
└── README.md                   # Problem, architecture, Testnet Contract IDs, verified Tx Hashes, How to Run
```

---

## 3. Core Technical Specifications

### A. Soroban `ApogeePolicy` Contract (`contracts/apogee-policy`)
Plugs into an **OpenZeppelin `stellar-accounts` v0.8** Smart Account via `ContextRule` scoped to `CallContract(usdc_token_address)` on `transfer`:
- `daily_cap: i128` — Rolling 24-hour (`86,400s`) spending ceiling.
- `per_call_cap: i128` — Maximum single-request payment ceiling.
- `enforce_allowlist: bool` & `allowed_merchants` — Fail-closed recipient checking (`O(1)` persistent map lookup).
- `expires_at: u64` & `frozen: bool` — Session expiry + instant human kill-switch.
- Deterministic errors: `#4001 OrbitFrozen`, `#4002 SessionExpired`, `#4003 PerCallCapExceeded`, `#4004 DailyApogeeExceeded`, `#4005 MerchantNotAllowed`, `#4006 UnauthorizedContext`.
- Emits structured `("apogee", "spend")` Soroban events for live indexing via Soroban RPC `getEvents`.

### B. Dual-Protocol CLI & SDK (`stellar-apogee`)
- Auto-detects **`x402`** (`PAYMENT-REQUIRED` -> `PAYMENT-SIGNATURE`) and **`MPP`** (`WWW-Authenticate: Payment` -> `Authorization: Payment`).
- Signs SEP-41 `transfer` Soroban `AuthorizedInvocation` digests locally with the agent's delegated Ed25519 session key (zero XLM needed by the agent).
- Includes `--json` output and `stellar apogee skill` for instant LLM agent onboarding.

### C. Mission Control UI & 3-Scenario Judge Theater (`apps/mission-control`)
- **Passkey (`secp256r1`) Vault Creation** + **1-Click Judge Sandbox** (Friendbot + Testnet USDC faucet).
- **3-Scenario Live Testnet Proof**:
  1. *In-Orbit Autonomous Spend (`200 OK`)*: Pays `/x402/oracle` (`0.25 USDC`) & `/mpp/inference` (`0.15 USDC`) -> Orbit Gauge updates + Stellar Expert tx links.
  2. *Prompt-Injection Rogue Merchant (`Blocked #4005`)*: Rejected on-chain -> surfaces **1-Click "Approve Merchant (Passkey)"** Just-in-Time approval card.
  3. *Runaway Retry Loop (`Blocked #4004`)*: Hits `1.00 USDC` Apogee cap -> every further spend fails closed on-chain.

---

## 4. Phased Build Order
1. **Phase 1:** Rust `apogee-policy` + `demo-usdc` contracts, OpenZeppelin v0.8 Smart Account wiring, unit/adversarial tests (`cargo test`), Testnet deployment & Stellar Registry publish.
2. **Phase 2:** Fee-sponsoring `x402` + `MPP` Facilitator & local demo merchant endpoints.
3. **Phase 3:** `@apogee/sdk` + `stellar-apogee` CLI plugin + `SKILL.md`.
4. **Phase 4:** Mission Control React dashboard (Passkeys, Judge Sandbox, Orbit Gauge, Attack/Defense Simulator, Live Spend Feed).
5. **Phase 5:** `npm run demo` one-command runner, `README.md` + `AGENTS.md` with live Testnet Contract IDs & verified Tx Hashes.
