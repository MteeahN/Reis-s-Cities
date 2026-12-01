import { BoxGeometry, Color, DynamicDrawUsage, Group, InstancedMesh, Matrix4, MeshStandardMaterial, Quaternion, Vector3 } from 'three';
import { CELL_SIZE, GRID_CELLS } from '../core/config';
import { getCrop } from '../data/farm';
import type { Farms } from '../systems/Farms';

const ROWS = 4;
const SOIL = new Color('#6b5137');

/**
 * Draws the fields: a tilled soil plate per cell and rows of crop on it that
 * grow taller and turn from young green to the ripe colour as the crop grows.
 * Rebuilt when the fields or their growth stage change.
 */
export class FieldRenderer {
  readonly group = new Group();
  private soil: InstancedMesh | null = null;
  private rows: InstancedMesh | null = null;
  private capacity = 0;
  private seen = -1;
  private readonly box = new BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  private readonly material = new MeshStandardMaterial({ roughness: 0.95 });
  private readonly m = new Matrix4();
  private readonly q = new Quaternion();
  private readonly c = new Color();

  constructor(
    private readonly farms: Farms,
    private readonly heightAt: (x: number, z: number) => number,
  ) {
    this.group.name = 'fields';
  }

  private ensure(n: number): void {
    if (n <= this.capacity && this.soil) return;
    this.capacity = Math.max(64, Math.ceil(n * 1.5));
    for (const mesh of [this.soil, this.rows]) if (mesh) this.group.remove(mesh);
    this.soil?.dispose();
    this.rows?.dispose();
    this.soil = new InstancedMesh(this.box, this.material, this.capacity);
    this.rows = new InstancedMesh(this.box, this.material, this.capacity * ROWS);
    for (const mesh of [this.soil, this.rows]) {
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      this.group.add(mesh);
    }
    this.rows.castShadow = true;
  }

  update(): void {
    if (this.farms.version === this.seen) return;
    this.seen = this.farms.version;
    const { crop, growth } = this.farms;
    let n = 0;
    for (let k = 0; k < crop.length; k++) if (crop[k]) n++;
    this.ensure(n);
    const soil = this.soil!;
    const rows = this.rows!;
    let s = 0;
    let r = 0;
    const pos = new Vector3();
    const scale = new Vector3();
    for (let k = 0; k < crop.length; k++) {
      const id = crop[k];
      if (!id) continue;
      const def = getCrop(id);
      const x = ((k % GRID_CELLS) + 0.5) * CELL_SIZE;
      const z = (Math.floor(k / GRID_CELLS) + 0.5) * CELL_SIZE;
      // The plate spans the cell's lowest to highest ground so no grass shows through on a slope.
      const hs = [this.heightAt(x, z), this.heightAt(x - 4, z - 4), this.heightAt(x + 4, z - 4), this.heightAt(x - 4, z + 4), this.heightAt(x + 4, z + 4)];
      const lo = Math.min(...hs);
      const y = Math.max(...hs) + 0.06;
      soil.setMatrixAt(s, this.m.compose(pos.set(x, lo - 0.1, z), this.q, scale.set(CELL_SIZE, y - lo + 0.1, CELL_SIZE)));
      soil.setColorAt(s++, SOIL);
      const g = Math.min(1, growth[k]);
      // Bare soil just after sowing; plants come up, then ripen.
      if (g < 0.08) continue;
      const h = Math.max(0.08, def.height * Math.min(1, g * 1.3));
      this.c.set(def.young).lerp(new Color(def.ripe), Math.max(0, (g - 0.55) / 0.45));
      for (let row = 0; row < ROWS; row++) {
        const rz = z - CELL_SIZE / 2 + ((row + 0.5) * CELL_SIZE) / ROWS;
        rows.setMatrixAt(r, this.m.compose(pos.set(x, y, rz), this.q, scale.set(CELL_SIZE - 0.5, h, (CELL_SIZE / ROWS) * 0.62)));
        rows.setColorAt(r++, this.c);
      }
    }
    soil.count = s;
    rows.count = r;
    soil.instanceMatrix.needsUpdate = true;
    rows.instanceMatrix.needsUpdate = true;
    if (soil.instanceColor) soil.instanceColor.needsUpdate = true;
    if (rows.instanceColor) rows.instanceColor.needsUpdate = true;
  }

  dispose(): void {
    this.soil?.dispose();
    this.rows?.dispose();
    this.box.dispose();
    this.material.dispose();
  }
}
