/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * The mobile battle texture bundles contain several encodings. The stance
 * silhouette, glints and colour ramps have ordinary uncompressed DDS copies.
 * Read only these small base levels. Other material channels and mipmaps
 * stay in the asset pack.
 */
interface TextureChunk {
  tag: string;
  bytes: Buffer;
}

export function* textureChunks(data: Buffer, offset = 0): Generator<TextureChunk> {
  while (offset <= data.length - 8) {
    const tag = data.toString('latin1', offset, offset + 4);
    const length = data.readUInt32LE(offset + 4);
    offset += 8;
    if (length > data.length - offset) return;
    yield { tag, bytes: data.subarray(offset, offset + length) };
    offset += Math.ceil(length / 4) * 4;
  }
}

export interface BattleLoopTextures {
  readonly masks: Record<string, string>;
  readonly ramps: string[];
}

/** Input is a native .mobile.vfxt asset. Output contains L8 masks and BGRA8 colour ramps. */
export function readBattleLoopTextures(data: Buffer | undefined): BattleLoopTextures | null {
  if (!data || data.length < 12 || data.length > 1024 * 1024 ||
      data.toString('ascii', 0, 4) !== 'CxeT' || data.readUInt32LE(4) !== 4) return null;
  const masks: Record<string, string> = {};
  const ramps: string[] = [];
  for (const record of textureChunks(data, 12)) {
    if (record.tag !== 'xeT\0') continue;
    for (const { tag, bytes } of textureChunks(record.bytes)) {
      if (tag !== 'ABGR' || bytes.length < 128 || bytes.toString('ascii', 0, 4) !== 'DDS ' ||
          bytes.readUInt32LE(4) !== 124 || bytes.readUInt32LE(76) !== 32) continue;
      const height = bytes.readUInt32LE(12);
      const width = bytes.readUInt32LE(16);
      const flags = bytes.readUInt32LE(80);
      const bits = bytes.readUInt32LE(88);
      if (flags === 0x20000 && bits === 8 && bytes.readUInt32LE(92) === 255) {
        const size = width + 'x' + height;
        if (!['32x32', '64x64', '128x32', '128x128'].includes(size) || bytes.length < 128 + width * height) continue;
        masks[size] = bytes.toString('base64', 128, 128 + width * height);
      } else if (width === 128 && height === 4 && flags === 65 && bits === 32 &&
          bytes.readUInt32LE(92) === 0xff0000 && bytes.readUInt32LE(100) === 255 &&
          bytes.length >= 128 + width * height * 4 && ramps.length < 2) {
        ramps.push(bytes.toString('base64', 128, 128 + width * 4));
      }
    }
  }
  return ramps.length === 2 && Object.keys(masks).length ? { masks, ramps } : null;
}
