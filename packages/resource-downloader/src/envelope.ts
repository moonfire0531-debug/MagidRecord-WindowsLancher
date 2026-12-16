/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * Detects & extracts official 3-piece envelopes (*-JSxx-import.zip / *-Packxx-import.zip)
 * and verifies inner payload SHA-256 + JSxx/Packxx source_commit pairing lock.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { KNOWN_PACK_NAMES } from './inventory';
import type { EnvelopeInspection } from './types';

export interface SimpleZipEntry {
  readonly name: string;
  readonly method: number;
  readonly compSize: number;
  readonly uncompSize: number;
  readonly dataOffset: number;
}

/**
 * Reads Central Directory metadata from a ZIP file without loading large payloads into RAM.
 */
export function listZipEntries(zipPath: string): SimpleZipEntry[] {
  const fd = fs.openSync(zipPath, 'r');
  try {
    const size = fs.fstatSync(fd).size;
    if (size < 22) throw new Error('zip_too_small');
    const tailLen = Math.min(size, 65557);
    const tail = Buffer.alloc(tailLen);
    fs.readSync(fd, tail, 0, tailLen, size - tailLen);
    let eocdInTail = -1;
    for (let i = tailLen - 22; i >= 0; i--) {
      if (tail.readUInt32LE(i) === 0x06054b50) {
        eocdInTail = i;
        break;
      }
    }
    if (eocdInTail < 0) throw new Error('zip_eocd_missing');
    const count = tail.readUInt16LE(eocdInTail + 10);
    const cdSize = tail.readUInt32LE(eocdInTail + 12);
    const cdOffset = tail.readUInt32LE(eocdInTail + 16);
    if (cdOffset === 0xffffffff || cdSize === 0xffffffff) {
      throw new Error('zip64_envelope_unsupported');
    }

    const cdBuf = Buffer.alloc(cdSize);
    fs.readSync(fd, cdBuf, 0, cdSize, cdOffset);

    const out: SimpleZipEntry[] = [];
    let pos = 0;
    const lfhHeader = Buffer.alloc(30);
    for (let i = 0; i < count; i++) {
      if (pos + 46 > cdSize || cdBuf.readUInt32LE(pos) !== 0x02014b50) break;
      const method = cdBuf.readUInt16LE(pos + 10);
      const compSize = cdBuf.readUInt32LE(pos + 20);
      const uncompSize = cdBuf.readUInt32LE(pos + 24);
      const nameLen = cdBuf.readUInt16LE(pos + 28);
      const extraLen = cdBuf.readUInt16LE(pos + 30);
      const commentLen = cdBuf.readUInt16LE(pos + 32);
      const lfhOffset = cdBuf.readUInt32LE(pos + 42);
      const name = cdBuf.subarray(pos + 46, pos + 46 + nameLen).toString('utf8');

      fs.readSync(fd, lfhHeader, 0, 30, lfhOffset);
      const lfhNameLen = lfhHeader.readUInt16LE(26);
      const lfhExtraLen = lfhHeader.readUInt16LE(28);
      const dataOffset = lfhOffset + 30 + lfhNameLen + lfhExtraLen;

      out.push({ name, method, compSize, uncompSize, dataOffset });
      pos += 46 + nameLen + extraLen + commentLen;
    }
    return out;
  } finally {
    fs.closeSync(fd);
  }
}

export function readSmallZipEntry(zipPath: string, entry: SimpleZipEntry): Buffer {
  if (entry.uncompSize > 8 * 1024 * 1024) {
    throw new Error(`zip_entry_too_large_for_memory: ${entry.name}`);
  }
  const fd = fs.openSync(zipPath, 'r');
  try {
    const comp = Buffer.alloc(entry.compSize);
    fs.readSync(fd, comp, 0, entry.compSize, entry.dataOffset);
    return entry.method === 0 ? comp : zlib.inflateRawSync(comp);
  } finally {
    fs.closeSync(fd);
  }
}

/**
 * Streams a potentially large ZIP entry directly to disk while computing its SHA-256 hash.
 */
export function extractZipEntryStreaming(
  zipPath: string,
  entry: SimpleZipEntry,
  destPath: string
): Promise<{ bytes: number; sha256: string }> {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    let writtenBytes = 0;

    const readStream = fs.createReadStream(zipPath, {
      start: entry.dataOffset,
      end: entry.dataOffset + entry.compSize - 1,
    });
    const outStream = fs.createWriteStream(destPath);

    const onError = (err: Error) => {
      readStream.destroy();
      outStream.destroy();
      reject(err);
    };

    readStream.on('error', onError);
    outStream.on('error', onError);
    outStream.on('finish', () => resolve({ bytes: writtenBytes, sha256: hash.digest('hex') }));

    if (entry.method === 0) {
      readStream.on('data', (chunk: string | Buffer) => {
        const b = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        hash.update(b);
        writtenBytes += b.length;
      });
      readStream.pipe(outStream);
    } else if (entry.method === 8) {
      const inflater = zlib.createInflateRaw();
      inflater.on('error', onError);
      inflater.on('data', (chunk: Buffer) => {
        hash.update(chunk);
        writtenBytes += chunk.length;
      });
      readStream.pipe(inflater).pipe(outStream);
    } else {
      onError(new Error(`unsupported_zip_method: ${entry.method}`));
    }
  });
}

function extractCommitFromManifest(manifest: Record<string, unknown>): string | undefined {
  for (const key of ['source_commit', 'sourceCommit', 'resourceSourceCommit', 'resource_source_commit']) {
    if (typeof manifest[key] === 'string' && manifest[key].trim()) {
      return (manifest[key] as string).trim();
    }
  }
  const fixed = manifest.apk_fixed_resource;
  if (fixed && typeof fixed === 'object' && !Array.isArray(fixed)) {
    return extractCommitFromManifest(fixed as Record<string, unknown>);
  }
  return undefined;
}

function extractShaFromManifest(manifest: Record<string, unknown>, innerName: string): string | undefined {
  for (const key of ['payload_sha256', 'payloadSha256', 'zip_sha256', 'zipSha256', 'sha256']) {
    if (typeof manifest[key] === 'string' && /^[a-f0-9]{64}$/i.test(manifest[key] as string)) {
      return (manifest[key] as string).toLowerCase();
    }
  }
  if (manifest.files && typeof manifest.files === 'object') {
    const files = manifest.files as Record<string, unknown>;
    const row = files[innerName] || files[path.basename(innerName)];
    if (typeof row === 'string' && /^[a-f0-9]{64}$/i.test(row)) return row.toLowerCase();
    if (row && typeof row === 'object' && typeof (row as Record<string, unknown>).sha256 === 'string') {
      return ((row as Record<string, unknown>).sha256 as string).toLowerCase();
    }
  }
  return undefined;
}

export function inspectLocalPackZip(filePath: string): EnvelopeInspection {
  const baseName = path.basename(filePath);
  const entries = listZipEntries(filePath);

  // Check if this is an official 3-piece envelope containing an inner known pack zip
  const innerZip = entries.find((e) => {
    const leaf = path.basename(e.name);
    return leaf.endsWith('.zip') && KNOWN_PACK_NAMES.has(leaf);
  });

  if (innerZip) {
    const targetPackName = path.basename(innerZip.name);
    const kind: EnvelopeInspection['kind'] =
      targetPackName.startsWith('cn_js_') ? 'js-envelope' : 'pack-envelope';

    let manifest: Record<string, unknown> | undefined;
    let expectedSha256: string | undefined;
    let sourceCommit: string | undefined;

    const jsonMetas = entries.filter(
      (e) => e.name.endsWith('.json') && /(?:manifest|meta|release|binding|version)/i.test(e.name)
    );
    for (const jsonMeta of jsonMetas) {
      try {
        const parsed = JSON.parse(readSmallZipEntry(filePath, jsonMeta).toString('utf8')) as Record<string, unknown>;
        if (!manifest) manifest = parsed;
        if (!sourceCommit) sourceCommit = extractCommitFromManifest(parsed);
        if (!expectedSha256) expectedSha256 = extractShaFromManifest(parsed, targetPackName);
      } catch {
        // ignore malformed optional metadata
      }
    }

    const shaFile = entries.find((e) => /\.sha256(?:\.txt)?$/i.test(e.name));
    if (shaFile && !expectedSha256) {
      const txt = readSmallZipEntry(filePath, shaFile).toString('utf8');
      const m = txt.match(/\b([a-f0-9]{64})\b/i);
      if (m) expectedSha256 = m[1].toLowerCase();
    }

    return {
      kind,
      targetPackName,
      innerPayloadEntry: innerZip.name,
      expectedSha256,
      sourceCommit,
      manifest,
    };
  }

  // Otherwise check if it's directly one of the 18 known external packs
  if (KNOWN_PACK_NAMES.has(baseName)) {
    return {
      kind: 'direct-pack',
      targetPackName: baseName,
    };
  }

  // Infer from contents (e.g., renamed cn_offline_delta.zip or cn_js_delta_v2.zip)
  if (entries.some((e) => e.name.startsWith('magica/.cn_offline_pack18/'))) {
    return { kind: 'direct-pack', targetPackName: 'cn_offline_delta.zip' };
  }
  if (entries.some((e) => e.name.startsWith('magica/.cn_offline_pack17/'))) {
    return { kind: 'direct-pack', targetPackName: 'cn_offline_update.zip' };
  }
  if (entries.some((e) => e.name === 'magica/js/view/user/ProfileLocalState.js')) {
    return { kind: 'direct-pack', targetPackName: 'cn_js_delta_v2.zip' };
  }

  return { kind: 'unknown', targetPackName: null };
}
