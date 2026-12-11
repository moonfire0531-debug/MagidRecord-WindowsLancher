/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * 16 MiB chunked HTTP Range downloader with `.part` + `.part.state.json` resume,
 * per-chunk MD5/SHA-256 verification, automatic mirror failover & cooldown,
 * single-thread reliable mode, full-file SHA-256 + ZIP EOCD precheck,
 * 3-piece envelope extraction & JSxx/Packxx source_commit pairing lock, and atomic install.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import path from 'node:path';
import { inspectLocalPackZip } from './envelope';
import { importLocalPackFile } from './importer';
import { computeFileSha256, KNOWN_PACKS, readPackCommitMap, writePackCommit } from './inventory';
import { DEFAULT_MIRRORS, joinMirrorUrl, MirrorSelector } from './mirrors';
import { verifyManifestSignature } from './signature';
import type {
  ChunkDescriptor,
  DownloaderStateSnapshot,
  DownloadTaskStatus,
  MirrorEndpoint,
  PackDownloadProgress,
  RemotePackManifestItem,
  SignedResourceManifest,
} from './types';

export const DEFAULT_CHUNK_SIZE = 16 * 1024 * 1024; // 16 MiB
export const DEFAULT_CONCURRENCY = 3;
export const DEFAULT_CHUNK_RETRIES = 4;

interface PartStateFile {
  fileName: string;
  size: number;
  sha256: string;
  chunkSize: number;
  totalChunks: number;
  completedChunks: number[];
  updatedAtMs: number;
}

class PauseAbortError extends Error {
  constructor() {
    super('download_paused');
    this.name = 'PauseAbortError';
  }
}

class CancelAbortError extends Error {
  constructor() {
    super('download_cancelled');
    this.name = 'CancelAbortError';
  }
}

/**
 * Quick structural precheck confirming the file ends with a valid ZIP EOCD signature
 * (`0x06054b50`) without reading or decompressing the archive body.
 */
export function verifyZipStructureQuick(filePath: string): { valid: boolean; reason?: string } {
  let fd: number | null = null;
  try {
    fd = fs.openSync(filePath, 'r');
    const size = fs.fstatSync(fd).size;
    if (size < 22) {
      return { valid: false, reason: 'zip_too_small' };
    }
    const header = Buffer.alloc(4);
    fs.readSync(fd, header, 0, 4, 0);
    const sig0 = header.readUInt32LE(0);
    if (sig0 !== 0x04034b50 && sig0 !== 0x06054b50) {
      return { valid: false, reason: `invalid_zip_magic:0x${sig0.toString(16)}` };
    }
    const tailLen = Math.min(size, 65557);
    const tail = Buffer.alloc(tailLen);
    fs.readSync(fd, tail, 0, tailLen, size - tailLen);
    for (let i = tailLen - 22; i >= 0; i--) {
      if (tail.readUInt32LE(i) === 0x06054b50) {
        return { valid: true };
      }
    }
    return { valid: false, reason: 'zip_eocd_missing' };
  } catch (err) {
    return { valid: false, reason: err instanceof Error ? err.message : String(err) };
  } finally {
    if (fd !== null) {
      try {
        fs.closeSync(fd);
      } catch {
        // ignore
      }
    }
  }
}

export function buildChunkDescriptors(item: RemotePackManifestItem): ChunkDescriptor[] {
  if (item.chunks && item.chunks.length > 0) {
    return item.chunks.map((c) => ({ ...c }));
  }
  const chunkSize = Math.max(1024, item.chunkSize ?? DEFAULT_CHUNK_SIZE);
  const out: ChunkDescriptor[] = [];
  if (item.size <= 0) {
    return out;
  }
  let offset = 0;
  let index = 0;
  while (offset < item.size) {
    const size = Math.min(chunkSize, item.size - offset);
    out.push({ index, offset, size });
    offset += size;
    index += 1;
  }
  return out;
}

function fetchRangeBuffer(
  urlStr: string,
  offset: number,
  expectedSize: number,
  options: {
    timeoutMs: number;
    signal?: AbortSignal;
    onBytes?: (delta: number) => void;
  }
): Promise<{ buffer: Buffer; elapsedMs: number }> {
  return new Promise((resolve, reject) => {
    if (options.signal?.aborted) {
      reject(options.signal.reason instanceof Error ? options.signal.reason : new Error('aborted'));
      return;
    }

    const t0 = Date.now();
    let settled = false;
    let activeReq: http.ClientRequest | null = null;

    const finish = (err: Error | null, buf?: Buffer) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (options.signal) {
        options.signal.removeEventListener('abort', onAbort);
      }
      if (err) {
        reject(err);
      } else {
        resolve({ buffer: buf!, elapsedMs: Math.max(1, Date.now() - t0) });
      }
    };

    const onAbort = () => {
      if (activeReq) activeReq.destroy();
      const reason = options.signal?.reason;
      finish(reason instanceof Error ? reason : new Error('aborted'));
    };
    if (options.signal) {
      options.signal.addEventListener('abort', onAbort, { once: true });
    }

    const timer = setTimeout(() => {
      if (activeReq) activeReq.destroy();
      finish(new Error(`chunk_timeout_${options.timeoutMs}ms`));
    }, options.timeoutMs);

    const requestWithRedirect = (targetUrl: string, redirectsLeft: number) => {
      let parsed: URL;
      try {
        parsed = new URL(targetUrl);
      } catch (err) {
        finish(err instanceof Error ? err : new Error(String(err)));
        return;
      }
      const mod = parsed.protocol === 'https:' ? https : http;
      const endByte = offset + expectedSize - 1;
      const req = mod.request(
        parsed,
        {
          method: 'GET',
          headers: {
            Range: `bytes=${offset}-${endByte}`,
            'User-Agent': 'MAGIA-Windows-Downloader/1.7.7',
          },
        },
        (res) => {
          const code = res.statusCode || 0;
          if ([301, 302, 303, 307, 308].includes(code) && res.headers.location && redirectsLeft > 0) {
            res.resume();
            const nextUrl = new URL(res.headers.location, parsed).toString();
            requestWithRedirect(nextUrl, redirectsLeft - 1);
            return;
          }
          if (code !== 206 && !(code === 200 && offset === 0)) {
            res.resume();
            finish(new Error(`http_${code}`));
            return;
          }
          const parts: Buffer[] = [];
          let total = 0;
          res.on('data', (chunk: Buffer) => {
            parts.push(chunk);
            total += chunk.length;
            options.onBytes?.(chunk.length);
            if (total > expectedSize) {
              req.destroy();
              finish(new Error(`chunk_overflow:${total}>${expectedSize}`));
            }
          });
          res.on('end', () => {
            if (settled) return;
            const full = Buffer.concat(parts, total);
            if (full.length !== expectedSize) {
              finish(new Error(`chunk_size_mismatch:expected=${expectedSize},actual=${full.length}`));
              return;
            }
            finish(null, full);
          });
          res.on('error', (err) => finish(err));
        }
      );
      activeReq = req;
      req.on('error', (err) => {
        if (!settled) finish(err);
      });
      req.end();
    };

    requestWithRedirect(urlStr, 5);
  });
}

function readPartState(statePath: string): PartStateFile | null {
  if (!fs.existsSync(statePath)) return null;
  try {
    const raw = JSON.parse(fs.readFileSync(statePath, 'utf8')) as PartStateFile;
    if (
      raw &&
      typeof raw.fileName === 'string' &&
      typeof raw.size === 'number' &&
      typeof raw.sha256 === 'string' &&
      Array.isArray(raw.completedChunks)
    ) {
      return raw;
    }
    return null;
  } catch {
    return null;
  }
}

function writePartStateAtomic(statePath: string, state: PartStateFile): void {
  const tmp = `${statePath}.tmp.${process.pid}.${crypto.randomBytes(3).toString('hex')}`;
  fs.writeFileSync(tmp, JSON.stringify(state), 'utf8');
  fs.renameSync(tmp, statePath);
}

async function moveFileAtomic(srcPath: string, destPath: string): Promise<void> {
  try {
    await fs.promises.rename(srcPath, destPath);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code !== 'EXDEV') throw err;
    const tmp = `${destPath}.move.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    await fs.promises.copyFile(srcPath, tmp);
    await fs.promises.rename(tmp, destPath);
    await fs.promises.unlink(srcPath);
  }
}

export interface ChunkedDownloadOptions {
  readonly externalPacksDir: string;
  readonly stagingDir: string;
  readonly mirrorSelector: MirrorSelector;
  readonly singleThreadReliable?: boolean;
  readonly concurrency?: number;
  readonly chunkTimeoutMs?: number;
  readonly maxChunkRetries?: number;
  readonly expectedSourceCommit?: string;
  readonly skipZipStructureCheck?: boolean;
  readonly signal?: AbortSignal;
  readonly onProgress?: (progress: PackDownloadProgress) => void;
  readonly onInstalled?: (info: { fileName: string; destPath: string; bytes: number; sha256: string }) => void;
}

export interface ChunkedDownloadResult {
  readonly fileName: string;
  readonly destPath: string;
  readonly bytes: number;
  readonly sha256: string;
  readonly resumedChunks: number;
  readonly downloadedChunks: number;
  readonly usedMirrorIds: readonly string[];
}

/**
 * Downloads a single pack in verified 16 MiB chunks with `.part` resume and atomic installation.
 */
export async function downloadPackChunked(
  item: RemotePackManifestItem,
  options: ChunkedDownloadOptions
): Promise<ChunkedDownloadResult> {
  const absPacksDir = path.resolve(options.externalPacksDir);
  const absStagingDir = path.resolve(options.stagingDir);
  fs.mkdirSync(absPacksDir, { recursive: true });
  fs.mkdirSync(absStagingDir, { recursive: true });

  const chunks = buildChunkDescriptors(item);
  const totalChunks = chunks.length;
  const chunkSize = item.chunkSize ?? DEFAULT_CHUNK_SIZE;
  const partPath = path.join(absStagingDir, `${item.fileName}.part`);
  const statePath = path.join(absStagingDir, `${item.fileName}.part.state.json`);

  // Restore resumable chunk state if compatible
  const completedSet = new Set<number>();
  const existingState = readPartState(statePath);
  if (
    existingState &&
    existingState.fileName === item.fileName &&
    existingState.size === item.size &&
    existingState.sha256.toLowerCase() === item.sha256.toLowerCase() &&
    existingState.totalChunks === totalChunks &&
    fs.existsSync(partPath)
  ) {
    const st = fs.statSync(partPath);
    if (st.size === item.size) {
      for (const idx of existingState.completedChunks) {
        if (idx >= 0 && idx < totalChunks) {
          completedSet.add(idx);
        }
      }
    }
  }

  const resumedChunks = completedSet.size;
  let downloadedChunks = 0;
  let completedBytes = 0;
  for (const idx of completedSet) {
    completedBytes += chunks[idx].size;
  }

  // Ensure `.part` exists with exact target file size for random-offset chunk writes
  let fh: fs.promises.FileHandle;
  if (completedSet.size > 0 && fs.existsSync(partPath)) {
    fh = await fs.promises.open(partPath, 'r+');
  } else {
    fh = await fs.promises.open(partPath, 'w+');
    await fh.truncate(item.size);
    writePartStateAtomic(statePath, {
      fileName: item.fileName,
      size: item.size,
      sha256: item.sha256.toLowerCase(),
      chunkSize,
      totalChunks,
      completedChunks: [],
      updatedAtMs: Date.now(),
    });
  }

  const pendingIndices: number[] = [];
  for (const c of chunks) {
    if (!completedSet.has(c.index)) {
      pendingIndices.push(c.index);
    }
  }

  const inFlightBytes = new Map<number, number>();
  const usedMirrors = new Set<string>();
  let activeMirrorId: string | null = options.mirrorSelector.selectBestMirror()?.id ?? null;
  let speedBytesPerSec = 0;
  let lastSpeedSampleTime = Date.now();
  let lastSpeedSampleBytes = completedBytes;

  const emitProgress = (status: DownloadTaskStatus, error?: string) => {
    let inflight = 0;
    for (const v of inFlightBytes.values()) inflight += v;
    const totalDownloaded = Math.min(item.size, completedBytes + inflight);
    const now = Date.now();
    const dt = now - lastSpeedSampleTime;
    if (dt >= 250) {
      const db = Math.max(0, totalDownloaded - lastSpeedSampleBytes);
      speedBytesPerSec = Math.round((db * 1000) / dt);
      lastSpeedSampleTime = now;
      lastSpeedSampleBytes = totalDownloaded;
    }
    options.onProgress?.({
      fileName: item.fileName,
      status,
      downloadedBytes: totalDownloaded,
      totalBytes: item.size,
      speedBytesPerSec: status === 'downloading' ? speedBytesPerSec : 0,
      completedChunks: completedSet.size,
      totalChunks,
      mirrorId: activeMirrorId,
      error,
      updatedAtMs: now,
    });
  };

  emitProgress('downloading');

  const maxConcurrency = options.singleThreadReliable
    ? 1
    : Math.max(1, options.concurrency ?? DEFAULT_CONCURRENCY);
  const timeoutMs = options.chunkTimeoutMs ?? 30_000;
  const maxRetries = Math.max(1, options.maxChunkRetries ?? DEFAULT_CHUNK_RETRIES);

  let nextCursor = 0;
  let fatalError: Error | null = null;

  const worker = async (): Promise<void> => {
    while (!fatalError) {
      if (options.signal?.aborted) {
        fatalError =
          options.signal.reason instanceof Error
            ? options.signal.reason
            : new Error('aborted');
        return;
      }
      const pos = nextCursor++;
      if (pos >= pendingIndices.length) return;
      const chunkIndex = pendingIndices[pos];
      const chunk = chunks[chunkIndex];

      let chunkDone = false;
      let lastErr: Error | null = null;
      const triedMirrorsThisChunk = new Set<string>();

      for (let attempt = 0; attempt < maxRetries; attempt++) {
        if (options.signal?.aborted) {
          fatalError =
            options.signal.reason instanceof Error
              ? options.signal.reason
              : new Error('aborted');
          return;
        }
        const mirror =
          options.mirrorSelector.selectBestMirror(
            triedMirrorsThisChunk.size < options.mirrorSelector.getMirrorHealthList().length
              ? triedMirrorsThisChunk
              : undefined
          ) ?? options.mirrorSelector.selectBestMirror();

        if (!mirror) {
          lastErr = new Error('no_mirror_configured');
          break;
        }

        activeMirrorId = mirror.id;
        usedMirrors.add(mirror.id);
        const url = joinMirrorUrl(mirror.baseUrl, item.urlPath);
        inFlightBytes.set(chunkIndex, 0);

        try {
          const { buffer, elapsedMs } = await fetchRangeBuffer(url, chunk.offset, chunk.size, {
            timeoutMs,
            signal: options.signal,
            onBytes: (delta) => {
              inFlightBytes.set(chunkIndex, (inFlightBytes.get(chunkIndex) ?? 0) + delta);
              emitProgress('downloading');
            },
          });

          // Verify per-chunk hash BEFORE writing to `.part`
          if (chunk.md5) {
            const actualMd5 = crypto.createHash('md5').update(buffer).digest('hex');
            if (actualMd5 !== chunk.md5.toLowerCase()) {
              throw new Error(`chunk_${chunkIndex}_md5_mismatch:expected=${chunk.md5},actual=${actualMd5}`);
            }
          }
          if (chunk.sha256) {
            const actualSha = crypto.createHash('sha256').update(buffer).digest('hex');
            if (actualSha !== chunk.sha256.toLowerCase()) {
              throw new Error(`chunk_${chunkIndex}_sha256_mismatch`);
            }
          }

          // Write verified chunk at its exact offset in `.part` and commit `.part.state.json`
          await fh.write(buffer, 0, buffer.length, chunk.offset);
          inFlightBytes.delete(chunkIndex);
          completedSet.add(chunkIndex);
          completedBytes += chunk.size;
          downloadedChunks += 1;

          const chunkSpeed = Math.round((buffer.length * 1000) / elapsedMs);
          options.mirrorSelector.reportSuccess(mirror.id, chunkSpeed);

          writePartStateAtomic(statePath, {
            fileName: item.fileName,
            size: item.size,
            sha256: item.sha256.toLowerCase(),
            chunkSize,
            totalChunks,
            completedChunks: Array.from(completedSet).sort((a, b) => a - b),
            updatedAtMs: Date.now(),
          });
          emitProgress('downloading');
          chunkDone = true;
          break;
        } catch (err) {
          inFlightBytes.delete(chunkIndex);
          if (options.signal?.aborted) {
            fatalError =
              options.signal.reason instanceof Error
                ? options.signal.reason
                : new Error('aborted');
            return;
          }
          const errorObj = err instanceof Error ? err : new Error(String(err));
          lastErr = errorObj;
          triedMirrorsThisChunk.add(mirror.id);
          options.mirrorSelector.reportFailure(mirror.id, errorObj.message);
        }
      }

      if (!chunkDone) {
        fatalError = lastErr ?? new Error(`chunk_${chunkIndex}_failed`);
        return;
      }
    }
  };

  try {
    const workers: Promise<void>[] = [];
    const workerCount = Math.min(maxConcurrency, Math.max(1, pendingIndices.length));
    for (let i = 0; i < workerCount; i++) {
      workers.push(worker());
    }
    await Promise.all(workers);
    await fh.sync();
  } finally {
    await fh.close();
  }

  if (fatalError) {
    throw fatalError;
  }

  // Full-file SHA-256 + ZIP structural precheck
  emitProgress('verifying');
  const actualSha = await computeFileSha256(partPath);
  if (actualSha.toLowerCase() !== item.sha256.toLowerCase()) {
    // Discard corrupt `.part` & state so a retry starts cleanly
    try {
      fs.unlinkSync(partPath);
      if (fs.existsSync(statePath)) fs.unlinkSync(statePath);
    } catch {
      // ignore
    }
    throw new Error(`pack_sha256_mismatch:${item.fileName}:expected=${item.sha256},actual=${actualSha}`);
  }

  if (!options.skipZipStructureCheck) {
    const zipCheck = verifyZipStructureQuick(partPath);
    if (!zipCheck.valid) {
      throw new Error(`pack_zip_corrupt:${item.fileName}:${zipCheck.reason}`);
    }
  }

  // Check if downloaded artifact is a 3-piece JSxx/Packxx envelope or a direct pack
  let finalDestPath = path.join(absPacksDir, item.fileName);
  let finalFileName = item.fileName;
  let finalBytes = item.size;
  let finalSha = actualSha;

  const inspection = inspectLocalPackZip(partPath);
  if (inspection.kind === 'js-envelope' || inspection.kind === 'pack-envelope') {
    const imported = await importLocalPackFile(partPath, absPacksDir, {
      expectedSourceCommit: options.expectedSourceCommit ?? item.sourceCommit,
    });
    finalDestPath = imported.destPath;
    finalFileName = imported.importedFileName;
    finalBytes = imported.bytes;
    finalSha = imported.sha256;
    try {
      if (fs.existsSync(partPath)) fs.unlinkSync(partPath);
    } catch {
      // ignore
    }
  } else {
    // Enforce JSxx <-> Packxx pairing lock if sourceCommit is declared
    if (item.sourceCommit) {
      if (options.expectedSourceCommit && item.sourceCommit !== options.expectedSourceCommit) {
        throw new Error(
          `source_commit_mismatch:${item.fileName}=${item.sourceCommit},expected=${options.expectedSourceCommit}`
        );
      }
      const existingCommits = readPackCommitMap(absPacksDir);
      const peer =
        item.fileName === 'cn_js_delta_v2.zip'
          ? 'cn_offline_delta.zip'
          : item.fileName === 'cn_offline_delta.zip'
            ? 'cn_js_delta_v2.zip'
            : null;
      if (peer && existingCommits[peer] && existingCommits[peer] !== item.sourceCommit) {
        if (options.expectedSourceCommit !== item.sourceCommit) {
          throw new Error(
            `pack_pairing_lock_conflict:${item.fileName}(${item.sourceCommit})!=${peer}(${existingCommits[peer]})`
          );
        }
      }
    }

    await moveFileAtomic(partPath, finalDestPath);
    if (item.sourceCommit) {
      writePackCommit(absPacksDir, item.fileName, item.sourceCommit);
    }
  }

  try {
    if (fs.existsSync(statePath)) fs.unlinkSync(statePath);
  } catch {
    // ignore
  }

  emitProgress('completed');
  options.onInstalled?.({
    fileName: finalFileName,
    destPath: finalDestPath,
    bytes: finalBytes,
    sha256: finalSha,
  });

  return {
    fileName: finalFileName,
    destPath: finalDestPath,
    bytes: finalBytes,
    sha256: finalSha,
    resumedChunks,
    downloadedChunks,
    usedMirrorIds: Array.from(usedMirrors),
  };
}

export interface ResourceDownloadManagerOptions {
  readonly externalPacksDir: string;
  readonly stagingDir: string;
  readonly mirrors?: readonly MirrorEndpoint[];
  readonly manifest?: SignedResourceManifest | null;
  readonly manifestPublicKeyPem?: string;
  readonly onStateChanged?: (snapshot: DownloaderStateSnapshot) => void;
  readonly onPackInstalled?: (info: { fileName: string; destPath: string; bytes: number; sha256: string }) => void;
}

function getDiskFreeBytes(targetDir: string): number | null {
  try {
    fs.mkdirSync(targetDir, { recursive: true });
    const statfs = fs.statfsSync(targetDir);
    return Number(statfs.bavail) * Number(statfs.bsize);
  } catch {
    return null;
  }
}

/**
 * Stateful download queue manager powering the Launcher Download Wizard UI.
 * Supports mirror racing/switching, single-thread reliable toggle, pause/resume/cancel,
 * single-pack re-download, and RSA-SHA256 / Ed25519 manifest signature verification.
 */
export class ResourceDownloadManager {
  public readonly externalPacksDir: string;
  public readonly stagingDir: string;
  public readonly mirrorSelector: MirrorSelector;

  private readonly manifestPublicKeyPem?: string;
  private readonly onStateChanged?: (snapshot: DownloaderStateSnapshot) => void;
  private readonly onPackInstalled?: (info: { fileName: string; destPath: string; bytes: number; sha256: string }) => void;

  private manifest: SignedResourceManifest | null = null;
  private singleThreadReliable = false;
  private running = false;
  private paused = false;
  private activeAbort: AbortController | null = null;
  private queue: string[] = [];
  private tasks = new Map<string, PackDownloadProgress>();
  private lastError?: string;
  private lastEmitMs = 0;

  constructor(options: ResourceDownloadManagerOptions) {
    this.externalPacksDir = path.resolve(options.externalPacksDir);
    this.stagingDir = path.resolve(options.stagingDir);
    this.mirrorSelector = new MirrorSelector(options.mirrors ?? DEFAULT_MIRRORS);
    this.manifestPublicKeyPem = options.manifestPublicKeyPem;
    this.onStateChanged = options.onStateChanged;
    this.onPackInstalled = options.onPackInstalled;

    this.initDefaultTasks();
    if (options.manifest) {
      this.setManifest(options.manifest);
    }
  }

  private initDefaultTasks(): void {
    const now = Date.now();
    for (const desc of KNOWN_PACKS) {
      if (!this.tasks.has(desc.fileName)) {
        this.tasks.set(desc.fileName, {
          fileName: desc.fileName,
          status: 'idle',
          downloadedBytes: 0,
          totalBytes: 0,
          speedBytesPerSec: 0,
          completedChunks: 0,
          totalChunks: 0,
          mirrorId: null,
          updatedAtMs: now,
        });
      }
    }
  }

  public setMirrors(mirrors: readonly MirrorEndpoint[]): void {
    this.mirrorSelector.setMirrors(mirrors);
    this.emit(true);
  }

  public setManifest(manifest: SignedResourceManifest, options?: { skipVerify?: boolean }): void {
    if (!options?.skipVerify && this.manifestPublicKeyPem) {
      const check = verifyManifestSignature(manifest, this.manifestPublicKeyPem);
      if (!check.valid) {
        this.lastError = `manifest_signature_invalid:${check.reason ?? 'unknown'}`;
        this.emit(true);
        throw new Error(this.lastError);
      }
    }
    this.manifest = manifest;
    this.lastError = undefined;
    const now = Date.now();
    for (const pack of manifest.packs) {
      const prev = this.tasks.get(pack.fileName);
      const chunks = buildChunkDescriptors(pack);
      this.tasks.set(pack.fileName, {
        fileName: pack.fileName,
        status: prev?.status ?? 'idle',
        downloadedBytes: prev?.downloadedBytes ?? 0,
        totalBytes: pack.size,
        speedBytesPerSec: prev?.speedBytesPerSec ?? 0,
        completedChunks: prev?.completedChunks ?? 0,
        totalChunks: chunks.length,
        mirrorId: prev?.mirrorId ?? null,
        error: prev?.error,
        updatedAtMs: now,
      });
    }
    this.emit(true);
  }

  public setSingleThreadReliable(enabled: boolean): DownloaderStateSnapshot {
    this.singleThreadReliable = Boolean(enabled);
    return this.emit(true);
  }

  public setPreferredMirror(mirrorId: string | null): DownloaderStateSnapshot {
    this.mirrorSelector.setPreferredMirror(mirrorId);
    return this.emit(true);
  }

  public async probeMirrors(probePath?: string): Promise<DownloaderStateSnapshot> {
    this.lastError = undefined;
    try {
      await this.mirrorSelector.raceMirrors(probePath ?? this.manifest?.probePath);
    } catch (err) {
      this.lastError = err instanceof Error ? err.message : String(err);
    }
    return this.emit(true);
  }

  public getSnapshot(): DownloaderStateSnapshot {
    const active = this.mirrorSelector.selectBestMirror();
    return {
      running: this.running,
      paused: this.paused,
      singleThreadReliable: this.singleThreadReliable,
      activeMirrorId: active?.id ?? null,
      preferredMirrorId: this.mirrorSelector.getPreferredMirrorId(),
      mirrors: this.mirrorSelector.getMirrorHealthList(),
      tasks: Array.from(this.tasks.values()),
      manifestVersion: this.manifest?.version ?? null,
      manifestConfigured: Boolean(this.manifest && this.manifest.packs.length > 0),
      diskFreeBytes: getDiskFreeBytes(this.externalPacksDir),
      lastError: this.lastError,
    };
  }

  private emit(force = false): DownloaderStateSnapshot {
    const snap = this.getSnapshot();
    const now = Date.now();
    if (force || now - this.lastEmitMs >= 150) {
      this.lastEmitMs = now;
      this.onStateChanged?.(snap);
    }
    return snap;
  }

  public startDownloads(fileNames?: readonly string[]): DownloaderStateSnapshot {
    if (!this.manifest || this.manifest.packs.length === 0) {
      this.lastError = '尚未配置在线资源清单（请先配置镜像源清单或使用本地 ZIP 导入）。';
      return this.emit(true);
    }
    const manifestMap = new Map(this.manifest.packs.map((p) => [p.fileName, p]));
    const requested =
      fileNames && fileNames.length > 0
        ? fileNames.filter((n) => manifestMap.has(n))
        : this.manifest.packs.map((p) => p.fileName);

    const now = Date.now();
    for (const name of requested) {
      if (!this.queue.includes(name)) {
        this.queue.push(name);
      }
      const pack = manifestMap.get(name)!;
      const prev = this.tasks.get(name);
      this.tasks.set(name, {
        fileName: name,
        status: 'queued',
        downloadedBytes: prev?.status === 'paused' ? prev.downloadedBytes : 0,
        totalBytes: pack.size,
        speedBytesPerSec: 0,
        completedChunks: prev?.status === 'paused' ? prev.completedChunks : 0,
        totalChunks: buildChunkDescriptors(pack).length,
        mirrorId: prev?.mirrorId ?? null,
        error: undefined,
        updatedAtMs: now,
      });
    }

    this.paused = false;
    this.lastError = undefined;
    if (!this.running) {
      void this.drainQueue();
    }
    return this.emit(true);
  }

  public pauseDownloads(): DownloaderStateSnapshot {
    if (!this.running) {
      this.paused = true;
      return this.emit(true);
    }
    this.paused = true;
    this.activeAbort?.abort(new PauseAbortError());
    return this.emit(true);
  }

  public resumeDownloads(): DownloaderStateSnapshot {
    if (!this.manifest) {
      return this.emit(true);
    }
    this.paused = false;
    this.lastError = undefined;
    // Re-queue any paused tasks
    for (const task of this.tasks.values()) {
      if (task.status === 'paused' && !this.queue.includes(task.fileName)) {
        this.queue.push(task.fileName);
      }
    }
    if (!this.running && this.queue.length > 0) {
      void this.drainQueue();
    }
    return this.emit(true);
  }

  public cancelDownloads(): DownloaderStateSnapshot {
    this.paused = false;
    this.queue.length = 0;
    this.activeAbort?.abort(new CancelAbortError());
    const now = Date.now();
    for (const [name, task] of this.tasks.entries()) {
      if (task.status === 'queued' || task.status === 'downloading' || task.status === 'paused') {
        this.tasks.set(name, { ...task, status: 'cancelled', speedBytesPerSec: 0, updatedAtMs: now });
      }
    }
    return this.emit(true);
  }

  public retryPack(fileName: string, options?: { clearPart?: boolean }): DownloaderStateSnapshot {
    if (options?.clearPart) {
      const partPath = path.join(this.stagingDir, `${fileName}.part`);
      const statePath = path.join(this.stagingDir, `${fileName}.part.state.json`);
      try {
        if (fs.existsSync(partPath)) fs.unlinkSync(partPath);
        if (fs.existsSync(statePath)) fs.unlinkSync(statePath);
      } catch {
        // ignore
      }
    }
    return this.startDownloads([fileName]);
  }

  private async drainQueue(): Promise<void> {
    if (this.running) return;
    this.running = true;
    this.emit(true);

    try {
      const manifestMap = new Map((this.manifest?.packs ?? []).map((p) => [p.fileName, p]));
      while (this.queue.length > 0 && !this.paused) {
        const fileName = this.queue.shift()!;
        const pack = manifestMap.get(fileName);
        if (!pack) continue;

        const abort = new AbortController();
        this.activeAbort = abort;

        try {
          await downloadPackChunked(pack, {
            externalPacksDir: this.externalPacksDir,
            stagingDir: this.stagingDir,
            mirrorSelector: this.mirrorSelector,
            singleThreadReliable: this.singleThreadReliable,
            expectedSourceCommit: this.manifest?.sourceCommit,
            signal: abort.signal,
            onProgress: (prog) => {
              this.tasks.set(fileName, prog);
              this.emit(false);
            },
            onInstalled: (info) => {
              this.onPackInstalled?.(info);
            },
          });
        } catch (err) {
          const prev = this.tasks.get(fileName);
          if (err instanceof PauseAbortError || this.paused) {
            this.queue.unshift(fileName);
            if (prev) {
              this.tasks.set(fileName, {
                ...prev,
                status: 'paused',
                speedBytesPerSec: 0,
                updatedAtMs: Date.now(),
              });
            }
            break;
          }
          if (err instanceof CancelAbortError) {
            if (prev) {
              this.tasks.set(fileName, {
                ...prev,
                status: 'cancelled',
                speedBytesPerSec: 0,
                updatedAtMs: Date.now(),
              });
            }
            break;
          }
          const msg = err instanceof Error ? err.message : String(err);
          this.lastError = msg;
          if (prev) {
            this.tasks.set(fileName, {
              ...prev,
              status: 'failed',
              speedBytesPerSec: 0,
              error: msg,
              updatedAtMs: Date.now(),
            });
          }
        } finally {
          if (this.activeAbort === abort) {
            this.activeAbort = null;
          }
        }
        this.emit(true);
      }
    } finally {
      this.running = false;
      this.emit(true);
    }
  }
}
