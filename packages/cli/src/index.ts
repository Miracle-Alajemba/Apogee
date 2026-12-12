#!/usr/bin/env node
import path from "node:path";
import dotenv from "dotenv";
import { Networks } from "@stellar/stellar-sdk";
import { apogeeFetch, formatUsdc, getOrbitStatus, getTokenBalance } from "@apogee/sdk";

dotenv.config({ path: path.resolve(process.cwd(), ".env") });

const SKILL_TEXT = `# stellar-apogee — Bounded Autonomy CLI for AI Agents on Stellar

Use \`stellar apogee\` (or \`apogee\`) to pay x402 AND MPP (Machine Payments Protocol)
HTTP endpoints using a scoped Soroban Smart Account session key guarded by
on-chain ApogeePolicy limits.

## Commands
- \`stellar apogee pay <url> [--json]\`
  Fetches <url>. Auto-detects HTTP 402 challenges for BOTH x402 v2
  (\`PAYMENT-REQUIRED\`) and MPP (\`WWW-Authenticate: Payment\`), signs a detached
  Soroban AuthEntry (OpenZeppelin v0.8 AuthDigestPreimage) with your scoped
  session key (zero XLM needed), and retries automatically.
- \`stellar apogee status [--json]\`
  Displays live on-chain daily budget, spent amount, remaining budget, freeze
  state, and approved merchants for your agent orbit.

## Required Environment Variables
- APOGEE_VAULT_ID                  Smart Account contract ID (C...)
- APOGEE_AGENT_SECRET              Scoped Ed25519 agent session key (S...)
- APOGEE_RULE_ID                   Context rule ID bound to ApogeePolicy
- APOGEE_ED25519_VERIFIER_CONTRACT_ID
- APOGEE_POLICY_CONTRACT_ID
- APOGEE_DEMO_USDC_CONTRACT_ID
`;

function parseArgs(argv: string[]) {
  const args = argv.slice(2);
  const json = args.includes("--json") || args.includes("--output=json");
  const positional = args.filter((a) => !a.startsWith("-"));
  return { cmd: positional[0] || "help", target: positional[1], json };
}

async function main() {
  const { cmd, target, json } = parseArgs(process.argv);

  if (cmd === "skill") {
    console.log(SKILL_TEXT);
    return;
  }

  const rpcUrl = process.env.STELLAR_RPC_URL || "https://soroban-testnet.stellar.org";
  const networkPassphrase = process.env.STELLAR_NETWORK_PASSPHRASE || Networks.TESTNET;
  const smartAccountId = process.env.APOGEE_VAULT_ID || process.env.APOGEE_DEFAULT_VAULT_CONTRACT_ID || "";
  const verifierContractId = process.env.APOGEE_ED25519_VERIFIER_CONTRACT_ID || "";
  const policyContractId = process.env.APOGEE_POLICY_CONTRACT_ID || "";
  const demoUsdcContractId = process.env.APOGEE_DEMO_USDC_CONTRACT_ID || "";
  const agentSecretKey = process.env.APOGEE_AGENT_SECRET || "";
  const contextRuleId = Number(process.env.APOGEE_RULE_ID || "1");

  if (cmd === "status") {
    if (!smartAccountId || !policyContractId || !demoUsdcContractId) {
      console.error("Missing APOGEE_VAULT_ID, APOGEE_POLICY_CONTRACT_ID, or APOGEE_DEMO_USDC_CONTRACT_ID.");
      process.exit(1);
    }
    const config = {
      rpcUrl,
      networkPassphrase,
      policyContractId,
      verifierContractId,
      demoUsdcContractId,
    };
    const [orbit, balance] = await Promise.all([
      getOrbitStatus(config, smartAccountId, contextRuleId),
      getTokenBalance(config, smartAccountId),
    ]);

    if (json) {
      console.log(JSON.stringify({ smartAccountId, contextRuleId, vaultBalance: balance.toString(), orbit }, null, 2));
      return;
    }

    console.log(`Apogee Orbit Status (${smartAccountId} · rule #${contextRuleId})`);
    console.log(`  Vault Balance    : ${formatUsdc(balance)} aUSDC`);
    console.log(`  Daily Cap        : ${formatUsdc(orbit.dailyCap)} aUSDC`);
    console.log(`  Per-Call Cap     : ${formatUsdc(orbit.perCallCap)} aUSDC`);
    console.log(`  Spent (24h)      : ${formatUsdc(orbit.spentInWindow)} aUSDC`);
    console.log(`  Remaining Budget : ${formatUsdc(orbit.remainingBudget)} aUSDC`);
    console.log(`  Frozen           : ${orbit.frozen ? "YES (Kill-Switch Active)" : "No"}`);
    console.log(`  Allowlist        : ${orbit.allowedMerchants.join(", ") || "(empty)"}`);
    return;
  }

  if (cmd === "pay") {
    if (!target) {
      console.error("Usage: stellar-apogee pay <url> [--json]");
      process.exit(1);
    }
    if (!smartAccountId || !verifierContractId || !agentSecretKey) {
      console.error("Missing APOGEE_VAULT_ID, APOGEE_ED25519_VERIFIER_CONTRACT_ID, or APOGEE_AGENT_SECRET.");
      process.exit(1);
    }

    const res = await apogeeFetch(target, {
      rpcUrl,
      networkPassphrase,
      smartAccountId,
      verifierContractId,
      agentSecretKey,
      contextRuleId,
    });

    if (json) {
      console.log(JSON.stringify(res, null, 2));
      process.exit(res.ok ? 0 : 2);
    }

    if (res.ok) {
      const protoLabel = res.protocol ? res.protocol.toUpperCase() : "HTTP";
      console.log(`✅ HTTP ${res.status} OK${res.paid ? ` (Settled via ${protoLabel} on Stellar Testnet)` : ""}`);
      if (res.settlement) {
        console.log(`   Protocol : ${res.settlement.protocol.toUpperCase()}`);
        console.log(`   Amount   : ${formatUsdc(res.settlement.amount)} aUSDC -> ${res.settlement.payTo}`);
        console.log(`   Relayer  : ${res.settlement.settlementMode}`);
        console.log(`   Tx Hash  : ${res.settlement.txHash}`);
        console.log(`   Explorer : ${res.settlement.explorerUrl}`);
      }
      console.log("   Response :", JSON.stringify(res.data, null, 2));
      return;
    }

    if (res.policyError) {
      console.error(`🛑 BLOCKED ON-CHAIN by ApogeePolicy (#${res.policyError.code} ${res.policyError.name})`);
      console.error(`   Reason   : ${res.policyError.description}`);
      if (res.challenge) {
        console.error(`   Merchant : ${res.challenge.payTo} (${formatUsdc(res.challenge.amount)} aUSDC)`);
      }
      process.exit(2);
    }

    console.error(`❌ Request failed (HTTP ${res.status}): ${res.rawError}`);
    process.exit(1);
  }

  console.log(`stellar-apogee — Bounded Autonomy CLI for AI Agent Payments on Stellar

Usage:
  stellar-apogee pay <url> [--json]     Pay an x402 endpoint using your scoped session key
  stellar-apogee status [--json]        Inspect live on-chain daily budget & allowlist
  stellar-apogee skill                  Print AI agent skill instructions`);
}

main().catch((err) => {
  console.error("Error:", err instanceof Error ? err.message : String(err));
  process.exit(1);
});
