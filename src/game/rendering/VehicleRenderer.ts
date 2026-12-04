import { type BufferGeometry, Color, DynamicDrawUsage, Group, InstancedMesh, Matrix4, type MeshStandardMaterial, Quaternion, Vector3, InstancedBufferAttribute } from 'three';
import { CAR_COLORS, CAR_MIX, CAR_WHEELS, TRUCK_COLORS, TRUCK_WHEELS, carModels, pickWeighted, truckModels, vehicleMaterial, wheelGeometry, type Wheel } from './VehicleModels';
import { getRoadType } from '../data/roads';
import type { RoadGraph } from '../entities/road/RoadGraph';
import type { TrafficModel, VehiclePath } from '../simulation/traffic/TrafficModel';
import { mulberry32 } from '../world/generation/rng';
import { sampleProfile, type RoadRenderer, type SurfacePoint } from './roads/RoadRenderer';
import type { TrafficSignals } from '../simulation/traffic/Signals';
import { SPACE_LENGTH, type ParkingModel } from '../simulation/Parking';

/** Vehicles shown per vehicle actually on the road (Little's law) near the camera — game time runs
 *  hundreds of times faster than the cars drive, so the visible stream is thickened accordingly. */
export const VISUAL_DENSITY = 5;
const CAR_GAP = 7.5;
const TRUCK_GAP = 11;

interface Vehicle {
  path: VehiclePath;
  idx: number;
  /** Metres travelled along the current link (in travel direction). */
  s: number;
  lane: number;
  speed: number;
  truck: boolean;
  color: number;
  /** Index into the car or truck model list. */
  model: number;
  /** Lane on the previous link (for the curve through a junction). */
  prevLane: number;
  /** Seconds halted at a stop sign. */
  stopWait: number;
  /** Junction this vehicle may now enter (stop sign served). */
  cleared: number;
  /** Seconds waited for a junction that another vehicle is crossing. */
  junctionWait: number;
  /** Seconds standing still (any reason). */
  stall: number;
  /** Where it is now (kept so it can pull over if the road network is rebuilt). */
  edge: number;
  frac: number;
  reverse: boolean;
  /** Turning into a driveway or lot at the end of the trip: 0 → 1 (then it is inside). */
  enter: number;
  /** Parking into a kerb space, or pulling out of one: a curve between the two poses. */
  manoeuvre: Manoeuvre | null;
  /** Where it was last drawn (to pick and follow it). */
  drawn?: { x: number; y: number; z: number; heading: number };
  /** A newcomer's car on its way in from the highway: drawn and driven all the way, wherever the camera is. */
  arriving?: boolean;
  /** Times it has driven on looking for somewhere to park (then it leaves the area). */
  wander?: number;
  /** Leaving town (moving away, off on holiday): out along the highway to the map edge, where it is gone. */
  leaving?: boolean;
  /** Seconds standing still with nothing ahead to wait for (a stuck car: it is sent on). */
  idle?: number;
  /** Bound for a car park further along: where it turns in. */
  carPark?: { route: LanePoint[]; key?: string; inside?: boolean; sink?: number };
  /** Wheel turn (radians, rolling) and steering angle of the front wheels. */
  spin?: number;
  steer?: number;
  /** Indicators: 0 off, 1 left, −1 right (by the side of the car the lamps are on), 2 hazards. */
  blink?: number;
}

/** The vehicle the camera follows: where it is, which way it heads and how far it still has to go. */
export interface FollowState {
  x: number;
  y: number;
  z: number;
  /** Heading (radians, as the model is turned). */
  heading: number;
  truck: boolean;
  /** Car model (sedan, hatchback, SUV, van) or truck model index. */
  model: number;
  /** km/h at the game speed shown. */
  kmh: number;
  /** Metres left to the end of its trip. */
  remaining: number;
  /** Parking into or out of a kerb space, or turning into its lot. */
  manoeuvring: boolean;
}

/** A car steering from one pose to another along a smooth S (cubic Bézier), over `dur` game seconds. */
interface Manoeuvre {
  /** in / out: a kerb space; path: along waypoints (into a garage or car park bay, or out of one). */
  kind: 'in' | 'out' | 'path';
  /** path: the poses it passes (the first is where it starts) and, per stretch, whether it backs up. */
  poses?: LanePoint[];
  rev?: boolean[];
  /** path: what then — stand there (parked), drive on along the lane, or it is inside a building. */
  done?: 'park' | 'drive' | 'inside';
  /** path: the bay it takes (kept while it stands there). */
  key?: string;
  /** path: metres it goes down on the last stretch (an underground ramp). */
  sink?: number;
  /** path (drive): the route it carries on along afterwards (a U-turn onto the other carriageway). */
  next?: { path: VehiclePath; s: number };
  t: number;
  dur: number;
  a: LanePoint;
  b: LanePoint;
  /** The space it is parking into (in). */
  space?: Parked;
  /** Where along its link it carries on driving (out). */
  outS?: number;
}

/** A car standing in a space at the kerb (parking lane, or illegally). */
const WHITE_COLOR = new Color(1, 1, 1);

/** A car (or van) that turned into a lot or drive and stays parked there. */
interface LotCar {
  x: number;
  y: number;
  z: number;
  heading: number;
  color: number;
  model: number;
  truck: boolean;
  /** The way it came in from the road (the last pose is where it stands): it backs out along it. */
  route?: LanePoint[];
  /** Its bay or garage (taken while it stands there). */
  key?: string;
}

/** A car park near a trip's end (from the game): its front on the road, and the way to each bay. */
export interface CarParkOffer {
  front: { x: number; z: number };
  /** Way in to each bay, from the entrance (world poses); keys say which bay. */
  bays: LanePoint[][];
  keys: string[];
  /** Cars go inside (multi-storey / underground): the way in. */
  inside?: LanePoint[];
  sink?: number;
}

/** Cars kept parked in lots (the ones farthest from the camera make room for new ones). */
const MAX_LOT_CARS = 420;

interface Parked {
  edge: number;
  /** Space index along the edge and side (+1 right of a→b, −1 left). */
  slot: number;
  side: 1 | -1;
  illegal: boolean;
  color: number;
  model: number;
}

/**
 * A vehicle that has not moved for this long (game seconds) pulls over and
 * parks at the kerb. Shown vehicles are a sample of the aggregate flow, so a
 * queue that locks in a loop around a block is broken up this way instead of
 * staying frozen forever.
 */
export const STALL_LIMIT = 30;
/** Seconds (game) a car takes to turn from the lane into a driveway or lot. */
const ENTER_TIME = 2.2;
/** Most parked cars drawn at once. */
const MAX_PARKED = 900;

interface LanePoint {
  x: number;
  y: number;
  z: number;
  dx: number;
  dz: number;
}

/**
 * Real 3D vehicles near the camera. Each one drives an actual routed path
 * from the traffic model (so its turns at junctions are the assignment's),
 * at the link's congested speed, keeping a gap to the vehicle ahead in its
 * lane. Their number follows the vehicles actually on the visible roads.
 *
 * No car simply vanishes on the road: at the end of its trip it parks in a
 * free space at the kerb (a parking lane, or — where the parking model says
 * the street is full — illegally), or turns into the destination's driveway
 * or lot. A trip that starts where a car is parked pulls that car out. Cars
 * stuck for long pull over, and when the road network is rebuilt the cars
 * driving at that moment park where they are. The parked cars on a street
 * follow the parking model's count for it (drawn 1:1).
 */
export class VehicleRenderer {
  readonly group = new Group();
  private readonly cars: InstancedMesh[];
  private readonly trucks: InstancedMesh[];
  private readonly material: MeshStandardMaterial;
  private readonly vehicles: Vehicle[] = [];
  private readonly rand = mulberry32(0x7a11c);
  private version = -1;
  private target = 0;
  private targetTimer = 0;
  private max = 400;
  private readonly pt: SurfacePoint = { x: 0, y: 0, z: 0, tx: 1, tz: 0 };
  private readonly p0: LanePoint = { x: 0, y: 0, z: 0, dx: 0, dz: 1 };
  private readonly p2: LanePoint = { x: 0, y: 0, z: 0, dx: 0, dz: 1 };
  private readonly lp: LanePoint = { x: 0, y: 0, z: 0, dx: 0, dz: 1 };
  /** Pedestrians on a crosswalk (set by the game): vehicles yield to them. */
  crosswalkBusy: (nodeId: number, edgeId: number) => boolean = () => false;
  private readonly m = new Matrix4();
  private readonly q = new Quaternion();
  private readonly pos = new Vector3();
  private readonly scale = new Vector3(1, 1, 1);
  private readonly up = new Vector3(0, 1, 0);
  private readonly color = new Color();
  /** Every wheel of every drawn vehicle (they roll and the front ones steer). */
  private readonly wheels: InstancedMesh;
  private nWheel = 0;
  private drawDt = 1 / 60;
  private readonly wm = new Matrix4();
  private readonly wq = new Quaternion();
  private readonly wq2 = new Quaternion();
  private readonly wp = new Vector3();
  private readonly ws = new Vector3();
  private readonly xAxis = new Vector3(1, 0, 0);
  private readonly visibleEdges = new Set<number>();
  private readonly parked: Parked[] = [];
  /** Occupied kerb spaces per edge ("slot:side"). */
  private readonly taken = new Map<number, Set<string>>();
  /** The vehicle the camera follows (it stops being followed when its trip ends). */
  private followed: Vehicle | null = null;
  /** Kerb space layout per edge (cached; laid out again when the network changes). */
  private readonly runs = new Map<number, { n: number; start: number; lane: boolean; len: number }>();
  private readonly seeded = new Set<number>();
  private cx = 0;
  private cz = 0;
  private radius = 0;

  constructor(
    private readonly traffic: TrafficModel,
    private readonly roads: RoadGraph,
    private readonly roadRenderer: RoadRenderer,
    private readonly signals: TrafficSignals,
    capacity = 600,
    private readonly parking: ParkingModel | null = null,
  ) {
    this.group.name = 'vehicles';
    this.material = vehicleMaterial();
    const make = (geo: BufferGeometry, n: number) => {
      const im = new InstancedMesh(geo, this.material, n);
      im.instanceMatrix.setUsage(DynamicDrawUsage);
      im.count = 0;
      im.frustumCulled = false;
      im.castShadow = true;
      im.setColorAt(0, new Color(1, 1, 1));
      this.group.add(im);
      return im;
    };
    this.cars = carModels(false).map((g) => make(g, capacity + MAX_PARKED + MAX_LOT_CARS));
    this.trucks = truckModels(false).map((g) => make(g, Math.ceil(capacity / 2) + MAX_LOT_CARS));
    for (const im of [...this.cars, ...this.trucks]) {
      const a = new InstancedBufferAttribute(new Float32Array(im.instanceMatrix.count), 1);
      a.setUsage(DynamicDrawUsage);
      im.geometry.setAttribute('iBlink', a);
    }
    const nWheels = (capacity + MAX_PARKED + MAX_LOT_CARS) * 4 + (Math.ceil(capacity / 2) + MAX_LOT_CARS) * 6;
    this.wheels = make(wheelGeometry(), nWheels);
    this.wheels.geometry.setAttribute('iBlink', new InstancedBufferAttribute(new Float32Array(nWheels), 1));
    this.wheels.castShadow = false;
    this.max = capacity;
  }

  /** Cap on simultaneous vehicles (graphics quality). */
  setMax(n: number): void {
    this.max = Math.min(n, this.cars[0].instanceMatrix.count);
    if (this.vehicles.length > this.max) this.vehicles.length = this.max;
  }

  get count(): number {
    return this.vehicles.length;
  }

  /** Cars parked at the kerb near the camera (drawn). */
  get parkedCount(): number {
    return this.parked.length;
  }

  // ---------------------------------------------------------------- parking

  /**
   * Kerb spaces along an edge: count per side, where the first begins (m from
   * node a) and whether the road has a parking lane. They keep clear of the
   * junctions at both ends — 4 m past where the junction surface and its
   * crosswalks begin, at least 8 m — so no car is left standing in a junction
   * (a fork's surface reaches far along its roads).
   */
  private spacesOf(edgeId: number): { n: number; start: number; lane: boolean } {
    const e = this.roads.edges.get(edgeId);
    if (!e) return { n: 0, start: 0, lane: false };
    const c = this.runs.get(edgeId);
    if (c && c.len === e.length) return c;
    const t = getRoadType(e.typeId);
    let run = { n: 0, start: 0, lane: false, len: e.length };
    if (!t.pedestrian && t.category !== 'highway') {
      const a = Math.max(8, this.roadRenderer.setbackAt(e.a, edgeId) + 4);
      const b = Math.max(8, this.roadRenderer.setbackAt(e.b, edgeId) + 4);
      run = { n: Math.max(0, Math.floor((e.length - a - b) / SPACE_LENGTH)), start: a, lane: !!t.parking, len: e.length };
    }
    this.runs.set(edgeId, run);
    return run;
  }

  /** Where kerb space k of an edge is (m from node a, its middle). */
  private spaceAt(edgeId: number, k: number): number {
    return this.spacesOf(edgeId).start + (k + 0.5) * SPACE_LENGTH;
  }

  /** A free kerb space on an edge nearest to `s` metres from node a, on `side` (both sides if none). */
  private freeSpace(edgeId: number, s: number, side: 1 | -1 | 0, ahead = 0): { slot: number; side: 1 | -1 } | null {
    const { n, start } = this.spacesOf(edgeId);
    if (n === 0) return null;
    const taken = this.taken.get(edgeId);
    const k0 = Math.round((s - start - SPACE_LENGTH / 2) / SPACE_LENGTH);
    for (let d = 0; d < n; d++) {
      for (const k of d === 0 ? [k0] : [k0 + d, k0 - d]) {
        if (k < 0 || k >= n) continue;
        // Driving on: only spaces level with or ahead of the car (+1 towards node b, −1 towards a).
        if (ahead !== 0 && (start + (k + 0.5) * SPACE_LENGTH - s) * ahead < 6) continue;
        for (const sd of side === 0 ? ([1, -1] as const) : [side]) if (!taken?.has(`${k}:${sd}`)) return { slot: k, side: sd };
      }
      if (d > 6) break; // within ~40 m
    }
    return null;
  }

  /** Cars parked in lots and drives (they stay where they stopped: no car just disappears). */
  private readonly lotCars: LotCar[] = [];
  /** Bays and garages taken (by a car standing there or on its way in). */
  private readonly bayTaken = new Set<string>();

  /** Takes a lot car off the list (its bay is free again); returns it. */
  private dropLotCar(i: number): LotCar {
    const c = this.lotCars.splice(i, 1)[0];
    if (c?.key) this.bayTaken.delete(c.key);
    return c;
  }

  /** Leaves a car parked off the road at a pose (moved along if another car stands there). */
  private lotPark(x: number, y: number, z: number, heading: number, color: number, model: number, truck: boolean, route?: LanePoint[], key?: string): void {
    if (key) {
      // Its own bay / garage: exactly there.
      this.bayTaken.add(key);
      this.lotCars.push({ x, y, z, heading, color, model, truck, route, key });
      if (this.lotCars.length > MAX_LOT_CARS) this.dropLotCar(0);
      return;
    }
    const fx = Math.sin(heading);
    const fz = Math.cos(heading);
    // A free spot nearby: along its heading, then beside (never on top of another car).
    const spots: [number, number][] = [];
    for (const side of [0, 2.6, -2.6, 5.2, -5.2]) for (const shift of [0, 5.5, -5.5, 11, -11]) spots.push([shift, side]);
    for (const [shift, side] of spots) {
      const px = x + fx * shift + fz * side;
      const pz = z + fz * shift - fx * side;
      if (this.lotCars.some((c) => Math.hypot(c.x - px, c.z - pz) < (truck || c.truck ? 5.5 : 4))) continue;
      if (this.lotCars.length >= MAX_LOT_CARS) {
        // The one farthest from the camera goes (out of sight).
        let far = 0;
        let fd = -1;
        this.lotCars.forEach((c, k) => {
          const d = Math.hypot(c.x - this.cx, c.z - this.cz);
          if (d > fd) (fd = d), (far = k);
        });
        this.dropLotCar(far);
      }
      this.lotCars.push({ x: px, y, z: pz, heading, color, model, truck, route: route ? [...route.slice(0, -1), { x: px, y, z: pz, dx: fx, dz: fz }] : undefined });
      return;
    }
    // Every spot near is taken: it does not stop here (never parked on top of another car).
  }

  private park(edgeId: number, slot: number, side: 1 | -1, illegal: boolean, color: number, model: number): void {
    if (this.parked.length >= MAX_PARKED) return;
    let set = this.taken.get(edgeId);
    if (!set) this.taken.set(edgeId, (set = new Set()));
    set.add(`${slot}:${side}`);
    this.parked.push({ edge: edgeId, slot, side, illegal, color, model });
  }

  private unpark(index: number): Parked {
    const p = this.parked[index];
    this.taken.get(p.edge)?.delete(`${p.slot}:${p.side}`);
    this.parked[index] = this.parked[this.parked.length - 1];
    this.parked.pop();
    return p;
  }

  /**
   * A trip ending (or a car pulling over) on an edge: steer into a kerb space if the street has room
   * (false: none). With `instant` the car is put in the space at once (the network is being rebuilt).
   */
  private parkAt(v: Vehicle, edgeId: number, s: number, kerbOnly: boolean, instant = false): boolean {
    if (v.truck) return false;
    const { lane } = this.spacesOf(edgeId);
    const model = this.parking?.edges.get(edgeId);
    // Streets with a parking lane take the car there; elsewhere it parks at the kerb only if the
    // street is short of spaces (the parking model sends cars there) or it must pull over.
    const illegal = !lane;
    // Only in a parking lane: a car never stands in the carriageway (the parking model still counts
    // the drivers who would park there illegally; they are drawn going on to a car park or a lot).
    if (illegal || (!kerbOnly && !lane && !(model && model.illegal > 0))) return false;
    // Drive on the right: the near kerb is the right side of the direction of travel.
    const side: 1 | -1 = v.reverse ? -1 : 1;
    const space = this.freeSpace(edgeId, s, side, instant ? 0 : side);
    if (!space) return false;
    const rec: Parked = { edge: edgeId, slot: space.slot, side: space.side, illegal, color: v.color, model: v.model };
    if (instant) {
      this.park(edgeId, rec.slot, rec.side, illegal, v.color, v.model);
      return true;
    }
    const a = this.placement(v, { x: 0, y: 0, z: 0, dx: 0, dz: 1 });
    const b = this.parkedPose(rec, { x: 0, y: 0, z: 0, dx: 0, dz: 1 });
    if (!a || !b) return false;
    this.reserve(edgeId, rec.slot, rec.side);
    const dist = Math.hypot(b.x - a.x, b.z - a.z);
    v.manoeuvre = { kind: 'in', t: 0, dur: Math.max(2.2, Math.min(6, dist / 2.6)), a: { ...a }, b: { ...b }, space: rec };
    return true;
  }

  private reserve(edgeId: number, slot: number, side: 1 | -1): void {
    let set = this.taken.get(edgeId);
    if (!set) this.taken.set(edgeId, (set = new Set()));
    set.add(`${slot}:${side}`);
  }

  /** Where a manoeuvring car is at u (0–1), without its heading. */
  /** Stretch of a path manoeuvre at progress u: its index and the progress along it. */
  private pathStretch(m: Manoeuvre, u: number): { i: number; w: number } {
    const P = m.poses!;
    let total = 0;
    const lens: number[] = [];
    for (let k = 1; k < P.length; k++) {
      const l = Math.hypot(P[k].x - P[k - 1].x, P[k].z - P[k - 1].z) + 0.01;
      lens.push(l);
      total += l;
    }
    let d = Math.max(0, Math.min(1, u)) * total;
    for (let k = 0; k < lens.length; k++) {
      if (d <= lens[k] || k === lens.length - 1) return { i: k, w: Math.max(0, Math.min(1, d / lens[k])) };
      d -= lens[k];
    }
    return { i: 0, w: 0 };
  }

  /** A point of a path manoeuvre: smooth curves between the poses, leaving and arriving along each pose's heading. */
  private pathAt(m: Manoeuvre, u: number): { x: number; z: number } {
    const P = m.poses!;
    const { i, w } = this.pathStretch(m, u);
    const a = P[i];
    const b = P[i + 1];
    const back = m.rev?.[i] ? -1 : 1;
    const L = Math.max(0.8, Math.hypot(b.x - a.x, b.z - a.z) * 0.42);
    const p1x = a.x + a.dx * back * L;
    const p1z = a.z + a.dz * back * L;
    const p2x = b.x - b.dx * back * L;
    const p2z = b.z - b.dz * back * L;
    const v = 1 - w;
    return { x: v * v * v * a.x + 3 * v * v * w * p1x + 3 * v * w * w * p2x + w * w * w * b.x, z: v * v * v * a.z + 3 * v * v * w * p1z + 3 * v * w * w * p2z + w * w * w * b.z };
  }

  private manoeuvreAt(m: Manoeuvre, u: number): { x: number; z: number } {
    if (m.kind === 'path') return this.pathAt(m, u);
    // In the frame of the start pose: forward f, right r = (−dz, dx).
    const fx = m.a.dx;
    const fz = m.a.dz;
    const dx = m.b.x - m.a.x;
    const dz = m.b.z - m.a.z;
    const along = dx * fx + dz * fz;
    const across = dx * -fz + dz * fx;
    const ease = (x: number) => {
      const c = Math.max(0, Math.min(1, x));
      return c * c * (3 - 2 * c);
    };
    // Parking in: roll on along the lane, then ease sideways into the space (clear of the car behind it).
    // Pulling out: ease sideways out of the space first, then roll on along the lane.
    const w = ease(u);
    const side = m.kind === 'in' ? ease((u - 0.3) / 0.7) : ease(u / 0.7);
    return { x: m.a.x + fx * along * w + -fz * across * side, z: m.a.z + fz * along * w + fx * across * side };
  }

  /** Pose on a manoeuvre at its progress: position and heading (from the path's direction). */
  private manoeuvrePose(m: Manoeuvre, out: LanePoint): LanePoint {
    const u = Math.max(0, Math.min(1, m.t));
    const p = this.manoeuvreAt(m, u);
    const q0 = this.manoeuvreAt(m, Math.max(0, u - 0.02));
    const q1 = this.manoeuvreAt(m, Math.min(1, u + 0.02));
    out.x = p.x;
    out.z = p.z;
    out.y = m.a.y + (m.b.y - m.a.y) * u;
    if (m.kind === 'path') {
      // Heading from the way it moves (backwards on a reversing stretch); down the ramp at the end.
      const { i, w } = this.pathStretch(m, u);
      const P = m.poses!;
      out.y = P[i].y + (P[i + 1].y - P[i].y) * w - (m.sink && i === P.length - 2 ? m.sink * w * w : 0);
      let tx = q1.x - q0.x;
      let tz = q1.z - q0.z;
      const tl = Math.hypot(tx, tz);
      if (tl < 1e-4) (tx = P[i + 1].dx), (tz = P[i + 1].dz);
      else if (m.rev?.[i]) (tx = -tx / tl), (tz = -tz / tl);
      else (tx /= tl), (tz /= tl);
      out.dx = tx;
      out.dz = tz;
      return out;
    }
    let tx = q1.x - q0.x;
    let tz = q1.z - q0.z;
    const tl = Math.hypot(tx, tz);
    // Standing still at the ends: keep the start / end heading.
    if (tl < 1e-4) (tx = u < 0.5 ? m.a.dx : m.b.dx), (tz = u < 0.5 ? m.a.dz : m.b.dz);
    else (tx /= tl), (tz /= tl);
    // Settle into the space's own heading at the very end (and out of it at the start).
    const settle = m.kind === 'in' ? Math.max(0, (u - 0.85) / 0.15) : Math.max(0, 1 - u / 0.15);
    const hx = m.kind === 'in' ? m.b.dx : m.a.dx;
    const hz = m.kind === 'in' ? m.b.dz : m.a.dz;
    tx += (hx - tx) * settle;
    tz += (hz - tz) * settle;
    const hl = Math.hypot(tx, tz) || 1;
    out.dx = tx / hl;
    out.dz = tz / hl;
    return out;
  }

  /** Edges that existed at the last network rebuild (a street built since starts with no parked cars). */
  private readonly knownEdges = new Set<number>();

  /** Streets coming into view get the parked cars the parking model has on them; streets leaving it drop theirs. */
  private syncParked(): void {
    for (let i = this.parked.length - 1; i >= 0; i--) if (!this.visibleEdges.has(this.parked[i].edge)) this.unpark(i);
    for (const id of [...this.seeded]) if (!this.visibleEdges.has(id)) this.seeded.delete(id);
    if (!this.parking) return;
    for (const id of this.visibleEdges) {
      if (this.seeded.has(id)) continue;
      this.seeded.add(id);
      const p = this.parking.edges.get(id);
      if (!p) continue;
      const { n, start, lane } = this.spacesOf(id);
      if (n === 0) continue;
      const inLane = lane ? Math.min(2 * n, Math.round(Math.min(p.parked, p.laneSpaces))) : 0;
      const illegal = 0; // no cars drawn standing in the carriageway
      for (let k = 0; k < inLane + illegal; k++) {
        const space = this.freeSpace(id, start + this.rand() * n * SPACE_LENGTH, 0);
        if (!space) break;
        this.park(id, space.slot, space.side, !lane, CAR_COLORS[Math.floor(this.rand() * CAR_COLORS.length)], pickWeighted(CAR_MIX, this.rand()));
      }
    }
  }

  /** A parked car near `s` on an edge (for a trip starting there), as its index. */
  private parkedNear(edgeId: number, s: number, side: 1 | -1): number {
    let best = -1;
    let bd = 30;
    for (let i = 0; i < this.parked.length; i++) {
      const p = this.parked[i];
      // Only from the kerb of the way it will drive (it pulls straight out into its lane).
      if (p.edge !== edgeId || p.side !== side) continue;
      const d = Math.abs(this.spaceAt(edgeId, p.slot) - s);
      if (d < bd) (bd = d), (best = i);
    }
    return best;
  }

  /** Where a parked car stands. */
  private parkedPose(p: Parked, out: LanePoint): LanePoint | null {
    const prof = this.roadRenderer.edgeProfile(p.edge);
    const e = this.roads.edges.get(p.edge);
    if (!prof || !e) return null;
    const t = getRoadType(e.typeId);
    const s = this.spaceAt(p.edge, p.slot);
    sampleProfile(prof, (s / e.length) * prof.length, this.pt);
    const kerb = t.width / 2 - t.sidewalk;
    // In a parking lane; or, illegally, half up on the pavement (clear of the traffic lane).
    const off = (t.parking ? kerb - t.parking / 2 : kerb + 0.55) * p.side;
    // Right of a→b is (−tz, tx).
    out.x = this.pt.x - this.pt.tz * off;
    out.y = this.pt.y;
    out.z = this.pt.z + this.pt.tx * off;
    // Parked facing the traffic on its side.
    out.dx = this.pt.tx * p.side;
    out.dz = this.pt.tz * p.side;
    return out;
  }

  /**
   * @param dt real seconds
   * @param simSpeed 0 when paused, otherwise the game speed (vehicles move with game time)
   */
  update(dt: number, simSpeed: number, camX: number, camZ: number, camDistance: number): void {
    const t = this.traffic;
    if (t.version !== this.version) {
      this.version = t.version;
      // New streets: no cars parked on them yet (they fill as cars arrive and park).
      const first = this.knownEdges.size === 0;
      for (const id of this.roads.edges.keys()) {
        if (!first && !this.knownEdges.has(id)) this.seeded.add(id);
        this.knownEdges.add(id);
      }
      // Junctions may have changed: kerb spaces are laid out again.
      this.runs.clear();
      // The road network was rebuilt: cars driving now pull over where they are.
      for (const v of this.vehicles) {
        const e = this.roads.edges.get(v.edge);
        if (!e || v.enter > 0) continue;
        if (v.manoeuvre?.kind === 'in' && v.manoeuvre.space) {
          const sp = v.manoeuvre.space;
          this.park(sp.edge, sp.slot, sp.side, sp.illegal, sp.color, sp.model);
          continue;
        }
      }
      // The road network changed under the traffic: every car carries on driving on the new
      // roads from where it is (to the end of the road it is on, where it parks), none just stops
      // in the carriageway. Cars turning into a lot finish parking there.
      const keep: Vehicle[] = [];
      for (const v of this.vehicles) {
        if (v.carPark?.key) this.bayTaken.delete(v.carPark.key);
        v.carPark = undefined;
        if (v.manoeuvre?.kind === 'path' && v.manoeuvre.done === 'park') {
          // Finishing the way into its bay / garage.
          const P = v.manoeuvre.poses!;
          const end = P[P.length - 1];
          if (v.manoeuvre.key) this.bayTaken.delete(v.manoeuvre.key);
          this.lotPark(end.x, end.y, end.z, Math.atan2(end.dx, end.dz), v.color, v.model, v.truck, P.slice(1), v.manoeuvre.key);
          continue;
        }
        if (v.manoeuvre?.kind === 'path' && v.manoeuvre.done === 'inside') continue;
        if (v.manoeuvre?.kind === 'in' && v.manoeuvre.space) continue;
        if (!v.drawn) continue;
        // (a car with no road left under it — the road was demolished — is gone with it)
        const nv = this.onNewRoads(v.drawn.x, v.drawn.z, v.drawn.heading, v);
        if (nv) keep.push(nv);
      }
      this.vehicles.length = 0;
      this.vehicles.push(...keep);
      // Cars left standing on what is now a road drive off too.
      for (let i = this.lotCars.length - 1; i >= 0; i--) {
        const c = this.lotCars[i];
        const near = this.roads.nearestEdge(c.x, c.z, 20, true);
        if (!near || near.dist > getRoadType(near.edge.typeId).width / 2 + 0.6) continue;
        this.dropLotCar(i);
        const nv = this.onNewRoads(c.x, c.z, c.heading, { color: c.color, model: c.model, truck: c.truck });
        if (nv) this.vehicles.push(nv);
      }
      // A parked car whose space is gone leaves.
      for (let i = this.parked.length - 1; i >= 0; i--) if (this.parked[i].slot >= this.spacesOf(this.parked[i].edge).n) this.unpark(i);
      this.taken.clear();
      for (const p of this.parked) this.reserve(p.edge, p.slot, p.side);
    }
    // Close enough to see individual vehicles?
    this.radius = Math.min(900, Math.max(260, camDistance * 1.3));
    this.cx = camX;
    this.cz = camZ;
    if (camDistance > 1600) {
      this.vehicles.length = 0;
      for (let i = this.parked.length - 1; i >= 0; i--) this.unpark(i);
      this.seeded.clear();
      for (const im of [...this.cars, ...this.trucks]) im.count = 0;
      return;
    }
    this.targetTimer -= dt;
    if (this.targetTimer <= 0) {
      this.targetTimer = 0.5;
      this.computeTarget();
      this.syncParked();
    }
    if (simSpeed > 0) {
      this.spawn();
      this.sendIncoming();
      this.sendOutgoing(dt * simSpeed);
    }
    this.move(dt * simSpeed);
    this.drawDt = Math.max(1e-3, dt);
    this.draw();
  }

  /** Follows the moving vehicle drawn nearest (x, z), within `radius` m; false if there is none. */
  followAt(x: number, z: number, radius = 4): boolean {
    let best: Vehicle | null = null;
    let bd = radius;
    for (const v of this.vehicles) {
      if (!v.drawn) continue;
      const d = Math.hypot(v.drawn.x - x, v.drawn.z - z);
      if (d < bd) (bd = d), (best = v);
    }
    this.followed = best;
    return !!best;
  }

  stopFollow(): void {
    this.followed = null;
  }

  /** The followed vehicle now, or null (none, or its trip has ended: parked, arrived or gone). */
  followState(): FollowState | null {
    const v = this.followed;
    if (!v) return null;
    if (!v.drawn || !this.vehicles.includes(v)) {
      this.followed = null;
      return null;
    }
    const t = this.traffic;
    let remaining = Math.max(0, t.linkLen[v.path.links[v.idx]] - v.s);
    for (let k = v.idx + 1; k < v.path.links.length; k++) remaining += t.linkLen[v.path.links[k]];
    return {
      ...v.drawn,
      truck: v.truck,
      model: v.model,
      kmh: v.speed * 3.6,
      remaining,
      manoeuvring: !!v.manoeuvre || v.enter > 0,
    };
  }

  /** Vehicles on the visible roads right now: Σ flow × travel time over visible links. */
  private computeTarget(): void {
    const t = this.traffic;
    const r = this.radius;
    this.visibleEdges.clear();
    let n = 0;
    for (const e of this.roads.edgesInBox(this.cx - r, this.cz - r, this.cx + r, this.cz + r)) {
      const mid = e.poly.points[Math.floor(e.poly.points.length / 2)];
      if (Math.hypot(mid.x - this.cx, mid.z - this.cz) > r) continue;
      this.visibleEdges.add(e.id);
      const pair = t.linksOf(e.id);
      if (!pair) continue;
      for (const l of pair) if (l >= 0) n += (t.linkFlow[l] * t.linkTime[l]) / 3600;
    }
    this.target = Math.min(this.max, Math.round(n * VISUAL_DENSITY));
  }

  private spawn(): void {
    const t = this.traffic;
    // Cars never appear out of nowhere: a trip starting here pulls out of a parking space or a
    // lot / drive; one coming from elsewhere drives in from the edge of the area around the camera.
    const initialFill = false;
    for (let attempt = 0; attempt < 24 && this.vehicles.length < this.target; attempt++) {
      const path = t.samplePath(this.rand);
      if (!path) return;
      // Enter where the route first reaches the visible area.
      const idx = path.links.findIndex((l) => this.visibleEdges.has(t.linkEdge[l]));
      if (idx < 0) continue;
      const len = t.linkLen[path.links[idx]];
      const last = idx === path.links.length - 1;
      const from = idx === 0 ? path.startFrac * len : 0;
      const to = last ? path.endFrac * len : len;
      if (to - from < 1) continue;
      if (idx > 0) {
        // Comes in from beyond the edge of the drawn area only (never pops up at a junction in view).
        const start = this.roads.nodes.get(t.linkFromNode(path.links[idx]));
        if (!start || Math.hypot(start.x - this.cx, start.z - this.cz) < this.radius * 0.8) continue;
      }
      let s = initialFill ? from + this.rand() * (to - from) : from;
      const lanesPerDir = this.lanesPerDir(t.linkEdge[path.links[idx]]);
      const truck = path.freight;
      const lane = truck ? 0 : Math.floor(this.rand() * lanesPerDir);
      const link = path.links[idx];
      let color = truck ? TRUCK_COLORS[Math.floor(this.rand() * TRUCK_COLORS.length)] : CAR_COLORS[Math.floor(this.rand() * CAR_COLORS.length)];
      let model = truck ? Math.floor(this.rand() * this.trucks.length) : pickWeighted(CAR_MIX, this.rand());
      // A trip that starts here takes a car parked near its start (it pulls out of the space).
      let taken: ReturnType<VehicleRenderer['takeParked']> = null;
      if (!truck && idx === 0 && !initialFill) {
        if (this.blocked(link, lane, s, CAR_GAP)) continue;
        taken = this.takeParked(link, s, lane, from, to);
        if (!taken) continue; // no car parked there: nobody drives off (cars never appear from nowhere)
        color = taken.color;
        model = taken.model;
        s = taken.s;
      }
      if (!taken && this.blocked(link, lane, s, truck ? TRUCK_GAP : CAR_GAP)) continue;
      this.launch({ path, idx, s, lane, truck, color, model }, taken, to);
    }
  }

  /**
   * Takes the car parked where a trip starts (`s` along `link`): one in a kerb space on its
   * side of the road, else one in the lot or drive on its right. Null if none stands there.
   */
  private takeParked(link: number, s: number, lane: number, from: number, to: number): { color: number; model: number; s: number; pullOut: LanePoint; pullRoute: LanePoint[] | null } | null {
    const t = this.traffic;
    const edgeId = t.linkEdge[link];
    const reverse = t.linkReverse[link] === 1;
    const e = this.roads.edges.get(edgeId);
    if (!e) return null;
    const fromA = reverse ? e.length - s : s;
    const k = this.parkedNear(edgeId, fromA, reverse ? -1 : 1);
    if (k >= 0) {
      const pose = this.parkedPose(this.parked[k], { x: 0, y: 0, z: 0, dx: 0, dz: 1 });
      if (pose) {
        const p = this.unpark(k);
        const at = this.spaceAt(edgeId, p.slot);
        return { color: p.color, model: p.model, s: Math.max(from, Math.min(to - 1, reverse ? e.length - at : at)), pullOut: pose, pullRoute: null };
      }
    }
    const lp = this.lanePoint(link, s, lane, { x: 0, y: 0, z: 0, dx: 0, dz: 1 });
    if (!lp) return null;
    // Right of the direction of travel: the lots on this side.
    const off = getRoadType(e.typeId).width / 2 + 3.5;
    const dx = lp.x - lp.dz * off;
    const dz = lp.z + lp.dx * off;
    let best = -1;
    let bd = 22;
    this.lotCars.forEach((c, i) => {
      if (c.truck) return;
      const d = Math.hypot(c.x - dx, c.z - dz);
      if (d < bd) (bd = d), (best = i);
    });
    if (best < 0) return null;
    const c = this.dropLotCar(best);
    const pullOut = { x: c.x, y: c.y, z: c.z, dx: Math.sin(c.heading), dz: Math.cos(c.heading) };
    return { color: c.color, model: c.model, s, pullOut, pullRoute: c.route ?? [pullOut] };
  }

  /** Puts a car on the road; one taken from a space first pulls (or backs) out of it. */
  private launch(o: { path: VehiclePath; idx: number; s: number; lane: number; truck: boolean; color: number; model: number; leaving?: boolean }, taken: { pullOut: LanePoint; pullRoute: LanePoint[] | null } | null, to: number): Vehicle {
    const t = this.traffic;
    const link = o.path.links[o.idx];
    const len0 = t.linkLen[link];
    const v: Vehicle = {
      ...o,
      speed: t.linkSpeed(link),
      prevLane: o.lane,
      stopWait: 0,
      cleared: -1,
      junctionWait: 0,
      stall: 0,
      edge: t.linkEdge[link],
      frac: len0 > 0 ? o.s / len0 : 0,
      reverse: t.linkReverse[link] === 1,
      enter: 0,
      manoeuvre: null,
    };
    this.vehicles.push(v);
    if (taken) {
      const outS = Math.min(to - 0.5, o.s + 7);
      const b = this.lanePoint(link, outS, o.lane, { x: 0, y: 0, z: 0, dx: 0, dz: 1 });
      if (b && taken.pullRoute) {
        // Back out the way it came in, onto the road (facing along it), then drive off.
        const back = [...taken.pullRoute].reverse();
        const m = { x: b.x - b.dx * 6, y: b.y, z: b.z - b.dz * 6, dx: b.dx, dz: b.dz };
        const poses = [...back, m, { ...b }];
        const rev = poses.slice(1).map((_, k) => k < poses.length - 2);
        this.startPath(v, poses, rev, 'drive', undefined, undefined, outS);
      } else if (b) v.manoeuvre = { kind: 'out', t: 0, dur: 2.6, a: { ...taken.pullOut }, b: { ...b }, outS };
    }
    return v;
  }

  /** Way out of town from link `from`: to the map edge along the highway (null: no way out). */
  private exitRoute(from: number): number[] | null {
    const t = this.traffic;
    let best: number[] | null = null;
    for (const p of this.entries) {
      const node = this.roads.nearestNode(p.x, p.z, 60);
      if (!node) continue;
      for (const eid of node.edges) {
        const r = t.route(from, eid);
        if (r && (!best || r.length < best.length)) best = r;
      }
    }
    return best;
  }

  /** The car drives out of town from where it is on link `l` (false: there is no way out). */
  private leave(v: Vehicle, l: number): boolean {
    const route = this.exitRoute(l);
    if (!route) return false;
    v.path = { links: route, startFrac: 0, endFrac: 1, freight: v.truck };
    v.idx = 0;
    v.leaving = true;
    v.arriving = false;
    return true;
  }

  /** Households moving away whose car still has to set off (where they lived: an edge and metres from its a end). */
  private readonly outgoing: { edge: number; s: number; van?: boolean; tries?: number }[] = [];
  /**
   * A home in view whose household sets off on holiday (set by the game):
   * where it stands on the road, or null. Used when no parked car is in view.
   */
  home: ((visible: (edge: number) => boolean) => { edge: number; s: number } | null) | null = null;
  /** Game seconds to the next household in view setting off on holiday. */
  private holiday = 40;

  /**
   * People moved out of a building: their car (the one parked by it, or one
   * from the house) drives out of town, the moving van behind it.
   */
  depart(from: { edge: number; s: number }): void {
    if (this.outgoing.length < 24) this.outgoing.push(from, { ...from, van: true });
  }

  /** Cars leaving town: those moving away, and now and then a household in view off on holiday. */
  private sendOutgoing(dt: number): void {
    this.holiday -= dt;
    if (this.holiday <= 0) {
      this.holiday = 30 + this.rand() * 60;
      const kerb = this.parked.filter((p) => this.visibleEdges.has(p.edge));
      const pick = kerb.length ? kerb[Math.floor(this.rand() * kerb.length)] : null;
      if (pick) this.outgoing.push({ edge: pick.edge, s: this.spaceAt(pick.edge, pick.slot) });
      else if (this.lotCars.length) {
        const c = this.lotCars[Math.floor(this.rand() * this.lotCars.length)];
        const near = this.roads.nearestEdge(c.x, c.z, 30, true);
        if (near && this.visibleEdges.has(near.edge.id)) this.outgoing.push({ edge: near.edge.id, s: near.t * near.edge.length });
      } else {
        const h = this.home?.((id) => this.visibleEdges.has(id));
        if (h) this.outgoing.push(h);
      }
    }
    const from = this.outgoing.shift();
    if (!from || !this.visibleEdges.has(from.edge)) return; // (out of sight they leave unseen)
    const t = this.traffic;
    const pair = t.linksOf(from.edge);
    const e = this.roads.edges.get(from.edge);
    if (!pair || !e) return;
    for (const l of pair) {
      if (l < 0) continue;
      const len = t.linkLen[l];
      const s = Math.max(0.5, Math.min(len - 1.5, t.linkReverse[l] === 1 ? e.length - from.s : from.s));
      const van = !!from.van && this.trucks.length > 0;
      if (this.blocked(l, 0, s, van ? TRUCK_GAP : CAR_GAP)) continue;
      const route = this.exitRoute(l);
      if (!route) continue;
      const path: VehiclePath = { links: route, startFrac: s / Math.max(1e-6, len), endFrac: 1, freight: false };
      const to = route.length > 1 ? len : len - 0.5;
      // Their own car where one is parked by the house; otherwise it comes out of the house's garage.
      const taken = van ? null : this.takeParked(l, s, 0, 0.5, len - 0.5);
      if (taken) this.launch({ path, idx: 0, s: taken.s, lane: 0, truck: false, color: taken.color, model: taken.model, leaving: true }, taken, to);
      else if (van) this.launch({ path, idx: 0, s, lane: 0, truck: true, color: TRUCK_COLORS[Math.floor(this.rand() * TRUCK_COLORS.length)], model: Math.floor(this.rand() * this.trucks.length), leaving: true }, null, to);
      else this.launch({ path, idx: 0, s, lane: 0, truck: false, color: CAR_COLORS[Math.floor(this.rand() * CAR_COLORS.length)], model: pickWeighted(CAR_MIX, this.rand()), leaving: true }, null, to);
      return;
    }
    // The lane is busy right there: try again a little later (not for ever).
    if ((from.tries ?? 0) < 120) this.outgoing.push({ ...from, tries: (from.tries ?? 0) + 1 });
  }

  /** The player's own car (drive mode): traffic stops behind it instead of driving through it. */
  obstacle: { x: number; z: number } | null = null;

  /**
   * The parking place of the building at a point beside the road (set by the
   * game): a drive, garage or car park bay with the heading a car stands in
   * it, or null. `taken` tells whether a car already stands at a place.
   */
  lotSpot: ((x: number, z: number, rx: number, rz: number, taken: (x: number, z: number) => boolean) => { x: number; y: number; z: number; dx: number; dz: number } | null) | null = null;

  /**
   * A car at (x, z) heading `heading` put on the road under it, driving the way it faces to the
   * end of that road (where its trip ends: it parks). Null if no road is there.
   */
  private onNewRoads(x: number, z: number, heading: number, from: { color: number; model: number; truck: boolean; drawn?: Vehicle['drawn'] }): Vehicle | null {
    const t = this.traffic;
    const near = this.roads.nearestEdge(x, z, 40, true);
    if (!near) return null;
    const pair = t.linksOf(near.edge.id);
    if (!pair) return null;
    // Which way along the edge it faces.
    const pts = near.edge.poly.points;
    const k = Math.max(1, Math.min(pts.length - 1, Math.round(near.t * (pts.length - 1))));
    const ex = pts[k].x - pts[k - 1].x;
    const ez = pts[k].z - pts[k - 1].z;
    const fwd = Math.sin(heading) * ex + Math.cos(heading) * ez >= 0;
    let link = fwd ? pair[0] : pair[1];
    if (link < 0) link = fwd ? pair[1] : pair[0];
    if (link < 0) return null;
    const len = t.linkLen[link];
    if (len < 4) return null;
    const along = Math.min(len - 3, (t.linkReverse[link] === 1 ? 1 - near.t : near.t) * len);
    return {
      path: { links: [link], startFrac: along / len, endFrac: 1, freight: from.truck },
      idx: 0,
      s: along,
      lane: 0,
      speed: 2,
      truck: from.truck,
      color: from.color,
      model: from.model,
      prevLane: 0,
      stopWait: 0,
      cleared: -1,
      junctionWait: 0,
      stall: 0,
      edge: near.edge.id,
      frac: along / len,
      reverse: t.linkReverse[link] === 1,
      enter: 0,
      manoeuvre: null,
      drawn: from.drawn,
      arriving: true,
    };
  }

  /**
   * Is a point inside a vehicle (driving, parked at the kerb or in a lot)? Each is taken as a
   * box about its length and width (trucks longer), for the player's car to crash into.
   */
  occupiedAt(x: number, z: number): boolean {
    const inside = (cx: number, cz: number, heading: number, truck: boolean) => {
      const dx = x - cx;
      const dz = z - cz;
      if (dx * dx + dz * dz > 64) return false;
      const f = dx * Math.sin(heading) + dz * Math.cos(heading);
      const r = dx * Math.cos(heading) - dz * Math.sin(heading);
      return Math.abs(f) < (truck ? 4 : 2.3) && Math.abs(r) < 1.0;
    };
    for (const v of this.vehicles) if (v.drawn && inside(v.drawn.x, v.drawn.z, v.drawn.heading, v.truck)) return true;
    for (const c of this.lotCars) if (inside(c.x, c.z, c.heading, c.truck)) return true;
    const lp: LanePoint = { x: 0, y: 0, z: 0, dx: 0, dz: 1 };
    for (const pk of this.parked) {
      const p = this.parkedPose(pk, lp);
      if (p && inside(p.x, p.z, Math.atan2(p.dx, p.dz), false)) return true;
    }
    return false;
  }

  /**
   * No place to park at the end of the trip: a new route on to another street nearby (later, out of
   * the area), from the end of link `l`. At a dead end it turns round. False if it cannot go anywhere.
   */
  private wander(v: Vehicle, l: number): boolean {
    const t = this.traffic;
    v.wander = (v.wander ?? 0) + 1;
    v.arriving = false;
    const cur = t.linkEdge[l];
    const near = [...this.visibleEdges].filter((id) => id !== cur);
    const far: number[] = [];
    if (v.wander > 2) {
      for (const e of this.roads.edges.values()) {
        const m = e.poly.points[Math.floor(e.poly.points.length / 2)];
        if (Math.hypot(m.x - this.cx, m.z - this.cz) > this.radius) far.push(e.id);
      }
    }
    const pool = far.length ? far : near;
    const go = (from: number): number[] | null => {
      for (let k = 0; k < 8 && pool.length; k++) {
        const r = t.route(from, pool[Math.floor(this.rand() * pool.length)]);
        if (r && r.length > 1) return r;
      }
      return null;
    };
    const route = go(l);
    if (route) {
      v.path = { links: route, startFrac: 0, endFrac: 0.25 + this.rand() * 0.5, freight: v.truck };
      v.idx = 0;
      return true;
    }
    // A dead end: turn round onto the other carriageway and drive back.
    const pair = t.linksOf(cur);
    const other = pair ? (pair[0] === l ? pair[1] : pair[0]) : -1;
    if (other < 0) return false;
    const back = go(other) ?? [other];
    const len = t.linkLen[other];
    const sBack = Math.max(0, Math.min(len - 1, len - v.s + 2));
    const a = this.placement(v, { x: 0, y: 0, z: 0, dx: 0, dz: 1 });
    const b = this.lanePoint(other, Math.min(len - 0.5, sBack + 4), 0, { x: 0, y: 0, z: 0, dx: 0, dz: 1 });
    if (!a || !b) return false;
    // Round in a loop to the left: ahead and across, then back down the other side.
    const lx = a.dz;
    const lz = -a.dx;
    const mid = { x: (a.x + b.x) / 2 + a.dx * 4, y: a.y, z: (a.z + b.z) / 2 + a.dz * 4, dx: lx, dz: lz };
    v.path = { links: back, startFrac: 0, endFrac: back.length > 1 ? 0.25 + this.rand() * 0.5 : 1, freight: v.truck };
    v.idx = 0;
    this.startPath(v, [{ ...a }, mid, b], [false, false], 'drive', undefined, undefined, undefined);
    v.manoeuvre!.next = { path: v.path, s: Math.min(len - 0.5, sBack + 4) };
    return true;
  }

  /** Turns into the destination building's drive / garage / car park (false: it has none free). */
  private intoLot(v: Vehicle): boolean {
    if (!this.lotSpot || v.truck) return false;
    const a = this.placement(v, { x: 0, y: 0, z: 0, dx: 0, dz: 1 });
    if (!a) return false;
    const taken = (x: number, z: number) => this.lotCars.some((c) => Math.hypot(c.x - x, c.z - z) < 3);
    const b = this.lotSpot(a.x, a.z, -a.dz, a.dx, taken);
    if (!b) return false;
    const key = `g:${Math.round(b.x)},${Math.round(b.z)}`;
    if (this.bayTaken.has(key)) return false;
    this.bayTaken.add(key);
    this.startPath(v, [{ ...a }, b], [false], 'park', key);
    return true;
  }

  /** Starts a path manoeuvre through the poses (rev: per stretch, backing up). */
  private startPath(v: Vehicle, poses: LanePoint[], rev: boolean[], done: 'park' | 'drive' | 'inside', key?: string, sink?: number, outS?: number): void {
    let len = 0;
    for (let k = 1; k < poses.length; k++) len += Math.hypot(poses[k].x - poses[k - 1].x, poses[k].z - poses[k - 1].z);
    // About walking pace in the lot (slower when backing).
    const speed = rev.some((r) => r) ? 1.8 : 2.6;
    v.manoeuvre = { kind: 'path', t: 0, dur: Math.max(2.5, len / speed), a: poses[0], b: poses[poses.length - 1], poses, rev, done, key, sink, outS };
  }

  /** Car parks near a point on an edge (set by the game). */
  carParksNear: ((x: number, z: number, edgeId: number) => CarParkOffer[]) | null = null;

  /**
   * No kerb space at the end of the trip: a car park further along this road with a free bay
   * (or room inside) takes the car — it drives on to the entrance, then in.
   */
  private toCarPark(v: Vehicle, link: number): boolean {
    if (!this.carParksNear || v.truck || !v.drawn) return false;
    const t = this.traffic;
    const e = this.roads.edges.get(t.linkEdge[link]);
    if (!e) return false;
    const len = t.linkLen[link];
    for (const offer of this.carParksNear(v.drawn.x, v.drawn.z, e.id)) {
      const on = this.roads.closestOnEdge(e, offer.front);
      const sAt = (t.linkReverse[link] === 1 ? 1 - on.t : on.t) * len;
      // Ahead on this road (no U-turns), with room to pull in.
      if (sAt < v.s + 3 || sAt > len - 2) continue;
      // Only on our side of the road (the car turns right into it).
      const lp = this.lanePoint(link, sAt, v.lane, { x: 0, y: 0, z: 0, dx: 0, dz: 1 });
      if (!lp || (offer.front.x - lp.x) * -lp.dz + (offer.front.z - lp.z) * lp.dx <= 0) continue;
      let route: LanePoint[] | null = null;
      let key: string | undefined;
      for (let k = 0; k < offer.bays.length; k++) {
        if (this.bayTaken.has(offer.keys[k])) continue;
        route = offer.bays[k];
        key = offer.keys[k];
        break;
      }
      if (!route && offer.inside) route = offer.inside;
      if (!route) continue;
      if (key) this.bayTaken.add(key);
      v.carPark = { route, key, inside: !key, sink: offer.sink };
      v.path.endFrac = sAt / len;
      return true;
    }
    return false;
  }

  /** Where the highway comes in from beyond the map (set by the game: the entry road's two ends). */
  entries: { x: number; z: number }[] = [];
  /** Newcomers' cars waiting for room at the map edge. */
  private readonly incoming: { edge: number; s: number }[] = [];

  /**
   * People moved into a building: their car comes in along the highway from
   * the map edge, takes the link road into town and drives to the new home
   * (where it parks at the kerb or turns into the drive).
   */
  arrive(target: { edge: number; s: number }): void {
    if (this.incoming.length < 24) this.incoming.push(target);
  }

  private sendIncoming(): void {
    const t = this.traffic;
    if (this.incoming.length === 0 || this.entries.length === 0) return;
    const target = this.incoming[0];
    const e = this.roads.edges.get(target.edge);
    if (!e) {
      this.incoming.shift();
      return;
    }
    // Either map edge, whichever is quicker; the highway link leaving the node there.
    let best: number[] | null = null;
    for (const p of this.entries) {
      let node = -1;
      let nd = 60;
      for (const n of this.roads.nodes.values()) {
        const d = Math.hypot(n.x - p.x, n.z - p.z);
        if (d < nd) (nd = d), (node = n.id);
      }
      if (node < 0) continue;
      for (let l = 0; l < t.linkEdge.length; l++) {
        if (t.linkFromNode(l) !== node) continue;
        const r = t.route(l, target.edge);
        if (r && (!best || r.length < best.length)) best = r;
      }
    }
    if (!best) {
      this.incoming.shift();
      return;
    }
    const first = best[0];
    if (this.blocked(first, 0, 0, CAR_GAP * 2)) return;
    this.incoming.shift();
    const lastLink = best[best.length - 1];
    const len = t.linkLen[lastLink];
    const sAlong = t.linkReverse[lastLink] === 1 ? e.length - target.s : target.s;
    const endFrac = len > 0 ? Math.max(0.05, Math.min(0.95, sAlong / len)) : 0.5;
    const edgeId = t.linkEdge[first];
    this.vehicles.push({
      path: { links: best, startFrac: 0, endFrac, freight: false },
      idx: 0,
      s: 0,
      lane: 0,
      speed: t.linkSpeed(first),
      truck: false,
      color: CAR_COLORS[Math.floor(this.rand() * CAR_COLORS.length)],
      model: pickWeighted(CAR_MIX, this.rand()),
      prevLane: 0,
      stopWait: 0,
      cleared: -1,
      junctionWait: 0,
      stall: 0,
      edge: edgeId,
      frac: 0,
      reverse: t.linkReverse[first] === 1,
      enter: 0,
      manoeuvre: null,
      arriving: true,
    });
  }

  /** Which indicator a turn from link a into link b takes: 1 left, −1 right, 0 straight on. */
  private turnSide(a: number, b: number): number {
    const t = this.traffic;
    const p0 = this.roads.nodes.get(t.linkFromNode(a));
    const p1 = this.roads.nodes.get(t.linkToNode(a));
    const p2 = this.roads.nodes.get(t.linkToNode(b));
    if (!p0 || !p1 || !p2) return 0;
    const ax = p1.x - p0.x;
    const az = p1.z - p0.z;
    const bx = p2.x - p1.x;
    const bz = p2.z - p1.z;
    const cross = (ax * bz - az * bx) / ((Math.hypot(ax, az) * Math.hypot(bx, bz)) || 1);
    // Right of travel is (−dz, dx): a positive cross turns right (lamps on the car's −x side).
    if (cross > 0.3) return -1;
    if (cross < -0.3) return 1;
    return 0;
  }

  private blocked(link: number, lane: number, s: number, gap: number): boolean {
    for (const v of this.vehicles) {
      if (v.path.links[v.idx] === link && v.lane === lane && Math.abs(v.s - s) < gap) return true;
    }
    return false;
  }

  /** Junction → incoming edge of the vehicle crossing it right now (rebuilt every step). */
  private readonly inJunction = new Map<number, number>();

  /** Marks junctions that vehicles are inside: past their stop line, or still in the mouth of the next road. */
  private markJunctions(): void {
    const t = this.traffic;
    this.inJunction.clear();
    for (const v of this.vehicles) {
      const l = v.path.links[v.idx];
      if (v.idx < v.path.links.length - 1) {
        const node = t.linkToNode(l);
        const edge = t.linkEdge[l];
        if (v.s > t.linkLen[l] - this.roadRenderer.setbackAt(node, edge) - 1.1) this.inJunction.set(node, edge);
      }
      if (v.idx > 0) {
        const node = t.linkFromNode(l);
        if (v.s < this.roadRenderer.setbackAt(node, t.linkEdge[l]) + 1) this.inJunction.set(node, t.linkEdge[v.path.links[v.idx - 1]]);
      }
    }
  }

  /** Lanes per travel direction on an edge (a one-way road uses all of them). */
  private lanesPerDir(edgeId: number): number {
    const e = this.roads.edges.get(edgeId);
    if (!e) return 1;
    const type = getRoadType(e.typeId);
    return this.roads.direction(e) !== 0 ? type.lanes : Math.max(1, type.lanes / 2);
  }

  /**
   * Does a vehicle on `link` (at `s`) have to hold at the stop line ahead?
   * Red / amber signals, stop signs (halt, then go) and pedestrians on the
   * crosswalks it is about to cross.
   */
  private holdLine(v: Vehicle, dt: number): number {
    const t = this.traffic;
    if (v.idx >= v.path.links.length - 1) return Infinity;
    const l = v.path.links[v.idx];
    const node = t.linkToNode(l);
    if (v.cleared === node) return Infinity;
    const edge = t.linkEdge[l];
    // A short road shared by two close junctions is inside one junction: nobody stops in the middle of it.
    if (this.roadRenderer.isSwallowed(edge)) return Infinity;
    const next = v.path.links[v.idx + 1];
    const nextEdge = t.linkEdge[next];
    const stopLine = t.linkLen[l] - this.roadRenderer.setbackAt(node, edge) - 1.5;
    if (v.s > stopLine + 0.4) return Infinity; // already in the junction
    const st = this.signals.state(node, edge);
    let hold = false;
    if (st === 'red') hold = true;
    else if (st === 'amber') hold = stopLine - v.s > 8;
    else if (st === 'stop') {
      if (stopLine - v.s < 0.6 && v.speed < 0.4) {
        v.stopWait += dt;
        if (v.stopWait > 1.5) v.cleared = node;
        else hold = true;
      } else hold = true;
    }
    if (!hold && (this.crosswalkBusy(node, edge) || this.crosswalkBusy(node, nextEdge))) hold = true;
    // Junctions without lights: one stream at a time — wait while a vehicle from another road is crossing.
    // (Lights already separate the streams. A long wait lets it go anyway, so a stalled crossing can never lock it.)
    if (!hold && st !== 'green' && st !== 'amber' && v.s > stopLine - 6) {
      const crossing = this.inJunction.get(node);
      // Through a short shared road into the next junction: wait here (not in the middle) while that one is taken by another road.
      const beyond = this.roadRenderer.isSwallowed(nextEdge) ? this.inJunction.get(t.linkToNode(next)) : undefined;
      const busy = (crossing !== undefined && crossing !== edge) || (beyond !== undefined && beyond !== nextEdge);
      if (busy && v.junctionWait < 6) {
        v.junctionWait += dt;
        hold = true;
      }
    }
    if (!hold) v.junctionWait = 0;
    return hold ? stopLine : Infinity;
  }

  private move(dt: number): void {
    if (dt <= 0) return;
    const t = this.traffic;
    // Leaders per link+lane: sort by position so followers keep their gap.
    const byLane = new Map<number, Vehicle[]>();
    for (const v of this.vehicles) {
      const key = v.path.links[v.idx] * 8 + v.lane;
      let list = byLane.get(key);
      if (!list) byLane.set(key, (list = []));
      list.push(v);
    }
    for (const list of byLane.values()) list.sort((a, b) => b.s - a.s);
    this.markJunctions();

    const remove = new Set<Vehicle>();
    for (const list of byLane.values()) {
      for (let i = 0; i < list.length; i++) {
        const v = list[i];
        const link = v.path.links[v.idx];
        if (v.manoeuvre) {
          const m = v.manoeuvre;
          m.t += dt / m.dur;
          v.speed = 0;
          if (m.t >= 1) {
            if (m.kind === 'in' && m.space) {
              // In the space: it stands there now.
              this.parked.push(m.space);
              remove.add(v);
            } else if (m.kind === 'path' && m.done === 'park') {
              // In its bay / garage: it stands there (and backs out the same way later).
              const P = m.poses!;
              const end = P[P.length - 1];
              this.lotPark(end.x, end.y, end.z, Math.atan2(end.dx, end.dz), v.color, v.model, v.truck, P.slice(1), m.key);
              remove.add(v);
            } else if (m.kind === 'path' && m.done === 'inside') {
              // Inside the multi-storey / underground car park.
              remove.add(v);
            } else {
              v.s = m.outS ?? v.s;
              if (m.next) {
                v.path = m.next.path;
                v.idx = 0;
                v.s = m.next.s;
                const l0 = v.path.links[0];
                v.edge = t.linkEdge[l0];
                v.reverse = t.linkReverse[l0] === 1;
                v.lane = 0;
                v.prevLane = 0;
              }
              v.manoeuvre = null;
            }
          }
          continue;
        }
        if (v.enter > 0) {
          // Turning into the driveway / lot: once inside, it is parked there.
          v.enter += dt / ENTER_TIME;
          v.speed = 0;
          if (v.enter >= 1) {
            // In the lot: it stays parked there.
            if (v.drawn) this.lotPark(v.drawn.x, v.drawn.y, v.drawn.z, v.drawn.heading, v.color, v.model, v.truck);
            remove.add(v);
          }
          continue;
        }
        let limit = this.holdLine(v, dt);
        const held = Number.isFinite(limit);
        let led = i > 0;
        if (i > 0) {
          const lead = list[i - 1];
          limit = Math.min(limit, lead.s - (lead.truck || v.truck ? TRUCK_GAP : CAR_GAP));
        } else if (v.idx < v.path.links.length - 1) {
          // First in its lane: keep the gap to the last vehicle on the road it turns into.
          const next = v.path.links[v.idx + 1];
          const nextLane = Math.min(v.lane, this.lanesPerDir(t.linkEdge[next]) - 1);
          const ahead = byLane.get(next * 8 + nextLane);
          const tail = ahead?.[ahead.length - 1];
          if (tail) {
            limit = Math.min(limit, t.linkLen[link] + tail.s - (tail.truck || v.truck ? TRUCK_GAP : CAR_GAP));
            led = true;
          }
        }
        // The player's car on the road ahead: it stops behind it.
        const ob = this.obstacle;
        if (ob && v.drawn) {
          const dx = ob.x - v.drawn.x;
          const dz = ob.z - v.drawn.z;
          const f = dx * Math.sin(v.drawn.heading) + dz * Math.cos(v.drawn.heading);
          const r = dx * Math.cos(v.drawn.heading) - dz * Math.sin(v.drawn.heading);
          if (f > 0 && f < 16 && Math.abs(r) < 2.2) {
            limit = Math.min(limit, v.s + f - 5);
            led = true;
          }
        }
        // Brake smoothly towards the limit (≈3 m/s²), accelerate gently towards the link speed.
        let want = t.linkSpeed(link);
        if (Number.isFinite(limit)) want = Math.min(want, Math.sqrt(Math.max(0, 2 * 3 * (limit - v.s))));
        v.speed += (want - v.speed) * Math.min(1, dt * (want < v.speed ? 4 : 1.2));
        if (v.speed < 0.05 && want < 0.05) v.speed = 0;
        v.stall = v.speed < 0.3 ? v.stall + dt : 0;
        // Standing still with nothing ahead to wait for (no signal, no car): never left blocking the
        // road — it carries on out of town.
        v.idle = v.speed < 0.2 && !held && !led ? (v.idle ?? 0) + dt : 0;
        if (v.idle > 8) {
          v.idle = 0;
          this.leave(v, link);
        }
        if (v.stall > STALL_LIMIT) {
          // Pulls over at the kerb (or leaves the queue into a side lot if the kerb is full).
          const e = this.roads.edges.get(t.linkEdge[link]);
          const fromA = e ? (t.linkReverse[link] === 1 ? e.length - v.s : v.s) : 0;
          // Into a free kerb space if there is one; otherwise it waits its turn in the queue.
          if (!this.parkAt(v, t.linkEdge[link], fromA, false)) v.stall = 0;
          continue;
        }
        v.s = Math.max(v.s, Math.min(v.s + v.speed * dt, limit));
        // Indicate a turn from 35 m before the junction until a little way into the new road.
        {
          const lnk = v.path.links[v.idx];
          const remain = t.linkLen[lnk] - v.s;
          if (v.idx < v.path.links.length - 1 && remain < 35) v.blink = this.turnSide(lnk, v.path.links[v.idx + 1]);
          else if (v.idx === v.path.links.length - 1 && remain < 25 && v.path.endFrac < 0.999) v.blink = -1; // pulling in to the right
          else if (v.s > 8) v.blink = 0;
        }
        // Advance through links (the route chooses the turn at each junction).
        for (;;) {
          const l = v.path.links[v.idx];
          const len = t.linkLen[l];
          const last = v.idx === v.path.links.length - 1;
          const end = last ? v.path.endFrac * len : len;
          if (v.s < end) break;
          if (last) {
            // Trip over: park at the kerb if the street has a space for it, else turn into the lot / garage.
            const e = this.roads.edges.get(t.linkEdge[l]);
            const fromA = e ? (t.linkReverse[l] === 1 ? e.length - end : end) : 0;
            v.s = end;
            if (v.leaving) {
              // Out at the map edge: gone from the town.
              remove.add(v);
              break;
            }
            if (v.carPark) {
              // At the car park's entrance: turn in and drive to the bay (or inside).
              const a = this.placement(v, { x: 0, y: 0, z: 0, dx: 0, dz: 1 });
              const cp = v.carPark;
              v.carPark = undefined;
              if (a) {
                this.startPath(v, [{ ...a }, ...cp.route], cp.route.map(() => false), cp.inside ? 'inside' : 'park', cp.key, cp.sink);
                break;
              }
              if (cp.key) this.bayTaken.delete(cp.key);
            }
            // Home: into its garage; else a kerb space in a parking lane; else a car park further along;
            // only then (by the road's end) into the lot front.
            if (!this.intoLot(v) && !this.parkAt(v, t.linkEdge[l], fromA, false) && !this.toCarPark(v, l)) {
              // Nowhere to park here: it drives on to look for a space elsewhere (and after a few
              // tries leaves the area). Never parked on the grass, a pavement or in a junction.
              if (this.wander(v, l)) {
                if (v.manoeuvre) break;
                continue;
              }
              // Nowhere at all to go round to: it leaves town (never left standing in the road).
              if (this.leave(v, l)) continue;
              v.speed = 0;
              v.blink = 2;
            }
            break;
          }
          v.s -= len;
          v.idx++;
          v.prevLane = v.lane;
          v.stopWait = 0;
          const lanes = this.lanesPerDir(t.linkEdge[v.path.links[v.idx]]);
          if (v.lane >= lanes) v.lane = lanes - 1;
        }
        const cur = v.path.links[v.idx];
        v.edge = t.linkEdge[cur];
        v.reverse = t.linkReverse[cur] === 1;
        v.frac = t.linkLen[cur] > 0 ? Math.min(1, v.s / t.linkLen[cur]) : 0;
        // Left the area around the camera.
        if (!v.arriving && !remove.has(v) && v.enter === 0 && !v.manoeuvre && !this.visibleEdges.has(t.linkEdge[v.path.links[v.idx]])) remove.add(v);
      }
    }
    if (remove.size > 0) {
      let w = 0;
      for (const v of this.vehicles) if (!remove.has(v)) this.vehicles[w++] = v;
      this.vehicles.length = w;
    }
  }

  private readonly arc = new Float64Array(13);
  private readonly arcPt = { x: 0, z: 0 };

  /** Lane centre and travel direction at `s` metres along a link. */
  private lanePoint(l: number, s: number, lane: number, out: LanePoint): LanePoint | null {
    const t = this.traffic;
    const edgeId = t.linkEdge[l];
    const prof = this.roadRenderer.edgeProfile(edgeId);
    const e = this.roads.edges.get(edgeId);
    if (!prof || !e) return null;
    const type = getRoadType(e.typeId);
    const len = t.linkLen[l];
    const rev = t.linkReverse[l] === 1;
    const f = Math.max(0, Math.min(1, s / len));
    sampleProfile(prof, (rev ? 1 - f : f) * prof.length, this.pt);
    const dx = rev ? -this.pt.tx : this.pt.tx;
    const dz = rev ? -this.pt.tz : this.pt.tz;
    // Drive on the right.
    const oneWay = this.roads.direction(e) !== 0;
    const lanes = type.lanes;
    const laneW = Math.max(2.6, (type.width - 2 * type.sidewalk - type.median - 2 * (type.parking ?? 0)) / lanes);
    const offset = oneWay ? (lane + 0.5 - lanes / 2) * laneW : type.median / 2 + (lane + 0.5) * laneW;
    out.x = this.pt.x - dz * offset;
    out.y = this.pt.y;
    out.z = this.pt.z + dx * offset;
    out.dx = dx;
    out.dz = dz;
    return out;
  }

  /**
   * Where a vehicle is drawn: on its lane, or — inside a junction — on a
   * smooth curve from the lane it arrives in to the lane it leaves by.
   */
  private placement(v: Vehicle, out: LanePoint): LanePoint | null {
    const t = this.traffic;
    const links = v.path.links;
    const l = links[v.idx];
    const len = t.linkLen[l];
    let from: { l: number; s: number; lane: number } | null = null;
    let to: { l: number; s: number; lane: number } | null = null;
    let u = 0;
    if (v.idx < links.length - 1) {
      const node = t.linkToNode(l);
      const inLen = this.roadRenderer.setbackAt(node, t.linkEdge[l]);
      if (inLen > 0.5 && v.s > len - inLen) {
        const next = links[v.idx + 1];
        const outLen = this.roadRenderer.setbackAt(node, t.linkEdge[next]);
        from = { l, s: len - inLen, lane: v.lane };
        to = { l: next, s: outLen, lane: Math.min(v.lane, this.lanesPerDir(t.linkEdge[next]) - 1) };
        u = (v.s - (len - inLen)) / (inLen + outLen);
      }
    }
    if (!from && v.idx > 0) {
      const node = t.linkFromNode(l);
      const outLen = this.roadRenderer.setbackAt(node, t.linkEdge[l]);
      if (outLen > 0.5 && v.s < outLen) {
        const prev = links[v.idx - 1];
        const inLen = this.roadRenderer.setbackAt(node, t.linkEdge[prev]);
        from = { l: prev, s: t.linkLen[prev] - inLen, lane: v.prevLane };
        to = { l, s: outLen, lane: v.lane };
        u = (inLen + v.s) / (inLen + outLen);
      }
    }
    if (!from || !to) return this.lanePoint(l, v.s, v.lane, out);
    const a = this.lanePoint(from.l, from.s, from.lane, this.p0);
    const b = this.lanePoint(to.l, to.s, to.lane, this.p2);
    if (!a || !b) return this.lanePoint(l, v.s, v.lane, out);
    // A cubic curve leaving along the arriving lane and arriving along the leaving one: it stays
    // in the junction even on sharp turns (a road branching off at a narrow angle), where the
    // lane lines meet far behind the junction and a single control point would cut across the island.
    const gap = Math.hypot(b.x - a.x, b.z - a.z);
    const L = gap * 0.45;
    const c1x = a.x + a.dx * L;
    const c1z = a.z + a.dz * L;
    const c2x = b.x - b.dx * L;
    const c2z = b.z - b.dz * L;
    const at = (w: number, o: { x: number; z: number }) => {
      const i = 1 - w;
      o.x = i * i * i * a.x + 3 * i * i * w * c1x + 3 * i * w * w * c2x + w * w * w * b.x;
      o.z = i * i * i * a.z + 3 * i * i * w * c1z + 3 * i * w * w * c2z + w * w * w * b.z;
      return o;
    };
    // Even speed along the curve: u is the share of the distance travelled, mapped to the curve parameter by arc length.
    const N = 12;
    const lens = this.arc;
    const q = this.arcPt;
    at(0, q);
    let px = q.x;
    let pz = q.z;
    lens[0] = 0;
    for (let k = 1; k <= N; k++) {
      at(k / N, q);
      lens[k] = lens[k - 1] + Math.hypot(q.x - px, q.z - pz);
      px = q.x;
      pz = q.z;
    }
    const goal = Math.max(0, Math.min(1, u)) * lens[N];
    let k = 1;
    while (k < N && lens[k] < goal) k++;
    const seg = lens[k] - lens[k - 1];
    const w = Math.max(0, Math.min(1, (k - 1 + (seg > 1e-6 ? (goal - lens[k - 1]) / seg : 0)) / N));
    at(w, out);
    out.y = a.y + (b.y - a.y) * w;
    const iw = 1 - w;
    const tx = 3 * iw * iw * (c1x - a.x) + 6 * iw * w * (c2x - c1x) + 3 * w * w * (b.x - c2x);
    const tz = 3 * iw * iw * (c1z - a.z) + 6 * iw * w * (c2z - c1z) + 3 * w * w * (b.z - c2z);
    const tl = Math.hypot(tx, tz) || 1;
    out.dx = tx / tl;
    out.dz = tz / tl;
    return out;
  }

  /** Vehicles near a junction on one of its roads (approaching it, or just leaving into that road). */
  approaching(nodeId: number, edgeId: number, within: number): boolean {
    const t = this.traffic;
    for (const v of this.vehicles) {
      const l = v.path.links[v.idx];
      if (t.linkEdge[l] !== edgeId) continue;
      if (t.linkToNode(l) === nodeId && t.linkLen[l] - v.s < within && v.speed > 0.5) return true;
      if (t.linkFromNode(l) === nodeId && v.s < 5) return true;
    }
    return false;
  }

  /** Puts one vehicle body (and its wheels) in the instance buffers. */
  private put(truck: boolean, model: number, counts: number[], color: number, blink: number, spin: number, steer: number): void {
    const list = truck ? this.trucks : this.cars;
    const im = list[model];
    const i = counts[model];
    if (!im || i >= im.instanceMatrix.count) return;
    im.setMatrixAt(i, this.m);
    this.color.setHex(color);
    im.setColorAt(i, this.color);
    (im.geometry.getAttribute('iBlink') as InstancedBufferAttribute).setX(i, blink);
    counts[model] = i + 1;
    const set: Wheel[] = (truck ? TRUCK_WHEELS : CAR_WHEELS)[model] ?? [];
    const wcap = this.wheels.instanceMatrix.count;
    for (const wh of set) {
      for (const side of [-1, 1]) {
        if (this.nWheel >= wcap) return;
        this.wp.set(side * wh.x, wh.r, wh.z);
        // Front wheels steer; all roll.
        this.wq.setFromAxisAngle(this.up, wh.z > 0 ? steer : 0);
        this.wq2.setFromAxisAngle(this.xAxis, spin);
        this.wq.multiply(this.wq2);
        this.ws.set(wh.w, wh.r, wh.r);
        this.wm.compose(this.wp, this.wq, this.ws).premultiply(this.m);
        this.wheels.setMatrixAt(this.nWheel, this.wm);
        this.wheels.setColorAt(this.nWheel, WHITE_COLOR);
        this.nWheel++;
      }
    }
  }

  private draw(): void {
    const nCar = this.cars.map(() => 0);
    const nTruck = this.trucks.map(() => 0);
    this.nWheel = 0;
    const dt = this.drawDt;
    for (const v of this.vehicles) {
      const p = v.manoeuvre ? this.manoeuvrePose(v.manoeuvre, this.lp) : this.placement(v, this.lp);
      if (!p) continue;
      let ang = Math.atan2(p.dx, p.dz);
      if (v.enter > 0) {
        // Turn right off the lane, across the pavement and into the lot.
        const w = Math.min(1, v.enter);
        const turn = w * (Math.PI / 2);
        const reach = 2 + 5 * w * w;
        // Right of the direction of travel is (−dz, dx).
        p.x += -p.dz * reach + p.dx * 2 * w;
        p.z += p.dx * reach + p.dz * 2 * w;
        ang -= turn;
      }
      // Rolling: by the distance actually moved; steering: by how fast it turns for its speed.
      let moved = 0;
      let yawRate = 0;
      if (v.drawn) {
        moved = Math.hypot(p.x - v.drawn.x, p.z - v.drawn.z);
        let da = ang - v.drawn.heading;
        while (da > Math.PI) da -= Math.PI * 2;
        while (da < -Math.PI) da += Math.PI * 2;
        yawRate = da / dt;
        if (moved > 6) moved = 0; // a jump (network rebuilt), not driving
      }
      const r = (v.truck ? TRUCK_WHEELS : CAR_WHEELS)[v.model]?.[0]?.r ?? 0.33;
      v.spin = ((v.spin ?? 0) + moved / r) % (Math.PI * 2);
      const speed = Math.max(1.5, moved / dt);
      const want = Math.max(-0.55, Math.min(0.55, Math.atan((2.7 * yawRate) / speed)));
      v.steer = (v.steer ?? 0) + (want - (v.steer ?? 0)) * Math.min(1, dt * 8);
      this.scale.setScalar(1);
      this.pos.set(p.x, p.y, p.z);
      if (v.drawn) (v.drawn.x = p.x), (v.drawn.y = p.y), (v.drawn.z = p.z), (v.drawn.heading = ang);
      else v.drawn = { x: p.x, y: p.y, z: p.z, heading: ang };
      this.q.setFromAxisAngle(this.up, ang);
      this.m.compose(this.pos, this.q, this.scale);
      // Hazards while parking or pulling into a lot; the turn indicator otherwise.
      const blink = v.manoeuvre?.kind === 'in' || v.enter > 0 ? 2 : (v.blink ?? 0);
      this.put(v.truck, v.model, v.truck ? nTruck : nCar, v.color, blink, v.spin, v.steer);
    }
    this.scale.setScalar(1);
    for (const pk of this.parked) {
      const p = this.parkedPose(pk, this.lp);
      if (!p) continue;
      this.pos.set(p.x, p.y, p.z);
      this.q.setFromAxisAngle(this.up, Math.atan2(p.dx, p.dz));
      this.m.compose(this.pos, this.q, this.scale);
      this.put(false, pk.model, nCar, pk.color, 0, 0, 0);
    }
    // Cars parked in lots and drives, near the camera.
    for (const c of this.lotCars) {
      if (Math.abs(c.x - this.cx) > this.radius || Math.abs(c.z - this.cz) > this.radius) continue;
      this.pos.set(c.x, c.y, c.z);
      this.q.setFromAxisAngle(this.up, c.heading);
      this.m.compose(this.pos, this.q, this.scale);
      this.put(c.truck, c.model, c.truck ? nTruck : nCar, c.color, 0, 0, 0);
    }
    this.cars.forEach((im, k) => (im.count = nCar[k]));
    this.trucks.forEach((im, k) => (im.count = nTruck[k]));
    for (const im of [...this.cars, ...this.trucks]) {
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      (im.geometry.getAttribute('iBlink') as InstancedBufferAttribute).needsUpdate = true;
    }
    this.wheels.count = this.nWheel;
    this.wheels.instanceMatrix.needsUpdate = true;
    if (this.wheels.instanceColor) this.wheels.instanceColor.needsUpdate = true;
  }

  dispose(): void {
    for (const im of [...this.cars, ...this.trucks, this.wheels]) im.geometry.dispose();
    this.material.dispose();
  }
}
