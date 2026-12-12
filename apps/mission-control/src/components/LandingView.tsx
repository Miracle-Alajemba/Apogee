import React, { useLayoutEffect, useRef } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { ArrowRight, ExternalLink, Play } from "lucide-react";
import { HealthResponse, shortAddr } from "../types";

gsap.registerPlugin(ScrollTrigger);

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
  const rootRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const ctx = gsap.context(() => {
      // Hero staggered entrance
      const tl = gsap.timeline({ defaults: { ease: "power3.out" } });
      tl.from(".gsap-hero-item", {
        y: 24,
        opacity: 0,
        duration: 0.72,
        stagger: 0.1,
        clearProps: "transform",
      }).from(
        ".orbital-stage",
        {
          y: 28,
          opacity: 0,
          duration: 0.85,
          clearProps: "transform",
        },
        "-=0.45",
      );

      // Orbital arc stroke draw-in
      const arc = rootRef.current?.querySelector<SVGPathElement>(".orbit-active-arc");
      if (arc) {
        const len = arc.getTotalLength();
        gsap.set(arc, { strokeDasharray: len, strokeDashoffset: len });
        gsap.to(arc, {
          strokeDashoffset: 0,
          duration: 1.35,
          delay: 0.25,
          ease: "power2.out",
        });
      }

      // Satellite halo subtle breathing pulse
      gsap.to(".orbit-sat-halo", {
        scale: 1.45,
        opacity: 0.06,
        transformOrigin: "center center",
        duration: 1.8,
        repeat: -1,
        yoyo: true,
        ease: "sine.inOut",
      });

      // Gentle ambient orbital drift
      gsap.to(".orbital-stage svg", {
        y: -5,
        duration: 3.2,
        repeat: -1,
        yoyo: true,
        ease: "sine.inOut",
      });

      // ScrollTrigger reveal for 3-column spec strip
      gsap.from(".spec-item", {
        y: 26,
        opacity: 0,
        duration: 0.7,
        stagger: 0.12,
        ease: "power2.out",
        clearProps: "transform",
        scrollTrigger: {
          trigger: ".minimal-specs",
          start: "top 88%",
          once: true,
        },
      });
    }, rootRef);

    return () => ctx.revert();
  }, []);

  return (
    <div className="minimal-landing" ref={rootRef}>
      {/* Centered Breathable Hero */}
      <section className="minimal-hero">
        <div className="minimal-eyebrow mono gsap-hero-item">
          <span className="live-dot" style={{ color: "var(--status-ok)" }} />
          Stellar Smart Accounts v0.8 · x402 &amp; MPP
        </div>

        <h2 className="minimal-headline gsap-hero-item">
          Bounded autonomy for AI agents on Stellar.
        </h2>

        <p className="minimal-sub gsap-hero-item">
          Set a daily USDC limit and an approved merchant list on-chain. Your AI agents pay APIs
          autonomously—and fail closed the moment they cross the line.
        </p>

        <div className="minimal-actions gsap-hero-item">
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

            <ellipse cx="320" cy="148" rx="250" ry="74" fill="url(#apogeeGlow)" />

            <path
              d="M 48 168 A 272 132 0 0 1 592 168"
              fill="none"
              stroke="var(--gauge-ring)"
              strokeWidth="1"
              strokeDasharray="3 7"
            />

            <path
              d="M 96 168 A 224 108 0 0 1 544 168"
              fill="none"
              stroke="var(--gauge-track)"
              strokeWidth="2.5"
              strokeLinecap="round"
            />

            <path
              className="orbit-active-arc"
              d="M 96 168 A 224 108 0 0 1 482 94"
              fill="none"
              stroke="url(#orbitArcGrad)"
              strokeWidth="3"
              strokeLinecap="round"
            />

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

            <circle
              className="orbit-sat-halo"
              cx="482"
              cy="94"
              r="12"
              fill="var(--accent-primary)"
              opacity="0.22"
            />
            <circle
              cx="482"
              cy="94"
              r="5.5"
              fill="var(--bg-canvas)"
              stroke="var(--accent-primary)"
              strokeWidth="2.5"
            />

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

      {/* Quiet 3-Column Spec Footer (ScrollTrigger Revealed) */}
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
