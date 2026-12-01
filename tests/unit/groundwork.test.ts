import { describe, expect, it } from 'vitest';
import { GRID_CELLS } from '../../src/game/core/config';
import type { Rotation } from '../../src/game/entities/building/BuildingPlacement';
import { serializeCity, restoreCity } from '../../src/game/save/CitySave';
import { CitySimulation } from '../../src/game/simulation/CitySimulation';
import { City } from '../../src/game/systems/City';
import { generateWorld } from '../../src/game/world/generation/generateWorld';
import { World } from '../../src/game/world/World';
import { buildTown } from './helpers/town';

const data = generateWorld(12345);

describe('Ground work', () => {
  it('a new building levels its lot: no corner of it sticks out of the yard', () => {
    const t = buildTown({ hall: false });
    const city = t.city;
    city.enableSandbox();
    // The sloped lot most worth levelling.
    let best: { i: number; j: number; rot: Rotation; spread: number } | null = null;
    for (let k = 0; k < GRID_CELLS * GRID_CELLS; k++) {
      if (city.zones.zoneable[k] === 0) continue;
      for (const rot of [0, 1, 2, 3] as Rotation[]) {
        const p = city.planBuilding('fire_station', k % GRID_CELLS, Math.floor(k / GRID_CELLS), rot);
        if (p.valid && (!best || p.baseY - p.minY > best.spread)) best = { i: k % GRID_CELLS, j: Math.floor(k / GRID_CELLS), rot, spread: p.baseY - p.minY };
      }
    }
    expect(best).not.toBeNull();
    const b = city.placeBuilding(city.planBuilding('fire_station', best!.i, best!.j, best!.rot))!;
    const f = city.world.field;
    const hs: number[] = [];
    // The lot's inner corners (away from the road and neighbours) are all at one height.
    for (let vj = b.j + 1; vj < b.j + b.d; vj++) for (let vi = b.i + 1; vi < b.i + b.w; vi++) hs.push(f.vertex(vi, vj));
    if (hs.length) expect(Math.max(...hs) - Math.min(...hs)).toBeLessThan(0.02);
    // The building sits on that level ground.
    if (hs.length) expect(Math.abs((b.seat?.y ?? b.baseY) - hs[0])).toBeLessThan(0.6);
    // The generated world itself is untouched.
    const fresh = new World(data);
    expect(fresh.field.heights).not.toBe(city.world.field.heights);
  });

  it('cut trees stay cut in a saved city', () => {
    const t = buildTown({ hall: false });
    const veg = t.city.world.vegetation;
    let at: { x: number; z: number } | null = null;
    for (let x = 300; x < 1800 && !at; x += 40) for (let z = 300; z < 1800 && !at; z += 40) if (veg.countNear(x, z, 5) > 0) at = { x, z };
    expect(at).not.toBeNull();
    const before = veg.objectCount;
    const n = t.city.cutTrees(at!.x, at!.z, 5);
    expect(n).toBeGreaterThan(0);
    expect(veg.objectCount).toBe(before - n);
    const state = JSON.parse(JSON.stringify(serializeCity(t.city, t.sim)));
    const city = new City(new World(data));
    const sim = new CitySimulation(city, 1, { onStats: () => {}, onMilestone: () => {} });
    restoreCity(city, sim, state, t.scheduler.tick, t.scheduler.gameMinutes);
    expect(city.world.vegetation.countNear(at!.x, at!.z, 5)).toBe(0);
    expect(city.treeCuts.size).toBe(t.city.treeCuts.size);
  });
});
