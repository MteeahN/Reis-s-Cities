import { describe, expect, it } from 'vitest';
import { ZoneType } from '../../src/game/data/zones';
import { buildTown, placeNearRoad } from './helpers/town';

describe('Electricity and water run along the streets', () => {
  it('homes on a street with a turbine and a water tower are served without any line or pipe', () => {
    const t = buildTown({ utilities: false });
    expect(t.city.powerLines.lines.size).toBe(0);
    expect(placeNearRoad(t.city, 'wind_turbine')).toBe(true);
    expect(placeNearRoad(t.city, 'water_tower')).toBe(true);
    t.run(1500);
    const homes = [...t.city.buildings.items.values()].filter((b) => b.zone === ZoneType.Residential && b.state === 'active');
    expect(homes.length).toBeGreaterThan(0);
    const u = t.city.refreshUtilities(true);
    expect(homes.filter((b) => u.power.has(b.id)).length).toBeGreaterThan(0);
    expect(homes.filter((b) => u.water.has(b.id)).length).toBeGreaterThan(0);
  });
});
