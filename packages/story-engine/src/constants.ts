/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * Complete reverse-engineered T4 ADV Story Engine enums, priority table,
 * layer orders, color tables, and asset constants (`libmadomagi_native.so`).
 */

/** 18 CommandType unit enums (`StoryUnitFactory::createInstance @ 0xcfe5b8`) */
export enum CommandType {
  Narration = 0,
  FreeNarration = 1,
  Effect = 2,
  AnimationTurn = 3,
  TurnChange = 4,
  Bg = 5,
  Sound = 6,
  Message = 7,
  Subtitle = 8,
  Movie = 9,
  Item = 10,
  Chara = 11,
  Log = 12,
  Delay = 13,
  GroupSelect = 14,
  Chapter = 15,
  InputText = 16,
  Armature = 17,
}

/** 4 StoryDisplayType modes (`StoryTurnManager::createTurnQueue @ 0xc71408`) */
export enum StoryDisplayType {
  Adv = 1,
  BranchAdv = 2,
  OneShot = 3,
  General = 4,
}

/** 5 StoryTurnQueueBase states (`0xcb7e14..0xcb9044`) */
export enum StoryTurnQueueState {
  AutoTurnWait = 0,
  NormalWait = 1,
  NextTurn = 2,
  SkippableAutoTurnWait = 3,
  SkipAutoTurnAdvance = 4,
}

/** 5 AdaptShader types (`AdaptShader::setShader @ 0x9023e0`) */
export enum ShaderType {
  Sepia = 0,
  Gray = 1,
  Bloom = 2,
  Contrast = 3,
  Bright = 4,
}

/** 21-slot StoryNodeRenderSelector layout order (`0..20`, `@ 0xc6e9f0`) */
export enum LayoutOrder {
  Bg = 0,
  Slot1 = 1,
  BgFront = 2,
  CharaBack = 3,
  Chara = 4,
  ItemDefault = 4,
  Slot5 = 5,
  CharaFront = 6,
  MessageBack = 7,
  Message = 8,
  Subtitle = 8,
  Slot9 = 9,
  MessageFront = 10,
  Chapter = 11,
  ArmatureDefault = 12,
  Movie = 13,
  Narration = 14,
  TurnChange = 15,
  TurnChangeFilm = 16,
  GroupSelect = 17,
  Hud = 18,
  Log = 19,
  TopModal = 20,
}

/** Case-sensitive named zOrder string -> LayoutOrder mapping */
export const LAYOUT_ORDER_NAME_MAP: Readonly<Record<string, number>> = {
  bgFront: LayoutOrder.BgFront,
  charaBack: LayoutOrder.CharaBack,
  charaFront: LayoutOrder.CharaFront,
  messageBack: LayoutOrder.MessageBack,
  messageFront: LayoutOrder.MessageFront,
};

export const ITEM_DEFAULT_LAYOUT_ORDER = LayoutOrder.ItemDefault; // 4
export const ARMATURE_DEFAULT_LAYOUT_ORDER = LayoutOrder.ArmatureDefault; // 12

/**
 * Resolves a named zOrder string (case-sensitive per native engine) to a LayoutOrder slot.
 * Unknown or misspelled values (e.g. `messageBacl`, `messageback`, `bgfront`, `top`)
 * silently fall back to `defaultOrder` (4 for Item, 12 for Armature).
 */
export function resolveLayoutOrder(zOrder: unknown, defaultOrder: number): number {
  if (typeof zOrder === 'string') {
    const mapped = LAYOUT_ORDER_NAME_MAP[zOrder];
    if (mapped !== undefined) return mapped;
  }
  return defaultOrder;
}

/** All 15 Cocos2d-x easing types (`StoryUnitBase::applyEasing @ 0xcfd0d8`) */
export const EASING_TYPES = [
  'EaseIn',
  'EaseOut',
  'EaseInOut',
  'EaseSineIn',
  'EaseSineOut',
  'EaseSineInOut',
  'EaseBackIn',
  'EaseBackOut',
  'EaseBackInOut',
  'EaseExponentialIn',
  'EaseExponentialOut',
  'EaseExponentialInOut',
  'EaseBounceIn',
  'EaseBounceOut',
  'EaseBounceInOut',
] as const;

export type EasingType = (typeof EASING_TYPES)[number];

export const EASING_TYPE_SET: ReadonlySet<string> = new Set<string>(EASING_TYPES);

/**
 * Unset coordinate sentinel (`0x4F000000` float = `2^31 = 2147483648`).
 * Distinguishes omitted `posX`/`posY` from explicit `0`.
 */
export const UNSET_COORD = 2147483648;
export const UNSET_COORD_HEX = 0x4f000000;

export function isUnsetCoord(value: number | undefined | null): boolean {
  return value === undefined || value === null || !Number.isFinite(value) || value === UNSET_COORD;
}

/** 3-slot character horizontal anchor X table (`[left, center, right]`) */
export const CHARA_POS_X_TABLE = [216, 512, 808] as const;

/** ID threshold: `id > 99999` -> Live2D model; `id <= 99999` -> Enemy static sprite */
export const LIVE2D_ID_THRESHOLD = 99999;

/** Inline `[chara:<id>:...]` enemy range: `(unsigned)(id - 6000) <= 0x7CF` (6000..7999) */
export const INLINE_ENEMY_ID_MIN = 6000;
export const INLINE_ENEMY_ID_MAX = 7999;

export const DEFAULT_USER_NAME = '？？？？？';
export const AUTO_TIME_DEFAULT_SEC = 1.3;
export const TURN_CHANGE_DEFAULT_SEC = 0.4;
export const STORY_BASE_WIDTH = 1024;
export const STORY_BASE_HEIGHT = 768;
export const STORY_LOGICAL_HEIGHT = 576;

/** Primary 5 inline colors */
export const PRIMARY_INLINE_COLORS: Readonly<Record<string, string>> = {
  textRed: '#FC5283',
  textBlue: '#6F59A3',
  textYellow: '#FFA800',
  textWhite: '#FFFFFF',
  textBlack: '#000000',
};

/** Scene0 secondary 7 character inline colors */
export const SCENE0_INLINE_COLORS: Readonly<Record<string, string>> = {
  textMabayu: '#CCFF33',
  textMadoka: '#FB99CA',
  textHomura: '#C4C4FE',
  textSayaka: '#8EE0FA',
  textMami: '#FFE380',
  textKyoko: '#FE8F75',
  textNagisa: '#E8C4F9',
};

/** Full 12-color inline color map (`sub_896C4C` / `sub_8983C0` / `sub_8ACA28`) */
export const INLINE_COLOR_MAP: Readonly<Record<string, string>> = {
  ...PRIMARY_INLINE_COLORS,
  ...SCENE0_INLINE_COLORS,
};

/** Item anchor enum (`StoryItemUnit`) */
export enum ItemAnchor {
  Center = 0,
  Top = 1,
  Bottom = 2,
  Skip = 3,
}

export function resolveItemAnchor(anchor: unknown): ItemAnchor {
  if (anchor === 'top') return ItemAnchor.Top;
  if (anchor === 'bottom') return ItemAnchor.Bottom;
  if (anchor === 'skip') return ItemAnchor.Skip;
  return ItemAnchor.Center;
}

/** Exact descending CommandPriority values (`StoryTurn::prioritySort @ 0xca3de4`) */
export const COMMAND_PRIORITY = {
  ENABLE_SKIP_AUTO_TURN: 76,
  AUTO_TURN_FIRST: 75,
  VOICE_FULL_STOP: 74,
  CHARA_VOICE_FULL_STOP: 73,
  VOICE_STOP: 72,
  NARRATION_BG: 71,
  CHAPTER_OUT: 70,
  TURN_CHANGE_IN_TIME: 69,
  TURN_CHANGE_IN: 68,
  FNARRATION_ANCHOR: 67,
  FNARRATION_COVER_BG: 66,
  NARRATION_BOX_STYLE: 65,
  NARRATION_LINE_SIZE: 64,
  NARRATION_H_ALIGNMENT: 63,
  NARRATION_POS_X: 62,
  NARRATION_ANCHOR: 61,
  NARRATION_FONT_SIZE: 60,
  NARRATION_LINE_MARGIN: 59,
  NARRATION_LINE_SPACE: 58,
  NARRATION_COVER_OPACITY: 57,
  NARRATION_EFFECT_IN: 56,
  BG_CHANGE_EFFECT: 55,
  TEXT_CLEAR: 54,
  CHARA_RESET: 53,
  ITEM_RESET: 52,
  TURN_EFFECT: 50,
  BG: 49,
  NARRATION_EFFECT_OUT: 48,
  TURN_CHANGE_OUT_TIME: 47,
  TURN_CHANGE_OUT: 46,
  ARMATURE: 45,
  CHAPTER_IN: 44,
  FLASH_EFFECT: 43,
  CHARA_ACTION_EFFECT: 42,
  CHARA_ZORDER_AND_ITEM: 41,
  CHARA_FLIPPED_X: 40,
  CHARA_SCALE: 39,
  CHARA_SOUL_GEM: 38,
  CHARA_POS_XY: 37,
  CHARA_QUEST_POS_Y: 36,
  CHARA_POS: 35,
  CHARA_MOTION: 34,
  CHARA_LIP_SYNCH: 33,
  CHARA_SPEAKER_LIP_SYNCH: 32,
  CHARA_VOICE: 31,
  CHARA_CHEEK: 30,
  CHARA_MOUTH_OPEN: 28,
  CHARA_TEAR: 27,
  CHARA_EYE_CLOSE: 26,
  CHARA_FACE: 25,
  CHARA_FREEZE: 24,
  CHARA_PARAM_AND_HOME: 23,
  TEXT_BG: 13,
  SOUND_VOICE_AND_BGM_FADEOUT: 12,
  SOUND_MEDIA_AND_POST_SORT: 11,
  WITCH_APPEAR: 8,
  TEXT_AV_COLOR: 7,
  NAME_AV_COLOR: 6,
  NAME: 5,
  TEXT_AND_NARRATION: 4,
  INPUT_TEXT: 3,
  GROUP_SELECT: 2,
} as const;

/** Static unit asset paths verified from ELF `.rodata` */
export const UNIT_ASSET_CONSTANTS = {
  StoryAnimationTurnUnit: {
    witchArmature: 'ef_adv_04',
    witchFont: 'fonts/witchText-export.fnt',
    whiteBgFrame: 'adv_white.jpg',
  },
  StoryBgUnit: {
    enterWitchSpaceArmature: 'ef_adv_03',
    cameraPanArmature: 'camera_pan',
    baseWidth: STORY_BASE_WIDTH,
    baseHeight: STORY_BASE_HEIGHT,
  },
  StoryChapterUnit: {
    armaturePath: 'resource/image_native/effect/story/ef_adv_chapter.ExportJson',
    bones: ['ef_adv_chapter_tx', 'ef_adv_title_tx'] as const,
  },
  StoryEffectUnit: {
    thinkingFrame: 'bg_adv_think.png',
    sepiaFrame: 'sepiaFrame.png',
    blackFrame: 'blackFrame.png',
  },
  StoryMovieUnit: {
    searchDirs: [
      'resource/image_native/movie/',
      'resource/movie/char/',
      'resource/movie/other/',
    ] as const,
  },
  StoryTurnChangeUnit: {
    assetDir: 'resource/image_native/effect/story/',
    filmExportJson: 'film_cut.ExportJson',
    filmName: 'film_cut',
    defaultFadeSec: TURN_CHANGE_DEFAULT_SEC,
  },
  StoryMessageUnit: {
    bubbleFrames: [
      'story_ui_fukidashi_01_l.png',
      'story_ui_fukidashi_01_l02.png',
      'story_ui_fukidashi_01_r.png',
      'story_ui_fukidashi_01_r02.png',
      'story_ui_fukidashi_03_r.png',
      'story_ui_fukidashi_03_r02.png',
      'story_ui_fukidashi_02_r.png',
    ] as const,
    tapIcon: 'package/story/ef_adv_tap/ef_adv_tap.ExportJson',
    typewriterIntervalSec: 0.02,
  },
  StorySubtitleUnit: {
    bgFrame: 'bg_adv_text.png',
    font: 'fonts/mbm_20160902.ttf',
  },
  StoryLogUnit: {
    frames: {
      left: 'adv_log_l.png',
      center: 'adv_log_ce.png',
      right: 'adv_log_r.png',
      etc: 'adv_log_etc.png',
      narration: 'adv_log_na.png',
    } as const,
  },
  StoryGroupSelectUnit: {
    normalFrame: 'adv_choice_b.png',
    selectedFrame: 'adv_choice_selected.png',
    font: 'fonts/MTF4a5kp.ttf',
  },
  StoryInputTextUnit: {
    formFrame: 'common_adv_form.png',
    font: 'fonts/MTF4a5kp.ttf',
    maxLength: 8,
  },
} as const;
