import { describe, expect, it } from 'vitest';
import { RoadGraph } from '../../src/game/entities/road/RoadGraph';
import { buildJunctionMesh } from '../../src/game/rendering/roads/roadGeometry';
import { RoadRenderer } from '../../src/game/rendering/roads/RoadRenderer';
import { VehicleRenderer } from '../../src/game/rendering/VehicleRenderer';
import { TrafficSignals } from '../../src/game/simulation/traffic/Signals';
import { TrafficModel } from '../../src/game/simulation/traffic/TrafficModel';
import { City } from '../../src/game/systems/City';
import { generateWorld } from '../../src/game/world/generation/generateWorld';
import { World } from '../../src/game/world/World';

describe('Crosswalks on a sloping junction', () => {
  it('lie on the junction surface (no stripes floating above it)', () => {
    const centre = { x: 0, z: 0 };
    const centreY = 10;
    // Four roads arriving 9 m out, each end 0.8 m lower than the centre (a junction on a hill top).
    const ends = [0, 1, 2, 3].map((k) => {
      const a = (k * Math.PI) / 2;
      const tx = Math.cos(a);
      const tz = Math.sin(a);
      return { frame: { x: tx * 9, z: tz * 9, y: 9.2, tx, tz }, width: 10, sidewalk: 2 };
    });
    const m = buildJunctionMesh(centre, centreY, ends, () => 9);
    let n = 0;
    for (let i = 0; i < m.uvs.length / 2; i++) {
      if (m.uvs[i * 2 + 1] !== -3) continue;
      n++;
      const x = m.positions[i * 3];
      const y = m.positions[i * 3 + 1];
      const z = m.positions[i * 3 + 2];
      // The fan's height there: from the road end (9.2 at 9 m) up to the centre.
      const r = Math.max(Math.abs(x), Math.abs(z));
      const surface = 9.2 + (centreY - 9.2) * ((9 - r) / 9);
      expect(Math.abs(y - surface - 0.015)).toBeLessThan(0.02);
    }
    expect(n).toBe(16);
  });
});

type Inner = {
  vehicles: { path: { links: number[] }; s: number; leaving?: boolean; drawn?: unknown }[];
  leave(v: unknown, l: number): boolean;
  launch(o: unknown, taken: null, to: number): { path: { links: number[] }; leaving?: boolean; s: number; speed: number };
  obstacle: { x: number; z: number } | null;
};

/** A street from the map edge (A) through a junction (M) to a dead end (B). */
function town() {
  const g = new RoadGraph();
  const a = g.addNode(100, 500).id;
  const m = g.addNode(500, 500).id;
  const b = g.addNode(800, 500).id;
  const out = g.addEdge(a, m, 'street', { x: 300, z: 500 }, 0);
  const inner = g.addEdge(m, b, 'street', { x: 650, z: 500 }, 0);
  const rr = new RoadRenderer(g, () => 10);
  const traffic = new TrafficModel(g);
  const vr = new VehicleRenderer(traffic, g, rr, new TrafficSignals(g), 50, null);
  vr.entries = [{ x: 100, z: 500 }];
  traffic.route(0, -1);
  // (one frame first: the renderer takes in the road network)
  vr.update(0.05, 1, 450, 500, 400);
  return { g, out, inner, traffic, vr, I: vr as unknown as Inner };
}

describe('Cars leaving town', () => {
  it('drive out to the map edge along the entry road and are gone there', () => {
    const { traffic, vr, I, out, inner } = town();
    const [toB] = traffic.linksOf(inner.id)!;
    const v = I.launch({ path: { links: [toB], startFrac: 0.2, endFrac: 0.9, freight: false }, idx: 0, s: 60, lane: 0, truck: false, color: 0xffffff, model: 0 }, null, 300);
    expect(I.leave(v, toB)).toBe(true);
    expect(v.leaving).toBe(true);
    const last = v.path.links[v.path.links.length - 1];
    expect(traffic.linkEdge[last]).toBe(out.id);
    expect(traffic.linkToNode(last)).toBe([...traffic.linksOf(out.id)!].map((l) => traffic.linkToNode(l)).find((n) => n === out.a));
    vr.update(0.1, 1, 450, 500, 400);
    expect(I.vehicles.includes(v as never)).toBe(true);
    let gone = false;
    for (let k = 0; k < 4000 && !gone; k++) {
      vr.update(0.1, 1, 450, 500, 400);
      gone = !I.vehicles.includes(v as never);
    }
    expect(gone).toBe(true);
  });

  it('a car standing still with nothing ahead does not block the road: it sets off out of town', () => {
    const { traffic, vr, I, inner } = town();
    const [toB] = traffic.linksOf(inner.id)!;
    const v = I.launch({ path: { links: [toB], startFrac: 0.1, endFrac: 0.9, freight: false }, idx: 0, s: 30, lane: 0, truck: false, color: 0xffffff, model: 0 }, null, 300);
    // Its route ends right where it stands.
    v.path.links = [toB];
    (v as unknown as { path: { endFrac: number } }).path.endFrac = 30 / traffic.linkLen[toB];
    v.speed = 0;
    const start = (v as unknown as { drawn: { x: number } }).drawn?.x ?? 530;
    for (let k = 0; k < 200; k++) vr.update(0.1, 1, 450, 500, 400);
    const d = (v as unknown as { drawn?: { x: number } }).drawn;
    // 20 s later it is not standing there: it drove on, set off out of town, or is gone.
    const moved = !!d && Math.abs(d.x - start) > 10;
    expect(moved || v.leaving || !I.vehicles.includes(v as never)).toBe(true);
  });

  it('a household moving away with no car parked outside: its car and the moving van set off', () => {
    const { traffic, vr, I, inner } = town();
    vr.depart({ edge: inner.id, s: 150 });
    for (let k = 0; k < 40; k++) vr.update(0.1, 1, 450, 500, 400);
    const out = I.vehicles.filter((v) => v.leaving) as unknown as { truck: boolean }[];
    expect(out.length).toBe(2);
    expect(out.filter((v) => v.truck).length).toBe(1);
    expect(traffic.linkEdge.length).toBeGreaterThan(0);
  });

  it("traffic stops behind the player's car instead of driving through it", () => {
    const { traffic, vr, I, inner } = town();
    const [toB] = traffic.linksOf(inner.id)!;
    const v = I.launch({ path: { links: [toB], startFrac: 0, endFrac: 0.95, freight: false }, idx: 0, s: 20, lane: 0, truck: false, color: 0xffffff, model: 0 }, null, 300);
    vr.update(0.05, 1, 450, 500, 400);
    // The player's car stands in the lane 60 m along (x = 560).
    I.obstacle = { x: 560, z: (v as unknown as { drawn: { z: number } }).drawn.z };
    for (let k = 0; k < 400; k++) vr.update(0.05, 1, 450, 500, 400);
    const d = (v as unknown as { drawn: { x: number } }).drawn;
    expect(d.x).toBeLessThan(560 - 3.5);
    expect(d.x).toBeGreaterThan(540);
  });
});

describe('Entry road in the ground', () => {
  it('the land beside the highway junction is graded to the road (no wall under it)', () => {
    const city = new City(new World(generateWorld(4242)));
    expect(city.buildEntryRoad()).toBe(true);
    const j = [...city.roads.nodes.values()].find((n) => n.edges.length >= 3)!;
    const h = city.world.heightAt;
    const centre = h(j.x, j.z);
    // A few metres to every side the ground is within a step of the junction (an easy bank, not a cliff).
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      const g = h(j.x + Math.cos(a) * 14, j.z + Math.sin(a) * 14);
      if (g < 0.3) continue; // water
      expect(Math.abs(g - centre)).toBeLessThan(2.5);
    }
  }, 60_000);
});
