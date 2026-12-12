import React, { useState } from "react";
import {
  ArrowRight,
  Bot,
  ExternalLink,
  Gauge,
  KeyRound,
  Lock,
  Orbit,
  Play,
  ShieldAlert,
  ShieldCheck,
  Zap,
} from "lucide-react";
import { HealthResponse, shortAddr } from "../types";

interface LandingViewProps {
  health: HealthResponse | null;
  onLaunchWorkstation: () => void;
  onLaunchAndBootstrap: () => void;
  busy: boolean;
}

const FLOW_STEPS = [
  {
    id: "agent",
    step: "01",
    label: "AI Agent",
    sub: "Scoped Ed25519 Key",
    detail:
      "The agent holds only a restricted Ed25519 session key (zero XLM, zero master owner access) via stellar-apogee CLI or the Mission Control runner.",
  },
  {
    id: "paywall",
    step: "02",
    label: "x402 / MPP Paywall",
    sub: "HTTP 402 Negotiation",
    detail:
      "Auto-detects x402 v2 (PAYMENT-REQUIRED) and MPP (WWW-Authenticate: Payment) challenges, then builds a SEP-41 transfer(vault -> merchant, amount) AuthEntry.",
  },
  {
    id: "account",
    step: "03",
    label: "OZ Smart Account v0.8",
    sub: "AuthDigestPreimage",
    detail:
      "ApogeeAccount.__check_auth verifies the agent's external Ed25519 signature over the Protocol 30 AuthDigestPreimage bound to the agent's ContextRule.",
  },
  {
    id: "policy",
    step: "04",
    label: "ApogeePolicy.enforce()",
    sub: "Fail-Closed Guardrails",
    detail:
      "Atomically validates rolling 24h cap (#4004), per-call cap (#4003), merchant allowlist (#4005), expiry (#4002), and kill-switch (#4001) on-chain.",
  },
  {
    id: "channels",
    step: "05",
    label: "OpenZeppelin Channels",
    sub: "Gasless Settlement",
    detail:
      "Sponsors XLM fees via parallel channel accounts on Stellar Testnet (~4s finality) and returns HTTP 200 OK with a verifiable Stellar Expert tx hash.",
  },
];

export const LandingView: React.FC<LandingViewProps> = ({
  health,
  onLaunchWorkstation,
  onLaunchAndBootstrap,
  busy,
}) => {
  const [activeStepId, setActiveStepId] = useState<string>("policy");
  const activeStep = FLOW_STEPS.find((s) => s.id === activeStepId) ?? FLOW_STEPS[3];

  return (
    <div className="landing-wrap">
      {/* HERO SECTION */}
      <section className="hero-banner">
        <div className="hero-top-row">
          <div className="eyebrow mono">
            <Orbit size={13} />
            STELLAR HACKS: FULL ORBIT · OPENZEPPELIN SMART ACCOUNTS V0.8
          </div>
          <span className="pill pill-live">
            <span className="live-dot" />
            Stellar Testnet Live ·{" "}
            {health?.settlementMode === "openzeppelin-channels"
              ? "OpenZeppelin Channels"
              : "Testnet Sponsor"}
          </span>
        </div>

        <h2 className="hero-headline">
          Bounded Autonomy for AI Agent Payments on Stellar.
        </h2>
        <p className="hero-lead">
          In orbital mechanics, <strong>apogee</strong> is the hard outer limit of an orbit. In
          Web3, it is the hard on-chain limit of what your AI agent is allowed to spend. Let AI
          agents pay <strong>x402</strong> and <strong>MPP</strong> APIs gaslessly in USDC—without
          ever giving them a blank check.
        </p>

        <div className="hero-ctas">
          <button
            className="btn btn-primary hero-btn"
            onClick={onLaunchAndBootstrap}
            disabled={busy}
          >
            <Play size={14} /> Launch 1-Click Judge Sandbox
          </button>
          <button className="btn hero-btn" onClick={onLaunchWorkstation}>
            Open Mission Control <ArrowRight size={15} />
          </button>
        </div>

        <div className="hero-proof-row mono">
          <span>10/10 Soroban Rust Tests</span>
          <span>•</span>
          <span>Unified x402 + MPP CLI</span>
          <span>•</span>
          <span>Zero XLM Held by Agent</span>
          <span>•</span>
          <span>Deep link: ?view=console</span>
        </div>
      </section>

      {/* INTERACTIVE 5-STEP CRYPTOGRAPHIC ARCHITECTURE FLOW */}
      <section className="card flow-card">
        <div className="card-header">
          <h3 className="card-title">
            <KeyRound size={14} /> Cryptographic Execution Path (Click Any Stage to Inspect)
          </h3>
          <span className="mono" style={{ fontSize: "0.72rem", color: "var(--text-muted)" }}>
            Stage {activeStep.step} / 05
          </span>
        </div>

        <div className="flow-track">
          {FLOW_STEPS.map((node, idx) => (
            <React.Fragment key={node.id}>
              <button
                type="button"
                className={`flow-node ${activeStepId === node.id ? "active" : ""}`}
                onClick={() => setActiveStepId(node.id)}
              >
                <span className="flow-step-num mono">{node.step}</span>
                <strong>{node.label}</strong>
                <span className="flow-sub mono">{node.sub}</span>
              </button>
              {idx < FLOW_STEPS.length - 1 && (
                <ArrowRight size={15} className="flow-arrow" aria-hidden="true" />
              )}
            </React.Fragment>
          ))}
        </div>

        <div className="flow-detail">
          <span className="tag tag-x402">{activeStep.label}</span>
          <p>{activeStep.detail}</p>
        </div>
      </section>

      {/* 4 HARD ON-CHAIN GUARDRAILS GRID */}
      <section className="guardrails-grid">
        <div className="card guardrail-card">
          <div className="guardrail-top">
            <div className="pillar-icon warn">
              <Orbit size={16} />
            </div>
            <span className="tag tag-402">#4004</span>
          </div>
          <h3>Rolling 24h Apogee Cap</h3>
          <p>
            Tracks cumulative spend across a rolling 17,280-ledger window. Runaway retry loops fail
            closed inside <span className="mono">__check_auth</span> the instant they cross the
            ceiling.
          </p>
        </div>

        <div className="card guardrail-card">
          <div className="guardrail-top">
            <div className="pillar-icon cyan">
              <Gauge size={16} />
            </div>
            <span className="tag tag-x402">#4003</span>
          </div>
          <h3>Per-Call Ceiling</h3>
          <p>
            Caps maximum single-request payment size so a mispriced API quote or single bad tool
            call can never consume an agent&apos;s entire daily allowance in one shot.
          </p>
        </div>

        <div className="card guardrail-card">
          <div className="guardrail-top">
            <div className="pillar-icon err">
              <ShieldAlert size={16} />
            </div>
            <span className="tag tag-402">#4005</span>
          </div>
          <h3>Merchant Allowlist + JIT</h3>
          <p>
            Inspects every SEP-41 <span className="mono">transfer()</span> destination on-chain.
            Unapproved merchants abort immediately and escalate for 1-click owner approval.
          </p>
        </div>

        <div className="card guardrail-card">
          <div className="guardrail-top">
            <div className="pillar-icon ok">
              <Lock size={16} />
            </div>
            <span className="tag tag-200">#4001</span>
          </div>
          <h3>Instant Kill-Switch</h3>
          <p>
            Owner-authorized <span className="mono">set_frozen(true)</span> halts an agent orbit in
            one ledger without rotating master keys or touching other active agent sessions.
          </p>
        </div>
      </section>

      {/* VERIFIED LIVE TESTNET CONTRACTS */}
      {health && (
        <section className="card verify-strip">
          <div className="verify-strip-head">
            <span className="card-title">
              <ShieldCheck size={14} /> Verified Live Stellar Testnet Contracts
            </span>
            <div style={{ display: "flex", gap: 8 }}>
              <button className="btn btn-sm" onClick={onLaunchWorkstation}>
                <Bot size={13} /> Open Workstation
              </button>
              <button
                className="btn btn-primary btn-sm"
                onClick={onLaunchAndBootstrap}
                disabled={busy}
              >
                <Zap size={13} /> Run Judge Sandbox
              </button>
            </div>
          </div>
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
        </section>
      )}
    </div>
  );
};
