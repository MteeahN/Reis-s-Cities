import { describe, expect, it } from 'vitest';
import { getBuilding } from '../../src/game/data/buildings';
import { CAR_PARKS } from '../../src/game/data/carParks';

describe('Car parks', () => {
  it('are built empty: no parked cars in their models', () => {
    for (const id of Object.keys(CAR_PARKS)) {
      const cars = getBuilding(id).model.filter((p) => p.shape === 'box' && Math.abs(p.size[2] - 1.8) < 0.01 && p.size[0] >= 4);
      expect(cars, id).toHaveLength(0);
    }
  });

  it('have bays on the lot, apart from each other, each reached from the entrance at the front', () => {
    for (const [id, layout] of Object.entries(CAR_PARKS)) {
      const [w, d] = getBuilding(id).footprint;
      const ends = layout.bays.map((way) => way[way.length - 1]);
      for (const way of layout.bays) {
        // In through the front (road side), every waypoint on the lot.
        expect(way[0][1], id).toBeGreaterThan(d * 4 - 1.5);
        for (const [x, z] of way) {
          expect(Math.abs(x), id).toBeLessThan(w * 4);
          expect(Math.abs(z), id).toBeLessThan(d * 4);
        }
      }
      for (let i = 0; i < ends.length; i++) for (let k = i + 1; k < ends.length; k++) expect(Math.hypot(ends[i][0] - ends[k][0], ends[i][1] - ends[k][1]), id).toBeGreaterThan(2.3);
      expect(layout.bays.length > 0 || !!layout.inside, id).toBe(true);
    }
  });
});
