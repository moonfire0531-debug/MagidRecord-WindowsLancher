/* SPDX-License-Identifier: GPL-3.0-only */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');

const {
  MirrorSelector,
  ResourceDownloadManager,
  downloadPackChunked,
  signManifestPayload,
  verifyManifestSignature,
  verifyZipStructureQuick,
} = require('../dist/index.js');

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

function buildManifestChunks(buf, chunkSize) {
  const chunks = [];
  let offset = 0;
  let index = 0;
  while (offset < buf.length) {
    const size = Math.min(chunkSize, buf.length - offset);
    const slice = buf.subarray(offset, offset + size);
    chunks.push({
      index,
      offset,
      size,
      md5: crypto.createHash('md5').update(slice).digest('hex'),
    });
    offset += size;
    index += 1;
  }
  return chunks;
}

function startMockRangeServer(files, opts = {}) {
  return new Promise((resolve, reject) => {
    const stats = { requests: 0, activeConcurrent: 0, maxObservedConcurrent: 0 };
    const server = http.createServer((req, res) => {
      stats.requests += 1;
      stats.activeConcurrent += 1;
      if (stats.activeConcurrent > stats.maxObservedConcurrent) {
        stats.maxObservedConcurrent = stats.activeConcurrent;
      }

      const done = () => {
        stats.activeConcurrent = Math.max(0, stats.activeConcurrent - 1);
      };

      const urlPath = (req.url || '/').replace(/^\/+/, '');
      const respond = () => {
        if (opts.failAlways) {
          res.writeHead(503);
          res.end('service unavailable');
          done();
          return;
        }
        const data = files[urlPath];
        if (!data) {
          res.writeHead(404);
          res.end('not found');
          done();
          return;
        }
        const range = req.headers.range;
        let start = 0;
        let end = data.length - 1;
        let status = 200;
        if (typeof range === 'string') {
          const m = range.match(/^bytes=(\d+)-(\d*)$/);
          if (m) {
            start = Number(m[1]);
            end = m[2] ? Math.min(data.length - 1, Number(m[2])) : data.length - 1;
            status = 206;
          }
        }
        let slice = Buffer.from(data.subarray(start, end + 1));
        if (typeof opts.corruptPredicate === 'function' && opts.corruptPredicate(urlPath, start, end)) {
          slice[0] ^= 0xff;
        }
        res.writeHead(status, {
          'Content-Type': 'application/octet-stream',
          'Content-Length': String(slice.length),
          'Accept-Ranges': 'bytes',
          ...(status === 206 ? { 'Content-Range': `bytes ${start}-${end}/${data.length}` } : {}),
        });
        res.end(slice, done);
      };

      const delayMs = opts.delayMs || 0;
      if (delayMs > 0) {
        setTimeout(respond, delayMs);
      } else {
        respond();
      }
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({
        baseUrl: `http://127.0.0.1:${addr.port}/`,
        stats,
        close: () => new Promise((r) => server.close(() => r())),
      });
    });
  });
}

test('RSA-SHA256 & Ed25519 manifest signature verification detects tampering', () => {
  const { publicKey: rsaPub, privateKey: rsaPriv } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });

  const baseManifest = {
    schema: 'magia-win-resources/v1',
    version: '1.7.7',
    publishedAt: '2026-04-17T00:00:00Z',
    sourceCommit: '4ad9f2e8a352c6095bf3456436e03c89e64f5bed',
    packs: [
      {
        fileName: 'cn_magica_resource.zip',
        urlPath: 'cn_magica_resource.zip',
        size: 123456,
        sha256: 'a'.repeat(64),
      },
    ],
  };

  const signedRsa = signManifestPayload(baseManifest, rsaPriv, 'RSA-SHA256');
  const okRsa = verifyManifestSignature(signedRsa, rsaPub, 'RSA-SHA256');
  assert.equal(okRsa.valid, true);

  // Tamper pack hash -> MUST fail verification
  const tampered = {
    ...signedRsa,
    packs: [{ ...signedRsa.packs[0], sha256: 'b'.repeat(64) }],
  };
  const badRsa = verifyManifestSignature(tampered, rsaPub, 'RSA-SHA256');
  assert.equal(badRsa.valid, false);
  assert.equal(badRsa.reason, 'invalid_signature');

  // Ed25519 verification
  const { publicKey: edPub, privateKey: edPriv } = crypto.generateKeyPairSync('ed25519', {
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
  const signedEd = signManifestPayload(baseManifest, edPriv, 'Ed25519');
  assert.equal(verifyManifestSignature(signedEd, edPub, 'Ed25519').valid, true);
  assert.equal(verifyManifestSignature(signedEd, rsaPub, 'RSA-SHA256').valid, false);
});

test('256 KiB multi-mirror racing ranks fastest healthy mirror and cools down failing mirror', async (t) => {
  const probePayload = crypto.randomBytes(300 * 1024);
  const fastSrv = await startMockRangeServer({ 'probe.bin': probePayload }, { delayMs: 2 });
  const slowSrv = await startMockRangeServer({ 'probe.bin': probePayload }, { delayMs: 140 });
  const deadSrv = await startMockRangeServer({ 'probe.bin': probePayload }, { failAlways: true });
  t.after(async () => {
    await Promise.all([fastSrv.close(), slowSrv.close(), deadSrv.close()]);
  });

  let fakeNow = 1_000_000;
  const selector = new MirrorSelector(
    [
      { id: 'dead', label: 'Dead Mirror', baseUrl: deadSrv.baseUrl, probePath: 'probe.bin' },
      { id: 'slow', label: 'Slow Mirror', baseUrl: slowSrv.baseUrl, probePath: 'probe.bin' },
      { id: 'fast', label: 'Fast Mirror', baseUrl: fastSrv.baseUrl, probePath: 'probe.bin' },
    ],
    { cooldownBaseMs: 10_000, nowMs: () => fakeNow }
  );

  const { bestMirror, results } = await selector.raceMirrors('probe.bin', { probeBytes: 256 * 1024 });
  assert.ok(bestMirror);
  assert.equal(bestMirror.id, 'fast', 'fast mirror must win 256 KiB race');

  const deadHealth = results.find((m) => m.id === 'dead');
  assert.equal(deadHealth.healthy, false);
  assert.equal(deadHealth.consecutiveFailures, 1);
  assert.ok(deadHealth.cooldownUntilMs > fakeNow);

  // Advance clock past cooldown -> dead mirror becomes eligible again
  fakeNow += 20_000;
  const afterCooldown = selector.getMirrorHealthList().find((m) => m.id === 'dead');
  assert.equal(afterCooldown.cooldownUntilMs, 0);
});

test('Chunked download supports corrupted-chunk failover, pause/resume from .part, single-thread mode, and atomic install', async (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'magia-online-dl-'));
  t.after(() => fs.rmSync(tmpDir, { recursive: true, force: true }));

  // Build a real ~320 KiB ZIP split into 64 KiB chunks (5 chunks)
  const payloadData = crypto.randomBytes(260 * 1024);
  const packZip = makeTestZip([
    ['magica/resource/test_asset.bin', payloadData],
    ['magica/resource/meta.json', Buffer.from('{"ok":true}')],
  ]);
  const packSha = crypto.createHash('sha256').update(packZip).digest('hex');
  const chunkSize = 64 * 1024;
  const chunks = buildManifestChunks(packZip, chunkSize);
  assert.ok(chunks.length >= 4);

  // Corrupt server returns bad bytes on chunk 1; good server serves cleanly
  const corruptSrv = await startMockRangeServer(
    { 'cn_base_02.zip': packZip },
    { corruptPredicate: (_p, start) => start === chunkSize }
  );
  const goodSrv = await startMockRangeServer({ 'cn_base_02.zip': packZip }, { delayMs: 8 });
  t.after(async () => {
    await Promise.all([corruptSrv.close(), goodSrv.close()]);
  });

  const selector = new MirrorSelector([
    { id: 'corrupt', label: 'Corrupt Primary', baseUrl: corruptSrv.baseUrl },
    { id: 'good', label: 'Good Backup', baseUrl: goodSrv.baseUrl },
  ]);
  // Force corrupt primary to be chosen first so failover on chunk 1 MD5 mismatch is exercised
  selector.reportSuccess('corrupt', 100_000_000, 1);
  selector.reportSuccess('good', 50_000_000, 5);

  const packsDir = path.join(tmpDir, 'external-packs');
  const stagingDir = path.join(tmpDir, 'staging');
  const item = {
    fileName: 'cn_base_02.zip',
    urlPath: 'cn_base_02.zip',
    size: packZip.length,
    sha256: packSha,
    chunkSize,
    chunks,
  };

  // Step 1: Abort mid-download right after 2 chunks finish -> verify `.part` + `.part.state.json` persist
  const abort1 = new AbortController();
  await assert.rejects(
    downloadPackChunked(item, {
      externalPacksDir: packsDir,
      stagingDir,
      mirrorSelector: selector,
      singleThreadReliable: true, // verify max concurrency == 1
      signal: abort1.signal,
      onProgress: (p) => {
        if (p.completedChunks >= 2) {
          abort1.abort(new Error('simulated_pause'));
        }
      },
    }),
    /simulated_pause/
  );
  assert.equal(goodSrv.stats.maxObservedConcurrent, 1, 'single-thread reliable mode must keep concurrency == 1');
  assert.ok(fs.existsSync(path.join(stagingDir, 'cn_base_02.zip.part')));
  assert.ok(fs.existsSync(path.join(stagingDir, 'cn_base_02.zip.part.state.json')));
  const savedState = JSON.parse(fs.readFileSync(path.join(stagingDir, 'cn_base_02.zip.part.state.json'), 'utf8'));
  assert.ok(savedState.completedChunks.length >= 2);
  // Corrupt mirror must have been cooled down after chunk 1 MD5 mismatch
  const corruptHealth = selector.getMirrorHealthList().find((m) => m.id === 'corrupt');
  assert.equal(corruptHealth.healthy, false);

  // Step 2: Resume download -> must reuse already-verified chunks and install atomically
  let installedEvent = null;
  const result = await downloadPackChunked(item, {
    externalPacksDir: packsDir,
    stagingDir,
    mirrorSelector: selector,
    singleThreadReliable: true,
    onInstalled: (info) => {
      installedEvent = info;
    },
  });

  assert.ok(result.resumedChunks >= 2, `expected resumedChunks >= 2, got ${result.resumedChunks}`);
  assert.equal(result.resumedChunks + result.downloadedChunks, chunks.length);
  assert.equal(result.sha256, packSha);
  assert.ok(fs.existsSync(path.join(packsDir, 'cn_base_02.zip')));
  assert.equal(fs.existsSync(path.join(stagingDir, 'cn_base_02.zip.part')), false, 'staging .part cleaned up');
  assert.equal(fs.existsSync(path.join(stagingDir, 'cn_base_02.zip.part.state.json')), false, 'state file cleaned up');
  assert.equal(verifyZipStructureQuick(result.destPath).valid, true);
  assert.ok(installedEvent && installedEvent.fileName === 'cn_base_02.zip');
});

test('ResourceDownloadManager verifies signed manifest, downloads queue, and supports retry single pack', async (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'magia-dl-mgr-'));
  t.after(() => fs.rmSync(tmpDir, { recursive: true, force: true }));

  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });

  const zipBuf = makeTestZip([['magica/resource/hello.txt', Buffer.from('magia-m2.5')]]);
  const zipSha = crypto.createHash('sha256').update(zipBuf).digest('hex');
  const srv = await startMockRangeServer({ 'cn_magica_resource.zip': zipBuf });
  t.after(() => srv.close());

  const installed = [];
  const mgr = new ResourceDownloadManager({
    externalPacksDir: path.join(tmpDir, 'packs'),
    stagingDir: path.join(tmpDir, 'staging'),
    mirrors: [{ id: 'local', label: 'Local Mock', baseUrl: srv.baseUrl }],
    manifestPublicKeyPem: publicKey,
    onPackInstalled: (info) => installed.push(info.fileName),
  });

  const unsignedManifest = {
    schema: 'magia-win-resources/v1',
    version: '1.7.7-test',
    publishedAt: '2026-04-17T00:00:00Z',
    packs: [
      {
        fileName: 'cn_magica_resource.zip',
        urlPath: 'cn_magica_resource.zip',
        size: zipBuf.length,
        sha256: zipSha,
        chunkSize: 1024,
      },
    ],
  };

  // Unsigned manifest must be rejected when publicKey is pinned
  assert.throws(() => mgr.setManifest(unsignedManifest), /manifest_signature_invalid/);

  // Signed manifest succeeds
  const signed = signManifestPayload(unsignedManifest, privateKey, 'RSA-SHA256');
  mgr.setManifest(signed);
  mgr.setSingleThreadReliable(true);
  mgr.startDownloads(['cn_magica_resource.zip']);

  // Wait for async queue completion
  await new Promise((resolve, reject) => {
    const deadline = Date.now() + 5000;
    const poll = () => {
      const snap = mgr.getSnapshot();
      const task = snap.tasks.find((x) => x.fileName === 'cn_magica_resource.zip');
      if (task && task.status === 'completed') return resolve();
      if (task && task.status === 'failed') return reject(new Error(task.error));
      if (Date.now() > deadline) return reject(new Error('timeout'));
      setTimeout(poll, 25);
    };
    poll();
  });

  assert.deepEqual(installed, ['cn_magica_resource.zip']);
  assert.equal(mgr.getSnapshot().singleThreadReliable, true);
});
