import {
  BufferAttribute,
  BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DodecahedronGeometry,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  MeshStandardMaterial,
  Quaternion,
  SphereGeometry,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CELL_SIZE, GRID_CELLS, WATER_LEVEL } from '../core/config';
import { hash2 } from '../world/generation/rng';
import { patchSway } from './foliage';
import { inkEdges, patchInk } from './ink';

/** Ground cover is laid out in square chunks of this many cells. */
const CHUNK = 8;
/** Chunks are kept within this distance (m) of the camera's target, and drawn nearer. */
const KEEP = 420;
const SHOW = 340;

/** A geometry with one baked colour, darker at its foot (cheap ambient occlusion). */
function painted(g: BufferGeometry, top: string, bottom: string): BufferGeometry {
  const geo = g.index ? g.toNonIndexed() : g;
  geo.deleteAttribute('uv');
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  const bb = geo.boundingBox!;
  const pos = geo.getAttribute('position');
  const a = new Color(bottom);
  const b = new Color(top);
  const c = new Color();
  const col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const t = (pos.getY(i) - bb.min.y) / Math.max(0.001, bb.max.y - bb.min.y);
    c.copy(a).lerp(b, Math.min(1, t * 1.2));
    col.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute('color', new BufferAttribute(col, 3));
  return geo;
}

/** A tuft of grass: thin blades leaning out a little. */
function tuftGeometry(): BufferGeometry {
  const blades: BufferGeometry[] = [];
  for (let k = 0; k < 7; k++) {
    const a = (k / 7) * Math.PI * 2;
    const h = 0.45 + ((k * 37) % 10) * 0.035;
    const g = new ConeGeometry(0.05, h, 3).translate(0, h / 2, 0);
    g.rotateZ(Math.cos(a) * 0.35).rotateX(Math.sin(a) * 0.35).translate(Math.cos(a) * 0.12, 0, Math.sin(a) * 0.12);
    blades.push(painted(g, '#b8d873', '#4f7a2c'));
  }
  return mergeGeometries(blades)!;
}

/** A clump of wild flowers: stems and white heads (tinted per instance). */
function flowersGeometry(): { stems: BufferGeometry; heads: BufferGeometry } {
  const stems: BufferGeometry[] = [];
  const heads: BufferGeometry[] = [];
  const spots: [number, number, number][] = [
    [0, 0, 0.42],
    [0.22, 0.1, 0.34],
    [-0.18, 0.16, 0.38],
    [0.08, -0.22, 0.3],
    [-0.14, -0.12, 0.46],
  ];
  for (const [x, z, h] of spots) {
    stems.push(painted(new CylinderGeometry(0.015, 0.02, h, 3).translate(x, h / 2, z), '#6f9a3c', '#3f6a24'));
    const head = new IcosahedronGeometry(0.075, 0).scale(1, 0.7, 1).translate(x, h + 0.03, z);
    heads.push(painted(head, '#ffffff', '#e8e8e8'));
    // A leaf at the foot.
    stems.push(painted(new ConeGeometry(0.07, 0.16, 3).rotateZ(1.1).translate(x + 0.06, 0.06, z), '#7fae45', '#4f7a2c'));
  }
  return { stems: mergeGeometries(stems)!, heads: mergeGeometries(heads)! };
}

/** A round shrub of a few lumps. */
function bushGeometry(): BufferGeometry {
  const parts = [
    new SphereGeometry(0.55, 7, 5).scale(1, 0.8, 1).translate(0, 0.42, 0),
    new SphereGeometry(0.4, 6, 4).scale(1, 0.85, 1).translate(0.42, 0.32, 0.12),
    new SphereGeometry(0.38, 6, 4).scale(1, 0.85, 1).translate(-0.36, 0.3, -0.18),
  ].map((g) => painted(g, '#8fbf5a', '#3c6326'));
  return inkEdges(mergeGeometries(parts)!, 50);
}

/** A field stone half in the ground, and a couple of pebbles. */
function stoneGeometry(): BufferGeometry {
  const parts = [
    new DodecahedronGeometry(0.32, 0).scale(1.2, 0.55, 0.9).translate(0, 0.05, 0),
    new DodecahedronGeometry(0.14, 0).scale(1, 0.6, 1).translate(0.42, 0.02, 0.18),
    new DodecahedronGeometry(0.1, 0).scale(1, 0.6, 1).translate(-0.3, 0.01, 0.3),
  ].map((g) => painted(g, '#c9c3b6', '#8c877d'));
  return inkEdges(mergeGeometries(parts)!, 25);
}

const FLOWER_COLORS = ['#ffffff', '#f7d34a', '#f08a24', '#e06fb0', '#b88be0', '#e8473b', '#fff3b0'].map((h) => new Color(h));

interface Chunk {
  meshes: InstancedMesh[];
}

export interface GroundCoverWorld {
  heightAt(x: number, z: number): number;
  slopeAt(i: number, j: number): number;
  /** Cell covered by something (road, building, water, field): nothing grows there. */
  taken(i: number, j: number): boolean;
}

/**
 * Small things on open ground, as on a real meadow: tufts of grass, clumps
 * of wild flowers, shrubs and field stones. Laid out from the cell (always
 * the same in the same place), only around the camera, and never on roads,
 * lots, fields or water; chunks are redone when something is built there.
 */
export class GroundCover {
  readonly group = new Group();
  private readonly chunks = new Map<number, Chunk>();
  private readonly dirty = new Set<number>();
  private readonly material = new MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0 });
  private readonly swayMaterial = new MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0 });
  private readonly tuft = tuftGeometry();
  private readonly flowers = flowersGeometry();
  private readonly bush = bushGeometry();
  private readonly stone = stoneGeometry();
  private lastX = Infinity;
  private lastZ = Infinity;
  enabled = true;

  constructor(
    private readonly world: GroundCoverWorld,
    private readonly seed: number,
  ) {
    this.group.name = 'groundCover';
    patchSway(this.swayMaterial);
    patchInk(this.material, { fade: [120, 320], strength: 0.55, width: 0.9 });
  }

  /** Cells i0..i1 × j0..j1 changed (something built or removed): their chunks are laid out again. */
  invalidate(i0: number, j0: number, i1: number, j1: number): void {
    for (let cj = Math.floor(j0 / CHUNK); cj <= Math.floor(j1 / CHUNK); cj++) {
      for (let ci = Math.floor(i0 / CHUNK); ci <= Math.floor(i1 / CHUNK); ci++) {
        const key = cj * 1000 + ci;
        if (this.chunks.has(key)) this.dirty.add(key);
      }
    }
  }

  /** Keeps the chunks around (x, z) built; drops far ones. `distance`: camera distance (none when far up). */
  update(x: number, z: number, distance: number): void {
    const show = this.enabled && distance < 520;
    this.group.visible = show;
    if (!show) return;
    for (const key of this.dirty) {
      this.drop(key);
      this.build(key);
    }
    this.dirty.clear();
    if (Math.hypot(x - this.lastX, z - this.lastZ) < CHUNK * CELL_SIZE * 0.5) return;
    this.lastX = x;
    this.lastZ = z;
    const size = CHUNK * CELL_SIZE;
    const r = Math.ceil(SHOW / size);
    const cx = Math.floor(x / size);
    const cz = Math.floor(z / size);
    const maxChunk = Math.ceil(GRID_CELLS / CHUNK);
    let built = 0;
    for (let dz = -r; dz <= r; dz++) {
      for (let dx = -r; dx <= r; dx++) {
        const ci = cx + dx;
        const cj = cz + dz;
        if (ci < 0 || cj < 0 || ci >= maxChunk || cj >= maxChunk) continue;
        if (Math.hypot((ci + 0.5) * size - x, (cj + 0.5) * size - z) > SHOW) continue;
        const key = cj * 1000 + ci;
        if (!this.chunks.has(key)) {
          this.build(key);
          // A few per frame at most: the rest come as the camera stays.
          if (++built >= 6) {
            this.lastX = Infinity;
            break;
          }
        }
      }
      if (built >= 6) break;
    }
    for (const key of [...this.chunks.keys()]) {
      const ci = key % 1000;
      const cj = Math.floor(key / 1000);
      if (Math.hypot((ci + 0.5) * size - x, (cj + 0.5) * size - z) > KEEP) this.drop(key);
    }
  }

  private build(key: number): void {
    const ci = key % 1000;
    const cj = Math.floor(key / 1000);
    const tufts: Matrix4[] = [];
    const flowers: { m: Matrix4; c: Color }[] = [];
    const bushes: Matrix4[] = [];
    const stones: Matrix4[] = [];
    const m = new Matrix4();
    const q = new Quaternion();
    const up = new Vector3(0, 1, 0);
    const p = new Vector3();
    const s = new Vector3();
    const w = this.world;
    const seed = this.seed;
    const place = (x: number, z: number, scale: number, rot: number, sink = 0.04): Matrix4 | null => {
      const i = Math.floor(x / CELL_SIZE);
      const j = Math.floor(z / CELL_SIZE);
      if (w.taken(i, j)) return null;
      const y = w.heightAt(x, z);
      if (y < WATER_LEVEL + 0.6) return null;
      p.set(x, y - sink, z);
      q.setFromAxisAngle(up, rot);
      s.setScalar(scale);
      return m.compose(p, q, s).clone();
    };
    for (let j = cj * CHUNK; j < (cj + 1) * CHUNK && j < GRID_CELLS; j++) {
      for (let i = ci * CHUNK; i < (ci + 1) * CHUNK && i < GRID_CELLS; i++) {
        if (w.taken(i, j) || w.slopeAt(i, j) > 0.7) continue;
        const h = (k: number) => hash2(i, j, seed + 900 + k);
        // Meadow patches: some cells lush, some bare.
        const lush = hash2(Math.floor(i / 3), Math.floor(j / 3), seed + 977);
        const nTufts = Math.floor(1 + lush * 4);
        for (let k = 0; k < nTufts; k++) {
          const mm = place((i + h(k * 3)) * CELL_SIZE, (j + h(k * 3 + 1)) * CELL_SIZE, 1.1 + h(k * 3 + 2) * 1.1, h(k) * 6.28);
          if (mm) tufts.push(mm);
        }
        if (h(40) < 0.18 + lush * 0.3) {
          // A patch of flowers: a few clumps of one colour.
          const c = FLOWER_COLORS[Math.floor(h(41) * FLOWER_COLORS.length)];
          const fx = (i + 0.2 + h(42) * 0.6) * CELL_SIZE;
          const fz = (j + 0.2 + h(43) * 0.6) * CELL_SIZE;
          const n = 2 + Math.floor(h(44) * 4);
          for (let k = 0; k < n; k++) {
            const mm = place(fx + (h(50 + k) - 0.5) * 2.4, fz + (h(60 + k) - 0.5) * 3, 1.5 + h(70 + k) * 0.9, h(80 + k) * 6.28, 0.02);
            if (mm) flowers.push({ m: mm, c });
          }
        }
        if (h(90) < 0.07) {
          const mm = place((i + 0.15 + h(91) * 0.7) * CELL_SIZE, (j + 0.15 + h(92) * 0.7) * CELL_SIZE, 1 + h(93) * 1.1, h(94) * 6.28, 0.1);
          if (mm) bushes.push(mm);
        }
        if (h(95) < 0.05 + w.slopeAt(i, j) * 0.3) {
          const mm = place((i + h(96)) * CELL_SIZE, (j + h(97)) * CELL_SIZE, 0.6 + h(98) * 1.2, h(99) * 6.28, 0.06);
          if (mm) stones.push(mm);
        }
      }
    }
    const meshes: InstancedMesh[] = [];
    const add = (geo: BufferGeometry, mat: MeshStandardMaterial, list: Matrix4[], colors?: Color[], shadows = false) => {
      if (list.length === 0) return;
      const mesh = new InstancedMesh(geo, mat, list.length);
      list.forEach((mm, k) => {
        mesh.setMatrixAt(k, mm);
        if (colors) mesh.setColorAt(k, colors[k]);
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
      mesh.castShadow = shadows;
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      this.group.add(mesh);
      meshes.push(mesh);
    };
    add(this.tuft, this.swayMaterial, tufts);
    add(this.flowers.stems, this.swayMaterial, flowers.map((f) => f.m));
    add(this.flowers.heads, this.swayMaterial, flowers.map((f) => f.m), flowers.map((f) => f.c));
    add(this.bush, this.material, bushes, undefined, true);
    add(this.stone, this.material, stones, undefined, true);
    this.chunks.set(key, { meshes });
  }

  private drop(key: number): void {
    const c = this.chunks.get(key);
    if (!c) return;
    for (const mesh of c.meshes) {
      this.group.remove(mesh);
      mesh.dispose();
    }
    this.chunks.delete(key);
  }

  dispose(): void {
    for (const key of [...this.chunks.keys()]) this.drop(key);
    this.material.dispose();
    this.swayMaterial.dispose();
    this.tuft.dispose();
    this.flowers.stems.dispose();
    this.flowers.heads.dispose();
    this.bush.dispose();
    this.stone.dispose();
  }
}
