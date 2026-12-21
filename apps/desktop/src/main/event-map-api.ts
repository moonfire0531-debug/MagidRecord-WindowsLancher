/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * Main-process HTTP routes for the unified Event Map Engine:
 * - GET /_stage/event-map-engine.bundle.js
 * - GET /_stage/api/event-map/asset?path=<relPath>
 * - GET /_stage/api/event-map/resolve-assets?paths=<csv>
 */
import fs from 'node:fs';
import path from 'node:path';
import { getMimeType, type AssetResolver } from '@magia/web-middleware';

export interface EventMapApiOptions {
  rendererDir: string;
  resolver: AssetResolver;
}

export interface EventMapApiResponse {
  status: number;
  mime: string;
  body: Buffer;
  cacheControl?: string;
}

export interface EventMapApiHandler {
  handle(pathname: string, searchParams: URLSearchParams): EventMapApiResponse | null;
}

const ALLOWED_ASSET_PREFIXES = [
  'resource/image_native/scene/',
  'resource/image_native/bg/',
  'resource/image_native/memoria/',
  'resource/image_native/card/',
  'resource/image_native/mini/',
  'resource/image_web/page/',
  'resource/image_web/event/',
  'resource/image_web/memoria/',
  'resource/image_web/card/',
] as const;

const ALLOWED_EXTENSIONS = new Set<string>([
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
  '.svg',
  '.json',
  '.exportjson',
  '.plist',
]);

function jsonRes(status: number, payload: unknown): EventMapApiResponse {
  return {
    status,
    mime: 'application/json; charset=utf-8',
    body: Buffer.from(JSON.stringify(payload), 'utf8'),
    cacheControl: 'no-store',
  };
}

export function sanitizeEventMapAssetPath(rawPath: string): string | null {
  if (!rawPath || typeof rawPath !== 'string') return null;
  const cleaned = rawPath.trim().replace(/^\/+/, '');
  if (
    !cleaned ||
    cleaned.includes('..') ||
    cleaned.includes('\\') ||
    cleaned.includes('\0') ||
    cleaned.length > 260
  ) {
    return null;
  }
  const hasPrefix = ALLOWED_ASSET_PREFIXES.some((prefix) => cleaned.startsWith(prefix));
  if (!hasPrefix) return null;
  const ext = path.posix.extname(cleaned).toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(ext)) return null;
  return cleaned;
}

function resolveVfsAsset(resolver: AssetResolver, cleanPath: string): { body: Buffer; mime: string } | null {
  const directNative = resolver.readNativeResource(cleanPath);
  if (directNative && directNative.body && directNative.body.length > 0) {
    return { body: directNative.body, mime: getMimeType(cleanPath) };
  }
  if (cleanPath.startsWith('resource/image_native/')) {
    const sub = cleanPath.slice('resource/image_native/'.length);
    const hit = resolver.readNativeResource(sub);
    if (hit && hit.body && hit.body.length > 0) {
      return { body: hit.body, mime: getMimeType(cleanPath) };
    }
  }
  const magicaHit = resolver.resolveMagica(cleanPath);
  if (magicaHit && magicaHit.status === 200 && magicaHit.body && magicaHit.body.length > 0) {
    return { body: magicaHit.body, mime: magicaHit.mime || getMimeType(cleanPath) };
  }
  return null;
}

export function createEventMapApiHandler(options: EventMapApiOptions): EventMapApiHandler {
  const rendererDir = path.resolve(options.rendererDir);

  return {
    handle(pathname: string, searchParams: URLSearchParams): EventMapApiResponse | null {
      if (pathname === '/_stage/event-map-engine.bundle.js') {
        const bundlePath = path.join(rendererDir, 'event-map-engine.bundle.js');
        if (!fs.existsSync(bundlePath)) {
          return jsonRes(404, { ok: false, errorCode: 'event_map_bundle_not_found' });
        }
        return {
          status: 200,
          mime: 'application/javascript; charset=utf-8',
          body: fs.readFileSync(bundlePath),
          cacheControl: 'no-store',
        };
      }

      if (pathname === '/_stage/api/event-map/asset') {
        const rawPath = searchParams.get('path') || '';
        const cleanPath = sanitizeEventMapAssetPath(rawPath);
        if (!cleanPath) {
          return jsonRes(400, { ok: false, errorCode: 'invalid_event_map_asset_path', path: rawPath });
        }
        const hit = resolveVfsAsset(options.resolver, cleanPath);
        if (!hit) {
          return jsonRes(404, { ok: false, errorCode: 'event_map_asset_not_found', path: cleanPath });
        }
        return {
          status: 200,
          mime: hit.mime,
          body: hit.body,
          cacheControl: 'public, max-age=3600',
        };
      }

      if (pathname === '/_stage/api/event-map/resolve-assets') {
        const rawList = searchParams.get('paths') || '';
        const items = rawList
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
          .slice(0, 64);
        const assets: Record<string, string | null> = {};
        for (const item of items) {
          const cleanPath = sanitizeEventMapAssetPath(item);
          if (!cleanPath) {
            assets[item] = null;
            continue;
          }
          const hit = resolveVfsAsset(options.resolver, cleanPath);
          assets[item] = hit
            ? `/_stage/api/event-map/asset?path=${encodeURIComponent(cleanPath)}`
            : null;
        }
        return jsonRes(200, { ok: true, assets });
      }

      return null;
    },
  };
}
