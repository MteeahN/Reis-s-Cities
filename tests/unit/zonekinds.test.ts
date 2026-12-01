import { describe, expect, it } from 'vitest';
import { GRID_CELLS } from '../../src/game/core/config';
import { ZONE_KINDS, zonedTemplates } from '../../src/game/data/buildings';
import { ZoneType } from '../../src/game/data/zones';
import { restoreCity, serializeCity } from '../../src/game/save/CitySave';
import { CitySimulation } from '../../src/game/simulation/CitySimulation';
import { City } from '../../src/game/systems/City';
import { buildTown } from './helpers/town';

const kind = (id: string) => ZONE_KINDS.findIndex((k) => k.id === id);

describe('Finer zone types', () => {
  it('each type keeps to its own buildings; apartments and malls start a level up', () => {
    for (const id of ['houses', 'rows', 'apartments', 'shops', 'malls']) {
      const k = ZONE_KINDS[kind(id)];
      const t = zonedTemplates(k.zone, 1, undefined, { kind: kind(id) });
      expect(t.length, id).toBeGreaterThan(0);
      for (const b of t) expect(k.test(b.id), `${id}: ${b.id}`).toBe(true);
    }
    expect(zonedTemplates(ZoneType.Residential, 1, undefined, { kind: kind('apartments') }).every((b) => (b.level ?? 1) >= 2)).toBe(true);
    // A kind of another zone does not narrow this one.
    expect(zonedTemplates(ZoneType.Industrial, 1, undefined, { kind: kind('houses') }).length).toBe(zonedTemplates(ZoneType.Industrial, 1).length);
  });

  it('a street zoned for apartments grows only apartments; the type survives a save', () => {
    const t = buildTown();
    const cells: number[] = [];
    for (let k = 0; k < GRID_CELLS * GRID_CELLS; k++) if (t.city.zones.zone[k] === ZoneType.Residential) cells.push(k);
    for (const b of [...t.city.buildings.items.values()]) if (b.zone) t.city.removeGrowable(b.id);
    t.city.setZone(cells, ZoneType.Residential, undefined, { kind: kind('apartments') });
    t.run(1500);
    const homes = [...t.city.buildings.items.values()].filter((b) => b.zone === ZoneType.Residential);
    expect(homes.length).toBeGreaterThan(0);
    for (const b of homes) expect(ZONE_KINDS[kind('apartments')].test(b.defId), b.defId).toBe(true);
    const data = JSON.parse(JSON.stringify(serializeCity(t.city, t.sim)));
    const loaded = new City(t.city.world);
    restoreCity(loaded, new CitySimulation(loaded, 1, { onStats: () => {}, onMilestone: () => {} }), data, 0, 0);
    expect(loaded.districtKind[cells[0]]).toBe(kind('apartments'));
  });
});
