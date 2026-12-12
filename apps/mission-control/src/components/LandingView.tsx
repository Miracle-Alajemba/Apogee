import React from "react";
import { ArrowRight, ExternalLink, Play } from "lucide-react";
import { HealthResponse, shortAddr } from "../types";

interface LandingViewProps {
  health: HealthResponse | null;
  onLaunchWorkstation: () => void;
  onLaunchAndBootstrap: () => void;
  busy: boolean;
}

export const LandingView: React.FC<LandingViewProps> = ({
  health,
  onLaunchWorkstation,
  onLaunchAndBootstrap,
  busy,
}) => {
  return (
    <div className="minimal-landing">
      {/* Centered Breathable Hero */}
      <section className="minimal-hero">
        <div className="minimal-eyebrow mono">
          <span className="live-dot" style={{ color: "var(--status-ok)" }} />
          Stellar Smart Accounts v0.8 · x402 &amp; MPP
        </div>

        <h2 className="minimal-headline">
          Bounded autonomy for AI agents on Stellar.
        </h2>

        <p className="minimal-sub">
          Set a daily USDC limit and an approved merchant list on-chain. Your AI agents pay APIs
          autonomously—and fail closed the moment they cross the line.
        </p>

        <div className="minimal-actions">
          <button
            className="btn btn-primary minimal-cta"
            onClick={onLaunchAndBootstrap}
            disabled={busy}
          >
            <Play size={14} /> Launch 1-Click Judge Sandbox
          </button>
          <button className="minimal-link-btn" onClick={onLaunchWorkstation}>
            Open Mission Control <ArrowRight size={15} />
          </button>
        </div>

        {/* Clean, Unboxed Orbital Centerpiece */}
        <div className="orbital-stage" aria-hidden="true">
          <svg viewBox="0 0 640 210" width="100%" style={{ maxWidth: 640, display: "block" }}>
            <defs>
              <radialGradient id="apogeeGlow" cx="50%" cy="62%" r="50%">
                <stop offset="0%" stopColor="var(--accent-primary)" stopOpacity="0.18" />
                <stop offset="100%" stopColor="var(--accent-primary)" stopOpacity="0" />
              </radialGradient>
              <linearGradient id="orbitArcGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="var(--accent-primary)" stopOpacity="0.15" />
                <stop offset="68%" stopColor="var(--accent-primary)" stopOpacity="0.95" />
                <stop offset="100%" stopColor="var(--status-warn)" stopOpacity="1" />
              </linearGradient>
            </defs>

            {/* Soft atmospheric glow */}
            <ellipse cx="320" cy="148" rx="250" ry="74" fill="url(#apogeeGlow)" />

            {/* Subtle outer reference arc */}
            <path
              d="M 48 168 A 272 132 0 0 1 592 168"
              fill="none"
              stroke="var(--gauge-ring)"
              strokeWidth="1"
              strokeDasharray="3 7"
            />

            {/* Main orbital horizon track */}
            <path
              d="M 96 168 A 224 108 0 0 1 544 168"
              fill="none"
              stroke="var(--gauge-track)"
              strokeWidth="2.5"
              strokeLinecap="round"
            />

            {/* Active trajectory arc */}
            <path
              d="M 96 168 A 224 108 0 0 1 482 94"
              fill="none"
              stroke="url(#orbitArcGrad)"
              strokeWidth="3"
              strokeLinecap="round"
            />

            {/* Hard Apogee boundary tick */}
            <line
              x1="544"
              y1="156"
              x2="544"
              y2="180"
              stroke="var(--status-warn)"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
            <text
              x="544"
              y="198"
              textAnchor="middle"
              fill="var(--status-warn)"
              fontSize="10"
              fontWeight="600"
              fontFamily="JetBrains Mono, monospace"
              letterSpacing="1.6"
            >
              APOGEE
            </text>

            {/* Agent satellite marker */}
            <circle cx="482" cy="94" r="11" fill="var(--accent-primary)" opacity="0.16" />
            <circle
              cx="482"
              cy="94"
              r="5.5"
              fill="var(--bg-canvas)"
              stroke="var(--accent-primary)"
              strokeWidth="2.5"
            />

            {/* Subtle origin marker */}
            <text
              x="96"
              y="198"
              textAnchor="middle"
              fill="var(--text-muted)"
              fontSize="10"
              fontFamily="JetBrains Mono, monospace"
              letterSpacing="1.2"
            >
              VAULT
            </text>
          </svg>
        </div>
      </section>

      {/* Quiet 3-Column Spec Footer (No Heavy Boxes) */}
      <section className="minimal-specs">
        <div className="spec-item">
          <span className="spec-code mono">#4004 · #4003</span>
          <h3>On-chain spending caps</h3>
          <p>
            Rolling 24-hour budgets and per-call ceilings enforced atomically inside Soroban{" "}
            <span className="mono">__check_auth</span>.
          </p>
        </div>

        <div className="spec-item">
          <span className="spec-code mono">#4005 · #4001</span>
          <h3>Allowlists &amp; instant freeze</h3>
          <p>
            Unapproved merchants abort on-chain and pause for 1-click owner approval, backed by an
            instant kill-switch.
          </p>
        </div>

        <div className="spec-item">
          <span className="spec-code mono">x402 · MPP</span>
          <h3>Gasless agent settlement</h3>
          <p>
            Scoped Ed25519 session keys pay HTTP 402 endpoints with zero XLM via OpenZeppelin
            Channels on Stellar Testnet.
          </p>
        </div>
      </section>

      {/* Subtle Verified Testnet Footer Line */}
      {health && (
        <footer className="minimal-footer mono">
          <span>
            Policy{" "}
            <a
              href={`https://stellar.expert/explorer/testnet/contract/${health.contracts.policy}`}
              target="_blank"
              rel="noreferrer"
            >
              {shortAddr(health.contracts.policy)} <ExternalLink size={10} />
            </a>
          </span>
          <span>·</span>
          <span>
            Vault{" "}
            <a
              href={`https://stellar.expert/explorer/testnet/contract/${health.contracts.defaultVault}`}
              target="_blank"
              rel="noreferrer"
            >
              {shortAddr(health.contracts.defaultVault)} <ExternalLink size={10} />
            </a>
          </span>
          <span>·</span>
          <span>
            {health.settlementMode === "openzeppelin-channels"
              ? "OpenZeppelin Channels Relayer"
              : "Testnet Sponsor Fallback"}
          </span>
        </footer>
      )}
    </div>
  );
};
