/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * Exact 8-family coordinate projection math from native JSON / Cocos2d bottom-left
 * into HTML5 Top-Left logical stage space (1024x576).
 *
 * CRITICAL Y-AXIS WATERSHED (must NEVER be unified into a single projection):
 * - Y INVERTED in native (CocosY = H - jsonY) -> Top-Left HTML5 directly uses (x, y):
 *     SingleRaid (14), EventBranch (13), EventRaid (16)
 * - Y NOT INVERTED in native (CocosY = jsonY) -> Top-Left HTML5 flips Y (H - y):
 *     EventDungeon (15), StoryRaid/PuellaRaid (12), PuellaHistoria (17), Scene0 (36)
 */
import {
  BRANCH_CANVAS_PAD_X,
  BRANCH_CANVAS_PAD_Y,
  BRANCH_CELL_PITCH_X,
  BRANCH_CELL_PITCH_Y,
  BRANCH_ORIGIN_X,
  BRANCH_ORIGIN_Y,
  DUNGEON_TILE_SIZE,
  DUNGEON_TILE_STRIDE,
  EVENT_RAID_TILE_SIZE,
  EVENT_RAID_TILE_STRIDE,
  SCENE0_CHART_ICON_OFFSET,
  SCENE0_DAY_TAP_MAX_X,
  SCENE0_FOCUS_ANCHOR_X,
  SCENE0_FRAME_STRIDE_BASE,
  SCENE0_HYSTERESIS_MAX_X,
  SCENE0_HYSTERESIS_MIN_X,
  SCENE0_SNAP_THRESHOLD_PX,
  SINGLE_RAID_TILE_SIZE,
  SINGLE_RAID_TILE_STRIDE,
  STAGE_HEIGHT,
  STAGE_WIDTH,
  STORY_RAID_HOTSPOT_OFFSETS_COCOS,
} from './constants';
import type { Point2D, Size2D } from './types';

export function screenTopLeftToCocosBottomLeft(
  x: number,
  y: number,
  stageHeight = STAGE_HEIGHT
): Point2D {
  return { x, y: stageHeight - y };
}

export function cocosBottomLeftToScreenTopLeft(
  x: number,
  y: number,
  stageHeight = STAGE_HEIGHT
): Point2D {
  return { x, y: stageHeight - y };
}

// --- 1. SingleRaid (Layer 14, Y inverted in native -> direct Top-Left) ---

export function computeSingleRaidCanvasSize(mapWidth: number, mapHeight: number): Size2D {
  const w = Math.max(1, Math.floor(mapWidth || 1));
  const h = Math.max(1, Math.floor(mapHeight || 1));
  return {
    width: w * SINGLE_RAID_TILE_SIZE - (w - 1) * 0.5,
    height: h * SINGLE_RAID_TILE_SIZE - (h - 1) * 0.5,
  };
}

export function projectSingleRaidPoint(rawX: number, rawY: number): { x: number; y: number; zOrder: number } {
  return {
    x: rawX,
    y: rawY,
    zOrder: Math.floor(rawY / 2) + 20,
  };
}

export function buildSingleRaidTileGrid(
  mapWidth: number,
  mapHeight: number,
  mapPrefix: string
): Array<{ row: number; col: number; x: number; y: number; path: string }> {
  const w = Math.max(1, Math.floor(mapWidth || 1));
  const h = Math.max(1, Math.floor(mapHeight || 1));
  const tiles: Array<{ row: number; col: number; x: number; y: number; path: string }> = [];
  for (let row = 0; row < h; row += 1) {
    for (let col = 0; col < w; col += 1) {
      tiles.push({
        row,
        col,
        x: col * SINGLE_RAID_TILE_STRIDE,
        y: row * SINGLE_RAID_TILE_STRIDE,
        path: mapPrefix
          ? `resource/image_native/scene/event/${mapPrefix}${row}${col}.png`
          : '',
      });
    }
  }
  return tiles;
}

// --- 2. EventDungeon (Layer 15, Y NOT inverted in native -> flipped in Top-Left) ---

export function computeDungeonCanvasSize(
  mapWidth: number,
  mapHeight: number,
  viewScale = 1
): Size2D {
  const w = Math.max(1, Math.floor(mapWidth || 1));
  const h = Math.max(1, Math.floor(mapHeight || 1));
  const s = viewScale > 0 ? viewScale : 1;
  return {
    width: (w * DUNGEON_TILE_SIZE - (w - 1) * 0.5) * s,
    height: (h * DUNGEON_TILE_SIZE - (h - 1) * 0.5) * s,
  };
}

export function projectDungeonPoint(
  rawX: number,
  rawY: number,
  canvasHeight: number,
  viewScale = 1
): Point2D {
  const s = viewScale > 0 ? viewScale : 1;
  return {
    x: rawX * s,
    y: canvasHeight - rawY * s,
  };
}

export function buildDungeonTileGrid(
  mapWidth: number,
  mapHeight: number,
  mapId: number,
  viewScale = 1
): Array<{ row: number; col: number; x: number; y: number; path: string }> {
  const w = Math.max(1, Math.floor(mapWidth || 1));
  const h = Math.max(1, Math.floor(mapHeight || 1));
  const s = viewScale > 0 ? viewScale : 1;
  const tiles: Array<{ row: number; col: number; x: number; y: number; path: string }> = [];
  for (let row = 0; row < h; row += 1) {
    for (let col = 0; col < w; col += 1) {
      tiles.push({
        row,
        col,
        x: col * DUNGEON_TILE_STRIDE * s,
        y: row * DUNGEON_TILE_STRIDE * s,
        path: `resource/image_native/scene/event/evt_dungeon_map_${mapId}_${row}${col}.png`,
      });
    }
  }
  return tiles;
}

// --- 3. EventBranch (Layer 13, Y inverted in native -> direct Top-Left grid) ---

export function computeBranchCanvasSize(
  maxGridX: number,
  maxGridY: number,
  visibleWidth = STAGE_WIDTH,
  visibleHeight = STAGE_HEIGHT
): Size2D {
  const mx = Math.max(0, maxGridX);
  const my = Math.max(0, maxGridY);
  return {
    width: Math.max(mx * BRANCH_CELL_PITCH_X + BRANCH_CANVAS_PAD_X, visibleWidth),
    height: Math.max(my * BRANCH_CELL_PITCH_Y + BRANCH_CANVAS_PAD_Y, visibleHeight),
  };
}

export function projectBranchGridPoint(gridX: number, gridY: number): Point2D {
  return {
    x: BRANCH_ORIGIN_X + BRANCH_CELL_PITCH_X * gridX,
    y: BRANCH_ORIGIN_Y + BRANCH_CELL_PITCH_Y * gridY,
  };
}

// --- 4. EventRaid / MultipleRaid (Layer 16, Y inverted in native -> direct Top-Left) ---

export function computeEventRaidCanvasSize(mapWidth: number, mapHeight: number): Size2D {
  const w = Math.max(1, Math.floor(mapWidth || 1));
  const h = Math.max(1, Math.floor(mapHeight || 1));
  return {
    width: w * EVENT_RAID_TILE_SIZE - (w - 1) * 0.5,
    height: h * EVENT_RAID_TILE_SIZE - (h - 1) * 0.5,
  };
}

export function projectEventRaidPoint(rawX: number, rawY: number): Point2D {
  return { x: rawX, y: rawY };
}

export function buildEventRaidTileGrid(
  mapWidth: number,
  mapHeight: number
): Array<{ row: number; col: number; x: number; y: number; path: string }> {
  const w = Math.max(1, Math.floor(mapWidth || 1));
  const h = Math.max(1, Math.floor(mapHeight || 1));
  const tiles: Array<{ row: number; col: number; x: number; y: number; path: string }> = [];
  for (let row = 0; row < h; row += 1) {
    for (let col = 0; col < w; col += 1) {
      tiles.push({
        row,
        col,
        x: col * EVENT_RAID_TILE_STRIDE,
        y: row * EVENT_RAID_TILE_STRIDE,
        path: `resource/image_native/scene/event/multiple_raid/map/evt_multiple_raid_map_${row}${col}.png`,
      });
    }
  }
  return tiles;
}

// --- 5. StoryRaid / PuellaRaid (Layer 12, Y NOT inverted -> center-relative Top-Left) ---

export function projectStoryRaidOffset(
  offsetX: number,
  offsetY: number,
  visibleWidth = STAGE_WIDTH,
  visibleHeight = STAGE_HEIGHT
): Point2D {
  return {
    x: visibleWidth / 2 + offsetX,
    y: visibleHeight / 2 - offsetY,
  };
}

export function getStoryRaidMode1Hotspots(
  isWalpurgis: boolean,
  visibleWidth = STAGE_WIDTH,
  visibleHeight = STAGE_HEIGHT
): Array<{
  type: 'normal' | 'boss';
  bone: string;
  x: number;
  y: number;
  rect: { x: number; y: number; width: number; height: number };
}> {
  const normalOffset = STORY_RAID_HOTSPOT_OFFSETS_COCOS.normal;
  const bossOffset = isWalpurgis
    ? STORY_RAID_HOTSPOT_OFFSETS_COCOS.bossWalpurgis
    : STORY_RAID_HOTSPOT_OFFSETS_COCOS.bossHistoria;
  const normalPos = projectStoryRaidOffset(normalOffset.x, normalOffset.y, visibleWidth, visibleHeight);
  const bossPos = projectStoryRaidOffset(bossOffset.x, bossOffset.y, visibleWidth, visibleHeight);
  const boxW = 148;
  const boxH = 128;
  return [
    {
      type: 'normal',
      bone: 'boss_icon',
      x: normalPos.x,
      y: normalPos.y,
      rect: { x: normalPos.x - boxW / 2, y: normalPos.y - boxH / 2, width: boxW, height: boxH },
    },
    {
      type: 'boss',
      bone: 'last_icon',
      x: bossPos.x,
      y: bossPos.y,
      rect: { x: bossPos.x - boxW / 2, y: bossPos.y - boxH / 2, width: boxW, height: boxH },
    },
  ];
}

// --- 6. PuellaHistoria (Layer 17, Y NOT inverted -> Top-Left with 1024/1280 scaling) ---

export function detectPuellaHistoriaSourceSize(
  points: ReadonlyArray<{ x: number; y: number }>
): Size2D {
  let maxX = 0;
  let maxY = 0;
  for (const pt of points) {
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y > maxY) maxY = pt.y;
  }
  if (maxX > 1060) {
    return { width: 1280, height: STAGE_HEIGHT };
  }
  if (maxY > 600) {
    return { width: STAGE_WIDTH, height: 768 };
  }
  return { width: STAGE_WIDTH, height: STAGE_HEIGHT };
}

export function projectPuellaHistoriaPoint(
  rawX: number,
  rawY: number,
  sourceWidth = STAGE_WIDTH,
  sourceHeight = STAGE_HEIGHT,
  stageWidth = STAGE_WIDTH,
  stageHeight = STAGE_HEIGHT
): Point2D {
  const sx = sourceWidth > 0 ? stageWidth / sourceWidth : 1;
  const sy = sourceHeight > 0 ? stageHeight / sourceHeight : 1;
  return {
    x: rawX * sx,
    y: stageHeight - rawY * sy,
  };
}

// --- 7. Scene0 ScenarioPage (Layer 36, Y NOT inverted -> horizontal filmstrip) ---

export interface Scene0StripMetrics {
  viewScale: number;
  frameStride: number;
  focusAnchorX: number;
  hysteresisMinX: number;
  hysteresisMaxX: number;
  snapThresholdPx: number;
  dayTapMaxX: number;
  chartIconOffset: Point2D;
}

export function computeScene0StripMetrics(viewScale = 1): Scene0StripMetrics {
  const s = viewScale > 0 ? viewScale : 1;
  return {
    viewScale: s,
    frameStride: SCENE0_FRAME_STRIDE_BASE * s,
    focusAnchorX: SCENE0_FOCUS_ANCHOR_X,
    hysteresisMinX: SCENE0_HYSTERESIS_MIN_X,
    hysteresisMaxX: SCENE0_HYSTERESIS_MAX_X,
    snapThresholdPx: SCENE0_SNAP_THRESHOLD_PX,
    dayTapMaxX: SCENE0_DAY_TAP_MAX_X,
    chartIconOffset: { x: SCENE0_CHART_ICON_OFFSET.x, y: SCENE0_CHART_ICON_OFFSET.y },
  };
}
