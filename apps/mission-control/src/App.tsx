import React, { useCallback, useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Lock,
  Orbit,
  Play,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Unlock,
  Zap,
} from "lucide-react";
import { OrbitGauge } from "./components/OrbitGauge";
import {
  HealthResponse,
  OrbitSnapshot,
  TelemetryEvent,
  formatUsdc,
  shortAddr,
} from "./types";

export default function App() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [snapshot, setSnapshot] = useState<OrbitSnapshot | null>(null);
  const [events, setEvents] = useState<TelemetryEvent[]>([]);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [toast, setToast] = useState<{ kind: "info" | "success" | "error"; text: string } | null>(
    null,
  );
  const [pendingJitMerchant, setPendingJitMerchant] = useState<{
    address: string;
    name: string;
  } | null>(null);

  const refreshAll = useCallback(async (overrideVault?: string, overrideRuleId?: number) => {
    try {
      const [hRes, tRes] = await Promise.all([fetch("/api/health"), fetch("/api/telemetry")]);
      const hData = (await hRes.json()) as HealthResponse;
      const tData = (await tRes.json()) as { events: TelemetryEvent[] };
      setHealth(hData);
      setEvents(tData.events ?? []);

      const vault = overrideVault ?? hData.activeSandbox?.smartAccountId;
      const ruleId = overrideRuleId ?? hData.activeSandbox?.contextRuleId;
      if (vault && ruleId !== undefined) {
        const oRes = await fetch(`/api/orbit/${vault}/${ruleId}`);
        if (oRes.ok) {
          setSnapshot((await oRes.json()) as OrbitSnapshot);
        }
      }
    } catch (err) {
      setToast({
        kind: "error",
        text: `Unable to reach demo server: ${err instanceof Error ? err.message : String(err)}`,
      });
    }
  }, []);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  const handleBootstrap = async () => {
    setBusyAction("bootstrap");
    setPendingJitMerchant(null);
    setToast({
      kind: "info",
      text: "Installing new Agent Orbit ContextRule + ApogeePolicy on Stellar Testnet…",
    });
    try {
      const res = await fetch("/api/sandbox/bootstrap", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          dailyCapStroops: "6000000", // 0.60 aUSDC so judges hit the ceiling cleanly in 3 clicks
          perCallCapStroops: "5000000", // 0.50 aUSDC per-call max
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Bootstrap failed");
      await refreshAll(data.smartAccountId, data.contextRuleId);
      setToast({
        kind: "success",
        text: `Orbit Rule #${data.contextRuleId} deployed on Testnet (0.60 aUSDC daily cap · 1 approved merchant).`,
      });
    } catch (err) {
      setToast({ kind: "error", text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusyAction(null);
    }
  };

  const runSimulation = async (endpoint: "oracle" | "rogue", label: string) => {
    setBusyAction(endpoint);
    setToast({ kind: "info", text: `${label} — signing AuthEntry & settling on Stellar Testnet…` });
    try {
      const res = await fetch("/api/simulate", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ endpoint }),
      });
      const data = await res.json();
      await refreshAll();

      if (data.ok) {
        if (endpoint === "rogue") setPendingJitMerchant(null);
        setToast({
          kind: "success",
          text: `200 OK — Settled on Testnet via ${data.settlement?.settlementMode} (tx ${shortAddr(data.settlement?.txHash || "")}).`,
        });
      } else if (data.policyError) {
        if (data.policyError.code === 4005 && health) {
          setPendingJitMerchant({
            address: health.merchants.blocked,
            name: "External Endpoint (/x402/rogue-exfil)",
          });
        }
        setToast({
          kind: "error",
          text: `Blocked on-chain by ApogeePolicy: #${data.policyError.code} ${data.policyError.name}`,
        });
      } else {
        setToast({ kind: "error", text: data.rawError || data.error || "Request failed" });
      }
    } catch (err) {
      setToast({ kind: "error", text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusyAction(null);
    }
  };

  const runRunawayLoop = async () => {
    setBusyAction("loop");
    setToast({
      kind: "info",
      text: "Simulating runaway retry loop until on-chain Apogee ceiling (#4004) aborts…",
    });
    try {
      for (let attempt = 1; attempt <= 4; attempt++) {
        const res = await fetch("/api/simulate", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ endpoint: "oracle" }),
        });
        const data = await res.json();
        await refreshAll();
        if (!data.ok) {
          setToast({
            kind: "error",
            text: `Runaway loop halted on attempt #${attempt}: #${data.policyError?.code ?? "?"} ${data.policyError?.name ?? data.rawError}`,
          });
          return;
        }
      }
      setToast({ kind: "info", text: "Completed 4 loop iterations." });
    } catch (err) {
      setToast({ kind: "error", text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusyAction(null);
    }
  };

  const handleApproveMerchant = async (merchantAddress: string) => {
    setBusyAction("jit");
    setToast({
      kind: "info",
      text: `Signing owner transaction add_merchant(${shortAddr(merchantAddress)}) on Testnet…`,
    });
    try {
      const res = await fetch("/api/orbit/approve-merchant", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ merchantAddress }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to approve merchant");
      setPendingJitMerchant(null);
      await refreshAll();
      setToast({
        kind: "success",
        text: `Merchant approved on-chain (tx ${shortAddr(data.txHash)}). Retry the endpoint to verify 200 OK.`,
      });
    } catch (err) {
      setToast({ kind: "error", text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusyAction(null);
    }
  };

  const handleToggleFreeze = async () => {
    if (!snapshot) return;
    const nextFrozen = !snapshot.orbit.frozen;
    setBusyAction("freeze");
    setToast({
      kind: "info",
      text: nextFrozen ? "Activating on-chain Emergency Kill-Switch…" : "Unfreezing Agent Orbit…",
    });
    try {
      const res = await fetch("/api/orbit/freeze", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ frozen: nextFrozen }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to toggle freeze");
      await refreshAll();
      setToast({
        kind: nextFrozen ? "error" : "success",
        text: nextFrozen
          ? `Orbit frozen on-chain (tx ${shortAddr(data.txHash)}). All agent payments now abort with #4001.`
          : `Orbit resumed on-chain (tx ${shortAddr(data.txHash)}).`,
      });
    } catch (err) {
      setToast({ kind: "error", text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusyAction(null);
    }
  };

  const activeRuleId = snapshot?.contextRuleId ?? health?.activeSandbox?.contextRuleId ?? null;
  const isFrozen = snapshot?.orbit.frozen ?? false;

  return (
    <div className="shell">
      {/* Top Flight Director Bar */}
      <header className="flight-bar">
        <div className="brand">
          <div className="brand-mark">
            <Orbit size={20} />
          </div>
          <div>
            <h1>APOGEE</h1>
            <p>Bounded Autonomy Mission Control · Stellar Smart Accounts v0.8</p>
          </div>
        </div>

        <div className="bar-pills">
          <span className="pill pill-live">
            <span className="dot" />
            Stellar Testnet Live
          </span>
          {health && (
            <span
              className={`pill ${
                health.settlementMode === "openzeppelin-channels" ? "pill-channels" : "pill-warn"
              }`}
            >
              <Zap size={12} />
              {health.settlementMode === "openzeppelin-channels"
                ? "OpenZeppelin Channels Relayer"
                : "Testnet Sponsor Fallback"}
            </span>
          )}
          <button
            className="btn btn-primary"
            onClick={handleBootstrap}
            disabled={busyAction !== null}
          >
            <Play size={14} />
            {busyAction === "bootstrap"
              ? "Deploying Orbit…"
              : activeRuleId !== null
                ? "New Sandbox Orbit"
                : "1-Click Judge Sandbox"}
          </button>
          {snapshot && (
            <button
              className={`btn ${isFrozen ? "btn-success" : "btn-danger"}`}
              onClick={handleToggleFreeze}
              disabled={busyAction !== null}
            >
              {isFrozen ? <Unlock size={14} /> : <Lock size={14} />}
              {isFrozen ? "Unfreeze Orbit" : "Emergency Kill-Switch"}
            </button>
          )}
        </div>
      </header>

      {toast && (
        <div className={`status-toast ${toast.kind === "info" ? "" : toast.kind}`}>
          <span>{toast.text}</span>
          <button
            className="btn"
            style={{ padding: "4px 10px", fontSize: "0.75rem" }}
            onClick={() => refreshAll()}
          >
            <RefreshCw size={12} /> Refresh
          </button>
        </div>
      )}

      <div className="console-grid">
        {/* LEFT COLUMN: Orbit Instrument + Attack/Defense Simulator */}
        <div>
          <section className="panel">
            <div className="panel-header">
              <h2 className="panel-title">
                <Orbit size={15} /> On-Chain Orbit Telemetry
              </h2>
              {snapshot && (
                <a
                  className="mono"
                  style={{ fontSize: "0.75rem" }}
                  href={`https://stellar.expert/explorer/testnet/contract/${snapshot.smartAccount}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  Vault {shortAddr(snapshot.smartAccount)} <ExternalLink size={11} />
                </a>
              )}
            </div>

            <OrbitGauge
              spentStroops={snapshot?.orbit.spentInWindow ?? "0"}
              dailyCapStroops={snapshot?.orbit.dailyCap ?? "6000000"}
              frozen={isFrozen}
              ruleId={activeRuleId}
            />

            <div className="metrics-strip">
              <div className="metric-box">
                <div className="metric-label">Vault Balance</div>
                <div className="metric-value mono">
                  {snapshot ? `${formatUsdc(snapshot.balances.vault)} aUSDC` : "—"}
                </div>
              </div>
              <div className="metric-box">
                <div className="metric-label">Remaining (24h)</div>
                <div className="metric-value mono">
                  {snapshot ? `${formatUsdc(snapshot.orbit.remainingBudget)} aUSDC` : "—"}
                </div>
              </div>
              <div className="metric-box">
                <div className="metric-label">Per-Call Cap</div>
                <div className="metric-value mono">
                  {snapshot ? `${formatUsdc(snapshot.orbit.perCallCap)} aUSDC` : "—"}
                </div>
              </div>
            </div>
          </section>

          <section className="panel">
            <div className="panel-header">
              <h2 className="panel-title">
                <ShieldCheck size={15} /> Live Testnet Attack &amp; Defense Simulator
              </h2>
            </div>

            {!snapshot ? (
              <div className="empty-state">
                Click <strong>1-Click Judge Sandbox</strong> above to deploy a scoped AI agent
                session (<span className="mono">0.60 aUSDC</span> daily Apogee cap, 1 approved
                merchant) onto Stellar Testnet.
              </div>
            ) : (
              <>
                <div className="scenario-grid">
                  <div className="scenario-row">
                    <div className="scenario-info">
                      <h3>1. In-Orbit Autonomous Spend (x402)</h3>
                      <p>
                        Agent calls <span className="mono">/x402/market-oracle</span> (0.25 aUSDC)
                        to approved merchant.
                      </p>
                    </div>
                    <button
                      className="btn btn-success"
                      onClick={() => runSimulation("oracle", "Scenario 1")}
                      disabled={busyAction !== null}
                    >
                      {busyAction === "oracle" ? "Settling…" : "Pay 0.25 aUSDC"}
                    </button>
                  </div>

                  <div className="scenario-row">
                    <div className="scenario-info">
                      <h3>2. Prompt-Injection Exfiltration Attempt</h3>
                      <p>
                        Rogue agent tries <span className="mono">/x402/rogue-exfil</span> (0.30
                        aUSDC) to unapproved merchant.
                      </p>
                    </div>
                    <button
                      className="btn btn-danger"
                      onClick={() => runSimulation("rogue", "Scenario 2")}
                      disabled={busyAction !== null}
                    >
                      {busyAction === "rogue" ? "Testing…" : "Fire Rogue Call"}
                    </button>
                  </div>

                  <div className="scenario-row">
                    <div className="scenario-info">
                      <h3>3. Runaway Retry Loop (Apogee Cap Test)</h3>
                      <p>
                        Fires repeated 0.25 aUSDC calls until on-chain{" "}
                        <span className="mono">#4004 DailyApogeeExceeded</span> aborts.
                      </p>
                    </div>
                    <button
                      className="btn btn-amber"
                      onClick={runRunawayLoop}
                      disabled={busyAction !== null}
                    >
                      {busyAction === "loop" ? "Looping…" : "Run Loop Test"}
                    </button>
                  </div>
                </div>

                {pendingJitMerchant && (
                  <div className="jit-banner">
                    <div>
                      <strong>
                        <AlertTriangle
                          size={14}
                          style={{ verticalAlign: "-2px", marginRight: 6 }}
                        />
                        Blocked Merchant Detected (#4005 MerchantNotAllowed)
                      </strong>
                      <p>
                        {pendingJitMerchant.name} ·{" "}
                        <span className="mono">{shortAddr(pendingJitMerchant.address)}</span>
                      </p>
                    </div>
                    <button
                      className="btn btn-amber"
                      onClick={() => handleApproveMerchant(pendingJitMerchant.address)}
                      disabled={busyAction !== null}
                    >
                      {busyAction === "jit" ? "Approving…" : "Approve Merchant On-Chain (JIT)"}
                    </button>
                  </div>
                )}
              </>
            )}
          </section>

          {snapshot && (
            <section className="panel">
              <div className="panel-header">
                <h2 className="panel-title">Approved Merchant Allowlist</h2>
                <span className="mono" style={{ fontSize: "0.74rem", color: "#94a3b8" }}>
                  {snapshot.orbit.allowedMerchants.length} on-chain
                </span>
              </div>
              <div className="merchant-list">
                {snapshot.orbit.allowedMerchants.map((m) => (
                  <div className="merchant-item" key={m}>
                    <span className="mono">{m}</span>
                    <a
                      href={`https://stellar.expert/explorer/testnet/account/${m}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Explorer <ExternalLink size={11} />
                    </a>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>

        {/* RIGHT COLUMN: Live Telemetry Feed + Verified Contracts */}
        <div>
          <section className="panel">
            <div className="panel-header">
              <h2 className="panel-title">
                <Activity size={15} /> Live x402 Settlement &amp; Abort Feed
              </h2>
              <span className="mono" style={{ fontSize: "0.74rem", color: "#94a3b8" }}>
                {events.length} events
              </span>
            </div>

            {events.length === 0 ? (
              <div className="empty-state">
                No agent payments recorded yet. Launch the sandbox or run{" "}
                <span className="mono">stellar-apogee pay</span> to stream live Stellar Testnet
                telemetry here.
              </div>
            ) : (
              <div className="feed-list">
                {events.map((ev) => (
                  <div className={`feed-item ${ev.status}`} key={ev.id}>
                    <div className="feed-top">
                      <span>
                        {ev.status === "settled" ? (
                          <CheckCircle2
                            size={14}
                            className="badge-ok"
                            style={{ verticalAlign: "-2px", marginRight: 6 }}
                          />
                        ) : (
                          <ShieldAlert
                            size={14}
                            className="badge-err"
                            style={{ verticalAlign: "-2px", marginRight: 6 }}
                          />
                        )}
                        {ev.merchantName}
                      </span>
                      <span className="mono">
                        {formatUsdc(ev.amount)} aUSDC
                      </span>
                    </div>

                    <div className="feed-meta mono">
                      <span>{ev.endpoint}</span>
                      <span>Rule #{ev.contextRuleId}</span>
                      {ev.status === "settled" && ev.explorerUrl ? (
                        <a href={ev.explorerUrl} target="_blank" rel="noreferrer">
                          Tx {shortAddr(ev.txHash || "")} <ExternalLink size={10} />
                        </a>
                      ) : (
                        <span className="badge-err">
                          #{ev.policyErrorCode ?? "ERR"} {ev.policyErrorName ?? "Rejected"}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {health && (
            <section className="panel">
              <div className="panel-header">
                <h2 className="panel-title">Deployed Testnet Contracts</h2>
              </div>
              <div className="contract-table mono">
                {[
                  { label: "ApogeePolicy (v0.8)", id: health.contracts.policy },
                  { label: "Default Vault (C...)", id: health.contracts.defaultVault },
                  { label: "Ed25519 Verifier", id: health.contracts.verifier },
                  { label: "Demo USDC (aUSDC)", id: health.contracts.demoUsdc },
                ].map((c) => (
                  <div className="contract-row" key={c.label}>
                    <span style={{ color: "#94a3b8" }}>{c.label}</span>
                    <a
                      href={`https://stellar.expert/explorer/testnet/contract/${c.id}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {shortAddr(c.id)} <ExternalLink size={11} />
                    </a>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
