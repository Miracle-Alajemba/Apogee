import React, { useLayoutEffect, useRef } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { ArrowRight, ExternalLink, Play } from "lucide-react";
import { HealthResponse, shortAddr } from "../types";
import { ApogeeFlowDiagram } from "./ApogeeFlowDiagram";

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
        y: 22,
        opacity: 0,
        duration: 0.68,
        stagger: 0.09,
        clearProps: "transform",
      }).from(
        ".orbital-stage",
        {
          y: 24,
          opacity: 0,
          duration: 0.75,
          clearProps: "transform",
        },
        "-=0.4",
      );

      // ScrollTrigger reveals for below-the-fold sections
      gsap.utils.toArray<HTMLElement>(".gsap-reveal-section").forEach((section) => {
        const items = section.querySelectorAll(".gsap-reveal-item");
        gsap.from(items.length ? items : section, {
          y: 26,
          opacity: 0,
          duration: 0.68,
          stagger: 0.11,
          ease: "power2.out",
          clearProps: "transform",
          scrollTrigger: {
            trigger: section,
            start: "top 86%",
            once: true,
          },
        });
      });
    }, rootRef);

    return () => ctx.revert();
  }, []);

  return (
    <div className="minimal-landing" ref={rootRef}>
      {/* 1. CENTERED BREATHABLE HERO */}
      <section className="minimal-hero">
        <h2 className="minimal-headline gsap-hero-item">
          Bounded autonomy for AI agents on Stellar.
        </h2>

        <p className="minimal-sub gsap-hero-item">
          Set a daily USDC limit and an approved merchant list on-chain. Your AI agents pay APIs
          autonomously and fail closed the moment they cross the line.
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

        {/* Real GSAP-Animated Protocol Execution Flow */}
        <div className="orbital-stage">
          <ApogeeFlowDiagram />
        </div>
      </section>

      {/* 2. THE PROBLEM VS. APOGEE (10-SECOND JUDGE CLARITY) */}
      <section className="minimal-section gsap-reveal-section">
        <div className="section-kicker mono gsap-reveal-item">WHY APOGEE</div>
        <div className="contrast-grid">
          <div className="contrast-col gsap-reveal-item">
            <span className="contrast-label err mono">WITHOUT APOGEE</span>
            <h3>Giving an AI agent a wallet is a blank check.</h3>
            <p>
              Agents can now pay APIs autonomously over <span className="mono">x402</span> and{" "}
              <span className="mono">MPP</span>, no credit cards or API keys. But one prompt
              injection, hallucination, or infinite retry loop can drain the entire wallet in
              seconds.
            </p>
          </div>

          <div className="contrast-col gsap-reveal-item">
            <span className="contrast-label ok mono">WITH APOGEE</span>
            <h3>Cryptographic safety rails enforced on-chain.</h3>
            <p>
              A human owner keeps master control of an OpenZeppelin v0.8 Smart Account and issues
              scoped session keys to each agent. Every USDC transfer is checked inside Soroban{" "}
              <span className="mono">__check_auth</span> before a single cent leaves.
            </p>
          </div>
        </div>
      </section>

      {/* 3. HOW IT WORKS IN 3 CLEAR STEPS */}
      <section className="minimal-section gsap-reveal-section">
        <div className="section-kicker mono gsap-reveal-item">HOW IT WORKS</div>
        <div className="steps-grid">
          <div className="step-block gsap-reveal-item">
            <span className="step-num mono">01</span>
            <h3>Set the Orbit</h3>
            <p>
              Deploy an Apogee Smart Account, fund it with USDC, set a rolling 24-hour cap, and
              approve trusted merchant addresses.
            </p>
          </div>

          <div className="step-block gsap-reveal-item">
            <span className="step-num mono">02</span>
            <h3>Agent Pays Gaslessly</h3>
            <p>
              When the agent hits an <span className="mono">x402</span> or{" "}
              <span className="mono">MPP</span> paywall, it signs a scoped{" "}
              <span className="mono">AuthDigestPreimage</span> and settles via OpenZeppelin
              Channels, holding zero XLM.
            </p>
          </div>

          <div className="step-block gsap-reveal-item">
            <span className="step-num mono">03</span>
            <h3>Fail-Closed Protection</h3>
            <p>
              Approved merchant within cap returns instant <span className="mono">200 OK</span>.
              Rogue merchants (<span className="mono">#4005</span>) or loops past cap (
              <span className="mono">#4004</span>) abort on-chain and escalate for 1-click owner
              approval.
            </p>
          </div>
        </div>
      </section>

      {/* 4. QUIET 3-COLUMN GUARDRAIL SPEC STRIP */}
      <section className="minimal-specs gsap-reveal-section">
        <div className="spec-item gsap-reveal-item">
          <span className="spec-code mono">#4004 · #4003</span>
          <h3>Rolling 24h &amp; per-call caps</h3>
          <p>
            Enforced atomically inside <span className="mono">ApogeePolicy.enforce()</span> across a
            17,280-ledger rolling window.
          </p>
        </div>

        <div className="spec-item gsap-reveal-item">
          <span className="spec-code mono">#4005 · #4001</span>
          <h3>Allowlists &amp; instant kill-switch</h3>
          <p>
            Destination addresses are verified on-chain, with 1-click Just-in-Time approval and
            single-ledger orbit freeze.
          </p>
        </div>

        <div className="spec-item gsap-reveal-item">
          <span className="spec-code mono">CLI · SKILL.MD</span>
          <h3>Built for real AI agents</h3>
          <p>
            Includes <span className="mono">stellar-apogee</span> CLI plugin,{" "}
            <span className="mono">SKILL.md</span> prompt, and a zero-key Testnet judge sandbox.
          </p>
        </div>
      </section>

      {/* 5. BOTTOM JUDGE CALLOUT & VERIFIED TESTNET CONTRACTS */}
      <section className="minimal-bottom-cta gsap-reveal-section">
        <div className="gsap-reveal-item">
          <p className="bottom-cta-text">
            Test all live scenarios on Stellar Testnet in 30 seconds, no wallet extension or API key
            required.
          </p>
          <button
            className="btn btn-primary minimal-cta"
            onClick={onLaunchAndBootstrap}
            disabled={busy}
          >
            <Play size={14} /> Launch 1-Click Judge Sandbox
          </button>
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
