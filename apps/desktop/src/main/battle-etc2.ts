/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * RGBA8 ETC2/EAC base level used by mobile battle effect atlases.
 * Khronos Data Format Specification 1.3, ETC2 and EAC block layouts
 * https://registry.khronos.org/DataFormat/specs/1.3/dataformat.1.3.html
 */
const RGB_DELTA = [
  [2, 8], [5, 17], [9, 29], [13, 42], [18, 60], [24, 80], [33, 106], [47, 183],
];
const DISTANCE = [3, 6, 11, 16, 23, 32, 41, 64];
const ALPHA_DELTA = [
  [3, 6, 9, 15], [3, 7, 10, 13], [2, 5, 8, 13], [2, 4, 6, 13],
  [3, 6, 8, 12], [3, 7, 9, 11], [4, 7, 8, 11], [3, 5, 8, 11],
  [2, 6, 8, 10], [2, 5, 8, 10], [2, 4, 8, 10], [2, 5, 7, 10],
  [3, 4, 7, 10], [1, 2, 3, 10], [4, 6, 8, 9], [3, 5, 7, 9],
];

function expand5(n: number): number { return (n << 3) | (n >> 2); }
function expand6(n: number): number { return (n << 2) | (n >> 4); }
function expand7(n: number): number { return (n << 1) | (n >> 6); }
function second(n: number): number { return (n >> 3) + (n & 3) - (n & 4); }

/** Input is one complete mip level of 4 x 4 blocks in KTX file order. */
export function decodeEtc2Rgba(src: Buffer, width: number, height: number): Buffer | null {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 ||
      width > 2048 || height > 2048 || src.length !== Math.ceil(width / 4) * Math.ceil(height / 4) * 16) {
    return null;
  }
  const pixels = new Uint8ClampedArray(width * height * 4);
  let offset = 0;
  for (let y0 = 0; y0 < height; y0 += 4) {
    for (let x0 = 0; x0 < width; x0 += 4, offset += 16) {
      const base = src[offset];
      const multiplier = src[offset + 1] >> 4;
      const alpha = ALPHA_DELTA[src[offset + 1] & 15];
      const p = offset + 8;
      const r = src[p], g = src[p + 1], b = src[p + 2], mode = src[p + 3];
      const r2 = second(r), g2 = second(g), b2 = second(b);
      const selectors = src.readUInt32BE(p + 4);
      const table = [RGB_DELTA[mode >> 5], RGB_DELTA[(mode >> 2) & 7]];
      let colors: number[][];
      let biases: number[] | undefined;
      let planar = false;
      // A differential overflow selects T, H or planar mode, in that order.
      if (!(mode & 2)) {
        colors = [[(r >> 4) * 17, (g >> 4) * 17, (b >> 4) * 17],
          [(r & 15) * 17, (g & 15) * 17, (b & 15) * 17]];
      } else if (r2 < 0 || r2 > 31) {
        const first = [(((r >> 1) & 12) | (r & 3)) * 17, (g >> 4) * 17, (g & 15) * 17];
        const other = [(b >> 4) * 17, (b & 15) * 17, (mode >> 4) * 17];
        const d = DISTANCE[((mode >> 1) & 6) | (mode & 1)];
        colors = [first, other, other, other];
        biases = [0, d, 0, -d];
      } else if (g2 < 0 || g2 > 31) {
        const first = [(r >> 3) & 15, ((r & 7) << 1) | ((g >> 4) & 1),
          (g & 8) | ((g & 3) << 1) | (b >> 7)];
        const other = [(b >> 3) & 15, ((b & 7) << 1) | (mode >> 7), (mode >> 3) & 15];
        const code = (c: number[]) => (c[0] << 8) | (c[1] << 4) | c[2];
        const d = DISTANCE[(mode & 4) | ((mode & 1) << 1) | Number(code(first) >= code(other))];
        colors = [first, first, other, other].map((c) => c.map((v) => 17 * v));
        biases = [d, -d, d, -d];
      } else if (b2 < 0 || b2 > 31) {
        planar = true;
        const a = src[p + 4], c = src[p + 5], e = src[p + 6], f = src[p + 7];
        colors = [
          [expand6((r >> 1) & 63), expand7(((r & 1) << 6) | ((g >> 1) & 63)),
            expand6(((g & 1) << 5) | (b & 24) | ((b & 3) << 1) | (mode >> 7))],
          [expand6(((mode >> 1) & 62) | (mode & 1)), expand7(a >> 1), expand6(((a & 1) << 5) | (c >> 3))],
          [expand6(((c & 7) << 3) | (e >> 5)), expand7(((e & 31) << 2) | (f >> 6)), expand6(f & 63)],
        ];
      } else {
        colors = [[expand5(r >> 3), expand5(g >> 3), expand5(b >> 3)],
          [expand5(r2), expand5(g2), expand5(b2)]];
      }
      for (let y = 0; y < 4 && y0 + y < height; y++) {
        for (let x = 0; x < 4 && x0 + x < width; x++) {
          const dst = ((y0 + y) * width + x0 + x) * 4;
          const i = 4 * x + y;
          const bit = i * 3;
          const selector = (src.readUInt16BE(offset + 2 + (bit >> 3)) >> (13 - (bit & 7))) & 7;
          const delta = alpha[selector & 3];
          pixels[dst + 3] = base + multiplier * (selector < 4 ? -delta : delta - 1);
          if (planar) {
            for (let k = 0; k < 3; k++) {
              const origin = colors[0][k];
              pixels[dst + k] = origin + ((x * (colors[1][k] - origin) + y * (colors[2][k] - origin) + 2) >> 2);
            }
          } else {
            const idx = ((selectors >> i) & 1) | ((selectors >> (15 + i)) & 2);
            const half = (mode & 1) ? y >> 1 : x >> 1;
            const color = colors[biases ? idx : half];
            const bias = biases ? biases[idx] : table[half][idx & 1] * (idx >= 2 ? -1 : 1);
            pixels[dst] = color[0] + bias;
            pixels[dst + 1] = color[1] + bias;
            pixels[dst + 2] = color[2] + bias;
          }
        }
      }
    }
  }
  return Buffer.from(pixels.buffer);
}
