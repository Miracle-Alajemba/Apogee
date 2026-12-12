# AGENTS.md — Running & Verifying Apogee

This file gives judges and autonomous coding agents exact, reproducible commands to build, test, and run **Apogee** on Stellar Testnet.

## One-Command Demo
```bash
npm install
npm run demo
```
- If `.env` does not exist, `scripts/start-demo.mjs` copies `.env.example` automatically (pre-populated with live public Testnet contract IDs; no secrets committed).
- **Mission Control UI:** `http://127.0.0.1:5173`
- **Demo Server & x402 Endpoints:** `http://127.0.0.1:4020`

## Environment Variables (`.env`)
See `.env.example`. Never commit `.env` or secret keys.
- `OZ_CHANNELS_API_KEY`: Optional OpenZeppelin Channels Testnet Relayer API key. When set, settlements use `settlementMode: "openzeppelin-channels"`. When omitted, settlements use `settlementMode: "testnet-sponsor-fallback"` (requires `APOGEE_OWNER_SECRET` or a local `stellar keys` `owner` alias).
- `APOGEE_POLICY_CONTRACT_ID`, `APOGEE_DEFAULT_VAULT_CONTRACT_ID`, `APOGEE_ED25519_VERIFIER_CONTRACT_ID`, `APOGEE_DEMO_USDC_CONTRACT_ID`: Public Stellar Testnet contract IDs.

## Verification Commands
```bash
# 1. Rust Soroban unit & OZ v0.8 SmartAccount integration tests (10 tests)
cargo test

# 2. Build all TypeScript packages & Mission Control UI
npm run build

# 3. Live Stellar Testnet E2E verification (Scenarios 1, 2A, 2B JIT, 3 + CLI)
npm run verify:e2e

# 4. Redeploy fresh contracts to Stellar Testnet (requires funded `owner` key)
npm run deploy:testnet
```

## Using the `stellar-apogee` CLI (x402 & MPP)
```bash
node packages/cli/dist/index.js skill
node packages/cli/dist/index.js status --json
node packages/cli/dist/index.js pay http://127.0.0.1:4020/x402/market-oracle --json
node packages/cli/dist/index.js pay http://127.0.0.1:4020/mpp/ai-inference --json
```
See `skills/apogee-pay/SKILL.md` for drop-in agent skill instructions.
