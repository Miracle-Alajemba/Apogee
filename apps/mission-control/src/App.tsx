import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Lenis from "lenis";
import {
  Activity,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Lock,
  Moon,
  Orbit,
  Play,
  Plus,
  RefreshCw,
  ShieldAlert,
  SlidersHorizontal,
  Sun,
  Terminal,
  Trash2,
  Unlock,
  Zap,
} from "lucide-react";
import { apiUrl } from "./api";
import { AgentWorkspace } from "./components/AgentWorkspace";
import { ApogeeLogo } from "./components/ApogeeLogo";
import { LandingView } from "./components/LandingView";
import { OrbitGauge } from "./components/OrbitGauge";
import {
  HealthResponse,
  OrbitSnapshot,
  TelemetryEvent,
  formatUsdc,
  shortAddr,
} from "./types";

gsap.registerPlugin(ScrollTrigger);

type Theme = "dark" | "light";
type ViewMode = "overview" | "workstation";

export default function App() {
  const [view, setView] = useState<ViewMode>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get("view") === "console" ? "workstation" : "overview";
  });
  const [theme, setTheme] = useState<Theme>(() => {
    const saved = localStorage.getItem("apogee-theme");
    return saved === "light" ? "light" : "dark";
  });
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [snapshot, setSnapshot] = useState<OrbitSnapshot | null>(null);
  const [events, setEvents] = useState<TelemetryEvent[]>([]);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [toast, setToast] = useState<{ kind: "info" | "success" | "error"; text: string } | null>(
    null,
  );
  const [dailyCapInput, setDailyCapInput] = useState("0.60");
  const [perCallInput, setPerCallInput] = useState("0.50");
  const [copiedVault, setCopiedVault] = useState(false);
  const [copiedCli, setCopiedCli] = useState(false);
  const workstationRef = useRef<HTMLDivElement>(null);

  // Sync theme attribute on initial mount
  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("apogee-theme", theme);
  }, [theme]);

  // Lenis buttery smooth scrolling synced with GSAP ticker + ScrollTrigger
  useEffect(() => {
    const lenis = new Lenis({
      duration: 1.1,
      smoothWheel: true,
      touchMultiplier: 1.4,
    });
    lenis.on("scroll", ScrollTrigger.update);

    const onTick = (time: number) => {
      lenis.raf(time * 1000);
    };
    gsap.ticker.add(onTick);
    gsap.ticker.lagSmoothing(0);

    return () => {
      gsap.ticker.remove(onTick);
      lenis.destroy();
    };
  }, []);

  // GSAP entrance when entering Mission Control workstation
  useLayoutEffect(() => {
    if (view !== "workstation" || !workstationRef.current) return;
    const ctx = gsap.context(() => {
      gsap.from(".ws-animate", {
        y: 16,
        opacity: 0,
        duration: 0.45,
        stagger: 0.06,
        ease: "power2.out",
        clearProps: "transform",
      });
    }, workstationRef);
    return () => ctx.revert();
  }, [view]);

  // Radial circular clip-path Dark/Light Theme Transition from click coordinates
  const handleToggleTheme = (e: React.MouseEvent<HTMLButtonElement>) => {
    const nextTheme: Theme = theme === "dark" ? "light" : "dark";
    const x = e.clientX || window.innerWidth / 2;
    const y = e.clientY || 32;
    const endRadius = Math.hypot(
      Math.max(x, window.innerWidth - x),
      Math.max(y, window.innerHeight - y),
    );

    const doc = document as Document & {
      startViewTransition?: (cb: () => void) => { ready: Promise<void> };
    };

    if (!doc.startViewTransition || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setTheme(nextTheme);
      return;
    }

    const transition = doc.startViewTransition(() => {
      flushSync(() => {
        setTheme(nextTheme);
      });
      document.documentElement.setAttribute("data-theme", nextTheme);
    });

    transition.ready.then(() => {
      document.documentElement.animate(
        {
          clipPath: [
            `circle(0px at ${x}px ${y}px)`,
            `circle(${endRadius}px at ${x}px ${y}px)`,
          ],
        },
        {
          duration: 620,
          easing: "cubic-bezier(0.22, 1, 0.36, 1)",
          pseudoElement: "::view-transition-new(root)",
        },
      );
    });
  };

  const navigateView = (next: ViewMode) => {
    setView(next);
    window.scrollTo({ top: 0, behavior: "smooth" });
    const url = new URL(window.location.href);
    if (next === "workstation") {
      url.searchParams.set("view", "console");
    } else {
      url.searchParams.delete("view");
    }
    window.history.replaceState({}, "", url.toString());
  };

  const refreshAll = useCallback(async (overrideVault?: string, overrideRuleId?: number) => {
    try {
      const [hRes, tRes] = await Promise.all([
        fetch(apiUrl("/api/health")),
        fetch(apiUrl("/api/telemetry")),
      ]);
      const hData = (await hRes.json()) as HealthResponse;
      const tData = (await tRes.json()) as { events: TelemetryEvent[] };
      setHealth(hData);
      setEvents(tData.events ?? []);

      const vault = overrideVault ?? hData.activeSandbox?.smartAccountId;
      const ruleId = overrideRuleId ?? hData.activeSandbox?.contextRuleId;
      if (vault && ruleId !== undefined) {
        const oRes = await fetch(apiUrl(`/api/orbit/${vault}/${ruleId}`));
        if (oRes.ok) {
          const snap = (await oRes.json()) as OrbitSnapshot;
          setSnapshot(snap);
          setDailyCapInput(formatUsdc(snap.orbit.dailyCap));
          setPerCallInput(formatUsdc(snap.orbit.perCallCap));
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
    setToast({
      kind: "info",
      text: "Installing new Agent Orbit ContextRule + ApogeePolicy on Stellar Testnet…",
    });
    try {
      const res = await fetch(apiUrl("/api/sandbox/bootstrap"), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          dailyCapStroops: "6000000",
          perCallCapStroops: "5000000",
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Bootstrap failed");
      await refreshAll(data.smartAccountId, data.contextRuleId);
      setToast({
        kind: "success",
        text: `Orbit "${data.name}" (Rule #${data.contextRuleId}) live on Stellar Testnet (0.60 aUSDC daily cap).`,
      });
    } catch (err) {
      setToast({ kind: "error", text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusyAction(null);
    }
  };

  const handleSelectOrbit = async (ruleId: number) => {
    setBusyAction("select");
    try {
      await fetch(apiUrl("/api/sandbox/select"), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ contextRuleId: ruleId }),
      });
      await refreshAll(health?.contracts.defaultVault, ruleId);
    } finally {
      setBusyAction(null);
    }
  };

  const handleApproveMerchant = async (merchantAddress: string): Promise<boolean> => {
    setBusyAction("jit");
    try {
      const res = await fetch(apiUrl("/api/orbit/approve-merchant"), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ merchantAddress }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to approve merchant");
      await refreshAll();
      setToast({
        kind: "success",
        text: `Merchant ${shortAddr(merchantAddress)} approved on-chain (tx ${shortAddr(data.txHash)}).`,
      });
      return true;
    } catch (err) {
      setToast({ kind: "error", text: err instanceof Error ? err.message : String(err) });
      return false;
    } finally {
      setBusyAction(null);
    }
  };

  const handleRemoveMerchant = async (merchantAddress: string) => {
    setBusyAction(`rm_${merchantAddress}`);
    setToast({
      kind: "info",
      text: `Signing owner tx remove_merchant(${shortAddr(merchantAddress)}) on Testnet…`,
    });
    try {
      const res = await fetch(apiUrl("/api/orbit/remove-merchant"), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ merchantAddress }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to revoke merchant");
      await refreshAll();
      setToast({
        kind: "success",
        text: `Merchant revoked on-chain (tx ${shortAddr(data.txHash)}).`,
      });
    } catch (err) {
      setToast({ kind: "error", text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusyAction(null);
    }
  };

  const handleUpdateLimits = async (e: React.FormEvent) => {
    e.preventDefault();
    const dailyNum = Number.parseFloat(dailyCapInput);
    const perCallNum = Number.parseFloat(perCallInput);
    if (!Number.isFinite(dailyNum) || !Number.isFinite(perCallNum) || dailyNum <= 0 || perCallNum <= 0) {
      setToast({ kind: "error", text: "Enter positive aUSDC caps." });
      return;
    }
    if (perCallNum > dailyNum) {
      setToast({ kind: "error", text: "Per-call cap cannot exceed daily Apogee cap." });
      return;
    }
    setBusyAction("limits");
    setToast({ kind: "info", text: "Updating on-chain ApogeePolicy limits on Stellar Testnet…" });
    try {
      const res = await fetch(apiUrl("/api/orbit/limits"), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          dailyCapStroops: BigInt(Math.round(dailyNum * 10_000_000)).toString(),
          perCallCapStroops: BigInt(Math.round(perCallNum * 10_000_000)).toString(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update limits");
      await refreshAll();
      setToast({
        kind: "success",
        text: `Limits updated on-chain: ${dailyNum.toFixed(2)}/day · ${perCallNum.toFixed(2)}/call (tx ${shortAddr(data.txHash)}).`,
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
      const res = await fetch(apiUrl("/api/orbit/freeze"), {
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
          ? `Orbit frozen on-chain (tx ${shortAddr(data.txHash)}). All agent calls now abort with #4001.`
          : `Orbit resumed on-chain (tx ${shortAddr(data.txHash)}).`,
      });
    } catch (err) {
      setToast({ kind: "error", text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusyAction(null);
    }
  };

  const vaultAddress = snapshot?.smartAccount || health?.contracts.defaultVault || "";
  const activeRuleId = snapshot?.contextRuleId ?? health?.activeSandbox?.contextRuleId ?? null;
  const isFrozen = snapshot?.orbit.frozen ?? false;

  const copyVaultAddress = async () => {
    if (!vaultAddress) return;
    await navigator.clipboard.writeText(vaultAddress);
    setCopiedVault(true);
    setTimeout(() => setCopiedVault(false), 1600);
  };

  const copyCli = async () => {
    if (!snapshot?.cliSnippet) return;
    await navigator.clipboard.writeText(snapshot.cliSnippet);
    setCopiedCli(true);
    setTimeout(() => setCopiedCli(false), 1600);
  };

  return (
    <div className="workstation">
      {/* CLEAN, MINIMAL TOP NAV BAR */}
      <header className="command-bar">
        <button
          type="button"
          className="brand-cluster brand-btn"
          onClick={() => navigateView("overview")}
        >
          <ApogeeLogo size={28} />
          <span className="brand-title">APOGEE</span>
        </button>

        <nav className="view-switch" aria-label="Workspace navigation">
          <button
            className={`view-switch-btn ${view === "overview" ? "active" : ""}`}
            onClick={() => navigateView("overview")}
          >
            Overview
          </button>
          <button
            className={`view-switch-btn ${view === "workstation" ? "active" : ""}`}
            onClick={() => navigateView("workstation")}
          >
            Mission Control
          </button>
        </nav>

        <div className="command-actions">
          <button
            className="btn btn-sm theme-toggle-btn"
            style={{ width: 32, height: 32, padding: 0 }}
            onClick={handleToggleTheme}
            title={theme === "dark" ? "Switch to Light Theme" : "Switch to Dark Theme"}
            aria-label={theme === "dark" ? "Switch to Light Theme" : "Switch to Dark Theme"}
          >
            {theme === "dark" ? <Sun size={15} /> : <Moon size={15} />}
          </button>

          {view === "overview" ? (
            <button
              className="btn btn-primary btn-sm"
              onClick={() => navigateView("workstation")}
            >
              Launch App <ArrowRight size={13} />
            </button>
          ) : (
            <button
              className="btn btn-primary btn-sm"
              onClick={handleBootstrap}
              disabled={busyAction !== null}
            >
              {activeRuleId !== null ? <Plus size={13} /> : <Play size={13} />}
              {busyAction === "bootstrap"
                ? "Deploying…"
                : activeRuleId !== null
                  ? "Add Agent Orbit"
                  : "1-Click Judge Sandbox"}
            </button>
          )}
        </div>
      </header>

      {view === "overview" ? (
        <LandingView
          health={health}
          onLaunchWorkstation={() => navigateView("workstation")}
          onLaunchAndBootstrap={() => {
            navigateView("workstation");
            handleBootstrap();
          }}
          busy={busyAction !== null}
        />
      ) : (
        <div ref={workstationRef}>
          {/* DEDICATED MISSION CONTROL SUB-TOOLBAR (Keeps Top Nav Clean) */}
          <div className="ws-toolbar ws-animate">
            <div className="ws-toolbar-left">
              {vaultAddress && (
                <div className="vault-pill mono">
                  <span style={{ color: "var(--text-muted)" }}>VAULT</span>
                  <span>{shortAddr(vaultAddress)}</span>
                  <button className="icon-btn" onClick={copyVaultAddress} title="Copy Vault Contract ID">
                    {copiedVault ? <Check size={12} /> : <Copy size={12} />}
                  </button>
                  <a
                    className="icon-btn"
                    href={`https://stellar.expert/explorer/testnet/contract/${vaultAddress}`}
                    target="_blank"
                    rel="noreferrer"
                    title="Open Vault on Stellar Expert"
                  >
                    <ExternalLink size={12} />
                  </a>
                </div>
              )}

              <span className="pill pill-live">
                <span className="live-dot" />
                Stellar Testnet
              </span>

              {health && (
                <span
                  className={`pill ${
                    health.settlementMode === "openzeppelin-channels" ? "pill-channels" : "pill-warn"
                  }`}
                >
                  <Zap size={12} />
                  {health.settlementMode === "openzeppelin-channels"
                    ? "OZ Channels"
                    : "Sponsor Fallback"}
                </span>
              )}
            </div>

            {snapshot && (
              <button
                className={`btn btn-sm ${isFrozen ? "btn-ok" : "btn-danger"}`}
                onClick={handleToggleFreeze}
                disabled={busyAction !== null}
              >
                {isFrozen ? <Unlock size={13} /> : <Lock size={13} />}
                {isFrozen ? "Unfreeze Orbit" : "Emergency Kill-Switch"}
              </button>
            )}
          </div>

          {toast && (
            <div className={`status-banner ${toast.kind === "info" ? "" : toast.kind}`}>
              <span>{toast.text}</span>
              <button className="btn btn-sm" onClick={() => refreshAll()}>
                <RefreshCw size={12} /> Sync
              </button>
            </div>
          )}

          {/* 3-COLUMN EXECUTIVE WORKSTATION */}
          <div className="workstation-grid">
            {/* LEFT COLUMN: On-Chain Policy & Orbit Guardrails */}
            <aside className="ws-animate">
              <section className="card">
                <div className="card-header">
                  <h2 className="card-title">
                    <Orbit size={14} /> Policy &amp; Orbit Guardrails
                  </h2>
                </div>

                {health && health.orbits.length > 0 && (
                  <div className="orbit-tabs">
                    {health.orbits.map((o) => (
                      <button
                        key={o.contextRuleId}
                        className={`orbit-tab ${activeRuleId === o.contextRuleId ? "active" : ""}`}
                        onClick={() => handleSelectOrbit(o.contextRuleId)}
                        disabled={busyAction !== null}
                      >
                        {o.name} #{o.contextRuleId}
                      </button>
                    ))}
                  </div>
                )}

                <OrbitGauge
                  spentStroops={snapshot?.orbit.spentInWindow ?? "0"}
                  dailyCapStroops={snapshot?.orbit.dailyCap ?? "6000000"}
                  frozen={isFrozen}
                  ruleId={activeRuleId}
                />

                <div className="metrics-grid">
                  <div className="metric-cell">
                    <div className="metric-label">Vault</div>
                    <div className="metric-val mono">
                      {snapshot ? `${formatUsdc(snapshot.balances.vault)}` : "--"}
                    </div>
                  </div>
                  <div className="metric-cell">
                    <div className="metric-label">Remaining</div>
                    <div className="metric-val mono">
                      {snapshot ? `${formatUsdc(snapshot.orbit.remainingBudget)}` : "--"}
                    </div>
                  </div>
                  <div className="metric-cell">
                    <div className="metric-label">Per-Call</div>
                    <div className="metric-val mono">
                      {snapshot ? `${formatUsdc(snapshot.orbit.perCallCap)}` : "--"}
                    </div>
                  </div>
                </div>

                {snapshot && (
                  <form className="limits-form" onSubmit={handleUpdateLimits}>
                    <div className="field">
                      <label htmlFor="dailyCap">Daily (aUSDC)</label>
                      <input
                        id="dailyCap"
                        type="number"
                        step="0.05"
                        min="0.05"
                        value={dailyCapInput}
                        onChange={(e) => setDailyCapInput(e.target.value)}
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="perCallCap">Per-Call</label>
                      <input
                        id="perCallCap"
                        type="number"
                        step="0.05"
                        min="0.05"
                        value={perCallInput}
                        onChange={(e) => setPerCallInput(e.target.value)}
                      />
                    </div>
                    <button
                      type="submit"
                      className="btn btn-sm"
                      disabled={busyAction !== null}
                      style={{ height: 34 }}
                    >
                      <SlidersHorizontal size={12} /> Set
                    </button>
                  </form>
                )}
              </section>

              {snapshot && (
                <section className="card">
                  <div className="card-header">
                    <h2 className="card-title">Merchant Allowlist</h2>
                    <span className="mono" style={{ fontSize: "0.72rem", color: "var(--text-muted)" }}>
                      {snapshot.orbit.allowedMerchants.length} approved
                    </span>
                  </div>
                  <div className="merchant-list">
                    {snapshot.orbit.allowedMerchants.map((m) => (
                      <div className="merchant-row" key={m}>
                        <span className="mono">{shortAddr(m)}</span>
                        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                          <a
                            className="icon-btn"
                            href={`https://stellar.expert/explorer/testnet/account/${m}`}
                            target="_blank"
                            rel="noreferrer"
                            title="View on Stellar Expert"
                          >
                            <ExternalLink size={12} />
                          </a>
                          <button
                            className="btn btn-danger btn-sm"
                            style={{ padding: "3px 7px" }}
                            onClick={() => handleRemoveMerchant(m)}
                            disabled={busyAction !== null}
                            title="Revoke merchant on-chain"
                          >
                            <Trash2 size={11} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </aside>

            {/* CENTER COLUMN: Autonomous Agent Workspace */}
            <main className="ws-animate">
              <AgentWorkspace
                health={health}
                snapshot={snapshot}
                onRefresh={() => refreshAll()}
                onApproveMerchant={handleApproveMerchant}
                disabled={busyAction !== null}
              />
            </main>

            {/* RIGHT COLUMN: Cryptographic Audit Feed + CLI + Deployed Contracts */}
            <aside className="col-audit ws-animate">
              <section className="card">
                <div className="card-header">
                  <h2 className="card-title">
                    <Activity size={14} /> Settlement &amp; Policy Audit Feed
                  </h2>
                  <span className="mono" style={{ fontSize: "0.72rem", color: "var(--text-muted)" }}>
                    {events.length} events
                  </span>
                </div>

                {events.length === 0 ? (
                  <div className="empty-box">
                    On-chain settlements and <span className="mono">ApogeePolicy</span> aborts will
                    stream here with protocol tags and Stellar Expert links.
                  </div>
                ) : (
                  <div className="audit-list">
                    {events.map((ev) => (
                      <div className={`audit-row ${ev.status}`} key={ev.id}>
                        <div className="audit-top">
                          <span>
                            {ev.status === "settled" ? (
                              <CheckCircle2
                                size={13}
                                style={{ color: "var(--status-ok)", verticalAlign: "-2px", marginRight: 5 }}
                              />
                            ) : (
                              <ShieldAlert
                                size={13}
                                style={{ color: "var(--status-err)", verticalAlign: "-2px", marginRight: 5 }}
                              />
                            )}
                            {ev.merchantName}
                          </span>
                          <span className="mono">{formatUsdc(ev.amount)}</span>
                        </div>

                        <div className="audit-sub mono">
                          <span className={`tag ${ev.protocol === "mpp" ? "tag-mpp" : "tag-x402"}`}>
                            {ev.protocol || "x402"}
                          </span>
                          <span className={`tag ${ev.status === "settled" ? "tag-200" : "tag-402"}`}>
                            {ev.status === "settled" ? "200 OK" : "402 BLOCKED"}
                          </span>
                          {ev.status === "settled" && ev.explorerUrl ? (
                            <a href={ev.explorerUrl} target="_blank" rel="noreferrer">
                              {shortAddr(ev.txHash || "")} <ExternalLink size={10} />
                            </a>
                          ) : (
                            <span style={{ color: "var(--status-err-text)" }}>
                              #{ev.policyErrorCode ?? "ERR"} {ev.policyErrorName ?? "Rejected"}
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {snapshot?.cliSnippet && (
                <section className="card">
                  <div className="card-header">
                    <h2 className="card-title">
                      <Terminal size={14} /> CLI Session (`stellar-apogee`)
                    </h2>
                    <button className="btn btn-sm" onClick={copyCli}>
                      {copiedCli ? <Check size={12} /> : <Copy size={12} />}
                      {copiedCli ? "Copied" : "Copy"}
                    </button>
                  </div>
                  <div className="cli-snippet">{snapshot.cliSnippet}</div>
                </section>
              )}

              {health && (
                <section className="card">
                  <div className="card-header">
                    <h2 className="card-title">Verified Testnet Contracts</h2>
                  </div>
                  <div className="contract-list mono">
                    {[
                      { label: "ApogeePolicy", id: health.contracts.policy },
                      { label: "Smart Vault", id: vaultAddress },
                      { label: "Ed25519 Verifier", id: health.contracts.verifier },
                      { label: "Demo USDC", id: health.contracts.demoUsdc },
                    ].map((c) => (
                      <div className="contract-item" key={c.label}>
                        <span style={{ color: "var(--text-secondary)" }}>{c.label}</span>
                        <a
                          href={`https://stellar.expert/explorer/testnet/contract/${c.id}`}
                          target="_blank"
                          rel="noreferrer"
                        >
                          {shortAddr(c.id)} <ExternalLink size={10} />
                        </a>
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </aside>
          </div>
        </div>
      )}
    </div>
  );
}
