import { describe, expect, it } from 'vitest';
import { CELL_SIZE } from '../../src/game/core/config';
import { getRoadType } from '../../src/game/data/roads';
import { RoadGraph } from '../../src/game/entities/road/RoadGraph';
import { STRIP_ROWS, buildZoneLots } from '../../src/game/world/zoneStrips';

describe('Zone lots along the roads', () => {
  it('follow a diagonal road: turned with it, from the kerb back, never on a road', () => {
    const g = new RoadGraph();
    const ang = Math.PI / 6;
    const a = g.addNode(800, 1000).id;
    const b = g.addNode(800 + Math.cos(ang) * 240, 1000 - Math.sin(ang) * 240).id;
    g.addEdge(a, b, 'street', { x: 800 + Math.cos(ang) * 120, z: 1000 - Math.sin(ang) * 120 }, 0);
    const lots = buildZoneLots(g, () => true);
    const half = getRoadType('street').width / 2;
    // About one lot per cell of length, both sides, STRIP_ROWS deep.
    expect(lots.length).toBeGreaterThan(Math.floor(240 / CELL_SIZE) * 2 * STRIP_ROWS * 0.8);
    for (const lot of lots) {
      const [p0, p1] = lot.corners;
      // The front edge runs along the road (30°), not along the grid.
      const dir = Math.atan2(-(p1[1] - p0[1]), p1[0] - p0[0]);
      expect(Math.abs(Math.sin(dir - ang))).toBeLessThan(1e-6);
      for (const [x, z] of lot.corners) expect(g.nearestEdge(x, z, 100, true)!.dist).toBeGreaterThan(half - 0.01);
    }
    // The first row starts at the kerb.
    const nearest = Math.min(...lots.map((l) => g.nearestEdge((l.corners[0][0] + l.corners[1][0]) / 2, (l.corners[0][1] + l.corners[1][1]) / 2, 100, true)!.dist));
    expect(nearest).toBeCloseTo(half, 3);
  });

  it('leave junction corners to the nearer road and stop where the land is not zoneable', () => {
    const g = new RoadGraph();
    const m = g.addNode(500, 500).id;
    for (const [x, z] of [[300, 500], [700, 500], [500, 300], [500, 700]]) {
      const o = g.addNode(x, z).id;
      g.addEdge(m, o, 'street', { x: (x + 500) / 2, z: (z + 500) / 2 }, 0);
    }
    const all = buildZoneLots(g, () => true);
    for (const lot of all) {
      const cx = (lot.corners[0][0] + lot.corners[2][0]) / 2;
      const cz = (lot.corners[0][1] + lot.corners[2][1]) / 2;
      expect(g.nearestEdge(cx, cz, 200, true)!.edge.id).toBe(lot.edge);
    }
    expect(buildZoneLots(g, () => false)).toHaveLength(0);
  });
});
