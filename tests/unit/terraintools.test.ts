import { describe, expect, it } from 'vitest';
import { CELL_SIZE, WATER_LEVEL } from '../../src/game/core/config';
import { buildTown } from './helpers/town';

/** Max height step between neighbouring vertices around (x, z) within r metres. */
function steepest(t: ReturnType<typeof buildTown>, x: number, z: number, r: number): number {
  const f = t.city.world.field;
  let m = 0;
  for (let vj = Math.floor((z - r) / CELL_SIZE); vj <= Math.ceil((z + r) / CELL_SIZE); vj++)
    for (let vi = Math.floor((x - r) / CELL_SIZE); vi <= Math.ceil((x + r) / CELL_SIZE); vi++) m = Math.max(m, Math.abs(f.vertex(vi + 1, vj) - f.vertex(vi, vj)), Math.abs(f.vertex(vi, vj + 1) - f.vertex(vi, vj)));
  return m;
}

describe('Terrain tools', () => {
  it('a canal digs a flat bed below the water line, so it fills with water', () => {
    const t = buildTown();
    const x = 1000;
    const z = t.road.a.z + 160;
    for (let n = 0; n < 6; n++) t.city.editTerrain('canal', x + n * 6, z, 24, 1);
    expect(t.city.world.heightAt(x + 12, z)).toBeLessThan(WATER_LEVEL - 1.5);
    expect(t.city.world.grid.isWater(Math.floor((x + 12) / CELL_SIZE), Math.floor(z / CELL_SIZE))).toBe(true);
  });

  it('a beach slopes gently from the water up to the rim', () => {
    const t = buildTown();
    const x = 1000;
    const z = t.road.a.z + 200;
    for (let n = 0; n < 12; n++) t.city.editTerrain('beach', x, z, 40, 1);
    const centre = t.city.world.heightAt(x, z);
    const rim = t.city.world.heightAt(x + 28, z);
    expect(centre).toBeGreaterThan(WATER_LEVEL - 0.2);
    expect(centre).toBeLessThan(WATER_LEVEL + 1.5);
    expect(rim).toBeGreaterThan(centre);
  });

  it('hills rise round and soft; mountains rise faster and rougher', () => {
    // One town (towns share the generated heights): a hill and a mountain side by side.
    const t = buildTown();
    const z = t.road.a.z + 200;
    const hx = 960;
    const mx = 1120;
    const hb = t.city.world.heightAt(hx, z);
    const mb = t.city.world.heightAt(mx, z);
    const s0 = steepest(t, hx, z, 30);
    const m0 = steepest(t, mx, z, 30);
    for (let n = 0; n < 10; n++) {
      t.city.editTerrain('hill', hx, z, 40, 1);
      t.city.editTerrain('mountain', mx, z, 40, 1);
    }
    const hill = t.city.world.heightAt(hx, z) - hb;
    const peak = t.city.world.heightAt(mx, z) - mb;
    expect(hill).toBeGreaterThan(5);
    expect(peak).toBeGreaterThan(hill);
    expect(steepest(t, mx, z, 30) - m0).toBeGreaterThan(steepest(t, hx, z, 30) - s0);
  });

  it('erosion wears steep slopes down', () => {
    const t = buildTown();
    const x = 1000;
    const z = t.road.a.z + 200;
    for (let n = 0; n < 12; n++) t.city.editTerrain('mountain', x, z, 24, 1.5);
    const before = steepest(t, x, z, 20);
    for (let n = 0; n < 40; n++) t.city.editTerrain('erode', x, z, 40, 1);
    expect(steepest(t, x, z, 20)).toBeLessThan(before);
  });
});
