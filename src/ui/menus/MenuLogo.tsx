import { memo, useId } from 'react';

/** Skyline above the name: [x, width, height, kind] — kind 1 has window rows, 2 a spire. */
const TOWERS: [number, number, number, number][] = [
  [118, 14, 10, 0],
  [134, 26, 30, 1],
  [162, 8, 18, 0],
  [172, 22, 44, 0],
  [196, 8, 24, 0],
  [206, 22, 78, 1],
  [230, 30, 50, 0],
  [262, 30, 120, 2],
  [294, 24, 70, 1],
  [320, 8, 30, 0],
  [330, 24, 62, 0],
  [356, 18, 48, 0],
  [376, 18, 16, 0],
  [396, 16, 9, 0],
];

/**
 * The game's logo, drawn in ink on paper: a skyline sketched over a pencil
 * horizon arc, the towers outlined and some hatched, and the name below it —
 * "Reis's" in ink, "Cities" in blue pencil, between two hand-drawn rules.
 */
export const MenuLogo = memo(function MenuLogo({ className }: { className?: string }) {
  const base = 172;
  const ink = '#1f2a3c';
  const pencil = '#2a63b8';
  // Ids of its own: two logos on one page (one hidden) must not share patterns.
  const u = useId().replace(/:/g, '');
  const hatch = `logoHatch${u}`;
  return (
    <svg className={className} viewBox="0 0 520 330" role="img" aria-label="Reis's Cities">
      <defs>
        <pattern id={hatch} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="5" height="5" fill="#fbf7ec" />
          <line x1="0" y1="0" x2="0" y2="5" stroke={pencil} strokeWidth="1.3" opacity="0.6" />
        </pattern>
      </defs>
      <g strokeLinejoin="round" strokeLinecap="round">
        {TOWERS.map(([x, w, h, kind], k) => (
          <g key={k}>
            <rect x={x} y={base - h} width={w} height={h} fill={k % 3 === 1 ? `url(#${hatch})` : '#fbf7ec'} stroke={ink} strokeWidth="2.4" />
            {kind === 2 && <line x1={x + w / 2} y1={base - h} x2={x + w / 2} y2={base - h - 26} stroke={ink} strokeWidth="2.4" />}
            {kind === 1 &&
              Array.from({ length: Math.floor((h - 8) / 9) }, (_, r) => (
                <line key={r} x1={x + 5} y1={base - h + 8 + r * 9} x2={x + w - 5} y2={base - h + 8 + r * 9} stroke={ink} strokeWidth="1.6" opacity="0.7" />
              ))}
          </g>
        ))}
        {/* The horizon: two pencil strokes that don't quite meet. */}
        <path d="M 24 194 Q 260 158 498 192" fill="none" stroke={pencil} strokeWidth="3.4" />
        <path d="M 40 199 Q 262 166 486 197" fill="none" stroke={pencil} strokeWidth="1.6" opacity="0.55" />
        {/* Printed slightly off the ink, like a quick second pass of the pen. */}
        <text x="263" y="264" textAnchor="middle" className="logo-word" fill={pencil} opacity="0.25">
          Reis’s
        </text>
        <text x="260" y="262" textAnchor="middle" className="logo-word" fill={ink}>
          Reis’s
        </text>
        <path d="M 24 302 q 18 -4 36 0 t 36 0" fill="none" stroke={ink} strokeWidth="3.4" />
        <path d="M 424 302 q 18 -4 36 0 t 36 0" fill="none" stroke={ink} strokeWidth="3.4" />
        <text x="260" y="324" textAnchor="middle" className="logo-word" fill={pencil}>
          Cities
        </text>
      </g>
    </svg>
  );
});
