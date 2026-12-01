import { describe, expect, it } from 'vitest';
import { GRID_CELLS } from '../../src/game/core/config';
import { ZoneType } from '../../src/game/data/zones';
import { targetDemand } from '../../src/game/simulation/Demand';
import { Metro, METRO_STATION_ID, TUNNEL_COST } from '../../src/game/simulation/Metro';
import { buildTown, placeNearRoad } from './helpers/town';

function townWithStations() {
  const t = buildTown();
  t.city.enableSandbox();
  // Shops at the east end of the street, homes elsewhere.
  const east: number[] = [];
  for (let k = 0; k < GRID_CELLS * GRID_CELLS; k++) if (t.city.zones.zone[k] === ZoneType.Residential && (k % GRID_CELLS) * 8 > t.road.b.x - 90) east.push(k);
  t.city.setZone(east, ZoneType.Commercial);
  expect(placeNearRoad(t.city, METRO_STATION_ID)).toBe(true);
  // A second station far along the street.
  let second = false;
  for (let i = Math.floor((t.road.b.x - 40) / 8); i > 0 && !second; i--)
    for (let j = Math.floor(t.road.a.z / 8) - 2; j <= Math.floor(t.road.a.z / 8) + 2 && !second; j++)
      for (const rot of [0, 1, 2, 3] as const) {
        const p = t.city.planBuilding(METRO_STATION_ID, i, j, rot);
        if (p.valid) {
          t.city.placeBuilding(p);
          second = true;
          break;
        }
      }
  expect(second).toBe(true);
  const ids = [...t.city.buildings.items.values()].filter((b) => b.defId === METRO_STATION_ID).map((b) => b.id);
  return { t, ids };
}

describe('Metro', () => {
  it('a line is dug between working stations, paid by the metre of tunnel, and closing it pays half back', () => {
    const { t, ids } = townWithStations();
    t.run(300); // stations finish building
    expect(t.city.planMetroLine([ids[0]]).error).toMatch(/iki istasyon/);
    const plan = t.city.planMetroLine(ids);
    expect(plan.error).toBeNull();
    expect(plan.cost).toBe(Math.round(Metro.length(ids.map((id) => t.city.stationPos(id))) * TUNNEL_COST));
    const res = t.city.buildMetroLine(ids);
    expect(res.error).toBeNull();
    expect(t.city.metro.lines.size).toBe(1);
    const back = t.city.removeMetroLine(res.line!);
    expect(back).toBe(Math.round(plan.cost * 0.5));
    expect(t.city.metro.lines.size).toBe(0);
  });

  it('homes near the stations ride it to the jobs the line reaches; riders pay fares and leave the roads', () => {
    const { t, ids } = townWithStations();
    t.run(300);
    t.city.buildMetroLine(ids);
    t.run(2000);
    expect(t.city.metro.ridersPerDay).toBeGreaterThan(0);
    const home = [...t.city.buildings.items.values()].find((b) => b.zone === ZoneType.Residential && t.city.metro.shareOf(b.id) > 0)!;
    expect(home).toBeDefined();
    const s = t.city.transitShareOf(home.id);
    expect(s.work).toBeGreaterThanOrEqual(s.metro);
    expect(t.city.economy.rates.transitFares).toBeGreaterThan(0);
    // The lines are kept in the save.
    const saved = JSON.parse(JSON.stringify(t.city.metro.serialize()));
    const m = new Metro();
    m.restore(saved);
    expect([...m.lines.values()][0].stations).toEqual(ids);
  });
});

describe('Airport', () => {
  it('visitors flying in raise the demand for shops and offices', () => {
    const base = { population: 3000, labor: 1800, housingCapacity: 3200, commercialJobs: 360, industrialJobs: 500, totalJobs: 1800, commercialUnlocked: true, industrialUnlocked: true, officeUnlocked: true, officeJobs: 150, educatedLabor: 600 };
    const without = targetDemand(base);
    const withVisitors = targetDemand({ ...base, visitors: 1500 });
    expect(withVisitors.commercial).toBeGreaterThan(without.commercial);
    expect(withVisitors.office).toBeGreaterThan(without.office);
  });

  it('a staffed airport carries passengers and earns fees', () => {
    const t = buildTown();
    t.city.enableSandbox();
    expect(placeNearRoad(t.city, 'airport')).toBe(true);
    t.run(2500);
    const a = [...t.city.buildings.items.values()].find((b) => b.defId === 'airport')!;
    expect(a.state).toBe('active');
    expect(a.occupants).toBeGreaterThan(0);
    expect(t.city.airport?.passengers ?? 0).toBeGreaterThan(0);
    expect(t.city.economy.rates.airportFees ?? 0).toBeGreaterThan(0);
  });
});
