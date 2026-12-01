import { describe, expect, it } from 'vitest';
import { getPaint, getProp, PAINTS } from '../../src/game/data/decor';
import { mirrorSpot, rowSpots, scatterSpots, withMirror } from '../../src/game/tools/placement/propLayout';
import { buildTown } from './helpers/town';

describe('Garden layout', () => {
  it('a row lays pieces every spacing metres, turned to run along it', () => {
    const row = rowSpots({ x: 0, z: 0 }, { x: 10, z: 0 }, 2.5, 0);
    expect(row.map((s) => s.x)).toEqual([0, 2.5, 5, 7.5, 10]);
    expect(row[0].rot).toBeCloseTo(0);
    const north = rowSpots({ x: 0, z: 0 }, { x: 0, z: 6 }, 3, 0);
    // Local +x (a hedge's length) turned onto +z: rotation about y of -90°.
    expect(Math.cos(north[0].rot)).toBeCloseTo(0);
    expect(-Math.sin(north[0].rot)).toBeCloseTo(1);
  });

  it('a scatter keeps its pieces apart inside the circle and is the same for the same seed', () => {
    const a = scatterSpots({ x: 50, z: 50 }, 8, 1.5, 10, 42);
    expect(a.length).toBeGreaterThan(5);
    for (const s of a) expect(Math.hypot(s.x - 50, s.z - 50)).toBeLessThanOrEqual(8.001);
    for (let i = 0; i < a.length; i++) for (let j = i + 1; j < a.length; j++) expect(Math.hypot(a[i].x - a[j].x, a[i].z - a[j].z)).toBeGreaterThanOrEqual(1.5);
    expect(scatterSpots({ x: 50, z: 50 }, 8, 1.5, 10, 42)).toEqual(a);
  });

  it('mirrors pieces across the line, turned as in a mirror', () => {
    const s = { x: 3, z: 7, rot: 0.4 };
    const m = mirrorSpot(s, 'z', 10);
    expect(m.x).toBe(17);
    expect(m.z).toBe(7);
    // The piece's +x direction is reflected in x.
    expect(Math.cos(m.rot)).toBeCloseTo(-Math.cos(s.rot));
    expect(Math.sin(m.rot)).toBeCloseTo(Math.sin(s.rot));
    expect(mirrorSpot(s, 'x', 0)).toEqual({ x: 3, z: -7, rot: -0.4 });
    expect(withMirror([s, { x: 10, z: 0, rot: 0 }], 'z', 10)).toHaveLength(3); // the one on the line is not doubled
    expect(withMirror([s], 'z', null)).toHaveLength(1);
  });

  it('a row is placed where it fits, paid for, and undone in one step', () => {
    const t = buildTown();
    // Free land away from the street.
    const y = t.road.a.z + 60;
    const spots = rowSpots({ x: t.road.a.x + 20, z: y }, { x: t.road.a.x + 50, z: y }, 3.5, 0);
    const before = t.city.treasury.balance;
    const res = t.city.placeProps('hedge', spots);
    expect(res.placed).toBeGreaterThan(5);
    expect(before - t.city.treasury.balance).toBe(res.placed * getProp('hedge').cost);
    const count = t.city.props.size;
    expect(t.city.undoLast()).toBeNull();
    expect(t.city.props.size).toBe(count - res.placed);
    expect(t.city.treasury.balance).toBe(before);
    expect(t.city.redoLast()).toBeNull();
    expect(t.city.props.size).toBe(count);
  });

  it('has the new paints and garden pieces', () => {
    expect(PAINTS.length).toBe(15);
    for (const k of ['marble', 'terracotta', 'grass_pavers', 'mulch', 'mosaic', 'meadow', 'cobbles']) expect(PAINTS.some((p) => p.key === k)).toBe(true);
    expect(getPaint(15)?.key).toBe('cobbles');
    for (const id of ['topiary', 'cypress', 'rose_arch', 'big_pot', 'picket_fence', 'stone_wall', 'garden_lamp', 'birdbath', 'pond', 'stepping_stones']) expect(getProp(id).parts.length).toBeGreaterThan(0);
  });
});
