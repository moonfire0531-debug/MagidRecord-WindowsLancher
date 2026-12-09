/* SPDX-License-Identifier: GPL-3.0-only */
const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { SlotLibrary } = require('../../slot-store/dist/index.js');
const { SaveEditorHost } = require('../dist/index.js');

const REPO_ROOT = path.resolve(__dirname, '..', '..', '..');
const RUNTIME_ASSETS = path.join(REPO_ROOT, 'runtime-assets');
const BUNDLED_PROGRESS = path.join(RUNTIME_ASSETS, 'supplements', 'data', 'bundled-progress.zip');
const SAVE_EDITOR_DIR = path.resolve(__dirname, '..');

function httpRequest(method, url, bodyObj) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const payload = bodyObj !== undefined ? Buffer.from(JSON.stringify(bodyObj), 'utf8') : null;
    const req = http.request(
      {
        hostname: u.hostname,
        port: u.port,
        path: u.pathname + u.search,
        method,
        headers: payload
          ? { 'Content-Type': 'application/json', 'Content-Length': payload.length }
          : undefined,
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          resolve({ status: res.statusCode, text, json: JSON.parse(text) });
        });
      }
    );
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

test('100% Python magiasave <-> Node slot-store MagiaOfflineSlotArchive/v1 round-trip & live server', async (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'magia-py-interop-'));
  t.after(() => fs.rmSync(tmpDir, { recursive: true, force: true }));

  const lib = new SlotLibrary({
    slotsRootDir: path.join(tmpDir, 'slots'),
    bundledProgressZipPath: BUNDLED_PROGRESS,
  });

  // 1. Export progress slot with Node @magia/slot-store
  const exportedPath = path.join(tmpDir, 'node-exported.zip');
  const pythonSavedPath = path.join(tmpDir, 'python-saved.zip');
  lib.exportSlotToFile('progress', exportedPath);

  // 2. Load with upstream Python magiasave.archive.SlotArchive via uv, modify label, save new ZIP
  const pyCode = [
    'import sys, json',
    'from magiasave.archive import SlotArchive',
    'arc = SlotArchive.load(sys.argv[1])',
    'info = arc.save(sys.argv[2], label="Python-Verified-Slot")',
    'print(json.dumps({"template": arc.template, "inRev": arc.revision, "saved": info}))',
  ].join('; ');

  const pyOut = execFileSync(
    'uv',
    ['run', '--no-sync', '--project', SAVE_EDITOR_DIR, 'python', '-c', pyCode, exportedPath, pythonSavedPath],
    { cwd: SAVE_EDITOR_DIR, encoding: 'utf8' }
  );
  const pyResult = JSON.parse(pyOut.trim().split('\n').pop());
  assert.equal(pyResult.template, 'progress');
  assert.equal(pyResult.saved.label, 'Python-Verified-Slot');
  assert.ok(pyResult.saved.revision >= 2);

  // 3. Re-import Python-saved ZIP into Node SlotLibrary atomically
  const replaced = lib.replaceSlotFromZip('progress', pythonSavedPath);
  assert.equal(replaced.label, 'Python-Verified-Slot');
  assert.equal(replaced.revision, pyResult.saved.revision);
  assert.equal(replaced.hasBackup, true);

  // 4. Launch SaveEditorHost -> probe /api/health, /api/status, and /api/commit-slot -> verify auto-commit!
  const host = new SaveEditorHost({
    slotLibrary: lib,
    runtimeAssetsDir: RUNTIME_ASSETS,
    saveEditorRootDir: SAVE_EDITOR_DIR,
  });
  t.after(() => host.stop());

  let committedEv = null;
  host.onCommitted((ev) => {
    committedEv = ev;
  });

  const session = await host.startForSlot('progress');
  assert.ok(session.port > 0);
  const health = await httpRequest('GET', `${session.url}api/health`);
  assert.equal(health.status, 200);
  assert.equal(health.json.ok, true);
  assert.equal(health.json.hasSlotCommit, true);

  const status = await httpRequest('GET', `${session.url}api/status`);
  assert.equal(status.status, 200);
  assert.equal(status.json.ok, true);
  assert.equal(status.json.summary.template, 'progress');

  const commitRes = await httpRequest('POST', `${session.url}api/commit-slot`, {
    label: 'Live-Committed-Slot',
  });
  assert.equal(commitRes.status, 200);
  assert.equal(commitRes.json.ok, true);

  // Give stdout listener a brief tick to process MAGIA_SAVE_EDITOR_SAVED
  await new Promise((r) => setTimeout(r, 150));
  assert.ok(committedEv, 'SaveEditorHost should emit committed event');
  assert.equal(committedEv.summary.label, 'Live-Committed-Slot');
  assert.equal(lib.getSlot('progress').label, 'Live-Committed-Slot');
});
