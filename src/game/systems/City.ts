import { archStyleAt, archStyleIndex, type ArchStyle } from '../data/styles';
import { Metro, METRO_STATION_ID, TUNNEL_COST } from '../simulation/Metro';
import { Farms, type Farmhouse } from './Farms';
import { FARMHOUSE_ID, MAX_FIELD_SLOPE, PLOW_COST } from '../data/farm';
import type { StoryRun } from './Story';
import type { ChallengeRules } from '../data/challenges';
import { careerStyles, careerTitle } from '../data/stories';
import type { ChallengeRun } from './Challenge';
import { buildingCapacity, FLOOR_RANGE, growablePrice, HEIGHT_LIMITS, storeysOfSpec, type DistrictRules } from '../data/buildings';
import { MAX_LOT, parseShaped, shapedId, type BuildingShape } from '../data/shapes';
import { CELL_SIZE, GRID_CELLS, WATER_LEVEL, START_TILES, TILE_CELLS, WORLD_SIZE, TILES_PER_SIDE } from '../core/config';
import { LINE_TYPES, type LineKind } from '../data/infrastructure';
import { UtilityLines } from '../entities/infra/UtilityLines';
import { bezierTangent, sampleBezier, type P2 } from '../entities/road/curve';
import { nodeSurfaceHeight, roadProfile } from '../rendering/roads/roadGeometry';
import { ServiceCoverage } from '../simulation/Services';
import { computeUtilities, type UtilityResult } from '../simulation/Utilities';
import { getBuilding, storeysOf, zonedTemplates, type BuildingDef } from '../data/buildings';
import type { BridgeStyle } from '../data/bridges';
import { getRoadType, type RoadSurface, type RoadTypeDef } from '../data/roads';
import { getZone, ZoneType, type ZoneKind } from '../data/zones';
import { footprintCells, frontCells, frontStep, hasRoadAccess, MAX_FOUNDATION_DROP, planBuilding, type BuildingPlan, type FreeSpot, type PlacementWorld, type Rotation } from '../entities/building/BuildingPlacement';
import { BuildingRegistry, type GroundSeat, type PlacedBuilding } from '../entities/building/BuildingRegistry';
import { RoadGraph, type RoadEdge } from '../entities/road/RoadGraph';
import { LandValueMap, waterProximity } from '../simulation/LandValue';
import { findCourtyards, type Courtyard } from '../simulation/Courtyards';
import { MAX_LOT_SLOPE, roadFacings, type Lot, type LotWorld } from '../simulation/LotFinder';
import { Population } from '../simulation/Population';
import { ATTACH_RADIUS, TrafficModel, type Attach } from '../simulation/traffic/TrafficModel';
import { commitRoad, planRoad, planUpgrade, type Anchor, type PlannerWorld, type RoadPlan, type UpgradePlan } from '../tools/placement/RoadPlanner';
import { commitRoundabout, planRoundabout, type RoundaboutPlan } from '../tools/placement/Roundabout';
import { findRoute, relaxCorners, simplifyRoute, smoothPieces, type RoutePiece } from './HighwayRoute';
import { Occupancy } from '../world/Occupancy';
import type { World } from '../world/World';
import { ZoneMap } from '../world/ZoneMap';
import { Economy } from './Economy';
import { Treasury } from './Treasury';
import type { LedgerCategory } from './Treasury';
import { Petitions } from './Petitions';
import { Exports } from './Exports';
import { ParkingModel } from '../simulation/Parking';
import { BUS_PRICE, DEPOT_BUSES, DEPOT_ID, MAX_BUSES, STOP_COST, Transit } from '../simulation/Transit';
import { GarbageModel } from './Garbage';
import { Decrees } from './Decrees';
import { UndoHistory, type CellZoning, type PlacedProp, type Spot, type UndoEntry } from './UndoHistory';
import { getPaint, getProp, isPropId, PAINT_RES, PAINT_STEP } from '../data/decor';
import { LOCALE, tr } from '../../i18n';

export const DEMOLISH_REFUND = 0.5;
export const MIN_LINE_LENGTH = 8;

export interface LinePlan {
  kind: LineKind;
  a: P2;
  b: P2;
  length: number;
  cost: number;
  weeklyMaintenance: number;
  valid: boolean;
  errors: string[];
}

/**
 * The player-built city: road network, zones, buildings, cell occupancy,
 * population, land value and the treasury. All changes go through here so
 * money, occupancy, zones and vegetation always stay consistent.
 */
/** What one application of the terrain brush does. */
export type TerrainOp = 'raise' | 'lower' | 'flatten' | 'smooth' | 'pond' | 'canal' | 'beach' | 'hill' | 'mountain' | 'erode';
/** Earth moving price (₺ per m³). */
export const TERRAIN_PRICE = 0.5;
const TERRAIN_MIN = -8;
const TERRAIN_MAX = 220;

export class City {
  readonly roads = new RoadGraph();
  readonly buildings = new BuildingRegistry();
  readonly occupancy = new Occupancy();
  readonly zones = new ZoneMap();
  readonly treasury = new Treasury();
  readonly economy = new Economy(this.treasury);
  readonly population = new Population();
  /** Fields and their crops. */
  readonly farms = new Farms();
  /** Metro lines (stations are buildings). */
  readonly metro = new Metro();

  /** Airport traffic today (null: no working airport). */
  airport: { passengers: number; visitors: number } | null = null;

  /** Where a working metro station stands (null: gone, being built or abandoned). */
  stationPos(id: number): { x: number; z: number } | null {
    const b = this.buildings.items.get(id);
    if (!b || b.defId !== METRO_STATION_ID || b.state !== 'active') return null;
    return { x: (b.i + b.w / 2) * CELL_SIZE + (b.ox ?? 0), z: (b.j + b.d / 2) * CELL_SIZE + (b.oz ?? 0) };
  }

  /** What a metro line through these stations would cost, or why it can't be built. */
  planMetroLine(stations: number[]): { length: number; cost: number; error: string | null } {
    const pos = stations.map((id) => this.stationPos(id));
    const length = Metro.length(pos);
    const cost = Math.round(length * TUNNEL_COST);
    if (stations.length < 2 || new Set(stations).size < 2) return { length, cost, error: tr('En az iki istasyon seçin') };
    if (pos.some((p) => !p)) return { length, cost, error: tr('Seçilen istasyonlardan biri çalışmıyor') };
    if (!this.treasury.canAfford(cost)) return { length, cost, error: tr('Yetersiz bütçe') };
    return { length, cost, error: null };
  }

  /** Digs a metro line through the stations in order (tunnel paid by the metre). */
  buildMetroLine(stations: number[]): { line: number | null; error: string | null } {
    const plan = this.planMetroLine(stations);
    if (plan.error) return { line: null, error: plan.error };
    this.treasury.spend(plan.cost, 'infra');
    return { line: this.metro.addLine(stations).id, error: null };
  }

  /** Closes a metro line; half the tunnel price comes back. */
  removeMetroLine(id: number): number {
    const l = this.metro.lines.get(id);
    if (!l) return 0;
    const refund = Math.round(Metro.length(l.stations.map((s) => this.stationPos(s))) * TUNNEL_COST * 0.5);
    this.metro.removeLine(id);
    this.treasury.refund(refund, 'infra');
    return refund;
  }

  /** Share of a home's work and shop trips by bus or metro (either may take a trip). */
  transitShareOf(id: number): { work: number; shop: number; bus: number; metro: number } {
    const bus = this.transit.shareOf(id);
    const m = this.metro.shareOf(id);
    return { work: Math.min(0.8, 1 - (1 - bus.work) * (1 - m)), shop: Math.min(0.8, 1 - (1 - bus.shop) * (1 - m)), bus: bus.work, metro: m };
  }
  private fertilityCache: Float32Array | null = null;

  /**
   * Sows fields (crop 0: clears them). A field needs free, flat, unlocked
   * land: no road, building, zoning or water. Each new field cell costs
   * PLOW_COST. Returns how many cells changed and why some could not be sown.
   */
  plowFields(cells: Iterable<number>, crop: number): { changed: number; cost: number; error: string | null } {
    const ok: number[] = [];
    let blocked = 0;
    let fresh = 0;
    for (const k of cells) {
      if (k < 0 || k >= GRID_CELLS * GRID_CELLS) continue;
      if (crop === 0) {
        if (this.farms.crop[k]) ok.push(k);
        continue;
      }
      const i = k % GRID_CELLS;
      const j = Math.floor(k / GRID_CELLS);
      if (!this.fieldAllowed(i, j)) {
        blocked++;
        continue;
      }
      if (!this.farms.crop[k]) fresh++;
      ok.push(k);
    }
    const cost = fresh * PLOW_COST;
    if (cost > 0 && !this.treasury.canAfford(cost)) return { changed: 0, cost, error: tr('Yetersiz bütçe') };
    if (cost > 0) this.treasury.spend(cost, 'infra');
    const changed = this.farms.set(ok, crop);
    this.yardsDirty = true;
    return { changed, cost, error: blocked && !changed ? tr('Tarla için düz, boş ve bölgesiz arazi gerekir') : null };
  }

  /** Can this cell be a field: unlocked, dry, flat, and free of roads, buildings and zoning? */
  fieldAllowed(i: number, j: number): boolean {
    const k = j * GRID_CELLS + i;
    const g = this.world.grid;
    return this.world.isCellUnlocked(i, j) && g.isBuildable(i, j) && !g.isWater(i, j) && g.slope[k] <= MAX_FIELD_SLOPE && !this.occupancy.road[k] && !this.occupancy.building[k] && !this.zones.zone[k];
  }

  /** Removes fields from cells a road, building or zoning has taken. */
  cleanFields(): void {
    this.farms.clearWhere((k) => !!this.occupancy.road[k] || !!this.occupancy.building[k] || !!this.zones.zone[k]);
  }

  /**
   * Soil fertility of a cell (0.3–1.3): moister ground and river plains are
   * richer, slopes poorer, and pollution spoils the crop.
   */
  fertility(k: number): number {
    if (!this.fertilityCache) {
      const f = new Float32Array(GRID_CELLS * GRID_CELLS);
      const shape = this.world.shape;
      for (let c = 0; c < f.length; c++) {
        const x = ((c % GRID_CELLS) + 0.5) * CELL_SIZE;
        const z = (Math.floor(c / GRID_CELLS) + 0.5) * CELL_SIZE;
        const river = shape.riverDistance(x, z) < 220 ? 0.15 : 0;
        f[c] = 0.9 + shape.moisture(x, z) * 0.6 + river - this.world.grid.slope[c] * 1.5;
      }
      this.fertilityCache = f;
    }
    const i = k % GRID_CELLS;
    const j = Math.floor(k / GRID_CELLS);
    const pollution = this.landValue.pollutionAt(i, j);
    return Math.max(0.3, Math.min(1.3, this.fertilityCache[k] * (1 - Math.min(0.6, pollution / 150))));
  }

  /** Farmhouses that work the fields: where they stand and how staffed they are. */
  farmhouses(): Farmhouse[] {
    const out: Farmhouse[] = [];
    for (const b of this.buildings.items.values()) {
      if (b.defId !== FARMHOUSE_ID || b.state !== 'active') continue;
      const workers = getBuilding(b.defId).workers;
      out.push({ ci: b.i + Math.floor(b.w / 2), cj: b.j + Math.floor(b.d / 2), staff: workers > 0 ? Math.min(1, b.occupants / workers) : 1 });
    }
    return out;
  }
  /** The challenge this city is played as (null: a free game). */
  challenge: ChallengeRun | null = null;
  /** Zones a challenge forbids drawing. */
  readonly bannedZones = new Set<number>();

  /**
   * Plays the city as a challenge: its rules take effect (zone bans, no
   * loans); a new city also starts with the challenge's money.
   */
  startChallenge(run: ChallengeRun, fresh: boolean): void {
    this.challenge = run;
    this.applyRules(run.def.rules, fresh);
  }

  /** Plays the city as a story (its rules as for a challenge). */
  startStory(run: StoryRun, fresh: boolean): void {
    this.story = run;
    this.applyRules(run.def.rules, fresh);
  }

  /** Career mode: the mayor's main style; other styles open as the city grows. */
  career: { mainStyle: ArchStyle; title: number } | null = null;
  /** The story this city is played as (null: none). */
  story: StoryRun | null = null;

  /** Styles that may be used now (career: the ones the mayor's title has opened; else all). */
  styleAllowed(style: ArchStyle): boolean {
    if (!this.career) return true;
    return careerStyles(this.career.mainStyle, careerTitle(this.population.totals().total).index).includes(style);
  }

  private applyRules(r: ChallengeRules, fresh: boolean): void {
    this.bannedZones.clear();
    for (const z of r.banZones ?? []) this.bannedZones.add(z);
    this.economy.loansBlocked = !!r.noLoans;
    if (fresh && r.budget !== undefined) this.treasury.restore(r.budget, { ...this.treasury.spent }, { ...this.treasury.refunded });
  }
  readonly landValue: LandValueMap;
  readonly powerLines = new UtilityLines('power');
  readonly pipes = new UtilityLines('pipe');
  readonly services = new ServiceCoverage();
  readonly traffic = new TrafficModel(this.roads);
  /** Bus stops and lines. */
  readonly transit = new Transit(this.roads);
  /** Citizen petitions and the residents' trust in the mayor. */
  readonly petitions = new Petitions();
  /** Surplus utilities sold to the neighbouring towns. */
  readonly exports = new Exports();
  /** Cars and parking spaces per road (who parks where, fines). */
  readonly parking = new ParkingModel(this.roads);
  /** Garbage made, collected and disposed of (landfills fill up). */
  readonly garbage = new GarbageModel();
  /** The mayor's decrees and the service budgets. */
  readonly decrees = new Decrees();
  /** Latest utility network solution (recomputed when infrastructure changes). */
  utilities: UtilityResult;
  private utilitiesDirty = true;
  /** Cells under streets (not motorways or raised roads): cables and pipes run along them. */
  /** Highest population reached (kept in sync by the simulation; drives unlocks). */
  maxPopulation = 0;
  /** Sandbox (creative) mode: unlimited money, every tool and all land unlocked. */
  sandbox = false;
  /**
   * Where the intercity highway meets the map edges: the city's links to the
   * outside world. Immigrants, visitors and freight arrive through them.
   * Empty only for cities saved before the highway existed (no connection rule).
   */
  entries: P2[] = [];
  /** End of the link road from the highway junction into the city (where the first streets start). */
  entryLink: P2 | null = null;
  /** First outside connection (null: none). */
  get entry(): P2 | null {
    return this.entries[0] ?? null;
  }
  private outsideCache: Set<number> | null = null;
  /** Undo / redo of hand-placed buildings. */
  readonly undo = new UndoHistory();
  /** False while undo/redo replays an entry, so it is not recorded again. */
  private recording = true;
  /** Final height of every heightfield vertex the player reshaped (saved with the city). */
  readonly terrainEdits = new Map<number, number>();
  /** Bumped whenever the land is reshaped. */
  terrainVersion = 0;
  private terrainStroke: { label: string; before: Map<number, number>; balance: number } | null = null;
  /** Ground paint per PAINT_STEP texel (0: none; see PAINTS). */
  readonly paint = new Uint8Array(PAINT_RES * PAINT_RES);
  /** Bumped whenever the paint changes. */
  paintVersion = 0;
  private paintStroke: { label: string; before: Map<number, number>; balance: number } | null = null;
  readonly props = new Map<number, PlacedProp>();
  private nextPropId = 1;
  private readonly propListeners = new Set<() => void>();
  /** Set by an edit that put everything back (nothing to undo). */
  private discardEdit = false;
  /** Architectural style painted on each cell (index into ARCH_STYLES; 0 = modern). */
  readonly districtStyle = new Uint8Array(GRID_CELLS * GRID_CELLS);
  /** Wealth homes are built for, per cell (0 mixed, 1 modest, 2 middle, 3 wealthy). */
  readonly districtWealth = new Uint8Array(GRID_CELLS * GRID_CELLS);
  /** Height limit per cell (index into HEIGHT_LIMITS: 0 none, 1 low, 2 mid-rise). */
  readonly districtHeight = new Uint8Array(GRID_CELLS * GRID_CELLS);
  /** Finer zone type per cell (index into ZONE_KINDS; 0 any). */
  readonly districtKind = new Uint8Array(GRID_CELLS * GRID_CELLS);
  private utilityListeners = new Set<(u: UtilityResult) => void>();
  readonly plannerWorld: PlannerWorld;
  readonly placementWorld: PlacementWorld;
  readonly lotWorld: LotWorld;

  constructor(readonly world: World) {
    this.landValue = new LandValueMap(waterProximity((i, j) => world.grid.isWater(i, j)));
    this.buildings.onChange((c) => {
      for (const b of c.removed) {
        this.traffic.invalidateBuilding(b.id);
        if (!this.buildings.items.has(b.id)) this.garbage.forget(b.id);
      }
      // A new building clears the decorations on its lot.
      if (c.added.length) this.clearPropsWhere((p) => c.added.some((b) => p.x >= b.i * CELL_SIZE && p.x < (b.i + b.w) * CELL_SIZE && p.z >= b.j * CELL_SIZE && p.z < (b.j + b.d) * CELL_SIZE));
    });
    this.plannerWorld = {
      heightAt: world.heightAt,
      isCellUnlocked: world.isCellUnlocked,
      buildingAt: (i, j) => this.occupancy.buildingAt(i, j),
    };
    this.placementWorld = {
      vertexHeight: (i, j) => world.field.vertex(i, j),
      isCellUnlocked: world.isCellUnlocked,
      isWater: (i, j) => world.grid.isWater(i, j),
      hasRoad: (i, j) => this.occupancy.hasRoad(i, j),
      buildingAt: (i, j) => this.occupancy.buildingAt(i, j),
    };
    this.lotWorld = {
      zoneAt: (i, j) => this.zones.get(i, j),
      hasRoad: (i, j) => this.occupancy.hasRoad(i, j),
      buildingAt: (i, j) => this.occupancy.buildingAt(i, j),
      isBuildable: (i, j) => world.grid.isBuildable(i, j) && world.isCellUnlocked(i, j),
      vertexHeight: (i, j) => world.field.vertex(i, j),
      rulesAt: (i, j) => this.rulesAt(i, j),
    };

    this.traffic.transitShare = (id) => this.transitShareOf(id);
    // Buildings are drawn up to the kerb of the road in front of them.
    this.buildings.snapper = (i, j, w, d, rot) => this.roadSnap(i, j, w, d, rot);
    this.buildings.seater = (defId, i, j, w, d) => {
      this.gradeLot(i, j, w, d);
      return this.groundSeat(defId, i, j, w, d);
    };
    this.roads.onChange((c) => {
      this.outsideCache = null;
      // A new road clears the decorations on its way.
      if (c.added.length && this.props.size) {
        const added = new Set(c.added);
        this.clearPropsWhere((p) => {
          const hit = this.roads.nearestEdge(p.x, p.z, getProp(p.defId).radius, true);
          return !!hit && added.has(hit.edge.id);
        });
      }

      for (const id of c.removed) {
        this.occupancy.clearRoad(id);
        // Land that is no longer near any road loses its (empty) zoning.
        const lost = this.zones.removeEdge(id).filter((k) => this.occupancy.building[k] === 0);
        if (lost.length) this.zones.set(lost, ZoneType.None, () => false);
      }
      for (const id of c.added) {
        const e = this.roads.edges.get(id);
        if (!e) continue;
        const type = getRoadType(e.typeId);
        this.occupancy.setRoad(id, e.poly.points, type.width);
        this.resnapNear(e);
        // Raised roads have no street frontage.
        if (type.zoneable && !this.roads.isElevated(e)) this.zones.addEdge(id, e.poly.points, type.width);
        this.clearVegetationAlong(e);
      }
      // Road cells can't be zoned: clear zoning under roads, refresh the lot index.
      const underRoad: number[] = [];
      for (let k = 0; k < GRID_CELLS * GRID_CELLS; k++) {
        if (this.zones.zone[k] && this.occupancy.road[k] > 0) underRoad.push(k);
      }
      if (underRoad.length) this.zones.set(underRoad, ZoneType.None, () => false);
    });

    this.utilities = computeUtilities([], this.powerLines.cells, this.pipes.cells);
    const dirty = () => (this.utilitiesDirty = this.yardsDirty = true);
    this.roads.onChange(dirty);
    world.unlock.onChange(() => (this.yardsDirty = true));
    this.powerLines.onChange(dirty);
    this.pipes.onChange(dirty);
    this.buildings.onChange(dirty);

    this.buildings.onChange((c) => {
      const cells: number[] = [];
      for (const b of c.removed) for (const k of b.cells) cells.push(k);
      for (const b of c.added) for (const k of b.cells) cells.push(k);
      for (const k of cells) this.zones.refresh(k, this.isCellFree(k));
      this.zones.touch(cells);
    });
  }

  private isCellFree(k: number): boolean {
    return this.occupancy.building[k] === 0 && this.occupancy.road[k] === 0;
  }

  private clearVegetationAlong(e: RoadEdge): void {
    const half = getRoadType(e.typeId).width / 2 + 2;
    const pts = e.poly.points;
    let minX = Infinity;
    let minZ = Infinity;
    let maxX = -Infinity;
    let maxZ = -Infinity;
    for (const p of pts) {
      minX = Math.min(minX, p.x);
      minZ = Math.min(minZ, p.z);
      maxX = Math.max(maxX, p.x);
      maxZ = Math.max(maxZ, p.z);
    }
    this.world.vegetation.clearWhere(minX - half, minZ - half, maxX + half, maxZ + half, (x, z) => {
      for (let k = 1; k < pts.length; k++) {
        const a = pts[k - 1];
        const b = pts[k];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const l2 = dx * dx + dz * dz || 1;
        const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / l2));
        if (Math.hypot(x - (a.x + dx * t), z - (a.z + dz * t)) < half) return true;
      }
      return false;
    });
  }

  /** Clears the trees under a building (all the cells it covers). */
  private clearVegetationOf(b: PlacedBuilding): void {
    if (!b.free) return this.clearVegetationRect(b.i, b.j, b.w, b.d);
    const is = b.cells.map((k) => k % GRID_CELLS);
    const js = b.cells.map((k) => Math.floor(k / GRID_CELLS));
    const i0 = Math.min(...is);
    const j0 = Math.min(...js);
    this.clearVegetationRect(i0, j0, Math.max(...is) - i0 + 1, Math.max(...js) - j0 + 1);
  }

  /** Trees the player cut down (vegetation ids): kept in saves, they stay gone. */
  readonly treeCuts = new Set<number>();

  /** Fells every tree within `r` metres of (x, z) (demolish tool, trees only). Free; returns how many. */
  cutTrees(x: number, z: number, r: number): number {
    const ids = this.world.vegetation.idsNear(x, z, r);
    for (const id of ids) this.treeCuts.add(id);
    return this.world.vegetation.removeIds(ids);
  }

  /** Puts back the trees cut in a saved city. */
  restoreTreeCuts(ids: number[]): void {
    for (const id of ids) if (Number.isInteger(id)) this.treeCuts.add(id);
    this.world.vegetation.removeIds(this.treeCuts);
  }

  private clearVegetationRect(i: number, j: number, w: number, d: number): void {
    this.world.vegetation.clearWhere(i * CELL_SIZE - 1, j * CELL_SIZE - 1, (i + w) * CELL_SIZE + 1, (j + d) * CELL_SIZE + 1, () => true);
  }

  // ---------------------------------------------------------------- utilities

  /** Is a building's garbage picked up (a depot reaches it) and taken away (disposal has room)? */
  garbageCollected(b: PlacedBuilding): boolean {
    return this.garbage.isCollected(b, this.services.average('garbage', b.cells) >= 0.3);
  }

  /** Re-solves power/water/sewage networks if anything changed (or when forced). */
  refreshUtilities(force = false): UtilityResult {
    if (this.utilitiesDirty || force) {
      this.utilitiesDirty = false;
      // Only power lines and water pipes carry: a building needs a line / pipe within reach.
      this.utilities = computeUtilities(this.buildings.items.values(), this.powerLines.cells, this.pipes.cells);
      this.utilityListeners.forEach((l) => l(this.utilities));
    }
    return this.utilities;
  }

  onUtilities(fn: (u: UtilityResult) => void): () => void {
    this.utilityListeners.add(fn);
    return () => this.utilityListeners.delete(fn);
  }

  linesOf(kind: LineKind): UtilityLines {
    return kind === 'power' ? this.powerLines : this.pipes;
  }

  /** Validates a straight power line / pipe segment. */
  planLine(kind: LineKind, a: P2, b: P2): LinePlan {
    const type = LINE_TYPES[kind];
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    const errors: string[] = [];
    if (length < MIN_LINE_LENGTH) errors.push(tr`Hat çok kısa (en az ${MIN_LINE_LENGTH} m)`);
    const steps = Math.max(1, Math.ceil(length / 4));
    let outside = false;
    let locked = false;
    for (let s = 0; s <= steps; s++) {
      const x = a.x + ((b.x - a.x) * s) / steps;
      const z = a.z + ((b.z - a.z) * s) / steps;
      if (x < 0 || z < 0 || x > WORLD_SIZE || z > WORLD_SIZE) outside = true;
      else if (!this.world.isCellUnlocked(Math.floor(x / CELL_SIZE), Math.floor(z / CELL_SIZE))) locked = true;
    }
    if (outside) errors.push(tr('Harita sınırlarının dışında'));
    if (locked) errors.push(tr('Satın alınmamış arazi'));
    const cost = Math.round(length * type.costPerMeter);
    if (cost > this.treasury.balance) errors.push(tr('Yetersiz bütçe'));
    return { kind, a: { ...a }, b: { ...b }, length, cost, weeklyMaintenance: Math.round(length * type.maintenancePerMeter), valid: errors.length === 0, errors };
  }

  buildLine(plan: LinePlan): boolean {
    const fresh = this.planLine(plan.kind, plan.a, plan.b);
    if (!fresh.valid || !this.treasury.spend(fresh.cost, 'infra')) return false;
    const l = this.linesOf(plan.kind).add(fresh.a, fresh.b, fresh.cost);
    if (this.recording) {
      this.undo.push({ kind: 'line', label: tr`${LINE_TYPES[plan.kind].name} yapımı`, lineKind: plan.kind, op: 'add', line: { id: l.id, a: l.a, b: l.b, cost: l.cost }, net: -fresh.cost });
    }
    return true;
  }

  lineRefund(kind: LineKind, id: number): number {
    const l = this.linesOf(kind).lines.get(id);
    return l ? Math.round(l.cost * DEMOLISH_REFUND) : 0;
  }

  demolishLine(kind: LineKind, id: number): number {
    const refund = this.lineRefund(kind, id);
    const l = this.linesOf(kind).remove(id);
    if (!l) return 0;
    this.treasury.refund(refund, 'infra');
    if (this.recording) {
      this.undo.push({ kind: 'line', label: tr`${LINE_TYPES[kind].name} yıkımı`, lineKind: kind, op: 'remove', line: { id: l.id, a: l.a, b: l.b, cost: l.cost }, net: refund });
    }
    return refund;
  }

  // ---------------------------------------------------------------- terrain

  /** Is a heightfield vertex fixed (map edge, land not owned, or a road / building on a cell around it)? */
  terrainVertexLocked(vi: number, vj: number): boolean {
    if (vi <= 0 || vj <= 0 || vi >= GRID_CELLS || vj >= GRID_CELLS) return true;
    for (let dj = -1; dj <= 0; dj++) {
      for (let di = -1; di <= 0; di++) {
        const i = vi + di;
        const j = vj + dj;
        if (!this.world.isCellUnlocked(i, j)) return true;
        const k = j * GRID_CELLS + i;
        if (this.occupancy.road[k] > 0 || this.occupancy.building[k] !== 0) return true;
      }
    }
    return false;
  }

  /** Starts one undoable terrain stroke (press … release). */
  beginTerrainStroke(label: string): void {
    this.terrainStroke = { label, before: new Map(), balance: this.treasury.balance };
  }

  /** Ends the stroke; records it for undo if anything changed. */
  endTerrainStroke(): void {
    const s = this.terrainStroke;
    this.terrainStroke = null;
    if (!s || s.before.size === 0 || !this.recording) return;
    const h = this.world.field.heights;
    const vertices = [...s.before.keys()];
    this.undo.push({ kind: 'terrain', label: s.label, vertices, before: vertices.map((k) => s.before.get(k)!), after: vertices.map((k) => h[k]), net: this.treasury.balance - s.balance });
  }

  /**
   * One application of the terrain brush at (x, z): raise, lower, flatten
   * towards `target`, smooth, or dig a pond below the water level. Roads,
   * buildings, land not owned and the map edge stay as they are. Earth moved
   * costs TERRAIN_PRICE per m³; trees on reshaped ground are cleared and
   * cells that end up under water lose their zoning. Returns the vertices
   * changed, or an error.
   */
  editTerrain(op: TerrainOp, x: number, z: number, radius: number, amount: number, target = 0): { changed: number; error: string | null } {
    const field = this.world.field;
    const h = field.heights;
    const V = field.verts;
    const r = radius / CELL_SIZE;
    const ci = x / CELL_SIZE;
    const cj = z / CELL_SIZE;
    const vi0 = Math.max(1, Math.floor(ci - r));
    const vj0 = Math.max(1, Math.floor(cj - r));
    const vi1 = Math.min(GRID_CELLS - 1, Math.ceil(ci + r));
    const vj1 = Math.min(GRID_CELLS - 1, Math.ceil(cj + r));
    const next = new Map<number, number>();
    let volume = 0;
    let locked = false;
    for (let vj = vj0; vj <= vj1; vj++) {
      for (let vi = vi0; vi <= vi1; vi++) {
        const d = Math.hypot(vi - ci, vj - cj) / r;
        if (d >= 1) continue;
        if (this.terrainVertexLocked(vi, vj)) {
          locked = true;
          continue;
        }
        const k = vj * V + vi;
        const cur = h[k];
        const f = (1 - d * d) * (1 - d * d);
        let nh = cur;
        if (op === 'raise') nh = cur + amount * f;
        else if (op === 'lower') nh = cur - amount * f;
        else if (op === 'flatten') nh = cur + (target - cur) * Math.min(1, f * 0.8);
        else if (op === 'pond') nh = cur + (WATER_LEVEL - 2.5 - cur) * Math.min(1, f * 0.9);
        else if (op === 'canal') {
          // A channel with a flat bed and steep banks (drag it along to dig a waterway).
          const wall = d < 0.55 ? 1 : Math.max(0, 1 - (d - 0.55) / 0.45);
          nh = cur + (WATER_LEVEL - 2.2 - cur) * Math.min(1, wall);
        } else if (op === 'beach') {
          // A gentle ramp down to just above the water: shallow at the centre, rising to the rim.
          const ramp = WATER_LEVEL + 0.25 + Math.max(0, d - 0.15) * 3.2;
          nh = cur + (ramp - cur) * Math.min(1, f * 0.5);
        } else if (op === 'hill') {
          // A rounded hill: grows from the centre with a soft, wide profile.
          const prof = Math.cos((d * Math.PI) / 2) ** 2;
          nh = cur + amount * 1.2 * prof;
        } else if (op === 'mountain') {
          // A rugged peak: grows fastest at the centre, with ridges and gullies.
          const ridge = 0.45 + 0.55 * Math.abs(Math.sin(vi * 1.37 + vj * 0.61) * Math.cos(vi * 0.53 - vj * 1.21));
          nh = cur + amount * 3 * (1 - d) ** 1.6 * ridge;
        } else if (op === 'erode') {
          // Weathering: slopes steeper than the rest angle shed earth downhill.
          const nbs = [field.vertex(vi - 1, vj), field.vertex(vi + 1, vj), field.vertex(vi, vj - 1), field.vertex(vi, vj + 1)];
          const talus = CELL_SIZE * 0.45;
          let out = 0;
          let gain = 0;
          for (const n of nbs) {
            if (cur - n > talus) out += (cur - n - talus) * 0.25;
            else if (n - cur > talus) gain += (n - cur - talus) * 0.25;
          }
          nh = cur + (gain - out) * Math.min(1, f) * Math.min(1, amount * 2);
        } else {
          const avg = (field.vertex(vi - 1, vj) + field.vertex(vi + 1, vj) + field.vertex(vi, vj - 1) + field.vertex(vi, vj + 1)) / 4;
          nh = cur + (avg - cur) * Math.min(1, f * 0.7);
        }
        nh = Math.max(TERRAIN_MIN, Math.min(TERRAIN_MAX, nh));
        if (Math.abs(nh - cur) < 0.005) continue;
        next.set(k, nh);
        volume += Math.abs(nh - cur) * CELL_SIZE * CELL_SIZE;
      }
    }
    if (next.size === 0) return { changed: 0, error: locked ? tr('Yol, bina ya da satın alınmamış arazi değiştirilemez') : null };
    const cost = Math.round(volume * TERRAIN_PRICE);
    if (!this.treasury.canAfford(cost)) return { changed: 0, error: tr('Yetersiz bütçe') };
    if (cost > 0) this.treasury.spend(cost, 'infra');
    const stroke = this.terrainStroke;
    for (const [k, nh] of next) {
      if (stroke && !stroke.before.has(k)) stroke.before.set(k, h[k]);
      h[k] = nh;
      this.terrainEdits.set(k, nh);
    }
    this.afterTerrainChange(vi0 - 1, vj0 - 1, vi1, vj1, next.keys());
    return { changed: next.size, error: null };
  }

  /**
   * Cells i0..i1 × j0..j1 got new ground: redraw, re-classify, clear trees and flooded zoning.
   * With `vertices` (heightfield indices), trees go only from the cells around those vertices.
   */
  private afterTerrainChange(i0: number, j0: number, i1: number, j1: number, vertices?: Iterable<number>): void {
    this.world.refreshTerrain(i0, j0, i1, j1);
    this.yardsDirty = true;
    if (vertices) {
      const V = this.world.field.verts;
      for (const k of vertices) {
        const vi = k % V;
        const vj = Math.floor(k / V);
        this.world.vegetation.clearWhere((vi - 1) * CELL_SIZE, (vj - 1) * CELL_SIZE, (vi + 1) * CELL_SIZE, (vj + 1) * CELL_SIZE, () => true);
      }
    } else this.world.vegetation.clearWhere(i0 * CELL_SIZE, j0 * CELL_SIZE, (i1 + 1) * CELL_SIZE, (j1 + 1) * CELL_SIZE, () => true);
    const flooded: number[] = [];
    for (let j = Math.max(0, j0); j <= Math.min(GRID_CELLS - 1, j1); j++) {
      for (let i = Math.max(0, i0); i <= Math.min(GRID_CELLS - 1, i1); i++) {
        const k = j * GRID_CELLS + i;
        if (this.zones.zone[k] && this.world.grid.isWater(i, j) && this.occupancy.building[k] === 0) flooded.push(k);
      }
    }
    if (flooded.length) this.zones.set(flooded, ZoneType.None, () => false);
    this.terrainVersion++;
  }

  /** Puts saved terrain edits back (pairs of vertex index and height). */
  applyTerrainEdits(pairs: number[]): void {
    const h = this.world.field.heights;
    const V = this.world.field.verts;
    let i0 = Infinity;
    let j0 = Infinity;
    let i1 = -Infinity;
    let j1 = -Infinity;
    for (let p = 0; p + 1 < pairs.length; p += 2) {
      const k = pairs[p];
      const v = pairs[p + 1];
      if (!Number.isInteger(k) || k < 0 || k >= h.length || !Number.isFinite(v)) continue;
      h[k] = Math.max(TERRAIN_MIN, Math.min(TERRAIN_MAX, v));
      this.terrainEdits.set(k, h[k]);
      const i = k % V;
      const j = Math.floor(k / V);
      i0 = Math.min(i0, i - 1);
      j0 = Math.min(j0, j - 1);
      i1 = Math.max(i1, i);
      j1 = Math.max(j1, j);
    }
    if (i1 >= i0) this.afterTerrainChange(i0, j0, i1, j1, this.terrainEdits.keys());
  }

  // ---------------------------------------------------------------- transit
  /** Records an action for undo (unless an undo / redo is being applied). */
  recordUndo(e: UndoEntry): void {
    if (this.recording) this.undo.push(e);
  }

  /** Runs a transit edit and records it for undo (stops and lines before / after, money). */
  editTransit<T>(label: string, fn: () => T): T {
    if (!this.recording) return fn();
    const before = this.transit.serialize();
    const version = this.transit.version;
    const balance = this.treasury.balance;
    const out = fn();
    if (this.transit.version !== version) this.undo.push({ kind: 'transit', label, before, after: this.transit.serialize(), net: this.treasury.balance - balance });
    return out;
  }

  /** Why a bus stop can't go at (x, z), or null. */
  busStopError(x: number, z: number): string | null {
    const i = Math.floor(x / CELL_SIZE);
    const j = Math.floor(z / CELL_SIZE);
    if (!this.world.isCellUnlocked(i, j)) return tr('Satın alınmamış arazi');
    const hit = this.roads.nearestEdge(x, z, 6, true, (e) => !getRoadType(e.typeId).pedestrian);
    if (!hit) return tr('Durak araç geçen bir yolun üzerine konur');
    if (getRoadType(hit.edge.typeId).category === 'highway') return tr('Otoyola durak konamaz');
    if (this.transit.stopAt(hit.point.x, hit.point.z, 24)) return tr('Yakında başka bir durak var');
    if (STOP_COST > this.treasury.balance) return tr('Yetersiz bütçe');
    return null;
  }

  addBusStop(x: number, z: number): number | null {
    if (this.busStopError(x, z)) return null;
    const hit = this.roads.nearestEdge(x, z, 6, true, (e) => !getRoadType(e.typeId).pedestrian)!;
    return this.editTransit(tr('Otobüs durağı'), () => {
      this.treasury.spend(STOP_COST, 'infra');
      return this.transit.addStop(hit.point.x, hit.point.z).id;
    });
  }

  /** Removes a stop (half its price back); lines left with fewer than two stops are closed and their buses sold. */
  removeBusStop(id: number): number {
    if (!this.transit.stops.has(id)) return 0;
    return this.editTransit(tr('Otobüs durağı kaldırma'), () => {
      const before = new Set(this.transit.lines.keys());
      const buses = new Map([...this.transit.lines.values()].map((l) => [l.id, l.buses]));
      this.transit.removeStop(id);
      let refund = Math.round(STOP_COST * DEMOLISH_REFUND);
      for (const lid of before) if (!this.transit.lines.has(lid)) refund += Math.round((buses.get(lid) ?? 0) * BUS_PRICE * DEMOLISH_REFUND);
      this.treasury.refund(refund, 'infra');
      return refund;
    });
  }

  /** Buses the city's bus depots can house. */
  busDepotCapacity(): number {
    let n = 0;
    for (const b of this.buildings.items.values()) if (b.defId === DEPOT_ID && b.state === 'active') n++;
    return n * DEPOT_BUSES;
  }

  /** Why `extra` more buses can't be bought, or null. */
  busFleetError(extra: number): string | null {
    const cap = this.busDepotCapacity();
    if (cap === 0) return tr('Önce bir otobüs garajı kurun (Hizmetler)');
    if (this.transit.busCount + extra > cap) return tr`Garajlar dolu (${cap} otobüs): yeni garaj kurun`;
    if (!this.treasury.canAfford(extra * BUS_PRICE)) return tr('Yetersiz bütçe');
    return null;
  }

  /** Opens a line through the given stops with one bus (bought). */
  createBusLine(stops: number[]): number | null {
    if (stops.length < 2 || stops.some((s) => !this.transit.stops.has(s))) return null;
    if (this.busFleetError(1)) return null;
    return this.editTransit(tr('Otobüs hattı'), () => {
      this.treasury.spend(BUS_PRICE, 'infra');
      return this.transit.addLine(stops).id;
    });
  }

  /** Buys buses (full price) or sells them (half back). */
  setLineBuses(id: number, n: number): boolean {
    const l = this.transit.lines.get(id);
    if (!l) return false;
    const next = Math.max(0, Math.min(MAX_BUSES, n));
    const diff = next - l.buses;
    if (diff === 0) return false;
    if (diff > 0 && this.busFleetError(diff)) return false;
    this.editTransit(diff > 0 ? tr('Otobüs alma') : tr('Otobüs satma'), () => {
      if (diff > 0) this.treasury.spend(diff * BUS_PRICE, 'infra');
      else this.treasury.refund(Math.round(-diff * BUS_PRICE * DEMOLISH_REFUND), 'infra');
      this.transit.setBuses(id, next);
    });
    return true;
  }

  /** Adds a stop to a line (where it adds the least detour) or takes it out (a line keeps two). */
  toggleLineStop(id: number, stop: number): 'added' | 'removed' | null {
    const l = this.transit.lines.get(id);
    const s = this.transit.stops.get(stop);
    if (!l || !s) return null;
    const at = l.stops.indexOf(stop);
    if (at >= 0) {
      if (l.stops.length <= 2) return null;
      const next = l.stops.filter((_, k) => k !== at);
      this.editTransit(tr('Hattan durak çıkarma'), () => this.transit.setLineStops(id, next));
      return 'removed';
    }
    const next = [...l.stops];
    next.splice(this.transit.insertIndex(l, s), 0, stop);
    this.editTransit(tr('Hatta durak ekleme'), () => this.transit.setLineStops(id, next));
    return 'added';
  }

  renameBusLine(id: number, name: string): void {
    this.editTransit(tr('Hat adı'), () => this.transit.renameLine(id, name));
  }

  recolorBusLine(id: number, color: string): void {
    this.editTransit(tr('Hat rengi'), () => this.transit.setLineColor(id, color));
  }

  /** Closes a line and sells its buses (half back). */
  removeBusLine(id: number): void {
    const l = this.transit.lines.get(id);
    if (!l) return;
    this.editTransit(tr('Otobüs hattını kapatma'), () => {
      this.treasury.refund(Math.round(l.buses * BUS_PRICE * DEMOLISH_REFUND), 'infra');
      this.transit.removeLine(id);
    });
  }

  // ---------------------------------------------------------------- ground paint

  /** Starts one undoable paint stroke. */
  beginPaintStroke(label: string): void {
    this.paintStroke = { label, before: new Map(), balance: this.treasury.balance };
  }

  endPaintStroke(): void {
    const s = this.paintStroke;
    this.paintStroke = null;
    if (!s || s.before.size === 0 || !this.recording) return;
    const texels = [...s.before.keys()];
    this.undo.push({ kind: 'paint', label: s.label, texels, before: texels.map((k) => s.before.get(k)!), after: texels.map((k) => this.paint[k]), net: this.treasury.balance - s.balance });
  }

  /**
   * Paints the ground in a round brush (paint 0 erases, free). Only owned,
   * dry land; costs the paint's price per m². Returns the texels changed, or an error.
   */
  paintGround(paint: number, x: number, z: number, radius: number): { changed: number; error: string | null } {
    const def = paint ? getPaint(paint) : undefined;
    if (paint && !def) return { changed: 0, error: tr('Bilinmeyen kaplama') };
    const r = radius / PAINT_STEP;
    const cx = x / PAINT_STEP;
    const cz = z / PAINT_STEP;
    const todo: number[] = [];
    let blocked = false;
    for (let tz = Math.max(0, Math.floor(cz - r)); tz <= Math.min(PAINT_RES - 1, Math.ceil(cz + r)); tz++) {
      for (let tx = Math.max(0, Math.floor(cx - r)); tx <= Math.min(PAINT_RES - 1, Math.ceil(cx + r)); tx++) {
        if (Math.hypot(tx + 0.5 - cx, tz + 0.5 - cz) > r) continue;
        const k = tz * PAINT_RES + tx;
        if (this.paint[k] === paint) continue;
        const ci = Math.floor(((tx + 0.5) * PAINT_STEP) / CELL_SIZE);
        const cj = Math.floor(((tz + 0.5) * PAINT_STEP) / CELL_SIZE);
        if (!this.world.isCellUnlocked(ci, cj) || this.world.grid.isWater(ci, cj)) {
          blocked = true;
          continue;
        }
        todo.push(k);
      }
    }
    if (todo.length === 0) return { changed: 0, error: blocked ? tr('Yalnızca şehre ait kuru arazi boyanabilir') : null };
    const cost = def ? Math.round(todo.length * PAINT_STEP * PAINT_STEP * def.price) : 0;
    if (!this.treasury.canAfford(cost)) return { changed: 0, error: tr('Yetersiz bütçe') };
    if (cost > 0) this.treasury.spend(cost, 'buildings');
    const s = this.paintStroke;
    for (const k of todo) {
      if (s && !s.before.has(k)) s.before.set(k, this.paint[k]);
      this.paint[k] = paint;
    }
    this.paintVersion++;
    return { changed: todo.length, error: null };
  }

  // ---------------------------------------------------------------- decorations

  onPropsChange(fn: () => void): () => void {
    this.propListeners.add(fn);
    return () => this.propListeners.delete(fn);
  }

  private propsChanged(): void {
    this.propListeners.forEach((l) => l());
  }

  /** Why a decoration can't stand at (x, z), or null. */
  propError(defId: string, x: number, z: number, ignore = -1): string | null {
    const def = getProp(defId);
    const i = Math.floor(x / CELL_SIZE);
    const j = Math.floor(z / CELL_SIZE);
    if (i < 0 || j < 0 || i >= GRID_CELLS || j >= GRID_CELLS) return tr('Harita sınırlarının dışında');
    if (!this.world.isCellUnlocked(i, j)) return tr('Satın alınmamış arazi');
    if (this.world.grid.isWater(i, j)) return tr('Su üzerine konamaz');
    for (const [di, dj] of [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]]) {
      const px = x + di * def.radius;
      const pz = z + dj * def.radius;
      if (this.occupancy.buildingAt(Math.floor(px / CELL_SIZE), Math.floor(pz / CELL_SIZE)) !== 0) return tr('Bir binanın üzerinde');
    }
    const road = this.roads.nearestEdge(x, z, def.radius, true);
    if (road) return tr('Yolun üzerinde');
    for (const p of this.props.values()) {
      if (p.id === ignore) continue;
      if (Math.hypot(p.x - x, p.z - z) < (getProp(p.defId).radius + def.radius) * 0.85) return tr('Başka bir süsle çakışıyor');
    }
    if (def.cost > this.treasury.balance) return tr('Yetersiz bütçe');
    return null;
  }

  placeProp(defId: string, x: number, z: number, rot: number): PlacedProp | null {
    if (this.propError(defId, x, z)) return null;
    const def = getProp(defId);
    this.treasury.spend(def.cost, 'buildings');
    const p: PlacedProp = { id: this.nextPropId++, defId, x, z, rot };
    this.props.set(p.id, p);
    if (this.recording) this.undo.push({ kind: 'prop', label: tr`${def.name} yerleştirme`, op: 'place', prop: { ...p }, net: -def.cost });
    this.propsChanged();
    return p;
  }

  /**
   * Lays a decoration at several spots in one go (a row, a scatter, mirror
   * images): each where it fits, while the money lasts; one undoable action.
   */
  placeProps(defId: string, spots: { x: number; z: number; rot: number }[]): { placed: number; skipped: number; error: string | null } {
    const def = getProp(defId);
    const laid: PlacedProp[] = [];
    let error: string | null = null;
    for (const s of spots) {
      const e = this.propError(defId, s.x, s.z);
      if (e) {
        error ??= e;
        continue;
      }
      this.treasury.spend(def.cost, 'buildings');
      const p: PlacedProp = { id: this.nextPropId++, defId, x: s.x, z: s.z, rot: s.rot };
      this.props.set(p.id, p);
      laid.push({ ...p });
    }
    if (laid.length) {
      if (this.recording) {
        if (laid.length === 1) this.undo.push({ kind: 'prop', label: tr`${def.name} yerleştirme`, op: 'place', prop: laid[0], net: -def.cost });
        else this.undo.push({ kind: 'props', label: `${laid.length} ${def.name.toLocaleLowerCase(LOCALE)}`, props: laid, net: -def.cost * laid.length });
      }
      this.propsChanged();
    }
    return { placed: laid.length, skipped: spots.length - laid.length, error };
  }

  propRefund(id: number): number {
    const p = this.props.get(id);
    return p ? Math.round(getProp(p.defId).cost * DEMOLISH_REFUND) : 0;
  }

  /** Bulldozes a decoration (half its price back). */
  removeProp(id: number): number {
    const p = this.props.get(id);
    if (!p) return 0;
    const refund = this.propRefund(id);
    this.props.delete(id);
    this.treasury.refund(refund, 'buildings');
    if (this.recording) this.undo.push({ kind: 'prop', label: tr`${getProp(p.defId).name} yıkımı`, op: 'remove', prop: { ...p }, net: refund });
    this.propsChanged();
    return refund;
  }

  /** The decoration under a point, if any. */
  propAt(x: number, z: number): PlacedProp | null {
    let best: PlacedProp | null = null;
    let bestD = Infinity;
    for (const p of this.props.values()) {
      const d = Math.hypot(p.x - x, p.z - z);
      if (d < Math.max(1.2, getProp(p.defId).radius) && d < bestD) {
        best = p;
        bestD = d;
      }
    }
    return best;
  }

  /** Removes decorations (no refund) where something is built over them. */
  private clearPropsWhere(test: (p: PlacedProp) => boolean): void {
    let any = false;
    for (const [id, p] of this.props) {
      if (test(p)) {
        this.props.delete(id);
        any = true;
      }
    }
    if (any) this.propsChanged();
  }

  restoreProps(items: PlacedProp[], nextId: number): void {
    for (const p of items) {
      if (!isPropId(p.defId) || !Number.isFinite(p.x) || !Number.isFinite(p.z)) continue;
      this.props.set(p.id, { id: p.id, defId: p.defId, x: p.x, z: p.z, rot: Number.isFinite(p.rot) ? p.rot : 0 });
      this.nextPropId = Math.max(this.nextPropId, p.id + 1);
    }
    this.nextPropId = Math.max(this.nextPropId, nextId);
    this.propsChanged();
  }

  get nextPropIdValue(): number {
    return this.nextPropId;
  }

  // ---------------------------------------------------------------- roads

  /**
   * Runs a player edit of the road network and records it for undo: the
   * network before and after, and what it cost. Nothing is recorded if the
   * network did not change.
   */
  editRoads<T>(label: string, fn: () => T): T {
    if (!this.recording) return fn();
    const before = this.roads.serialize();
    const version = this.roads.version;
    const balance = this.treasury.balance;
    const out = fn();
    if (this.discardEdit) this.discardEdit = false;
    else if (this.roads.version !== version) this.undo.push({ kind: 'roads', label, before, after: this.roads.serialize(), net: this.treasury.balance - balance });
    return out;
  }

  /**
   * Builds a road along several smooth pieces (freehand and arc drawing) as
   * one action: each piece is planned against the network as built so far;
   * if any piece cannot be built, nothing is built and nothing is paid.
   */
  buildRoadPath(type: RoadTypeDef, pieces: RoutePiece[], start: Anchor, end: Anchor | null, surface: RoadSurface, elev: number, bridge?: BridgeStyle): { endNode: number | null; error: string | null } {
    if (pieces.length === 0) return { endNode: null, error: tr('Yol çok kısa') };
    const before = this.roads.serialize();
    const balance = this.treasury.balance;
    let error: string | null = null;
    let endNode: number | null = null;
    this.editRoads(tr`${type.name} yapımı`, () => {
      let anchor = start;
      for (let k = 0; k < pieces.length && !error; k++) {
        const to: Anchor = k === pieces.length - 1 && end ? end : { kind: 'free', point: pieces[k].b, elev };
        const plan = planRoad(this.roads, anchor, to, pieces[k].c, type, this.plannerWorld, this.treasury.balance, bridge);
        if (!plan.valid) {
          error = plan.errors[0];
          break;
        }
        plan.surface = surface;
        this.treasury.spend(plan.cost, 'roads');
        this.bulldoze(plan.buildings);
        endNode = commitRoad(this.roads, plan).endNode;
        const n = this.roads.nodes.get(endNode)!;
        anchor = { kind: 'node', nodeId: n.id, point: { x: n.x, z: n.z } };
      }
      if (error) {
        // Nothing half-built: put the network and the money back.
        this.roads.applySnapshot(before);
        const spent = balance - this.treasury.balance;
        if (spent > 0) this.treasury.refund(spent, 'roads');
        this.discardEdit = true;
        endNode = null;
      }
    });
    return { endNode, error };
  }

  /** Builds a validated plan; returns the end node id (for chaining) or null. */
  buildRoad(plan: RoadPlan): number | null {
    if (!plan.valid || !this.treasury.canAfford(plan.cost)) return null;
    return this.editRoads(tr`${getRoadType(plan.typeId).name} yapımı`, () => {
      this.treasury.spend(plan.cost, 'roads');
      // Buildings where the road goes are pulled down (player buildings refunded as usual).
      this.bulldoze(plan.buildings);
      return commitRoad(this.roads, plan).endNode;
    });
  }

  planRoundabout(nodeId: number): RoundaboutPlan {
    return planRoundabout(this.roads, nodeId, this.plannerWorld, this.treasury.balance);
  }

  /** Builds a validated roundabout (pays for the ring); false if it can no longer be built. */
  buildRoundabout(plan: RoundaboutPlan): boolean {
    const fresh = this.planRoundabout(plan.nodeId);
    if (!fresh.valid || !this.treasury.canAfford(fresh.cost)) return false;
    return this.editRoads(tr('Döner kavşak'), () => {
      this.treasury.spend(fresh.cost, 'roads');
      commitRoundabout(this.roads, fresh);
      return true;
    });
  }

  planUpgrade(edgeId: number, type: RoadTypeDef, surface: RoadSurface = 'asphalt', bridge?: BridgeStyle): UpgradePlan | null {
    const e = this.roads.edges.get(edgeId);
    if (!e) return null;
    const plan = planUpgrade(this.roads, e, type, this.plannerWorld, this.treasury.balance, surface, bridge);
    const blocked = tr('Yol bir binanın üzerinden geçiyor');
    if (plan.errors.includes(blocked)) {
      // A wider road pushes the buildings in its way back, or demolishes those that can't move.
      plan.displaced = this.roadDisplacement(edgeId, type);
      plan.errors = plan.errors.filter((x) => x !== blocked);
      plan.valid = plan.errors.length === 0;
    }
    return plan;
  }

  upgradeRoad(plan: UpgradePlan): boolean {
    if (!plan.valid || !this.roads.edges.has(plan.edgeId)) return false;
    if (!this.treasury.canAfford(plan.netCost)) return false;
    const label = plan.fromTypeId === plan.toTypeId ? (plan.toBridge && plan.toBridge !== this.roads.edges.get(plan.edgeId)?.bridge ? tr('Köprüyü yeniden yapma') : tr('Yolu yeniden kaplama')) : tr`${getRoadType(plan.toTypeId).name} olarak yenileme`;
    // Make room first (fresh: the buildings may have changed since the plan).
    if (plan.displaced?.length) {
      const now = this.roadDisplacement(plan.edgeId, getRoadType(plan.toTypeId));
      for (const d of now) {
        if (d.to && this.relocateBuilding(d.id, d.to.i, d.to.j)) continue;
        const b = this.buildings.items.get(d.id);
        if (!b) continue;
        if (b.zone) this.removeGrowable(d.id);
        else this.demolishBuilding(d.id);
      }
    }
    return this.editRoads(label, () => {
      this.treasury.spend(plan.netCost, 'roads');
      const e = this.roads.edges.get(plan.edgeId)!;
      if (plan.fromTypeId !== plan.toTypeId) this.roads.setEdgeType(plan.edgeId, plan.toTypeId, plan.cost - e.cost);
      else e.cost += plan.cost;
      this.roads.setSurface(plan.edgeId, plan.toSurface);
      if (plan.toBridge) this.roads.setBridge(plan.edgeId, plan.toBridge);
      return true;
    });
  }

  roadRefund(edgeId: number): number {
    const e = this.roads.edges.get(edgeId);
    return e ? Math.round(e.cost * DEMOLISH_REFUND) : 0;
  }

  demolishRoad(edgeId: number): number {
    const refund = this.roadRefund(edgeId);
    const e = this.roads.edges.get(edgeId);
    if (!e) return 0;
    return this.editRoads(tr`${getRoadType(e.typeId).name} yıkımı`, () => {
      this.roads.removeEdge(edgeId);
      this.treasury.refund(refund, 'roads');
      return refund;
    });
  }

  // ---------------------------------------------------------------- outside connection

  /**
   * Lays the intercity highway across the whole map (new cities): from one
   * map edge to the opposite one, passing outside the owned land. The route
   * is searched over the terrain so it follows the gentlest ground, bridges
   * short stretches of water and keeps off the city's land; it is drawn as
   * smooth curves. A single link road leaves it at a junction and enters the
   * city, where the first streets start. Free of charge; returns false if no
   * route works.
   */
  buildEntryRoad(): boolean {
    const hwy: RoadTypeDef = { ...getRoadType('intercity'), maxGrade: 1, minRadius: 0 };
    const anywhere: PlannerWorld = { ...this.plannerWorld, isCellUnlocked: () => true };
    const wet = (x: number, z: number) => this.world.grid.isWater(Math.floor(x / CELL_SIZE), Math.floor(z / CELL_SIZE));
    const terrain = { heightAt: this.world.heightAt, isWaterAt: wet };
    const lo = Math.min(...START_TILES.map(([x]) => x)) * TILE_CELLS * CELL_SIZE;
    const hi = (Math.max(...START_TILES.map(([x]) => x)) + 1) * TILE_CELLS * CELL_SIZE;
    const mid = (lo + hi) / 2;
    const M = WORLD_SIZE;
    // Keep the highway off the city's own land (and a margin around it).
    const margin = 40;
    const avoid = (p: P2) => (p.x > lo - margin && p.x < hi + margin && p.z > lo - margin && p.z < hi + margin ? 40 : 0);
    const GAP = 80;
    const options: { w: P2; alongX: boolean; into: P2 }[] = [];
    for (const shift of [0, -192, 192, -320, 320]) {
      options.push(
        { w: { x: mid + shift, z: lo - GAP }, alongX: true, into: { x: 0, z: 1 } },
        { w: { x: mid + shift, z: hi + GAP }, alongX: true, into: { x: 0, z: -1 } },
        { w: { x: lo - GAP, z: mid + shift }, alongX: false, into: { x: 1, z: 0 } },
        { w: { x: hi + GAP, z: mid + shift }, alongX: false, into: { x: -1, z: 0 } },
      );
    }
    // First only where the city can start away from the water, then anywhere.
    for (const inlandOnly of [true, false])
    for (const { w, alongX, into } of options) {
      if (wet(w.x, w.z)) continue;
      const starts: P2[] = [];
      for (let c = 8; c < M; c += 16) starts.push(alongX ? { x: 8, z: c } : { x: c, z: 8 });
      const first = findRoute(terrain, starts, (p) => Math.hypot(p.x - w.x, p.z - w.z) < 12, (p) => Math.hypot(p.x - w.x, p.z - w.z), hwy.maxGrade, avoid);
      const second = findRoute(terrain, [w], (p) => (alongX ? p.x : p.z) >= M - 16, (p) => M - (alongX ? p.x : p.z), hwy.maxGrade, avoid);
      if (!first || !second) continue;
      const route = [...first, ...second.slice(1)];
      // Run the ends right up to the map edge.
      const a = route[0];
      const b = route[route.length - 1];
      route[0] = alongX ? { x: 4, z: a.z } : { x: a.x, z: 4 };
      route[route.length - 1] = alongX ? { x: M - 4, z: b.z } : { x: b.x, z: M - 4 };
      const pieces = smoothPieces(relaxCorners(simplifyRoute(route, 14, 120), 60));
      const before = new Set(this.roads.edges.keys());
      const rollback = () => {
        for (const id of [...this.roads.edges.keys()]) if (!before.has(id)) this.roads.removeEdge(id);
      };
      let anchor: Anchor = { kind: 'free', point: pieces[0].a };
      let ok = true;
      for (const piece of pieces) {
        const plan = planRoad(this.roads, anchor, { kind: 'free', point: piece.b }, piece.c, hwy, anywhere, Infinity);
        if (!plan.valid) {
          ok = false;
          break;
        }
        const node = this.roads.nodes.get(commitRoad(this.roads, plan).endNode);
        if (!node) {
          ok = false;
          break;
        }
        anchor = { kind: 'node', nodeId: node.id, point: { x: node.x, z: node.z } };
      }
      const link = ok ? this.buildEntryLink(w, into, anywhere, inlandOnly) : null;
      if (!link) {
        rollback();
        continue;
      }
      this.entries = [pieces[0].a, pieces[pieces.length - 1].b];
      this.entryLink = link;
      // The land is shaped to the new road: cut and filled, so the highway and its junction sit in
      // the ground and never stand on a wall at the edge of a hill.
      this.gradeRoads([...this.roads.edges.keys()].filter((id) => !before.has(id)));
      this.outsideCache = null;
      this.outsideEdges();
      return true;
    }
    return false;
  }

  /**
   * Junction on the highway near `w` and the city's single link road from it
   * into the owned land (direction `into`), preferably without a bridge;
   * returns the link road's end.
   */
  private buildEntryLink(w: P2, into: P2, world: PlannerWorld, inlandOnly = false): P2 | null {
    const type = getRoadType('citylink');
    const hit = this.roads.nearestEdge(w.x, w.z, 48, true);
    if (!hit || hit.edge.typeId !== 'intercity') return null;
    // The city starts where the link ends: never at the water's edge (a river or lake bank).
    const nearWater = (q: P2) => {
      for (let dz = -56; dz <= 56; dz += 8) for (let dx = -56; dx <= 56; dx += 8) if (this.world.grid.isWater(Math.floor((q.x + dx) / CELL_SIZE), Math.floor((q.z + dz) / CELL_SIZE))) return true;
      return false;
    };
    for (const [dry, inland] of [[true, true], [false, true], [true, false], [false, false]] as const) {
      if (inlandOnly && !inland) break;
      for (const reach of [176, 160, 192, 144, 208, 224, 128]) {
        const end = { x: hit.point.x + into.x * reach, z: hit.point.z + into.z * reach };
        if (inland && nearWater(end)) continue;
        const plan = planRoad(this.roads, { kind: 'edge', edgeId: hit.edge.id, t: hit.t, point: hit.point }, { kind: 'free', point: end }, null, type, world, Infinity);
        if (!plan.valid || (dry && plan.bridgeLength > 0)) continue;
        commitRoad(this.roads, plan);
        return end;
      }
    }
    return null;
  }

  /**
   * Shapes the ground along roads to their surface: under the road and a cell beside it the land
   * goes to the road's height, and over the next few cells it eases back to the land as it was
   * (a cutting or an embankment). Water and bridge spans are left alone. To the centimetre (saved).
   */
  gradeRoads(edgeIds: number[]): void {
    const field = this.world.field;
    const h = field.heights;
    const V = field.verts;
    const heightAt = this.world.heightAt;
    const nodeH = new Map<number, number>();
    const nodeHeight = (id: number) => {
      let y = nodeH.get(id);
      if (y === undefined) {
        const n = this.roads.nodes.get(id)!;
        let w = 0;
        for (const eid of n.edges) w = Math.max(w, getRoadType(this.roads.edges.get(eid)!.typeId).width);
        y = nodeSurfaceHeight(n, w * 0.72, heightAt) + (n.y ?? 0);
        nodeH.set(id, y);
      }
      return y;
    };
    /** Per vertex: the height it goes to and how near the road it is (0 under it … 1 at the outer edge). */
    const want = new Map<number, { y: number; k: number }>();
    for (const id of edgeIds) {
      const e = this.roads.edges.get(id);
      if (!e || this.roads.isElevated(e)) continue;
      const half = getRoadType(e.typeId).width / 2;
      const inner = half + CELL_SIZE * 0.8;
      const outer = half + CELL_SIZE * 3.5;
      const prof = roadProfile(this.roads.curveOf(e), getRoadType(e.typeId).width, nodeHeight(e.a), nodeHeight(e.b), heightAt, 4);
      for (let i = 0; i < prof.points.length; i++) {
        const p = prof.points[i];
        const y = prof.heights[i];
        // Bridges and their abutments keep the land under them.
        if (prof.ground[i] < WATER_LEVEL + 0.3 || y - prof.ground[i] > 4) continue;
        const r = Math.ceil(outer / CELL_SIZE);
        const ci = Math.round(p.x / CELL_SIZE);
        const cj = Math.round(p.z / CELL_SIZE);
        for (let vj = cj - r; vj <= cj + r; vj++) {
          for (let vi = ci - r; vi <= ci + r; vi++) {
            if (vi <= 0 || vj <= 0 || vi >= V - 1 || vj >= V - 1) continue;
            const d = Math.hypot(vi * CELL_SIZE - p.x, vj * CELL_SIZE - p.z);
            if (d > outer) continue;
            const k = d <= inner ? 0 : (d - inner) / (outer - inner);
            const key = vj * V + vi;
            const cur = want.get(key);
            if (!cur || k < cur.k) want.set(key, { y, k });
          }
        }
      }
    }
    const moved: number[] = [];
    let i0 = Infinity;
    let j0 = Infinity;
    let i1 = -Infinity;
    let j1 = -Infinity;
    for (const [key, { y, k }] of want) {
      const old = h[key];
      if (old < WATER_LEVEL + 0.3) continue; // never the river bed or the shore line
      const ease = k * k * (3 - 2 * k);
      const next = Math.round(Math.max(WATER_LEVEL + 0.3, Math.min(TERRAIN_MAX, y - 0.05 + (old - (y - 0.05)) * ease)) * 100) / 100;
      if (Math.abs(next - old) < 0.01) continue;
      h[key] = next;
      this.terrainEdits.set(key, next);
      // (trees go only where the ground really moved: a cutting or a bank, not a few centimetres)
      if (Math.abs(next - old) > 0.3) moved.push(key);
      const vi = key % V;
      const vj = Math.floor(key / V);
      i0 = Math.min(i0, vi - 1);
      j0 = Math.min(j0, vj - 1);
      i1 = Math.max(i1, vi);
      j1 = Math.max(j1, vj);
    }
    if (i1 >= i0) this.afterTerrainChange(i0, j0, i1, j1, moved);
  }

  /** Road edges that reach the outside world through the entry road (null: no entry road in this city). */
  outsideEdges(): Set<number> | null {
    if (this.entries.length === 0) return null;
    if (this.outsideCache) return this.outsideCache;
    const reach = new Set<number>();
    const outside: Attach[] = [];
    this.traffic.outside = outside;
    for (const entry of this.entries) {
      const start = this.roads.nearestNode(entry.x, entry.z, 6);
      if (!start) continue;
      const byNode = new Map<number, RoadEdge[]>();
      for (const e of this.roads.edges.values()) {
        for (const n of [e.a, e.b]) {
          let l = byNode.get(n);
          if (!l) byNode.set(n, (l = []));
          l.push(e);
        }
      }
      const seen = new Set<number>([start.id]);
      const stack = [start.id];
      while (stack.length) {
        const n = stack.pop()!;
        for (const e of byNode.get(n) ?? []) {
          reach.add(e.id);
          if (n === start.id && !outside.some((o) => o.edge === e.id)) outside.push({ edge: e.id, s: e.a === n ? 0 : 1 });
          const o = e.a === n ? e.b : e.a;
          if (!seen.has(o)) {
            seen.add(o);
            stack.push(o);
          }
        }
      }
    }
    this.outsideCache = reach;
    return reach;
  }

  /** Whether the road in front of a footprint reaches the city entry (always true in cities without one). */
  reachesOutside(i: number, j: number, w: number, d: number, rot: Rotation): boolean {
    const reach = this.outsideEdges();
    if (!reach) return true;
    for (const depth of [1, 2]) {
      const cells = frontCells(i, j, w, d, rot, depth);
      let x = 0;
      let z = 0;
      for (const [ci, cj] of cells) {
        x += (ci + 0.5) * CELL_SIZE;
        z += (cj + 0.5) * CELL_SIZE;
      }
      const hit = this.roads.nearestEdge(x / cells.length, z / cells.length, ATTACH_RADIUS, true, (e) => !this.roads.isElevated(e));
      if (hit) return reach.has(hit.edge.id);
    }
    return false;
  }

  isConnectedToOutside(b: PlacedBuilding): boolean {
    return this.reachesOutside(b.i, b.j, b.w, b.d, b.rot);
  }

  // ---------------------------------------------------------------- zoning

  /** Can this cell be zoned right now? */
  canZone(k: number): boolean {
    const i = k % GRID_CELLS;
    const j = Math.floor(k / GRID_CELLS);
    if (this.zones.zoneable[k] === 0 || this.occupancy.road[k] > 0) return false;
    if (!this.world.isCellUnlocked(i, j) || !this.world.grid.isBuildable(i, j)) return false;
    // Not under a player-placed building.
    return this.occupancy.ownersAt(k).every((id) => !!this.buildings.items.get(id)?.zone);
  }

  /**
   * Zones (or with ZoneType.None, un-zones) cells. Growable buildings of a
   * different zone standing on changed cells are bulldozed (no refund — they
   * were privately built). Returns the number of cells changed.
   */
  /**
   * Zones cells; with a style, also paints the district's architecture
   * (re-zoning cells to their current zone only changes the style, and
   * buildings already standing there take the new style).
   */
  setZone(cells: Iterable<number>, type: ZoneType, style?: ArchStyle, rules?: DistrictRules): number {
    if (this.bannedZones.has(type)) return 0;
    if (style && !this.styleAllowed(style)) return 0;
    if (!this.recording) {
      const done = this.applyZone(cells, type, style, rules);
      this.cleanFields();
      return done;
    }
    const list = [...cells];
    const snap = (k: number): CellZoning => ({ k, zone: this.zones.zone[k], style: this.districtStyle[k], wealth: this.districtWealth[k], height: this.districtHeight[k], kind: this.districtKind[k] });
    const before = list.map(snap);
    const n = this.applyZone(list, type, style, rules);
    this.cleanFields();
    const changed = before.filter((b) => {
      const a = snap(b.k);
      return a.zone !== b.zone || a.style !== b.style || a.wealth !== b.wealth || a.height !== b.height;
    });
    if (changed.length) {
      const label = type === ZoneType.None ? tr('Bölge kaldırma') : tr`${getZone(type).name} bölgeleme`;
      this.undo.push({ kind: 'zone', label, before: changed, after: changed.map((b) => snap(b.k)) });
    }
    return n;
  }

  /** Puts cells back to recorded zoning (undo / redo of a zoning stroke). */
  private restoreZoning(cells: CellZoning[]): void {
    const byZone = new Map<number, number[]>();
    for (const c of cells) {
      const list = byZone.get(c.zone) ?? [];
      list.push(c.k);
      byZone.set(c.zone, list);
      this.districtWealth[c.k] = c.wealth;
      this.districtHeight[c.k] = c.height;
      this.districtKind[c.k] = c.kind ?? 0;
    }
    for (const [zone, list] of byZone) this.applyZone(list, zone as ZoneType);
    const byStyle = new Map<number, number[]>();
    for (const c of cells) {
      const list = byStyle.get(c.style) ?? [];
      list.push(c.k);
      byStyle.set(c.style, list);
    }
    for (const [s, list] of byStyle) this.paintStyle(list, archStyleAt(s));
  }

  private applyZone(cells: Iterable<number>, type: ZoneType, style?: ArchStyle, rules?: DistrictRules): number {
    const valid: number[] = [];
    const restyle: number[] = [];
    const bulldoze = new Set<number>();
    const sIdx = style && type !== ZoneType.None ? archStyleIndex(style) : -1;
    for (const k of cells) {
      if (type !== ZoneType.None && !this.canZone(k)) continue;
      if (this.zones.zone[k] === type) {
        if ((sIdx >= 0 && this.districtStyle[k] !== sIdx) || this.rulesDiffer(k, rules)) restyle.push(k);
        continue;
      }
      const on = this.occupancy.ownersAt(k).map((id) => this.buildings.items.get(id)).filter((b) => !!b);
      if (on.some((b) => !b.zone)) continue; // never touch player buildings
      // A heritage site is kept whatever the zoning around it.
      for (const b of on) if (b.zone !== type && !b.heritage) bulldoze.add(b.id);
      valid.push(k);
    }
    for (const id of bulldoze) this.removeGrowable(id);
    const changed = this.zones.set(valid, type, (k) => this.isCellFree(k)).length;
    if (sIdx >= 0) this.paintStyle([...valid, ...restyle], style!);
    if (rules && type !== ZoneType.None) {
      for (const k of [...valid, ...restyle]) {
        if (rules.wealth !== undefined) this.districtWealth[k] = rules.wealth;
        if (rules.height !== undefined) this.districtHeight[k] = rules.height;
        if (rules.kind !== undefined) this.districtKind[k] = rules.kind;
      }
      if (sIdx < 0) this.zones.touch(restyle);
    }
    return changed + restyle.length;
  }

  private rulesDiffer(k: number, rules?: DistrictRules): boolean {
    if (!rules) return false;
    return (
      (rules.wealth !== undefined && this.districtWealth[k] !== rules.wealth) ||
      (rules.height !== undefined && this.districtHeight[k] !== rules.height) ||
      (rules.kind !== undefined && this.districtKind[k] !== rules.kind)
    );
  }

  /**
   * Older saves grew offices in commercial zones; offices now have their own
   * zone. Buildings whose template moved take their template's zone (and so
   * does their lot).
   */
  migrateGrowableZones(): void {
    for (const b of this.buildings.items.values()) {
      if (!b.zone) continue;
      const def = getBuilding(b.defId);
      if (def.zone && def.zone !== b.zone) {
        b.zone = def.zone;
        this.zones.set(b.cells, def.zone, () => false);
      }
    }
  }

  /** District rules (wealth, height limit) of the cell at (i, j). */
  rulesAt(i: number, j: number): DistrictRules {
    const k = j * GRID_CELLS + i;
    return { wealth: this.districtWealth[k], height: this.districtHeight[k], kind: this.districtKind[k] };
  }

  /** Sets the district style of cells and restyles the growables standing on them. */
  paintStyle(cells: number[], style: ArchStyle): void {
    const sIdx = archStyleIndex(style);
    const touched = new Set<number>();
    for (const k of cells) {
      this.districtStyle[k] = sIdx;
      const bid = this.occupancy.building[k];
      if (bid) touched.add(bid);
    }
    for (const id of touched) {
      const b = this.buildings.items.get(id);
      if (b && b.zone && (b.style ?? 'modern') !== style) this.buildings.replace(id, { style });
    }
    this.zones.touch(cells);
  }

  /** Style most of a lot's cells are painted with. */
  styleOfLot(i: number, j: number, w: number, d: number): ArchStyle {
    const count = new Map<number, number>();
    for (let y = j; y < j + d; y++) for (let x = i; x < i + w; x++) {
      const s = this.districtStyle[y * GRID_CELLS + x];
      count.set(s, (count.get(s) ?? 0) + 1);
    }
    let best = 0;
    let n = -1;
    for (const [s, c] of count) if (c > n) [best, n] = [s, c];
    return archStyleAt(best);
  }

  // ---------------------------------------------------------------- growables

  /**
   * Puts up a growable on a lot the simulation found. Beside an angled or
   * curved road it is turned to the road and laid at the kerb next to its
   * neighbours (see growAlongRoad); null when it fits neither that way nor
   * square at the kerb (the zone there waits for another lot).
   */
  spawnGrowable(lot: Lot, tick: number, tint: number): PlacedBuilding | null {
    const along = this.growAlongRoad(lot);
    if (along === 'skip') return null;
    if (this.closesWay(along ? along.cells : footprintCells(lot.i, lot.j, lot.w, lot.d))) return null;
    const at = along ? this.nominalLot(lot.def.footprint, along.spot) : { ...lot, ox: 0, oz: 0, oyaw: 0 };
    const b = this.buildings.create({
      defId: lot.def.id,
      i: at.i,
      j: at.j,
      rot: at.rot,
      w: at.w,
      d: at.d,
      baseY: along ? along.baseY : lot.baseY,
      minY: along ? along.minY : lot.minY,
      cost: 0,
      zone: lot.def.zone!,
      level: lot.def.level ?? 1,
      state: 'construction',
      tint,
      sinceTick: tick,
      style: this.styleOfLot(at.i, at.j, at.w, at.d),
      ...(along ? { free: along.cells, ox: at.ox, oz: at.oz, ...(at.oyaw ? { oyaw: at.oyaw } : {}) } : {}),
    });
    this.occupancy.setBuilding(b.id, b.cells);
    this.resnapAround(b);
    for (const k of b.cells) this.zones.refresh(k, false);
    this.clearVegetationOf(b);
    return b;
  }

  /**
   * How a building on these cells is drawn against the road in front of it
   * (straight, angled or curved): turned by up to 50° to face the road (a
   * diagonal road is 45° off every side of the grid), then moved along the
   * road's normal until the front meets the kerb — towards the road across a
   * strip of grass, or back from it where a curve cuts into the lot. Visual
   * only; the cells stay where they are.
   *
   * The drawn footprint must not overlap another building's drawn footprint
   * or the road; when it would, the building stays square on its own cells
   * (moving it square onto a curve would leave one corner on the kerb).
   */
  roadSnap(i: number, j: number, w: number, d: number, rot: Rotation): { x: number; z: number; yaw: number } | null {
    const s = this.solveRoadSnap(i, j, w, d, rot);
    return s && this.snapFits(i, j, w, d, s) ? s : null;
  }

  /**
   * A new building took its cells: neighbours drawn over them (turned or moved
   * towards the road before it was there) are snapped again, now seeing it.
   */
  private resnapAround(b: PlacedBuilding): void {
    const mine = this.drawnCorners(b.i, b.j, b.w, b.d, { x: b.ox ?? 0, z: b.oz ?? 0, yaw: b.oyaw ?? 0 }, 0.3);
    // A building on the grid also holds its own cells (it may be drawn back onto them); one laid along a road does not.
    const own = b.free ? null : this.drawnCorners(b.i, b.j, b.w, b.d, null, 0.3);
    const seen = new Set<number>([b.id]);
    const unsnapped: number[] = [];
    const r = 4;
    for (let cj = b.j - r; cj < b.j + b.d + r; cj++) {
      for (let ci = b.i - r; ci < b.i + b.w + r; ci++) {
        if (ci < 0 || cj < 0 || ci >= GRID_CELLS || cj >= GRID_CELLS) continue;
        for (const id of this.occupancy.ownersAt(cj * GRID_CELLS + ci)) {
          if (seen.has(id)) continue;
          seen.add(id);
          const o = this.buildings.items.get(id);
          if (!o || o.free) continue;
          if (!o.ox && !o.oz && !o.oyaw) {
            unsnapped.push(id);
            continue;
          }
          const theirs = this.drawnCorners(o.i, o.j, o.w, o.d, { x: o.ox ?? 0, z: o.oz ?? 0, yaw: o.oyaw ?? 0 }, 0.3);
          if (quadsOverlap(theirs, mine) || (own && quadsOverlap(theirs, own))) this.buildings.resnap(id);
        }
      }
    }
    // Neighbours left square on their cells (no room to meet the kerb when they were built) try again.
    for (const id of unsnapped) this.buildings.resnap(id);
  }

  // ---------------------------------------------------------------- making room for wider roads

  /**
   * Buildings a road of `type` along edge `e` would stand on, and where each
   * can be moved back to, away from the road (null: it has to be demolished).
   * A building moves back by up to three cells, keeping its turn, onto free,
   * owned, dry land that the new road does not reach and from which its front
   * still meets a road; buildings placed off the grid are demolished.
   */
  roadDisplacement(edgeId: number, type: RoadTypeDef): { id: number; to: { i: number; j: number } | null }[] {
    const e = this.roads.edges.get(edgeId);
    if (!e) return [];
    const half = type.width / 2;
    const ids = new Set<number>();
    const pts = sampleBezier(this.roads.curveOf(e), 1.5).points;
    for (let k = 0; k < pts.length; k++) {
      const a = pts[Math.max(0, k - 1)];
      const b = pts[Math.min(pts.length - 1, k + 1)];
      const tl = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      const nx = -(b.z - a.z) / tl;
      const nz = (b.x - a.x) / tl;
      for (let off = -half + 0.5; off <= half - 0.5 + 1e-6; off += 1) {
        const id = this.occupancy.buildingAt(Math.floor((pts[k].x + nx * off) / CELL_SIZE), Math.floor((pts[k].z + nz * off) / CELL_SIZE));
        if (id) ids.add(id);
      }
    }
    const reserved = new Set<number>();
    const clearOfRoad = (k: number) => {
      const x = ((k % GRID_CELLS) + 0.5) * CELL_SIZE;
      const z = (Math.floor(k / GRID_CELLS) + 0.5) * CELL_SIZE;
      return this.roads.closestOnEdge(e, { x, z }).dist > half + CELL_SIZE * 0.72;
    };
    const out: { id: number; to: { i: number; j: number } | null }[] = [];
    for (const id of ids) {
      const b = this.buildings.items.get(id);
      if (!b) continue;
      let to: { i: number; j: number } | null = null;
      if (!b.free) {
        const cx = (b.i + b.w / 2) * CELL_SIZE;
        const cz = (b.j + b.d / 2) * CELL_SIZE;
        const near = this.roads.closestOnEdge(e, { x: cx, z: cz });
        const ax = cx - near.point.x;
        const az = cz - near.point.z;
        const [si, sj] = Math.abs(ax) >= Math.abs(az) ? [Math.sign(ax) || 1, 0] : [0, Math.sign(az) || 1];
        for (let k = 1; k <= 3 && !to; k++) {
          const ni = b.i + si * k;
          const nj = b.j + sj * k;
          const cells = footprintCells(ni, nj, b.w, b.d);
          let ok = ni >= 0 && nj >= 0 && ni + b.w <= GRID_CELLS && nj + b.d <= GRID_CELLS;
          for (const c of cells) {
            if (!ok) break;
            const ci = c % GRID_CELLS;
            const cj = Math.floor(c / GRID_CELLS);
            const other = this.occupancy.building[c];
            ok =
              (other === 0 || other === b.id) &&
              this.occupancy.road[c] === 0 &&
              !reserved.has(c) &&
              this.world.isCellUnlocked(ci, cj) &&
              !this.world.grid.isWater(ci, cj) &&
              clearOfRoad(c);
          }
          if (!ok) continue;
          let hi = -Infinity;
          let lo = Infinity;
          for (let dj = 0; dj <= b.d; dj++) {
            for (let di = 0; di <= b.w; di++) {
              const h = this.world.field.vertex(ni + di, nj + dj);
              hi = Math.max(hi, h);
              lo = Math.min(lo, h);
            }
          }
          if (hi - lo > MAX_FOUNDATION_DROP) continue;
          // Still facing a road (the widened one, or another).
          const reach = frontCells(ni, nj, b.w, b.d, b.rot, 1)
            .concat(frontCells(ni, nj, b.w, b.d, b.rot, 2), frontCells(ni, nj, b.w, b.d, b.rot, 3))
            .some(([ci, cj]) => this.occupancy.hasRoad(ci, cj) || !clearOfRoad(cj * GRID_CELLS + ci));
          if (!reach) continue;
          to = { i: ni, j: nj };
          for (const c of cells) reserved.add(c);
        }
      }
      out.push({ id, to });
    }
    return out;
  }

  /** Moves a building to another lot of the same size (keeps its id, residents and state). */
  relocateBuilding(id: number, i: number, j: number): boolean {
    const b = this.buildings.items.get(id);
    if (!b || b.free) return false;
    this.occupancy.clearBuilding(id, b.cells);
    const cells = footprintCells(i, j, b.w, b.d);
    let baseY = -Infinity;
    let minY = Infinity;
    for (let dj = 0; dj <= b.d; dj++) {
      for (let di = 0; di <= b.w; di++) {
        const h = this.world.field.vertex(i + di, j + dj);
        baseY = Math.max(baseY, h);
        minY = Math.min(minY, h);
      }
    }
    const moved = this.buildings.relocate(id, i, j, cells, baseY, minY);
    if (!moved) {
      this.occupancy.setBuilding(id, b.cells);
      return false;
    }
    this.occupancy.setBuilding(id, moved.cells);
    // Growables take their zoning (and look) with them; player buildings clear it.
    if (moved.zone) this.zones.set(moved.cells, moved.zone, () => false);
    else this.zones.set(moved.cells, ZoneType.None, () => false);
    this.clearVegetationOf(moved);
    this.resnapAround(moved);
    return true;
  }

  /**
   * The city's entry road became the widest road: in a city saved before that, buildings
   * standing on its new width move back (or are demolished when they can't). Returns how many.
   */
  fitEntryRoads(): { moved: number; removed: number } {
    let moved = 0;
    let removed = 0;
    for (const e of [...this.roads.edges.values()]) {
      if (e.typeId !== 'citylink') continue;
      for (const d of this.roadDisplacement(e.id, getRoadType('citylink'))) {
        if (d.to && this.relocateBuilding(d.id, d.to.i, d.to.j)) {
          moved++;
          continue;
        }
        const b = this.buildings.items.get(d.id);
        if (!b) continue;
        if (b.zone) this.removeGrowable(d.id);
        else {
          this.buildings.remove(d.id);
          this.occupancy.clearBuilding(d.id, b.cells);
        }
        removed++;
      }
    }
    return { moved, removed };
  }

  /** Re-snaps the buildings near a road whose shape or width changed (their kerb moved). */
  private resnapNear(e: RoadEdge): void {
    const r = getRoadType(e.typeId).width / 2 + CELL_SIZE * 3;
    const seen = new Set<number>();
    for (const p of e.poly.points) {
      for (let cj = Math.floor((p.z - r) / CELL_SIZE); cj <= Math.floor((p.z + r) / CELL_SIZE); cj++) {
        for (let ci = Math.floor((p.x - r) / CELL_SIZE); ci <= Math.floor((p.x + r) / CELL_SIZE); ci++) {
          const id = this.occupancy.buildingAt(ci, cj);
          if (!id || seen.has(id)) continue;
          seen.add(id);
          this.buildings.resnap(id);
        }
      }
    }
  }

  // ---------------------------------------------------------------- road magnet (free placement)

  /**
   * Hand placement beside an angled or curved road, the way a builder lines a
   * house up with the street: when the cursor is within reach of such a road
   * the building turns to the road's direction at that point (any angle, not
   * 90° steps), its whole front is laid along the kerb, and it slides along
   * the road with the cursor. If it would hit another building it slides
   * aside, and when a neighbour is close it closes the gap. Returns null when
   * no such road is near (the grid placement applies) or the road runs along
   * the grid (grid lots already meet it).
   */
  magnetPlan(defId: string, x: number, z: number): BuildingPlan | null {
    const def = getBuilding(defId);
    if (def.utility?.requiresShore) return null;
    const first = this.magnetSpot(def.footprint, x, z);
    // Square to the grid already: the grid placement is the same, and neater.
    if (!first || squareToGrid(first.yaw)) return null;
    const fits = (s: FreeSpot) => this.freeGeometryErrors(def.footprint, s).length === 0;
    return this.planFree(defId, this.magnetSlide(def.footprint, x, z, first, fits, 2.5) ?? first);
  }

  /**
   * From the magnet spot nearest (x, z), slides along the road to the nearest
   * place that `fits` (up to `span` m either way, 1.5 lot widths by default), then closes a gap of
   * up to `close` m to a neighbour, so buildings stand side by side. Null when
   * nothing fits.
   */
  private magnetSlide(
    footprint: readonly [number, number] | number[],
    x: number,
    z: number,
    first: FreeSpot & { tx: number; tz: number },
    fits: (s: FreeSpot) => boolean,
    close: number,
    span = Math.max(footprint[0], footprint[1]) * CELL_SIZE * 1.5,
  ): FreeSpot | null {
    let best: { spot: FreeSpot; shift: number } | null = fits(first) ? { spot: first, shift: 0 } : null;
    for (let k = 1; !best && k <= span; k++) {
      for (const sgn of [1, -1]) {
        const s = this.magnetSpot(footprint, x + first.tx * sgn * k, z + first.tz * sgn * k);
        if (s && fits(s)) {
          best = { spot: s, shift: sgn * k };
          break;
        }
      }
    }
    if (!best) return null;
    const from = best;
    // Magnet to the nearer neighbour: close the gap along the road (none when it already touches one),
    // a metre at a time, then the last metre a quarter at a time.
    const steps: number[] = [];
    for (let t = 1; t < close; t++) steps.push(t);
    steps.push(close);
    let pick: { spot: FreeSpot; travel: number } | null = null;
    for (const sgn of [1, -1]) {
      const at = (t: number) => this.magnetSpot(footprint, x + first.tx * (from.shift + sgn * t), z + first.tz * (from.shift + sgn * t));
      let last: { spot: FreeSpot; travel: number } | null = null;
      let hit = false;
      let stop = Infinity;
      for (const t of steps) {
        const s = at(t);
        if (!s) break;
        if (!fits(s)) {
          hit = this.freeGeometryErrors(footprint, s).includes(tr('Başka bir binayla çakışıyor'));
          stop = t;
          break;
        }
        last = { spot: s, travel: t };
      }
      if (!hit) continue;
      for (let t = (last?.travel ?? 0) + 0.25; t < stop - 1e-6; t += 0.25) {
        const s = at(t);
        if (!s || !fits(s)) break;
        last = { spot: s, travel: t };
      }
      if (!last) return from.spot;
      if (!pick || last.travel < pick.travel) pick = last;
    }
    return pick?.spot ?? from.spot;
  }

  /**
   * Where a growable found on a grid lot is built when that lot faces an
   * angled or curved road: turned to the road with its front at the kerb, up
   * against its neighbours, on cells of its own zone (the way lots run along
   * a street, not a stair of squares with grass wedges between them and the
   * road). Null: the road runs with the grid, build the lot as found. 'skip':
   * no such place fits here and the square lot would not meet the road either.
   */
  private growAlongRoad(lot: Lot): { spot: FreeSpot; cells: number[]; baseY: number; minY: number } | null | 'skip' {
    const def = lot.def;
    const fits = this.growFits(def);
    if (lot.free) return fits(lot.free) ? this.freeGround(def, lot.free) : 'skip';
    const cx = (lot.i + lot.w / 2) * CELL_SIZE;
    const cz = (lot.j + lot.d / 2) * CELL_SIZE;
    const first = this.magnetSpot(def.footprint, cx, cz);
    if (!first || squareToGrid(first.yaw)) return null;
    const spot = this.magnetSlide(def.footprint, cx, cz, first, fits, CELL_SIZE * 1.25);
    if (spot) return this.freeGround(def, spot);
    // No room along the road: the square lot, only if it too is drawn at the kerb.
    const flush = frontCells(lot.i, lot.j, lot.w, lot.d, lot.rot, 1).every(([ci, cj]) => this.occupancy.hasRoad(ci, cj));
    return flush || this.roadSnap(lot.i, lot.j, lot.w, lot.d, lot.rot) ? null : 'skip';
  }

  /**
   * Growables built square on the grid beside an angled or curved road before
   * they grew along it (older saves): each one whose front does not meet the
   * kerb is turned to the road and moved up to it, next to its neighbours, on
   * cells of its own zone, keeping its id, level and who lives or works there.
   * Its neighbours on the grid already turned to that road are laid along it
   * with it (their cells stand in the way otherwise). One with no room stays
   * as it was. Returns how many that stood off the kerb now meet it.
   */
  fitGrowablesToRoads(): number {
    const growables = [...this.buildings.items.values()].filter((b) => b.zone && !b.free && b.state !== 'burning');
    // Square on their cells (no room to meet the kerb when built, or saved before snapping): try again.
    for (const b of growables) if (!b.ox && !b.oz && !b.oyaw) this.buildings.resnap(b.id);
    const gaps = new Map(growables.map((b) => [b.id, this.drawnFrontGap(b)]));
    const off = new Set(growables.filter((b) => this.looseBesideAngledRoad(b)).map((b) => b.id));
    if (off.size === 0) return 0;
    const turned = (b: PlacedBuilding) => Math.abs(b.oyaw ?? 0) > (3 * Math.PI) / 180;
    const loose = growables.filter((b) => off.has(b.id) || turned(b));
    // A second row: far back from the kerb, behind the stair of lots (last: the street may have no room for it).
    const deep = (b: PlacedBuilding) => off.has(b.id) && gaps.get(b.id)! >= CELL_SIZE * 0.75;
    // Front row first, each in order along its road so it closes up to the one before (as a street fills).
    const along = new Map(
      loose.map((b) => {
        const hit = this.roads.nearestEdge((b.i + b.w / 2) * CELL_SIZE, (b.j + b.d / 2) * CELL_SIZE, CELL_SIZE * 6, true);
        return [b.id, (deep(b) ? 1e6 : 0) + (hit ? hit.edge.id * 2 + hit.t : 1e5)];
      }),
    );
    loose.sort((x, y) => along.get(x.id)! - along.get(y.id)! || x.id - y.id);
    this.relayTogether(loose);
    // Any left where they were may still find room one at a time.
    this.relayOneByOne(loose.filter((b) => this.buildings.items.has(b.id) && !b.free && off.has(b.id)));
    return loose.filter((b) => off.has(b.id) && b.free).length;
  }

  /**
   * Is this building's drawn front off the kerb of an angled or curved road:
   * some of it 1.5 m or more away (a square lot on a diagonal touches it with
   * one corner at most)?
   */
  private looseBesideAngledRoad(b: PlacedBuilding): boolean {
    const gap = this.drawnFrontGap(b, true);
    if (gap < 1.5 || !Number.isFinite(gap)) return false;
    const first = this.magnetSpot(getBuilding(b.defId).footprint, (b.i + b.w / 2) * CELL_SIZE, (b.j + b.d / 2) * CELL_SIZE);
    return !!first && !squareToGrid(first.yaw);
  }

  /**
   * Re-lays the loose buildings all at once: off their cells first, so
   * neighbours in a stair along the road don't block each other, then each
   * laid at the kerb in turn. One with no room stays where it was, and the
   * others are laid again around it; a re-laid building still in the way of
   * one left in place goes back to where it was too (the old places never
   * clashed, so this ends).
   */
  private relayTogether(loose: PlacedBuilding[]): void {
    const before = new Map(loose.map((b) => [b.id, { ...b, cells: [...b.cells] }]));
    const touched = new Set<number>();
    for (const b of loose) for (const k of b.cells) touched.add(k);
    const keep = new Set<number>();
    let placed: PlacedBuilding[] = [];
    let pending: PlacedBuilding[] = [];
    for (let attempt = 0; attempt < 3; attempt++) {
      const movers = loose.filter((b) => !keep.has(b.id));
      for (const b of movers) this.occupancy.clearBuilding(b.id, b.cells);
      pending = movers;
      // Twice: the ones with no room at first may find it once the street has closed up.
      for (let round = 0; round < 2 && pending.length; round++) {
        const next: PlacedBuilding[] = [];
        for (const b of pending) {
          const found = this.relayTarget(b);
          if (!found) {
            next.push(b);
            continue;
          }
          this.applyRelay(b, found);
          for (const k of found.cells) touched.add(k);
          placed.push(b);
        }
        pending = next;
      }
      for (const b of pending) this.occupancy.setBuilding(b.id, b.cells);
      // Done when those left over that must stay stand clear; else try again with them kept in place.
      const stuck = pending.filter((b) => this.inTheWayOf(b).length > 0);
      if (stuck.length === 0 || attempt === 2) break;
      for (const b of stuck) keep.add(b.id);
      for (const q of placed) {
        this.occupancy.clearBuilding(q.id, q.cells);
        this.buildings.reset(q.id, before.get(q.id)!);
        this.occupancy.setBuilding(q.id, q.cells);
      }
      placed = [];
    }
    pending = loose.filter((b) => !placed.includes(b));
    const moved = new Set(placed.map((b) => b.id));
    const queue = [...pending];
    while (queue.length) {
      const k = queue.pop()!;
      for (const id of this.inTheWayOf(k)) {
        if (!moved.has(id)) continue;
        const q = this.buildings.items.get(id)!;
        this.occupancy.clearBuilding(id, q.cells);
        this.buildings.reset(id, before.get(id)!);
        this.occupancy.setBuilding(id, q.cells);
        moved.delete(id);
        queue.push(q);
      }
    }
    for (const b of placed) {
      if (!moved.has(b.id)) continue;
      this.resnapAround(b);
      this.clearVegetationOf(b);
    }
    // The zone map saw cells come and go on the way: settle it on the end state.
    for (const k of touched) this.zones.refresh(k, this.isCellFree(k));
    this.zones.touch([...touched]);
  }

  /** Re-lays loose buildings one at a time (each only where it has room now); two passes. */
  private relayOneByOne(loose: PlacedBuilding[]): number {
    let moved = 0;
    for (let pass = 0; pass < 2; pass++) {
      let now = 0;
      for (const b of loose) {
        if (b.free || !this.buildings.items.has(b.id)) continue;
        const found = this.withoutOwnCells(b, () => this.relayTarget(b));
        if (!found) continue;
        this.applyRelay(b, found);
        this.resnapAround(b);
        this.clearVegetationOf(b);
        now++;
      }
      moved += now;
      if (now === 0) break;
    }
    return moved;
  }

  /** Where a loose growable (its cells counted free) stands along the road: at the kerb, by its neighbours, on its zone. */
  private relayTarget(b: PlacedBuilding): { spot: FreeSpot; cells: number[]; baseY: number; minY: number } | null {
    const def = getBuilding(b.defId);
    // From where it is drawn: one already at the kerb stays about where it is.
    const cx = (b.i + b.w / 2) * CELL_SIZE + (b.ox ?? 0);
    const cz = (b.j + b.d / 2) * CELL_SIZE + (b.oz ?? 0);
    const first = this.magnetSpot(def.footprint, cx, cz);
    if (!first || squareToGrid(first.yaw)) return null;
    const spot = this.magnetSlide(def.footprint, cx, cz, first, this.growFits(def), CELL_SIZE * 1.25, CELL_SIZE * 1.5);
    return spot && this.freeGround(def, spot);
  }

  private applyRelay(b: PlacedBuilding, found: { spot: FreeSpot; cells: number[]; baseY: number; minY: number }): void {
    const at = this.nominalLot(getBuilding(b.defId).footprint, found.spot);
    // Cells first, so the zone map sees the lot it leaves and the one it takes.
    this.occupancy.clearBuilding(b.id, b.cells);
    this.occupancy.setBuilding(b.id, found.cells);
    this.buildings.relay(b.id, { i: at.i, j: at.j, rot: at.rot, w: at.w, d: at.d, baseY: found.baseY, minY: found.minY }, { cells: found.cells, ox: at.ox, oz: at.oz, oyaw: at.oyaw });
  }

  /** Buildings standing on building b's cells or over it as drawn. */
  private inTheWayOf(b: PlacedBuilding): number[] {
    const out = new Set<number>();
    for (const k of b.cells) for (const id of this.occupancy.ownersAt(k)) if (id !== b.id) out.add(id);
    const mine = this.drawnCorners(b.i, b.j, b.w, b.d, { x: b.ox ?? 0, z: b.oz ?? 0, yaw: b.oyaw ?? 0 }, 0.3);
    const seen = new Set<number>([b.id]);
    for (let cj = b.j - 3; cj < b.j + b.d + 3; cj++) {
      for (let ci = b.i - 3; ci < b.i + b.w + 3; ci++) {
        if (ci < 0 || cj < 0 || ci >= GRID_CELLS || cj >= GRID_CELLS) continue;
        for (const id of this.occupancy.ownersAt(cj * GRID_CELLS + ci)) {
          if (seen.has(id)) continue;
          seen.add(id);
          const o = this.buildings.items.get(id);
          if (o && quadsOverlap(mine, this.drawnCorners(o.i, o.j, o.w, o.d, { x: o.ox ?? 0, z: o.oz ?? 0, yaw: o.oyaw ?? 0 }, 0.3))) out.add(id);
        }
      }
    }
    return [...out];
  }

  /** Gap (m) from a building's drawn front (centre and both corners) to the nearest kerb: the smallest (or the largest). */
  private drawnFrontGap(b: PlacedBuilding, largest = false): number {
    const yaw = (b.rot * Math.PI) / 2 + (b.oyaw ?? 0);
    const fp = getBuilding(b.defId).footprint;
    const hw = (fp[0] * CELL_SIZE) / 2;
    const hd = (fp[1] * CELL_SIZE) / 2;
    const cx = (b.i + b.w / 2) * CELL_SIZE + (b.ox ?? 0);
    const cz = (b.j + b.d / 2) * CELL_SIZE + (b.oz ?? 0);
    const accept = (e: RoadEdge) => !this.roads.isElevated(e);
    let gap = largest ? -Infinity : Infinity;
    for (const s of [0, 0.95, -0.95]) {
      const x = cx + Math.sin(yaw) * hd + Math.cos(yaw) * hw * s;
      const z = cz + Math.cos(yaw) * hd - Math.sin(yaw) * hw * s;
      const near = this.roads.nearestEdge(x, z, CELL_SIZE * 4, true, accept);
      const g = near ? near.dist - getRoadType(near.edge.typeId).width / 2 : Infinity;
      gap = largest ? Math.max(gap, g) : Math.min(gap, g);
    }
    return gap;
  }

  /**
   * A lot for seed cell k beside an angled or curved road where no square
   * grid lot fits any more (the gaps left between buildings turned to the
   * road): the first of the zone's templates that fits along the road there.
   * Null beside roads that run with the grid, or when nothing fits.
   */
  freeLotAt(k: number, zone: ZoneKind, rand: () => number): Lot | null {
    const i = k % GRID_CELLS;
    const j = Math.floor(k / GRID_CELLS);
    if (this.zones.zone[k] !== zone || roadFacings(i, j, this.lotWorld).length === 0) return null;
    const x = (i + 0.5) * CELL_SIZE;
    const z = (j + 0.5) * CELL_SIZE;
    const templates = zonedTemplates(zone, 1, undefined, this.rulesAt(i, j));
    for (let n = templates.length - 1; n > 0; n--) {
      const m = Math.floor(rand() * (n + 1));
      [templates[n], templates[m]] = [templates[m], templates[n]];
    }
    for (const def of templates) {
      const first = this.magnetSpot(def.footprint, x, z);
      if (!first || squareToGrid(first.yaw)) return null;
      // Only close by: the seed's own gap, not a place further along the street.
      const spot = this.magnetSlide(def.footprint, x, z, first, this.growFits(def), CELL_SIZE * 1.25, CELL_SIZE / 2);
      if (!spot) continue;
      const at = this.nominalLot(def.footprint, spot);
      const g = this.freeGround(def, spot);
      return { def, i: at.i, j: at.j, rot: at.rot, w: at.w, d: at.d, baseY: g.baseY, minY: g.minY, free: spot };
    }
    return null;
  }

  /** Can a growable stand at this free spot: clear of roads and buildings as drawn, on dry cells of its own zone, on gentle ground? */
  private growFits(def: BuildingDef): (s: FreeSpot) => boolean {
    const zone = def.zone!;
    return (s) => {
      if (this.freeGeometryErrors(def.footprint, s).length) return false;
      for (const k of this.freeCells(def.footprint, s).cells) {
        if (this.zones.zone[k] !== zone || !this.world.grid.isBuildable(k % GRID_CELLS, Math.floor(k / GRID_CELLS))) return false;
      }
      const g = this.freeGround(def, s);
      return g.baseY - g.minY <= MAX_LOT_SLOPE;
    };
  }

  /** Cells and ground heights (highest, lowest) under a free spot. */
  private freeGround(def: BuildingDef, spot: FreeSpot): { spot: FreeSpot; cells: number[]; baseY: number; minY: number } {
    const h = [...this.freeQuad(def.footprint, spot), spot].map((p) => this.world.heightAt(p.x, p.z));
    return { spot, cells: this.freeCells(def.footprint, spot).cells, baseY: Math.max(...h), minY: Math.min(...h) };
  }

  /**
   * Where a building of this footprint (cells, at rot 0) is drawn when pulled
   * to the road nearest (x, z): centre, absolute turn, and the road direction.
   */
  private magnetSpot(footprint: readonly [number, number] | number[], x: number, z: number): (FreeSpot & { tx: number; tz: number }) | null {
    const hw = (footprint[0] * CELL_SIZE) / 2;
    const hd = (footprint[1] * CELL_SIZE) / 2;
    const accept = (e: RoadEdge) => !this.roads.isElevated(e) && getRoadType(e.typeId).category !== 'highway';
    const hit = this.roads.nearestEdge(x, z, hd * 2 + MAGNET_REACH, true, accept);
    if (!hit) return null;
    const surface = getRoadType(hit.edge.typeId).width / 2;
    if (hit.dist - surface > hd * 2 + MAGNET_REACH) return null;
    const t = bezierTangent(this.roads.curveOf(hit.edge), hit.t);
    // Normal towards the cursor's side of the road.
    let nx = -t.z;
    let nz = t.x;
    if ((x - hit.point.x) * nx + (z - hit.point.z) * nz < 0) (nx = -nx), (nz = -nz);
    const laid = this.layFront(hit.point.x + nx * (surface + 0.1 + hd), hit.point.z + nz * (surface + 0.1 + hd), Math.atan2(-nx, -nz), hd, hw, nx, nz);
    return laid ? { ...laid, tx: t.x, tz: t.z } : null;
  }

  /**
   * Lays a front (half depth hd, half width hw) along the road: parallel to
   * the chord between the road points nearest its corners, then moved along
   * the normal until its nearest point is 0.1 m from the kerb.
   */
  private layFront(cx: number, cz: number, yaw: number, hd: number, hw: number, nx: number, nz: number): FreeSpot | null {
    const accept = (e: RoadEdge) => !this.roads.isElevated(e);
    const front = (a: number) => ({ fx: Math.sin(a), fz: Math.cos(a), px: Math.cos(a), pz: -Math.sin(a) });
    for (let k = 0; k < 3; k++) {
      const { fx, fz, px, pz } = front(yaw);
      const ends = [1, -1].map((side) => this.roads.nearestEdge(cx + fx * hd + px * hw * side, cz + fz * hd + pz * hw * side, CELL_SIZE * 3, true, accept)?.point);
      if (!ends[0] || !ends[1]) break;
      let tx = ends[0].x - ends[1].x;
      let tz = ends[0].z - ends[1].z;
      const tl = Math.hypot(tx, tz);
      if (tl < 1e-3) break;
      tx /= tl;
      tz /= tl;
      let qx = -tz;
      let qz = tx;
      if (qx * nx + qz * nz < 0) (qx = -qx), (qz = -qz);
      nx = qx;
      nz = qz;
      const next = Math.atan2(-nx, -nz);
      const done = Math.abs(next - yaw) < 1e-3;
      yaw = next;
      if (done) break;
    }
    const { fx, fz, px, pz } = front(yaw);
    const gapAt = (ox: number, oz: number): number => {
      const near = this.roads.nearestEdge(ox, oz, CELL_SIZE * 3, true, accept);
      if (!near) return Infinity;
      const side = (ox - near.point.x) * nx + (oz - near.point.z) * nz >= 0 ? 1 : -1;
      return side * near.dist - getRoadType(near.edge.typeId).width / 2;
    };
    for (let k = 0; k < 8; k++) {
      const g =
        Math.min(
          gapAt(cx + fx * hd, cz + fz * hd),
          gapAt(cx + fx * hd + px * hw * 0.95, cz + fz * hd + pz * hw * 0.95),
          gapAt(cx + fx * hd - px * hw * 0.95, cz + fz * hd - pz * hw * 0.95),
        ) - 0.1;
      if (!Number.isFinite(g)) return null;
      cx += fx * g;
      cz += fz * g;
      if (Math.abs(g) < 0.02) break;
    }
    return { x: cx, z: cz, yaw: Math.atan2(Math.sin(yaw), Math.cos(yaw)) };
  }

  /** The grid lot a freely placed building is filed under (its nearest quarter turn and cells). */
  private nominalLot(footprint: readonly [number, number] | number[], spot: FreeSpot): { i: number; j: number; w: number; d: number; rot: Rotation; ox: number; oz: number; oyaw: number } {
    const quarter = Math.PI / 2;
    const q = Math.round(spot.yaw / quarter);
    const rot = (((q % 4) + 4) % 4) as Rotation;
    const [w, d] = rot % 2 === 0 ? [footprint[0], footprint[1]] : [footprint[1], footprint[0]];
    const i = Math.round(spot.x / CELL_SIZE - w / 2);
    const j = Math.round(spot.z / CELL_SIZE - d / 2);
    return { i, j, w, d, rot, ox: spot.x - (i + w / 2) * CELL_SIZE || 0, oz: spot.z - (j + d / 2) * CELL_SIZE || 0, oyaw: spot.yaw - q * quarter || 0 };
  }

  /** Corners of a freely placed footprint. */
  private freeQuad(footprint: readonly [number, number] | number[], s: FreeSpot, inset = 0): { x: number; z: number }[] {
    const hx = (footprint[0] * CELL_SIZE) / 2 - inset;
    const hz = (footprint[1] * CELL_SIZE) / 2 - inset;
    const cos = Math.cos(s.yaw);
    const sin = Math.sin(s.yaw);
    return [
      [-hx, -hz],
      [hx, -hz],
      [hx, hz],
      [-hx, hz],
    ].map(([x, z]) => ({ x: s.x + x * cos + z * sin, z: s.z - x * sin + z * cos }));
  }

  /** Cells a freely placed footprint covers (by more than a sliver), and why it can't stand there. */
  private freeCells(footprint: readonly [number, number] | number[], s: FreeSpot): { cells: number[]; errors: string[] } {
    const quad = this.freeQuad(footprint, s, 0.4);
    const xs = quad.map((p) => p.x);
    const zs = quad.map((p) => p.z);
    const errors = new Set<string>();
    const cells: number[] = [];
    for (let j = Math.floor(Math.min(...zs) / CELL_SIZE); j <= Math.floor(Math.max(...zs) / CELL_SIZE); j++) {
      for (let i = Math.floor(Math.min(...xs) / CELL_SIZE); i <= Math.floor(Math.max(...xs) / CELL_SIZE); i++) {
        const cell = [
          { x: i * CELL_SIZE, z: j * CELL_SIZE },
          { x: (i + 1) * CELL_SIZE, z: j * CELL_SIZE },
          { x: (i + 1) * CELL_SIZE, z: (j + 1) * CELL_SIZE },
          { x: i * CELL_SIZE, z: (j + 1) * CELL_SIZE },
        ];
        if (!quadsOverlap(cell, quad)) continue;
        if (i < 0 || j < 0 || i >= GRID_CELLS || j >= GRID_CELLS) {
          errors.add(tr('Harita sınırlarının dışında'));
          continue;
        }
        // Road cells are shared with the road (the surface itself is checked apart).
        if (this.occupancy.hasRoad(i, j)) continue;
        if (!this.world.isCellUnlocked(i, j)) errors.add(tr('Satın alınmamış arazi'));
        if (this.world.grid.isWater(i, j)) errors.add(tr('Su üzerine inşa edilemez'));
        // A cell another building turned to the road also stands on is shared (their
        // drawn lots are checked apart); a building square on the grid owns its cells.
        if (this.occupancy.ownersAt(j * GRID_CELLS + i).some((id) => !this.buildings.items.get(id)?.free)) errors.add(tr('Başka bir binayla çakışıyor'));
        cells.push(j * GRID_CELLS + i);
      }
    }
    if (cells.length === 0) errors.add(tr('Yolun üzerine inşa edilemez'));
    return { cells, errors: [...errors] };
  }

  /** Errors of a free footprint against the road surface and other buildings as drawn. */
  private freeGeometryErrors(footprint: readonly [number, number] | number[], s: FreeSpot): string[] {
    const { errors } = this.freeCells(footprint, s);
    const mine = this.freeQuad(footprint, s, 0.3);
    const xs = mine.map((p) => p.x);
    const zs = mine.map((p) => p.z);
    const seen = new Set<number>();
    const r = 2;
    let clash = false;
    for (let cj = Math.floor(Math.min(...zs) / CELL_SIZE) - r; cj <= Math.floor(Math.max(...zs) / CELL_SIZE) + r && !clash; cj++) {
      for (let ci = Math.floor(Math.min(...xs) / CELL_SIZE) - r; ci <= Math.floor(Math.max(...xs) / CELL_SIZE) + r && !clash; ci++) {
        if (ci < 0 || cj < 0 || ci >= GRID_CELLS || cj >= GRID_CELLS) continue;
        for (const id of this.occupancy.ownersAt(cj * GRID_CELLS + ci)) {
          if (seen.has(id)) continue;
          seen.add(id);
          const o = this.buildings.items.get(id);
          if (o && quadsOverlap(mine, this.drawnCorners(o.i, o.j, o.w, o.d, { x: o.ox ?? 0, z: o.oz ?? 0, yaw: o.oyaw ?? 0 }, 0.3))) {
            clash = true;
            break;
          }
        }
      }
    }
    const out = new Set(errors);
    if (clash) out.add(tr('Başka bir binayla çakışıyor'));
    const accept = (e: RoadEdge) => !this.roads.isElevated(e);
    for (let k = 0; k < 4; k++) {
      const a = mine[k];
      const b = mine[(k + 1) % 4];
      for (const p of [a, { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }]) {
        const near = this.roads.nearestEdge(p.x, p.z, CELL_SIZE, true, accept);
        if (near && near.dist < getRoadType(near.edge.typeId).width / 2 - 0.2) out.add(tr('Yolun üzerine inşa edilemez'));
      }
    }
    return [...out];
  }

  /** Validates a freely placed building (turned and moved to a road) at `spot`. */
  planFree(defId: string, spot: FreeSpot): BuildingPlan {
    const def = getBuilding(defId);
    const lot = this.nominalLot(def.footprint, spot);
    // Price, budget, unlocks and one-of-a-kind rules come from the ordinary plan.
    const base = this.planBuilding(defId, lot.i, lot.j, lot.rot);
    const errors = base.errors.filter((e) => e === tr('Yetersiz bütçe') || e.startsWith(tr('Kilitli')) || e.endsWith(tr('zaten inşa edildi')));
    const geo = this.freeGeometryErrors(def.footprint, spot);
    const { cells } = this.freeCells(def.footprint, spot);
    const quad = this.freeQuad(def.footprint, spot);
    const heights = [...quad, spot].map((p) => this.world.heightAt(p.x, p.z));
    const baseY = Math.max(...heights);
    const minY = Math.min(...heights);
    if (baseY - minY > MAX_FOUNDATION_DROP) geo.push(tr('Arazi çok eğimli'));
    errors.unshift(...geo);
    return {
      ...base,
      i: lot.i,
      j: lot.j,
      rot: lot.rot,
      w: lot.w,
      d: lot.d,
      baseY,
      minY,
      centerX: spot.x,
      centerZ: spot.z,
      roadAccess: true,
      valid: errors.length === 0,
      errors,
      free: { ...spot, cells, ox: lot.ox, oz: lot.oz, oyaw: lot.oyaw },
    };
  }

  /** The plan to rebuild a building where it stood (free or on the grid). */
  private planAt(defId: string, at: Spot): BuildingPlan {
    return at.free ? this.planFree(defId, at.free) : this.planBuilding(defId, at.i, at.j, at.rot);
  }

  /** Does a building reach a road? (Free ones: their front is at a kerb.) */
  roadAccessOf(b: PlacedBuilding): boolean {
    if (!b.free) {
      if (hasRoadAccess(b.i, b.j, b.w, b.d, b.rot, this.placementWorld)) return true;
      // Drawn up to an angled kerb, over cells it shares with its neighbours.
      return (!!b.ox || !!b.oz || !!b.oyaw) && this.drawnFrontGap(b) < CELL_SIZE / 2;
    }
    const [fx, fz] = [Math.sin(b.rot * (Math.PI / 2) + (b.oyaw ?? 0)), Math.cos(b.rot * (Math.PI / 2) + (b.oyaw ?? 0))];
    const depth = (getBuilding(b.defId).footprint[1] * CELL_SIZE) / 2;
    const x = (b.i + b.w / 2) * CELL_SIZE + (b.ox ?? 0) + fx * depth;
    const z = (b.j + b.d / 2) * CELL_SIZE + (b.oz ?? 0) + fz * depth;
    const near = this.roads.nearestEdge(x, z, CELL_SIZE * 2, true, (e) => !this.roads.isElevated(e));
    return !!near && near.dist - getRoadType(near.edge.typeId).width / 2 < 2;
  }

  /**
   * Would a building on these cells close another one's way to the street
   * (one set a cell back from it)? `ignore`: buildings that go anyway.
   */
  private closesWay(cells: readonly number[], ignore: ReadonlySet<number> = new Set()): boolean {
    const taken = new Set(cells);
    const seen = new Set<number>(ignore);
    const world: PlacementWorld = { ...this.placementWorld, buildingAt: (i, j) => (taken.has(j * GRID_CELLS + i) ? -1 : this.occupancy.buildingAt(i, j)) };
    for (const k of cells) {
      for (const o of [k + 1, k - 1, k + GRID_CELLS, k - GRID_CELLS]) {
        const id = this.occupancy.building[o] ?? 0;
        if (id === 0 || seen.has(id)) continue;
        seen.add(id);
        const b = this.buildings.items.get(id);
        if (b && !b.free && hasRoadAccess(b.i, b.j, b.w, b.d, b.rot, this.placementWorld) && !hasRoadAccess(b.i, b.j, b.w, b.d, b.rot, world)) return true;
      }
    }
    return false;
  }

  /**
   * Homes and shops standing right behind another building, with no way to a
   * street (older saves allowed it): turned to a street at their side if there
   * is one, otherwise taken down so the block's inside becomes a shared yard.
   * Hand-placed ones refund half their price; heritage sites stay.
   */
  openBackRows(): { turned: number; removed: number; refund: number } {
    const out = { turned: 0, removed: 0, refund: 0 };
    const boxed = (b: PlacedBuilding) => {
      if (!b.zone || b.free || b.heritage || this.roadAccessOf(b)) return false;
      const front = frontCells(b.i, b.j, b.w, b.d, b.rot, 1);
      // Closed off by a building in front. (One whose road was taken away keeps its time to get a new one.)
      return front.every(([ci, cj]) => this.occupancy.buildingAt(ci, cj) !== 0);
    };
    for (const b of [...this.buildings.items.values()].filter(boxed)) {
      const turns = (b.w === b.d ? [1, 3, 2] : [2]).map((t) => ((b.rot + t) % 4) as Rotation);
      const rot = turns.find((r) => hasRoadAccess(b.i, b.j, b.w, b.d, r, this.placementWorld));
      if (rot !== undefined) {
        this.buildings.move(b.id, { i: b.i, j: b.j, rot, w: b.w, d: b.d, baseY: b.baseY, minY: b.minY });
        out.turned++;
        continue;
      }
      out.refund += this.demolishBuilding(b.id);
      out.removed++;
    }
    return out;
  }

  // ---------------------------------------------------------------- shared yards

  private yardsDirty = true;
  private yardList: Courtyard[] = [];
  private readonly yardOfCell = new Map<number, Courtyard>();
  private readonly yardOfBuilding = new Map<number, Courtyard>();
  /** Bumped whenever the yards change. */
  yardsVersion = 0;

  /**
   * The shared yards inside the city's blocks: ground no street reaches,
   * closed in by buildings (see findCourtyards). Nothing is stored: they
   * follow from what is built, and go when a road or building comes.
   */
  courtyards(): readonly Courtyard[] {
    if (!this.yardsDirty) return this.yardList;
    this.yardsDirty = false;
    const grid = this.world.grid;
    const list = findCourtyards({
      hasRoad: (i, j) => this.occupancy.hasRoad(i, j),
      buildingAt: (i, j) => this.occupancy.buildingAt(i, j),
      isOpenGround: (i, j) => grid.isBuildable(i, j) && this.farms.crop[j * GRID_CELLS + i] === 0 && this.world.isCellUnlocked(i, j),
      zoneOf: (id) => this.buildings.items.get(id)?.zone ?? 0,
    });
    const same = list.length === this.yardList.length && list.every((y, n) => {
      const o = this.yardList[n];
      return y.kind === o.kind && y.cells.length === o.cells.length && y.cells.every((k, m) => k === o.cells[m]);
    });
    this.yardList = list;
    this.yardOfCell.clear();
    this.yardOfBuilding.clear();
    for (const y of list) {
      for (const k of y.cells) this.yardOfCell.set(k, y);
      for (const id of y.buildings) if ((this.yardOfBuilding.get(id)?.cells.length ?? 0) < y.cells.length) this.yardOfBuilding.set(id, y);
    }
    if (!same) this.yardsVersion++;
    return list;
  }

  yardAt(k: number): Courtyard | undefined {
    this.courtyards();
    return this.yardOfCell.get(k);
  }

  /** The (largest) yard a building shares. */
  yardOf(buildingId: number): Courtyard | undefined {
    this.courtyards();
    return this.yardOfBuilding.get(buildingId);
  }

  /** Drawn corners of a footprint with a snap offset (x, z) and extra turn. */
  private drawnCorners(i: number, j: number, w: number, d: number, s: { x: number; z: number; yaw: number } | null, inset = 0): { x: number; z: number }[] {
    const cx = (i + w / 2) * CELL_SIZE + (s?.x ?? 0);
    const cz = (j + d / 2) * CELL_SIZE + (s?.z ?? 0);
    const hx = (w * CELL_SIZE) / 2 - inset;
    const hz = (d * CELL_SIZE) / 2 - inset;
    const yaw = s?.yaw ?? 0;
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    return [
      [-hx, -hz],
      [hx, -hz],
      [hx, hz],
      [-hx, hz],
    ].map(([x, z]) => ({ x: cx + x * cos + z * sin, z: cz - x * sin + z * cos }));
  }

  /** Does a snapped footprint stay clear of other buildings (as drawn) and of the road surface? */
  private snapFits(i: number, j: number, w: number, d: number, s: { x: number; z: number; yaw: number }): boolean {
    const mine = this.drawnCorners(i, j, w, d, s, 0.3);
    // Other buildings around, as they are drawn (only those already placed).
    const seen = new Set<number>();
    const r = 3;
    for (let cj = j - r; cj < j + d + r; cj++) {
      for (let ci = i - r; ci < i + w + r; ci++) {
        if (ci < 0 || cj < 0 || ci >= GRID_CELLS || cj >= GRID_CELLS) continue;
        for (const id of this.occupancy.ownersAt(cj * GRID_CELLS + ci)) {
          if (seen.has(id)) continue;
          seen.add(id);
          const o = this.buildings.items.get(id);
          // (itself: the building on these very cells)
          if (!o || (!o.free && o.i === i && o.j === j && o.w === w && o.d === d)) continue;
          const theirs = this.drawnCorners(o.i, o.j, o.w, o.d, { x: o.ox ?? 0, z: o.oz ?? 0, yaw: o.oyaw ?? 0 }, 0.3);
          if (quadsOverlap(mine, theirs)) return false;
        }
      }
    }
    // The road: no corner or side midpoint on the carriageway.
    const accept = (e: RoadEdge) => !this.roads.isElevated(e);
    for (let k = 0; k < 4; k++) {
      const a = mine[k];
      const b = mine[(k + 1) % 4];
      for (const p of [a, { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }]) {
        const near = this.roads.nearestEdge(p.x, p.z, CELL_SIZE, true, accept);
        if (near && near.dist < getRoadType(near.edge.typeId).width / 2 - 0.2) return false;
      }
    }
    return true;
  }

  /** The offset (and turn) that lays the front along the road at its kerb, or null. */
  private solveRoadSnap(i: number, j: number, w: number, d: number, rot: Rotation): { x: number; z: number; yaw: number } | null {
    const [sx, sz] = frontStep(rot);
    const cx = (i + w / 2) * CELL_SIZE;
    const cz = (j + d / 2) * CELL_SIZE;
    const halfDepth = (sx !== 0 ? w : d) * CELL_SIZE * 0.5;
    const halfWidth = (sx !== 0 ? d : w) * CELL_SIZE * 0.5;
    const accept = (e: RoadEdge) => !this.roads.isElevated(e);
    const fx = cx + sx * halfDepth;
    const fz = cz + sz * halfDepth;
    const hit = this.roads.nearestEdge(fx + sx * CELL_SIZE, fz + sz * CELL_SIZE, CELL_SIZE * 2.2, true, accept);
    if (!hit) return null;
    // Unit normal from the road towards the lot (first guess: from the nearest point).
    let nx = fx - hit.point.x;
    let nz = fz - hit.point.z;
    const nl = Math.hypot(nx, nz);
    if (nl < 1e-3) return null;
    nx /= nl;
    nz /= nl;
    const px = -sz;
    const pz = sx;
    const yawOf = () => Math.atan2(-sz * nx + sx * nz, -sx * nx - sz * nz);
    let yaw = yawOf();
    let cos = Math.cos(yaw);
    let sin = Math.sin(yaw);
    const turn = (x: number, z: number) => ({ x: x * cos + z * sin, z: -x * sin + z * cos });
    // Then lay the whole front along the road: parallel to the chord between the
    // road points nearest its two corners, so on a curve both corners (inside a
    // bend) or the middle (outside one) meet the kerb, not one corner alone.
    for (let k = 0; k < 3; k++) {
      const ends = [1, -1].map((side) => {
        const v = turn(sx * halfDepth + px * halfWidth * side, sz * halfDepth + pz * halfWidth * side);
        return this.roads.nearestEdge(cx + v.x, cz + v.z, CELL_SIZE * 3, true, accept)?.point;
      });
      if (!ends[0] || !ends[1]) break;
      let tx = ends[0].x - ends[1].x;
      let tz = ends[0].z - ends[1].z;
      const tl = Math.hypot(tx, tz);
      if (tl < 1e-3) break;
      tx /= tl;
      tz /= tl;
      // Normal of the chord, on the lot's side.
      let qx = -tz;
      let qz = tx;
      if (qx * nx + qz * nz < 0) (qx = -qx), (qz = -qz);
      nx = qx;
      nz = qz;
      const next = yawOf();
      const done = Math.abs(next - yaw) < 1e-3;
      yaw = next;
      cos = Math.cos(yaw);
      sin = Math.sin(yaw);
      if (done) break;
    }
    // Turn the front to face the road (−n), at most 50°.
    if (Math.abs(yaw) > (50 * Math.PI) / 180) return null;
    // Gap from a point of the turned front (moved `shift` m towards the road) to the road surface.
    const gapAt = (ox: number, oz: number, shift: number): number => {
      const v = turn(ox, oz);
      const x = cx + v.x - nx * shift;
      const z = cz + v.z - nz * shift;
      const near = this.roads.nearestEdge(x, z, CELL_SIZE * 3, true, accept);
      if (!near) return Infinity;
      const surface = getRoadType(near.edge.typeId).width / 2;
      const side = (x - near.point.x) * nx + (z - near.point.z) * nz >= 0 ? 1 : -1;
      return side * near.dist - surface;
    };
    const frontGap = (shift: number) =>
      Math.min(
        gapAt(sx * halfDepth, sz * halfDepth, shift),
        gapAt(sx * halfDepth + px * halfWidth * 0.95, sz * halfDepth + pz * halfWidth * 0.95, shift),
        gapAt(sx * halfDepth - px * halfWidth * 0.95, sz * halfDepth - pz * halfWidth * 0.95, shift),
      );
    // A few steps: the closest front point ends up 0.1 m from the kerb.
    let gap = 0;
    for (let k = 0; k < 8; k++) {
      const g = frontGap(gap) - 0.1;
      if (!Number.isFinite(g)) return null;
      gap += g;
      if (Math.abs(g) < 0.02) break;
    }
    if (!Number.isFinite(gap) || gap > CELL_SIZE * 2.25 || gap < -CELL_SIZE) return null;
    if (Math.abs(gap) < 0.05 && Math.abs(yaw) < 0.01) return null;
    // Never over a building standing between the lot and the road.
    if (gap > 1 && [...frontCells(i, j, w, d, rot, 1), ...(gap > CELL_SIZE ? frontCells(i, j, w, d, rot, 2) : [])].some(([ci, cj]) => this.occupancy.buildingAt(ci, cj) !== 0)) return null;
    // (avoid -0: saves compare exactly)
    return { x: -nx * gap || 0, z: -nz * gap || 0, yaw: yaw || 0 };
  }

  /**
   * Levels the ground of a building's lot as it is built: every corner of
   * its cells goes to one height, so the yard lies flat and no earth shows
   * through it at the corners or edges. Corners shared with a road, another
   * building, land not owned or the map edge stay put (the lot is levelled
   * to those it has, the road's side first); the slope around the lot takes
   * up the difference like an embankment. Free (part of construction).
   */
  gradeLot(i: number, j: number, w: number, d: number): void {
    const field = this.world.field;
    const h = field.heights;
    const V = field.verts;
    const fixed = (vi: number, vj: number) => {
      if (vi <= 0 || vj <= 0 || vi >= GRID_CELLS || vj >= GRID_CELLS) return true;
      for (let dj = -1; dj <= 0; dj++) {
        for (let di = -1; di <= 0; di++) {
          const ci = vi + di;
          const cj = vj + dj;
          if (!this.world.isCellUnlocked(ci, cj)) return true;
          const k = cj * GRID_CELLS + ci;
          if (this.occupancy.road[k] > 0) return true;
          const inLot = ci >= i && ci < i + w && cj >= j && cj < j + d;
          if (!inLot && this.occupancy.building[k] !== 0) return true;
        }
      }
      return false;
    };
    let sumFixed = 0;
    let nFixed = 0;
    let sumAll = 0;
    let nAll = 0;
    const free: number[] = [];
    for (let vj = j; vj <= j + d; vj++) {
      for (let vi = i; vi <= i + w; vi++) {
        const k = vj * V + vi;
        sumAll += h[k];
        nAll++;
        if (fixed(vi, vj)) {
          sumFixed += h[k];
          nFixed++;
        } else free.push(k);
      }
    }
    if (free.length === 0) return;
    const level = Math.max(TERRAIN_MIN, Math.min(TERRAIN_MAX, nFixed ? sumFixed / nFixed : sumAll / nAll));
    // Never into the water: a lot by the shore stays just above it.
    // (to the centimetre, as saves keep it: a loaded city has exactly the same ground)
    const y = Math.round(Math.max(level, WATER_LEVEL + 0.3) * 100) / 100;
    const moved: number[] = [];
    for (const k of free) {
      if (Math.abs(h[k] - y) < 0.01) continue;
      h[k] = y;
      this.terrainEdits.set(k, y);
      moved.push(k);
    }
    if (moved.length) this.afterTerrainChange(i - 1, j - 1, i + w, j + d, moved);
  }

  /**
   * How a building sits on its cells' ground. Low-rise buildings (up to four
   * storeys) on a gentle slope (up to 12 %) tilt with it, so the lot lies on
   * the ground. Others stay upright and are set into the slope down to the
   * lowest corner (at most 2.5 m into the uphill side; a plinth makes up the
   * rest), so the corners meet the ground instead of floating on a plinth.
   */
  groundSeat(defId: string, i: number, j: number, w: number, d: number): GroundSeat | null {
    const h = (a: number, b: number) => this.placementWorld.vertexHeight(a, b);
    const h00 = h(i, j);
    const h10 = h(i + w, j);
    const h01 = h(i, j + d);
    const h11 = h(i + w, j + d);
    const lo = Math.min(h00, h10, h01, h11);
    const hi = Math.max(h00, h10, h01, h11);
    // Level ground (a levelled lot among them): sits on it — its height may differ from the plan's
    // `baseY`, taken before the lot was levelled.
    if (hi - lo < 0.05) return this.terrainEdits.size === 0 ? null : { y: (h00 + h10 + h01 + h11) / 4, gx: 0, gz: 0 };
    const gx = (h10 + h11 - h00 - h01) / (2 * w * CELL_SIZE);
    const gz = (h01 + h11 - h00 - h10) / (2 * d * CELL_SIZE);
    const def = getBuilding(defId);
    const lowRise = !!def.spec && storeysOf(def) <= 4;
    if (lowRise && Math.hypot(gx, gz) <= 0.12) return { y: (h00 + h10 + h01 + h11) / 4, gx, gz };
    // Large flat lots (an airport's runway, a landfill) sit level on their highest corner, on a plinth:
    // set into the slope their ground would be buried on the uphill side.
    if (w * d >= 16) return { y: hi, gx: 0, gz: 0 };
    // Up to 1.5 m of fall: level with the highest corner (the lot's stone kerb base covers the drop),
    // so no ground shows over the lot; steeper, set into the slope as before.
    if (hi - lo <= 1.5) return { y: hi, gx: 0, gz: 0 };
    return { y: Math.max(lo, hi - 2.5), gx: 0, gz: 0 };
  }

  /** The building drawn at a world point (buildings are drawn up to the kerb, slightly off their cells). */
  buildingAtWorld(x: number, z: number): number {
    const i = Math.floor(x / CELL_SIZE);
    const j = Math.floor(z / CELL_SIZE);
    for (let dj = -1; dj <= 1; dj++) {
      for (let di = -1; di <= 1; di++) {
        const id = this.occupancy.buildingAt(i + di, j + dj);
        const b = id ? this.buildings.items.get(id) : undefined;
        if (!b) continue;
        // Inside the footprint as drawn (moved and turned towards the road)?
        const q = this.drawnCorners(b.i, b.j, b.w, b.d, { x: b.ox ?? 0, z: b.oz ?? 0, yaw: b.oyaw ?? 0 });
        let inside = true;
        for (let k = 0; k < 4 && inside; k++) {
          const p = q[k];
          const r = q[(k + 1) % 4];
          if ((r.x - p.x) * (z - p.z) - (r.z - p.z) * (x - p.x) < 0) inside = false;
        }
        if (inside) return b.id;
      }
    }
    return 0;
  }

  /** Demolishes buildings in the way of a new one (zoned ones go; player buildings are refunded as usual). */
  private bulldoze(ids: number[]): void {
    for (const id of ids) {
      const b = this.buildings.items.get(id);
      if (!b) continue;
      if (b.zone) this.removeGrowable(id);
      else this.demolishBuilding(id);
    }
  }

  /** Restores saved buildings (save system): occupancy, zoning index and cleared trees follow. */
  restoreBuildings(items: Parameters<BuildingRegistry['restore']>[0], nextId: number): void {
    // Occupancy first: each building's road snap checks the ones restored before it.
    for (const it of items) this.occupancy.setBuilding(it.id, it.free ?? footprintCells(it.i, it.j, it.w, it.d));
    const added = this.buildings.restore(items, nextId);
    for (const b of added) {
      this.occupancy.setBuilding(b.id, b.cells);
      this.clearVegetationOf(b);
    }
  }

  removeGrowable(id: number): void {
    const b = this.buildings.items.get(id);
    if (!b || !b.zone) return;
    this.population.evict(id);
    this.occupancy.clearBuilding(id, b.cells);
    this.buildings.remove(id);
    for (const k of b.cells) this.zones.refresh(k, this.isCellFree(k));
  }

  // ---------------------------------------------------------------- sandbox

  enableSandbox(): void {
    if (this.sandbox) return;
    this.sandbox = true;
    this.treasury.setUnlimited();
    for (let z = 0; z < TILES_PER_SIDE; z++) for (let x = 0; x < TILES_PER_SIDE; x++) this.world.unlock.unlockTile(x, z);
  }

  /** Population level used for unlock checks (everything in sandbox mode). */
  get unlockLevel(): number {
    return this.sandbox ? Infinity : this.maxPopulation;
  }

  // ---------------------------------------------------------------- player buildings

  /**
   * Validates a hand placement. With `bulldoze`, buildings standing on the lot
   * do not block it: the plan lists them and placing demolishes them first.
   */
  planBuilding(defId: string, i: number, j: number, rot: Rotation, bulldoze = false): BuildingPlan {
    const def = getBuilding(defId);
    const plan = planBuilding(def, i, j, rot, this.placementWorld, this.treasury.balance, this.buildings.countOf(defId));
    const clash = tr('Başka bir binayla çakışıyor');
    if (bulldoze && plan.errors.includes(clash)) {
      const ids = new Set<number>();
      for (const k of footprintCells(plan.i, plan.j, plan.w, plan.d)) if (this.occupancy.building[k]) ids.add(this.occupancy.building[k]);
      plan.bulldoze = [...ids];
      plan.errors = plan.errors.filter((x) => x !== clash);
      plan.valid = plan.errors.length === 0;
    }
    if (plan.valid && this.closesWay(footprintCells(plan.i, plan.j, plan.w, plan.d), new Set(plan.bulldoze))) {
      plan.errors.push(tr('Arkadaki binanın yola çıkışını kapatır'));
      plan.valid = false;
    }
    if (def.zone) {
      // Hand-placed growable: the developer's price, and its zone must be open.
      plan.cost = growablePrice(def);
      plan.errors = plan.errors.filter((e) => e !== tr('Yetersiz bütçe'));
      if (!this.treasury.canAfford(plan.cost)) plan.errors.push(tr('Yetersiz bütçe'));
      const zoneDef = getZone(def.zone as ZoneKind);
      if (zoneDef.unlockPopulation > this.unlockLevel) plan.errors.unshift(tr`Kilitli: ${zoneDef.name} ${zoneDef.unlockPopulation.toLocaleString(LOCALE)} nüfusta açılır`);
      plan.valid = plan.errors.length === 0;
    }
    if (def.unlockPopulation > this.unlockLevel) {
      plan.errors.unshift(tr`Kilitli: ${def.unlockPopulation.toLocaleString(LOCALE)} nüfusta açılır`);
      plan.valid = false;
    }
    return plan;
  }

  /**
   * Places a zoned (growable) building by hand: the player pays the developer
   * price, the lot is zoned to match, and from then on the building lives like
   * any growable (construction, residents or jobs, levelling up).
   */
  placeGrowable(plan: BuildingPlan, style: ArchStyle, tint: number, tick: number): PlacedBuilding | null {
    const def = getBuilding(plan.defId);
    if (!def.zone) return null;
    let fresh = plan.free ? this.planFree(plan.defId, plan.free) : this.planBuilding(plan.defId, plan.i, plan.j, plan.rot, !!plan.bulldoze);
    if (!fresh.valid || !this.treasury.canAfford(fresh.cost)) return null;
    if (fresh.bulldoze?.length) {
      this.bulldoze(fresh.bulldoze);
      fresh = this.planBuilding(plan.defId, plan.i, plan.j, plan.rot);
      if (!fresh.valid) return null;
    }
    if (!this.treasury.spend(fresh.cost, 'buildings')) return null;
    const b = this.buildings.create({
      defId: def.id,
      i: fresh.i,
      j: fresh.j,
      rot: fresh.rot,
      w: fresh.w,
      d: fresh.d,
      baseY: fresh.baseY,
      minY: fresh.minY,
      cost: fresh.cost,
      zone: def.zone,
      level: def.level ?? 1,
      state: 'construction',
      tint,
      sinceTick: tick,
      style,
      ...(fresh.free ? { free: fresh.free.cells, ox: fresh.free.ox, oz: fresh.free.oz, ...(fresh.free.oyaw ? { oyaw: fresh.free.oyaw } : {}) } : {}),
    });
    this.zones.set(b.cells, def.zone, () => false);
    for (const k of b.cells) this.districtStyle[k] = archStyleIndex(style);
    this.occupancy.setBuilding(b.id, b.cells);
    this.resnapAround(b);
    for (const k of b.cells) this.zones.refresh(k, false);
    this.clearVegetationOf(b);
    if (this.recording) this.undo.push({ kind: 'place', id: b.id, defId: def.id, at: spotOf(b), cost: b.cost, style, tint });
    return b;
  }

  placeBuilding(plan: BuildingPlan): PlacedBuilding | null {
    let fresh = plan.free ? this.planFree(plan.defId, plan.free) : this.planBuilding(plan.defId, plan.i, plan.j, plan.rot, !!plan.bulldoze);
    if (!fresh.valid) return null;
    if (fresh.bulldoze?.length) {
      this.bulldoze(fresh.bulldoze);
      fresh = this.planBuilding(plan.defId, plan.i, plan.j, plan.rot);
      if (!fresh.valid) return null;
    }
    const group = getBuilding(plan.defId).group ?? 'landmark';
    if (!this.treasury.spend(fresh.cost, group === 'landmark' ? 'buildings' : 'infra')) return null;
    const b = this.buildings.add(fresh);
    this.occupancy.setBuilding(b.id, b.cells);
    this.resnapAround(b);
    // A player building replaces any zoning under it.
    this.zones.set(b.cells, ZoneType.None, () => false);
    this.clearVegetationOf(b);
    if (this.recording) this.undo.push({ kind: 'place', id: b.id, defId: b.defId, at: spotOf(b), cost: b.cost, tint: b.tint });
    return b;
  }

  buildingRefund(id: number): number {
    const b = this.buildings.items.get(id);
    return b ? Math.round(b.cost * DEMOLISH_REFUND) : 0;
  }

  /** Bulldozes any building; player buildings refund 50%, growables refund nothing. */
  demolishBuilding(id: number): number {
    const b = this.buildings.items.get(id);
    if (!b) return 0;
    if (b.zone) {
      // Hand-placed growables refund half their price; grown ones nothing.
      const refund = this.buildingRefund(id);
      this.removeGrowable(id);
      if (refund > 0) this.treasury.refund(refund, 'buildings');
      return refund;
    }
    const refund = this.buildingRefund(id);
    this.buildings.remove(id);
    this.occupancy.clearBuilding(id, b.cells);
    this.treasury.refund(refund, ledgerOf(b.defId));
    if (this.recording) this.undo.push({ kind: 'demolish', id, defId: b.defId, at: spotOf(b), cost: b.cost, refund });
    return refund;
  }

  // ---------------------------------------------------------------- moving

  /**
   * Can building `id` (placed by the player, or grown in a zone) stand at
   * (i, j, rot), or off the grid at `free` (turned to an angled road)? Its own
   * place counts as free. Moving is free.
   */
  planMove(id: number, i: number, j: number, rot: Rotation, free?: FreeSpot): BuildingPlan | null {
    const b = this.buildings.items.get(id);
    if (!b) return null;
    return this.asMove(this.withoutOwnCells(b, () => (free ? this.planFree(b.defId, free) : planBuilding(getBuilding(b.defId), i, j, rot, this.placementWorld, Infinity, 0))));
  }

  /**
   * Moving a player building near an angled or curved road: pulled to the
   * road like a new one (see magnetPlan). Null when no such road is near.
   */
  magnetMove(id: number, x: number, z: number): BuildingPlan | null {
    const b = this.buildings.items.get(id);
    if (!b) return null;
    const plan = this.withoutOwnCells(b, () => this.magnetPlan(b.defId, x, z));
    return plan && this.asMove(plan);
  }

  /** Runs `fn` with building b's cells counted as free (planning where it moves to). */
  private withoutOwnCells<T>(b: PlacedBuilding, fn: () => T): T {
    this.occupancy.clearBuilding(b.id, b.cells);
    try {
      return fn();
    } finally {
      this.occupancy.setBuilding(b.id, b.cells);
    }
  }

  /** A placement plan as a move: free of charge, and the building may be one of a kind (it is itself). */
  private asMove(plan: BuildingPlan): BuildingPlan {
    plan.cost = 0;
    plan.errors = plan.errors.filter((e) => e !== tr('Yetersiz bütçe') && !e.startsWith(tr('Bu binadan')) && !e.endsWith(tr('zaten inşa edildi')));
    plan.valid = plan.errors.length === 0;
    return plan;
  }

  /**
   * Moves a building onto the grid or off it (`free`), keeping it as it is:
   * id, level, style, who lives or works there. A zoned building takes its
   * zone along (the cells it lands on are zoned for it; the ones it leaves keep
   * theirs and may grow again); under a player building the zoning goes.
   * Returns the building at its new spot.
   */
  moveBuilding(id: number, i: number, j: number, rot: Rotation, free?: FreeSpot): PlacedBuilding | null {
    const b = this.buildings.items.get(id);
    const plan = this.planMove(id, i, j, rot, free);
    if (!b || !plan?.valid) return null;
    const from = spotOf(b);
    const cells = plan.free ? plan.free.cells : footprintCells(plan.i, plan.j, plan.w, plan.d);
    // Cells first, so the zone map sees the lot it leaves and the one it takes.
    this.occupancy.clearBuilding(id, b.cells);
    this.occupancy.setBuilding(id, cells);
    const at = { i: plan.i, j: plan.j, rot: plan.rot, w: plan.w, d: plan.d, baseY: plan.baseY, minY: plan.minY };
    const moved = this.buildings.move(id, at, plan.free ? { cells, ox: plan.free.ox, oz: plan.free.oz, oyaw: plan.free.oyaw } : undefined)!;
    this.resnapAround(moved);
    if (moved.zone) {
      this.zones.set(moved.cells, moved.zone, () => false);
      for (const k of moved.cells) this.zones.refresh(k, false);
    } else this.zones.set(moved.cells, ZoneType.None, () => false);
    this.clearVegetationOf(moved);
    if (this.recording) this.undo.push({ kind: 'move', id: moved.id, defId: b.defId, from, to: spotOf(moved) });
    return moved;
  }

  // ---------------------------------------------------------------- shaping growables

  /**
   * What reshaping a growable would make of it: the new model id, where it
   * would stand (a lot made wider or deeper), the price and why it can't be
   * done. Storeys keep to the style's range and the district's height limit;
   * a wider or deeper lot needs free, buildable ground beside or behind it
   * (on the grid only); wings need room behind the main block.
   */
  planReshape(id: number, change: BuildingShape): { defId: string; at: BuildingPlan | null; price: number; capacity: number; error: string | null } | null {
    const b = this.buildings.items.get(id);
    if (!b) return null;
    const def = getBuilding(b.defId);
    const { base, shape } = parseShaped(b.defId);
    const t = getBuilding(base);
    const out = (error: string | null, defId = b.defId, at: BuildingPlan | null = null, price = 0, capacity = buildingCapacity(def)) => ({ defId, at, price, capacity, error });
    if (!b.zone || !t.spec) return out(tr('Yalnızca bölge binaları biçimlendirilebilir'));
    if (b.state !== 'active') return out(tr('Bina şu an kullanımda değil'));
    if (b.heritage) return out(tr('Sit alanı: bina olduğu gibi korunuyor'));
    const next: BuildingShape = { ...shape, ...change };
    const floors = next.floors ?? t.spec.floors;
    const [lo, hi] = FLOOR_RANGE[t.spec.style];
    if (floors < lo || floors > hi) return out(floors < lo ? tr('Daha alçak olamaz') : tr('Bu tür bina daha yükseğe çıkamaz'));
    if (next.floors === t.spec.floors) delete next.floors;
    if (next.variant === 0) delete next.variant;
    if (next.size && next.size[0] === t.footprint[0] && next.size[1] === t.footprint[1]) delete next.size;
    if (!next.wings) delete next.wings;
    const size = next.size ?? t.footprint;
    if (size[0] < 1 || size[1] < 1) return out(tr('Daha küçük olamaz'));
    if (size[0] > MAX_LOT || size[1] > MAX_LOT) return out(tr`Parsel en çok ${MAX_LOT}×${MAX_LOT} kare olabilir`);
    let defId = shapedId(base, next);
    // New wings with no room behind the block: the lot gets one cell deeper for them.
    if (change.wings && !shape.wings) {
      const plainCap = buildingCapacity(getBuilding(shapedId(base, { ...next, wings: undefined })));
      if (buildingCapacity(getBuilding(defId)) <= plainCap) {
        if (size[1] + 1 > MAX_LOT) return out(tr('Arkada kanat için yer yok'));
        next.size = [size[0], size[1] + 1];
        defId = shapedId(base, next);
        if (buildingCapacity(getBuilding(defId)) <= plainCap) return out(tr('Arkada kanat için yer yok'));
      }
    }
    if (defId === b.defId) return out(tr('Değişiklik yok'));
    const nd = getBuilding(defId);
    const cap = HEIGHT_LIMITS[this.rulesAt(b.i, b.j).height ?? 0] ?? Infinity;
    if (storeysOfSpec(nd.spec!) > cap && storeysOfSpec(nd.spec!) > storeysOfSpec(def.spec!)) return out(tr('Semtin kat sınırı aşılıyor'));
    // A bigger or smaller lot: the new lot must hold (or lie in) the old one and face the road.
    let at: BuildingPlan | null = null;
    if (nd.footprint[0] !== def.footprint[0] || nd.footprint[1] !== def.footprint[1]) {
      if (b.free) return out(tr('Yola dönük (eğik) binanın parseli değiştirilemez'));
      const [w, d] = b.rot % 2 === 0 ? nd.footprint : [nd.footprint[1], nd.footprint[0]];
      const grow = w * d > b.w * b.d;
      const candidates: [number, number][] = [];
      for (let i = b.i - (w - 1); i <= b.i + b.w; i++)
        for (let j = b.j - (d - 1); j <= b.j + b.d; j++) {
          const holds = grow ? i <= b.i && j <= b.j && i + w >= b.i + b.w && j + d >= b.j + b.d : i >= b.i && j >= b.j && i + w <= b.i + b.w && j + d <= b.j + b.d;
          if (holds) candidates.push([i, j]);
        }
      const found = this.withoutOwnCells(b, () => {
        for (const [i, j] of candidates) {
          const p = planBuilding(nd, i, j, b.rot, this.placementWorld, Infinity, 0);
          if (p.valid) return p;
        }
        return null;
      });
      if (!found) return out(grow ? tr('Yanında ya da arkasında boş, yapılabilir arsa yok') : tr('Küçülen bina yola bakamıyor'));
      at = found;
    }
    const before = buildingCapacity(def);
    const after = buildingCapacity(nd);
    const perPlace = growablePrice(t) / Math.max(1, buildingCapacity(t));
    const price = Math.round((Math.max(0, after - before) * perPlace * 0.8) / 10) * 10;
    if (!this.treasury.canAfford(price)) return out(tr('Yetersiz bütçe'), defId, at, price, after);
    return out(null, defId, at, price, after);
  }

  /**
   * Reshapes a growable (storeys, look, lot, wings): paid by the extra room it
   * gets; people who no longer fit move out. Changes that keep the lot can be
   * undone. Returns an error or null.
   */
  reshapeBuilding(id: number, change: BuildingShape): string | null {
    const plan = this.planReshape(id, change);
    if (!plan) return tr('Bina yok');
    if (plan.error) return plan.error;
    const b = this.buildings.items.get(id)!;
    const from = { defId: b.defId, level: b.level };
    this.treasury.spend(plan.price, 'buildings');
    const at = plan.at;
    if (at) {
      const cells = footprintCells(at.i, at.j, at.w, at.d);
      this.occupancy.clearBuilding(id, b.cells);
      this.occupancy.setBuilding(id, cells);
      this.buildings.move(id, { i: at.i, j: at.j, rot: at.rot, w: at.w, d: at.d, baseY: at.baseY, minY: at.minY });
    }
    this.buildings.replace(id, { defId: plan.defId });
    if (at) {
      this.zones.set(b.cells, b.zone, () => false);
      for (const k of b.cells) this.zones.refresh(k, false);
      this.resnapAround(b);
      this.clearVegetationOf(b);
    }
    // Homes that got smaller: those who no longer fit move out.
    const def = getBuilding(b.defId);
    const hh = this.population.households.get(id);
    if (hh && def.residents > 0) {
      const n = hh.ages[0] + hh.ages[1] + hh.ages[2] + hh.ages[3];
      if (n > def.residents) this.population.moveOut(id, n - def.residents);
    }
    if (this.recording && !at) this.undo.push({ kind: 'upgrade', label: tr`${def.name} biçimi`, id, from, to: { defId: plan.defId, level: b.level }, net: -plan.price });
    return null;
  }

  // ---------------------------------------------------------------- undo / redo

  /** Undoes the last building action. Returns a player-facing error, or null on success. */
  undoLast(): string | null {
    const e = this.undo.peekUndo();
    if (!e) return tr('Geri alınacak işlem yok');
    const err = this.replay(e, 'undo');
    if (err) this.undo.dropUndo();
    else this.undo.markUndone();
    return err;
  }

  redoLast(): string | null {
    const e = this.undo.peekRedo();
    if (!e) return tr('Yinelenecek işlem yok');
    const err = this.replay(e, 'redo');
    if (err) this.undo.dropRedo();
    else this.undo.markRedone();
    return err;
  }

  /** Applies a treasury change again (redo) or reverses it (undo); false if it cannot be paid. */
  private settle(net: number, dir: 'undo' | 'redo', ledger: LedgerCategory): boolean {
    const delta = dir === 'undo' ? -net : net;
    if (delta < 0) return this.treasury.spend(-delta, ledger);
    if (delta > 0) this.treasury.refund(delta, ledger);
    return true;
  }

  private replay(e: UndoEntry, dir: 'undo' | 'redo'): string | null {
    this.recording = false;
    try {
      if (e.kind === 'roads') {
        const target = dir === 'undo' ? e.before : e.after;
        // Roads that come back must not run through buildings put up since.
        for (const curve of this.roads.missingEdges(target)) {
          for (const p of sampleBezier(curve, 4).points) {
            const i = Math.floor(p.x / CELL_SIZE);
            const j = Math.floor(p.z / CELL_SIZE);
            if (i >= 0 && j >= 0 && i < GRID_CELLS && j < GRID_CELLS && this.occupancy.building[j * GRID_CELLS + i] !== 0) return tr('Yolun yerinde artık bir bina var');
          }
        }
        if (!this.treasury.canAfford(Math.max(0, dir === 'undo' ? e.net : -e.net))) return tr('Yetersiz bütçe');
        this.settle(e.net, dir, 'roads');
        this.roads.applySnapshot(target);
        return null;
      }
      if (e.kind === 'terrain') {
        if (!this.treasury.canAfford(Math.max(0, dir === 'undo' ? e.net : -e.net))) return tr('Yetersiz bütçe');
        const h = this.world.field.heights;
        const V = this.world.field.verts;
        const values = dir === 'undo' ? e.before : e.after;
        // Ground under a road or building put up since stays as it is now.
        for (const k of e.vertices) if (this.terrainVertexLocked(k % V, Math.floor(k / V))) return tr('Bu arazinin üzerine artık yol ya da bina yapıldı');
        let i0 = Infinity;
        let j0 = Infinity;
        let i1 = -Infinity;
        let j1 = -Infinity;
        e.vertices.forEach((k, n) => {
          h[k] = values[n];
          this.terrainEdits.set(k, values[n]);
          i0 = Math.min(i0, (k % V) - 1);
          j0 = Math.min(j0, Math.floor(k / V) - 1);
          i1 = Math.max(i1, k % V);
          j1 = Math.max(j1, Math.floor(k / V));
        });
        this.settle(e.net, dir, 'infra');
        this.afterTerrainChange(i0, j0, i1, j1);
        return null;
      }
      if (e.kind === 'upgrade') {
        const b = this.buildings.items.get(e.id);
        const at = dir === 'undo' ? e.to : e.from;
        const goal = dir === 'undo' ? e.from : e.to;
        if (!b || b.defId !== at.defId) return tr('Bina değişti');
        if (!this.treasury.canAfford(Math.max(0, dir === 'undo' ? e.net : -e.net))) return tr('Yetersiz bütçe');
        this.buildings.replace(b.id, { defId: goal.defId, level: goal.level });
        this.settle(e.net, dir, 'buildings');
        return null;
      }
      if (e.kind === 'transit') {
        if (!this.treasury.canAfford(Math.max(0, dir === 'undo' ? e.net : -e.net))) return tr('Yetersiz bütçe');
        this.transit.restore(dir === 'undo' ? e.before : e.after);
        this.settle(e.net, dir, 'infra');
        return null;
      }
      if (e.kind === 'paint') {
        if (!this.treasury.canAfford(Math.max(0, dir === 'undo' ? e.net : -e.net))) return tr('Yetersiz bütçe');
        const values = dir === 'undo' ? e.before : e.after;
        e.texels.forEach((k, n) => (this.paint[k] = values[n]));
        this.paintVersion++;
        this.settle(e.net, dir, 'buildings');
        return null;
      }
      if (e.kind === 'props') {
        if (!this.treasury.canAfford(Math.max(0, dir === 'undo' ? e.net : -e.net))) return tr('Yetersiz bütçe');
        if (dir === 'redo') {
          for (const p of e.props) if (this.props.has(p.id)) return tr('Süs zaten var');
          for (const p of e.props) this.props.set(p.id, { ...p });
        } else {
          if (e.props.some((p) => !this.props.has(p.id))) return tr('Süslerin bir kısmı artık yok');
          for (const p of e.props) this.props.delete(p.id);
        }
        this.settle(e.net, dir, 'buildings');
        this.propsChanged();
        return null;
      }
      if (e.kind === 'prop') {
        const add = (e.op === 'place') === (dir === 'redo');
        if (!this.treasury.canAfford(Math.max(0, dir === 'undo' ? e.net : -e.net))) return tr('Yetersiz bütçe');
        if (add) {
          if (this.props.has(e.prop.id)) return tr('Süs zaten var');
          const err = this.propError(e.prop.defId, e.prop.x, e.prop.z);
          if (err && err !== tr('Yetersiz bütçe')) return err;
          this.props.set(e.prop.id, { ...e.prop });
        } else if (!this.props.delete(e.prop.id)) return tr('Süs artık yok');
        this.settle(e.net, dir, 'buildings');
        this.propsChanged();
        return null;
      }
      if (e.kind === 'zone') {
        this.restoreZoning(dir === 'undo' ? e.before : e.after);
        return null;
      }
      if (e.kind === 'line') {
        const lines = this.linesOf(e.lineKind);
        const add = (e.op === 'add') === (dir === 'redo');
        if (!this.treasury.canAfford(Math.max(0, dir === 'undo' ? e.net : -e.net))) return tr('Yetersiz bütçe');
        if (add) {
          if (lines.lines.has(e.line.id)) return tr('Hat zaten var');
          lines.add(e.line.a, e.line.b, e.line.cost, e.line.id);
        } else if (!lines.remove(e.line.id)) return tr('Hat artık yok');
        this.settle(e.net, dir, 'infra');
        return null;
      }
      if (e.kind === 'move') {
        const to = dir === 'undo' ? e.from : e.to;
        const moved = this.buildings.items.has(e.id) ? this.moveBuilding(e.id, to.i, to.j, to.rot, to.free) : null;
        if (!moved) return tr('Bina eski yerine sığmıyor');
        e.id = moved.id;
        return null;
      }
      const remove = (e.kind === 'place') === (dir === 'undo');
      if (remove) {
        const b = this.buildings.items.get(e.id);
        if (!b) return tr('Bina artık yok');
        if (e.kind === 'place') {
          // Undoing a placement gives the whole price back.
          if (b.zone) this.removeGrowable(e.id);
          else {
            this.buildings.remove(e.id);
            this.occupancy.clearBuilding(e.id, b.cells);
          }
          this.treasury.refund(e.cost, ledgerOf(e.defId));
        } else this.demolishBuilding(e.id);
        return null;
      }
      // Rebuild: a placement pays its price again, an undone demolition pays back the refund.
      const price = e.kind === 'place' ? e.cost : e.refund;
      const plan = this.planAt(e.defId, e.at);
      const blocking = plan.errors.filter((x) => x !== tr('Yetersiz bütçe') && !x.startsWith(tr('Kilitli')));
      if (blocking.length > 0) return blocking[0];
      if (!this.treasury.canAfford(price)) return tr('Yetersiz bütçe');
      let b: PlacedBuilding | null;
      if (e.kind === 'place' && e.style) {
        b = this.placeGrowable(plan, e.style, e.tint, 0);
      } else {
        this.treasury.spend(price, ledgerOf(e.defId));
        b = this.buildings.add({ ...plan, cost: e.cost });
        this.occupancy.setBuilding(b.id, b.cells);
        this.resnapAround(b);
        this.zones.set(b.cells, ZoneType.None, () => false);
        this.clearVegetationOf(b);
      }
      if (!b) return tr('Bina yeniden kurulamadı');
      e.id = b.id;
      return null;
    } finally {
      this.recording = true;
    }
  }

  stats() {
    const r = this.roads.stats();
    return {
      ...r,
      buildings: this.buildings.items.size,
      spentRoads: this.treasury.spent.roads,
      spentBuildings: this.treasury.spent.buildings,
      spentInfra: this.treasury.spent.infra,
      powerLineLength: this.powerLines.totalLength(),
      pipeLength: this.pipes.totalLength(),
    };
  }
}

const spotOf = (b: PlacedBuilding): Spot => ({
  i: b.i,
  j: b.j,
  rot: b.rot,
  ...(b.free ? { free: { x: (b.i + b.w / 2) * CELL_SIZE + (b.ox ?? 0), z: (b.j + b.d / 2) * CELL_SIZE + (b.oz ?? 0), yaw: (b.rot * Math.PI) / 2 + (b.oyaw ?? 0) } } : {}),
});
/** How far (m) beyond a building's own depth the road magnet reaches. */
const MAGNET_REACH = CELL_SIZE * 2;
/** Is this turn within 3° of a quarter turn (a road running with the grid)? */
const squareToGrid = (yaw: number): boolean => {
  const quarter = Math.PI / 2;
  return Math.abs((yaw / quarter - Math.round(yaw / quarter)) * quarter) < (3 * Math.PI) / 180;
};
const ledgerOf = (defId: string) => ((getBuilding(defId).group ?? 'landmark') === 'landmark' ? 'buildings' : 'infra') as 'buildings' | 'infra';

/** Do two convex quads (corner lists) overlap? Separating-axis test. */
export function quadsOverlap(a: { x: number; z: number }[], b: { x: number; z: number }[]): boolean {
  for (const poly of [a, b]) {
    for (let k = 0; k < poly.length; k++) {
      const p = poly[k];
      const q = poly[(k + 1) % poly.length];
      const ax = -(q.z - p.z);
      const az = q.x - p.x;
      let minA = Infinity;
      let maxA = -Infinity;
      let minB = Infinity;
      let maxB = -Infinity;
      for (const v of a) {
        const t = v.x * ax + v.z * az;
        minA = Math.min(minA, t);
        maxA = Math.max(maxA, t);
      }
      for (const v of b) {
        const t = v.x * ax + v.z * az;
        minB = Math.min(minB, t);
        maxB = Math.max(maxB, t);
      }
      if (maxA <= minB || maxB <= minA) return false;
    }
  }
  return true;
}
