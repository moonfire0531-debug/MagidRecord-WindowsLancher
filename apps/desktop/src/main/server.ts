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
import { getMimeType, type AssetResolver } from '@magia/web-middleware';

export interface DesktopServerOptions {
  host?: string;
  port?: number;
  rendererDir: string;
  resolver: AssetResolver;
  runtime: OfflineRuntimeManager;
  launcher?: LauncherController;
  mediaDecoder?: MediaDecoderService;
}

export interface RunningDesktopServer {
  readonly server: http.Server;
  readonly host: string;
  readonly port: number;
  readonly origin: string;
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

  const server = http.createServer(async (req, res) => {
    const reqUrl = req.url || '/';
    const parsed = new URL(reqUrl, `http://${req.headers.host || host}`);
    const pathname = parsed.pathname;

    try {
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
            sendJson(res, 404, { ok: false, errorCode: 'media_audio_not_found', track, key });
            return;
          }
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
            sendJson(res, 404, { ok: false, errorCode: 'media_movie_not_found', path: rawPath });
            return;
          }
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

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(requestedPort, host, () => {
      server.removeListener('error', reject);
      resolve();
    });
  });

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
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      }),
  };
}
