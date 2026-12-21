/* SPDX-License-Identifier: GPL-3.0-only */
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const {
  DiagnosticLogService,
  buildDiagnosticZip,
  isForbiddenSavePath,
  readDiagnosticZipEntries,
  scrubDiagnosticText,
} = require('../dist/main/diagnostic-log.js');

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test('scrubDiagnosticText redacts URL queries, Bearer/cookie/token/password/secret, and Windows/Unix user paths', () => {
  const sample = [
    'GET https://example.com/magica/api/page/MyPage?value=user&sig=secret123#MyPage',
    'GET /magica/api/page/GachaTop?timeStamp=170000&token=xyz999',
    'Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.payload.sig',
    'Standalone auth header: Bearer tok_standalone_99999',
    'Cookie: session_id=abc123; theme=dark',
    'Set-Cookie: sid=topsecret; HttpOnly',
    '{"access_token": "tok_live_98765", "password": "MyPassword!", "secret": "s3cr3t"}',
    'Path1: C:\\Users\\Moonfire\\AppData\\Local\\Temp\\x.log',
    'Path2: E:\\\\Users\\\\Alice\\\\OtherProjects\\\\MAGIA-1.7.4\\\\file.ts',
    'Path3: C:/Users/Bob/Documents/notes.txt',
    'Path4: /Users/Charlie/Library/Logs/app.log',
    'Route: #/MyPage?_t=1700001234',
  ].join('\n');

  const scrubbed = scrubDiagnosticText(sample);

  assert.ok(!scrubbed.includes('secret123'), 'URL query secret leaked');
  assert.ok(!scrubbed.includes('xyz999'), 'relative URL query leaked');
  assert.ok(!scrubbed.includes('eyJhbGci'), 'Bearer JWT leaked');
  assert.ok(!scrubbed.includes('abc123'), 'Cookie value leaked');
  assert.ok(!scrubbed.includes('topsecret'), 'Set-Cookie value leaked');
  assert.ok(!scrubbed.includes('tok_live_98765'), 'JSON access_token leaked');
  assert.ok(!scrubbed.includes('MyPassword!'), 'JSON password leaked');
  assert.ok(!scrubbed.includes('s3cr3t'), 'JSON secret leaked');
  assert.ok(!scrubbed.includes('Moonfire'), 'Windows backslash username leaked');
  assert.ok(!scrubbed.includes('Alice'), 'JSON-escaped Windows username leaked');
  assert.ok(!scrubbed.includes('Bob'), 'Windows forward-slash username leaked');
  assert.ok(!scrubbed.includes('Charlie'), 'Unix /Users/ username leaked');
  assert.ok(!scrubbed.includes('1700001234'), 'SPA hash query leaked');

  assert.ok(scrubbed.includes('https://example.com/magica/api/page/MyPage?[redacted]#MyPage'));
  assert.ok(scrubbed.includes('C:\\Users\\[user]\\AppData'));
  assert.ok(scrubbed.includes('E:\\\\Users\\\\[user]\\\\OtherProjects'));
  assert.ok(scrubbed.includes('C:/Users/[user]/Documents'));
  assert.ok(scrubbed.includes('/Users/[user]/Library'));
  assert.ok(scrubbed.includes('Authorization: [redacted]'));
  assert.ok(scrubbed.includes('Bearer [redacted]'));
  assert.ok(!scrubbed.includes('tok_standalone_99999'));

  // Must be strictly idempotent on double-scrubbing (used during log/bundle export)
  assert.equal(scrubDiagnosticText(scrubbed), scrubbed);
});

test('DiagnosticLogService enforces summary vs full granularity, touchMove folding, and 4096-char truncation', () => {
  const dir = makeTempDir('magia-diag-gran-');
  let now = Date.UTC(2026, 11, 21, 12, 0, 0);
  const svc = new DiagnosticLogService({
    diagnosticsDir: dir,
    initialSettings: { recordingEnabled: true, granularity: 'summary', autoScreenshotOnError: false },
    now: () => now,
  });

  try {
    // Summary mode filters verbose console.log, HTTP 200 static, and touch commands 5/6/7/8
    assert.equal(svc.logConsole('GAME', 'info', 'verbose console message'), false);
    assert.equal(svc.logHttp({ method: 'GET', pathname: '/magica/js/app.js', status: 200, durationMs: 3, sourceLayer: 'zip', appliedPatches: ['p1'] }), false);
    assert.equal(svc.logCommand({ code: 5, name: 'TOUCH_BEGIN', payloadRaw: '[]', handled: true, internal: false }), false);
    assert.equal(svc.logCommand({ code: 6, name: 'TOUCH_MOVE', payloadRaw: '[]', handled: true, internal: false }), false);

    // Summary mode keeps WARN/ERROR, API, HTTP 404, core CMD, CAPTURE
    assert.equal(svc.logConsole('GAME', 'warn', 'warning kept in summary'), true);
    assert.equal(svc.logHttp({ method: 'GET', pathname: '/magica/missing.png', status: 404, durationMs: 2 }), true);
    assert.equal(svc.logApi({ method: 'POST', url: '/magica/api/page/MyPage?t=1', status: 500, durationMs: 8, errorCode: 'E_FAIL', errorTxt: 'boom' }), true);
    assert.equal(svc.logCommand({ code: 23, name: 'DATA_GET_DEVICE_INFO', payloadRaw: '{"secret":"x"}', handled: true, internal: false }), true);

    // Truncate > 4096 chars
    svc.log('INFO', 'MAIN', 'A'.repeat(5000));

    // Switch live to full mode
    svc.updateSettings({ granularity: 'full' });
    assert.equal(svc.logConsole('GAME', 'info', 'verbose console captured in full'), true);
    assert.equal(svc.logHttp({ method: 'GET', pathname: '/magica/js/app.js', status: 200, durationMs: 3, sourceLayer: 'zip', appliedPatches: ['solo-party'] }), true);
    assert.equal(svc.logCommand({ code: 5, name: 'TOUCH_BEGIN', payloadRaw: '[]', handled: true, internal: false }), true);

    // High-frequency code 6 (touchMove) is folded in full mode
    now += 2500;
    assert.equal(svc.logCommand({ code: 6, name: 'TOUCH_MOVE', payloadRaw: '[]', handled: true, internal: false }), true);
    now += 100;
    assert.equal(svc.logCommand({ code: 6, name: 'TOUCH_MOVE', payloadRaw: '[]', handled: true, internal: false }), false);
    assert.equal(svc.logCommand({ code: 6, name: 'TOUCH_MOVE', payloadRaw: '[]', handled: true, internal: false }), false);
    now += 2500;
    assert.equal(svc.logCommand({ code: 6, name: 'TOUCH_MOVE', payloadRaw: '[]', handled: true, internal: false }), true);

    const view = svc.readView('current');
    assert.ok(!view.text.includes('verbose console message'));
    assert.ok(view.text.includes('warning kept in summary'));
    assert.ok(view.text.includes('/magica/missing.png -> 404'));
    assert.ok(view.text.includes('errorCode=E_FAIL'));
    assert.ok(view.text.includes('verbose console captured in full'));
    assert.ok(view.text.includes('patches=[solo-party]'));
    assert.ok(view.text.includes('folded=3'));
    assert.ok(view.text.includes('[truncated]'));

    // Stopping recording halts further writes
    svc.updateSettings({ recordingEnabled: false });
    assert.equal(svc.log('INFO', 'MAIN', 'should_not_be_written'), false);
    assert.ok(!svc.readView('current').text.includes('should_not_be_written'));

    // alwaysOnTop defaults to false and toggles cleanly
    assert.equal(svc.getSettings().alwaysOnTop, false);
    svc.updateSettings({ alwaysOnTop: true });
    assert.equal(svc.getSettings().alwaysOnTop, true);
    svc.updateSettings({ alwaysOnTop: false });
    assert.equal(svc.getSettings().alwaysOnTop, false);
  } finally {
    svc.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('DiagnosticLogService handles segment rotation, retention pruning, .last-error protection, and previous/last-error reload', () => {
  const dir = makeTempDir('magia-diag-rot-');
  let now = Date.UTC(2026, 11, 21, 13, 0, 0);

  const svc1 = new DiagnosticLogService({
    diagnosticsDir: dir,
    maxSegmentBytes: 1200,
    maxTotalLogBytes: 5000,
    pruneTargetLogBytes: 3600,
    initialSettings: { recordingEnabled: true, granularity: 'full', autoScreenshotOnError: false },
    now: () => now,
  });

  let protectedErrorSegment = '';
  try {
    // Write segment 1 with a critical ERROR anchor
    svc1.log('ERROR', 'GAME', 'CRITICAL_ERR_ANCHOR_KEEP_FOREVER');
    protectedErrorSegment = svc1.getLastErrorAnchor().segmentFile;
    assert.ok(protectedErrorSegment.endsWith('-001.log'));

    // Flood enough data to create > 8 segments and trigger pruning well past maxTotalLogBytes
    for (let i = 0; i < 60; i++) {
      now += 10;
      svc1.log('INFO', 'MAIN', `filler-line-${i}-` + 'X'.repeat(180));
    }
    svc1.flushSync();

    const filesAfterPrune = fs
      .readdirSync(path.join(dir, 'logs'))
      .filter((f) => f.endsWith('.log'))
      .sort();

    assert.ok(filesAfterPrune.includes(protectedErrorSegment), 'last-error segment must NEVER be pruned');
    assert.ok(filesAfterPrune.length >= 2, 'must retain active + protected segments');
    // Middle old segments (e.g. -002.log) should have been pruned
    const s1Prefix = svc1.getCurrentSessionPrefix();
    assert.ok(!filesAfterPrune.includes(`${s1Prefix}-002.log`), 'oldest unprotected segment should be pruned');
  } finally {
    svc1.close();
  }

  // Reopen new session and verify previous-session + last-error views survive restart
  now += 5000;
  const svc2 = new DiagnosticLogService({
    diagnosticsDir: dir,
    initialSettings: { recordingEnabled: true, granularity: 'summary', autoScreenshotOnError: false },
    now: () => now,
  });

  try {
    assert.ok(svc2.getPreviousSessionPrefix(), 'previous session prefix should persist');
    assert.equal(svc2.getLastErrorAnchor().segmentFile, protectedErrorSegment);

    const prevView = svc2.readView('previous');
    assert.ok(prevView.files.length > 0);
    const lastErrView = svc2.readView('last-error');
    assert.ok(lastErrView.text.includes('CRITICAL_ERR_ANCHOR_KEEP_FOREVER'));
  } finally {
    svc2.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('DiagnosticLogService throttles auto-screenshot on error with 5-second cooldown', () => {
  const dir = makeTempDir('magia-diag-throttle-');
  let now = Date.UTC(2026, 11, 21, 14, 0, 0);
  const triggered = [];

  const svc = new DiagnosticLogService({
    diagnosticsDir: dir,
    autoScreenshotThrottleMs: 5000,
    initialSettings: { recordingEnabled: true, granularity: 'summary', autoScreenshotOnError: true },
    now: () => now,
    onAutoScreenshotRequested: (info) => triggered.push({ t: now, msg: info.message }),
  });

  try {
    svc.log('ERROR', 'GAME', 'err-1');
    now += 1500;
    svc.log('ERROR', 'GAME', 'err-2-throttled');
    now += 3400; // total +4900ms -> still throttled
    svc.log('ERROR', 'GAME', 'err-3-throttled');
    now += 200; // total +5100ms -> allowed again
    svc.log('ERROR', 'GAME', 'err-4-allowed');

    assert.equal(triggered.length, 2);
    assert.equal(triggered[0].msg, 'err-1');
    assert.equal(triggered[1].msg, 'err-4-allowed');
    assert.equal(svc.getUnreadErrorCount(), 4);
    assert.equal(svc.clearUnreadErrors(), 0);
    assert.equal(svc.getUnreadErrorCount(), 0);

    // Suppressing auto-screenshot (e.g. smoke mode) blocks further triggers
    svc.setSuppressAutoScreenshot(true);
    now += 10000;
    svc.log('ERROR', 'GAME', 'err-5-suppressed');
    assert.equal(triggered.length, 2);
  } finally {
    svc.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Pure TS debug bundle ZIP writer supports DEFLATE text, STORE media, UTF-8 names, and blocks save data', () => {
  const dir = makeTempDir('magia-diag-zip-');
  const svc = new DiagnosticLogService({
    diagnosticsDir: dir,
    initialSettings: { recordingEnabled: true, granularity: 'summary', autoScreenshotOnError: false },
  });

  try {
    svc.log('INFO', 'MAIN', 'bundle test C:\\Users\\Tester\\secret token=qwerty');
    const fakePng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4, 5]);
    const shot = svc.saveScreenshotPng(fakePng, { reason: 'manual', route: '#/MyPage' });

    const rec = svc.startRecordingSession({ audio: false, route: '#/MyPage' });
    const fakeWebm = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86, 0x81, 0x01]);
    svc.appendRecordingChunk(rec.sessionId, fakeWebm);
    const finished = svc.finishRecordingSession(rec.sessionId, { durationMs: 1200 });
    assert.equal(finished.ok, true);

    const bundle = svc.buildDebugBundleBuffer({
      extraHeader: { testPath: 'C:\\Users\\Tester\\repo' },
      stageSnapshot: { mediaRuntime: { ok: true }, stageRuntime: { ok: true } },
    });

    const entries = readDiagnosticZipEntries(bundle.zipBuffer);
    assert.ok(entries.has('diagnostic-full.txt'));
    assert.ok(entries.has('stage-snapshot.json'));
    assert.ok(entries.has(`captures/screenshots/${shot.fileName}`));
    assert.ok(entries.has(`captures/recordings/${finished.fileName}`));

    // Text/JSON compressed with DEFLATE (8), PNG/WebM stored uncompressed (0), UTF-8 bit 0x0800 set
    assert.equal(entries.get('diagnostic-full.txt').method, 8);
    assert.equal(entries.get('diagnostic-full.txt').flags & 0x0800, 0x0800);
    assert.equal(entries.get('stage-snapshot.json').method, 8);
    assert.equal(entries.get(`captures/screenshots/${shot.fileName}`).method, 0);
    assert.equal(entries.get(`captures/recordings/${finished.fileName}`).method, 0);

    // Exact binary roundtrip & privacy scrubbing
    assert.deepEqual(entries.get(`captures/screenshots/${shot.fileName}`).data, fakePng);
    assert.deepEqual(entries.get(`captures/recordings/${finished.fileName}`).data, fakeWebm);
    const fullTxt = entries.get('diagnostic-full.txt').data.toString('utf8');
    assert.ok(!fullTxt.includes('Tester'), 'username leaked in zip log');
    assert.ok(!fullTxt.includes('qwerty'), 'token leaked in zip log');
    assert.ok(fullTxt.includes('C:\\Users\\[user]\\'));

    // UTF-8 Chinese filename roundtrip in buildDiagnosticZip
    const utf8Zip = buildDiagnosticZip([
      { name: '说明/诊断日志-中文.txt', data: Buffer.from('你好世界', 'utf8'), compress: true },
    ]);
    const utf8Entries = readDiagnosticZipEntries(utf8Zip);
    assert.equal(utf8Entries.get('说明/诊断日志-中文.txt').data.toString('utf8'), '你好世界');

    // Privacy guard strictly rejects save paths
    assert.equal(isForbiddenSavePath('slots/full/state.json'), true);
    assert.equal(isForbiddenSavePath('manifest.json'), true);
    assert.equal(isForbiddenSavePath('preferences.json'), true);
    assert.equal(isForbiddenSavePath('storyData.json'), true);
    assert.equal(isForbiddenSavePath('battleStart.json'), true);
    assert.throws(
      () => buildDiagnosticZip([{ name: 'slots/full/user.json', data: Buffer.from('{}'), compress: true }]),
      /forbidden/i
    );
  } finally {
    svc.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
