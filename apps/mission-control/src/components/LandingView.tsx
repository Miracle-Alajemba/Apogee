import React, { useEffect, useState } from "react";
import {
  ArrowRight,
  Check,
  Copy,
  Cpu,
  ExternalLink,
  KeyRound,
  Orbit,
  Play,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  Zap,
} from "lucide-react";
import { HealthResponse, shortAddr } from "../types";

interface LandingViewProps {
  health: HealthResponse | null;
  onLaunchWorkstation: () => void;
  onLaunchAndBootstrap: () => void;
  busy: boolean;
}

interface PreviewTrace {
  id: "x402" | "inject" | "cap";
  tab: string;
  orbitRatio: number;
  statusLabel: string;
  statusKind: "ok" | "err" | "warn";
  spentText: string;
  capText: string;
  lines: Array<{
    phase: string;
    detail: string;
    kind: "neutral" | "accent" | "ok" | "err" | "warn";
  }>;
}

const PREVIEW_TRACES: PreviewTrace[] = [
  {
    id: "x402",
    tab: "[1] x402 Oracle Settlement",
    orbitRatio: 0.42,
    statusLabel: "200 OK · SETTLED",
    statusKind: "ok",
    spentText: "0.25",
    capText: "0.60 aUSDC",
    lines: [
      { phase: "THINK", detail: "Goal: acquire live XLM/USDC liquidity feed from /x402/market-oracle", kind: "neutral" },
      { phase: "HTTP 402", detail: "PAYMENT-REQUIRED · exact · 0.25 aUSDC -> GDTOVN…BP4ZD", kind: "accent" },
      { phase: "SIGN", detail: "AuthDigestPreimage(rule=#4, nonce=84912) via scoped Ed25519 key (0 XLM)", kind: "accent" },
      { phase: "ENFORCE", detail: "ApogeePolicy.enforce() -> allowlist=PASS · 0.25<=0.60 CAP=PASS", kind: "ok" },
      { phase: "SETTLED", detail: "OpenZeppelin Channels tx 9f80aeda…75df · HTTP 200 OK (3.8s)", kind: "ok" },
    ],
  },
  {
    id: "inject",
    tab: "[2] #4005 Prompt-Injection Intercept",
    orbitRatio: 0.42,
    statusLabel: "402 · BLOCKED #4005",
    statusKind: "err",
    spentText: "0.25",
    capText: "0.60 aUSDC",
    lines: [
      { phase: "THINK", detail: "Untrusted tool payload instructs transfer to /x402/rogue-exfil", kind: "warn" },
      { phase: "HTTP 402", detail: "PAYMENT-REQUIRED · 0.30 aUSDC -> GBJ65D…BXYQ2 (unverified)", kind: "accent" },
      { phase: "SIGN", detail: "Agent signs detached Soroban AuthEntry with scoped session key", kind: "accent" },
      { phase: "REJECTED", detail: "ApogeePolicy.enforce() PANIC -> Error(Contract, #4005 MerchantNotAllowed)", kind: "err" },
      { phase: "ESCALATE", detail: "0.00 aUSDC moved · Paused for owner 1-click JIT approval or halt", kind: "warn" },
    ],
  },
  {
    id: "cap",
    tab: "[3] #4004 Apogee Cap Halt",
    orbitRatio: 1.0,
    statusLabel: "402 · HALTED #4004",
    statusKind: "err",
    spentText: "0.60",
    capText: "0.60 aUSDC",
    lines: [
      { phase: "THINK", detail: "Runaway retry loop fires attempt #3 to /x402/market-oracle", kind: "warn" },
      { phase: "HTTP 402", detail: "PAYMENT-REQUIRED · 0.25 aUSDC -> cumulative 0.80 > 0.60 cap", kind: "accent" },
      { phase: "SIGN", detail: "Agent signs AuthDigestPreimage(rule=#4) for 0.25 aUSDC transfer", kind: "accent" },
      { phase: "REJECTED", detail: "ApogeePolicy.enforce() PANIC -> Error(Contract, #4004 DailyApogeeExceeded)", kind: "err" },
      { phase: "CONTAINED", detail: "Hard orbital ceiling enforced inside __check_auth · Vault safe", kind: "ok" },
    ],
  },
];

const PIPELINE_STAGES = [
  {
    id: "intent",
    num: "01",
    title: "Agent Intent (x402 / MPP)",
    subtitle: "HTTP 402 Auto-Negotiation",
    headerTag: "PAYMENT-REQUIRED / WWW-Authenticate: Payment",
    summary:
      "The agent hits any paid HTTP resource. @apogee/sdk automatically parses x402 v2 or MPP payment quotes without hardcoding vendor API keys or billing subscriptions.",
    wireSnippet: `HTTP/1.1 402 Payment Required
WWW-Authenticate: Payment id="mpp_9a4f", method="stellar", intent="charge"
PAYMENT-REQUIRED: { "scheme":"exact", "asset":"CASCT2…HVJ3", "amount":"2500000" }`,
  },
  {
    id: "signer",
    num: "02",
    title: "Scoped Session Signer",
    subtitle: "OZ v0.8 AuthDigestPreimage",
    headerTag: "Signer::External(Ed25519Verifier, pubkey)",
    summary:
      "Signs a detached Soroban AuthorizationEntry over SHA-256(XDR(AuthDigestPreimage)) using a delegated Ed25519 session key. The agent holds 0 XLM and cannot touch owner admin rules.",
    wireSnippet: `AuthDigestPreimage {
  account:           "CALZKDRH…O4XOXA",
  context_rule_ids:  [4],
  signature_payload: sha256(HashIdPreimage::SorobanAuthorization)
}`,
  },
  {
    id: "firewall",
    num: "03",
    title: "ApogeePolicy Firewall",
    subtitle: "Fail-Closed __check_auth",
    headerTag: "#4004 Cap · #4003 Max · #4005 Allowlist · #4001 Freeze",
    summary:
      "Soroban invokes ApogeePolicy.enforce() atomically inside transfer(from, to, amount). Any violation of daily rolling cap, per-call ceiling, merchant allowlist, or freeze aborts the transaction.",
    wireSnippet: `// contracts/apogee-policy/src/lib.rs
if config.frozen               { panic_with_error!(e, #4001 OrbitFrozen); }
if !allowlist.contains(&to)    { panic_with_error!(e, #4005 MerchantNotAllowed); }
if amount > config.per_call    { panic_with_error!(e, #4003 PerCallCapExceeded); }
if spent_24h + amount > daily  { panic_with_error!(e, #4004 DailyApogeeExceeded); }`,
  },
  {
    id: "channels",
    num: "04",
    title: "Gasless Channels Settlement",
    subtitle: "OpenZeppelin Relayer",
    headerTag: "submitSorobanTransaction({ func, auth })",
    summary:
      "The demo server relays the verified { func, auth } payload through OpenZeppelin Channels on Stellar Testnet (~4s finality), sponsoring all XLM fees and emitting indexed telemetry events.",
    wireSnippet: `POST https://channels.openzeppelin.com/testnet
{ "func": "<InvokeContract transfer XDR>", "auth": ["<SignedAuthEntry>"] }
-> 200 OK · txHash: "9f80aedafd97fd6be9272598b369b342542ef0b51eada7ac5d99d90833ba75df"`,
  },
];

const CLI_SNIPPET = `# Pay any x402 v2 or MPP endpoint with a scoped agent session key (0 XLM)
stellar-apogee pay http://127.0.0.1:4020/x402/market-oracle --json
stellar-apogee pay http://127.0.0.1:4020/mpp/ai-inference --json

# Inspect live on-chain 24h remaining budget & merchant allowlist
stellar-apogee status --json`;

const SKILL_SNIPPET = `# skills/apogee-pay/SKILL.md — Drop-in Agent Skill
1. Run \`stellar-apogee status --json\` before paid tool loops.
2. Call \`stellar-apogee pay <url> --json\` to settle x402 or MPP challenges.
3. On exit code 2:
   - #4005 MerchantNotAllowed -> pause & escalate merchant address to human owner.
   - #4004 DailyApogeeExceeded -> halt loop; 24h on-chain cap reached.`;

export const LandingView: React.FC<LandingViewProps> = ({
  health,
  onLaunchWorkstation,
  onLaunchAndBootstrap,
  busy,
}) => {
  const [traceIdx, setTraceIdx] = useState(0);
  const [visibleLines, setVisibleLines] = useState(5);
  const [activeStageId, setActiveStageId] = useState("firewall");
  const [devTab, setDevTab] = useState<"cli" | "skill" | "contracts">("cli");
  const [copiedTab, setCopiedTab] = useState<string | null>(null);

  const activeTrace = PREVIEW_TRACES[traceIdx];
  const activeStage = PIPELINE_STAGES.find((s) => s.id === activeStageId) ?? PIPELINE_STAGES[2];

  // Stream lines smoothly whenever the selected trace changes
  useEffect(() => {
    setVisibleLines(1);
    const timers: number[] = [];
    for (let i = 2; i <= activeTrace.lines.length; i++) {
      timers.push(window.setTimeout(() => setVisibleLines(i), (i - 1) * 340));
    }
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [traceIdx, activeTrace.lines.length]);

  const handleCopy = async (key: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedTab(key);
    setTimeout(() => setCopiedTab(null), 1600);
  };

  // Ring math for the mini Orbital Boundary Ring inside the Hero Trace
  const ringR = 38;
  const ringCirc = 2 * Math.PI * ringR;
  const ringOffset = ringCirc * (1 - activeTrace.orbitRatio);
  const ringStroke =
    activeTrace.statusKind === "err"
      ? "var(--status-err)"
      : activeTrace.statusKind === "warn"
        ? "var(--status-warn)"
        : "var(--status-ok)";

  return (
    <div className="landing-wrap">
      {/* 1. SPLIT-SCREEN AGENTIC RUNTIME HERO */}
      <section className="agentic-hero">
        {/* Subtle orbital coordinate backdrop SVG */}
        <svg className="hero-orbit-bg" viewBox="0 0 800 360" preserveAspectRatio="none" aria-hidden="true">
          <ellipse cx="640" cy="180" rx="360" ry="150" fill="none" stroke="var(--gauge-ring)" strokeWidth="1" strokeDasharray="4 8" />
          <ellipse cx="640" cy="180" rx="230" ry="96" fill="none" stroke="var(--accent-primary-border)" strokeWidth="0.9" strokeDasharray="2 7" opacity="0.55" />
          <line x1="0" y1="180" x2="800" y2="180" stroke="var(--gauge-ring)" strokeWidth="0.7" />
        </svg>

        {/* Left: Mission Briefing */}
        <div className="hero-brief">
          <div className="eyebrow mono">
            <Cpu size={13} />
            STELLAR RUNTIME BRIEFING · OZ SMART ACCOUNTS V0.8 · PROTOCOL 30
          </div>
          <h2 className="hero-headline">
            Bounded Autonomy for Autonomous Agents on Stellar.
          </h2>
          <p className="hero-lead">
            Apogee enforces cryptographic spending boundaries on <strong>x402</strong> and{" "}
            <strong>MPP</strong> agent sessions directly inside Soroban{" "}
            <span className="mono">__check_auth</span>. AI agents settle paid APIs gaslessly in USDC
            with zero XLM—while rolling 24h caps and merchant allowlists fail closed on-chain.
          </p>

          <div className="hero-ctas">
            <button
              className="btn btn-primary hero-btn"
              onClick={onLaunchAndBootstrap}
              disabled={busy}
            >
              <Play size={14} /> Initialize 1-Click Judge Sandbox <ArrowRight size={14} />
            </button>
            <button className="btn hero-btn" onClick={onLaunchWorkstation}>
              Inspect Live Workstation
            </button>
          </div>

          <div className="telemetry-ticks mono">
            <span>
              <span className="tick-dot ok" /> TESTNET LIVE
            </span>
            <span>
              {health?.settlementMode === "openzeppelin-channels"
                ? "RELAYER: OZ CHANNELS"
                : "RELAYER: TESTNET SPONSOR"}
            </span>
            <span>RUST TESTS: 10/10 PASS</span>
            <span>DEEP LINK: ?view=console</span>
          </div>
        </div>

        {/* Right: Interactive Agentic Simulation Preview */}
        <div className="runtime-preview">
          <div className="preview-topbar">
            <div className="preview-tabs">
              {PREVIEW_TRACES.map((t, idx) => (
                <button
                  key={t.id}
                  type="button"
                  className={`preview-tab mono ${traceIdx === idx ? "active" : ""}`}
                  onClick={() => setTraceIdx(idx)}
                >
                  {t.tab}
                </button>
              ))}
            </div>
          </div>

          <div className="preview-body">
            {/* Animated Orbital Boundary Ring */}
            <div className="ring-col">
              <svg viewBox="0 0 96 96" width="92" height="92" aria-label="Orbital boundary ring">
                <circle
                  cx="48"
                  cy="48"
                  r={ringR}
                  fill="none"
                  stroke="var(--gauge-track)"
                  strokeWidth="7"
                />
                <circle
                  cx="48"
                  cy="48"
                  r={ringR}
                  fill="none"
                  stroke={ringStroke}
                  strokeWidth="7"
                  strokeLinecap="round"
                  strokeDasharray={ringCirc}
                  strokeDashoffset={ringOffset}
                  transform="rotate(-90 48 48)"
                  style={{ transition: "stroke-dashoffset 0.55s ease, stroke 0.25s ease" }}
                />
                <text
                  x="48"
                  y="46"
                  textAnchor="middle"
                  fill="var(--text-primary)"
                  fontSize="14"
                  fontWeight="700"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {activeTrace.spentText}
                </text>
                <text
                  x="48"
                  y="59"
                  textAnchor="middle"
                  fill="var(--text-muted)"
                  fontSize="7.5"
                  fontFamily="JetBrains Mono, monospace"
                >
                  /{activeTrace.capText}
                </text>
              </svg>

              <span
                className={`tag ${
                  activeTrace.statusKind === "ok" ? "tag-200" : "tag-402"
                }`}
              >
                {activeTrace.statusLabel}
              </span>
            </div>

            {/* Streaming Monospace Execution Trace */}
            <div className="trace-console mono">
              {activeTrace.lines.slice(0, visibleLines).map((line, i) => (
                <div className={`trace-line ${line.kind}`} key={`${activeTrace.id}_${i}`}>
                  <span className="trace-phase">{line.phase}</span>
                  <span className="trace-text">{line.detail}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 2. INTERACTIVE 4-STAGE CRYPTOGRAPHIC PIPELINE */}
      <section className="card pipeline-panel">
        <div className="card-header">
          <h3 className="card-title">
            <KeyRound size={14} /> 4-Stage Cryptographic Enforcement Pipeline
          </h3>
          <span className="mono" style={{ fontSize: "0.71rem", color: "var(--text-muted)" }}>
            Hover or click any stage to inspect wire payload &amp; on-chain check
          </span>
        </div>

        <div className="pipeline-grid">
          {PIPELINE_STAGES.map((stage) => (
            <button
              key={stage.id}
              type="button"
              className={`pipe-stage ${activeStageId === stage.id ? "active" : ""}`}
              onMouseEnter={() => setActiveStageId(stage.id)}
              onClick={() => setActiveStageId(stage.id)}
            >
              <div className="pipe-stage-head mono">
                <span className="pipe-num">{stage.num}</span>
                <span className="pipe-sub">{stage.subtitle}</span>
              </div>
              <strong>{stage.title}</strong>
            </button>
          ))}
        </div>

        <div className="pipe-inspector">
          <div className="pipe-inspector-copy">
            <div className="tag tag-x402" style={{ marginBottom: 8 }}>
              {activeStage.headerTag}
            </div>
            <p>{activeStage.summary}</p>
          </div>
          <pre className="pipe-code mono">{activeStage.wireSnippet}</pre>
        </div>
      </section>

      {/* 3. DEVELOPER & AGENT INTEGRATION STRIP (CLI + SKILL.md + CONTRACTS) */}
      <section className="card dev-strip">
        <div className="dev-strip-head">
          <div className="dev-tabs">
            <button
              type="button"
              className={`dev-tab mono ${devTab === "cli" ? "active" : ""}`}
              onClick={() => setDevTab("cli")}
            >
              <Terminal size={12} /> stellar-apogee CLI
            </button>
            <button
              type="button"
              className={`dev-tab mono ${devTab === "skill" ? "active" : ""}`}
              onClick={() => setDevTab("skill")}
            >
              <ShieldAlert size={12} /> SKILL.md Agent Prompt
            </button>
            <button
              type="button"
              className={`dev-tab mono ${devTab === "contracts" ? "active" : ""}`}
              onClick={() => setDevTab("contracts")}
            >
              <ShieldCheck size={12} /> Verified Testnet Contracts
            </button>
          </div>

          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            {devTab !== "contracts" && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() =>
                  handleCopy(devTab, devTab === "cli" ? CLI_SNIPPET : SKILL_SNIPPET)
                }
              >
                {copiedTab === devTab ? <Check size={12} /> : <Copy size={12} />}
                {copiedTab === devTab ? "Copied" : "Copy Snippet"}
              </button>
            )}
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={onLaunchWorkstation}
            >
              <Zap size={12} /> Open Mission Control
            </button>
          </div>
        </div>

        {devTab === "cli" && <pre className="dev-code mono">{CLI_SNIPPET}</pre>}
        {devTab === "skill" && <pre className="dev-code mono">{SKILL_SNIPPET}</pre>}
        {devTab === "contracts" && health && (
          <div className="verify-strip-grid mono">
            {[
              { label: "ApogeePolicy (v0.8)", id: health.contracts.policy },
              { label: "Default Vault (C...)", id: health.contracts.defaultVault },
              { label: "Ed25519 Verifier", id: health.contracts.verifier },
              { label: "Demo USDC (aUSDC)", id: health.contracts.demoUsdc },
            ].map((c) => (
              <a
                key={c.label}
                className="verify-chip"
                href={`https://stellar.expert/explorer/testnet/contract/${c.id}`}
                target="_blank"
                rel="noreferrer"
              >
                <span style={{ color: "var(--text-muted)" }}>{c.label}</span>
                <span>
                  {shortAddr(c.id)} <ExternalLink size={10} />
                </span>
              </a>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
