/** Where decorations go when laid in a row, scattered, or mirrored (pure geometry). */
export interface Spot {
  x: number;
  z: number;
  /** Rotation about the vertical (radians). */
  rot: number;
}

export type MirrorAxis = 'none' | 'x' | 'z';

/**
 * Spots every `spacing` metres from a to b; each turned to run along the row
 * (a long piece like a hedge or a bench lines up with it), plus `turn`.
 */
export function rowSpots(a: { x: number; z: number }, b: { x: number; z: number }, spacing: number, turn: number, max = 80): Spot[] {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const len = Math.hypot(dx, dz);
  const heading = len > 0.01 ? Math.atan2(-dz, dx) : 0;
  const n = Math.min(max, Math.floor(len / Math.max(0.5, spacing)) + 1);
  const out: Spot[] = [];
  for (let k = 0; k < n; k++) {
    const t = n === 1 ? 0 : (k * spacing) / len;
    out.push({ x: a.x + dx * t, z: a.z + dz * t, rot: heading + turn });
  }
  return out;
}

/** Deterministic random numbers for one scatter stroke. */
function rng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0;
    s ^= s >>> 12;
    return (s >>> 0) / 4294967296;
  };
}

/**
 * Spots scattered in a circle, at least `gap` metres apart, `density` per
 * 100 m², each at a random turn (same seed: same pattern).
 */
export function scatterSpots(c: { x: number; z: number }, radius: number, gap: number, density: number, seed: number, max = 80): Spot[] {
  const rand = rng(seed);
  const want = Math.min(max, Math.max(1, Math.round((Math.PI * radius * radius * density) / 100)));
  const out: Spot[] = [];
  for (let tries = 0; tries < want * 30 && out.length < want; tries++) {
    const a = rand() * Math.PI * 2;
    const r = Math.sqrt(rand()) * radius;
    const p = { x: c.x + Math.cos(a) * r, z: c.z + Math.sin(a) * r, rot: rand() * Math.PI * 2 };
    if (out.every((o) => Math.hypot(o.x - p.x, o.z - p.z) >= gap)) out.push(p);
  }
  return out;
}

/**
 * The mirror image of a spot across a line: 'x' runs along x at z = at
 * (north-south mirror), 'z' runs along z at x = at (east-west mirror).
 */
export function mirrorSpot(s: Spot, axis: MirrorAxis, at: number): Spot {
  if (axis === 'x') return { x: s.x, z: 2 * at - s.z, rot: -s.rot };
  if (axis === 'z') return { x: 2 * at - s.x, z: s.z, rot: Math.PI - s.rot };
  return s;
}

/** Spots with their mirror images (those on the line are not doubled). */
export function withMirror(spots: Spot[], axis: MirrorAxis, at: number | null): Spot[] {
  if (axis === 'none' || at === null) return spots;
  const out = [...spots];
  for (const s of spots) {
    const m = mirrorSpot(s, axis, at);
    if (Math.hypot(m.x - s.x, m.z - s.z) > 0.5) out.push(m);
  }
  return out;
}
