/* SPDX-License-Identifier: GPL-3.0-only */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  AUTO_CALLBACK_SCENE_CODES,
  CALLBACK_CHANNELS,
  COMMAND_DESCRIPTORS,
  CommandBus,
  DIRECT_GLOBAL_HOOKS,
  DISPLAY_DELEGATE_SLOTS,
  GameCommandCode,
  NATIVE_ONLY_COMMAND_CODES,
  NOOP_STUB_COMMAND_CODES,
  OBSERVER_ONLY_COMMAND_CODES,
  UNREGISTERED_COMMAND_CODES,
  VALID_COMMAND_BUCKETS,
  formatGameCommand,
  getCommandDescriptor,
  getStubSceneCallbackArg,
  parseGameCommand,
} = require('../dist/index.js');

test('full 177-command table matches reverse-engineered T1/T2/T3 breakdown', () => {
  assert.equal(COMMAND_DESCRIPTORS.size, 177);

  const counts = {
    active: 0,
    observer_only: 0,
    observer_only_no_funcmap: 0,
    noop_stub: 0,
    native_only: 0,
    unregistered: 0,
  };
  for (const desc of COMMAND_DESCRIPTORS.values()) {
    counts[desc.status] += 1;
  }

  assert.deepEqual(counts, {
    active: 136,
    observer_only: 27,
    observer_only_no_funcmap: 1,
    noop_stub: 1,
    native_only: 2,
    unregistered: 10,
  });

  assert.equal(UNREGISTERED_COMMAND_CODES.size, 10);
  assert.equal(OBSERVER_ONLY_COMMAND_CODES.size, 28);
  assert.equal(NOOP_STUB_COMMAND_CODES.size, 1);
  assert.equal(NATIVE_ONLY_COMMAND_CODES.size, 2);
});

test('critical T1/T2/T3 audited code fixes are exact', () => {
  // Audio swap & volume fixes (T1/T3)
  assert.equal(GameCommandCode.SOUND_BGM_RESUME, 102);
  assert.equal(GameCommandCode.SOUND_BGM_PAUSE, 103);
  assert.equal(GameCommandCode.SOUND_BGM_SET_VOL, 104);
  assert.equal(GameCommandCode.SOUND_BGM_GET_VOL, 105);
  assert.equal(GameCommandCode.SOUND_SE_SET_VOL, 114);
  assert.equal(GameCommandCode.SOUND_SE_GET_VOL, 115);
  assert.equal(GameCommandCode.SOUND_VO_SET_VOL, 124);
  assert.equal(GameCommandCode.SOUND_VO_GET_VOL, 125);
  assert.equal(GameCommandCode.SOUND_SUR_PLAY, 130);
  assert.equal(GameCommandCode.SOUND_SUR_STOP, 131);

  // Gacha / Present / Pop fixes (T1/T3)
  assert.equal(GameCommandCode.SCENE_PUSH_GACHA, 231);
  assert.equal(GameCommandCode.SCENE_PUSH_PRESENT, 232);
  assert.equal(GameCommandCode.SCENE_POP_GACHA, 233);
  assert.equal(getStubSceneCallbackArg(231), 'GachaResult');
  assert.equal(getStubSceneCallbackArg(232), 'GachaResult');
  assert.equal(getStubSceneCallbackArg(241), undefined);
  assert.equal(getStubSceneCallbackArg(251), undefined);
  assert.equal(getStubSceneCallbackArg(351), undefined);
  assert.equal(getStubSceneCallbackArg(353), undefined);
  assert.equal(getStubSceneCallbackArg(361), undefined);
  assert.equal(getStubSceneCallbackArg(331), 'prologue');
  assert.deepEqual(getStubSceneCallbackArg(263), { alternativeIdList: [] });

  // Ghost code 320 and pop code 233 must NOT be in AUTO_CALLBACK_SCENE_CODES
  assert.equal(AUTO_CALLBACK_SCENE_CODES.has(320), false);
  assert.equal(AUTO_CALLBACK_SCENE_CODES.has(233), false);
  assert.equal(AUTO_CALLBACK_SCENE_CODES.has(232), true);

  // T3 errata: 490/491 -> slot 8 DisplayMemoriaTop; 610/611 -> slot 10 DisplayWeeklyQuestTop
  assert.deepEqual(DISPLAY_DELEGATE_SLOTS[490], { slot: 8, className: 'DisplayMemoriaTop' });
  assert.deepEqual(DISPLAY_DELEGATE_SLOTS[491], { slot: 8, className: 'DisplayMemoriaTop' });
  assert.deepEqual(DISPLAY_DELEGATE_SLOTS[610], { slot: 10, className: 'DisplayWeeklyQuestTop' });
  assert.deepEqual(DISPLAY_DELEGATE_SLOTS[611], { slot: 10, className: 'DisplayWeeklyQuestTop' });

  // T2 Emotion board codes 1000-1004
  assert.equal(GameCommandCode.SCENE_PUSH_EMOTION_BOARD, 1000);
  assert.equal(GameCommandCode.SCENE_POP_EMOTION_BOARD, 1001);
  assert.equal(GameCommandCode.SCENE_SCALE_EMOTION_BOARD, 1002);
  assert.equal(GameCommandCode.SCENE_APLAY_EMOTION_BOARD, 1003);
  assert.equal(GameCommandCode.SCENE_CENTERING_EMOTION_BOARD, 1004);
  assert.equal(getCommandDescriptor(394)?.status, 'observer_only_no_funcmap');
});

test('parseGameCommand strips game: prefix and splits strictly on first comma', () => {
  const c1 = parseGameCommand('game:481,{"id":"100100","voice":"vo_char_1001_00_01","txtVisible":"true"}');
  assert.equal(c1.code, 481);
  assert.equal(c1.bucket, 4);
  assert.equal(c1.validBucket, true);
  assert.equal(c1.payloadIsJson, true);
  assert.deepEqual(c1.payload, { id: '100100', voice: 'vo_char_1001_00_01', txtVisible: 'true' });

  // Clipboard text containing commas and JSON-like text keeps exact raw payload
  const c2 = parseGameCommand('game:62,hello,world,123');
  assert.equal(c2.code, 62);
  assert.equal(c2.payloadRaw, 'hello,world,123');
  assert.equal(c2.payloadIsJson, false);

  // Strict 400 payload raw preservation
  const c3 = parseGameCommand('400,true');
  assert.equal(c3.code, 400);
  assert.equal(c3.payloadRaw, 'true');

  const c4 = parseGameCommand('400');
  assert.equal(c4.code, 400);
  assert.equal(c4.payloadRaw, '');
});

test('CommandBus executes bucket handler then broadcasts observers without short-circuiting (394)', () => {
  const bus = new CommandBus();
  const trace = [];

  bus.register(1002, () => trace.push('handler:1002'));
  const unsub1 = bus.addCommandObserver('EmotionBoardView', {
    1002: (cmd) => trace.push(`observer:1002:${cmd.payload.scale}`),
  });
  const unsub2 = bus.addCommandObserver('DungeonView', {
    394: () => trace.push('observer:394:focusCurrent'),
  });
  // Register observer in invalid bucket 7 (700..799) -> must NEVER fire!
  bus.addCommandObserver('InvalidBucket', {
    750: () => trace.push('observer:750:SHOULD_NOT_FIRE'),
  });

  // Valid bucket 10: handler runs first, then observer
  bus.dispatch('game:1002,{"scale":50}');
  assert.deepEqual(trace, ['handler:1002', 'observer:1002:50']);

  // Valid bucket 3 with NO registered handler (code 394): observer MUST still fire
  trace.length = 0;
  bus.dispatch('game:394');
  assert.deepEqual(trace, ['observer:394:focusCurrent']);

  // Invalid bucket 7: silently dropped, observer NOT called
  trace.length = 0;
  assert.equal(VALID_COMMAND_BUCKETS.has(7), false);
  bus.dispatch('game:750');
  assert.deepEqual(trace, []);

  // Unsubscribe prevents dangling deliveries
  unsub1();
  unsub2();
  trace.length = 0;
  bus.dispatch('game:394');
  assert.deepEqual(trace, []);
});

test('CommandBus supports internal 430 emission and 8-channel + 5-hook callbacks', () => {
  const bus = new CommandBus();
  const internalEvents = [];
  bus.register(GameCommandCode.DISPLAY_ADD_MINI, (cmd) => {
    internalEvents.push({ internal: cmd.internal, raw: cmd.payloadRaw });
  });

  bus.emitInternal(GameCommandCode.DISPLAY_ADD_MINI, 'stance_on');
  bus.emitInternal(GameCommandCode.DISPLAY_ADD_MINI, 'reaction');
  bus.emitInternal(GameCommandCode.DISPLAY_ADD_MINI, 'wait');
  assert.deepEqual(internalEvents, [
    { internal: true, raw: 'stance_on' },
    { internal: true, raw: 'reaction' },
    { internal: true, raw: 'wait' },
  ]);
  assert.equal(formatGameCommand(430, 'wait'), 'game:430,wait');

  // Verify all 8 jQuery callback channels & 5 direct global hooks
  assert.equal(Object.keys(CALLBACK_CHANNELS).length, 8);
  assert.equal(DIRECT_GLOBAL_HOOKS.length, 5);

  const emitted = [];
  bus.onCallback((ev) => emitted.push(ev));

  bus.emitCallback('nativeCallback');
  bus.emitCallback('nativeCallback', 'GachaResult');
  bus.emitCallback('configCallback', { bgm: 0.8 });
  bus.emitCallback('customFn', { ok: true });
  bus.emitGlobalHook('setDeviceInfo', { modelName: 'MAGIA-Windows', osVersion: 'Win11', bootCount: 1 });

  assert.equal(emitted.length, 5);
  assert.deepEqual(emitted[0], {
    kind: 'channel',
    channel: 'nativeCallback',
    selector: '#commandDiv',
    eventName: 'nativeCallback',
    hasArg: false,
    arg: undefined,
  });
  assert.deepEqual(emitted[1], {
    kind: 'channel',
    channel: 'nativeCallback',
    selector: '#commandDiv',
    eventName: 'nativeCallback',
    hasArg: true,
    arg: 'GachaResult',
  });
  assert.equal(emitted[2].selector, '#configCallback');
  assert.equal(emitted[3].kind, 'custom');
  assert.equal(emitted[4].kind, 'hook');
});
