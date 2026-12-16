/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * Episode-level interrupt bookmark storage mirroring `StorySaveData` (`0xcaafc0`).
 *
 * File contract: `<slotNativeDir>/storyData.json` (whitelisted in `@magia/slot-store` `SlotArchive/v1`).
 * Fields: `{ storyId, userName, canSkip, canAuto, canOpenLog, canSave }`.
 * Note: Episode-level only (no turn index); resuming via `264` restarts from Turn 0 and clears the bookmark.
 *
 * Pure validation/serialization helpers have zero Node dependencies for browser isomorphism;
 * filesystem helpers lazily access `node:fs` / `node:path` when invoked in Node.js.
 */
import type * as FsModule from 'node:fs';
import type * as PathModule from 'node:path';
import type { StorySaveData } from './types';

export const STORY_SAVE_FILE_NAME = 'storyData.json';

function toBool(val: unknown, fallback: boolean): boolean {
  if (typeof val === 'boolean') return val;
  if (typeof val === 'number') return val !== 0;
  if (typeof val === 'string') {
    const lower = val.trim().toLowerCase();
    if (lower === 'true' || lower === '1') return true;
    if (lower === 'false' || lower === '0') return false;
  }
  return fallback;
}

/**
 * Validates and normalizes an unknown object into `StorySaveData`.
 * Returns `null` if `storyId` is missing or empty.
 */
export function validateStorySaveData(raw: unknown): StorySaveData | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const storyId = typeof obj.storyId === 'string' ? obj.storyId.trim() : '';
  if (!storyId) return null;

  return {
    storyId,
    userName: typeof obj.userName === 'string' ? obj.userName : '',
    canSkip: toBool(obj.canSkip, true),
    canAuto: toBool(obj.canAuto, true),
    canOpenLog: toBool(obj.canOpenLog, true),
    canSave: toBool(obj.canSave, true),
  };
}

export function createStorySaveData(
  input: Partial<StorySaveData> & { readonly storyId: string }
): StorySaveData {
  return {
    storyId: input.storyId.trim(),
    userName: input.userName ?? '',
    canSkip: input.canSkip ?? true,
    canAuto: input.canAuto ?? true,
    canOpenLog: input.canOpenLog ?? true,
    canSave: input.canSave ?? true,
  };
}

export function parseStorySaveDataJson(rawJson: string): StorySaveData | null {
  if (!rawJson || typeof rawJson !== 'string') return null;
  try {
    const parsed: unknown = JSON.parse(rawJson);
    return validateStorySaveData(parsed);
  } catch {
    return null;
  }
}

export function serializeStorySaveData(data: StorySaveData): string {
  const normalized = validateStorySaveData(data);
  if (!normalized) {
    throw new Error('Invalid StorySaveData: storyId must be a non-empty string');
  }
  return JSON.stringify(normalized, null, 2);
}

export interface StorySaveStore {
  has(): boolean;
  read(): StorySaveData | null;
  write(data: StorySaveData): void;
  delete(): boolean;
  /** Reads and immediately clears the bookmark (used by `SCENE_PUSH_STORY_STORED_DATA = 264`). */
  consume(): StorySaveData | null;
}

/** Pure in-memory `StorySaveStore` (isomorphic, zero Node/DOM dependencies). */
export class MemoryStorySaveStore implements StorySaveStore {
  private current: StorySaveData | null = null;

  public has(): boolean {
    return this.current !== null;
  }

  public read(): StorySaveData | null {
    return this.current ? { ...this.current } : null;
  }

  public write(data: StorySaveData): void {
    const validated = validateStorySaveData(data);
    if (!validated) {
      throw new Error('Invalid StorySaveData: storyId must be a non-empty string');
    }
    this.current = validated;
  }

  public delete(): boolean {
    const existed = this.current !== null;
    this.current = null;
    return existed;
  }

  public consume(): StorySaveData | null {
    const data = this.read();
    this.current = null;
    return data;
  }
}

// ============================================================================
// Node.js Atomic File Helpers (lazy require for browser-bundle safety)
// ============================================================================

function loadNodeModules(): { fs: typeof FsModule; path: typeof PathModule } {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const req = typeof require === 'function' ? require : null;
  if (!req) {
    throw new Error('Node.js fs/path modules are unavailable in this runtime');
  }
  return {
    fs: req('node:fs') as typeof FsModule,
    path: req('node:path') as typeof PathModule,
  };
}

export function resolveStorySaveFilePath(dirOrFilePath: string): string {
  const { path } = loadNodeModules();
  if (dirOrFilePath.toLowerCase().endsWith('.json')) {
    return path.resolve(dirOrFilePath);
  }
  return path.join(path.resolve(dirOrFilePath), STORY_SAVE_FILE_NAME);
}

export function hasStorySaveDataFile(dirOrFilePath: string): boolean {
  return readStorySaveDataFile(dirOrFilePath) !== null;
}

export function readStorySaveDataFile(dirOrFilePath: string): StorySaveData | null {
  const { fs } = loadNodeModules();
  const filePath = resolveStorySaveFilePath(dirOrFilePath);
  if (!fs.existsSync(filePath)) return null;
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    return parseStorySaveDataJson(raw);
  } catch {
    return null;
  }
}

/**
 * Atomically writes `storyData.json` via temporary sibling file + `renameSync`.
 */
export function writeStorySaveDataFile(dirOrFilePath: string, data: StorySaveData): string {
  const { fs, path } = loadNodeModules();
  const filePath = resolveStorySaveFilePath(dirOrFilePath);
  const serialized = serializeStorySaveData(data);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.tmp.${process.pid}.${Date.now()}.${Math.random().toString(16).slice(2, 8)}`;
  try {
    fs.writeFileSync(tmpPath, serialized, 'utf8');
    fs.renameSync(tmpPath, filePath);
  } catch (err) {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {
      // ignore cleanup error
    }
    throw err;
  }
  return filePath;
}

export function deleteStorySaveDataFile(dirOrFilePath: string): boolean {
  const { fs } = loadNodeModules();
  const filePath = resolveStorySaveFilePath(dirOrFilePath);
  if (!fs.existsSync(filePath)) return false;
  fs.unlinkSync(filePath);
  return true;
}

/** Node.js filesystem-backed `StorySaveStore` for a slot's `native/` directory. */
export class FileStorySaveStore implements StorySaveStore {
  public readonly filePath: string;

  constructor(nativeDirOrFilePath: string) {
    this.filePath = resolveStorySaveFilePath(nativeDirOrFilePath);
  }

  public has(): boolean {
    return hasStorySaveDataFile(this.filePath);
  }

  public read(): StorySaveData | null {
    return readStorySaveDataFile(this.filePath);
  }

  public write(data: StorySaveData): void {
    writeStorySaveDataFile(this.filePath, data);
  }

  public delete(): boolean {
    return deleteStorySaveDataFile(this.filePath);
  }

  public consume(): StorySaveData | null {
    const data = this.read();
    if (data) {
      this.delete();
    }
    return data;
  }
}
