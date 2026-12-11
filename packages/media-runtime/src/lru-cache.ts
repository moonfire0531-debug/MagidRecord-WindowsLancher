/* SPDX-License-Identifier: GPL-3.0-only */
import fs from 'node:fs';
import path from 'node:path';
import type { MediaCacheStats } from './types';

interface CacheIndexEntry {
  relPath: string;
  bytes: number;
  lastAccessMs: number;
  meta: Record<string, unknown>;
}

interface CacheIndexFile {
  version: number;
  entries: Record<string, CacheIndexEntry>;
}

/**
 * Disk-backed LRU cache for decoded audio/video media files (`user-data/media-cache/`).
 */
export class DiskLruMediaCache {
  private readonly cacheDir: string;
  private readonly maxBytes: number;
  private readonly indexPath: string;
  private entries = new Map<string, CacheIndexEntry>();

  constructor(cacheDir: string, maxBytes = 1024 * 1024 * 1024) {
    this.cacheDir = path.resolve(cacheDir);
    this.maxBytes = Math.max(1024 * 1024, maxBytes);
    this.indexPath = path.join(this.cacheDir, 'cache-index.json');
    fs.mkdirSync(this.cacheDir, { recursive: true });
    this.loadIndex();
  }

  private loadIndex(): void {
    if (!fs.existsSync(this.indexPath)) return;
    try {
      const raw = JSON.parse(fs.readFileSync(this.indexPath, 'utf8')) as CacheIndexFile;
      if (raw && raw.entries && typeof raw.entries === 'object') {
        for (const [key, entry] of Object.entries(raw.entries)) {
          const full = path.join(this.cacheDir, entry.relPath);
          if (fs.existsSync(full)) {
            const st = fs.statSync(full);
            if (st.isFile() && st.size > 0) {
              this.entries.set(key, { ...entry, bytes: st.size });
            }
          }
        }
      }
    } catch {
      this.entries.clear();
    }
  }

  private persistIndex(): void {
    try {
      const obj: Record<string, CacheIndexEntry> = {};
      for (const [k, v] of this.entries.entries()) {
        obj[k] = v;
      }
      const tmp = `${this.indexPath}.tmp.${process.pid}`;
      fs.writeFileSync(tmp, JSON.stringify({ version: 1, entries: obj }, null, 2), 'utf8');
      fs.renameSync(tmp, this.indexPath);
    } catch {
      // non-fatal cache index write failure
    }
  }

  public get(key: string): { filePath: string; relPath: string; meta: Record<string, unknown> } | null {
    const entry = this.entries.get(key);
    if (!entry) return null;
    const full = path.join(this.cacheDir, entry.relPath);
    if (!fs.existsSync(full)) {
      this.entries.delete(key);
      this.persistIndex();
      return null;
    }
    entry.lastAccessMs = Date.now();
    return { filePath: full, relPath: entry.relPath, meta: entry.meta };
  }

  public put(key: string, relPath: string, meta: Record<string, unknown>): string {
    const normalizedRel = relPath.replace(/\\/g, '/').replace(/^\/+/, '');
    const full = path.join(this.cacheDir, normalizedRel);
    const bytes = fs.existsSync(full) ? fs.statSync(full).size : 0;
    this.entries.set(key, {
      relPath: normalizedRel,
      bytes,
      lastAccessMs: Date.now(),
      meta,
    });
    this.evictIfNeeded(key);
    this.persistIndex();
    return full;
  }

  public resolveFilePath(relPath: string): string | null {
    const cleaned = relPath.replace(/\\/g, '/').replace(/^\/+/, '');
    if (!cleaned || cleaned.includes('..') || cleaned.includes('\0')) return null;
    const full = path.resolve(this.cacheDir, cleaned);
    if (!full.startsWith(this.cacheDir)) return null;
    if (fs.existsSync(full) && fs.statSync(full).isFile()) return full;
    return null;
  }

  public getStats(): MediaCacheStats {
    let totalBytes = 0;
    for (const entry of this.entries.values()) {
      totalBytes += entry.bytes;
    }
    return {
      cacheDir: this.cacheDir,
      totalBytes,
      maxBytes: this.maxBytes,
      entryCount: this.entries.size,
    };
  }

  private evictIfNeeded(protectedKey?: string): void {
    let total = 0;
    for (const entry of this.entries.values()) total += entry.bytes;
    if (total <= this.maxBytes) return;

    const sorted = Array.from(this.entries.entries()).sort(
      (a, b) => a[1].lastAccessMs - b[1].lastAccessMs
    );
    for (const [key, entry] of sorted) {
      if (total <= this.maxBytes) break;
      if (key === protectedKey) continue;
      const full = path.join(this.cacheDir, entry.relPath);
      try {
        if (fs.existsSync(full)) fs.unlinkSync(full);
      } catch {
        // ignore unlink errors
      }
      total -= entry.bytes;
      this.entries.delete(key);
    }
  }
}
