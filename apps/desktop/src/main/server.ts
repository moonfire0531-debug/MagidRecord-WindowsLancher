/* SPDX-License-Identifier: GPL-3.0-only */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { URL } from 'node:url';
import type { OfflineRuntimeManager } from '@magia/offline-core';
import { getMimeType, type AssetResolver } from '@magia/web-middleware';

export interface DesktopServerOptions {
  host?: string;
  port?: number;
  rendererDir: string;
  resolver: AssetResolver;
  runtime: OfflineRuntimeManager;
}

export interface RunningDesktopServer {
  readonly server: http.Server;
  readonly host: string;
  readonly port: number;
  readonly origin: string;
  close(): Promise<void>;
}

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

export async function startDesktopAssetServer(
  options: DesktopServerOptions
): Promise<RunningDesktopServer> {
  const host = options.host || '127.0.0.1';
  const requestedPort = options.port ?? 0;
  const rendererDir = path.resolve(options.rendererDir);

  const server = http.createServer(async (req, res) => {
    const reqUrl = req.url || '/';
    const parsed = new URL(reqUrl, `http://${req.headers.host || host}`);
    const pathname = parsed.pathname;

    try {
      // Root redirects to dual-layer Electron shell
      if (pathname === '/' || pathname === '/index.html') {
        res.writeHead(302, { Location: '/_shell/shell.html' });
        res.end();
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
