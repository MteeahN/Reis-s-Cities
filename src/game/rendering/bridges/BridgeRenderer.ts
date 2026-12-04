import { Group, Mesh, MeshStandardMaterial, type BufferGeometry } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { getRoadType } from '../../data/roads';
import type { RoadChange, RoadEdge, RoadGraph } from '../../entities/road/RoadGraph';
import { inkEdges, patchInk } from '../ink';
import type { RoadRenderer } from '../roads/RoadRenderer';
import { buildBridge, type BridgeMat, type BridgeRun, type RunPoint } from './bridgeGeometry';

const COLORS: Record<BridgeMat, number> = {
  concrete: 0xa9a496,
  stone: 0xb7976a,
  granite: 0x9c8b72,
  steel: 0x56636e,
  white: 0xcdd1cd,
  cable: 0x2f3337,
  truss: 0x434d4d,
};

/**
 * Draws the bridge models of roads built over water as bridges (edges with a
 * `bridge` style): consecutive edges of the same model are joined into one
 * run so a bridge drawn in several pieces is still one bridge. Rebuilt only
 * when a bridge or the roads joining it change.
 */
export class BridgeRenderer {
  readonly group = new Group();
  private readonly materials = new Map<BridgeMat, MeshStandardMaterial>();
  private meshes: Mesh[] = [];
  /** Bridge edges and their end nodes as of the last build. */
  private edges = new Set<number>();
  private nodes = new Set<number>();
  private dirty = true;
  private readonly unsub: () => void;

  constructor(
    private readonly graph: RoadGraph,
    private readonly roads: RoadRenderer,
    private readonly heightAt: (x: number, z: number) => number,
  ) {
    this.group.name = 'bridges';
    for (const [k, c] of Object.entries(COLORS) as [BridgeMat, number][]) {
      const mat = new MeshStandardMaterial({ color: c, roughness: k === 'cable' ? 0.6 : 0.85, metalness: k === 'steel' || k === 'truss' ? 0.15 : 0 });
      if (k !== 'cable') patchInk(mat, { fade: [500, 2200] });
      this.materials.set(k, mat);
    }
    this.unsub = graph.onChange((c) => this.onChange(c));
  }

  private onChange(c: RoadChange): void {
    if (this.dirty) return;
    for (const id of c.removed) if (this.edges.has(id)) return void (this.dirty = true);
    for (const id of c.added) {
      const e = this.graph.edges.get(id);
      if (e && (e.bridge || this.nodes.has(e.a) || this.nodes.has(e.b))) return void (this.dirty = true);
    }
  }

  /** Edges of one bridge model joined through plain two-way joints. */
  private runs(): { style: RoadEdge['bridge']; list: { e: RoadEdge; fwd: boolean }[] }[] {
    const g = this.graph;
    const done = new Set<number>();
    const out: { style: RoadEdge['bridge']; list: { e: RoadEdge; fwd: boolean }[] }[] = [];
    const next = (nodeId: number, from: RoadEdge): RoadEdge | null => {
      const n = g.nodes.get(nodeId);
      if (!n || n.edges.length !== 2) return null;
      const o = g.edges.get(n.edges[0] === from.id ? n.edges[1] : n.edges[0]);
      return o && o.bridge === from.bridge ? o : null;
    };
    for (const e of g.edges.values()) {
      if (!e.bridge || done.has(e.id)) continue;
      // Back to the first edge of the run.
      let cur = e;
      let node = e.a;
      for (let guard = 0; guard < 500; guard++) {
        const prev = next(node, cur);
        if (!prev || prev.id === e.id) break;
        node = prev.a === node ? prev.b : prev.a;
        cur = prev;
      }
      const list: { e: RoadEdge; fwd: boolean }[] = [];
      let c: RoadEdge | null = cur;
      let from = node;
      while (c && !done.has(c.id)) {
        list.push({ e: c, fwd: c.a === from });
        done.add(c.id);
        const to = c.a === from ? c.b : c.a;
        c = next(to, c);
        from = to;
      }
      out.push({ style: e.bridge, list });
    }
    return out;
  }

  private run(style: NonNullable<RoadEdge['bridge']>, list: { e: RoadEdge; fwd: boolean }[]): BridgeRun | null {
    const points: RunPoint[] = [];
    const cum: number[] = [];
    let width = 0;
    let median = 0;
    let base = 0;
    for (const { e, fwd } of list) {
      const prof = this.roads.edgeProfile(e.id);
      if (!prof) continue;
      const type = getRoadType(e.typeId);
      width = Math.max(width, type.width);
      median = Math.max(median, type.median);
      const n = prof.points.length;
      for (let k = 0; k < n; k++) {
        const i = fwd ? k : n - 1 - k;
        if (points.length && k === 0) continue;
        const p = prof.points[i];
        const t = prof.tangents[i];
        points.push({ x: p.x, z: p.z, y: prof.heights[i], tx: fwd ? t.x : -t.x, tz: fwd ? t.z : -t.z, g: this.heightAt(p.x, p.z) });
        cum.push(base + (fwd ? prof.cum[i] : prof.length - prof.cum[i]));
      }
      base += prof.length;
    }
    if (points.length < 2) return null;
    return { style, points, cum, length: cum[cum.length - 1], width, median };
  }

  /** Applies pending rebuilds (after the roads have updated, once per frame). */
  update(): void {
    if (!this.dirty) return;
    this.dirty = false;
    for (const m of this.meshes) {
      this.group.remove(m);
      m.geometry.dispose();
    }
    this.meshes = [];
    this.edges = new Set();
    this.nodes = new Set();
    const byMat = new Map<BridgeMat, BufferGeometry[]>();
    for (const r of this.runs()) {
      for (const { e } of r.list) {
        this.edges.add(e.id);
        this.nodes.add(e.a);
        this.nodes.add(e.b);
      }
      const run = r.style ? this.run(r.style, r.list) : null;
      if (!run) continue;
      for (const [k, geos] of buildBridge(run)) {
        const list = byMat.get(k) ?? [];
        list.push(...geos);
        byMat.set(k, list);
      }
    }
    for (const [k, geos] of byMat) {
      if (!geos.length) continue;
      const merged = mergeGeometries(geos);
      for (const g of geos) g.dispose();
      if (!merged) continue;
      const geo = k === 'cable' ? merged : inkEdges(merged);
      if (geo !== merged) merged.dispose();
      geo.computeBoundingSphere();
      const mesh = new Mesh(geo, this.materials.get(k)!);
      mesh.castShadow = true;
      mesh.receiveShadow = k !== 'cable';
      mesh.matrixAutoUpdate = false;
      mesh.name = `bridge-${k}`;
      this.group.add(mesh);
      this.meshes.push(mesh);
    }
  }

  /** Number of bridge runs drawn (tests, debugging). */
  get runCount(): number {
    return this.runs().length;
  }

  dispose(): void {
    this.unsub();
    for (const m of this.meshes) m.geometry.dispose();
    for (const m of this.materials.values()) m.dispose();
  }
}
