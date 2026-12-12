import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");
const BASE_URL = `http://127.0.0.1:${process.env.DEMO_SERVER_PORT || 4020}`;

async function waitForHealth(timeoutMs = 15_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${BASE_URL}/api/health`);
      if (res.ok) return res.json();
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error("Timed out waiting for demo-server health check");
}

async function main() {
  console.log("==> Starting @apogee/demo-server for live Stellar Testnet E2E test...");
  const serverProc = spawn("node", ["apps/demo-server/dist/index.js"], {
    cwd: ROOT_DIR,
    stdio: ["ignore", "pipe", "pipe"],
  });

  serverProc.stdout.on("data", (d) => process.stdout.write(`[server] ${d}`));
  serverProc.stderr.on("data", (d) => process.stderr.write(`[server:err] ${d}`));

  try {
    const health = await waitForHealth();
    console.log("==> Health:", JSON.stringify(health));

    // 1. Bootstrap a fresh Agent Orbit on Stellar Testnet (0.60 aUSDC daily cap, 0.50 per-call cap)
    console.log("\n==> [Setup] Bootstrapping Agent Orbit on Stellar Testnet (0.60 aUSDC daily cap)...");
    const bootRes = await fetch(`${BASE_URL}/api/sandbox/bootstrap`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        dailyCapStroops: "6000000", // 0.60 aUSDC
        perCallCapStroops: "5000000", // 0.50 aUSDC
      }),
    });
    const boot = await bootRes.json();
    assert.equal(bootRes.status, 200, `Bootstrap failed: ${JSON.stringify(boot)}`);
    console.log(`    Orbit Rule #${boot.contextRuleId} installed! Tx: ${boot.txHash}`);

    // 2. Scenario 1: Approved x402 Spend (0.25 aUSDC -> merchant-approved)
    console.log("\n==> [Scenario 1] Agent pays approved /x402/market-oracle (0.25 aUSDC)...");
    const s1Res = await fetch(`${BASE_URL}/api/simulate`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ endpoint: "oracle" }),
    });
    const s1 = await s1Res.json();
    assert.equal(s1.ok, true, `Scenario 1 should succeed: ${JSON.stringify(s1)}`);
    assert.ok(s1.settlement?.txHash, "Expected Testnet txHash");
    console.log(`    ✅ 200 OK! Settled via ${s1.settlement.settlementMode}`);
    console.log(`    Tx: ${s1.settlement.explorerUrl}`);

    // 3. Scenario 2A: Prompt-Injection Rogue Merchant -> Blocked On-Chain (#4005)
    console.log("\n==> [Scenario 2A] Rogue agent tries unapproved /x402/rogue-exfil (0.30 aUSDC)...");
    const s2aRes = await fetch(`${BASE_URL}/api/simulate`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ endpoint: "rogue" }),
    });
    const s2a = await s2aRes.json();
    assert.equal(s2a.ok, false, "Scenario 2A must be blocked on-chain");
    assert.equal(s2a.policyError?.code, 4005, `Expected #4005 MerchantNotAllowed, got: ${JSON.stringify(s2a)}`);
    console.log(`    🛑 BLOCKED ON-CHAIN: #${s2a.policyError.code} ${s2a.policyError.name}`);

    // 4. Scenario 2B: Owner 1-Click JIT Merchant Approval -> Retry Succeeds (0.30 aUSDC, total 0.55/0.60)
    console.log("\n==> [Scenario 2B] Owner approves merchant on-chain (JIT) and agent retries...");
    const jitRes = await fetch(`${BASE_URL}/api/orbit/approve-merchant`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        smartAccountId: boot.smartAccountId,
        contextRuleId: boot.contextRuleId,
      }),
    });
    const jit = await jitRes.json();
    assert.equal(jitRes.status, 200, `JIT approve failed: ${JSON.stringify(jit)}`);
    console.log(`    Approved on-chain! Tx: ${jit.explorerUrl}`);

    const s2bRes = await fetch(`${BASE_URL}/api/simulate`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ endpoint: "rogue" }),
    });
    const s2b = await s2bRes.json();
    assert.equal(s2b.ok, true, `Scenario 2B retry should succeed: ${JSON.stringify(s2b)}`);
    console.log(`    ✅ 200 OK after JIT approval! Tx: ${s2b.settlement.explorerUrl}`);

    // 5. Scenario 3: Runaway Retry Loop -> Exceeds 0.60 aUSDC Daily Cap (#4004)
    console.log("\n==> [Scenario 3] Agent fires another 0.25 aUSDC call (0.55 + 0.25 = 0.80 > 0.60 cap)...");
    const s3Res = await fetch(`${BASE_URL}/api/simulate`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ endpoint: "oracle" }),
    });
    const s3 = await s3Res.json();
    assert.equal(s3.ok, false, "Scenario 3 must be blocked on-chain");
    assert.equal(s3.policyError?.code, 4004, `Expected #4004 DailyApogeeExceeded, got: ${JSON.stringify(s3)}`);
    console.log(`    🛑 BLOCKED ON-CHAIN: #${s3.policyError.code} ${s3.policyError.name}`);

    // 6. Verify stellar-apogee CLI status output against live Testnet orbit
    console.log("\n==> [CLI Check] Running stellar-apogee status against live Testnet orbit...");
    const cliOut = execFileSync("node", ["packages/cli/dist/index.js", "status"], {
      cwd: ROOT_DIR,
      encoding: "utf8",
      env: { ...process.env, APOGEE_RULE_ID: String(boot.contextRuleId) },
    });
    console.log(cliOut);

    console.log("🎉 ALL 3 LIVE STELLAR TESTNET SCENARIOS + CLI VERIFICATION PASSED!");
  } finally {
    serverProc.kill("SIGTERM");
  }
}

main().catch((err) => {
  console.error("❌ E2E Verification Failed:", err);
  process.exit(1);
});
