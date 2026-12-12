import React from "react";

interface ApogeeLogoProps {
  size?: number;
}

/**
 * Apogee "Bounded Vector" brand mark:
 * An upward autonomous agent vector capped by a curved amber apogee ceiling.
 */
export const ApogeeLogo: React.FC<ApogeeLogoProps> = ({ size = 28 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 40 40"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
  >
    {/* Hard curved apogee ceiling */}
    <path
      d="M7 16 Q20 6 33 16"
      stroke="var(--status-warn)"
      strokeWidth="3"
      strokeLinecap="round"
    />
    {/* Autonomous agent vector chevron */}
    <path
      d="M12 31 L20 18 L28 31"
      stroke="var(--text-primary)"
      strokeWidth="3"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    {/* On-chain trajectory spine */}
    <line
      x1="20"
      y1="31"
      x2="20"
      y2="18.5"
      stroke="var(--accent-primary)"
      strokeWidth="2.6"
      strokeLinecap="round"
    />
  </svg>
);
