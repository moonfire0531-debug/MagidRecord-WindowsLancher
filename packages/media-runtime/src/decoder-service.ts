/* SPDX-License-Identifier: GPL-3.0-only */
import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import type { AssetResolver } from '@magia/web-middleware';
import { DiskLruMediaCache } from './lru-cache';
import { resolveSeCueId } from './se-table';
import type {
  AudioLoopInfo,
  AudioTrackKind,
  DecodedAudioResult,
  DecodedMovieResult,
  MediaCacheStats,
} from './types';
import { demuxUsmBuffer } from './usm-demuxer';

const execFileAsync = promisify(execFile);

export interface MediaDecoderServiceOptions {
  readonly resolver: AssetResolver;
  readonly cacheDir: string;
  readonly vgmstreamPath: string;
  readonly ffmpegPath?: string;
  readonly maxCacheBytes?: number;
}

interface VgmstreamMetaJson {
  sampleRate?: number;
  channels?: number;
  numberOfSamples?: number;
  loopingInfo?: { start?: number; end?: number } | null;
}

function sha1Short(input: string): string {
  return crypto.createHash('sha1').update(input).digest('hex').slice(0, 16);
}

function sanitizeKey(raw: string): string {
  return String(raw || '')
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\/+/, '');
}

const GENERIC_AUDIO_EXTS: ReadonlyArray<{ ext: string; mime: string }> = [
  { ext: '.ogg', mime: 'audio/ogg' },
  { ext: '.wav', mime: 'audio/wav' },
  { ext: '.mp3', mime: 'audio/mpeg' },
];

const GENERIC_VIDEO_EXTS: ReadonlyArray<{ ext: string; mime: string }> = [
  { ext: '.mp4', mime: 'video/mp4' },
  { ext: '.webm', mime: 'video/webm' },
];

export class MediaDecoderService {
  private readonly resolver: AssetResolver;
  private readonly cache: DiskLruMediaCache;
  private readonly cacheDir: string;
  private readonly vgmstreamPath: string;
  private readonly ffmpegPath: string;
  private readonly inFlightAudio = new Map<string, Promise<DecodedAudioResult | null>>();
  private readonly inFlightMovie = new Map<string, Promise<DecodedMovieResult | null>>();
  private acbDiskPath: string | null = null;

  constructor(options: MediaDecoderServiceOptions) {
    this.resolver = options.resolver;
    this.cacheDir = path.resolve(options.cacheDir);
    this.vgmstreamPath = path.resolve(options.vgmstreamPath);
    this.ffmpegPath = options.ffmpegPath || 'ffmpeg';
    this.cache = new DiskLruMediaCache(this.cacheDir, options.maxCacheBytes ?? 1024 * 1024 * 1024);
    fs.mkdirSync(path.join(this.cacheDir, 'audio'), { recursive: true });
    fs.mkdirSync(path.join(this.cacheDir, 'video'), { recursive: true });
  }

  public getCacheStats(): MediaCacheStats {
    return this.cache.getStats();
  }

  public resolveCachedFilePath(relPath: string): string | null {
    return this.cache.resolveFilePath(relPath);
  }

  /**
   * Checks whether a voice asset exists in VFS (supports generic overrides + primary/fallback `.hca`,
   * including `voice/`, `fullvoice/`, and `sound_native/` relative keys).
   */
  public hasVoice(voiceName: string): boolean {
    const clean = sanitizeKey(voiceName);
    if (!clean) return false;
    const base = clean.endsWith('_hca.hca')
      ? clean.slice(0, -8)
      : clean.endsWith('.hca')
        ? clean.slice(0, -4)
        : clean;
    const dirs = [
      'resource/sound_native/voice',
      'resource/sound_native/fullvoice',
      'resource/sound_native',
    ];
    for (const dir of dirs) {
      for (const g of GENERIC_AUDIO_EXTS) {
        if (this.resolver.hasNativeResource(`${dir}/${base}${g.ext}`)) return true;
      }
    }
    for (const dir of dirs) {
      if (this.resolver.hasNativeResource(`${dir}/${base}_hca.hca`)) return true;
      if (this.resolver.hasNativeResource(`${dir}/${base}.hca`)) return true;
    }
    return false;
  }

  /**
   * Discovers character movie sequence per T3 `361` (`web::SceneCommand::pushSceneMovieChar` +
   * `MovieSceneLayer::RegistCharaMovieList`):
   * 1. First pushes the primary clip `<prefixed>` (e.g. `resource/movie/char/movie_1001.usm`),
   * 2. Then appends sequential continuation parts `<stem>_1.usm`, `<stem>_2.usm`, ...
   */
  public discoverCharaMovieParts(rawInput: string): string[] {
    const clean = sanitizeKey(rawInput);
    if (!clean) return [];
    const prefixed = clean.startsWith('resource/') ? clean : `resource/movie/char/${clean}`;
    const stem = prefixed.endsWith('.usm') ? prefixed.slice(0, -4) : prefixed;
    const primaryUsm = prefixed.endsWith('.usm') ? prefixed : `${stem}.usm`;

    // Allow generic .webm/.mp4 override for expansion packs
    for (const g of GENERIC_VIDEO_EXTS) {
      if (this.resolver.hasNativeResource(`${stem}${g.ext}`)) {
        return [`${stem}${g.ext}`];
      }
    }

    const parts: string[] = [];
    if (this.resolver.hasNativeResource(primaryUsm)) {
      parts.push(primaryUsm);
    }
    for (let i = 1; i <= 32; i++) {
      const candidate = `${stem}_${i}.usm`;
      if (this.resolver.hasNativeResource(candidate)) {
        parts.push(candidate);
      } else {
        break;
      }
    }
    return parts;
  }

  private buildMovieCandidates(clean: string): string[] {
    const candidates: string[] = [clean];
    if (!clean.startsWith('resource/')) {
      // StoryMovieUnit 3-level search order: image_native/movie -> movie/char -> movie/other
      candidates.push(`resource/image_native/movie/${clean}`);
      candidates.push(`resource/movie/char/${clean}`);
      candidates.push(`resource/movie/other/${clean}`);
    }
    return candidates;
  }

  public hasMovie(rawPath: string): boolean {
    const clean = sanitizeKey(rawPath);
    if (!clean) return false;
    const candidates = this.buildMovieCandidates(clean);
    for (const cand of candidates) {
      const stem = cand.endsWith('.usm') ? cand.slice(0, -4) : cand;
      for (const g of GENERIC_VIDEO_EXTS) {
        if (this.resolver.hasNativeResource(`${stem}${g.ext}`)) return true;
      }
      if (this.resolver.hasNativeResource(cand)) return true;
      if (!cand.endsWith('.usm') && this.resolver.hasNativeResource(`${cand}.usm`)) return true;
    }
    return false;
  }

  public async decodeAudio(track: AudioTrackKind, rawKey: string): Promise<DecodedAudioResult | null> {
    const cleanKey = sanitizeKey(rawKey);
    if (!cleanKey) return null;

    const flightKey = `${track}:${cleanKey}`;
    const existing = this.inFlightAudio.get(flightKey);
    if (existing) return existing;

    const task = this.decodeAudioInternal(track, cleanKey).finally(() => {
      this.inFlightAudio.delete(flightKey);
    });
    this.inFlightAudio.set(flightKey, task);
    return task;
  }

  private async decodeAudioInternal(
    track: AudioTrackKind,
    cleanKey: string
  ): Promise<DecodedAudioResult | null> {
    if (track === 'se') {
      return this.decodeSeCue(cleanKey);
    }

    const base = cleanKey.endsWith('_hca.hca')
      ? cleanKey.slice(0, -8)
      : cleanKey.endsWith('.hca')
        ? cleanKey.slice(0, -4)
        : cleanKey;
    const dirMap: Record<Exclude<AudioTrackKind, 'se'>, readonly string[]> = {
      bgm: ['resource/sound_native/bgm'],
      voice: [
        'resource/sound_native/voice',
        'resource/sound_native/fullvoice',
        'resource/sound_native',
      ],
      jingle: ['resource/sound_native/jingle'],
      surround: ['resource/sound_native/surround'],
    };
    const dirs = dirMap[track];

    // 1. Check generic formats first (.ogg / .wav / .mp3) for expansion pack compatibility
    for (const dir of dirs) {
      for (const g of GENERIC_AUDIO_EXTS) {
        const candidate = `${dir}/${base}${g.ext}`;
        const hit = this.resolver.readNativeResource(candidate);
        if (hit) {
          const cacheKey = `audio:generic:${candidate}`;
          const cached = this.cache.get(cacheKey);
          if (cached) {
            return {
              ok: true,
              track,
              key: cleanKey,
              cacheRelPath: cached.relPath,
              filePath: cached.filePath,
              mime: g.mime,
              sampleRate: Number(cached.meta.sampleRate || 44100),
              channels: Number(cached.meta.channels || 2),
              numberOfSamples: Number(cached.meta.numberOfSamples || 0),
              durationSeconds: Number(cached.meta.durationSeconds || 0),
              loop: (cached.meta.loop as AudioLoopInfo) || {
                enabled: track === 'bgm',
                startSample: 0,
                endSample: 0,
                startSeconds: 0,
                endSeconds: 0,
              },
              fromCache: true,
              sourceLayer: hit.sourceLayer,
            };
          }
          const relPath = `audio/${track}_${sha1Short(candidate)}${g.ext}`;
          const outPath = path.join(this.cacheDir, relPath);
          fs.writeFileSync(outPath, hit.body);
          const loop: AudioLoopInfo = {
            enabled: track === 'bgm',
            startSample: 0,
            endSample: 0,
            startSeconds: 0,
            endSeconds: 0,
          };
          this.cache.put(cacheKey, relPath, { sampleRate: 44100, channels: 2, loop });
          return {
            ok: true,
            track,
            key: cleanKey,
            cacheRelPath: relPath,
            filePath: outPath,
            mime: g.mime,
            sampleRate: 44100,
            channels: 2,
            numberOfSamples: 0,
            durationSeconds: 0,
            loop,
            fromCache: false,
            sourceLayer: hit.sourceLayer,
          };
        }
      }
    }

    // 2. Locate CRIWARE .hca asset (try both _hca.hca and bare .hca for surround/fullvoice compatibility)
    let hcaPath = '';
    let hcaHit: { body: Buffer; sourceLayer: string } | null = null;
    for (const dir of dirs) {
      for (const candidate of [`${dir}/${base}_hca.hca`, `${dir}/${base}.hca`]) {
        const hit = this.resolver.readNativeResource(candidate);
        if (hit) {
          hcaPath = candidate;
          hcaHit = hit;
          break;
        }
      }
      if (hcaHit) break;
    }
    if (!hcaHit) return null;

    const cacheKey = `audio:hca:${hcaPath}`;
    const cached = this.cache.get(cacheKey);
    if (cached) {
      return {
        ok: true,
        track,
        key: cleanKey,
        cacheRelPath: cached.relPath,
        filePath: cached.filePath,
        mime: 'audio/wav',
        sampleRate: Number(cached.meta.sampleRate || 44100),
        channels: Number(cached.meta.channels || 2),
        numberOfSamples: Number(cached.meta.numberOfSamples || 0),
        durationSeconds: Number(cached.meta.durationSeconds || 0),
        loop: cached.meta.loop as AudioLoopInfo,
        fromCache: true,
        sourceLayer: hcaHit.sourceLayer,
      };
    }

    const tmpHca = path.join(os.tmpdir(), `magia-hca-${process.pid}-${sha1Short(hcaPath)}-${Date.now()}.hca`);
    const relPath = `audio/${track}_${sha1Short(hcaPath)}.wav`;
    const outPath = path.join(this.cacheDir, relPath);
    const tmpWav = `${outPath}.tmp.${process.pid}`;

    try {
      fs.writeFileSync(tmpHca, hcaHit.body);
      const meta = await this.probeVgmstreamMeta(tmpHca);
      // `-i` disables vgmstream loop expansion so we obtain the clean 1-pass PCM buffer
      // and drive exact sample-accurate looping in WebAudio AudioBufferSourceNode.
      await execFileAsync(this.vgmstreamPath, ['-i', '-o', tmpWav, tmpHca], { windowsHide: true });
      fs.renameSync(tmpWav, outPath);

      const sampleRate = meta.sampleRate || 44100;
      const channels = meta.channels || 2;
      const numberOfSamples = meta.numberOfSamples || 0;
      const durationSeconds = sampleRate > 0 ? numberOfSamples / sampleRate : 0;
      const loopEnabled = Boolean(meta.loopingInfo && typeof meta.loopingInfo.end === 'number' && meta.loopingInfo.end > 0);
      const startSample = loopEnabled ? Number(meta.loopingInfo?.start || 0) : 0;
      const endSample = loopEnabled ? Number(meta.loopingInfo?.end || 0) : 0;
      const loop: AudioLoopInfo = {
        enabled: loopEnabled,
        startSample,
        endSample,
        startSeconds: sampleRate > 0 ? startSample / sampleRate : 0,
        endSeconds: sampleRate > 0 ? endSample / sampleRate : 0,
      };

      this.cache.put(cacheKey, relPath, {
        sampleRate,
        channels,
        numberOfSamples,
        durationSeconds,
        loop,
      });

      return {
        ok: true,
        track,
        key: cleanKey,
        cacheRelPath: relPath,
        filePath: outPath,
        mime: 'audio/wav',
        sampleRate,
        channels,
        numberOfSamples,
        durationSeconds,
        loop,
        fromCache: false,
        sourceLayer: hcaHit.sourceLayer,
      };
    } finally {
      try {
        if (fs.existsSync(tmpHca)) fs.unlinkSync(tmpHca);
      } catch {}
      try {
        if (fs.existsSync(tmpWav)) fs.unlinkSync(tmpWav);
      } catch {}
    }
  }

  private ensureAcbOnDisk(): string | null {
    if (this.acbDiskPath && fs.existsSync(this.acbDiskPath)) {
      return this.acbDiskPath;
    }
    const acbRel = 'resource/sound_native/se/magireco.acb';
    const hit = this.resolver.readNativeResource(acbRel);
    if (!hit) return null;
    const dst = path.join(this.cacheDir, 'audio', '_magireco.acb');
    if (!fs.existsSync(dst) || fs.statSync(dst).size !== hit.body.length) {
      fs.writeFileSync(dst, hit.body);
    }
    this.acbDiskPath = dst;
    return dst;
  }

  private async decodeSeCue(rawSe: string): Promise<DecodedAudioResult | null> {
    const cueId = resolveSeCueId(rawSe);
    if (cueId < 0) return null;

    const cacheKey = `audio:se:cue_${cueId}`;
    const cached = this.cache.get(cacheKey);
    if (cached) {
      return {
        ok: true,
        track: 'se',
        key: rawSe,
        cacheRelPath: cached.relPath,
        filePath: cached.filePath,
        mime: 'audio/wav',
        sampleRate: Number(cached.meta.sampleRate || 44100),
        channels: Number(cached.meta.channels || 2),
        numberOfSamples: Number(cached.meta.numberOfSamples || 0),
        durationSeconds: Number(cached.meta.durationSeconds || 0),
        loop: (cached.meta.loop as AudioLoopInfo) || {
          enabled: false,
          startSample: 0,
          endSample: 0,
          startSeconds: 0,
          endSeconds: 0,
        },
        fromCache: true,
        sourceLayer: 'acb:magireco.acb',
      };
    }

    const acbPath = this.ensureAcbOnDisk();
    if (!acbPath) return null;

    const subsong = String(cueId + 1); // vgmstream uses 1-based subsong index
    const relPath = `audio/se_cue_${cueId}.wav`;
    const outPath = path.join(this.cacheDir, relPath);
    const tmpWav = `${outPath}.tmp.${process.pid}`;

    try {
      const meta = await this.probeVgmstreamMeta(acbPath, subsong);
      await execFileAsync(this.vgmstreamPath, ['-s', subsong, '-i', '-o', tmpWav, acbPath], {
        windowsHide: true,
      });
      fs.renameSync(tmpWav, outPath);

      const sampleRate = meta.sampleRate || 44100;
      const channels = meta.channels || 2;
      const numberOfSamples = meta.numberOfSamples || 0;
      const durationSeconds = sampleRate > 0 ? numberOfSamples / sampleRate : 0;
      const loop: AudioLoopInfo = {
        enabled: false,
        startSample: 0,
        endSample: 0,
        startSeconds: 0,
        endSeconds: 0,
      };

      this.cache.put(cacheKey, relPath, {
        sampleRate,
        channels,
        numberOfSamples,
        durationSeconds,
        loop,
      });

      return {
        ok: true,
        track: 'se',
        key: rawSe,
        cacheRelPath: relPath,
        filePath: outPath,
        mime: 'audio/wav',
        sampleRate,
        channels,
        numberOfSamples,
        durationSeconds,
        loop,
        fromCache: false,
        sourceLayer: 'acb:magireco.acb',
      };
    } finally {
      try {
        if (fs.existsSync(tmpWav)) fs.unlinkSync(tmpWav);
      } catch {}
    }
  }

  public async decodeMovie(rawPath: string): Promise<DecodedMovieResult | null> {
    const clean = sanitizeKey(rawPath);
    if (!clean) return null;
    const existing = this.inFlightMovie.get(clean);
    if (existing) return existing;

    const task = this.decodeMovieInternal(clean).finally(() => {
      this.inFlightMovie.delete(clean);
    });
    this.inFlightMovie.set(clean, task);
    return task;
  }

  private async decodeMovieInternal(clean: string): Promise<DecodedMovieResult | null> {
    const candidates = this.buildMovieCandidates(clean);

    // 1. Generic .mp4/.webm override check (expansion packs)
    for (const cand of candidates) {
      const stem = cand.endsWith('.usm') ? cand.slice(0, -4) : cand;
      for (const g of GENERIC_VIDEO_EXTS) {
        const gp = `${stem}${g.ext}`;
        const hit = this.resolver.readNativeResource(gp);
        if (hit) {
          const cacheKey = `movie:generic:${gp}`;
          const cached = this.cache.get(cacheKey);
          if (cached) {
            return {
              ok: true,
              sourcePath: gp,
              cacheRelPath: cached.relPath,
              filePath: cached.filePath,
              mime: g.mime,
              hasCuePoint: false,
              encrypted: false,
              fromCache: true,
              sourceLayer: hit.sourceLayer,
            };
          }
          const relPath = `video/mov_${sha1Short(gp)}${g.ext}`;
          const outPath = path.join(this.cacheDir, relPath);
          fs.writeFileSync(outPath, hit.body);
          this.cache.put(cacheKey, relPath, { hasCuePoint: false, encrypted: false });
          return {
            ok: true,
            sourcePath: gp,
            cacheRelPath: relPath,
            filePath: outPath,
            mime: g.mime,
            hasCuePoint: false,
            encrypted: false,
            fromCache: false,
            sourceLayer: hit.sourceLayer,
          };
        }
      }
    }

    // 2. Locate CRIWARE .usm asset
    let sourcePath = '';
    let usmHit: { body: Buffer; sourceLayer: string } | null = null;
    for (const cand of candidates) {
      const tries = cand.endsWith('.usm') ? [cand] : [cand, `${cand}.usm`];
      for (const target of tries) {
        const hit = this.resolver.readNativeResource(target);
        if (hit) {
          sourcePath = target;
          usmHit = hit;
          break;
        }
      }
      if (usmHit) break;
    }
    if (!usmHit) return null;

    // Output Electron-native WebM (VP9 copy for .ivf / VP8 transcode for .h264 + Opus audio),
    // because official prebuilt Electron ships open-source Chromium codecs without H.264/AAC.
    const cacheKey = `movie:usm:webm2:${sourcePath}`;
    const cached = this.cache.get(cacheKey);
    if (cached) {
      return {
        ok: true,
        sourcePath,
        cacheRelPath: cached.relPath,
        filePath: cached.filePath,
        mime: 'video/webm',
        hasCuePoint: Boolean(cached.meta.hasCuePoint),
        encrypted: Boolean(cached.meta.encrypted),
        fromCache: true,
        sourceLayer: usmHit.sourceLayer,
      };
    }

    const demuxed = demuxUsmBuffer(usmHit.body);
    if (demuxed.videoData.length === 0) return null;

    const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'magia-usm-'));
    const videoTmp = path.join(workDir, `video${demuxed.videoExt}`);
    const audioRawTmp = path.join(workDir, `audio${demuxed.audioExt || '.adx'}`);
    const audioWavTmp = path.join(workDir, 'audio.wav');
    const relPath = `video/mov_${sha1Short(sourcePath)}_v2.webm`;
    const outPath = path.join(this.cacheDir, relPath);
    const tmpWebm = `${outPath}.tmp.${process.pid}.webm`;

    try {
      fs.writeFileSync(videoTmp, demuxed.videoData);
      let hasDecodedAudio = false;
      if (demuxed.audioData.length > 0 && demuxed.audioExt) {
        fs.writeFileSync(audioRawTmp, demuxed.audioData);
        try {
          await execFileAsync(this.vgmstreamPath, ['-i', '-o', audioWavTmp, audioRawTmp], {
            windowsHide: true,
          });
          hasDecodedAudio = fs.existsSync(audioWavTmp) && fs.statSync(audioWavTmp).size > 44;
        } catch {
          hasDecodedAudio = false;
        }
      }

      const ffArgs: string[] = ['-y', '-loglevel', 'error'];
      if (demuxed.videoExt === '.h264') {
        ffArgs.push('-f', 'h264');
      }
      ffArgs.push('-i', videoTmp);
      if (hasDecodedAudio) {
        ffArgs.push('-i', audioWavTmp);
      }

      if (demuxed.videoExt === '.ivf') {
        // VP9 IVF streams (OP/ED/story movies) remux losslessly into WebM in <1s
        ffArgs.push('-c:v', 'copy');
      } else {
        // H.264 / MPEG streams transcode quickly to Electron-native VP8 WebM
        ffArgs.push(
          '-c:v',
          'libvpx',
          '-deadline',
          'realtime',
          '-cpu-used',
          '8',
          '-threads',
          '8',
          '-crf',
          '10',
          '-b:v',
          '4M',
          '-pix_fmt',
          'yuv420p'
        );
      }
      if (hasDecodedAudio) {
        ffArgs.push('-c:a', 'libopus', '-b:a', '160k', '-shortest');
      } else {
        ffArgs.push('-an');
      }
      ffArgs.push(tmpWebm);

      await execFileAsync(this.ffmpegPath, ffArgs, { windowsHide: true });
      fs.renameSync(tmpWebm, outPath);

      this.cache.put(cacheKey, relPath, {
        hasCuePoint: demuxed.hasCuePoint,
        encrypted: demuxed.encrypted,
      });

      return {
        ok: true,
        sourcePath,
        cacheRelPath: relPath,
        filePath: outPath,
        mime: 'video/webm',
        hasCuePoint: demuxed.hasCuePoint,
        encrypted: demuxed.encrypted,
        fromCache: false,
        sourceLayer: usmHit.sourceLayer,
      };
    } finally {
      try {
        fs.rmSync(workDir, { recursive: true, force: true });
      } catch {}
      try {
        if (fs.existsSync(tmpWebm)) fs.unlinkSync(tmpWebm);
      } catch {}
    }
  }

  private async probeVgmstreamMeta(filePath: string, subsong?: string): Promise<VgmstreamMetaJson> {
    const args = subsong ? ['-s', subsong, '-m', '-I', filePath] : ['-m', '-I', filePath];
    const { stdout } = await execFileAsync(this.vgmstreamPath, args, { windowsHide: true });
    try {
      return JSON.parse(stdout) as VgmstreamMetaJson;
    } catch {
      return {};
    }
  }
}
