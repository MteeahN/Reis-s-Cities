/**
 * How cars use the car parks: where the bays are and the way in to each, in
 * the building's own frame (metres from the lot centre; +z is the front, the
 * road side). A waypoint is [x, z, heading] with the heading as the direction
 * the car faces there ([dx, dz]). Cars drive in through the entrance along
 * the waypoints and stop in a bay; leaving, they back out the same way.
 * Multi-storey and underground car parks take cars inside (`inside`).
 */
export type Waypoint = [number, number, number, number];

export interface CarParkLayout {
  /** For each bay: the way in, the last waypoint being the bay itself. */
  bays: Waypoint[][];
  /** Cars drive into the building and are inside (decks, underground): the way in. */
  inside?: Waypoint[];
  /** Metres the way in goes down (an underground ramp). */
  sink?: number;
}

const S: [number, number] = [0, -1]; // facing in (away from the road)
const N: [number, number] = [0, 1]; // facing the road
const E: [number, number] = [1, 0];
const W: [number, number] = [-1, 0];
const wp = (x: number, z: number, d: [number, number]): Waypoint => [x, z, d[0], d[1]];

/** Open car park (2×2): two rows of five bays, the entry lane through the middle of the front row. */
function openLot(): Waypoint[][] {
  const bays: Waypoint[][] = [];
  const entry = wp(0, 7.0, S);
  const aisle = wp(0, 1.4, S);
  for (const x of [-5, -2.5, 0, 2.5, 5]) {
    // Back row, nose in: from the aisle, curve over and down into the bay.
    const side = x === 0 ? 0 : Math.sign(x);
    if (side === 0) bays.push([entry, aisle, wp(0, -4.2, S)]);
    else bays.push([entry, aisle, wp(x * 0.55, -0.4, side > 0 ? E : W), wp(x, -4.2, S)]);
  }
  for (const x of [-5, -2.5, 2.5, 5]) {
    // Front row, nose in towards the road: along the aisle, then up into the bay.
    const side = Math.sign(x);
    bays.push([entry, aisle, wp(x - side * 1.6, -0.6, side > 0 ? E : W), wp(x, 4.2, N)]);
  }
  return bays;
}

/** Small car park (1×2): parallel bays either side of a central aisle. */
function smallLot(): Waypoint[][] {
  const bays: Waypoint[][] = [];
  const entry = wp(0, 7.0, S);
  for (const z of [-5.1, 0.1, 5.3]) {
    for (const x of [-2.45, 2.45]) {
      if (z > 5) {
        bays.push([entry, wp(x, z - 0.6, S)]);
        continue;
      }
      bays.push([entry, wp(0, z + 4, S), wp(x, z, S)]);
    }
  }
  return bays;
}

export const CAR_PARKS: Record<string, CarParkLayout> = {
  parking_lot: { bays: openLot() },
  parking_small: { bays: smallLot() },
  // In by the barrier and under the first deck, to the ramp tower.
  parking_garage: { bays: [], inside: [wp(3.3, 7.4, S), wp(3.3, 1.2, S), wp(5.2, -3, S)] },
  // In by the height bar and down the ramp.
  parking_underground: { bays: [], inside: [wp(5, 7.4, S), wp(5, 2, S), wp(5, -1.8, S)], sink: 3 },
};
