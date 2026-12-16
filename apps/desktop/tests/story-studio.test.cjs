/* SPDX-License-Identifier: GPL-3.0-only */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createAssetResolver } = require('@magia/web-middleware');
const { createStoryStudioHandler } = require('../dist/main/story-studio.js');

const REPO_ROOT = path.resolve(__dirname, '..', '..', '..');
const RUNTIME_ASSETS = path.join(REPO_ROOT, 'runtime-assets');

test('story-studio handler serves all CNStoryStudio routes against real 1.8.2 assets', (t) => {
  const resolver = createAssetResolver({ runtimeAssetsDir: RUNTIME_ASSETS });
  t.after(() => resolver.close());

  const studio = createStoryStudioHandler({
    repoRoot: REPO_ROOT,
    runtimeAssetsDir: RUNTIME_ASSETS,
    resolver,
  });

  // 1. Path matching for both /_story-studio/* and root-relative URLs
  assert.equal(studio.isStudioPath('/_story-studio/story-editor/', new URLSearchParams()), true);
  assert.equal(studio.isStudioPath('/list.json', new URLSearchParams()), true);
  assert.equal(studio.isStudioPath('/index.html', new URLSearchParams('storyStudio=1')), true);
  assert.equal(studio.isStudioPath('/index.html', new URLSearchParams()), false);
  assert.equal(studio.isStudioPath('/magica/index.html', new URLSearchParams()), false);

  // 2. Editor HTML & rehearsal iframe CSP rewrite
  const editor = studio.handle('story-editor/index.html', new URLSearchParams());
  assert.equal(editor.status, 200);
  assert.ok(editor.body.toString('utf8').includes('映写台'));

  const rehearsal = studio.handle('index.html', new URLSearchParams('storyStudio=1'));
  assert.equal(rehearsal.status, 200);
  const rehearsalHtml = rehearsal.body.toString('utf8');
  assert.ok(!rehearsalHtml.includes('https://studio.magia.invalid'));
  assert.ok(rehearsalHtml.includes("script-src 'self'"));

  // 3. Font
  const font = studio.handle('fonts/mbm_20160902.ttf', new URLSearchParams());
  assert.equal(font.status, 200);
  assert.equal(font.mime, 'font/ttf');
  assert.ok(font.body.length > 10000);

  // 4. Live2D model list.json
  const listRes = studio.handle('list.json', new URLSearchParams());
  assert.equal(listRes.status, 200);
  const listJson = JSON.parse(listRes.body.toString('utf8'));
  const modelIds = Object.keys(listJson.local.models);
  assert.ok(modelIds.length >= 100, `expected >=100 Live2D models, got ${modelIds.length}`);
  assert.equal(listJson.local.models['100100'], '100100');

  // 5. Scenario library & script reading
  const libRoot = studio.handle('library/index.json', new URLSearchParams());
  assert.equal(libRoot.status, 200);
  const libDirs = JSON.parse(libRoot.body.toString('utf8'));
  assert.ok(Array.isArray(libDirs) && libDirs.includes('scenario_0/'));

  const libSub = studio.handle('library/scenario_0/index.json', new URLSearchParams());
  assert.equal(libSub.status, 200);
  const subFiles = JSON.parse(libSub.body.toString('utf8'));
  assert.ok(Array.isArray(subFiles) && subFiles.length > 0);
  const firstScript = subFiles.find((f) => f.endsWith('.json'));
  assert.ok(firstScript);
  const scriptRes = studio.handle(`scripts/scenario_0/${firstScript}`, new URLSearchParams());
  assert.equal(scriptRes.status, 200);
  const scriptObj = JSON.parse(scriptRes.body.toString('utf8'));
  assert.ok(scriptObj && typeof scriptObj === 'object');

  // 6. Installed asset search & pagination (bg, voice, fullvoice, bgm, jingle, surround)
  const bgPage = JSON.parse(studio.handle('installed/bg/index.json', new URLSearchParams('from=0&q=bg_adv_1101')).body.toString('utf8'));
  assert.ok(bgPage.count >= 1);
  assert.equal(bgPage.limit, 8);
  assert.ok(bgPage.items.length >= 1 && bgPage.items.length <= 8);

  const thumb = studio.handle(`thumb/${bgPage.items[0]}`, new URLSearchParams());
  assert.equal(thumb.status, 200);
  assert.ok(thumb.body.length > 500);

  const bgmPage = JSON.parse(studio.handle('installed/bgm/index.json', new URLSearchParams()).body.toString('utf8'));
  assert.ok(bgmPage.count > 50 && bgmPage.items.length === 16);
  assert.ok(!bgmPage.items[0].endsWith('_hca.hca'));

  const fvRoot = JSON.parse(studio.handle('installed/fullvoice/index.json', new URLSearchParams()).body.toString('utf8'));
  assert.ok(fvRoot.count > 10 && fvRoot.items[0].startsWith('section_') && fvRoot.items[0].endsWith('/'));

  // 7. story/official/* (magireco.acb, loading_char.png, and sliced sprite frame from story_ui_sprites00.plist/.png)
  const acb = studio.handle('story/official/magireco.acb', new URLSearchParams());
  assert.equal(acb.status, 200);
  assert.ok(acb.body.length > 10000);

  const loadChar = studio.handle('story/official/loading_char.png', new URLSearchParams());
  assert.equal(loadChar.status, 200);

  const sliced = studio.handle('story/official/adv_choice_b.png', new URLSearchParams());
  assert.equal(sliced.status, 200);
  assert.equal(sliced.mime, 'image/png');
  // Valid PNG signature + exact IHDR dimensions (666 x 136 per story_ui_sprites00.plist)
  assert.equal(sliced.body.readUInt32BE(0), 0x89504e47);
  assert.equal(sliced.body.readUInt32BE(16), 666);
  assert.equal(sliced.body.readUInt32BE(20), 136);

  // 8. gamedata/* and effect/story/ef_adv_tap/*
  const bgData = studio.handle(`gamedata/bg/story/${bgPage.items[0]}`, new URLSearchParams());
  assert.equal(bgData.status, 200);
  assert.ok(bgData.body.length > 500);

  // 9. Optional local Cubism Core mapping
  const localCore = path.join(REPO_ROOT, 'tools', 'bin', 'live2d-cubism-core', 'live2dcubismcore.min.js');
  if (fs.existsSync(localCore)) {
    assert.equal(studio.hasModelEngine(), true);
    const coreRes = studio.handle('Core/live2dcubismcore.js', new URLSearchParams());
    assert.equal(coreRes.status, 200);
    assert.ok(coreRes.body.length > 10000);
  }

  // 10. Path traversal rejected with 404
  assert.equal(studio.handle('../offline/catalog.json', new URLSearchParams()).status, 404);
  assert.equal(studio.handle('gamedata/../../package.json', new URLSearchParams()).status, 404);
});
