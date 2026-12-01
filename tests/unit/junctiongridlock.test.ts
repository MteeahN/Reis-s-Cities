import { describe, expect, it } from 'vitest';
import { RoadGraph } from '../../src/game/entities/road/RoadGraph';
import { RoadRenderer } from '../../src/game/rendering/roads/RoadRenderer';
import { VehicleRenderer } from '../../src/game/rendering/VehicleRenderer';
import { TrafficSignals } from '../../src/game/simulation/traffic/Signals';
import { TrafficModel } from '../../src/game/simulation/traffic/TrafficModel';

interface V {
  path: { links: number[]; startFrac: number; endFrac: number; freight: boolean };
  idx: number;
  s: number;
  lane: number;
  speed: number;
}

/** Two junctions 24 m apart on a street, each with a branch at a narrow angle (as drawn in the player's city). */
function closeJunctions() {
  const g = new RoadGraph();
  const s = g.addNode(500, 700).id;
  const a = g.addNode(500, 512).id;
  const b = g.addNode(500, 488).id;
  const t = g.addNode(500, 300).id;
  const l = g.addNode(440, 400).id;
  g.addEdge(s, a, 'street', { x: 500, z: 606 }, 0);
  const ab = g.addEdge(a, b, 'street', { x: 500, z: 500 }, 0).id;
  g.addEdge(b, t, 'street', { x: 500, z: 394 }, 0);
  g.addEdge(a, g.addNode(560, 400).id, 'street', { x: 530, z: 456 }, 0);
  g.addEdge(b, l, 'street', { x: 470, z: 444 }, 0);
  const rr = new RoadRenderer(g, () => 10);
  const tm = new TrafficModel(g);
  (tm as unknown as { rebuild(): void }).rebuild();
  const vr = new VehicleRenderer(tm, g, rr, new TrafficSignals(g), 50, null);
  // Links (one per direction of each road): find the one along `from → to`.
  const link = (from: number, to: number) => {
    for (let k = 0; k < tm.linkEdge.length; k++) if (tm.linkFromNode(k) === from && tm.linkToNode(k) === to) return k;
    throw new Error(`no link ${from}→${to}`);
  };
  return { g, rr, tm, vr, s, a, b, t, l, ab, link };
}

function car(links: number[], s: number): V & Record<string, unknown> {
  return { path: { links, startFrac: 0, endFrac: 1, freight: false }, idx: 0, s, lane: 0, speed: 8, truck: false, color: 0, model: 0, prevLane: 0, stopWait: 0, cleared: -1, junctionWait: 0, stall: 0, edge: 0, frac: 0, reverse: false, enter: 0, manoeuvre: null };
}

describe('Close junctions and traffic', () => {
  it('a car waits at the first junction, not in the middle of the shared road, while the next junction is taken', () => {
    const { rr, tm, vr, s, a, b, t, l, ab, link } = closeJunctions();
    expect(rr.isSwallowed(ab)).toBe(true);
    const r = vr as unknown as { vehicles: V[]; move(dt: number): void };
    const up = [link(s, a), link(a, b), link(b, t)];
    // 20 m before the lower junction surface.
    const me = car(up, tm.linkLen[up[0]] - rr.setbackAt(a, tm.linkEdge[up[0]]) - 20);
    // Another car is turning in from the branch at the upper junction, and stays there for a while.
    const other = car([link(l, b), link(b, a), link(a, s)], tm.linkLen[link(l, b)] - rr.setbackAt(b, tm.linkEdge[link(l, b)]) + 1);
    other.speed = 0;
    // Every road is in view (vehicles off-screen are dropped).
    (vr as unknown as { visibleEdges: Set<number> }).visibleEdges = new Set(tm.linkEdge);
    r.vehicles.push(me, other);
    for (let k = 0; k < 40; k++) {
      other.s = tm.linkLen[link(l, b)] - rr.setbackAt(b, tm.linkEdge[link(l, b)]) + 1; // still crossing
      other.speed = 0;
      r.move(0.1);
    }
    // Four seconds on: it waits before the lower junction (still on its own road, at its stop line).
    expect(me.idx).toBe(0);
    expect(me.speed).toBeLessThan(0.5);
    expect(me.s).toBeLessThan(tm.linkLen[up[0]] - rr.setbackAt(a, tm.linkEdge[up[0]]));
    // The upper junction clears: it drives through both without stopping in between.
    r.vehicles.splice(r.vehicles.indexOf(other), 1);
    let stoppedOnShared = false;
    for (let k = 0; k < 120 && me.idx < 2; k++) {
      r.move(0.1);
      if (me.idx === 1 && me.speed < 0.5) stoppedOnShared = true;
    }
    expect(me.idx).toBe(2);
    expect(stoppedOnShared).toBe(false);
  });
});
