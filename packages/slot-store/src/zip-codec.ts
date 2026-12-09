/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * Strict narrow-subset ZIP reader & writer aligned byte-for-byte with
 * Android CNOfflineSlotArchive.inspect() and Python magiasave/zipfmt.py.
 */
import zlib from 'node:zlib';
import {
  getEntryByteLimit,
  isEnvelopePath,
  MAX_ARCHIVE,
  MAX_ENTRIES,
  MAX_TOTAL,
} from './protocol';

const CRC32_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC32_TABLE[i] = c >>> 0;
}

export function crc32(data: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    crc = CRC32_TABLE[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export interface ZipRecord {
  readonly name: string;
  readonly size: number;
  readonly compressed: number;
  readonly crc: number;
  readonly offset: number;
  readonly dataOffset: number;
  readonly end: number;
  readonly mtime: number;
  readonly flags: number;
  readonly method: number;
}

function bad(reason: string): Error {
  return new Error(`save_archive_${reason}`);
}

function parseExtraMtime(buf: Buffer, pos: number, length: number): number {
  if (length === 0) return -1;
  if (
    length !== 9 ||
    buf.readUInt16LE(pos) !== 0x5455 ||
    buf.readUInt16LE(pos + 2) !== 5 ||
    buf[pos + 4] !== 1
  ) {
    throw bad('zip_extra');
  }
  return buf.readUInt32LE(pos + 5);
}

export function inspectNarrowZip(data: Buffer): Map<string, ZipRecord> {
  const size = data.length;
  if (size < 22 || size > MAX_ARCHIVE) throw bad('zip_size');
  const endPos = size - 22;
  if (data.readUInt32LE(endPos) !== 0x06054b50) throw bad('zip_signature');
  if (data.readUInt16LE(endPos + 4) !== 0 || data.readUInt16LE(endPos + 6) !== 0) throw bad('zip_disk');
  const onDisk = data.readUInt16LE(endPos + 8);
  const count = data.readUInt16LE(endPos + 10);
  const centralSize = data.readUInt32LE(endPos + 12);
  const central = data.readUInt32LE(endPos + 16);
  if (
    data.readUInt16LE(endPos + 20) !== 0 ||
    onDisk !== count ||
    count < 2 ||
    count > MAX_ENTRIES ||
    central + centralSize !== endPos
  ) {
    throw bad('zip_directory');
  }

  const interim: Array<{
    name: string;
    size: number;
    compressed: number;
    crc: number;
    offset: number;
    mtime: number;
    flags: number;
    method: number;
  }> = [];
  const seen = new Set<string>();
  let pos = central;
  let total = 0;

  for (let i = 0; i < count; i++) {
    if (pos + 46 > endPos) throw bad('zip_directory');
    if (data.readUInt32LE(pos) !== 0x02014b50) throw bad('zip_signature');
    const needed = data.readUInt16LE(pos + 6);
    const flags = data.readUInt16LE(pos + 8);
    const method = data.readUInt16LE(pos + 10);
    const crc = data.readUInt32LE(pos + 16);
    const compressed = data.readUInt32LE(pos + 20);
    const plain = data.readUInt32LE(pos + 24);
    const nameLen = data.readUInt16LE(pos + 28);
    const extraLen = data.readUInt16LE(pos + 30);
    const commentLen = data.readUInt16LE(pos + 32);
    const disk = data.readUInt16LE(pos + 34);
    const attrs = data.readUInt32LE(pos + 38);
    const offset = data.readUInt32LE(pos + 42);
    const mode = (attrs >>> 16) & 0o170000;

    if (
      needed > 20 ||
      (flags & ~0x808) !== 0 ||
      (method !== 0 && method !== 8) ||
      commentLen !== 0 ||
      disk !== 0 ||
      (mode !== 0 && mode !== 0o100000) ||
      (attrs & 16) !== 0 ||
      compressed === 0xffffffff ||
      plain === 0xffffffff ||
      offset >= central
    ) {
      throw bad('zip_attributes');
    }

    if (nameLen < 1 || nameLen > 96 || pos + 46 + nameLen + extraLen > endPos) {
      throw bad('zip_name');
    }
    const rawName = data.subarray(pos + 46, pos + 46 + nameLen);
    for (let j = 0; j < rawName.length; j++) {
      if (rawName[j] < 32 || rawName[j] > 126) throw bad('zip_name');
    }
    const name = rawName.toString('ascii');
    if (!isEnvelopePath(name)) throw bad('zip_path');
    const mtime = parseExtraMtime(data, pos + 46 + nameLen, extraLen);
    if (seen.has(name)) throw bad('duplicate');
    seen.add(name);

    const cap = getEntryByteLimit(name);
    if (plain > cap || compressed > MAX_ARCHIVE) throw bad('declared_size');
    total += plain;
    if (total > MAX_TOTAL) throw bad('total_size');

    interim.push({ name, size: plain, compressed, crc, offset, mtime, flags, method });
    pos += 46 + nameLen + extraLen + commentLen;
  }

  if (pos !== central + centralSize) throw bad('zip_directory');
  if (!seen.has('manifest.json') || !seen.has('preferences.json')) throw bad('zip_directory');

  interim.sort((a, b) => a.offset - b.offset);
  const records = new Map<string, ZipRecord>();
  let nxt = 0;

  for (const rec of interim) {
    if (rec.offset !== nxt || rec.offset + 30 > central) throw bad('zip_offset');
    const lpos = rec.offset;
    if (data.readUInt32LE(lpos) !== 0x04034b50) throw bad('zip_signature');
    const needed = data.readUInt16LE(lpos + 4);
    if (needed > 20 || data.readUInt16LE(lpos + 6) !== rec.flags || data.readUInt16LE(lpos + 8) !== rec.method) {
      throw bad('zip_header');
    }
    const lcrc = data.readUInt32LE(lpos + 14);
    const lcomp = data.readUInt32LE(lpos + 18);
    const lplain = data.readUInt32LE(lpos + 22);
    const nameLen = data.readUInt16LE(lpos + 26);
    const extraLen = data.readUInt16LE(lpos + 28);
    const start = lpos + 30;
    if (nameLen < 1 || nameLen > 96 || start + nameLen + extraLen > central) throw bad('zip_name');
    const rawName = data.subarray(start, start + nameLen);
    for (let j = 0; j < rawName.length; j++) {
      if (rawName[j] < 32 || rawName[j] > 126) throw bad('zip_name');
    }
    if (rawName.toString('ascii') !== rec.name) throw bad('zip_header');
    if (parseExtraMtime(data, start + nameLen, extraLen) !== rec.mtime) throw bad('zip_extra_conflict');

    if ((rec.flags & 8) === 0) {
      if (lcrc !== rec.crc || lcomp !== rec.compressed || lplain !== rec.size) throw bad('zip_header');
    } else {
      if (
        (lcrc !== 0 && lcrc !== rec.crc) ||
        (lcomp !== 0 && lcomp !== rec.compressed) ||
        (lplain !== 0 && lplain !== rec.size)
      ) {
        throw bad('zip_header');
      }
    }

    const dataOffset = start + nameLen + extraLen;
    nxt = dataOffset + rec.compressed;
    if (nxt > central) throw bad('zip_offset');

    if ((rec.flags & 8) !== 0) {
      if (nxt + 12 > central) throw bad('zip_descriptor');
      if (data.readUInt32LE(nxt) === 0x08074b50) nxt += 4;
      if (nxt + 12 > central) throw bad('zip_descriptor');
      if (
        data.readUInt32LE(nxt) !== rec.crc ||
        data.readUInt32LE(nxt + 4) !== rec.compressed ||
        data.readUInt32LE(nxt + 8) !== rec.size
      ) {
        throw bad('zip_descriptor');
      }
      nxt += 12;
    }
    if (nxt > central) throw bad('zip_offset');

    records.set(rec.name, {
      ...rec,
      dataOffset,
      end: nxt,
    });
  }

  if (nxt !== central) throw bad('zip_gap');
  return records;
}

export function readNarrowZipEntries(data: Buffer): {
  entries: Record<string, Buffer>;
  records: Map<string, ZipRecord>;
} {
  const records = inspectNarrowZip(data);
  const entries: Record<string, Buffer> = {};
  for (const [name, rec] of records.entries()) {
    const compBuf = data.subarray(rec.dataOffset, rec.dataOffset + rec.compressed);
    let plain: Buffer;
    if (rec.method === 0) {
      plain = Buffer.from(compBuf);
    } else {
      plain = zlib.inflateRawSync(compBuf);
    }
    if (plain.length !== rec.size || crc32(plain) !== rec.crc) {
      throw bad('crc');
    }
    entries[name] = plain;
  }
  return { entries, records };
}

/**
 * Builds a strict MagiaOfflineSlotArchive/v1 narrow-subset ZIP and self-verifies via inspectNarrowZip().
 * DOS timestamp is pinned to 1980-01-01 00:00:00 (time=0x0000, date=0x0021) matching magiasave/zipfmt.py.
 */
export function buildNarrowZip(entries: ReadonlyArray<readonly [string, Buffer]>): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  const DOS_TIME = 0x0000;
  const DOS_DATE = 0x0021; // 1980-01-01

  for (const [name, plain] of entries) {
    const nameBuf = Buffer.from(name, 'ascii');
    const comp = zlib.deflateRawSync(plain, { level: 6 });
    const entryCrc = crc32(plain);

    // Local File Header (30 + nameLen)
    const lfh = Buffer.alloc(30 + nameBuf.length);
    lfh.writeUInt32LE(0x04034b50, 0);
    lfh.writeUInt16LE(20, 4); // version needed
    lfh.writeUInt16LE(0, 6); // general purpose bit flag
    lfh.writeUInt16LE(8, 8); // DEFLATE
    lfh.writeUInt16LE(DOS_TIME, 10);
    lfh.writeUInt16LE(DOS_DATE, 12);
    lfh.writeUInt32LE(entryCrc, 14);
    lfh.writeUInt32LE(comp.length, 18);
    lfh.writeUInt32LE(plain.length, 22);
    lfh.writeUInt16LE(nameBuf.length, 26);
    lfh.writeUInt16LE(0, 28); // extra len = 0
    nameBuf.copy(lfh, 30);

    // Central Directory Header (46 + nameLen)
    const cdh = Buffer.alloc(46 + nameBuf.length);
    cdh.writeUInt32LE(0x02014b50, 0);
    cdh.writeUInt16LE(20, 4); // version made by (DOS / 2.0)
    cdh.writeUInt16LE(20, 6); // version needed
    cdh.writeUInt16LE(0, 8); // flags
    cdh.writeUInt16LE(8, 10); // DEFLATE
    cdh.writeUInt16LE(DOS_TIME, 12);
    cdh.writeUInt16LE(DOS_DATE, 14);
    cdh.writeUInt32LE(entryCrc, 16);
    cdh.writeUInt32LE(comp.length, 20);
    cdh.writeUInt32LE(plain.length, 24);
    cdh.writeUInt16LE(nameBuf.length, 28);
    cdh.writeUInt16LE(0, 30); // extra len = 0
    cdh.writeUInt16LE(0, 32); // comment len = 0
    cdh.writeUInt16LE(0, 34); // disk start = 0
    cdh.writeUInt16LE(0, 36); // internal attrs = 0
    cdh.writeUInt32LE(0, 38); // external attrs = 0
    cdh.writeUInt32LE(offset, 42); // relative offset of local header
    nameBuf.copy(cdh, 46);

    localParts.push(lfh, comp);
    centralParts.push(cdh);
    offset += lfh.length + comp.length;
  }

  const centralBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4); // disk number
  eocd.writeUInt16LE(0, 6); // cd start disk
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20); // comment len = 0

  const result = Buffer.concat([...localParts, centralBuf, eocd]);
  // Self-verify against the exact narrow-subset inspector
  inspectNarrowZip(result);
  return result;
}
