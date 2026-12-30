import { describe, expect, it } from 'vitest';
import { CELL_SIZE, GRID_CELLS } from '../../src/game/core/config';
import { getProp, PAINT_RES } from '../../src/game/data/decor';
import { getRoadType } from '../../src/game/data/roads';
import { ZoneType } from '../../src/game/data/zones';
import type { Rotation } from '../../src/game/entities/building/BuildingPlacement';
import type { P2 } from '../../src/game/entities/road/curve';
import { layoutYard } from '../../src/game/rendering/yardLayout';
import { CitySimulation } from '../../src/game/simulation/CitySimulation';
import { findCourtyards, MAX_YARD } from '../../src/game/simulation/Courtyards';
import { City } from '../../src/game/systems/City';
import { planRoad, type Anchor } from '../../src/game/tools/placement/RoadPlanner';
import { generateWorld } from '../../src/game/world/generation/generateWorld';
import { World } from '../../src/game/world/World';

const N = GRID_CELLS;
const worldData = generateWorld(12345);

/** A city block: four streets round w × h metres, zoned, with demand held high for `steps` growth steps. */
function block(w: number, h: number, steps: number, zone: ZoneType = ZoneType.Residential) {
  const city = new City(new World(worldData));
  const x0 = 960;
  const z0 = 960;
  const corners: P2[] = [{ x: x0, z: z0 }, { x: x0 + w, z: z0 }, { x: x0 + w, z: z0 + h }, { x: x0, z: z0 + h }];
  const snap = (p: P2): Anchor => {
    for (const n of city.roads.nodes.values()) if (Math.hypot(n.x - p.x, n.z - p.z) < 1) return { kind: 'node', nodeId: n.id, point: { x: n.x, z: n.z } } as Anchor;
    return { kind: 'free', point: p } as Anchor;
  };
  corners.forEach((a, n) => {
    const plan = planRoad(city.roads, snap(a), snap(corners[(n + 1) % 4]), null, getRoadType('street'), city.plannerWorld, 1e9);
    expect(plan.errors).toEqual([]);
    city.buildRoad(plan);
  });
  city.setZone([...city.zones.zoneable.keys()].filter((k) => city.zones.zoneable[k] > 0), zone);
  const sim = new CitySimulation(city, 1, { onStats: () => {}, onMilestone: () => {} });
  const inner = sim as unknown as { demand: Record<string, number>; stats: unknown; maxPopulation: number };
  inner.maxPopulation = 5000;
  city.maxPopulation = 5000;
  for (let t = 0; t < steps; t++) {
    Object.assign(inner.demand, { residential: 100, commercial: 100, industrial: 100 });
    inner.stats = { total: 3000 };
    sim.growth(t);
  }
  inner.stats = null;
  const i0 = x0 / CELL_SIZE;
  const j0 = z0 / CELL_SIZE;
  const within = (k: number) => k % N > i0 && k % N < i0 + w / CELL_SIZE && Math.floor(k / N) > j0 && Math.floor(k / N) < j0 + h / CELL_SIZE;
  return { city, sim, within };
}

describe('Shared yards inside blocks', { timeout: 30_000 }, () => {
  it('the inside of a block no street reaches becomes one shared garden, not buildings', () => {
    const { city, within } = block(112, 128, 1500);
    const yards = city.courtyards().filter((y) => y.cells.every(within));
    expect(yards).toHaveLength(1);
    expect(yards[0].kind).toBe('garden');
    expect(yards[0].cells.length).toBeGreaterThan(20);
    for (const k of yards[0].cells) {
      expect(city.occupancy.building[k]).toBe(0);
      expect(city.occupancy.road[k]).toBe(0);
    }
    for (const b of city.buildings.items.values()) expect(city.roadAccessOf(b)).toBe(true);
    // Its neighbours know it.
    for (const id of yards[0].buildings) expect(city.yardOf(id)).toBeDefined();
  });

  it('a street drawn into the block takes the yard away', () => {
    const { city, within } = block(112, 128, 1500);
    expect(city.courtyards().filter((y) => y.cells.every(within))).toHaveLength(1);
    const version = city.yardsVersion;
    const plan = planRoad(city.roads, { kind: 'free', point: { x: 1016, z: 1000 } } as Anchor, { kind: 'free', point: { x: 1016, z: 1050 } } as Anchor, null, getRoadType('street'), city.plannerWorld, 1e9);
    city.buildRoad(plan);
    const k = Math.floor(1024 / CELL_SIZE) * N + Math.floor(1016 / CELL_SIZE);
    expect(city.yardAt(k)).toBeUndefined();
    expect(city.yardsVersion).toBeGreaterThan(version);
  });

  it('shops share a paved courtyard and industry has none', () => {
    const shops = block(112, 128, 1500, ZoneType.Commercial);
    expect(shops.city.courtyards().filter((y) => y.cells.every(shops.within)).map((y) => y.kind)).toEqual(['plaza']);
    const works = block(112, 128, 1500, ZoneType.Industrial);
    expect(works.city.courtyards()).toEqual([]);
  });

  it('raises the land value of the homes that share it', () => {
    const { city, sim } = block(112, 128, 1500);
    const recompute = () => (sim as unknown as { recomputeFields(): void }).recomputeFields();
    const y = city.courtyards()[0];
    const homes = y.buildings.map((id) => city.buildings.items.get(id)!);
    const value = () => homes.reduce((s, b) => s + city.landValue.averageOver(b.cells, city.landValue.value), 0) / homes.length;
    recompute();
    const withYard = value();
    const real = city.courtyards.bind(city);
    city.courtyards = () => [];
    recompute();
    expect(withYard - value()).toBeGreaterThan(3);
    city.courtyards = real;
  });

  it('open fields and half-built blocks are no yard', () => {
    const { city } = block(112, 128, 6);
    expect(city.courtyards()).toEqual([]);
    const all = findCourtyards({ hasRoad: () => false, buildingAt: (i, j) => (i === 5 || j === 5 || i === 40 || j === 40 ? 1 + ((i + j) % 9) : 0), isOpenGround: (i, j) => i > 5 && j > 5 && i < 40 && j < 40, zoneOf: () => ZoneType.Residential });
    expect(35 * 35).toBeGreaterThan(MAX_YARD);
    expect(all).toEqual([]);
  });

  it('is laid out inside its own ground: nothing overlaps, always the same', () => {
    const { city } = block(112, 128, 1500);
    const y = city.courtyards()[0];
    const a = layoutYard(y);
    expect(layoutYard(y)).toEqual(a);
    const cells = new Set(y.cells);
    expect(a.paint).toHaveLength(y.cells.length * 16);
    for (const [k] of a.paint) expect(cells.has(Math.floor(Math.floor(k / PAINT_RES) / 4) * N + Math.floor((k % PAINT_RES) / 4))).toBe(true);
    expect(a.props.some((p) => p.defId === 'bench')).toBe(true);
    expect(a.props.some((p) => p.defId === 'garden_tree')).toBe(true);
    expect(a.props.some((p) => p.defId === 'slide')).toBe(true);
    a.props.forEach((p, n) => {
      expect(cells.has(Math.floor(p.z / CELL_SIZE) * N + Math.floor(p.x / CELL_SIZE))).toBe(true);
      for (const o of a.props.slice(n + 1)) expect(Math.hypot(o.x - p.x, o.z - p.z)).toBeGreaterThanOrEqual(getProp(p.defId).radius + getProp(o.defId).radius - 1e-6);
    });
  });
});

describe('Buildings behind buildings', { timeout: 30_000 }, () => {
  it('a building cannot be placed right behind another, nor close one in', () => {
    const { city } = block(112, 128, 0);
    city.enableSandbox();
    const plan = (j: number) => city.planBuilding('res1_house_a', 126, j, 2 as Rotation);
    let j = 120;
    while (!plan(j).valid && j < 130) j++;
    // One cell back from the kerb still faces the street, until something stands in front of it.
    const back = plan(j + 1);
    expect(back.valid).toBe(true);
    const front = city.placeBuilding(plan(j))!;
    expect(plan(j + 1).errors).toEqual(['Ön cephe bir yola bakmalı (R ile döndürün)']);
    city.demolishBuilding(front.id);
    city.placeBuilding(plan(j + 1));
    expect(plan(j).errors).toEqual(['Arkadaki binanın yola çıkışını kapatır']);
  });

  it('back buildings in an older save make way for a yard, with half their price back', () => {
    const { city } = block(112, 128, 1500);
    const y = city.courtyards()[0];
    // Boxed in: a home facing the back of a street house (the old rule let it stand).
    const front = city.buildings.items.get(y.buildings[0])!;
    const k = y.cells.find((c) => city.occupancy.building[c - N] !== 0 && city.occupancy.building[c - N + 1] !== 0 && y.cells.includes(c + 1) && y.cells.includes(c + N) && y.cells.includes(c + N + 1))!;
    expect(front && k).toBeTruthy();
    const b = city.buildings.create({ defId: 'res1_house_a', i: k % N, j: Math.floor(k / N), rot: 2, w: 1, d: 1, baseY: 0, minY: 0, cost: 1000, zone: ZoneType.Residential, level: 1, state: 'active', tint: 0, sinceTick: 0, style: 'modern' });
    city.occupancy.setBuilding(b.id, b.cells);
    expect(city.roadAccessOf(b)).toBe(false);
    const before = city.buildings.items.size;
    const money = city.treasury.balance;
    expect(city.openBackRows()).toEqual({ turned: 0, removed: 1, refund: 500 });
    expect(city.buildings.items.size).toBe(before - 1);
    expect(city.treasury.balance).toBe(money + 500);
    expect(city.yardAt(k)).toBeDefined();
    expect(city.openBackRows().removed).toBe(0);
  });
});
