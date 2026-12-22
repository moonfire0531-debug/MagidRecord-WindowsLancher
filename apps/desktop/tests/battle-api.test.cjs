/* SPDX-License-Identifier: GPL-3.0-only */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { createAssetResolver } = require('@magia/web-middleware');
const {
  createBattleApiHandler,
  BattleSaveFileStore,
  BattleStageSettingsStore,
} = require('../dist/main/battle-api.js');

const REPO_ROOT = path.resolve(__dirname, '..', '..', '..');
const RUNTIME_ASSETS = path.join(REPO_ROOT, 'runtime-assets');
const RENDERER_DIR = path.resolve(__dirname, '..', 'dist', 'renderer');

test('battle-engine.bundle.js exposes core exports and executes real prologue battle in browser VM', (t) => {
  const resolver = createAssetResolver({ runtimeAssetsDir: RUNTIME_ASSETS });
  t.after(() => resolver.close());

  const api = createBattleApiHandler({ rendererDir: RENDERER_DIR, resolver });

  // 1. Served browser IIFE bundle
  const bundleRes = api.handle('/_battle/battle-engine.bundle.js', new URLSearchParams());
  assert.ok(bundleRes);
  assert.equal(bundleRes.status, 200);
  const src = bundleRes.body.toString('utf8');
  assert.ok(src.includes('MagiaBattleEngine'));

  const sandbox = {};
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.runInNewContext(src, sandbox, { filename: 'battle-engine.bundle.js' });

  const be = sandbox.MagiaBattleEngine;
  assert.ok(be && typeof be.BattleEngine === 'function');
  assert.equal(typeof be.translateBattleMissionDescription, 'function');
  assert.equal(be.translateBattleMissionDescription('10ターン以内クリア'), '10回合内通关');
  assert.equal(be.MIN_MP, 1000);
  assert.equal(be.MAX_MP, 2000);

  // 2. /_battle/api/prologue?index=1|2|3|mirror
  for (const idx of ['1', '2', '3']) {
    const res = api.handle('/_battle/api/prologue', new URLSearchParams(`index=${idx}`));
    assert.ok(res && res.status === 200, `Expected prologue ${idx} to load`);
    const json = JSON.parse(res.body.toString('utf8'));
    assert.equal(json.ok, true);
    assert.ok(Array.isArray(json.data.waveList) && json.data.waveList.length >= 1);
    assert.ok(Array.isArray(json.data.playerList) && json.data.playerList.length >= 1);

    if (idx === '1') {
      const eng = new be.BattleEngine(json.data, { seed: 42, userQuestBattleResultId: 'prologue-1' });
      const payload = eng.runAutoBattle(50);
      assert.ok(payload.totalTurn >= 1);
    }
  }

  const mirrorRes = api.handle('/_battle/api/prologue', new URLSearchParams('index=mirror'));
  assert.ok(mirrorRes && mirrorRes.status === 200);
  const mirrorJson = JSON.parse(mirrorRes.body.toString('utf8'));
  assert.equal(mirrorJson.ok, true);
  assert.equal(mirrorJson.data.bgm, 'bgm22_battle01');

  const badIdx = api.handle('/_battle/api/prologue', new URLSearchParams('index=99'));
  assert.equal(badIdx.status, 400);
});

test('/_battle/api/{bg,unit-art,ui-sprite,resolve-assets} resolve real 1.8.2 assets and degrade gracefully on missing', (t) => {
  const resolver = createAssetResolver({ runtimeAssetsDir: RUNTIME_ASSETS });
  t.after(() => resolver.close());

  const api = createBattleApiHandler({ rendererDir: RENDERER_DIR, resolver });

  // 1. Quest battle background cropped from bg_quest_46400.plist/.png
  const bgRes = api.handle('/_battle/api/bg', new URLSearchParams('name=46400'));
  assert.ok(bgRes && bgRes.status === 200);
  assert.equal(bgRes.mime, 'image/png');
  assert.equal(bgRes.body.readUInt32BE(0), 0x89504e47);

  const missingBg = api.handle('/_battle/api/bg', new URLSearchParams('name=99999999'));
  assert.equal(missingBg.status, 404);

  // 2. Unit art: player face, player card, player mini, enemy art, missing fallback 404
  const faceRes = api.handle('/_battle/api/unit-art', new URLSearchParams('cardId=20014&kind=face'));
  assert.ok(faceRes && faceRes.status === 200);
  assert.equal(faceRes.body.readUInt32BE(0), 0x89504e47);

  const cardRes = api.handle('/_battle/api/unit-art', new URLSearchParams('cardId=10011&kind=card'));
  assert.ok(cardRes && cardRes.status === 200);
  assert.equal(cardRes.body.readUInt32BE(0), 0x89504e47);

  const miniRes = api.handle(
    '/_battle/api/unit-art',
    new URLSearchParams('cardId=10011&miniCharId=100100&kind=mini')
  );
  assert.ok(miniRes && miniRes.status === 200);
  assert.equal(miniRes.body.readUInt32BE(0), 0x89504e47);

  const enemyRes = api.handle(
    '/_battle/api/unit-art',
    new URLSearchParams('cardId=74000&charId=7400&kind=enemy')
  );
  assert.ok(enemyRes && enemyRes.status === 200);
  assert.equal(enemyRes.body.readUInt32BE(0), 0x89504e47);

  const missingUnit = api.handle(
    '/_battle/api/unit-art',
    new URLSearchParams('cardId=9999999&charId=999999&kind=enemy')
  );
  assert.equal(missingUnit.status, 404);

  // 3. Batch probe /_battle/api/resolve-assets returns 200 with null for missing IDs
  const probeRes = api.handle(
    '/_battle/api/resolve-assets',
    new URLSearchParams('bg=46400&units=20014:2001:200100:face,9999999:999999::enemy')
  );
  assert.equal(probeRes.status, 200);
  const probeJson = JSON.parse(probeRes.body.toString('utf8'));
  assert.equal(probeJson.ok, true);
  assert.ok(typeof probeJson.bgUrl === 'string' && probeJson.bgUrl.includes('46400'));
  assert.ok(typeof probeJson.units['20014:2001:200100:face'] === 'string');
  assert.equal(probeJson.units['9999999:999999::enemy'], null);

  // 4. UI Sprite slicing from package/quest/iconStatus.plist/.png
  const spriteRes = api.handle('/_battle/api/ui-sprite', new URLSearchParams('frame=icon_status_1000.png'));
  assert.ok(spriteRes && spriteRes.status === 200);
  assert.equal(spriteRes.body.readUInt32BE(0), 0x89504e47);

  const missingSprite = api.handle('/_battle/api/ui-sprite', new URLSearchParams('frame=no_such_icon.png'));
  assert.equal(missingSprite.status, 404);
});

test('BattleSaveFileStore performs atomic read/write/clear for start.json and send.json', (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'magia-battle-save-'));
  t.after(() => fs.rmSync(tmpDir, { recursive: true, force: true }));

  const nativeDir = path.join(tmpDir, 'native');
  const store = new BattleSaveFileStore(nativeDir);

  assert.equal(store.readStartSave(), null);
  assert.equal(store.readSendSave(), null);

  const startPayload = {
    version: 1,
    questId: 'offline-quest-1',
    resultUrl: '/magica/index.html#/QuestResult',
    retireUrl: '/magica/index.html#/MainQuest',
    snapshot: { schemaVersion: 1, totalTurn: 2 },
  };
  assert.equal(store.writeStartSave(startPayload), true);
  assert.deepEqual(store.readStartSave(), startPayload);

  const sendPayload = {
    version: 1,
    questId: 'offline-quest-1',
    payload: { userQuestBattleResultId: 'offline-quest-1', result: 'SUCCESSFUL' },
  };
  assert.equal(store.writeSendSave(sendPayload), true);
  assert.deepEqual(store.readSendSave(), sendPayload);

  // Verify no leftover .tmp files in nativeDir
  const files = fs.readdirSync(nativeDir).sort();
  assert.deepEqual(files, ['send.json', 'start.json']);

  assert.equal(store.clearStartSave(), true);
  assert.equal(store.readStartSave(), null);
  assert.equal(store.clearSendSave(), true);
  assert.equal(store.readSendSave(), null);
  assert.deepEqual(fs.readdirSync(nativeDir), []);
});

test('/_battle/armature-core.bundle.js, /_battle/api/mini-armature & mini-texture, and battleStageMode persistence', (t) => {
  const resolver = createAssetResolver({ runtimeAssetsDir: RUNTIME_ASSETS });
  t.after(() => resolver.close());

  const api = createBattleApiHandler({ rendererDir: RENDERER_DIR, resolver });

  // 1. Served armature-core.bundle.js executes cleanly in browser VM
  const bundleRes = api.handle('/_battle/armature-core.bundle.js', new URLSearchParams());
  assert.ok(bundleRes && bundleRes.status === 200);
  const sandbox = {};
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.runInNewContext(bundleRes.body.toString('utf8'), sandbox, { filename: 'armature-core.bundle.js' });
  assert.ok(sandbox.MagiaArmatureCore && typeof sandbox.MagiaArmatureCore.ArmatureInstance === 'function');
  assert.equal(typeof sandbox.MagiaArmatureCore.FrameEventInterpreter, 'function');
  assert.equal(typeof sandbox.MagiaArmatureCore.BattleClock, 'function');

  // 2. Real player mini_100100_r
  const pRes = api.handle('/_battle/api/mini-armature', new URLSearchParams('miniId=100100&side=r'));
  assert.ok(pRes && pRes.status === 200);
  const pJson = JSON.parse(pRes.body.toString('utf8'));
  assert.equal(pJson.ok, true);
  assert.equal(pJson.mirrorX, false);
  assert.equal(pJson.resolvedStem, 'mini_100100_r');
  assert.ok(pJson.exportJson && Array.isArray(pJson.exportJson.armature_data));
  assert.ok(Array.isArray(pJson.atlases) && pJson.atlases.length >= 1);
  assert.ok(pJson.vfxj && Array.isArray(pJson.vfxj.entries) && pJson.vfxj.entries.length >= 1);

  // 3. Real enemy mini_600000_l
  const eRes = api.handle('/_battle/api/mini-armature', new URLSearchParams('miniId=600000&side=l'));
  assert.ok(eRes && eRes.status === 200);
  const eJson = JSON.parse(eRes.body.toString('utf8'));
  assert.equal(eJson.ok, true);
  assert.equal(eJson.mirrorX, false);
  assert.equal(eJson.resolvedStem, 'mini_600000_l');

  // 4. Missing _l automatically falls back to _r with mirrorX: true
  const mirrorRes = api.handle('/_battle/api/mini-armature', new URLSearchParams('miniId=100100&side=l'));
  assert.ok(mirrorRes && mirrorRes.status === 200);
  const mirrorJson = JSON.parse(mirrorRes.body.toString('utf8'));
  assert.equal(mirrorJson.ok, true);
  assert.equal(mirrorJson.mirrorX, true);
  assert.equal(mirrorJson.resolvedStem, 'mini_100100_r');

  // 5. Missing mini armature returns HTTP 200 { ok: false } (zero 404 console noise)
  const missRes = api.handle('/_battle/api/mini-armature', new URLSearchParams('miniId=999999&side=l'));
  assert.ok(missRes && missRes.status === 200);
  const missJson = JSON.parse(missRes.body.toString('utf8'));
  assert.equal(missJson.ok, false);

  // 6. Whitelisted /_battle/api/mini-texture returns PNG + immutable cache; blocks non-whitelisted paths
  const texPath = pJson.atlases[0].texturePath;
  const texRes = api.handle('/_battle/api/mini-texture', new URLSearchParams(`path=${encodeURIComponent(texPath)}`));
  assert.ok(texRes && texRes.status === 200);
  assert.equal(texRes.body.readUInt32BE(0), 0x89504e47);
  assert.ok(String(texRes.cacheControl).includes('immutable'));

  const blockedTex = api.handle(
    '/_battle/api/mini-texture',
    new URLSearchParams('path=resource/image_native/bg/web/web_0015.png')
  );
  assert.equal(blockedTex.status, 404);

  // 7. BattleStageSettingsStore persists battleStageMode ('sd' | 'card')
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'magia-battle-stage-cfg-'));
  t.after(() => fs.rmSync(tmpDir, { recursive: true, force: true }));
  const settingsFile = path.join(tmpDir, 'desktop-settings.json');
  const cfgStore = new BattleStageSettingsStore(settingsFile);
  assert.equal(cfgStore.read().battleStageMode, 'sd');
  assert.equal(cfgStore.update({ battleStageMode: 'card' }).battleStageMode, 'card');
  assert.equal(cfgStore.read().battleStageMode, 'card');
  assert.equal(cfgStore.update({ battleStageMode: 'sd' }).battleStageMode, 'sd');
  assert.equal(cfgStore.read().battleStageMode, 'sd');
});
