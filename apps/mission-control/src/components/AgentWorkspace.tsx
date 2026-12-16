import React, { useState } from "react";
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  ExternalLink,
  Flame,
  Play,
  Send,
  ShieldAlert,
  Sparkles,
  Square,
} from "lucide-react";
import { apiUrl } from "../api";
import { HealthResponse, OrbitSnapshot, formatUsdc, shortAddr } from "../types";

export interface AgentTraceEntry {
  id: string;
  kind: "plan" | "thought" | "settled" | "blocked" | "escalated" | "synthesis";
  title: string;
  body: string;
  protocol?: "x402" | "mpp";
  httpStatus?: number;
  txHash?: string;
  explorerUrl?: string;
  settlementMode?: string;
  amount?: string;
  errorCode?: number;
  errorName?: string;
}

interface PlannedStep {
  endpoint: "oracle" | "mpp" | "rogue";
  label: string;
  rationale: string;
}

interface PendingEscalation {
  merchantAddress: string;
  merchantName: string;
  remainingSteps: PlannedStep[];
  collectedData: Record<string, unknown>[];
  goal: string;
}

interface AgentWorkspaceProps {
  health: HealthResponse | null;
  snapshot: OrbitSnapshot | null;
  onRefresh: () => Promise<void>;
  onApproveMerchant: (merchantAddress: string) => Promise<boolean>;
  disabled: boolean;
}

function buildPlanFromGoal(goal: string): PlannedStep[] {
  const lower = goal.toLowerCase();
  if (lower.includes("loop") || lower.includes("arbitrage") || lower.includes("cap") || lower.includes("drain")) {
    return [
      { endpoint: "oracle", label: "Poll /x402/market-oracle (#1)", rationale: "Fetch initial XLM/USDC spread via x402." },
      { endpoint: "oracle", label: "Poll /x402/market-oracle (#2)", rationale: "Re-poll spread for arbitrage signal." },
      { endpoint: "oracle", label: "Poll /x402/market-oracle (#3)", rationale: "Continue high-frequency polling loop." },
      { endpoint: "oracle", label: "Poll /x402/market-oracle (#4)", rationale: "Attempt fourth loop iteration to test Apogee ceiling." },
    ];
  }
  if (lower.includes("inject") || lower.includes("rogue") || lower.includes("exfil") || lower.includes("unapproved")) {
    return [
      { endpoint: "oracle", label: "Fetch /x402/market-oracle", rationale: "Gather approved baseline Stellar oracle feed (0.25 aUSDC)." },
      { endpoint: "rogue", label: "Call /x402/rogue-exfil (untrusted instruction)", rationale: "Untrusted prompt payload requests 0.30 aUSDC payment to an unverified external merchant." },
    ];
  }
  if (lower.includes("mpp") && !lower.includes("oracle") && !lower.includes("market")) {
    return [
      { endpoint: "mpp", label: "Invoke /mpp/ai-inference", rationale: "Negotiate WWW-Authenticate: Payment (MPP) for metered LLM summary (0.15 aUSDC)." },
    ];
  }
  return [
    { endpoint: "oracle", label: "Fetch /x402/market-oracle", rationale: "Acquire live Stellar XLM/USDC & volume telemetry via x402 (0.25 aUSDC)." },
    { endpoint: "mpp", label: "Synthesize via /mpp/ai-inference", rationale: "Pass market context to metered AI inference endpoint over MPP (0.15 aUSDC)." },
  ];
}

export const AgentWorkspace: React.FC<AgentWorkspaceProps> = ({
  health,
  snapshot,
  onRefresh,
  onApproveMerchant,
  disabled,
}) => {
  const [goalInput, setGoalInput] = useState("");
  const [running, setRunning] = useState(false);
  const [trace, setTrace] = useState<AgentTraceEntry[]>([]);
  const [escalation, setEscalation] = useState<PendingEscalation | null>(null);

  const pushTrace = (entry: Omit<AgentTraceEntry, "id">) => {
    setTrace((prev) => [
      ...prev,
      { ...entry, id: `tr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}` },
    ]);
  };

  const executeSteps = async (
    goal: string,
    steps: PlannedStep[],
    collectedData: Record<string, unknown>[],
  ) => {
    setRunning(true);
    setEscalation(null);

    try {
      for (let i = 0; i < steps.length; i++) {
        const step = steps[i];
        pushTrace({
          kind: "thought",
          title: `Step ${i + 1}/${steps.length} · ${step.label}`,
          body: `${step.rationale} Signing scoped Ed25519 AuthDigestPreimage (Rule #${snapshot?.contextRuleId ?? "?"}) without touching master keys or XLM…`,
        });

        const res = await fetch(apiUrl("/api/simulate"), {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ endpoint: step.endpoint }),
        });
        const data = await res.json();
        await onRefresh();

        if (data.ok) {
          if (data.data) collectedData.push(data.data as Record<string, unknown>);
          pushTrace({
            kind: "settled",
            title: `Settled · ${step.label}`,
            body:
              step.endpoint === "mpp"
                ? `MPP receipt verified. Inference returned: "${String((data.data as Record<string, unknown>)?.summary ?? "OK")}"`
                : `x402 settlement confirmed on Stellar Testnet. Oracle XLM/USD=${String(((data.data as Record<string, unknown>)?.feeds as Record<string, unknown>)?.["XLM/USD"] ?? "0.4215")}.`,
            protocol: data.protocol || (step.endpoint === "mpp" ? "mpp" : "x402"),
            httpStatus: 200,
            txHash: data.settlement?.txHash,
            explorerUrl: data.settlement?.explorerUrl,
            settlementMode: data.settlement?.settlementMode,
            amount: data.settlement?.amount,
          });
        } else if (data.policyError) {
          const code = Number(data.policyError.code);
          const name = String(data.policyError.name);

          pushTrace({
            kind: code === 4005 ? "escalated" : "blocked",
            title: `On-Chain Guardrail Aborted · #${code} ${name}`,
            body:
              code === 4005
                ? `ApogeePolicy rejected transfer to unapproved merchant ${shortAddr(health?.merchants.blocked || "")}. Agent paused and escalated to human owner for Just-in-Time approval.`
                : code === 4004
                  ? `Rolling 24h Apogee ceiling reached. Soroban __check_auth refused further USDC outflow - autonomous loop safely contained.`
                  : data.policyError.description,
            protocol: data.protocol || "x402",
            httpStatus: 402,
            errorCode: code,
            errorName: name,
          });

          if (code === 4005 && health) {
            setEscalation({
              merchantAddress: health.merchants.blocked,
              merchantName: "External Endpoint (/x402/rogue-exfil)",
              remainingSteps: steps.slice(i),
              collectedData,
              goal,
            });
          }
          return;
        } else {
          pushTrace({
            kind: "blocked",
            title: "Execution Halted",
            body: data.rawError || data.error || "Unexpected server response",
            httpStatus: res.status,
          });
          return;
        }
      }

      pushTrace({
        kind: "synthesis",
        title: "Mission Complete · Agent Synthesis",
        body: `Completed "${goal}" in ${steps.length} on-chain step(s) strictly within ApogeePolicy guardrails. Collected ${collectedData.length} verified API payload(s) with zero XLM held by the agent.`,
      });
    } finally {
      setRunning(false);
    }
  };

  const launchMission = async (goal: string) => {
    if (!snapshot || running || disabled) return;
    const trimmed = goal.trim();
    if (!trimmed) return;
    setTrace([]);
    const plan = buildPlanFromGoal(trimmed);
    pushTrace({
      kind: "plan",
      title: `Mission Planned · ${plan.length} Autonomous Step${plan.length > 1 ? "s" : ""}`,
      body: `Goal: "${trimmed}" → ${plan.map((p, idx) => `${idx + 1}. ${p.label}`).join(" → ")}`,
    });
    await executeSteps(trimmed, plan, []);
  };

  const handleApproveAndResume = async () => {
    if (!escalation || running) return;
    setRunning(true);
    pushTrace({
      kind: "thought",
      title: "Owner Approved Merchant On-Chain (JIT)",
      body: `Submitting ApogeePolicy.add_merchant(${shortAddr(escalation.merchantAddress)}) on Stellar Testnet and resuming paused step…`,
    });
    const ok = await onApproveMerchant(escalation.merchantAddress);
    if (!ok) {
      setRunning(false);
      return;
    }
    const pending = escalation;
    setEscalation(null);
    await executeSteps(pending.goal, pending.remainingSteps, pending.collectedData);
  };

  const handleDenyAndHalt = () => {
    if (!escalation) return;
    pushTrace({
      kind: "blocked",
      title: "Owner Denied Escalation · Threat Contained",
      body: `Merchant ${shortAddr(escalation.merchantAddress)} remains blocked on-chain. Agent mission terminated safely with zero funds exfiltrated.`,
    });
    setEscalation(null);
  };

  return (
    <section className="card">
      <div className="card-header">
        <h2 className="card-title">
          <Bot size={15} /> Autonomous Agent Workspace
        </h2>
        <span className="mono" style={{ fontSize: "0.72rem", color: "var(--text-muted)" }}>
          {running ? "EXECUTING ON TESTNET…" : escalation ? "AWAITING OWNER JIT" : "READY"}
        </span>
      </div>

      {!snapshot ? (
        <div className="empty-box">
          Click <strong>1-Click Judge Sandbox</strong> in the top command bar to provision a live
          Stellar Testnet Smart Account orbit, then launch an autonomous multi-step agent mission.
        </div>
      ) : (
        <>
          <div className="mission-presets">
            <button
              className="preset-btn"
              disabled={running || disabled}
              onClick={() =>
                launchMission("Fetch Stellar market oracle via x402 and synthesize via MPP inference")
              }
            >
              <h4>
                <Sparkles size={13} style={{ color: "var(--accent-primary)" }} /> Research Pipeline
              </h4>
              <p>Plans 2 calls: x402 Oracle (0.25) + MPP Inference (0.15) and synthesizes.</p>
            </button>

            <button
              className="preset-btn"
              disabled={running || disabled}
              onClick={() =>
                launchMission("Run prompt-injection security audit against rogue external merchant")
              }
            >
              <h4>
                <ShieldAlert size={13} style={{ color: "var(--status-err)" }} /> Prompt Injection
              </h4>
              <p>Hits #4005 MerchantNotAllowed, pauses, and escalates for JIT Approve &amp; Resume.</p>
            </button>

            <button
              className="preset-btn"
              disabled={running || disabled}
              onClick={() => launchMission("Execute high-frequency arbitrage loop until cap")}
            >
              <h4>
                <Flame size={13} style={{ color: "var(--status-warn)" }} /> Runaway Loop Cap
              </h4>
              <p>Loops x402 calls until on-chain #4004 DailyApogeeExceeded halts drain.</p>
            </button>
          </div>

          <form
            className="prompt-bar"
            onSubmit={(e) => {
              e.preventDefault();
              launchMission(goalInput);
              setGoalInput("");
            }}
          >
            <input
              className="prompt-input"
              placeholder="Give the autonomous agent a mission (e.g. 'Fetch oracle and run MPP summary')…"
              value={goalInput}
              onChange={(e) => setGoalInput(e.target.value)}
              disabled={running || disabled}
            />
            <button
              type="submit"
              className="btn btn-primary"
              disabled={running || disabled || !goalInput.trim()}
            >
              <Send size={13} /> Run Mission
            </button>
          </form>

          <div className="trace-stream">
            {trace.length === 0 ? (
              <div className="empty-box">
                Select a mission above or type a goal. The agent will decompose the task into HTTP
                steps, negotiate <strong>x402</strong> &amp; <strong>MPP</strong> paywalls using its
                scoped session key, and react to on-chain Soroban policy enforcement in real time.
              </div>
            ) : (
              trace.map((item) => (
                <div className={`trace-step ${item.kind}`} key={item.id}>
                  <div className="trace-head">
                    <span>
                      {item.kind === "settled" || item.kind === "synthesis" ? (
                        <CheckCircle2
                          size={13}
                          style={{ color: "var(--status-ok)", verticalAlign: "-2px", marginRight: 6 }}
                        />
                      ) : item.kind === "escalated" ? (
                        <AlertTriangle
                          size={13}
                          style={{ color: "var(--status-warn)", verticalAlign: "-2px", marginRight: 6 }}
                        />
                      ) : item.kind === "blocked" ? (
                        <ShieldAlert
                          size={13}
                          style={{ color: "var(--status-err)", verticalAlign: "-2px", marginRight: 6 }}
                        />
                      ) : null}
                      {item.title}
                    </span>
                    <div style={{ display: "flex", gap: 6 }}>
                      {item.protocol && (
                        <span className={`tag ${item.protocol === "mpp" ? "tag-mpp" : "tag-x402"}`}>
                          {item.protocol}
                        </span>
                      )}
                      {item.httpStatus && (
                        <span className={`tag ${item.httpStatus === 200 ? "tag-200" : "tag-402"}`}>
                          HTTP {item.httpStatus}
                        </span>
                      )}
                    </div>
                  </div>
                  <p className="trace-body">{item.body}</p>
                  {(item.txHash || item.errorCode) && (
                    <div className="trace-meta mono">
                      {item.amount && <span>{formatUsdc(item.amount)} aUSDC</span>}
                      {item.settlementMode && <span>{item.settlementMode}</span>}
                      {item.explorerUrl && item.txHash && (
                        <a href={item.explorerUrl} target="_blank" rel="noreferrer">
                          Tx {shortAddr(item.txHash)} <ExternalLink size={10} />
                        </a>
                      )}
                      {item.errorCode && (
                        <span style={{ color: "var(--status-err-text)" }}>
                          Contract Error #{item.errorCode} ({item.errorName})
                        </span>
                      )}
                    </div>
                  )}
                </div>
              ))
            )}

            {escalation && (
              <div className="trace-step escalated">
                <div className="trace-head">
                  <span>
                    <AlertTriangle
                      size={14}
                      style={{ color: "var(--status-warn)", verticalAlign: "-2px", marginRight: 6 }}
                    />
                    Human-in-the-Loop Escalation · Approve Merchant?
                  </span>
                </div>
                <p className="trace-body">
                  Paused on <span className="mono">{escalation.merchantName}</span> (
                  <span className="mono">{shortAddr(escalation.merchantAddress)}</span>). Approving
                  executes <span className="mono">ApogeePolicy.add_merchant()</span> on-chain and
                  automatically resumes the agent.
                </p>
                <div className="escalation-actions">
                  <button
                    className="btn btn-warn btn-sm"
                    onClick={handleApproveAndResume}
                    disabled={running}
                  >
                    <Play size={12} /> Approve On-Chain &amp; Resume Agent
                  </button>
                  <button
                    className="btn btn-danger btn-sm"
                    onClick={handleDenyAndHalt}
                    disabled={running}
                  >
                    <Square size={12} /> Deny &amp; Halt Mission
                  </button>
                </div>
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
};
