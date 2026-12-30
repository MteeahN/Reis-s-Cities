import { yardInfo } from '../simulation/Courtyards';
import { bezierTangent } from '../entities/road/curve';
import { DriveController } from '../camera/DriveController';
import { mayorCar, vehicleMaterial } from '../rendering/VehicleModels';
import { Mesh } from 'three';
import type { PhotoSettings } from './events';
import { StoryRun } from '../systems/Story';
import { careerStyles, careerTitle, styleOpensAt, type StoryDef } from '../data/stories';
import type { GoalMetric } from '../data/challenges';
import { ChallengeRun } from '../systems/Challenge';
import type { ChallengeDef } from '../data/challenges';
import { EYE_HEIGHT, WalkController } from '../camera/WalkController';
import { sampleProfile, type SurfacePoint } from '../rendering/roads/RoadRenderer';
import { getLook } from '../rendering/Looks';
import { inkScaleUniform, sketchUniform } from '../rendering/ink';
import { ARCH_STYLE_DEFS } from '../data/styles';
import {
  ACESFilmicToneMapping,
  Group,
  PCFShadowMap,
  Raycaster,
  SRGBColorSpace,
  Scene,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import { CameraController } from '../camera/CameraController';
import { BUILDING_CATEGORY_LABEL, getBuilding, HEIGHT_LABEL, WEALTH_LABEL, type ServiceKind } from '../data/buildings';
import { SAVE_FORMAT, SAVE_VERSION, newId, restoreCity, serializeCity, type CitySaveData } from '../save/CitySave';
import { Achievements, cityLevel, rewardOf, xpOf, type AchievementContext } from '../systems/Achievements';
import { StatsHistory, type StatsSample } from '../systems/StatsHistory';
import type { PopulationStats } from '../simulation/CitySimulation';
import type { Demand } from '../simulation/Demand';
import { CitizenFeed } from '../systems/CitizenFeed';
import { cityAdvice } from '../systems/Advisors';
import { getRoadType, isRoadTypeUnlocked, type RoadSurface } from '../data/roads';
import type { BridgeStyle } from '../data/bridges';
import { BuildingRenderer } from '../rendering/BuildingRenderer';
import { CAR_PARKS, type Waypoint } from '../data/carParks';
import { RoadRenderer } from '../rendering/roads/RoadRenderer';
import { BridgeRenderer } from '../rendering/bridges/BridgeRenderer';
import { City } from '../systems/City';
import { ZoneOverlay } from '../rendering/ZoneOverlay';
import { DECREES, FUNDED } from '../systems/Decrees';
import { carShare, homeCars } from '../simulation/Parking';
import { residentQuote } from '../systems/ResidentVoice';
import { parseShaped, type BuildingShape } from '../data/shapes';
import { PROCEDURAL_VARIANTS } from '../entities/building/ProceduralBuildings';
import { DecorRenderer } from '../rendering/DecorRenderer';
import { FieldRenderer } from '../rendering/FieldRenderer';
import { MetroRenderer } from '../rendering/MetroRenderer';
import { AirportRenderer } from '../rendering/AirportRenderer';
import { Metro, METRO_FARE, METRO_STATION_ID } from '../simulation/Metro';
import { TransitRenderer } from '../rendering/TransitRenderer';
import { NEED_TEXT, type Petition } from '../systems/Petitions';
import { EXPORTS, surplus, type ExportKind } from '../systems/Exports';
import { BUS_DAILY_CAPACITY, BUS_DAILY_UPKEEP, DEPOT_ID, FARE, LINE_COLORS } from '../simulation/Transit';
import { PowerLineRenderer } from '../rendering/PowerLineRenderer';
import { PipeRenderer } from '../rendering/PipeRenderer';
import { PedestrianRenderer } from '../rendering/PedestrianRenderer';
import { TrafficControlRenderer } from '../rendering/TrafficControlRenderer';
import { TrafficSignals } from '../simulation/traffic/Signals';
import { ProblemIcons } from '../rendering/ProblemIcons';
import { InfoLayerView } from '../rendering/InfoLayerView';
import { TrafficOverlay } from '../rendering/TrafficOverlay';
import { VehicleRenderer, type CarParkOffer } from '../rendering/VehicleRenderer';
import type { InfoLayerId } from '../rendering/InfoLayers';
import { SERVICE_KINDS } from '../simulation/Services';
import { CitySimulation } from '../simulation/CitySimulation';
import type { ZoneToolState, DemolishFilter, TrafficToolMode, PetitionView } from './events';
import { buildingCapacity } from '../data/buildings';
import { undoLabel } from '../systems/UndoHistory';
import { LOCALE, tr } from '../../i18n';

const nameOfBuilding = (defId: string) => getBuilding(defId).name;
import { ZoneType } from '../data/zones';
import { residentsOf } from '../simulation/Population';
import type { TaxKind } from '../data/economy';
import { Lighting } from '../rendering/Lighting';
import { QualityManager, SHADOW_MAP_SIZE, type QualityLevel, type QualitySetting } from '../rendering/QualityManager';
import { DayNightCycle } from '../rendering/DayNight';
import { StreetFurniture } from '../rendering/StreetFurniture';
import { GroundCover } from '../rendering/GroundCover';
import { Avatar } from '../rendering/Avatar';
import { PostProcessing } from '../rendering/PostProcessing';
import { Thumbnails } from '../rendering/Thumbnails';
import type { ArchStyle } from '../data/styles';
import { timeUniform } from '../rendering/nightUniform';
import { windowLitShare } from '../rendering/windowLights';
import { AudioEngine } from '../audio/AudioEngine';
import { DEFAULT_SETTINGS, nextGraphics, presetValues, type AudioSettings, type GameplaySettings, type GraphicsSettings, type Settings } from './settings';
import type { PlacedBuilding } from '../entities/building/BuildingRegistry';
import { SkyEnvironment } from '../rendering/SkyEnvironment';
import { SimScheduler } from '../simulation/SimScheduler';
import { ToolManager } from '../tools/ToolManager';
import { requestWorld } from '../world/generation/WorldGenClient';
import { pickGround } from '../world/TerrainPicker';
import { World } from '../world/World';
import { APP_VERSION, CAMERA, CELL_SIZE, GRID_CELLS, START_MINUTE_OFFSET, WATER_LEVEL, WORLD_SIZE, type GameSpeed } from './config';
import { EventBus } from './EventBus';
import type { BuildingInfo, DecorToolState, FieldToolState, GameEvents, PaintToolState, RoadInfo, RoadMode, TerrainToolState, ToolId } from './events';
import { Input, type PointerInfo } from './Input';
import type { CoverKind, MapKind } from '../data/maps';

export interface GameOptions {
  seed: number;
  cityName: string;
  onProgress?: (fraction: number, label: string) => void;
  /** Saved graphics/audio settings. */
  settings?: Settings;
  /** A saved city to load (its seed and name replace the ones above). */
  save?: CitySaveData;
  /** New city in sandbox mode (ignored when loading a save: the save decides). */
  sandbox?: boolean;
  /** Ready-made map and starting ground cover of a new city (a save keeps its own). */
  map?: MapKind;
  cover?: CoverKind;
  /** Play the new city as this challenge (its map, seed and rules). */
  challenge?: ChallengeDef;
  /** Play the new city as this story. */
  story?: { def: StoryDef; hard: boolean };
  /** Career mode with this main style. */
  career?: { mainStyle: ArchStyle };
}

/**
 * Root of the game engine. Owns the renderer, scene, camera, world, input,
 * tools and simulation scheduler. Has no React dependency — the UI talks to
 * it through public methods and listens to `events`.
 */
export class Game {
  readonly events = new EventBus<GameEvents>();
  readonly cityName: string;
  readonly seed: number;
  /** Kent Sesi — the citizens' feed. */
  private feed!: CitizenFeed;
  private feedPrimed = false;
  /** Stable id of this city across saves. */
  readonly cityId: string;
  private readonly achievements = new Achievements();
  private readonly history = new StatsHistory();

  private renderer!: WebGLRenderer;
  private scene!: Scene;
  private cameraCtl!: CameraController;
  private lighting!: Lighting;
  private sky!: SkyEnvironment;
  private input!: Input;
  private tools!: ToolManager;
  private world!: World;
  private city!: City;
  private citySim!: CitySimulation;
  private powerLineRenderer!: PowerLineRenderer;
  private pipeRenderer!: PipeRenderer;
  private pedestrians!: PedestrianRenderer;
  private signals!: TrafficSignals;
  private trafficControls!: TrafficControlRenderer;
  private problemIcons!: ProblemIcons;
  private infoView!: InfoLayerView;
  private trafficOverlay!: TrafficOverlay;
  private vehicles!: VehicleRenderer;
  private userLayer: InfoLayerId | null = null;
  private toolLayer: InfoLayerId | null = null;
  private zoneOverlay!: ZoneOverlay;
  /** Ground paint and decorations. */
  decor!: DecorRenderer;
  fields!: FieldRenderer;
  metroRenderer!: MetroRenderer;
  planes!: AirportRenderer;
  private transitRenderer!: TransitRenderer;
  private transitSeen = -1;
  /** First-person walking (null: the city camera). */
  private walk: WalkController | null = null;
  private walkReturn: { x: number; z: number; yaw: number; pitch: number; distance: number } | null = null;
  /** Driving a car on the streets (from walking). */
  private drive: DriveController | null = null;
  private avatar: Group | null = null;
  private avatarModel: Avatar | null = null;
  private car: Mesh | null = null;
  private streetEmit = 0;
  /** Photo mode settings (null: off). */
  private photo: PhotoSettings | null = null;
  private photoShot = false;
  private readonly walkPt: SurfacePoint = { x: 0, y: 0, z: 0, tx: 1, tz: 0 };
  private petitionsSeen = -1;
  private selectionRefresh = 1;
  private roadRenderer!: RoadRenderer;
  private bridges!: BridgeRenderer;
  private buildingRenderer!: BuildingRenderer;
  private quality!: QualityManager;
  private dayNight!: DayNightCycle;
  private furniture!: StreetFurniture;
  private groundCover!: GroundCover;
  private post!: PostProcessing;
  readonly audio: AudioEngine;
  private settings: Settings;
  private ambienceTimer = 0;
  private litHour = -1;
  private readonly unlockAudio = () => this.audio.unlock();
  private readonly sim = new SimScheduler();
  private readonly overlay = new Group();
  private readonly raycaster = new Raycaster();
  private readonly ndc = new Vector2();
  private readonly pickResult = new Vector3();
  private resizeObs?: ResizeObserver;

  private raf = 0;
  private lastFrame = 0;
  private disposed = false;
  private started = false;

  private speedBeforePause: GameSpeed = 1;
  private gridUser = false;
  private gridOpacity = 0;

  // perf / UI throttling
  private perfFrames = 0;
  private perfTime = 0;
  private perfFrameMsSum = 0;
  private cameraEmitTime = 0;
  private lastMinuteEmitted = -1;
  private lastCamX = NaN;
  private lastCamZ = NaN;
  private lastCamYaw = NaN;
  private lastCamDist = NaN;
  private lastPointer: PointerInfo | null = null;
  private repickTimer = 0;

  constructor(
    private readonly container: HTMLElement,
    private readonly options: GameOptions,
  ) {
    this.cityName = options.save?.name ?? options.cityName;
    this.seed = options.save?.seed ?? options.seed;
    this.feed = new CitizenFeed(this.seed ^ 0x5eed);
    this.cityId = options.save?.cityId ?? newId();
    const s = options.settings ?? DEFAULT_SETTINGS;
    this.settings = { graphics: { ...s.graphics }, audio: { ...s.audio }, gameplay: { ...s.gameplay } };
    this.audio = new AudioEngine(this.settings.audio);
  }

  async init(): Promise<void> {
    const progress = this.options.onProgress ?? (() => {});
    progress(0.01, tr('Grafik motoru başlatılıyor'));

    const renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance', stencil: false });
    renderer.outputColorSpace = SRGBColorSpace;
    renderer.toneMapping = ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.95;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = PCFShadowMap;
    renderer.domElement.className = 'game-canvas';
    renderer.domElement.tabIndex = 0;
    this.renderer = renderer;
    this.container.appendChild(renderer.domElement);

    this.scene = new Scene();
    this.scene.add(this.overlay);
    this.sky = new SkyEnvironment(renderer, this.scene);
    this.lighting = new Lighting(this.scene);
    this.sky.setSun({ elevationDeg: 38, azimuthDeg: 135 });
    this.lighting.setSunDirection(this.sky.sunDirection);
    this.dayNight = new DayNightCycle(this.sky, this.lighting, renderer, this.scene);
    this.dayNight.mode = this.settings.graphics.dayNight;

    const opts = this.options.save ? { map: this.options.save.map, cover: this.options.save.cover } : { map: this.options.map, cover: this.options.cover };
    const data = await requestWorld(this.seed, (f, label) => progress(0.05 + f * 0.8, label), opts);
    if (this.disposed) return;
    progress(0.88, tr('Sahne kuruluyor'));
    this.world = new World(data);
    this.world.addTo(this.scene);

    this.city = new City(this.world);
    if (!this.options.save && this.options.sandbox) this.city.enableSandbox();
    this.roadRenderer = new RoadRenderer(this.city.roads, this.world.heightAt);
    this.buildingRenderer = new BuildingRenderer(this.city.buildings);
    this.furniture = new StreetFurniture(this.city.roads, this.roadRenderer, this.world.heightAt);
    this.scene.add(this.roadRenderer.group, this.buildingRenderer.group, this.furniture.group);
    this.bridges = new BridgeRenderer(this.city.roads, this.roadRenderer, this.world.heightAt);
    this.scene.add(this.bridges.group);
    // Grass tufts, wild flowers, shrubs and stones on open ground near the camera.
    {
      const city = this.city;
      const N = GRID_CELLS;
      this.groundCover = new GroundCover(
        {
          heightAt: this.world.heightAt,
          slopeAt: (i, j) => this.world.field.cellSlope(i, j),
          taken: (i, j) => {
            if (i < 0 || j < 0 || i >= N || j >= N) return true;
            const k = j * N + i;
            return city.occupancy.road[k] > 0 || city.occupancy.building[k] !== 0 || city.farms.crop[k] > 0 || !!city.yardAt(k) || this.world.grid.isWater(i, j);
          },
        },
        this.world.seed,
      );
      this.scene.add(this.groundCover.group);
      const cover = this.groundCover;
      city.buildings.onChange((c) => {
        for (const b of [...c.added, ...c.removed]) cover.invalidate(b.i - 1, b.j - 1, b.i + b.w, b.j + b.d);
      });
      city.roads.onChange((c) => {
        if (c.removed.length) cover.invalidate(0, 0, N, N);
        for (const id of c.added) {
          const e = city.roads.edges.get(id);
          if (!e) continue;
          let i0 = Infinity;
          let j0 = Infinity;
          let i1 = -Infinity;
          let j1 = -Infinity;
          for (const q of e.poly.points) {
            i0 = Math.min(i0, Math.floor(q.x / CELL_SIZE) - 2);
            j0 = Math.min(j0, Math.floor(q.z / CELL_SIZE) - 2);
            i1 = Math.max(i1, Math.floor(q.x / CELL_SIZE) + 2);
            j1 = Math.max(j1, Math.floor(q.z / CELL_SIZE) + 2);
          }
          cover.invalidate(i0, j0, i1, j1);
        }
      });
    }
    this.zoneOverlay = new ZoneOverlay(this.city, this.world.terrainMaterial);
    this.scene.add(this.zoneOverlay.mesh);
    this.decor = new DecorRenderer(this.city, this.world.terrainMaterial, this.world.heightAt, (x, z, r) => this.world.vegetation.countNear(x, z, r) > 0);
    this.decor.onYardChange = (i0, j0, i1, j1) => this.groundCover.invalidate(i0, j0, i1, j1);
    this.scene.add(this.decor.group);
    this.fields = new FieldRenderer(this.city.farms, this.world.heightAt);
    this.scene.add(this.fields.group);
    this.metroRenderer = new MetroRenderer(this.city);
    this.scene.add(this.metroRenderer.group);
    this.planes = new AirportRenderer(this.city);
    this.scene.add(this.planes.group);
    this.powerLineRenderer = new PowerLineRenderer(this.city.powerLines, this.world.heightAt);
    this.pipeRenderer = new PipeRenderer(this.city.pipes, this.world.heightAt);
    this.scene.add(this.pipeRenderer.group);
    this.problemIcons = new ProblemIcons(this.city);
    this.infoView = new InfoLayerView(this.city, this.world.terrainMaterial, this.buildingRenderer);
    this.trafficOverlay = new TrafficOverlay(this.city.traffic, this.city.roads, this.roadRenderer);
    this.signals = new TrafficSignals(this.city.roads);
    this.vehicles = new VehicleRenderer(this.city.traffic, this.city.roads, this.roadRenderer, this.signals, 600, this.city.parking);
    // A car arriving home turns into the house's garage (houses with one), else it parks at the kerb.
    this.vehicles.lotSpot = (x, z, rx, rz, taken) => {
      for (const off of [5, 8, 12]) {
        const id = this.city.buildingAtWorld(x + rx * off, z + rz * off);
        const b = id ? this.city.buildings.items.get(id) : undefined;
        if (!b || b.state !== 'active') continue;
        const def = getBuilding(b.defId);
        const W = def.footprint[0] * CELL_SIZE;
        const D = def.footprint[1] * CELL_SIZE;
        if (def.spec?.style !== 'house' || W <= 8) return null;
        const m = BuildingRenderer.modelMatrix(b);
        const p = new Vector3(W / 2 - 2.4, 0.1, D / 2 - 3.9).applyMatrix4(m);
        const d = new Vector3(0, 0, -1).transformDirection(m);
        if (taken(p.x, p.z)) return null;
        return { x: p.x, y: p.y, z: p.z, dx: d.x, dz: d.z };
      }
      return null;
    };
    // Car parks: drivers who find no space at the kerb drive on to one along their road and park in a bay.
    this.vehicles.carParksNear = (x, z, edgeId) => {
      const out: { d: number; o: CarParkOffer }[] = [];
      for (const b of this.city.buildings.items.values()) {
        const layout = CAR_PARKS[b.defId];
        if (!layout || b.state !== 'active') continue;
        const def = getBuilding(b.defId);
        const m = BuildingRenderer.modelMatrix(b);
        const D = def.footprint[1] * CELL_SIZE;
        const front = new Vector3(0, 0, D / 2 + 1.5).applyMatrix4(m);
        const d = Math.hypot(front.x - x, front.z - z);
        if (d > 160) continue;
        const hit = this.city.roads.nearestEdge(front.x, front.z, 10, true);
        if (!hit || hit.edge.id !== edgeId) continue;
        const pose = (w: Waypoint) => {
          const p = new Vector3(w[0], 0.23, w[1]).applyMatrix4(m);
          const dir = new Vector3(w[2], 0, w[3]).transformDirection(m);
          return { x: p.x, y: p.y, z: p.z, dx: dir.x, dz: dir.z };
        };
        out.push({
          d,
          o: {
            front: { x: front.x, z: front.z },
            bays: layout.bays.map((way) => way.map(pose)),
            keys: layout.bays.map((_, k) => `${b.id}:${k}`),
            inside: layout.inside?.map(pose),
            sink: layout.sink,
          },
        });
      }
      return out.sort((p, q) => p.d - q.d).map((e) => e.o);
    };
    // Newcomers drive in: from the highway at the map edge to their new home.
    this.city.population.onMoveIn = (id) => {
      const b = this.city.buildings.items.get(id);
      const at = b ? this.city.traffic.attach(b) : null;
      // (attach gives the fraction along the edge; the cars want metres from its a end)
      const e = at ? this.city.roads.edges.get(at.edge) : null;
      if (at && e) this.vehicles.arrive({ edge: at.edge, s: at.s * e.length });
    };
    // Households moving away: about one car per household (≈2.5 people) drives out of town.
    const leaving = new Map<number, number>();
    this.city.population.onMoveOut = (id, n) => {
      const sum = (leaving.get(id) ?? 0) + n;
      if (sum < 2.5) {
        leaving.set(id, sum);
        return;
      }
      leaving.delete(id);
      const b = this.city.buildings.items.get(id);
      const at = b ? this.city.traffic.attach(b) : null;
      const e = at ? this.city.roads.edges.get(at.edge) : null;
      if (at && e) this.vehicles.depart({ edge: at.edge, s: at.s * e.length });
    };
    // Now and then a household in view goes off on holiday: its car drives out of town (and comes back as traffic arriving).
    this.vehicles.home = (visible) => {
      const homes = [...this.city.buildings.items.values()].filter((b) => b.zone === ZoneType.Residential);
      for (let k = 0; k < 12 && homes.length; k++) {
        const b = homes[Math.floor(Math.random() * homes.length)];
        const h = this.city.population.households.get(b.id);
        if (!h || residentsOf(h) < 1) continue;
        const at = this.city.traffic.attach(b);
        const e = at ? this.city.roads.edges.get(at.edge) : null;
        if (at && e && visible(at.edge)) return { edge: at.edge, s: at.s * e.length };
      }
      return null;
    };
    this.transitRenderer = new TransitRenderer(this.city.transit, this.city.roads, this.roadRenderer);
    this.scene.add(this.transitRenderer.group);
    this.pedestrians = new PedestrianRenderer(this.city.roads, this.city.buildings, this.city.occupancy, this.roadRenderer, this.signals);
    // Drivers yield to people on crosswalks; people wait for approaching vehicles.
    this.vehicles.crosswalkBusy = (node, edge) => this.pedestrians.isCrossing(node, edge);
    this.pedestrians.vehiclesNear = (node, edge, within) => this.vehicles.approaching(node, edge, within);
    this.trafficControls = new TrafficControlRenderer(this.city.roads, this.roadRenderer, this.signals);
    this.scene.add(this.powerLineRenderer.group, this.problemIcons.group, this.trafficOverlay.mesh, this.vehicles.group, this.pedestrians.group, this.trafficControls.group);
    this.city.onUtilities((u) => {
      this.pipeRenderer.setSupply(u.pipeSupplied);
      this.refreshOverlays();
    });
    this.citySim = new CitySimulation(this.city, this.seed, {
      onStats: (stats, demand) => {
        this.emitEconomy();
        this.refreshOverlays();
        this.events.emit('population', stats);
        this.events.emit('demand', demand);
        this.updateFeed(stats, demand);
        this.emitTransit();
        this.emitMetro();
        this.emitPetitions();
        this.events.emit('advice', cityAdvice({ stats, demand, taxRates: { ...this.city.economy.taxRates }, inDebt: this.city.economy.inDebt, dailyNet: this.city.economy.projectedDailyNet(), buses: { bought: this.city.transit.busCount, depotCapacity: this.city.busDepotCapacity() } }));
        this.events.emit('maxPopulation', this.citySim.maxPopulation);
        this.events.emit('farms', { ...this.city.farms.stats });
        this.trackProgress();
      },
      onMilestone: (m) => {
        this.events.emit('sfx', 'milestone');
        this.events.emit('toast', { kind: 'success', text: tr`${m.population.toLocaleString(LOCALE)} nüfus — ${m.title}! ${m.unlocks}` });
      },
      onNotice: (n) => this.events.emit('toast', n),
      onDismissed: () => {
        this.togglePause(true);
        this.events.emit('sfx', 'error');
        this.events.emit('dismissed', true);
      },
    });
    this.citySim.register(this.sim);
    const ch = this.options.save ? null : this.options.challenge;
    if (ch) {
      this.city.startChallenge(new ChallengeRun(ch, this.sim.gameMinutes), true);
      if (ch.rules.approval !== undefined) this.citySim.approval.value = this.citySim.approval.target = ch.rules.approval;
    }
    const story = this.options.save ? null : this.options.story;
    if (story) {
      this.city.startStory(new StoryRun(story.def, story.hard, this.sim.gameMinutes), true);
      if (story.def.rules.approval !== undefined) this.citySim.approval.value = this.citySim.approval.target = story.def.rules.approval;
    }
    if (!this.options.save && this.options.career) this.city.career = { mainStyle: this.options.career.mainStyle, title: 0 };
    this.city.economy.onNotice((n) => this.events.emit('toast', n));

    this.cameraCtl = new CameraController(1, (x, z) => this.world.heightAt(x, z));
    this.applyCameraSettings();
    this.post = new PostProcessing(renderer, this.scene, this.cameraCtl.camera);
    renderer.info.autoReset = false;
    // Sound: effects for player actions, an error tone for refused ones; audio starts on the first gesture.
    this.events.on('sfx', (id) => this.audio.play(id));
    this.events.on('toast', (t) => {
      if (t.kind === 'error') this.audio.play('error');
    });
    renderer.domElement.addEventListener('pointerdown', this.unlockAudio);
    window.addEventListener('keydown', this.unlockAudio);
    this.input = new Input(renderer.domElement);
    this.tools = new ToolManager({
      world: this.world,
      city: this.city,
      events: this.events,
      overlay: this.overlay,
      pick: (x, y) => this.pick(x, y),
      population: () => this.city.unlockLevel,
      zoneOverlay: this.zoneOverlay,
      isZoneUnlocked: (z) => this.citySim.isZoneUnlocked(z),
      showLayer: (layer) => {
        this.toolLayer = layer;
        this.applyLayer();
      },
      pipesVisible: () => this.pipeRenderer.visible,
      setTransitRoutes: (on) => this.transitRenderer.setRoutesVisible(on),
      setMetroVisible: (on) => this.metroRenderer.setVisible(on),
      onMetroChange: () => this.emitMetro(),
      tick: () => this.sim.tick,
      roadInfo: (id) => this.roadInfo(id),
      buildingInfo: (id) => this.buildingInfo(id),
      followVehicleAt: (x, z) => this.followVehicleAt(x, z),
    });
    this.city.treasury.onChange((b) => this.events.emit('budget', b));
    const onCityChange = () => {
      this.tools.select.revalidate();
      this.emitCityStats();
    };
    this.city.roads.onChange(onCityChange);
    this.city.buildings.onChange(onCityChange);
    // A road or building laid over a field takes its cells.
    this.city.roads.onChange(() => this.city.cleanFields());
    this.city.buildings.onChange(() => this.city.cleanFields());
    this.city.undo.onChange(() => this.emitUndoState());
    // Tools get the pointer, except while walking (then a click locks the mouse for looking around).
    this.input.addListener({
      onPointerDown: (p) => (this.walk ? this.lockPointer() : this.tools.onPointerDown(p)),
      onPointerMove: (p) => {
        if (!this.walk) this.tools.onPointerMove(p);
      },
      onPointerUp: (p) => {
        if (!this.walk) this.tools.onPointerUp(p);
      },
    });
    this.input.addListener({
      onKeyDown: (code, e) => this.handleKey(code, e),
      onPointerMove: (p) => (this.lastPointer = p),
    });
    if (this.options.save) {
      progress(0.9, tr('Şehir yükleniyor'));
      this.restoreSave(this.options.save);
    } else if (this.city.buildEntryRoad()) {
      // Start looking at the highway junction and its link road, where the first streets go.
      const end = this.city.entryLink!;
      const c = this.cameraCtl;
      c.setView(end.x, end.z, c.yaw, c.pitch, 420);
    } else {
      // No side of the map allows a straight road: the city plays without the connection rule.
      console.warn('City entry road could not be laid on this terrain');
    }
    this.pipeRenderer.setSupply(this.city.utilities.pipeSupplied);
    renderer.domElement.addEventListener('webglcontextlost', this.onContextLost);

    this.quality = new QualityManager((level) => this.applyQuality(level));
    const preset = this.settings.graphics.preset;
    if (preset === 'custom') this.quality.adaptive = false;
    else this.quality.setSetting(preset);
    this.applyGraphics(this.settings.graphics, true);
    this.dayNight.update(this.minuteOfDay(), 0, 0, 0);
    this.refreshLighting();

    this.resizeObs = new ResizeObserver(() => this.resize());
    this.resizeObs.observe(this.container);
    this.resize();

    // Warm up: compile shaders before the first visible frame.
    progress(0.95, tr('Gölgelendiriciler derleniyor'));
    await renderer.compileAsync(this.scene, this.cameraCtl.camera);
    if (this.disposed) return;

    const stats = this.world.grid.stats();
    this.events.emit('worldReady', {
      seed: this.seed,
      ...stats,
      vegetationCount: this.world.vegetation.objectCount,
      minimap: this.world.minimapImage(),
    });
    this.events.emit('challenge', this.city.challenge?.view(this.sim.gameMinutes) ?? null);
    this.events.emit('story', this.city.story?.view(this.sim.gameMinutes) ?? null);
    this.emitCareer();
    if (this.city.career) this.setZoneTool({ style: this.city.career.mainStyle });
    if (this.city.story && !this.options.save) this.togglePause(true);
    this.events.emit('speed', { speed: this.sim.speed === 0 ? this.speedBeforePause : this.sim.speed, paused: this.sim.speed === 0 });
    this.events.emit('tool', 'select');
    this.events.emit('roadType', this.tools.road.roadType.id);
    this.events.emit('roadMode', this.tools.road.roadMode);
    this.events.emit('buildingType', this.tools.building.buildingType);
    this.events.emit('budget', this.city.treasury.balance);
    this.events.emit('zoneTool', this.tools.zone.state);
    this.events.emit('demand', this.citySim.demand);
    this.events.emit('maxPopulation', this.citySim.maxPopulation);
    if (this.citySim.stats) this.events.emit('population', this.citySim.stats);
    this.events.emit('achievements', this.achievements.view(this.achievementContext()));
    this.events.emit('cityLevel', cityLevel(this.achievements.xp));
    this.events.emit('history', this.history.samples.slice());
    this.emitEconomy();
    this.emitCityStats();
    this.events.emit('grid', this.gridUser);
    this.events.emit('settings', this.getSettings());
    this.emitUndoState();
    this.emitTime(true);
    progress(1, tr('Hazır'));

    this.started = true;
    if (import.meta.env.DEV) (window as unknown as { __reis?: unknown }).__reis = { game: this, scene: this.scene, renderer, city: this.city };
    this.lastFrame = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  // ---------------------------------------------------------------- save / load

  private readonly onContextLost = (e: Event) => {
    e.preventDefault();
    this.events.emit('fatal', tr('Grafik kartı bağlantısı koptu (WebGL bağlamı kayboldu).'));
  };

  private restoreSave(save: CitySaveData): void {
    const c = save.clock;
    this.sim.tick = c.tick;
    this.sim.gameMinutes = c.gameMinutes;
    restoreCity(this.city, this.citySim, save.city, c.tick, c.gameMinutes);
    // The entry road is wider now: make room on it in cities saved before.
    const fit = this.city.fitEntryRoads();
    if (fit.moved + fit.removed > 0) {
      const parts = [fit.moved ? tr`${fit.moved} bina geri çekildi` : '', fit.removed ? tr`${fit.removed} bina yıkıldı` : ''].filter(Boolean).join(', ');
      setTimeout(() => this.events.emit('toast', { kind: 'info', text: tr`Şehir giriş yolu genişledi: ${parts}` }), 1500);
    }
    // Houses grown square beside angled roads before they grew along them: turned to the road and moved to the kerb.
    const relaid = this.city.fitGrowablesToRoads();
    if (relaid > 0) setTimeout(() => this.events.emit('toast', { kind: 'info', text: tr`Eğik yol kenarındaki ${relaid} bina yola yaslandı` }), 3000);
    // Buildings that stood right behind others with no way to a street: the block's inside becomes a shared yard.
    const back = this.city.openBackRows();
    if (back.removed > 0) {
      const refund = back.refund > 0 ? tr` (+₺${back.refund.toLocaleString(LOCALE)} iade)` : '';
      setTimeout(() => this.events.emit('toast', { kind: 'info', text: tr`Yola çıkışı olmayan ${back.removed} arka bina kalktı${refund}: yerleri ortak bahçe oldu` }), 4500);
    }
    this.achievements.restore(save.achievements);
    this.history.restore(save.history);
    this.speedBeforePause = c.speed;
    this.sim.speed = c.paused ? 0 : c.speed;
    const cam = save.camera;
    if (cam) this.cameraCtl.setView(cam.x, cam.z, cam.yaw, cam.pitch, cam.distance);
  }

  /** Sandbox (creative) mode: unlimited money, everything unlocked. */
  get sandbox(): boolean {
    return this.city?.sandbox ?? false;
  }

  /** Complete state of the city, ready to store. */
  serialize(): CitySaveData {
    const c = this.cameraCtl;
    const paused = this.sim.speed === 0;
    return {
      format: SAVE_FORMAT,
      version: SAVE_VERSION,
      appVersion: APP_VERSION,
      cityId: this.cityId,
      name: this.cityName,
      seed: this.seed,
      map: this.world.shape.map.id,
      cover: this.world.shape.cover,
      savedAt: Date.now(),
      clock: { tick: this.sim.tick, gameMinutes: this.sim.gameMinutes, speed: paused ? this.speedBeforePause : this.sim.speed, paused },
      camera: { x: c.target.x, z: c.target.z, yaw: c.yaw, pitch: c.pitch, distance: c.distance },
      city: serializeCity(this.city, this.citySim),
      achievements: this.achievements.serialize(),
      history: this.history.serialize(),
    };
  }

  private thumbs: Thumbnails | null = null;

  /** Catalogue picture of a building model (PNG data URL, cached). */
  buildingThumbnail(defId: string, style: ArchStyle = 'modern'): string {
    if (!this.renderer) return '';
    this.thumbs ??= new Thumbnails(this.renderer);
    return this.thumbs.get(defId, style);
  }

  /** Small JPEG of the current view for the load list ('' if the canvas can't be read). */
  captureThumbnail(w = 320, h = 180): string {
    try {
      // Draw right after rendering, while the drawing buffer is still intact.
      this.post.render(this.dayNight.night);
      const src = this.renderer.domElement;
      const out = document.createElement('canvas');
      out.width = w;
      out.height = h;
      const ctx = out.getContext('2d');
      if (!ctx || src.width === 0 || src.height === 0) return '';
      let sw = src.width;
      let sh = src.height;
      if (sw / sh > w / h) sw = sh * (w / h);
      else sh = sw / (w / h);
      ctx.drawImage(src, (src.width - sw) / 2, (src.height - sh) / 2, sw, sh, 0, 0, w, h);
      return out.toDataURL('image/jpeg', 0.72);
    } catch {
      return '';
    }
  }

  // ---------------------------------------------------------------- statistics & achievements

  /** After each population step: record history (hourly) and check achievements. */
  private trackProgress(): void {
    const st = this.citySim.stats;
    const m = this.sim.gameMinutes;
    if (st && this.history.record(this.sample(st, m))) {
      this.events.emit('history', this.history.samples.slice());
      this.measureChallenge(st, m);
      this.measureStory(st, m);
      this.measureCareer(st);
    }
    const ctx = this.achievementContext();
    // Achievements are not earned in sandbox mode (money and unlocks are free there).
    if (!this.city.sandbox) for (const a of this.achievements.evaluate(ctx, m)) {
      this.events.emit('sfx', 'milestone');
      const reward = rewardOf(a.id);
      this.city.treasury.credit(reward, 'reward');
      this.events.emit('toast', { kind: 'success', text: tr`Görev tamamlandı: ${a.title} — ödül ₺${reward.toLocaleString(LOCALE)}, +${xpOf(a.id)} XP` });
    }
    this.events.emit('achievements', this.achievements.view(ctx));
    this.events.emit('cityLevel', cityLevel(this.achievements.xp));
  }

  private sample(st: PopulationStats, t: number): StatsSample {
    const r = this.city.economy.rates;
    return {
      t,
      population: st.total,
      happiness: st.happiness,
      balance: this.city.treasury.balance,
      income: r.taxResidential + r.taxCommercial + r.taxIndustrial + (r.transitFares ?? 0) + (r.exportSales ?? 0) + (r.parkingFines ?? 0) + (r.farmSales ?? 0) + (r.airportFees ?? 0),
      expenses: r.upkeepRoads + r.upkeepBuildings + r.upkeepPower + r.upkeepWater + r.upkeepServices + (r.upkeepTransit ?? 0) + r.loanPayments,
      unemployment: st.unemploymentRate,
      jobs: st.jobs,
      congestion: st.traffic.congestion,
      commuteMinutes: st.traffic.commuteMinutes,
      health: st.health,
      crime: st.crime,
      residential: st.buildingsByZone.residential,
      commercial: st.buildingsByZone.commercial,
      industrial: st.buildingsByZone.industrial,
    };
  }

  /** A goal metric's current value. */
  private metricNow(metric: GoalMetric, st: PopulationStats): number {
    return metric === 'population' ? st.total : metric === 'jobs' ? st.jobs : metric === 'approval' ? this.citySim.approval.value : metric === 'balance' ? this.city.treasury.storedBalance : st.happiness;
  }

  /** Measures the story's stage (hourly): grants, the next stage, a crossroads, the end. */
  private measureStory(st: PopulationStats, minute: number): void {
    const run = this.city.story;
    if (!run) return;
    if (run.state !== 'playing') return;
    const done = run.stage();
    const stepBefore = run.step;
    const grant = run.update((m) => this.metricNow(m, st), minute);
    if (done && run.step > stepBefore) {
      if (grant > 0) this.city.treasury.credit(grant, 'grant');
      this.events.emit('toast', { kind: 'success', text: tr`Aşama tamam: ${done.title}${grant > 0 ? tr` · +₺${grant.toLocaleString(LOCALE)} ödenek` : ''}` });
    }
    if (run.state !== 'playing') {
      this.togglePause(true);
      this.events.emit('sfx', run.state === 'lost' ? 'error' : 'milestone');
    }
    this.events.emit('story', run.view(minute));
  }

  /** Takes a path at the story's crossroads and plays on. */
  chooseStoryPath(option: number): void {
    const run = this.city.story;
    if (!run || !run.choose(option, this.sim.gameMinutes)) return;
    this.events.emit('story', run.view(this.sim.gameMinutes));
    this.resume();
  }

  /** Starts the story's first stage (after its introduction). */
  beginStory(): void {
    this.resume();
  }

  /** Lets time run again if it is paused (a no-op otherwise). */
  resume(): void {
    if (this.sim.speed === 0) this.togglePause();
  }

  /** Career: a new title opens more styles. */
  private measureCareer(st: PopulationStats): void {
    const c = this.city.career;
    if (!c) return;
    const t = careerTitle(st.total);
    if (t.index > c.title) {
      const before = careerStyles(c.mainStyle, c.title);
      c.title = t.index;
      const opened = careerStyles(c.mainStyle, t.index).filter((s) => !before.includes(s)).map((s) => ARCH_STYLE_DEFS[s].name);
      this.events.emit('sfx', 'milestone');
      this.events.emit('toast', { kind: 'success', text: tr`Terfi: ${t.name}!${opened.length ? tr` Yeni stiller: ${opened.join(', ')}` : ''}` });
    }
    this.emitCareer();
  }

  private emitCareer(): void {
    const c = this.city.career;
    if (!c) return this.events.emit('career', null);
    const t = careerTitle(this.citySim.stats?.total ?? 0);
    this.events.emit('career', { mainStyle: c.mainStyle, title: t.name, next: t.next, styles: careerStyles(c.mainStyle, t.index) });
  }

  /** Measures the challenge's goal (hourly); when it ends, the result is shown and the game pauses. */
  private measureChallenge(st: PopulationStats, minute: number): void {
    const run = this.city.challenge;
    if (!run) return;
    const metric = run.def.goal.metric;
    const value = this.metricNow(metric, st);
    const ended = run.update(Math.round(value), minute);
    this.events.emit('challenge', run.view(minute));
    if (ended) {
      this.togglePause(true);
      this.events.emit('sfx', 'milestone');
    }
  }

  /** Measures everything achievements are judged on, from the live city. */
  private achievementContext(): AchievementContext {
    const city = this.city;
    const st = this.citySim.stats;
    const roads = city.roads.stats();
    // Missions count the player's own roads, not the entry road the game lays.
    const own = [...city.roads.edges.values()].filter((e) => getRoadType(e.typeId).playerBuildable !== false);
    const zoned = city.zones.countZoned();
    const activeByZone = { residential: 0, commercial: 0, industrial: 0 };
    const services = new Set<ServiceKind>();
    let maxLevel = 0;
    for (const b of city.buildings.items.values()) {
      if (b.state !== 'active') continue;
      const def = getBuilding(b.defId);
      if (def.service) services.add(def.service.kind);
      if (!b.zone) continue;
      maxLevel = Math.max(maxLevel, b.level);
      if (b.zone === ZoneType.Residential) activeByZone.residential++;
      else if (b.zone === ZoneType.Commercial) activeByZone.commercial++;
      else if (b.zone === ZoneType.Industrial) activeByZone.industrial++;
    }
    const u = city.utilities.stats;
    const eco = city.economy;
    return {
      population: st?.total ?? 0,
      happiness: st?.happiness ?? 0,
      unemploymentRate: st?.unemploymentRate ?? 0,
      roadLength: own.reduce((s, e) => s + e.length, 0),
      roadSegments: own.length,
      junctions: roads.junctions,
      zonedCells: zoned[1] + zoned[2] + zoned[3],
      activeByZone,
      maxLevel,
      balance: city.treasury.balance,
      bestDayNet: eco.history.reduce((m, d) => Math.max(m, d.net), 0),
      loansRepaid: eco.loansRepaid,
      powerServed: u.powerServed,
      waterServed: u.waterServed,
      sewageServed: u.sewageServed,
      utilityProblems: st ? st.problems.power + st.problems.water : 0,
      services,
      tripsPerHour: st?.traffic.tripsPerHour ?? 0,
      congestedLength: st?.traffic.congestedLength ?? 0,
      day: Math.floor(this.sim.gameMinutes / 1440),
    };
  }

  // ---------------------------------------------------------------- loop

  private frame = (now: number) => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.frame);
    // A frame cap skips screen refreshes that come too soon (saves power; the game runs on real time).
    const cap = this.settings.gameplay.fpsCap;
    if (cap > 0 && now - this.lastFrame < 1000 / cap - 2) return;
    const rawDt = (now - this.lastFrame) / 1000;
    this.lastFrame = now;
    // Clamped both ways: long stalls (hidden tab) and out-of-order timestamps must not explode the smoothing.
    const dt = Math.max(0, Math.min(rawDt, 0.1));
    this.renderer.info.reset();

    // Simulation (fixed step, speed-scaled, independent of rendering)
    if (this.sim.advance(dt) > 0) this.emitTime(false);

    // Camera
    const cam = this.cameraCtl.camera;
    if (this.drive) {
      this.updateDrive(dt);
    } else if (this.walk) {
      this.updateWalk(dt);
    } else {
      if (this.following) this.updateFollow(dt);
      const cursorGround =
        this.input.wheel !== 0 && this.input.pointerInside ? this.pick(this.input.pointerX, this.input.pointerY)?.clone() ?? null : null;
      this.cameraCtl.update(dt, this.input, this.container.clientHeight, cursorGround);
    }
    timeUniform.value = now / 1000;
    this.dayNight.update(this.minuteOfDay(), dt, cam.position.x, cam.position.z);
    this.lighting.update(this.cameraCtl.target, this.cameraCtl.distance);
    this.furniture.update(this.dayNight.night, this.cameraCtl.distance);
    this.buildingRenderer.setDetailVisible(this.cameraCtl.distance < this.settings.graphics.buildingDetail);
    this.buildingRenderer.update(dt * Math.min(1, Math.max(0.15, this.sim.speed)));
    const hour = Math.floor(this.minuteOfDay() / 60);
    if (hour !== this.litHour) this.refreshLighting();
    this.ambienceTimer -= dt;
    if (this.ambienceTimer <= 0) {
      this.ambienceTimer = 0.25;
      this.updateAmbience();
    }
    this.world.vegetation.update(cam.position);
    this.groundCover.update(this.cameraCtl.target.x, this.cameraCtl.target.z, this.cameraCtl.distance);
    this.world.water.update(dt);
    this.world.terrainMaterial.tick(dt);
    this.tools.update(dt);
    this.roadRenderer.update();
    this.bridges.update();
    this.signals.update(dt * this.sim.speed);
    this.trafficControls.update();
    this.vehicles.entries = this.city.entries;
    this.vehicles.update(dt, this.sim.speed, this.cameraCtl.target.x, this.cameraCtl.target.z, this.cameraCtl.distance);
    this.transitRenderer.update(dt, this.sim.speed);
    if (this.city.petitions.version !== this.petitionsSeen) {
      this.petitionsSeen = this.city.petitions.version;
      this.emitPetitions();
    }
    if (this.city.transit.version !== this.transitSeen) {
      this.transitSeen = this.city.transit.version;
      this.emitTransit();
      if ((this.toolLayer ?? this.userLayer) === 'transit') this.infoView.refresh();
    }
    this.pedestrians.update(dt, this.sim.speed, this.minuteOfDay() / 60, this.cameraCtl.target.x, this.cameraCtl.target.z, this.cameraCtl.distance);
    this.zoneOverlay.update();
    this.decor.update();
    this.fields.update();
    this.metroRenderer.update();
    this.planes.update(dt * Math.min(1, this.sim.speed));
    this.city.refreshUtilities();
    // Keep the inspector's live numbers (residents, construction…) fresh.
    this.selectionRefresh -= dt;
    if (this.selectionRefresh <= 0) {
      this.selectionRefresh = 1;
      this.tools.select.revalidate();
    }

    // Re-evaluate the hovered cell when the camera moves under a still cursor.
    const moved = this.cameraMoved();
    this.repickTimer -= dt;
    if (!this.walk && moved && this.lastPointer && this.input.pointerInside && this.repickTimer <= 0) {
      this.repickTimer = 0.05;
      this.tools.onPointerMove(this.lastPointer);
    }

    // Grid overlay fade
    const t = this.tools.activeId;
    const paperGrid = !this.walk && !this.photo && this.settings.graphics.look === 'sketch' ? 0.18 : 0;
    const gridTarget = !this.walk && (this.gridUser || t === 'road' || t === 'building') ? 1 : paperGrid;
    this.gridOpacity += (gridTarget - this.gridOpacity) * Math.min(1, dt * 10);
    this.world.terrainMaterial.uniforms.uGridOpacity.value = this.gridOpacity < 0.01 ? 0 : this.gridOpacity;

    this.post.render(this.dayNight.night);
    if (this.photoShot) {
      this.photoShot = false;
      this.savePhoto();
    }

    this.trackPerf(rawDt);
    this.cameraEmitTime -= dt;
    if (moved && this.cameraEmitTime <= 0) {
      this.cameraEmitTime = 0.1;
      this.events.emit('camera', {
        x: this.cameraCtl.target.x,
        z: this.cameraCtl.target.z,
        yaw: this.cameraCtl.yaw,
        distance: this.cameraCtl.distance,
      });
    }
  };

  /** Clock time of day in minutes (0–1440); the city is founded at 08:00. */
  private minuteOfDay(): number {
    if (this.photo && this.photo.hour !== null) return this.photo.hour * 60;
    return (this.sim.gameMinutes + START_MINUTE_OFFSET) % 1440;
  }

  /** Share of a building's windows lit after dark (see windowLitShare). */
  private litShare(b: PlacedBuilding): number {
    const def = getBuilding(b.defId);
    return windowLitShare({
      state: b.state,
      zone: b.zone,
      occupants: b.occupants,
      capacity: buildingCapacity(def),
      needsPower: def.electricity > 0,
      powered: this.city.utilities.power.has(b.id),
      hour: Math.floor(this.minuteOfDay() / 60),
    });
  }

  private refreshLighting(): void {
    this.litHour = Math.floor(this.minuteOfDay() / 60);
    this.buildingRenderer.setLighting((b) => this.litShare(b));
  }

  /** Feeds the ambience with what is actually around the camera focus. */
  private updateAmbience(): void {
    const c = this.cameraCtl;
    const x = c.target.x;
    const z = c.target.z;
    const r = 320;
    let buildings = 0;
    for (const b of this.city.buildings.items.values()) {
      const bx = (b.i + b.w / 2) * CELL_SIZE - x;
      const bz = (b.j + b.d / 2) * CELL_SIZE - z;
      if (bx * bx + bz * bz < r * r && b.state === 'active') buildings++;
    }
    this.audio.update(0.25, {
      vehicles: this.vehicles.count,
      buildings,
      trees: this.world.vegetation.countNear(x, z, 260),
      cameraDistance: c.distance,
      night: this.dayNight.night,
      paused: this.sim.speed === 0,
    });
  }

  private cameraMoved(): boolean {
    const c = this.cameraCtl;
    const moved =
      Math.abs(c.target.x - this.lastCamX) > 0.05 ||
      Math.abs(c.target.z - this.lastCamZ) > 0.05 ||
      Math.abs(c.yaw - this.lastCamYaw) > 1e-4 ||
      Math.abs(c.distance - this.lastCamDist) > 0.05 ||
      Number.isNaN(this.lastCamX);
    if (moved) {
      this.lastCamX = c.target.x;
      this.lastCamZ = c.target.z;
      this.lastCamYaw = c.yaw;
      this.lastCamDist = c.distance;
    }
    return moved;
  }

  private trackPerf(rawDt: number): void {
    const fps = this.quality.sample(rawDt);
    void fps;
    this.perfFrames++;
    this.perfTime += rawDt;
    this.perfFrameMsSum += rawDt * 1000;
    if (this.perfTime >= 0.5) {
      const info = this.renderer.info.render;
      this.events.emit('perf', {
        fps: this.perfFrames / this.perfTime,
        frameMs: this.perfFrameMsSum / this.perfFrames,
        drawCalls: info.calls,
        triangles: info.triangles,
        quality: this.quality.level,
        qualitySetting: this.quality.setting,
      });
      this.perfFrames = 0;
      this.perfTime = 0;
      this.perfFrameMsSum = 0;
    }
  }

  private emitTime(force: boolean): void {
    const m = Math.floor(this.sim.gameMinutes);
    if (force || m !== this.lastMinuteEmitted) {
      this.lastMinuteEmitted = m;
      this.events.emit('time', this.sim.gameMinutes);
    }
  }

  // ---------------------------------------------------------------- input

  private handleKey(code: string, e: KeyboardEvent): void {
    if (this.photo && code === 'Escape') {
      this.setPhotoMode(false);
      return;
    }
    if (this.walk) {
      // While walking only a few keys do something else than move.
      if (code === 'Escape' || code === 'KeyI') this.stopWalk();
      else if (code === 'KeyV' && !this.drive) this.setThirdPerson(!this.walk.thirdPerson);
      else if (code === 'KeyF') this.toggleDrive();
      else if (code === 'Space' && !this.drive) this.togglePause();
      else if (code === 'KeyH' || code === 'F1') {
        e.preventDefault();
        this.events.emit('toggleHelp', undefined);
      }
      return;
    }
    if ((e.ctrlKey || e.metaKey) && !e.altKey) {
      if (code === 'KeyZ' && !e.shiftKey) {
        e.preventDefault();
        this.undo();
      } else if (code === 'KeyY' || (code === 'KeyZ' && e.shiftKey)) {
        e.preventDefault();
        this.redo();
      }
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    switch (code) {
      case 'Escape':
        if (this.following) this.stopFollow();
        else this.tools.handleKey('Escape');
        break;
      case 'Space':
        this.togglePause();
        break;
      case 'Digit1':
      case 'Numpad1':
        this.setSpeed(1);
        break;
      case 'Digit2':
      case 'Numpad2':
        this.setSpeed(2);
        break;
      case 'Digit3':
      case 'Numpad3':
        this.setSpeed(3);
        break;
      case 'KeyG':
        this.toggleGrid();
        break;
      case 'KeyC':
      case 'Home':
        this.centerCamera();
        break;
      case 'KeyF':
        this.focusSelection();
        break;
      case 'KeyR':
        this.tools.handleKey('KeyR');
        break;
      case 'KeyV':
        this.setTool('select');
        break;
      case 'KeyM':
        this.setTool('move');
        break;
      case 'KeyY':
        this.setTool('road');
        break;
      case 'KeyB':
        this.setTool('building');
        break;
      case 'KeyZ':
        this.setTool('zone');
        break;
      case 'KeyL':
        this.events.emit('toggleLayers', undefined);
        break;
      case 'KeyT':
        this.setInfoLayer(this.userLayer === 'traffic' ? null : 'traffic');
        break;
      case 'KeyP':
        this.setTool('power');
        break;
      case 'KeyU':
        this.setTool('water');
        break;
      case 'KeyJ':
        this.setTool('services');
        break;
      case 'KeyE':
        this.setTool('terrain');
        break;
      case 'KeyQ':
        this.setTool('paint');
        break;
      case 'KeyO':
        this.setTool('transit');
        break;
      case 'KeyN':
        this.setTool('decor');
        break;
      case 'KeyK':
        this.setTool('traffic');
        break;
      case 'BracketLeft':
      case 'BracketRight':
      case 'Minus':
      case 'Equal':
        this.tools.handleKey(code);
        break;
      case 'PageUp':
      case 'PageDown':
        e.preventDefault();
        this.tools.handleKey(code);
        break;
      case 'KeyX':
      case 'Delete':
        this.setTool('demolish');
        break;
      case 'KeyH':
      case 'F1':
        e.preventDefault();
        this.events.emit('toggleHelp', undefined);
        break;
      case 'F2':
        e.preventDefault();
        this.toggleSlowCamera();
        break;
      case 'KeyI':
        this.startWalk();
        break;
      default:
        break;
    }
  }

  // ---------------------------------------------------------------- walking

  /** Surface height to stand on: a road deck where there is a road, else the ground (water: its surface). */
  private walkGround(x: number, z: number): number {
    const hit = this.city.roads.nearestEdge(x, z, 0, true);
    if (hit) {
      const prof = this.roadRenderer.edgeProfile(hit.edge.id);
      if (prof) return sampleProfile(prof, hit.t * prof.length, this.walkPt).y;
    }
    return Math.max(WATER_LEVEL, this.world.heightAt(x, z));
  }

  /** Walls and water stop the walker (bridges and roads over water do not). */
  private walkBlocked(x: number, z: number): boolean {
    if (this.city.buildingAtWorld(x, z) !== 0) return true;
    const i = Math.floor(x / CELL_SIZE);
    const j = Math.floor(z / CELL_SIZE);
    return this.world.grid.isWater(i, j) && !this.city.roads.nearestEdge(x, z, 0, true);
  }

  get walking(): boolean {
    return this.walk !== null;
  }

  /** Walk the streets in first person, starting at the camera's focus (the nearest free spot). */
  // ---------------------------------------------------------------- following a vehicle

  private following = false;
  private followBehind = false;
  private followEmit = 0;

  /** Starts following the vehicle at a ground point (select tool click); false if there is none (any follow stops). */
  followVehicleAt(x: number, z: number): boolean {
    if (!this.vehicles.followAt(x, z)) {
      this.stopFollow();
      return false;
    }
    this.following = true;
    this.followEmit = 0;
    if (this.cameraCtl.distance > 160) this.cameraCtl.focusOn(x, z, 90);
    this.events.emit('sfx', 'click');
    this.events.emit('toast', { kind: 'info', text: tr('Araç takip ediliyor (Esc ya da yön tuşları bırakır)') });
    return true;
  }

  stopFollow(): void {
    if (!this.following) return;
    this.following = false;
    this.vehicles.stopFollow();
    this.events.emit('follow', null);
  }

  /** The view turns with the followed vehicle, seen from behind (or stays as the player turned it). */
  setFollowBehind(on: boolean): void {
    this.followBehind = on;
    this.followEmit = 0;
  }

  private updateFollow(dt: number): void {
    // Panning by keyboard takes the camera back.
    if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].some((k) => this.input.isDown(k))) return this.stopFollow();
    const st = this.vehicles.followState();
    if (!st) {
      this.stopFollow();
      this.events.emit('toast', { kind: 'info', text: tr('Takip edilen araç yolculuğunu bitirdi') });
      return;
    }
    this.cameraCtl.track(st.x, st.z, this.followBehind ? st.heading + Math.PI : undefined);
    this.followEmit -= dt;
    if (this.followEmit <= 0) {
      this.followEmit = 0.25;
      this.events.emit('follow', { ...st, behind: this.followBehind });
    }
  }

  startWalk(): void {
    if (this.walk) return;
    const c = this.cameraCtl;
    const w = new WalkController({ ground: (x, z) => this.walkGround(x, z), blocked: (x, z) => this.walkBlocked(x, z) });
    // Start on the pavement of the nearest street, looking along it (else at the focus point).
    let sx = c.target.x;
    let sz = c.target.z;
    let yaw = c.yaw;
    const road = this.city.roads.nearestEdge(sx, sz, 250, true, (e) => !this.city.roads.isElevated(e));
    if (road) {
      const t = bezierTangent(this.city.roads.curveOf(road.edge), road.t);
      const type = getRoadType(road.edge.typeId);
      let nx = -t.z;
      let nz = t.x;
      if ((sx - road.point.x) * nx + (sz - road.point.z) * nz < 0) (nx = -nx), (nz = -nz);
      const off = type.sidewalk > 0 ? type.width / 2 - type.sidewalk / 2 : type.width / 2 + 1;
      sx = road.point.x + nx * off;
      sz = road.point.z + nz * off;
      // Facing the way the camera looked, along the street.
      const along = Math.atan2(-t.x, -t.z);
      yaw = Math.cos(along - c.yaw) >= 0 ? along : along + Math.PI;
    }
    if (!w.start(sx, sz, yaw)) {
      this.events.emit('toast', { kind: 'warning', text: tr('Burada yürünecek boş bir yer yok') });
      return;
    }
    this.walkReturn = { x: c.target.x, z: c.target.z, yaw: c.yaw, pitch: c.pitch, distance: c.distance };
    this.setTool('select');
    this.walk = w;
    this.problemIcons.group.visible = false;
    this.events.emit('walking', true);
  }

  stopWalk(): void {
    if (!this.walk) return;
    if (this.drive) this.leaveCar();
    if (this.avatar) this.avatar.visible = false;
    this.events.emit('street', null);
    const r = this.walkReturn;
    const w = this.walk;
    this.walk = null;
    if (document.pointerLockElement === this.renderer.domElement) document.exitPointerLock();
    this.problemIcons.group.visible = true;
    // Back to the city camera above where the walk ended, facing the same way.
    this.cameraCtl.setView(w.x, w.z, w.yaw, r?.pitch ?? 0.82, r?.distance ?? 220);
    this.events.emit('walking', false);
  }

  toggleWalk(): void {
    if (this.walk) this.stopWalk();
    else this.startWalk();
  }

  private lockPointer(): void {
    const el = this.renderer.domElement;
    if (document.pointerLockElement !== el) void el.requestPointerLock?.()?.catch?.(() => {});
  }

  /** Walking: seen through the eyes or from behind (the walker drawn). */
  setThirdPerson(on: boolean): void {
    if (!this.walk) return;
    this.walk.thirdPerson = on;
    this.streetEmit = 0;
  }

  /** Gets into a car on the nearest street (or out of it, back on foot). */
  toggleDrive(): void {
    if (this.drive) this.leaveCar();
    else this.enterCar();
  }

  private enterCar(): void {
    const w = this.walk;
    if (!w) return;
    const d = new DriveController({
      ground: (x, z) => this.walkGround(x, z),
      // Buildings, water and the other cars (driving, parked at the kerb or in lots).
      blocked: (x, z) => this.walkBlocked(x, z) || this.vehicles.occupiedAt(x, z),
      onRoad: (x, z) => !!this.city.roads.nearestEdge(x, z, 0, true),
    });
    // On the nearest street's right-hand lane, facing the way the walker looks along it.
    let x = w.x;
    let z = w.z;
    let yaw = w.yaw;
    const road = this.city.roads.nearestEdge(w.x, w.z, 60, true);
    if (road) {
      const t = bezierTangent(this.city.roads.curveOf(road.edge), road.t);
      const along = Math.atan2(-t.x, -t.z);
      yaw = Math.cos(along - w.yaw) >= 0 ? along : along + Math.PI;
      const fx = -Math.sin(yaw);
      const fz = -Math.cos(yaw);
      const lane = getRoadType(road.edge.typeId).width / 4;
      x = road.point.x - fz * lane;
      z = road.point.z + fx * lane;
    }
    d.start(x, z, yaw);
    this.drive = d;
    if (!this.car) {
      const mat = vehicleMaterial();
      // The mayor's own car: a black performance estate.
      mat.color.setHex(0x16171a);
      mat.metalness = 0.55;
      mat.roughness = 0.28;
      this.car = new Mesh(mayorCar(), mat);
      this.car.castShadow = true;
      this.scene.add(this.car);
    }
    this.car.visible = true;
    if (this.avatar) this.avatar.visible = false;
    this.streetEmit = 0;
    this.events.emit('toast', { kind: 'info', text: tr('Arabadasınız: W/S gaz-fren, A/D direksiyon, Boşluk el freni, F in') });
  }

  private leaveCar(): void {
    const d = this.drive;
    const w = this.walk;
    if (!d) return;
    this.drive = null;
    this.vehicles.obstacle = null;
    if (this.car) this.car.visible = false;
    // Out on the kerb beside the car.
    if (w) {
      const spot = w.freeSpotNear(d.x + Math.cos(d.yaw) * 2.2, d.z - Math.sin(d.yaw) * 2.2);
      if (spot) {
        w.x = spot.x;
        w.z = spot.z;
        w.y = this.walkGround(spot.x, spot.z) + EYE_HEIGHT;
      }
      w.yaw = d.yaw;
    }
    this.streetEmit = 0;
  }

  private updateDrive(dt: number): void {
    const d = this.drive!;
    const inp = this.input;
    inp.consume();
    const key = (...codes: string[]) => codes.some((k) => inp.isDown(k));
    d.update(dt, {
      throttle: (key('KeyW', 'ArrowUp') ? 1 : 0) - (key('KeyS', 'ArrowDown') ? 1 : 0),
      steer: (key('KeyD', 'ArrowRight') ? 1 : 0) - (key('KeyA', 'ArrowLeft') ? 1 : 0),
      brake: key('Space'),
    });
    const car = this.car!;
    car.position.set(d.x, d.y, d.z);
    // Traffic stops behind the mayor's car (it is not driven through).
    this.vehicles.obstacle = { x: d.x, z: d.z };
    // The car model faces +z.
    car.rotation.set(-d.pitch, d.yaw + Math.PI, 0, 'YXZ');
    d.apply(this.cameraCtl.camera, dt);
    const c = this.cameraCtl;
    c.target.set(d.x, d.y, d.z);
    c.yaw = d.yaw;
    c.distance = CAMERA.minDistance;
    if (this.walk) {
      this.walk.x = d.x;
      this.walk.z = d.z;
    }
    this.emitStreet(dt);
  }

  private emitStreet(dt: number): void {
    this.streetEmit -= dt;
    if (this.streetEmit > 0) return;
    this.streetEmit = 0.2;
    this.events.emit('street', { mode: this.drive ? 'drive' : 'walk', thirdPerson: !!this.walk?.thirdPerson, kmh: this.drive ? Math.round(this.drive.kmh) : 0 });
  }

  /** The walker as drawn in third person: a jointed figure that walks, turns and breathes. */
  private drawAvatar(dt = 1 / 60): void {
    const w = this.walk!;
    if (!this.avatar) {
      this.avatarModel = new Avatar();
      this.avatar = this.avatarModel.group;
      this.scene.add(this.avatar);
    }
    const g = this.avatar;
    g.visible = w.thirdPerson && !this.drive;
    if (!g.visible) return;
    g.position.set(w.x, w.y - EYE_HEIGHT, w.z);
    // The figure faces +z; the walker looks along −z at yaw 0.
    g.rotation.y = w.yaw + Math.PI;
    this.avatarModel!.animate(w.walked, w.moving, dt);
  }

  // ---------------------------------------------------------------- photo mode

  get photoMode(): boolean {
    return this.photo !== null;
  }

  /** Photo mode: the interface hides; light, lens and exposure can be set; P / the button saves a picture. */
  setPhotoMode(on: boolean): void {
    if (on === !!this.photo) return;
    const cam = this.cameraCtl.camera;
    if (on) {
      this.setTool('select');
      this.tools.select.clearSelection();
      this.photo = { hour: null, fov: cam.fov, exposure: this.renderer.toneMappingExposure };
      this.photoRestore = { fov: cam.fov, exposure: this.renderer.toneMappingExposure };
      this.problemIcons.group.visible = false;
    } else {
      const r = this.photoRestore;
      this.photo = null;
      if (r) {
        cam.fov = r.fov;
        cam.updateProjectionMatrix();
        this.renderer.toneMappingExposure = r.exposure;
      }
      this.problemIcons.group.visible = !this.walk;
    }
    this.events.emit('photo', this.photo ? { ...this.photo } : null);
  }

  private photoRestore: { fov: number; exposure: number } | null = null;

  setPhoto(patch: Partial<PhotoSettings>): void {
    if (!this.photo) return;
    this.photo = { ...this.photo, ...patch };
    const cam = this.cameraCtl.camera;
    if (patch.fov !== undefined) {
      cam.fov = Math.max(15, Math.min(90, patch.fov));
      cam.updateProjectionMatrix();
    }
    if (patch.exposure !== undefined) this.renderer.toneMappingExposure = Math.max(0.4, Math.min(1.8, patch.exposure));
    this.events.emit('photo', { ...this.photo });
  }

  /** Saves the next frame as a PNG (read right after it is drawn). */
  takePhoto(): void {
    this.photoShot = true;
  }

  private savePhoto(): void {
    const canvas = this.renderer.domElement;
    canvas.toBlob((blob) => {
      if (!blob) return;
      const a = document.createElement('a');
      const d = new Date();
      const p = (n: number) => String(n).padStart(2, '0');
      a.download = `${this.cityName.replace(/[^\p{L}\p{N}]+/gu, '-')}-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.png`;
      a.href = URL.createObjectURL(blob);
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      this.events.emit('toast', { kind: 'success', text: tr('Fotoğraf kaydedildi') });
    }, 'image/png');
  }

  private updateWalk(dt: number): void {
    const w = this.walk!;
    const inp = this.input;
    const { dx, dy } = inp.consume();
    const key = (...codes: string[]) => codes.some((k) => inp.isDown(k));
    w.update(dt, {
      forward: (key('KeyW', 'ArrowUp') ? 1 : 0) - (key('KeyS', 'ArrowDown') ? 1 : 0),
      strafe: (key('KeyD', 'ArrowRight') ? 1 : 0) - (key('KeyA', 'ArrowLeft') ? 1 : 0),
      run: key('ShiftLeft', 'ShiftRight'),
      lookDX: dx,
      lookDY: dy,
      turn: (key('KeyE') ? 1 : 0) - (key('KeyQ') ? 1 : 0),
    });
    const cam = this.cameraCtl.camera;
    w.apply(cam);
    // Systems that follow the camera (trees, building detail, traffic, shadows) see a close-up at the walker.
    const c = this.cameraCtl;
    c.target.set(w.x, w.y - EYE_HEIGHT, w.z);
    c.yaw = w.yaw;
    c.distance = CAMERA.minDistance;
    this.drawAvatar(dt);
    this.emitStreet(dt);
  }

  private pick(x: number, y: number): Vector3 | null {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (w === 0 || h === 0) return null;
    this.ndc.set((x / w) * 2 - 1, -(y / h) * 2 + 1);
    this.raycaster.setFromCamera(this.ndc, this.cameraCtl.camera);
    const ray = this.raycaster.ray;
    const hit = pickGround(
      ray.origin,
      ray.direction,
      (px, pz) => Math.max(WATER_LEVEL, this.world.heightAt(px, pz)),
      20000,
      this.pickResult,
    );
    return hit ? this.pickResult : null;
  }

  private resize(): void {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.renderer.setSize(w, h);
    this.post?.setSize(w, h);
    this.cameraCtl.setAspect(w / h);
  }

  /** Auto quality stepped to another preset: apply its values (only while the preset is 'auto'). */
  private applyQuality(level: QualityLevel): void {
    if (this.settings.graphics.preset !== 'auto') return;
    this.applyGraphics({ ...this.settings.graphics, ...presetValues(level) });
    this.events.emit('settings', this.getSettings());
  }

  /** Applies effective graphics settings to the renderer and scene. */
  private applyGraphics(g: GraphicsSettings, initial = false): void {
    this.settings.graphics = { ...g };
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, g.resolution));
    const shadows = g.shadows !== 'off';
    this.lighting.sun.castShadow = shadows;
    if (shadows) this.lighting.setShadowMapSize(SHADOW_MAP_SIZE[g.shadows as Exclude<typeof g.shadows, 'off'>]);
    this.world.vegetation.setShadows(shadows);
    this.furniture.setShadows(shadows);
    this.world.vegetation.lodDistance = g.vegetationDistance;
    this.vehicles.setMax(g.vehicles);
    this.furniture.setBrightness(g.streetLights);
    this.pedestrians.setMax(g.vehicles);
    this.post.setEnabled(g.bloom);
    this.dayNight.mode = g.dayNight;
    const look = getLook(g.look);
    this.dayNight.look = look;
    this.post.setLook(look);
    inkScaleUniform.value = look.ink;
    sketchUniform.value = look.paper ?? 0;
    if (!initial) this.resize();
  }

  /**
   * Changes graphics settings. Picking a preset copies its values; editing
   * any individual value makes the preset 'custom' (auto quality stops).
   */
  setGraphics(patch: Partial<GraphicsSettings>): void {
    const next = nextGraphics(this.settings.graphics, patch, this.quality.level);
    if (patch.preset && patch.preset !== 'custom') this.quality.setSetting(patch.preset);
    else if (next.preset === 'custom') this.quality.adaptive = false;
    this.applyGraphics(next);
    this.events.emit('settings', this.getSettings());
  }

  setAudio(patch: Partial<AudioSettings>): void {
    this.settings.audio = { ...this.settings.audio, ...patch };
    this.audio.setSettings(this.settings.audio);
    this.events.emit('settings', this.getSettings());
  }

  setGameplay(patch: Partial<GameplaySettings>): void {
    this.settings.gameplay = { ...this.settings.gameplay, ...patch };
    this.applyCameraSettings();
    this.events.emit('settings', this.getSettings());
  }

  private applyCameraSettings(): void {
    if (!this.cameraCtl) return;
    this.cameraCtl.speedScale = this.settings.gameplay.cameraSpeed;
    this.cameraCtl.slow = this.settings.gameplay.slowCamera;
  }

  /** F2: the slow, smooth filming camera on / off. */
  toggleSlowCamera(): void {
    const on = !this.settings.gameplay.slowCamera;
    this.setGameplay({ slowCamera: on });
    this.events.emit('toast', { kind: 'info', text: on ? tr('Yavaş kamera açık (video çekimi için; F2 kapatır)') : tr('Yavaş kamera kapalı') });
  }

  getSettings(): Settings {
    return { graphics: { ...this.settings.graphics }, audio: { ...this.settings.audio }, gameplay: { ...this.settings.gameplay } };
  }

  // ---------------------------------------------------------------- public API (used by the UI)

  get isStarted(): boolean {
    return this.started;
  }

  setTool(id: ToolId): void {
    this.tools.setTool(id);
  }

  /** Citizens react to the city's real state (Kent Sesi). */
  private updateFeed(stats: PopulationStats, demand: Demand): void {
    if (!this.feedPrimed) {
      // A loaded city does not re-announce milestones it passed long ago.
      this.feed.skipMilestonesBelow(stats.total);
      this.feedPrimed = true;
    }
    const fresh = this.feed.update({
      minute: this.sim.gameMinutes,
      stats,
      demand,
      taxRates: { ...this.city.economy.taxRates },
      inDebt: this.city.economy.inDebt,
      spot: (topic) => this.feedSpot(topic),
    });
    if (fresh.length) this.events.emit('feed', { posts: [...this.feed.posts], fresh: fresh.length });
  }

  /** A place in the city that shows a feed topic (the camera goes there when a post is clicked). */
  private feedSpot(topic: string): { x: number; z: number } | null {
    const city = this.city;
    const u = city.utilities;
    const centre = (cells: number[]) => {
      let x = 0;
      let z = 0;
      for (const k of cells) {
        x += ((k % GRID_CELLS) + 0.5) * CELL_SIZE;
        z += (Math.floor(k / GRID_CELLS) + 0.5) * CELL_SIZE;
      }
      return { x: x / Math.max(1, cells.length), z: z / Math.max(1, cells.length) };
    };
    if (topic === 'traffic') {
      const worst = city.traffic.stats.worst[0];
      const e = worst ? city.roads.edges.get(worst.edge) : undefined;
      if (!e) return null;
      const p = e.poly.points[Math.floor(e.poly.points.length / 2)];
      return { x: p.x, z: p.z };
    }
    for (const b of city.buildings.items.values()) {
      const def = getBuilding(b.defId);
      const hit =
        (topic === 'fire' && b.state === 'burning') ||
        (topic === 'abandoned' && b.state === 'abandoned') ||
        (b.state === 'active' &&
          ((topic === 'power' && def.electricity > 0 && !def.utility?.power && !u.power.has(b.id)) ||
            (topic === 'water' && def.water > 0 && !def.utility && !u.water.has(b.id)) ||
            (topic === 'sewage' && def.water > 0 && !def.utility && !u.sewage.has(b.id)) ||
            (topic === 'garbage' && !!b.zone && !city.garbageCollected(b))));
      if (hit) return centre(b.cells);
    }
    return null;
  }

  /** Camera to a feed post's place. */
  focusPoint(x: number, z: number): void {
    this.cameraCtl.focusOn(x, z, 180);
  }

  /** Undoes the last action (buildings, roads, zoning, lines). */
  undo(): void {
    // A road being drawn may start on a junction the undo removes.
    this.tools.road.reset();
    const e = this.city.undo.peekUndo();
    const label = e ? undoLabel(e, nameOfBuilding) : '';
    const err = this.city.undoLast();
    this.events.emit('toast', err ? { kind: 'warning', text: err } : { kind: 'info', text: tr`Geri alındı: ${label}` });
    if (!err) this.events.emit('sfx', 'place');
  }

  redo(): void {
    this.tools.road.reset();
    const e = this.city.undo.peekRedo();
    const label = e ? undoLabel(e, nameOfBuilding) : '';
    const err = this.city.redoLast();
    this.events.emit('toast', err ? { kind: 'warning', text: err } : { kind: 'info', text: tr`Yinelendi: ${label}` });
    if (!err) this.events.emit('sfx', 'place');
  }

  private emitUndoState(): void {
    const u = this.city.undo.peekUndo();
    const r = this.city.undo.peekRedo();
    this.events.emit('undoState', {
      undo: u ? undoLabel(u, nameOfBuilding) : null,
      redo: r ? undoLabel(r, nameOfBuilding) : null,
    });
  }

  setRoadType(id: string): void {
    const t = getRoadType(id);
    if (!isRoadTypeUnlocked(t, this.city.unlockLevel)) {
      this.events.emit('toast', { kind: 'warning', text: tr`${t.name} ${t.unlockPopulation.toLocaleString(LOCALE)} nüfusta açılır.` });
      return;
    }
    if (this.tools.road.setRoadType(id)) this.events.emit('roadType', id);
  }

  setSpeed(speed: GameSpeed): void {
    if (speed === 0) {
      this.togglePause(true);
      return;
    }
    this.sim.speed = speed;
    this.speedBeforePause = speed;
    this.events.emit('speed', { speed, paused: false });
  }

  /** After being removed from office: play on in creative mode (no budget, no removal). */
  continueAsCreative(): void {
    this.city.enableSandbox();
    this.events.emit('dismissed', false);
    this.events.emit('toast', { kind: 'info', text: tr('Yaratıcı modda devam ediyorsunuz') });
    this.togglePause();
  }

  togglePause(forcePause?: boolean): void {
    const paused = this.sim.speed === 0;
    if (paused && !forcePause) {
      this.sim.speed = this.speedBeforePause;
      this.events.emit('speed', { speed: this.sim.speed, paused: false });
    } else if (!paused) {
      this.speedBeforePause = this.sim.speed;
      this.sim.speed = 0;
      this.events.emit('speed', { speed: this.speedBeforePause, paused: true });
    }
  }

  toggleGrid(): void {
    this.gridUser = !this.gridUser;
    this.events.emit('grid', this.gridUser);
  }

  centerCamera(): void {
    this.cameraCtl.resetView();
  }

  focusSelection(): void {
    const sel = this.tools.select.getSelection();
    if (!sel) return;
    if (sel.kind === 'cell') this.cameraCtl.focusOn(sel.cell.worldX, sel.cell.worldZ, 160);
    else if (sel.kind === 'road') this.cameraCtl.focusOn(sel.road.centerX, sel.road.centerZ, Math.max(160, sel.road.length * 1.2));
    else this.cameraCtl.focusOn(sel.building.centerX, sel.building.centerZ, 140);
  }

  setTrafficMode(mode: TrafficToolMode): void {
    this.tools.traffic.setMode(mode);
  }

  setDemolishFilter(filter: DemolishFilter): void {
    this.tools.demolish.setFilter(filter);
  }

  /** Height the road tool builds at (m above the ground). */
  setRoadElevation(m: number): void {
    this.tools.road.setElevation(m);
  }

/** Bus network summary for the panel. */
  /** Metro lines, riders and money; the airport's passengers. */
  private emitMetro(): void {
    const m = this.city.metro;
    const pos = (id: number) => this.city.stationPos(id);
    let stations = 0;
    for (const b of this.city.buildings.items.values()) if (b.defId === METRO_STATION_ID) stations++;
    this.events.emit('metro', {
      ridersPerDay: m.ridersPerDay,
      faresPerDay: m.ridersPerDay * METRO_FARE,
      upkeepPerDay: m.upkeepPerDay(pos),
      stations,
      lines: [...m.lines.values()].map((l) => {
        const st = m.lineStats.get(l.id);
        return { id: l.id, name: l.name, color: l.color, stations: l.stations.length, active: l.stations.filter((s) => pos(s)).length, km: Metro.length(l.stations.map(pos)) / 1000, riders: st?.riders ?? 0, capacity: st?.capacity ?? 0 };
      }),
      airport: this.city.airport ? { ...this.city.airport } : null,
    });
  }

  /** Metro tool: dig the line through the picked stations / start over / close a line. */
  buildMetroLine(): void {
    this.tools.metro.build();
  }

  clearMetroPick(): void {
    this.tools.metro.clear();
  }

  removeMetroLine(id: number): void {
    const refund = this.city.removeMetroLine(id);
    this.events.emit('toast', { kind: 'info', text: tr`Metro hattı kapatıldı (+₺${refund.toLocaleString(LOCALE)} geri)` });
    this.emitMetro();
  }

  private emitTransit(): void {
    const t = this.city.transit;
    this.events.emit('transit', {
      stops: t.stops.size,
      ridersPerDay: t.ridersPerDay,
      faresPerDay: t.ridersPerDay * FARE,
      upkeepPerDay: t.busCount * BUS_DAILY_UPKEEP,
      buses: t.busCount,
      depotCapacity: this.city.busDepotCapacity(),
      lines: [...t.lines.values()].map((l) => {
        const st = t.lineStats.get(l.id);
        const r = t.route(l);
        return { id: l.id, name: l.name, color: l.color, stops: l.stops.length, buses: l.buses, running: st?.running ?? t.running(l), transfers: st?.transfers ?? 0, riders: st?.riders ?? 0, capacity: (st?.running ?? l.buses) * BUS_DAILY_CAPACITY, km: r.length / 1000, ok: r.ok };
      }),
    });
  }

  /** Petitions for the HUD (days left counted from now). */
  private emitPetitions(): void {
    const p = this.city.petitions;
    const now = this.sim.gameMinutes;
    const view = (x: Petition): PetitionView => ({ id: x.id, author: x.author, text: x.text, ask: NEED_TEXT[x.need].ask, state: x.state, daysLeft: Math.max(0, (x.deadline - now) / 1440) });
    const open = p.open;
    this.events.emit('petitions', {
      open: open ? view(open) : null,
      promised: p.promised.map(view),
      recent: p.list.filter((x) => x.state !== 'open' && x.state !== 'promised').slice(-5).reverse().map(view),
      trust: p.trust,
      happiness: p.happinessTerm(),
    });
  }

  /** Answers the open petition: a promise (to keep within days) or a refusal. */
  answerPetition(id: number, promise: boolean): void {
    const p = this.city.petitions;
    const ok = promise ? p.promise(id, this.sim.gameMinutes) : p.refuse(id, this.sim.gameMinutes);
    if (ok) this.events.emit('sfx', promise ? 'place' : 'demolish');
  }

  /** Camera to the home behind a petition. */
  focusPetition(id: number): void {
    const x = this.city.petitions.list.find((q) => q.id === id);
    if (x) this.cameraCtl.focusOn(x.x, x.z, 140);
  }

  setTransitMode(mode: 'stop' | 'line' | 'edit', editLine: number | null = null): void {
    this.tools.transit.setMode(mode, editLine);
  }

  setLineBuses(id: number, n: number): void {
    const l = this.city.transit.lines.get(id);
    if (!this.city.setLineBuses(id, n) && l && n > l.buses) this.events.emit('toast', { kind: 'error', text: this.city.busFleetError(n - l.buses) ?? tr('Otobüs alınamadı') });
  }

  renameBusLine(id: number, name: string): void {
    this.city.renameBusLine(id, name);
  }

  /** Gives a line the next colour of the palette. */
  cycleLineColor(id: number): void {
    const l = this.city.transit.lines.get(id);
    if (!l) return;
    const k = LINE_COLORS.indexOf(l.color);
    this.city.recolorBusLine(id, LINE_COLORS[(k + 1) % LINE_COLORS.length]);
  }

  /** Opens the services picker on the bus depot. */
  placeBusDepot(): void {
    this.setTool('services');
    this.setBuildingType(DEPOT_ID);
  }

  removeBusLine(id: number): void {
    this.city.removeBusLine(id);
  }

/** The green arrow: upgrade a building now, for a price. */
  upgradeBuilding(id: number): void {
    const err = this.citySim.upgradeNow(id);
    this.events.emit('toast', err ? { kind: 'error', text: err } : { kind: 'success', text: tr('Bina yükseltildi') });
    if (!err) {
      this.events.emit('sfx', 'upgrade');
      this.refreshOverlays();
      this.tools.select.revalidate();
    }
  }

  setPaintTool(patch: Partial<PaintToolState>): void {
    this.tools.paint.setState(patch);
  }

  setFieldTool(patch: Partial<FieldToolState>): void {
    this.tools.field.setState(patch);
  }

  setDecorTool(patch: Partial<DecorToolState>): void {
    this.tools.decor.setState(patch);
  }

  setTerrainTool(patch: Partial<TerrainToolState>): void {
    this.tools.terrain.setState(patch);
  }

  setRoadSurface(s: RoadSurface): void {
    this.tools.road.setSurface(s);
  }

  /** Bridge model new roads over water are built as (false: not unlocked yet). */
  setRoadBridge(b: BridgeStyle): boolean {
    return this.tools.road.setBridge(b);
  }

  /** Road tool in renew mode with the parking street: the street clicked gets parking lanes on both sides. */
  startParkingLane(): void {
    this.setTool('road');
    this.setRoadType('parking_street');
    this.setRoadMode('upgrade');
    this.events.emit('toast', { kind: 'info', text: tr('Park şeridi eklemek istediğiniz sokağa tıklayın') });
  }

  setRoadMode(mode: RoadMode): void {
    this.tools.road.setMode(mode);
    this.events.emit('roadMode', mode);
  }

  setBuildingType(id: string): void {
    const t = this.tools.activeId;
    const tool = t === 'power' ? this.tools.power : t === 'water' ? this.tools.water : t === 'services' ? this.tools.services : this.tools.building;
    tool.setBuildingType(id);
    this.events.emit('buildingType', tool.buildingType);
  }

  /** User-selected info layer (a tool may temporarily show its own). */
  setInfoLayer(layer: InfoLayerId | null): void {
    this.userLayer = layer;
    this.applyLayer();
  }

  private applyLayer(): void {
    const layer = this.toolLayer ?? this.userLayer;
    this.infoView.set(layer);
    this.trafficOverlay.setVisible(layer === 'traffic');
    this.pipeRenderer.setVisible(layer === 'water' || layer === 'sewage');
    this.events.emit('infoLayer', layer);
  }

  private refreshOverlays(): void {
    this.infoView.refresh();
    this.refreshLighting();
    this.trafficOverlay.refresh();
    const total = this.citySim.stats?.total ?? 0;
    this.problemIcons.refresh(
      total > 300,
      (id) => {
        const b = this.city.buildings.items.get(id);
        return !!b && this.city.roadAccessOf(b);
      },
      (id) => {
        const b = this.city.buildings.items.get(id);
        return !!b && this.citySim.canUpgrade(b);
      },
    );
  }

  private roadInfo(id: number): RoadInfo | null {
    const g = this.city.roads;
    const e = g.edges.get(id);
    if (!e) return null;
    const t = getRoadType(e.typeId);
    const mid = e.poly.points[Math.floor(e.poly.points.length / 2)];
    return {
      id,
      typeId: t.id,
      name: t.name,
      length: e.length,
      lanes: t.lanes,
      oneWay: t.oneWay,
      width: t.width,
      capacity: t.capacity,
      speedKmh: t.speedKmh,
      weeklyMaintenance: Math.round(e.length * t.maintenancePerMeter),
      cost: Math.round(e.cost),
      degreeA: g.nodes.get(e.a)?.edges.length ?? 0,
      degreeB: g.nodes.get(e.b)?.edges.length ?? 0,
      centerX: mid.x,
      centerZ: mid.z,
      traffic: (() => {
        const tr = this.city.traffic.edgeTraffic(id);
        return tr ? { forward: tr.forward, backward: tr.backward, ratio: tr.ratio, speedKmh: tr.speedKmh } : null;
      })(),
    };
  }

  private buildingInfo(id: number): BuildingInfo | null {
    const b = this.city.buildings.items.get(id);
    if (!b) return null;
    const def = getBuilding(b.defId);
    return {
      id,
      defId: def.id,
      name: def.name,
      category: BUILDING_CATEGORY_LABEL[def.category],
      styleName: def.spec ? ARCH_STYLE_DEFS[b.style ?? 'modern'].name : undefined,
      wealthName: def.zone === ZoneType.Residential ? WEALTH_LABEL[def.wealth ?? 2] : undefined,
      heightLimit: b.zone && this.city.districtHeight[b.j * GRID_CELLS + b.i] ? HEIGHT_LABEL[this.city.districtHeight[b.j * GRID_CELLS + b.i]] : undefined,
      w: b.w,
      d: b.d,
      cost: b.cost,
      maintenance: def.maintenance,
      workers: def.workers,
      residents: def.residents,
      electricity: def.electricity,
      water: def.water,
      pollution: def.pollution,
      roadAccess: this.city.roadAccessOf(b),
      yard: yardInfo(this.city.yardOf(b.id)),
      centerX: (b.i + b.w / 2) * CELL_SIZE + (b.ox ?? 0),
      centerZ: (b.j + b.d / 2) * CELL_SIZE + (b.oz ?? 0),
      zone: b.zone,
      level: b.level,
      state: b.state,
      progress: b.progress,
      occupants: b.occupants,
      capacity: buildingCapacity(def),
      landValue: Math.round(this.city.landValue.averageOver(b.cells, this.city.landValue.value)),
      groundPollution: Math.round(this.city.landValue.averageOver(b.cells, this.city.landValue.pollution)),
      happiness: b.zone === ZoneType.Residential ? Math.round(this.city.population.households.get(id)?.happiness ?? 0) : null,
      levelBlockers: this.citySim.levelBlockers(b),
      upgradePrice: this.citySim.canUpgrade(b) ? this.citySim.upgradePrice(b) : null,
      dailyTax: b.zone ? (this.citySim.buildingTax.get(id) ?? 0) : null,
      ...this.serviceInfo(b.id),
    };
  }

  private serviceInfo(id: number) {
    const b = this.city.buildings.items.get(id)!;
    const def = getBuilding(b.defId);
    const u = this.city.utilities;
    const consumer = !def.utility;
    const coverage: Partial<Record<(typeof SERVICE_KINDS)[number], number>> = {};
    if (b.zone) for (const k of SERVICE_KINDS) coverage[k] = this.city.services.average(k, b.cells);
    const infra: { label: string; value: string }[] = [];
    const s = u.stats;
    if (def.utility?.power) infra.push({ label: tr('Üretim'), value: `${(def.utility.power / 1000).toFixed(1)} MW` }, { label: tr('Şehir tüketimi'), value: `${(s.powerServed / 1000).toFixed(1)} / ${(s.powerProduced / 1000).toFixed(1)} MW` });
    if (def.utility?.water) infra.push({ label: tr('Su üretimi'), value: tr`${def.utility.water} m³/gün` }, { label: tr('Şehir tüketimi'), value: `${Math.round(s.waterServed)} / ${s.waterProduced} m³` });
    if (def.utility?.sewage) infra.push({ label: tr('Arıtma kapasitesi'), value: tr`${def.utility.sewage} m³/gün` }, { label: tr('Toplanan atık su'), value: `${Math.round(s.sewageServed)} m³` });
    if ((def.utility?.water || def.utility?.sewage) && u.pipeNetwork[b.cells[0]] < 0) {
      const near = b.cells.some((k) => u.pipeNetwork[k] >= 0);
      if (!near) infra.push({ label: tr('Boru bağlantısı'), value: tr('Yok — sokağa bağlayın ya da boru döşeyin') });
    }
    if (def.garbage) {
      const g = this.city.garbage.stats;
      infra.push({ label: tr('Bertaraf'), value: tr`günde ${def.garbage.rate} t` }, { label: tr('Şehrin çöpü'), value: tr`${g.collected.toFixed(1)} t toplanıyor / ${g.capacity} t kapasite` });
      if (def.garbage.storage) {
        const used = this.city.garbage.fill.get(id) ?? 0;
        infra.push({ label: tr('Doluluk'), value: tr`${Math.round(used).toLocaleString(LOCALE)} / ${def.garbage.storage.toLocaleString(LOCALE)} t (%${Math.round((used / def.garbage.storage) * 100)})${used >= def.garbage.storage ? tr(' — doldu') : ''}` });
      }
    }
    const load = this.city.services.loads.get(id);
    if (def.service) {
      infra.push({ label: tr('Kapsama yarıçapı'), value: `${def.service.radius * CELL_SIZE} m` });
      if (load) infra.push({ label: def.service.kind.includes('ducation') ? tr('Öğrenci') : tr('Hizmet verilen'), value: `${Math.round(load.served)} / ${load.capacity}` }, { label: tr('Etkinlik'), value: tr`%${Math.round(load.effectiveness * 100)}` });
    }
    const hh = this.city.population.households.get(id);
    return {
      utilities: {
        power: consumer && def.electricity > 0 ? u.power.has(id) : null,
        water: consumer && def.water > 0 ? u.water.has(id) : null,
        sewage: consumer && def.water > 0 ? u.sewage.has(id) : null,
      },
      coverage,
      health: hh ? Math.round(hh.health) : null,
      crime: Math.round(this.city.services.crimeAt(b.cells)),
      infra,
      noise: Math.round(this.city.landValue.averageOver(b.cells, this.city.landValue.noise)),
      commuteMinutes: (() => {
        const c = this.city.traffic.commute.get(id);
        return c === undefined ? null : Number.isFinite(c) ? c / 60 : Infinity;
      })(),
      ...this.buildingExtras(b),
      shape: this.shapeInfo(b),
    };
  }

  /** Travel mode, home parking, what an upgrade brings, heritage, a resident's words (building panel). */
  private buildingExtras(b: PlacedBuilding): Pick<BuildingInfo, 'travel' | 'parking' | 'upgradeGain' | 'heritage' | 'quote'> {
    const def = getBuilding(b.defId);
    const home = def.residents > 0 && !!b.zone;
    const hh = home ? this.city.population.households.get(b.id) : undefined;
    let travel: BuildingInfo['travel'] = null;
    let parking: BuildingInfo['parking'] = null;
    if (home && hh && b.occupants > 0) {
      const { families, cars } = homeCars(def, b, hh);
      const ts = this.city.transitShareOf(b.id);
      const transit = Math.min(1, ts.work);
      const metro = ts.bus + ts.metro > 0 ? (transit * ts.metro) / (ts.bus + ts.metro) : 0;
      const bus = transit - metro;
      const car = carShare(cars, Math.max(1, hh.ages[2]), families).work * (1 - transit);
      travel = { car, bus, metro, walk: Math.max(0, 1 - car - transit) };
      const at = this.city.traffic.attach(b);
      const street = at ? this.city.parking.edges.get(at.edge) : undefined;
      parking = { cars: Math.round(cars), streetSpaces: Math.round(street?.publicSpaces ?? 0), streetParked: Math.round(street?.parked ?? 0), illegal: Math.round(street?.illegal ?? 0), unmet: Math.round(street?.unmet ?? 0) };
    }
    let upgradeGain: BuildingInfo['upgradeGain'] = null;
    const price = this.citySim.canUpgrade(b) ? this.citySim.upgradePrice(b) : null;
    if (price !== null) {
      const next = this.citySim.nextTemplatesOf(b);
      const per = (d: typeof def) => d.residents + d.workers;
      const more = next.length ? next.reduce((s, d) => s + per(d), 0) / next.length - per(def) : 0;
      const taxNow = this.citySim.buildingTax.get(b.id) ?? 0;
      const taxNext = b.occupants > 0 ? taxNow * (1 + Math.max(0, more) / Math.max(1, b.occupants)) : taxNow;
      upgradeGain = { occupants: Math.round(more), taxNow, taxNext, paybackDays: taxNext > taxNow ? Math.ceil(price / (taxNext - taxNow)) : null };
    }
    return { travel, parking, upgradeGain, heritage: !!b.heritage, quote: residentQuote(b, home, this.city, parking) };
  }

  /** What hand-shaping a growable offers (building panel). */
  private shapeInfo(b: PlacedBuilding): BuildingInfo['shape'] {
    const def = getBuilding(b.defId);
    if (!b.zone || !def.spec || b.state !== 'active' || b.heritage) return null;
    const { shape } = parseShaped(b.defId);
    const [w, d] = def.footprint;
    const opt = (c: BuildingShape) => {
      const p = this.city.planReshape(b.id, c);
      return { price: p?.price ?? 0, capacity: p?.capacity ?? 0, error: p ? p.error : tr('Bina yok') };
    };
    return {
      floors: def.spec.floors,
      variant: shape.variant ?? 0,
      variants: PROCEDURAL_VARIANTS,
      size: [w, d],
      wings: shape.wings ?? null,
      options: {
        floorsUp: opt({ floors: def.spec.floors + 1 }),
        floorsDown: opt({ floors: def.spec.floors - 1 }),
        wider: opt({ size: [w + 1, d] }),
        narrower: opt({ size: [w - 1, d] }),
        deeper: opt({ size: [w, d + 1] }),
        shallower: opt({ size: [w, d - 1] }),
        wingsL: opt({ wings: 'L' }),
        wingsT: opt({ wings: 'T' }),
        wingsU: opt({ wings: 'U' }),
        noWings: opt({ wings: undefined }),
      },
    };
  }

  /** Reshapes a growable by hand: storeys, look, lot size, wings. */
  reshapeBuilding(id: number, change: BuildingShape): void {
    const err = this.city.reshapeBuilding(id, change);
    this.events.emit('toast', err ? { kind: 'error', text: err } : { kind: 'success', text: tr('Bina yeniden biçimlendirildi') });
    if (!err) {
      this.refreshOverlays();
      this.tools.select.revalidate();
    }
  }

  /** Declares a growable a heritage site, or lifts it. */
  toggleHeritage(id: number): void {
    const b = this.city.buildings.items.get(id);
    if (!b || !b.zone) return;
    this.city.buildings.replace(id, { heritage: !b.heritage });
    this.events.emit('toast', { kind: 'info', text: b.heritage ? tr('Sit alanı ilan edildi: bina korunuyor') : tr('Sit alanı kaldırıldı') });
    this.tools.select.revalidate();
  }


  private emitEconomy(): void {
    const e = this.city.economy;
    const us = this.city.utilities.stats;
    const free = surplus(us);
    const sold = this.city.exports.sold(us);
    this.events.emit(
      'exports',
      EXPORTS.map((d) => ({ kind: d.kind, name: d.name, unit: d.unit, offered: this.city.exports.offered[d.kind], surplus: free[d.kind], sold: sold[d.kind], income: (sold[d.kind] / 1000) * d.pricePerThousand, max: d.max, step: d.step, pricePerThousand: d.pricePerThousand })),
    );
    this.events.emit('economy', {
      balance: this.city.treasury.balance,
      taxRates: { ...e.taxRates },
      rates: { ...e.rates },
      projectedDaily: e.projectedDailyNet(),
      today: { ...e.today, lines: { ...e.today.lines } },
      history: e.history.map((d) => ({ ...d, lines: { ...d.lines } })),
      loans: e.loans.map((l) => ({ ...l })),
      inDebt: e.inDebt,
      daysInDebt: e.daysInDebt,
      decrees: this.city.decrees.view(this.sim.gameMinutes / 1440, this.city.population.totals().total),
      funding: FUNDED.map((f) => ({ ...f, percent: this.city.decrees.funding.get(f.kind) ?? 100 })),
    });
  }

  /** Issues one of the mayor's decrees (see Decrees). */
  issueDecree(id: string): void {
    const err = this.city.decrees.issue(id, this.sim.gameMinutes / 1440, this.city.population.totals().total, (amount) => this.city.treasury.spend(amount, 'buildings'));
    if (err) this.events.emit('toast', { kind: 'error', text: err });
    else {
      this.events.emit('sfx', 'milestone');
      this.events.emit('toast', { kind: 'success', text: tr('Ferman ilan edildi: ') + (DECREES.find((d) => d.id === id)?.name ?? id) });
    }
    this.emitEconomy();
  }

  /** Sets a service's budget (50–150 %): its capacity and upkeep follow. */
  setFunding(kind: ServiceKind, percent: number): void {
    this.city.decrees.setFunding(kind, percent);
    this.citySim.refreshFields();
    this.emitEconomy();
  }

  /** How much of a utility to offer the neighbouring towns a day. */
  setExport(kind: ExportKind, amount: number): void {
    this.city.exports.set(kind, amount);
    this.emitEconomy();
  }

  setTaxRate(kind: TaxKind, value: number): void {
    this.city.economy.setTax(kind, value);
    this.emitEconomy();
  }

  takeLoan(offerId: string): void {
    const loan = this.city.economy.takeLoan(offerId);
    this.events.emit('toast', loan ? { kind: 'success', text: tr`Kredi alındı: +₺${loan.amount.toLocaleString(LOCALE)}` } : { kind: 'warning', text: tr('En fazla 2 kredi alınabilir') });
    this.emitEconomy();
  }

  repayLoan(id: number): void {
    if (!this.city.economy.repayLoan(id)) this.events.emit('toast', { kind: 'warning', text: tr('Krediyi kapatmak için bütçe yetersiz') });
    this.emitEconomy();
  }

  setZoneTool(patch: Partial<ZoneToolState>): void {
    if (patch.style && !this.city.styleAllowed(patch.style)) {
      this.events.emit('toast', { kind: 'warning', text: tr`${ARCH_STYLE_DEFS[patch.style].name} stili ${styleOpensAt(this.city.career!.mainStyle, patch.style).toLocaleString(LOCALE)} nüfusta açılır` });
      return;
    }
    this.tools.zone.setState(patch);
    if (patch.style) this.tools.building.setStyle(patch.style);
  }

  private emitCityStats(): void {
    const s = this.city.stats();
    this.events.emit('cityStats', {
      roadLength: s.totalLength,
      roadSegments: s.edges,
      junctions: s.junctions,
      deadEnds: s.deadEnds,
      buildings: s.buildings,
      spentRoads: s.spentRoads,
      spentBuildings: s.spentBuildings,
    });
  }

  focusWorldPoint(x: number, z: number): void {
    this.cameraCtl.focusOn(Math.min(Math.max(x, 0), WORLD_SIZE), Math.min(Math.max(z, 0), WORLD_SIZE));
  }

  clearSelection(): void {
    this.tools.select.clearSelection();
  }

  setQuality(setting: QualitySetting): void {
    this.setGraphics({ preset: setting });
  }

  dispose(): void {
    this.groundCover?.dispose();
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.resizeObs?.disconnect();
    this.input?.dispose();
    this.renderer?.domElement.removeEventListener('pointerdown', this.unlockAudio);
    this.renderer?.domElement.removeEventListener('webglcontextlost', this.onContextLost);
    window.removeEventListener('keydown', this.unlockAudio);
    this.audio.dispose();
    this.furniture?.dispose();
    this.dayNight?.dispose();
    this.post?.dispose();
    this.thumbs?.dispose();
    this.roadRenderer?.dispose();
    this.bridges?.dispose();
    this.powerLineRenderer?.dispose();
    this.pipeRenderer?.dispose();
    this.pedestrians?.dispose();
    this.buildingRenderer?.dispose();
    this.zoneOverlay?.dispose();
    this.decor?.dispose();
    this.transitRenderer?.dispose();
    this.trafficOverlay?.dispose();
    this.trafficControls?.dispose();
    this.vehicles?.dispose();
    this.world?.dispose();
    this.sky?.dispose();
    this.renderer?.dispose();
    this.renderer?.domElement.remove();
    this.events.clear();
  }
}
