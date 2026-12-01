import { describe, expect, it } from 'vitest';
import { CELL_SIZE } from '../../src/game/core/config';
import { ZoneType } from '../../src/game/data/zones';
import { eraOf } from '../../src/game/rendering/InfoLayers';
import { buildTown } from './helpers/town';

/** A grown town and the middle of its street. */
function town() {
  const t = buildTown();
  t.run(2000);
  const homes = [...t.city.buildings.items.values()].filter((b) => b.zone === ZoneType.Residential && b.state === 'active');
  const mid = homes[Math.floor(homes.length / 2)];
  const c = { x: (mid.i + mid.w / 2) * CELL_SIZE + (mid.ox ?? 0), z: (mid.j + mid.d / 2) * CELL_SIZE + (mid.oz ?? 0) };
  return { t, homes, c };
}

describe('Disasters', () => {
  it('a fire sets buildings alight; the usual fire rules take it from there', () => {
    const { t, c } = town();
    const r = t.city.disasters.start('fire', c.x, c.z);
    expect(r.error).toBeNull();
    expect(r.report.burning).toBeGreaterThan(0);
    expect([...t.city.buildings.items.values()].some((b) => b.state === 'burning')).toBe(true);
  });

  it('an earthquake damages buildings near its centre: they empty out and people leave', () => {
    const { t, c } = town();
    const pop = t.city.population.totals().total;
    const r = t.city.disasters.start('earthquake', c.x, c.z);
    expect(r.report.damaged + r.report.burning).toBeGreaterThan(0);
    if (r.report.damaged > 0) {
      expect(r.report.evicted).toBeGreaterThan(0);
      expect(t.city.population.totals().total).toBeLessThan(pop);
    }
  });

  it('a tornado sweeps buildings away along its path, then dies out', () => {
    const { t, c } = town();
    const before = t.city.buildings.items.size;
    t.city.disasters.start('tornado', c.x, c.z);
    let destroyed = 0;
    for (let s = 0; s < 30; s += 0.5) destroyed += t.city.disasters.update(0.5)?.destroyed ?? 0;
    expect(destroyed).toBeGreaterThan(0);
    expect(t.city.buildings.items.size).toBe(before - destroyed);
    expect(t.city.disasters.active.length).toBe(0);
  });

  it('a meteor falls after a few seconds, wipes out what it hits and digs a crater', () => {
    const { t, c } = town();
    const ground = t.city.world.heightAt(c.x, c.z);
    t.city.disasters.start('meteor', c.x, c.z);
    expect(t.city.disasters.update(1)?.destroyed ?? 0).toBe(0); // still falling
    let destroyed = 0;
    for (let s = 0; s < 8; s += 0.5) destroyed += t.city.disasters.update(0.5)?.destroyed ?? 0;
    expect(destroyed).toBeGreaterThan(0);
    expect(t.city.world.heightAt(c.x, c.z)).toBeLessThan(ground);
  });

  it('a flood needs a shore', () => {
    const { t } = town();
    // Far from any water: the middle of the map's dry land is refused if no water is near.
    const r = t.city.disasters.start('flood', 1024 + 4000, 1024);
    expect(r.error).toMatch(/kıyı/);
  });
});

describe('Eras and heritage', () => {
  it('buildings remember when they were founded; a heritage site raises the land value around it', () => {
    const { t, homes } = town();
    expect(homes.some((b) => (b.born ?? 0) > 0)).toBe(true);
    expect(eraOf(70)).toBe(0);
    expect(eraOf(40)).toBe(1);
    expect(eraOf(15)).toBe(2);
    expect(eraOf(2)).toBe(3);
    const h = homes[0];
    const before = t.city.landValue.valueAt(h.i, h.j);
    t.city.buildings.replace(h.id, { heritage: true });
    t.run(400);
    expect(t.city.landValue.valueAt(h.i, h.j)).toBeGreaterThan(before);
  });
});
