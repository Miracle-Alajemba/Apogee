import React from "react";

interface ApogeeLogoProps {
  size?: number;
}

/**
 * Custom geometric Apogee brand mark:
 * An architectural apex ("A") intersected by an elliptical orbital arc,
 * anchored by a precision apogee boundary node at the orbital peak.
 */
export const ApogeeLogo: React.FC<ApogeeLogoProps> = ({ size = 28 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 32 32"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
  >
    {/* Tilted orbital ellipse */}
    <ellipse
      cx="16"
      cy="17"
      rx="13"
      ry="6.5"
      transform="rotate(-24 16 17)"
      stroke="var(--accent-primary)"
      strokeWidth="1.75"
      strokeOpacity="0.85"
    />

    {/* Architectural A-apex */}
    <path
      d="M9.5 25L16 7.5L22.5 25"
      stroke="var(--text-primary)"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
    />

    {/* Subtle horizon crossbar */}
    <path
      d="M12.2 19.2H19.8"
      stroke="var(--text-primary)"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeOpacity="0.55"
    />

    {/* Apogee peak node */}
    <circle cx="25.8" cy="11.2" r="2.7" fill="var(--status-warn)" />
  </svg>
);
