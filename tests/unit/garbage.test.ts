import { describe, expect, it } from 'vitest';
import type { PlacedBuilding } from '../../src/game/entities/building/BuildingRegistry';
import { restoreCity, serializeCity } from '../../src/game/save/CitySave';
import { CitySimulation } from '../../src/game/simulation/CitySimulation';
import { City } from '../../src/game/systems/City';
import { GARBAGE_PER_RESIDENT, GarbageModel } from '../../src/game/systems/Garbage';
import { buildTown, placeNearRoad } from './helpers/town';

const home = (id: number, occupants: number) => ({ id, defId: 'res1_house_a', state: 'active', occupants, zone: 1 }) as unknown as PlacedBuilding;
const site = (id: number, defId: string) => ({ id, defId, state: 'active', occupants: 0, zone: 0 }) as unknown as PlacedBuilding;

describe('Garbage', () => {
  it('is made by residents, taken to a landfill that fills up day by day', () => {
    const g = new GarbageModel();
    const all = [home(1, 1000), site(9, 'landfill')];
    g.update(all, () => true, 10);
    expect(g.stats.produced).toBeCloseTo(1000 * GARBAGE_PER_RESIDENT);
    expect(g.stats.ratio).toBe(1);
    expect(g.fill.get(9)).toBeCloseTo(1000 * GARBAGE_PER_RESIDENT * 10);
    expect(g.isCollected(all[0], true)).toBe(true);
    // Outside a depot's reach: not picked up at all.
    expect(g.isCollected(all[0], false)).toBe(false);
  });

  it('when disposal falls short, only that share of buildings is collected; a full landfill takes nothing', () => {
    const g = new GarbageModel();
    const homes = Array.from({ length: 400 }, (_, k) => home(k + 1, 250));
    const lf = site(9999, 'landfill');
    g.update([...homes, lf], () => true, 1); // 120 t a day, a landfill takes 60
    expect(g.stats.ratio).toBeCloseTo(0.5, 2);
    const share = homes.filter((h) => g.isCollected(h, true)).length / homes.length;
    expect(share).toBeGreaterThan(0.4);
    expect(share).toBeLessThan(0.6);
    g.fill.set(lf.id, 40000);
    g.update([...homes, lf], () => true, 1);
    expect(g.stats.capacity).toBe(0);
    expect(homes.some((h) => g.isCollected(h, true))).toBe(false);
    // An incinerator burns it all, and never fills.
    g.update([...homes, lf, site(10000, 'incinerator')], () => true, 1);
    expect(g.stats.ratio).toBe(1);
    expect(g.fill.get(10000)).toBeUndefined();
  });

  it('a save keeps how full each landfill is', () => {
    const t = buildTown();
    t.city.enableSandbox(); // the landfill opens at 300 people
    expect(placeNearRoad(t.city, 'landfill')).toBe(true);
    const lf = [...t.city.buildings.items.values()].find((b) => b.defId === 'landfill')!;
    t.city.garbage.fill.set(lf.id, 1234.5);
    const data = JSON.parse(JSON.stringify(serializeCity(t.city, t.sim)));
    const loaded = new City(t.city.world);
    restoreCity(loaded, new CitySimulation(loaded, 1, { onStats: () => {}, onMilestone: () => {} }), data, 0, 0);
    expect(loaded.garbage.fill.get(lf.id)).toBe(1234.5);
  });
});
