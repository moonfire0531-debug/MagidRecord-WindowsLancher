/* SPDX-License-Identifier: GPL-3.0-only */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const REPO_ROOT = path.resolve(__dirname, '..', '..', '..');
const CATALOG_PATH = path.join(
  REPO_ROOT,
  'runtime-assets',
  'apk-extracted',
  'assets',
  'magia',
  'offline',
  'catalog.json'
);

const distEntry = path.join(__dirname, '..', 'dist', 'index.js');
if (!fs.existsSync(distEntry)) {
  console.log('[offline-core.test] Skipping compiled TS wrapper tests (run build first).');
  process.exit(0);
}

const {
  OfflineRuntimeManager,
  buildContentClock,
  createFileStoreBridge,
  loadCompactCatalog,
} = require(distEntry);

test('buildContentClock constructs valid historical and system clocks', () => {
  const hist = buildContentClock('historical', '2024-07-20');
  assert.equal(hist.version, 1);
  assert.equal(hist.mode, 'historical');
  assert.equal(hist.anchor, Date.parse('2024-07-20T12:00:00+09:00'));

  const sys = buildContentClock('system', '2024-07-20');
  assert.equal(sys.mode, 'system');
  assert.equal(sys.anchor, 0);

  assert.throws(() => buildContentClock('historical', 'not-a-date'), /Invalid historical date/);
});

test('createFileStoreBridge persists keys atomically across reloads', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'magia-bridge-'));
  try {
    const b1 = createFileStoreBridge(tmpDir);
    assert.equal(b1.get('missing'), null);
    assert.equal(b1.set('off3_test_head', '{"rev":1}'), true);
    assert.equal(b1.set('off3_test_a_0', 'chunk0'), true);
    assert.deepEqual(JSON.parse(b1.list()), ['off3_test_a_0', 'off3_test_head']);

    const b2 = createFileStoreBridge(tmpDir);
    assert.equal(b2.get('off3_test_head'), '{"rev":1}');
    assert.equal(b2.get('off3_test_a_0'), 'chunk0');
    assert.equal(b2.remove('off3_test_a_0'), true);
    assert.equal(b2.get('off3_test_a_0'), null);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('OfflineRuntimeManager boots real 1.7.7 MCATBIN1 catalog, dispatches MyPage, and advances historical day', async (t) => {
  if (!fs.existsSync(CATALOG_PATH)) {
    t.skip('runtime-assets catalog.json not imported yet');
    return;
  }
  const tmpSaveRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'magia-runtime-'));
  try {
    const catalog = loadCompactCatalog(CATALOG_PATH);
    assert.ok(catalog.decodeMs >= 0);
    assert.ok(catalog.data && typeof catalog.data === 'object');

    const mgr = new OfflineRuntimeManager({
      catalog,
      saveRoot: tmpSaveRoot,
      initialProfile: 'full',
      initialClockMode: 'historical',
      initialDate: '2024-07-20',
    });

    const status = mgr.getStatus();
    assert.equal(status.profileId, 'full');
    assert.equal(status.clockMode, 'historical');
    assert.equal(status.date, '2024-07-20');

    const myPage = mgr.dispatchSync('GET', '/magica/api/page/MyPage?value=user,gameUser,userStatusList');
    assert.equal(myPage.status, 200);
    assert.ok(myPage.body && myPage.body.gameUser, 'MyPage should return gameUser');
    assert.ok(myPage.body.offlineHistoricalDay, 'MyPage should expose offlineHistoricalDay');
    assert.equal(myPage.body.offlineHistoricalDay.date, '2024/07/20');

    const token = myPage.body.offlineHistoricalDay.token;
    assert.ok(token, 'offlineHistoricalDay should include advance token');

    const adv = await mgr.dispatchAsync('POST', '/magica/api/offline/historical-day/advance', {
      expected: token,
    });
    assert.equal(adv.status, 200);
    assert.equal(adv.body.date, '2024/07/21');
    assert.equal(mgr.getStatus().date, '2024-07-21');

    // Verify shards persisted on disk
    const fullFiles = fs.readdirSync(path.join(tmpSaveRoot, 'full'));
    assert.ok(fullFiles.some((f) => f.includes('off3_full_head')));
  } finally {
    fs.rmSync(tmpSaveRoot, { recursive: true, force: true });
  }
});
