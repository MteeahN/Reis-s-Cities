import { DataTexture, Group, InstancedMesh, Matrix4, MeshStandardMaterial, NearestFilter, Quaternion, RedFormat, UnsignedByteType, Vector3, type BufferGeometry } from 'three';
import { GRID_CELLS } from '../core/config';
import { getProp, PAINT_RES, PROPS } from '../data/decor';
import { partsGeometry } from '../entities/building/BuildingModels';
import type { Courtyard } from '../simulation/Courtyards';
import type { City } from '../systems/City';
import { patchInk } from './ink';
import type { TerrainMaterial } from './materials/TerrainMaterial';
import { layoutYard, type YardLayout } from './yardLayout';

/**
 * Draws the city's ground paint (a texture the terrain shader reads) and its
 * decorations (one InstancedMesh per decoration type, rebuilt when they change).
 */
export class DecorRenderer {
  readonly group = new Group();
  private readonly paintTex: DataTexture;
  private paintSeen = -1;
  private readonly ground = new Uint8Array(PAINT_RES * PAINT_RES);
  private yardsSeen = -1;
  private yardCheck = 0;
  /** How each yard is laid out, by the yard's shape. */
  private yards = new Map<string, { yard: Courtyard; layout: YardLayout }>();
  /** Told the cells (min and max corner) of a yard that came or went. */
  onYardChange: (i0: number, j0: number, i1: number, j1: number) => void = () => {};
  private readonly geos = new Map<string, BufferGeometry>();
  private readonly meshes = new Map<string, InstancedMesh>();
  private readonly material: MeshStandardMaterial;
  private propsDirty = true;
  private readonly unsub: () => void;

  constructor(
    private readonly city: City,
    terrain: TerrainMaterial,
    private readonly heightAt: (x: number, z: number) => number,
    /** Is there a tree of the land within r metres (nothing of a yard is put on it)? */
    private readonly treeNear: (x: number, z: number, r: number) => boolean = () => false,
  ) {
    this.group.name = 'decorations';
    // The city's own paint, with the shared yards' paving and lawns under it.
    this.paintTex = new DataTexture(this.ground, PAINT_RES, PAINT_RES, RedFormat, UnsignedByteType);
    this.paintTex.magFilter = NearestFilter;
    this.paintTex.minFilter = NearestFilter;
    this.paintTex.generateMipmaps = false;
    this.paintTex.needsUpdate = true;
    terrain.uniforms.uPaintTex.value = this.paintTex;
    this.material = new MeshStandardMaterial({ vertexColors: true, roughness: 0.8 });
    patchInk(this.material, { fade: [250, 900], strength: 0.7 });
    this.unsub = city.onPropsChange(() => (this.propsDirty = true));
  }

  /** Geometry of a decoration type (shared with the placement preview). */
  geometryOf(defId: string): BufferGeometry {
    let g = this.geos.get(defId);
    if (!g) {
      g = partsGeometry(PROPS.find((p) => p.id === defId)!.parts);
      this.geos.set(defId, g);
    }
    return g;
  }

  /** Lays out the yards that are new; true if any came or went. */
  private refreshYards(): boolean {
    const list = this.city.courtyards();
    if (this.city.yardsVersion === this.yardsSeen) return false;
    this.yardsSeen = this.city.yardsVersion;
    const next = new Map<string, { yard: Courtyard; layout: YardLayout }>();
    for (const yard of list) {
      const key = `${yard.kind}:${yard.cells.join()}`;
      const known = this.yards.get(key);
      next.set(key, known ?? { yard, layout: layoutYard(yard) });
      if (!known) this.tellYard(yard);
    }
    for (const [key, y] of this.yards) if (!next.has(key)) this.tellYard(y.yard);
    this.yards = next;
    return true;
  }

  private tellYard(y: Courtyard): void {
    const is = y.cells.map((k) => k % GRID_CELLS);
    const js = y.cells.map((k) => Math.floor(k / GRID_CELLS));
    this.onYardChange(Math.min(...is), Math.min(...js), Math.max(...is), Math.max(...js));
  }

  update(): void {
    // (yards follow the buildings: a look a few times a second is enough)
    const yardsChanged = this.yardCheck-- <= 0 && this.refreshYards();
    if (this.yardCheck < 0) this.yardCheck = 20;
    if (yardsChanged) this.propsDirty = true;
    if (yardsChanged || this.city.paintVersion !== this.paintSeen) {
      this.paintSeen = this.city.paintVersion;
      this.ground.set(this.city.paint);
      for (const { layout } of this.yards.values()) for (const [k, id] of layout.paint) if (this.ground[k] === 0) this.ground[k] = id;
      this.paintTex.needsUpdate = true;
    }
    if (!this.propsDirty) return;
    this.propsDirty = false;
    const byDef = new Map<string, { x: number; z: number; rot: number }[]>();
    for (const p of this.city.props.values()) {
      const list = byDef.get(p.defId) ?? [];
      list.push(p);
      byDef.set(p.defId, list);
    }
    // The yards' own things, where the player put none and no tree stands.
    const own = [...this.city.props.values()];
    for (const { layout } of this.yards.values()) {
      for (const p of layout.props) {
        const r = getProp(p.defId).radius;
        if (own.some((o) => Math.hypot(o.x - p.x, o.z - p.z) < r + getProp(o.defId).radius) || this.treeNear(p.x, p.z, r)) continue;
        const list = byDef.get(p.defId) ?? [];
        list.push(p);
        byDef.set(p.defId, list);
      }
    }
    const m = new Matrix4();
    const q = new Quaternion();
    const pos = new Vector3();
    const up = new Vector3(0, 1, 0);
    const one = new Vector3(1, 1, 1);
    for (const def of PROPS) {
      const list = byDef.get(def.id) ?? [];
      let mesh = this.meshes.get(def.id);
      if (!mesh && list.length === 0) continue;
      if (!mesh || mesh.instanceMatrix.count < list.length) {
        if (mesh) {
          this.group.remove(mesh);
          mesh.dispose();
        }
        mesh = new InstancedMesh(this.geometryOf(def.id), this.material, Math.max(16, list.length * 2));
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.frustumCulled = false;
        this.group.add(mesh);
        this.meshes.set(def.id, mesh);
      }
      list.forEach((p, i) => {
        q.setFromAxisAngle(up, p.rot);
        mesh!.setMatrixAt(i, m.compose(pos.set(p.x, this.heightAt(p.x, p.z), p.z), q, one));
      });
      mesh.count = list.length;
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  dispose(): void {
    this.unsub();
    for (const g of this.geos.values()) g.dispose();
    for (const m of this.meshes.values()) m.dispose();
    this.material.dispose();
    this.paintTex.dispose();
  }
}
