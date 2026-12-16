#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

echo "==> Apogee Dec 14 Submission Preparation"
echo "    Working directory: $ROOT_DIR"

if [[ -f "$ROOT_DIR/.env" ]]; then
  OZ_CHANNELS_API_KEY="$(node -e 'require("dotenv").config(); process.stdout.write((process.env.OZ_CHANNELS_API_KEY || "").trim());')"
  export OZ_CHANNELS_API_KEY
fi

if [[ -z "${OZ_CHANNELS_API_KEY:-}" ]]; then
  echo "⚠️  WARNING: OZ_CHANNELS_API_KEY is not set in .env."
  echo "    Settlements will use testnet-sponsor-fallback instead of OpenZeppelin Channels."
  echo "    Set OZ_CHANNELS_API_KEY in .env before running this script for live OZ Channels tx hashes."
  exit 1
fi

echo "==> 1/4 Deploying fresh in-window contracts to Stellar Testnet..."
npm run build:contracts
npm run deploy:testnet

# Reload fresh public contract IDs written into .env (via dotenv to tolerate whitespace)
eval "$(node -e '
const fs = require("node:fs");
const dotenv = require("dotenv");
const parsed = dotenv.parse(fs.readFileSync(process.argv[1], "utf8"));
const keys = [
  "APOGEE_POLICY_CONTRACT_ID",
  "APOGEE_ACCOUNT_WASM_HASH",
  "APOGEE_ED25519_VERIFIER_CONTRACT_ID",
  "APOGEE_DEMO_USDC_CONTRACT_ID",
  "APOGEE_DEFAULT_VAULT_CONTRACT_ID",
];
for (const k of keys) {
  if (parsed[k]) console.log(`export ${k}=${JSON.stringify(parsed[k].trim())}`);
}
' "$ROOT_DIR/.env")"

echo "==> 2/4 Rebuilding TypeScript packages & Mission Control UI..."
npm run build

echo "==> 3/4 Running live Testnet E2E verification via OpenZeppelin Channels..."
E2E_LOG="$(mktemp)"
trap 'rm -f "$E2E_LOG"' EXIT
npm run verify:e2e | tee "$E2E_LOG"

echo "==> 4/4 Updating .env.example and README.md with fresh in-window Contract IDs & Tx Hashes..."
node -e '
const fs = require("node:fs");
const path = require("node:path");

const root = process.argv[1];
const logText = fs.readFileSync(process.argv[2], "utf8");

const grab = (re, label) => {
  const m = logText.match(re);
  if (!m) throw new Error("Could not extract " + label + " from verify:e2e output");
  return m[1];
};

const txInstall = grab(/Orbit Rule #\d+ installed! Tx:\s*([a-f0-9]{64})/i, "txInstall");
const txX402 = grab(/200 OK \(x402\)![\s\S]*?\/tx\/([a-f0-9]{64})/i, "txX402");
const txMpp = grab(/200 OK \(MPP\)![\s\S]*?\/tx\/([a-f0-9]{64})/i, "txMpp");
const txLimits = grab(/Updated limits on-chain! Tx:\s*https:\/\/[^\s]+\/tx\/([a-f0-9]{64})/i, "txLimits");
const txJit = grab(/Approved merchant on-chain! Tx:\s*https:\/\/[^\s]+\/tx\/([a-f0-9]{64})/i, "txJit");
const txRetry = grab(/200 OK after JIT approval! Tx:\s*https:\/\/[^\s]+\/tx\/([a-f0-9]{64})/i, "txRetry");

const env = process.env;
const policy = env.APOGEE_POLICY_CONTRACT_ID;
const vault = env.APOGEE_DEFAULT_VAULT_CONTRACT_ID;
const verifier = env.APOGEE_ED25519_VERIFIER_CONTRACT_ID;
const usdc = env.APOGEE_DEMO_USDC_CONTRACT_ID;
const wasmHash = env.APOGEE_ACCOUNT_WASM_HASH;

// 1. Update .env.example (public IDs only, keep OZ_CHANNELS_API_KEY blank!)
const envExPath = path.join(root, ".env.example");
let envEx = fs.readFileSync(envExPath, "utf8");
envEx = envEx
  .replace(/^APOGEE_POLICY_CONTRACT_ID=.*$/m, `APOGEE_POLICY_CONTRACT_ID=${policy}`)
  .replace(/^APOGEE_ACCOUNT_WASM_HASH=.*$/m, `APOGEE_ACCOUNT_WASM_HASH=${wasmHash}`)
  .replace(/^APOGEE_ED25519_VERIFIER_CONTRACT_ID=.*$/m, `APOGEE_ED25519_VERIFIER_CONTRACT_ID=${verifier}`)
  .replace(/^APOGEE_DEMO_USDC_CONTRACT_ID=.*$/m, `APOGEE_DEMO_USDC_CONTRACT_ID=${usdc}`)
  .replace(/^APOGEE_DEFAULT_VAULT_CONTRACT_ID=.*$/m, `APOGEE_DEFAULT_VAULT_CONTRACT_ID=${vault}`)
  .replace(/^OZ_CHANNELS_API_KEY=.*$/m, "OZ_CHANNELS_API_KEY=");
fs.writeFileSync(envExPath, envEx, "utf8");

// 2. Update README.md contract table & verified tx list
const readmePath = path.join(root, "README.md");
let readme = fs.readFileSync(readmePath, "utf8");
const newSection = `## Verified Stellar Testnet Deployment

| Component | Testnet Contract ID / Hash |
| :--- | :--- |
| **\`ApogeePolicy\`** | [\`${policy}\`](https://stellar.expert/explorer/testnet/contract/${policy}) |
| **\`ApogeeAccount\` Default Vault** | [\`${vault}\`](https://stellar.expert/explorer/testnet/contract/${vault}) |
| **\`Ed25519Verifier\`** | [\`${verifier}\`](https://stellar.expert/explorer/testnet/contract/${verifier}) |
| **\`DemoUsdc\` (\`aUSDC\`)** | [\`${usdc}\`](https://stellar.expert/explorer/testnet/contract/${usdc}) |
| **\`ApogeeAccount\` WASM Hash** | \`${wasmHash}\` |

### Verified Live Testnet Transactions (via OpenZeppelin Channels Relayer)
- **Install Agent Orbit (\`add_context_rule\` + \`ApogeePolicy.install\`):** [\`${txInstall.slice(0, 8)}...\`](https://stellar.expert/explorer/testnet/tx/${txInstall})
- **Scenario 1 — Approved \`x402\` Spend (\`0.25 aUSDC\` -> \`200 OK\`, gasless OZ Channels):** [\`${txX402.slice(0, 8)}...\`](https://stellar.expert/explorer/testnet/tx/${txX402})
- **Scenario 2 — Approved \`MPP\` Spend (\`0.15 aUSDC\` -> \`200 OK\`, gasless OZ Channels):** [\`${txMpp.slice(0, 8)}...\`](https://stellar.expert/explorer/testnet/tx/${txMpp})
- **Scenario 3B — Owner Updates Limits On-Chain (\`set_limits\` -> \`0.75 aUSDC\`):** [\`${txLimits.slice(0, 8)}...\`](https://stellar.expert/explorer/testnet/tx/${txLimits})
- **Scenario 3B — Owner JIT Merchant Approval (\`add_merchant\`):** [\`${txJit.slice(0, 8)}...\`](https://stellar.expert/explorer/testnet/tx/${txJit})
- **Scenario 3B — Retry \`x402\` Spend After JIT Approval (\`0.30 aUSDC\` -> \`200 OK\`, gasless OZ Channels):** [\`${txRetry.slice(0, 8)}...\`](https://stellar.expert/explorer/testnet/tx/${txRetry})`;

readme = readme.replace(
  /## Verified Stellar Testnet Deployment[\s\S]*?(?=\n---\n\n## How to Run)/,
  newSection,
);
fs.writeFileSync(readmePath, readme, "utf8");
console.log("✅ Updated .env.example and README.md with fresh Testnet IDs & Tx Hashes!");
' "$ROOT_DIR" "$E2E_LOG"

echo ""
echo "==> Git status check (verify .env is NOT listed):"
git status -s
echo ""
echo "✅ Submission artifacts refreshed! When ready to publish on Dec 14 (after 16:00 UTC):"
echo "   git add .env.example README.md AGENTS.md"
echo "   git commit -m \"chore(submission): refresh in-window Testnet Contract IDs and OZ Channels tx hashes\""
echo "   git push -u origin main"
