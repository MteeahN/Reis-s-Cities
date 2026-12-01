import { describe, expect, it } from 'vitest';
import { GRID_CELLS } from '../../src/game/core/config';
import { FARMHOUSE_ID, FIELD_CELLS_PER_FARM, getCrop, PLOW_COST } from '../../src/game/data/farm';
import { ZoneType } from '../../src/game/data/zones';
import { Farms } from '../../src/game/systems/Farms';
import { buildTown, placeNearRoad } from './helpers/town';

const k = (i: number, j: number) => j * GRID_CELLS + i;

describe('Farms', () => {
  it('a field grows only with a farmhouse near, ripens in its crop days and is sown again', () => {
    const f = new Farms();
    f.set([k(100, 100)], 1); // wheat: 6 days
    expect(f.update(1, [], () => 1)).toBe(0);
    expect(f.growth[k(100, 100)]).toBe(0);
    const farm = [{ ci: 105, cj: 100, staff: 1 }];
    const perDay = f.update(1, farm, () => 1);
    expect(perDay).toBeCloseTo((getCrop(1).yield * getCrop(1).price) / getCrop(1).days);
    for (let d = 0; d < 5; d++) f.update(1, farm, () => 1);
    expect(f.growth[k(100, 100)]).toBeLessThan(0.01); // harvested after 6 days and sown again
    expect(f.stats.tonsTotal).toBeCloseTo(getCrop(1).yield);
    // Richer soil grows faster and yields more.
    const rich = new Farms();
    rich.set([k(100, 100)], 1);
    expect(rich.update(1, farm, () => 1.2)).toBeGreaterThan(perDay * 1.4);
  });

  it('a farmhouse tends a limited area; short of workers it tends less; far fields get nothing', () => {
    const f = new Farms();
    const cells: number[] = [];
    for (let j = 95; j < 105; j++) for (let i = 95; i < 115; i++) cells.push(k(i, j));
    f.set(cells, 4);
    f.set([k(150, 150)], 4);
    f.update(0.1, [{ ci: 105, cj: 100, staff: 1 }], () => 1);
    expect(f.care[k(100, 100)]).toBeCloseTo(FIELD_CELLS_PER_FARM / cells.length);
    expect(f.care[k(150, 150)]).toBe(0);
    f.update(0.1, [{ ci: 105, cj: 100, staff: 0.5 }], () => 1);
    expect(f.care[k(100, 100)]).toBeCloseTo((FIELD_CELLS_PER_FARM * 0.5) / cells.length);
    const back = new Farms();
    back.restore(JSON.parse(JSON.stringify(f.serialize())));
    expect(back.crop[k(100, 100)]).toBe(4);
    expect(back.crop[k(150, 150)]).toBe(4);
    expect(back.growth[k(100, 100)]).toBeCloseTo(f.growth[k(100, 100)], 2);
  });

  it('fields go on free flat land only, cost to plow, give way to zoning, and a farmhouse earns from them', () => {
    const t = buildTown({ utilities: true });
    expect(placeNearRoad(t.city, FARMHOUSE_ID)).toBe(true);
    const house = [...t.city.buildings.items.values()].find((b) => b.defId === FARMHOUSE_ID)!;
    // Unzone a patch next to the farmhouse and sow it.
    const patch: number[] = [];
    for (let j = house.j - 6; j <= house.j + 6; j++) for (let i = house.i - 6; i <= house.i + 6; i++) if (i >= 0 && j >= 0) patch.push(k(i, j));
    t.city.setZone(patch, ZoneType.None);
    const free = patch.filter((c) => t.city.fieldAllowed(c % GRID_CELLS, Math.floor(c / GRID_CELLS)));
    expect(free.length).toBeGreaterThan(10);
    const before = t.city.treasury.balance;
    const res = t.city.plowFields(patch, 1);
    expect(res.changed).toBe(free.length);
    expect(before - t.city.treasury.balance).toBe(free.length * PLOW_COST);
    // Zoning over a field takes it.
    t.city.setZone([free[0]], ZoneType.Residential);
    if (t.city.zones.zone[free[0]]) expect(t.city.farms.crop[free[0]]).toBe(0);
    // Workers come; the crop sells.
    t.run(1500);
    expect(house.occupants).toBeGreaterThan(0);
    expect(t.city.economy.rates.farmSales ?? 0).toBeGreaterThan(0);
    expect(t.city.farms.stats.tended).toBeGreaterThan(0);
  });
});
