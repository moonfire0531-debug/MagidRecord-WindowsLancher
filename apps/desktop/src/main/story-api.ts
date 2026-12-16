/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * Pure HTTP route handler for ADV Story Engine endpoints (`/_story/story-engine.bundle.js`
 * and `/_story/api/*`), decoupled from `node:http` sockets for fast deterministic testing.
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  resolveAdvJsonPath,
  resolveChapterCardPaths,
  resolveEnemySpritePath,
  resolveGeneralJsonPath,
  resolveLive2dModelPaths,
  resolveOneShotJsonPath,
  resolveStoryBgPath,
  resolveStoryEffectPath,
  resolveStoryMoviePath,
  resolveTurnChangeLogoPath,
} from '@magia/story-engine';
import type { AssetResolver } from '@magia/web-middleware';
import { createStorySpriteAtlas, type StorySpriteAtlas } from './story-sprite-atlas';

export interface StoryApiResponse {
  readonly status: number;
  readonly mime: string;
  readonly body: Buffer;
  readonly cacheControl?: string;
}

export interface StoryApiHandlerOptions {
  readonly rendererDir: string;
  readonly resolver: AssetResolver;
  readonly spriteAtlas?: StorySpriteAtlas;
}

export interface StoryApiHandler {
  handle(pathname: string, searchParams: URLSearchParams): StoryApiResponse | null;
}

function jsonResp(status: number, payload: unknown): StoryApiResponse {
  return {
    status,
    mime: 'application/json; charset=utf-8',
    body: Buffer.from(JSON.stringify(payload), 'utf8'),
    cacheControl: 'no-store',
  };
}

export function createStoryApiHandler(options: StoryApiHandlerOptions): StoryApiHandler {
  const rendererDir = path.resolve(options.rendererDir);
  const resolver = options.resolver;
  const spriteAtlas = options.spriteAtlas || createStorySpriteAtlas(resolver);
  const existsNative = (relPath: string): boolean => resolver.hasNativeResource(relPath);

  function handle(pathname: string, searchParams: URLSearchParams): StoryApiResponse | null {
    if (pathname === '/_story/story-engine.bundle.js') {
      const bundlePath = path.join(rendererDir, 'story-engine.bundle.js');
      if (fs.existsSync(bundlePath) && fs.statSync(bundlePath).isFile()) {
        return {
          status: 200,
          mime: 'application/javascript; charset=utf-8',
          body: fs.readFileSync(bundlePath),
          cacheControl: 'no-store',
        };
      }
      return jsonResp(404, { ok: false, errorCode: 'story_engine_bundle_not_found' });
    }

    if (!pathname.startsWith('/_story/api/')) {
      return null;
    }

    if (pathname === '/_story/api/script') {
      const type = (searchParams.get('type') || 'adv').toLowerCase();
      const storyId = searchParams.get('storyId') || '';
      const live2dId = searchParams.get('live2dId') || '';

      let resolvedPath: string | null = null;
      let isCharaOneShot = false;
      if (type === 'oneshot') {
        const hit = resolveOneShotJsonPath(storyId, live2dId || undefined, existsNative);
        if (hit) {
          resolvedPath = hit.path;
          isCharaOneShot = Boolean(hit.isCharaOneShot);
        }
      } else if (type === 'general') {
        const hit = resolveGeneralJsonPath(live2dId || storyId, existsNative);
        if (hit) resolvedPath = hit.path;
      } else {
        const candidate = resolveAdvJsonPath(storyId);
        if (existsNative(candidate)) {
          resolvedPath = candidate;
        }
      }

      if (!resolvedPath) {
        return jsonResp(404, { ok: false, errorCode: 'story_script_not_found', type, storyId, live2dId });
      }
      const raw = resolver.readNativeResource(resolvedPath);
      if (!raw) {
        return jsonResp(404, { ok: false, errorCode: 'story_script_read_failed', path: resolvedPath });
      }
      try {
        const doc = JSON.parse(raw.body.toString('utf8').replace(/^\uFEFF/, ''));
        return jsonResp(200, { ok: true, path: resolvedPath, isCharaOneShot, doc });
      } catch (parseErr) {
        return jsonResp(500, {
          ok: false,
          errorCode: 'story_script_parse_failed',
          path: resolvedPath,
          message: parseErr instanceof Error ? parseErr.message : String(parseErr),
        });
      }
    }

    if (pathname.startsWith('/_story/api/sprite/')) {
      const rawName = pathname.slice('/_story/api/sprite/'.length);
      let frameName: string;
      try {
        frameName = decodeURIComponent(rawName);
      } catch {
        return jsonResp(400, { ok: false, errorCode: 'invalid_sprite_name' });
      }
      const sprite = spriteAtlas.getStorySprite(frameName);
      if (!sprite) {
        return jsonResp(404, { ok: false, errorCode: 'story_sprite_not_found', frameName });
      }
      return {
        status: 200,
        mime: sprite.mime,
        body: sprite.body,
        cacheControl: 'public, max-age=3600',
      };
    }

    if (pathname === '/_story/api/expansion-json') {
      const rawRel = (searchParams.get('path') || '').replace(/\\/g, '/').replace(/^\/+/, '');
      let displayVersion = 0;
      if (rawRel && !rawRel.includes('..')) {
        const base = rawRel.replace(/\.(?:ExportJson|ExpansionJson|json)$/i, '');
        const expPath = `${base}.ExpansionJson`;
        const hit = resolver.readNativeResource(expPath);
        if (hit) {
          try {
            const parsedExp = JSON.parse(hit.body.toString('utf8').replace(/^\uFEFF/, '')) as {
              displayVersion?: unknown;
            };
            if (typeof parsedExp.displayVersion === 'number' && Number.isFinite(parsedExp.displayVersion)) {
              displayVersion = Math.trunc(parsedExp.displayVersion);
            }
          } catch {
            // default 0
          }
        }
      }
      return jsonResp(200, { ok: true, displayVersion });
    }

    if (pathname === '/_story/api/resolve-asset') {
      const kind = (searchParams.get('kind') || '').toLowerCase();
      if (kind === 'bg') {
        const name = searchParams.get('name') || '';
        const resolved = resolveStoryBgPath(name, existsNative);
        const url =
          resolved.kind === 'frame'
            ? `/_story/api/sprite/${encodeURIComponent(resolved.path)}`
            : resolved.path.startsWith('package/story/')
              ? `/_story/api/sprite/${encodeURIComponent(resolved.path.slice('package/story/'.length))}`
              : `/magica/${resolved.path.replace(/^\/+/, '')}`;
        return jsonResp(200, {
          ok: true,
          kind: resolved.kind,
          path: resolved.path,
          url,
          isFallback: resolved.isFallback,
        });
      }
      if (kind === 'enemy') {
        const id = searchParams.get('id') || '';
        const cutInId = Number(searchParams.get('cutInId') || 0) || 0;
        const relPath = resolveEnemySpritePath(id, cutInId, existsNative);
        const exists = existsNative(relPath);
        return jsonResp(200, {
          ok: exists,
          path: relPath,
          url: `/magica/${relPath.replace(/^\/+/, '')}`,
        });
      }
      if (kind === 'chapter') {
        const id = searchParams.get('id') || '';
        const cards = resolveChapterCardPaths(id, existsNative);
        return jsonResp(200, {
          ok: true,
          chapterPath: cards.chapterPath,
          titlePath: cards.titlePath,
          armaturePath: cards.armaturePath,
          chapterUrl: `/magica/${cards.chapterPath.replace(/^\/+/, '')}`,
          titleUrl: `/magica/${cards.titlePath.replace(/^\/+/, '')}`,
          armatureUrl: `/_stage/api/export-json-bg?path=${encodeURIComponent(cards.armaturePath)}`,
        });
      }
      if (kind === 'movie') {
        const name = searchParams.get('name') || '';
        const found = resolveStoryMoviePath(name, existsNative);
        return jsonResp(200, {
          ok: found !== null,
          path: found,
          resolveUrl: found ? `/_media/movie/resolve?mode=direct&path=${encodeURIComponent(found)}` : null,
        });
      }
      if (kind === 'live2d') {
        const id = searchParams.get('id') || '';
        const resolved = resolveLive2dModelPaths(id, existsNative);
        const exists = existsNative(resolved.modelPath);
        return jsonResp(200, {
          ok: exists,
          modelPath: resolved.modelPath,
          modelUrl: `/magica/${resolved.modelPath.replace(/^\/+/, '')}`,
          isCubism4: resolved.isCubism4,
          fallbackTexturePath: resolved.fallbackTexturePath,
          fallbackTextureUrl: `/magica/${resolved.fallbackTexturePath.replace(/^\/+/, '')}`,
        });
      }
      if (kind === 'effect') {
        const name = searchParams.get('name') || '';
        const relPath = resolveStoryEffectPath(name);
        const exists = Boolean(relPath) && existsNative(relPath);
        return jsonResp(200, {
          ok: exists,
          path: relPath,
          url: exists ? `/_stage/api/export-json-bg?path=${encodeURIComponent(relPath)}` : null,
        });
      }
      if (kind === 'logo') {
        const action = searchParams.get('action') || '';
        const relPath = resolveTurnChangeLogoPath(action);
        const exists = relPath !== null && existsNative(relPath);
        return jsonResp(200, {
          ok: exists,
          path: relPath,
          url: relPath ? `/magica/${relPath.replace(/^\/+/, '')}` : null,
        });
      }
      return jsonResp(400, { ok: false, errorCode: 'unknown_asset_kind', kind });
    }

    return jsonResp(404, { ok: false, errorCode: 'unknown_story_api', pathname });
  }

  return { handle };
}
