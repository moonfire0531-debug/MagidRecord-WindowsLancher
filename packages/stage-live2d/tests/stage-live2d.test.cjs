/* SPDX-License-Identifier: GPL-3.0-only */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const { createAssetResolver } = require('../../web-middleware/dist/index.js');
const {
  DEFAULT_LAPP_PARAMS,
  LIVE2D_PARAM_IDS,
  LipSyncController,
  Live2dModelLru,
  STORY_SLOT_BASE_X,
  buildMotionKey,
  computeBgTransform,
  computeBreathValue,
  computeFocusZOrder,
  computeSlotPosition,
  computeViewOffset,
  extractExportJsonTextures,
  filterGachaStage1Skip,
  layoutVoicePanel,
  measuredWrap,
  parseCocosParticlePlist,
  parseCocosPlist,
  parseEvolutionScenePayload,
  parseGachaScenePayload,
  parseMemoriaScenePayload,
  resolveBgCommand,
  resolveDisplayY,
  resolveLive2dPaths,
  runtimeWrap,
  upgradeFaceExpressionName,
} = require('../dist/index.js');

const REPO_ROOT = path.resolve(__dirname, '..', '..', '..');
const RUNTIME_ASSETS = path.join(REPO_ROOT, 'runtime-assets');

// Deterministic monospace/CJK width estimator: CJK = 20px, ASCII = 10px
function mockMeasure(str) {
  let w = 0;
  for (const ch of str) {
    const cp = ch.codePointAt(0);
    w += cp > 0xff ? 20 : 10;
  }
  return w;
}

function mockMeasureBox(text) {
  const lines = text.split('\n');
  let maxW = 0;
  for (const line of lines) {
    maxW = Math.max(maxW, mockMeasure(line));
  }
  return { x: maxW, y: lines.length * 28 };
}

test('ArchiveCaption wraps Chinese text with kinsoku rules and preserves >3 lines without truncation', () => {
  const longDialogue =
    '魔法少女的愿望虽然会带来希望，但同时也会孕育出相应的绝望。@' +
    '即使如此，在神滨市这座充满谜团的城市里，我们依然要携手并肩、一起守护最重要的羁绊！@' +
    '不管前面还有多少场战斗（比如魔女之夜、Magia与Doppel的觉醒），都绝对不会放弃——这就是我们的约定。@' +
    '第四段补充台词也必须完整显示，绝对不能像原端那样在第3行之后被截断！';

  const res = layoutVoicePanel(longDialogue, 360, 260, mockMeasureBox);
  assert.equal(res.ok, true);
  const flat = res.text.replace(/\n/g, '');
  assert.ok(flat.includes('第四段补充台词'), 'must preserve content beyond 3 lines');
  assert.ok(flat.includes('绝对不能像原端那样在第3行之后被截断！'), 'must not truncate tail');
  assert.ok(res.scale > 0 && res.scale <= 1.0);

  // Kinsoku check: no line may start with closing punctuation or end with opening punctuation
  const lines = res.text.split('\n');
  assert.ok(lines.length > 3, `expected >3 wrapped lines, got ${lines.length}`);
  for (const line of lines) {
    if (!line) continue;
    assert.ok(!/^[，。！？、）】」』》…—]/.test(line), `illegal line-start punctuation in: ${line}`);
    assert.ok(!/[（【「『《]$/.test(line), `illegal line-end opening punctuation in: ${line}`);
  }

  // Direct measuredWrap & runtimeWrap consistency
  const mw = measuredWrap('今天在神滨市测试Magia123456的中文避头尾排版效果，看看是否拆词！', 220, mockMeasure);
  assert.equal(mw.ok, true);
  assert.ok(!mw.text.includes('Magia123\n456'), 'should avoid slicing Latin/number token');

  const rw = runtimeWrap('这是一个测试句子（带括号）以及双破折号——不拆开。', 200, mockMeasure);
  assert.equal(rw.ok, true);
  assert.ok(!rw.text.includes('—\n—'), 'must never break between em-dash pair');
});

test('Live2D pure Cubism 4 math, legacy shims, LipSync, LRU, and Z-Order protection match T3 spec', () => {
  // Legacy shims
  assert.equal(upgradeFaceExpressionName('mtn_ex_010.exp.json'), 'mtn_ex_010.exp3.json');
  assert.equal(upgradeFaceExpressionName('mtn_ex_020.exp3.json'), 'mtn_ex_020.exp3.json');
  assert.equal(buildMotionKey(0), 'mtn/motion_000.motion3.json');
  assert.equal(buildMotionKey(12), 'mtn/motion_012.motion3.json');

  const paths = resolveLive2dPaths(100100);
  assert.equal(paths.modelJsonPath, 'resource/image_native/live2d_v4/100100/model.model3.json');
  assert.equal(paths.fallbackPngPath, 'resource/image_native/live2d/xxxxxx.png');
  assert.equal(DEFAULT_LAPP_PARAMS.modelScale, 1.3);
  assert.equal(LIVE2D_PARAM_IDS.soulgem, 'ParamSoulgem');

  // 3 slots & offset.y * 0.5
  assert.deepEqual(STORY_SLOT_BASE_X, [216, 512, 808]);
  assert.deepEqual(computeSlotPosition(0, 576, 1.0), { x: 216, y: 288 });
  assert.deepEqual(computeSlotPosition(1, 576, 1.0), { x: 512, y: 288 });
  assert.deepEqual(computeSlotPosition(2, 576, 1.0), { x: 808, y: 288 });
  assert.deepEqual(computeSlotPosition(99, 576, 1.0), { x: 512, y: 288 });
  assert.deepEqual(computeViewOffset(20, 100, false), { offsetX: 20, offsetY: 50 });
  assert.deepEqual(computeViewOffset(0, 0, true), { offsetX: 0, offsetY: -55 });

  // Breath waveform range [0, 1]
  const b0 = computeBreathValue(0);
  assert.ok(Math.abs(b0 - 0.5) < 1e-5);
  assert.ok(computeBreathValue(3.2345 / 4) > 0.99);

  // Z-Order protection
  assert.equal(computeFocusZOrder(4, true), 5);
  assert.equal(computeFocusZOrder(5, false), 4);
  assert.equal(computeFocusZOrder(25, true), 25);
  assert.equal(computeFocusZOrder(25, false), 25);

  // Dual-mode LipSync
  const lip = new LipSyncController();
  assert.ok(Math.abs(lip.step({ lipSynchEnabled: true, voicePlaying: true, voiceRms: 0.08 }) - 0.8) < 1e-6);
  // Stop decays by -0.3/frame
  assert.ok(Math.abs(lip.step({ lipSynchEnabled: false, voicePlaying: false, voiceRms: 0 }) - 0.5) < 1e-6);
  // Text fallback oscillator (phase += 60 deg)
  lip.reset();
  const y1 = lip.step({ lipSynchEnabled: true, voicePlaying: false, voiceRms: 0, rng: () => 0.1 });
  assert.ok(y1 > 0.7 && y1 <= 1.0);

  // 3-model LRU
  const evicted = [];
  const lru = new Live2dModelLru(3);
  lru.set('100100', 'a');
  lru.set('100200', 'b');
  lru.set('100300', 'c');
  lru.get('100100'); // refresh 100100 so 100200 becomes oldest
  lru.set('100400', 'd', (id) => evicted.push(id));
  assert.deepEqual(evicted, ['100200']);
  assert.equal(lru.size, 3);
});

test('Plist parser & ExportJson background resolver parse real 1.7.7 assets cleanly', (t) => {
  const resolver = createAssetResolver({ runtimeAssetsDir: RUNTIME_ASSETS });
  t.after(() => resolver.close());

  // Real Emotion Board plist
  const plistHit = resolver.readNativeResource('resource/image_native/scene/emotion/web_emotion_anime0.plist');
  assert.ok(plistHit);
  const atlas = parseCocosPlist(plistHit.body.toString('utf8'));
  assert.equal(atlas.textureFileName, 'web_emotion_anime0.png');
  assert.ok(atlas.frames.size > 20, `expected >20 sprite frames, got ${atlas.frames.size}`);
  assert.ok(atlas.frames.has('web_emotion_line_on.png'));
  assert.ok(atlas.frames.has('web_emotion_atkup_on.png'));

  // Real animated background ExportJson
  const bgSpec = resolveBgCommand({
    filename: 'web_0015.ExportJson',
    filedir: 'resource/image_native/bg/web/',
    fade: { type: 0, time: 0.2 },
    isPortrait: true,
  });
  assert.equal(bgSpec.isExportJson, true);
  assert.deepEqual(computeBgTransform(1024, 576, true), {
    cx: 512,
    cy: 288,
    rotateDeg: -90,
    portraitScale: 1.35,
  });

  const bgHit = resolver.readNativeResource(bgSpec.relPath);
  assert.ok(bgHit);
  const textures = extractExportJsonTextures(bgHit.body.toString('utf8'), bgSpec.filedir);
  assert.ok(textures.length >= 1, `expected >=1 textures in web_0015.ExportJson, got ${textures.length}`);
});

test('Gacha (231/232), Evolution (241), Memoria (251), and Display Y-inversion contracts', () => {
  const gacha = parseGachaScenePayload(231, {
    gacha: {
      gachaAnimation: {
        live2dId: 100100,
        gachaResultList: [
          { type: 'MEMORIA', rarity: 'RANK_2', pieceId: 1001, isNew: false },
          { type: 'CARD', rarity: 'RANK_4', cardId: 10014, isNew: true },
          { type: 'MEMORIA', rarity: 'RANK_3', pieceId: 1002, isNew: false },
        ],
      },
    },
  });
  assert.equal(gacha.finishCallbackArg, 'GachaResult');
  assert.equal(gacha.items.length, 3);
  const filtered = filterGachaStage1Skip(gacha.items);
  assert.equal(filtered.length, 2); // RANK_2 non-new filtered out

  const evo = parseEvolutionScenePayload({
    evolution: {
      current: { rarity: 4, cardId: 10014, attr: 'LIGHT' },
      result: { rarity: 5, cardId: 10015, attr: 'LIGHT', name: '环彩羽' },
    },
  });
  assert.equal(evo.resultRarity, 5);
  assert.equal(evo.resultName, '环彩羽');

  const memStr = parseMemoriaScenePayload({
    successType: 2,
    memoriaId: 1001,
    status: { current: { limitLevel: 30, level: 1, lbCount: 0 }, result: { limitLevel: 30, level: 10, lbCount: 0 } },
  });
  assert.equal(memStr.mode, 'strengthen');
  assert.equal(memStr.successSeNumber, 1105);

  const memLb = parseMemoriaScenePayload({
    successType: 3,
    memoriaId: 1001,
    status: { current: { limitLevel: 30, level: 1, lbCount: 0 }, result: { limitLevel: 35, level: 1, lbCount: 1 } },
  });
  assert.equal(memLb.mode, 'limitBreak');
  assert.equal(memLb.successSeNumber, 1106);

  // Y inversion rule
  assert.equal(resolveDisplayY(430, 100, 576), 476);
  assert.equal(resolveDisplayY(450, 100, 576), 476);
  assert.equal(resolveDisplayY(432, 100, 576), 100);
  assert.equal(resolveDisplayY(470, 100, 576), 100);
  assert.equal(resolveDisplayY(630, 100, 576), 100);
});

test('Cocos2d particle .plist parser & embedded TIFF->PNG converter (toppage_bg_02 particles)', (t) => {
  const resolver = createAssetResolver({ runtimeAssetsDir: RUNTIME_ASSETS });
  t.after(() => resolver.close());

  // SpriteFrame atlas plist must return null from particle parser
  const atlasHit = resolver.readNativeResource('resource/image_native/scene/emotion/web_emotion_anime0.plist');
  assert.ok(atlasHit);
  assert.equal(parseCocosParticlePlist(atlasHit.body.toString('utf8')), null);

  // Embedded PNG particle plist (to_bg_ef_01.plist: additive title glow burst)
  const ef01Hit = resolver.readNativeResource('resource/image_native/scene/top/to_bg_ef_01.plist');
  assert.ok(ef01Hit);
  const ef01 = parseCocosParticlePlist(ef01Hit.body.toString('utf8'));
  assert.ok(ef01);
  assert.equal(ef01.config.maxParticles, 81);
  assert.equal(ef01.config.blendFuncDestination, 1);
  assert.ok(ef01.texturePng && ef01.texturePng.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])));
  assert.equal(ef01.texturePng.readUInt32BE(16), 32);
  assert.equal(ef01.texturePng.readUInt32BE(20), 32);

  // Embedded macOS uncompressed RGBA TIFF particle plist (to_bg_ef_02.plist: falling title petals)
  const ef02Hit = resolver.readNativeResource('resource/image_native/scene/top/to_bg_ef_02.plist');
  assert.ok(ef02Hit);
  const ef02 = parseCocosParticlePlist(ef02Hit.body.toString('utf8'));
  assert.ok(ef02);
  assert.equal(ef02.config.duration, -1);
  assert.equal(ef02.config.blendFuncDestination, 771);
  assert.ok(ef02.texturePng && ef02.texturePng.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])));
  assert.ok(ef02.texturePng.readUInt32BE(16) >= 64);
  assert.ok(ef02.texturePng.readUInt32BE(20) >= 64);
});
