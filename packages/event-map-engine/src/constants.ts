/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * Authoritative constants, 40 command descriptors, 9 independent SceneLayer IDs,
 * and 11+ ELF-decoded enum tables for the unified activity node-map engine.
 * Source of truth: reverse/docs/M4_EVENT_MAPS_AND_SCENES_SPEC.md & event_map_contracts.json.
 */

export const STAGE_WIDTH = 1024;
export const STAGE_HEIGHT = 576;

export const DRAG_THRESHOLD_MAP_PX = 12;
export const DRAG_THRESHOLD_SCENE0_PX = 16;

export type SceneLayerId = 10 | 12 | 13 | 14 | 15 | 16 | 17 | 36 | 37;

export const SCENE_LAYER_IDS: readonly SceneLayerId[] = [10, 12, 13, 14, 15, 16, 17, 36, 37] as const;
export const TRANSITION_LAYER_ID = 33 as const;

export type EventMapFamily =
  | 'single_raid'
  | 'dungeon'
  | 'branch'
  | 'event_raid'
  | 'story_puella_raid'
  | 'puella_historia'
  | 'scene0'
  | 'companion_another_quest'
  | 'companion_majo_memoria';

export type CommandDispatchKind = 'push' | 'pop' | 'observer' | 'observer_no_funcmap';

export interface EventMapCommandMeta {
  readonly code: number;
  readonly jsConst: string;
  readonly family: EventMapFamily;
  readonly layerId: SceneLayerId;
  readonly kind: CommandDispatchKind;
  readonly overlayAboveWebView?: boolean;
}

export const EVENT_MAP_COMMAND_CODES = {
  // Companion: AnotherQuest (Layer 10)
  SCENE_PUSH_ANOTHER_QUEST_PART1: 341,
  SCENE_POP_ANOTHER_QUEST: 342,
  SCENE_PLAY_ANOTHER_QUEST_PART1: 343,
  SCENE_PUSH_ANOTHER_QUEST_PART2: 344,
  SCENE_PLAY_ANOTHER_QUEST_PART2: 345,

  // EventRaid / MultipleRaid (Layer 16)
  SCENE_PUSH_EVENT_RAID: 363,
  SCENE_POP_EVENT_RAID: 364,
  SCENE_SHOW_REWARD_EVENT_RAID: 365,
  SCENE_APP_BOSS_EVENT_RAID: 366,
  SCENE_CANCEL_SELECT_BOSS_EVENT_RAID: 367,
  SCENE_PUSH_MESSAGE_EVENT_RAID: 368,
  SCENE_FOCUS_POINT_EVENT_RAID: 369,
  SCENE_APP_ENEMY_EVENT_RAID: 397,

  // EventBranch (Layer 13)
  SCENE_PUSH_EVENT_BRANCH: 371,
  SCENE_RESUME_EVENT_BRANCH: 372,
  SCENE_POP_EVENT_BRANCH: 373,

  // SingleRaid (Layer 14)
  SCENE_PUSH_EVENT_SINGLE_RAID: 381,
  SCENE_HIDE_EVENT_SINGLE_RAID: 382,
  SCENE_SHOW_EVENT_SINGLE_RAID: 383,
  SCENE_POP_EVENT_SINGLE_RAID: 384,
  SCENE_ENABLE_TAP_EVENT_SINGLE_RAID: 385,
  SCENE_VIEW_SCALE_EVENT_SINGLE_RAID: 386,

  // EventDungeon (Layer 15)
  SCENE_PUSH_EVENT_DUNGEON: 391,
  SCENE_POP_EVENT_DUNGEON: 392,
  SCENE_DECIDE_EVENT_DUNGEON: 393,
  SCENE_FOCUS_EVENT_DUNGEON: 394,
  SCENE_RANDOM_ICON_EVENT_DUNGEON: 398,

  // StoryRaid / PuellaRaid (Layer 12)
  SCENE_PUSH_EVENT_STORY_RAID: 395,
  SCENE_POP_EVENT_STORY_RAID: 396,
  SCENE_PUSH_EVENT_PUELLA_RAID: 1008,
  SCENE_RELOAD_EVENT_PUELLA_RAID: 1009,

  // PuellaHistoria (Layer 17)
  SCENE_PUSH_PUELLA_HISTORIA: 1006,
  SCENE_POP_PUELLA_HISTORIA: 1007,

  // Scene0 ScenarioPage (Layer 36)
  SCENE_PUSH_SCENARIO_PAGE: 1020,
  SCENE_POP_SCENARIO_PAGE: 1021,
  SCENE_UPDATE_SCENARIO_PAGE: 1022,
  SCENE_PUSH_SCENARIO_LIST: 1023,
  SCENE_POP_SCENARIO_LIST: 1024,

  // Companion: EventGetMajoMemoria (Layer 37 + transition 33)
  SCENE_PUSH_EVENT_WITCH_EXCHANGE_ANIME: 1025,
  SCENE_POP_EVENT_WITCH_EXCHANGE_ANIME: 1026,
} as const;

export const EVENT_MAP_COMMAND_LIST: readonly EventMapCommandMeta[] = [
  // AnotherQuest (341-345, Layer 10)
  { code: 341, jsConst: 'SCENE_PUSH_ANOTHER_QUEST_PART1', family: 'companion_another_quest', layerId: 10, kind: 'push' },
  { code: 342, jsConst: 'SCENE_POP_ANOTHER_QUEST', family: 'companion_another_quest', layerId: 10, kind: 'pop' },
  { code: 343, jsConst: 'SCENE_PLAY_ANOTHER_QUEST_PART1', family: 'companion_another_quest', layerId: 10, kind: 'observer' },
  { code: 344, jsConst: 'SCENE_PUSH_ANOTHER_QUEST_PART2', family: 'companion_another_quest', layerId: 10, kind: 'push' },
  { code: 345, jsConst: 'SCENE_PLAY_ANOTHER_QUEST_PART2', family: 'companion_another_quest', layerId: 10, kind: 'observer' },

  // EventRaid (363-369, 397, Layer 16)
  { code: 363, jsConst: 'SCENE_PUSH_EVENT_RAID', family: 'event_raid', layerId: 16, kind: 'push' },
  { code: 364, jsConst: 'SCENE_POP_EVENT_RAID', family: 'event_raid', layerId: 16, kind: 'pop' },
  { code: 365, jsConst: 'SCENE_SHOW_REWARD_EVENT_RAID', family: 'event_raid', layerId: 16, kind: 'observer' },
  { code: 366, jsConst: 'SCENE_APP_BOSS_EVENT_RAID', family: 'event_raid', layerId: 16, kind: 'observer' },
  { code: 367, jsConst: 'SCENE_CANCEL_SELECT_BOSS_EVENT_RAID', family: 'event_raid', layerId: 16, kind: 'observer' },
  { code: 368, jsConst: 'SCENE_PUSH_MESSAGE_EVENT_RAID', family: 'event_raid', layerId: 16, kind: 'observer' },
  { code: 369, jsConst: 'SCENE_FOCUS_POINT_EVENT_RAID', family: 'event_raid', layerId: 16, kind: 'observer' },
  { code: 397, jsConst: 'SCENE_APP_ENEMY_EVENT_RAID', family: 'event_raid', layerId: 16, kind: 'observer' },

  // EventBranch (371-373, Layer 13)
  { code: 371, jsConst: 'SCENE_PUSH_EVENT_BRANCH', family: 'branch', layerId: 13, kind: 'push' },
  { code: 372, jsConst: 'SCENE_RESUME_EVENT_BRANCH', family: 'branch', layerId: 13, kind: 'observer' },
  { code: 373, jsConst: 'SCENE_POP_EVENT_BRANCH', family: 'branch', layerId: 13, kind: 'pop' },

  // SingleRaid (381-386, Layer 14)
  { code: 381, jsConst: 'SCENE_PUSH_EVENT_SINGLE_RAID', family: 'single_raid', layerId: 14, kind: 'push' },
  { code: 382, jsConst: 'SCENE_HIDE_EVENT_SINGLE_RAID', family: 'single_raid', layerId: 14, kind: 'observer' },
  { code: 383, jsConst: 'SCENE_SHOW_EVENT_SINGLE_RAID', family: 'single_raid', layerId: 14, kind: 'observer' },
  { code: 384, jsConst: 'SCENE_POP_EVENT_SINGLE_RAID', family: 'single_raid', layerId: 14, kind: 'pop' },
  { code: 385, jsConst: 'SCENE_ENABLE_TAP_EVENT_SINGLE_RAID', family: 'single_raid', layerId: 14, kind: 'observer' },
  { code: 386, jsConst: 'SCENE_VIEW_SCALE_EVENT_SINGLE_RAID', family: 'single_raid', layerId: 14, kind: 'observer' },

  // EventDungeon (391-394, 398, Layer 15)
  { code: 391, jsConst: 'SCENE_PUSH_EVENT_DUNGEON', family: 'dungeon', layerId: 15, kind: 'push' },
  { code: 392, jsConst: 'SCENE_POP_EVENT_DUNGEON', family: 'dungeon', layerId: 15, kind: 'pop' },
  { code: 393, jsConst: 'SCENE_DECIDE_EVENT_DUNGEON', family: 'dungeon', layerId: 15, kind: 'observer' },
  { code: 394, jsConst: 'SCENE_FOCUS_EVENT_DUNGEON', family: 'dungeon', layerId: 15, kind: 'observer_no_funcmap' },
  { code: 398, jsConst: 'SCENE_RANDOM_ICON_EVENT_DUNGEON', family: 'dungeon', layerId: 15, kind: 'observer' },

  // StoryRaid / PuellaRaid (395-396, 1008-1009, Layer 12)
  { code: 395, jsConst: 'SCENE_PUSH_EVENT_STORY_RAID', family: 'story_puella_raid', layerId: 12, kind: 'push' },
  { code: 396, jsConst: 'SCENE_POP_EVENT_STORY_RAID', family: 'story_puella_raid', layerId: 12, kind: 'pop' },
  { code: 1008, jsConst: 'SCENE_PUSH_EVENT_PUELLA_RAID', family: 'story_puella_raid', layerId: 12, kind: 'push' },
  { code: 1009, jsConst: 'SCENE_RELOAD_EVENT_PUELLA_RAID', family: 'story_puella_raid', layerId: 12, kind: 'observer' },

  // PuellaHistoria (1006-1007, Layer 17)
  { code: 1006, jsConst: 'SCENE_PUSH_PUELLA_HISTORIA', family: 'puella_historia', layerId: 17, kind: 'push' },
  { code: 1007, jsConst: 'SCENE_POP_PUELLA_HISTORIA', family: 'puella_historia', layerId: 17, kind: 'pop' },

  // Scene0 ScenarioPage (1020-1024, Layer 36)
  { code: 1020, jsConst: 'SCENE_PUSH_SCENARIO_PAGE', family: 'scene0', layerId: 36, kind: 'push' },
  { code: 1021, jsConst: 'SCENE_POP_SCENARIO_PAGE', family: 'scene0', layerId: 36, kind: 'pop' },
  { code: 1022, jsConst: 'SCENE_UPDATE_SCENARIO_PAGE', family: 'scene0', layerId: 36, kind: 'observer' },
  { code: 1023, jsConst: 'SCENE_PUSH_SCENARIO_LIST', family: 'scene0', layerId: 36, kind: 'observer' },
  { code: 1024, jsConst: 'SCENE_POP_SCENARIO_LIST', family: 'scene0', layerId: 36, kind: 'observer' },

  // EventGetMajoMemoria (1025-1026, Layer 37 + transition 33)
  {
    code: 1025,
    jsConst: 'SCENE_PUSH_EVENT_WITCH_EXCHANGE_ANIME',
    family: 'companion_majo_memoria',
    layerId: 37,
    kind: 'push',
    overlayAboveWebView: true,
  },
  {
    code: 1026,
    jsConst: 'SCENE_POP_EVENT_WITCH_EXCHANGE_ANIME',
    family: 'companion_majo_memoria',
    layerId: 37,
    kind: 'pop',
    overlayAboveWebView: true,
  },
] as const;

export const EVENT_MAP_COMMAND_META_BY_CODE: Readonly<Record<number, EventMapCommandMeta>> =
  EVENT_MAP_COMMAND_LIST.reduce<Record<number, EventMapCommandMeta>>((acc, item) => {
    acc[item.code] = item;
    return acc;
  }, {});

export function isEventMapCommandCode(code: number): boolean {
  return Object.prototype.hasOwnProperty.call(EVENT_MAP_COMMAND_META_BY_CODE, code);
}

// --- ELF-Decoded Enum Tables ---

export const SINGLE_RAID_TYPE_TABLE = ['NONE', 'HUGE', 'HISTORIA', 'MEMORIA'] as const;
export type SingleRaidType = (typeof SINGLE_RAID_TYPE_TABLE)[number];

export const SINGLE_RAID_STATUS_TABLE = [
  'NEW',
  'IN_BATTLE',
  'FINAL_BATTLE',
  'CLEAR',
  'DISABLE',
  'DISABLE_CLEAR',
  'HIDE',
] as const;
export type SingleRaidStatus = (typeof SINGLE_RAID_STATUS_TABLE)[number];
export const SINGLE_RAID_TAPPABLE_MAX_INDEX = 5;

export const SINGLE_RAID_ICON_TYPE_TABLE = [
  'NORMAL',
  'STORY',
  'CHALLENGE',
  'BOSS',
  'LAST',
  'EYESIGHT',
  'SMELL',
  'HEARING',
  'TASTE',
  'TOUCH',
  'SUB_ITEM',
] as const;
export type SingleRaidIconType = (typeof SINGLE_RAID_ICON_TYPE_TABLE)[number];

export const SINGLE_RAID_CLEAR_TABLE = ['NO_CLEAR', 'CLEAR', 'COMPLETE'] as const;
export type SingleRaidClearStatus = (typeof SINGLE_RAID_CLEAR_TABLE)[number];

export const BRANCH_FLOW_STATUS_TABLE = [
  'NEW',
  'CLEAR',
  'COMPLETE',
  'PLAY',
  'AGAIN',
  'DISABLE',
  'HIDE',
] as const;
export type BranchFlowStatus = (typeof BRANCH_FLOW_STATUS_TABLE)[number];
export const BRANCH_FLOW_TAPPABLE_MAX_INDEX = 5;

export const DUNGEON_ICON_CATEGORY_TABLE = [
  'BATTLE',
  'BOSS_BATTLE',
  'BOX',
  'HEAL',
  'DAMAGE',
  'RANDOM',
] as const;
export type DungeonIconCategory = (typeof DUNGEON_ICON_CATEGORY_TABLE)[number];

export const STORY_RAID_TYPE_TABLE = ['RAID_HUGE', 'RAID_HISTORIA'] as const;
export type StoryRaidType = (typeof STORY_RAID_TYPE_TABLE)[number];

export const STORY_RAID_BATTLE_STATE_TABLE = ['IN_BATTLE', 'FIRST_BATTLE', 'FINAL_BATTLE'] as const;
export type StoryRaidBattleState = (typeof STORY_RAID_BATTLE_STATE_TABLE)[number];

export const STORY_RAID_ATTRIBUTE_TABLE = [
  'FIRE',
  'WATER',
  'TIMBER',
  'LIGHT',
  'DARK',
  'VOID',
] as const;
export type StoryRaidAttribute = (typeof STORY_RAID_ATTRIBUTE_TABLE)[number];

export const STORY_RAID_ATTRIBUTE_FILE_TABLE = [
  'evt_sr_battle_att_fire.png',
  'evt_sr_battle_att_water.png',
  'evt_sr_battle_att_timber.png',
  'evt_sr_battle_att_light.png',
  'evt_sr_battle_att_dark.png',
  'evt_sr_battle_att_void.png',
] as const;

export const PUELLA_HISTORIA_MIRROR_STATE_MAP: Readonly<Record<number, string>> = {
  0: 'before_event',
  1: 'open_event_uncleared',
  2: 'open_event_clear',
  3: 'after_event_none_uncleared',
  4: 'after_event_none_clear',
  5: 'after_event_clear_uncleared',
  6: 'after_event_clear',
};
export const PUELLA_HISTORIA_MIRROR_MAX_NUM = 6;
export const PUELLA_HISTORIA_GEM_MAX_NUM = 2;

export const SCENE0_DAY_STATUS_MAP = {
  READY: 0,
  NEW: 1,
  CLEAR: 2,
  DISABLE: 3,
  BROKEN: 4,
} as const;
export type Scene0DayStatus = keyof typeof SCENE0_DAY_STATUS_MAP;

export const SCENE0_FILM_STATUS_MAP = {
  READY: 0,
  NEW: 1,
  CLEAR: 2,
  DISABLE: 3,
  HIDE: 4,
} as const;
export type Scene0FilmStatus = keyof typeof SCENE0_FILM_STATUS_MAP;

// --- Family Specific Constants ---

export const SINGLE_RAID_TILE_SIZE = 2048;
export const SINGLE_RAID_TILE_STRIDE = 2047.5;
export const SINGLE_RAID_HIT_RADIUS_PX = 60;
export const SINGLE_RAID_SAFE_RECT = {
  minX: 50,
  minBottomY: 36,
  maxRightMargin: 0,
  minTopY: 50,
} as const;

export const DUNGEON_TILE_SIZE = 1024;
export const DUNGEON_TILE_STRIDE = 1023.5;
export const DUNGEON_HIT_RADIUS_PX = 60;
export const DUNGEON_FOCUS_OFFSET_COCOS = { x: 0, y: 190 } as const;

export const BRANCH_CELL_PITCH_X = 176;
export const BRANCH_CELL_PITCH_Y = 136;
export const BRANCH_ORIGIN_X = 244;
export const BRANCH_ORIGIN_Y = 151;
export const BRANCH_CANVAS_PAD_X = 708;
export const BRANCH_CANVAS_PAD_Y = 303;
export const BRANCH_PORT_HALF_W = 64;
export const BRANCH_PORT_HALF_H = 44;
export const BRANCH_HIT_RADIUS_PX = 60;
export const BRANCH_DRAWER_SHIFT_THRESHOLD_X = 600;
export const BRANCH_SAFE_RECT = {
  minX: 137,
  minBottomY: 36,
  maxRightMargin: 0,
  minTopY: 50,
} as const;

export const EVENT_RAID_TILE_SIZE = 2048;
export const EVENT_RAID_TILE_STRIDE = 2047.5;
export const EVENT_RAID_HIT_RADIUS_PX = 100;
export const EVENT_RAID_ENEMY_DEBOUNCE_MS = 500;
export const EVENT_RAID_BOSS_FOCUS_OFFSET_COCOS = { x: -104, y: -90 } as const;
export const EVENT_RAID_MESSAGE_STYLE = {
  typewriterSecPerChar: 0.02,
  holdSec: 1.0,
  fontSizePx: 26,
  lineHeightPx: 38,
  maxWidthPx: 421,
  colorHex: '#5B5B5B',
} as const;

export const EVENT_RAID_CALLBACKS = {
  PUSH: 'SCENE_PUSH_EVENT_RAID',
  SHOW_REWARD: 'SCENE_SHOW_REWARD_EVENT_RAID',
  APP_BOSS: 'SCENE_APP_BOSS_EVENT_RAID',
  APP_ENEMY: 'SCENE_APP_ENEMY_EVENT_RAID',
} as const;

export const STORY_RAID_AUTO_RELOAD_MS = 60_000;
export const STORY_RAID_HOTSPOT_OFFSETS_COCOS = {
  normal: { x: 190, y: -100 },
  bossHistoria: { x: 10, y: -80 },
  bossWalpurgis: { x: 3, y: 30 },
} as const;

export const SCENE0_FRAME_STRIDE_BASE = 130;
export const SCENE0_FOCUS_ANCHOR_X = 456;
export const SCENE0_HYSTERESIS_MIN_X = 455;
export const SCENE0_HYSTERESIS_MAX_X = 457;
export const SCENE0_SNAP_THRESHOLD_PX = 1;
export const SCENE0_DAY_CHANGE_SE_ID = 3;
export const SCENE0_RING_DAY_ARROW_RADIUS_PX = 48;
export const SCENE0_DAY_TAP_MAX_X = 768;
export const SCENE0_MONITOR_RADIUS_PX = 128;
export const SCENE0_CHART_ICON_OFFSET = { x: 0, y: -12 } as const;
export const SCENE0_CHART_ICON_RADIUS_PX = 36;
export const SCENE0_CHART_TOOLTIP_STYLE = {
  lineSplit: '@',
  lineStepPx: 21,
  maxWidthPx: 256,
  fontSizePx: 15,
} as const;

// Official path retains the authentic typo `anotherQuest/1nd/`
export const ANOTHER_QUEST_PART1_EXPORT_JSON =
  'resource/image_native/scene/anotherQuest/1nd/web_0021.ExportJson';
export const ANOTHER_QUEST_PART1_DIR = 'resource/image_native/scene/anotherQuest/1nd/';
export const ANOTHER_QUEST_PART1_CHAPTER_RING = [2001, 2002, 2004, 2005, 2006] as const;
export const ANOTHER_QUEST_PART2_BASE_DIR = 'resource/image_native/scene/anotherQuest/2nd/';
export const ANOTHER_QUEST_PART2_EXPORT_JSON =
  'resource/image_native/scene/anotherQuest/2nd/anime/another_quest_2nd_bg.ExportJson';

export const EVENT_GET_MAJO_MEMORIA_BASE_DIR =
  'resource/image_native/scene/event/single_raid/anime/memoria/';
export const EVENT_GET_MAJO_MEMORIA_START_DELAY_MS = 500;
export const EVENT_GET_MAJO_MEMORIA_SE_ID = 31;
