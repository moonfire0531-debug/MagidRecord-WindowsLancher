/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * Shared pure-TS PNG decoder/cropper and `story_ui_sprites00.plist/.png` frame slicer
 * used by both Story Studio (`/_story-studio/story/official/*`) and the ADV Story Player
 * (`/_story/api/sprite/*`).
 */
import zlib from 'node:zlib';
import type { AssetResolver } from '@magia/web-middleware';

export interface SpriteRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface DecodedPng {
  readonly width: number;
  readonly height: number;
  readonly bitDepth: number;
  readonly colorType: number;
  readonly bpp: number;
  readonly pixels: Buffer;
  readonly extraChunks: Buffer[];
}

export interface SpriteFrameResult {
  readonly mime: string;
  readonly body: Buffer;
}

export interface StorySpriteAtlas {
  getCroppedSprite(frameName: string): Buffer | null;
  getStorySprite(frameName: string): SpriteFrameResult | null;
  listFrameNames(): string[];
}

const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

const CRC32_TABLE = (() => {
  const tbl = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    tbl[n] = c >>> 0;
  }
  return tbl;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC32_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makePngChunk(type: string, data: Buffer): Buffer {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.allocUnsafe(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.allocUnsafe(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function paethPredictor(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

export function decodePng(buf: Buffer): DecodedPng | null {
  if (buf.length < 33 || !buf.subarray(0, 8).equals(PNG_SIGNATURE)) return null;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let interlace = 0;
  const idatParts: Buffer[] = [];
  const extraChunks: Buffer[] = [];

  let offset = 8;
  while (offset + 12 <= buf.length) {
    const len = buf.readUInt32BE(offset);
    const type = buf.subarray(offset + 4, offset + 8).toString('ascii');
    const dataStart = offset + 8;
    const dataEnd = dataStart + len;
    if (dataEnd + 4 > buf.length) return null;
    const data = buf.subarray(dataStart, dataEnd);
    if (type === 'IHDR') {
      if (len < 13) return null;
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
      interlace = data[12];
    } else if (type === 'IDAT') {
      idatParts.push(data);
    } else if (type === 'PLTE' || type === 'tRNS') {
      extraChunks.push(makePngChunk(type, Buffer.from(data)));
    } else if (type === 'IEND') {
      break;
    }
    offset = dataEnd + 4;
  }

  if (width <= 0 || height <= 0 || bitDepth !== 8 || interlace !== 0) return null;
  const bpp =
    colorType === 6 ? 4 : colorType === 2 ? 3 : colorType === 4 ? 2 : colorType === 0 || colorType === 3 ? 1 : 0;
  if (bpp === 0 || idatParts.length === 0) return null;

  const inflated = zlib.inflateSync(Buffer.concat(idatParts));
  const rowBytes = width * bpp;
  if (inflated.length < height * (rowBytes + 1)) return null;

  const pixels = Buffer.allocUnsafe(height * rowBytes);
  for (let y = 0; y < height; y++) {
    const inRow = y * (rowBytes + 1);
    const filter = inflated[inRow];
    const outRow = y * rowBytes;
    const prevRow = (y - 1) * rowBytes;
    for (let i = 0; i < rowBytes; i++) {
      const raw = inflated[inRow + 1 + i];
      const a = i >= bpp ? pixels[outRow + i - bpp] : 0;
      const b = y > 0 ? pixels[prevRow + i] : 0;
      const c = y > 0 && i >= bpp ? pixels[prevRow + i - bpp] : 0;
      let val: number;
      if (filter === 0) val = raw;
      else if (filter === 1) val = (raw + a) & 0xff;
      else if (filter === 2) val = (raw + b) & 0xff;
      else if (filter === 3) val = (raw + ((a + b) >>> 1)) & 0xff;
      else if (filter === 4) val = (raw + paethPredictor(a, b, c)) & 0xff;
      else return null;
      pixels[outRow + i] = val;
    }
  }

  return { width, height, bitDepth, colorType, bpp, pixels, extraChunks };
}

export function encodeCroppedPng(src: DecodedPng, rect: SpriteRect): Buffer | null {
  const x = Math.max(0, Math.min(src.width, Math.floor(rect.x)));
  const y = Math.max(0, Math.min(src.height, Math.floor(rect.y)));
  const w = Math.max(0, Math.min(src.width - x, Math.floor(rect.width)));
  const h = Math.max(0, Math.min(src.height - y, Math.floor(rect.height)));
  if (w <= 0 || h <= 0) return null;

  const srcStride = src.width * src.bpp;
  const dstRowBytes = w * src.bpp;
  const raw = Buffer.allocUnsafe(h * (dstRowBytes + 1));
  for (let r = 0; r < h; r++) {
    const outOff = r * (dstRowBytes + 1);
    raw[outOff] = 0; // filter None
    const inOff = (y + r) * srcStride + x * src.bpp;
    src.pixels.copy(raw, outOff + 1, inOff, inOff + dstRowBytes);
  }

  const ihdr = Buffer.allocUnsafe(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = src.bitDepth;
  ihdr[9] = src.colorType;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idat = zlib.deflateSync(raw);
  return Buffer.concat([
    PNG_SIGNATURE,
    makePngChunk('IHDR', ihdr),
    ...src.extraChunks,
    makePngChunk('IDAT', idat),
    makePngChunk('IEND', Buffer.alloc(0)),
  ]);
}

export function parseStorySpritePlist(xml: string): Map<string, SpriteRect> {
  const frames = new Map<string, SpriteRect>();
  const framesStart = xml.indexOf('<key>frames</key>');
  if (framesStart < 0) return frames;
  const slice = xml.slice(framesStart);
  const entryRe = /<key>([^<]+)<\/key>\s*<dict>([\s\S]*?)<\/dict>/g;
  let match: RegExpExecArray | null;
  while ((match = entryRe.exec(slice)) !== null) {
    const name = match[1].trim();
    const body = match[2];
    const readInt = (k: string): number | null => {
      const m = body.match(new RegExp(`<key>${k}</key>\\s*<integer>(-?\\d+)</integer>`));
      return m ? Number.parseInt(m[1], 10) : null;
    };
    const x = readInt('x');
    const y = readInt('y');
    const width = readInt('width');
    const height = readInt('height');
    if (x !== null && y !== null && width !== null && height !== null && width > 0 && height > 0) {
      frames.set(name, { x, y, width, height });
    }
  }
  return frames;
}

function getSpriteMime(name: string): string {
  const s = name.toLowerCase();
  if (s.endsWith('.png')) return 'image/png';
  if (s.endsWith('.jpg') || s.endsWith('.jpeg')) return 'image/jpeg';
  if (s.endsWith('.webp')) return 'image/webp';
  if (s.endsWith('.json') || s.endsWith('.exportjson')) return 'application/json; charset=utf-8';
  if (s.endsWith('.plist')) return 'application/xml; charset=utf-8';
  return 'application/octet-stream';
}

export function createStorySpriteAtlas(resolver: AssetResolver): StorySpriteAtlas {
  let cachedFrames: Map<string, SpriteRect> | null = null;
  let cachedSpriteSheet: DecodedPng | null = null;
  const croppedCache = new Map<string, Buffer>();

  function ensureFrames(): Map<string, SpriteRect> | null {
    if (!cachedFrames) {
      const plistHit = resolver.readNativeResource('package/story/story_ui_sprites00.plist');
      if (!plistHit) return null;
      cachedFrames = parseStorySpritePlist(plistHit.body.toString('utf8'));
    }
    return cachedFrames;
  }

  function getCroppedSprite(frameName: string): Buffer | null {
    if (!frameName || frameName.includes('..') || frameName.includes('\\') || frameName.includes('\0')) {
      return null;
    }
    const lookupName = frameName === 'adv_log_r.png' ? 'adv_log_l.png' : frameName;
    const cached = croppedCache.get(lookupName);
    if (cached) return cached;

    const frames = ensureFrames();
    if (!frames) return null;
    const rect = frames.get(lookupName);
    if (!rect) return null;

    if (!cachedSpriteSheet) {
      const pngHit = resolver.readNativeResource('package/story/story_ui_sprites00.png');
      if (!pngHit) return null;
      cachedSpriteSheet = decodePng(pngHit.body);
      if (!cachedSpriteSheet) return null;
    }

    const cropped = encodeCroppedPng(cachedSpriteSheet, rect);
    if (!cropped) return null;
    croppedCache.set(lookupName, cropped);
    return cropped;
  }

  function getStorySprite(frameName: string): SpriteFrameResult | null {
    const clean = String(frameName || '').trim().replace(/^\/+/, '');
    if (!clean || !/^[A-Za-z0-9_./-]+$/.test(clean) || clean.includes('..')) {
      return null;
    }

    // 1. Direct file under package/story/
    const direct = resolver.readNativeResource(`package/story/${clean}`);
    if (direct) {
      return { mime: getSpriteMime(clean), body: direct.body };
    }

    // 2. Cropped sprite frame from package/story/story_ui_sprites00.plist/.png
    const cropped = getCroppedSprite(clean);
    if (cropped) {
      return { mime: 'image/png', body: cropped };
    }

    // 3. Common UI/input form fallbacks (e.g. common_adv_form.png)
    const fallbackPaths = [
      `package/common/${clean}`,
      `resource/image_native/scene/input/${clean}`,
      `resource/image_native/effect/story/${clean}`,
    ];
    for (const rel of fallbackPaths) {
      const hit = resolver.readNativeResource(rel);
      if (hit) {
        return { mime: getSpriteMime(clean), body: hit.body };
      }
    }

    return null;
  }

  function listFrameNames(): string[] {
    const frames = ensureFrames();
    return frames ? Array.from(frames.keys()) : [];
  }

  return {
    getCroppedSprite,
    getStorySprite,
    listFrameNames,
  };
}
