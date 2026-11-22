import React from 'react';

interface MoonPhaseSvgProps {
  phaseAngleDeg: number; // 0 = New Moon, 90 = First Quarter, 180 = Full Moon, 270 = Last Quarter
  size?: number;
  className?: string;
}

/**
 * Astronomically accurate SVG moon phase renderer.
 * Uses exact ecliptic elongation angle (0..360 deg) to draw the sunlit hemisphere
 * and elliptical terminator curve.
 */
export const MoonPhaseSvg: React.FC<MoonPhaseSvgProps> = ({
  phaseAngleDeg,
  size = 96,
  className = '',
}) => {
  const angle = ((phaseAngleDeg % 360) + 360) % 360;
  const rad = (angle * Math.PI) / 180;
  const r = 42;
  const cx = 50;
  const cy = 50;

  // Illumination ratio projected horizontally
  const rx = Math.abs(Math.cos(rad)) * r;
  const isWaxing = angle >= 0 && angle < 180;

  // Build sunlit SVG path inside circle (cx, cy, r)
  let litPath = '';
  if (angle < 1 || angle > 359) {
    // New moon: virtually unlit (subtle thin rim only)
    litPath = '';
  } else if (Math.abs(angle - 180) < 1) {
    // Full moon: complete disc
    litPath = `M ${cx} ${cy - r} A ${r} ${r} 0 1 1 ${cx} ${cy + r} A ${r} ${r} 0 1 1 ${cx} ${cy - r} Z`;
  } else if (isWaxing) {
    // Right limb is sunlit (top -> right -> bottom)
    const sweepTerminator = angle < 90 ? 0 : 1;
    litPath = `M ${cx} ${cy - r} A ${r} ${r} 0 0 1 ${cx} ${cy + r} A ${rx} ${r} 0 0 ${sweepTerminator} ${cx} ${cy - r} Z`;
  } else {
    // Left limb is sunlit (top -> left -> bottom)
    const sweepTerminator = angle < 270 ? 0 : 1;
    litPath = `M ${cx} ${cy - r} A ${r} ${r} 0 0 0 ${cx} ${cy + r} A ${rx} ${r} 0 0 ${sweepTerminator} ${cx} ${cy - r} Z`;
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      className={className}
      role="img"
      aria-label={`Lunar phase illustration at ${angle.toFixed(1)} degrees elongation`}
    >
      {/* Subtle orbital reticle */}
      <circle
        cx={cx}
        cy={cy}
        r={47}
        fill="none"
        stroke="#253447"
        strokeWidth="0.75"
        strokeDasharray="2 3"
      />
      {/* Dark lunar body (earthshine) */}
      <circle
        cx={cx}
        cy={cy}
        r={r}
        fill="#131B26"
        stroke="#304156"
        strokeWidth="1"
      />
      {/* Subtle crater / maria shading on unlit disc */}
      <circle cx={38} cy={40} r={7} fill="#182230" opacity="0.7" />
      <circle cx={60} cy={58} r={9} fill="#182230" opacity="0.6" />
      <circle cx={56} cy={34} r={5} fill="#182230" opacity="0.5" />

      {/* Illuminated hemisphere */}
      {litPath && (
        <path d={litPath} fill="#D9DDE4" />
      )}
      {/* Subtle maria details clipped inside lit path */}
      {litPath && (
        <g opacity="0.16" fill="#5A6678">
          <clipPath id={`moon-clip-${Math.round(angle * 10)}-${size}`}>
            <path d={litPath} />
          </clipPath>
          <g clipPath={`url(#moon-clip-${Math.round(angle * 10)}-${size})`}>
            <circle cx={38} cy={40} r={7} />
            <circle cx={60} cy={58} r={9} />
            <circle cx={56} cy={34} r={5} />
            <circle cx={43} cy={62} r={5.5} />
          </g>
        </g>
      )}
      {/* Thin gold meridian tick markers */}
      <line x1={cx} y1={1} x2={cx} y2={4} stroke="#C6A66A" strokeWidth="1" opacity="0.8" />
      <line x1={cx} y1={96} x2={cx} y2={99} stroke="#C6A66A" strokeWidth="1" opacity="0.8" />
    </svg>
  );
};
