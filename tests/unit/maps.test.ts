import { describe, expect, it } from 'vitest';
import { GRID_CELLS, WATER_LEVEL } from '../../src/game/core/config';
import { MAPS } from '../../src/game/data/maps';
import { City } from '../../src/game/systems/City';
import { generateWorld } from '../../src/game/world/generation/generateWorld';
import { mapPreview } from '../../src/game/world/generation/mapPreview';
import { World } from '../../src/game/world/World';

describe('Ready-made maps', () => {
  it('each map has its own share of water and woods, and the classic map is the default', () => {
    const p = Object.fromEntries(MAPS.map((m) => [m.id, mapPreview(777, m.id, 'natural', 48)]));
    expect(mapPreview(777, 'river', 'natural', 48).pixels).toEqual(p.river.pixels);
    // The sea maps hold the most water; the plains the least; the highlands are the least flat.
    for (const sea of ['coast', 'bay', 'delta']) expect(p[sea].water).toBeGreaterThan(p.river.water);
    expect(p.bay.water).toBeGreaterThan(p.coast.water);
    expect(p.plains.water).toBeLessThan(p.river.water);
    expect(p.lakes.water).toBeGreaterThan(p.plains.water);
    expect(p.highlands.flat).toBeLessThan(p.plains.flat);
    // Starting cover: a cleared field has no woods on the map, a forest a lot more.
    expect(mapPreview(777, 'river', 'clear', 48).forest).toBe(0);
    expect(mapPreview(777, 'river', 'forest', 48).forest).toBeGreaterThan(p.river.forest * 1.5);
  });

  it('every map leaves dry land in the middle and the highway can reach it', () => {
    for (const m of MAPS) {
      const data = generateWorld(4242, () => {}, { map: m.id, cover: 'clear' });
      expect(data.map).toBe(m.id);
      const verts = GRID_CELLS + 1;
      const mid = Math.floor(GRID_CELLS / 2);
      expect(data.heights[mid * verts + mid], m.id).toBeGreaterThan(WATER_LEVEL + 2);
      const city = new City(new World(data));
      expect(city.buildEntryRoad(), m.id).toBeTruthy();
      // A cleared field: trees only outside the playable map.
      if (m.id === 'river') {
        const v = data.vegetation;
        let inside = 0;
        for (let k = 0; k < v.count; k++) if (v.species[k] !== 2) inside++;
        expect(inside).toBe(0);
      }
    }
  }, 120_000);
});
