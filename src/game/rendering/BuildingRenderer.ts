import { BoxGeometry, Color, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, MeshStandardMaterial, Quaternion, Vector3, type BufferGeometry, type Material } from 'three';
import { CELL_SIZE } from '../core/config';
import { getBuilding, type BuildingDef, type BuildingPart } from '../data/buildings';
import { buildingGeometry, buildingMaterials, variantCount } from '../entities/building/BuildingModels';
import type { BuildingChange, BuildingRegistry, PlacedBuilding } from '../entities/building/BuildingRegistry';

/** InstancedMesh with dynamic add/remove (swap-remove keeps the buffer dense). */
class InstancePool {
  mesh: InstancedMesh;
  private readonly indexOf = new Map<number, number>();
  private readonly idAt: number[] = [];

  /** Per-instance share of lit windows at night (facade pools only). */
  private lit: InstancedBufferAttribute | null = null;

  constructor(
    private readonly geo: BufferGeometry,
    private readonly mat: Material,
    private readonly parent: Group,
    capacity = 8,
    withLit = false,
    private readonly castsShadow = true,
  ) {
    if (withLit) {
      this.lit = new InstancedBufferAttribute(new Float32Array(capacity), 1);
      geo.setAttribute('aLit', this.lit);
    }
    this.mesh = this.create(capacity);
  }

  private create(capacity: number): InstancedMesh {
    const m = new InstancedMesh(this.geo, this.mat, capacity);
    m.count = 0;
    m.visible = false;
    m.castShadow = this.castsShadow;
    m.receiveShadow = true;
    // Culled by the bounds of its instances (recomputed when they change), in the view and the shadow pass.
    m.frustumCulled = true;
    m.setColorAt(0, new Color(1, 1, 1)); // allocate the colour buffer
    this.parent.add(m);
    return m;
  }

  add(id: number, matrix: Matrix4, color: Color): void {
    if (this.idAt.length >= this.mesh.instanceMatrix.count) {
      const bigger = this.create(this.mesh.instanceMatrix.count * 2);
      const tmp = new Matrix4();
      const c = new Color();
      for (let i = 0; i < this.idAt.length; i++) {
        this.mesh.getMatrixAt(i, tmp);
        bigger.setMatrixAt(i, tmp);
        this.mesh.getColorAt(i, c);
        bigger.setColorAt(i, c);
      }
      bigger.visible = this.mesh.visible || this.idAt.length > 0;
      this.parent.remove(this.mesh);
      this.mesh.dispose();
      this.mesh = bigger;
      if (this.lit) {
        const grown = new InstancedBufferAttribute(new Float32Array(this.mesh.instanceMatrix.count), 1);
        grown.array.set(this.lit.array as Float32Array);
        this.lit = grown;
        this.geo.setAttribute('aLit', grown);
      }
    }
    const idx = this.idAt.length;
    this.idAt.push(id);
    this.indexOf.set(id, idx);
    this.mesh.setMatrixAt(idx, matrix);
    this.mesh.setColorAt(idx, color);
    if (this.lit) this.lit.setX(idx, 0);
    this.sync();
  }

  remove(id: number): void {
    const idx = this.indexOf.get(id);
    if (idx === undefined) return;
    const last = this.idAt.length - 1;
    if (idx !== last) {
      const tmp = new Matrix4();
      const c = new Color();
      this.mesh.getMatrixAt(last, tmp);
      this.mesh.setMatrixAt(idx, tmp);
      this.mesh.getColorAt(last, c);
      this.mesh.setColorAt(idx, c);
      if (this.lit) this.lit.setX(idx, this.lit.getX(last));
      const movedId = this.idAt[last];
      this.idAt[idx] = movedId;
      this.indexOf.set(movedId, idx);
    }
    this.idAt.pop();
    this.indexOf.delete(id);
    this.sync();
  }

  /** Moves an instance (construction: the building rising). */
  setMatrix(id: number, matrix: Matrix4): void {
    const idx = this.indexOf.get(id);
    if (idx === undefined) return;
    this.mesh.setMatrixAt(idx, matrix);
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.boundingSphere = null;
  }

  setColor(id: number, color: Color): void {
    const idx = this.indexOf.get(id);
    if (idx === undefined) return;
    this.mesh.setColorAt(idx, color);
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  setLit(id: number, v: number): void {
    const idx = this.indexOf.get(id);
    if (idx === undefined || !this.lit) return;
    if (this.lit.getX(idx) !== v) {
      this.lit.setX(idx, v);
      this.lit.needsUpdate = true;
    }
  }

  /** Detail pools are hidden by the LOD even when they hold instances. */
  hidden = false;

  private sync(): void {
    this.mesh.count = this.idAt.length;
    this.mesh.boundingSphere = null;
    this.mesh.visible = this.idAt.length > 0 && !this.hidden;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    if (this.lit) this.lit.needsUpdate = true;
  }

  setHidden(h: boolean): void {
    if (this.hidden === h) return;
    this.hidden = h;
    this.mesh.visible = this.idAt.length > 0 && !h;
  }
}

/** Gentle colour variations multiplied over template colours. */
const TINTS = [0xffffff, 0xfff1e0, 0xe8f0ff, 0xfff8d6, 0xf6e6e6, 0xe9f5e4].map((h) => new Color(h));
const WHITE = new Color(0xffffff);
const ABANDONED = new Color(0x77736c);
const BURNING = new Color(0xff6a2a);
/** A building going up: a touch paler (fresh render, no paint yet). */
const CONSTRUCTION = new Color(0xece6dc);

/** Builds go fast at first (foundations, frame), then slow (fitting out). */
const easeBuild = (p: number) => Math.min(1, Math.max(0, 1 - (1 - p) * (1 - p)));
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/**
 * Stages of a build (share of its progress): the lot is fenced and dug, a
 * concrete slab is poured, then the building rises inside a scaffold that
 * is struck again at the end.
 */
const SLAB_AT = 0.12;
const RISE_AT = 0.26;
const STRIKE_AT = 0.9;

/** Unit site (one 8×8 m cell, scaled to the lot): dug earth and a plywood hoarding with a gate at the front. */
const PLY = '#d2a867';
const POST = '#7d5f42';
const STRIPE = '#2a63b8';
const SITE_PARTS: BuildingPart[] = [
  { shape: 'box', size: [7.7, 0.16, 7.7], pos: [0, 0, 0], color: '#a56b45' },
  // Hoarding: back, sides and the front either side of the gate.
  { shape: 'box', size: [7.8, 1.7, 0.08], pos: [0, 0, -3.9], color: PLY },
  { shape: 'box', size: [0.08, 1.7, 7.8], pos: [-3.9, 0, 0], color: PLY },
  { shape: 'box', size: [0.08, 1.7, 7.8], pos: [3.9, 0, 0], color: PLY },
  { shape: 'box', size: [2.6, 1.7, 0.08], pos: [-2.6, 0, 3.9], color: PLY },
  { shape: 'box', size: [2.6, 1.7, 0.08], pos: [2.6, 0, 3.9], color: PLY },
  // A blue band along the top, and the posts.
  { shape: 'box', size: [7.84, 0.16, 0.1], pos: [0, 1.5, -3.9], color: STRIPE },
  { shape: 'box', size: [0.1, 0.16, 7.84], pos: [-3.9, 1.5, 0], color: STRIPE },
  { shape: 'box', size: [0.1, 0.16, 7.84], pos: [3.9, 1.5, 0], color: STRIPE },
  { shape: 'box', size: [2.62, 0.16, 0.1], pos: [-2.6, 1.5, 3.9], color: STRIPE },
  { shape: 'box', size: [2.62, 0.16, 0.1], pos: [2.6, 1.5, 3.9], color: STRIPE },
  ...[-3.9, -1.3, 1.3, 3.9].flatMap((x) => [
    { shape: 'box', size: [0.14, 1.9, 0.14], pos: [x, 0, -3.9], color: POST },
    { shape: 'box', size: [0.14, 1.9, 0.14], pos: [x, 0, 3.9], color: POST },
  ] as BuildingPart[]),
  ...[-1.3, 1.3].flatMap((z) => [
    { shape: 'box', size: [0.14, 1.9, 0.14], pos: [-3.9, 0, z], color: POST },
    { shape: 'box', size: [0.14, 1.9, 0.14], pos: [3.9, 0, z], color: POST },
  ] as BuildingPart[]),
];
const SITE_DEF = { id: '__construction_site', footprint: [0, 0], model: SITE_PARTS } as unknown as BuildingDef;

/** Site things at the front corner (not scaled): a site toilet, a cement mixer, a pallet of bricks, barrels. */
const YARD_DEF = {
  id: '__construction_yard',
  footprint: [0, 0],
  model: [
    { shape: 'box', size: [1.1, 2.2, 1.1], pos: [0, 0.16, 0], color: '#3d7fc4' },
    { shape: 'box', size: [1.2, 0.12, 1.2], pos: [0, 2.36, 0], color: '#2c5f96' },
    { shape: 'box', size: [0.5, 1.5, 0.04], pos: [0, 0.4, 0.57], color: '#2c5f96' },
    { shape: 'box', size: [1.4, 0.18, 1.1], pos: [-1.9, 0.16, 0.2], color: '#9a7a52' },
    { shape: 'box', size: [1.2, 0.7, 0.9], pos: [-1.9, 0.34, 0.2], color: '#b4563c' },
    { shape: 'cylinder', size: [0.9, 1, 0.9], pos: [-1.9, 0.16, -1.5], color: '#e0a321', rot: [0, 0, 70], segments: 10 },
    { shape: 'box', size: [0.25, 0.9, 0.25], pos: [-1.9, 0.16, -1.5], color: '#55585c' },
    { shape: 'cylinder', size: [0.6, 0.9, 0.6], pos: [0.1, 0.16, -1.4], color: '#c0392b', segments: 10 },
    { shape: 'cylinder', size: [0.6, 0.9, 0.6], pos: [0.8, 0.16, -1.2], color: '#2f6db5', segments: 10 },
  ] as BuildingPart[],
} as unknown as BuildingDef;

/** The slab poured on the dug lot (unit cell, scaled to the lot; its height grows as it is poured). */
const SLAB_DEF = { id: '__construction_slab', footprint: [0, 0], model: [{ shape: 'box', size: [6.8, 1, 6.8], pos: [0, 0, 0], color: '#b5b0a6' }] as BuildingPart[] } as unknown as BuildingDef;

/**
 * One 2 m lift of scaffold around the rising building (unit cell, scaled
 * to the lot; lifts are stacked as high as the works have got): steel
 * standards, a plank deck, a guard rail and orange safety netting on two faces.
 */
const STEEL = '#8d949b';
const NET = '#ef7a3a';
const PLANK = '#b07f4c';
const LIFT = 2;
const MAX_LIFTS = 24;
const SCAFFOLD_PARTS: BuildingPart[] = [
  ...[-3.3, -1.1, 1.1, 3.3].flatMap((x) =>
    [-3.3, 3.3].map((z) => ({ shape: 'cylinder', size: [0.1, LIFT, 0.1], pos: [x, 0, z], color: STEEL, segments: 4 }) as BuildingPart),
  ),
  ...[-1.1, 1.1].flatMap((z) => [-3.3, 3.3].map((x) => ({ shape: 'cylinder', size: [0.1, LIFT, 0.1], pos: [x, 0, z], color: STEEL, segments: 4 }) as BuildingPart)),
  { shape: 'box', size: [6.9, 0.08, 0.7], pos: [0, LIFT - 0.1, 3.0], color: PLANK },
  { shape: 'box', size: [6.9, 0.08, 0.7], pos: [0, LIFT - 0.1, -3.0], color: PLANK },
  { shape: 'box', size: [0.7, 0.08, 5.3], pos: [3.0, LIFT - 0.1, 0], color: PLANK },
  { shape: 'box', size: [0.7, 0.08, 5.3], pos: [-3.0, LIFT - 0.1, 0], color: PLANK },
  { shape: 'box', size: [6.7, 0.05, 0.05], pos: [0, 1.0, 3.33], color: STEEL },
  { shape: 'box', size: [6.7, 0.05, 0.05], pos: [0, 1.0, -3.33], color: STEEL },
  { shape: 'box', size: [0.05, 0.05, 6.7], pos: [3.33, 1.0, 0], color: STEEL },
  { shape: 'box', size: [0.05, 0.05, 6.7], pos: [-3.33, 1.0, 0], color: STEEL },
  // Netting: two bays on the front, one on a side.
  { shape: 'box', size: [2.15, LIFT - 0.1, 0.03], pos: [-2.2, 0, 3.38], color: NET },
  { shape: 'box', size: [2.15, LIFT - 0.1, 0.03], pos: [2.2, 0, 3.38], color: NET },
  { shape: 'box', size: [0.03, LIFT - 0.1, 2.15], pos: [3.38, 0, -2.2], color: NET },
];
const SCAFFOLD_DEF = { id: '__construction_scaffold', footprint: [0, 0], model: SCAFFOLD_PARTS } as unknown as BuildingDef;

/** A builder: boots, trousers, a hi-vis vest, a face and a yellow hard hat. */
const WORKER_DEF = {
  id: '__construction_worker',
  footprint: [0, 0],
  model: [
    { shape: 'box', size: [0.42, 0.8, 0.26], pos: [0, 0, 0], color: '#2f3e55' },
    { shape: 'box', size: [0.5, 0.62, 0.3], pos: [0, 0.8, 0], color: '#f08a24' },
    { shape: 'box', size: [0.52, 0.08, 0.32], pos: [0, 1.12, 0], color: '#f4e04d' },
    { shape: 'dome', size: [0.32, 0.18, 0.32], pos: [0, 1.42, 0], color: '#e8b894', segments: 8 },
    { shape: 'box', size: [0.3, 0.2, 0.28], pos: [0, 1.42, 0], color: '#e8b894' },
    { shape: 'dome', size: [0.4, 0.17, 0.4], pos: [0, 1.6, 0], color: '#f2c230', segments: 8 },
  ] as BuildingPart[],
} as unknown as BuildingDef;

/** A puff of dust (white: the instance colour gives its tone). */
const DUST_DEF = {
  id: '__construction_dust',
  footprint: [0, 0],
  model: [
    { shape: 'dome', size: [1, 0.5, 1], pos: [0, 0, 0], color: '#ffffff', segments: 7 },
    { shape: 'dome', size: [0.7, 0.4, 0.7], pos: [0.3, 0.25, 0.1], color: '#ffffff', segments: 6 },
  ] as BuildingPart[],
} as unknown as BuildingDef;

/** A party balloon on its string (white: tinted per instance). */
const BALLOON_DEF = {
  id: '__opening_balloon',
  footprint: [0, 0],
  model: [
    { shape: 'dome', size: [1.2, 0.66, 1.2], pos: [0, 0.9, 0], color: '#ffffff', segments: 18 },
    { shape: 'dome', size: [1.2, 0.85, 1.2], pos: [0, 0.9, 0], color: '#ffffff', rot: [180, 0, 0], segments: 18 },
    { shape: 'cone', size: [0.16, 0.14, 0.16], pos: [0, 0, 0], color: '#ffffff', segments: 6 },
    { shape: 'box', size: [0.03, 1.6, 0.03], pos: [0, -1.6, 0], color: '#f2f0ea' },
  ] as BuildingPart[],
} as unknown as BuildingDef;
const BALLOON_COLORS = ['#e8473b', '#f2c230', '#2f7fd6', '#3aa55a', '#e06fb0', '#ffffff', '#f08a24'].map((h) => new Color(h));
const DUST = new Color(0xd8c4a2);

/** Tower crane: a lattice mast (unit height, stretched to the building) and a turning jib with its cab. */
const MAST_DEF = { id: '__crane_mast', model: [{ shape: 'box', size: [1, 1, 1], pos: [0, 0, 0], color: '#e0a321' }] as BuildingPart[] } as unknown as BuildingDef;
const JIB_DEF = {
  id: '__crane_jib',
  model: [
    { shape: 'box', size: [16, 0.7, 0.7], pos: [5.5, 0, 0], color: '#e0a321' },
    { shape: 'box', size: [5, 0.6, 0.6], pos: [-4.5, 0, 0], color: '#e0a321' },
    { shape: 'box', size: [2.2, 1.4, 1.2], pos: [-6.2, -1.4, 0], color: '#7a7f86' },
    { shape: 'box', size: [1.4, 1.3, 1.4], pos: [0.4, -1.3, 0], color: '#3f4448' },
    { shape: 'pyramid', size: [1, 2.6, 1], pos: [0, 0.7, 0], color: '#e0a321' },
    { shape: 'box', size: [0.05, 4, 0.05], pos: [10, -4, 0], color: '#2b2e31' },
    { shape: 'box', size: [0.5, 0.4, 0.5], pos: [10, -4.4, 0], color: '#d93636' },
  ] as BuildingPart[],
} as unknown as BuildingDef;

/** How far along a construction looks (smoothed between the simulation's steps). */
interface Rising {
  shown: number;
  height: number;
  /** Crane turning phase (radians). */
  phase: number;
  /** Stage parts shown (added to their pools). */
  slab: boolean;
  /** Scaffold lifts standing. */
  lifts: number;
}

/** Balloons let go when a building opens. */
interface Opening {
  x: number;
  y: number;
  z: number;
  age: number;
  n: number;
  seed: number;
}

/** Builders per site, dust puffs per site (instance ids: building id × 8 + k). */
const WORKERS = 3;
const PUFFS = 4;
const OPENING_BALLOONS = 9;
const OPENING_SECONDS = 8;

interface PoolSet {
  all: InstancePool[];
  facade: InstancePool | null;
  detail: InstancePool | null;
}

/**
 * Renders all buildings: instance pools per template look (variant) and part
 * group — plain, facade (window atlas, lit at night) and detail (LOD) — plus
 * foundations and construction sites.
 */
export class BuildingRenderer {
  /** Balloons let go when a building opens (off). */
  static balloons = false;

  readonly group = new Group();
  /** Pools per "defId#variant". */
  private readonly pools = new Map<string, PoolSet>();
  private readonly mats: { plain: MeshStandardMaterial; facade: MeshStandardMaterial };
  private readonly detailPools: InstancePool[] = [];
  private detailVisible = true;
  private litFn: ((b: PlacedBuilding) => number) | null = null;
  private readonly foundation: InstancePool;
  private readonly site: InstancePool;
  private readonly yard: InstancePool;
  private readonly slab: InstancePool;
  private readonly scaffold: InstancePool;
  private readonly workers: InstancePool;
  private readonly dust: InstancePool;
  private readonly balloons: InstancePool;
  private readonly openings = new Map<number, Opening>();
  private nextOpening = 1;
  private readonly mast: InstancePool;
  private readonly jib: InstancePool;
  /** Buildings under construction and how far up they are drawn. */
  private readonly rising = new Map<number, Rising>();
  private time = 0;
  private readonly foundationGeo = new BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  private readonly foundationMat = new MeshStandardMaterial({ color: 0x9c968a, roughness: 0.95 });
  private readonly unsub: () => void;
  private readonly tmpColor = new Color();
  private override: ((b: PlacedBuilding) => Color) | null = null;

  constructor(private readonly registry: BuildingRegistry) {
    this.group.name = 'buildings';
    const mats = buildingMaterials();
    this.mats = mats;
    this.site = new InstancePool(buildingGeometry(SITE_DEF, 0, false).plain!, mats.plain, this.group, 16);
    this.yard = new InstancePool(buildingGeometry(YARD_DEF, 0, false).plain!, mats.plain, this.group, 16);
    this.slab = new InstancePool(buildingGeometry(SLAB_DEF, 0, false).plain!, mats.plain, this.group, 16);
    this.scaffold = new InstancePool(buildingGeometry(SCAFFOLD_DEF, 0, false).plain!, mats.plain, this.group, 16);
    this.workers = new InstancePool(buildingGeometry(WORKER_DEF, 0, false).plain!, mats.plain, this.group, 32, false, false);
    this.dust = new InstancePool(buildingGeometry(DUST_DEF, 0, false).plain!, mats.plain, this.group, 32, false, false);
    this.balloons = new InstancePool(buildingGeometry(BALLOON_DEF, 0, false).plain!, mats.plain, this.group, 32, false, false);
    this.mast = new InstancePool(buildingGeometry(MAST_DEF, 0, false).plain!, mats.plain, this.group, 8);
    this.jib = new InstancePool(buildingGeometry(JIB_DEF, 0, false).plain!, mats.plain, this.group, 8);
    this.foundation = new InstancePool(this.foundationGeo, this.foundationMat, this.group, 32);
    // Render what already exists, then follow changes.
    this.handle({ added: [...registry.items.values()], removed: [] });
    this.unsub = registry.onChange((c) => this.handle(c));
  }

  static modelMatrix(b: PlacedBuilding, out = new Matrix4(), scale = new Vector3(1, 1, 1)): Matrix4 {
    const q = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), (b.rot * Math.PI) / 2 + (b.oyaw ?? 0));
    const seat = b.seat;
    if (seat && (seat.gx !== 0 || seat.gz !== 0)) {
      // Tilt so the lot lies on the slope: local up becomes the ground normal.
      const n = new Vector3(-seat.gx, 1, -seat.gz).normalize();
      q.premultiply(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), n));
    }
    return out.compose(new Vector3((b.i + b.w / 2) * CELL_SIZE + (b.ox ?? 0), seat ? seat.y : b.baseY, (b.j + b.d / 2) * CELL_SIZE + (b.oz ?? 0)), q, scale);
  }

  /** Which look (colour/roof variant) a building uses — stable per building. */
  static variantOf(b: PlacedBuilding): number {
    const n = variantCount(getBuilding(b.defId));
    return n > 1 ? Math.floor(b.tint * 7919) % n : 0;
  }

  /** Instance pools for a building's look (template × variant × style), created on first use. */
  private poolsOf(b: PlacedBuilding): PoolSet | undefined {
    const def = getBuilding(b.defId);
    const style = def.spec ? (b.style ?? 'modern') : 'modern';
    const v = BuildingRenderer.variantOf(b);
    const key = `${def.id}#${v}#${style}`;
    let set = this.pools.get(key);
    if (set) return set;
    const g = buildingGeometry(def, v, true, style);
    const mats = this.mats;
    set = { all: [], facade: null, detail: null };
    if (g.plain) set.all.push(new InstancePool(g.plain, mats.plain, this.group));
    if (g.facade) set.all.push((set.facade = new InstancePool(g.facade, mats.facade, this.group, 8, true)));
    if (g.detail) {
      // Small parts: no shadows (they are barely visible and would double their draw calls).
      set.all.push((set.detail = new InstancePool(g.detail, mats.plain, this.group, 8, false, false)));
      set.detail.setHidden(!this.detailVisible);
      this.detailPools.push(set.detail);
    }
    this.pools.set(key, set);
    return set;
  }

  private colorFor(b: PlacedBuilding): Color {
    if (b.state === 'burning') return BURNING;
    if (this.override) return this.override(b);
    if (b.state === 'abandoned') return ABANDONED;
    if (!b.zone) return WHITE;
    return this.tmpColor.copy(TINTS[Math.floor(b.tint * 101) % TINTS.length]);
  }

  private handle(c: BuildingChange): void {
    for (const b of c.removed) {
      for (const pool of this.poolsOf(b)?.all ?? []) pool.remove(b.id);
      this.removeSite(b.id);
      this.foundation.remove(b.id);
    }
    for (const b of c.removed) if (!c.added.some((a) => a.id === b.id && a.state === 'construction')) this.rising.delete(b.id);
    for (const b of c.added) {
      const def = getBuilding(b.defId);
      if (b.state === 'construction') {
        // The site, and the building itself rising out of it (see update).
        const r = this.rising.get(b.id) ?? { shown: b.progress, height: this.heightOf(b), phase: (b.id * 2.3) % (Math.PI * 2), slab: false, lifts: 0 };
        r.slab = false;
        r.lifts = 0;
        this.rising.set(b.id, r);
        this.site.add(b.id, this.siteMatrix(b), WHITE);
        this.yard.add(b.id, this.yardMatrix(b), WHITE);
        for (let k = 0; k < WORKERS; k++) this.workers.add(b.id * 8 + k, this.workerMatrix(b, r, k), WHITE);
        for (let k = 0; k < PUFFS; k++) this.dust.add(b.id * 8 + k, this.puffMatrix(b, r, k), DUST);
        const set = this.poolsOf(b);
        const m = this.risingMatrix(b, r);
        for (const pool of set?.all ?? []) pool.add(b.id, m, CONSTRUCTION);
        this.stage(b, r);
        if (r.height > 7) {
          this.mast.add(b.id, this.mastMatrix(b, r), WHITE);
          this.jib.add(b.id, this.jibMatrix(b, r), WHITE);
        }
      } else {
        // Just finished (balloons only when switched on).
        if (BuildingRenderer.balloons && c.removed.some((o) => o.id === b.id && o.state === 'construction')) this.open(b);
        const m = BuildingRenderer.modelMatrix(b);
        const color = this.colorFor(b);
        const set = this.poolsOf(b);
        for (const pool of set?.all ?? []) pool.add(b.id, m, color);
        if (this.litFn) set?.facade?.setLit(b.id, this.litFn(b));
      }
      // Foundation plinth from the lowest ground corner up to the base (none when the building
      // tilts with the slope or is set into it down to its lowest corner).
      const base = b.seat ? b.seat.y : b.baseY;
      const tilted = !!b.seat && (b.seat.gx !== 0 || b.seat.gz !== 0);
      if (!tilted && base - b.minY > 0.05) {
        const depth = base - b.minY + 0.6;
        // Turned with the building (a lot turned to an angled road has its plinth turned too).
        const f = new Matrix4().compose(
          new Vector3((b.i + b.w / 2) * CELL_SIZE + (b.ox ?? 0), base - depth + 0.05, (b.j + b.d / 2) * CELL_SIZE + (b.oz ?? 0)),
          new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), (b.rot * Math.PI) / 2 + (b.oyaw ?? 0)),
          new Vector3(def.footprint[0] * CELL_SIZE - 0.4, depth, def.footprint[1] * CELL_SIZE - 0.4),
        );
        this.foundation.add(b.id, f, WHITE);
      }
    }
  }

  /** Height of a building's model (m). */
  private heightOf(b: PlacedBuilding): number {
    const def = getBuilding(b.defId);
    const style = def.spec ? (b.style ?? 'modern') : 'modern';
    return buildingGeometry(def, BuildingRenderer.variantOf(b), true, style).height;
  }

  /** How far the building itself has risen (0 until the slab is poured). */
  private static rise(r: Rising): number {
    return easeBuild(clamp01((r.shown - RISE_AT) / (1 - RISE_AT)));
  }

  /** The finished model, sunk into the ground by what is not built yet. */
  private risingMatrix(b: PlacedBuilding, r: Rising): Matrix4 {
    const m = BuildingRenderer.modelMatrix(b);
    m.elements[13] -= (1 - BuildingRenderer.rise(r)) * (r.height + 0.4);
    return m;
  }

  /** A part of the site in the lot's frame: `local` offset (m), scale. */
  private local(b: PlacedBuilding, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, yaw = 0): Matrix4 {
    const base = BuildingRenderer.modelMatrix(b);
    return base.multiply(new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), yaw), new Vector3(sx, sy, sz)));
  }

  /** Dug lot and hoarding, the size of the lot. */
  private siteMatrix(b: PlacedBuilding): Matrix4 {
    const def = getBuilding(b.defId);
    return BuildingRenderer.modelMatrix(b, new Matrix4(), new Vector3(def.footprint[0], 1, def.footprint[1]));
  }

  /** Toilet, mixer and materials in the front corner, by the gate. */
  private yardMatrix(b: PlacedBuilding): Matrix4 {
    const def = getBuilding(b.defId);
    return this.local(b, def.footprint[0] * 4 - 1.1, 0, def.footprint[1] * 4 - 1.2);
  }

  /** The slab, poured up to 0.5 m between SLAB_AT and RISE_AT. */
  private slabMatrix(b: PlacedBuilding, r: Rising): Matrix4 {
    const def = getBuilding(b.defId);
    const t = clamp01((r.shown - SLAB_AT) / (RISE_AT - SLAB_AT));
    return this.local(b, 0, 0.12, -0.3, def.footprint[0] * 0.98, 0.05 + t * 0.45, def.footprint[1] * 0.92);
  }

  /** Lifts of scaffold standing: as high as the building has risen (plus one), taken down from the top at the end. */
  private static lifts(r: Rising): number {
    const up = BuildingRenderer.rise(r) * r.height + LIFT;
    const strike = clamp01((r.shown - STRIKE_AT) / (1 - STRIKE_AT));
    const h = Math.min(up, r.height + LIFT * 0.6) * (1 - strike);
    return Math.max(0, Math.min(MAX_LIFTS, Math.ceil(h / LIFT)));
  }

  private scaffoldMatrix(b: PlacedBuilding, k: number): Matrix4 {
    const def = getBuilding(b.defId);
    return this.local(b, 0, 0.6 + k * LIFT, -0.3, def.footprint[0] * 0.98, 1, def.footprint[1] * 0.92);
  }

  /** Builders walk their rounds on the site (on the slab once it is poured, up the scaffold later). */
  private workerMatrix(b: PlacedBuilding, r: Rising, k: number): Matrix4 {
    const def = getBuilding(b.defId);
    const hw = def.footprint[0] * 4 - 1.4;
    const hd = def.footprint[1] * 4 - 1.6;
    if (k >= Math.min(WORKERS, 1 + def.footprint[0] * def.footprint[1])) return this.local(b, 0, -50, 0, 0.001, 0.001, 0.001);
    // Around a rectangle inside the lot, each at its own pace and place.
    const per = 2 * (hw + hd) * 2;
    const speed = 0.9 + k * 0.25;
    let d = ((this.time * speed + k * 7.3 + b.id * 3.1) % per + per) % per;
    const legs: [number, number, number, number][] = [
      [-hw, -hd, 1, 0],
      [hw, -hd, 0, 1],
      [hw, hd, -1, 0],
      [-hw, hd, 0, -1],
    ];
    let x = 0;
    let z = 0;
    let yaw = 0;
    for (const [sx, sz, dx, dz] of legs) {
      const len = (dx !== 0 ? hw : hd) * 2;
      if (d <= len) {
        x = sx + dx * d;
        z = sz + dz * d;
        yaw = Math.atan2(dx, dz);
        break;
      }
      d -= len;
    }
    // A rest now and then (bob in place).
    const step = Math.abs(Math.sin(this.time * 7 * speed + k)) * 0.06;
    let y = 0.16 + (r.slab ? Math.min(0.5, clamp01((r.shown - SLAB_AT) / (RISE_AT - SLAB_AT)) * 0.5) : 0) + step;
    // One builder works up on the scaffold (on the outer deck ring), the others below.
    if (k === 1 && r.lifts > 1) {
      y = 0.6 + (r.lifts - 1) * LIFT - 0.02 + step;
      const sx = def.footprint[0] * 0.98 * 3.0;
      const sz = def.footprint[1] * 0.92 * 3.0;
      x = Math.max(-sx, Math.min(sx, x * 2));
      z = Math.abs(x) >= sx - 0.01 ? Math.max(-sz, Math.min(sz, z)) - 0.3 : (z >= 0 ? sz : -sz) - 0.3;
    }
    return this.local(b, x, y, z, 1, 1, 1, yaw);
  }

  /** Dust puffs: grow, drift up and vanish, one after another (mostly while digging and pouring). */
  private puffMatrix(b: PlacedBuilding, r: Rising, k: number): Matrix4 {
    const def = getBuilding(b.defId);
    const life = 1.6;
    const t = ((this.time + k * (life / PUFFS) + b.id * 0.37) % life) / life;
    const cycle = Math.floor((this.time + k * (life / PUFFS) + b.id * 0.37) / life);
    const busy = r.shown < RISE_AT + 0.1 ? 1 : 0.45;
    const rx = Math.sin(cycle * 12.9898 + k * 78.233 + b.id) * 0.5;
    const rz = Math.sin(cycle * 39.346 + k * 11.135 + b.id * 1.7) * 0.5;
    const size = Math.sin(t * Math.PI) * (0.9 + 0.6 * Math.abs(rx)) * busy;
    return this.local(b, rx * def.footprint[0] * 6, 0.2 + t * 1.6, rz * def.footprint[1] * 6, Math.max(0.001, size * 1.3), Math.max(0.001, size), Math.max(0.001, size * 1.3));
  }

  /** Shows the slab and scaffold once the works reach them. */
  private stage(b: PlacedBuilding, r: Rising): void {
    if (!r.slab && r.shown >= SLAB_AT) {
      r.slab = true;
      this.slab.add(b.id, this.slabMatrix(b, r), WHITE);
    }
    // Lifts go up (and come down) one by one.
    const want = r.shown >= RISE_AT ? BuildingRenderer.lifts(r) : 0;
    while (r.lifts < want) this.scaffold.add(b.id * 32 + r.lifts, this.scaffoldMatrix(b, r.lifts++), WHITE);
    while (r.lifts > want) this.scaffold.remove(b.id * 32 + --r.lifts);
  }

  private removeSite(id: number): void {
    this.site.remove(id);
    this.yard.remove(id);
    this.slab.remove(id);
    for (let k = 0; k < MAX_LIFTS; k++) this.scaffold.remove(id * 32 + k);
    for (let k = 0; k < 8; k++) {
      this.workers.remove(id * 8 + k);
      this.dust.remove(id * 8 + k);
    }
    this.mast.remove(id);
    this.jib.remove(id);
  }

  /** The building opened: balloons are let go from the front of the lot. */
  private open(b: PlacedBuilding): void {
    // (many at once — a fast-forwarded city — would only clutter: a few at a time)
    if (this.openings.size >= 6) return;
    const def = getBuilding(b.defId);
    const front = this.local(b, 0, 0, def.footprint[1] * 4 - 1.5);
    const id = this.nextOpening++;
    const o: Opening = { x: front.elements[12], y: front.elements[13], z: front.elements[14], age: 0, n: OPENING_BALLOONS, seed: b.id };
    this.openings.set(id, o);
    for (let k = 0; k < o.n; k++) this.balloons.add(id * 16 + k, this.balloonMatrix(o, k), BALLOON_COLORS[(k + b.id) % BALLOON_COLORS.length]);
  }

  private balloonMatrix(o: Opening, k: number): Matrix4 {
    const a = (k / o.n) * Math.PI * 2 + o.seed;
    // Released one after another, rising faster as they go, swaying in the wind.
    const t = Math.max(0, o.age - k * 0.12);
    const rise = t * (1.6 + (k % 3) * 0.35) + t * t * 0.25;
    const spread = 0.6 + t * 0.55;
    const sway = Math.sin(t * 2.2 + k) * 0.35;
    const x = o.x + Math.cos(a) * spread + sway;
    const z = o.z + Math.sin(a) * spread;
    const grow = Math.min(1, t * 3);
    return new Matrix4().compose(new Vector3(x, o.y + 1.2 + rise, z), new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), sway * 0.3), new Vector3(grow, grow, grow));
  }

  private craneBase(b: PlacedBuilding): Vector3 {
    const def = getBuilding(b.defId);
    // At the back corner of the lot.
    return new Vector3(-def.footprint[0] * 4 + 1.2, 0, -def.footprint[1] * 4 + 1.2);
  }

  private mastMatrix(b: PlacedBuilding, r: Rising): Matrix4 {
    const base = BuildingRenderer.modelMatrix(b);
    const h = r.height + 6;
    return base.multiply(new Matrix4().compose(this.craneBase(b), new Quaternion(), new Vector3(1, h, 1)));
  }

  private jibMatrix(b: PlacedBuilding, r: Rising): Matrix4 {
    const base = BuildingRenderer.modelMatrix(b);
    const p = this.craneBase(b).setY(r.height + 6);
    const turn = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), r.phase + Math.sin(this.time * 0.35 + r.phase) * 1.2);
    return base.multiply(new Matrix4().compose(p, turn, new Vector3(1, 1, 1)));
  }

  /**
   * Construction animation, every frame: the building rises smoothly towards
   * how far the works have got, the scaffold climbs with it and the crane
   * swings its jib to and fro.
   */
  update(dt: number): void {
    if (this.rising.size === 0 && this.openings.size === 0) return;
    this.time += dt;
    for (const [id, r] of this.rising) {
      const b = this.registry.items.get(id);
      if (!b || b.state !== 'construction') continue;
      // Ease towards the simulation's progress, and creep on between its steps.
      const target = Math.min(1, b.progress + 0.02);
      r.shown += (target - r.shown) * Math.min(1, dt * 1.5);
      this.stage(b, r);
      const m = this.risingMatrix(b, r);
      for (const pool of this.poolsOf(b)?.all ?? []) pool.setMatrix(id, m);
      if (r.slab) this.slab.setMatrix(id, this.slabMatrix(b, r));
      for (let k = 0; k < WORKERS; k++) this.workers.setMatrix(id * 8 + k, this.workerMatrix(b, r, k));
      for (let k = 0; k < PUFFS; k++) this.dust.setMatrix(id * 8 + k, this.puffMatrix(b, r, k));
      if (r.height > 7) this.jib.setMatrix(id, this.jibMatrix(b, r));
    }
    for (const [id, o] of this.openings) {
      o.age += dt;
      if (o.age > OPENING_SECONDS) {
        for (let k = 0; k < o.n; k++) this.balloons.remove(id * 16 + k);
        this.openings.delete(id);
        continue;
      }
      for (let k = 0; k < o.n; k++) this.balloons.setMatrix(id * 16 + k, this.balloonMatrix(o, k));
    }
  }

  /** Tints every building with `fn` (info layers); null restores normal colours. */
  setColorOverride(fn: ((b: PlacedBuilding) => Color) | null): void {
    this.override = fn;
    for (const b of this.registry.items.values()) {
      if (b.state === 'construction') continue;
      const c = this.colorFor(b);
      for (const pool of this.poolsOf(b)?.all ?? []) pool.setColor(b.id, c);
    }
  }

  /** Share (0–1) of each building's windows lit after dark; re-evaluated on every call. */
  setLighting(fn: (b: PlacedBuilding) => number): void {
    this.litFn = fn;
    for (const b of this.registry.items.values()) {
      if (b.state === 'construction') continue;
      this.poolsOf(b)?.facade?.setLit(b.id, fn(b));
    }
  }

  /** LOD: small parts (doors, chimneys, rooftop units, bushes) only near the camera. */
  setDetailVisible(v: boolean): void {
    if (v === this.detailVisible) return;
    this.detailVisible = v;
    for (const p of this.detailPools) p.setHidden(!v);
  }

  dispose(): void {
    this.unsub();
    this.foundationGeo.dispose();
    this.foundationMat.dispose();
  }
}
