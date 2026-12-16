/* SPDX-License-Identifier: GPL-3.0-only */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { createAssetResolver } = require('@magia/web-middleware');
const {
  DiskLruMediaCache,
  MediaDecoderService,
  SE_NUMBER_TABLE,
  demuxUsmBuffer,
  resolveSeCueId,
} = require('../dist/index.js');

const REPO_ROOT = path.resolve(__dirname, '..', '..', '..');
const RUNTIME_ASSETS = path.join(REPO_ROOT, 'runtime-assets');
const VGMSTREAM = path.join(REPO_ROOT, 'tools', 'bin', 'vgmstream', 'vgmstream-cli.exe');

test('SE_NUMBER_TABLE has exact 287 entries and linear-scan first-hit semantics', () => {
  assert.equal(SE_NUMBER_TABLE.length, 287);
  assert.equal(resolveSeCueId(1001), 0);
  assert.equal(resolveSeCueId('1002'), 1);
  assert.equal(resolveSeCueId('1002_sys_decide_01'), 1);
  // Duplicate 6080 at 222 & 223 MUST always resolve to 222
  assert.equal(SE_NUMBER_TABLE[222], 6080);
  assert.equal(SE_NUMBER_TABLE[223], 6080);
  assert.equal(resolveSeCueId(6080), 222);
  assert.equal(resolveSeCueId(8002), 286);
  assert.equal(resolveSeCueId(99999), -1);
});

test('DiskLruMediaCache evicts least-recently-used entries when exceeding maxBytes', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'magia-lru-'));
  try {
    const cache = new DiskLruMediaCache(dir, 1024 * 1024); // clamped floor 1 MiB
    const f1 = path.join(dir, 'a.bin');
    const f2 = path.join(dir, 'b.bin');
    const f3 = path.join(dir, 'c.bin');
    fs.writeFileSync(f1, Buffer.alloc(600 * 1024, 1));
    cache.put('k1', 'a.bin', { tag: 1 });
    fs.writeFileSync(f2, Buffer.alloc(600 * 1024, 2));
    cache.put('k2', 'b.bin', { tag: 2 });
    // k1 should have been evicted because 1.2 MiB > 1 MiB
    assert.equal(cache.get('k1'), null);
    assert.ok(cache.get('k2'));
    assert.equal(fs.existsSync(f1), false);

    fs.writeFileSync(f3, Buffer.alloc(200 * 1024, 3));
    cache.put('k3', 'c.bin', { tag: 3 });
    assert.equal(cache.getStats().entryCount, 2);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('MediaDecoderService decodes real BGM HCA (with sample loop points), ACB SE, Voice HCA, and USM movie', async (t) => {
  const resolver = createAssetResolver({ runtimeAssetsDir: RUNTIME_ASSETS });
  const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'magia-media-test-'));
  t.after(() => {
    resolver.close();
    fs.rmSync(cacheDir, { recursive: true, force: true });
  });

  const svc = new MediaDecoderService({
    resolver,
    cacheDir,
    vgmstreamPath: VGMSTREAM,
  });

  // 1. Real BGM HCA -> WAV with sample-accurate loopStart/loopEnd
  const bgm = await svc.decodeAudio('bgm', 'bgm00_system01');
  assert.ok(bgm && bgm.ok, 'BGM decode should succeed');
  assert.equal(bgm.sampleRate, 44100);
  assert.equal(bgm.loop.enabled, true);
  assert.ok(bgm.loop.endSample > bgm.loop.startSample);
  assert.equal(bgm.fromCache, false);
  assert.ok(fs.existsSync(bgm.filePath));

  // Second call hits LRU cache immediately
  const bgm2 = await svc.decodeAudio('bgm', 'bgm00_system01');
  assert.ok(bgm2 && bgm2.fromCache === true);
  assert.equal(bgm2.loop.endSample, bgm.loop.endSample);

  // 2. Real ACB SE cue 1002 -> WAV
  const se = await svc.decodeAudio('se', '1002_sys_decide_01');
  assert.ok(se && se.ok, 'SE 1002 decode should succeed');
  assert.equal(se.mime, 'audio/wav');
  assert.ok(fs.statSync(se.filePath).size > 44);

  // 3. Real Voice HCA -> WAV + hasVoice check
  assert.equal(svc.hasVoice('vo_char_1001_00_01'), true);
  assert.equal(svc.hasVoice('vo_nonexistent_999999'), false);
  const vo = await svc.decodeAudio('voice', 'vo_char_1001_00_01');
  assert.ok(vo && vo.ok, 'Voice decode should succeed');
  assert.ok(vo.durationSeconds > 0.2);

  // 4. Real character USM multipart discovery (primary first, then _1) + CRI Mana decrypt + WebM transcode
  const parts = svc.discoverCharaMovieParts('movie_1001.usm');
  assert.equal(parts[0], 'resource/movie/char/movie_1001.usm');
  assert.equal(parts[1], 'resource/movie/char/movie_1001_1.usm');
  const usmRaw = resolver.readNativeResource(parts[1]);
  assert.ok(usmRaw);
  const demuxed = demuxUsmBuffer(usmRaw.body);
  assert.ok(demuxed.videoData.length > 1024);
  assert.equal(demuxed.videoExt, '.h264');
  assert.equal(demuxed.encrypted, true);

  const movie = await svc.decodeMovie(parts[1]);
  assert.ok(movie && movie.ok, 'USM chara movie decode should succeed');
  assert.equal(movie.mime, 'video/webm');
  assert.ok(fs.statSync(movie.filePath).size > 50000);

  // 5. Real VP9 OP USM (op_movie2.usm) lossless copy to Electron-native WebM
  const opMovie = await svc.decodeMovie('resource/movie/other/op_movie2.usm');
  assert.ok(opMovie && opMovie.ok, 'USM OP movie decode should succeed');
  assert.equal(opMovie.mime, 'video/webm');
  assert.ok(fs.statSync(opMovie.filePath).size > 1000000);

  // 6. Real fullvoice lookup & decode (both with and without 'fullvoice/' prefix)
  assert.equal(svc.hasVoice('section_101707/vo_full_101707-1-10'), true);
  assert.equal(svc.hasVoice('fullvoice/section_101707/vo_full_101707-1-10'), true);
  const fullVoA = await svc.decodeAudio('voice', 'section_101707/vo_full_101707-1-10');
  assert.ok(fullVoA && fullVoA.ok, 'fullvoice decode without prefix should succeed');
  assert.ok(fullVoA.durationSeconds > 0.2);
  const fullVoB = await svc.decodeAudio('voice', 'fullvoice/section_101707/vo_full_101707-1-10');
  assert.ok(fullVoB && fullVoB.ok, 'fullvoice decode with prefix should succeed');
  assert.equal(fullVoB.fromCache, true);
});

test('MediaDecoderService supports bare .hca fallback (surround) and StoryMovieUnit 3-level movie lookup', async (t) => {
  const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'magia-media-mock-'));
  t.after(() => {
    fs.rmSync(cacheDir, { recursive: true, force: true });
  });

  const virtualFiles = new Map([
    ['resource/sound_native/surround/ambient_rain.ogg', Buffer.from('OggS-mock')],
    ['resource/sound_native/fullvoice/section_999/vo_full_999.ogg', Buffer.from('OggS-fv')],
    ['resource/sound_native/surround/bare_no_suffix.hca', Buffer.from('HCA-mock')],
    ['resource/image_native/movie/story_clip.webm', Buffer.from('WEBM-story')],
    ['resource/movie/char/story_clip.webm', Buffer.from('WEBM-char')],
    ['resource/movie/other/fallback_clip.webm', Buffer.from('WEBM-other')],
  ]);

  const queried = [];
  const mockResolver = {
    hasNativeResource(relPath) {
      queried.push(relPath);
      return virtualFiles.has(relPath);
    },
    readNativeResource(relPath) {
      queried.push(relPath);
      const body = virtualFiles.get(relPath);
      return body ? { body, sourceLayer: 'mock' } : null;
    },
  };

  const svc = new MediaDecoderService({
    resolver: mockResolver,
    cacheDir,
    vgmstreamPath: VGMSTREAM,
  });

  // fullvoice generic check
  assert.equal(svc.hasVoice('section_999/vo_full_999'), true);
  assert.equal(svc.hasVoice('fullvoice/section_999/vo_full_999'), true);
  const fv = await svc.decodeAudio('voice', 'section_999/vo_full_999');
  assert.ok(fv && fv.ok && fv.mime === 'audio/ogg');

  // surround bare .hca probing order (_hca.hca first, then .hca)
  queried.length = 0;
  try {
    await svc.decodeAudio('surround', 'bare_no_suffix');
  } catch {
    // vgmstream fails on mock HCA bytes — we only verify the lookup attempted both paths
  }
  assert.ok(queried.includes('resource/sound_native/surround/bare_no_suffix_hca.hca'));
  assert.ok(queried.includes('resource/sound_native/surround/bare_no_suffix.hca'));

  // StoryMovieUnit 3-level lookup: image_native/movie wins over movie/char and movie/other
  assert.equal(svc.hasMovie('story_clip.usm'), true);
  assert.equal(svc.hasMovie('fallback_clip.usm'), true);
  assert.equal(svc.hasMovie('missing_clip.usm'), false);
  const mov1 = await svc.decodeMovie('story_clip.usm');
  assert.ok(mov1 && mov1.ok);
  assert.equal(mov1.sourcePath, 'resource/image_native/movie/story_clip.webm');
  const mov2 = await svc.decodeMovie('fallback_clip.usm');
  assert.ok(mov2 && mov2.ok);
  assert.equal(mov2.sourcePath, 'resource/movie/other/fallback_clip.webm');
});
