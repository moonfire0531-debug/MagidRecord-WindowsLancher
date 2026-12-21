/* SPDX-License-Identifier: GPL-3.0-only */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const vm = require('node:vm');
const { createAssetResolver } = require('@magia/web-middleware');
const {
  createEventMapApiHandler,
  sanitizeEventMapAssetPath,
} = require('../dist/main/event-map-api.js');

const REPO_ROOT = path.resolve(__dirname, '..', '..', '..');
const RUNTIME_ASSETS = path.join(REPO_ROOT, 'runtime-assets');
const RENDERER_DIR = path.resolve(__dirname, '..', 'dist', 'renderer');

test('event-map-engine.bundle.js exposes all core exports and runs in browser VM', (t) => {
  const resolver = createAssetResolver({ runtimeAssetsDir: RUNTIME_ASSETS });
  t.after(() => resolver.close());

  const api = createEventMapApiHandler({ rendererDir: RENDERER_DIR, resolver });
  const bundleRes = api.handle('/_stage/event-map-engine.bundle.js', new URLSearchParams());
  assert.ok(bundleRes);
  assert.equal(bundleRes.status, 200);
  const src = bundleRes.body.toString('utf8');
  assert.ok(src.includes('MagiaEventMapEngine'));

  const sandbox = {};
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.runInNewContext(src, sandbox, { filename: 'event-map-engine.bundle.js' });

  const em = sandbox.MagiaEventMapEngine;
  assert.ok(em && typeof em.EventMapEngine === 'function');
  assert.equal(em.EVENT_MAP_COMMAND_LIST.length, 40);
  assert.deepEqual([...em.SCENE_LAYER_IDS], [10, 12, 13, 14, 15, 16, 17, 36, 37]);
  assert.equal(em.normalizeMapStatus('已通关'), 'CLEAR');
  assert.equal(
    em.ANOTHER_QUEST_PART1_EXPORT_JSON,
    'resource/image_native/scene/anotherQuest/1nd/web_0021.ExportJson'
  );

  const engine = new em.EventMapEngine();
  const out = engine.dispatchCommand(381, {
    raidType: 'HUGE',
    mapWidth: 1,
    mapHeight: 1,
    pointList: [{ pointId: 1, x: 200, y: 200, status: '已通关', dayId: '1' }],
  });
  assert.equal(out.callbacks[0].kind, 'zero_arg');
  assert.equal(engine.getController(14).getState().points[0].status, 'CLEAR');
});

test('/_stage/api/event-map/{asset,resolve-assets} enforces whitelist and resolves real VFS assets', (t) => {
  const resolver = createAssetResolver({ runtimeAssetsDir: RUNTIME_ASSETS });
  t.after(() => resolver.close());

  const api = createEventMapApiHandler({ rendererDir: RENDERER_DIR, resolver });

  // Reject path traversal & disallowed prefixes
  assert.equal(sanitizeEventMapAssetPath('../secret.png'), null);
  assert.equal(sanitizeEventMapAssetPath('resource\\image_native\\bg\\web\\a.png'), null);
  assert.equal(sanitizeEventMapAssetPath('js/top/TopPage.js'), null);
  assert.equal(sanitizeEventMapAssetPath('resource/image_native/scene/evil.exe'), null);

  const badReq = api.handle(
    '/_stage/api/event-map/asset',
    new URLSearchParams('path=../etc/passwd')
  );
  assert.equal(badReq.status, 400);

  // Missing valid-prefix asset returns 404 JSON
  const missingReq = api.handle(
    '/_stage/api/event-map/asset',
    new URLSearchParams('path=resource/image_native/scene/event/does_not_exist_999999.png')
  );
  assert.equal(missingReq.status, 404);

  // Real asset from runtime-assets (memoria art)
  const memPath = 'resource/image_native/memoria/memoria_10001_c.png';
  const realHit = api.handle(
    '/_stage/api/event-map/asset',
    new URLSearchParams(`path=${memPath}`)
  );
  assert.ok(realHit);
  assert.equal(realHit.status, 200);
  assert.equal(realHit.mime, 'image/png');
  assert.equal(realHit.body.readUInt32BE(0), 0x89504e47);

  // Batch resolve-assets returns 200 with url for hits and null for misses (0 console 404s)
  const probe = api.handle(
    '/_stage/api/event-map/resolve-assets',
    new URLSearchParams(
      `paths=${memPath},resource/image_native/scene/event/does_not_exist_999999.png,../bad.png`
    )
  );
  assert.equal(probe.status, 200);
  const probeJson = JSON.parse(probe.body.toString('utf8'));
  assert.equal(probeJson.ok, true);
  assert.ok(typeof probeJson.assets[memPath] === 'string');
  assert.equal(
    probeJson.assets['resource/image_native/scene/event/does_not_exist_999999.png'],
    null
  );
  assert.equal(probeJson.assets['../bad.png'], null);
});
