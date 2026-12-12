import React from "react";
import {
  ArrowRight,
  ExternalLink,
  Lock,
  Orbit,
  Play,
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

export const LandingView: React.FC<LandingViewProps> = ({
  health,
  onLaunchWorkstation,
  onLaunchAndBootstrap,
  busy,
}) => {
  return (
    <div className="landing-wrap">
      {/* HERO FOLD */}
      <section className="hero-grid">
        <div className="hero-copy">
          <div className="eyebrow mono">
            <Orbit size={13} />
            STELLAR SMART ACCOUNTS V0.8 · X402 + MPP · OPENZEPPELIN CHANNELS
          </div>
          <h2 className="hero-headline">
            Bounded Autonomy for AI Agent Payments on Stellar.
          </h2>
          <p className="hero-lead">
            In orbital mechanics, <strong>apogee</strong> is the hard outer limit of an orbit. In
            Web3, it is the hard on-chain limit of what your AI agent is allowed to spend. Give
            agents scoped session keys for <strong>x402</strong> and <strong>MPP</strong> APIs
            without ever handing over a blank check.
          </p>

          <div className="hero-ctas">
            <button className="btn btn-primary hero-btn" onClick={onLaunchWorkstation}>
              Launch Mission Control <ArrowRight size={15} />
            </button>
            <button
              className="btn hero-btn"
              onClick={onLaunchAndBootstrap}
              disabled={busy}
            >
              <Play size={14} /> 1-Click Judge Sandbox
            </button>
          </div>

          <div className="hero-proof-row mono">
            <span>10/10 Rust Contract Tests</span>
            <span>•</span>
            <span>Protocol 30 AuthDigestPreimage</span>
            <span>•</span>
            <span>Zero XLM Held by Agent</span>
          </div>
        </div>

        {/* ORBITAL ARCHITECTURE SCHEMATIC */}
        <div className="card schematic-card">
          <div className="card-header" style={{ marginBottom: 10 }}>
            <span className="card-title">On-Chain Enforcement Topology</span>
            <span className="pill pill-live">
              <span className="live-dot" /> Live Testnet
            </span>
          </div>

          <svg
            viewBox="0 0 460 280"
            width="100%"
            style={{ display: "block" }}
            aria-label="Apogee on-chain enforcement architecture diagram"
          >
            {/* Elliptical orbit guides */}
            <ellipse
              cx="230"
              cy="140"
              rx="196"
              ry="108"
              fill="none"
              stroke="var(--gauge-ring)"
              strokeWidth="1.2"
              strokeDasharray="4 6"
            />
            <ellipse
              cx="230"
              cy="140"
              rx="132"
              ry="72"
              fill="none"
              stroke="var(--accent-primary-border)"
              strokeWidth="1"
              strokeDasharray="2 5"
            />

            {/* Node 1: Human Owner Vault */}
            <rect
              x="18"
              y="22"
              width="175"
              height="60"
              rx="9"
              fill="var(--bg-inset)"
              stroke="var(--accent-primary-border)"
              strokeWidth="1.3"
            />
            <text
              x="32"
              y="45"
              fill="var(--accent-primary)"
              fontSize="10"
              fontWeight="700"
              fontFamily="IBM Plex Mono, monospace"
            >
              1. SMART ACCOUNT VAULT
            </text>
            <text
              x="32"
              y="66"
              fill="var(--text-primary)"
              fontSize="11.5"
              fontWeight="600"
              fontFamily="Space Grotesk, sans-serif"
            >
              OZ v0.8 · Owner Master Key
            </text>

            {/* Arrow 1 -> 2 */}
            <line
              x1="193"
              y1="52"
              x2="255"
              y2="52"
              stroke="var(--accent-primary)"
              strokeWidth="1.6"
              strokeDasharray="4 3"
            />
            <polygon points="255,47 265,52 255,57" fill="var(--accent-primary)" />

            {/* Node 2: ApogeePolicy Guardrail */}
            <rect
              x="266"
              y="18"
              width="176"
              height="70"
              rx="9"
              fill="var(--status-warn-soft)"
              stroke="var(--status-warn-border)"
              strokeWidth="1.5"
            />
            <text
              x="280"
              y="40"
              fill="var(--status-warn)"
              fontSize="10"
              fontWeight="700"
              fontFamily="IBM Plex Mono, monospace"
            >
              2. APOGEE POLICY LEASH
            </text>
            <text
              x="280"
              y="58"
              fill="var(--text-primary)"
              fontSize="10.5"
              fontFamily="IBM Plex Mono, monospace"
            >
              #4004 Daily Cap · #4003 Max
            </text>
            <text
              x="280"
              y="74"
              fill="var(--text-primary)"
              fontSize="10.5"
              fontFamily="IBM Plex Mono, monospace"
            >
              #4005 Allowlist · #4001 Freeze
            </text>

            {/* Vertical Arrow 2 -> 3 */}
            <line
              x1="354"
              y1="88"
              x2="354"
              y2="180"
              stroke="var(--status-ok)"
              strokeWidth="1.6"
            />
            <polygon points="349,179 354,189 359,179" fill="var(--status-ok)" />
            <text
              x="364"
              y="142"
              fill="var(--status-ok)"
              fontSize="9.5"
              fontWeight="600"
              fontFamily="IBM Plex Mono, monospace"
            >
              __check_auth
            </text>

            {/* Node 3: Gasless Relayer */}
            <rect
              x="246"
              y="192"
              width="196"
              height="66"
              rx="9"
              fill="var(--status-ok-soft)"
              stroke="var(--status-ok-border)"
              strokeWidth="1.4"
            />
            <text
              x="260"
              y="214"
              fill="var(--status-ok)"
              fontSize="10"
              fontWeight="700"
              fontFamily="IBM Plex Mono, monospace"
            >
              3. GASLESS SETTLEMENT
            </text>
            <text
              x="260"
              y="233"
              fill="var(--text-primary)"
              fontSize="11.5"
              fontWeight="600"
              fontFamily="Space Grotesk, sans-serif"
            >
              OpenZeppelin Channels
            </text>
            <text
              x="260"
              y="248"
              fill="var(--text-secondary)"
              fontSize="9.5"
              fontFamily="IBM Plex Mono, monospace"
            >
              200 OK · Stellar Testnet ~4s
            </text>

            {/* Node 4: Scoped AI Agent */}
            <rect
              x="18"
              y="192"
              width="184"
              height="66"
              rx="9"
              fill="var(--accent-mpp-soft)"
              stroke="var(--accent-mpp-border)"
              strokeWidth="1.4"
            />
            <text
              x="32"
              y="214"
              fill="var(--accent-mpp)"
              fontSize="10"
              fontWeight="700"
              fontFamily="IBM Plex Mono, monospace"
            >
              AI AGENT (CLI / RUNNER)
            </text>
            <text
              x="32"
              y="233"
              fill="var(--text-primary)"
              fontSize="11.5"
              fontWeight="600"
              fontFamily="Space Grotesk, sans-serif"
            >
              Scoped Ed25519 Session
            </text>
            <text
              x="32"
              y="248"
              fill="var(--text-secondary)"
              fontSize="9.5"
              fontFamily="IBM Plex Mono, monospace"
            >
              x402 + MPP · Zero XLM
            </text>

            {/* Arrow 4 -> 3 */}
            <line
              x1="202"
              y1="225"
              x2="236"
              y2="225"
              stroke="var(--accent-mpp)"
              strokeWidth="1.6"
            />
            <polygon points="235,220 245,225 235,230" fill="var(--accent-mpp)" />
          </svg>
        </div>
      </section>

      {/* FOLD 2: THREE CRYPTOGRAPHIC GUARDRAILS */}
      <section className="pillars-grid">
        <div className="card pillar-card">
          <div className="pillar-icon warn">
            <ShieldCheck size={17} />
          </div>
          <h3>Rolling 24h Apogee Ceiling</h3>
          <p>
            Enforces hard rolling-window daily spend caps (<span className="mono">#4004</span>) and
            per-request ceilings (<span className="mono">#4003</span>) inside Soroban{" "}
            <span className="mono">__check_auth</span>. Runaway retry loops fail closed before a
            single excess cent leaves the vault.
          </p>
        </div>

        <div className="card pillar-card">
          <div className="pillar-icon err">
            <Lock size={17} />
          </div>
          <h3>Merchant Allowlist &amp; JIT Escalation</h3>
          <p>
            Inspects every SEP-41 <span className="mono">transfer(from, to, amount)</span>{" "}
            destination on-chain. Prompt-injected calls to unknown merchants abort with{" "}
            <span className="mono">#4005</span> and pause for 1-click owner approval or denial.
          </p>
        </div>

        <div className="card pillar-card">
          <div className="pillar-icon cyan">
            <Terminal size={17} />
          </div>
          <h3>Unified x402 + MPP CLI &amp; Skill</h3>
          <p>
            <span className="mono">stellar-apogee pay &lt;url&gt;</span> auto-detects both{" "}
            <strong>x402 v2</strong> and <strong>MPP</strong> (<span className="mono">WWW-Authenticate: Payment</span>)
            challenges, signs detached v0.8 auth entries, and settles gaslessly via OpenZeppelin Channels.
          </p>
        </div>
      </section>

      {/* LIVE TESTNET VERIFICATION STRIP */}
      {health && (
        <section className="card verify-strip">
          <div className="verify-strip-head">
            <span className="card-title">
              <Zap size={14} /> Verified Live Stellar Testnet Contracts
            </span>
            <button className="btn btn-primary btn-sm" onClick={onLaunchWorkstation}>
              Open Live Workstation <ArrowRight size={13} />
            </button>
          </div>
          <div className="verify-strip-grid mono">
            {[
              { label: "ApogeePolicy", id: health.contracts.policy },
              { label: "Default Vault", id: health.contracts.defaultVault },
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
