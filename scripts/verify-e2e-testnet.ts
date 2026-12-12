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
  console.log("==> Starting @apogee/demo-server for live Stellar Testnet E2E test (x402 + MPP)...");
  const serverProc = spawn("node", ["apps/demo-server/dist/index.js"], {
    cwd: ROOT_DIR,
    stdio: ["ignore", "pipe", "pipe"],
  });

  serverProc.stdout.on("data", (d) => process.stdout.write(`[server] ${d}`));
  serverProc.stderr.on("data", (d) => process.stderr.write(`[server:err] ${d}`));

  try {
    const health = await waitForHealth();
    console.log("==> Health:", JSON.stringify(health));

    // 1. Bootstrap a fresh Agent Orbit on Stellar Testnet (0.60 aUSDC daily cap)
    console.log("\n==> [Setup] Bootstrapping Agent Orbit on Stellar Testnet (0.60 aUSDC daily cap)...");
    const bootRes = await fetch(`${BASE_URL}/api/sandbox/bootstrap`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        name: "e2e-agent",
        dailyCapStroops: "6000000", // 0.60 aUSDC
        perCallCapStroops: "5000000", // 0.50 aUSDC
      }),
    });
    const boot = await bootRes.json();
    assert.equal(bootRes.status, 200, `Bootstrap failed: ${JSON.stringify(boot)}`);
    console.log(`    Orbit Rule #${boot.contextRuleId} installed! Tx: ${boot.txHash}`);

    // 2. Scenario 1: Approved x402 Spend (0.25 aUSDC -> merchant-approved)
    console.log("\n==> [Scenario 1 - x402] Agent pays approved /x402/market-oracle (0.25 aUSDC)...");
    const s1Res = await fetch(`${BASE_URL}/api/simulate`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ endpoint: "oracle" }),
    });
    const s1 = await s1Res.json();
    assert.equal(s1.ok, true, `Scenario 1 (x402) should succeed: ${JSON.stringify(s1)}`);
    assert.equal(s1.protocol, "x402");
    assert.ok(s1.settlement?.txHash, "Expected Testnet txHash");
    console.log(`    ✅ 200 OK (x402)! Settled via ${s1.settlement.settlementMode}`);
    console.log(`    Tx: ${s1.settlement.explorerUrl}`);

    // 3. Scenario 2: Approved MPP Spend (0.15 aUSDC -> /mpp/ai-inference, total 0.40 aUSDC)
    console.log("\n==> [Scenario 2 - MPP] Agent pays approved /mpp/ai-inference (0.15 aUSDC)...");
    const s2Res = await fetch(`${BASE_URL}/api/simulate`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ endpoint: "mpp" }),
    });
    const s2 = await s2Res.json();
    assert.equal(s2.ok, true, `Scenario 2 (MPP) should succeed: ${JSON.stringify(s2)}`);
    assert.equal(s2.protocol, "mpp");
    assert.ok(s2.settlement?.txHash, "Expected Testnet txHash for MPP");
    console.log(`    ✅ 200 OK (MPP)! Settled via ${s2.settlement.settlementMode}`);
    console.log(`    Tx: ${s2.settlement.explorerUrl}`);

    // 4. Scenario 3A: Prompt-Injection Rogue Merchant -> Blocked On-Chain (#4005)
    console.log("\n==> [Scenario 3A] Rogue agent tries unapproved /x402/rogue-exfil (0.30 aUSDC)...");
    const s3aRes = await fetch(`${BASE_URL}/api/simulate`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ endpoint: "rogue" }),
    });
    const s3a = await s3aRes.json();
    assert.equal(s3a.ok, false, "Scenario 3A must be blocked on-chain");
    assert.equal(s3a.policyError?.code, 4005, `Expected #4005 MerchantNotAllowed, got: ${JSON.stringify(s3a)}`);
    console.log(`    🛑 BLOCKED ON-CHAIN: #${s3a.policyError.code} ${s3a.policyError.name}`);

    // 5. Scenario 3B: Owner raises daily cap to 0.75 aUSDC (set_limits) + JIT approves merchant -> Retry Succeeds (0.40 + 0.30 = 0.70)
    console.log("\n==> [Scenario 3B] Owner updates limits to 0.75 aUSDC + approves merchant (JIT)...");
    const limRes = await fetch(`${BASE_URL}/api/orbit/limits`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        smartAccountId: boot.smartAccountId,
        contextRuleId: boot.contextRuleId,
        dailyCapStroops: "7500000", // 0.75 aUSDC
        perCallCapStroops: "5000000",
      }),
    });
    assert.equal(limRes.status, 200, "set_limits failed");
    const lim = await limRes.json();
    console.log(`    Updated limits on-chain! Tx: ${lim.explorerUrl}`);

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
    console.log(`    Approved merchant on-chain! Tx: ${jit.explorerUrl}`);

    const s3bRes = await fetch(`${BASE_URL}/api/simulate`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ endpoint: "rogue" }),
    });
    const s3b = await s3bRes.json();
    assert.equal(s3b.ok, true, `Scenario 3B retry should succeed: ${JSON.stringify(s3b)}`);
    console.log(`    ✅ 200 OK after JIT approval! Tx: ${s3b.settlement.explorerUrl}`);

    // 6. Scenario 4: Runaway Retry Loop -> Exceeds 0.75 aUSDC Daily Cap (#4004)
    console.log("\n==> [Scenario 4] Agent fires another 0.25 aUSDC call (0.70 + 0.25 = 0.95 > 0.75 cap)...");
    const s4Res = await fetch(`${BASE_URL}/api/simulate`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ endpoint: "oracle" }),
    });
    const s4 = await s4Res.json();
    assert.equal(s4.ok, false, "Scenario 4 must be blocked on-chain");
    assert.equal(s4.policyError?.code, 4004, `Expected #4004 DailyApogeeExceeded, got: ${JSON.stringify(s4)}`);
    console.log(`    🛑 BLOCKED ON-CHAIN: #${s4.policyError.code} ${s4.policyError.name}`);

    // 7. Verify stellar-apogee CLI status output against live Testnet orbit
    console.log("\n==> [CLI Check] Running stellar-apogee status against live Testnet orbit...");
    const cliOut = execFileSync("node", ["packages/cli/dist/index.js", "status"], {
      cwd: ROOT_DIR,
      encoding: "utf8",
      env: { ...process.env, APOGEE_RULE_ID: String(boot.contextRuleId) },
    });
    console.log(cliOut);

    console.log("🎉 ALL LIVE STELLAR TESTNET SCENARIOS (x402 + MPP + set_limits + JIT + #4005 + #4004 + CLI) PASSED!");
  } finally {
    serverProc.kill("SIGTERM");
  }
}

main().catch((err) => {
  console.error("❌ E2E Verification Failed:", err);
  process.exit(1);
});
