/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * Complete ADV story JSON parser mirroring `StoryDataParseJson` (`0xc73e10`),
 * `parseTurn` (`0xc76d9c`), `parseChara` (`0xc8e7e4`), `parseItem` (`0xc92554`),
 * and `StoryTurn::prioritySort` (`0xca3de4`, strict 76 -> 2 descending priority).
 *
 * Designed for 100% zero-crash parsing across all 14,233+ real scenario JSONs.
 */
import { parseActionDsl } from './action-easing';
import {
  ARMATURE_DEFAULT_LAYOUT_ORDER,
  AUTO_TIME_DEFAULT_SEC,
  COMMAND_PRIORITY,
  CommandType,
  ITEM_DEFAULT_LAYOUT_ORDER,
  LIVE2D_ID_THRESHOLD,
  resolveItemAnchor,
  resolveLayoutOrder,
  StoryDisplayType,
} from './constants';
import { parseSpeakerName, parseStoryText } from './text-parser';
import type {
  CompiledArmatureItem,
  CompiledCharaMeta,
  CompiledItemPayload,
  CompiledSelectItem,
  CompiledStoryGroup,
  ParsedStoryData,
  ParsedTextResult,
  ParseStoryOptions,
  RawArmatureItem,
  RawCharaEntry,
  RawItemEntry,
  RawSelectItem,
  RawSkipTransition,
  RawStoryDocument,
  RawStoryTurn,
  SkipTransitionRule,
  SpeakerSide,
  StoryTurn,
  StoryTurnCommand,
} from './types';

function toFiniteNumber(val: unknown): number | undefined {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim().length > 0) {
    const n = Number(val);
    if (Number.isFinite(n)) return n;
  }
  return undefined;
}

function toIntFlag(val: unknown): number {
  if (typeof val === 'boolean') return val ? 1 : 0;
  const n = toFiniteNumber(val);
  return n !== undefined ? Math.trunc(n) : 0;
}

function toStringVal(val: unknown): string {
  if (typeof val === 'string') return val;
  if (typeof val === 'number' || typeof val === 'boolean') return String(val);
  return '';
}

/**
 * Matches `StoryTurnAdvQueue::setFirstGroup` (`0xcabb90`):
 * searches `group_1`..`group_999` for the lowest existing group key,
 * falling back to `'group_1'` if none exist.
 */
export function findFirstGroupName(groups: Readonly<Record<string, unknown>>): string {
  for (let i = 1; i <= 999; i++) {
    const key = `group_${i}`;
    if (Object.prototype.hasOwnProperty.call(groups, key)) {
      return key;
    }
  }
  return 'group_1';
}

/**
 * Applies native `StoryTurnOneShotQueue::createGroupMap` (`0xcb556c`) dynamic rewrite
 * for `storyId === "metamorphose"`:
 * injects `autoTurnLast: 0.5`, `se: "7205_magic_girl"`, and sets `effect: "ef_adv_05"`
 * on every entry in `group_1[0].chara`.
 */
export function applyMetamorphoseRewrite(doc: RawStoryDocument): RawStoryDocument {
  if (!doc || !doc.story) return doc;

  const rewriteFirstTurn = (turns: readonly RawStoryTurn[]): RawStoryTurn[] => {
    if (turns.length === 0) return [];
    const first = { ...(turns[0] || {}) };
    first.autoTurnLast = 0.5;
    first.se = '7205_magic_girl';
    if (Array.isArray(first.chara)) {
      first.chara = first.chara.map((entry) => {
        if (!entry || typeof entry !== 'object') return entry;
        return { ...(entry as Record<string, unknown>), effect: 'ef_adv_05' };
      });
    }
    return [first, ...turns.slice(1)];
  };

  if (Array.isArray(doc.story)) {
    return { ...doc, story: rewriteFirstTurn(doc.story) };
  }

  if (typeof doc.story === 'object') {
    const storyObj = { ...(doc.story as Record<string, readonly RawStoryTurn[]>) };
    if (Array.isArray(storyObj.group_1)) {
      storyObj.group_1 = rewriteFirstTurn(storyObj.group_1);
    }
    return { ...doc, story: storyObj };
  }

  return doc;
}

interface PendingVoiceFullStop {
  readonly scope: 'turn' | 'chara';
  readonly voice: string;
  readonly chara?: CompiledCharaMeta;
}

const KNOWN_TURN_KEYS = new Set<string>([
  'enableSkipAutoTurn',
  'autoTurnFirst',
  'autoTurnLast',
  'autoTurnNoDelay',
  'bg',
  'questBg',
  'bgChangeEffect',
  'bgEffect',
  'turnChangeIn',
  'turnChangeInTime',
  'turnChangeOut',
  'turnChangeOutTime',
  'questTurnChangeIn',
  'questTurnChangeOut',
  'turnEffect',
  'flashEffect',
  'witchAppear',
  'bgm',
  'bgmFadeOut',
  'se',
  'jingle',
  'surround',
  'voice',
  'voiceStop',
  'voiceFull',
  'voiceFullAuto',
  'voiceFullStop',
  'textLeft',
  'textRight',
  'textCenter',
  'textClear',
  'textBg',
  'textBgMotion',
  'nameLeft',
  'nameRight',
  'nameCenter',
  'nameNarration',
  'nameFnarration',
  'textAvLeft',
  'textAvRight',
  'textAvCenter',
  'textAvClear',
  'textAvColor',
  'textAvColorRGB',
  'nameAvLeft',
  'nameAvRight',
  'nameAvCenter',
  'nameAvColor',
  'nameAvColorRGB',
  'narration',
  'progressNarration',
  'narrationBg',
  'narrationEffect',
  'narrationAnchor',
  'narrationCoverColor',
  'narrationCoverOpacity',
  'narrationFontSize',
  'narrationLineSpace',
  'narrationLineMargin',
  'narrationPosX',
  'narrationHAlignment',
  'Fnarration',
  'progressFnarration',
  'FnarrationBg',
  'FnarrationEffect',
  'FnarrationAnchor',
  'FnarrationCoverBg',
  'FnarrationCoverColor',
  'FnarrationCoverOpacity',
  'FnarrationFontSize',
  'FnarrationLineSpace',
  'FnarrationLineMargin',
  'FnarrationPosX',
  'FnarrationHAlignment',
  'FnarrationX',
  'FnarrationY',
  'FnarrationWidth',
  'FnarrationHeight',
  'FnarrationTextColor',
  'FnarrationTextColorRGB',
  'FnarrationOutlineColor',
  'FnarrationOutlineWeight',
  'chapterIn',
  'chapterOut',
  'movie',
  'inputText',
  'select',
  'changeGroup',
  'chara',
  'item',
  'armatureList',
  'deleteArmatureList',
]);

function parseCharaEntries(
  rawList: unknown,
  commands: StoryTurnCommand[],
  nextTurnStops: PendingVoiceFullStop[],
  userName?: string
): { voice?: string; voiceFull?: string } {
  const voiceRef: { voice?: string; voiceFull?: string } = {};
  if (!Array.isArray(rawList)) return voiceRef;

  for (const rawEntry of rawList) {
    if (!rawEntry || typeof rawEntry !== 'object' || Array.isArray(rawEntry)) continue;
    const entry = rawEntry as RawCharaEntry;
    const idNum = toFiniteNumber(entry.id);
    if (idNum === undefined) continue;
    const id = Math.trunc(idNum);
    const meta: CompiledCharaMeta = {
      id,
      isEnemy: id <= LIVE2D_ID_THRESHOLD,
      ...(typeof entry.name === 'string' ? { name: entry.name } : {}),
      ...(typeof entry.live2dName === 'string' ? { live2dName: entry.live2dName } : {}),
      ...(toFiniteNumber(entry.cutInId) !== undefined
        ? { cutInId: Math.trunc(toFiniteNumber(entry.cutInId)!) }
        : {}),
    };

    const pushChara = (
      key: string,
      priority: number,
      value: unknown,
      isParallel = true,
      questScope?: 'normal' | 'quest'
    ): void => {
      commands.push({
        unit: CommandType.Chara,
        key,
        priority,
        isParallel,
        value,
        chara: meta,
        ...(questScope ? { questScope } : {}),
      });
    };

    if (entry.voiceFullStop !== undefined) {
      pushChara('chara.voiceFullStop', COMMAND_PRIORITY.CHARA_VOICE_FULL_STOP, toStringVal(entry.voiceFullStop));
    }
    if (entry.action !== undefined) {
      const actionNode = parseActionDsl(entry.action);
      if (actionNode) {
        pushChara('chara.action', COMMAND_PRIORITY.CHARA_ACTION_EFFECT, actionNode, false);
      }
    }
    if (entry.slideIn !== undefined) {
      pushChara('chara.slideIn', COMMAND_PRIORITY.CHARA_ACTION_EFFECT, toStringVal(entry.slideIn));
    }
    if (entry.slideOut !== undefined) {
      pushChara('chara.slideOut', COMMAND_PRIORITY.CHARA_ACTION_EFFECT, toStringVal(entry.slideOut));
    }
    if (entry.effect !== undefined) {
      pushChara('chara.effect', COMMAND_PRIORITY.CHARA_ACTION_EFFECT, toStringVal(entry.effect));
    }
    if (entry.zOrder !== undefined) {
      const zNum = toFiniteNumber(entry.zOrder);
      pushChara('chara.zOrder', COMMAND_PRIORITY.CHARA_ZORDER_AND_ITEM, zNum !== undefined ? zNum : entry.zOrder);
    }
    if (entry.flippedX !== undefined) {
      pushChara('chara.flippedX', COMMAND_PRIORITY.CHARA_FLIPPED_X, toIntFlag(entry.flippedX));
    }
    if (entry.scale !== undefined) {
      const sc = toFiniteNumber(entry.scale);
      if (sc !== undefined) pushChara('chara.scale', COMMAND_PRIORITY.CHARA_SCALE, sc);
    }
    if (entry.soulGem !== undefined) {
      pushChara('chara.soulGem', COMMAND_PRIORITY.CHARA_SOUL_GEM, toIntFlag(entry.soulGem));
    }
    if (entry.posX !== undefined) {
      const px = toFiniteNumber(entry.posX);
      if (px !== undefined) pushChara('chara.posX', COMMAND_PRIORITY.CHARA_POS_XY, px);
    }
    if (entry.posY !== undefined) {
      const py = toFiniteNumber(entry.posY);
      if (py !== undefined) pushChara('chara.posY', COMMAND_PRIORITY.CHARA_POS_XY, py);
    }
    if (entry.questPosY !== undefined) {
      const qpy = toFiniteNumber(entry.questPosY);
      if (qpy !== undefined) {
        pushChara('chara.questPosY', COMMAND_PRIORITY.CHARA_QUEST_POS_Y, qpy, true, 'quest');
      }
    }
    if (entry.pos !== undefined) {
      const pos = toFiniteNumber(entry.pos);
      if (pos !== undefined) pushChara('chara.pos', COMMAND_PRIORITY.CHARA_POS, Math.trunc(pos));
    }
    if (entry.motion !== undefined) {
      const m = toFiniteNumber(entry.motion);
      if (m !== undefined) pushChara('chara.motion', COMMAND_PRIORITY.CHARA_MOTION, Math.trunc(m));
    }
    if (Array.isArray(entry.motionList)) {
      const list = entry.motionList
        .map((v) => toFiniteNumber(v))
        .filter((v): v is number => v !== undefined)
        .map((v) => Math.trunc(v));
      pushChara('chara.motionList', COMMAND_PRIORITY.CHARA_MOTION, list);
    }
    if (entry.lipSynch !== undefined) {
      pushChara('chara.lipSynch', COMMAND_PRIORITY.CHARA_LIP_SYNCH, toIntFlag(entry.lipSynch));
    }
    if (entry.dollLipSynch !== undefined) {
      pushChara('chara.dollLipSynch', COMMAND_PRIORITY.CHARA_LIP_SYNCH, toIntFlag(entry.dollLipSynch));
    }
    if (entry.voice !== undefined) {
      const v = toStringVal(entry.voice);
      if (v && v !== 'stop') voiceRef.voice = v;
      pushChara('chara.voice', COMMAND_PRIORITY.CHARA_VOICE, v);
    }
    if (entry.voiceFull !== undefined) {
      const v = toStringVal(entry.voiceFull);
      if (v && v !== 'stop') voiceRef.voiceFull = v;
      pushChara('chara.voiceFull', COMMAND_PRIORITY.CHARA_VOICE, v);
    }
    if (entry.voiceFullAuto !== undefined) {
      const v = toStringVal(entry.voiceFullAuto);
      if (v && v !== 'stop') voiceRef.voiceFull = v;
      pushChara('chara.voiceFull', COMMAND_PRIORITY.CHARA_VOICE, v);
      if (v) {
        nextTurnStops.push({ scope: 'chara', voice: v, chara: meta });
      }
    }
    if (entry.voiceStop !== undefined) {
      pushChara('chara.voiceStop', COMMAND_PRIORITY.CHARA_VOICE, toStringVal(entry.voiceStop));
    }
    if (entry.cheek !== undefined) {
      const ck = toFiniteNumber(entry.cheek);
      if (ck !== undefined) pushChara('chara.cheek', COMMAND_PRIORITY.CHARA_CHEEK, Math.trunc(ck));
    }
    if (entry.mouthOpen !== undefined) {
      pushChara('chara.mouthOpen', COMMAND_PRIORITY.CHARA_MOUTH_OPEN, toIntFlag(entry.mouthOpen));
    }
    if (entry.dollMouthOpen !== undefined) {
      pushChara('chara.dollMouthOpen', COMMAND_PRIORITY.CHARA_MOUTH_OPEN, toIntFlag(entry.dollMouthOpen));
    }
    if (entry.tear !== undefined) {
      pushChara('chara.tear', COMMAND_PRIORITY.CHARA_TEAR, toIntFlag(entry.tear));
    }
    if (entry.eyeClose !== undefined) {
      pushChara('chara.eyeClose', COMMAND_PRIORITY.CHARA_EYE_CLOSE, toIntFlag(entry.eyeClose));
    }
    if (entry.face !== undefined) {
      pushChara('chara.face', COMMAND_PRIORITY.CHARA_FACE, toStringVal(entry.face));
    }
    if (entry.freeze !== undefined) {
      pushChara('chara.freeze', COMMAND_PRIORITY.CHARA_FREEZE, toIntFlag(entry.freeze));
    }
    if (entry.live2dParam && typeof entry.live2dParam === 'object' && !Array.isArray(entry.live2dParam)) {
      const cleanParams: Record<string, number> = {};
      for (const [pk, pv] of Object.entries(entry.live2dParam)) {
        const pn = toFiniteNumber(pv);
        if (pn !== undefined) cleanParams[pk] = pn;
      }
      pushChara('chara.live2dParam', COMMAND_PRIORITY.CHARA_PARAM_AND_HOME, cleanParams);
    }
    if (entry.textHome !== undefined) {
      const parsedHome = parseStoryText(toStringVal(entry.textHome), { userName });
      pushChara('chara.textHome', COMMAND_PRIORITY.CHARA_PARAM_AND_HOME, parsedHome);
    }
    if (entry.textHomeStatus !== undefined) {
      pushChara('chara.textHomeStatus', COMMAND_PRIORITY.CHARA_PARAM_AND_HOME, toStringVal(entry.textHomeStatus));
    }
  }

  return voiceRef;
}

function parseItemEntries(rawList: unknown, commands: StoryTurnCommand[]): void {
  if (!Array.isArray(rawList)) return;
  for (const rawEntry of rawList) {
    if (!rawEntry || typeof rawEntry !== 'object' || Array.isArray(rawEntry)) continue;
    const entry = rawEntry as RawItemEntry;
    const itemPath = toStringVal(entry.path);
    const payload: CompiledItemPayload = {
      path: itemPath,
      ...(typeof entry.base64 === 'string' ? { base64: entry.base64 } : {}),
      ...(typeof entry.visible === 'string' ? { visible: entry.visible } : {}),
      ...(entry.setVisible !== undefined ? { setVisible: toIntFlag(entry.setVisible) } : {}),
      ...(toFiniteNumber(entry.posX) !== undefined ? { posX: toFiniteNumber(entry.posX) } : {}),
      ...(toFiniteNumber(entry.posY) !== undefined ? { posY: toFiniteNumber(entry.posY) } : {}),
      ...(toFiniteNumber(entry.questPosY) !== undefined
        ? { questPosY: toFiniteNumber(entry.questPosY) }
        : {}),
      ...(typeof entry.zOrder === 'string' ? { zOrderRaw: entry.zOrder } : {}),
      layoutOrder: resolveLayoutOrder(entry.zOrder, ITEM_DEFAULT_LAYOUT_ORDER),
      ...(toFiniteNumber(entry.scale) !== undefined ? { scale: toFiniteNumber(entry.scale) } : {}),
      ...(toFiniteNumber(entry.iPhoneXScale) !== undefined
        ? { iPhoneXScale: toFiniteNumber(entry.iPhoneXScale) }
        : {}),
      ...(toFiniteNumber(entry.opacity) !== undefined
        ? { opacity: Math.trunc(toFiniteNumber(entry.opacity)!) }
        : {}),
      ...(toFiniteNumber(entry.rotation) !== undefined
        ? { rotation: toFiniteNumber(entry.rotation) }
        : {}),
      ...(typeof entry.anchor === 'string' ? { anchorRaw: entry.anchor } : {}),
      anchor: resolveItemAnchor(entry.anchor),
      ...(entry.action !== undefined ? { action: parseActionDsl(entry.action) } : {}),
    };

    commands.push({
      unit: CommandType.Item,
      key: 'item',
      priority: COMMAND_PRIORITY.CHARA_ZORDER_AND_ITEM,
      isParallel: !payload.action,
      value: payload,
    });
  }
}

function parseArmatureEntries(
  rawList: unknown,
  key: 'armatureList' | 'deleteArmatureList',
  commands: StoryTurnCommand[]
): void {
  if (!Array.isArray(rawList)) return;
  for (const rawEntry of rawList) {
    if (!rawEntry || typeof rawEntry !== 'object' || Array.isArray(rawEntry)) continue;
    const entry = rawEntry as RawArmatureItem;
    const animations: string[] = [];
    if (Array.isArray(entry.animation)) {
      for (const a of entry.animation) {
        const s = toStringVal(a).trim();
        if (s) animations.push(s);
      }
    } else if (typeof entry.animation === 'string') {
      for (const part of entry.animation.split(',')) {
        const s = part.trim();
        if (s) animations.push(s);
      }
    }

    const compiled: CompiledArmatureItem = {
      filePath: toStringVal(entry.filePath),
      armatureId: toStringVal(entry.armatureId),
      animations,
      ...(typeof entry.zOrder === 'string' ? { zOrderRaw: entry.zOrder } : {}),
      layoutOrder: resolveLayoutOrder(entry.zOrder, ARMATURE_DEFAULT_LAYOUT_ORDER),
    };

    commands.push({
      unit: CommandType.Armature,
      key,
      priority: COMMAND_PRIORITY.ARMATURE,
      isParallel: key === 'deleteArmatureList',
      value: compiled,
    });
  }
}

function compileTurn(
  rawTurn: RawStoryTurn,
  turnIndex: number,
  injectedStops: readonly PendingVoiceFullStop[],
  userName?: string
): { turn: StoryTurn; nextTurnStops: PendingVoiceFullStop[]; ignoredInlineTagCount: number } {
  const turnObj: RawStoryTurn =
    rawTurn && typeof rawTurn === 'object' && !Array.isArray(rawTurn) ? rawTurn : {};

  const commands: StoryTurnCommand[] = [];
  const nextTurnStops: PendingVoiceFullStop[] = [];
  const ignoredKeys: string[] = [];
  let ignoredInlineTagCount = 0;

  for (const key of Object.keys(turnObj)) {
    if (!KNOWN_TURN_KEYS.has(key)) {
      ignoredKeys.push(key);
    }
  }

  // Inject cross-turn voiceFullStop carried from previous turn's voiceFullAuto
  for (const stop of injectedStops) {
    if (stop.scope === 'turn') {
      commands.push({
        unit: CommandType.Sound,
        key: 'voiceFullStop',
        priority: COMMAND_PRIORITY.VOICE_FULL_STOP,
        isParallel: true,
        value: stop.voice,
        synthetic: true,
      });
    } else {
      commands.push({
        unit: CommandType.Chara,
        key: 'chara.voiceFullStop',
        priority: COMMAND_PRIORITY.CHARA_VOICE_FULL_STOP,
        isParallel: true,
        value: stop.voice,
        chara: stop.chara,
        synthetic: true,
      });
    }
  }

  const push = (
    unit: CommandType,
    key: string,
    priority: number,
    value: unknown,
    opts?: {
      isParallel?: boolean;
      synthetic?: boolean;
      questScope?: 'normal' | 'quest';
    }
  ): void => {
    commands.push({
      unit,
      key,
      priority,
      isParallel: opts?.isParallel ?? true,
      value,
      ...(opts?.synthetic ? { synthetic: true } : {}),
      ...(opts?.questScope ? { questScope: opts.questScope } : {}),
    });
  };

  // --- Delay pre-turn controls (76, 75) ---
  if (turnObj.enableSkipAutoTurn !== undefined) {
    push(
      CommandType.Delay,
      'enableSkipAutoTurn',
      COMMAND_PRIORITY.ENABLE_SKIP_AUTO_TURN,
      toIntFlag(turnObj.enableSkipAutoTurn),
      { isParallel: true }
    );
  }
  if (turnObj.autoTurnFirst !== undefined) {
    const sec = toFiniteNumber(turnObj.autoTurnFirst);
    if (sec !== undefined) {
      push(CommandType.Delay, 'autoTurnFirst', COMMAND_PRIORITY.AUTO_TURN_FIRST, sec, {
        isParallel: true,
      });
    }
  }
  const autoTurnNoDelay = toIntFlag(turnObj.autoTurnNoDelay) === 1;

  // --- Sound stops (74, 72) ---
  if (turnObj.voiceFullStop !== undefined) {
    push(CommandType.Sound, 'voiceFullStop', COMMAND_PRIORITY.VOICE_FULL_STOP, toStringVal(turnObj.voiceFullStop));
  }
  if (turnObj.voiceStop !== undefined) {
    push(CommandType.Sound, 'voiceStop', COMMAND_PRIORITY.VOICE_STOP, toStringVal(turnObj.voiceStop));
  }

  // Track scene-clear synthesis (turnChangeIn / questTurnChangeIn / narrationBg / FnarrationBg)
  let needsAutoSceneClear = false;
  let clearQuestScope: 'normal' | 'quest' | undefined;

  // --- NarrationBg / FnarrationBg (71) ---
  if (turnObj.narrationBg !== undefined) {
    push(CommandType.Narration, 'narrationBg', COMMAND_PRIORITY.NARRATION_BG, toStringVal(turnObj.narrationBg));
    needsAutoSceneClear = true;
  }
  if (turnObj.FnarrationBg !== undefined) {
    push(
      CommandType.FreeNarration,
      'FnarrationBg',
      COMMAND_PRIORITY.NARRATION_BG,
      toStringVal(turnObj.FnarrationBg)
    );
    needsAutoSceneClear = true;
  }

  // --- ChapterOut (70) ---
  if (turnObj.chapterOut !== undefined) {
    push(CommandType.Chapter, 'chapterOut', COMMAND_PRIORITY.CHAPTER_OUT, toStringVal(turnObj.chapterOut), {
      isParallel: false,
    });
  }

  // --- TurnChangeIn (69, 68) ---
  if (turnObj.turnChangeInTime !== undefined) {
    const t = toFiniteNumber(turnObj.turnChangeInTime);
    if (t !== undefined) {
      push(CommandType.TurnChange, 'turnChangeInTime', COMMAND_PRIORITY.TURN_CHANGE_IN_TIME, t);
    }
  }
  if (turnObj.turnChangeIn !== undefined) {
    push(
      CommandType.TurnChange,
      'turnChangeIn',
      COMMAND_PRIORITY.TURN_CHANGE_IN,
      toStringVal(turnObj.turnChangeIn),
      { isParallel: false, questScope: 'normal' }
    );
    needsAutoSceneClear = true;
    clearQuestScope = clearQuestScope === undefined ? 'normal' : undefined;
  }
  if (turnObj.questTurnChangeIn !== undefined) {
    push(
      CommandType.TurnChange,
      'questTurnChangeIn',
      COMMAND_PRIORITY.TURN_CHANGE_IN,
      toStringVal(turnObj.questTurnChangeIn),
      { isParallel: false, questScope: 'quest' }
    );
    needsAutoSceneClear = true;
    clearQuestScope = clearQuestScope === undefined ? 'quest' : undefined;
  }

  // --- FreeNarration & Narration style keys (67..57) ---
  if (turnObj.FnarrationAnchor !== undefined) {
    push(
      CommandType.FreeNarration,
      'FnarrationAnchor',
      COMMAND_PRIORITY.FNARRATION_ANCHOR,
      toStringVal(turnObj.FnarrationAnchor)
    );
  }
  if (turnObj.FnarrationCoverBg !== undefined) {
    push(
      CommandType.FreeNarration,
      'FnarrationCoverBg',
      COMMAND_PRIORITY.FNARRATION_COVER_BG,
      toStringVal(turnObj.FnarrationCoverBg)
    );
  }

  if (turnObj.narrationCoverColor !== undefined) {
    push(
      CommandType.Narration,
      'narrationCoverColor',
      COMMAND_PRIORITY.NARRATION_BOX_STYLE,
      toStringVal(turnObj.narrationCoverColor)
    );
  }
  const fnarrationBoxKeys: ReadonlyArray<readonly [string, 'string' | 'number']> = [
    ['FnarrationCoverColor', 'string'],
    ['FnarrationX', 'number'],
    ['FnarrationY', 'number'],
    ['FnarrationWidth', 'number'],
    ['FnarrationHeight', 'number'],
    ['FnarrationTextColor', 'string'],
    ['FnarrationTextColorRGB', 'string'],
    ['FnarrationOutlineColor', 'string'],
    ['FnarrationOutlineWeight', 'number'],
  ];
  for (const [k, kind] of fnarrationBoxKeys) {
    if (turnObj[k] !== undefined) {
      const val = kind === 'number' ? toFiniteNumber(turnObj[k]) : toStringVal(turnObj[k]);
      if (val !== undefined) {
        push(CommandType.FreeNarration, k, COMMAND_PRIORITY.NARRATION_BOX_STYLE, val);
      }
    }
  }

  if (turnObj.narrationHAlignment !== undefined) {
    push(
      CommandType.Narration,
      'narrationHAlignment',
      COMMAND_PRIORITY.NARRATION_H_ALIGNMENT,
      toStringVal(turnObj.narrationHAlignment)
    );
  }
  if (turnObj.FnarrationHAlignment !== undefined) {
    push(
      CommandType.FreeNarration,
      'FnarrationHAlignment',
      COMMAND_PRIORITY.NARRATION_H_ALIGNMENT,
      toStringVal(turnObj.FnarrationHAlignment)
    );
  }
  if (turnObj.narrationPosX !== undefined) {
    const v = toFiniteNumber(turnObj.narrationPosX);
    if (v !== undefined) push(CommandType.Narration, 'narrationPosX', COMMAND_PRIORITY.NARRATION_POS_X, v);
  }
  if (turnObj.FnarrationPosX !== undefined) {
    const v = toFiniteNumber(turnObj.FnarrationPosX);
    if (v !== undefined) {
      push(CommandType.FreeNarration, 'FnarrationPosX', COMMAND_PRIORITY.NARRATION_POS_X, v);
    }
  }
  if (turnObj.narrationAnchor !== undefined) {
    push(
      CommandType.Narration,
      'narrationAnchor',
      COMMAND_PRIORITY.NARRATION_ANCHOR,
      toStringVal(turnObj.narrationAnchor)
    );
  }
  if (turnObj.narrationFontSize !== undefined) {
    const v = toFiniteNumber(turnObj.narrationFontSize);
    if (v !== undefined) {
      push(CommandType.Narration, 'narrationFontSize', COMMAND_PRIORITY.NARRATION_FONT_SIZE, v);
    }
  }
  if (turnObj.FnarrationFontSize !== undefined) {
    const v = toFiniteNumber(turnObj.FnarrationFontSize);
    if (v !== undefined) {
      push(CommandType.FreeNarration, 'FnarrationFontSize', COMMAND_PRIORITY.NARRATION_FONT_SIZE, v);
    }
  }
  if (turnObj.narrationLineMargin !== undefined) {
    const v = toFiniteNumber(turnObj.narrationLineMargin);
    if (v !== undefined) {
      push(CommandType.Narration, 'narrationLineMargin', COMMAND_PRIORITY.NARRATION_LINE_MARGIN, v);
    }
  }
  if (turnObj.FnarrationLineMargin !== undefined) {
    const v = toFiniteNumber(turnObj.FnarrationLineMargin);
    if (v !== undefined) {
      push(CommandType.FreeNarration, 'FnarrationLineMargin', COMMAND_PRIORITY.NARRATION_LINE_MARGIN, v);
    }
  }
  if (turnObj.narrationLineSpace !== undefined) {
    const v = toFiniteNumber(turnObj.narrationLineSpace);
    if (v !== undefined) {
      push(CommandType.Narration, 'narrationLineSpace', COMMAND_PRIORITY.NARRATION_LINE_SPACE, v);
    }
  }
  if (turnObj.FnarrationLineSpace !== undefined) {
    const v = toFiniteNumber(turnObj.FnarrationLineSpace);
    if (v !== undefined) {
      push(CommandType.FreeNarration, 'FnarrationLineSpace', COMMAND_PRIORITY.NARRATION_LINE_SPACE, v);
    }
  }
  if (turnObj.narrationCoverOpacity !== undefined) {
    const v = toFiniteNumber(turnObj.narrationCoverOpacity);
    if (v !== undefined) {
      push(CommandType.Narration, 'narrationCoverOpacity', COMMAND_PRIORITY.NARRATION_COVER_OPACITY, v);
    }
  }
  if (turnObj.FnarrationCoverOpacity !== undefined) {
    const v = toFiniteNumber(turnObj.FnarrationCoverOpacity);
    if (v !== undefined) {
      push(CommandType.FreeNarration, 'FnarrationCoverOpacity', COMMAND_PRIORITY.NARRATION_COVER_OPACITY, v);
    }
  }

  // --- NarrationEffect: 'in' -> 56, anything else ('out', etc.) -> 48 ---
  if (turnObj.narrationEffect !== undefined) {
    const val = toStringVal(turnObj.narrationEffect);
    const prio =
      val === 'in' ? COMMAND_PRIORITY.NARRATION_EFFECT_IN : COMMAND_PRIORITY.NARRATION_EFFECT_OUT;
    push(CommandType.Narration, 'narrationEffect', prio, val, { isParallel: false });
  }
  if (turnObj.FnarrationEffect !== undefined) {
    const val = toStringVal(turnObj.FnarrationEffect);
    const prio =
      val === 'in' ? COMMAND_PRIORITY.NARRATION_EFFECT_IN : COMMAND_PRIORITY.NARRATION_EFFECT_OUT;
    push(CommandType.FreeNarration, 'FnarrationEffect', prio, val, { isParallel: false });
  }

  // --- BgChangeEffect (55) ---
  if (turnObj.bgChangeEffect !== undefined) {
    push(CommandType.Bg, 'bgChangeEffect', COMMAND_PRIORITY.BG_CHANGE_EFFECT, toStringVal(turnObj.bgChangeEffect));
  }

  // --- Explicit textClear / textAvClear (54) & auto-synthesized scene clears (54, 53, 52) ---
  const hasExplicitTextClear = turnObj.textClear !== undefined;
  if (hasExplicitTextClear) {
    push(CommandType.Message, 'textClear', COMMAND_PRIORITY.TEXT_CLEAR, toIntFlag(turnObj.textClear));
  }
  if (turnObj.textAvClear !== undefined) {
    push(CommandType.Subtitle, 'textAvClear', COMMAND_PRIORITY.TEXT_CLEAR, toIntFlag(turnObj.textAvClear));
  }
  if (needsAutoSceneClear) {
    if (!hasExplicitTextClear) {
      push(CommandType.Message, 'textClear', COMMAND_PRIORITY.TEXT_CLEAR, 1, {
        synthetic: true,
        questScope: clearQuestScope,
      });
    }
    push(CommandType.Chara, 'chara.reset', COMMAND_PRIORITY.CHARA_RESET, 1, {
      synthetic: true,
      questScope: clearQuestScope,
    });
    push(CommandType.Item, 'item.reset', COMMAND_PRIORITY.ITEM_RESET, 1, {
      synthetic: true,
      questScope: clearQuestScope,
    });
  }

  // --- TurnEffect (50) ---
  if (turnObj.turnEffect !== undefined) {
    push(CommandType.Effect, 'turnEffect', COMMAND_PRIORITY.TURN_EFFECT, toStringVal(turnObj.turnEffect));
  }

  // --- Bg / questBg / bgEffect (49) ---
  if (turnObj.bg !== undefined) {
    push(CommandType.Bg, 'bg', COMMAND_PRIORITY.BG, toStringVal(turnObj.bg), {
      questScope: 'normal',
    });
  }
  if (turnObj.questBg !== undefined) {
    push(CommandType.Bg, 'questBg', COMMAND_PRIORITY.BG, toStringVal(turnObj.questBg), {
      questScope: 'quest',
    });
  }
  if (turnObj.bgEffect !== undefined) {
    push(CommandType.Bg, 'bgEffect', COMMAND_PRIORITY.BG, toStringVal(turnObj.bgEffect));
  }

  // --- TurnChangeOut (47, 46) ---
  if (turnObj.turnChangeOutTime !== undefined) {
    const t = toFiniteNumber(turnObj.turnChangeOutTime);
    if (t !== undefined) {
      push(CommandType.TurnChange, 'turnChangeOutTime', COMMAND_PRIORITY.TURN_CHANGE_OUT_TIME, t);
    }
  }
  if (turnObj.turnChangeOut !== undefined) {
    push(
      CommandType.TurnChange,
      'turnChangeOut',
      COMMAND_PRIORITY.TURN_CHANGE_OUT,
      toStringVal(turnObj.turnChangeOut),
      { isParallel: false, questScope: 'normal' }
    );
  }
  if (turnObj.questTurnChangeOut !== undefined) {
    push(
      CommandType.TurnChange,
      'questTurnChangeOut',
      COMMAND_PRIORITY.TURN_CHANGE_OUT,
      toStringVal(turnObj.questTurnChangeOut),
      { isParallel: false, questScope: 'quest' }
    );
  }

  // --- ArmatureList / DeleteArmatureList (45) ---
  parseArmatureEntries(turnObj.armatureList, 'armatureList', commands);
  parseArmatureEntries(turnObj.deleteArmatureList, 'deleteArmatureList', commands);

  // --- ChapterIn (44) ---
  if (turnObj.chapterIn !== undefined) {
    push(CommandType.Chapter, 'chapterIn', COMMAND_PRIORITY.CHAPTER_IN, toStringVal(turnObj.chapterIn), {
      isParallel: false,
    });
  }

  // --- FlashEffect (43) ---
  if (turnObj.flashEffect !== undefined) {
    push(CommandType.Effect, 'flashEffect', COMMAND_PRIORITY.FLASH_EFFECT, toStringVal(turnObj.flashEffect));
  }

  // --- Chara (73, 42..23) & Item (41) ---
  const charaVoices = parseCharaEntries(turnObj.chara, commands, nextTurnStops, userName);
  parseItemEntries(turnObj.item, commands);

  // --- Message bg (13) ---
  if (turnObj.textBg !== undefined) {
    push(CommandType.Message, 'textBg', COMMAND_PRIORITY.TEXT_BG, toStringVal(turnObj.textBg));
  }
  if (turnObj.textBgMotion !== undefined) {
    push(CommandType.Message, 'textBgMotion', COMMAND_PRIORITY.TEXT_BG, toStringVal(turnObj.textBgMotion));
  }

  // --- Sound (12, 11) & Movie (11) ---
  let turnVoice = charaVoices.voice;
  let turnVoiceFull = charaVoices.voiceFull;

  if (turnObj.bgmFadeOut !== undefined) {
    const ms = toFiniteNumber(turnObj.bgmFadeOut);
    if (ms !== undefined) {
      push(CommandType.Sound, 'bgmFadeOut', COMMAND_PRIORITY.SOUND_VOICE_AND_BGM_FADEOUT, ms, {
        questScope: 'normal',
      });
    }
  }
  if (turnObj.voice !== undefined) {
    const v = toStringVal(turnObj.voice);
    if (v && v !== 'stop') turnVoice = v;
    push(CommandType.Sound, 'voice', COMMAND_PRIORITY.SOUND_VOICE_AND_BGM_FADEOUT, v);
  }
  if (turnObj.voiceFull !== undefined) {
    const v = toStringVal(turnObj.voiceFull);
    if (v && v !== 'stop') turnVoiceFull = v;
    push(CommandType.Sound, 'voiceFull', COMMAND_PRIORITY.SOUND_VOICE_AND_BGM_FADEOUT, v);
  }
  if (turnObj.voiceFullAuto !== undefined) {
    const v = toStringVal(turnObj.voiceFullAuto);
    if (v && v !== 'stop') turnVoiceFull = v;
    push(CommandType.Sound, 'voiceFull', COMMAND_PRIORITY.SOUND_VOICE_AND_BGM_FADEOUT, v);
    if (v) {
      nextTurnStops.push({ scope: 'turn', voice: v });
    }
  }

  if (turnObj.bgm !== undefined) {
    push(CommandType.Sound, 'bgm', COMMAND_PRIORITY.SOUND_MEDIA_AND_POST_SORT, toStringVal(turnObj.bgm), {
      questScope: 'normal',
    });
  }
  if (turnObj.se !== undefined) {
    push(CommandType.Sound, 'se', COMMAND_PRIORITY.SOUND_MEDIA_AND_POST_SORT, toStringVal(turnObj.se));
  }
  if (turnObj.jingle !== undefined) {
    push(CommandType.Sound, 'jingle', COMMAND_PRIORITY.SOUND_MEDIA_AND_POST_SORT, toStringVal(turnObj.jingle));
  }
  if (turnObj.surround !== undefined) {
    push(CommandType.Sound, 'surround', COMMAND_PRIORITY.SOUND_MEDIA_AND_POST_SORT, toStringVal(turnObj.surround));
  }
  if (turnObj.movie !== undefined) {
    push(CommandType.Movie, 'movie', COMMAND_PRIORITY.SOUND_MEDIA_AND_POST_SORT, toStringVal(turnObj.movie), {
      isParallel: false,
    });
  }

  // --- WitchAppear (8) ---
  if (turnObj.witchAppear && typeof turnObj.witchAppear === 'object' && !Array.isArray(turnObj.witchAppear)) {
    const w = turnObj.witchAppear as Record<string, unknown>;
    push(
      CommandType.AnimationTurn,
      'witchAppear',
      COMMAND_PRIORITY.WITCH_APPEAR,
      {
        ...(typeof w.witchBg === 'string' ? { witchBg: w.witchBg } : {}),
        ...(typeof w.witchName === 'string' ? { witchName: w.witchName } : {}),
        ...(typeof w.effect === 'string' ? { effect: w.effect } : {}),
      },
      { isParallel: false }
    );
  }

  // --- Subtitle Colors (7, 6) ---
  if (turnObj.textAvColor !== undefined) {
    push(CommandType.Subtitle, 'textAvColor', COMMAND_PRIORITY.TEXT_AV_COLOR, toStringVal(turnObj.textAvColor));
  }
  if (turnObj.textAvColorRGB !== undefined) {
    push(
      CommandType.Subtitle,
      'textAvColorRGB',
      COMMAND_PRIORITY.TEXT_AV_COLOR,
      toStringVal(turnObj.textAvColorRGB)
    );
  }
  if (turnObj.nameAvColor !== undefined) {
    push(CommandType.Subtitle, 'nameAvColor', COMMAND_PRIORITY.NAME_AV_COLOR, toStringVal(turnObj.nameAvColor));
  }
  if (turnObj.nameAvColorRGB !== undefined) {
    push(
      CommandType.Subtitle,
      'nameAvColorRGB',
      COMMAND_PRIORITY.NAME_AV_COLOR,
      toStringVal(turnObj.nameAvColorRGB)
    );
  }

  // --- Names (5) ---
  const turnSpeakerNames: Partial<Record<SpeakerSide, string>> = {};
  let speakerSide: SpeakerSide | undefined;

  const nameSpecs: ReadonlyArray<readonly [string, CommandType, SpeakerSide]> = [
    ['nameLeft', CommandType.Message, 'left'],
    ['nameCenter', CommandType.Message, 'center'],
    ['nameRight', CommandType.Message, 'right'],
    ['nameAvLeft', CommandType.Subtitle, 'left'],
    ['nameAvCenter', CommandType.Subtitle, 'center'],
    ['nameAvRight', CommandType.Subtitle, 'right'],
    ['nameNarration', CommandType.Log, 'narration'],
    ['nameFnarration', CommandType.Log, 'fnarration'],
  ];

  for (const [k, unit, side] of nameSpecs) {
    if (turnObj[k] !== undefined) {
      const parsedName = parseSpeakerName(toStringVal(turnObj[k]), userName);
      turnSpeakerNames[side] = parsedName;
      speakerSide = side;
      if (unit !== CommandType.Log) {
        push(unit, k, COMMAND_PRIORITY.NAME, parsedName);
      }
      push(CommandType.Log, k, COMMAND_PRIORITY.NAME, { side, name: parsedName }, { synthetic: unit !== CommandType.Log });
    }
  }

  // --- Text / Subtitle / Narration (4) ---
  let hasMessageBody = false;
  let hasNarrationBody = false;
  let hasFreeNarrationBody = false;
  let logParsedText: ParsedTextResult | undefined;
  let logSide: SpeakerSide | undefined = speakerSide;

  const dialogueSpecs: ReadonlyArray<readonly [string, CommandType, SpeakerSide, number]> = [
    ['textLeft', CommandType.Message, 'left', 0],
    ['textCenter', CommandType.Message, 'center', 1],
    ['textRight', CommandType.Message, 'right', 2],
    ['textAvLeft', CommandType.Subtitle, 'left', 0],
    ['textAvCenter', CommandType.Subtitle, 'center', 1],
    ['textAvRight', CommandType.Subtitle, 'right', 2],
  ];

  for (const [k, unit, side, slot] of dialogueSpecs) {
    if (turnObj[k] !== undefined) {
      const parsed = parseStoryText(toStringVal(turnObj[k]), { userName });
      ignoredInlineTagCount += parsed.ignoredTags.length;
      if (unit === CommandType.Message) hasMessageBody = true;
      logParsedText = parsed;
      logSide = side;

      // Synthesize speaker lip-sync trigger at priority 32
      push(
        CommandType.Chara,
        'chara.speakerLipSynch',
        COMMAND_PRIORITY.CHARA_SPEAKER_LIP_SYNCH,
        { side, slot },
        { synthetic: true }
      );

      push(unit, k, COMMAND_PRIORITY.TEXT_AND_NARRATION, parsed, { isParallel: false });
      push(
        CommandType.Log,
        'log.text',
        COMMAND_PRIORITY.TEXT_AND_NARRATION,
        {
          side,
          speakerName: turnSpeakerNames[side] ?? '',
          parsed,
          voice: turnVoice,
          voiceFull: turnVoiceFull,
        },
        { synthetic: true }
      );
    }
  }

  const narrationSpecs: ReadonlyArray<readonly [string, CommandType, SpeakerSide, boolean]> = [
    ['narration', CommandType.Narration, 'narration', false],
    ['progressNarration', CommandType.Narration, 'narration', true],
    ['Fnarration', CommandType.FreeNarration, 'fnarration', false],
    ['progressFnarration', CommandType.FreeNarration, 'fnarration', true],
  ];

  for (const [k, unit, side, progressive] of narrationSpecs) {
    if (turnObj[k] !== undefined) {
      const parsed = parseStoryText(toStringVal(turnObj[k]), { userName });
      ignoredInlineTagCount += parsed.ignoredTags.length;
      if (unit === CommandType.Narration) hasNarrationBody = true;
      if (unit === CommandType.FreeNarration) hasFreeNarrationBody = true;
      logParsedText = parsed;
      logSide = side;

      // Synthetic narrationLineSize at priority 64 (before narrationAnchor 61 & narrationEffect='in' 56)
      push(unit, 'narrationLineSize', COMMAND_PRIORITY.NARRATION_LINE_SIZE, parsed.lineCount, {
        synthetic: true,
      });

      push(unit, k, COMMAND_PRIORITY.TEXT_AND_NARRATION, { parsed, progressive }, { isParallel: false });
      push(
        CommandType.Log,
        'log.narration',
        COMMAND_PRIORITY.TEXT_AND_NARRATION,
        {
          side,
          speakerName: turnSpeakerNames[side] ?? '',
          parsed,
          voice: turnVoice,
          voiceFull: turnVoiceFull,
        },
        { synthetic: true }
      );
    }
  }

  // --- InputText (3) ---
  if (turnObj.inputText !== undefined) {
    push(CommandType.InputText, 'inputText', COMMAND_PRIORITY.INPUT_TEXT, toStringVal(turnObj.inputText), {
      isParallel: false,
    });
  }

  // --- Select & ChangeGroup (2) ---
  let hasSelectOrChangeGroup = false;
  if (Array.isArray(turnObj.select)) {
    const items: CompiledSelectItem[] = [];
    for (const rawSel of turnObj.select) {
      if (!rawSel || typeof rawSel !== 'object') continue;
      const sel = rawSel as RawSelectItem;
      const rawText = toStringVal(sel.textSelect);
      const parsed = parseStoryText(rawText, { userName });
      ignoredInlineTagCount += parsed.ignoredTags.length;
      const altId = toFiniteNumber(sel.alternativeId);
      items.push({
        textSelect: rawText,
        parsedText: parsed,
        group: toStringVal(sel.group),
        ...(altId !== undefined ? { alternativeId: Math.trunc(altId) } : {}),
      });
    }
    if (items.length > 0) {
      hasSelectOrChangeGroup = true;
      push(CommandType.GroupSelect, 'select', COMMAND_PRIORITY.GROUP_SELECT, items, {
        isParallel: false,
      });
    }
  }
  if (turnObj.changeGroup !== undefined) {
    const targetGroup = toStringVal(turnObj.changeGroup);
    if (targetGroup) {
      hasSelectOrChangeGroup = true;
      push(CommandType.GroupSelect, 'changeGroup', COMMAND_PRIORITY.GROUP_SELECT, targetGroup, {
        isParallel: false,
      });
    }
  }

  // --- Strict descending CommandPriority stable sort (76 -> 2) ---
  const sorted = commands
    .map((cmd, idx) => ({ cmd, idx }))
    .sort((a, b) => (b.cmd.priority !== a.cmd.priority ? b.cmd.priority - a.cmd.priority : a.idx - b.idx))
    .map((x) => x.cmd);

  // --- Post-sort appended synthetic commands (prio 11 semantics per parseTurn) ---
  if (hasMessageBody) {
    sorted.push({
      unit: CommandType.Message,
      key: 'messageEnd',
      priority: COMMAND_PRIORITY.SOUND_MEDIA_AND_POST_SORT,
      isParallel: true,
      value: true,
      synthetic: true,
      postSort: true,
    });
  }
  if (hasNarrationBody) {
    sorted.push({
      unit: CommandType.Narration,
      key: 'narrationStart',
      priority: COMMAND_PRIORITY.SOUND_MEDIA_AND_POST_SORT,
      isParallel: false,
      value: true,
      synthetic: true,
      postSort: true,
    });
  }
  if (hasFreeNarrationBody) {
    sorted.push({
      unit: CommandType.FreeNarration,
      key: 'narrationStart',
      priority: COMMAND_PRIORITY.SOUND_MEDIA_AND_POST_SORT,
      isParallel: false,
      value: true,
      synthetic: true,
      postSort: true,
    });
  }
  if (turnObj.autoTurnLast !== undefined) {
    const sec = toFiniteNumber(turnObj.autoTurnLast);
    if (sec !== undefined) {
      sorted.push({
        unit: CommandType.Delay,
        key: 'autoTurnLast',
        priority: COMMAND_PRIORITY.SOUND_MEDIA_AND_POST_SORT,
        isParallel: false,
        value: sec,
        postSort: true,
      });
    }
  }
  if (!autoTurnNoDelay && !hasSelectOrChangeGroup) {
    sorted.push({
      unit: CommandType.Delay,
      key: 'autoTime',
      priority: COMMAND_PRIORITY.SOUND_MEDIA_AND_POST_SORT,
      isParallel: false,
      value: AUTO_TIME_DEFAULT_SEC,
      synthetic: true,
      postSort: true,
    });
  }

  const turn: StoryTurn = {
    index: turnIndex,
    commands: sorted,
    autoTurnNoDelay,
    ...(logParsedText && logSide
      ? {
          logSnapshot: {
            side: logSide,
            speakerName: turnSpeakerNames[logSide] ?? '',
            text: logParsedText.plainText,
            parsedText: logParsedText,
            ...(turnVoice ? { voice: turnVoice } : {}),
            ...(turnVoiceFull ? { voiceFull: turnVoiceFull } : {}),
          },
        }
      : {}),
    ignoredKeys,
  };

  return { turn, nextTurnStops, ignoredInlineTagCount };
}

function parseSkipTransitions(rawList: unknown): SkipTransitionRule[] {
  if (!Array.isArray(rawList)) return [];
  const rules: SkipTransitionRule[] = [];
  for (const item of rawList) {
    if (!item || typeof item !== 'object') continue;
    const raw = item as RawSkipTransition;
    const from = toStringVal(raw.from);
    if (!from) continue;
    const to = typeof raw.to === 'string' && raw.to.length > 0 ? raw.to : undefined;
    const canSkip = raw.canSkip === false || raw.canSkip === 0 ? false : true;
    rules.push({
      from,
      ...(to !== undefined ? { to } : {}),
      canSkip,
    });
  }
  return rules;
}

/**
 * Parses a raw ADV/BranchAdv/OneShot/General story JSON document (string or object)
 * into a compiled `ParsedStoryData` structure.
 */
export function parseStoryJson(
  input: string | RawStoryDocument,
  options: ParseStoryOptions = {}
): ParsedStoryData {
  let doc: RawStoryDocument;
  if (typeof input === 'string') {
    doc = JSON.parse(input) as RawStoryDocument;
  } else {
    doc = input && typeof input === 'object' ? input : {};
  }

  // Native OneShot `metamorphose` dynamic injection into group_1
  if (
    options.displayType === StoryDisplayType.OneShot &&
    options.storyId === 'metamorphose'
  ) {
    doc = applyMetamorphoseRewrite(doc);
  }

  const version = toFiniteNumber(doc.version) ?? 3;
  const groups: Record<string, CompiledStoryGroup> = {};
  let totalTurns = 0;
  let totalCommands = 0;
  let ignoredTurnKeys = 0;
  let ignoredInlineTags = 0;

  const compileGroupTurns = (groupName: string, rawTurns: readonly RawStoryTurn[]): void => {
    const compiledTurns: StoryTurn[] = [];
    let pendingStops: PendingVoiceFullStop[] = [];
    for (let i = 0; i < rawTurns.length; i++) {
      const { turn, nextTurnStops, ignoredInlineTagCount } = compileTurn(
        rawTurns[i],
        i,
        pendingStops,
        options.userName
      );
      compiledTurns.push(turn);
      pendingStops = nextTurnStops;
      totalTurns += 1;
      totalCommands += turn.commands.length;
      ignoredTurnKeys += turn.ignoredKeys.length;
      ignoredInlineTags += ignoredInlineTagCount;
    }
    groups[groupName] = { name: groupName, turns: compiledTurns };
  };

  if (Array.isArray(doc.story)) {
    // Legacy flat array -> implicit group_1 (`parseSimpleData`)
    compileGroupTurns('group_1', doc.story);
  } else if (doc.story && typeof doc.story === 'object') {
    for (const [groupName, rawTurns] of Object.entries(doc.story)) {
      if (Array.isArray(rawTurns)) {
        compileGroupTurns(groupName, rawTurns);
      }
    }
  }

  const firstGroupName = findFirstGroupName(groups);
  const skipTransitions = parseSkipTransitions(doc.skipTransitionList);

  return {
    version,
    groups,
    firstGroupName,
    skipTransitions,
    stats: {
      groupCount: Object.keys(groups).length,
      turnCount: totalTurns,
      commandCount: totalCommands,
      ignoredTurnKeys,
      ignoredInlineTags,
    },
  };
}
