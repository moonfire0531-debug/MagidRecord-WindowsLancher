/* SPDX-License-Identifier: GPL-3.0-only */
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const {
  scanExternalPacks,
  inspectLocalPackZip,
  importLocalPackFile,
} = require('../dist/index.js');

const REPO_ROOT = path.resolve(__dirname, '..', '..', '..');
const RUNTIME_ASSETS = path.join(REPO_ROOT, 'runtime-assets');
const EXTERNAL_PACKS = path.join(RUNTIME_ASSETS, 'external-packs');
const BINDING_PATH = path.join(RUNTIME_ASSETS, 'apk-extracted', 'assets', 'magia', 'current-resource-binding.json');

function makeTestZip(entries) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const [name, data] of entries) {
    const nameBuf = Buffer.from(name, 'utf8');
    const comp = zlib.deflateRawSync(data);
    const lfh = Buffer.alloc(30 + nameBuf.length);
    lfh.writeUInt32LE(0x04034b50, 0);
    lfh.writeUInt16LE(20, 4);
    lfh.writeUInt16LE(8, 8);
    lfh.writeUInt32LE(comp.length, 18);
    lfh.writeUInt32LE(data.length, 22);
    lfh.writeUInt16LE(nameBuf.length, 26);
    nameBuf.copy(lfh, 30);

    const cdh = Buffer.alloc(46 + nameBuf.length);
    cdh.writeUInt32LE(0x02014b50, 0);
    cdh.writeUInt16LE(20, 4);
    cdh.writeUInt16LE(20, 6);
    cdh.writeUInt16LE(8, 10);
    cdh.writeUInt32LE(comp.length, 20);
    cdh.writeUInt32LE(data.length, 24);
    cdh.writeUInt16LE(nameBuf.length, 28);
    cdh.writeUInt32LE(offset, 42);
    nameBuf.copy(cdh, 46);

    locals.push(lfh, comp);
    centrals.push(cdh);
    offset += lfh.length + comp.length;
  }
  const cdBuf = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cdBuf, eocd]);
}

test('scanExternalPacks discovers all 18 real packs & 1.8.2 resource binding', () => {
  const report = scanExternalPacks(EXTERNAL_PACKS, { bindingPath: BINDING_PATH });
  assert.equal(report.totalCount, 18);
  assert.equal(report.presentCount, 18);
  assert.equal(report.missingRequired.length, 0);
  assert.ok(report.totalBytes > 10_000_000_000);
  assert.ok(report.binding && report.binding.contentVersion === '1.8.2');
  assert.equal(report.binding.pack18Version, 68);
  assert.equal(report.binding.resourceSourceCommit, 'ae285d079da19f8b33e476016a864762b8b36766');
});

test('3-piece JSxx/Packxx envelope extraction, SHA-256 verification, and pairing lock', async (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'magia-pack-import-'));
  t.after(() => fs.rmSync(tmpDir, { recursive: true, force: true }));

  const destPacksDir = path.join(tmpDir, 'external-packs');
  const innerJsPayload = makeTestZip([['magica/js/view/user/ProfileLocalState.js', Buffer.from('/* js97 */')]]);
  const innerJsSha = crypto.createHash('sha256').update(innerJsPayload).digest('hex');

  const commitA = '4ad9f2e8a352c6095bf3456436e03c89e64f5bed';
  const commitB = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';

  const jsEnvelopePath = path.join(tmpDir, 'magia-JS97-import.zip');
  fs.writeFileSync(
    jsEnvelopePath,
    makeTestZip([
      ['cn_js_delta_v2.zip', innerJsPayload],
      ['release-manifest.json', Buffer.from(JSON.stringify({ source_commit: commitA, payload_sha256: innerJsSha }))],
      ['cn_js_delta_v2.zip.sha256', Buffer.from(`${innerJsSha}  cn_js_delta_v2.zip\n`)],
    ])
  );

  const insp = inspectLocalPackZip(jsEnvelopePath);
  assert.equal(insp.kind, 'js-envelope');
  assert.equal(insp.targetPackName, 'cn_js_delta_v2.zip');
  assert.equal(insp.expectedSha256, innerJsSha);
  assert.equal(insp.sourceCommit, commitA);

  let reloaded = false;
  const res = await importLocalPackFile(jsEnvelopePath, destPacksDir, {
    onImported: () => {
      reloaded = true;
    },
  });
  assert.equal(res.ok, true);
  assert.equal(res.importedFileName, 'cn_js_delta_v2.zip');
  assert.equal(res.sha256, innerJsSha);
  assert.equal(reloaded, true);

  // Pairing lock: importing Pack65 envelope with mismatched commitB MUST fail
  const innerPackPayload = makeTestZip([['magica/.cn_offline_pack18/frontend/test.txt', Buffer.from('ok')]]);
  const innerPackSha = crypto.createHash('sha256').update(innerPackPayload).digest('hex');
  const mismatchEnvelopePath = path.join(tmpDir, 'magia-Pack65-mismatch-import.zip');
  fs.writeFileSync(
    mismatchEnvelopePath,
    makeTestZip([
      ['cn_offline_delta.zip', innerPackPayload],
      ['release-manifest.json', Buffer.from(JSON.stringify({ source_commit: commitB, payload_sha256: innerPackSha }))],
    ])
  );
  await assert.rejects(
    () => importLocalPackFile(mismatchEnvelopePath, destPacksDir),
    /pack_pairing_lock_conflict/
  );

  // Matching commitA succeeds
  const matchingEnvelopePath = path.join(tmpDir, 'magia-Pack65-match-import.zip');
  fs.writeFileSync(
    matchingEnvelopePath,
    makeTestZip([
      ['cn_offline_delta.zip', innerPackPayload],
      ['release-manifest.json', Buffer.from(JSON.stringify({ source_commit: commitA, payload_sha256: innerPackSha }))],
    ])
  );
  const res2 = await importLocalPackFile(matchingEnvelopePath, destPacksDir);
  assert.equal(res2.ok, true);
  assert.equal(res2.importedFileName, 'cn_offline_delta.zip');

  // Tampered payload SHA-256 fails
  const badShaEnvelopePath = path.join(tmpDir, 'magia-Pack65-badsha-import.zip');
  fs.writeFileSync(
    badShaEnvelopePath,
    makeTestZip([
      ['cn_offline_delta.zip', innerPackPayload],
      ['release-manifest.json', Buffer.from(JSON.stringify({ source_commit: commitA, payload_sha256: '0'.repeat(64) }))],
    ])
  );
  await assert.rejects(
    () => importLocalPackFile(badShaEnvelopePath, destPacksDir),
    /envelope_payload_sha256_mismatch/
  );

  // Nested apk_fixed_resource.source_commit in version_js_delta_v2.json (1.8.2 format)
  const v182EnvelopePath = path.join(tmpDir, 'magia-1.8.0-JS101-import.zip');
  fs.writeFileSync(
    v182EnvelopePath,
    makeTestZip([
      ['cn_js_delta_v2.zip', innerJsPayload],
      [
        'version_js_delta_v2.json',
        Buffer.from(
          JSON.stringify({
            version: 101,
            sha256: innerJsSha,
            apk_fixed_resource: { source_commit: commitA },
          })
        ),
      ],
      ['manifest_js_delta_v2.json', Buffer.from(JSON.stringify({ files: [] }))],
    ])
  );
  const v182Insp = inspectLocalPackZip(v182EnvelopePath);
  assert.equal(v182Insp.kind, 'js-envelope');
  assert.equal(v182Insp.sourceCommit, commitA);
  assert.equal(v182Insp.expectedSha256, innerJsSha);
});
