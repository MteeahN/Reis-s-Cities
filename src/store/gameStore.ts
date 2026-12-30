import type { ArchStyle } from '../game/data/styles';
import type { PhotoSettings, StreetView } from '../game/core/events';
import type { MetroToolState, MetroView } from '../game/core/events';
import type { FarmStats } from '../game/systems/Farms';
import { create } from 'zustand';
import type { StoryView } from '../game/systems/Story';
import type { StoryDef } from '../game/data/stories';
import type { CareerView } from '../game/core/events';
import type { ChallengeView } from '../game/systems/Challenge';
import type { ChallengeDef } from '../game/data/challenges';
import type { CoverKind, MapKind } from '../game/data/maps';
import { STARTING_BUDGET, type GameSpeed } from '../game/core/config';
import type {
  BuildingPlanView,
  CameraState,
  CityStats,
  DemolishTarget,
  EconomyStats,
  LinePlanView,
  PerfStats,
  RoadMode,
  RoadPlanView,
  Selection,
  ToastKind,
  ToolId,
  WorldSummary,
  ZoneToolState,
  DemolishFilter,
  TrafficToolState,
  TerrainToolState,
  PaintToolState, FieldToolState,
  TransitToolState,
  TransitView,
  DecorToolState,
  PetitionsView,
  ExportRow,
  GameEvents,
} from '../game/core/events';
import type { PopulationStats } from '../game/simulation/CitySimulation';
import type { Demand } from '../game/simulation/Demand';
import type { QualitySetting } from '../game/rendering/QualityManager';
import { loadSettings, type Settings } from '../game/core/settings';
import type { InfoLayerId } from '../game/rendering/InfoLayers';
import type { CellInfo } from '../game/world/WorldGrid';
import type { CitySaveData, SaveMeta } from '../game/save/CitySave';
import type { AchievementView } from '../game/systems/Achievements';
import type { FeedPost } from '../game/systems/CitizenFeed';
import type { Advice } from '../game/systems/Advisors';
import type { RoadSurface } from '../game/data/roads';
import type { BridgeStyle } from '../game/data/bridges';
import type { StatsSample } from '../game/systems/StatsHistory';
import { tr } from '../i18n';

export type Screen = 'menu' | 'loading' | 'playing' | 'error';

export interface Toast {
  id: number;
  kind: ToastKind;
  text: string;
}

/**
 * UI-facing state. The engine pushes into it via the bridge; components
 * subscribe with narrow selectors so a clock tick only re-renders the clock.
 */
export interface GameUIState {
  screen: Screen;
  cityName: string;
  seedText: string;
  loading: { fraction: number; label: string };
  error: string | null;

  speed: GameSpeed;
  paused: boolean;
  minutes: number;
  budget: number;
  tool: ToolId;
  roadType: string;
  roadElevation: number;
  roadSurface: RoadSurface;
  roadBridge: BridgeStyle;
  roadMode: RoadMode;
  buildingType: string;
  grid: boolean;
  undoState: { undo: string | null; redo: string | null };
  cityLevel: { level: number; xp: number; base: number; next: number | null };
  hover: CellInfo | null;
  selection: Selection | null;
  roadPlan: RoadPlanView | null;
  buildingPlan: BuildingPlanView | null;
  demolishTarget: DemolishTarget | null;
  demolishFilter: DemolishFilter;
  trafficTool: TrafficToolState;
  terrainTool: TerrainToolState;
  paintTool: PaintToolState;
  fieldTool: FieldToolState;
  metroTool: MetroToolState;
  metro: MetroView | null;
  farms: FarmStats | null;
  transitTool: TransitToolState;
  transit: TransitView;
  decorTool: DecorToolState;
  cityStats: CityStats | null;
  zoneTool: ZoneToolState;
  demand: Demand;
  population: PopulationStats | null;
  maxPopulation: number;
  /** Running city is in sandbox mode. */
  sandbox: boolean;
  /** Main-menu choice for the next new city. */
  newSandbox: boolean;
  /** Ready-made map and starting ground cover for a new city. */
  newMap: MapKind;
  newCover: CoverKind;
  economy: EconomyStats | null;
  linePlan: LinePlanView | null;
  infoLayer: InfoLayerId | null;
  layersOpen: boolean;
  perf: PerfStats | null;
  camera: CameraState | null;
  world: WorldSummary | null;
  toasts: Toast[];
  helpOpen: boolean;
  settingsOpen: boolean;
  qualitySetting: QualitySetting;
  /** Graphics/audio settings (persisted in localStorage). */
  settings: Settings;
  leftPanelOpen: boolean;

  /** Save slots in browser storage (newest first). */
  saves: SaveMeta[];
  savesLoaded: boolean;
  /** False when the browser offers no IndexedDB (saves last only this session). */
  storagePersistent: boolean;
  /** A city chosen in the load menu, handed to the engine on start. */
  pendingLoad: CitySaveData | null;
  /** Manual save slot of the running city ("Kaydet" overwrites it). */
  currentSlot: string | null;
  saving: boolean;
  lastSavedAt: number | null;
  achievements: AchievementView[];
  history: StatsSample[];
  /** Open HUD popup (achievements, statistics or the citizens' feed). */
  popup: 'achievements' | 'stats' | 'feed' | 'advisors' | null;
  advice: Advice[];
  petitions: PetitionsView;
  exports: ExportRow[];
  walking: boolean;
  street: StreetView | null;
  photo: PhotoSettings | null;
  dismissed: boolean;
  challenge: ChallengeView | null;
  story: StoryView | null;
  career: CareerView | null;
  /** A story or a career a new city is started as (from the menu). */
  newStory: { def: StoryDef; hard: boolean } | null;
  newCareer: { mainStyle: ArchStyle } | null;
  /** The challenge a new city is started as (from the menu). */
  newChallenge: ChallengeDef | null;
  follow: GameEvents['follow'];
  feed: FeedPost[];
  /** Feed posts that arrived since the feed was last opened. */
  feedUnread: number;

  set: (partial: Partial<GameUIState>) => void;
  pushToast: (kind: ToastKind, text: string) => void;
  dismissToast: (id: number) => void;
}

let toastId = 0;

export const INITIAL_GAME_STATE = {
  speed: 1 as GameSpeed,
  paused: false,
  minutes: 0,
  budget: STARTING_BUDGET,
  tool: 'select' as ToolId,
  roadType: 'street',
  roadElevation: 0,
  roadSurface: 'asphalt' as RoadSurface,
  roadBridge: 'beam' as BridgeStyle,
  roadMode: 'straight' as RoadMode,
  buildingType: 'city_hall',
  hover: null,
  selection: null,
  roadPlan: null,
  buildingPlan: null,
  demolishTarget: null,
  demolishFilter: 'all' as DemolishFilter,
  trafficTool: { mode: 'oneway', target: null } as TrafficToolState,
  terrainTool: { op: 'raise', size: 'M', strength: 0.5 } as TerrainToolState,
  paintTool: { paint: 1, radius: 4 } as PaintToolState,
  fieldTool: { crop: 1 } as FieldToolState,
  metroTool: { picked: [], length: 0, cost: 0, error: null } as MetroToolState,
  metro: null as MetroView | null,
  farms: null as FarmStats | null,
  transitTool: { mode: 'stop', draft: [], editLine: null, hint: null } as TransitToolState,
  transit: { stops: 0, ridersPerDay: 0, faresPerDay: 0, upkeepPerDay: 0, buses: 0, depotCapacity: 0, lines: [] } as TransitView,
  decorTool: { defId: 'bench', rot: 0, error: null, mode: 'single', spacing: 0, density: 4, mirror: 'none', mirrorAt: null } as DecorToolState,
  cityStats: null,
  zoneTool: { zone: 1, mode: 'fill', brush: 1, depth: 4, style: 'modern', wealth: 0, height: 0, kind: 0 } as ZoneToolState,
  demand: { residential: 70, commercial: 0, industrial: 0, office: 0 } as Demand,
  population: null as PopulationStats | null,
  maxPopulation: 0,
  sandbox: false,
  economy: null as EconomyStats | null,
  linePlan: null as LinePlanView | null,
  infoLayer: null as InfoLayerId | null,
  layersOpen: false,
  perf: null,
  camera: null,
  world: null,
  saving: false,
  lastSavedAt: null as number | null,
  achievements: [] as AchievementView[],
  history: [] as StatsSample[],
  popup: null as GameUIState['popup'],
  feed: [] as FeedPost[],
  feedUnread: 0,
  advice: [] as Advice[],
  exports: [] as ExportRow[],
  walking: false,
  street: null,
  photo: null,
  dismissed: false,
  challenge: null,
  story: null,
  career: null,
  follow: null,
  petitions: { open: null, promised: [], recent: [], trust: 0, happiness: 0 } as PetitionsView,
};

export const useGameStore = create<GameUIState>((set) => ({
  screen: 'menu',
  cityName: tr('Yeni Şehir'),
  seedText: '',
  newSandbox: false,
  newMap: 'river',
  newCover: 'natural',
  newChallenge: null,
  newStory: null,
  newCareer: null,
  loading: { fraction: 0, label: '' },
  error: null,
  ...INITIAL_GAME_STATE,
  grid: false,
  undoState: { undo: null, redo: null },
  cityLevel: { level: 1, xp: 0, base: 0, next: 30 },
  toasts: [],
  helpOpen: false,
  settingsOpen: false,
  qualitySetting: 'auto',
  settings: loadSettings(),
  leftPanelOpen: true,
  saves: [],
  savesLoaded: false,
  storagePersistent: true,
  pendingLoad: null,
  currentSlot: null,

  set: (partial) => set(partial),
  pushToast: (kind, text) => {
    const id = ++toastId;
    set((s) => ({ toasts: [...s.toasts.slice(-3), { id, kind, text }] }));
    setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), 4200);
  },
  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));
