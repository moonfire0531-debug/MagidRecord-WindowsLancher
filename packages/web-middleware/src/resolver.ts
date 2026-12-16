/* SPDX-License-Identifier: GPL-3.0-only */
import fs from 'node:fs';
import path from 'node:path';
import { sha256Hex } from './hash';
import { getMimeType } from './mime';
import {
  mergeAnnouncementHistory,
  mergeEventBanners,
  type TextLocalizationMapping,
} from './patches/announcements';
import { resolveGalleryVoiceModes } from './patches/gallery-voices';
import { handlesInGameDataGuard } from './patches/in-game-data-guard';
import { mightTransformPath, runWebMiddlewarePipeline } from './patches/pipeline';
import {
  ARROW_CANONICAL_PATH,
  getRemainingDisplayBootstrapScript,
} from './patches/remaining-display';
import { TransformCache } from './transform-cache';
import type { AssetResolver, AssetResolverOptions, AssetResponse, NativeDirectoryEntry } from './types';
import { ZipVfs, type ZipVfsStats } from './zip-vfs';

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
#loading,
#tapBlock,
#forceTapBlock,
#ready {
  position: fixed !important;
  top: 0 !important;
  left: 0 !important;
  width: 1024px !important;
  height: 576px !important;
  overflow: hidden !important;
}
#overlapContainer {
  pointer-events: none !important;
}
#overlapContainer > * {
  pointer-events: auto;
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

/**
 * Migrated from CNOfflineFiles.rerunEventItemArt().
 * The 1117 Christmas rerun reuses 1080 art; the 1127 aquarium rerun reuses 1107 art.
 */
function rerunEventItemArt(relPath: string): string | null {
  switch (relPath) {
    case 'resource/image_web/event/dailytower/1117/event_pop.png':
      return 'resource/image_web/event/dailytower/1080/event_pop.png';
    case 'resource/image_web/item/event/event_dailytower_1117_key.png':
    case 'resource/image_web/item/event/event_dailytower_1117_exchange_1.png':
    case 'resource/image_web/common/icon/event/icon_event_dailytower_1117_key_f.png':
    case 'resource/image_web/common/icon/event/icon_event_dailytower_1117_exchange_1_f.png':
    case 'resource/image_web/common/treasure/event/event_dailytower_1117_key_close.png':
    case 'resource/image_web/common/treasure/event/event_dailytower_1117_key_open.png':
      return relPath.replace('_1117_', '_1080_');
    case 'resource/image_web/item/event/event_singleraid_1109_exchange_1.png':
      return 'resource/image_web/item/event/event_singleraid_1008_exchange_1.png';
    case 'resource/image_web/item/event/event_dailytower_1127_key.png':
    case 'resource/image_web/item/event/event_dailytower_1127_exchange_1.png':
    case 'resource/image_web/common/icon/event/icon_event_dailytower_1127_key_f.png':
    case 'resource/image_web/common/treasure/event/event_dailytower_1127_key_close.png':
    case 'resource/image_web/common/treasure/event/event_dailytower_1127_key_open.png':
      return relPath.replace('_1127_', '_1107_');
    default:
      return null;
  }
}

export function createAssetResolver(options: AssetResolverOptions): AssetResolver {
  const runtimeAssetsDir = path.resolve(options.runtimeAssetsDir);
  const apkAssets = path.join(runtimeAssetsDir, 'apk-extracted', 'assets');
  const apkMagia = path.join(apkAssets, 'magia');
  const apkOffline = path.join(apkMagia, 'offline');
  const diaryBannersDir = path.join(apkMagia, 'diary-banners');
  const supplements = path.join(runtimeAssetsDir, 'supplements');
  const supplementsData = path.join(supplements, 'data');
  const saveEditorAssets = path.join(supplements, 'save-editor-assets');
  const externalPacksDir = path.join(runtimeAssetsDir, 'external-packs');
  const bridgeScriptUrl = options.bridgeScriptUrl || '/_desktop/game-bridge.js';

  // Layer 5: Zero-unpack ZIP Central Directory virtual mount for external packs
  let zipVfs = new ZipVfs(externalPacksDir);

  // SHA-256 keyed in-memory cache for transformed responses
  const transformCache = new TransformCache(512);

  // Layers 1-4 (high-priority extracted/override roots checked BEFORE external pack ZIPs)
  const highPriorityRoots = [
    options.overridesDir ? path.join(path.resolve(options.overridesDir), 'magica') : null,
    options.overridesDir ? path.join(path.resolve(options.overridesDir), 'madomagi') : null,
    path.join(apkMagia, 'shared-localization', 'files', 'magica'),
    path.join(supplements, 'frontend-supplement', 'files'),
    path.join(apkOffline, 'frontend'),
    // High-priority targeted native repairs shipped with v1.8.2 APK (e.g. matsuri-motion0, font-char-repair)
    path.join(apkOffline, 'matsuri-motion0', 'files', 'madomagi'),
    path.join(apkOffline, 'font-char-repair', 'files', 'madomagi'),
    path.join(apkOffline, 'atlas-repair', 'files', 'madomagi'),
    path.join(apkOffline, 'card10052', 'files', 'madomagi'),
  ].filter((p): p is string => Boolean(p));

  // Layers 6-7 (recovery & APK raw assets checked AFTER external pack ZIPs)
  const fallbackRoots = [
    path.join(apkOffline, 'recovered-resources', 'files', 'magica'),
    path.join(apkOffline, 'recovered-resources', 'files', 'madomagi'),
    path.join(apkOffline, 'nanoha-native', 'files', 'madomagi'),
    path.join(apkOffline, 'prologue-repair', 'files', 'madomagi'),
    path.join(apkOffline, 'spfx-repair', 'files', 'madomagi'),
    path.join(supplements, 'recovered-resources', 'files', 'magica'),
    path.join(supplements, 'recovered-resources', 'files', 'madomagi'),
    apkAssets,
  ];

  const lookupRoots = [...highPriorityRoots, ...fallbackRoots];

  let cachedAnnouncementsFull: Buffer | null = null;
  let cachedAnnouncementsTop50: Buffer | null = null;
  let cachedBanners: Buffer | null = null;
  let cachedTextLoc: TextLocalizationMapping | null = null;

  function loadTextLocalization(): TextLocalizationMapping {
    if (cachedTextLoc !== null) return cachedTextLoc;
    try {
      cachedTextLoc = JSON.parse(
        fs.readFileSync(path.join(supplementsData, 'text-localization.json'), 'utf8')
      ) as TextLocalizationMapping;
    } catch {
      cachedTextLoc = {};
    }
    return cachedTextLoc;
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

  function normalizeNativeRel(relPath: string): string | null {
    const cleaned = safeRelative(relPath);
    if (!cleaned) return null;
    if (cleaned.startsWith('madomagi/')) return cleaned.slice('madomagi/'.length);
    if (cleaned.startsWith('magica/')) return cleaned.slice('magica/'.length);
    return cleaned;
  }

  function hasRawLayer(rel: string): boolean {
    if (resolveFileInList(highPriorityRoots, rel)) return true;
    if (zipVfs.has(rel)) return true;
    if (resolveFileInList(fallbackRoots, rel)) return true;
    return false;
  }

  function hasNativeResource(relPath: string): boolean {
    const rel = normalizeNativeRel(relPath);
    if (!rel) return false;
    if (hasRawLayer(rel)) return true;
    if (!rel.startsWith('resource/') && hasRawLayer(`resource/${rel}`)) return true;
    return false;
  }

  function readNativeResource(relPath: string): { body: Buffer; sourceLayer: string } | null {
    const rel = normalizeNativeRel(relPath);
    if (!rel) return null;
    const direct = readRawLayer(rel);
    if (direct) return direct;
    if (!rel.startsWith('resource/')) {
      return readRawLayer(`resource/${rel}`);
    }
    return null;
  }

  function listNativeDirectory(dirRelPath: string): NativeDirectoryEntry[] {
    const rel = normalizeNativeRel(dirRelPath);
    if (rel === null) return [];
    const candidates = [rel];
    if (!rel.startsWith('resource/')) {
      candidates.push(`resource/${rel}`);
    }
    const found = new Map<string, boolean>();
    for (const base of candidates) {
      const prefix = base ? (base.endsWith('/') ? base : `${base}/`) : '';
      // 1. Scan ZipVfs virtual index
      for (const key of zipVfs.listKeys(prefix)) {
        const rest = key.slice(prefix.length);
        if (!rest) continue;
        const slash = rest.indexOf('/');
        if (slash >= 0) {
          const dirName = rest.slice(0, slash);
          if (dirName) found.set(dirName, true);
        } else if (!found.has(rest)) {
          found.set(rest, false);
        }
      }
      // 2. Scan disk roots (single level, non-recursive)
      for (const root of lookupRoots) {
        const dirPath = prefix ? path.join(root, prefix) : root;
        try {
          const stat = fs.statSync(dirPath);
          if (!stat.isDirectory()) continue;
          const entries = fs.readdirSync(dirPath, { withFileTypes: true });
          for (const entry of entries) {
            if (!entry.name || entry.name.startsWith('.')) continue;
            if (entry.isDirectory()) {
              found.set(entry.name, true);
            } else if (entry.isFile() && !found.has(entry.name)) {
              found.set(entry.name, false);
            }
          }
        } catch {
          // directory does not exist in this layer
        }
      }
    }
    return [...found.entries()]
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([name, isDir]) => ({ name, isDir }));
  }

  /**
   * Exact 6-prefix missing placeholder fallback from `web::DataCommand::getBase64` (0xd0f8dc, T1 §3.7).
   */
  const BASE64_FALLBACK_RULES: ReadonlyArray<{
    readonly prefix: string;
    readonly tailOffset: number;
    readonly count: number;
    readonly mask: string;
  }> = [
    { prefix: 'resource/image_native/art/', tailOffset: 8, count: 4, mask: 'xxxx' },
    { prefix: 'resource/image_native/card/image/', tailOffset: 11, count: 5, mask: 'xxxxx' },
    { prefix: 'resource/image_native/card/frame/', tailOffset: 5, count: 1, mask: 'x' },
    { prefix: 'resource/image_native/chara/', tailOffset: 10, count: 4, mask: 'xxxx' },
    { prefix: 'resource/image_native/gift/', tailOffset: 7, count: 3, mask: 'xxx' },
    { prefix: 'resource/image_native/memoria/', tailOffset: 12, count: 6, mask: 'xxxxxx' },
  ];

  function resolveBase64FallbackPath(relPath: string): string {
    const rel = normalizeNativeRel(relPath);
    if (!rel) return relPath;
    if (hasRawLayer(rel)) return rel;
    if (resolveSaveEditorIconFallback(rel)) return rel;

    for (const rule of BASE64_FALLBACK_RULES) {
      if (rel.startsWith(rule.prefix) && rel.length >= rule.tailOffset) {
        const start = rel.length - rule.tailOffset;
        const masked = rel.slice(0, start) + rule.mask + rel.slice(start + rule.count);
        if (hasRawLayer(masked)) return masked;
      }
    }
    return rel;
  }

  function readRawLayer(rel: string): { body: Buffer; sourceLayer: string } | null {
    const highHit = resolveFileInList(highPriorityRoots, rel);
    if (highHit) {
      return { body: fs.readFileSync(highHit), sourceLayer: 'vfs-high' };
    }
    const zipHit = zipVfs.read(rel);
    if (zipHit) {
      return { body: zipHit.data, sourceLayer: `zip:${zipHit.packName}` };
    }
    const fallbackHit = resolveFileInList(fallbackRoots, rel);
    if (fallbackHit) {
      return { body: fs.readFileSync(fallbackHit), sourceLayer: 'vfs-fallback' };
    }
    return null;
  }

  /**
   * Migrated from CNOfflineFiles.installedWebImage().
   * Replaces known JP diary banners (banner_0008_m.png, banner_0137_m.png) with CN versions from APK assets.
   */
  function applyDiaryBannerOverride(rel: string, body: Buffer): { body: Buffer; overridden: boolean } {
    let expectedJpHash: string | null = null;
    if (rel === 'resource/image_web/banner/announce/banner_0008_m.png' && body.length === 46918) {
      expectedJpHash = '364f0be9c3fa6815f9bc6e353ed3a3f2919c3fd6c6a45de748b30540851bf044';
    } else if (rel === 'resource/image_web/banner/announce/banner_0137_m.png' && body.length === 50054) {
      expectedJpHash = '9389ddd810360d3c5f6d28c8e63eac320108b6f02222bd63c741863749b3174b';
    }
    if (expectedJpHash && sha256Hex(body) === expectedJpHash) {
      const cnFile = path.join(diaryBannersDir, path.basename(rel));
      if (fs.existsSync(cnFile)) {
        return { body: fs.readFileSync(cnFile), overridden: true };
      }
    }
    return { body, overridden: false };
  }

  function getAnnouncements(top50: boolean): Buffer {
    if (!cachedAnnouncementsFull || !cachedAnnouncementsTop50) {
      const historyPath = path.join(supplementsData, 'announcements-history.bundle.json');
      const restoredPath = path.join(supplementsData, 'announcements-restored.json');
      const localizedPath = path.join(supplementsData, 'announcements-localized.json');

      let archiveRows: Array<Record<string, unknown>> = [];
      let sourceDigests: Record<string, string> = {};
      try {
        const bundle = JSON.parse(fs.readFileSync(historyPath, 'utf8')) as {
          rows?: Array<Record<string, unknown>>;
          sourceDigests?: Record<string, string>;
        };
        archiveRows = Array.isArray(bundle.rows) ? bundle.rows : [];
        if (bundle.sourceDigests && typeof bundle.sourceDigests === 'object') {
          sourceDigests = bundle.sourceDigests;
        }
      } catch {
        archiveRows = [];
      }

      let reviewedRows: Array<Record<string, unknown>> = [];
      try {
        const parsed = JSON.parse(fs.readFileSync(restoredPath, 'utf8')) as unknown;
        if (Array.isArray(parsed)) reviewedRows = parsed as Array<Record<string, unknown>>;
      } catch {
        reviewedRows = [];
      }

      // Overlay any localized entries as additional reviewed overrides
      try {
        const locRows = JSON.parse(fs.readFileSync(localizedPath, 'utf8')) as unknown;
        if (Array.isArray(locRows)) {
          reviewedRows = [...reviewedRows, ...(locRows as Array<Record<string, unknown>>)];
        }
      } catch {
        // Optional
      }

      let installedRows: Array<Record<string, unknown>> = [];
      const rawInstalled = readRawLayer('json/announcements/announcements.json');
      if (rawInstalled) {
        try {
          const parsed = JSON.parse(rawInstalled.body.toString('utf8')) as unknown;
          if (Array.isArray(parsed)) installedRows = parsed as Array<Record<string, unknown>>;
        } catch {
          installedRows = [];
        }
      }

      const mapping = loadTextLocalization();
      const full = mergeAnnouncementHistory({
        archiveRows,
        sourceDigests,
        reviewedRows,
        installedRows,
        mapping,
        light: false,
      });
      full.sort((a, b) => Number(b.sortKey || b.id || 0) - Number(a.sortKey || a.id || 0));

      const light = mergeAnnouncementHistory({
        archiveRows,
        sourceDigests,
        reviewedRows,
        installedRows,
        mapping,
        light: true,
      });
      light.sort((a, b) => Number(b.id || 0) - Number(a.id || 0));

      cachedAnnouncementsFull = Buffer.from(JSON.stringify(full), 'utf8');
      cachedAnnouncementsTop50 = Buffer.from(JSON.stringify(light.slice(0, 50)), 'utf8');
    }
    return top50 ? cachedAnnouncementsTop50 : cachedAnnouncementsFull;
  }

  function getEventBanners(): Buffer {
    if (!cachedBanners) {
      let historical: Array<Record<string, unknown>> = [];
      try {
        const parsed = JSON.parse(
          fs.readFileSync(path.join(supplementsData, 'event-banner-history.json'), 'utf8')
        ) as unknown;
        if (Array.isArray(parsed)) historical = parsed as Array<Record<string, unknown>>;
      } catch {
        historical = [];
      }

      let installed: Array<Record<string, unknown>> = [];
      const rawInstalled = readRawLayer('json/event_banner/event_banner.json');
      if (rawInstalled) {
        try {
          const parsed = JSON.parse(rawInstalled.body.toString('utf8')) as unknown;
          if (Array.isArray(parsed)) installed = parsed as Array<Record<string, unknown>>;
        } catch {
          installed = [];
        }
      }

      const merged = mergeEventBanners(historical, installed, loadTextLocalization());
      cachedBanners = Buffer.from(JSON.stringify(merged), 'utf8');
    }
    return cachedBanners;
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

  function loadCanonicalArrow(): Buffer | null {
    const raw = readRawLayer(ARROW_CANONICAL_PATH);
    return raw ? raw.body : null;
  }

  function applyMiddleware(rel: string, rawBody: Buffer, sourceLayer: string, mime: string): AssetResponse {
    const diary = applyDiaryBannerOverride(rel, rawBody);
    const inputBody = diary.body;
    const effectiveLayer = diary.overridden ? `${sourceLayer}+diary-banner` : sourceLayer;

    if (!mightTransformPath(rel)) {
      return { status: 200, mime, body: inputBody, sourceLayer: effectiveLayer };
    }

    let non200Outcome: { status: 404 | 503; body: Buffer; appliedPatches: string[] } | null = null;
    const cached = transformCache.getOrCompute(rel, inputBody, () => {
      const outcome = runWebMiddlewarePipeline(rel, inputBody, {
        textLocalization: loadTextLocalization(),
        loadCanonicalArrow,
      });
      if (outcome.status !== 200) {
        non200Outcome = {
          status: outcome.status,
          body: outcome.body,
          appliedPatches: outcome.appliedPatches,
        };
      }
      return {
        output: outcome.body,
        patched: outcome.patched,
        appliedPatches: outcome.appliedPatches,
      };
    });

    if (non200Outcome) {
      const err = non200Outcome as { status: 404 | 503; body: Buffer; appliedPatches: string[] };
      return {
        status: err.status,
        mime: 'application/json; charset=utf-8',
        body: err.body,
        sourceLayer: `${effectiveLayer}+middleware`,
        appliedPatches: err.appliedPatches,
      };
    }

    // Re-check cached 404/503 markers if served from cache on subsequent requests
    if (
      cached.appliedPatches.includes('remaining-display:truncated-reject') ||
      (handlesInGameDataGuard(rel) && cached.output.toString('utf8', 0, 64).includes('CN_IN_GAME_DATA_GUARD_UNAVAILABLE'))
    ) {
      return {
        status: cached.appliedPatches.includes('remaining-display:truncated-reject') ? 404 : 503,
        mime: 'application/json; charset=utf-8',
        body: cached.output,
        sourceLayer: `${effectiveLayer}+middleware`,
        appliedPatches: cached.appliedPatches,
      };
    }

    return {
      status: 200,
      mime,
      body: cached.output,
      sourceLayer: cached.patched ? `${effectiveLayer}+middleware` : effectiveLayer,
      appliedPatches: cached.appliedPatches,
    };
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

    // 3b. Valid JSON for TopPage debug branch badge (replaces corrupted HTML stub inside cn_magica_resource.zip)
    if (rel === 'resource/image_web/debug/selectedBranch.json') {
      return {
        status: 200,
        mime: 'application/json; charset=utf-8',
        body: Buffer.from(JSON.stringify({ webBranch: 'MAGIA-Windows 1.8.2' }), 'utf8'),
        sourceLayer: 'middleware-debug-branch',
      };
    }

    // 3c. Explicit branch event atlas & banner routing from native layer (CNOfflineFiles.java:246-253)
    if (
      rel === 'resource/image_native/scene/event/evt_branch_anime0.png' ||
      rel === 'resource/image_native/scene/event/evt_branch_anime180.png' ||
      rel === 'resource/image_native/scene/event/evt_branch_anime190.png' ||
      rel === 'resource/image_native/bg/web/web_ev_1032_202510.png'
    ) {
      const atlasHit = readNativeResource(rel);
      if (atlasHit && atlasHit.body.length > 0) {
        return {
          status: 200,
          mime: 'image/png',
          body: atlasHit.body,
          sourceLayer: `${atlasHit.sourceLayer}+branch-atlas`,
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

    // 5. Fonts resolution: check local roots -> ZipVfs (e.g. cn_js_delta_v2.zip TTZhiHeiGB3-W4.ttf) -> APK bundled mbm_20160902.ttf
    if (rel.startsWith('fonts/') && rel.endsWith('.ttf')) {
      const direct = resolveFileInRoots(rel);
      if (direct) {
        return { status: 200, mime: 'font/ttf', body: fs.readFileSync(direct), sourceLayer: 'vfs-font' };
      }
      const zipFont = zipVfs.read(rel);
      if (zipFont) {
        return {
          status: 200,
          mime: 'font/ttf',
          body: zipFont.data,
          sourceLayer: `zip:${zipFont.packName}`,
        };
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

    // 6. Main HTML document with desktop bridge + remaining-display bootstrap + offline runtime injection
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
        '<link rel="stylesheet" href="/magica/css/test/isBrowser.css" />' +
        '<script>window.__MAGIA_OFFLINE_DOCUMENT__=true;</script>' +
        `<script>${getRemainingDisplayBootstrapScript()}</script>` +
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
    const rawHit = readRawLayer(rel);
    if (rawHit) {
      return applyMiddleware(rel, rawHit.body, rawHit.sourceLayer, getMimeType(rel));
    }

    // 8. Rerun event item art fallback (1117 -> 1080, 1127 -> 1107)
    const rerunEquivalent = rerunEventItemArt(rel);
    if (rerunEquivalent) {
      const eqHit = readRawLayer(rerunEquivalent);
      if (eqHit) {
        return applyMiddleware(rerunEquivalent, eqHit.body, `${eqHit.sourceLayer}+rerun-fallback`, getMimeType(rerunEquivalent));
      }
    }

    // 9. Memoria thumbnail fallback (image_web/memoria/memoria_*_s.png -> image_native/memoria/)
    if (/^resource\/image_web\/memoria\/memoria_\d+_s\.png$/.test(rel)) {
      const nativePath = rel.replace('resource/image_web/', 'resource/image_native/');
      const nativeHit = readRawLayer(nativePath);
      if (nativeHit) {
        return {
          status: 200,
          mime: 'image/png',
          body: nativeHit.body,
          sourceLayer: `${nativeHit.sourceLayer}+memoria-native-thumb`,
        };
      }
    }

    // 10. Save-editor 3,600+ PNG fallback icons
    const iconFallback = resolveSaveEditorIconFallback(rel);
    if (iconFallback) {
      return {
        status: 200,
        mime: 'image/png',
        body: fs.readFileSync(iconFallback),
        sourceLayer: 'save-editor-icon-fallback',
      };
    }

    // 11. Guarded resource missing -> 503 matching CNOfflineFiles.java:488
    if (handlesInGameDataGuard(rel)) {
      return {
        status: 503,
        mime: 'application/json; charset=utf-8',
        body: Buffer.from('{"resultCode":"error","errorCode":"CN_IN_GAME_DATA_GUARD_UNAVAILABLE"}', 'utf8'),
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

  function reloadZipVfs(): ZipVfsStats {
    zipVfs.close();
    zipVfs = new ZipVfs(externalPacksDir);
    transformCache.clear();
    cachedAnnouncementsFull = null;
    cachedAnnouncementsTop50 = null;
    cachedBanners = null;
    return zipVfs.stats;
  }

  function getGalleryVoices(owner: number): string {
    return resolveGalleryVoiceModes(owner, readNativeResource);
  }

  return {
    resolveMagica,
    resolveLicenseHtml,
    hasNativeResource,
    readNativeResource,
    listNativeDirectory,
    resolveBase64FallbackPath,
    getGalleryVoices,
    getCatalogPath: () => path.join(apkOffline, 'catalog.json'),
    getCalendarPath: () => path.join(apkOffline, 'calendar.json'),
    lookupRoots,
    get zipStats(): ZipVfsStats {
      return zipVfs.stats;
    },
    getCacheStats: () => ({
      size: transformCache.size,
      hits: transformCache.hits,
      misses: transformCache.misses,
    }),
    reloadZipVfs,
    close: () => zipVfs.close(),
  };
}
