/* SPDX-License-Identifier: GPL-3.0-only */

/**
 * Full 177-command native protocol table verified against `libmadomagi_native.so`
 * (ARM64, v1.7.4 / v1.7.7 byte-identical) and `nativeCommand.js` (T1/T2/T3 specs).
 */
export enum GameCommandCode {
  // Bucket 0: web::DataCommand (1..97, 35 entries)
  DATA_CLEAR_WEB_CACHE = 1,
  DATA_REMOVE_ASSET = 2,
  DATA_REMOVE_ASSET_FILE = 3,
  DATA_ASSET_FILE_EXIST = 4,
  DATA_CALL_TOUCHES_BEGIN = 5,
  DATA_CALL_TOUCHES_MOVE = 6,
  DATA_CALL_TOUCHES_END = 7,
  DATA_CALL_TOUCHES_CLEAR = 8,
  DATA_AWAKE_PURCHASE = 10,
  DATA_PURCHASE_ITEM = 11,
  DATA_GET_PURCHASE_STATE = 12,
  DATA_GET_SNS_USER_ID = 20,
  DATA_GET_APP_VERSION = 21,
  DATA_GET_DOWNLOAD_CONFIG = 22,
  DATA_GET_DEVICE_INFO = 23,
  DATA_GET_ACCESS_TOKEN = 24,
  DATA_CLOSE_APP = 25,
  DATA_SET_DOWNLOAD_CONFIG = 26,
  DATA_GET_STORY_STORED_DATA = 27,
  DATA_GET_FONT = 30,
  DATA_INITIALIZE_SNS_USER_ID = 40,
  DATA_INITIALIZE_CONFIG = 41,
  DATA_OPEN_URL = 50,
  DATA_GET_BASE64 = 60,
  DATA_SET_CLIPBOARD = 62,
  DATA_GET_CLIPBOARD = 63,
  DATA_GET_REWARD = 70,
  DATA_DELETE_REWARD = 71,
  /** @deprecated Unregistered in libmadomagi_native.so */
  DATA_SET_FOX = 80,
  DATA_SET_ADJUST = 81,
  DATA_SET_TD_LOGIN = 82,
  DATA_OPEN_EDIT_BOX = 90,
  /** Native-only active handler: web::DataCommand::getQuestReplayDataId */
  DATA_GET_QUEST_REPLAY_DATA_ID = 95,
  /** Native-only 4B RET stub: web::DataCommand::deleteQuestReplayData */
  DATA_DELETE_QUEST_REPLAY_DATA = 96,
  DATA_GET_QUEST_REPLAY_VERSION = 97,

  // Bucket 1: web::SoundCommand (100..131, 16 entries)
  SOUND_BGM_PLAY = 100,
  SOUND_BGM_STOP = 101,
  SOUND_BGM_RESUME = 102,
  SOUND_BGM_PAUSE = 103,
  SOUND_BGM_SET_VOL = 104,
  SOUND_BGM_GET_VOL = 105,
  SOUND_SE_PLAY = 110,
  SOUND_SE_STOP = 111,
  SOUND_SE_SET_VOL = 114,
  SOUND_SE_GET_VOL = 115,
  SOUND_VO_PLAY = 120,
  SOUND_VO_STOP = 121,
  SOUND_VO_SET_VOL = 124,
  SOUND_VO_GET_VOL = 125,
  /** Note: JS calls this SOUND_SUR_PLAY/startSur, but native routes to jingle/ (SeCategory=1)! */
  SOUND_SUR_PLAY = 130,
  /** Note: JS calls this SOUND_SUR_STOP/stopSur, but native routes to jingleStop! */
  SOUND_SUR_STOP = 131,

  // Bucket 2: web::SceneCommand (201..292, 27 entries)
  SCENE_PUSH_WEBVIEW = 201,
  SCENE_POP_WEBVIEW = 202,
  SCENE_REPLACE_WEBVIEW = 203,
  SCENE_PUSH_LOADING = 211,
  SCENE_PUSH_DOWNLOAD = 221,
  SCENE_GET_CONF_DELETE_DATA = 222,
  SCENE_SET_CONF_DELETE_DATA = 223,
  SCENE_PUSH_GACHA = 231,
  SCENE_PUSH_PRESENT = 232,
  SCENE_POP_GACHA = 233,
  SCENE_PUSH_EVOLUTION = 241,
  SCENE_PUSH_MEMORIA_COMPOSE = 251,
  SCENE_PUSH_STORY = 261,
  SCENE_PUSH_QUEST_STORY = 262,
  SCENE_PUSH_BRANCH_STORY = 263,
  SCENE_PUSH_STORY_STORED_DATA = 264,
  SCENE_PUSH_QUEST = 271,
  SCENE_POP_QUEST = 272,
  SCENE_PUSH_QUEST_REPLAY = 275,
  SCENE_SEND_QUEST_REPLAY_DATA = 276,
  SCENE_PUSH_CAMERA = 280,
  SCENE_POP_CAMERA = 281,
  SCENE_SWAP_CAMERA = 282,
  SCENE_ZOOM_CAMERA = 283,
  SCENE_CAPTURE_CAMERA = 284,
  /** @deprecated Unregistered in libmadomagi_native.so */
  SCENE_PUSH_CHAT = 291,
  /** @deprecated Unregistered in libmadomagi_native.so */
  SCENE_POP_CHAT = 292,

  // Bucket 3: web::SceneCommand (301..398, 39 entries)
  SCENE_PUSH_TOP = 301,
  SCENE_POP_TOP = 302,
  SCENE_PUSH_GENERAL_STORY = 311,
  SCENE_POP_GENERAL_STORY = 312,
  SCENE_PUSH_QUEST_STORED_DATA = 321,
  SCENE_PUSH_PROLOGUE = 331,
  SCENE_PUSH_ANOTHER_QUEST = 341,
  SCENE_POP_ANOTHER_QUEST = 342,
  SCENE_PLAY_ANOTHER_QUEST = 343,
  SCENE_PUSH_ANOTHER_QUEST_PART2 = 344,
  SCENE_PLAY_ANOTHER_QUEST_PART2 = 345,
  SCENE_PUSH_MOVIE = 351,
  SCENE_POP_MOVIE = 352,
  SCENE_PUSH_CANT_SKIP_MOVIE = 353,
  SCENE_PUSH_MOVIE_CHAR = 361,
  SCENE_PUSH_EVENT_RAID = 363,
  SCENE_POP_EVENT_RAID = 364,
  SCENE_SHOW_REWARD_EVENT_RAID = 365,
  SCENE_APP_BOSS_EVENT_RAID = 366,
  SCENE_CANCEL_SELECTED_BOSS_EVENT_RAID = 367,
  SCENE_PUSH_MESSAGE_EVENT_RAID = 368,
  SCENE_FOCUS_POINT_EVENT_RAID = 369,
  SCENE_PUSH_EVENT_BRANCH = 371,
  SCENE_RESUME_EVENT_BRANCH = 372,
  SCENE_POP_EVENT_BRANCH = 373,
  SCENE_PUSH_EVENT_SINGLE_RAID = 381,
  SCENE_HIDE_EVENT_SINGLE_RAID = 382,
  SCENE_SHOW_EVENT_SINGLE_RAID = 383,
  SCENE_POP_EVENT_SINGLE_RAID = 384,
  SCENE_ENABLE_TAP_EVENT_SINGLE_RAID = 385,
  SCENE_VIEW_SCALE_EVENT_SINGLE_RAID = 386,
  SCENE_PUSH_EVENT_DUNGEON = 391,
  SCENE_POP_EVENT_DUNGEON = 392,
  SCENE_DECIDE_EVENT_DUNGEON = 393,
  /** No SceneCommand::mFuncMap slot; delivered solely via Bucket 3 observer broadcast to DungeonView */
  SCENE_FOCUS_EVENT_DUNGEON = 394,
  SCENE_PUSH_EVENT_STORY_RAID = 395,
  SCENE_POP_EVENT_STORY_RAID = 396,
  SCENE_APP_ENEMY_EVENT_RAID = 397,
  SCENE_RANDOM_ICON_EVENT_DUNGEON = 398,

  // Bucket 4: web::DisplayCommand (400..491, 23 entries)
  DISPLAY_SET_WEBVIEW_VISIBLE = 400,
  DISPLAY_CHANGE_BG = 410,
  DISPLAY_REMOVE_BG = 411,
  /** @deprecated Unregistered in .so; real Live2D entry is 311/312/481/482 */
  DISPLAY_ADD_L2D = 420,
  /** @deprecated Unregistered in .so; real Live2D entry is 311/312/481/482 */
  DISPLAY_REMOVE_L2D = 421,
  /** @deprecated Unregistered in .so; original typo PALY preserved */
  DISPLAY_PALY_L2D_MOTION = 422,
  DISPLAY_ADD_MINI = 430,
  DISPLAY_REMOVE_MINI = 431,
  DISPLAY_ADD_MINI_ARRAY = 432,
  DISPLAY_REMOVE_MINI_ARRAY = 433,
  DISPLAY_PLAY_COMPOSE_EFFECT = 450,
  DISPLAY_SHOW_COMPOSE_RESULT = 451,
  DISPLAY_HIDE_COMPOSE = 452,
  DISPLAY_PLAY_COMPOSE_MAGIA = 460,
  DISPLAY_PLAY_AWAKE_ABILITY = 465,
  DISPLAY_PLAY_AWAKE_ABILITIES = 466,
  DISPLAY_PLAY_COMPOSE_ATTRIBUTES = 467,
  DISPLAY_PLAY_NORMAL_GACHA_TOP = 470,
  DISPLAY_STOP_NORMAL_GACHA_TOP = 471,
  DISPLAY_PLAY_GENERAL_STORY = 481,
  DISPLAY_PLAY_ONE_SHOT_STORY = 482,
  /** T3 verified slot 8: web::DisplayMemoriaTop */
  DISPLAY_PLAY_MEMORIA_TOP = 490,
  /** T3 verified slot 8: web::DisplayMemoriaTop */
  DISPLAY_STOP_MEMORIA_TOP = 491,

  // Bucket 5: web::NotificationCommand (500..524, 12 entries)
  NOTI_GET_CONF_PNOTE = 500,
  NOTI_AWAKE_PNOTE = 501,
  NOTI_TURN_ON_PNOTE = 502,
  NOTI_TURN_OFF_PNOTE = 503,
  /** @deprecated Unregistered in libmadomagi_native.so */
  NOTI_GET_CONF_WEEKLY_QUEST = 510,
  /** @deprecated Unregistered in libmadomagi_native.so */
  NOTI_TURN_ON_WEEKLY_QUEST = 511,
  /** @deprecated Unregistered in libmadomagi_native.so */
  NOTI_TURN_OFF_WEEKLY_QUEST = 512,
  NOTI_GET_CONF_AP_FULL = 520,
  NOTI_TURN_ON_AP_FULL = 521,
  NOTI_TURN_OFF_AP_FULL = 522,
  NOTI_CANCEL_AP_FULL = 523,
  /** @deprecated Unregistered in libmadomagi_native.so */
  NOTI_STORY_RAID_BOSS_DIED = 524,

  // Bucket 6: web::DisplayCommand (600..631, 8 entries)
  DISPLAY_PLAY_FORMATION = 600,
  DISPLAY_STOP_FORMATION = 601,
  /** T3 verified slot 10: web::DisplayWeeklyQuestTop */
  DISPLAY_PLAY_WEEKLY_QUEST_TOP = 610,
  /** T3 verified slot 10: web::DisplayWeeklyQuestTop */
  DISPLAY_STOP_WEEKLY_QUEST_TOP = 611,
  DISPLAY_PLAY_FORMATION_ENEMY = 620,
  DISPLAY_STOP_FORMATION_ENEMY = 621,
  DISPLAY_PLAY_EFFECT = 630,
  DISPLAY_STOP_EFFECT = 631,

  // Bucket 10: web::SceneCommand (1000..1026, 17 entries)
  SCENE_PUSH_EMOTION_BOARD = 1000,
  SCENE_POP_EMOTION_BOARD = 1001,
  SCENE_SCALE_EMOTION_BOARD = 1002,
  /** Original spelling APLAY preserved */
  SCENE_APLAY_EMOTION_BOARD = 1003,
  SCENE_CENTERING_EMOTION_BOARD = 1004,
  SCENE_PUSH_CHAPTER2_MIRROR_BATTLE = 1005,
  SCENE_PUSH_PUELLA_HISTORIA = 1006,
  SCENE_POP_PUELLA_HISTORIA = 1007,
  SCENE_PUSH_EVENT_PUELLA_RAID = 1008,
  SCENE_RELOAD_EVENT_PUELLA_RAID = 1009,
  SCENE_PUSH_SCENARIO_PAGE = 1020,
  SCENE_POP_SCENARIO_PAGE = 1021,
  SCENE_UPDATE_SCENARIO_PAGE = 1022,
  SCENE_PUSH_SCENARIO_LIST = 1023,
  SCENE_POP_SCENARIO_LIST = 1024,
  SCENE_PUSH_EVENT_WITCH_EXCHANGE_ANIME = 1025,
  SCENE_POP_EVENT_WITCH_EXCHANGE_ANIME = 1026,
}

export type CommandBucketId = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 10;

export const VALID_COMMAND_BUCKETS = new Set<number>([0, 1, 2, 3, 4, 5, 6, 10]);

export type CommandStatus =
  | 'active'
  | 'observer_only'
  | 'observer_only_no_funcmap'
  | 'noop_stub'
  | 'native_only'
  | 'unregistered';

export type CallbackChannelName =
  | 'nativeCallback'
  | 'saveDataCallback'
  | 'purchaseCallback'
  | 'getBaseData'
  | 'configCallback'
  | 'androidBackKey'
  | 'questRetire'
  | 'suspendAwake';

export type GlobalHookName =
  | 'g_sns'
  | 'appVersionGet'
  | 'fontDataGet'
  | 'setDeviceInfo'
  | 'locationHash';

export interface CallbackChannelSpec {
  readonly channel: CallbackChannelName;
  readonly selector: string;
  readonly eventName: string;
}

/** Exact 8 jQuery DOM event channels defined in base.js L128 */
export const CALLBACK_CHANNELS: Readonly<Record<CallbackChannelName, CallbackChannelSpec>> = {
  nativeCallback: { channel: 'nativeCallback', selector: '#commandDiv', eventName: 'nativeCallback' },
  saveDataCallback: { channel: 'saveDataCallback', selector: '#commandDiv', eventName: 'saveDataCallback' },
  purchaseCallback: { channel: 'purchaseCallback', selector: '#commandDiv', eventName: 'purchaseCallback' },
  getBaseData: { channel: 'getBaseData', selector: '#baseReceive', eventName: 'getBaseData' },
  configCallback: { channel: 'configCallback', selector: '#configCallback', eventName: 'configCallback' },
  androidBackKey: { channel: 'androidBackKey', selector: '#androidBackKey', eventName: 'androidBackKey' },
  questRetire: { channel: 'questRetire', selector: '#questRetire', eventName: 'questRetire' },
  suspendAwake: { channel: 'suspendAwake', selector: '#suspendAwake', eventName: 'suspendAwake' },
};

/** Exact 5 direct global JS hooks (not routed through jQuery DOM events) */
export const DIRECT_GLOBAL_HOOKS: readonly GlobalHookName[] = [
  'g_sns',
  'appVersionGet',
  'fontDataGet',
  'setDeviceInfo',
  'locationHash',
];

export const UNREGISTERED_COMMAND_CODES = new Set<number>([
  GameCommandCode.DATA_SET_FOX,
  GameCommandCode.SCENE_PUSH_CHAT,
  GameCommandCode.SCENE_POP_CHAT,
  GameCommandCode.DISPLAY_ADD_L2D,
  GameCommandCode.DISPLAY_REMOVE_L2D,
  GameCommandCode.DISPLAY_PALY_L2D_MOTION,
  GameCommandCode.NOTI_GET_CONF_WEEKLY_QUEST,
  GameCommandCode.NOTI_TURN_ON_WEEKLY_QUEST,
  GameCommandCode.NOTI_TURN_OFF_WEEKLY_QUEST,
  GameCommandCode.NOTI_STORY_RAID_BOSS_DIED,
]);

export const OBSERVER_ONLY_COMMAND_CODES = new Set<number>([
  GameCommandCode.SCENE_SWAP_CAMERA,
  GameCommandCode.SCENE_ZOOM_CAMERA,
  GameCommandCode.SCENE_CAPTURE_CAMERA,
  GameCommandCode.SCENE_PLAY_ANOTHER_QUEST,
  GameCommandCode.SCENE_PLAY_ANOTHER_QUEST_PART2,
  GameCommandCode.SCENE_SHOW_REWARD_EVENT_RAID,
  GameCommandCode.SCENE_APP_BOSS_EVENT_RAID,
  GameCommandCode.SCENE_CANCEL_SELECTED_BOSS_EVENT_RAID,
  GameCommandCode.SCENE_PUSH_MESSAGE_EVENT_RAID,
  GameCommandCode.SCENE_FOCUS_POINT_EVENT_RAID,
  GameCommandCode.SCENE_RESUME_EVENT_BRANCH,
  GameCommandCode.SCENE_HIDE_EVENT_SINGLE_RAID,
  GameCommandCode.SCENE_SHOW_EVENT_SINGLE_RAID,
  GameCommandCode.SCENE_ENABLE_TAP_EVENT_SINGLE_RAID,
  GameCommandCode.SCENE_VIEW_SCALE_EVENT_SINGLE_RAID,
  GameCommandCode.SCENE_DECIDE_EVENT_DUNGEON,
  GameCommandCode.SCENE_FOCUS_EVENT_DUNGEON,
  GameCommandCode.SCENE_APP_ENEMY_EVENT_RAID,
  GameCommandCode.SCENE_RANDOM_ICON_EVENT_DUNGEON,
  GameCommandCode.DISPLAY_PLAY_GENERAL_STORY,
  GameCommandCode.DISPLAY_PLAY_ONE_SHOT_STORY,
  GameCommandCode.SCENE_SCALE_EMOTION_BOARD,
  GameCommandCode.SCENE_APLAY_EMOTION_BOARD,
  GameCommandCode.SCENE_CENTERING_EMOTION_BOARD,
  GameCommandCode.SCENE_RELOAD_EVENT_PUELLA_RAID,
  GameCommandCode.SCENE_UPDATE_SCENARIO_PAGE,
  GameCommandCode.SCENE_PUSH_SCENARIO_LIST,
  GameCommandCode.SCENE_POP_SCENARIO_LIST,
]);

export const NOOP_STUB_COMMAND_CODES = new Set<number>([
  GameCommandCode.DATA_GET_ACCESS_TOKEN,
]);

export const NATIVE_ONLY_COMMAND_CODES = new Set<number>([
  GameCommandCode.DATA_GET_QUEST_REPLAY_DATA_ID,
  GameCommandCode.DATA_DELETE_QUEST_REPLAY_DATA,
]);

/** T3-verified DisplayCommandManager 13-slot delegate mapping (corrected 490/491 -> DisplayMemoriaTop) */
export const DISPLAY_DELEGATE_SLOTS: Readonly<Record<number, { slot: number; className: string }>> = {
  [GameCommandCode.DISPLAY_CHANGE_BG]: { slot: 0, className: 'DisplayBg' },
  [GameCommandCode.DISPLAY_REMOVE_BG]: { slot: 0, className: 'DisplayBg' },
  [GameCommandCode.DISPLAY_ADD_MINI]: { slot: 1, className: 'DisplayMiniChar' },
  [GameCommandCode.DISPLAY_REMOVE_MINI]: { slot: 1, className: 'DisplayMiniChar' },
  [GameCommandCode.DISPLAY_ADD_MINI_ARRAY]: { slot: 2, className: 'DisplayMiniArray' },
  [GameCommandCode.DISPLAY_REMOVE_MINI_ARRAY]: { slot: 2, className: 'DisplayMiniArray' },
  [GameCommandCode.DISPLAY_PLAY_COMPOSE_EFFECT]: { slot: 3, className: 'DisplayCompose' },
  [GameCommandCode.DISPLAY_SHOW_COMPOSE_RESULT]: { slot: 3, className: 'DisplayCompose' },
  [GameCommandCode.DISPLAY_HIDE_COMPOSE]: { slot: 3, className: 'DisplayCompose' },
  [GameCommandCode.DISPLAY_PLAY_COMPOSE_MAGIA]: { slot: 4, className: 'DisplayComposeMagia' },
  [GameCommandCode.DISPLAY_PLAY_AWAKE_ABILITY]: { slot: 5, className: 'DisplayAwakeAbility' },
  [GameCommandCode.DISPLAY_PLAY_AWAKE_ABILITIES]: { slot: 5, className: 'DisplayAwakeAbility' },
  [GameCommandCode.DISPLAY_PLAY_COMPOSE_ATTRIBUTES]: { slot: 6, className: 'DisplayComposeAttributes' },
  [GameCommandCode.DISPLAY_PLAY_NORMAL_GACHA_TOP]: { slot: 7, className: 'DisplayNormalGachaTop' },
  [GameCommandCode.DISPLAY_STOP_NORMAL_GACHA_TOP]: { slot: 7, className: 'DisplayNormalGachaTop' },
  [GameCommandCode.DISPLAY_PLAY_MEMORIA_TOP]: { slot: 8, className: 'DisplayMemoriaTop' },
  [GameCommandCode.DISPLAY_STOP_MEMORIA_TOP]: { slot: 8, className: 'DisplayMemoriaTop' },
  [GameCommandCode.DISPLAY_PLAY_FORMATION]: { slot: 9, className: 'DisplayFormation' },
  [GameCommandCode.DISPLAY_STOP_FORMATION]: { slot: 9, className: 'DisplayFormation' },
  [GameCommandCode.DISPLAY_PLAY_WEEKLY_QUEST_TOP]: { slot: 10, className: 'DisplayWeeklyQuestTop' },
  [GameCommandCode.DISPLAY_STOP_WEEKLY_QUEST_TOP]: { slot: 10, className: 'DisplayWeeklyQuestTop' },
  [GameCommandCode.DISPLAY_PLAY_FORMATION_ENEMY]: { slot: 11, className: 'DisplayFormationEnemy' },
  [GameCommandCode.DISPLAY_STOP_FORMATION_ENEMY]: { slot: 11, className: 'DisplayFormationEnemy' },
  [GameCommandCode.DISPLAY_PLAY_EFFECT]: { slot: 12, className: 'DisplayEffect' },
  [GameCommandCode.DISPLAY_STOP_EFFECT]: { slot: 12, className: 'DisplayEffect' },
};

export interface CommandDescriptor {
  readonly code: number;
  readonly name: string;
  readonly bucket: number;
  readonly status: CommandStatus;
  readonly delegate?: { readonly slot: number; readonly className: string };
}

function classifyCommandStatus(code: number): CommandStatus {
  if (code === GameCommandCode.SCENE_FOCUS_EVENT_DUNGEON) return 'observer_only_no_funcmap';
  if (UNREGISTERED_COMMAND_CODES.has(code)) return 'unregistered';
  if (NOOP_STUB_COMMAND_CODES.has(code)) return 'noop_stub';
  if (NATIVE_ONLY_COMMAND_CODES.has(code)) return 'native_only';
  if (OBSERVER_ONLY_COMMAND_CODES.has(code)) return 'observer_only';
  return 'active';
}

const commandDescriptorMap = new Map<number, CommandDescriptor>();
for (const [key, value] of Object.entries(GameCommandCode)) {
  if (typeof value === 'number') {
    commandDescriptorMap.set(value, {
      code: value,
      name: key,
      bucket: Math.trunc(value / 100),
      status: classifyCommandStatus(value),
      delegate: DISPLAY_DELEGATE_SLOTS[value],
    });
  }
}

/** Complete 177-entry command descriptor registry */
export const COMMAND_DESCRIPTORS: ReadonlyMap<number, CommandDescriptor> = commandDescriptorMap;

export function getCommandDescriptor(code: number): CommandDescriptor | undefined {
  return commandDescriptorMap.get(code);
}

export function getCommandBucket(code: number): number {
  return Math.trunc(code / 100);
}

/**
 * Scene commands that expect a fallback auto-callback when no interactive scene is mounted yet.
 * Note: 233 (SCENE_POP_GACHA) and ghost code 320 are strictly excluded!
 * For 231/232, the callback payload MUST be the exact string "GachaResult".
 */
export const AUTO_CALLBACK_SCENE_CODES = new Set<number>([
  GameCommandCode.SCENE_PUSH_DOWNLOAD,
  GameCommandCode.SCENE_PUSH_GACHA,
  GameCommandCode.SCENE_PUSH_PRESENT,
  GameCommandCode.SCENE_PUSH_EVOLUTION,
  GameCommandCode.SCENE_PUSH_MEMORIA_COMPOSE,
  GameCommandCode.SCENE_PUSH_STORY,
  GameCommandCode.SCENE_PUSH_QUEST_STORY,
  GameCommandCode.SCENE_PUSH_BRANCH_STORY,
  GameCommandCode.SCENE_PUSH_STORY_STORED_DATA,
  GameCommandCode.SCENE_PUSH_TOP,
  GameCommandCode.SCENE_PUSH_PROLOGUE,
  GameCommandCode.SCENE_PUSH_MOVIE,
  GameCommandCode.SCENE_PUSH_CANT_SKIP_MOVIE,
  GameCommandCode.SCENE_PUSH_MOVIE_CHAR,
  GameCommandCode.SCENE_PUSH_EVENT_WITCH_EXCHANGE_ANIME,
]);

/**
 * Exact fallback callback argument for scene commands when stubbed/auto-completed.
 * Returns `undefined` when native emits a 0-argument `nativeCallback();`.
 */
export function getStubSceneCallbackArg(code: number): unknown {
  if (code === GameCommandCode.SCENE_PUSH_GACHA || code === GameCommandCode.SCENE_PUSH_PRESENT) {
    return 'GachaResult';
  }
  if (code === GameCommandCode.SCENE_PUSH_BRANCH_STORY) {
    return { alternativeIdList: [] };
  }
  if (code === GameCommandCode.SCENE_PUSH_PROLOGUE) {
    return 'prologue';
  }
  return undefined;
}
