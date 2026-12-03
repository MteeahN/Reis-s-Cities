import { describe, expect, it } from 'vitest';
import { ZoneType } from '../../src/game/data/zones';
import { buildTown, placeNearRoad } from './helpers/town';

describe('Electricity and water need lines and pipes', () => {
  it('a street alone carries neither: homes far from the plant and with no line or pipe go without', () => {
    const t = buildTown({ utilities: false });
    expect(t.city.powerLines.lines.size).toBe(0);
    expect(placeNearRoad(t.city, 'wind_turbine')).toBe(true);
    expect(placeNearRoad(t.city, 'water_tower')).toBe(true);
    t.run(1500);
    const all = [...t.city.buildings.items.values()];
    const plant = all.find((b) => b.defId === 'wind_turbine')!;
    const tower = all.find((b) => b.defId === 'water_tower')!;
    const far = (b: (typeof all)[number], p: (typeof all)[number]) => Math.hypot(b.i - p.i, b.j - p.j) > 8;
    const homes = all.filter((b) => b.zone === ZoneType.Residential && b.state === 'active' && far(b, plant) && far(b, tower));
    expect(homes.length).toBeGreaterThan(0);
    const u = t.city.refreshUtilities(true);
    expect(homes.filter((b) => u.power.has(b.id))).toHaveLength(0);
    expect(homes.filter((b) => u.water.has(b.id))).toHaveLength(0);
  });
});
