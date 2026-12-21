/* SPDX-License-Identifier: GPL-3.0-only */
import type {
  BranchFlowStatus,
  DungeonIconCategory,
  EventMapFamily,
  Scene0DayStatus,
  Scene0FilmStatus,
  SceneLayerId,
  SingleRaidClearStatus,
  SingleRaidIconType,
  SingleRaidStatus,
  SingleRaidType,
  StoryRaidAttribute,
  StoryRaidBattleState,
} from './constants';

/**
 * Defensive normalizer for legacy CN localization strings leaking across the JS->Native bridge
 * (e.g. "已通关" -> "CLEAR"), plus whitespace trimming.
 */
export function normalizeMapStatus(raw: unknown): string {
  if (typeof raw !== 'string') {
    return raw == null ? '' : String(raw).trim();
  }
  const trimmed = raw.trim();
  if (trimmed === '已通关') {
    return 'CLEAR';
  }
  return trimmed;
}

export interface Point2D {
  x: number;
  y: number;
}

export interface Size2D {
  width: number;
  height: number;
}

export interface SafeScreenRect {
  readonly minX: number;
  readonly minBottomY: number;
  readonly maxRightMargin: number;
  readonly minTopY: number;
}

export interface Rect2D {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ViewportSnapshot {
  visibleWidth: number;
  visibleHeight: number;
  contentWidth: number;
  contentHeight: number;
  baseScale: number;
  scale: number;
  scalePercent: number;
  scrollX: number;
  scrollY: number;
  shiftedForDrawer: boolean;
}

export interface StraightEdge {
  fromId: number | string;
  toId: number | string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  length: number;
  angleRad: number;
  angleDeg: number;
}

export type BranchPortDir = 0 | 1 | 2 | 3; // 0=RIGHT, 1=DOWN, 2=LEFT, 3=UP
export type BranchEdgePattern = 'straight' | 'z_bend' | 'u_bend';

export interface BranchOrthogonalEdge {
  fromId: number;
  toId: number;
  startDir: BranchPortDir;
  endDir: BranchPortDir;
  pattern: BranchEdgePattern;
  points: Point2D[];
  outlineLayer: { zOrder: 2; strokeDeltaPx: 8; points: Point2D[] };
  fillLayer: { zOrder: 3; strokeDeltaPx: 4; points: Point2D[] };
  capArrowLayer: {
    zOrder: 4;
    startCap: Point2D;
    endCap: Point2D;
    arrowAngleDeg: number;
  };
}

export type PointerPhase = 'begin' | 'move' | 'end' | 'cancel';

export interface NativeCallbackEvent {
  /** 'zero_arg' => nativeCallback(), 'string' => nativeCallback("..."), 'json' => nativeCallback({...}) */
  kind: 'zero_arg' | 'string' | 'json';
  payload?: string | Record<string, unknown>;
  sourceCode: number;
  layerId: SceneLayerId;
  family: EventMapFamily;
}

export interface EngineSideEffectEvent {
  type: 'se';
  seId: number;
  reason: string;
}

export interface DispatchOutcome {
  handled: boolean;
  layerId?: SceneLayerId;
  family?: EventMapFamily;
  callbacks: NativeCallbackEvent[];
  sideEffects: EngineSideEffectEvent[];
}

export interface LayerSlotEntry<TState = unknown> {
  layerId: SceneLayerId;
  family: EventMapFamily;
  visible: boolean;
  enabled: boolean;
  zRank: number;
  pushOrder: number;
  overlayAboveWebView: boolean;
  transitionLayerId?: number;
  state: TState;
}

// --- Family State Snapshots ---

export interface SingleRaidPoint {
  pointId: number;
  iconType: SingleRaidIconType | string;
  status: SingleRaidStatus | string;
  statusIndex: number;
  dayId: string;
  storyId: number;
  miniCharIdList: number[];
  questClearList: (SingleRaidClearStatus | string)[];
  isTaskClear: boolean;
  connectPointId: number | null;
  rawX: number;
  rawY: number;
  x: number;
  y: number;
  zOrder: number;
  title?: string;
}

export interface SingleRaidMemoriaLayer {
  armature: string;
  movement: string;
  zOrder: number;
  priority?: number;
}

export interface SingleRaidState {
  raidType: SingleRaidType | string;
  raidTypeIndex: number;
  isMemoriaMode: boolean;
  mapId: number;
  mapPrefix: string;
  mapWidth: number;
  mapHeight: number;
  tileSize: number;
  tileStride: number;
  tiles: Array<{ row: number; col: number; x: number; y: number; path: string }>;
  memoriaLayers: SingleRaidMemoriaLayer[];
  mapEffectList: Record<string, unknown>[];
  points: SingleRaidPoint[];
  edges: StraightEdge[];
  newPointIdList: number[];
  tapLocked: boolean;
  viewport: ViewportSnapshot;
}

export interface DungeonIconData {
  type: DungeonIconCategory | string;
  value: number;
  name: string;
  num: number;
}

export interface DungeonPoint {
  pointId: number;
  icon: DungeonIconData;
  isCleared: boolean;
  isClearedInLap: boolean;
  rawX: number;
  rawY: number;
  x: number;
  y: number;
  miniId: number;
  isStory: boolean;
  connectPointIdList: number[];
  selectable: boolean;
  isCurrent: boolean;
}

export interface EventDungeonState {
  mapId: number;
  mapWidth: number;
  mapHeight: number;
  viewScale: number;
  tileSize: number;
  tileStride: number;
  tiles: Array<{ row: number; col: number; x: number; y: number; path: string }>;
  points: DungeonPoint[];
  edges: StraightEdge[];
  currentPointId: number | null;
  pendingTargetPointId: number | null;
  lastCutinIcon: DungeonIconData | null;
  viewport: ViewportSnapshot;
}

export interface BranchPoint {
  questBattleId: number;
  pointId: number;
  status: BranchFlowStatus | string;
  statusIndex: number;
  gridX: number;
  gridY: number;
  x: number;
  y: number;
  charId: number;
  titleId: number;
  missionList: boolean[];
  connectList: number[];
  isNew: boolean;
}

export interface EventBranchState {
  mainStoryId: number;
  centerPointId: number | null;
  newPointIdList: number[];
  points: BranchPoint[];
  edges: BranchOrthogonalEdge[];
  selectedPointId: number | null;
  tapLocked: boolean;
  viewport: ViewportSnapshot;
}

export interface EventRaidEnemy {
  id: string;
  enemyId: number;
  rawX: number;
  rawY: number;
  x: number;
  y: number;
  hasOnceTouched: boolean;
  name?: string;
}

export interface EventRaidBoss {
  id: string;
  bossId: number;
  rawX: number;
  rawY: number;
  x: number;
  y: number;
  selected: boolean;
  name?: string;
}

export interface EventRaidMessageBanner {
  message: string;
  visibleChars: number;
  elapsedSec: number;
  totalDurationSec: number;
  active: boolean;
}

export interface EventRaidState {
  mapWidth: number;
  mapHeight: number;
  tileSize: number;
  tileStride: number;
  tiles: Array<{ row: number; col: number; x: number; y: number; path: string }>;
  shouldCallCutin: boolean;
  enemies: EventRaidEnemy[];
  bosses: EventRaidBoss[];
  pendingEnemyIds: string[];
  selectedBossId: string | null;
  lastRewards: Array<Record<string, unknown>>;
  messageBanner: EventRaidMessageBanner | null;
  viewport: ViewportSnapshot;
}

export interface StoryPuellaRaidHotspot {
  type: 'normal' | 'boss';
  bone: string;
  x: number;
  y: number;
  rect: Rect2D;
}

export interface StoryPuellaRaidState {
  mode: 0 | 1; // 0 = StoryRaid (395), 1 = PuellaRaid / Walpurgis (1008)
  isWalpurgis: boolean;
  isFirst: boolean;
  state: StoryRaidBattleState | string;
  attribute: StoryRaidAttribute | string;
  attributeFile: string;
  hpStart: number;
  hp: number;
  fieldFilename: string;
  miniCharaId: number;
  bossX: number;
  bossY: number;
  name: string;
  cardId: number;
  playerComment: string;
  userBalloonList: Array<{ userName: string; cardId: number; comment: string }>;
  stampList: Array<{ userName: string; comment: string; filename: string }>;
  damageList: Array<{ userName: string; damage: number }>;
  hotspots: StoryPuellaRaidHotspot[];
  reloadCount: number;
}

export interface PuellaHistoriaMirrorItem {
  id: number;
  rawX: number;
  rawY: number;
  x: number;
  y: number;
  scale: number;
  state: number;
  stateName: string;
  isClear: boolean;
  openUp: number;
  rect: Rect2D;
}

export interface PuellaHistoriaState {
  sourceWidth: number;
  sourceHeight: number;
  vesselSoul: {
    rawX: number;
    rawY: number;
    x: number;
    y: number;
    scale: number;
    opened: number;
    effect: number;
    rect: Rect2D;
  };
  items: PuellaHistoriaMirrorItem[];
  clearAnimationCompleted: boolean;
}

export interface Scene0DayData {
  id: number;
  section: number;
  dayImageFileBase: string;
  status: Scene0DayStatus | string;
  statusIndex: number;
  releaseCost: number;
  checkMessage: string;
  tooltipLines: string[];
}

export interface Scene0FilmData {
  id: number;
  version: number;
  status: Scene0FilmStatus | string;
  statusIndex: number;
  maxDay: number;
  isExtra: boolean;
  hasList: boolean;
  focusDay: number | null;
  focusSection: number | null;
  isNextWait: boolean;
  dayList: Scene0DayData[];
}

export interface Scene0State {
  displayFilmId: number;
  displayFilmVersion: number;
  startChangeFilmId: number | null;
  startChangeFilmVersion: number | null;
  viewScale: number;
  frameStride: number;
  focusAnchorX: number;
  stripOffsetX: number;
  focusedDayIndex: number;
  focusedDayId: number | null;
  focusedSectionId: number;
  tapLocked: boolean;
  chartOpen: boolean;
  selectedChartDayId: number | null;
  films: Scene0FilmData[];
  monitorCenter: Point2D;
  leftArrowCenter: Point2D;
  rightArrowCenter: Point2D;
  stripY: number;
}

export interface AnotherQuestState {
  part: 1 | 2;
  assetPath: string;
  chapterRing: number[];
  focusId: number | null;
  lastRotation: 'stay' | 'rotation_r' | 'rotation_l';
  logoId: number | null;
  textId: number | null;
  logoPath: string | null;
  textPath: string | null;
  movement: string;
}

export interface EventGetMajoMemoriaState {
  memoriaId: number;
  cardImagePath: string;
  majoImagePath: string;
  bgExportJsonPath: string;
  fgExportJsonPath: string;
  transitionLayerId: number;
  touchEnabled: boolean;
  phase: 'delay' | 'action' | 'ready' | 'completed';
}

export interface EventMapEngineSnapshot {
  activeLayers: Array<{
    layerId: SceneLayerId;
    family: EventMapFamily;
    visible: boolean;
    enabled: boolean;
    zRank: number;
    pushOrder: number;
    overlayAboveWebView: boolean;
    transitionLayerId?: number;
    state: unknown;
  }>;
  topInteractiveLayerId: SceneLayerId | null;
  hasOverlayAboveWebView: boolean;
}
