/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * Local HTTP asset & API handler for「映写台 · 剧情编辑器」(story-studio),
 * ported directly from Android CNStoryStudio.java (v1.8.2).
 *
 * Independent of save slots, offline runtime sessions, and external network.
 * Supports both `/_story-studio/*` and root-relative URLs issued by studio.js / index.html.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import type { AssetResolver } from '@magia/web-middleware';

export interface StoryStudioHandlerOptions {
  readonly repoRoot: string;
  readonly runtimeAssetsDir: string;
  readonly overridesDir?: string;
  readonly resolver: AssetResolver;
}

export interface StoryStudioResponse {
  readonly status: number;
  readonly mime: string;
  readonly body: Buffer;
}

export interface StoryStudioHandler {
  hasModelEngine(): boolean;
  isStudioPath(pathname: string, searchParams: URLSearchParams): boolean;
  extractRelativePath(pathname: string, searchParams: URLSearchParams): string | null;
  handle(relPath: string, searchParams: URLSearchParams): StoryStudioResponse;
}

interface SpriteRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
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

interface DecodedPng {
  readonly width: number;
  readonly height: number;
  readonly bitDepth: number;
  readonly colorType: number;
  readonly bpp: number;
  readonly pixels: Buffer;
  readonly extraChunks: Buffer[];
}

function decodePng(buf: Buffer): DecodedPng | null {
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
  const bpp = colorType === 6 ? 4 : colorType === 2 ? 3 : colorType === 4 ? 2 : colorType === 0 || colorType === 3 ? 1 : 0;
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

function encodeCroppedPng(src: DecodedPng, rect: SpriteRect): Buffer | null {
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

function parseStorySpritePlist(xml: string): Map<string, SpriteRect> {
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

function getStudioMime(name: string): string {
  const s = name.toLowerCase();
  if (s.endsWith('.ttf')) return 'font/ttf';
  if (s.endsWith('.html')) return 'text/html; charset=utf-8';
  if (s.endsWith('.js') || s.endsWith('.mjs')) return 'application/javascript; charset=utf-8';
  if (s.endsWith('.css')) return 'text/css; charset=utf-8';
  if (s.endsWith('.plist')) return 'application/xml; charset=utf-8';
  if (s.endsWith('.png')) return 'image/png';
  if (s.endsWith('.jpg') || s.endsWith('.jpeg')) return 'image/jpeg';
  if (s.endsWith('.webp')) return 'image/webp';
  if (s.endsWith('.wasm')) return 'application/wasm';
  if (s.endsWith('.json') || s.endsWith('.exportjson')) return 'application/json; charset=utf-8';
  return 'application/octet-stream';
}

function isSafeStudioRel(p: string): boolean {
  if (!p || p.length > 768 || p.startsWith('/') || p.includes('//') || p.includes('\\') || p.includes('\0')) {
    return false;
  }
  for (const seg of p.split('/')) {
    if (seg === '.' || seg === '..') return false;
  }
  return true;
}

const STUDIO_PREFIX = '/_story-studio/';

const ROOT_STUDIO_EXACT = new Set<string>([
  '/list.json',
  '/fonts/mbm_20160902.ttf',
  '/Core/live2dcubismcore.js',
  '/studio-boot.mjs',
  '/studio-audio.mjs',
  '/studio-se.mjs',
]);

const ROOT_STUDIO_PREFIXES: readonly string[] = [
  '/story-editor/',
  '/library/',
  '/scripts/',
  '/installed/',
  '/thumb/',
  '/story/',
  '/effect/story/ef_adv_tap/',
  '/gamedata/',
  '/player/',
  '/vendor/',
];

export function createStoryStudioHandler(options: StoryStudioHandlerOptions): StoryStudioHandler {
  const repoRoot = path.resolve(options.repoRoot);
  const runtimeAssetsDir = path.resolve(options.runtimeAssetsDir);
  const apkAssets = path.join(runtimeAssetsDir, 'apk-extracted', 'assets');
  const studioRoot = path.join(apkAssets, 'magia', 'story-studio');
  const resolver = options.resolver;

  let cachedFrames: Map<string, SpriteRect> | null = null;
  let cachedSpriteSheet: DecodedPng | null = null;
  const croppedIconCache = new Map<string, Buffer>();

  let lastInstalledFolder = '';
  let lastInstalledNames: string[] = [];

  function resolveCubismCoreFile(): string | null {
    const candidates = [
      path.join(studioRoot, 'Core', 'live2dcubismcore.js'),
      process.env.MAGIA_CUBISM_CORE_PATH || '',
      path.join(repoRoot, 'tools', 'bin', 'live2d-cubism-core', 'live2dcubismcore.min.js'),
    ].filter(Boolean);
    for (const c of candidates) {
      try {
        if (fs.existsSync(c) && fs.statSync(c).isFile() && fs.statSync(c).size > 0) {
          return c;
        }
      } catch {
        // continue
      }
    }
    return null;
  }

  function hasModelEngine(): boolean {
    return resolveCubismCoreFile() !== null;
  }

  function isStudioPath(pathname: string, searchParams: URLSearchParams): boolean {
    if (pathname === '/_story-studio' || pathname.startsWith(STUDIO_PREFIX)) return true;
    if (pathname === '/index.html' && searchParams.get('storyStudio') === '1') return true;
    if (ROOT_STUDIO_EXACT.has(pathname)) return true;
    for (const prefix of ROOT_STUDIO_PREFIXES) {
      if (pathname.startsWith(prefix)) return true;
    }
    return false;
  }

  function extractRelativePath(pathname: string, searchParams: URLSearchParams): string | null {
    if (pathname === '/_story-studio') return 'story-editor/index.html';
    let raw: string | null = null;
    if (pathname.startsWith(STUDIO_PREFIX)) {
      raw = pathname.slice(STUDIO_PREFIX.length);
    } else if (pathname === '/index.html' && searchParams.get('storyStudio') === '1') {
      raw = 'index.html';
    } else if (isStudioPath(pathname, searchParams)) {
      raw = pathname.slice(1);
    }
    if (raw === null) return null;
    let decoded: string;
    try {
      decoded = decodeURIComponent(raw);
    } catch {
      return null;
    }
    if (decoded === '' || decoded.endsWith('/')) {
      decoded += 'index.html';
    }
    return decoded;
  }

  function notFound(): StoryStudioResponse {
    return { status: 404, mime: 'text/plain; charset=utf-8', body: Buffer.alloc(0) };
  }

  function serveFont(): StoryStudioResponse {
    if (options.overridesDir) {
      const custom = path.join(path.resolve(options.overridesDir), 'fonts', 'mbm_20160902.ttf');
      if (fs.existsSync(custom) && fs.statSync(custom).isFile()) {
        return { status: 200, mime: 'font/ttf', body: fs.readFileSync(custom) };
      }
    }
    const vfsHit = resolver.readNativeResource('fonts/mbm_20160902.ttf');
    if (vfsHit) {
      return { status: 200, mime: 'font/ttf', body: vfsHit.body };
    }
    const apkFont = path.join(apkAssets, 'fonts', 'mbm_20160902.ttf');
    if (fs.existsSync(apkFont)) {
      return { status: 200, mime: 'font/ttf', body: fs.readFileSync(apkFont) };
    }
    return notFound();
  }

  function serveModelList(): StoryStudioResponse {
    const models: Record<string, string> = {};
    const dirs = resolver.listNativeDirectory('resource/image_native/live2d_v4');
    for (const entry of dirs) {
      if (!entry.isDir) continue;
      const id = entry.name;
      if (/^[0-9]{4,10}$/.test(id) && resolver.hasNativeResource(`resource/image_native/live2d_v4/${id}/model.model3.json`)) {
        models[id] = id;
      }
    }
    return {
      status: 200,
      mime: 'application/json; charset=utf-8',
      body: Buffer.from(JSON.stringify({ local: { models } }), 'utf8'),
    };
  }

  function serveLibraryList(rel: string): StoryStudioResponse {
    const tail = rel.slice('library/'.length);
    if (!tail.endsWith('index.json')) return notFound();
    const sub = tail.slice(0, -'index.json'.length);
    if (sub && !sub.endsWith('/')) return notFound();
    const entries = resolver.listNativeDirectory(`resource/scenario/json/adv/${sub}`);
    const names: string[] = [];
    for (const entry of entries) {
      if (!isSafeStudioRel(entry.name)) continue;
      if (entry.isDir) {
        names.push(`${entry.name}/`);
      } else if (entry.name.endsWith('.json')) {
        names.push(entry.name);
      }
    }
    return {
      status: 200,
      mime: 'application/json; charset=utf-8',
      body: Buffer.from(JSON.stringify(names), 'utf8'),
    };
  }

  function serveInstalled(rel: string, searchParams: URLSearchParams): StoryStudioResponse {
    const tail = rel.slice('installed/'.length);
    if (!tail.endsWith('/index.json')) return notFound();
    const kind = tail.slice(0, -'/index.json'.length);
    const isBg = kind === 'bg';
    const isFullvoiceRoot = kind === 'fullvoice';
    if (!isBg && !/^(?:voice|fullvoice(?:\/section_[A-Za-z0-9_-]+)?|bgm|jingle|surround)$/.test(kind)) {
      return notFound();
    }
    const folder = isBg ? 'resource/image_native/bg/story' : `resource/sound_native/${kind}`;
    const query = (searchParams.get('q') || '').toLowerCase().trim();
    const fromRaw = searchParams.get('from');
    const skip = fromRaw ? Math.max(0, Number.parseInt(fromRaw, 10) || 0) : 0;
    const limit = isBg ? 8 : 16;

    if (folder !== lastInstalledFolder) {
      const entries = resolver.listNativeDirectory(folder);
      const filtered: string[] = [];
      for (const entry of entries) {
        const name = entry.name;
        if (!name || name.startsWith('.') || !isSafeStudioRel(name)) continue;
        if (isFullvoiceRoot) {
          if (entry.isDir && name.startsWith('section_')) filtered.push(name);
        } else if (isBg) {
          if (!entry.isDir && /\.(?:jpe?g|png|webp)$/i.test(name)) filtered.push(name);
        } else {
          if (!entry.isDir && name.endsWith('_hca.hca')) filtered.push(name);
        }
      }
      filtered.sort();
      lastInstalledNames = filtered;
      lastInstalledFolder = folder;
    }

    let count = 0;
    const items: string[] = [];
    for (const name of lastInstalledNames) {
      if (query && !name.toLowerCase().includes(query)) continue;
      if (count++ < skip || items.length >= limit) continue;
      let token = isFullvoiceRoot ? `${name}/` : isBg ? name : name.slice(0, -8);
      if (kind.startsWith('fullvoice/')) token = `${kind}/${token}`;
      items.push(token);
    }

    return {
      status: 200,
      mime: 'application/json; charset=utf-8',
      body: Buffer.from(JSON.stringify({ items, count, from: skip, limit }), 'utf8'),
    };
  }

  function serveSpriteIcon(name: string): StoryStudioResponse {
    const cached = croppedIconCache.get(name);
    if (cached) {
      return { status: 200, mime: 'image/png', body: cached };
    }
    if (!cachedFrames) {
      const plistHit = resolver.readNativeResource('package/story/story_ui_sprites00.plist');
      if (!plistHit) return notFound();
      cachedFrames = parseStorySpritePlist(plistHit.body.toString('utf8'));
    }
    const rect = cachedFrames.get(name);
    if (!rect) return notFound();
    if (!cachedSpriteSheet) {
      const pngHit = resolver.readNativeResource('package/story/story_ui_sprites00.png');
      if (!pngHit) return notFound();
      cachedSpriteSheet = decodePng(pngHit.body);
      if (!cachedSpriteSheet) return notFound();
    }
    const cropped = encodeCroppedPng(cachedSpriteSheet, rect);
    if (!cropped) return notFound();
    croppedIconCache.set(name, cropped);
    return { status: 200, mime: 'image/png', body: cropped };
  }

  function serveStoryOfficial(name: string): StoryStudioResponse {
    if (!/^[A-Za-z0-9_./-]+$/.test(name)) return notFound();
    if (name === 'magireco.acb') {
      const hit = resolver.readNativeResource('resource/sound_native/se/magireco.acb');
      return hit ? { status: 200, mime: 'application/octet-stream', body: hit.body } : notFound();
    }
    if (name === 'loading_char.png') {
      const hit = resolver.readNativeResource('package/loading/loading_char.png');
      return hit ? { status: 200, mime: 'image/png', body: hit.body } : notFound();
    }
    const direct = resolver.readNativeResource(`package/story/${name}`);
    if (direct) {
      return { status: 200, mime: getStudioMime(name), body: direct.body };
    }
    return serveSpriteIcon(name);
  }

  function serveThumb(key: string): StoryStudioResponse {
    if (!/^[A-Za-z0-9_.-]+\.(?:jpg|jpeg|webp|png)$/i.test(key)) return notFound();
    const hit = resolver.readNativeResource(`resource/image_native/bg/story/${key}`);
    if (!hit) return notFound();
    return { status: 200, mime: getStudioMime(key), body: hit.body };
  }

  function serveGameData(key: string): StoryStudioResponse {
    if (/^(?:live2d_v4|chara|bg\/story|effect)\/.+/.test(key)) {
      const hit = resolver.readNativeResource(`resource/image_native/${key}`);
      return hit ? { status: 200, mime: getStudioMime(key), body: hit.body } : notFound();
    }
    if (/^(?:voice|fullvoice|bgm|jingle|surround)\/.+/.test(key)) {
      const hit = resolver.readNativeResource(`resource/sound_native/${key}`);
      return hit ? { status: 200, mime: getStudioMime(key), body: hit.body } : notFound();
    }
    if (key.startsWith('scenario_img/')) {
      const hit = resolver.readNativeResource(`resource/scenario/img/${key.slice('scenario_img/'.length)}`);
      return hit ? { status: 200, mime: getStudioMime(key), body: hit.body } : notFound();
    }
    return notFound();
  }

  function handle(relPath: string, searchParams: URLSearchParams): StoryStudioResponse {
    if (!isSafeStudioRel(relPath)) return notFound();
    if (relPath === 'fonts/mbm_20160902.ttf') return serveFont();
    if (relPath === 'list.json') return serveModelList();
    if (relPath.startsWith('library/')) return serveLibraryList(relPath);
    if (relPath.startsWith('installed/')) return serveInstalled(relPath, searchParams);
    if (relPath.startsWith('thumb/')) return serveThumb(relPath.slice('thumb/'.length));
    if (relPath.startsWith('scripts/') && relPath.endsWith('.json')) {
      const hit = resolver.readNativeResource(`resource/scenario/json/adv/${relPath.slice('scripts/'.length)}`);
      return hit ? { status: 200, mime: 'application/json; charset=utf-8', body: hit.body } : notFound();
    }
    if (relPath.startsWith('story/official/')) {
      return serveStoryOfficial(relPath.slice('story/official/'.length));
    }
    if (relPath.startsWith('effect/story/ef_adv_tap/')) {
      const rest = relPath.slice('effect/story/'.length);
      const hit = resolver.readNativeResource(`package/story/${rest}`);
      return hit ? { status: 200, mime: getStudioMime(relPath), body: hit.body } : notFound();
    }
    if (relPath.startsWith('gamedata/')) {
      return serveGameData(relPath.slice('gamedata/'.length));
    }
    if (relPath === 'Core/live2dcubismcore.js') {
      const corePath = resolveCubismCoreFile();
      if (!corePath) return notFound();
      return {
        status: 200,
        mime: 'application/javascript; charset=utf-8',
        body: fs.readFileSync(corePath),
      };
    }

    // Static story-studio asset from runtime-assets/apk-extracted/assets/magia/story-studio/
    const full = path.resolve(studioRoot, relPath);
    if (!full.startsWith(path.resolve(studioRoot))) return notFound();
    try {
      if (!fs.existsSync(full) || !fs.statSync(full).isFile()) return notFound();
      let body = fs.readFileSync(full);
      // Rewrite Android virtual-origin CSP to 'self' in memory so local HTTP rehearsal iframe works cleanly
      if (relPath === 'index.html') {
        const rewritten = body.toString('utf8').split('https://studio.magia.invalid').join("'self'");
        body = Buffer.from(rewritten, 'utf8');
      }
      return {
        status: 200,
        mime: getStudioMime(relPath),
        body,
      };
    } catch {
      return notFound();
    }
  }

  return {
    hasModelEngine,
    isStudioPath,
    extractRelativePath,
    handle,
  };
}
