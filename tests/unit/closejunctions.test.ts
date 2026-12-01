import { describe, expect, it } from 'vitest';
import { RoadGraph } from '../../src/game/entities/road/RoadGraph';
import { RoadRenderer } from '../../src/game/rendering/roads/RoadRenderer';

/** Zebra crossings in a junction mesh (each is a quad marked UV.y = −3). */
function crossings(rr: RoadRenderer, nodeId: number): number {
  const data = (rr as unknown as { junctionMesh(id: number): { uvs: number[] } | null }).junctionMesh(nodeId);
  if (!data) return 0;
  let n = 0;
  for (let k = 1; k < data.uvs.length; k += 2) if (data.uvs[k] === -3) n++;
  return n / 4;
}

describe('Junctions close together', () => {
  it('a short road between two junctions is shared by them: no stub of road and no crossings on it', () => {
    const g = new RoadGraph();
    const s = g.addNode(500, 700).id;
    const a = g.addNode(500, 512).id;
    const b = g.addNode(500, 488).id;
    const t = g.addNode(500, 300).id;
    const r = g.addNode(560, 400).id;
    const l = g.addNode(440, 400).id;
    g.addEdge(s, a, 'street', { x: 500, z: 606 }, 0);
    const ab = g.addEdge(a, b, 'street', { x: 500, z: 500 }, 0).id;
    const bt = g.addEdge(b, t, 'street', { x: 500, z: 394 }, 0).id;
    // Narrow-angle branches: up-right from the lower junction, up-left from the upper one.
    g.addEdge(a, r, 'street', { x: 530, z: 456 }, 0);
    g.addEdge(b, l, 'street', { x: 470, z: 444 }, 0);
    const rr = new RoadRenderer(g, () => 10);
    expect(rr.isSwallowed(ab)).toBe(true);
    expect(rr.isSwallowed(bt)).toBe(false);
    // Each junction takes half of it, so their surfaces meet in the middle.
    expect(rr.setbackAt(a, ab)).toBeCloseTo(rr.setbackAt(b, ab), 3);
    expect(rr.setbackAt(a, ab) + rr.setbackAt(b, ab)).toBeGreaterThan(23);
    // Crossings on the roads leading away, none on the shared one.
    expect(crossings(rr, a)).toBe(2);
    expect(crossings(rr, b)).toBe(2);
  });

  it('junctions far enough apart keep the road between them, with its crossings', () => {
    const g = new RoadGraph();
    const s = g.addNode(500, 700).id;
    const a = g.addNode(500, 560).id;
    const b = g.addNode(500, 440).id;
    const t = g.addNode(500, 300).id;
    g.addEdge(s, a, 'street', { x: 500, z: 630 }, 0);
    const ab = g.addEdge(a, b, 'street', { x: 500, z: 500 }, 0).id;
    g.addEdge(b, t, 'street', { x: 500, z: 370 }, 0);
    g.addEdge(a, g.addNode(650, 560).id, 'street', { x: 575, z: 560 }, 0);
    g.addEdge(b, g.addNode(350, 440).id, 'street', { x: 425, z: 440 }, 0);
    const rr = new RoadRenderer(g, () => 10);
    expect(rr.isSwallowed(ab)).toBe(false);
    expect(crossings(rr, a)).toBe(3);
  });
});
