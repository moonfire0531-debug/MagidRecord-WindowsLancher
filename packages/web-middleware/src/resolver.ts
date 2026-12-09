/* SPDX-License-Identifier: GPL-3.0-only */
import fs from 'node:fs';
import path from 'node:path';
import { getMimeType } from './mime';
import type { AssetResolver, AssetResolverOptions, AssetResponse } from './types';
import { ZipVfs } from './zip-vfs';

/**
 * Virtual css/test/isBrowser.css for the dual-layer Electron shell.
 * Inside the 1024x576 gameFrame iframe, the game root fills 1024x576 transparently
 * so the bottom NativeStage canvas renders seamlessly behind the UI.
 */
const DUAL_LAYER_BROWSER_CSS = `
html, body {
  margin: 0 !important;
  padding: 0 !important;
  width: 1024px !important;
  height: 576px !important;
  background: transparent !important;
  overflow: hidden !important;
}
#baseContainer,
#popupArea,
#overlapContainer,
#loading,
#tapBlock,
#forceTapBlock,
#ready,
#toastPushArea {
  position: fixed !important;
  top: 0 !important;
  left: 0 !important;
  width: 1024px !important;
  height: 576px !important;
  overflow: hidden !important;
}
`;

const PURCHASE_POPUP_STUB =
  "define(['backbone','backboneCommon','command'],function(B,C,N){return window.MagiaOfflineStonePopup.create(B,C,N);});";

function safeRelative(urlPath: string): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(urlPath);
  } catch {
    return null;
  }
  if (decoded.includes('\0') || decoded.includes('\\')) return null;
  const parts = decoded.split('/').filter(Boolean);
  for (const part of parts) {
    if (part === '.' || part === '..') return null;
  }
  return parts.join('/');
}

export function createAssetResolver(options: AssetResolverOptions): AssetResolver {
  const runtimeAssetsDir = path.resolve(options.runtimeAssetsDir);
  const apkAssets = path.join(runtimeAssetsDir, 'apk-extracted', 'assets');
  const apkMagia = path.join(apkAssets, 'magia');
  const apkOffline = path.join(apkMagia, 'offline');
  const supplements = path.join(runtimeAssetsDir, 'supplements');
  const supplementsData = path.join(supplements, 'data');
  const saveEditorAssets = path.join(supplements, 'save-editor-assets');
  const externalPacksDir = path.join(runtimeAssetsDir, 'external-packs');
  const bridgeScriptUrl = options.bridgeScriptUrl || '/_desktop/game-bridge.js';

  // Layer 5: Zero-unpack ZIP Central Directory virtual mount for external packs
  const zipVfs = new ZipVfs(externalPacksDir);

  // Layers 1-4 (high-priority extracted/override roots checked BEFORE external pack ZIPs)
  const highPriorityRoots = [
    options.overridesDir ? path.join(path.resolve(options.overridesDir), 'magica') : null,
    path.join(apkMagia, 'shared-localization', 'files', 'magica'),
    path.join(supplements, 'frontend-supplement', 'files'),
    path.join(apkOffline, 'frontend'),
  ].filter((p): p is string => Boolean(p));

  // Layers 6-7 (recovery & APK raw assets checked AFTER external pack ZIPs)
  const fallbackRoots = [
    path.join(apkOffline, 'recovered-resources', 'files', 'magica'),
    path.join(supplements, 'recovered-resources', 'files', 'magica'),
    apkAssets,
  ];

  const lookupRoots = [...highPriorityRoots, ...fallbackRoots];

  let cachedAnnouncementsFull: Buffer | null = null;
  let cachedAnnouncementsTop50: Buffer | null = null;
  let cachedBanners: Buffer | null = null;
  let cachedTextLoc: Record<string, unknown> | null = null;

  function loadTextLocalization(): Record<string, unknown> {
    if (cachedTextLoc !== null) return cachedTextLoc;
    try {
      cachedTextLoc = JSON.parse(
        fs.readFileSync(path.join(supplementsData, 'text-localization.json'), 'utf8')
      ) as Record<string, unknown>;
    } catch {
      cachedTextLoc = {};
    }
    return cachedTextLoc;
  }

  function getAnnouncements(top50: boolean): Buffer {
    if (!cachedAnnouncementsFull || !cachedAnnouncementsTop50) {
      const historyPath = path.join(supplementsData, 'announcements-history.bundle.json');
      const localizedPath = path.join(supplementsData, 'announcements-localized.json');
      let rows: Array<Record<string, unknown>> = [];
      try {
        const bundle = JSON.parse(fs.readFileSync(historyPath, 'utf8')) as {
          rows?: Array<Record<string, unknown>>;
        };
        rows = Array.isArray(bundle.rows) ? bundle.rows : [];
      } catch {
        rows = [];
      }
      const locById = new Map<string, Record<string, unknown>>();
      try {
        const locRows = JSON.parse(fs.readFileSync(localizedPath, 'utf8')) as unknown;
        if (Array.isArray(locRows)) {
          for (const item of locRows) {
            if (item && typeof item === 'object' && 'id' in item && item.id != null) {
              locById.set(String(item.id), item as Record<string, unknown>);
            }
          }
        }
      } catch {
        // Optional localized overrides
      }
      const merged = rows.map((row) => {
        const over = locById.get(String(row.id));
        return over ? { ...row, ...over } : row;
      });
      merged.sort((a, b) => Number(b.sortKey || b.id || 0) - Number(a.sortKey || a.id || 0));
      cachedAnnouncementsFull = Buffer.from(JSON.stringify(merged), 'utf8');
      cachedAnnouncementsTop50 = Buffer.from(JSON.stringify(merged.slice(0, 50)), 'utf8');
    }
    return top50 ? cachedAnnouncementsTop50 : cachedAnnouncementsFull;
  }

  function getEventBanners(): Buffer {
    if (!cachedBanners) {
      let banners: Array<Record<string, unknown>> = [];
      try {
        banners = JSON.parse(
          fs.readFileSync(path.join(supplementsData, 'event-banner-history.json'), 'utf8')
        ) as Array<Record<string, unknown>>;
      } catch {
        banners = [];
      }
      const textLoc = loadTextLocalization();
      const bannerTexts = (textLoc.bannerTexts as Record<string, string>) || {};
      const localized = banners.map((b) => {
        if (
          b &&
          typeof b.bannerText === 'string' &&
          Object.prototype.hasOwnProperty.call(bannerTexts, b.bannerText)
        ) {
          return { ...b, bannerText: bannerTexts[b.bannerText] };
        }
        return b;
      });
      cachedBanners = Buffer.from(JSON.stringify(localized), 'utf8');
    }
    return cachedBanners;
  }

  function resolveFileInList(roots: readonly string[], rel: string): string | null {
    for (const root of roots) {
      const candidate = path.join(root, rel);
      try {
        if (fs.statSync(candidate).isFile()) return candidate;
      } catch {
        // continue
      }
    }
    return null;
  }

  function resolveFileInRoots(rel: string): string | null {
    return resolveFileInList(lookupRoots, rel);
  }

  function resolveSaveEditorIconFallback(rel: string): string | null {
    let m: RegExpMatchArray | null;
    if ((m = rel.match(/card_(\d+)_f\.png$/))) {
      const f = path.join(saveEditorAssets, 'faces', `${m[1]}.png`);
      if (fs.existsSync(f)) return f;
    }
    if ((m = rel.match(/card_(\d+)_[a-z]\.png$/))) {
      const f = path.join(saveEditorAssets, 'cards', `${m[1]}.png`);
      if (fs.existsSync(f)) return f;
    }
    if ((m = rel.match(/memoria_(\d+)_[a-z]\.png$/))) {
      const f = path.join(saveEditorAssets, 'pieces', `${m[1]}.png`);
      if (fs.existsSync(f)) return f;
    }
    if ((m = rel.match(/\/item\/(?:main|event|set)\/([^/]+\.png)$/))) {
      const f = path.join(saveEditorAssets, 'items', m[1]);
      if (fs.existsSync(f)) return f;
    }
    if ((m = rel.match(/\/item\/gift\/([^/]+\.png)$/))) {
      const f = path.join(saveEditorAssets, 'gifts', m[1]);
      if (fs.existsSync(f)) return f;
    }
    if ((m = rel.match(/\/item\/chara\/([^/]+\.png)$/))) {
      const f = path.join(saveEditorAssets, 'gem', m[1]);
      if (fs.existsSync(f)) return f;
    }
    return null;
  }

  function resolveMagica(relPath: string): AssetResponse {
    const rel = safeRelative(relPath);
    if (rel === null) {
      return {
        status: 403,
        mime: 'application/json; charset=utf-8',
        body: Buffer.from('{"errorCode":"invalid_path"}', 'utf8'),
      };
    }

    // 1. Virtual offline runtime scripts
    if (rel === '_offline/runtime.js' || rel === '_offline/start.js') {
      const file = path.join(apkOffline, rel.slice('_offline/'.length));
      if (fs.existsSync(file)) {
        return {
          status: 200,
          mime: 'application/javascript; charset=utf-8',
          body: fs.readFileSync(file),
          sourceLayer: 'apk-offline-virtual',
        };
      }
    }

    // 2. Offline stone purchase popup override
    if (rel === 'js/view/purchase/PurchasePopup.js') {
      return {
        status: 200,
        mime: 'application/javascript; charset=utf-8',
        body: Buffer.from(PURCHASE_POPUP_STUB, 'utf8'),
        sourceLayer: 'middleware-purchase-popup',
      };
    }

    // 3. Desktop dual-layer layout CSS required by isBrowser.js
    if (rel === 'css/test/isBrowser.css') {
      return {
        status: 200,
        mime: 'text/css; charset=utf-8',
        body: Buffer.from(DUAL_LAYER_BROWSER_CSS, 'utf8'),
        sourceLayer: 'middleware-browser-css',
      };
    }

    // 4. Merged historical announcements & event banners
    if (rel === 'json/announcements/announcements.json') {
      return {
        status: 200,
        mime: 'application/json; charset=utf-8',
        body: getAnnouncements(false),
        sourceLayer: 'middleware-announcements',
      };
    }
    if (rel === 'json/announcements/light_top50.json') {
      return {
        status: 200,
        mime: 'application/json; charset=utf-8',
        body: getAnnouncements(true),
        sourceLayer: 'middleware-announcements-top50',
      };
    }
    if (rel === 'json/event_banner/event_banner.json') {
      return {
        status: 200,
        mime: 'application/json; charset=utf-8',
        body: getEventBanners(),
        sourceLayer: 'middleware-event-banners',
      };
    }

    // 5. Fonts fallback (TTZhiHeiGB3-W4.ttf -> APK bundled full CJK font mbm_20160902.ttf)
    if (rel.startsWith('fonts/') && rel.endsWith('.ttf')) {
      const direct = resolveFileInRoots(rel);
      if (direct) {
        return { status: 200, mime: 'font/ttf', body: fs.readFileSync(direct), sourceLayer: 'vfs-font' };
      }
      for (const fallback of [
        path.join(apkAssets, 'fonts', 'mbm_20160902.ttf'),
        path.join(apkAssets, 'fonts', 'MTF4a5kp.ttf'),
        path.join(apkOffline, 'frontend', 'fonts', 'koruri-semibold.ttf'),
      ]) {
        if (fs.existsSync(fallback)) {
          return {
            status: 200,
            mime: 'font/ttf',
            body: fs.readFileSync(fallback),
            sourceLayer: 'apk-font-fallback',
          };
        }
      }
    }

    // 6. Main HTML document with desktop bridge + offline runtime injection
    if (rel === 'index.html' || rel === '') {
      const indexFile = resolveFileInRoots('index.html');
      if (!indexFile) {
        return {
          status: 404,
          mime: 'text/plain; charset=utf-8',
          body: Buffer.from('index.html not found in runtime-assets'),
        };
      }
      let html = fs.readFileSync(indexFile, 'utf8');
      const injection =
        '<script>window.__MAGIA_OFFLINE_DOCUMENT__=true;</script>' +
        `<script src="${bridgeScriptUrl}"></script>` +
        '<script src="/magica/_offline/runtime.js"></script>' +
        '<script src="/magica/_offline/start.js"></script>';
      const headIdx = html.toLowerCase().indexOf('<head>');
      if (headIdx >= 0) {
        html = html.slice(0, headIdx + 6) + injection + html.slice(headIdx + 6);
      }
      return {
        status: 200,
        mime: 'text/html; charset=utf-8',
        body: Buffer.from(html, 'utf8'),
        sourceLayer: 'middleware-index-injection',
      };
    }

    // 7. Standard multi-layer lookup: Layers 1-4 -> Layer 5 (ZIP virtual mount) -> Layers 6-7
    const highHit = resolveFileInList(highPriorityRoots, rel);
    if (highHit) {
      return {
        status: 200,
        mime: getMimeType(highHit),
        body: fs.readFileSync(highHit),
        sourceLayer: 'vfs-high',
      };
    }

    const zipHit = zipVfs.read(rel);
    if (zipHit) {
      return {
        status: 200,
        mime: getMimeType(rel),
        body: zipHit.data,
        sourceLayer: `zip:${zipHit.packName}`,
      };
    }

    const fallbackHit = resolveFileInList(fallbackRoots, rel);
    if (fallbackHit) {
      return {
        status: 200,
        mime: getMimeType(fallbackHit),
        body: fs.readFileSync(fallbackHit),
        sourceLayer: 'vfs-fallback',
      };
    }

    // 8. Save-editor 3,600+ PNG fallback icons
    const iconFallback = resolveSaveEditorIconFallback(rel);
    if (iconFallback) {
      return {
        status: 200,
        mime: 'image/png',
        body: fs.readFileSync(iconFallback),
        sourceLayer: 'save-editor-icon-fallback',
      };
    }

    return {
      status: 404,
      mime: 'application/json; charset=utf-8',
      body: Buffer.from(
        JSON.stringify({ resultCode: 'error', errorCode: 'offline_resource_missing', path: rel }),
        'utf8'
      ),
    };
  }

  function resolveLicenseHtml(): AssetResponse | null {
    const licPath = path.join(apkOffline, 'licenses', 'index.html');
    if (!fs.existsSync(licPath)) return null;
    return {
      status: 200,
      mime: 'text/html; charset=utf-8',
      body: fs.readFileSync(licPath),
      sourceLayer: 'apk-licenses',
    };
  }

  return {
    resolveMagica,
    resolveLicenseHtml,
    getCatalogPath: () => path.join(apkOffline, 'catalog.json'),
    getCalendarPath: () => path.join(apkOffline, 'calendar.json'),
    lookupRoots,
    zipStats: zipVfs.stats,
    close: () => zipVfs.close(),
  };
}
