import { describe, expect, it } from 'vitest';
import { buildingCapacity, getBuilding, knownBuilding } from '../../src/game/data/buildings';
import { parseShaped, shapedId } from '../../src/game/data/shapes';
import { ZoneType } from '../../src/game/data/zones';
import { buildTown } from './helpers/town';

describe('Hand-shaped buildings', () => {
  it('a shape lives in the model id; more storeys, a bigger lot or wings hold more people', () => {
    const id = shapedId('res2_apt_s', { floors: 5, variant: 2, size: [2, 1], wings: 'L' });
    expect(parseShaped(id)).toEqual({ base: 'res2_apt_s', shape: { floors: 5, variant: 2, size: [2, 1], wings: 'L' } });
    expect(shapedId('res2_apt_s', {})).toBe('res2_apt_s');
    const base = getBuilding('res2_apt_s');
    const taller = getBuilding(shapedId('res2_apt_s', { floors: 6 }));
    expect(taller.residents).toBe(base.residents * 2);
    expect(getBuilding(shapedId('res2_apt_s', { size: [2, 1] })).residents).toBe(base.residents * 2);
    expect(getBuilding(shapedId('res2_apt_s', { variant: 3 })).residents).toBe(base.residents);
    // Houses have a back yard for wings; a block filling its lot gives up its last cell to them.
    expect(buildingCapacity(getBuilding(shapedId('res1_house_d', { wings: 'U' })))).toBeGreaterThan(buildingCapacity(getBuilding('res1_house_d')));
    const deeper = shapedId('res2_apt_l', { size: [2, 3] });
    expect(buildingCapacity(getBuilding(shapedId('res2_apt_l', { size: [2, 3], wings: 'U' })))).toBeGreaterThan(buildingCapacity(getBuilding('res2_apt_l')));
    expect(getBuilding(deeper).footprint).toEqual([2, 3]);
    expect(knownBuilding(id)).toBe(true);
    expect(knownBuilding('nothing@f3')).toBe(false);
  });

  it('adding a storey is paid, holds more, stops growing on its own and can be undone; a new look is free', () => {
    const t = buildTown();
    t.run(1500);
    t.city.enableSandbox();
    const home = [...t.city.buildings.items.values()].find((b) => b.zone === ZoneType.Residential && b.state === 'active' && !b.heritage)!;
    const def = getBuilding(home.defId);
    const before = buildingCapacity(def);
    const plan = t.city.planReshape(home.id, { floors: def.spec!.floors + 1 })!;
    if (plan.error === 'Bu tür bina daha yükseğe çıkamaz') return;
    expect(plan.error).toBeNull();
    expect(plan.price).toBeGreaterThan(0);
    expect(t.city.reshapeBuilding(home.id, { floors: def.spec!.floors + 1 })).toBeNull();
    expect(buildingCapacity(getBuilding(home.defId))).toBeGreaterThan(before);
    expect(t.sim.levelBlockers(home)[0]).toMatch(/Elle biçimlendirildi/);
    expect(t.city.undoLast()).toBeNull();
    expect(home.defId).toBe(def.id);
    const look = t.city.planReshape(home.id, { variant: 2 })!;
    expect(look.error).toBeNull();
    expect(look.price).toBe(0);
    t.city.reshapeBuilding(home.id, { variant: 2 });
    expect(parseShaped(home.defId).shape.variant).toBe(2);
    expect(t.sim.levelBlockers(home).some((m) => /Elle/.test(m))).toBe(false);
  });

  it('a wider lot takes free ground beside the building and keeps it facing the road', () => {
    const t = buildTown();
    t.run(600);
    t.city.enableSandbox();
    let done = false;
    for (const b of [...t.city.buildings.items.values()]) {
      if (b.zone !== ZoneType.Residential || b.state !== 'active' || b.free) continue;
      const [w, d] = getBuilding(b.defId).footprint;
      const plan = t.city.planReshape(b.id, { size: [w + 1, d] })!;
      if (plan.error) {
        expect(plan.error).toMatch(/arsa|Parsel|kullanımda|biçimlendirilebilir/);
        continue;
      }
      const cells = b.cells.length;
      expect(t.city.reshapeBuilding(b.id, { size: [w + 1, d] })).toBeNull();
      expect(b.cells.length).toBe(cells + d);
      expect(getBuilding(b.defId).footprint).toEqual([w + 1, d]);
      for (const k of b.cells) expect(t.city.occupancy.buildingAt(k % 256, Math.floor(k / 256))).toBe(b.id);
      expect(t.city.roadAccessOf(b)).toBe(true);
      done = true;
      break;
    }
    expect(done).toBe(true);
  });
});
