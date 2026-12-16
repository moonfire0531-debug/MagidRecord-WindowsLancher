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
import type { AssetResolver } from '@magia/web-middleware';
import { createStorySpriteAtlas, type StorySpriteAtlas } from './story-sprite-atlas';

export interface StoryStudioHandlerOptions {
  readonly repoRoot: string;
  readonly runtimeAssetsDir: string;
  readonly overridesDir?: string;
  readonly resolver: AssetResolver;
  readonly spriteAtlas?: StorySpriteAtlas;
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
  const spriteAtlas = options.spriteAtlas || createStorySpriteAtlas(resolver);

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
    const cropped = spriteAtlas.getCroppedSprite(name);
    if (!cropped) return notFound();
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
