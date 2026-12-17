/* SPDX-License-Identifier: GPL-3.0-only */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  ARMATURE_DEFAULT_LAYOUT_ORDER,
  AUTO_TIME_DEFAULT_SEC,
  CHARA_POS_X_TABLE,
  COMMAND_PRIORITY,
  CommandType,
  DEFAULT_USER_NAME,
  EASING_TYPES,
  FileStorySaveStore,
  INLINE_COLOR_MAP,
  ITEM_DEFAULT_LAYOUT_ORDER,
  ItemAnchor,
  LayoutOrder,
  MemoryStorySaveStore,
  PROLOGUE_FINAL_SIGNAL,
  PROLOGUE_STEPS,
  PrologueStateMachine,
  STORY_LAYOUT_CN,
  STORY_LAYOUT_JP,
  ShaderType,
  StoryDisplayType,
  StoryTurnAdvQueue,
  StoryTurnBranchAdvQueue,
  StoryTurnGeneralQueue,
  StoryTurnOneShotQueue,
  StoryTurnQueueState,
  UNSET_COORD,
  applyEasing,
  applyMetamorphoseRewrite,
  buildStoryExitCallback,
  computeCharaPosition,
  computeHdStoryBgScale,
  computeNarrationCoverHeight,
  createStorySaveData,
  createStoryTurnQueue,
  evaluateAction,
  findFirstGroupName,
  getActionDuration,
  getStoryLayoutConfig,
  isEnemyCharaId,
  isLive2dCharaId,
  isUnsetCoord,
  parseActionDsl,
  parseSpeakerName,
  parseStoryJson,
  parseStorySaveDataJson,
  parseStoryText,
  resolveAdvJsonPath,
  resolveChapterCardPaths,
  resolveEnemySpritePath,
  resolveGeneralJsonPath,
  resolveLayoutOrder,
  resolveLive2dModelPaths,
  resolveOneShotJsonPath,
  resolveStoryBgPath,
  resolveStoryEffectPath,
  resolveStoryMoviePath,
  resolveTurnChangeLogoPath,
  serializeStorySaveData,
  wrapStoryLogText,
} = require('../dist/index.js');

test('enums, constants, sentinel, 12 colors, and tolerant zOrder resolution match T4 spec', () => {
  assert.equal(CommandType.Narration, 0);
  assert.equal(CommandType.Armature, 17);
  assert.equal(StoryDisplayType.Adv, 1);
  assert.equal(StoryDisplayType.BranchAdv, 2);
  assert.equal(StoryDisplayType.OneShot, 3);
  assert.equal(StoryDisplayType.General, 4);
  assert.equal(StoryTurnQueueState.AutoTurnWait, 0);
  assert.equal(StoryTurnQueueState.SkipAutoTurnAdvance, 4);
  assert.equal(ShaderType.Sepia, 0);
  assert.equal(ShaderType.Bright, 4);
  assert.equal(LayoutOrder.Bg, 0);
  assert.equal(LayoutOrder.TopModal, 20);
  assert.equal(ITEM_DEFAULT_LAYOUT_ORDER, 4);
  assert.equal(ARMATURE_DEFAULT_LAYOUT_ORDER, 12);
  assert.equal(UNSET_COORD, 2147483648);
  assert.equal(isUnsetCoord(UNSET_COORD), true);
  assert.equal(isUnsetCoord(0), false);
  assert.deepEqual([...CHARA_POS_X_TABLE], [216, 512, 808]);
  assert.equal(Object.keys(INLINE_COLOR_MAP).length, 12);
  assert.equal(INLINE_COLOR_MAP.textRed, '#FC5283');
  assert.equal(INLINE_COLOR_MAP.textMabayu, '#CCFF33');
  assert.equal(INLINE_COLOR_MAP.textNagisa, '#E8C4F9');
  assert.equal(EASING_TYPES.length, 15);

  // Named zOrder resolution & silent fallback on historical typos
  assert.equal(resolveLayoutOrder('bgFront', 4), 2);
  assert.equal(resolveLayoutOrder('charaBack', 4), 3);
  assert.equal(resolveLayoutOrder('charaFront', 4), 6);
  assert.equal(resolveLayoutOrder('messageBack', 4), 7);
  assert.equal(resolveLayoutOrder('messageFront', 4), 10);
  assert.equal(resolveLayoutOrder('messageBacl', ITEM_DEFAULT_LAYOUT_ORDER), 4);
  assert.equal(resolveLayoutOrder('messageback', ARMATURE_DEFAULT_LAYOUT_ORDER), 12);
  assert.equal(resolveLayoutOrder('bgfront', ARMATURE_DEFAULT_LAYOUT_ORDER), 12);
  assert.equal(resolveLayoutOrder('top', ARMATURE_DEFAULT_LAYOUT_ORDER), 12);
});

test('StoryDataParseText handles @, userName, 12 colors, 21 value tags, chara/item inline cmds, and dirty tags', () => {
  // Default userName fallback when unset
  const resDefault = parseStoryText('你好，userName！@今天天气真好');
  assert.equal(resDefault.plainText, `你好，${DEFAULT_USER_NAME}！\n今天天气真好`);
  assert.equal(resDefault.lineCount, 2);
  assert.equal(parseSpeakerName('userName@小队', ''), `${DEFAULT_USER_NAME}\n小队`);
  assert.equal(parseSpeakerName('userName', '环彩羽'), '环彩羽');

  // 12 color tags + value tags + chara/item inline controls
  const rich =
    '[textRed]警告[textMabayu]时间[textBlack]正常' +
    '[fontSize:32]放大[wait:0.5][freeze:1.0][bgm:bgm01][bgmFadeOut:500][se:1002][jingle:j01][surround:s01]' +
    '[voice:vo_1][voiceStop:vo_1][voiceFull:vf_1][voiceFullStop:vf_1]' +
    '[bgEffect:shakeSmall][bgChangeEffect:fade][turnEffect:bloom][flashEffect:flashWhite1][movie:m.usm]' +
    '[nameLeft:彩羽][nameRight:八千代][nameCenter:丘比][textAdd:追加]' +
    '[chara:6001:face_mtn_ex_010.exp.json:motion_100:pos_2]' +
    '[name:iroha:cheek_2:eyeClose_1][live2dName:yachiyo:tear_1]' +
    '[item:resource/scenario/img/a.png:visible_appear:opacity_200:zOrder_messageFront]';

  const parsed = parseStoryText(rich, { userName: '小圆' });
  assert.equal(parsed.plainText, '警告时间正常放大追加');
  assert.equal(parsed.segments[0].color, '#FC5283');
  assert.equal(parsed.segments[1].color, '#CCFF33');
  assert.equal(parsed.segments[2].color, '#000000');
  assert.equal(parsed.segments[3].fontSize, 32);

  const valueTags = parsed.commands.filter((c) => c.kind === 'value').map((c) => c.tag);
  assert.equal(valueTags.length, 21);

  const charaCmds = parsed.commands.filter((c) => c.kind === 'chara');
  assert.equal(charaCmds.length, 3);
  // id=6001 in [6000..7999] -> auto enemy
  assert.equal(charaCmds[0].charaId, 6001);
  assert.equal(charaCmds[0].isEnemy, true);
  assert.deepEqual(charaCmds[0].props[0], { prop: 'face', value: 'mtn_ex_010.exp.json' });
  assert.equal(charaCmds[1].selectorType, 'name');
  assert.equal(charaCmds[2].selectorType, 'live2dName');

  const itemCmds = parsed.commands.filter((c) => c.kind === 'item');
  assert.equal(itemCmds.length, 1);
  assert.equal(itemCmds[0].path, 'resource/scenario/img/a.png');
  assert.equal(itemCmds[0].props.length, 3);

  // Scoped inline color span [textYellow:心魔] / [textBlue:传闻] preserves text and restores color
  const scoped = parseStoryText('关于[textYellow:心魔]和[textBlue:传闻@谣]的调查');
  assert.equal(scoped.plainText, '关于心魔和传闻\n谣的调查');
  assert.equal(scoped.lineCount, 2);
  assert.equal(scoped.segments.length, 5);
  assert.equal(scoped.segments[0].color, undefined);
  assert.equal(scoped.segments[1].text, '心魔');
  assert.equal(scoped.segments[1].color, '#FFA800');
  assert.equal(scoped.segments[2].color, undefined);
  assert.equal(scoped.segments[3].text, '传闻\n谣');
  assert.equal(scoped.segments[3].color, '#6F59A3');
  assert.equal(scoped.segments[4].color, undefined);

  // Historical dirty / malformed tags degrade silently with zero throws
  const dirty = parseStoryText(
    '前[flashEfferc:flashWhite1][bgEffetc:shakeSmall][chara101101][freeze_1.5][UserName][绪]后[unclosed'
  );
  assert.equal(dirty.plainText, '前后[unclosed');
  assert.equal(dirty.ignoredTags.length, 6);
});

test('StoryDataParseJson enforces exact 76->2 descending priority, implicit synthesis, voiceFullAuto, and metamorphose', () => {
  // 1. Lowest group_N selection & array fallback
  assert.equal(findFirstGroupName({ group_10: [], group_3: [], gropu_1: [] }), 'group_3');
  assert.equal(findFirstGroupName({ other: [] }), 'group_1');

  const flatParsed = parseStoryJson({ story: [{ textLeft: '单组数组' }] });
  assert.equal(flatParsed.firstGroupName, 'group_1');
  assert.equal(flatParsed.groups.group_1.turns.length, 1);

  // 2. Priority ordering boundaries & synthetic commands
  const doc = {
    version: 3,
    story: {
      group_1: [
        {
          enableSkipAutoTurn: 1,
          autoTurnFirst: 2.0,
          turnChangeInTime: 0.8,
          turnChangeIn: 'fadeIn',
          narrationAnchor: 'bottom',
          narrationFontSize: 24,
          narrationEffect: 'in',
          bgChangeEffect: 'fade',
          bg: 'bg_adv_11011.jpg',
          turnChangeOutTime: 0.6,
          turnChangeOut: 'fadeOut',
          narration: '第一行@第二行',
          voiceFullAuto: 'section_101/vo_full_1',
          autoTurnNoDelay: 1,
        },
        {
          narrationEffect: 'out',
          bg: 'bg_adv_11012.jpg',
          turnChangeOut: 'fadeOut',
          nameLeft: '环彩羽',
          textLeft: '下一回合对话',
          autoTurnLast: 1.5,
        },
      ],
    },
  };

  const compiled = parseStoryJson(doc);
  const t0 = compiled.groups.group_1.turns[0];
  const t0Keys = t0.commands.map((c) => c.key);

  // enableSkipAutoTurn(76) before autoTurnFirst(75)
  assert.ok(t0Keys.indexOf('enableSkipAutoTurn') < t0Keys.indexOf('autoTurnFirst'));
  // turnChangeInTime(69) before turnChangeIn(68)
  assert.ok(t0Keys.indexOf('turnChangeInTime') < t0Keys.indexOf('turnChangeIn'));
  // narrationLineSize(64) before narrationAnchor(61) before narrationFontSize(60)
  assert.ok(t0Keys.indexOf('narrationLineSize') < t0Keys.indexOf('narrationAnchor'));
  assert.ok(t0Keys.indexOf('narrationAnchor') < t0Keys.indexOf('narrationFontSize'));
  // narrationEffect="in"(56) BEFORE bg(49)
  const narrInCmd = t0.commands.find((c) => c.key === 'narrationEffect');
  assert.equal(narrInCmd.priority, COMMAND_PRIORITY.NARRATION_EFFECT_IN);
  assert.ok(t0Keys.indexOf('narrationEffect') < t0Keys.indexOf('bg'));
  // turnChangeIn auto-synthesizes textClear(54), chara.reset(53), item.reset(52)
  assert.ok(t0Keys.includes('textClear'));
  assert.ok(t0Keys.includes('chara.reset'));
  assert.ok(t0Keys.includes('item.reset'));
  assert.ok(t0Keys.indexOf('textClear') < t0Keys.indexOf('chara.reset'));
  assert.ok(t0Keys.indexOf('chara.reset') < t0Keys.indexOf('item.reset'));
  // autoTurnNoDelay === 1 suppresses trailing autoTime
  assert.equal(t0.autoTurnNoDelay, true);
  assert.equal(t0Keys.includes('autoTime'), false);

  // Turn 1: cross-turn voiceFullStop(74) injected at top, narrationEffect="out"(48) AFTER bg(49) and BEFORE turnChangeOut(46)
  const t1 = compiled.groups.group_1.turns[1];
  const t1Keys = t1.commands.map((c) => c.key);
  assert.equal(t1.commands[0].key, 'voiceFullStop');
  assert.equal(t1.commands[0].priority, 74);
  assert.equal(t1.commands[0].value, 'section_101/vo_full_1');
  const narrOutCmd = t1.commands.find((c) => c.key === 'narrationEffect');
  assert.equal(narrOutCmd.priority, COMMAND_PRIORITY.NARRATION_EFFECT_OUT);
  assert.ok(t1Keys.indexOf('bg') < t1Keys.indexOf('narrationEffect'));
  assert.ok(t1Keys.indexOf('narrationEffect') < t1Keys.indexOf('turnChangeOut'));
  // Post-sort messageEnd, autoTurnLast, autoTime appended at end
  assert.ok(t1Keys.includes('messageEnd'));
  assert.ok(t1Keys.includes('autoTurnLast'));
  assert.ok(t1Keys.includes('autoTime'));

  // 3. OneShot `metamorphose` dynamic injection
  const metaRaw = {
    story: {
      group_1: [{ chara: [{ id: 100100, motion: 100 }] }],
    },
  };
  const rewritten = applyMetamorphoseRewrite(metaRaw);
  assert.equal(rewritten.story.group_1[0].autoTurnLast, 0.5);
  assert.equal(rewritten.story.group_1[0].se, '7205_magic_girl');
  assert.equal(rewritten.story.group_1[0].chara[0].effect, 'ef_adv_05');

  const metaCompiled = parseStoryJson(metaRaw, {
    displayType: StoryDisplayType.OneShot,
    storyId: 'metamorphose',
  });
  const mCmds = metaCompiled.groups.group_1.turns[0].commands;
  assert.ok(mCmds.some((c) => c.key === 'se' && c.value === '7205_magic_girl'));
  assert.ok(mCmds.some((c) => c.key === 'chara.effect' && c.value === 'ef_adv_05'));
  assert.ok(mCmds.some((c) => c.key === 'autoTurnLast' && c.value === 0.5));
});

test('Action DSL & all 15 Cocos easings evaluate deterministically and respect UNSET_COORD', () => {
  // All 15 easings satisfy f(0)=0, f(1)=1
  for (const name of EASING_TYPES) {
    assert.ok(Math.abs(applyEasing(name, 0, 3)) < 1e-6, `${name}(0) == 0`);
    assert.ok(Math.abs(applyEasing(name, 1, 3) - 1) < 1e-6, `${name}(1) == 1`);
  }
  // EaseIn/Out/InOut consume easingParam; other 12 ignore it
  assert.notEqual(applyEasing('EaseIn', 0.5, 2), applyEasing('EaseIn', 0.5, 4));
  assert.notEqual(applyEasing('EaseOut', 0.5, 2), applyEasing('EaseOut', 0.5, 4));
  assert.equal(applyEasing('EaseSineIn', 0.5, 2), applyEasing('EaseSineIn', 0.5, 9));
  assert.equal(applyEasing('EaseBounceOut', 0.5, 2), applyEasing('EaseBounceOut', 0.5, 9));

  // UNSET_COORD preserves current X when only posY is specified
  const moveYOnly = parseActionDsl({ moveTo: { duration: 1.0, posY: 0 } });
  assert.equal(moveYOnly.posX, UNSET_COORD);
  assert.equal(moveYOnly.posY, 0);
  const mid = evaluateAction(moveYOnly, { x: 320, y: 100, scale: 1, opacity: 255 }, 0.5);
  assert.equal(mid.x, 320);
  assert.equal(mid.y, 50);

  // Sequence + Spawn + Spline
  const combo = parseActionDsl({
    sequence: [
      {
        spawn: [
          { moveBy: { duration: 1.0, offsetX: 100, offsetY: -50 } },
          { scaleTo: { duration: 1.0, scale: 2.0 } },
          { fadeTo: { duration: 1.0, opacity: 100 } },
        ],
      },
      {
        splineTo: {
          duration: 1.0,
          tension: 0.5,
          points: [
            { x: 100, y: -50 },
            { x: 200, y: 0 },
            { x: 300, y: 50 },
          ],
        },
      },
    ],
  });
  assert.equal(getActionDuration(combo), 2.0);
  const at1 = evaluateAction(combo, { x: 0, y: 0, scale: 1, opacity: 255 }, 1.0);
  assert.deepEqual(at1, { x: 100, y: -50, scale: 2, opacity: 100 });
  const at2 = evaluateAction(combo, { x: 0, y: 0, scale: 1, opacity: 255 }, 2.0);
  assert.ok(Math.abs(at2.x - 300) < 1e-6);
  assert.ok(Math.abs(at2.y - 50) < 1e-6);
});

test('5-state TurnQueue handles wait vs freeze, AUTO voice gating, Quest filtering, and Adv exit callbacks', () => {
  // 1. wait (skippable) vs freeze (non-skippable) & State 0 vs State 3
  const story = parseStoryJson({
    story: {
      group_1: [
        { autoTurnFirst: 2.0, textLeft: '锁定时序' },
        { enableSkipAutoTurn: 1, autoTurnFirst: 2.0, textLeft: '可跳过时序' },
        { textLeft: '最终句' },
      ],
    },
  });

  const exits = [];
  const q = new StoryTurnAdvQueue({
    story,
    host: {
      onExit: (res) => exits.push(res),
    },
  });

  q.step(0.016);
  assert.equal(q.state, StoryTurnQueueState.AutoTurnWait); // State 0
  // Tap during State 0 must NOT skip!
  q.touchEnd();
  assert.equal(q.state, StoryTurnQueueState.AutoTurnWait);

  // Test wait vs freeze directly on queue
  q.enqueueDelay('freeze', 1.0);
  q.touchEnd();
  assert.equal(q.activeDelayKind, 'freeze', 'freeze must NOT be skippable by touchEnd');
  q.step(1.0);
  assert.equal(q.activeDelayKind, null);

  q.enqueueDelay('wait', 5.0);
  q.touchEnd();
  assert.equal(q.activeDelayKind, null, 'wait MUST be skippable by touchEnd');

  // Let State 0 autoTurnFirst timer finish -> State 2 -> Turn 1 (State 3 SkippableAutoTurnWait)
  q.step(2.0);
  assert.equal(q.currentTurnIndex, 1);
  assert.equal(q.state, StoryTurnQueueState.SkippableAutoTurnWait);
  // Tap during State 3 when turn commands finished -> State 4 (SkipAutoTurnAdvance)
  q.touchEnd();
  assert.equal(q.state, StoryTurnQueueState.SkipAutoTurnAdvance);
  q.step(0.016);
  assert.equal(q.currentTurnIndex, 2);
  assert.equal(q.state, StoryTurnQueueState.NormalWait);
  // Final normal completion with unchanged userName -> 0-arg callback!
  q.touchEnd();
  q.step(0.016);
  assert.equal(q.isFinished, true);
  assert.equal(exits.length, 1);
  assert.equal(exits[0].hasCallbackArg, false);
  assert.equal(exits[0].callbackArg, undefined);

  // 2. AUTO mode waits for !isVoicePlaying() and 1.3s autoTime
  let voicePlaying = true;
  const autoStory = parseStoryJson({
    story: { group_1: [{ textLeft: '第一句' }, { textLeft: '第二句', autoTurnNoDelay: 1 }] },
  });
  const qAuto = new StoryTurnAdvQueue({
    story: autoStory,
    isAuto: true,
    host: {
      isVoicePlaying: () => voicePlaying,
    },
  });
  qAuto.step(0.016);
  // autoTime (1.3s) is running
  assert.equal(qAuto.activeDelayKind, 'autoTime');
  qAuto.step(AUTO_TIME_DEFAULT_SEC + 0.1);
  // Still blocked on turn 0 because voice is playing!
  assert.equal(qAuto.currentTurnIndex, 0);
  voicePlaying = false;
  qAuto.step(0.016);
  assert.equal(qAuto.currentTurnIndex, 1);

  // 3. Quest mode (262) filters bg/bgm/bgmFadeOut/turnChangeIn/Out
  const questStory = parseStoryJson({
    story: {
      group_1: [
        {
          bg: 'bg_normal.jpg',
          questBg: 'bg_quest.jpg',
          bgm: 'bgm_normal',
          bgmFadeOut: 500,
          turnChangeIn: 'fadeIn',
          questTurnChangeIn: 'whiteIn',
          turnChangeOut: 'fadeOut',
          questTurnChangeOut: 'whiteOut',
          se: '1002',
        },
      ],
    },
  });
  const seenQuestKeys = [];
  const qQuest = new StoryTurnAdvQueue({
    story: questStory,
    isQuest: true,
    host: {
      onCommand: (cmd) => {
        seenQuestKeys.push(cmd.key);
      },
    },
  });
  qQuest.step(0.016);
  assert.equal(seenQuestKeys.includes('bg'), false);
  assert.equal(seenQuestKeys.includes('bgm'), false);
  assert.equal(seenQuestKeys.includes('bgmFadeOut'), false);
  assert.equal(seenQuestKeys.includes('turnChangeIn'), false);
  assert.equal(seenQuestKeys.includes('turnChangeOut'), false);
  assert.equal(seenQuestKeys.includes('questBg'), true);
  assert.equal(seenQuestKeys.includes('questTurnChangeIn'), true);
  assert.equal(seenQuestKeys.includes('questTurnChangeOut'), true);
  assert.equal(seenQuestKeys.includes('se'), true);

  // 4. Exit callback shapes (LEGACY-M3-02 & Prologue survival mode)
  assert.deepEqual(
    buildStoryExitCallback({
      displayType: StoryDisplayType.Adv,
      isSkipped: false,
      isSaved: false,
      userNameChanged: false,
    }),
    { suppressNativeCallback: false, hasCallbackArg: false, callbackArg: undefined }
  );
  assert.deepEqual(
    buildStoryExitCallback({
      displayType: StoryDisplayType.Adv,
      isSkipped: true,
      isSaved: false,
      userNameChanged: false,
    }),
    {
      suppressNativeCallback: false,
      hasCallbackArg: true,
      callbackArg: { isSkipped: true, isSaved: false },
    }
  );
  assert.deepEqual(
    buildStoryExitCallback({
      displayType: StoryDisplayType.Adv,
      isSkipped: false,
      isSaved: true,
      userNameChanged: true,
      userName: '魔法少女',
    }),
    {
      suppressNativeCallback: false,
      hasCallbackArg: true,
      callbackArg: { userName: '魔法少女', isSkipped: false, isSaved: true },
    }
  );

  // Inside Prologue: does NOT stop audio and suppresses outer nativeCallback
  let audioStopped = false;
  let prologueExit = null;
  const qPro = new StoryTurnAdvQueue({
    story: parseStoryJson({ story: { group_1: [{ textLeft: '序章步' }] } }),
    insidePrologue: true,
    host: {
      onStopAudioOnExit: () => {
        audioStopped = true;
      },
      onExit: (res) => {
        prologueExit = res;
      },
    },
  });
  qPro.step(0.016);
  qPro.skip();
  assert.equal(audioStopped, false);
  assert.equal(prologueExit.suppressNativeCallback, true);
});

test('BranchAdv (263) filters/highlights choices, enforces skipTransitionList, backfills log, and returns alternativeIdList', () => {
  const branchStory = parseStoryJson({
    story: {
      group_1: [
        { nameLeft: '彩羽', textLeft: '群组1-第一句' },
        { nameLeft: '八千代', textLeft: '群组1-被跳过补录句' },
      ],
      group_2: [
        {
          select: [
            { textSelect: '选项A', group: 'group_3', alternativeId: 101 },
            { textSelect: '隐藏项B', group: 'group_3', alternativeId: 102 },
            { textSelect: '已选过C', group: 'group_3', alternativeId: 103 },
          ],
        },
      ],
      group_3: [{ textLeft: '结局' }],
    },
    skipTransitionList: [
      { from: 'group_1', to: 'group_2', canSkip: 1 },
      { from: 'group_2', canSkip: false },
    ],
  });

  let presented = null;
  let exitResult = null;
  const q = new StoryTurnBranchAdvQueue({
    story: branchStory,
    branchStates: {
      101: { visible: true, selectedCount: 0 },
      102: { visible: false, selectedCount: 0 },
      103: { visible: true, selectedCount: 2 },
    },
    host: {
      onSelectPrompt: (opts) => {
        presented = opts;
      },
      onExit: (res) => {
        exitResult = res;
      },
    },
  });

  // Turn 0 in group_1 runs
  q.step(0.016);
  assert.equal(q.logEntries.length, 1);

  // Request branch skip on group_1 -> transitions to group_2 after confirm + backfills turn 1 into StoryLog
  const req1 = q.requestSkip();
  assert.deepEqual(req1, { allowed: true, mode: 'transition', targetGroup: 'group_2' });
  assert.equal(q.confirmBranchSkip(), true);
  assert.equal(q.currentGroupName, 'group_2');
  assert.equal(q.logEntries.length, 2);
  assert.equal(q.logEntries[1].text, '群组1-被跳过补录句');
  assert.equal(q.logEntries[1].fromSkipBackfill, true);

  // Step group_2 -> triggers select prompt
  q.step(0.016);
  assert.equal(q.isWaitingForSelect, true);
  assert.equal(presented.length, 2, 'hidden alternativeId=102 must be filtered out');
  assert.equal(presented[0].alternativeId, 101);
  assert.equal(presented[0].isSelected, false);
  assert.equal(presented[1].alternativeId, 103);
  assert.equal(presented[1].isSelected, true);

  // Skip MUST be blocked while waiting for select!
  assert.deepEqual(q.requestSkip(), { allowed: false, reason: 'waiting_select' });

  // Choose option index 1 (alternativeId 103) -> jumps to group_3 -> finishes
  assert.equal(q.selectBranch(1), true);
  q.step(0.016);
  q.touchEnd();
  q.step(0.016);

  assert.equal(q.isFinished, true);
  assert.deepEqual(exitResult.callbackArg, { alternativeIdList: [103] });
});

test('General (481) respects voice existence contract & OneShot.fromRaw works', () => {
  // Missing voice -> immediate callback
  const exitsMissing = [];
  const q1 = new StoryTurnGeneralQueue({
    story: parseStoryJson({ story: { group_1: [{ textLeft: 'hi' }] } }),
    voiceName: 'vo_missing',
    host: {
      hasVoice: () => false,
      onExit: (r) => exitsMissing.push(r),
    },
  });
  q1.step(0.016);
  assert.equal(exitsMissing.length, 1);
  assert.equal(exitsMissing[0].callbackArg, 'vo_missing');

  // Existing voice -> waits for true -> false transition
  let playing = false;
  const exitsPresent = [];
  const q2 = new StoryTurnGeneralQueue({
    story: parseStoryJson({ story: { group_1: [{ textLeft: 'hi' }] } }),
    voiceName: 'vo_char_1001_00_01',
    host: {
      hasVoice: () => true,
      isVoicePlaying: () => playing,
      onExit: (r) => exitsPresent.push(r),
    },
  });
  q2.step(0.016);
  assert.equal(exitsPresent.length, 0);
  playing = true;
  q2.step(0.016);
  assert.equal(exitsPresent.length, 0);
  playing = false;
  q2.step(0.016);
  assert.equal(exitsPresent.length, 1);
  assert.equal(exitsPresent[0].callbackArg, 'vo_char_1001_00_01');

  // OneShot.fromRaw with metamorphose
  const osq = StoryTurnOneShotQueue.fromRaw(
    { story: { group_1: [{ chara: [{ id: 100100, motion: 0 }] }] } },
    'metamorphose'
  );
  assert.equal(osq.displayType, StoryDisplayType.OneShot);
  const turn0 = osq.getCurrentTurn();
  assert.ok(turn0.commands.some((c) => c.key === 'se' && c.value === '7205_magic_girl'));
});

test('PrologueStateMachine executes exact 7 steps and ALWAYS emits final "prologue" signal', () => {
  assert.equal(PROLOGUE_STEPS.length, 7);

  // 1. Fresh new save (empty beginningId)
  const signals = [];
  const p = new PrologueStateMachine({ onSignal: (s) => signals.push(s) });
  assert.equal(p.getCurrentStep().target, '000001-1');
  for (let i = 0; i < 7; i++) {
    p.completeCurrentStep();
  }
  assert.equal(p.isComplete, true);
  assert.deepEqual(signals, [
    'OP020',
    'OP030',
    'OP040',
    'OP050',
    'OP060',
    'OP070',
    'OP080',
    PROLOGUE_FINAL_SIGNAL,
  ]);

  // 2. Fresh account beginningId='OP020' starts at Step 1 (000001-1) per PrologueSceneLayer::init
  const pOp020 = new PrologueStateMachine({ beginningId: 'OP020' });
  assert.equal(pOp020.getCurrentStep().target, '000001-1');

  // 3. Resume from OP050 with pending common download -> OP050..OP080 -> OP999 -> prologue
  const p2 = new PrologueStateMachine({ beginningId: 'OP050', commonDownloadPending: true });
  assert.equal(p2.getCurrentStep().target, 'resource/image_native/scene/quest/prologueBattle2.json');
  p2.completeCurrentStep(); // OP050
  p2.completeCurrentStep(); // OP060
  p2.completeCurrentStep(); // OP070
  const lastStepSignals = p2.completeCurrentStep(); // OP080 + OP999
  assert.deepEqual([...lastStepSignals], ['OP080', 'OP999']);
  assert.equal(p2.isWaitingCommonDownload, true);
  assert.equal(p2.isComplete, false);
  const doneSignals = p2.completeCommonDownload();
  assert.deepEqual([...doneSignals], ['prologue']);
  assert.equal(p2.isComplete, true);

  // 4. skipAll always emits 'prologue'
  const p3 = new PrologueStateMachine({ beginningId: 'OP020' });
  assert.deepEqual([...p3.skipAll()], ['prologue']);
  assert.equal(p3.isComplete, true);
});

test('StorySaveData validates, serializes, and atomically reads/writes/deletes storyData.json', (t) => {
  const sample = createStorySaveData({
    storyId: '101101-1',
    userName: '环彩羽',
    canSkip: true,
    canAuto: true,
    canOpenLog: true,
    canSave: true,
  });
  const json = serializeStorySaveData(sample);
  assert.deepEqual(parseStorySaveDataJson(json), sample);
  assert.equal(parseStorySaveDataJson('{"userName":"missingStoryId"}'), null);
  assert.equal(parseStorySaveDataJson('not-json'), null);

  // Memory store
  const mem = new MemoryStorySaveStore();
  assert.equal(mem.has(), false);
  mem.write(sample);
  assert.equal(mem.has(), true);
  assert.deepEqual(mem.consume(), sample);
  assert.equal(mem.has(), false);

  // Atomic file store
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'magia-story-save-'));
  t.after(() => fs.rmSync(tmpDir, { recursive: true, force: true }));

  const store = new FileStorySaveStore(tmpDir);
  assert.equal(store.has(), false);
  store.write(sample);
  assert.equal(store.has(), true);
  assert.equal(fs.existsSync(path.join(tmpDir, 'storyData.json')), true);
  assert.deepEqual(store.read(), sample);
  assert.deepEqual(store.consume(), sample);
  assert.equal(store.has(), false);
  assert.equal(fs.existsSync(path.join(tmpDir, 'storyData.json')), false);
});

test('StoryResourceUtility paths, Live2D vs Enemy Y-offset halving, CN/JP layout, ArchiveCaption wrap, and HD BG scale', () => {
  // Adv / OneShot 4-level / General 3-level
  assert.equal(resolveAdvJsonPath('101101-1'), 'resource/scenario/json/adv/scenario_1/101101-1.json');

  const osHit1 = resolveOneShotJsonPath('greet', '100101', (p) =>
    p === 'resource/scenario/json/charaOneShot/100100.json'
  );
  assert.deepEqual(osHit1, {
    path: 'resource/scenario/json/charaOneShot/100100.json',
    fallbackIndex: 1,
    isCharaOneShot: true,
  });
  const osHitIdle = resolveOneShotJsonPath('unknown', '999999', (p) =>
    p === 'resource/scenario/json/oneShot/idle.json'
  );
  assert.equal(osHitIdle.path, 'resource/scenario/json/oneShot/idle.json');
  assert.equal(osHitIdle.isCharaOneShot, false);

  const genHit = resolveGeneralJsonPath('100101', (p) => p === 'resource/scenario/json/general/xxxx.json');
  assert.deepEqual(genHit, { path: 'resource/scenario/json/general/xxxx.json', fallbackIndex: 2 });

  // Bg / Live2D / Enemy / Effect / Chapter / Movie / Logo
  assert.deepEqual(resolveStoryBgPath('black'), { kind: 'frame', path: 'adv_black.jpg', isFallback: false });
  assert.deepEqual(resolveStoryBgPath('narration'), {
    kind: 'image',
    path: 'package/story/narration.png',
    isFallback: false,
  });
  assert.equal(
    resolveStoryBgPath('missing_bg.jpg', () => false).path,
    'resource/image_native/bg/story/bg_adv_xxxxx.jpg'
  );

  assert.equal(isLive2dCharaId(100100), true);
  assert.equal(isEnemyCharaId(6001), true);
  assert.equal(
    resolveLive2dModelPaths(100100).modelPath,
    'resource/image_native/live2d_v4/100100/model.model3.json'
  );
  assert.equal(
    resolveLive2dModelPaths(100100, (p) => p === 'resource/image_native/live2d/100100/model.model3.json').modelPath,
    'resource/image_native/live2d/100100/model.model3.json'
  );
  assert.deepEqual(
    resolveLive2dModelPaths(100100, (p) => p === 'resource/image_native/live2d/100100/model.json'),
    {
      modelPath: 'resource/image_native/live2d/100100/model.json',
      isCubism4: false,
      fallbackTexturePath: 'resource/image_native/live2d/100100/model.2048/texture_00.png',
    }
  );
  assert.equal(
    resolveEnemySpritePath(6001, 1),
    'resource/image_native/chara/chara_6001_01_b.png'
  );
  assert.equal(
    resolveStoryEffectPath('ef_adv_05'),
    'resource/image_native/effect/story/ef_adv_05.ExportJson'
  );
  const chap = resolveChapterCardPaths('101101');
  assert.equal(chap.chapterPath, 'resource/image_native/scene/story/scenario_1/story_chapter_101101.png');
  assert.equal(chap.titlePath, 'resource/image_native/scene/story/scenario_1/story_title_101101.png');
  assert.equal(
    resolveStoryMoviePath('op.usm', (p) => p === 'resource/movie/other/op.usm'),
    'resource/movie/other/op.usm'
  );
  assert.equal(
    resolveTurnChangeLogoPath('fadeInLogo_NeoMagi'),
    'resource/image_native/effect/story/logo_neomagi.png'
  );

  // CRITICAL: Live2D Y offset is HALVED; Enemy Y offset is NOT halved!
  const l2dPos = computeCharaPosition({
    id: 100100,
    pos: 0,
    posX: 10,
    posY: 100,
    questPosY: 40,
    isQuest: true,
    stageHeight: 768,
  });
  assert.equal(l2dPos.isLive2d, true);
  assert.equal(l2dPos.x, 226);
  assert.equal(l2dPos.offsetY, 70); // (100 + 40) * 0.5
  assert.equal(l2dPos.y, 454);

  const enemyPos = computeCharaPosition({
    id: 6001,
    pos: 2,
    posX: -8,
    posY: 100,
    questPosY: 40,
    isQuest: true,
    stageHeight: 768,
  });
  assert.equal(enemyPos.isEnemy, true);
  assert.equal(enemyPos.x, 800);
  assert.equal(enemyPos.offsetY, 140); // NOT halved!
  assert.equal(enemyPos.y, 524);

  // Dual CN / JP layout profiles & ArchiveCaption wrap reuse
  assert.equal(getStoryLayoutConfig().profile, 'cn');
  assert.equal(STORY_LAYOUT_CN.message.name.fontSize, 20);
  assert.equal(STORY_LAYOUT_CN.message.name.baselineY, 63);
  assert.equal(STORY_LAYOUT_CN.message.body.fontSize, 26);
  assert.equal(STORY_LAYOUT_CN.message.body.maxLineWidth, 450);
  assert.deepEqual([...STORY_LAYOUT_CN.message.body.anchor], [0, 0.9]);
  assert.equal(STORY_LAYOUT_CN.log.lineHeight, 30);
  assert.deepEqual([...STORY_LAYOUT_CN.log.namePos.L], [70, 150]);
  assert.deepEqual([...STORY_LAYOUT_CN.log.bodyPos.L], [310, -20]);
  assert.equal(STORY_LAYOUT_JP.message.name.fontSize, 16);
  assert.equal(STORY_LAYOUT_JP.log.lineHeight, 40);

  // Wrap Chinese log text avoiding line-start closing punctuation via ArchiveCaption
  const monoMeasure = (s) => s.length * 26;
  const wrapped = wrapStoryLogText(
    '今天在神滨市发生了很多不可思议的事情，我们一定要一起调查清楚才行！',
    monoMeasure,
    'cn'
  );
  assert.equal(wrapped.wrapped, true);
  assert.ok(wrapped.text.includes('\n'));
  for (const line of wrapped.text.split('\n')) {
    assert.ok(!/^[，。！？、》）】]/.test(line), `line must not start with closing punct: ${line}`);
  }

  // Narration cover height
  assert.equal(computeNarrationCoverHeight(2, { anchor: 'bottom' }), 2 * 14 + 27 * 2 + 13 * 1);

  // 1.7.8 HD bg_adv_* scaling
  const hd = computeHdStoryBgScale(2048, 'bg_adv_11011.jpg');
  assert.equal(hd.isHd, true);
  assert.equal(hd.scale, 0.5);
  const sd = computeHdStoryBgScale(1024, 'bg_adv_11011.jpg');
  assert.equal(sd.isHd, false);
  assert.equal(sd.scale, 1.0);
});

test('Item anchor mapping & createStoryTurnQueue factory cover all 4 display types', () => {
  const parsed = parseStoryJson({
    story: {
      group_1: [
        {
          item: [{ path: 'arrow.png', anchor: 'skip', zOrder: 'messageFront' }],
          armatureList: [{ filePath: 'a.ExportJson', armatureId: 1, animation: ['idle'], zOrder: 'bgfront' }],
        },
      ],
    },
  });
  const cmds = parsed.groups.group_1.turns[0].commands;
  const itemCmd = cmds.find((c) => c.unit === CommandType.Item);
  assert.equal(itemCmd.value.anchor, ItemAnchor.Skip);
  assert.equal(itemCmd.value.layoutOrder, LayoutOrder.MessageFront);

  const armCmd = cmds.find((c) => c.unit === CommandType.Armature);
  assert.equal(armCmd.value.layoutOrder, ARMATURE_DEFAULT_LAYOUT_ORDER);

  assert.equal(createStoryTurnQueue({ displayType: StoryDisplayType.Adv, story: parsed }).displayType, 1);
  assert.equal(createStoryTurnQueue({ displayType: StoryDisplayType.BranchAdv, story: parsed }).displayType, 2);
  assert.equal(createStoryTurnQueue({ displayType: StoryDisplayType.OneShot, story: parsed }).displayType, 3);
  assert.equal(createStoryTurnQueue({ displayType: StoryDisplayType.General, story: parsed }).displayType, 4);
});

test('StoryTurnQueueBase persists speaker names per slot across turns and clears only on explicit empty string (B2)', () => {
  const parsed = parseStoryJson({
    story: {
      group_1: [
        { nameNarration: '彩羽', narration: '第一句旁白' },
        { narration: '第二句延续彩羽旁白' },
        { nameNarration: '', narration: '第三句显式清空旁白人名' },
        { nameLeft: '八千代', nameRight: '彩羽', textRight: '找到了，在这里。' },
        { textLeft: '毕竟被好几个魔法少女盯上了。' },
        { nameRight: '桃子', textRight: '藏得还挺隐蔽的呢。' },
        { textLeft: '左侧依然是八千代。' },
      ],
    },
  });

  // Same-turn dual-name snapshot check: Turn 3 has both nameLeft & nameRight, textRight MUST resolve to '彩羽'
  assert.equal(parsed.groups.group_1.turns[3].logSnapshot.speakerName, '彩羽');

  const q = new StoryTurnAdvQueue({ story: parsed });
  for (let i = 0; i < 7; i++) {
    q.step(0.016);
    q.touchEnd();
    q.step(0.016);
  }

  assert.equal(q.logEntries.length, 7);
  assert.equal(q.logEntries[0].speakerName, '彩羽');
  assert.equal(q.logEntries[1].speakerName, '彩羽');
  assert.equal(q.logEntries[2].speakerName, '');
  assert.equal(q.logEntries[3].speakerName, '彩羽');
  assert.equal(q.logEntries[4].speakerName, '八千代');
  assert.equal(q.logEntries[5].speakerName, '桃子');
  assert.equal(q.logEntries[6].speakerName, '八千代');
});
