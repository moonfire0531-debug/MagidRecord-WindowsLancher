/* SPDX-License-Identifier: GPL-3.0-only */
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import zlib from 'node:zlib';
import { crc32 } from '@magia/slot-store';

const execFileAsync = promisify(execFile);

export type DiagnosticGranularity = 'summary' | 'full';
export type DiagnosticLevel = 'DEBUG' | 'INFO' | 'WARN' | 'ERROR' | 'FATAL';
export type DiagnosticSource =
  | 'MAIN'
  | 'LAUNCHER'
  | 'GAME'
  | 'NAV'
  | 'API'
  | 'CMD'
  | 'HTTP'
  | 'MEDIA'
  | 'CAPTURE'
  | 'SAVE_EDITOR'
  | 'STORY_STUDIO'
  | string;

export interface DiagnosticSettings {
  recordingEnabled: boolean;
  granularity: DiagnosticGranularity;
  autoScreenshotOnError: boolean;
  replayBufferEnabled: boolean;
  recordAudio: boolean;
  alwaysOnTop: boolean;
}

export const DEFAULT_DIAGNOSTIC_SETTINGS: Readonly<DiagnosticSettings> = {
  recordingEnabled: true,
  granularity: 'summary',
  autoScreenshotOnError: true,
  replayBufferEnabled: false,
  recordAudio: true,
  alwaysOnTop: false,
};

export function normalizeDiagnosticSettings(
  raw?: Partial<DiagnosticSettings> | null
): DiagnosticSettings {
  return {
    recordingEnabled:
      typeof raw?.recordingEnabled === 'boolean'
        ? raw.recordingEnabled
        : DEFAULT_DIAGNOSTIC_SETTINGS.recordingEnabled,
    granularity: raw?.granularity === 'full' ? 'full' : 'summary',
    autoScreenshotOnError:
      typeof raw?.autoScreenshotOnError === 'boolean'
        ? raw.autoScreenshotOnError
        : DEFAULT_DIAGNOSTIC_SETTINGS.autoScreenshotOnError,
    replayBufferEnabled:
      typeof raw?.replayBufferEnabled === 'boolean'
        ? raw.replayBufferEnabled
        : DEFAULT_DIAGNOSTIC_SETTINGS.replayBufferEnabled,
    recordAudio:
      typeof raw?.recordAudio === 'boolean'
        ? raw.recordAudio
        : DEFAULT_DIAGNOSTIC_SETTINGS.recordAudio,
    alwaysOnTop:
      typeof raw?.alwaysOnTop === 'boolean'
        ? raw.alwaysOnTop
        : DEFAULT_DIAGNOSTIC_SETTINGS.alwaysOnTop,
  };
}

export interface DiagnosticLogOptions {
  readonly diagnosticsDir: string;
  readonly initialSettings?: Partial<DiagnosticSettings>;
  readonly maxSegmentBytes?: number;
  readonly maxTotalLogBytes?: number;
  readonly pruneTargetLogBytes?: number;
  readonly flushIntervalMs?: number;
  readonly maxScreenshotFiles?: number;
  readonly maxScreenshotBytes?: number;
  readonly maxRecordingBytes?: number;
  readonly autoScreenshotThrottleMs?: number;
  readonly ffmpegPath?: string;
  readonly now?: () => number;
  readonly onSettingsChanged?: (settings: DiagnosticSettings) => void;
  readonly onStateChanged?: () => void;
  readonly onAutoScreenshotRequested?: (info: {
    level: DiagnosticLevel;
    source: string;
    message: string;
  }) => void;
}

export interface LastErrorAnchor {
  readonly sessionPrefix: string;
  readonly segmentFile: string;
  readonly timestamp: string;
  readonly line: string;
}

export interface CaptureFileEntry {
  readonly fileName: string;
  readonly fullPath: string;
  readonly bytes: number;
  readonly mtimeMs: number;
  readonly kind: 'screenshot' | 'recording';
  readonly reason?: string;
}

export interface DiagnosticStats {
  readonly logBytes: number;
  readonly logFiles: number;
  readonly screenshotBytes: number;
  readonly screenshotFiles: number;
  readonly recordingBytes: number;
  readonly recordingFiles: number;
  readonly currentSessionPrefix: string;
  readonly previousSessionPrefix: string | null;
  readonly lastError: LastErrorAnchor | null;
}

export interface DiagnosticViewResult {
  readonly view: 'current' | 'last-error' | 'previous';
  readonly sessionPrefix: string | null;
  readonly files: string[];
  readonly totalBytes: number;
  readonly truncated: boolean;
  readonly text: string;
}

export interface HttpLogEvent {
  readonly method: string;
  readonly pathname: string;
  readonly status: number;
  readonly durationMs: number;
  readonly sourceLayer?: string;
  readonly appliedPatches?: readonly string[];
  readonly fallback?: boolean;
  readonly mediaInfo?: string;
}

export interface ApiLogEvent {
  readonly method: string;
  readonly url: string;
  readonly status: number;
  readonly durationMs: number;
  readonly resultCode?: string;
  readonly errorCode?: string;
  readonly errorTxt?: string;
  readonly responsePreview?: string;
}

export interface CommandAuditInput {
  readonly code: number;
  readonly name: string;
  readonly payloadRaw: string;
  readonly handled: boolean;
  readonly internal: boolean;
}

const MAX_LINE_CHARS = 4096;
const DEFAULT_MAX_SEGMENT_BYTES = 1 * 1024 * 1024; // 1 MiB
const DEFAULT_MAX_TOTAL_LOG_BYTES = 50 * 1024 * 1024; // 50 MiB
const DEFAULT_PRUNE_TARGET_LOG_BYTES = 48 * 1024 * 1024; // 48 MiB
const DEFAULT_FLUSH_INTERVAL_MS = 500;
const DEFAULT_MAX_SCREENSHOT_FILES = 100;
const DEFAULT_MAX_SCREENSHOT_BYTES = 200 * 1024 * 1024; // 200 MiB
const DEFAULT_MAX_RECORDING_BYTES = 500 * 1024 * 1024; // 500 MiB
const DEFAULT_AUTO_SCREENSHOT_THROTTLE_MS = 5000;

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

function pad3(n: number): string {
  if (n < 10) return `00${n}`;
  if (n < 100) return `0${n}`;
  return String(n);
}

export function formatFileTimestamp(ms: number): string {
  const d = new Date(ms);
  return (
    `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}-` +
    `${pad2(d.getHours())}${pad2(d.getMinutes())}${pad2(d.getSeconds())}-${pad3(d.getMilliseconds())}`
  );
}

/**
 * Redacts privacy-sensitive fields from any diagnostic log / snapshot string:
 * - URL `?query` strings (preserving route hash `#/...`)
 * - Bearer tokens
 * - Authorization / Cookie / Set-Cookie / Token / Password / Secret / API key values
 * - Windows & macOS user profile directory names (`C:\Users\<name>\`, `C:\\Users\\<name>\\`, `C:/Users/<name>/`, `/Users/<name>/`)
 */
export function scrubDiagnosticText(input: string): string {
  let out = String(input ?? '');
  if (!out) return '';

  // 1. URL query parameters (http(s)://..., file:///..., /path/..., #/route..., or file.ext?...)
  out = out.replace(
    /((?:https?:\/\/|file:\/\/\/)[^\s"'`<>)}\]#?]+|(?:^|[\s"'`(=,\[{])(?:#\/|\/)[A-Za-z0-9_.\-/%~]+|\b[A-Za-z0-9_.\-]+\.(?:html|js|css|json|png|webm|svg|php|api))\?(?!\[redacted\](?:$|[\s"'`<>)}\]#]))[^\s"'`<>)}\]#]+/g,
    '$1?[redacted]'
  );

  // 2. Bearer tokens
  out = out.replace(/\bBearer\s+(?!\[redacted\])[A-Za-z0-9\-._~+/=]{4,}/gi, 'Bearer [redacted]');

  // 3. JSON / quoted key-value sensitive secrets
  out = out.replace(
    /(["'])(authorization|set-cookie|cookie|access_token|refresh_token|id_token|token|password|passwd|secret|api_key|apikey)\1(\s*:\s*)(["'])(?:\\.|[^"'\\])*\4/gi,
    '$1$2$1$3$4[redacted]$4'
  );

  // 4. Unquoted header / key=value / key: value sensitive secrets
  out = out.replace(
    /\b(authorization|set-cookie|cookie|access_token|refresh_token|id_token|token|password|passwd|secret|api_key|apikey)\b(\s*[:=]\s*)((?:\[redacted\]|[^"'\r\n,;}\]])+)/gi,
    (_m, key: string, sep: string, val: string) => {
      const trimmed = val.trim();
      if (trimmed === '[redacted]' || trimmed === 'true' || trimmed === 'false') {
        return `${key}${sep}${val}`;
      }
      return `${key}${sep}[redacted]`;
    }
  );

  // 5. Windows & Unix user directory names (idempotent across multiple scrub passes)
  const redactUserSegment = (match: string, prefix: string, user: string): string =>
    user === '[user]' ? match : `${prefix}[user]`;
  out = out.replace(/([A-Za-z]:\\\\Users\\\\)([^\\/\s"'`<>|,;(){}]+)/gi, redactUserSegment);
  out = out.replace(/([A-Za-z]:\\Users\\)([^\\/\s"'`<>|,;(){}]+)/gi, redactUserSegment);
  out = out.replace(/([A-Za-z]:\/Users\/)([^\\/\s"'`<>|,;(){}]+)/gi, redactUserSegment);
  out = out.replace(/((?:^|[\s"'`(=,\[{/])\/Users\/)([^\\/\s"'`<>|,;(){}]+)/gi, redactUserSegment);

  return out;
}

function atomicWriteText(filePath: string, content: string): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.tmp.${process.pid}.${Math.random().toString(16).slice(2, 8)}`;
  fs.writeFileSync(tmp, content, 'utf8');
  fs.renameSync(tmp, filePath);
}

function safeReadTrimmed(filePath: string): string | null {
  try {
    if (!fs.existsSync(filePath)) return null;
    const raw = fs.readFileSync(filePath, 'utf8').trim();
    return raw || null;
  } catch {
    return null;
  }
}

export interface DiagnosticZipEntryInput {
  readonly name: string;
  readonly data: Buffer;
  readonly compress: boolean;
  readonly mtimeMs?: number;
}

const FORBIDDEN_SAVE_PATH_PATTERNS: readonly RegExp[] = [
  /(^|\/)(slots?|saves?|slots-smoke)\//i,
  /(^|\/)(manifest|preferences|storyData|battleStart|battleSend)\.json$/i,
  /(^|\/)(storage|indexeddb|leveldb|localstorage)/i,
  /\.(sav|sqlite|sqlite3|db)$/i,
];

export function isForbiddenSavePath(entryName: string): boolean {
  const norm = String(entryName || '').replace(/\\/g, '/').replace(/^\/+/, '');
  if (!norm || norm.includes('..') || norm.includes('\0')) return true;
  return FORBIDDEN_SAVE_PATH_PATTERNS.some((re) => re.test(norm));
}

function toDosTimeDate(ms: number): { time: number; date: number } {
  const d = new Date(Number.isFinite(ms) ? ms : Date.now());
  const year = Math.max(1980, Math.min(2107, d.getFullYear()));
  const month = d.getMonth() + 1;
  const day = d.getDate();
  const hours = d.getHours();
  const minutes = d.getMinutes();
  const seconds = Math.floor(d.getSeconds() / 2);
  const time = ((hours & 0x1f) << 11) | ((minutes & 0x3f) << 5) | (seconds & 0x1f);
  const date = (((year - 1980) & 0x7f) << 9) | ((month & 0x0f) << 5) | (day & 0x1f);
  return { time, date };
}

/**
 * Pure TypeScript, zero-dependency ZIP archive writer for diagnostic debug bundles.
 * - Uses DEFLATE (method 8) for text/JSON entries, STORE (method 0) for PNG/WebM media entries.
 * - Sets UTF-8 general purpose bit flag (0x0800) for all filenames.
 * - Enforces privacy guard forbidding save-data paths.
 */
export function buildDiagnosticZip(entries: readonly DiagnosticZipEntryInput[]): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  const seen = new Set<string>();
  let offset = 0;

  for (const entry of entries) {
    const cleanName = entry.name.replace(/\\/g, '/').replace(/^\/+/, '');
    if (isForbiddenSavePath(cleanName)) {
      throw new Error(`Refused to pack forbidden save/unsafe path in diagnostic bundle: ${cleanName}`);
    }
    if (seen.has(cleanName)) {
      throw new Error(`Duplicate diagnostic zip entry: ${cleanName}`);
    }
    seen.add(cleanName);

    const nameBuf = Buffer.from(cleanName, 'utf8');
    const plain = entry.data;
    const method = entry.compress ? 8 : 0;
    const payload = entry.compress ? zlib.deflateRawSync(plain, { level: 6 }) : plain;
    const entryCrc = crc32(plain);
    const flags = 0x0800; // UTF-8 filename flag
    const { time, date } = toDosTimeDate(entry.mtimeMs ?? Date.now());

    // Local File Header (30 + nameLen)
    const lfh = Buffer.alloc(30 + nameBuf.length);
    lfh.writeUInt32LE(0x04034b50, 0);
    lfh.writeUInt16LE(20, 4);
    lfh.writeUInt16LE(flags, 6);
    lfh.writeUInt16LE(method, 8);
    lfh.writeUInt16LE(time, 10);
    lfh.writeUInt16LE(date, 12);
    lfh.writeUInt32LE(entryCrc, 14);
    lfh.writeUInt32LE(payload.length, 18);
    lfh.writeUInt32LE(plain.length, 22);
    lfh.writeUInt16LE(nameBuf.length, 26);
    lfh.writeUInt16LE(0, 28);
    nameBuf.copy(lfh, 30);

    // Central Directory Header (46 + nameLen)
    const cdh = Buffer.alloc(46 + nameBuf.length);
    cdh.writeUInt32LE(0x02014b50, 0);
    cdh.writeUInt16LE(20, 4);
    cdh.writeUInt16LE(20, 6);
    cdh.writeUInt16LE(flags, 8);
    cdh.writeUInt16LE(method, 10);
    cdh.writeUInt16LE(time, 12);
    cdh.writeUInt16LE(date, 14);
    cdh.writeUInt32LE(entryCrc, 16);
    cdh.writeUInt32LE(payload.length, 20);
    cdh.writeUInt32LE(plain.length, 24);
    cdh.writeUInt16LE(nameBuf.length, 28);
    cdh.writeUInt16LE(0, 30);
    cdh.writeUInt16LE(0, 32);
    cdh.writeUInt16LE(0, 34);
    cdh.writeUInt16LE(0, 36);
    cdh.writeUInt32LE(0, 38);
    cdh.writeUInt32LE(offset, 42);
    nameBuf.copy(cdh, 46);

    localParts.push(lfh, payload);
    centralParts.push(cdh);
    offset += lfh.length + payload.length;
  }

  const centralBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralBuf, eocd]);
}

export interface ParsedDiagnosticZipEntry {
  readonly name: string;
  readonly method: number;
  readonly flags: number;
  readonly crc: number;
  readonly compressedSize: number;
  readonly uncompressedSize: number;
  readonly data: Buffer;
}

/**
 * Verifies and unpacks a ZIP generated by buildDiagnosticZip (supports UTF-8 names, STORE & DEFLATE).
 */
export function readDiagnosticZipEntries(buf: Buffer): Map<string, ParsedDiagnosticZipEntry> {
  if (buf.length < 22) throw new Error('zip_too_small');
  const eocdPos = buf.length - 22;
  if (buf.readUInt32LE(eocdPos) !== 0x06054b50) throw new Error('zip_missing_eocd');
  const count = buf.readUInt16LE(eocdPos + 10);
  const centralSize = buf.readUInt32LE(eocdPos + 12);
  const centralOffset = buf.readUInt32LE(eocdPos + 16);
  if (centralOffset + centralSize !== eocdPos) throw new Error('zip_bad_central_bounds');

  const out = new Map<string, ParsedDiagnosticZipEntry>();
  let pos = centralOffset;
  for (let i = 0; i < count; i++) {
    if (pos + 46 > eocdPos) throw new Error('zip_truncated_central');
    if (buf.readUInt32LE(pos) !== 0x02014b50) throw new Error('zip_bad_central_sig');
    const flags = buf.readUInt16LE(pos + 8);
    const method = buf.readUInt16LE(pos + 10);
    const crc = buf.readUInt32LE(pos + 16);
    const compressedSize = buf.readUInt32LE(pos + 20);
    const uncompressedSize = buf.readUInt32LE(pos + 24);
    const nameLen = buf.readUInt16LE(pos + 28);
    const extraLen = buf.readUInt16LE(pos + 30);
    const commentLen = buf.readUInt16LE(pos + 32);
    const localOffset = buf.readUInt32LE(pos + 42);
    const name = buf.subarray(pos + 46, pos + 46 + nameLen).toString('utf8');
    pos += 46 + nameLen + extraLen + commentLen;

    if (buf.readUInt32LE(localOffset) !== 0x04034b50) throw new Error('zip_bad_local_sig');
    const lNameLen = buf.readUInt16LE(localOffset + 26);
    const lExtraLen = buf.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + lNameLen + lExtraLen;
    const rawComp = buf.subarray(dataStart, dataStart + compressedSize);
    const plain = method === 0 ? Buffer.from(rawComp) : zlib.inflateRawSync(rawComp);
    if (plain.length !== uncompressedSize || crc32(plain) !== crc) {
      throw new Error(`zip_crc_mismatch:${name}`);
    }
    out.set(name, {
      name,
      method,
      flags,
      crc,
      compressedSize,
      uncompressedSize,
      data: plain,
    });
  }
  return out;
}

interface ActiveRecordingStream {
  readonly sessionId: string;
  readonly fileName: string;
  readonly fullPath: string;
  readonly fd: number;
  readonly startedAt: number;
  readonly audio: boolean;
  readonly route: string;
  bytesWritten: number;
}

export class DiagnosticLogService {
  public readonly diagnosticsDir: string;
  public readonly logsDir: string;
  public readonly screenshotsDir: string;
  public readonly recordingsDir: string;
  public readonly replayTmpDir: string;

  private settings: DiagnosticSettings;
  private readonly maxSegmentBytes: number;
  private readonly maxTotalLogBytes: number;
  private readonly pruneTargetLogBytes: number;
  private readonly flushIntervalMs: number;
  private readonly maxScreenshotFiles: number;
  private readonly maxScreenshotBytes: number;
  private readonly maxRecordingBytes: number;
  private readonly autoScreenshotThrottleMs: number;
  private readonly ffmpegPath: string;
  private readonly nowFn: () => number;

  private readonly onSettingsChanged?: (settings: DiagnosticSettings) => void;
  private readonly onStateChanged?: () => void;
  private readonly onAutoScreenshotRequested?: (info: {
    level: DiagnosticLevel;
    source: string;
    message: string;
  }) => void;

  private readonly currentSessionPrefix: string;
  private previousSessionPrefix: string | null = null;
  private lastErrorAnchor: LastErrorAnchor | null = null;
  private currentSegmentIndex = 1;
  private currentSegmentFile: string;
  private currentSegmentBytes = 0;

  private pendingLines: string[] = [];
  private flushTimer: NodeJS.Timeout | null = null;
  private flushQueue: Promise<void> = Promise.resolve();
  private closed = false;

  private unreadErrorCount = 0;
  private lastAutoScreenshotAt = -Infinity;
  private suppressAutoScreenshot = false;

  // High-frequency command 6 (touchMove) coalescing in full mode
  private foldedTouchMoves = 0;
  private lastTouchMoveFlushAt = 0;

  // Active manual recordings & replay segments
  private readonly activeRecordings = new Map<string, ActiveRecordingStream>();
  private replaySegments: Array<{ segIndex: number; filePath: string; bytes: number; savedAt: number }> = [];

  constructor(options: DiagnosticLogOptions) {
    this.diagnosticsDir = path.resolve(options.diagnosticsDir);
    this.logsDir = path.join(this.diagnosticsDir, 'logs');
    this.screenshotsDir = path.join(this.diagnosticsDir, 'screenshots');
    this.recordingsDir = path.join(this.diagnosticsDir, 'recordings');
    this.replayTmpDir = path.join(this.recordingsDir, '.replay-tmp');

    fs.mkdirSync(this.logsDir, { recursive: true });
    fs.mkdirSync(this.screenshotsDir, { recursive: true });
    fs.mkdirSync(this.recordingsDir, { recursive: true });
    fs.mkdirSync(this.replayTmpDir, { recursive: true });

    this.settings = normalizeDiagnosticSettings(options.initialSettings);
    this.maxSegmentBytes = options.maxSegmentBytes ?? DEFAULT_MAX_SEGMENT_BYTES;
    this.maxTotalLogBytes = options.maxTotalLogBytes ?? DEFAULT_MAX_TOTAL_LOG_BYTES;
    this.pruneTargetLogBytes =
      options.pruneTargetLogBytes ??
      Math.min(DEFAULT_PRUNE_TARGET_LOG_BYTES, Math.floor(this.maxTotalLogBytes * 0.96));
    this.flushIntervalMs = options.flushIntervalMs ?? DEFAULT_FLUSH_INTERVAL_MS;
    this.maxScreenshotFiles = options.maxScreenshotFiles ?? DEFAULT_MAX_SCREENSHOT_FILES;
    this.maxScreenshotBytes = options.maxScreenshotBytes ?? DEFAULT_MAX_SCREENSHOT_BYTES;
    this.maxRecordingBytes = options.maxRecordingBytes ?? DEFAULT_MAX_RECORDING_BYTES;
    this.autoScreenshotThrottleMs =
      options.autoScreenshotThrottleMs ?? DEFAULT_AUTO_SCREENSHOT_THROTTLE_MS;
    this.ffmpegPath = options.ffmpegPath || 'ffmpeg';
    this.nowFn = options.now || (() => Date.now());
    this.onSettingsChanged = options.onSettingsChanged;
    this.onStateChanged = options.onStateChanged;
    this.onAutoScreenshotRequested = options.onAutoScreenshotRequested;

    // Rotate .current-session -> .previous-session
    const curMetaPath = path.join(this.logsDir, '.current-session');
    const prevMetaPath = path.join(this.logsDir, '.previous-session');
    const lastErrMetaPath = path.join(this.logsDir, '.last-error');

    const prevCurrent = safeReadTrimmed(curMetaPath);
    if (prevCurrent) {
      this.previousSessionPrefix = prevCurrent;
      try {
        atomicWriteText(prevMetaPath, prevCurrent);
      } catch {
        // ignore
      }
    } else {
      this.previousSessionPrefix = safeReadTrimmed(prevMetaPath);
    }

    // Load persisted .last-error anchor
    const rawLastErr = safeReadTrimmed(lastErrMetaPath);
    if (rawLastErr) {
      try {
        const parsed = JSON.parse(rawLastErr) as Partial<LastErrorAnchor>;
        if (parsed && typeof parsed.segmentFile === 'string' && typeof parsed.sessionPrefix === 'string') {
          this.lastErrorAnchor = {
            sessionPrefix: parsed.sessionPrefix,
            segmentFile: parsed.segmentFile,
            timestamp: String(parsed.timestamp || ''),
            line: String(parsed.line || ''),
          };
        }
      } catch {
        // ignore corrupted metadata
      }
    }

    // Allocate unique session prefix
    const stamp = formatFileTimestamp(this.nowFn());
    let candidate = `session-${stamp}`;
    if (candidate === this.previousSessionPrefix) {
      candidate = `${candidate}-${process.pid}`;
    }
    this.currentSessionPrefix = candidate;
    this.currentSegmentIndex = 1;
    this.currentSegmentFile = this.segmentFileName(this.currentSegmentIndex);
    this.currentSegmentBytes = 0;

    try {
      atomicWriteText(curMetaPath, this.currentSessionPrefix);
    } catch {
      // ignore
    }

    // Clean stale temp replay chunks from crashed prior sessions
    this.cleanReplayTmpFiles();
  }

  private segmentFileName(index: number): string {
    return `${this.currentSessionPrefix}-${pad3(index)}.log`;
  }

  public getSettings(): DiagnosticSettings {
    return { ...this.settings };
  }

  public updateSettings(patch: Partial<DiagnosticSettings>): DiagnosticSettings {
    const next = normalizeDiagnosticSettings({ ...this.settings, ...patch });
    this.settings = next;
    try {
      this.onSettingsChanged?.({ ...next });
    } catch {
      // ignore
    }
    try {
      this.onStateChanged?.();
    } catch {
      // ignore
    }
    return { ...next };
  }

  public setSuppressAutoScreenshot(suppress: boolean): void {
    this.suppressAutoScreenshot = Boolean(suppress);
  }

  public getUnreadErrorCount(): number {
    return this.unreadErrorCount;
  }

  public clearUnreadErrors(): number {
    this.unreadErrorCount = 0;
    try {
      this.onStateChanged?.();
    } catch {
      // ignore
    }
    return 0;
  }

  public getCurrentSessionPrefix(): string {
    return this.currentSessionPrefix;
  }

  public getPreviousSessionPrefix(): string | null {
    return this.previousSessionPrefix;
  }

  public getLastErrorAnchor(): LastErrorAnchor | null {
    return this.lastErrorAnchor ? { ...this.lastErrorAnchor } : null;
  }

  public canTriggerAutoScreenshot(nowMs = this.nowFn()): boolean {
    if (this.suppressAutoScreenshot) return false;
    if (!this.settings.autoScreenshotOnError) return false;
    return nowMs - this.lastAutoScreenshotAt >= this.autoScreenshotThrottleMs;
  }

  public markAutoScreenshotTriggered(nowMs = this.nowFn()): void {
    this.lastAutoScreenshotAt = nowMs;
  }

  /**
   * Core unified log entry point.
   * Format: `[ISO时间] [LEVEL] [SOURCE] message` (lines > 4096 chars truncated with ` [truncated]`).
   */
  public log(
    level: DiagnosticLevel,
    source: DiagnosticSource,
    message: string,
    opts?: { detail?: DiagnosticGranularity; skipAutoScreenshot?: boolean }
  ): boolean {
    if (this.closed) return false;
    const isErr = level === 'ERROR' || level === 'FATAL';
    const isWarn = level === 'WARN';

    if (!this.settings.recordingEnabled) {
      if (isErr) {
        this.unreadErrorCount += 1;
        this.onStateChanged?.();
      }
      return false;
    }

    const requiredDetail: DiagnosticGranularity = opts?.detail ?? 'summary';
    if (!isErr && !isWarn && requiredDetail === 'full' && this.settings.granularity !== 'full') {
      return false;
    }

    const nowMs = this.nowFn();
    const iso = new Date(nowMs).toISOString();
    const singleLine = String(message ?? '')
      .replace(/\r\n|\r|\n/g, ' ↵ ')
      .trim();
    const scrubbed = scrubDiagnosticText(singleLine);
    let formatted = `[${iso}] [${level}] [${source}] ${scrubbed}`;
    if (formatted.length > MAX_LINE_CHARS) {
      formatted = `${formatted.slice(0, MAX_LINE_CHARS)} [truncated]`;
    }

    this.pendingLines.push(formatted);

    if (isErr) {
      this.unreadErrorCount += 1;
      this.flushSync();
      this.recordLastErrorAnchor(iso, formatted);
      this.onStateChanged?.();

      if (!opts?.skipAutoScreenshot && this.canTriggerAutoScreenshot(nowMs)) {
        this.markAutoScreenshotTriggered(nowMs);
        try {
          this.onAutoScreenshotRequested?.({ level, source, message: scrubbed });
        } catch {
          // ignore
        }
      }
    } else {
      this.scheduleFlush();
    }
    return true;
  }

  public logConsole(
    source: DiagnosticSource,
    level: string,
    message: string,
    sourceId?: string,
    lineNumber?: number
  ): boolean {
    const low = String(level || 'info').toLowerCase();
    const loc = sourceId ? ` (${sourceId}:${lineNumber ?? 0})` : '';
    const text = `${message}${loc}`;
    if (low === 'error') {
      return this.log('ERROR', source, text, { detail: 'summary' });
    }
    if (low === 'warning' || low === 'warn') {
      return this.log('WARN', source, text, { detail: 'summary' });
    }
    const diagLevel: DiagnosticLevel = low === 'debug' || low === 'verbose' ? 'DEBUG' : 'INFO';
    return this.log(diagLevel, source, text, { detail: 'full' });
  }

  public logApi(ev: ApiLogEvent): boolean {
    const isError = ev.status >= 400 || ev.resultCode === 'error' || Boolean(ev.errorCode);
    const errPart =
      ev.errorCode || ev.errorTxt
        ? ` errorCode=${ev.errorCode || '-'} errorTxt=${ev.errorTxt || '-'}`
        : '';
    if (isError) {
      return this.log(
        'ERROR',
        'API',
        `${ev.method} ${ev.url} -> ${ev.status} (${ev.durationMs}ms)${errPart}`,
        { detail: 'summary' }
      );
    }
    const preview =
      this.settings.granularity === 'full' && ev.responsePreview
        ? ` ${ev.responsePreview}`
        : '';
    return this.log(
      'INFO',
      'API',
      `${ev.method} ${ev.url} -> ${ev.status} (${ev.durationMs}ms)${preview}`,
      { detail: 'summary' }
    );
  }

  public logCommand(cmd: CommandAuditInput): boolean {
    // High-frequency touchMove (6): never in summary, folded in full mode
    if (cmd.code === 6) {
      if (this.settings.granularity !== 'full' || !this.settings.recordingEnabled) {
        return false;
      }
      this.foldedTouchMoves += 1;
      const nowMs = this.nowFn();
      if (nowMs - this.lastTouchMoveFlushAt < 2000) {
        return false;
      }
      const count = this.foldedTouchMoves;
      this.foldedTouchMoves = 0;
      this.lastTouchMoveFlushAt = nowMs;
      return this.log('DEBUG', 'CMD', `cmd=6 (${cmd.name}) folded=${count}`, { detail: 'full' });
    }

    // Touch begin/end/cancel (5, 7, 8): skipped in summary, logged in full
    if (cmd.code === 5 || cmd.code === 7 || cmd.code === 8) {
      return this.log('DEBUG', 'CMD', `cmd=${cmd.code} (${cmd.name})`, { detail: 'full' });
    }

    const internalTag = cmd.internal ? ' [internal]' : '';
    const unhandledTag = cmd.handled ? '' : ' [unhandled]';
    if (this.settings.granularity === 'full') {
      const preview = cmd.payloadRaw
        ? ` payload=${cmd.payloadRaw.length > 512 ? `${cmd.payloadRaw.slice(0, 512)}...[truncated]` : cmd.payloadRaw}`
        : '';
      return this.log(
        'INFO',
        'CMD',
        `cmd=${cmd.code} (${cmd.name})${internalTag}${unhandledTag}${preview}`,
        { detail: 'summary' }
      );
    }
    return this.log(
      'INFO',
      'CMD',
      `cmd=${cmd.code} (${cmd.name})${internalTag}${unhandledTag}`,
      { detail: 'summary' }
    );
  }

  public logHttp(ev: HttpLogEvent): boolean {
    const is5xx = ev.status >= 500;
    const is4xx = ev.status >= 400 && ev.status < 500;
    const patchesPart =
      ev.appliedPatches && ev.appliedPatches.length > 0
        ? ` patches=[${ev.appliedPatches.join(',')}]`
        : '';
    const layerPart = ev.sourceLayer ? ` layer=${ev.sourceLayer}` : '';
    const mediaPart = ev.mediaInfo ? ` ${ev.mediaInfo}` : '';
    const fallbackPart = ev.fallback ? ' [fallback]' : '';
    const msg = `${ev.method} ${ev.pathname} -> ${ev.status} (${ev.durationMs}ms)${layerPart}${patchesPart}${mediaPart}${fallbackPart}`;

    if (is5xx) {
      return this.log('ERROR', 'HTTP', msg, { detail: 'summary' });
    }
    if (is4xx || ev.fallback) {
      return this.log('WARN', 'HTTP', msg, { detail: 'summary' });
    }
    return this.log('DEBUG', 'HTTP', msg, { detail: 'full' });
  }

  public logNav(message: string): boolean {
    return this.log('INFO', 'NAV', message, { detail: 'summary' });
  }

  public logMedia(level: DiagnosticLevel, message: string, fullOnly = false): boolean {
    return this.log(level, 'MEDIA', message, { detail: fullOnly ? 'full' : 'summary' });
  }

  public logCapture(message: string): boolean {
    return this.log('INFO', 'CAPTURE', message, { detail: 'summary', skipAutoScreenshot: true });
  }

  private recordLastErrorAnchor(timestamp: string, line: string): void {
    const anchor: LastErrorAnchor = {
      sessionPrefix: this.currentSessionPrefix,
      segmentFile: this.currentSegmentFile,
      timestamp,
      line,
    };
    this.lastErrorAnchor = anchor;
    try {
      atomicWriteText(path.join(this.logsDir, '.last-error'), JSON.stringify(anchor, null, 2));
    } catch {
      // ignore
    }
  }

  private scheduleFlush(): void {
    if (this.flushTimer || this.closed) return;
    this.flushTimer = setTimeout(() => {
      this.flushTimer = null;
      void this.flushAsync();
    }, this.flushIntervalMs);
    if (typeof this.flushTimer.unref === 'function') {
      this.flushTimer.unref();
    }
  }

  private writeChunksToDiskSync(lines: string[]): void {
    if (lines.length === 0) return;
    fs.mkdirSync(this.logsDir, { recursive: true });
    let rotated = false;
    let chunkBuf = '';

    const flushCurrentBuf = () => {
      if (!chunkBuf) return;
      const target = path.join(this.logsDir, this.currentSegmentFile);
      fs.appendFileSync(target, chunkBuf, 'utf8');
      this.currentSegmentBytes += Buffer.byteLength(chunkBuf, 'utf8');
      chunkBuf = '';
    };

    for (const line of lines) {
      const payload = `${line}\n`;
      const payloadBytes = Buffer.byteLength(payload, 'utf8');
      if (this.currentSegmentBytes > 0 && this.currentSegmentBytes + payloadBytes > this.maxSegmentBytes) {
        flushCurrentBuf();
        this.currentSegmentIndex += 1;
        this.currentSegmentFile = this.segmentFileName(this.currentSegmentIndex);
        this.currentSegmentBytes = 0;
        rotated = true;
      }
      chunkBuf += payload;
      if (this.currentSegmentBytes + Buffer.byteLength(chunkBuf, 'utf8') >= this.maxSegmentBytes) {
        flushCurrentBuf();
        this.currentSegmentIndex += 1;
        this.currentSegmentFile = this.segmentFileName(this.currentSegmentIndex);
        this.currentSegmentBytes = 0;
        rotated = true;
      }
    }
    flushCurrentBuf();
    if (rotated) {
      this.enforceLogRetention();
    }
  }

  public flushSync(): void {
    if (this.flushTimer) {
      clearTimeout(this.flushTimer);
      this.flushTimer = null;
    }
    if (this.pendingLines.length === 0) return;
    const batch = this.pendingLines.splice(0, this.pendingLines.length);
    try {
      this.writeChunksToDiskSync(batch);
    } catch {
      // Never crash host app on log write failure
    }
  }

  public flushAsync(): Promise<void> {
    if (this.flushTimer) {
      clearTimeout(this.flushTimer);
      this.flushTimer = null;
    }
    if (this.pendingLines.length === 0) return this.flushQueue;
    const batch = this.pendingLines.splice(0, this.pendingLines.length);
    const job = async () => {
      try {
        await fs.promises.mkdir(this.logsDir, { recursive: true });
        let rotated = false;
        let chunkBuf = '';

        const flushCurrentBuf = async () => {
          if (!chunkBuf) return;
          const target = path.join(this.logsDir, this.currentSegmentFile);
          await fs.promises.appendFile(target, chunkBuf, 'utf8');
          this.currentSegmentBytes += Buffer.byteLength(chunkBuf, 'utf8');
          chunkBuf = '';
        };

        for (const line of batch) {
          const payload = `${line}\n`;
          const payloadBytes = Buffer.byteLength(payload, 'utf8');
          if (
            this.currentSegmentBytes > 0 &&
            this.currentSegmentBytes + payloadBytes > this.maxSegmentBytes
          ) {
            await flushCurrentBuf();
            this.currentSegmentIndex += 1;
            this.currentSegmentFile = this.segmentFileName(this.currentSegmentIndex);
            this.currentSegmentBytes = 0;
            rotated = true;
          }
          chunkBuf += payload;
          if (this.currentSegmentBytes + Buffer.byteLength(chunkBuf, 'utf8') >= this.maxSegmentBytes) {
            await flushCurrentBuf();
            this.currentSegmentIndex += 1;
            this.currentSegmentFile = this.segmentFileName(this.currentSegmentIndex);
            this.currentSegmentBytes = 0;
            rotated = true;
          }
        }
        await flushCurrentBuf();
        if (rotated) {
          this.enforceLogRetention();
        }
      } catch {
        // Ignore disk errors
      }
    };
    this.flushQueue = this.flushQueue.then(job, job);
    return this.flushQueue;
  }

  public enforceLogRetention(): void {
    try {
      const files = this.listLogSegments();
      let total = files.reduce((acc, f) => acc + f.bytes, 0);
      if (total <= this.maxTotalLogBytes) return;

      const protectedFiles = new Set<string>([this.currentSegmentFile]);
      if (this.lastErrorAnchor?.segmentFile) {
        protectedFiles.add(this.lastErrorAnchor.segmentFile);
      }

      // Oldest first
      for (const f of files) {
        if (total <= this.pruneTargetLogBytes) break;
        if (protectedFiles.has(f.fileName)) continue;
        try {
          fs.unlinkSync(f.fullPath);
          total -= f.bytes;
        } catch {
          // ignore
        }
      }
    } catch {
      // ignore
    }
  }

  private listLogSegments(): Array<{ fileName: string; fullPath: string; bytes: number; mtimeMs: number }> {
    try {
      if (!fs.existsSync(this.logsDir)) return [];
      const entries = fs.readdirSync(this.logsDir, { withFileTypes: true });
      const list: Array<{ fileName: string; fullPath: string; bytes: number; mtimeMs: number }> = [];
      for (const e of entries) {
        if (!e.isFile() || !e.name.endsWith('.log')) continue;
        const fullPath = path.join(this.logsDir, e.name);
        try {
          const st = fs.statSync(fullPath);
          list.push({ fileName: e.name, fullPath, bytes: st.size, mtimeMs: st.mtimeMs });
        } catch {
          // ignore
        }
      }
      // Lexicographical order matches chronological order (`session-YYYYMMDD-HHmmss-SSS-NNN.log`)
      list.sort((a, b) => a.fileName.localeCompare(b.fileName));
      return list;
    } catch {
      return [];
    }
  }

  public readView(
    view: 'current' | 'last-error' | 'previous',
    maxBytes = 128 * 1024
  ): DiagnosticViewResult {
    this.flushSync();
    const allSegments = this.listLogSegments();
    let targetSegments: typeof allSegments = [];
    let sessionPrefix: string | null = null;

    if (view === 'current') {
      sessionPrefix = this.currentSessionPrefix;
      targetSegments = allSegments.filter((f) => f.fileName.startsWith(`${this.currentSessionPrefix}-`));
    } else if (view === 'previous') {
      sessionPrefix = this.previousSessionPrefix;
      if (sessionPrefix) {
        targetSegments = allSegments.filter((f) => f.fileName.startsWith(`${sessionPrefix}-`));
      }
    } else if (view === 'last-error') {
      if (this.lastErrorAnchor) {
        sessionPrefix = this.lastErrorAnchor.sessionPrefix;
        const exact = allSegments.find((f) => f.fileName === this.lastErrorAnchor!.segmentFile);
        const sameSession = allSegments.filter((f) =>
          f.fileName.startsWith(`${this.lastErrorAnchor!.sessionPrefix}-`)
        );
        targetSegments = sameSession.length > 0 ? sameSession : exact ? [exact] : [];
      }
    }

    const totalBytes = targetSegments.reduce((acc, f) => acc + f.bytes, 0);
    if (targetSegments.length === 0) {
      return {
        view,
        sessionPrefix,
        files: [],
        totalBytes: 0,
        truncated: false,
        text: '',
      };
    }

    // Read tail up to maxBytes starting from newest segments backwards
    const selectedChunks: Buffer[] = [];
    let remaining = Math.max(1024, maxBytes);
    let truncated = false;
    for (let i = targetSegments.length - 1; i >= 0 && remaining > 0; i--) {
      const seg = targetSegments[i];
      try {
        if (seg.bytes <= remaining) {
          selectedChunks.unshift(fs.readFileSync(seg.fullPath));
          remaining -= seg.bytes;
        } else {
          const fd = fs.openSync(seg.fullPath, 'r');
          try {
            const slice = Buffer.alloc(remaining);
            fs.readSync(fd, slice, 0, remaining, seg.bytes - remaining);
            selectedChunks.unshift(slice);
            truncated = true;
            remaining = 0;
          } finally {
            fs.closeSync(fd);
          }
        }
      } catch {
        // ignore
      }
    }
    if (totalBytes > maxBytes) truncated = true;

    let text = Buffer.concat(selectedChunks).toString('utf8');
    if (truncated) {
      const firstNl = text.indexOf('\n');
      if (firstNl >= 0 && firstNl < 512) {
        text = text.slice(firstNl + 1);
      }
    }

    return {
      view,
      sessionPrefix,
      files: targetSegments.map((f) => f.fileName),
      totalBytes,
      truncated,
      text,
    };
  }

  public readFullExportText(extraHeader?: Record<string, unknown>, stageSnapshot?: unknown): string {
    this.flushSync();
    const lines: string[] = [];
    lines.push('================================================================');
    lines.push('MAGIA-Windows Diagnostic Log Export (Privacy-Scrubbed)');
    lines.push(`ExportedAt: ${new Date(this.nowFn()).toISOString()}`);
    lines.push(`Session: ${this.currentSessionPrefix}`);
    lines.push(`Granularity: ${this.settings.granularity}`);
    lines.push(`Platform: ${process.platform} ${process.arch} (OS ${os.release()})`);
    lines.push(`Node: ${process.version}`);
    if (extraHeader) {
      lines.push(`Environment: ${scrubDiagnosticText(JSON.stringify(extraHeader))}`);
    }
    lines.push('================================================================');
    lines.push('');

    const segments = this.listLogSegments();
    for (const seg of segments) {
      lines.push(`--- [${seg.fileName}] (${seg.bytes} bytes) ---`);
      try {
        const raw = fs.readFileSync(seg.fullPath, 'utf8');
        lines.push(scrubDiagnosticText(raw).trimEnd());
      } catch (err) {
        lines.push(`[ReadError] ${err instanceof Error ? err.message : String(err)}`);
      }
      lines.push('');
    }

    if (stageSnapshot !== undefined) {
      lines.push('================================================================');
      lines.push('Live Stage Diagnostics Snapshot (6 Stages)');
      lines.push('================================================================');
      try {
        lines.push(scrubDiagnosticText(JSON.stringify(stageSnapshot, null, 2)));
      } catch {
        lines.push('{}');
      }
      lines.push('');
    }

    return scrubDiagnosticText(lines.join('\n'));
  }

  // ================= Screenshots & Recordings Storage =================

  public saveScreenshotPng(
    pngBuffer: Buffer,
    opts: { reason: 'manual' | 'auto-error'; route?: string }
  ): CaptureFileEntry {
    fs.mkdirSync(this.screenshotsDir, { recursive: true });
    const prefix = opts.reason === 'auto-error' ? 'auto-err' : 'manual';
    const fileName = `${prefix}-${formatFileTimestamp(this.nowFn())}.png`;
    const fullPath = path.join(this.screenshotsDir, fileName);
    const tmp = `${fullPath}.tmp.${process.pid}`;
    fs.writeFileSync(tmp, pngBuffer);
    fs.renameSync(tmp, fullPath);
    const st = fs.statSync(fullPath);

    this.logCapture(
      `screenshot=${fileName} reason=${opts.reason} route=${opts.route || 'unknown'} bytes=${st.size}`
    );
    this.enforceScreenshotRetention();
    this.onStateChanged?.();

    return {
      fileName,
      fullPath,
      bytes: st.size,
      mtimeMs: st.mtimeMs,
      kind: 'screenshot',
      reason: opts.reason,
    };
  }

  public resolveScreenshotFilePath(fileName: string): string | null {
    if (!/^[a-zA-Z0-9._-]+\.png$/.test(fileName)) return null;
    const full = path.resolve(this.screenshotsDir, fileName);
    if (!full.startsWith(this.screenshotsDir)) return null;
    return fs.existsSync(full) ? full : null;
  }

  public listScreenshots(limit = 50): CaptureFileEntry[] {
    try {
      if (!fs.existsSync(this.screenshotsDir)) return [];
      const out: CaptureFileEntry[] = [];
      for (const e of fs.readdirSync(this.screenshotsDir, { withFileTypes: true })) {
        if (!e.isFile() || !e.name.endsWith('.png')) continue;
        const fullPath = path.join(this.screenshotsDir, e.name);
        try {
          const st = fs.statSync(fullPath);
          out.push({
            fileName: e.name,
            fullPath,
            bytes: st.size,
            mtimeMs: st.mtimeMs,
            kind: 'screenshot',
            reason: e.name.startsWith('auto-err-') ? 'auto-error' : 'manual',
          });
        } catch {
          // ignore
        }
      }
      out.sort((a, b) => b.mtimeMs - a.mtimeMs || b.fileName.localeCompare(a.fileName));
      return limit > 0 ? out.slice(0, limit) : out;
    } catch {
      return [];
    }
  }

  public enforceScreenshotRetention(): void {
    const all = this.listScreenshots(0); // newest first
    let totalBytes = all.reduce((acc, f) => acc + f.bytes, 0);
    // Delete oldest from tail
    for (let i = all.length - 1; i >= 0; i--) {
      if (i + 1 <= this.maxScreenshotFiles && totalBytes <= this.maxScreenshotBytes) break;
      const victim = all[i];
      try {
        fs.unlinkSync(victim.fullPath);
        totalBytes -= victim.bytes;
      } catch {
        // ignore
      }
    }
  }

  public listRecordings(limit = 30): CaptureFileEntry[] {
    try {
      if (!fs.existsSync(this.recordingsDir)) return [];
      const activePaths = new Set(Array.from(this.activeRecordings.values()).map((r) => r.fullPath));
      const out: CaptureFileEntry[] = [];
      for (const e of fs.readdirSync(this.recordingsDir, { withFileTypes: true })) {
        if (!e.isFile() || !e.name.endsWith('.webm')) continue;
        const fullPath = path.join(this.recordingsDir, e.name);
        if (activePaths.has(fullPath)) continue;
        try {
          const st = fs.statSync(fullPath);
          out.push({
            fileName: e.name,
            fullPath,
            bytes: st.size,
            mtimeMs: st.mtimeMs,
            kind: 'recording',
            reason: e.name.startsWith('replay-') ? 'replay' : 'manual',
          });
        } catch {
          // ignore
        }
      }
      out.sort((a, b) => b.mtimeMs - a.mtimeMs || b.fileName.localeCompare(a.fileName));
      return limit > 0 ? out.slice(0, limit) : out;
    } catch {
      return [];
    }
  }

  public enforceRecordingRetention(): void {
    const all = this.listRecordings(0); // newest first, excludes active recordings
    let totalBytes = all.reduce((acc, f) => acc + f.bytes, 0);
    for (let i = all.length - 1; i >= 0; i--) {
      if (totalBytes <= this.maxRecordingBytes) break;
      const victim = all[i];
      try {
        fs.unlinkSync(victim.fullPath);
        totalBytes -= victim.bytes;
      } catch {
        // ignore
      }
    }
  }

  public startRecordingSession(opts: { audio: boolean; route?: string }): {
    sessionId: string;
    fileName: string;
  } {
    fs.mkdirSync(this.recordingsDir, { recursive: true });
    const nowMs = this.nowFn();
    const fileName = `rec-${formatFileTimestamp(nowMs)}.webm`;
    const fullPath = path.join(this.recordingsDir, fileName);
    const fd = fs.openSync(fullPath, 'w');
    const sessionId = `rec-${nowMs}-${Math.random().toString(16).slice(2, 8)}`;
    const route = opts.route || 'unknown';
    this.activeRecordings.set(sessionId, {
      sessionId,
      fileName,
      fullPath,
      fd,
      startedAt: nowMs,
      audio: Boolean(opts.audio),
      route,
      bytesWritten: 0,
    });
    this.logCapture(
      `recording=start file=${fileName} audio=${opts.audio ? 'on' : 'off'} route=${route}`
    );
    return { sessionId, fileName };
  }

  public appendRecordingChunk(sessionId: string, chunk: Uint8Array | Buffer): boolean {
    const rec = this.activeRecordings.get(sessionId);
    if (!rec) return false;
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk.buffer, chunk.byteOffset, chunk.byteLength);
    if (buf.length === 0) return true;
    fs.writeSync(rec.fd, buf);
    rec.bytesWritten += buf.length;
    return true;
  }

  public finishRecordingSession(
    sessionId: string,
    opts?: { durationMs?: number }
  ): { ok: boolean; fileName?: string; fullPath?: string; bytes: number; durationMs: number } {
    const rec = this.activeRecordings.get(sessionId);
    if (!rec) {
      return { ok: false, bytes: 0, durationMs: 0 };
    }
    this.activeRecordings.delete(sessionId);
    try {
      fs.closeSync(rec.fd);
    } catch {
      // ignore
    }
    const durationMs =
      typeof opts?.durationMs === 'number' && Number.isFinite(opts.durationMs)
        ? Math.max(0, Math.round(opts.durationMs))
        : Math.max(0, this.nowFn() - rec.startedAt);

    if (rec.bytesWritten <= 0) {
      try {
        fs.unlinkSync(rec.fullPath);
      } catch {
        // ignore
      }
      this.logCapture(`recording=empty file=${rec.fileName} durationMs=${durationMs}`);
      return { ok: false, fileName: rec.fileName, bytes: 0, durationMs };
    }

    this.logCapture(
      `recording=stop file=${rec.fileName} durationMs=${durationMs} bytes=${rec.bytesWritten}`
    );
    this.enforceRecordingRetention();
    this.onStateChanged?.();
    return {
      ok: true,
      fileName: rec.fileName,
      fullPath: rec.fullPath,
      bytes: rec.bytesWritten,
      durationMs,
    };
  }

  // ================= 30s Rolling Replay Buffer =================

  private cleanReplayTmpFiles(): void {
    try {
      if (!fs.existsSync(this.replayTmpDir)) return;
      for (const e of fs.readdirSync(this.replayTmpDir, { withFileTypes: true })) {
        if (e.isFile()) {
          try {
            fs.unlinkSync(path.join(this.replayTmpDir, e.name));
          } catch {
            // ignore
          }
        }
      }
      this.replaySegments = [];
    } catch {
      // ignore
    }
  }

  public clearReplayBuffer(): void {
    this.cleanReplayTmpFiles();
  }

  public saveReplaySegment(segIndex: number, data: Uint8Array | Buffer): boolean {
    const buf = Buffer.isBuffer(data) ? data : Buffer.from(data.buffer, data.byteOffset, data.byteLength);
    if (buf.length === 0) return false;
    fs.mkdirSync(this.replayTmpDir, { recursive: true });
    const filePath = path.join(this.replayTmpDir, `seg-${String(segIndex).padStart(6, '0')}.webm`);
    fs.writeFileSync(filePath, buf);
    this.replaySegments.push({
      segIndex,
      filePath,
      bytes: buf.length,
      savedAt: this.nowFn(),
    });
    // Keep at most the latest 3 segments (2 completed + 1 freshly flushed)
    while (this.replaySegments.length > 3) {
      const oldest = this.replaySegments.shift();
      if (oldest) {
        try {
          fs.unlinkSync(oldest.filePath);
        } catch {
          // ignore
        }
      }
    }
    return true;
  }

  public async commitReplayBuffer(opts?: { route?: string }): Promise<{
    ok: boolean;
    fileName?: string;
    fullPath?: string;
    bytes: number;
    segments: number;
    method?: 'ffmpeg-concat' | 'fallback-copy';
    error?: string;
  }> {
    const validSegs = this.replaySegments.filter((s) => fs.existsSync(s.filePath) && s.bytes > 0);
    if (validSegs.length === 0) {
      return { ok: false, bytes: 0, segments: 0, error: 'no_replay_segments' };
    }

    fs.mkdirSync(this.recordingsDir, { recursive: true });
    const fileName = `replay-${formatFileTimestamp(this.nowFn())}.webm`;
    const outPath = path.join(this.recordingsDir, fileName);
    let method: 'ffmpeg-concat' | 'fallback-copy' = 'fallback-copy';

    if (validSegs.length >= 2) {
      const listPath = path.join(this.replayTmpDir, `concat-${process.pid}-${this.nowFn()}.txt`);
      const listBody = validSegs
        .map((s) => `file '${s.filePath.replace(/\\/g, '/').replace(/'/g, "'\\''")}'`)
        .join('\n');
      try {
        fs.writeFileSync(listPath, listBody, 'utf8');
        await execFileAsync(
          this.ffmpegPath,
          ['-y', '-f', 'concat', '-safe', '0', '-i', listPath, '-c', 'copy', outPath],
          { timeout: 15000, windowsHide: true }
        );
        if (fs.existsSync(outPath) && fs.statSync(outPath).size > 0) {
          method = 'ffmpeg-concat';
        }
      } catch (err) {
        this.log(
          'WARN',
          'CAPTURE',
          `ffmpeg replay concat fallback: ${err instanceof Error ? err.message : String(err)}`
        );
      } finally {
        try {
          if (fs.existsSync(listPath)) fs.unlinkSync(listPath);
        } catch {
          // ignore
        }
      }
    }

    if (method !== 'ffmpeg-concat') {
      const latest = validSegs[validSegs.length - 1];
      fs.copyFileSync(latest.filePath, outPath);
    }

    const bytes = fs.existsSync(outPath) ? fs.statSync(outPath).size : 0;
    this.logCapture(
      `replay=${fileName} segments=${validSegs.length} method=${method} bytes=${bytes} route=${opts?.route || 'unknown'}`
    );
    this.enforceRecordingRetention();
    this.onStateChanged?.();

    return {
      ok: bytes > 0,
      fileName,
      fullPath: outPath,
      bytes,
      segments: validSegs.length,
      method,
    };
  }

  // ================= Stats & Bundle Export =================

  public getStats(): DiagnosticStats {
    const logs = this.listLogSegments();
    const shots = this.listScreenshots(0);
    const recs = this.listRecordings(0);
    return {
      logBytes: logs.reduce((acc, f) => acc + f.bytes, 0),
      logFiles: logs.length,
      screenshotBytes: shots.reduce((acc, f) => acc + f.bytes, 0),
      screenshotFiles: shots.length,
      recordingBytes: recs.reduce((acc, f) => acc + f.bytes, 0),
      recordingFiles: recs.length,
      currentSessionPrefix: this.currentSessionPrefix,
      previousSessionPrefix: this.previousSessionPrefix,
      lastError: this.getLastErrorAnchor(),
    };
  }

  public buildDebugBundleBuffer(opts: {
    extraHeader?: Record<string, unknown>;
    stageSnapshot?: unknown;
    maxScreenshots?: number;
    maxRecordings?: number;
  }): {
    zipBuffer: Buffer;
    entryNames: string[];
    screenshotCount: number;
    recordingCount: number;
  } {
    const entries: DiagnosticZipEntryInput[] = [];
    const nowMs = this.nowFn();

    const fullLogText = this.readFullExportText(opts.extraHeader);
    entries.push({
      name: 'diagnostic-full.txt',
      data: Buffer.from(fullLogText, 'utf8'),
      compress: true,
      mtimeMs: nowMs,
    });

    const scrubbedSnapshot = scrubDiagnosticText(
      JSON.stringify(
        {
          exportedAt: new Date(nowMs).toISOString(),
          environment: opts.extraHeader || {},
          diagnosticsSettings: this.getSettings(),
          stats: this.getStats(),
          stages: opts.stageSnapshot ?? null,
        },
        null,
        2
      )
    );
    entries.push({
      name: 'stage-snapshot.json',
      data: Buffer.from(scrubbedSnapshot, 'utf8'),
      compress: true,
      mtimeMs: nowMs,
    });

    const shots = this.listScreenshots(opts.maxScreenshots ?? 10);
    for (const s of shots) {
      try {
        entries.push({
          name: `captures/screenshots/${s.fileName}`,
          data: fs.readFileSync(s.fullPath),
          compress: false, // STORE: PNG already compressed
          mtimeMs: s.mtimeMs,
        });
      } catch {
        // skip unreadable file
      }
    }

    const recs = this.listRecordings(opts.maxRecordings ?? 2);
    for (const r of recs) {
      try {
        entries.push({
          name: `captures/recordings/${r.fileName}`,
          data: fs.readFileSync(r.fullPath),
          compress: false, // STORE: WebM already compressed
          mtimeMs: r.mtimeMs,
        });
      } catch {
        // skip unreadable file
      }
    }

    const zipBuffer = buildDiagnosticZip(entries);
    return {
      zipBuffer,
      entryNames: entries.map((e) => e.name),
      screenshotCount: shots.length,
      recordingCount: recs.length,
    };
  }

  public close(): void {
    this.flushSync();
    this.closed = true;
    for (const rec of Array.from(this.activeRecordings.values())) {
      try {
        fs.closeSync(rec.fd);
      } catch {
        // ignore
      }
    }
    this.activeRecordings.clear();
    this.cleanReplayTmpFiles();
  }
}
