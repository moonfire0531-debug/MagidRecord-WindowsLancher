/* SPDX-License-Identifier: GPL-3.0-only */
import { sha256Hex } from './hash';

export interface CachedTransformEntry {
  readonly output: Buffer;
  readonly patched: boolean;
  readonly appliedPatches: readonly string[];
}

/**
 * SHA-256 keyed in-memory cache for transformed WebView responses.
 * Each (path, sourceSha256) pair is transformed at most once per process.
 */
export class TransformCache {
  private readonly store = new Map<string, CachedTransformEntry>();
  private readonly maxEntries: number;
  public hits = 0;
  public misses = 0;

  constructor(maxEntries = 512) {
    this.maxEntries = maxEntries;
  }

  public getOrCompute(
    relPath: string,
    sourceBytes: Buffer,
    compute: () => { output: Buffer; patched: boolean; appliedPatches: string[] }
  ): CachedTransformEntry {
    const key = `${relPath}\0${sha256Hex(sourceBytes)}`;
    const existing = this.store.get(key);
    if (existing) {
      this.hits += 1;
      return existing;
    }
    this.misses += 1;
    const computed = compute();
    const entry: CachedTransformEntry = {
      output: computed.output,
      patched: computed.patched,
      appliedPatches: Object.freeze([...computed.appliedPatches]),
    };
    if (this.store.size >= this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey !== undefined) this.store.delete(oldestKey);
    }
    this.store.set(key, entry);
    return entry;
  }

  public clear(): void {
    this.store.clear();
  }

  public get size(): number {
    return this.store.size;
  }
}
