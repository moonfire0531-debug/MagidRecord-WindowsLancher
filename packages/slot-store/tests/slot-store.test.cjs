/* SPDX-License-Identifier: GPL-3.0-only */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  SlotLibrary,
  parseSlotArchiveZip,
  buildSlotArchiveZip,
  reminderLevel,
  isReminderDue,
  evaluateHistoryReminder,
  HISTORICAL_MIN_ANCHOR_MS,
} = require('../dist/index.js');
const { OfflineRuntimeManager } = require('../../offline-core/dist/index.js');

const REPO_ROOT = path.resolve(__dirname, '..', '..', '..');
const RUNTIME_ASSETS = path.join(REPO_ROOT, 'runtime-assets');
const BUNDLED_PROGRESS = path.join(RUNTIME_ASSETS, 'supplements', 'data', 'bundled-progress.zip');
const CATALOG_PATH = path.join(RUNTIME_ASSETS, 'apk-extracted', 'assets', 'magia', 'offline', 'catalog.json');

test('CNHistoryReminderPolicy exact thresholds and cooldowns', () => {
  assert.equal(reminderLevel(0), 0);
  assert.equal(reminderLevel(799), 0);
  assert.equal(reminderLevel(800), 1);
  assert.equal(reminderLevel(999), 1);
  assert.equal(reminderLevel(1000), 2);
  assert.equal(reminderLevel(1499), 2);
  assert.equal(reminderLevel(1500), 3);

  const DAY = 86400000;
  const now = 1_700_000_000_000;
  assert.equal(isReminderDue(799, 0, 0, now), false);
  assert.equal(isReminderDue(800, 0, 0, now), true);
  assert.equal(isReminderDue(850, 800, now - 6 * DAY, now), false);
  assert.equal(isReminderDue(850, 800, now - 7 * DAY, now), true);
  assert.equal(isReminderDue(1000, 850, now - 1 * DAY, now), true); // crossed stage 1 -> 2
  assert.equal(isReminderDue(1250, 1000, now - 1 * DAY, now), true); // +250 >= 200
  assert.equal(isReminderDue(1550, 1500, now - 12 * 3600 * 1000, now), false); // stage 3 cooldown 1 day
  assert.equal(isReminderDue(1550, 1500, now - 1 * DAY, now), true);

  const advice = evaluateHistoryReminder(1600, 1500, now - DAY, now);
  assert.equal(advice.level, 3);
  assert.equal(advice.due, true);
  assert.ok(advice.message && advice.message.includes('1600'));
});

test('bundled-progress.zip parses cleanly and seeds progress slot', (t) => {
  assert.ok(fs.existsSync(BUNDLED_PROGRESS), 'bundled-progress.zip should exist in runtime-assets');
  const rawZip = fs.readFileSync(BUNDLED_PROGRESS);
  const parsed = parseSlotArchiveZip(rawZip);
  assert.equal(parsed.manifest.schema, 'MagiaOfflineSlotArchive/v1');
  assert.equal(parsed.manifest.template, 'progress');
  assert.ok(parsed.revision >= 1);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'magia-slot-test-'));
  t.after(() => fs.rmSync(tmpDir, { recursive: true, force: true }));

  const lib = new SlotLibrary({
    slotsRootDir: tmpDir,
    bundledProgressZipPath: BUNDLED_PROGRESS,
  });

  const slots = lib.listSlots();
  assert.equal(slots.length, 3);
  const prog = slots.find((s) => s.id === 'progress');
  assert.ok(prog && prog.hasCommittedHead && prog.revision === parsed.revision);

  // Export seeded progress slot back out -> re-parse -> verify identical revision & valid narrow ZIP
  const exported = lib.exportSlotToZipBuffer('progress');
  const reparsed = parseSlotArchiveZip(exported.zipBytes);
  assert.equal(reparsed.manifest.template, 'progress');
  assert.equal(reparsed.revision, parsed.revision);
});

test('SlotLibrary lifecycle: writer lease, real OfflineRuntimeManager session, export/import/fork/reset/restore & tamper rejection', (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'magia-slot-life-'));
  t.after(() => fs.rmSync(tmpDir, { recursive: true, force: true }));

  const lib = new SlotLibrary({
    slotsRootDir: tmpDir,
    bundledProgressZipPath: BUNDLED_PROGRESS,
  });

  // 1. Boot real OfflineRuntimeManager against 'full' slot writer lease
  const lease = lib.acquireWriter('full');
  // While leased, cold operations MUST fail
  assert.throws(() => lib.exportSlotToZipBuffer('full'), /slot_writer_active/);
  assert.throws(() => lib.resetSlot('full'), /slot_writer_active/);

  const manager = new OfflineRuntimeManager({
    catalogPath: CATALOG_PATH,
    deferStart: true,
  });
  manager.startSessionWithBridge({
    slotId: 'full',
    profileId: 'full',
    storeBridge: lease.storeBridge,
    saveDir: lease.stateDir,
    clockMode: 'historical',
    dateStr: '2020-08-22',
  });
  const myPage = manager.dispatchSync('GET', '/magica/api/page/MyPage?value=');
  assert.equal(myPage.status, 200);
  manager.stopSession();
  lease.release();

  const fullSummary = lib.getSlot('full');
  assert.equal(fullSummary.hasCommittedHead, true);
  assert.ok(fullSummary.revision >= 1);

  // 2. Set historical preferences & export to MagiaOfflineSlotArchive/v1 ZIP
  const prefs = {
    calendar: {
      version: 1,
      mode: 'historical',
      anchor: HISTORICAL_MIN_ANCHOR_MS + 86400000,
      selectedAt: Date.now(),
    },
    draft: null,
  };
  lib.setPreferences('full', prefs);
  const { zipBytes } = lib.exportSlotToZipBuffer('full');
  const parsed = parseSlotArchiveZip(zipBytes);
  assert.equal(parsed.manifest.template, 'full');
  assert.equal(parsed.preferences.calendar.anchor, prefs.calendar.anchor);

  // 3. Tamper detection: flipping 1 byte inside ZIP payload MUST fail CRC/SHA-256 check
  const tampered = Buffer.from(zipBytes);
  tampered[60] ^= 0xff;
  assert.throws(() => parseSlotArchiveZip(tampered));

  // 4. Import ZIP as a brand new slot, rename, fork, reset, restoreBackup, delete
  const imported = lib.importZipAsNewSlot(zipBytes, { label: '导入测试档' });
  assert.equal(imported.label, '导入测试档');
  assert.equal(imported.revision, fullSummary.revision);

  const forked = lib.forkSlot(imported.id, '分叉测试档');
  assert.equal(forked.revision, imported.revision);

  lib.renameSlot(forked.id, '重命名分叉档');
  assert.equal(lib.getSlot(forked.id).label, '重命名分叉档');

  // Replace slot atomically & verify backup rollback works
  const replaced = lib.replaceSlotFromZip(forked.id, zipBytes);
  assert.equal(replaced.hasBackup, true);
  const restored = lib.restoreBackup(forked.id);
  assert.equal(restored.hasBackup, true);

  // Gameplay expansion guard blocks pure Android ZIP export
  lib.setEnabledExpansions(imported.id, [
    { id: 'com.example.new-chara', version: '1.0.0', contentType: 'gameplay' },
  ]);
  assert.throws(() => lib.exportSlotToZipBuffer(imported.id), /slot_contains_gameplay_expansions/);

  // Cosmetic expansion does NOT block pure export
  lib.setEnabledExpansions(imported.id, [
    { id: 'com.example.hd-ui', version: '1.0.0', contentType: 'cosmetic' },
  ]);
  assert.ok(lib.exportSlotToZipBuffer(imported.id).zipBytes.length > 100);

  lib.deleteSlot(forked.id);
  lib.deleteSlot(imported.id);
  assert.equal(lib.listSlots().length, 3);
});
