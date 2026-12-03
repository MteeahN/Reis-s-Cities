import { describe, expect, it } from 'vitest';
import { getRoadType } from '../../src/game/data/roads';
import { planRoad } from '../../src/game/tools/placement/RoadPlanner';
import { buildTown, placeNearRoad } from './helpers/town';

describe('A road over a building', () => {
  it('pulls the building down when it is built', () => {
    const t = buildTown({ hall: false });
    t.city.enableSandbox();
    expect(placeNearRoad(t.city, 'fire_station')).toBe(true);
    const b = [...t.city.buildings.items.values()].find((x) => x.defId === 'fire_station')!;
    // A street straight across its lot.
    const cx = (b.i + b.w / 2) * 8;
    const cz = (b.j + b.d / 2) * 8;
    const plan = planRoad(t.city.roads, { kind: 'free', point: { x: cx - 60, z: cz } }, { kind: 'free', point: { x: cx + 60, z: cz } }, null, getRoadType('street'), t.city.plannerWorld, 1e9);
    expect(plan.buildings).toContain(b.id);
    expect(plan.valid).toBe(true);
    expect(t.city.buildRoad(plan)).not.toBeNull();
    expect(t.city.buildings.items.has(b.id)).toBe(false);
  });
});
