/* SPDX-License-Identifier: GPL-3.0-only */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { OfflineRuntimeManager } = require('../../offline-core/dist/index.js');
const { SlotLibrary } = require('../../slot-store/dist/index.js');
const { LauncherController } = require('../dist/index.js');

const REPO_ROOT = path.resolve(__dirname, '..', '..', '..');
const RUNTIME_ASSETS = path.join(REPO_ROOT, 'runtime-assets');
const CATALOG_PATH = path.join(RUNTIME_ASSETS, 'apk-extracted', 'assets', 'magia', 'offline', 'catalog.json');
const CALENDAR_PATH = path.join(RUNTIME_ASSETS, 'apk-extracted', 'assets', 'magia', 'offline', 'calendar.json');
const BUNDLED_PROGRESS = path.join(RUNTIME_ASSETS, 'supplements', 'data', 'bundled-progress.zip');
const EXTERNAL_PACKS = path.join(RUNTIME_ASSETS, 'external-packs');
const BINDING_PATH = path.join(RUNTIME_ASSETS, 'apk-extracted', 'assets', 'magia', 'current-resource-binding.json');

test('LauncherController integrates real 1.8.2 calendar, 4-axis activityOverride, storyStudio, slot ops, and launch', async (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'magia-launcher-test-'));
  t.after(() => fs.rmSync(tmpDir, { recursive: true, force: true }));

  const slotLibrary = new SlotLibrary({
    slotsRootDir: path.join(tmpDir, 'slots'),
    bundledProgressZipPath: BUNDLED_PROGRESS,
  });
  const runtimeManager = new OfflineRuntimeManager({
    catalogPath: CATALOG_PATH,
    deferStart: true,
  });

  let launchedReq = null;
  let storyStudioOpened = 0;
  const ctrl = new LauncherController({
    slotLibrary,
    runtimeManager,
    calendarPath: CALENDAR_PATH,
    externalPacksDir: EXTERNAL_PACKS,
    bindingPath: BINDING_PATH,
    expansionsDir: path.join(tmpDir, 'expansions'),
    callbacks: {
      onLaunchGame: (req) => {
        launchedReq = req;
      },
      onOpenStoryStudio: () => {
        storyStudioOpened += 1;
      },
    },
  });

  // 1. Ready loads 4-axis activityOverride v2 + full calendar library
  const readySnap = await ctrl.handleOverlayCommand(
    JSON.stringify({ version: 1, token: ctrl.token, command: 'ready' })
  );
  assert.equal(readySnap.packs.presentCount, 18);
  assert.equal(readySnap.overlayState.canEnter, true);
  assert.ok(Array.isArray(readySnap.overlayState.calendar.browser.library));
  assert.ok(readySnap.overlayState.calendar.browser.library.length > 500);
  const ao = readySnap.overlayState.activityOverride;
  assert.ok(ao && ao.version === 2);
  assert.ok(ao.ordinary && ao.mirror && ao.special && ao.shop);
  assert.ok(ao.shop.options.length > 50, `expected >50 shops in #filterShop directory, got ${ao.shop.options.length}`);

  // 2. Toggle support mode & calendarPreview & set activityOverride axis
  const supSnap = await ctrl.handleOverlayCommand(
    JSON.stringify({ version: 1, token: ctrl.token, command: 'setQuestSupport', action: 'own' })
  );
  assert.equal(supSnap.overlayState.ownQuestSupport, true);
  assert.equal(supSnap.overlayState.soloQuestSupport, false);

  const calSnap = await ctrl.handleOverlayCommand(
    JSON.stringify({
      version: 1,
      token: ctrl.token,
      command: 'calendarPreview',
      time: '2020/08/22 16:00:00',
      requestId: 1,
    })
  );
  assert.equal(calSnap.overlayState.calendar.input, '2020/08/22 16:00:00');

  const aoSetSnap = await ctrl.handleOverlayCommand(
    JSON.stringify({
      version: 1,
      token: ctrl.token,
      command: 'activityOverrideSet',
      preset: 'full',
      axis: 'ordinary',
      selectionId: 'none',
      expectedRevision: ao.revision,
    })
  );
  assert.equal(aoSetSnap.overlayState.activityOverride.ordinary.selectionId, 'none');

  // 3. Create custom slot -> ID matches vendor-overlay regex ^s[0-9a-f]{11}$
  const createdSnap = await ctrl.handleOverlayCommand(
    JSON.stringify({
      version: 1,
      token: ctrl.token,
      command: 'manageProfile',
      preset: 'full',
      action: 'createProgress',
      promptValue: '测试进度槽位',
    })
  );
  const newId = createdSnap.overlayState.selectedPreset;
  assert.match(newId, /^s[0-9a-f]{11}$/);

  // 4. Launch game
  await ctrl.handleOverlayCommand(
    JSON.stringify({
      version: 1,
      token: ctrl.token,
      command: 'enter',
      preset: newId,
      time: '2021/05/01 16:00:00',
    })
  );
  assert.ok(launchedReq);
  assert.equal(launchedReq.slotId, newId);
  assert.equal(launchedReq.template, 'progress');
  assert.equal(launchedReq.ownQuestSupport, true);

  // 5. Story Studio command invokes onOpenStoryStudio without touching active slot
  await ctrl.handleOverlayCommand(
    JSON.stringify({ version: 1, token: ctrl.token, command: 'storyStudio', preset: newId })
  );
  assert.equal(storyStudioOpened, 1);
});
