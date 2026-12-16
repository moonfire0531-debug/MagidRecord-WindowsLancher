/* SPDX-License-Identifier: GPL-3.0-only */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const EOCD_SIG = 0x06054b50;
const CD_SIG = 0x02014b50;
const LFH_SIG = 0x04034b50;

interface ZipEntryRef {
  readonly zipPath: string;
  readonly packName: string;
  readonly compressionMethod: number;
  readonly compressedSize: number;
  readonly uncompressedSize: number;
  readonly localHeaderOffset: number;
}

export interface ZipVfsStats {
  readonly packCount: number;
  readonly entryCount: number;
  readonly scanMs: number;
}

/**
 * Default priority order for external packs (highest priority first).
 */
export const DEFAULT_PACK_PRIORITY: readonly string[] = [
  'cn_offline_delta.zip',
  'cn_offline_update.zip',
  'cn_js_delta_v2.zip',
  'cn_js_update_v2.zip',
  'cn_magica_resource.zip',
  'cn_scenario_update.zip',
  'cn_scenario_img.zip',
  'cn_base_06.zip',
  'cn_base_05.zip',
  'cn_base_04.zip',
  'cn_base_03.zip',
  'cn_base_02.zip',
  'cn_base_01_json.zip',
  'cn_base_00_db.zip',
  'cn_voice_02_done.zip',
  'cn_voice_01.zip',
  'movie2.zip',
  'movie.zip',
];

function normalizePackEntryKeys(rawName: string): string[] {
  const cleaned = rawName.replace(/\\/g, '/').replace(/^\/+/, '');
  if (!cleaned || cleaned.endsWith('/')) return [];

  const keys: string[] = [];
  if (cleaned.startsWith('magica/.cn_offline_pack18/frontend/')) {
    keys.push(cleaned.slice('magica/.cn_offline_pack18/frontend/'.length));
  } else if (cleaned.startsWith('magica/.cn_offline_pack17/frontend/')) {
    keys.push(cleaned.slice('magica/.cn_offline_pack17/frontend/'.length));
  } else if (cleaned.startsWith('magica/')) {
    keys.push(cleaned.slice('magica/'.length));
  } else if (cleaned.startsWith('madomagi/')) {
    keys.push(cleaned.slice('madomagi/'.length));
  } else {
    keys.push(cleaned);
  }
  return keys;
}

/**
 * Read-only ZIP Central Directory Virtual File System.
 * Scans only the ZIP central directory at startup (~30-80ms for 14 packs)
 * and inflates individual entries on demand with zero disk extraction.
 */
export class ZipVfs {
  private readonly entries = new Map<string, ZipEntryRef>();
  private readonly fdCache = new Map<string, number>();
  public readonly stats: ZipVfsStats;

  constructor(externalPacksDir: string, packNames: readonly string[] = DEFAULT_PACK_PRIORITY) {
    const t0 = Date.now();
    let packCount = 0;

    if (fs.existsSync(externalPacksDir)) {
      for (const packName of packNames) {
        const zipPath = path.join(externalPacksDir, packName);
        if (!fs.existsSync(zipPath)) continue;
        try {
          this.indexZip(zipPath, packName);
          packCount += 1;
        } catch (err) {
          console.warn(`[ZipVfs] Failed to index ${packName}:`, err);
        }
      }
    }

    this.stats = {
      packCount,
      entryCount: this.entries.size,
      scanMs: Date.now() - t0,
    };
  }

  private indexZip(zipPath: string, packName: string): void {
    const fd = fs.openSync(zipPath, 'r');
    try {
      const fileSize = fs.fstatSync(fd).size;
      if (fileSize < 22) return;

      const tailLen = Math.min(fileSize, 65557);
      const tail = Buffer.allocUnsafe(tailLen);
      fs.readSync(fd, tail, 0, tailLen, fileSize - tailLen);

      let eocdOffset = -1;
      for (let i = tailLen - 22; i >= 0; i--) {
        if (tail.readUInt32LE(i) === EOCD_SIG) {
          eocdOffset = i;
          break;
        }
      }
      if (eocdOffset < 0) return;

      let cdSize = tail.readUInt32LE(eocdOffset + 12);
      let cdOffset = tail.readUInt32LE(eocdOffset + 16);

      // ZIP64 EOCD fallback when 32-bit fields overflow (0xffffffff)
      if ((cdSize === 0xffffffff || cdOffset === 0xffffffff) && eocdOffset >= 20) {
        const locOffset = eocdOffset - 20;
        if (tail.readUInt32LE(locOffset) === 0x07064b50) {
          const zip64EocdOffset = Number(tail.readBigUInt64LE(locOffset + 8));
          if (zip64EocdOffset >= 0 && zip64EocdOffset + 56 <= fileSize) {
            const z64 = Buffer.allocUnsafe(56);
            fs.readSync(fd, z64, 0, 56, zip64EocdOffset);
            if (z64.readUInt32LE(0) === 0x06064b50) {
              cdSize = Number(z64.readBigUInt64LE(40));
              cdOffset = Number(z64.readBigUInt64LE(48));
            }
          }
        }
      }

      if (cdOffset + cdSize > fileSize) return;

      const cd = Buffer.allocUnsafe(cdSize);
      fs.readSync(fd, cd, 0, cdSize, cdOffset);

      let pos = 0;
      while (pos + 46 <= cdSize && cd.readUInt32LE(pos) === CD_SIG) {
        const compressionMethod = cd.readUInt16LE(pos + 10);
        const compressedSize = cd.readUInt32LE(pos + 20);
        const uncompressedSize = cd.readUInt32LE(pos + 24);
        const nameLen = cd.readUInt16LE(pos + 28);
        const extraLen = cd.readUInt16LE(pos + 30);
        const commentLen = cd.readUInt16LE(pos + 32);
        const localHeaderOffset = cd.readUInt32LE(pos + 42);

        const rawName = cd.subarray(pos + 46, pos + 46 + nameLen).toString('utf8');
        const keys = normalizePackEntryKeys(rawName);

        for (const key of keys) {
          if (!this.entries.has(key)) {
            this.entries.set(key, {
              zipPath,
              packName,
              compressionMethod,
              compressedSize,
              uncompressedSize,
              localHeaderOffset,
            });
          }
        }

        pos += 46 + nameLen + extraLen + commentLen;
      }
    } finally {
      fs.closeSync(fd);
    }
  }

  private getFd(zipPath: string): number {
    let fd = this.fdCache.get(zipPath);
    if (fd === undefined) {
      fd = fs.openSync(zipPath, 'r');
      this.fdCache.set(zipPath, fd);
    }
    return fd;
  }

  public has(relPath: string): boolean {
    return this.entries.has(relPath);
  }

  public listKeys(prefix = ''): string[] {
    const result: string[] = [];
    if (!prefix) {
      for (const key of this.entries.keys()) result.push(key);
      return result;
    }
    for (const key of this.entries.keys()) {
      if (key.startsWith(prefix)) result.push(key);
    }
    return result;
  }

  public read(relPath: string): { data: Buffer; packName: string } | null {
    const entry = this.entries.get(relPath);
    if (!entry) return null;

    const fd = this.getFd(entry.zipPath);
    const lfh = Buffer.allocUnsafe(30);
    fs.readSync(fd, lfh, 0, 30, entry.localHeaderOffset);
    if (lfh.readUInt32LE(0) !== LFH_SIG) {
      throw new Error(`Corrupt ZIP local file header in ${entry.packName} for ${relPath}`);
    }
    const nameLen = lfh.readUInt16LE(26);
    const extraLen = lfh.readUInt16LE(28);
    const dataOffset = entry.localHeaderOffset + 30 + nameLen + extraLen;

    const compressed = Buffer.allocUnsafe(entry.compressedSize);
    if (entry.compressedSize > 0) {
      fs.readSync(fd, compressed, 0, entry.compressedSize, dataOffset);
    }

    if (entry.compressionMethod === 0) {
      return { data: compressed, packName: entry.packName };
    }
    if (entry.compressionMethod === 8) {
      return { data: zlib.inflateRawSync(compressed), packName: entry.packName };
    }
    throw new Error(
      `Unsupported ZIP compression method ${entry.compressionMethod} in ${entry.packName} for ${relPath}`
    );
  }

  public close(): void {
    for (const fd of this.fdCache.values()) {
      try {
        fs.closeSync(fd);
      } catch {
        // ignore close error
      }
    }
    this.fdCache.clear();
  }
}
