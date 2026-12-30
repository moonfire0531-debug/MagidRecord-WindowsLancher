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

  const bustRes = api.handle('/_battle/api/unit-art', new URLSearchParams('cardId=10015&kind=bust'));
  assert.deepEqual([bustRes.body.readUInt32BE(16), bustRes.body.readUInt32BE(20)], [160, 220]);

  const portrait = api.handle('/_battle/api/unit-art', new URLSearchParams('cardId=10012&kind=portrait'));
  assert.deepEqual([portrait.body.readUInt32BE(16), portrait.body.readUInt32BE(20)], [512, 512]);
  const doppel = api.handle('/_battle/api/unit-art', new URLSearchParams('miniCharId=100300&kind=doppel'));
  assert.deepEqual([doppel.body.readUInt32BE(16), doppel.body.readUInt32BE(20)], [154, 154]);

  // The same support uses a card disc, a different evolution for the skill
  // strip and detail, and its own SD portrait if the chosen disc is absent.
  const artKeys = {
    'disc:15025': 'card/image/card_15025_d',
    'bust:15024': 'card/image/card_15024_s',
    portrait: 'card/image/card_15025_m',
    'portrait:15024': 'card/image/card_15024_m',
    'disc:999999': 'mini/image/mini_150200_d',
    disc: 'mini/image/mini_150200_d',
  };
  const names = Object.keys(artKeys).map((kind) => '15025:1502:150200:' + kind);
  const { units } = JSON.parse(api.handle('/_battle/api/resolve-assets',
    new URLSearchParams({ units: names.join(',') })).body.toString('utf8'));
  for (const [index, path] of Object.values(artKeys).entries()) {
    const url = new URL(units[names[index]], 'http://localhost/');
    const image = api.handle(url.pathname, url.searchParams);
    assert.ok(image.body.equals(resolver.readNativeResource('resource/image_native/' + path + '.png').body), path);
  }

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
  assert.equal(pJson.idleLight, null, 'plain outfit has no idle spark events');
  const dressed = JSON.parse(api.handle('/_battle/api/mini-armature',
    new URLSearchParams('miniId=100101&side=r')).body);
  assert.equal(Buffer.from(dressed.idleLight.masks['128x32'], 'base64').length, 128 * 32);
  assert.equal(Buffer.from(dressed.idleLight.masks['64x64'], 'base64').length, 64 * 64);

  const stances = JSON.parse(api.handle('/_battle/api/stance-textures', new URLSearchParams()).body);
  for (const key of ['connect', 'magia', 'doppel']) {
    assert.equal(Buffer.from(stances[key].masks['128x128'], 'base64').length, 128 * 128);
    assert.equal(Buffer.from(stances[key].ramps[0], 'base64').length, 128 * 4);
  }
  assert.notEqual(stances.connect.ramps[1], stances.magia.ramps[1]);
  assert.notEqual(stances.magia.ramps[1], stances.doppel.ramps[1]);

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
  const terminated = api.handle('/_battle/api/mini-armature', new URLSearchParams('miniId=300800&side=l'));
  const patched = JSON.parse(terminated.body);
  assert.equal(patched.ok, true, 'NUL-terminated Mirrors opponent must have an animated avatar');
  assert.ok(patched.atlases.length > 0);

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

  // 7. BattleStageSettingsStore persists battleStageMode ('sd' | 'card') & skipMagiaInAuto
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'magia-battle-stage-cfg-'));
  t.after(() => fs.rmSync(tmpDir, { recursive: true, force: true }));
  const settingsFile = path.join(tmpDir, 'desktop-settings.json');
  const cfgStore = new BattleStageSettingsStore(settingsFile);
  assert.equal(cfgStore.read().battleStageMode, 'sd');
  assert.equal(cfgStore.read().skipMagiaInAuto, false);
  assert.equal(cfgStore.read().battleSpeed, 1);
  assert.equal(cfgStore.update({ battleSpeed: 0 }).battleSpeed, 1);
  assert.equal(cfgStore.update({ battleSpeed: 3 }).battleSpeed, 3);
  assert.equal(cfgStore.update({ battleStageMode: 'card', skipMagiaInAuto: true }).battleStageMode, 'card');
  assert.equal(cfgStore.read().battleStageMode, 'card');
  assert.equal(cfgStore.read().skipMagiaInAuto, true);
  assert.equal(cfgStore.read().battleSpeed, 3);
  assert.equal(cfgStore.update({ battleStageMode: 'sd', skipMagiaInAuto: false }).skipMagiaInAuto, false);
  assert.equal(cfgStore.read().battleStageMode, 'sd');
  assert.equal(cfgStore.read().skipMagiaInAuto, false);
});

test('stance loader tolerates missing and truncated optional texture bundles', () => {
  const { readBattleLoopTextures } = require('../dist/main/battle-loop-textures.js');
  assert.equal(readBattleLoopTextures(), null);
  assert.equal(readBattleLoopTextures(Buffer.alloc(11)), null);
  const invalid = Buffer.alloc(48);
  invalid.write('CxeT');
  invalid.writeUInt32LE(4, 4);
  invalid.write('xeT', 12);
  invalid.writeUInt32LE(0xffffffff, 16);
  assert.equal(readBattleLoopTextures(invalid), null);
  invalid.writeUInt32LE(28, 16);
  invalid.write('ABGR', 20);
  invalid.writeUInt32LE(1000, 24);
  assert.equal(readBattleLoopTextures(invalid), null);
});

test('M5.2 /_battle/api/skill-armature, /_battle/api/skill-movie & /_battle/api/scene-armature', async (t) => {
  const { MediaDecoderService } = require('@magia/media-runtime');
  const resolver = createAssetResolver({ runtimeAssetsDir: RUNTIME_ASSETS });
  t.after(() => resolver.close());

  const tmpCacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'magia-m5b-media-cache-'));
  t.after(() => fs.rmSync(tmpCacheDir, { recursive: true, force: true }));
  const mediaDecoder = new MediaDecoderService({
    resolver,
    cacheDir: tmpCacheDir,
    vgmstreamPath: path.join(REPO_ROOT, 'tools', 'bin', 'vgmstream', 'vgmstream-cli.exe'),
  });

  const api = createBattleApiHandler({ rendererDir: RENDERER_DIR, resolver, mediaDecoder });

  // 1. skill-armature: normal 100100 m & d
  const m1001 = JSON.parse(
    api.handle('/_battle/api/skill-armature', new URLSearchParams('miniId=100100&kind=m&side=r')).body.toString('utf8')
  );
  assert.equal(m1001.ok, true);
  assert.equal(m1001.resolvedStem, 'mini_100100_m_r');
  assert.equal(m1001.mirrorX, false);
  assert.ok(Array.isArray(m1001.atlases) && m1001.atlases.length >= 1);

  const d1001 = JSON.parse(
    api.handle('/_battle/api/skill-armature', new URLSearchParams('miniId=100100&kind=d&side=r')).body.toString('utf8')
  );
  assert.equal(d1001.ok, true);
  assert.equal(d1001.resolvedStem, 'mini_100100_d_r');

  // 2. skill-armature: .gz 130200 m
  const m1302 = JSON.parse(
    api.handle('/_battle/api/skill-armature', new URLSearchParams('miniId=130200&kind=m&side=r')).body.toString('utf8')
  );
  assert.equal(m1302.ok, true);
  assert.ok(String(m1302.sourcePath).endsWith('.ExportJson.gz'));

  // 3. skill-armature: skip=1 (mini_skip_m_r & enemy mirror mini_skip_d_l -> mini_skip_d_r)
  const skipM = JSON.parse(
    api.handle('/_battle/api/skill-armature', new URLSearchParams('miniId=100100&kind=m&side=r&skip=1')).body.toString('utf8')
  );
  assert.equal(skipM.ok, true);
  assert.equal(skipM.skip, true);
  assert.equal(skipM.resolvedStem, 'mini_skip_m_r');

  const skipDL = JSON.parse(
    api.handle('/_battle/api/skill-armature', new URLSearchParams('miniId=100100&kind=d&side=l&skip=1')).body.toString('utf8')
  );
  assert.equal(skipDL.ok, true);
  assert.ok(skipDL.resolvedStem === 'mini_skip_d_l' || skipDL.resolvedStem === 'mini_skip_d_r');

  // 4. skill-armature: enemy _l -> _r mirrorX: true & missing returns HTTP 200 { ok: false }
  const m1001L = JSON.parse(
    api.handle('/_battle/api/skill-armature', new URLSearchParams('miniId=100100&kind=m&side=l')).body.toString('utf8')
  );
  assert.equal(m1001L.ok, true);
  assert.equal(m1001L.mirrorX, true);
  assert.equal(m1001L.resolvedStem, 'mini_100100_m_r');

  const missSkill = api.handle('/_battle/api/skill-armature', new URLSearchParams('miniId=999999&kind=m&side=r'));
  assert.equal(missSkill.status, 200);
  assert.equal(JSON.parse(missSkill.body.toString('utf8')).ok, false);

  // 5. skill-movie: real 130200 m .usm decoded to WebM + missing 100100 m returns HTTP 200 { ok: false }
  const movie1302Res = await api.handleAsync('/_battle/api/skill-movie', new URLSearchParams('miniId=130200&kind=m&side=r'));
  assert.equal(movie1302Res.status, 200);
  const movie1302 = JSON.parse(movie1302Res.body.toString('utf8'));
  assert.equal(movie1302.ok, true);
  assert.equal(movie1302.mirrorX, false);
  assert.ok(Array.isArray(movie1302.parts) && movie1302.parts.length >= 1);
  assert.ok(movie1302.parts[0].url.startsWith('/_media/file/'));

  const movieMissRes = await api.handleAsync('/_battle/api/skill-movie', new URLSearchParams('miniId=100100&kind=m&side=r'));
  assert.equal(movieMissRes.status, 200);
  assert.equal(JSON.parse(movieMissRes.body.toString('utf8')).ok, false);

  // 6. scene-armature: web_ef_reality_up, web_ef_memoria, Gacha.ExportJson.gz, and whitelist guard
  const evoScene = JSON.parse(
    api.handle('/_battle/api/scene-armature', new URLSearchParams('path=package/evolution/web_ef_reality_up.ExportJson')).body.toString('utf8')
  );
  assert.equal(evoScene.ok, true);
  assert.ok(evoScene.atlases.length >= 1);
  assert.ok(Object.keys(evoScene.particles).length >= 1);

  const memScene = JSON.parse(
    api.handle('/_battle/api/scene-armature', new URLSearchParams('path=package/memoria/web_ef_memoria.ExportJson')).body.toString('utf8')
  );
  assert.equal(memScene.ok, true);
  assert.ok(memScene.atlases.length >= 1);
  assert.ok(Object.keys(memScene.particles).length >= 1);

  const gachaScene = JSON.parse(
    api.handle('/_battle/api/scene-armature', new URLSearchParams('path=resource/image_native/scene/gacha_v2/Gacha.ExportJson.gz')).body.toString('utf8')
  );
  assert.equal(gachaScene.ok, true);
  assert.ok(gachaScene.atlases.length >= 1);

  // Match the packaged command sheet, its fallback, and the shared disc indicators.
  const { parseExportJsonArmature } = require('@magia/stage-live2d');
  const hudScenes = [
    ['resource/image_native/scene/quest', 'ef_battle00', ['command_blast1']],
    ['package/quest', 'connect_arrow', ['action']],
    ['package/quest', 'z_mark', ['z_mark_up', 'z_mark_down']],
    ['package/quest', 'ef_battle00', [
      'command_blast1', 'connect_cutin',
      'command_accele1', 'command_blast2', 'command_charge3', 'command_magia', 'command_doppel',
      'turn_start', 'cut_wave', 'final_wave',
    ]],
    ['resource/image_native/scene/quest', 'qb_ef_sp_combo', [
      'chara_combo', 'sp_accele_combo', 'sp_blast_combo', 'sp_charge_combo',
    ]],
    ['resource/image_native/scene/quest', 'ef_skill_01', ['action']],
    ['package/quest', 'treasure_box', ['treasure_00', 'treasure_01', 'treasure_02']],
    ['package/quest', 'battle_clear_char', ['action']],
    ['package/quest', 'game_over', ['game_over', 'arena_lose']],
    ['package/quest', 'battle_start_clear', [
      'battle_start', 'battle_clear_in', 'battle_clear_stay', 'battle_a_win_in', 'battle_a_win_stay',
    ]],
    ['package/quest', 'ef_qb_mpup', ['ef_qb_mpup01']],
  ];
  for (const [base, key, clips] of hudScenes) {
    const dir = key === 'z_mark' ? base : `${base}/${key}`;
    const query = new URLSearchParams({ path: `${dir}/${key}.ExportJson` });
    const data = JSON.parse(api.handle('/_battle/api/scene-armature', query).body.toString('utf8'));
    assert.equal(data.ok, true, key);
    const frames = Object.fromEntries(data.atlases.map((atlas) => [atlas.plist, atlas.frames]));
    assert.ok(data.atlases.length > 0, key);
    const armature = parseExportJsonArmature(data.exportJson, frames);
    for (const clip of clips) assert.ok(armature.movements.get(clip)?.durationFrames > 0, clip);
  }

  const blockedScene = api.handle(
    '/_battle/api/scene-armature',
    new URLSearchParams('path=resource/image_native/bg/web/web_0015.ExportJson')
  );
  assert.equal(blockedScene.status, 200);
  assert.equal(JSON.parse(blockedScene.body.toString('utf8')).ok, false);

  // 7. Native battle CN i18n dictionary (`engine_i18n.tsv`) via `/_battle/api/i18n`
  const i18nRes = api.handle('/_battle/api/i18n', new URLSearchParams());
  assert.equal(i18nRes.status, 200);
  const i18nJson = JSON.parse(i18nRes.body.toString('utf8'));
  assert.equal(i18nJson.ok, true);
  assert.ok(i18nJson.exactCount > 10000, `Expected >10000 engine_i18n entries, got ${i18nJson.exactCount}`);
  assert.equal(i18nJson.exact['一人も倒れずにクリア'], '无人退场下通关');
  assert.equal(i18nJson.exact['コンティニュー無しでクリア'], '不使用续关下通关');
  assert.equal(i18nJson.exact['環 いろは'], '环彩羽');
  assert.equal(i18nJson.exact['参拝する少女たち'], '进行参拜的少女们');

  // 8. 3-layer parallax quest background (`_f`, `_n`, `_g`) & official UI sprites (`popup_bg03`, `magicsqbase`)
  const resolvedBg = JSON.parse(
    api.handle('/_battle/api/resolve-assets', new URLSearchParams('bg=11024')).body.toString('utf8')
  );
  assert.equal(resolvedBg.ok, true);
  assert.ok(resolvedBg.bgLayers && resolvedBg.bgLayers.far && resolvedBg.bgLayers.near && resolvedBg.bgLayers.ground);
  const field = (id) => JSON.parse(api.handle('/_battle/api/resolve-assets',
    new URLSearchParams('bg=' + id)).body.toString('utf8')).bgLayers;
  const effect = field(18024).effect;
  assert.equal(effect, 'resource/image_native/bg/quest/bg_quest_18024_effect.ExportJson');
  const scene = JSON.parse(api.handle('/_battle/api/scene-armature',
    new URLSearchParams({ path: effect })).body.toString('utf8'));
  assert.equal(scene.ok, true);
  assert.ok(scene.exportJson.animation_data[0].mov_data.some((m) => m.name === 'all_n_f'));
  const backgroundTexture = new URL(scene.atlases[0].textureUrl, 'http://localhost/');
  assert.equal(api.handle(backgroundTexture.pathname, backgroundTexture.searchParams).status, 200);
  assert.equal(field(47103).effect, null);
  for (const suffix of ['f', 'n', 'g']) {
    const layerRes = api.handle('/_battle/api/bg', new URLSearchParams(`name=11024&layer=${suffix}&strict=1`));
    assert.equal(layerRes.status, 200, `bg_quest_11024 layer=${suffix} must return 200`);
    assert.equal(layerRes.mime, 'image/png');
    assert.ok(layerRes.body.length > 200);
  }
  for (const frame of ['popup_bg03.png', 'common_btn02_01.png', 'magicsqbase.png', 'hd_treasure_box2.png']) {
    const spRes = api.handle('/_battle/api/ui-sprite', new URLSearchParams(`frame=${frame}`));
    assert.equal(spRes.status, 200, `Official quest/window sprite ${frame} must resolve`);
    assert.equal(spRes.mime, 'image/png');
    assert.ok(spRes.body.length > 100);
  }
});

test('Phase 0 Android battle UI atlases, rotated-frame un-rotation, skill-icon, ui-atlas, tips-bg & auto settings', (t) => {
  const resolver = createAssetResolver({ runtimeAssetsDir: RUNTIME_ASSETS });
  t.after(() => resolver.close());
  const api = createBattleApiHandler({ rendererDir: RENDERER_DIR, resolver });

  // 1. All newly registered interactive battle sprites resolve with PNG header
  const framesToCheck = [
    'qb_menu_01.png',
    'hd_battle.png',
    'hd_turn.png',
    'hd_treasure.png',
    'hd_menu_auto_off.png',
    'rapid_button_01.png',
    'magia_disable.png',
    'magia_b.png',
    'magia_b_back.png',
    'skill_b01.png',
    'skill_b02.png',
    'ui_disk_bt.png',
    'ui_command_11.png',
    'ui_command_13.png',
    'ui_command_14.png',
    'ui_command_tx_01.png',
    'ui_command_tx_03.png',
    'ui_command_tx_04.png',
    'connect_03.png',
    'ui_cm_yaji.png',
    'ui_arrow_cm.png',
    'magia_d_01.png',
    'doppel_d_01.png',
    'hd_treasure_box0.png',
    'hp_bg01.png',
    'hp_bar01.png',
    'hp_sp_mark.png',
    'hp_jem01.png',
    'boss_hp_bg.png',
    'ef_battle_mark00.png',
    'ef_battle_mark01.png',
    'ef_battle_mark04.png',
    'qb_menu_top_13.png',
    'qb_menu_top_14.png',
    'qb_auto_settings_img01.png',
    'qb_continue_02_01.png',
    'ui_connect_bg.png',
    'qus_chara_base.png',
    'qus_command_accele.png',
    'field_art_button.png',
    'da_nm05.png',
    'qb_charge_nm01.png',
    'lb_box01.png',
  ];
  for (const frame of framesToCheck) {
    const r = api.handle('/_battle/api/ui-sprite', new URLSearchParams(`frame=${frame}`));
    assert.ok(r && r.status === 200, `Expected UI sprite ${frame} to resolve`);
    assert.equal(r.body.readUInt32BE(0), 0x89504e47, `${frame} must be a valid PNG`);
  }

  for (const [name, width, height] of [
    ['tips_bg.png', 1024, 768],
    ['tips_window.png', 791, 356],
    ['qus_status_name_base.png', 300, 24],
    ['icon_status_l_1062.png', 62, 62],
    ['loading_icon.png', 542, 283],
    ['loading_char.png', 256, 256],
    ['ui_connect_bg.png', 364, 162],
  ]) {
    const hit = api.handle('/_battle/api/ui-sprite', new URLSearchParams({ frame: name }));
    assert.equal(hit.status, 200, name);
    assert.deepEqual([hit.body.readUInt32BE(16), hit.body.readUInt32BE(20)], [width, height], name);
  }

  // 2. Rotated plist frame (`qb_help_06.png`, declared 600x376 rotated=true) is un-rotated upright to 600x376
  const help06 = api.handle('/_battle/api/ui-sprite', new URLSearchParams('frame=qb_help_06.png'));
  assert.ok(help06 && help06.status === 200);
  assert.equal(help06.body.readUInt32BE(16), 600, 'qb_help_06.png upright width must be 600');
  assert.equal(help06.body.readUInt32BE(20), 376, 'qb_help_06.png upright height must be 376');

  // Every tab and page must fit its texture. The scene PNG is transposed
  // relative to the APK plist and would clip the bottom row of tabs.
  const helpSheet = api.handle('/_battle/api/ui-atlas', new URLSearchParams('key=qb_help&raw=1'));
  const helpMeta = api.handle('/_battle/api/ui-atlas', new URLSearchParams('key=qb_help'));
  const frames = JSON.parse(helpMeta.body).frames;
  assert.equal(Object.keys(frames).length, 15);
  for (const [name, rect] of Object.entries(frames)) {
    const { x, y, w, h, rotated } = rect;
    assert.ok(x + (rotated ? h : w) <= helpSheet.body.readUInt32BE(16), name);
    assert.ok(y + (rotated ? w : h) <= helpSheet.body.readUInt32BE(20), name);
    const sprite = api.handle('/_battle/api/ui-sprite', new URLSearchParams({ frame: name }));
    assert.equal(sprite.status, 200, name);
    assert.deepEqual([sprite.body.readUInt32BE(16), sprite.body.readUInt32BE(20)], [w, h], name);
  }

  // 3. /_battle/api/skill-icon resolves real icon + falls back to 0000 on missing
  const sk1012 = api.handle('/_battle/api/skill-icon', new URLSearchParams('id=1012'));
  assert.ok(sk1012 && sk1012.status === 200);
  assert.equal(sk1012.body.readUInt32BE(0), 0x89504e47);
  const skFallback = api.handle('/_battle/api/skill-icon', new URLSearchParams('id=999999'));
  assert.ok(skFallback && skFallback.status === 200);
  assert.equal(skFallback.body.readUInt32BE(0), 0x89504e47);

  // 4. /_battle/api/ui-atlas JSON + raw PNG
  const atlasJsonRes = api.handle('/_battle/api/ui-atlas', new URLSearchParams('key=quest_image0'));
  assert.equal(atlasJsonRes.status, 200);
  const atlasJson = JSON.parse(atlasJsonRes.body.toString('utf8'));
  assert.equal(atlasJson.ok, true);
  assert.ok(atlasJson.frames && atlasJson.frames['hp_bg01.png']);
  const atlasRawRes = api.handle('/_battle/api/ui-atlas', new URLSearchParams('key=quest_image0&raw=1'));
  assert.equal(atlasRawRes.status, 200);
  assert.equal(atlasRawRes.body.readUInt32BE(0), 0x89504e47);

  // 5. /_battle/api/tips-bg & unit-art kind=disc / kind=bust
  const tipsRes = api.handle('/_battle/api/tips-bg', new URLSearchParams());
  assert.ok(tipsRes && tipsRes.status === 200);
  assert.equal(tipsRes.body.readUInt32BE(0), 0x89504e47);
  const graphic = api.handle('/_battle/api/tips-bg', new URLSearchParams('id=21001'));
  assert.equal(graphic.status, 200);
  assert.deepEqual([graphic.body.readUInt32BE(16), graphic.body.readUInt32BE(20)], [724, 352]);

  const discArt = api.handle('/_battle/api/unit-art', new URLSearchParams('cardId=10011&miniCharId=100100&kind=disc'));
  assert.ok(discArt && discArt.status === 200);
  assert.equal(discArt.body.readUInt32BE(0), 0x89504e47);

  const bustArt = api.handle('/_battle/api/unit-art', new URLSearchParams('cardId=10011&kind=bust'));
  assert.ok(bustArt && bustArt.status === 200);
  assert.equal(bustArt.body.readUInt32BE(0), 0x89504e47);

  // 6. Auto settings persistence (autoUseMagia / autoUseSkill / autoUseConnect)
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'magia-auto-cfg-'));
  t.after(() => fs.rmSync(tmpDir, { recursive: true, force: true }));
  const store = new BattleStageSettingsStore(path.join(tmpDir, 'desktop-settings.json'));
  const def = store.read();
  assert.equal(def.autoUseMagia, true);
  assert.equal(def.autoUseSkill, true);
  assert.equal(def.autoUseConnect, true);
  const updated = store.update({ autoUseMagia: false, autoUseSkill: true, autoUseConnect: false, skipMagiaInAuto: true });
  assert.equal(updated.autoUseMagia, false);
  assert.equal(updated.autoUseConnect, false);
  assert.equal(updated.skipMagiaInAuto, true);
  assert.equal(store.read().autoUseMagia, false);
  store.update({ autoUseSkill: 'boss', autoUseMagia: 'boss' });
  store.update({ battleStageMode: 'card' });
  assert.deepEqual(store.read(), {
    battleStageMode: 'card',
    battleSpeed: 1,
    autoUseSkill: 'boss',
    autoUseMagia: 'boss',
    autoUseConnect: false,
    skipMagiaInAuto: true,
  });
});
