/* SPDX-License-Identifier: GPL-3.0-only */
import {
  ANOTHER_QUEST_PART1_CHAPTER_RING,
  ANOTHER_QUEST_PART1_EXPORT_JSON,
  ANOTHER_QUEST_PART2_BASE_DIR,
  ANOTHER_QUEST_PART2_EXPORT_JSON,
  BRANCH_FLOW_STATUS_TABLE,
  BRANCH_FLOW_TAPPABLE_MAX_INDEX,
  BRANCH_HIT_RADIUS_PX,
  BRANCH_SAFE_RECT,
  DRAG_THRESHOLD_MAP_PX,
  DRAG_THRESHOLD_SCENE0_PX,
  DUNGEON_FOCUS_OFFSET_COCOS,
  DUNGEON_HIT_RADIUS_PX,
  DUNGEON_TILE_SIZE,
  DUNGEON_TILE_STRIDE,
  EVENT_GET_MAJO_MEMORIA_BASE_DIR,
  EVENT_GET_MAJO_MEMORIA_SE_ID,
  EVENT_MAP_COMMAND_CODES,
  EVENT_RAID_BOSS_FOCUS_OFFSET_COCOS,
  EVENT_RAID_CALLBACKS,
  EVENT_RAID_ENEMY_DEBOUNCE_MS,
  EVENT_RAID_HIT_RADIUS_PX,
  EVENT_RAID_MESSAGE_STYLE,
  EVENT_RAID_TILE_SIZE,
  EVENT_RAID_TILE_STRIDE,
  PUELLA_HISTORIA_MIRROR_STATE_MAP,
  SCENE0_CHART_ICON_OFFSET,
  SCENE0_CHART_ICON_RADIUS_PX,
  SCENE0_CHART_TOOLTIP_STYLE,
  SCENE0_DAY_CHANGE_SE_ID,
  SCENE0_DAY_STATUS_MAP,
  SCENE0_DAY_TAP_MAX_X,
  SCENE0_FILM_STATUS_MAP,
  SCENE0_HYSTERESIS_MAX_X,
  SCENE0_HYSTERESIS_MIN_X,
  SCENE0_MONITOR_RADIUS_PX,
  SCENE0_RING_DAY_ARROW_RADIUS_PX,
  SINGLE_RAID_HIT_RADIUS_PX,
  SINGLE_RAID_SAFE_RECT,
  SINGLE_RAID_STATUS_TABLE,
  SINGLE_RAID_TAPPABLE_MAX_INDEX,
  SINGLE_RAID_TILE_SIZE,
  SINGLE_RAID_TILE_STRIDE,
  SINGLE_RAID_TYPE_TABLE,
  STAGE_HEIGHT,
  STAGE_WIDTH,
  STORY_RAID_ATTRIBUTE_FILE_TABLE,
  STORY_RAID_ATTRIBUTE_TABLE,
  STORY_RAID_AUTO_RELOAD_MS,
  TRANSITION_LAYER_ID,
} from './constants';
import {
  buildDungeonTileGrid,
  buildEventRaidTileGrid,
  buildSingleRaidTileGrid,
  computeBranchCanvasSize,
  computeDungeonCanvasSize,
  computeEventRaidCanvasSize,
  computeScene0StripMetrics,
  computeSingleRaidCanvasSize,
  detectPuellaHistoriaSourceSize,
  getStoryRaidMode1Hotspots,
  projectBranchGridPoint,
  projectDungeonPoint,
  projectEventRaidPoint,
  projectPuellaHistoriaPoint,
  projectSingleRaidPoint,
  projectStoryRaidOffset,
} from './coordinate-transform';
import { buildBranchOrthogonalEdges, buildStraightEdges } from './edge-layout';
import {
  hasExceededDragThreshold,
  hitTestRadial,
  hitTestRect,
  isWithinSafeScreenRect,
  rectContainsPoint,
} from './hit-tester';
import {
  normalizeMapStatus,
  type AnotherQuestState,
  type BranchPoint,
  type DungeonIconData,
  type DungeonPoint,
  type EngineSideEffectEvent,
  type EventBranchState,
  type EventDungeonState,
  type EventGetMajoMemoriaState,
  type EventRaidBoss,
  type EventRaidEnemy,
  type EventRaidState,
  type NativeCallbackEvent,
  type Point2D,
  type PointerPhase,
  type PuellaHistoriaMirrorItem,
  type PuellaHistoriaState,
  type Rect2D,
  type Scene0DayData,
  type Scene0FilmData,
  type Scene0State,
  type SingleRaidMemoriaLayer,
  type SingleRaidPoint,
  type SingleRaidState,
  type StoryPuellaRaidState,
} from './types';
import { MapViewportController } from './viewport';

export interface ControllerResult {
  callbacks: NativeCallbackEvent[];
  sideEffects: EngineSideEffectEvent[];
}

function emptyResult(): ControllerResult {
  return { callbacks: [], sideEffects: [] };
}

function toRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function toInt(value: unknown, fallback = 0): number {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.trunc(value);
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number.parseInt(value.trim(), 10);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

function toNum(value: unknown, fallback = 0): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value.trim());
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

function toStr(value: unknown, fallback = ''): string {
  if (typeof value === 'string') return value;
  if (value == null) return fallback;
  return String(value);
}

function toBool(value: unknown, fallback = false): boolean {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value !== 0;
  if (typeof value === 'string') {
    const s = value.trim().toLowerCase();
    if (s === 'true' || s === '1') return true;
    if (s === 'false' || s === '0') return false;
  }
  return fallback;
}

function pad2(n: number): string {
  return String(Math.max(0, Math.trunc(n))).padStart(2, '0');
}

interface PointerTracker {
  active: boolean;
  startX: number;
  startY: number;
  lastX: number;
  lastY: number;
  dragging: boolean;
}

function createPointerTracker(): PointerTracker {
  return { active: false, startX: 0, startY: 0, lastX: 0, lastY: 0, dragging: false };
}

// ============================================================================
// 1. SingleRaidController (381-386, Layer 14)
// ============================================================================

export class SingleRaidController {
  public readonly viewport: MapViewportController;
  private state: SingleRaidState;
  private readonly pointer = createPointerTracker();

  constructor(payload: unknown) {
    const data = toRecord(payload);
    const rawRaidType = data.raidType ?? data.type ?? 'NONE';
    let raidType = 'NONE';
    let raidTypeIndex = 0;
    if (typeof rawRaidType === 'number' && rawRaidType >= 0 && rawRaidType < SINGLE_RAID_TYPE_TABLE.length) {
      raidTypeIndex = Math.trunc(rawRaidType);
      raidType = SINGLE_RAID_TYPE_TABLE[raidTypeIndex];
    } else {
      const normalized = toStr(rawRaidType, 'NONE').trim().toUpperCase();
      const idx = (SINGLE_RAID_TYPE_TABLE as readonly string[]).indexOf(normalized);
      raidTypeIndex = idx >= 0 ? idx : 0;
      raidType = idx >= 0 ? SINGLE_RAID_TYPE_TABLE[idx] : normalized || 'NONE';
    }
    const isMemoriaMode = raidType === 'MEMORIA' || raidTypeIndex === 3;

    const mapWidth = Math.max(1, toInt(data.mapWidth, 1));
    const mapHeight = Math.max(1, toInt(data.mapHeight, 1));
    const mapId = toInt(data.mapId, 0);
    const mapPrefix = toStr(data.mapPrefix ?? data.mapImagePrefix ?? data.mapName, '');
    const canvasSize = computeSingleRaidCanvasSize(mapWidth, mapHeight);
    this.viewport = new MapViewportController({
      contentWidth: isMemoriaMode ? Math.max(STAGE_WIDTH, toNum(data.canvasWidth, STAGE_WIDTH)) : canvasSize.width,
      contentHeight: isMemoriaMode ? Math.max(STAGE_HEIGHT, toNum(data.canvasHeight, STAGE_HEIGHT)) : canvasSize.height,
    });

    const rawEffects = Array.isArray(data.mapEffectList)
      ? data.mapEffectList.map((e) => toRecord(e))
      : [];

    const memoriaLayers: SingleRaidMemoriaLayer[] = [];
    if (isMemoriaMode) {
      memoriaLayers.push({
        armature: 'evt_majo_memoria_anime_map',
        movement: 'map_back',
        zOrder: 5,
      });
      for (const eff of rawEffects) {
        const priority = toInt(eff.priority, 1);
        memoriaLayers.push({
          armature: 'evt_majo_memoria_anime_map_memory',
          movement: 'map_memory_blink',
          zOrder: 5 + priority,
          priority,
        });
      }
      memoriaLayers.push({
        armature: 'evt_majo_memoria_anime_map',
        movement: 'map_front',
        zOrder: 20,
      });
    }

    const rawPoints = Array.isArray(data.pointList) ? data.pointList : [];
    const points: SingleRaidPoint[] = rawPoints.map((raw) => {
      const p = toRecord(raw);
      const statusStr = normalizeMapStatus(p.status ?? 'NEW').toUpperCase();
      const statusIdx = (SINGLE_RAID_STATUS_TABLE as readonly string[]).indexOf(statusStr);
      const rawX = toNum(p.x, 0);
      const rawY = toNum(p.y, 0);
      const proj = projectSingleRaidPoint(rawX, rawY);
      const miniList = Array.isArray(p.miniCharIdList)
        ? p.miniCharIdList.map((v) => toInt(v, 0)).filter((v) => v > 0)
        : [];
      const clearList = Array.isArray(p.questClearList)
        ? p.questClearList.map((v) => normalizeMapStatus(v))
        : [];
      const dayId =
        p.dayId !== undefined && p.dayId !== null
          ? toStr(p.dayId)
          : p.sectionId !== undefined && p.sectionId !== null
            ? toStr(p.sectionId)
            : '';
      return {
        pointId: toInt(p.pointId, 0),
        iconType: toStr(p.iconType, 'NORMAL').trim().toUpperCase(),
        status: statusStr || 'NEW',
        statusIndex: statusIdx >= 0 ? statusIdx : 0,
        dayId,
        storyId: toInt(p.storyId, 0),
        miniCharIdList: miniList,
        questClearList: clearList,
        isTaskClear: toBool(p.isTaskClear, false),
        connectPointId: p.connectPointId != null ? toInt(p.connectPointId, 0) : null,
        rawX,
        rawY,
        x: proj.x,
        y: proj.y,
        zOrder: proj.zOrder,
        title: p.title != null ? toStr(p.title) : undefined,
      };
    });

    const straightLinks: Array<{ fromId: number; toId: number }> = [];
    for (const pt of points) {
      if (pt.connectPointId != null && pt.connectPointId > 0) {
        straightLinks.push({ fromId: pt.pointId, toId: pt.connectPointId });
      }
    }
    const edges = buildStraightEdges(
      points.map((pt) => ({ id: pt.pointId, x: pt.x, y: pt.y })),
      straightLinks
    );

    const newPointIdList = Array.isArray(data.newPointIdList)
      ? data.newPointIdList.map((v) => toInt(v, 0))
      : [];

    // Focus centerPointId / first new point / first point
    const focusPointId =
      data.centerPointId != null
        ? toInt(data.centerPointId, 0)
        : newPointIdList[0] ?? points[0]?.pointId ?? null;
    if (focusPointId != null) {
      const target = points.find((pt) => pt.pointId === focusPointId);
      if (target) {
        this.viewport.focusWorldPoint(target.x, target.y, 0, 0);
      }
    }

    this.state = {
      raidType,
      raidTypeIndex,
      isMemoriaMode,
      mapId,
      mapPrefix,
      mapWidth,
      mapHeight,
      tileSize: SINGLE_RAID_TILE_SIZE,
      tileStride: SINGLE_RAID_TILE_STRIDE,
      tiles: isMemoriaMode ? [] : buildSingleRaidTileGrid(mapWidth, mapHeight, mapPrefix),
      memoriaLayers,
      mapEffectList: rawEffects,
      points,
      edges,
      newPointIdList,
      tapLocked: false,
      viewport: this.viewport.getSnapshot(),
    };
  }

  public getReadyCallbacks(): NativeCallbackEvent[] {
    return [
      {
        kind: 'zero_arg',
        sourceCode: EVENT_MAP_COMMAND_CODES.SCENE_PUSH_EVENT_SINGLE_RAID,
        layerId: 14,
        family: 'single_raid',
      },
    ];
  }

  public setTapEnabled(enable: boolean): void {
    this.state.tapLocked = !enable;
  }

  public setScale(scalePercent: unknown): boolean {
    const applied = this.viewport.setScalePercentPreserveCenter(scalePercent);
    if (applied) {
      this.state.viewport = this.viewport.getSnapshot();
    }
    return applied;
  }

  public handlePointer(phase: PointerPhase, screenX: number, screenY: number): ControllerResult {
    const res = emptyResult();
    if (phase === 'begin') {
      this.pointer.active = true;
      this.pointer.startX = screenX;
      this.pointer.startY = screenY;
      this.pointer.lastX = screenX;
      this.pointer.lastY = screenY;
      this.pointer.dragging = false;
      return res;
    }
    if (phase === 'move') {
      if (!this.pointer.active) return res;
      if (
        !this.pointer.dragging &&
        hasExceededDragThreshold(this.pointer.startX, this.pointer.startY, screenX, screenY, DRAG_THRESHOLD_MAP_PX)
      ) {
        this.pointer.dragging = true;
      }
      if (this.pointer.dragging) {
        this.viewport.panBy(screenX - this.pointer.lastX, screenY - this.pointer.lastY);
        this.state.viewport = this.viewport.getSnapshot();
      }
      this.pointer.lastX = screenX;
      this.pointer.lastY = screenY;
      return res;
    }
    if (phase === 'cancel') {
      this.pointer.active = false;
      this.pointer.dragging = false;
      return res;
    }
    // phase === 'end'
    const wasDragging =
      this.pointer.dragging ||
      (this.pointer.active &&
        hasExceededDragThreshold(this.pointer.startX, this.pointer.startY, screenX, screenY, DRAG_THRESHOLD_MAP_PX));
    this.pointer.active = false;
    this.pointer.dragging = false;

    if (wasDragging || this.state.tapLocked) {
      return res;
    }
    if (!isWithinSafeScreenRect(screenX, screenY, SINGLE_RAID_SAFE_RECT)) {
      return res;
    }

    const worldPt = this.viewport.screenToWorld(screenX, screenY);
    const candidates = this.state.points
      .filter((pt) => pt.statusIndex <= SINGLE_RAID_TAPPABLE_MAX_INDEX)
      .map((pt) => ({ x: pt.x, y: pt.y, zOrder: pt.zOrder, data: pt }));
    const hit = hitTestRadial(worldPt.x, worldPt.y, candidates, SINGLE_RAID_HIT_RADIUS_PX);
    if (!hit) return res;

    // Native locks taps after a point click until 385 {enable:true} or 383 show
    this.state.tapLocked = true;
    const payload: Record<string, unknown> = {
      pointId: hit.pointId,
      iconType: hit.iconType,
      status: hit.status,
      dayId: hit.dayId,
      storyId: hit.storyId,
      questClearList: [...hit.questClearList],
      isTaskClear: hit.isTaskClear,
    };
    if (hit.miniCharIdList.length > 0) {
      payload.miniCharIdList = [...hit.miniCharIdList];
    }
    res.callbacks.push({
      kind: 'json',
      payload,
      sourceCode: EVENT_MAP_COMMAND_CODES.SCENE_PUSH_EVENT_SINGLE_RAID,
      layerId: 14,
      family: 'single_raid',
    });
    return res;
  }

  public getState(): SingleRaidState {
    this.state.viewport = this.viewport.getSnapshot();
    return this.state;
  }
}

// ============================================================================
// 2. EventDungeonController (391-394, 398, Layer 15)
// ============================================================================

export class EventDungeonController {
  public readonly viewport: MapViewportController;
  private state: EventDungeonState;
  private readonly pointer = createPointerTracker();

  constructor(payload: unknown) {
    const data = toRecord(payload);
    const mapId = toInt(data.mapId, 0);
    const mapWidth = Math.max(1, toInt(data.mapWidth, 1));
    const mapHeight = Math.max(1, toInt(data.mapHeight, 1));
    const viewScale = toNum(data.viewScale, 1) > 0 ? toNum(data.viewScale, 1) : 1;
    const canvasSize = computeDungeonCanvasSize(mapWidth, mapHeight, viewScale);
    this.viewport = new MapViewportController({
      contentWidth: canvasSize.width,
      contentHeight: canvasSize.height,
    });

    const rawPoints = Array.isArray(data.pointList) ? data.pointList : [];
    const points: DungeonPoint[] = rawPoints.map((raw) => {
      const p = toRecord(raw);
      const iconObj = toRecord(p.icon);
      const rawX = toNum(p.x, 0);
      const rawY = toNum(p.y, 0);
      const proj = projectDungeonPoint(rawX, rawY, canvasSize.height, viewScale);
      const connects = Array.isArray(p.connectPointIdList)
        ? p.connectPointIdList.map((v) => toInt(v, 0))
        : [];
      return {
        pointId: toInt(p.pointId, 0),
        icon: {
          type: toStr(iconObj.type, ''),
          value: toInt(iconObj.value, 0),
          name: toStr(iconObj.name, ''),
          num: toInt(iconObj.num, 0),
        },
        isCleared: toBool(p.isCleared, false),
        isClearedInLap: toBool(p.isClearedInLap, false),
        rawX,
        rawY,
        x: proj.x,
        y: proj.y,
        miniId: toInt(p.miniId, 0),
        isStory: toBool(p.isStory, false),
        connectPointIdList: connects,
        selectable: false,
        isCurrent: toBool(p.isCurrent, false),
      };
    });

    const explicitCurrent = data.currentPointId != null ? toInt(data.currentPointId, 0) : null;
    const currentPoint =
      (explicitCurrent != null ? points.find((pt) => pt.pointId === explicitCurrent) : null) ??
      points.find((pt) => pt.isCurrent) ??
      points.find((pt) => pt.miniId > 0) ??
      points[0] ??
      null;

    const links: Array<{ fromId: number; toId: number }> = [];
    for (const pt of points) {
      for (const dst of pt.connectPointIdList) {
        links.push({ fromId: pt.pointId, toId: dst });
      }
    }
    const edges = buildStraightEdges(
      points.map((pt) => ({ id: pt.pointId, x: pt.x, y: pt.y })),
      links
    );

    this.state = {
      mapId,
      mapWidth,
      mapHeight,
      viewScale,
      tileSize: DUNGEON_TILE_SIZE,
      tileStride: DUNGEON_TILE_STRIDE,
      tiles: buildDungeonTileGrid(mapWidth, mapHeight, mapId, viewScale),
      points,
      edges,
      currentPointId: currentPoint ? currentPoint.pointId : null,
      pendingTargetPointId: null,
      lastCutinIcon: null,
      viewport: this.viewport.getSnapshot(),
    };

    this.refreshSelectable();
    this.focusCurrent();
  }

  private refreshSelectable(): void {
    const cur = this.state.points.find((pt) => pt.pointId === this.state.currentPointId) ?? null;
    const selectableSet = new Set<number>(cur ? cur.connectPointIdList : []);
    for (const pt of this.state.points) {
      pt.isCurrent = cur !== null && pt.pointId === cur.pointId;
      pt.selectable = selectableSet.has(pt.pointId);
    }
  }

  public getReadyCallbacks(): NativeCallbackEvent[] {
    return [
      {
        kind: 'zero_arg',
        sourceCode: EVENT_MAP_COMMAND_CODES.SCENE_PUSH_EVENT_DUNGEON,
        layerId: 15,
        family: 'dungeon',
      },
    ];
  }

  /**
   * 394 pure observer: resets focus to current point with (0, +190) Cocos offset.
   */
  public focusCurrent(): void {
    const cur = this.state.points.find((pt) => pt.pointId === this.state.currentPointId);
    if (cur) {
      this.viewport.focusWorldPoint(
        cur.x,
        cur.y,
        DUNGEON_FOCUS_OFFSET_COCOS.x,
        DUNGEON_FOCUS_OFFSET_COCOS.y
      );
    }
    this.state.viewport = this.viewport.getSnapshot();
  }

  /**
   * 393 decideEventDungeon: moves to pending target, focuses (0, +190), plays cutin, emits 0-arg callback.
   */
  public decide(payload?: unknown): ControllerResult {
    const res = emptyResult();
    const data = toRecord(payload);
    const targetId =
      data.pointId != null ? toInt(data.pointId, 0) : this.state.pendingTargetPointId;
    if (targetId != null) {
      const target = this.state.points.find((pt) => pt.pointId === targetId);
      if (target) {
        this.state.currentPointId = target.pointId;
        this.state.lastCutinIcon = { ...target.icon };
      }
    }
    this.state.pendingTargetPointId = null;
    this.refreshSelectable();
    this.focusCurrent();
    res.callbacks.push({
      kind: 'zero_arg',
      sourceCode: EVENT_MAP_COMMAND_CODES.SCENE_DECIDE_EVENT_DUNGEON,
      layerId: 15,
      family: 'dungeon',
    });
    return res;
  }

  /**
   * 398 randomIconEventDungeon: reveals random icon and emits 0-arg callback.
   * If icon.type is empty, emits 0-arg callback immediately without moving.
   */
  public randomIcon(payload: unknown): ControllerResult {
    const res = emptyResult();
    const data = toRecord(payload);
    const iconObj = toRecord(data.icon);
    const iconType = toStr(iconObj.type, '').trim();
    if (!iconType) {
      res.callbacks.push({
        kind: 'zero_arg',
        sourceCode: EVENT_MAP_COMMAND_CODES.SCENE_RANDOM_ICON_EVENT_DUNGEON,
        layerId: 15,
        family: 'dungeon',
      });
      return res;
    }

    const revealedIcon: DungeonIconData = {
      type: iconType,
      value: toInt(iconObj.value, 0),
      name: toStr(iconObj.name, ''),
      num: toInt(iconObj.num, 0),
    };
    const targetId = this.state.pendingTargetPointId ?? this.state.currentPointId;
    if (targetId != null) {
      const target = this.state.points.find((pt) => pt.pointId === targetId);
      if (target) {
        target.icon = revealedIcon;
        this.state.currentPointId = target.pointId;
      }
    }
    this.state.pendingTargetPointId = null;
    this.state.lastCutinIcon = revealedIcon;
    this.refreshSelectable();
    this.focusCurrent();
    res.callbacks.push({
      kind: 'zero_arg',
      sourceCode: EVENT_MAP_COMMAND_CODES.SCENE_RANDOM_ICON_EVENT_DUNGEON,
      layerId: 15,
      family: 'dungeon',
    });
    return res;
  }

  public handlePointer(phase: PointerPhase, screenX: number, screenY: number): ControllerResult {
    const res = emptyResult();
    if (phase === 'begin') {
      this.pointer.active = true;
      this.pointer.startX = screenX;
      this.pointer.startY = screenY;
      this.pointer.lastX = screenX;
      this.pointer.lastY = screenY;
      this.pointer.dragging = false;
      return res;
    }
    if (phase === 'move') {
      if (!this.pointer.active) return res;
      if (
        !this.pointer.dragging &&
        hasExceededDragThreshold(this.pointer.startX, this.pointer.startY, screenX, screenY, DRAG_THRESHOLD_MAP_PX)
      ) {
        this.pointer.dragging = true;
      }
      if (this.pointer.dragging) {
        this.viewport.panBy(screenX - this.pointer.lastX, screenY - this.pointer.lastY);
        this.state.viewport = this.viewport.getSnapshot();
      }
      this.pointer.lastX = screenX;
      this.pointer.lastY = screenY;
      return res;
    }
    if (phase === 'cancel') {
      this.pointer.active = false;
      this.pointer.dragging = false;
      return res;
    }
    const wasDragging =
      this.pointer.dragging ||
      (this.pointer.active &&
        hasExceededDragThreshold(this.pointer.startX, this.pointer.startY, screenX, screenY, DRAG_THRESHOLD_MAP_PX));
    this.pointer.active = false;
    this.pointer.dragging = false;
    if (wasDragging) return res;

    const worldPt = this.viewport.screenToWorld(screenX, screenY);
    const candidates = this.state.points
      .filter((pt) => pt.selectable)
      .map((pt) => ({ x: pt.x, y: pt.y, data: pt }));
    const hit = hitTestRadial(worldPt.x, worldPt.y, candidates, DUNGEON_HIT_RADIUS_PX);
    if (!hit) return res;

    this.state.pendingTargetPointId = hit.pointId;
    res.callbacks.push({
      kind: 'json',
      payload: { pointId: hit.pointId },
      sourceCode: EVENT_MAP_COMMAND_CODES.SCENE_PUSH_EVENT_DUNGEON,
      layerId: 15,
      family: 'dungeon',
    });
    return res;
  }

  public getState(): EventDungeonState {
    this.state.viewport = this.viewport.getSnapshot();
    return this.state;
  }
}

// ============================================================================
// 3. EventBranchController (371-373, Layer 13)
// ============================================================================

export class EventBranchController {
  public readonly viewport: MapViewportController;
  private state: EventBranchState;
  private readonly pointer = createPointerTracker();

  constructor(payload: unknown) {
    const data = toRecord(payload);
    const mainStoryId = toInt(data.mainStoryId, 0);
    const centerPointId = data.centerPointId != null ? toInt(data.centerPointId, 0) : null;
    const newPointIdList = Array.isArray(data.newPointIdList)
      ? data.newPointIdList.map((v) => toInt(v, 0))
      : [];
    const newSet = new Set<number>(newPointIdList);

    const rawList = Array.isArray(data.questList) ? data.questList : [];
    let maxGridX = 0;
    let maxGridY = 0;
    const points: BranchPoint[] = rawList.map((raw) => {
      const p = toRecord(raw);
      const gridX = toInt(p.x, 0);
      const gridY = toInt(p.y, 0);
      if (gridX > maxGridX) maxGridX = gridX;
      if (gridY > maxGridY) maxGridY = gridY;
      const proj = projectBranchGridPoint(gridX, gridY);
      const statusStr = normalizeMapStatus(p.status ?? 'NEW').toUpperCase();
      const statusIndex = (BRANCH_FLOW_STATUS_TABLE as readonly string[]).indexOf(statusStr);
      const pointId = toInt(p.pointId, 0);
      const questBattleId =
        p.questBattleId != null ? toInt(p.questBattleId, 0) : toInt(p.questId, pointId);
      const missionList = Array.isArray(p.missionList)
        ? p.missionList.map((v) => toBool(v, false))
        : [];
      const connectList = Array.isArray(p.connectList)
        ? p.connectList.map((v) => toInt(v, 0))
        : [];
      return {
        questBattleId,
        pointId,
        status: statusStr || 'NEW',
        statusIndex: statusIndex >= 0 ? statusIndex : 0,
        gridX,
        gridY,
        x: proj.x,
        y: proj.y,
        charId: toInt(p.charId, 0),
        titleId: toInt(p.titleId, 0),
        missionList,
        connectList,
        isNew: newSet.has(pointId),
      };
    });

    const canvasSize = computeBranchCanvasSize(maxGridX, maxGridY, STAGE_WIDTH, STAGE_HEIGHT);
    this.viewport = new MapViewportController({
      contentWidth: canvasSize.width,
      contentHeight: canvasSize.height,
    });

    const links: Array<{ fromId: number; toId: number }> = [];
    for (const pt of points) {
      for (const targetId of pt.connectList) {
        links.push({ fromId: pt.pointId, toId: targetId });
      }
    }
    const edges = buildBranchOrthogonalEdges(
      points.map((pt) => ({ pointId: pt.pointId, x: pt.x, y: pt.y })),
      links
    );

    if (centerPointId != null) {
      const center = points.find((pt) => pt.pointId === centerPointId);
      if (center) {
        this.viewport.focusWorldPoint(center.x, center.y, 0, 0);
      }
    }

    this.state = {
      mainStoryId,
      centerPointId,
      newPointIdList,
      points,
      edges,
      selectedPointId: null,
      tapLocked: false,
      viewport: this.viewport.getSnapshot(),
    };
  }

  public getReadyCallbacks(): NativeCallbackEvent[] {
    return [
      {
        kind: 'zero_arg',
        sourceCode: EVENT_MAP_COMMAND_CODES.SCENE_PUSH_EVENT_BRANCH,
        layerId: 13,
        family: 'branch',
      },
    ];
  }

  /**
   * 372 resumeEventBranch: restores saved drawer shift and unlocks tap input.
   */
  public resume(): void {
    this.viewport.restoreBranchDrawerShift();
    this.state.selectedPointId = null;
    this.state.tapLocked = false;
    this.state.viewport = this.viewport.getSnapshot();
  }

  public handlePointer(phase: PointerPhase, screenX: number, screenY: number): ControllerResult {
    const res = emptyResult();
    if (phase === 'begin') {
      this.pointer.active = true;
      this.pointer.startX = screenX;
      this.pointer.startY = screenY;
      this.pointer.lastX = screenX;
      this.pointer.lastY = screenY;
      this.pointer.dragging = false;
      return res;
    }
    if (phase === 'move') {
      if (!this.pointer.active) return res;
      if (
        !this.pointer.dragging &&
        hasExceededDragThreshold(this.pointer.startX, this.pointer.startY, screenX, screenY, DRAG_THRESHOLD_MAP_PX)
      ) {
        this.pointer.dragging = true;
      }
      if (this.pointer.dragging) {
        this.viewport.panBy(screenX - this.pointer.lastX, screenY - this.pointer.lastY);
        this.state.viewport = this.viewport.getSnapshot();
      }
      this.pointer.lastX = screenX;
      this.pointer.lastY = screenY;
      return res;
    }
    if (phase === 'cancel') {
      this.pointer.active = false;
      this.pointer.dragging = false;
      return res;
    }
    const wasDragging =
      this.pointer.dragging ||
      (this.pointer.active &&
        hasExceededDragThreshold(this.pointer.startX, this.pointer.startY, screenX, screenY, DRAG_THRESHOLD_MAP_PX));
    this.pointer.active = false;
    this.pointer.dragging = false;

    if (wasDragging || this.state.tapLocked) {
      return res;
    }
    if (!isWithinSafeScreenRect(screenX, screenY, BRANCH_SAFE_RECT)) {
      return res;
    }

    const worldPt = this.viewport.screenToWorld(screenX, screenY);
    const candidates = this.state.points
      .filter((pt) => pt.statusIndex <= BRANCH_FLOW_TAPPABLE_MAX_INDEX)
      .map((pt) => ({ x: pt.x, y: pt.y, data: pt }));
    const hit = hitTestRadial(worldPt.x, worldPt.y, candidates, BRANCH_HIT_RADIUS_PX);
    if (!hit) return res;

    // Anti-occlusion shift if tapped node screenX >= 600
    this.viewport.applyBranchDrawerShift(hit.x);
    this.state.selectedPointId = hit.pointId;
    this.state.tapLocked = true;
    this.state.viewport = this.viewport.getSnapshot();

    res.callbacks.push({
      kind: 'json',
      payload: {
        questBattleId: hit.questBattleId,
        pointId: hit.pointId,
        status: hit.status,
        charId: hit.charId,
        titleId: hit.titleId,
        missionList: [...hit.missionList],
      },
      sourceCode: EVENT_MAP_COMMAND_CODES.SCENE_PUSH_EVENT_BRANCH,
      layerId: 13,
      family: 'branch',
    });
    return res;
  }

  public getState(): EventBranchState {
    this.state.viewport = this.viewport.getSnapshot();
    return this.state;
  }
}

// ============================================================================
// 4. EventRaidController (363-369, 397, Layer 16)
// ============================================================================

export class EventRaidController {
  public readonly viewport: MapViewportController;
  private state: EventRaidState;
  private readonly pointer = createPointerTracker();
  private readonly enemyDebounceMs: number;
  private enemyDebounceRemainingMs: number | null = null;

  constructor(payload: unknown, enemyDebounceMs = EVENT_RAID_ENEMY_DEBOUNCE_MS) {
    this.enemyDebounceMs = enemyDebounceMs > 0 ? enemyDebounceMs : EVENT_RAID_ENEMY_DEBOUNCE_MS;
    const data = toRecord(payload);
    const mapWidth = Math.max(1, toInt(data.mapWidth, 1));
    const mapHeight = Math.max(1, toInt(data.mapHeight, 1));
    const canvasSize = computeEventRaidCanvasSize(mapWidth, mapHeight);
    this.viewport = new MapViewportController({
      contentWidth: canvasSize.width,
      contentHeight: canvasSize.height,
    });
    // Native RaidScrollView::focusMapCenter on entry
    this.viewport.focusMapCenter();

    const enemies = this.parseEnemyList(data.enemyList);
    const bosses = this.parseBossList(data.bossList);

    this.state = {
      mapWidth,
      mapHeight,
      tileSize: EVENT_RAID_TILE_SIZE,
      tileStride: EVENT_RAID_TILE_STRIDE,
      tiles: buildEventRaidTileGrid(mapWidth, mapHeight),
      shouldCallCutin: toBool(data.shouldCallCutin, false),
      enemies,
      bosses,
      pendingEnemyIds: [],
      selectedBossId: null,
      lastRewards: [],
      messageBanner: null,
      viewport: this.viewport.getSnapshot(),
    };
  }

  private parseEnemyList(rawList: unknown): EventRaidEnemy[] {
    if (!Array.isArray(rawList)) return [];
    return rawList.map((raw) => {
      const e = toRecord(raw);
      const rawX = toNum(e.x, 0);
      const rawY = toNum(e.y, 0);
      const proj = projectEventRaidPoint(rawX, rawY);
      return {
        id: toStr(e.id),
        enemyId: toInt(e.enemyId, 0),
        rawX,
        rawY,
        x: proj.x,
        y: proj.y,
        hasOnceTouched: false,
        name: e.name != null ? toStr(e.name) : undefined,
      };
    });
  }

  private parseBossList(rawList: unknown): EventRaidBoss[] {
    if (!Array.isArray(rawList)) return [];
    return rawList.map((raw) => {
      const b = toRecord(raw);
      const rawX = toNum(b.x, 0);
      const rawY = toNum(b.y, 0);
      const proj = projectEventRaidPoint(rawX, rawY);
      return {
        id: toStr(b.id),
        bossId: toInt(b.bossId, 0),
        rawX,
        rawY,
        x: proj.x,
        y: proj.y,
        selected: false,
        name: b.name != null ? toStr(b.name) : undefined,
      };
    });
  }

  public getReadyCallbacks(): NativeCallbackEvent[] {
    return [
      {
        kind: 'string',
        payload: EVENT_RAID_CALLBACKS.PUSH,
        sourceCode: EVENT_MAP_COMMAND_CODES.SCENE_PUSH_EVENT_RAID,
        layerId: 16,
        family: 'event_raid',
      },
    ];
  }

  public canTouchBoss(): boolean {
    return this.state.pendingEnemyIds.length === 0;
  }

  public showReward(payload: unknown): ControllerResult {
    const res = emptyResult();
    const data = toRecord(payload);
    const rewards = Array.isArray(data.rewardList) ? data.rewardList.map((r) => toRecord(r)) : [];
    this.state.lastRewards = rewards;
    const rewardedIds = new Set(rewards.map((r) => toStr(r.id)).filter(Boolean));
    if (rewardedIds.size > 0) {
      this.state.enemies = this.state.enemies.filter((e) => !rewardedIds.has(e.id));
    }
    res.callbacks.push({
      kind: 'string',
      payload: EVENT_RAID_CALLBACKS.SHOW_REWARD,
      sourceCode: EVENT_MAP_COMMAND_CODES.SCENE_SHOW_REWARD_EVENT_RAID,
      layerId: 16,
      family: 'event_raid',
    });
    return res;
  }

  public appBoss(payload: unknown): ControllerResult {
    const res = emptyResult();
    const data = toRecord(payload);
    const added = this.parseBossList(data.bossList);
    for (const b of added) {
      const idx = this.state.bosses.findIndex((existing) => existing.id === b.id);
      if (idx >= 0) this.state.bosses[idx] = b;
      else this.state.bosses.push(b);
    }
    const lastBoss = added[added.length - 1];
    if (lastBoss) {
      this.viewport.focusWorldPoint(
        lastBoss.x,
        lastBoss.y,
        EVENT_RAID_BOSS_FOCUS_OFFSET_COCOS.x,
        EVENT_RAID_BOSS_FOCUS_OFFSET_COCOS.y
      );
      this.state.viewport = this.viewport.getSnapshot();
    }
    res.callbacks.push({
      kind: 'string',
      payload: EVENT_RAID_CALLBACKS.APP_BOSS,
      sourceCode: EVENT_MAP_COMMAND_CODES.SCENE_APP_BOSS_EVENT_RAID,
      layerId: 16,
      family: 'event_raid',
    });
    return res;
  }

  public appEnemy(payload: unknown): ControllerResult {
    const res = emptyResult();
    const data = toRecord(payload);
    const added = this.parseEnemyList(data.enemyList);
    for (const e of added) {
      const idx = this.state.enemies.findIndex((existing) => existing.id === e.id);
      if (idx >= 0) this.state.enemies[idx] = e;
      else this.state.enemies.push(e);
    }
    res.callbacks.push({
      kind: 'string',
      payload: EVENT_RAID_CALLBACKS.APP_ENEMY,
      sourceCode: EVENT_MAP_COMMAND_CODES.SCENE_APP_ENEMY_EVENT_RAID,
      layerId: 16,
      family: 'event_raid',
    });
    return res;
  }

  public cancelSelectBoss(): void {
    this.state.selectedBossId = null;
    for (const b of this.state.bosses) {
      b.selected = false;
    }
  }

  public pushMessage(payload: unknown): void {
    const data = toRecord(payload);
    const rawMsg = toStr(data.message, '').replace(/＠/g, '\n');
    const totalDurationSec =
      rawMsg.length * EVENT_RAID_MESSAGE_STYLE.typewriterSecPerChar +
      EVENT_RAID_MESSAGE_STYLE.holdSec;
    this.state.messageBanner = {
      message: rawMsg,
      visibleChars: rawMsg.length > 0 ? 1 : 0,
      elapsedSec: 0,
      totalDurationSec,
      active: rawMsg.length > 0,
    };
  }

  public focusPoint(payload: unknown): boolean {
    const data = toRecord(payload);
    const id = toStr(data.id, '');
    if (!id) return false;
    const target =
      this.state.bosses.find((b) => b.id === id) ??
      this.state.enemies.find((e) => e.id === id) ??
      null;
    if (!target) return false;
    this.viewport.focusWorldPoint(
      target.x,
      target.y,
      EVENT_RAID_BOSS_FOCUS_OFFSET_COCOS.x,
      EVENT_RAID_BOSS_FOCUS_OFFSET_COCOS.y
    );
    this.state.viewport = this.viewport.getSnapshot();
    return true;
  }

  public tick(deltaMs: number): ControllerResult {
    const res = emptyResult();
    if (deltaMs <= 0) return res;

    // 0.5s enemy batch debounce flush
    if (this.enemyDebounceRemainingMs !== null) {
      this.enemyDebounceRemainingMs -= deltaMs;
      if (this.enemyDebounceRemainingMs <= 0) {
        this.enemyDebounceRemainingMs = null;
        if (this.state.pendingEnemyIds.length > 0) {
          const batch = [...this.state.pendingEnemyIds];
          this.state.pendingEnemyIds = [];
          res.callbacks.push({
            kind: 'json',
            payload: { touchedEnemyIdList: batch },
            sourceCode: EVENT_MAP_COMMAND_CODES.SCENE_PUSH_EVENT_RAID,
            layerId: 16,
            family: 'event_raid',
          });
        }
      }
    }

    // 368 message typewriter banner progress
    if (this.state.messageBanner && this.state.messageBanner.active) {
      const b = this.state.messageBanner;
      b.elapsedSec += deltaMs / 1000;
      const typed = Math.floor(b.elapsedSec / EVENT_RAID_MESSAGE_STYLE.typewriterSecPerChar) + 1;
      b.visibleChars = Math.min(b.message.length, Math.max(1, typed));
      if (b.elapsedSec >= b.totalDurationSec) {
        b.active = false;
      }
    }

    return res;
  }

  public handlePointer(phase: PointerPhase, screenX: number, screenY: number): ControllerResult {
    const res = emptyResult();
    if (phase === 'begin') {
      this.pointer.active = true;
      this.pointer.startX = screenX;
      this.pointer.startY = screenY;
      this.pointer.lastX = screenX;
      this.pointer.lastY = screenY;
      this.pointer.dragging = false;
      return res;
    }
    if (phase === 'move') {
      if (!this.pointer.active) return res;
      if (
        !this.pointer.dragging &&
        hasExceededDragThreshold(this.pointer.startX, this.pointer.startY, screenX, screenY, DRAG_THRESHOLD_MAP_PX)
      ) {
        this.pointer.dragging = true;
      }
      if (this.pointer.dragging) {
        this.viewport.panBy(screenX - this.pointer.lastX, screenY - this.pointer.lastY);
        this.state.viewport = this.viewport.getSnapshot();
      }
      this.pointer.lastX = screenX;
      this.pointer.lastY = screenY;
      return res;
    }
    if (phase === 'cancel') {
      this.pointer.active = false;
      this.pointer.dragging = false;
      return res;
    }
    const wasDragging =
      this.pointer.dragging ||
      (this.pointer.active &&
        hasExceededDragThreshold(this.pointer.startX, this.pointer.startY, screenX, screenY, DRAG_THRESHOLD_MAP_PX));
    this.pointer.active = false;
    this.pointer.dragging = false;
    if (wasDragging) return res;

    const worldPt = this.viewport.screenToWorld(screenX, screenY);

    // 1. Check enemies (r=100px) with 0.5s batch debounce
    const enemyHit = hitTestRadial(
      worldPt.x,
      worldPt.y,
      this.state.enemies.map((e) => ({ x: e.x, y: e.y, data: e })),
      EVENT_RAID_HIT_RADIUS_PX
    );
    if (enemyHit) {
      enemyHit.hasOnceTouched = true;
      if (!this.state.pendingEnemyIds.includes(enemyHit.id)) {
        this.state.pendingEnemyIds.push(enemyHit.id);
      }
      if (this.enemyDebounceRemainingMs === null) {
        this.enemyDebounceRemainingMs = this.enemyDebounceMs;
      }
      return res;
    }

    // 2. Boss tap guarded by canTouchBoss() (blocked while enemy debounce queue is non-empty)
    if (!this.canTouchBoss()) {
      return res;
    }

    const bossHit = hitTestRadial(
      worldPt.x,
      worldPt.y,
      this.state.bosses.map((b) => ({ x: b.x, y: b.y, data: b })),
      EVENT_RAID_HIT_RADIUS_PX
    );
    if (!bossHit) return res;

    this.state.selectedBossId = bossHit.id;
    for (const b of this.state.bosses) {
      b.selected = b.id === bossHit.id;
    }
    this.viewport.focusWorldPoint(
      bossHit.x,
      bossHit.y,
      EVENT_RAID_BOSS_FOCUS_OFFSET_COCOS.x,
      EVENT_RAID_BOSS_FOCUS_OFFSET_COCOS.y
    );
    this.state.viewport = this.viewport.getSnapshot();
    res.callbacks.push({
      kind: 'json',
      payload: { touchedBossId: bossHit.id },
      sourceCode: EVENT_MAP_COMMAND_CODES.SCENE_PUSH_EVENT_RAID,
      layerId: 16,
      family: 'event_raid',
    });
    return res;
  }

  public getState(): EventRaidState {
    this.state.viewport = this.viewport.getSnapshot();
    return this.state;
  }
}

// ============================================================================
// 5. StoryPuellaRaidController (395-396, 1008-1009, Layer 12)
// ============================================================================

export class StoryPuellaRaidController {
  private state: StoryPuellaRaidState;
  private readonly autoReloadMs: number;
  private reloadElapsedMs = 0;

  constructor(mode: 0 | 1, payload: unknown, autoReloadMs = STORY_RAID_AUTO_RELOAD_MS) {
    this.autoReloadMs = autoReloadMs > 0 ? autoReloadMs : STORY_RAID_AUTO_RELOAD_MS;
    const data = toRecord(payload);
    const isWalpurgis = mode === 1 ? toBool(data.isWalpurgis, false) : false;
    const attrStr = toStr(data.attribute, 'VOID').trim().toUpperCase();
    const attrIdx = (STORY_RAID_ATTRIBUTE_TABLE as readonly string[]).indexOf(attrStr);
    const attributeFile = STORY_RAID_ATTRIBUTE_FILE_TABLE[attrIdx >= 0 ? attrIdx : 5];

    const bossPos = projectStoryRaidOffset(toNum(data.x, 0), toNum(data.y, 0));

    this.state = {
      mode,
      isWalpurgis,
      isFirst: toBool(data.isFirst, false),
      state: toStr(data.state, 'IN_BATTLE').trim().toUpperCase(),
      attribute: attrIdx >= 0 ? STORY_RAID_ATTRIBUTE_TABLE[attrIdx] : attrStr,
      attributeFile,
      hpStart: toNum(data.hpStart, toNum(data.hp, 0)),
      hp: toNum(data.hp, 0),
      fieldFilename: toStr(data.fieldFilename, ''),
      miniCharaId: toInt(data.miniCharaId, 0),
      bossX: bossPos.x,
      bossY: bossPos.y,
      name: toStr(data.name, ''),
      cardId: toInt(data.cardId, 0),
      playerComment: toStr(data.playerComment, ''),
      userBalloonList: this.parseBalloons(data.userBalloonList),
      stampList: this.parseStamps(data.stampList),
      damageList: this.parseDamages(data.damageList),
      hotspots: mode === 1 ? getStoryRaidMode1Hotspots(isWalpurgis) : [],
      reloadCount: 0,
    };
  }

  private parseBalloons(raw: unknown): Array<{ userName: string; cardId: number; comment: string }> {
    if (!Array.isArray(raw)) return [];
    return raw.map((item) => {
      const r = toRecord(item);
      return {
        userName: toStr(r.userName, ''),
        cardId: toInt(r.cardId, 0),
        comment: toStr(r.comment, ''),
      };
    });
  }

  private parseStamps(raw: unknown): Array<{ userName: string; comment: string; filename: string }> {
    if (!Array.isArray(raw)) return [];
    return raw.map((item) => {
      const r = toRecord(item);
      return {
        userName: toStr(r.userName, ''),
        comment: toStr(r.comment, ''),
        filename: toStr(r.filename, ''),
      };
    });
  }

  private parseDamages(raw: unknown): Array<{ userName: string; damage: number }> {
    if (!Array.isArray(raw)) return [];
    return raw.map((item) => {
      const r = toRecord(item);
      return {
        userName: toStr(r.userName, ''),
        damage: toNum(r.damage, 0),
      };
    });
  }

  public getReadyCallbacks(): NativeCallbackEvent[] {
    return [
      {
        kind: 'zero_arg',
        sourceCode:
          this.state.mode === 1
            ? EVENT_MAP_COMMAND_CODES.SCENE_PUSH_EVENT_PUELLA_RAID
            : EVENT_MAP_COMMAND_CODES.SCENE_PUSH_EVENT_STORY_RAID,
        layerId: 12,
        family: 'story_puella_raid',
      },
    ];
  }

  public reload(payload: unknown): void {
    const data = toRecord(payload);
    if (Array.isArray(data.stampList)) {
      this.state.stampList = this.parseStamps(data.stampList);
    }
    if (Array.isArray(data.damageList)) {
      this.state.damageList = this.parseDamages(data.damageList);
    }
    if (data.hp !== undefined && data.hp !== null) {
      this.state.hp = toNum(data.hp, this.state.hp);
    }
    this.state.reloadCount += 1;
    this.reloadElapsedMs = 0;
  }

  public tick(deltaMs: number): ControllerResult {
    const res = emptyResult();
    if (deltaMs <= 0 || this.state.mode !== 1) return res;
    this.reloadElapsedMs += deltaMs;
    if (this.reloadElapsedMs >= this.autoReloadMs) {
      this.reloadElapsedMs -= this.autoReloadMs;
      res.callbacks.push({
        kind: 'json',
        payload: { type: 'reload' },
        sourceCode: EVENT_MAP_COMMAND_CODES.SCENE_PUSH_EVENT_PUELLA_RAID,
        layerId: 12,
        family: 'story_puella_raid',
      });
    }
    return res;
  }

  public handlePointer(phase: PointerPhase, screenX: number, screenY: number): ControllerResult {
    const res = emptyResult();
    if (phase !== 'end' || this.state.mode !== 1) return res;
    const hit = hitTestRect(
      screenX,
      screenY,
      this.state.hotspots.map((h) => ({ rect: h.rect, data: h }))
    );
    if (!hit) return res;
    res.callbacks.push({
      kind: 'json',
      payload: { type: hit.type },
      sourceCode: EVENT_MAP_COMMAND_CODES.SCENE_PUSH_EVENT_PUELLA_RAID,
      layerId: 12,
      family: 'story_puella_raid',
    });
    return res;
  }

  public getState(): StoryPuellaRaidState {
    return this.state;
  }
}

// ============================================================================
// 6. PuellaHistoriaController (1006-1007, Layer 17)
// ============================================================================

export class PuellaHistoriaController {
  private state: PuellaHistoriaState;

  constructor(payload: unknown) {
    const data = toRecord(payload);
    const rawVessel = toRecord(data.vesselSoul);
    const rawItems = Array.isArray(data.itemList) ? data.itemList.map((i) => toRecord(i)) : [];

    const allRawPts = [
      { x: toNum(rawVessel.x, 150), y: toNum(rawVessel.y, 375) },
      ...rawItems.map((i) => ({ x: toNum(i.x, 320), y: toNum(i.y, 317) })),
    ];
    const sourceSize = detectPuellaHistoriaSourceSize(allRawPts);

    const vScale = toNum(rawVessel.scale, 0.76) || 0.76;
    const vRawX = toNum(rawVessel.x, 150);
    const vRawY = toNum(rawVessel.y, 375);
    const vPos = projectPuellaHistoriaPoint(vRawX, vRawY, sourceSize.width, sourceSize.height);
    const vW = 140 * vScale;
    const vH = 180 * vScale;

    const items: PuellaHistoriaMirrorItem[] = rawItems.map((item, idx) => {
      const mRawX = toNum(item.x, 320 + idx * 124);
      const mRawY = toNum(item.y, 317);
      const mScale = toNum(item.scale, 0.76) || 0.76;
      const mPos = projectPuellaHistoriaPoint(mRawX, mRawY, sourceSize.width, sourceSize.height);
      const st = Math.max(0, Math.min(6, toInt(item.state, 0)));
      const mW = 128 * mScale;
      const mH = 200 * mScale;
      return {
        id: toInt(item.id, idx + 1),
        rawX: mRawX,
        rawY: mRawY,
        x: mPos.x,
        y: mPos.y,
        scale: mScale,
        state: st,
        stateName: PUELLA_HISTORIA_MIRROR_STATE_MAP[st] ?? 'before_event',
        isClear: toBool(item.isClear, false),
        openUp: toInt(item.openUp, 0),
        rect: { x: mPos.x - mW / 2, y: mPos.y - mH / 2, width: mW, height: mH },
      };
    });

    this.state = {
      sourceWidth: sourceSize.width,
      sourceHeight: sourceSize.height,
      vesselSoul: {
        rawX: vRawX,
        rawY: vRawY,
        x: vPos.x,
        y: vPos.y,
        scale: vScale,
        opened: toInt(rawVessel.opened, 0),
        effect: toInt(rawVessel.effect, 0),
        rect: { x: vPos.x - vW / 2, y: vPos.y - vH / 2, width: vW, height: vH },
      },
      items,
      clearAnimationCompleted: false,
    };
  }

  public getReadyCallbacks(): NativeCallbackEvent[] {
    const needsClearAnime =
      this.state.items.some((item) => item.isClear) || this.state.vesselSoul.effect !== 0;
    if (!needsClearAnime) return [];
    this.state.clearAnimationCompleted = true;
    return [
      {
        kind: 'json',
        payload: { type: 'clear' },
        sourceCode: EVENT_MAP_COMMAND_CODES.SCENE_PUSH_PUELLA_HISTORIA,
        layerId: 17,
        family: 'puella_historia',
      },
    ];
  }

  public handlePointer(phase: PointerPhase, screenX: number, screenY: number): ControllerResult {
    const res = emptyResult();
    if (phase !== 'end') return res;

    const mirrorHit = hitTestRect(
      screenX,
      screenY,
      this.state.items.map((item) => ({ rect: item.rect, data: item }))
    );
    if (mirrorHit) {
      res.callbacks.push({
        kind: 'json',
        payload: { type: 'selectItem', id: mirrorHit.id },
        sourceCode: EVENT_MAP_COMMAND_CODES.SCENE_PUSH_PUELLA_HISTORIA,
        layerId: 17,
        family: 'puella_historia',
      });
      return res;
    }

    if (rectContainsPoint(this.state.vesselSoul.rect, screenX, screenY)) {
      res.callbacks.push({
        kind: 'json',
        payload: { type: 'selectVesselSoul' },
        sourceCode: EVENT_MAP_COMMAND_CODES.SCENE_PUSH_PUELLA_HISTORIA,
        layerId: 17,
        family: 'puella_historia',
      });
    }
    return res;
  }

  public getState(): PuellaHistoriaState {
    return this.state;
  }
}

// ============================================================================
// 7. Scene0Controller (1020-1024, Layer 36)
// ============================================================================

export class Scene0Controller {
  private state: Scene0State;
  private readonly pointer = createPointerTracker();
  private readonly chartPanelRect: Rect2D = { x: 112, y: 68, width: 800, height: 440 };

  constructor(payload: unknown) {
    const data = toRecord(payload);
    const viewScale = toNum(data.viewScale, 1) > 0 ? toNum(data.viewScale, 1) : 1;
    const metrics = computeScene0StripMetrics(viewScale);

    const rawFilms = Array.isArray(data.filmList) ? data.filmList : [];
    const films: Scene0FilmData[] = rawFilms.map((rawFilm) => {
      const f = toRecord(rawFilm);
      const filmStatus = normalizeMapStatus(f.status ?? 'NEW').toUpperCase();
      const rawDays = Array.isArray(f.dayList) ? f.dayList : [];
      const dayList: Scene0DayData[] = rawDays.map((rawDay) => {
        const d = toRecord(rawDay);
        const dayStatus = normalizeMapStatus(d.status ?? 'NEW').toUpperCase();
        const msg = toStr(d.checkMessage, '');
        return {
          id: toInt(d.id, 0),
          section: toInt(d.section, 0),
          dayImageFileBase: toStr(d.dayImageFileBase, ''),
          status: dayStatus || 'NEW',
          statusIndex:
            (SCENE0_DAY_STATUS_MAP as Record<string, number>)[dayStatus] ?? SCENE0_DAY_STATUS_MAP.NEW,
          releaseCost: toInt(d.releaseCost, 0),
          checkMessage: msg,
          tooltipLines: msg ? msg.split(SCENE0_CHART_TOOLTIP_STYLE.lineSplit) : [],
        };
      });
      // Intentionally tolerates unknown `nextWaitDay` from JS without throwing
      return {
        id: toInt(f.id, 0),
        version: toInt(f.version, 1),
        status: filmStatus || 'NEW',
        statusIndex:
          (SCENE0_FILM_STATUS_MAP as Record<string, number>)[filmStatus] ??
          SCENE0_FILM_STATUS_MAP.NEW,
        maxDay: toInt(f.maxDay, dayList.length),
        isExtra: toBool(f.isExtra, false),
        hasList: toBool(f.hasList, false),
        focusDay: f.focusDay != null ? toInt(f.focusDay, 0) : null,
        focusSection: f.focusSection != null ? toInt(f.focusSection, 0) : null,
        isNextWait: toBool(f.isNextWait, false),
        dayList,
      };
    });

    const displayFilmId = toInt(data.displayFilmId, films[0]?.id ?? 1);
    const displayFilmVersion = toInt(data.displayFilmVersion, films[0]?.version ?? 1);
    const startChangeFilmId = data.startChangeFilmId != null ? toInt(data.startChangeFilmId, 0) : null;
    const startChangeFilmVersion =
      data.startChangeFilmVersion != null ? toInt(data.startChangeFilmVersion, 0) : null;

    this.state = {
      displayFilmId,
      displayFilmVersion,
      startChangeFilmId,
      startChangeFilmVersion,
      viewScale: metrics.viewScale,
      frameStride: metrics.frameStride,
      focusAnchorX: metrics.focusAnchorX,
      stripOffsetX: 0,
      focusedDayIndex: 0,
      focusedDayId: null,
      focusedSectionId: 0,
      tapLocked: false,
      chartOpen: false,
      selectedChartDayId: null,
      films,
      monitorCenter: { x: 456, y: 224 },
      leftArrowCenter: { x: 84, y: 448 },
      rightArrowCenter: { x: 740, y: 448 },
      stripY: 448,
    };

    this.applyInitialFocus();
  }

  public getActiveFilm(): Scene0FilmData | null {
    return (
      this.state.films.find(
        (f) => f.id === this.state.displayFilmId && f.version === this.state.displayFilmVersion
      ) ??
      this.state.films.find((f) => f.id === this.state.displayFilmId) ??
      this.state.films[0] ??
      null
    );
  }

  private applyInitialFocus(): void {
    const film = this.getActiveFilm();
    if (!film || film.dayList.length === 0) {
      this.state.focusedDayIndex = 0;
      this.state.focusedDayId = null;
      this.state.focusedSectionId = 0;
      this.state.stripOffsetX = 0;
      return;
    }
    let idx = film.dayList.length - 1; // Default focus = last day when focusDay omitted
    if (film.focusDay != null) {
      const found = film.dayList.findIndex(
        (d) => d.id === film.focusDay && (film.focusSection == null || d.section === film.focusSection)
      );
      if (found >= 0) idx = found;
    }
    this.snapToDayIndex(idx);
  }

  private snapToDayIndex(index: number): boolean {
    const film = this.getActiveFilm();
    if (!film || film.dayList.length === 0) return false;
    const clamped = Math.max(0, Math.min(film.dayList.length - 1, index));
    const changed = clamped !== this.state.focusedDayIndex;
    this.state.focusedDayIndex = clamped;
    const day = film.dayList[clamped];
    this.state.focusedDayId = day.id;
    this.state.focusedSectionId = day.section;
    this.state.stripOffsetX = clamped * this.state.frameStride;
    return changed;
  }

  public getDayCenterX(index: number): number {
    return this.state.focusAnchorX + index * this.state.frameStride - this.state.stripOffsetX;
  }

  private updateFocusWithHysteresis(): boolean {
    const film = this.getActiveFilm();
    if (!film || film.dayList.length === 0) return false;
    const currentIdx = this.state.focusedDayIndex;
    const currentX = this.getDayCenterX(currentIdx);
    // Deadband [455, 457]: stay on current day while its center is inside hysteresis band
    if (currentX >= SCENE0_HYSTERESIS_MIN_X && currentX <= SCENE0_HYSTERESIS_MAX_X) {
      return false;
    }
    const approx = Math.round(this.state.stripOffsetX / this.state.frameStride);
    const nextIdx = Math.max(0, Math.min(film.dayList.length - 1, approx));
    if (nextIdx === currentIdx) return false;
    const nextX = this.getDayCenterX(nextIdx);
    // Only flip once the new day crosses outside the opposite hysteresis edge
    if (
      (nextIdx > currentIdx && currentX < SCENE0_HYSTERESIS_MIN_X) ||
      (nextIdx < currentIdx && currentX > SCENE0_HYSTERESIS_MAX_X) ||
      Math.abs(nextX - this.state.focusAnchorX) < Math.abs(currentX - this.state.focusAnchorX)
    ) {
      this.state.focusedDayIndex = nextIdx;
      const day = film.dayList[nextIdx];
      this.state.focusedDayId = day.id;
      this.state.focusedSectionId = day.section;
      return true;
    }
    return false;
  }

  private clampStripOffset(): void {
    const film = this.getActiveFilm();
    const maxOffset = film && film.dayList.length > 0 ? (film.dayList.length - 1) * this.state.frameStride : 0;
    this.state.stripOffsetX = Math.max(0, Math.min(maxOffset, this.state.stripOffsetX));
  }

  /**
   * Auto-snaps to nearest day when stop deviation >= 1px (ScenarioPageView::fittingFilm).
   */
  public fittingFilm(): boolean {
    const film = this.getActiveFilm();
    if (!film || film.dayList.length === 0) return false;
    const nearest = Math.max(
      0,
      Math.min(film.dayList.length - 1, Math.round(this.state.stripOffsetX / this.state.frameStride))
    );
    const targetOffset = nearest * this.state.frameStride;
    if (Math.abs(this.state.stripOffsetX - targetOffset) >= 1) {
      return this.snapToDayIndex(nearest);
    }
    return false;
  }

  public getReadyCallbacks(): NativeCallbackEvent[] {
    if (this.state.startChangeFilmId == null) return [];
    return [
      {
        kind: 'zero_arg',
        sourceCode: EVENT_MAP_COMMAND_CODES.SCENE_PUSH_SCENARIO_PAGE,
        layerId: 36,
        family: 'scene0',
      },
    ];
  }

  /**
   * 1022 updateScene0StorySelectObject:
   * Updates matching DayData if `id` is provided, and ALWAYS invokes wakeup() even on `{}` empty payload!
   */
  public updateView(payload: unknown): void {
    const data = toRecord(payload);
    if (data.id !== undefined && data.id !== null) {
      const targetId = toInt(data.id, -1);
      const film = this.getActiveFilm();
      if (film) {
        const day = film.dayList.find(
          (d) =>
            d.id === targetId &&
            (data.section === undefined || d.section === toInt(data.section, d.section))
        );
        if (day) {
          if (data.status !== undefined) {
            const st = normalizeMapStatus(data.status).toUpperCase();
            day.status = st;
            day.statusIndex =
              (SCENE0_DAY_STATUS_MAP as Record<string, number>)[st] ?? day.statusIndex;
          }
          if (data.checkMessage !== undefined) {
            day.checkMessage = toStr(data.checkMessage, '');
            day.tooltipLines = day.checkMessage
              ? day.checkMessage.split(SCENE0_CHART_TOOLTIP_STYLE.lineSplit)
              : [];
          }
        }
      }
    }
    this.wakeup();
  }

  public wakeup(): void {
    this.state.tapLocked = false;
  }

  public openChart(): void {
    this.state.chartOpen = true;
    this.state.selectedChartDayId = null;
  }

  public closeChart(): void {
    this.state.chartOpen = false;
    this.state.selectedChartDayId = null;
  }

  /**
   * Wheel stepping: steps horizontal filmstrip by +/- 130*s (1 day per wheel notch).
   */
  public handleWheel(deltaY: number): ControllerResult {
    const res = emptyResult();
    if (this.state.chartOpen || deltaY === 0) return res;
    const step = deltaY > 0 ? 1 : -1;
    const changed = this.snapToDayIndex(this.state.focusedDayIndex + step);
    if (changed) {
      res.sideEffects.push({
        type: 'se',
        seId: SCENE0_DAY_CHANGE_SE_ID,
        reason: 'scene0_wheel_day_change',
      });
    }
    return res;
  }

  public getChartIconPositions(): Array<{ day: Scene0DayData; x: number; y: number }> {
    const film = this.getActiveFilm();
    if (!film) return [];
    const cols = 6;
    const startX = this.chartPanelRect.x + 84;
    const startY = this.chartPanelRect.y + 88;
    const pitchX = 122;
    const pitchY = 92;
    return film.dayList.map((day, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      return {
        day,
        x: startX + col * pitchX + SCENE0_CHART_ICON_OFFSET.x,
        y: startY + row * pitchY + SCENE0_CHART_ICON_OFFSET.y,
      };
    });
  }

  private emitNotifyFilmInfo(film: Scene0FilmData, day: Scene0DayData): NativeCallbackEvent {
    this.state.tapLocked = true;
    return {
      kind: 'json',
      payload: {
        filmId: film.id,
        filmVersion: film.version,
        sectionId: day.section,
        dayId: day.id,
      },
      sourceCode: EVENT_MAP_COMMAND_CODES.SCENE_PUSH_SCENARIO_PAGE,
      layerId: 36,
      family: 'scene0',
    };
  }

  public handlePointer(phase: PointerPhase, screenX: number, screenY: number): ControllerResult {
    const res = emptyResult();
    if (phase === 'begin') {
      this.pointer.active = true;
      this.pointer.startX = screenX;
      this.pointer.startY = screenY;
      this.pointer.lastX = screenX;
      this.pointer.lastY = screenY;
      this.pointer.dragging = false;
      return res;
    }
    if (phase === 'move') {
      if (!this.pointer.active) return res;
      if (this.state.chartOpen) return res;
      if (
        !this.pointer.dragging &&
        hasExceededDragThreshold(
          this.pointer.startX,
          this.pointer.startY,
          screenX,
          screenY,
          DRAG_THRESHOLD_SCENE0_PX
        )
      ) {
        this.pointer.dragging = true;
      }
      if (this.pointer.dragging) {
        const dx = screenX - this.pointer.lastX;
        this.state.stripOffsetX -= dx;
        this.clampStripOffset();
        if (this.updateFocusWithHysteresis()) {
          res.sideEffects.push({
            type: 'se',
            seId: SCENE0_DAY_CHANGE_SE_ID,
            reason: 'scene0_drag_day_change',
          });
        }
      }
      this.pointer.lastX = screenX;
      this.pointer.lastY = screenY;
      return res;
    }
    if (phase === 'cancel') {
      this.pointer.active = false;
      this.pointer.dragging = false;
      return res;
    }

    const wasDragging =
      this.pointer.dragging ||
      (this.pointer.active &&
        hasExceededDragThreshold(
          this.pointer.startX,
          this.pointer.startY,
          screenX,
          screenY,
          DRAG_THRESHOLD_SCENE0_PX
        ));
    this.pointer.active = false;
    this.pointer.dragging = false;

    if (wasDragging) {
      if (!this.state.chartOpen) {
        const changed = this.fittingFilm();
        if (changed) {
          res.sideEffects.push({
            type: 'se',
            seId: SCENE0_DAY_CHANGE_SE_ID,
            reason: 'scene0_snap_day_change',
          });
        }
      }
      return res;
    }

    // Overview Chart mode (1023/1024)
    if (this.state.chartOpen) {
      if (!rectContainsPoint(this.chartPanelRect, screenX, screenY)) {
        this.closeChart();
        res.callbacks.push({
          kind: 'json',
          payload: { status: 'popList' },
          sourceCode: EVENT_MAP_COMMAND_CODES.SCENE_PUSH_SCENARIO_LIST,
          layerId: 36,
          family: 'scene0',
        });
        return res;
      }
      const chartHit = hitTestRadial(
        screenX,
        screenY,
        this.getChartIconPositions().map((entry) => ({ x: entry.x, y: entry.y, data: entry.day })),
        SCENE0_CHART_ICON_RADIUS_PX
      );
      if (chartHit) {
        this.state.selectedChartDayId = chartHit.id;
      }
      return res;
    }

    if (this.state.tapLocked) {
      return res;
    }

    const film = this.getActiveFilm();
    if (!film || film.dayList.length === 0) return res;

    // 1. Left / Right navigation arrows (r=48px)
    if (
      Math.hypot(screenX - this.state.leftArrowCenter.x, screenY - this.state.leftArrowCenter.y) <=
      SCENE0_RING_DAY_ARROW_RADIUS_PX
    ) {
      if (this.snapToDayIndex(this.state.focusedDayIndex - 1)) {
        res.sideEffects.push({
          type: 'se',
          seId: SCENE0_DAY_CHANGE_SE_ID,
          reason: 'scene0_arrow_prev',
        });
      }
      return res;
    }
    if (
      Math.hypot(screenX - this.state.rightArrowCenter.x, screenY - this.state.rightArrowCenter.y) <=
      SCENE0_RING_DAY_ARROW_RADIUS_PX
    ) {
      if (this.snapToDayIndex(this.state.focusedDayIndex + 1)) {
        res.sideEffects.push({
          type: 'se',
          seId: SCENE0_DAY_CHANGE_SE_ID,
          reason: 'scene0_arrow_next',
        });
      }
      return res;
    }

    // 2. Monitor main screen tap (r=128px)
    if (
      Math.hypot(screenX - this.state.monitorCenter.x, screenY - this.state.monitorCenter.y) <=
      SCENE0_MONITOR_RADIUS_PX
    ) {
      const day = film.dayList[this.state.focusedDayIndex];
      if (day) {
        res.callbacks.push(this.emitNotifyFilmInfo(film, day));
      }
      return res;
    }

    // 3. Filmstrip day cell tap (r=48px, strictly gated by touchX < 768)
    if (screenX < SCENE0_DAY_TAP_MAX_X) {
      const dayCandidates = film.dayList.map((day, idx) => ({
        x: this.getDayCenterX(idx),
        y: this.state.stripY,
        data: { day, idx },
      }));
      const dayHit = hitTestRadial(screenX, screenY, dayCandidates, SCENE0_RING_DAY_ARROW_RADIUS_PX);
      if (dayHit) {
        this.snapToDayIndex(dayHit.idx);
        res.callbacks.push(this.emitNotifyFilmInfo(film, dayHit.day));
      }
    }

    return res;
  }

  public getState(): Scene0State {
    return this.state;
  }
}

// ============================================================================
// 8. Companion Controllers: AnotherQuest (341-345, Layer 10) & MajoMemoria (1025-1026, Layer 37)
// ============================================================================

export class AnotherQuestController {
  private state: AnotherQuestState;

  constructor(part: 1 | 2, payload: unknown) {
    if (part === 1) {
      const ring = Array.isArray(payload)
        ? payload.map((v) => toInt(v, 0)).filter((v) => v > 0)
        : [...ANOTHER_QUEST_PART1_CHAPTER_RING];
      this.state = {
        part: 1,
        assetPath: ANOTHER_QUEST_PART1_EXPORT_JSON,
        chapterRing: ring.length > 0 ? ring : [...ANOTHER_QUEST_PART1_CHAPTER_RING],
        focusId: ring[0] ?? ANOTHER_QUEST_PART1_CHAPTER_RING[0],
        lastRotation: 'stay',
        logoId: null,
        textId: null,
        logoPath: null,
        textPath: null,
        movement: 'stay',
      };
    } else {
      const data = toRecord(payload);
      const logoId = toInt(data.logoId, 1);
      const textId = toInt(data.textId, 1);
      this.state = {
        part: 2,
        assetPath: ANOTHER_QUEST_PART2_EXPORT_JSON,
        chapterRing: [],
        focusId: null,
        lastRotation: 'stay',
        logoId,
        textId,
        logoPath: `${ANOTHER_QUEST_PART2_BASE_DIR}logo/another_quest_2nd_logo_${pad2(logoId)}.png`,
        textPath: `${ANOTHER_QUEST_PART2_BASE_DIR}sub_chap_text/another_quest_2nd_sub_chap_text_${pad2(textId)}.png`,
        movement: 'stay_page',
      };
    }
  }

  public playPart1(payload: unknown): void {
    if (this.state.part !== 1) return;
    const data = toRecord(payload);
    const focusId = toInt(data.focusId, this.state.focusId ?? 0);
    const isRight = toBool(data.isRightRotation, true);
    this.state.focusId = focusId;
    this.state.lastRotation = isRight ? 'rotation_r' : 'rotation_l';
    this.state.movement = this.state.lastRotation;
    if (this.state.chapterRing.length > 1) {
      const idx = this.state.chapterRing.indexOf(focusId);
      if (idx >= 0) {
        this.state.chapterRing = [
          ...this.state.chapterRing.slice(idx),
          ...this.state.chapterRing.slice(0, idx),
        ];
      }
    }
  }

  public playPart2(payload: unknown): void {
    if (this.state.part !== 2) return;
    const data = toRecord(payload);
    const logoId = toInt(data.logoId, this.state.logoId ?? 1);
    const textId = toInt(data.textId, this.state.textId ?? 1);
    this.state.logoId = logoId;
    this.state.textId = textId;
    this.state.logoPath = `${ANOTHER_QUEST_PART2_BASE_DIR}logo/another_quest_2nd_logo_${pad2(logoId)}.png`;
    this.state.textPath = `${ANOTHER_QUEST_PART2_BASE_DIR}sub_chap_text/another_quest_2nd_sub_chap_text_${pad2(textId)}.png`;
    this.state.movement = 'open_page';
  }

  public getState(): AnotherQuestState {
    return this.state;
  }
}

export class EventGetMajoMemoriaController {
  private state: EventGetMajoMemoriaState;

  constructor(payload: unknown) {
    const data = toRecord(payload);
    // Compatible with both integer and numeric string (LbUtility::getStrToInt)
    const memoriaId = toInt(data.memoriaId, 0);
    this.state = {
      memoriaId,
      cardImagePath: `resource/image_native/memoria/memoria_${memoriaId}_c.png`,
      majoImagePath: `${EVENT_GET_MAJO_MEMORIA_BASE_DIR}evt_image_majo_${memoriaId}.png`,
      bgExportJsonPath: `${EVENT_GET_MAJO_MEMORIA_BASE_DIR}evt_majo_memoria_get_bg.ExportJson`,
      fgExportJsonPath: `${EVENT_GET_MAJO_MEMORIA_BASE_DIR}evt_majo_memoria_get.ExportJson`,
      transitionLayerId: TRANSITION_LAYER_ID,
      touchEnabled: true,
      phase: 'ready',
    };
  }

  public getInitSideEffects(): EngineSideEffectEvent[] {
    return [
      {
        type: 'se',
        seId: EVENT_GET_MAJO_MEMORIA_SE_ID,
        reason: 'event_get_majo_memoria_open',
      },
    ];
  }

  public handlePointer(phase: PointerPhase): ControllerResult {
    const res = emptyResult();
    if (phase !== 'end' || !this.state.touchEnabled) return res;
    this.state.touchEnabled = false;
    this.state.phase = 'completed';
    res.callbacks.push({
      kind: 'zero_arg',
      sourceCode: EVENT_MAP_COMMAND_CODES.SCENE_PUSH_EVENT_WITCH_EXCHANGE_ANIME,
      layerId: 37,
      family: 'companion_majo_memoria',
    });
    return res;
  }

  public getState(): EventGetMajoMemoriaState {
    return this.state;
  }
}
