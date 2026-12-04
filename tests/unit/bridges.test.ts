import { describe, expect, it } from 'vitest';
import { WATER_LEVEL } from '../../src/game/core/config';
import { BRIDGE_STYLES, getBridgeStyle, type BridgeStyle } from '../../src/game/data/bridges';
import { getRoadType } from '../../src/game/data/roads';
import { RoadGraph } from '../../src/game/entities/road/RoadGraph';
import { bridgeSpans, buildBridge, type BridgeRun, type RunPoint } from '../../src/game/rendering/bridges/bridgeGeometry';
import { commitRoad, planRoad, planUpgrade, type Anchor, type PlannerWorld } from '../../src/game/tools/placement/RoadPlanner';

const free = (x: number, z: number): Anchor => ({ kind: 'free', point: { x, z } });
const BUDGET = 1e9;
const city = getRoadType('city');
/** A river from x = 840 to x = 840 + w. */
const river = (w: number): PlannerWorld => ({
  heightAt: (x) => (x > 840 && x < 840 + w ? WATER_LEVEL - 4 : WATER_LEVEL + 6),
  isCellUnlocked: () => true,
  buildingAt: () => 0,
});

describe('bridge models — planning', () => {
  it('builds the selected model over water and charges for it', () => {
    const g = new RoadGraph();
    const w = river(200);
    const plain = planRoad(g, free(760, 800), free(1120, 800), null, city, w, BUDGET, 'beam');
    const susp = planRoad(g, free(760, 800), free(1120, 800), null, city, w, BUDGET, 'brooklyn');
    expect(plain.errors).toEqual([]);
    expect(susp.errors).toEqual([]);
    expect(susp.bridge).toBe('brooklyn');
    expect(susp.cost).toBeGreaterThan(plain.cost);
    commitRoad(g, susp);
    expect([...g.edges.values()].every((e) => e.bridge === 'brooklyn')).toBe(true);
  });

  it('roads that do not cross water get no bridge model', () => {
    const g = new RoadGraph();
    const p = planRoad(g, free(700, 800), free(820, 800), null, city, river(100), BUDGET, 'bosphorus');
    expect(p.errors).toEqual([]);
    expect(p.bridge).toBeUndefined();
  });

  it('each model has the spans it can cross', () => {
    const g = new RoadGraph();
    const narrow = planRoad(g, free(800, 800), free(900, 800), null, city, river(30), BUDGET, 'bosphorus');
    expect(narrow.errors.some((e) => e.includes(getBridgeStyle('bosphorus').name))).toBe(true);
    const wide = planRoad(g, free(700, 800), free(1100, 800), null, city, river(200), BUDGET, 'stone_arch');
    expect(wide.errors.some((e) => e.includes('en fazla'))).toBe(true);
  });

  it('towers and arches must cross in a straight line', () => {
    const g = new RoadGraph();
    const bent = planRoad(g, free(760, 800), free(1120, 800), { x: 940, z: 900 }, city, river(200), BUDGET, 'cable_stayed');
    expect(bent.errors.some((e) => e.includes('düz'))).toBe(true);
    const beam = planRoad(g, free(760, 800), free(1120, 800), { x: 940, z: 900 }, city, river(200), BUDGET, 'beam');
    expect(beam.errors.filter((e) => e.includes('düz'))).toEqual([]);
  });

  it('a bridge can be rebuilt as another model in renew mode', () => {
    const g = new RoadGraph();
    const w = river(120);
    commitRoad(g, planRoad(g, free(760, 800), free(1040, 800), null, city, w, BUDGET, 'beam'));
    const e = [...g.edges.values()][0];
    const up = planUpgrade(g, e, city, w, BUDGET, 'asphalt', 'steel_arch');
    expect(up.errors).toEqual([]);
    expect(up.toBridge).toBe('steel_arch');
    expect(up.cost).toBeGreaterThan(0);
    g.setBridge(e.id, 'steel_arch');
    expect(planUpgrade(g, e, city, w, BUDGET, 'asphalt', 'steel_arch').valid).toBe(false);
  });
});

describe('bridge models — saved with the road', () => {
  it('serializes, loads, splits and undoes with the bridge model', () => {
    const g = new RoadGraph();
    const a = g.addNode(0, 0);
    const b = g.addNode(200, 0);
    const e = g.addEdge(a.id, b.id, 'city', { x: 100, z: 0 }, 1000);
    e.bridge = 'bosphorus';
    const data = g.serialize();
    expect(data.edges[0].br).toBe('bosphorus');
    const h = RoadGraph.deserialize(data);
    expect([...h.edges.values()][0].bridge).toBe('bosphorus');
    const { left, right } = h.splitEdge([...h.edges.keys()][0], 0.5);
    expect(left.bridge).toBe('bosphorus');
    expect(right.bridge).toBe('bosphorus');
    const before = g.serialize();
    g.setBridge(e.id, 'cable_stayed');
    expect(g.edges.get(e.id)!.bridge).toBe('cable_stayed');
    g.applySnapshot(before);
    expect(g.edges.get(e.id)!.bridge).toBe('bosphorus');
  });
});

/** A straight road over a river of width w at deck height 4.5 m. */
function straightRun(style: BridgeStyle, w: number): BridgeRun {
  const points: RunPoint[] = [];
  const cum: number[] = [];
  const total = w + 80;
  for (let s = 0; s <= total; s += 4) {
    const wet = s > 40 && s < 40 + w;
    const y = wet || (s > 20 && s < 60 + w) ? WATER_LEVEL + 4.6 : WATER_LEVEL + 3;
    points.push({ x: 500 + s, z: 500, y, tx: 1, tz: 0, g: wet ? WATER_LEVEL - 5 : WATER_LEVEL + 2.8 });
    cum.push(s);
  }
  return { style, points, cum, length: cum[cum.length - 1], width: 12, median: 0 };
}

function extent(run: BridgeRun) {
  const parts = buildBridge(run);
  let maxY = -Infinity;
  let verts = 0;
  let finite = true;
  for (const list of parts.values()) {
    for (const geo of list) {
      const p = geo.getAttribute('position');
      verts += p.count;
      for (let i = 0; i < p.count; i++) {
        const y = p.getY(i);
        if (!Number.isFinite(p.getX(i)) || !Number.isFinite(y) || !Number.isFinite(p.getZ(i))) finite = false;
        maxY = Math.max(maxY, y);
      }
    }
  }
  return { parts, maxY, verts, finite };
}

describe('bridge models — geometry', () => {
  it('finds the span over the water', () => {
    const spans = bridgeSpans(straightRun('beam', 200));
    expect(spans.length).toBe(1);
    expect(spans[0].wet).toBe(true);
    expect(spans[0].to - spans[0].from).toBeGreaterThanOrEqual(200);
  });

  it.each(BRIDGE_STYLES.map((s) => s.id))('%s builds a whole structure', (style) => {
    const { parts, maxY, verts, finite } = extent(straightRun(style, 200));
    expect(finite).toBe(true);
    expect(verts).toBeGreaterThan(100);
    const deck = WATER_LEVEL + 4.6;
    if (style === 'brooklyn' || style === 'bosphorus' || style === 'cable_stayed' || style === 'steel_arch') {
      // Towers, pylons or arches stand well above the road.
      expect(maxY).toBeGreaterThan(deck + 14);
      expect(parts.get('cable')?.length ?? 0).toBeGreaterThan(10);
    } else {
      expect(maxY).toBeLessThan(deck + 3);
    }
    if (style === 'brooklyn' || style === 'stone_arch') expect(parts.get('stone')?.length ?? 0).toBeGreaterThan(0);
  });
});
