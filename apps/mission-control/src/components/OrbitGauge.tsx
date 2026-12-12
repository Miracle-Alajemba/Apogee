import React from "react";
import { formatUsdc } from "../types";

interface OrbitGaugeProps {
  spentStroops: string;
  dailyCapStroops: string;
  frozen: boolean;
  ruleId: number | null;
}

export const OrbitGauge: React.FC<OrbitGaugeProps> = ({
  spentStroops,
  dailyCapStroops,
  frozen,
  ruleId,
}) => {
  const spent = Number(BigInt(spentStroops || "0")) / 10_000_000;
  const cap = Math.max(Number(BigInt(dailyCapStroops || "6000000")) / 10_000_000, 0.01);
  const ratio = Math.min(Math.max(spent / cap, 0), 1);

  const cx = 150;
  const cy = 136;
  const r = 104;
  const startX = cx - r;
  const startY = cy;
  const endX = cx + r;
  const endY = cy;

  const angleRad = Math.PI * (1 - ratio);
  const satX = cx + r * Math.cos(angleRad);
  const satY = cy - r * Math.sin(angleRad);

  const arcLen = Math.PI * r;
  const dashOffset = arcLen * (1 - ratio);

  const strokeColor = frozen
    ? "var(--status-err)"
    : ratio >= 0.85
      ? "var(--status-warn)"
      : "var(--accent-primary)";

  return (
    <div className="gauge-wrap">
      <svg
        viewBox="0 0 300 162"
        width="100%"
        style={{ maxWidth: 300, overflow: "visible" }}
        aria-label="Apogee orbital spending gauge"
      >
        <path
          d={`M ${cx - 80} ${cy} A 80 80 0 0 1 ${cx + 80} ${cy}`}
          fill="none"
          stroke="var(--gauge-ring)"
          strokeWidth="1"
          strokeDasharray="3 5"
        />

        <path
          d={`M ${startX} ${startY} A ${r} ${r} 0 0 1 ${endX} ${endY}`}
          fill="none"
          stroke="var(--gauge-track)"
          strokeWidth="11"
          strokeLinecap="round"
        />

        <path
          d={`M ${startX} ${startY} A ${r} ${r} 0 0 1 ${endX} ${endY}`}
          fill="none"
          stroke={strokeColor}
          strokeWidth="11"
          strokeLinecap="round"
          strokeDasharray={arcLen}
          strokeDashoffset={dashOffset}
          style={{ transition: "stroke-dashoffset 0.55s ease, stroke 0.25s ease" }}
        />

        <line
          x1={endX - 9}
          y1={endY}
          x2={endX + 9}
          y2={endY}
          stroke="var(--status-warn)"
          strokeWidth="3"
        />

        <circle
          cx={satX}
          cy={satY}
          r="8"
          fill="var(--bg-card)"
          stroke={strokeColor}
          strokeWidth="3"
          style={{ transition: "all 0.55s ease" }}
        />
        <circle
          cx={satX}
          cy={satY}
          r="3"
          fill={strokeColor}
          style={{ transition: "all 0.55s ease" }}
        />

        <text
          x={cx}
          y={cy - 44}
          textAnchor="middle"
          fill="var(--text-secondary)"
          fontSize="9.5"
          fontFamily="IBM Plex Mono, monospace"
          letterSpacing="1.5"
        >
          {frozen
            ? "ORBIT FROZEN"
            : ruleId !== null
              ? `RULE #${ruleId} · 24H SPEND`
              : "AWAITING ORBIT"}
        </text>
        <text
          x={cx}
          y={cy - 14}
          textAnchor="middle"
          fill="var(--text-primary)"
          fontSize="26"
          fontWeight="700"
          fontFamily="IBM Plex Mono, monospace"
        >
          {formatUsdc(spentStroops)}
        </text>
        <text
          x={cx}
          y={cy + 6}
          textAnchor="middle"
          fill="var(--text-secondary)"
          fontSize="10.5"
          fontFamily="IBM Plex Mono, monospace"
        >
          of {formatUsdc(dailyCapStroops)} aUSDC APOGEE
        </text>

        <text
          x={startX}
          y={cy + 20}
          textAnchor="middle"
          fill="var(--text-muted)"
          fontSize="9.5"
          fontFamily="IBM Plex Mono, monospace"
        >
          0.00
        </text>
        <text
          x={endX}
          y={cy + 20}
          textAnchor="middle"
          fill="var(--status-warn)"
          fontSize="9.5"
          fontWeight="700"
          fontFamily="IBM Plex Mono, monospace"
        >
          APOGEE
        </text>
      </svg>
    </div>
  );
};
