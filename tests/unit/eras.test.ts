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
