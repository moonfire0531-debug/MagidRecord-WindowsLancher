/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * Zero-dependency Cocos2d `ParticleSystemQuad` `.plist` parser and embedded texture decoder.
 *
 * Many CocoStudio / Particle Designer `.plist` files embed `textureImageData` as
 * Base64 + GZip (or Zlib) compressed PNG **or** macOS uncompressed RGBA TIFF (`MM\0*`).
 * Chromium `<img>` does not decode TIFF natively, so this module transparently converts
 * uncompressed 8-bit RGB/RGBA TIFF into standard PNG bytes using Node's built-in `node:zlib`.
 */
import zlib from 'node:zlib';

export interface CocosParticleConfig {
  readonly emitterType: number;
  readonly maxParticles: number;
  readonly duration: number;
  readonly particleLifespan: number;
  readonly particleLifespanVariance: number;
  readonly angle: number;
  readonly angleVariance: number;
  readonly speed: number;
  readonly speedVariance: number;
  readonly gravityx: number;
  readonly gravityy: number;
  readonly radialAcceleration: number;
  readonly radialAccelVariance: number;
  readonly tangentialAcceleration: number;
  readonly tangentialAccelVariance: number;
  readonly sourcePositionVariancex: number;
  readonly sourcePositionVariancey: number;
  readonly startParticleSize: number;
  readonly startParticleSizeVariance: number;
  readonly finishParticleSize: number;
  readonly finishParticleSizeVariance: number;
  readonly rotationStart: number;
  readonly rotationStartVariance: number;
  readonly rotationEnd: number;
  readonly rotationEndVariance: number;
  readonly startColorRed: number;
  readonly startColorGreen: number;
  readonly startColorBlue: number;
  readonly startColorAlpha: number;
  readonly startColorVarianceRed: number;
  readonly startColorVarianceGreen: number;
  readonly startColorVarianceBlue: number;
  readonly startColorVarianceAlpha: number;
  readonly finishColorRed: number;
  readonly finishColorGreen: number;
  readonly finishColorBlue: number;
  readonly finishColorAlpha: number;
  readonly finishColorVarianceRed: number;
  readonly finishColorVarianceGreen: number;
  readonly finishColorVarianceBlue: number;
  readonly finishColorVarianceAlpha: number;
  readonly blendFuncSource: number;
  readonly blendFuncDestination: number;
  readonly yCoordFlipped: number;
  readonly textureFileName: string;
}

export interface ParsedCocosParticlePlist {
  readonly config: CocosParticleConfig;
  readonly texturePng: Buffer | null;
}

const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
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
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodeRawPixelsToPng(width: number, height: number, pixels: Buffer, samplesPerPixel: 3 | 4): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = samplesPerPixel === 4 ? 6 : 2; // 6=RGBA, 2=RGB
  ihdr[10] = 0; // deflate compression
  ihdr[11] = 0; // adaptive filter
  ihdr[12] = 0; // non-interlaced

  const stride = width * samplesPerPixel;
  const scanlines = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const dstOff = y * (stride + 1);
    scanlines[dstOff] = 0; // filter type 0 (None)
    pixels.copy(scanlines, dstOff + 1, y * stride, (y + 1) * stride);
  }
  const compressed = zlib.deflateSync(scanlines, { level: 6 });

  return Buffer.concat([
    PNG_SIG,
    makePngChunk('IHDR', ihdr),
    makePngChunk('IDAT', compressed),
    makePngChunk('IEND', Buffer.alloc(0)),
  ]);
}

/**
 * Decodes an uncompressed 8-bit RGB/RGBA TIFF buffer (big-endian `MM` or little-endian `II`)
 * into a standard PNG buffer readable by Chromium `<img>`.
 */
export function convertUncompressedTiffToPng(buf: Buffer): Buffer | null {
  if (buf.length < 16) return null;
  const isBE = buf[0] === 0x4d && buf[1] === 0x4d && buf[2] === 0x00 && buf[3] === 0x2a;
  const isLE = buf[0] === 0x49 && buf[1] === 0x49 && buf[2] === 0x2a && buf[3] === 0x00;
  if (!isBE && !isLE) return null;

  const r16 = (off: number): number => (isBE ? buf.readUInt16BE(off) : buf.readUInt16LE(off));
  const r32 = (off: number): number => (isBE ? buf.readUInt32BE(off) : buf.readUInt32LE(off));

  const ifdOff = r32(4);
  if (ifdOff + 2 > buf.length) return null;
  const entryCount = r16(ifdOff);

  let width = 0;
  let height = 0;
  let compression = 1;
  let samplesPerPixel = 4;
  let extraSamples = 2; // 2 = unassociated alpha, 1 = associated (premultiplied)
  let stripOffsets: number[] = [];
  let stripByteCounts: number[] = [];

  const readArrayTag = (type: number, count: number, valueOrOff: number, entryOff: number): number[] => {
    const out: number[] = [];
    if (count === 1) {
      if (type === 3) out.push(r16(entryOff + 8));
      else if (type === 4) out.push(valueOrOff);
      else out.push(valueOrOff);
      return out;
    }
    const elemSize = type === 3 ? 2 : 4;
    const base = count * elemSize <= 4 ? entryOff + 8 : valueOrOff;
    for (let i = 0; i < count; i++) {
      const p = base + i * elemSize;
      if (p + elemSize > buf.length) break;
      out.push(type === 3 ? r16(p) : r32(p));
    }
    return out;
  };

  for (let i = 0; i < entryCount; i++) {
    const eo = ifdOff + 2 + i * 12;
    if (eo + 12 > buf.length) break;
    const tag = r16(eo);
    const type = r16(eo + 2);
    const count = r32(eo + 4);
    const valOff = r32(eo + 8);
    const scalar = count === 1 && type === 3 ? r16(eo + 8) : valOff;

    switch (tag) {
      case 256:
        width = scalar;
        break;
      case 257:
        height = scalar;
        break;
      case 259:
        compression = scalar;
        break;
      case 273:
        stripOffsets = readArrayTag(type, count, valOff, eo);
        break;
      case 277:
        samplesPerPixel = scalar;
        break;
      case 279:
        stripByteCounts = readArrayTag(type, count, valOff, eo);
        break;
      case 338:
        extraSamples = scalar;
        break;
      default:
        break;
    }
  }

  if (
    width <= 0 ||
    height <= 0 ||
    width > 4096 ||
    height > 4096 ||
    compression !== 1 ||
    (samplesPerPixel !== 3 && samplesPerPixel !== 4) ||
    stripOffsets.length === 0
  ) {
    return null;
  }

  const expectedBytes = width * height * samplesPerPixel;
  const pixels = Buffer.alloc(expectedBytes);
  let cursor = 0;
  for (let i = 0; i < stripOffsets.length && cursor < expectedBytes; i++) {
    const start = stripOffsets[i];
    const len = stripByteCounts[i] ?? expectedBytes - cursor;
    const copyLen = Math.min(len, expectedBytes - cursor, Math.max(0, buf.length - start));
    if (copyLen > 0) {
      buf.copy(pixels, cursor, start, start + copyLen);
      cursor += copyLen;
    }
  }

  // Un-premultiply RGB if TIFF marked alpha as associated (premultiplied)
  if (samplesPerPixel === 4 && extraSamples === 1) {
    for (let i = 0; i < expectedBytes; i += 4) {
      const a = pixels[i + 3];
      if (a > 0 && a < 255) {
        pixels[i] = Math.min(255, Math.round((pixels[i] * 255) / a));
        pixels[i + 1] = Math.min(255, Math.round((pixels[i + 1] * 255) / a));
        pixels[i + 2] = Math.min(255, Math.round((pixels[i + 2] * 255) / a));
      }
    }
  }

  return encodeRawPixelsToPng(width, height, pixels, samplesPerPixel);
}

/**
 * Decodes `textureImageData` (base64 + gzip/zlib) from a Cocos2d particle `.plist` into PNG bytes.
 */
export function decodeParticleTextureToPng(base64Data: string): Buffer | null {
  const cleaned = base64Data.replace(/\s+/g, '');
  if (!cleaned) return null;
  let raw: Buffer;
  try {
    raw = Buffer.from(cleaned, 'base64');
  } catch {
    return null;
  }
  if (raw.length < 8) return null;

  let inflated = raw;
  if (raw[0] === 0x1f && raw[1] === 0x8b) {
    try {
      inflated = zlib.gunzipSync(raw);
    } catch {
      return null;
    }
  } else if (raw[0] === 0x78) {
    try {
      inflated = zlib.inflateSync(raw);
    } catch {
      inflated = raw;
    }
  }

  // Already a PNG?
  if (inflated.length >= 8 && inflated.subarray(0, 8).equals(PNG_SIG)) {
    return inflated;
  }
  // Uncompressed TIFF (macOS Particle Designer export)?
  return convertUncompressedTiffToPng(inflated);
}

/**
 * Parses a flat Cocos2d `ParticleSystemQuad` `.plist` XML document.
 * Returns `null` for non-particle plists (such as SpriteFrame atlases).
 */
export function parseCocosParticlePlist(xmlText: string): ParsedCocosParticlePlist | null {
  const cleaned = xmlText.replace(/^\uFEFF/, '');
  // SpriteFrame atlases contain `<key>frames</key>` and no `maxParticles`
  if (!cleaned.includes('<key>maxParticles</key>')) return null;

  const kv = new Map<string, string | number>();
  const re = /<key>([^<]+)<\/key>\s*<(real|integer|string)>([\s\S]*?)<\/\2>/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(cleaned)) !== null) {
    const key = match[1].trim();
    const tag = match[2];
    const rawVal = match[3].trim();
    kv.set(key, tag === 'string' ? rawVal : Number(rawVal));
  }

  const num = (key: string, fallback: number): number => {
    const v = kv.get(key);
    return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
  };
  const str = (key: string): string => {
    const v = kv.get(key);
    return typeof v === 'string' ? v : '';
  };

  const maxParticles = Math.max(0, Math.round(num('maxParticles', 0)));
  const particleLifespan = num('particleLifespan', 0);
  if (maxParticles <= 0 || particleLifespan <= 0) return null;

  const config: CocosParticleConfig = {
    emitterType: Math.round(num('emitterType', 0)),
    maxParticles,
    duration: num('duration', -1),
    particleLifespan,
    particleLifespanVariance: num('particleLifespanVariance', 0),
    angle: num('angle', 90),
    angleVariance: num('angleVariance', 0),
    speed: num('speed', 0),
    speedVariance: num('speedVariance', 0),
    gravityx: num('gravityx', 0),
    gravityy: num('gravityy', 0),
    radialAcceleration: num('radialAcceleration', 0),
    radialAccelVariance: num('radialAccelVariance', 0),
    tangentialAcceleration: num('tangentialAcceleration', 0),
    tangentialAccelVariance: num('tangentialAccelVariance', 0),
    sourcePositionVariancex: num('sourcePositionVariancex', 0),
    sourcePositionVariancey: num('sourcePositionVariancey', 0),
    startParticleSize: num('startParticleSize', 16),
    startParticleSizeVariance: num('startParticleSizeVariance', 0),
    finishParticleSize: num('finishParticleSize', -1),
    finishParticleSizeVariance: num('finishParticleSizeVariance', 0),
    rotationStart: num('rotationStart', 0),
    rotationStartVariance: num('rotationStartVariance', 0),
    rotationEnd: num('rotationEnd', 0),
    rotationEndVariance: num('rotationEndVariance', 0),
    startColorRed: num('startColorRed', 1),
    startColorGreen: num('startColorGreen', 1),
    startColorBlue: num('startColorBlue', 1),
    startColorAlpha: num('startColorAlpha', 1),
    startColorVarianceRed: num('startColorVarianceRed', 0),
    startColorVarianceGreen: num('startColorVarianceGreen', 0),
    startColorVarianceBlue: num('startColorVarianceBlue', 0),
    startColorVarianceAlpha: num('startColorVarianceAlpha', 0),
    finishColorRed: num('finishColorRed', 1),
    finishColorGreen: num('finishColorGreen', 1),
    finishColorBlue: num('finishColorBlue', 1),
    finishColorAlpha: num('finishColorAlpha', 1),
    finishColorVarianceRed: num('finishColorVarianceRed', 0),
    finishColorVarianceGreen: num('finishColorVarianceGreen', 0),
    finishColorVarianceBlue: num('finishColorVarianceBlue', 0),
    finishColorVarianceAlpha: num('finishColorVarianceAlpha', 0),
    blendFuncSource: Math.round(num('blendFuncSource', 770)),
    blendFuncDestination: Math.round(num('blendFuncDestination', 771)),
    yCoordFlipped: Math.round(num('yCoordFlipped', 1)),
    textureFileName: str('textureFileName'),
  };

  const textureImageData = str('textureImageData');
  const texturePng = textureImageData ? decodeParticleTextureToPng(textureImageData) : null;

  return { config, texturePng };
}
