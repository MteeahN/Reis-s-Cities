import { describe, expect, it } from 'vitest';
import { restoreCity, serializeCity } from '../../src/game/save/CitySave';
import { CitySimulation } from '../../src/game/simulation/CitySimulation';
import { City } from '../../src/game/systems/City';
import { Decrees } from '../../src/game/systems/Decrees';
import { buildTown, placeNearRoad } from './helpers/town';

describe('Decrees', () => {
  it('lift approval for their day, cost what they cost, then wait out their cooldown', () => {
    const d = new Decrees();
    let paid = 0;
    const pay = (a: number) => ((paid += a), true);
    expect(d.issue('festival', 10, 1000, pay)).toBeNull();
    expect(paid).toBe(2000);
    expect(d.approvalBonus(10.5)).toBe(8);
    expect(d.approvalBonus(11.5)).toBe(0);
    expect(d.issue('festival', 12, 1000, pay)).toMatch(/gün sonra/);
    expect(d.issue('festival', 20.5, 1000, pay)).toBeNull();
    expect(d.issue('festival', 40, 1000, () => false)).toBe('Yetersiz bütçe');
    expect(d.issue('taxHoliday', 50, 1000, pay)).toBeNull();
    expect(d.taxCut(50.2)).toBe(4);
  });

  it('service budgets scale capacity and upkeep; cuts cost approval', () => {
    const d = new Decrees();
    d.setFunding('police', 50);
    d.setFunding('education', 150);
    expect(d.share('police')).toBe(0.5);
    expect(d.share('highEducation')).toBe(1.5);
    expect(d.fundingApproval()).toBeLessThan(0);
    d.setFunding('police', 10);
    expect(d.funding.get('police')).toBe(50);

    const t = buildTown();
    t.city.enableSandbox();
    expect(placeNearRoad(t.city, 'police_station')).toBe(true);
    t.run(300);
    const station = [...t.city.buildings.items.values()].find((b) => b.defId === 'police_station')!;
    const full = t.city.services.loads.get(station.id)!.capacity;
    t.city.decrees.setFunding('police', 50);
    t.sim.refreshFields();
    expect(t.city.services.loads.get(station.id)!.capacity).toBeCloseTo(full / 2);
  });

  it('a save keeps budgets and decrees', () => {
    const t = buildTown();
    t.city.decrees.setFunding('fire', 120);
    t.city.decrees.issue('imece', 3, 100, () => true);
    const data = JSON.parse(JSON.stringify(serializeCity(t.city, t.sim)));
    const loaded = new City(t.city.world);
    restoreCity(loaded, new CitySimulation(loaded, 1, { onStats: () => {}, onMilestone: () => {} }), data, 0, 0);
    expect(loaded.decrees.funding.get('fire')).toBe(120);
    expect(loaded.decrees.approvalBonus(3.5)).toBe(4);
  });
});
