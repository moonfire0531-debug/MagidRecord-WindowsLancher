/* SPDX-License-Identifier: GPL-3.0-only */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { createAssetResolver } = require('@magia/web-middleware');
const { createStorySpriteAtlas } = require('../dist/main/story-sprite-atlas.js');
const { createStoryApiHandler } = require('../dist/main/story-api.js');

const REPO_ROOT = path.resolve(__dirname, '..', '..', '..');
const RUNTIME_ASSETS = path.join(REPO_ROOT, 'runtime-assets');
const RENDERER_DIR = path.resolve(__dirname, '..', 'dist', 'renderer');

test('shared story-sprite-atlas and /_story/api/* handler work against real 1.8.2 VFS', (t) => {
  const resolver = createAssetResolver({ runtimeAssetsDir: RUNTIME_ASSETS });
  t.after(() => resolver.close());

  const spriteAtlas = createStorySpriteAtlas(resolver);
  const api = createStoryApiHandler({
    rendererDir: RENDERER_DIR,
    resolver,
    spriteAtlas,
  });

  // 1. Browser IIFE bundle
  const bundleRes = api.handle('/_story/story-engine.bundle.js', new URLSearchParams());
  assert.ok(bundleRes);
  assert.equal(bundleRes.status, 200);
  assert.ok(bundleRes.body.toString('utf8').includes('MagiaStoryEngine'));

  // 2. /_story/api/script (adv, oneshot 4-level fallback, general 3-level fallback)
  const advRes = api.handle('/_story/api/script', new URLSearchParams('type=adv&storyId=101101-1'));
  assert.equal(advRes.status, 200);
  const advJson = JSON.parse(advRes.body.toString('utf8'));
  assert.equal(advJson.ok, true);
  assert.equal(advJson.path, 'resource/scenario/json/adv/scenario_1/101101-1.json');
  assert.ok(Array.isArray(advJson.doc.story.group_1));

  const osRes = api.handle(
    '/_story/api/script',
    new URLSearchParams('type=oneshot&storyId=metamorphose&live2dId=100100')
  );
  assert.equal(osRes.status, 200);
  const osJson = JSON.parse(osRes.body.toString('utf8'));
  assert.equal(osJson.ok, true);
  assert.equal(osJson.path, 'resource/scenario/json/oneShot/metamorphose.json');

  const genRes = api.handle('/_story/api/script', new URLSearchParams('type=general&live2dId=100100'));
  assert.equal(genRes.status, 200);
  const genJson = JSON.parse(genRes.body.toString('utf8'));
  assert.equal(genJson.ok, true);

  // 3. /_story/api/sprite/* (cropped frame, flipped log alias, direct package/story file)
  const bubbleRes = api.handle('/_story/api/sprite/story_ui_fukidashi_01_l.png', new URLSearchParams());
  assert.equal(bubbleRes.status, 200);
  assert.equal(bubbleRes.body.readUInt32BE(0), 0x89504e47);

  const logRightRes = api.handle('/_story/api/sprite/adv_log_r.png', new URLSearchParams());
  assert.equal(logRightRes.status, 200);
  assert.equal(logRightRes.body.readUInt32BE(0), 0x89504e47);

  const sepiaRes = api.handle('/_story/api/sprite/sepiaFrame.png', new URLSearchParams());
  assert.equal(sepiaRes.status, 200);

  // 3b. Verify B3 first-frame plist fix + multi-atlas official UI frames
  for (const frame of [
    'adv_black.jpg',
    'story_ui_pause_b_on.png',
    'story_ui_fukidashi_01_l02.png',
    'story_ui_fukidashi_01_r02.png',
    'popup_bg01.png',
    'popup_bg03.png',
    'common_adv_form.png',
    'common_btn02_01.png',
    'common_btn02_02.png',
    'adv_point.png',
    'adv_shadow.png',
  ]) {
    const res = api.handle(`/_story/api/sprite/${frame}`, new URLSearchParams());
    assert.ok(res && res.status === 200, `Expected official sprite frame to resolve: ${frame}`);
    assert.equal(res.body.readUInt32BE(0), 0x89504e47, `Expected PNG signature for ${frame}`);
  }
  assert.ok(!spriteAtlas.listFrameNames().includes('frames'), 'plist parser must not register "frames" as a sprite key');

  // 4. /_story/api/expansion-json
  const expRes = api.handle(
    '/_story/api/expansion-json',
    new URLSearchParams('path=resource/image_native/effect/story/ef_adv_05.ExportJson')
  );
  assert.equal(expRes.status, 200);
  const expJson = JSON.parse(expRes.body.toString('utf8'));
  assert.equal(expJson.ok, true);
  assert.equal(typeof expJson.displayVersion, 'number');

  // 5. /_story/api/resolve-asset (live2d_v4 priority, bg, enemy, chapter, movie)
  const l2dRes = api.handle('/_story/api/resolve-asset', new URLSearchParams('kind=live2d&id=100100'));
  const l2dJson = JSON.parse(l2dRes.body.toString('utf8'));
  assert.equal(l2dJson.ok, true);
  assert.equal(l2dJson.modelPath, 'resource/image_native/live2d_v4/100100/model.model3.json');

  const bgRes = api.handle('/_story/api/resolve-asset', new URLSearchParams('kind=bg&name=black'));
  const bgJson = JSON.parse(bgRes.body.toString('utf8'));
  assert.equal(bgJson.ok, true);
  assert.equal(bgJson.url, '/_story/api/sprite/adv_black.jpg');

  const enemyRes = api.handle('/_story/api/resolve-asset', new URLSearchParams('kind=enemy&id=7103&cutInId=0'));
  const enemyJson = JSON.parse(enemyRes.body.toString('utf8'));
  assert.equal(enemyJson.path, 'resource/image_native/chara/chara_7103_00_b.png');
});
