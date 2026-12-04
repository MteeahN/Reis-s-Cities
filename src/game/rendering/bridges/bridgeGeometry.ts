import { BoxGeometry, BufferAttribute, BufferGeometry, ExtrudeGeometry, Matrix4, Shape, Vector3 } from 'three';
import { WATER_LEVEL } from '../../core/config';
import type { BridgeStyle } from '../../data/bridges';

/**
 * Bridge structures as geometry: the road deck itself is drawn by the road
 * renderer; this builds what carries it — piers, arches, towers, main cables,
 * hangers and stays, girders and railings — along a run of road over water.
 * Everything is placed from the run's own deck heights and the ground under
 * it, so the structure follows the road exactly.
 */
export type BridgeMat = 'concrete' | 'stone' | 'granite' | 'steel' | 'white' | 'cable' | 'truss';

export interface RunPoint {
  x: number;
  z: number;
  /** Road surface height. */
  y: number;
  /** Unit tangent along the run. */
  tx: number;
  tz: number;
  /** Terrain height under it (below the water level in the river). */
  g: number;
}

/** Road edges of one bridge model joined end to end. */
export interface BridgeRun {
  style: BridgeStyle;
  points: RunPoint[];
  cum: number[];
  length: number;
  /** Road width (m). */
  width: number;
  /** Median width (0: none). */
  median: number;
}

export type BridgeParts = Map<BridgeMat, BufferGeometry[]>;

/** Road surface to the underside of the deck slab (m). */
export const DECK_UNDER = 1.5;
const UP = new Vector3(0, 1, 0);

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** Point on the run at arc length s (clamped to the run). */
export function runAt(run: BridgeRun, s: number): RunPoint {
  const { cum, points } = run;
  const d = clamp(s, 0, run.length);
  let lo = 0;
  let hi = cum.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (cum[mid] <= d) lo = mid;
    else hi = mid;
  }
  const a = points[lo];
  const b = points[hi];
  const seg = cum[hi] - cum[lo];
  const f = seg > 1e-6 ? (d - cum[lo]) / seg : 0;
  const tx = a.tx + (b.tx - a.tx) * f;
  const tz = a.tz + (b.tz - a.tz) * f;
  const tl = Math.hypot(tx, tz) || 1;
  return { x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f, y: a.y + (b.y - a.y) * f, tx: tx / tl, tz: tz / tl, g: a.g + (b.g - a.g) * f };
}

/** World point at arc length s, `u` metres across the road (+: left), at height `h`. */
function across(run: BridgeRun, s: number, u: number, h: number): Vector3 {
  const p = runAt(run, s);
  return new Vector3(p.x - p.tz * u, h, p.z + p.tx * u);
}

/** Where the road stands off the ground or over water: each stretch, and whether it crosses water. */
export function bridgeSpans(run: BridgeRun): { from: number; to: number; wet: boolean }[] {
  const out: { from: number; to: number; wet: boolean }[] = [];
  const P = run.points;
  let start = -1;
  let wet = false;
  for (let i = 0; i <= P.length; i++) {
    const p = P[i];
    const isWet = !!p && p.g < WATER_LEVEL + 0.3;
    const high = !!p && (isWet || p.y - Math.max(p.g, WATER_LEVEL) > 2.2);
    if (high) {
      if (start < 0) {
        start = i;
        wet = false;
      }
      if (isWet) wet = true;
    } else if (start >= 0) {
      out.push({ from: run.cum[Math.max(0, start - 1)], to: run.cum[Math.min(i, P.length - 1)], wet });
      start = -1;
    }
  }
  return out;
}

// ------------------------------------------------------------------ primitives

function add(parts: BridgeParts, key: BridgeMat, geo: BufferGeometry): void {
  // Position and normal only, unindexed, so every piece merges with every other.
  const g = geo.index ? geo.toNonIndexed() : geo;
  const out = new BufferGeometry();
  out.setAttribute('position', g.getAttribute('position'));
  if (g.getAttribute('normal')) out.setAttribute('normal', g.getAttribute('normal'));
  else out.computeVertexNormals();
  let list = parts.get(key);
  if (!list) parts.set(key, (list = []));
  list.push(out);
}

interface Frame {
  o: Vector3;
  a: Vector3;
  b: Vector3;
}

/** A closed cross-section (points [a, b] in the frame) swept through frames; faces turned outwards. */
function sweep(frames: Frame[], section: [number, number][], caps = true): BufferGeometry {
  const pos: number[] = [];
  const m = section.length;
  let cu = 0;
  let cv = 0;
  for (const [u, v] of section) {
    cu += u / m;
    cv += v / m;
  }
  const P = (f: Frame, u: number, v: number) => new Vector3().copy(f.o).addScaledVector(f.a, u).addScaledVector(f.b, v);
  const e1 = new Vector3();
  const e2 = new Vector3();
  const n = new Vector3();
  const mid = new Vector3();
  const tri = (p1: Vector3, p2: Vector3, p3: Vector3, inside: Vector3) => {
    n.crossVectors(e1.subVectors(p2, p1), e2.subVectors(p3, p1));
    mid.copy(p1).add(p2).add(p3).multiplyScalar(1 / 3).sub(inside);
    if (n.dot(mid) < 0) pos.push(p1.x, p1.y, p1.z, p3.x, p3.y, p3.z, p2.x, p2.y, p2.z);
    else pos.push(p1.x, p1.y, p1.z, p2.x, p2.y, p2.z, p3.x, p3.y, p3.z);
  };
  for (let i = 0; i < frames.length - 1; i++) {
    const f0 = frames[i];
    const f1 = frames[i + 1];
    const c = P(f0, cu, cv).add(P(f1, cu, cv)).multiplyScalar(0.5);
    for (let k = 0; k < m; k++) {
      const k2 = (k + 1) % m;
      const q00 = P(f0, section[k][0], section[k][1]);
      const q01 = P(f0, section[k2][0], section[k2][1]);
      const q10 = P(f1, section[k][0], section[k][1]);
      const q11 = P(f1, section[k2][0], section[k2][1]);
      tri(q00, q10, q11, c);
      tri(q00, q11, q01, c);
    }
  }
  if (caps && frames.length > 1) {
    for (const [fi, fo] of [
      [0, 1],
      [frames.length - 1, frames.length - 2],
    ]) {
      const f = frames[fi];
      const c = P(f, cu, cv);
      const inside = P(frames[fo], cu, cv);
      for (let k = 0; k < m; k++) {
        const k2 = (k + 1) % m;
        tri(c, P(f, section[k][0], section[k][1]), P(f, section[k2][0], section[k2][1]), inside);
      }
    }
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  geo.computeVertexNormals();
  return geo;
}

/** Frames along the deck from s0 to s1: across the road and up. */
function deckFrames(run: BridgeRun, s0: number, s1: number, step = 3): Frame[] {
  const frames: Frame[] = [];
  const n = Math.max(1, Math.ceil((s1 - s0) / step));
  for (let i = 0; i <= n; i++) {
    const p = runAt(run, s0 + ((s1 - s0) * i) / n);
    frames.push({ o: new Vector3(p.x, p.y, p.z), a: new Vector3(-p.tz, 0, p.tx), b: UP.clone() });
  }
  return frames;
}

/** A section swept along the deck (u across the road, v up from the road surface). */
function alongDeck(parts: BridgeParts, key: BridgeMat, run: BridgeRun, s0: number, s1: number, section: [number, number][]): void {
  if (s1 - s0 < 0.5) return;
  add(parts, key, sweep(deckFrames(run, s0, s1), section));
}

/** A round (or square, sides = 4) member through 3D points. */
function tube(parts: BridgeParts, key: BridgeMat, pts: Vector3[], r: number, sides = 6, caps = false): void {
  if (pts.length < 2) return;
  const frames: Frame[] = [];
  const t = new Vector3();
  for (let i = 0; i < pts.length; i++) {
    t.subVectors(pts[Math.min(pts.length - 1, i + 1)], pts[Math.max(0, i - 1)]).normalize();
    const hint = Math.abs(t.y) > 0.9 ? new Vector3(1, 0, 0) : UP;
    const a = new Vector3().crossVectors(t, hint).normalize();
    const b = new Vector3().crossVectors(a, t).normalize();
    frames.push({ o: pts[i].clone(), a, b });
  }
  const section: [number, number][] = [];
  for (let k = 0; k < sides; k++) {
    const ang = (k / sides) * Math.PI * 2 + (sides === 4 ? Math.PI / 4 : 0);
    section.push([Math.cos(ang) * r, Math.sin(ang) * r]);
  }
  add(parts, key, sweep(frames, section, caps));
}

/** A box `sx` long (along the road at s), `sy` tall, `sz` wide, centred at c. */
function box(parts: BridgeParts, key: BridgeMat, c: Vector3, tx: number, tz: number, sx: number, sy: number, sz: number): void {
  if (sy <= 0.01) return;
  add(parts, key, new BoxGeometry(sx, sy, sz).rotateY(Math.atan2(-tz, tx)).translate(c.x, c.y, c.z));
}

/** A box standing on the run at arc length s, `u` across, from height y0 up to y1. */
function post(parts: BridgeParts, key: BridgeMat, run: BridgeRun, s: number, u: number, y0: number, y1: number, along: number, wide: number): void {
  const p = runAt(run, s);
  const c = across(run, s, u, (y0 + y1) / 2);
  box(parts, key, c, p.tx, p.tz, along, y1 - y0, wide);
}

/** Railings on both sides of the deck. */
function railings(parts: BridgeParts, run: BridgeRun, s0: number, s1: number, key: BridgeMat = 'steel'): void {
  const half = run.width / 2;
  for (const side of [-1, 1]) {
    const u0 = side * (half - 0.04);
    const u1 = side * (half - 0.16);
    alongDeck(parts, key, run, s0, s1, [[u0, 1.02], [u1, 1.02], [u1, 1.14], [u0, 1.14]]);
    alongDeck(parts, key, run, s0, s1, [[u0, 0.56], [u1, 0.56], [u1, 0.64], [u0, 0.64]]);
    for (let s = s0 + 1; s < s1; s += 2.5) {
      const p = runAt(run, s);
      post(parts, key, run, s, side * (half - 0.1), p.y + 0.12, p.y + 1.1, 0.1, 0.1);
    }
  }
}

/** Lowest point to found a pier at (below the river bed or the ground). */
const footAt = (p: RunPoint) => Math.min(p.g, WATER_LEVEL) - 2;

/** Concrete caisson where a pier stands in the water. */
function caisson(parts: BridgeParts, key: BridgeMat, run: BridgeRun, s: number, along: number, wide: number): void {
  const p = runAt(run, s);
  if (p.g > WATER_LEVEL + 0.2) return;
  post(parts, key, run, s, 0, footAt(p), WATER_LEVEL + 1.2, along, wide);
}

/** Abutments where the bridge meets the bank. */
function abutments(parts: BridgeParts, key: BridgeMat, run: BridgeRun, s0: number, s1: number): void {
  for (const s of [s0 + 1.2, s1 - 1.2]) {
    const p = runAt(run, s);
    post(parts, key, run, s, 0, p.g - 1, p.y - DECK_UNDER, 2.6, run.width + 1.2);
  }
}

/** Hammerhead concrete piers every ~30 m between s0 and s1. */
function beamPiers(parts: BridgeParts, run: BridgeRun, s0: number, s1: number, spacing = 30): void {
  const half = run.width / 2;
  const n = Math.max(1, Math.round((s1 - s0) / spacing));
  for (let k = 1; k < n; k++) {
    const s = s0 + ((s1 - s0) * k) / n;
    const p = runAt(run, s);
    const top = p.y - DECK_UNDER - 1.2;
    post(parts, 'concrete', run, s, 0, footAt(p), top - 1.1, 2.0, Math.max(2.4, half * 0.9));
    post(parts, 'concrete', run, s, 0, top - 1.2, top + 0.05, 2.6, run.width * 0.92);
    caisson(parts, 'concrete', run, s, 3.6, Math.max(3.6, half * 1.2));
  }
}

// ------------------------------------------------------------------ the bridge models

/** Concrete box girder on hammerhead piers. */
function beam(parts: BridgeParts, run: BridgeRun, s0: number, s1: number): void {
  const half = run.width / 2;
  alongDeck(parts, 'concrete', run, s0, s1, [[-half * 0.96, -DECK_UNDER + 0.05], [half * 0.96, -DECK_UNDER + 0.05], [half * 0.62, -DECK_UNDER - 1.25], [-half * 0.62, -DECK_UNDER - 1.25]]);
  beamPiers(parts, run, s0, s1);
  abutments(parts, 'concrete', run, s0, s1);
  railings(parts, run, s0, s1);
}

/** Stone arches on piers with cutwaters, a string course and parapets. */
function stoneArch(parts: BridgeParts, run: BridgeRun, s0: number, s1: number): void {
  const half = run.width / 2;
  const A = runAt(run, s0);
  const B = runAt(run, s1);
  let tx = B.x - A.x;
  let tz = B.z - A.z;
  const L = Math.hypot(tx, tz);
  if (L < 4) return beam(parts, run, s0, s1);
  tx /= L;
  tz /= L;
  const k = s1 - s0;
  const deckAt = (x: number) => runAt(run, s0 + (x / L) * k).y;
  let bottom = Infinity;
  for (let x = 0; x <= L; x += 2) bottom = Math.min(bottom, runAt(run, s0 + (x / L) * k).g - 2);
  const n = Math.max(1, Math.round(L / 20));
  const bay = L / n;
  const pw = clamp(bay * 0.17, 1.8, 4.5);
  const shape = new Shape();
  shape.moveTo(0, bottom);
  shape.lineTo(L, bottom);
  for (let x = L; x >= 0; x -= Math.min(3, L)) shape.lineTo(x, deckAt(x) - 0.12);
  shape.lineTo(0, deckAt(0) - 0.12);
  const springs: number[] = [];
  for (let i = 0; i < n; i++) {
    const x0 = i * bay + (i === 0 ? 1.2 : pw / 2);
    const x1 = (i + 1) * bay - (i === n - 1 ? 1.2 : pw / 2);
    const c = (x1 - x0) / 2;
    const cx = (x0 + x1) / 2;
    const crown = deckAt(cx) - 1.4;
    // Semicircular where there is height for it, otherwise a flatter segmental arch.
    let rise = Math.min(c, crown - (WATER_LEVEL + 0.4));
    rise = Math.max(0.8, rise);
    const R = (c * c + rise * rise) / (2 * rise);
    const cy = crown - R;
    const sy = crown - rise;
    const alpha = Math.atan2(sy - cy, c);
    springs.push(sy);
    const hb = bottom + 0.5;
    const hole = new Shape();
    hole.moveTo(x0, hb);
    hole.lineTo(x0, sy);
    hole.absarc(cx, cy, R, Math.PI - alpha, alpha, true);
    hole.lineTo(x1, hb);
    hole.lineTo(x0, hb);
    shape.holes.push(hole);
  }
  const depth = run.width + 0.5;
  const geo = new ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 16 });
  geo.translate(0, 0, -depth / 2);
  const basis = new Matrix4().makeBasis(new Vector3(tx, 0, tz), UP, new Vector3(-tz, 0, tx));
  basis.setPosition(A.x, 0, A.z);
  geo.applyMatrix4(basis);
  add(parts, 'stone', geo);
  // Cutwaters (pointed both ways) at the piers, up to the springing.
  for (let i = 1; i < n; i++) {
    const x = i * bay;
    const top = Math.min(springs[i - 1], springs[i]) - 0.3;
    const sq = pw * 0.72;
    for (const side of [-1, 1]) {
      const cx = A.x + tx * x - tz * side * (depth / 2);
      const cz = A.z + tz * x + tx * side * (depth / 2);
      add(parts, 'stone', new BoxGeometry(sq, top - bottom, sq).rotateY(Math.atan2(-tz, tx) + Math.PI / 4).translate(cx, (top + bottom) / 2, cz));
    }
  }
  // String course under the parapets, and the parapets.
  for (const side of [-1, 1]) {
    const o = side * (half + 0.25);
    alongDeck(parts, 'granite', run, s0, s1, [[o - side * 0.05, -1.35], [o + side * 0.3, -1.35], [o + side * 0.3, -1.05], [o - side * 0.05, -1.05]]);
    const p0 = side * (half - 0.1);
    const p1 = side * (half + 0.3);
    alongDeck(parts, 'stone', run, s0, s1, [[p0, -0.2], [p1, -0.2], [p1, 0.95], [p0, 0.95]]);
    alongDeck(parts, 'granite', run, s0, s1, [[p0 - side * 0.06, 0.95], [p1 + side * 0.06, 0.95], [p1 + side * 0.06, 1.12], [p0 - side * 0.06, 1.12]]);
  }
}

/** Through arch of two steel truss ribs with hangers, granite pylons at the ends. */
function steelArch(parts: BridgeParts, run: BridgeRun, s0: number, s1: number): void {
  const half = run.width / 2;
  const sp0 = s0 + 3;
  const sp1 = s1 - 3;
  const span = sp1 - sp0;
  const y0 = runAt(run, sp0).y;
  const y1 = runAt(run, sp1).y;
  const base = (s: number) => y0 + ((y1 - y0) * (s - sp0)) / span;
  const rise = clamp(span * 0.2, 14, 60);
  const bell = (s: number) => {
    const f = (s - sp0) / span;
    return 4 * f * (1 - f);
  };
  const lower = (s: number) => base(s) - 4 + (rise + 4) * bell(s);
  const upper = (s: number) => lower(s) + 2.6 + span * 0.07 * (1 - bell(s));
  const ribU = half + 1.1;
  const N = Math.max(12, Math.round(span / 8));
  for (const side of [-1, 1]) {
    const u = side * ribU;
    const lo: Vector3[] = [];
    const hi: Vector3[] = [];
    for (let j = 0; j <= N; j++) {
      const s = sp0 + (span * j) / N;
      lo.push(across(run, s, u, lower(s)));
      hi.push(across(run, s, u, upper(s)));
    }
    tube(parts, 'steel', lo, 0.75, 4, true);
    tube(parts, 'steel', hi.slice(1, -1), 0.55, 4, true);
    for (let j = 1; j < N; j++) {
      tube(parts, 'steel', [lo[j], hi[j]], 0.22, 4);
      if (j < N - 1) tube(parts, 'steel', j % 2 ? [lo[j], hi[j + 1]] : [hi[j], lo[j + 1]], 0.18, 4);
      const s = sp0 + (span * j) / N;
      const d = runAt(run, s).y;
      // Hangers down to the deck where the arch is above it; posts up to it near the ends.
      if (lower(s) > d + 1.2) tube(parts, 'cable', [lo[j], across(run, s, u, d - 0.3)], 0.09, 4);
      else if (lower(s) < d - DECK_UNDER - 0.3) tube(parts, 'steel', [lo[j], across(run, s, u, d - DECK_UNDER)], 0.25, 4);
      // Cross bracing over the road where it is high enough.
      if (j % 2 === 0 && upper(s) > d + 7.5) tube(parts, 'steel', [across(run, s, -ribU, upper(s) - 0.4), across(run, s, ribU, upper(s) - 0.4)], 0.28, 4);
    }
  }
  // Steel deck girders.
  alongDeck(parts, 'truss', run, s0, s1, [[-half - 0.6, -DECK_UNDER + 0.1], [half + 0.6, -DECK_UNDER + 0.1], [half + 0.6, -DECK_UNDER - 1.1], [-half - 0.6, -DECK_UNDER - 1.1]]);
  // Springing blocks and the granite pylons at both ends.
  for (const s of [sp0, sp1]) {
    const p = runAt(run, s);
    post(parts, 'concrete', run, s, 0, footAt(p), base(s) - 3.5, 5, run.width + 3.5);
  }
  const pylonTop = Math.max(y0, y1) + rise * 0.62;
  for (const s of [Math.max(0, s0 - 1.5), Math.min(run.length, s1 + 1.5)]) {
    const p = runAt(run, s);
    for (const side of [-1, 1]) {
      const u = side * (half + 3.6);
      post(parts, 'granite', run, s, u, Math.min(p.g, WATER_LEVEL) - 1, pylonTop, 7, 5);
      post(parts, 'granite', run, s, u, pylonTop, pylonTop + 3, 5.6, 3.8);
      post(parts, 'granite', run, s, u, pylonTop + 3, pylonTop + 3.6, 6.4, 4.6);
    }
  }
  railings(parts, run, s0, s1);
}

/** Main cable of a suspension bridge at u: through anchor → tower → tower → anchor (heights given). */
function cablePath(run: BridgeRun, u: number, stations: { s: number; y: number }[], sags: number[], step = 3): Vector3[] {
  const pts: Vector3[] = [];
  for (let i = 0; i < stations.length - 1; i++) {
    const a = stations[i];
    const b = stations[i + 1];
    const n = Math.max(2, Math.ceil((b.s - a.s) / step));
    for (let k = i === 0 ? 0 : 1; k <= n; k++) {
      const f = k / n;
      pts.push(across(run, a.s + (b.s - a.s) * f, u, a.y + (b.y - a.y) * f - sags[i] * 4 * f * (1 - f)));
    }
  }
  return pts;
}

/** Height of a cable path at arc length s (piecewise as in cablePath). */
function cableY(stations: { s: number; y: number }[], sags: number[], s: number): number {
  for (let i = 0; i < stations.length - 1; i++) {
    const a = stations[i];
    const b = stations[i + 1];
    if (s >= a.s && s <= b.s) {
      const f = (s - a.s) / Math.max(1e-6, b.s - a.s);
      return a.y + (b.y - a.y) * f - sags[i] * 4 * f * (1 - f);
    }
  }
  return -Infinity;
}

/** Stone towers with gothic arches, main cables, suspenders and diagonal stays. */
function brooklyn(parts: BridgeParts, run: BridgeRun, s0: number, s1: number): void {
  const half = run.width / 2;
  const L = s1 - s0;
  const sideSpan = clamp(L * 0.22, 12, 90);
  const towers = [s0 + sideSpan, s1 - sideSpan];
  const main = towers[1] - towers[0];
  const top = Math.max(runAt(run, towers[0]).y, runAt(run, towers[1]).y) + clamp(main * 0.22, 20, 70);
  const towerHalf = half + 3.4;
  const depth = clamp(main * 0.05, 6, 12);
  // One gothic opening the road runs through, or two either side of the median.
  const m = run.median >= 1.2 ? run.median / 2 : 0;
  const openings: [number, number][] = m > 0 ? [[-half - 0.4, -m], [m, half + 0.4]] : [[-half - 0.4, half + 0.4]];
  for (const ts of towers) {
    const p = runAt(run, ts);
    const bed = footAt(p);
    const shape = new Shape();
    shape.moveTo(-towerHalf, bed);
    shape.lineTo(towerHalf, bed);
    shape.lineTo(towerHalf, top);
    shape.lineTo(-towerHalf, top);
    shape.lineTo(-towerHalf, bed);
    for (const [a, b] of openings) {
      const w = b - a;
      const spring = p.y + 6 + w * 0.12;
      const apex = spring + w * 0.7;
      const hole = new Shape();
      hole.moveTo(a, p.y - DECK_UNDER - 0.8);
      hole.lineTo(a, spring);
      hole.quadraticCurveTo(a, spring + (apex - spring) * 0.85, (a + b) / 2, apex);
      hole.quadraticCurveTo(b, spring + (apex - spring) * 0.85, b, spring);
      hole.lineTo(b, p.y - DECK_UNDER - 0.8);
      hole.lineTo(a, p.y - DECK_UNDER - 0.8);
      shape.holes.push(hole);
    }
    const geo = new ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 10 });
    geo.translate(0, 0, -depth / 2);
    const basis = new Matrix4().makeBasis(new Vector3(p.tz, 0, -p.tx), UP, new Vector3(p.tx, 0, p.tz));
    basis.setPosition(p.x, 0, p.z);
    geo.applyMatrix4(basis);
    add(parts, 'stone', geo);
    // Cornice and saddle housings on top, a plinth at the water.
    post(parts, 'granite', run, ts, 0, top - 0.2, top + 1.4, depth + 1.2, towerHalf * 2 + 1.2);
    for (const side of [-1, 1]) post(parts, 'granite', run, ts, side * (half + 1.4), top + 1.4, top + 2.6, depth * 0.6, 2.2);
    post(parts, 'granite', run, ts, 0, bed, Math.max(WATER_LEVEL + 1.5, Math.min(p.g, WATER_LEVEL) + 1.5), depth + 2, towerHalf * 2 + 2);
  }
  // Main cables from the anchorages over the towers.
  const a0 = Math.max(0, s0 - 10);
  const a1 = Math.min(run.length, s1 + 10);
  const stations = [
    { s: a0, y: runAt(run, a0).y + 0.6 },
    { s: towers[0], y: top + 1.6 },
    { s: towers[1], y: top + 1.6 },
    { s: a1, y: runAt(run, a1).y + 0.6 },
  ];
  const lowest = runAt(run, (towers[0] + towers[1]) / 2).y + 2;
  const sags = [sideSpan * 0.06, top + 1.6 - lowest, sideSpan * 0.06];
  const cableU = half + 1.5;
  for (const side of [-1, 1]) {
    const u = side * cableU;
    tube(parts, 'cable', cablePath(run, u, stations, sags), 0.32, 6);
    // Suspenders.
    for (let s = a0 + 3; s < a1 - 2; s += 3.5) {
      if (Math.abs(s - towers[0]) < depth / 2 + 1 || Math.abs(s - towers[1]) < depth / 2 + 1) continue;
      const cy = cableY(stations, sags, s);
      const d = runAt(run, s).y;
      if (cy - d > 1.4) tube(parts, 'cable', [across(run, s, u, cy), across(run, s, u, d + 1.0)], 0.05, 4);
    }
    // Diagonal stays fanning out from the tower tops.
    for (const ts of towers) {
      const K = Math.min(10, Math.floor((main * 0.34) / 5));
      for (let k = 1; k <= K; k++) {
        for (const dir of [-1, 1]) {
          const s = ts + dir * (depth / 2 + k * 5);
          if (s < s0 || s > s1) continue;
          tube(parts, 'cable', [across(run, ts + dir * (depth / 2), u, top - 1), across(run, s, u, runAt(run, s).y + 1.0)], 0.06, 4);
        }
      }
    }
  }
  // Stone anchorages under the deck on the banks.
  for (const s of [a0 + 4, a1 - 4]) {
    if (s > s0 + 2 && s < s1 - 2) continue;
    const p = runAt(run, s);
    post(parts, 'stone', run, s, 0, p.g - 1, p.y - 0.25, 9, towerHalf * 2);
  }
  // Stiffening trusses along both sides of the deck (they are its railings too).
  for (const side of [-1, 1]) {
    const o = side * (half + 0.05);
    const w = side * (half + 0.4);
    alongDeck(parts, 'truss', run, s0, s1, [[o, -2.1], [w, -2.1], [w, -1.7], [o, -1.7]]);
    alongDeck(parts, 'truss', run, s0, s1, [[o, 0.95], [w, 0.95], [w, 1.25], [o, 1.25]]);
    for (let s = s0 + 1.5, j = 0; s < s1 - 1.5; s += 3, j++) {
      const ps = runAt(run, s);
      const pn = runAt(run, s + 3);
      const u = side * (half + 0.22);
      tube(parts, 'truss', [across(run, s, u, ps.y - 1.8), across(run, s, u, ps.y + 1.0)], 0.07, 4);
      if (s + 3 < s1 - 1.5) tube(parts, 'truss', j % 2 ? [across(run, s, u, ps.y - 1.8), across(run, s + 3, u, pn.y + 1.0)] : [across(run, s, u, ps.y + 1.0), across(run, s + 3, u, pn.y - 1.8)], 0.05, 4);
    }
  }
  alongDeck(parts, 'truss', run, s0, s1, [[-half, -DECK_UNDER + 0.1], [half, -DECK_UNDER + 0.1], [half * 0.9, -2.1], [-half * 0.9, -2.1]]);
}

/** Slender steel portal towers, main cables to anchorages and zig-zag inclined hangers. */
function bosphorus(parts: BridgeParts, run: BridgeRun, s0: number, s1: number): void {
  const half = run.width / 2;
  const L = s1 - s0;
  const inset = clamp(L * 0.06, 6, 30);
  const towers = [s0 + inset, s1 - inset];
  const main = towers[1] - towers[0];
  const deckTop = Math.max(runAt(run, towers[0]).y, runAt(run, towers[1]).y);
  const top = deckTop + clamp(main * 0.17, 24, 80);
  const legU = half + 1.7;
  for (const ts of towers) {
    const p = runAt(run, ts);
    const bed = footAt(p);
    for (const side of [-1, 1]) {
      // Each leg in two parts, a little slimmer above the deck.
      post(parts, 'white', run, ts, side * legU, WATER_LEVEL + 1.2, p.y + 2, 2.6, 2);
      post(parts, 'white', run, ts, side * legU, p.y + 2, top, 2.2, 1.6);
    }
    for (const [y, h] of [
      [p.y - 2.6, 1.8],
      [p.y + (top - p.y) * 0.55, 1.6],
      [top - 1.2, 2.4],
    ] as const) {
      post(parts, 'white', run, ts, 0, y - h / 2, y + h / 2, 2.0, legU * 2 + 1.6);
    }
    post(parts, 'concrete', run, ts, 0, bed, WATER_LEVEL + 1.2, 6, legU * 2 + 5);
  }
  // Main cables: anchored on land behind the towers, no hangers in the side spans.
  const a0 = Math.max(0, s0 - 25);
  const a1 = Math.min(run.length, s1 + 25);
  const stations = [
    { s: a0, y: runAt(run, a0).y + 0.5 },
    { s: towers[0], y: top + 0.3 },
    { s: towers[1], y: top + 0.3 },
    { s: a1, y: runAt(run, a1).y + 0.5 },
  ];
  const lowest = runAt(run, (towers[0] + towers[1]) / 2).y + 1.8;
  const sags = [inset * 0.03, top + 0.3 - lowest, inset * 0.03];
  for (const side of [-1, 1]) {
    const u = side * legU;
    tube(parts, 'cable', cablePath(run, u, stations, sags), 0.36, 6);
    // Inclined hangers, alternating, in a zig-zag.
    let j = 0;
    for (let s = towers[0] + 4; s < towers[1] - 4; s += 5, j++) {
      const cy = cableY(stations, sags, s);
      const sd = s + (j % 2 ? 2.4 : -2.4);
      const d = runAt(run, sd).y;
      if (cy - d > 1.2) tube(parts, 'cable', [across(run, s, u, cy), across(run, sd, side * (half + 0.9), d - 0.2)], 0.06, 4);
    }
  }
  // Anchorage blocks on land.
  for (const s of [a0 + 5, a1 - 5]) {
    if (s > s0 + 2 && s < s1 - 2) continue;
    const p = runAt(run, s);
    post(parts, 'concrete', run, s, 0, p.g - 1, p.y - 0.3, 10, legU * 2 + 4);
  }
  // Aerodynamic box deck with wind noses.
  alongDeck(parts, 'white', run, s0, s1, [[-half - 1.1, -0.15], [half + 1.1, -0.15], [half + 0.3, -2.3], [-half - 0.3, -2.3]]);
  // Approach spans to the banks stand on piers.
  beamPiers(parts, run, s0, towers[0], 24);
  beamPiers(parts, run, towers[1], s1, 24);
  abutments(parts, 'concrete', run, s0, s1);
  railings(parts, run, s0, s1);
}

/** Inverted-Y pylons with fans of stay cables to both deck edges. */
function cableStayed(parts: BridgeParts, run: BridgeRun, s0: number, s1: number): void {
  const half = run.width / 2;
  const L = s1 - s0;
  const two = L >= 160;
  const pylons = two ? [s0 + L * 0.25, s1 - L * 0.25] : [(s0 + s1) / 2];
  const reach = two ? (pylons[1] - pylons[0]) / 2 : L / 2 - 4;
  const Hp = clamp(reach * 0.5, 22, 90);
  const legU = half + 2.2;
  for (const ps of pylons) {
    const p = runAt(run, ps);
    const y = p.y;
    const merge = y + Hp * 0.55;
    for (const side of [-1, 1]) {
      tube(parts, 'white', [across(run, ps, side * legU, WATER_LEVEL + 1), across(run, ps, side * legU, y + 1.5), across(run, ps, side * 0.7, merge)], 0.9, 4);
    }
    post(parts, 'white', run, ps, 0, merge - 1, y + Hp, 2.4, 2.2);
    post(parts, 'white', run, ps, 0, y + Hp, y + Hp + 1.5, 1.6, 1.4);
    post(parts, 'white', run, ps, 0, y - 3.2, y - 1.6, 2.2, legU * 2 + 1.8);
    post(parts, 'concrete', run, ps, 0, footAt(p), WATER_LEVEL + 1.2, 7, legU * 2 + 5);
    // Stays: the longest from the highest anchor on the pylon (a semi-fan).
    const n = clamp(Math.round(reach / 9), 4, 16);
    for (const dir of [-1, 1]) {
      for (let k = 1; k <= n; k++) {
        const sd = ps + dir * (6 + ((reach - 6) * k) / n);
        if (sd < s0 + 1 || sd > s1 - 1) continue;
        const hy = y + Hp * (0.6 + (0.36 * k) / n);
        const d = runAt(run, sd).y;
        for (const side of [-1, 1]) tube(parts, 'cable', [across(run, ps + dir * 0.9, side * 0.5, hy), across(run, sd, side * (half + 0.3), d + 0.4)], 0.08, 4);
      }
    }
  }
  alongDeck(parts, 'concrete', run, s0, s1, [[-half - 0.5, -0.1], [half + 0.5, -0.1], [half + 0.1, -2.0], [-half - 0.1, -2.0]]);
  // Back spans rest on auxiliary piers.
  if (two) {
    beamPiers(parts, run, s0, pylons[0], 28);
    beamPiers(parts, run, pylons[1], s1, 28);
  }
  abutments(parts, 'concrete', run, s0, s1);
  railings(parts, run, s0, s1);
}

/** The structure of a whole run: its model over the water, plain piers wherever else it stands raised. */
export function buildBridge(run: BridgeRun): BridgeParts {
  const parts: BridgeParts = new Map();
  for (const sp of bridgeSpans(run)) {
    const L = sp.to - sp.from;
    if (L < 4) continue;
    const style: BridgeStyle = sp.wet && L >= 8 ? run.style : 'beam';
    switch (style) {
      case 'stone_arch':
        stoneArch(parts, run, sp.from, sp.to);
        break;
      case 'steel_arch':
        steelArch(parts, run, sp.from, sp.to);
        break;
      case 'brooklyn':
        brooklyn(parts, run, sp.from, sp.to);
        break;
      case 'bosphorus':
        bosphorus(parts, run, sp.from, sp.to);
        break;
      case 'cable_stayed':
        cableStayed(parts, run, sp.from, sp.to);
        break;
      default:
        beam(parts, run, sp.from, sp.to);
    }
  }
  return parts;
}
