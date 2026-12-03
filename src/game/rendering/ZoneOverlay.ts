import { BufferAttribute, BufferGeometry, Color, DataTexture, Mesh, DoubleSide, MeshBasicMaterial, NearestFilter, RGBAFormat } from 'three';
import { GRID_CELLS } from '../core/config';
import type { City } from '../systems/City';
import { buildZoneLots, type ZoneLot } from '../world/zoneStrips';
import type { TerrainMaterial } from './materials/TerrainMaterial';

const N = GRID_CELLS;

/** Zone colours (linear): none, residential, commercial, industrial, office. */
const ZONE_RGB: [number, number, number][] = [
  [0.9, 0.95, 1],
  [0.1, 0.62, 0.22],
  [0.12, 0.36, 0.85],
  [0.85, 0.62, 0.02],
  [0.55, 0.36, 0.92],
];

/**
 * Zone overlay. While the zoning tool is open the zoning grid is drawn as
 * lots laid along the roads (turned with a diagonal road, bending round a
 * curve; see zoneStrips), coloured by zone, empty zoneable land faint, the
 * tool's preview highlighted, built lots hidden. A per-cell texture (R zone,
 * G zoneable, B built) is kept for the terrain shader too. Rebuilt at most
 * once per frame when something changed.
 */
export class ZoneOverlay {
  private readonly data = new Uint8Array(N * N * 4);
  readonly texture: DataTexture;
  private dirty = true;
  private preview = new Set<number>();
  private readonly previewColor = new Color();
  private readonly unsubs: (() => void)[] = [];
  /** The lots along the roads, drawn while zoning. */
  readonly mesh: Mesh;
  private lots: ZoneLot[] = [];
  private lotsDirty = true;
  private colorsDirty = true;
  private active = false;

  constructor(
    private readonly city: City,
    private readonly material: TerrainMaterial,
  ) {
    this.mesh = new Mesh(
      new BufferGeometry(),
      // Both sides: lots on one side of a road are wound the other way round.
      new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }),
    );
    this.mesh.name = 'zone-lots';
    this.mesh.visible = false;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    this.unsubs.push(city.roads.onChange(() => (this.lotsDirty = true)));
    this.unsubs.push(city.zones.onChange(() => (this.colorsDirty = true)));
    this.unsubs.push(city.buildings.onChange(() => (this.colorsDirty = true)));
    this.texture = new DataTexture(this.data, N, N, RGBAFormat);
    this.texture.magFilter = NearestFilter;
    this.texture.minFilter = NearestFilter;
    this.texture.generateMipmaps = false;
    material.uniforms.uZoneTex.value = this.texture;
    this.unsubs.push(city.zones.onChange(() => (this.dirty = true)));
    this.unsubs.push(city.roads.onChange(() => (this.dirty = true)));
    this.unsubs.push(city.buildings.onChange(() => (this.dirty = true)));
  }

  setMode(active: boolean): void {
    this.material.uniforms.uZoneMode.value = active ? 1 : 0;
    this.active = active;
    this.mesh.visible = active;
  }

  /** Highlights cells (e.g. what a fill/brush would change), coloured: the lots standing for them light up. */
  setPreview(cells: number[], color: number): void {
    this.preview = new Set(cells);
    this.previewColor.setHex(color);
    this.colorsDirty = true;
  }

  clearPreview(): void {
    if (this.preview.size === 0) return;
    this.setPreview([], 0);
  }

  update(): void {
    if (this.active) this.updateLots();
    if (!this.dirty) return;
    this.dirty = false;
    const { zones, occupancy } = this.city;
    const d = this.data;
    for (let k = 0; k < N * N; k++) {
      const o = k * 4;
      d[o] = zones.zone[k] * 60;
      d[o + 1] = zones.zoneable[k] > 0 && occupancy.road[k] === 0 ? 255 : 0;
      d[o + 2] = occupancy.building[k] !== 0 ? 255 : 0;
    }
    this.texture.needsUpdate = true;
  }

  private updateLots(): void {
    const { zones, occupancy, world } = this.city;
    if (this.lotsDirty) {
      this.lotsDirty = false;
      this.colorsDirty = true;
      this.lots = buildZoneLots(this.city.roads, (k) => zones.zoneable[k] > 0 && occupancy.road[k] === 0);
      const n = this.lots.length;
      const pos = new Float32Array(n * 12);
      const idx = new Uint32Array(n * 6);
      this.lots.forEach((lot, q) => {
        const cx = (lot.corners[0][0] + lot.corners[2][0]) / 2;
        const cz = (lot.corners[0][1] + lot.corners[2][1]) / 2;
        lot.corners.forEach(([x, z], v) => {
          // Inset a little: the gaps between lots draw the grid lines.
          const ix = cx + (x - cx) * 0.9;
          const iz = cz + (z - cz) * 0.9;
          pos.set([ix, world.heightAt(ix, iz) + 0.15, iz], (q * 4 + v) * 3);
        });
        idx.set([q * 4, q * 4 + 2, q * 4 + 1, q * 4, q * 4 + 3, q * 4 + 2], q * 6);
      });
      const g = this.mesh.geometry;
      g.setAttribute('position', new BufferAttribute(pos, 3));
      g.setAttribute('color', new BufferAttribute(new Float32Array(n * 16), 4));
      g.setIndex(new BufferAttribute(idx, 1));
    }
    if (!this.colorsDirty) return;
    this.colorsDirty = false;
    const col = this.mesh.geometry.getAttribute('color') as BufferAttribute | undefined;
    if (!col) return;
    const arr = col.array as Float32Array;
    this.lots.forEach((lot, q) => {
      const k = lot.cell;
      let r: number, g: number, b: number, a: number;
      if (occupancy.building[k] !== 0) [r, g, b, a] = [0, 0, 0, 0];
      else if (this.preview.has(k)) [r, g, b, a] = [this.previewColor.r, this.previewColor.g, this.previewColor.b, 0.6];
      else if (zones.zone[k]) [r, g, b, a] = [...ZONE_RGB[zones.zone[k]] ?? ZONE_RGB[0], 0.5] as [number, number, number, number];
      // Empty zoneable lots: a clear pale square, easy to see on grass.
      else [r, g, b, a] = [0.95, 0.96, 0.92, 0.3];
      for (let v = 0; v < 4; v++) arr.set([r, g, b, a], (q * 4 + v) * 4);
    });
    col.needsUpdate = true;
  }

  dispose(): void {
    this.unsubs.forEach((u) => u());
    this.texture.dispose();
    this.mesh.geometry.dispose();
    (this.mesh.material as MeshBasicMaterial).dispose();
  }
}
