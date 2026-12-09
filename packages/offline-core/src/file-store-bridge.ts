/* SPDX-License-Identifier: GPL-3.0-only */
import fs from 'node:fs';
import path from 'node:path';
import type { StoreBridge } from './types';

export interface FileStoreBridge extends StoreBridge {
  readonly dir: string;
}

/**
 * File-backed atomic StoreBridge compatible with upstream offline/src/profiles.js
 * (persists off3_<profile>_head and off3_<profile>_{a,b}_<n> shards safely).
 */
export function createFileStoreBridge(saveDir: string): FileStoreBridge {
  const resolvedDir = path.resolve(saveDir);
  fs.mkdirSync(resolvedDir, { recursive: true });
  const cache = new Map<string, string>();

  for (const entry of fs.readdirSync(resolvedDir, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith('.val')) continue;
    const key = decodeURIComponent(entry.name.slice(0, -4));
    cache.set(key, fs.readFileSync(path.join(resolvedDir, entry.name), 'utf8'));
  }

  function keyPath(key: string): string {
    return path.join(resolvedDir, `${encodeURIComponent(String(key))}.val`);
  }

  let seq = 0;

  return {
    dir: resolvedDir,
    get(key: string): string | null {
      const k = String(key);
      return cache.has(k) ? (cache.get(k) as string) : null;
    },
    set(key: string, value: string): boolean {
      const k = String(key);
      const v = String(value);
      const target = keyPath(k);
      const tmp = `${target}.tmp.${process.pid}.${Date.now()}.${++seq}`;
      fs.writeFileSync(tmp, v, 'utf8');
      fs.renameSync(tmp, target);
      cache.set(k, v);
      return true;
    },
    remove(key: string): boolean {
      const k = String(key);
      const target = keyPath(k);
      cache.delete(k);
      try {
        fs.unlinkSync(target);
      } catch (err: unknown) {
        if ((err as NodeJS.ErrnoException)?.code !== 'ENOENT') throw err;
      }
      return true;
    },
    list(): string {
      return JSON.stringify([...cache.keys()].sort());
    },
  };
}
