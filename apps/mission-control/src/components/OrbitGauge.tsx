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
  const cap = Math.max(Number(BigInt(dailyCapStroops || "10000000")) / 10_000_000, 0.01);
  const ratio = Math.min(Math.max(spent / cap, 0), 1);

  // Semicircular orbital trajectory arc from 180deg (left, perigee) to 0deg (right, apogee)
  const cx = 160;
  const cy = 148;
  const r = 112;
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
    ? "#ef4444"
    : ratio >= 0.9
      ? "#f59e0b"
      : "#38bdf8";

  return (
    <div className="gauge-wrap">
      <svg
        viewBox="0 0 320 176"
        width="100%"
        style={{ maxWidth: 340, overflow: "visible" }}
        aria-label="Apogee orbital spending gauge"
      >
        {/* Subtle inner reference ring */}
        <path
          d={`M ${cx - 86} ${cy} A 86 86 0 0 1 ${cx + 86} ${cy}`}
          fill="none"
          stroke="rgba(148, 163, 184, 0.14)"
          strokeWidth="1"
          strokeDasharray="3 5"
        />

        {/* Base orbital track */}
        <path
          d={`M ${startX} ${startY} A ${r} ${r} 0 0 1 ${endX} ${endY}`}
          fill="none"
          stroke="#1e293b"
          strokeWidth="12"
          strokeLinecap="round"
        />

        {/* Active spent trajectory */}
        <path
          d={`M ${startX} ${startY} A ${r} ${r} 0 0 1 ${endX} ${endY}`}
          fill="none"
          stroke={strokeColor}
          strokeWidth="12"
          strokeLinecap="round"
          strokeDasharray={arcLen}
          strokeDashoffset={dashOffset}
          style={{ transition: "stroke-dashoffset 0.55s ease, stroke 0.3s ease" }}
        />

        {/* Hard Apogee Ceiling Marker at right terminus */}
        <line
          x1={endX - 10}
          y1={endY}
          x2={endX + 10}
          y2={endY}
          stroke="#f59e0b"
          strokeWidth="3"
        />

        {/* Satellite indicator dot */}
        <circle
          cx={satX}
          cy={satY}
          r="9"
          fill="#0b1018"
          stroke={strokeColor}
          strokeWidth="3"
          style={{ transition: "all 0.55s ease" }}
        />
        <circle
          cx={satX}
          cy={satY}
          r="3.5"
          fill={strokeColor}
          style={{ transition: "all 0.55s ease" }}
        />

        {/* Center telemetry readout */}
        <text
          x={cx}
          y={cy - 44}
          textAnchor="middle"
          fill="#94a3b8"
          fontSize="10"
          fontFamily="IBM Plex Mono, monospace"
          letterSpacing="1.6"
        >
          {frozen
            ? "ORBIT FROZEN"
            : ruleId !== null
              ? `RULE #${ruleId} · 24H SPEND`
              : "NO ACTIVE ORBIT"}
        </text>
        <text
          x={cx}
          y={cy - 14}
          textAnchor="middle"
          fill="#edf2f7"
          fontSize="28"
          fontWeight="700"
          fontFamily="IBM Plex Mono, monospace"
        >
          {formatUsdc(spentStroops)}
        </text>
        <text
          x={cx}
          y={cy + 6}
          textAnchor="middle"
          fill="#94a3b8"
          fontSize="11"
          fontFamily="IBM Plex Mono, monospace"
        >
          of {formatUsdc(dailyCapStroops)} aUSDC APOGEE
        </text>

        {/* Perigee / Apogee axis captions */}
        <text
          x={startX}
          y={cy + 22}
          textAnchor="middle"
          fill="#64748b"
          fontSize="10"
          fontFamily="IBM Plex Mono, monospace"
        >
          0.00
        </text>
        <text
          x={endX}
          y={cy + 22}
          textAnchor="middle"
          fill="#f59e0b"
          fontSize="10"
          fontWeight="600"
          fontFamily="IBM Plex Mono, monospace"
        >
          APOGEE
        </text>
      </svg>
    </div>
  );
};
