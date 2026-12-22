/* SPDX-License-Identifier: GPL-3.0-only */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { URL } from 'node:url';
import {
  getDesktopShellDir,
  getVendorOverlayDir,
  type LauncherController,
} from '@magia/launcher-ui';
import type { MediaDecoderService } from '@magia/media-runtime';
import type { OfflineRuntimeManager } from '@magia/offline-core';
import {
  extractExportJsonTextures,
  parseCocosParticlePlist,
  parseCocosPlist,
} from '@magia/stage-live2d';
import { getMimeType, type AssetResolver } from '@magia/web-middleware';
import { createBattleApiHandler } from './battle-api';
import type { HttpLogEvent } from './diagnostic-log';
import { createEventMapApiHandler } from './event-map-api';
import { createStoryApiHandler } from './story-api';
import { createStorySpriteAtlas, type StorySpriteAtlas } from './story-sprite-atlas';
import { createStoryStudioHandler, type StoryStudioHandler } from './story-studio';

export interface DesktopServerOptions {
  host?: string;
  port?: number;
  repoRoot?: string;
  runtimeAssetsDir?: string;
  overridesDir?: string;
  rendererDir: string;
  resolver: AssetResolver;
  runtime: OfflineRuntimeManager;
  launcher?: LauncherController;
  mediaDecoder?: MediaDecoderService;
  storyStudio?: StoryStudioHandler;
  spriteAtlas?: StorySpriteAtlas;
  onHttpLog?: (ev: HttpLogEvent) => void;
  resolveDiagnosticScreenshot?: (fileName: string) => string | null;
}

export interface RunningDesktopServer {
  readonly server: http.Server;
  readonly host: string;
  readonly port: number;
  readonly origin: string;
  readonly storyStudio: StoryStudioHandler;
  close(): Promise<void>;
}

const VENDOR_OVERLAY_BRIDGE_INJECTION =
  '<script>' +
  'window.MagiaOverlayHost={send:function(raw){if(window.parent&&typeof window.parent.__desktopOverlaySend==="function"){window.parent.__desktopOverlaySend(raw);}}};' +
  'window.addEventListener("DOMContentLoaded",function(){if(window.parent&&typeof window.parent.__desktopOverlayMounted==="function"){window.parent.__desktopOverlayMounted(window);}});' +
  '</script>';

function readJsonBody(req: http.IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > 8 * 1024 * 1024) {
        reject(new Error('request_body_too_large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8');
      if (!text) return resolve({});
      try {
        resolve(JSON.parse(text));
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res: http.ServerResponse, status: number, obj: unknown): void {
  const body = Buffer.from(JSON.stringify(obj), 'utf8');
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function safeStaticFile(baseDir: string, rel: string): string | null {
  const cleaned = rel.replace(/^\/+/, '');
  if (!cleaned || cleaned.includes('..') || cleaned.includes('\\') || cleaned.includes('\0')) return null;
  const full = path.resolve(baseDir, cleaned);
  if (!full.startsWith(path.resolve(baseDir))) return null;
  if (fs.existsSync(full) && fs.statSync(full).isFile()) return full;
  return null;
}

export async function startDesktopAssetServer(
  options: DesktopServerOptions
): Promise<RunningDesktopServer> {
  const host = options.host || '127.0.0.1';
  const requestedPort = options.port ?? 0;
  const rendererDir = path.resolve(options.rendererDir);
  const desktopLauncherDir = getDesktopShellDir();
  const vendorOverlayDir = getVendorOverlayDir();
  const repoRoot = options.repoRoot ? path.resolve(options.repoRoot) : path.resolve(rendererDir, '..', '..', '..', '..');
  const runtimeAssetsDir = options.runtimeAssetsDir
    ? path.resolve(options.runtimeAssetsDir)
    : path.join(repoRoot, 'runtime-assets');
  const spriteAtlas = options.spriteAtlas || createStorySpriteAtlas(options.resolver);
  const storyApi = createStoryApiHandler({
    rendererDir,
    resolver: options.resolver,
    spriteAtlas,
  });
  const battleApi = createBattleApiHandler({
    rendererDir,
    resolver: options.resolver,
    mediaDecoder: options.mediaDecoder,
  });
  const eventMapApi = createEventMapApiHandler({
    rendererDir,
    resolver: options.resolver,
  });
  const storyStudio =
    options.storyStudio ||
    createStoryStudioHandler({
      repoRoot,
      runtimeAssetsDir,
      overridesDir: options.overridesDir,
      resolver: options.resolver,
      spriteAtlas,
    });

  function resolveVendorBrowserBundle(kind: 'pixi' | 'live2d' | 'cubism-core'): string | null {
    if (kind === 'cubism-core') {
      const envPath = process.env.MAGIA_CUBISM_CORE_PATH;
      if (envPath && fs.existsSync(envPath)) return envPath;
      const localPath = path.join(repoRoot, 'tools', 'bin', 'live2d-cubism-core', 'live2dcubismcore.min.js');
      return fs.existsSync(localPath) ? localPath : null;
    }
    try {
      const searchPaths = [path.join(repoRoot, 'packages', 'stage-live2d'), repoRoot];
      if (kind === 'pixi') {
        const entry = require.resolve('pixi.js', { paths: searchPaths });
        const candidates = [
          path.resolve(path.dirname(entry), '..', 'browser', 'pixi.min.js'),
          path.resolve(path.dirname(entry), '..', 'pixi.min.js'),
        ];
        for (const c of candidates) {
          if (fs.existsSync(c)) return c;
        }
        return null;
      }
      const entry = require.resolve('pixi-live2d-display/cubism4', { paths: searchPaths });
      const candidate = path.join(path.dirname(entry), 'cubism4.min.js');
      return fs.existsSync(candidate) ? candidate : null;
    } catch {
      return null;
    }
  }

  const server = http.createServer(async (req, res) => {
    const reqStart = Date.now();
    const reqUrl = req.url || '/';
    const parsed = new URL(reqUrl, `http://${req.headers.host || host}`);
    const pathname = parsed.pathname;
    const httpMeta: {
      sourceLayer?: string;
      appliedPatches?: readonly string[];
      fallback?: boolean;
      mediaInfo?: string;
    } = {};

    if (options.onHttpLog) {
      const onHttpLog = options.onHttpLog;
      res.once('finish', () => {
        try {
          onHttpLog({
            method: req.method || 'GET',
            pathname,
            status: res.statusCode || 200,
            durationMs: Date.now() - reqStart,
            sourceLayer: httpMeta.sourceLayer,
            appliedPatches: httpMeta.appliedPatches,
            fallback: httpMeta.fallback,
            mediaInfo: httpMeta.mediaInfo,
          });
        } catch {
          // Never interrupt HTTP response lifecycle
        }
      });
    }

    try {
      // Read-only diagnostic screenshot preview route for the shared diagnostics modal
      if (pathname.startsWith('/_diag/screenshot/') && options.resolveDiagnosticScreenshot) {
        const fileName = decodeURIComponent(pathname.slice('/_diag/screenshot/'.length));
        const full = options.resolveDiagnosticScreenshot(fileName);
        if (full && fs.existsSync(full)) {
          const data = fs.readFileSync(full);
          res.writeHead(200, {
            'Content-Type': 'image/png',
            'Content-Length': req.method === 'HEAD' ? 0 : data.length,
            'Cache-Control': 'no-store',
          });
          res.end(req.method === 'HEAD' ? undefined : data);
          return;
        }
        sendJson(res, 404, { errorCode: 'diagnostic_screenshot_not_found' });
        return;
      }
      // Story Studio (映写台 · 剧情编辑器) static & VFS routes (both /_story-studio/* and root-relative)
      if (storyStudio.isStudioPath(pathname, parsed.searchParams)) {
        if (req.method !== 'GET' && req.method !== 'HEAD') {
          res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
          res.end();
          return;
        }
        const rel = storyStudio.extractRelativePath(pathname, parsed.searchParams);
        const out = rel ? storyStudio.handle(rel, parsed.searchParams) : { status: 404, mime: 'text/plain; charset=utf-8', body: Buffer.alloc(0) };
        res.writeHead(out.status, {
          'Content-Type': out.mime,
          'Content-Length': req.method === 'HEAD' ? 0 : out.body.length,
          'Cache-Control': 'no-store',
        });
        res.end(req.method === 'HEAD' ? undefined : out.body);
        return;
      }

      // Root redirects to Launcher or Dual-Layer shell
      if (pathname === '/' || pathname === '/index.html') {
        res.writeHead(302, { Location: options.launcher ? '/_launcher/desktop.html' : '/_shell/shell.html' });
        res.end();
        return;
      }

      // Launcher UI & API routes
      if (pathname.startsWith('/_launcher/')) {
        if (pathname === '/_launcher/api/state' && options.launcher) {
          sendJson(res, 200, options.launcher.getSnapshot());
          return;
        }
        if (pathname === '/_launcher/api/command' && req.method === 'POST' && options.launcher) {
          const body = (await readJsonBody(req)) as { rawJson?: string };
          const snap = await options.launcher.handleOverlayCommand(String(body.rawJson || '{}'));
          sendJson(res, 200, snap);
          return;
        }
        if (pathname === '/_launcher/api/import-pack' && req.method === 'POST' && options.launcher) {
          const body = (await readJsonBody(req)) as { filePath?: string };
          const out = await options.launcher.importLocalPack(body.filePath || undefined);
          sendJson(res, 200, out);
          return;
        }
        if (pathname === '/_launcher/api/download' && req.method === 'POST' && options.launcher) {
          const body = (await readJsonBody(req)) as Record<string, unknown>;
          const snap = await options.launcher.handleDownloadAction(body as never);
          sendJson(res, 200, snap);
          return;
        }
        if (pathname === '/_launcher/api/story-studio' && req.method === 'POST' && options.launcher) {
          const snap = await options.launcher.handleOverlayCommand(
            JSON.stringify({ command: 'storyStudio', token: options.launcher.token })
          );
          sendJson(res, 200, snap);
          return;
        }

        if (pathname.startsWith('/_launcher/vendor/')) {
          const rel = pathname.slice('/_launcher/vendor/'.length) || 'index.html';
          const full = safeStaticFile(vendorOverlayDir, rel);
          if (full) {
            let body = fs.readFileSync(full);
            if (rel === 'index.html') {
              let html = body.toString('utf8');
              const headIdx = html.toLowerCase().indexOf('<head>');
              if (headIdx >= 0) {
                html =
                  html.slice(0, headIdx + 6) +
                  VENDOR_OVERLAY_BRIDGE_INJECTION +
                  html.slice(headIdx + 6);
              }
              body = Buffer.from(html, 'utf8');
            }
            res.writeHead(200, {
              'Content-Type': getMimeType(full),
              'Content-Length': body.length,
              'Cache-Control': 'no-store',
            });
            res.end(body);
            return;
          }
          // P2-3: Fallback `/_launcher/vendor/font.ttf` to VFS font to eliminate launcher 404 noise
          if (rel.toLowerCase() === 'font.ttf') {
            const fallbackFont =
              options.resolver.resolveMagica('/fonts/TTZhiHeiGB3-W4.ttf') ||
              options.resolver.resolveMagica('/fonts/mbm_20160902.ttf');
            if (fallbackFont && fallbackFont.status === 200 && fallbackFont.body.length > 0) {
              res.writeHead(200, {
                'Content-Type': 'font/ttf',
                'Content-Length': fallbackFont.body.length,
                'Cache-Control': 'public, max-age=86400',
              });
              res.end(fallbackFont.body);
              return;
            }
          }
          sendJson(res, 404, { errorCode: 'launcher_vendor_not_found', pathname });
          return;
        }

        const rel = pathname.slice('/_launcher/'.length) || 'desktop.html';
        const full = safeStaticFile(desktopLauncherDir, rel);
        if (full) {
          const data = fs.readFileSync(full);
          res.writeHead(200, {
            'Content-Type': getMimeType(full),
            'Content-Length': data.length,
            'Cache-Control': 'no-store',
          });
          res.end(data);
          return;
        }
        sendJson(res, 404, { errorCode: 'launcher_asset_not_found', pathname });
        return;
      }

      // Media runtime decoding & cached audio/video streaming (with HTTP Range support)
      if (pathname.startsWith('/_media/') && options.mediaDecoder) {
        if (pathname === '/_media/audio/resolve') {
          const track = (parsed.searchParams.get('track') || 'bgm') as
            | 'bgm'
            | 'se'
            | 'voice'
            | 'jingle'
            | 'surround';
          const key = parsed.searchParams.get('key') || '';
          const decoded = await options.mediaDecoder.decodeAudio(track, key);
          if (!decoded) {
            httpMeta.mediaInfo = `audio_miss track=${track} key=${key}`;
            sendJson(res, 404, { ok: false, errorCode: 'media_audio_not_found', track, key });
            return;
          }
          httpMeta.mediaInfo = `audio track=${decoded.track} key=${decoded.key} cache=${decoded.fromCache ? 'hit' : 'miss'}`;
          sendJson(res, 200, {
            ok: true,
            track: decoded.track,
            key: decoded.key,
            url: `/_media/file/${decoded.cacheRelPath}`,
            mime: decoded.mime,
            sampleRate: decoded.sampleRate,
            channels: decoded.channels,
            durationSeconds: decoded.durationSeconds,
            loop: decoded.loop,
            fromCache: decoded.fromCache,
          });
          return;
        }
        if (pathname === '/_media/movie/resolve') {
          const mode = parsed.searchParams.get('mode') || 'direct';
          const rawPath = parsed.searchParams.get('path') || '';
          const partPaths =
            mode === 'char'
              ? options.mediaDecoder.discoverCharaMovieParts(rawPath)
              : options.mediaDecoder.hasMovie(rawPath)
                ? [rawPath]
                : [];
          const parts: Array<{ url: string; mime: string; hasCuePoint: boolean; sourcePath: string }> = [];
          for (const p of partPaths) {
            const dec = await options.mediaDecoder.decodeMovie(p);
            if (dec && dec.ok) {
              parts.push({
                url: `/_media/file/${dec.cacheRelPath}`,
                mime: dec.mime,
                hasCuePoint: dec.hasCuePoint,
                sourcePath: dec.sourcePath,
              });
            }
          }
          if (parts.length === 0) {
            httpMeta.mediaInfo = `movie_miss mode=${mode} path=${rawPath}`;
            sendJson(res, 404, { ok: false, errorCode: 'media_movie_not_found', path: rawPath });
            return;
          }
          httpMeta.mediaInfo = `movie mode=${mode} parts=${parts.length}`;
          sendJson(res, 200, { ok: true, parts });
          return;
        }
        if (pathname.startsWith('/_media/file/')) {
          const rel = pathname.slice('/_media/file/'.length);
          const full = options.mediaDecoder.resolveCachedFilePath(rel);
          if (!full) {
            sendJson(res, 404, { errorCode: 'media_file_not_found', rel });
            return;
          }
          const stat = fs.statSync(full);
          const total = stat.size;
          const mime = getMimeType(full);
          const rangeHeader = req.headers.range;
          if (rangeHeader && /^bytes=\d*-\d*$/.test(rangeHeader)) {
            const [sStr, eStr] = rangeHeader.slice(6).split('-');
            const start = sStr ? Number.parseInt(sStr, 10) : 0;
            const end = eStr ? Math.min(total - 1, Number.parseInt(eStr, 10)) : total - 1;
            if (start >= total || start > end) {
              res.writeHead(416, { 'Content-Range': `bytes */${total}` });
              res.end();
              return;
            }
            res.writeHead(206, {
              'Content-Type': mime,
              'Content-Range': `bytes ${start}-${end}/${total}`,
              'Accept-Ranges': 'bytes',
              'Content-Length': end - start + 1,
              'Cache-Control': 'public, max-age=3600',
            });
            fs.createReadStream(full, { start, end }).pipe(res);
            return;
          }
          res.writeHead(200, {
            'Content-Type': mime,
            'Accept-Ranges': 'bytes',
            'Content-Length': req.method === 'HEAD' ? 0 : total,
            'Cache-Control': 'public, max-age=3600',
          });
          if (req.method === 'HEAD') {
            res.end();
          } else {
            fs.createReadStream(full).pipe(res);
          }
          return;
        }
      }

      // Isolated vendor browser bundles (PixiJS v7, pixi-live2d-display/cubism4, external Cubism 4 Core)
      if (pathname.startsWith('/_vendor/')) {
        const target =
          pathname === '/_vendor/pixi.min.js'
            ? resolveVendorBrowserBundle('pixi')
            : pathname === '/_vendor/pixi-live2d-cubism4.min.js'
              ? resolveVendorBrowserBundle('live2d')
              : pathname === '/_vendor/live2dcubismcore.min.js'
                ? resolveVendorBrowserBundle('cubism-core')
                : null;
        if (target && fs.existsSync(target)) {
          const data = fs.readFileSync(target);
          res.writeHead(200, {
            'Content-Type': 'application/javascript; charset=utf-8',
            'Content-Length': data.length,
            'Cache-Control': 'public, max-age=3600',
          });
          res.end(data);
          return;
        }
        sendJson(res, 404, { errorCode: 'vendor_bundle_not_found', pathname });
        return;
      }

      // Stage helpers: ExportJson animated BG texture extraction, Cocos2d plist atlas & particle parsing, startup logos & APK icon
      if (pathname === '/_stage/app-icon.png') {
        const iconCandidates = [
          path.join(repoRoot, 'runtime-assets', 'apk-extracted', 'res', 'mipmap-xxxhdpi', 'ic_launcher.png'),
          path.join(repoRoot, 'runtime-assets', 'apk-extracted', 'res', 'mipmap-xxxhdpi', 'ic_launcher_background.png'),
        ];
        const iconFile = iconCandidates.find((p) => fs.existsSync(p));
        if (iconFile) {
          const data = fs.readFileSync(iconFile);
          res.writeHead(200, {
            'Content-Type': 'image/png',
            'Content-Length': req.method === 'HEAD' ? 0 : data.length,
            'Cache-Control': 'public, max-age=3600',
          });
          res.end(req.method === 'HEAD' ? undefined : data);
          return;
        }
        sendJson(res, 404, { ok: false, errorCode: 'app_icon_not_found' });
        return;
      }

      if (pathname.startsWith('/_stage/startup-logo/')) {
        const logoName = pathname.slice('/_stage/startup-logo/'.length);
        if (logoName === 'logo01.png' || logoName === 'logo02.png') {
          const logoHit = options.resolver.readNativeResource(`package/startup/${logoName}`);
          if (logoHit) {
            res.writeHead(200, {
              'Content-Type': 'image/png',
              'Content-Length': req.method === 'HEAD' ? 0 : logoHit.body.length,
              'Cache-Control': 'public, max-age=3600',
            });
            res.end(req.method === 'HEAD' ? undefined : logoHit.body);
            return;
          }
        }
        sendJson(res, 404, { ok: false, errorCode: 'startup_logo_not_found', pathname });
        return;
      }

      // Unified Event Map Engine bundle & /_stage/api/event-map/*
      const eventMapOut = eventMapApi.handle(pathname, parsed.searchParams);
      if (eventMapOut) {
        res.writeHead(eventMapOut.status, {
          'Content-Type': eventMapOut.mime,
          'Content-Length': req.method === 'HEAD' ? 0 : eventMapOut.body.length,
          'Cache-Control': eventMapOut.cacheControl || 'no-store',
        });
        res.end(req.method === 'HEAD' ? undefined : eventMapOut.body);
        return;
      }

      if (pathname.startsWith('/_stage/api/')) {
        if (pathname === '/_stage/api/export-json-bg') {
          const rel = parsed.searchParams.get('path') || '';
          const hit = options.resolver.readNativeResource(rel);
          if (!hit) {
            sendJson(res, 404, { ok: false, errorCode: 'export_json_not_found', path: rel });
            return;
          }
          const dir = path.posix.dirname(rel.replace(/\\/g, '/'));
          const rawText = hit.body.toString('utf8').replace(/^\uFEFF/, '');
          const textures = extractExportJsonTextures(rawText, dir);
          let armature: unknown = null;
          let animation: unknown = null;
          const atlases: Array<{ pngUrl: string; frames: Record<string, unknown> }> = [];
          const particles: Record<
            string,
            { config: unknown; textureDataUrl: string | null; textureUrl: string | null }
          > = {};
          try {
            const ej = JSON.parse(rawText) as {
              armature_data?: Array<{
                bone_data?: Array<{
                  display_data?: Array<{ displayType?: number; plist?: string }>;
                }>;
              }>;
              animation_data?: unknown[];
              config_file_path?: string[];
              config_png_path?: string[];
            };
            if (Array.isArray(ej.armature_data) && ej.armature_data.length > 0) {
              armature = ej.armature_data[0];
            }
            if (Array.isArray(ej.animation_data) && ej.animation_data.length > 0) {
              animation = ej.animation_data[0];
            }
            const plists = Array.isArray(ej.config_file_path) ? ej.config_file_path : [];
            const pngs = Array.isArray(ej.config_png_path) ? ej.config_png_path : [];
            const particlePlistNames = new Set<string>();
            for (let i = 0; i < plists.length; i++) {
              const pName = String(plists[i] || '').trim();
              if (!pName.endsWith('.plist')) continue;
              const pHit = options.resolver.readNativeResource(`${dir}/${pName}`);
              if (!pHit) continue;
              const xmlText = pHit.body.toString('utf8');
              const parsedAtlas = parseCocosPlist(xmlText);
              if (parsedAtlas.frames.size === 0) {
                particlePlistNames.add(pName);
                continue;
              }
              const pngName = parsedAtlas.textureFileName || String(pngs[i] || pName.replace(/\.plist$/i, '.png'));
              const framesObj: Record<string, unknown> = {};
              for (const [fk, fv] of parsedAtlas.frames.entries()) {
                framesObj[fk] = fv;
              }
              atlases.push({
                pngUrl: `/magica/${dir.replace(/^\/+/, '')}/${pngName.replace(/^\/+/, '')}`,
                frames: framesObj,
              });
            }
            // Collect any particle plists referenced directly by `displayType === 2` bones
            const firstArm = Array.isArray(ej.armature_data) ? ej.armature_data[0] : null;
            if (firstArm && Array.isArray(firstArm.bone_data)) {
              for (const bone of firstArm.bone_data) {
                if (!Array.isArray(bone.display_data)) continue;
                for (const dd of bone.display_data) {
                  if (dd && dd.displayType === 2 && typeof dd.plist === 'string' && dd.plist.trim()) {
                    particlePlistNames.add(dd.plist.trim());
                  }
                }
              }
            }
            for (const pName of particlePlistNames) {
              const pHit =
                options.resolver.readNativeResource(`${dir}/${pName}`) ||
                options.resolver.readNativeResource(`package/top/${pName}`);
              if (!pHit) continue;
              const parsedParticle = parseCocosParticlePlist(pHit.body.toString('utf8'));
              if (!parsedParticle) continue;
              const textureDataUrl = parsedParticle.texturePng
                ? `data:image/png;base64,${parsedParticle.texturePng.toString('base64')}`
                : null;
              const texName = parsedParticle.config.textureFileName;
              const textureUrl =
                !textureDataUrl && texName
                  ? `/magica/${dir.replace(/^\/+/, '')}/${texName.replace(/^\/+/, '')}`
                  : null;
              particles[pName] = {
                config: parsedParticle.config,
                textureDataUrl,
                textureUrl,
              };
            }
          } catch {
            // fallback to textures-only response
          }
          sendJson(res, 200, {
            ok: true,
            path: rel,
            textures: textures.map((t) => `/magica/${t.replace(/^\/+/, '')}`),
            armature,
            animation,
            atlases,
            particles,
          });
          return;
        }
        if (pathname === '/_stage/api/plist') {
          const rel = parsed.searchParams.get('path') || '';
          const hit = options.resolver.readNativeResource(rel);
          if (!hit) {
            sendJson(res, 404, { ok: false, errorCode: 'plist_not_found', path: rel });
            return;
          }
          const atlas = parseCocosPlist(hit.body.toString('utf8'));
          const frames: Record<string, unknown> = {};
          for (const [k, v] of atlas.frames.entries()) {
            frames[k] = v;
          }
          sendJson(res, 200, {
            ok: true,
            textureFileName: atlas.textureFileName,
            frames,
          });
          return;
        }
      }

      // ADV Story Engine routes: isomorphic bundle + /_story/api/*
      const storyApiOut = storyApi.handle(pathname, parsed.searchParams);
      if (storyApiOut) {
        res.writeHead(storyApiOut.status, {
          'Content-Type': storyApiOut.mime,
          'Content-Length': req.method === 'HEAD' ? 0 : storyApiOut.body.length,
          'Cache-Control': storyApiOut.cacheControl || 'no-store',
        });
        res.end(req.method === 'HEAD' ? undefined : storyApiOut.body);
        return;
      }

      // Battle Stage routes: isomorphic bundle + /_battle/api/*
      const battleApiOut = await battleApi.handleAsync(pathname, parsed.searchParams);
      if (battleApiOut) {
        res.writeHead(battleApiOut.status, {
          'Content-Type': battleApiOut.mime,
          'Content-Length': req.method === 'HEAD' ? 0 : battleApiOut.body.length,
          'Cache-Control': battleApiOut.cacheControl || 'no-store',
        });
        res.end(req.method === 'HEAD' ? undefined : battleApiOut.body);
        return;
      }

      // Dual-layer shell & game bridge static files (same origin as /magica/*)
      if (pathname.startsWith('/_shell/') || pathname.startsWith('/_desktop/')) {
        if (pathname === '/_desktop/licenses') {
          const lic = options.resolver.resolveLicenseHtml();
          if (lic) {
            res.writeHead(lic.status, {
              'Content-Type': lic.mime,
              'Content-Length': lic.body.length,
              'Cache-Control': 'no-store',
            });
            res.end(lic.body);
            return;
          }
          sendJson(res, 404, { errorCode: 'licenses_not_found' });
          return;
        }

        const fileName = path.basename(pathname);
        const fullPath = path.join(rendererDir, fileName);
        if (fs.existsSync(fullPath) && fs.statSync(fullPath).isFile()) {
          const data = fs.readFileSync(fullPath);
          res.writeHead(200, {
            'Content-Type': getMimeType(fullPath),
            'Content-Length': data.length,
            'Cache-Control': 'no-store',
          });
          res.end(data);
          return;
        }
        sendJson(res, 404, { errorCode: 'shell_asset_not_found', pathname });
        return;
      }

      // Fallback HTTP API routes (primary path in Electron uses sync IPC)
      if (pathname.startsWith('/magica/api/') || pathname === '/search/friend_search/_search') {
        const body = req.method === 'POST' ? await readJsonBody(req) : {};
        const reply = await options.runtime.dispatchAsync(
          req.method || 'GET',
          pathname + parsed.search,
          body
        );
        sendJson(res, reply.status || 200, reply.body ?? {});
        return;
      }

      // Redirect /magica -> /magica/index.html#/MyPage
      if (pathname === '/magica' || pathname === '/magica/') {
        res.writeHead(302, { Location: '/magica/index.html#/MyPage' });
        res.end();
        return;
      }

      // Multi-layer VFS & Web middleware for /magica/*
      if (pathname.startsWith('/magica/')) {
        const rel = pathname.slice('/magica/'.length);
        const asset = options.resolver.resolveMagica(rel);
        httpMeta.sourceLayer = asset.sourceLayer || 'unknown';
        httpMeta.appliedPatches = asset.appliedPatches;
        httpMeta.fallback =
          asset.sourceLayer === 'placeholder' ||
          asset.sourceLayer === 'fallback' ||
          asset.status >= 400;
        res.writeHead(asset.status, {
          'Content-Type': asset.mime,
          'Content-Length': req.method === 'HEAD' ? 0 : asset.body.length,
          'Cache-Control': 'no-store',
          'X-Magia-Layer': asset.sourceLayer || 'unknown',
        });
        res.end(req.method === 'HEAD' ? undefined : asset.body);
        return;
      }

      sendJson(res, 404, { errorCode: 'not_found', pathname });
    } catch (err: unknown) {
      console.error('[DesktopServer] Request error:', pathname, err);
      sendJson(res, 500, {
        resultCode: 'error',
        errorCode: 'desktop_server_internal_error',
        message: err instanceof Error ? err.message : String(err),
      });
    }
  });

  const listenOnce = (portToTry: number): Promise<void> =>
    new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(portToTry, host, () => {
        server.removeListener('error', reject);
        resolve();
      });
    });

  try {
    await listenOnce(requestedPort);
  } catch (err) {
    if (requestedPort !== 0 && (err as NodeJS.ErrnoException)?.code === 'EADDRINUSE') {
      await listenOnce(0);
    } else {
      throw err;
    }
  }

  const addr = server.address();
  if (!addr || typeof addr === 'string') {
    throw new Error('Failed to bind local desktop server port');
  }
  const port = addr.port;
  const origin = `http://${host}:${port}`;

  return {
    server,
    host,
    port,
    origin,
    storyStudio,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      }),
  };
}
