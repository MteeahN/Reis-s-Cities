import { WORLD_SIZE } from '../../core/config';
import { clamp, lerp, smoothstep } from '../../../utils/math';
import { getMap, type CoverKind, type MapDef, type MapKind } from '../../data/maps';
import { SimplexNoise } from './noise';
import { mulberry32 } from './rng';

interface Lake {
  x: number;
  z: number;
  r: number;
}

/**
 * Continuous, deterministic height function for the whole landscape
 * (playable map AND the scenery beyond it). Pure — safe to run in a worker.
 *
 * The ready-made map decides the layout (see data/maps.ts): the river valley
 * (the classic map) has gentle plains in the centre, rolling hills toward the
 * map edges, a meandering river crossing west→east, one lake and mountains
 * outside the playable square; others drop the river, add lakes, a sea coast
 * or bay along the east or west side, a delta, or more hills.
 */
export class TerrainShape {
  readonly seed: number;
  readonly map: MapDef;
  readonly cover: CoverKind;
  private readonly n1: SimplexNoise;
  private readonly n2: SimplexNoise;
  private readonly riverOffset: number;
  private readonly riverPhase1: number;
  private readonly riverPhase2: number;
  readonly lakeX: number;
  readonly lakeZ: number;
  readonly lakeRadius: number;
  private readonly lakes: Lake[] = [];
  /** Sea side: 1 east, -1 west. */
  private readonly seaSide: number;
  private readonly coastPhase: number;
  private readonly bayZ: number;
  /** Which way the delta's second arm turns (towards the map centre). */
  private readonly armSign: number;

  static readonly RIVER_HALF_WIDTH = 16;

  constructor(seed: number, map: MapKind = 'river', cover: CoverKind = 'natural') {
    this.seed = seed >>> 0;
    this.map = getMap(map);
    this.cover = cover;
    this.n1 = new SimplexNoise(this.seed);
    this.n2 = new SimplexNoise((this.seed ^ 0x9e3779b9) >>> 0);
    const rand = mulberry32(this.seed ^ 0x51ed270b);
    const side = rand() < 0.5 ? -1 : 1;
    this.riverOffset = side * (260 + rand() * 90);
    this.riverPhase1 = rand() * Math.PI * 2;
    this.riverPhase2 = rand() * Math.PI * 2;

    const half = WORLD_SIZE / 2;
    this.lakeX = half + (rand() < 0.5 ? -1 : 1) * (330 + rand() * 170);
    const rz = this.riverZ(this.lakeX);
    // Place the lake on the opposite side of the river from its offset so it never overlaps.
    this.lakeZ = clamp(rz - side * (380 + rand() * 120), 280, WORLD_SIZE - 280);
    this.lakeRadius = 90 + rand() * 40;

    // Map features beyond the classic layout (their own random stream, so the classic map stays as it was).
    const r2 = mulberry32(this.seed ^ 0x7a3c19e5);
    this.seaSide = r2() < 0.5 ? 1 : -1;
    this.coastPhase = r2() * Math.PI * 2;
    this.armSign = -side;
    // The bay opens on the other side of the centre from the river, so the two don't merge into one wide estuary.
    this.bayZ = clamp(half - side * (300 + r2() * 200), 420, WORLD_SIZE - 420);
    if (this.map.lakes > 0) this.lakes.push({ x: this.lakeX, z: this.lakeZ, r: this.lakeRadius });
    for (let k = 1, tries = 0; k < this.map.lakes && tries < 60; tries++) {
      const a = r2() * Math.PI * 2;
      const d = 320 + r2() * 480;
      const lake = { x: half + Math.cos(a) * d, z: half + Math.sin(a) * d, r: 60 + r2() * 60 };
      if (this.hasRiver() && this.riverDistance(lake.x, lake.z) < lake.r * 2.2 + 60) continue;
      if (this.lakes.some((o) => Math.hypot(o.x - lake.x, o.z - lake.z) < (o.r + lake.r) * 2.2)) continue;
      this.lakes.push(lake);
      k++;
    }
  }

  private hasRiver(): boolean {
    return this.map.river !== 'none';
  }

  /** River centreline (z as a function of x). */
  riverZ(x: number): number {
    return (
      WORLD_SIZE / 2 +
      this.riverOffset +
      175 * Math.sin(x * 0.0023 + this.riverPhase1) +
      60 * Math.sin(x * 0.0071 + this.riverPhase2)
    );
  }

  private riverSlope(x: number): number {
    return 175 * 0.0023 * Math.cos(x * 0.0023 + this.riverPhase1) + 60 * 0.0071 * Math.cos(x * 0.0071 + this.riverPhase2);
  }

  /** How far the delta's second arm has turned away from the river (m) at x. */
  private armSplit(x: number): number {
    if (this.map.river !== 'delta') return 0;
    const t = this.seaSide > 0 ? smoothstep(WORLD_SIZE * 0.3, WORLD_SIZE * 0.95, x) : smoothstep(WORLD_SIZE * 0.7, WORLD_SIZE * 0.05, x);
    return t * 340;
  }

  /** Approximate perpendicular distance (m) to the river (either arm of a delta); far away when there is none. */
  riverDistance(x: number, z: number): number {
    if (!this.hasRiver()) return 1e6;
    const s = this.riverSlope(x);
    const k = Math.sqrt(1 + s * s);
    const d = Math.abs(z - this.riverZ(x)) / k;
    const split = this.armSplit(x);
    if (split < 1) return d;
    return Math.min(d, Math.abs(z - this.riverZ(x) - this.armSign * split) / k);
  }

  /** Signed distance (m) from the sea's shore, positive inland; far inland when there is no sea. */
  seaDistance(x: number, z: number): number {
    if (this.map.sea === 'none') return 1e6;
    let coast = 230 + 60 * Math.sin(z * 0.004 + this.coastPhase) + 25 * Math.sin(z * 0.013 + this.coastPhase * 2);
    if (this.map.sea === 'bay') coast += 400 * Math.exp(-(((z - this.bayZ) / 300) ** 2));
    return this.seaSide > 0 ? WORLD_SIZE - coast - x : x - coast;
  }

  /** Forest density in [0, 1] — shared by vegetation scattering and terrain tint. */
  forestDensity(x: number, z: number): number {
    const f = this.n2.fbm(x * 0.0034 + 50, z * 0.0034 - 30, 4);
    const base = smoothstep(0.02, 0.42, f);
    if (this.cover === 'natural') return base;
    if (this.cover === 'forest') return Math.min(1, base * 1.4 + 0.45);
    // Cleared field: no woods inside the map.
    const half = WORLD_SIZE / 2;
    const edge = Math.max(Math.abs(x - half), Math.abs(z - half)) / half;
    return base * smoothstep(0.98, 1.06, edge);
  }

  /** Moisture-like noise used for grass colour variation. */
  moisture(x: number, z: number): number {
    return this.n1.fbm(x * 0.0021 - 300, z * 0.0021 + 170, 3);
  }

  height(x: number, z: number): number {
    const n1 = this.n1;
    const n2 = this.n2;
    const m = this.map;
    const half = WORLD_SIZE / 2;
    const edge = Math.max(Math.abs(x - half), Math.abs(z - half)) / half; // 0 centre, 1 map edge

    const macro = n1.fbm(x * 0.0011, z * 0.0011, 4);
    const detail = n1.fbm(x * 0.008 + 100, z * 0.008, 3);
    // Hills and mountains gather in their own areas (toward the edges and where the land rises);
    // the rest stays gently rolling.
    const hillMask = clamp(0.05 + smoothstep(0.5, 1.08, edge) * 1.05 + smoothstep(0.12, 0.5, macro) * 1.1, 0, 1.7);
    const hills = n2.ridged(x * 0.0028, z * 0.0028, 5);

    let h = 10 + macro * 5 + hills * hills * 72 * hillMask * m.hills + detail * 0.9;

    // Mountains beyond the playable square.
    const outside = Math.max(0, edge - 1) * half;
    if (outside > 0) {
      const mt = n2.ridged(x * 0.00085 + 7, z * 0.00085 - 3, 5);
      h += smoothstep(0, 3200, outside) * (mt * 560 + 70);
    }

    // Gentle, buildable plains around the city centre.
    const centre = 1 - smoothstep(0.14 * m.plains, 0.5 * m.plains, edge);
    h = lerp(h, 10 + macro * 3 + detail * 0.5, centre * 0.85);

    // Lake basins.
    for (const lake of this.lakes) {
      const ldx = x - lake.x;
      const ldz = z - lake.z;
      const ld = Math.sqrt(ldx * ldx + ldz * ldz);
      if (ld >= lake.r * 3) continue;
      const a = Math.atan2(ldz, ldx);
      const r = lake.r * (1 + 0.28 * n1.noise2(Math.cos(a) * 1.4 + 11, Math.sin(a) * 1.4 - 4));
      h = lerp(Math.min(h, 6.5 + detail), h, smoothstep(r, r * 2.6, ld));
      h = lerp(-5 + detail * 0.4, h, smoothstep(r * 0.55, r * 1.2, ld));
    }

    // River valley and channel (a narrow stream on the highlands).
    if (this.hasRiver()) {
      const d = this.riverDistance(x, z);
      const narrow = m.river === 'narrow';
      const valley = 360;
      if (d < valley) {
        h = lerp(Math.min(h, 5.5 + detail), h, smoothstep(30, valley - 20, d));
        const hw = narrow ? 9 : TerrainShape.RIVER_HALF_WIDTH;
        h = lerp(-4.5 + detail * 0.3, h, smoothstep(hw, hw + (narrow ? 26 : 46), d));
      }
    }

    // Sea: a low coastal strip, then the shore and deep water (beyond the map too).
    if (m.sea !== 'none') {
      const ds = this.seaDistance(x, z);
      if (ds < 320) {
        h = lerp(Math.min(h, 3.5 + detail * 0.6), h, smoothstep(0, 300, ds));
        h = lerp(-7 + detail * 0.4, h, smoothstep(-30, 50, ds));
      }
    }

    return h;
  }
}
