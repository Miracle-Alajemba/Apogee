import React, { useLayoutEffect, useRef, useState } from "react";
import gsap from "gsap";

export const ApogeeFlowDiagram: React.FC = () => {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [phaseLabel, setPhaseLabel] = useState("CYCLE 01 · Valid x402 request -> Verifying AuthDigestPreimage");
  const [phaseKind, setPhaseKind] = useState<"neutral" | "ok" | "err">("neutral");

  useLayoutEffect(() => {
    const ctx = gsap.context(() => {
      const resetNodes = () => {
        gsap.set(".flow-box", { strokeOpacity: 0.25, strokeWidth: 1.2 });
        gsap.set(".flow-box-pass", { fillOpacity: 0.04, strokeOpacity: 0.28 });
        gsap.set(".flow-box-block", { fillOpacity: 0.04, strokeOpacity: 0.28 });
        gsap.set([".pkt-ok", ".pkt-err"], { opacity: 0, attr: { cx: 118, cy: 76 } });
        gsap.set([".wire-ok-branch", ".wire-err-branch"], { strokeOpacity: 0.22, strokeWidth: 1.4 });
      };

      const tl = gsap.timeline({ repeat: -1, repeatDelay: 0.8 });

      // ================================================================
      // CYCLE 1: APPROVED x402 SPEND -> SETTLED VIA OPENZEPPELIN CHANNELS
      // ================================================================
      tl.call(() => {
        resetNodes();
        setPhaseKind("neutral");
        setPhaseLabel("CYCLE 01 · Agent signs x402 AuthEntry (0.25 aUSDC, 0 XLM)");
      })
        .to(".node-agent", { strokeOpacity: 1, strokeWidth: 1.8, duration: 0.25 })
        .set(".pkt-ok", { opacity: 1, attr: { cx: 204, cy: 76 } })
        .to(".pkt-ok", { attr: { cx: 318, cy: 76 }, duration: 0.65, ease: "power2.inOut" })
        .call(() => setPhaseLabel("CYCLE 01 · OZ Smart Account v0.8 verifies Ed25519 AuthDigestPreimage"))
        .to(".node-vault", { strokeOpacity: 1, strokeWidth: 1.8, duration: 0.25 })
        .to(".pkt-ok", { attr: { cx: 514, cy: 76 }, duration: 0.1 })
        .to(".pkt-ok", { attr: { cx: 626, cy: 76 }, duration: 0.65, ease: "power2.inOut" })
        .call(() => setPhaseLabel("CYCLE 01 · ApogeePolicy.enforce() checks 24h cap & merchant allowlist -> PASS"))
        .to(".node-policy", { strokeOpacity: 1, strokeWidth: 1.8, duration: 0.25 })
        // Branch down to PASS (OpenZeppelin Channels 200 OK)
        .to(".wire-ok-branch", { strokeOpacity: 1, strokeWidth: 2.2, duration: 0.2 })
        .set(".pkt-ok", { attr: { cx: 724, cy: 116 } })
        .to(".pkt-ok", { attr: { cx: 724, cy: 146 }, duration: 0.3, ease: "none" })
        .to(".pkt-ok", { attr: { cx: 290, cy: 146 }, duration: 0.55, ease: "power1.inOut" })
        .to(".pkt-ok", { attr: { cx: 290, cy: 176 }, duration: 0.28, ease: "power2.out" })
        .call(() => {
          setPhaseKind("ok");
          setPhaseLabel("CYCLE 01 · SETTLED - OpenZeppelin Channels relays 0.25 aUSDC (HTTP 200 OK)");
        })
        .to(".flow-box-pass", { fillOpacity: 0.16, strokeOpacity: 1, strokeWidth: 2, duration: 0.3 })
        .to(".pkt-ok", { opacity: 0, duration: 0.2 })
        .to({}, { duration: 1.3 })

        // ================================================================
        // CYCLE 2: ROGUE MERCHANT / OVER-CAP -> ABORTED INSIDE __check_auth
        // ================================================================
        .call(() => {
          resetNodes();
          setPhaseKind("neutral");
          setPhaseLabel("CYCLE 02 · Prompt-injected agent targets unapproved merchant (0.30 aUSDC)");
        })
        .to(".node-agent", { strokeOpacity: 1, strokeWidth: 1.8, duration: 0.25 })
        .set(".pkt-err", { opacity: 1, attr: { cx: 204, cy: 76 } })
        .to(".pkt-err", { attr: { cx: 318, cy: 76 }, duration: 0.65, ease: "power2.inOut" })
        .call(() => setPhaseLabel("CYCLE 02 · OZ Smart Account v0.8 invokes ApogeePolicy.enforce()"))
        .to(".node-vault", { strokeOpacity: 1, strokeWidth: 1.8, duration: 0.25 })
        .to(".pkt-err", { attr: { cx: 514, cy: 76 }, duration: 0.1 })
        .to(".pkt-err", { attr: { cx: 626, cy: 76 }, duration: 0.65, ease: "power2.inOut" })
        .to(".node-policy", { strokeOpacity: 1, strokeWidth: 1.8, duration: 0.25 })
        // Branch down to REJECTED (#4005 / #4004)
        .to(".wire-err-branch", { strokeOpacity: 1, strokeWidth: 2.2, duration: 0.2 })
        .set(".pkt-err", { attr: { cx: 724, cy: 116 } })
        .to(".pkt-err", { attr: { cx: 724, cy: 176 }, duration: 0.45, ease: "power2.out" })
        .call(() => {
          setPhaseKind("err");
          setPhaseLabel("CYCLE 02 · ABORTED ON-CHAIN - #4005 MerchantNotAllowed · 0.00 aUSDC moved");
        })
        .to(".flow-box-block", { fillOpacity: 0.16, strokeOpacity: 1, strokeWidth: 2, duration: 0.3 })
        .to(".pkt-err", { opacity: 0, duration: 0.2 })
        .to({}, { duration: 1.5 });
    }, wrapRef);

    return () => ctx.revert();
  }, []);

  return (
    <div className="arch-diagram-wrap" ref={wrapRef}>
      <div className="arch-status-bar mono">
        <span className={`arch-dot ${phaseKind}`} />
        <span className={`arch-status-text ${phaseKind}`}>{phaseLabel}</span>
      </div>

      <svg
        viewBox="0 0 920 264"
        width="100%"
        style={{ display: "block" }}
        aria-label="Apogee real-time cryptographic execution flow"
      >
        {/* Horizontal Primary Wires */}
        <line
          x1="204"
          y1="76"
          x2="318"
          y2="76"
          stroke="var(--border-strong)"
          strokeWidth="1.6"
          strokeDasharray="4 4"
        />
        <polygon points="315,72 323,76 315,80" fill="var(--text-muted)" />
        <text
          x="261"
          y="64"
          textAnchor="middle"
          fill="var(--text-muted)"
          fontSize="10"
          fontFamily="JetBrains Mono, monospace"
        >
          x402 / MPP
        </text>

        <line
          x1="514"
          y1="76"
          x2="626"
          y2="76"
          stroke="var(--border-strong)"
          strokeWidth="1.6"
          strokeDasharray="4 4"
        />
        <polygon points="623,72 631,76 623,80" fill="var(--text-muted)" />
        <text
          x="570"
          y="64"
          textAnchor="middle"
          fill="var(--text-muted)"
          fontSize="10"
          fontFamily="JetBrains Mono, monospace"
        >
          __check_auth
        </text>

        {/* Branch Wires from ApogeePolicy */}
        <path
          className="wire-ok-branch"
          d="M 724 116 L 724 146 L 290 146 L 290 176"
          fill="none"
          stroke="var(--status-ok)"
          strokeWidth="1.5"
          strokeOpacity="0.25"
        />
        <polygon points="286,173 290,181 294,173" fill="var(--status-ok)" opacity="0.8" />

        <path
          className="wire-err-branch"
          d="M 724 116 L 724 176"
          fill="none"
          stroke="var(--status-err)"
          strokeWidth="1.5"
          strokeOpacity="0.25"
        />
        <polygon points="720,173 724,181 728,173" fill="var(--status-err)" opacity="0.8" />

        {/* TOP ROW NODES */}
        {/* Node 1: AI Agent */}
        <rect
          className="flow-box node-agent"
          x="20"
          y="36"
          width="184"
          height="80"
          rx="10"
          fill="var(--bg-inset)"
          stroke="var(--accent-primary)"
          strokeWidth="1.2"
          strokeOpacity="0.28"
        />
        <text
          x="36"
          y="59"
          fill="var(--accent-primary)"
          fontSize="10"
          fontWeight="600"
          fontFamily="JetBrains Mono, monospace"
        >
          01 · AI AGENT
        </text>
        <text
          x="36"
          y="80"
          fill="var(--text-primary)"
          fontSize="13"
          fontWeight="600"
          fontFamily="Inter, sans-serif"
        >
          Scoped Session Key
        </text>
        <text
          x="36"
          y="99"
          fill="var(--text-muted)"
          fontSize="10"
          fontFamily="JetBrains Mono, monospace"
        >
          Ed25519 · 0.00 XLM
        </text>

        {/* Node 2: OZ Smart Account v0.8 */}
        <rect
          className="flow-box node-vault"
          x="324"
          y="36"
          width="190"
          height="80"
          rx="10"
          fill="var(--bg-inset)"
          stroke="var(--accent-primary)"
          strokeWidth="1.2"
          strokeOpacity="0.28"
        />
        <text
          x="340"
          y="59"
          fill="var(--accent-primary)"
          fontSize="10"
          fontWeight="600"
          fontFamily="JetBrains Mono, monospace"
        >
          02 · SMART ACCOUNT
        </text>
        <text
          x="340"
          y="80"
          fill="var(--text-primary)"
          fontSize="13"
          fontWeight="600"
          fontFamily="Inter, sans-serif"
        >
          OpenZeppelin v0.8
        </text>
        <text
          x="340"
          y="99"
          fill="var(--text-muted)"
          fontSize="10"
          fontFamily="JetBrains Mono, monospace"
        >
          AuthDigestPreimage
        </text>

        {/* Node 3: ApogeePolicy */}
        <rect
          className="flow-box node-policy"
          x="632"
          y="36"
          width="268"
          height="80"
          rx="10"
          fill="var(--bg-inset)"
          stroke="var(--status-warn)"
          strokeWidth="1.2"
          strokeOpacity="0.35"
        />
        <text
          x="648"
          y="59"
          fill="var(--status-warn)"
          fontSize="10"
          fontWeight="600"
          fontFamily="JetBrains Mono, monospace"
        >
          03 · APOGEE POLICY (SOROBAN)
        </text>
        <text
          x="648"
          y="80"
          fill="var(--text-primary)"
          fontSize="13"
          fontWeight="600"
          fontFamily="Inter, sans-serif"
        >
          On-Chain Spend Firewall
        </text>
        <text
          x="648"
          y="99"
          fill="var(--text-muted)"
          fontSize="10"
          fontFamily="JetBrains Mono, monospace"
        >
          24h Cap · Per-Call · Allowlist · Freeze
        </text>

        {/* BOTTOM OUTCOME NODES */}
        {/* Outcome A: PASS -> OpenZeppelin Channels */}
        <rect
          className="flow-box-pass"
          x="130"
          y="182"
          width="320"
          height="64"
          rx="10"
          fill="var(--status-ok)"
          fillOpacity="0.04"
          stroke="var(--status-ok)"
          strokeWidth="1.2"
          strokeOpacity="0.28"
        />
        <text
          x="148"
          y="206"
          fill="var(--status-ok)"
          fontSize="10.5"
          fontWeight="700"
          fontFamily="JetBrains Mono, monospace"
        >
          PASS · HTTP 200 OK · GASLESS SETTLEMENT
        </text>
        <text
          x="148"
          y="228"
          fill="var(--text-secondary)"
          fontSize="11.5"
          fontFamily="Inter, sans-serif"
        >
          OpenZeppelin Channels relays USDC on Stellar (~4s)
        </text>

        {/* Outcome B: REJECTED -> Fail Closed */}
        <rect
          className="flow-box-block"
          x="560"
          y="182"
          width="340"
          height="64"
          rx="10"
          fill="var(--status-err)"
          fillOpacity="0.04"
          stroke="var(--status-err)"
          strokeWidth="1.2"
          strokeOpacity="0.28"
        />
        <text
          x="578"
          y="206"
          fill="var(--status-err)"
          fontSize="10.5"
          fontWeight="700"
          fontFamily="JetBrains Mono, monospace"
        >
          REJECTED · #4005 / #4004 · FAIL-CLOSED
        </text>
        <text
          x="578"
          y="228"
          fill="var(--text-secondary)"
          fontSize="11.5"
          fontFamily="Inter, sans-serif"
        >
          Aborted on-chain · 0.00 USDC moved · Escalates to owner
        </text>

        {/* Animated Signal Packets */}
        <circle className="pkt-ok" cx="204" cy="76" r="5" fill="var(--status-ok)" opacity="0" />
        <circle className="pkt-err" cx="204" cy="76" r="5" fill="var(--status-err)" opacity="0" />
      </svg>
    </div>
  );
};
