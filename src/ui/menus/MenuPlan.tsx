import { memo, useMemo } from 'react';
import { LANG, tr } from '../../i18n';

/** Deterministic random numbers (the drawing is the same on every visit). */
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0;
    s ^= s >>> 12;
    return (s >>> 0) / 4294967296;
  };
}

const W = 1600;
const H = 1000;

/** A line drawn by hand: a few wobbles along the way. */
function wobbly(x1: number, y1: number, x2: number, y2: number, r: () => number, amp = 1.4): string {
  const n = Math.max(2, Math.round(Math.hypot(x2 - x1, y2 - y1) / 90));
  let d = `M${x1.toFixed(1)} ${y1.toFixed(1)}`;
  for (let k = 1; k <= n; k++) {
    const t = k / n;
    const x = x1 + (x2 - x1) * t + (k < n ? (r() - 0.5) * amp * 2 : 0);
    const y = y1 + (y2 - y1) * t + (k < n ? (r() - 0.5) * amp * 2 : 0);
    d += ` L${x.toFixed(1)} ${y.toFixed(1)}`;
  }
  return d;
}

interface Plan {
  streets: string[];
  avenues: string[];
  blocks: { x: number; y: number; w: number; h: number; park: boolean }[];
  proposed: string[];
  river: string;
  riverBank: string;
}

function makePlan(): Plan {
  const r = rng(20261201);
  const streets: string[] = [];
  const avenues: string[] = [];
  const blocks: Plan['blocks'] = [];
  // The river winds from the top right down to the bottom left.
  const riverPts: [number, number][] = [];
  for (let k = 0; k <= 16; k++) {
    const t = k / 16;
    riverPts.push([1180 - t * 900 + Math.sin(t * 7) * 60, -40 + t * 1080]);
  }
  const path = (pts: [number, number][], dx = 0) => 'M' + pts.map(([x, y]) => `${(x + dx).toFixed(1)} ${y.toFixed(1)}`).join(' L');
  const riverX = (y: number) => {
    for (let k = 1; k < riverPts.length; k++) {
      const [x0, y0] = riverPts[k - 1];
      const [x1, y1] = riverPts[k];
      if (y >= y0 && y <= y1) return x0 + ((x1 - x0) * (y - y0)) / (y1 - y0);
    }
    return riverPts[riverPts.length - 1][0];
  };
  // Street grid on both banks, the blocks between them.
  const step = 74;
  for (let y = 40; y < H; y += step) streets.push(wobbly(0, y, W, y, r));
  for (let x = 30; x < W; x += step + 6) streets.push(wobbly(x, 0, x, H, r));
  for (let y = 40; y < H - step; y += step) {
    for (let x = 30; x < W - step; x += step + 6) {
      const cx = x + step / 2;
      const cy = y + step / 2;
      if (Math.abs(cx - riverX(cy)) < 70) continue;
      const park = r() < 0.09;
      if (park) {
        blocks.push({ x: x + 8, y: y + 8, w: step - 10, h: step - 16, park: true });
        continue;
      }
      // Two to four buildings in each block.
      const n = 2 + Math.floor(r() * 3);
      for (let k = 0; k < n; k++) {
        const bw = 14 + r() * 22;
        const bh = 12 + r() * 20;
        const bx = x + 10 + r() * (step - 22 - bw);
        const by = y + 10 + r() * (step - 24 - bh);
        blocks.push({ x: bx, y: by, w: bw, h: bh, park: false });
      }
    }
  }
  // Two avenues across the grid, and a ring road.
  avenues.push(wobbly(0, 860, W, 160, r, 2));
  avenues.push(wobbly(220, 0, 1500, H, r, 2));
  // Roads still being planned, in red pencil.
  const proposed = [`M 980 120 C 1180 240 1300 420 1460 470`, `M 120 620 C 300 560 420 700 640 660`, `M 760 820 Q 900 700 1120 760`];
  return { streets, avenues, blocks, proposed, river: path(riverPts), riverBank: path(riverPts, 38) };
}

/**
 * The menu's backdrop: a town planning sheet drawn in pencil — streets and
 * blocks, a river, parks hatched in green, roads still being planned in red
 * pencil (drawn in as the page opens), a north arrow, a scale bar and the
 * sheet's title block.
 */
export const MenuPlan = memo(function MenuPlan() {
  const p = useMemo(makePlan, []);
  return (
    <svg className="menu-plan" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid slice" aria-hidden>
      <defs>
        <pattern id="plan-hatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1="0" y1="0" x2="0" y2="7" stroke="#3f8a4f" strokeWidth="1.2" opacity="0.55" />
        </pattern>
        <pattern id="plan-grid" width="25" height="25" patternUnits="userSpaceOnUse">
          <path d="M25 0H0V25" fill="none" stroke="#2a63b8" strokeWidth="0.5" opacity="0.12" />
        </pattern>
      </defs>
      <rect width={W} height={H} fill="url(#plan-grid)" />
      <g fill="none" stroke="#2b3a55" strokeLinecap="round">
        {p.streets.map((d, k) => (
          <path key={k} d={d} strokeWidth="1" opacity="0.22" />
        ))}
        {p.avenues.map((d, k) => (
          <path key={k} d={d} strokeWidth="3.2" opacity="0.28" />
        ))}
      </g>
      <path d={p.river} fill="none" stroke="#5f9fd8" strokeWidth="46" strokeLinecap="round" opacity="0.22" />
      <path d={p.river} fill="none" stroke="#2a63b8" strokeWidth="1.2" opacity="0.4" strokeDasharray="10 7" />
      <g stroke="#2b3a55" strokeWidth="1" opacity="0.32">
        {p.blocks.map((b, k) =>
          b.park ? (
            <rect key={k} x={b.x} y={b.y} width={b.w} height={b.h} rx="3" fill="url(#plan-hatch)" stroke="#3f8a4f" />
          ) : (
            <rect key={k} x={b.x} y={b.y} width={b.w} height={b.h} fill="#f1e8d2" />
          ),
        )}
      </g>
      <g fill="none" stroke="#c8452f" strokeWidth="2.4" strokeDasharray="14 8" strokeLinecap="round" opacity="0.55">
        {p.proposed.map((d, k) => (
          <path key={k} d={d} className="plan-draw" style={{ animationDelay: `${0.4 + k * 0.6}s` }} />
        ))}
      </g>
      {/* North arrow. */}
      <g transform="translate(1480 110)" stroke="#1f2a3c" fill="none" strokeWidth="1.6" opacity="0.55">
        <circle r="34" />
        <path d="M0 -30 L9 8 L0 2 L-9 8 Z" fill="#1f2a3c" />
        <text y="-40" textAnchor="middle" className="plan-text" fill="#1f2a3c" stroke="none">{LANG === 'en' ? 'N' : 'K'}</text>
      </g>
      {/* Scale bar. */}
      <g transform="translate(70 940)" opacity="0.55" stroke="#1f2a3c" strokeWidth="1.5">
        <rect width="200" height="8" fill="none" />
        <rect width="50" height="8" fill="#1f2a3c" />
        <rect x="100" width="50" height="8" fill="#1f2a3c" />
        <text y="-8" className="plan-text" fill="#1f2a3c" stroke="none">0</text>
        <text x="200" y="-8" textAnchor="end" className="plan-text" fill="#1f2a3c" stroke="none">500 m</text>
      </g>
      {/* Notes in the margin. */}
      <g className="plan-text" fill="#2a63b8" opacity="0.6">
        <text x="1010" y="520" transform="rotate(-8 1010 520)">{tr('yeni köprü?')}</text>
        <text x="180" y="600">{tr('park alanı')}</text>
        <text x="1240" y="640" fill="#c8452f">{tr('çevre yolu — 2. etap')}</text>
      </g>
      {/* Title block. */}
      <g transform="translate(1250 870)" stroke="#1f2a3c" strokeWidth="1.5" opacity="0.6">
        <rect width="320" height="100" fill="#fbf7ec" />
        <line x1="0" y1="34" x2="320" y2="34" />
        <line x1="190" y1="34" x2="190" y2="100" />
        <text x="12" y="24" className="plan-text plan-title" fill="#1f2a3c" stroke="none">{tr("İMAR PLANI · REİS'S CITIES")}</text>
        <text x="12" y="58" className="plan-text" fill="#1f2a3c" stroke="none">{tr('Pafta 1 / 1')}</text>
        <text x="12" y="84" className="plan-text" fill="#1f2a3c" stroke="none">{tr('Çizen: Başkan')}</text>
        <text x="202" y="58" className="plan-text" fill="#1f2a3c" stroke="none">{tr('Ölçek 1:5000')}</text>
        <text x="202" y="84" className="plan-text" fill="#c8452f" stroke="none">{tr('TASLAK')}</text>
      </g>
    </svg>
  );
});
