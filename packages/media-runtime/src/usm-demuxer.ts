/* SPDX-License-Identifier: GPL-3.0-only */

/**
 * Pure-TS CRIWARE Sofdec2 `.usm` (`CRID`) demuxer + CRI Mana keystream decrypter.
 * Matches `CriMovieLayer::init` (`0x90a8a8`, key = `0x143484A86`) and extracts:
 * - `@SFV` video elementary stream (H.264 / VP9 / MPEG)
 * - `@SFA` audio elementary stream (ADX / HCA)
 * - `@CUE` cue-point presence flag (`hasCuePoint` for loop + touch-to-advance)
 */

export const MAGIA_CRI_MANA_KEY = 0x143484a86n;

export interface DemuxedUsm {
  readonly videoData: Buffer;
  readonly videoExt: '.h264' | '.ivf' | '.m2v';
  readonly audioData: Buffer;
  readonly audioExt: '.adx' | '.hca' | '';
  readonly hasCuePoint: boolean;
  readonly encrypted: boolean;
}

interface ManaMasks {
  readonly videoMask1: Uint8Array;
  readonly videoMask2: Uint8Array;
  readonly audioMask: Uint8Array;
}

function buildCriManaMasks(key: bigint): ManaMasks {
  const key1 = Number(key & 0xffffffffn) >>> 0;
  const key2 = Number((key >> 32n) & 0xffffffffn) >>> 0;

  const t = new Uint8Array(0x20);
  t[0x00] = key1 & 0xff;
  t[0x01] = (key1 >>> 8) & 0xff;
  t[0x02] = (key1 >>> 16) & 0xff;
  t[0x03] = ((key1 >>> 24) - 0x34) & 0xff;
  t[0x04] = (key2 + 0xf9) & 0xff;
  t[0x05] = ((key2 >>> 8) ^ 0x13) & 0xff;
  t[0x06] = ((key2 >>> 16) + 0x61) & 0xff;
  t[0x07] = t[0x00] ^ 0xff;
  t[0x08] = (t[0x01] + t[0x02]) & 0xff;
  t[0x09] = (t[0x01] - t[0x07]) & 0xff;
  t[0x0a] = t[0x02] ^ 0xff;
  t[0x0b] = t[0x01] ^ 0xff;
  t[0x0c] = (t[0x0b] + t[0x09]) & 0xff;
  t[0x0d] = (t[0x08] - t[0x03]) & 0xff;
  t[0x0e] = t[0x0d] ^ 0xff;
  t[0x0f] = (t[0x0a] - t[0x0b]) & 0xff;
  t[0x10] = (t[0x08] - t[0x0f]) & 0xff;
  t[0x11] = t[0x10] ^ t[0x07];
  t[0x12] = t[0x0f] ^ 0xff;
  t[0x13] = t[0x03] ^ 0x10;
  t[0x14] = (t[0x04] - 0x32) & 0xff;
  t[0x15] = (t[0x05] + 0xed) & 0xff;
  t[0x16] = t[0x06] ^ 0xf3;
  t[0x17] = (t[0x13] - t[0x0f]) & 0xff;
  t[0x18] = (t[0x15] + t[0x07]) & 0xff;
  t[0x19] = (0x21 - t[0x13]) & 0xff;
  t[0x1a] = t[0x14] ^ t[0x17];
  t[0x1b] = (t[0x16] + t[0x16]) & 0xff;
  t[0x1c] = (t[0x17] + 0x44) & 0xff;
  t[0x1d] = (t[0x03] + t[0x04]) & 0xff;
  t[0x1e] = (t[0x05] - t[0x16]) & 0xff;
  t[0x1f] = t[0x1d] ^ t[0x13];

  const videoMask1 = new Uint8Array(0x20);
  const videoMask2 = new Uint8Array(0x20);
  const audioMask = new Uint8Array(0x20);
  const audioT = Buffer.from('URUC', 'ascii');

  for (let i = 0; i < 0x20; i++) {
    videoMask1[i] = t[i];
    videoMask2[i] = t[i] ^ 0xff;
    audioMask[i] = (i & 1) === 1 ? audioT[(i >> 1) & 3] : t[i] ^ 0xff;
  }

  return { videoMask1, videoMask2, audioMask };
}

function decryptVideoChunkInPlace(buf: Buffer, masks: ManaMasks): void {
  const size = buf.length;
  if (size < 0x240) return;

  const dataOffset = 0x40;
  const payloadLen = size - dataOffset;
  if (payloadLen < 0x200) return;

  const vm2 = new Uint8Array(masks.videoMask2);
  // Reverse pass from 0x100 to end
  for (let i = 0x100; i < payloadLen; i++) {
    const idx = i & 0x1f;
    buf[dataOffset + i] ^= vm2[idx];
    vm2[idx] = (buf[dataOffset + i] ^ vm2[idx]) & 0xff;
  }

  // Forward pass over first 0x100 bytes using rolling videoMask1
  const vm1 = new Uint8Array(masks.videoMask1);
  for (let i = 0; i < 0x100; i++) {
    const idx = i & 0x1f;
    vm1[idx] ^= buf[dataOffset + 0x100 + i];
    buf[dataOffset + i] ^= vm1[idx];
  }
}

function decryptAudioChunkInPlace(buf: Buffer, masks: ManaMasks): void {
  const size = buf.length;
  if (size <= 0x140) return;
  for (let i = 0x140; i < size; i++) {
    buf[i] ^= masks.audioMask[i & 0x1f];
  }
}

function isPlaintextVideoStream(chunk: Buffer): boolean {
  if (chunk.length < 4) return true;
  // H.264 Annex-B start code 00 00 00 01 or 00 00 01
  if (chunk[0] === 0 && chunk[1] === 0 && ((chunk[2] === 0 && chunk[3] === 1) || chunk[2] === 1)) {
    return true;
  }
  // VP9 IVF header "DKIF"
  if (chunk[0] === 0x44 && chunk[1] === 0x4b && chunk[2] === 0x49 && chunk[3] === 0x46) {
    return true;
  }
  // MPEG-1/2 start code 00 00 01 B3 / BA
  if (chunk[0] === 0 && chunk[1] === 0 && chunk[2] === 1 && (chunk[3] === 0xb3 || chunk[3] === 0xba)) {
    return true;
  }
  return false;
}

function detectVideoExt(buf: Buffer): '.h264' | '.ivf' | '.m2v' {
  if (buf.length >= 4 && buf[0] === 0x44 && buf[1] === 0x4b && buf[2] === 0x49 && buf[3] === 0x46) {
    return '.ivf';
  }
  if (buf.length >= 4 && buf[0] === 0 && buf[1] === 0 && buf[2] === 1 && (buf[3] === 0xb3 || buf[3] === 0xba)) {
    return '.m2v';
  }
  return '.h264';
}

function detectAudioExt(buf: Buffer): '.adx' | '.hca' | '' {
  if (buf.length < 4) return '';
  // CRI ADX header starts with 0x80 0x00
  if (buf[0] === 0x80 && buf[1] === 0x00) return '.adx';
  // CRI HCA header "HCA\0" (0x48434100) or encrypted 0xC8C3C100
  if (
    (buf[0] === 0x48 && buf[1] === 0x43 && buf[2] === 0x41) ||
    (buf[0] === 0xc8 && buf[1] === 0xc3 && buf[2] === 0xc1)
  ) {
    return '.hca';
  }
  return '.hca';
}

/**
 * Inspects a `@UTF` metadata block inside a `@CUE` chunk to check whether `rows > 0`.
 * Standard CRI `@UTF` header layout:
 * +0x00: "@UTF" (4B), +0x04: tableSize (BE u32), +0x08: unknown/ver (u16), +0x0A: rowsOffset (BE u16),
 * +0x0C: stringsOffset (BE u32), +0x10: dataOffset (BE u32), +0x14: tableNameOffset (BE u32),
 * +0x18: numFields (BE u16), +0x1A: rowSize (BE u16), +0x1C: numRows (BE u32)
 */
function utfBlockHasRows(payload: Buffer): boolean {
  if (payload.length < 0x20) return false;
  if (payload.subarray(0, 4).toString('ascii') !== '@UTF') return false;
  const numRows = payload.readUInt32BE(0x1c);
  return numRows > 0;
}

export function demuxUsmBuffer(usm: Buffer, manaKey: bigint = MAGIA_CRI_MANA_KEY): DemuxedUsm {
  if (usm.length < 32 || usm.subarray(0, 4).toString('ascii') !== 'CRID') {
    throw new Error('invalid_usm_header');
  }

  const videoChunks: Buffer[] = [];
  const audioChunks: Buffer[] = [];
  let hasCuePoint = false;
  let detectedEncrypted: boolean | null = null;
  const masks = buildCriManaMasks(manaKey);

  let off = 0;
  while (off + 32 <= usm.length) {
    const sig = usm.subarray(off, off + 4).toString('ascii');
    const chunkSize = usm.readUInt32BE(off + 4);
    const dataOffset = usm.readUInt16BE(off + 8);
    const padding = usm.readUInt16BE(off + 10);
    const dataType = usm[off + 15];

    const nextOff = off + 8 + chunkSize;
    if (chunkSize < dataOffset || nextOff > usm.length) break;

    const start = off + 8 + dataOffset;
    const payloadLen = Math.max(0, chunkSize - dataOffset - padding);

    if (sig === '@CUE' && (dataType === 0 || dataType === 3) && payloadLen > 0) {
      const slice = usm.subarray(start, start + payloadLen);
      if (dataType === 0 || utfBlockHasRows(slice)) {
        hasCuePoint = true;
      }
    } else if (dataType === 0 && payloadLen > 0) {
      if (sig === '@SFV') {
        const chunk = Buffer.from(usm.subarray(start, start + payloadLen));
        if (detectedEncrypted === null) {
          detectedEncrypted = !isPlaintextVideoStream(chunk);
        }
        if (detectedEncrypted) {
          decryptVideoChunkInPlace(chunk, masks);
        }
        videoChunks.push(chunk);
      } else if (sig === '@SFA') {
        const chunk = Buffer.from(usm.subarray(start, start + payloadLen));
        if (detectedEncrypted) {
          decryptAudioChunkInPlace(chunk, masks);
        }
        audioChunks.push(chunk);
      }
    }

    off = nextOff;
  }

  const videoData = Buffer.concat(videoChunks);
  const audioData = Buffer.concat(audioChunks);

  return {
    videoData,
    videoExt: detectVideoExt(videoData),
    audioData,
    audioExt: detectAudioExt(audioData),
    hasCuePoint,
    encrypted: Boolean(detectedEncrypted),
  };
}
