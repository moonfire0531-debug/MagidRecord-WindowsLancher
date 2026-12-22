/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * Pure HTTP route handler for M4.2 Desktop Battle Stage (`/_battle/battle-engine.bundle.js`
 * and `/_battle/api/*`) plus atomic slot nativeDir persistence for `start.json` / `send.json`.
 * Decoupled from `node:http` sockets for fast deterministic unit testing.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { parseCocosPlist, parseVfxj, type SpriteFrameRect } from '@magia/stage-live2d';
import { getMimeType, type AssetResolver } from '@magia/web-middleware';
import { decodePng, encodeCroppedPng, type DecodedPng } from './story-sprite-atlas';

export type BattleStageMode = 'sd' | 'card';

export interface BattleStageSettings {
  battleStageMode: BattleStageMode;
}

export function normalizeBattleStageSettings(raw: unknown): BattleStageSettings {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const mode = obj.battleStageMode === 'card' ? 'card' : 'sd';
  return { battleStageMode: mode };
}

export class BattleStageSettingsStore {
  private readonly filePath: string;

  constructor(filePath: string) {
    this.filePath = path.resolve(filePath);
  }

  public read(): BattleStageSettings {
    try {
      if (!fs.existsSync(this.filePath)) {
        return { battleStageMode: 'sd' };
      }
      const raw = JSON.parse(fs.readFileSync(this.filePath, 'utf8')) as Record<string, unknown>;
      return normalizeBattleStageSettings(raw);
    } catch {
      return { battleStageMode: 'sd' };
    }
  }

  public update(patch: Partial<BattleStageSettings>): BattleStageSettings {
    let existing: Record<string, unknown> = {};
    try {
      if (fs.existsSync(this.filePath)) {
        const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf8'));
        if (parsed && typeof parsed === 'object') existing = parsed as Record<string, unknown>;
      }
    } catch {
      existing = {};
    }
    const next = normalizeBattleStageSettings({ ...existing, ...patch });
    existing.battleStageMode = next.battleStageMode;
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      const tmp = `${this.filePath}.tmp.${process.pid}.${Date.now()}`;
      fs.writeFileSync(tmp, JSON.stringify(existing, null, 2), 'utf8');
      fs.renameSync(tmp, this.filePath);
    } catch {
      // ignore write failure
    }
    return next;
  }
}

export interface BattleApiResponse {
  readonly status: number;
  readonly mime: string;
  readonly body: Buffer;
  readonly cacheControl?: string;
}

export interface BattleApiHandlerOptions {
  readonly rendererDir: string;
  readonly resolver: AssetResolver;
}

export interface BattleApiHandler {
  handle(pathname: string, searchParams: URLSearchParams): BattleApiResponse | null;
}

// ---------------------------------------------------------------------------
// Atomic Slot `nativeDir` Save Store (`start.json` & `send.json`)
// Strictly aligned with SlotArchive/v1 whitelist (`start.json`, `send.json`).
// ---------------------------------------------------------------------------
export class BattleSaveFileStore {
  private readonly nativeDir: string;

  constructor(nativeDir: string) {
    this.nativeDir = path.resolve(nativeDir);
  }

  private get startPath(): string {
    return path.join(this.nativeDir, 'start.json');
  }

  private get sendPath(): string {
    return path.join(this.nativeDir, 'send.json');
  }

  private readJsonFile(filePath: string): unknown | null {
    try {
      if (!fs.existsSync(filePath)) return null;
      const raw = fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '').trim();
      if (!raw) return null;
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  private writeJsonAtomic(filePath: string, data: unknown): boolean {
    if (data === null || data === undefined || typeof data !== 'object') {
      return false;
    }
    try {
      fs.mkdirSync(this.nativeDir, { recursive: true });
      const payload = JSON.stringify(data);
      const tmpPath = `${filePath}.tmp.${process.pid}.${Date.now()}.${Math.random().toString(16).slice(2, 8)}`;
      fs.writeFileSync(tmpPath, payload, 'utf8');
      fs.renameSync(tmpPath, filePath);
      return true;
    } catch {
      return false;
    }
  }

  private removeFile(filePath: string): boolean {
    try {
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
      return true;
    } catch {
      return false;
    }
  }

  public readStartSave(): unknown | null {
    return this.readJsonFile(this.startPath);
  }

  public writeStartSave(data: unknown): boolean {
    return this.writeJsonAtomic(this.startPath, data);
  }

  public clearStartSave(): boolean {
    return this.removeFile(this.startPath);
  }

  public readSendSave(): unknown | null {
    return this.readJsonFile(this.sendPath);
  }

  public writeSendSave(data: unknown): boolean {
    return this.writeJsonAtomic(this.sendPath, data);
  }

  public clearSendSave(): boolean {
    return this.removeFile(this.sendPath);
  }
}

// ---------------------------------------------------------------------------
// `/_battle/*` HTTP Route Handler
// ---------------------------------------------------------------------------
function jsonResp(status: number, payload: unknown): BattleApiResponse {
  return {
    status,
    mime: 'application/json; charset=utf-8',
    body: Buffer.from(JSON.stringify(payload), 'utf8'),
    cacheControl: 'no-store',
  };
}

function sanitizeToken(raw: string): string {
  const s = String(raw || '').trim().replace(/\\/g, '/').replace(/^\/+/, '');
  if (!s || s.includes('..') || s.includes('\0') || !/^[A-Za-z0-9_./-]+$/.test(s)) {
    return '';
  }
  return s;
}

function sanitizeId(raw: string): string {
  const s = String(raw || '').trim();
  if (!s || !/^\d+$/.test(s)) return '';
  return s;
}

interface QuestAtlasSource {
  readonly plistPath: string;
  readonly pngPath: string;
}

const QUEST_UI_ATLASES: readonly QuestAtlasSource[] = [
  { plistPath: 'package/quest/iconStatus.plist', pngPath: 'package/quest/iconStatus.png' },
  { plistPath: 'resource/image_native/scene/quest/iconStatus.plist', pngPath: 'resource/image_native/scene/quest/iconStatus.png' },
  { plistPath: 'resource/image_native/scene/quest/field_art.plist', pngPath: 'resource/image_native/scene/quest/field_art.png' },
];

const MINI_ARMATURE_LRU_LIMIT = 64;
const ALLOWED_MINI_TEXTURE_PREFIXES = ['resource/image_native/mini/', 'package/quest/'] as const;

export function createBattleApiHandler(options: BattleApiHandlerOptions): BattleApiHandler {
  const rendererDir = path.resolve(options.rendererDir);
  const resolver = options.resolver;

  const bgCache = new Map<string, BattleApiResponse>();
  const uiSpriteCache = new Map<string, Buffer>();
  const miniArmatureCache = new Map<string, BattleApiResponse>();
  const uiAtlasStates = QUEST_UI_ATLASES.map((spec) => ({
    spec,
    loaded: false,
    frames: null as ReturnType<typeof parseCocosPlist>['frames'] | null,
    sheetLoaded: false,
    sheet: null as DecodedPng | null,
  }));

  function readNativeTextMaybeGz(relPath: string): { path: string; text: string } | null {
    const direct = resolver.readNativeResource(relPath);
    if (direct) {
      return { path: relPath, text: direct.body.toString('utf8').replace(/^\uFEFF/, '') };
    }
    const gz = resolver.readNativeResource(`${relPath}.gz`);
    if (gz) {
      try {
        const inflated = zlib.gunzipSync(gz.body);
        return { path: `${relPath}.gz`, text: inflated.toString('utf8').replace(/^\uFEFF/, '') };
      } catch {
        return null;
      }
    }
    return null;
  }

  function cacheMiniArmature(key: string, resp: BattleApiResponse): BattleApiResponse {
    if (miniArmatureCache.has(key)) {
      miniArmatureCache.delete(key);
    } else if (miniArmatureCache.size >= MINI_ARMATURE_LRU_LIMIT) {
      const oldest = miniArmatureCache.keys().next().value;
      if (oldest !== undefined) miniArmatureCache.delete(oldest);
    }
    miniArmatureCache.set(key, resp);
    return resp;
  }

  function resolveMiniTexture(rawPath: string): BattleApiResponse | null {
    const clean = sanitizeToken(rawPath);
    if (!clean) return null;
    const allowedPrefix = ALLOWED_MINI_TEXTURE_PREFIXES.some((prefix) => clean.startsWith(prefix));
    if (!allowedPrefix) return null;
    if (!/\.(png|jpg|jpeg)$/i.test(clean)) return null;

    const hit = resolver.readNativeResource(clean);
    if (!hit) return null;
    return {
      status: 200,
      mime: getMimeType(clean),
      body: hit.body,
      cacheControl: 'public, max-age=86400, immutable',
    };
  }

  function resolveMiniArmature(rawMiniId: string, rawSide: string): BattleApiResponse {
    const miniId = sanitizeId(rawMiniId);
    const side = rawSide.trim().toLowerCase() === 'l' ? 'l' : 'r';
    if (!miniId) {
      return jsonResp(200, { ok: false, errorCode: 'invalid_mini_id', miniId: rawMiniId, side });
    }

    const cacheKey = `${miniId}|${side}`;
    const cached = miniArmatureCache.get(cacheKey);
    if (cached) {
      // Refresh LRU recency
      miniArmatureCache.delete(cacheKey);
      miniArmatureCache.set(cacheKey, cached);
      return cached;
    }

    const dirs = ['resource/image_native/mini/anime_v2', 'resource/image_native/mini/anime'];
    const trySides: Array<{ s: 'r' | 'l'; mirrorX: boolean }> =
      side === 'l'
        ? [
            { s: 'l', mirrorX: false },
            { s: 'r', mirrorX: true },
          ]
        : [
            { s: 'r', mirrorX: false },
            { s: 'l', mirrorX: true },
          ];

    let foundDir = '';
    let foundStem = '';
    let foundPath = '';
    let foundMirrorX = false;
    let exportJsonText = '';

    outer: for (const attempt of trySides) {
      const stem = `mini_${miniId}_${attempt.s}`;
      for (const dir of dirs) {
        const hit = readNativeTextMaybeGz(`${dir}/${stem}.ExportJson`);
        if (hit) {
          foundDir = dir;
          foundStem = stem;
          foundPath = hit.path;
          foundMirrorX = attempt.mirrorX;
          exportJsonText = hit.text;
          break outer;
        }
      }
    }

    if (!exportJsonText) {
      // Missing asset returns HTTP 200 { ok: false } to avoid 404 console noise
      return cacheMiniArmature(
        cacheKey,
        jsonResp(200, { ok: false, errorCode: 'mini_armature_not_found', miniId, side })
      );
    }

    let exportJson: Record<string, unknown>;
    try {
      exportJson = JSON.parse(exportJsonText) as Record<string, unknown>;
    } catch (err) {
      return jsonResp(200, {
        ok: false,
        errorCode: 'mini_armature_parse_failed',
        miniId,
        side,
        message: err instanceof Error ? err.message : String(err),
      });
    }

    const rawPlistList = Array.isArray(exportJson.config_file_path)
      ? (exportJson.config_file_path as unknown[]).map((v) => String(v || '').trim()).filter(Boolean)
      : [];
    const rawPngList = Array.isArray(exportJson.config_png_path)
      ? (exportJson.config_png_path as unknown[]).map((v) => String(v || '').trim())
      : [];

    const plistCandidates = rawPlistList.length > 0 ? rawPlistList : [`${foundStem}0.plist`];
    const atlases: Array<{
      plist: string;
      texturePath: string;
      textureUrl: string;
      frames: Record<string, SpriteFrameRect>;
    }> = [];

    for (let i = 0; i < plistCandidates.length; i++) {
      const pName = path.posix.basename(plistCandidates[i]);
      if (!pName.endsWith('.plist')) continue;
      const pHit =
        readNativeTextMaybeGz(`${foundDir}/${pName}`) ||
        readNativeTextMaybeGz(`resource/image_native/mini/anime_v2/${pName}`) ||
        readNativeTextMaybeGz(`resource/image_native/mini/anime/${pName}`);
      if (!pHit) continue;
      const parsedAtlas = parseCocosPlist(pHit.text);
      if (parsedAtlas.frames.size === 0) continue;

      const pngBase = path.posix.basename(
        parsedAtlas.textureFileName || rawPngList[i] || pName.replace(/\.plist$/i, '.png')
      );
      const texCandidates = [
        `${foundDir}/${pngBase}`,
        `resource/image_native/mini/anime_v2/${pngBase}`,
        `resource/image_native/mini/anime/${pngBase}`,
      ];
      const texPath = texCandidates.find((c) => resolver.hasNativeResource(c)) || `${foundDir}/${pngBase}`;
      const framesObj: Record<string, SpriteFrameRect> = {};
      for (const [k, v] of parsedAtlas.frames.entries()) {
        framesObj[k] = v;
      }
      atlases.push({
        plist: pName,
        texturePath: texPath,
        textureUrl: `/_battle/api/mini-texture?path=${encodeURIComponent(texPath)}`,
        frames: framesObj,
      });
    }

    // Companion plain-text .vfxj sidecar (e.g. mini_100100_r.vfxj)
    const vfxjHit =
      readNativeTextMaybeGz(`${foundDir}/${foundStem}.vfxj`) ||
      readNativeTextMaybeGz(`resource/image_native/mini/anime_v2/${foundStem}.vfxj`) ||
      readNativeTextMaybeGz(`resource/image_native/mini/anime/${foundStem}.vfxj`);
    let vfxjSpec = null;
    if (vfxjHit) {
      try {
        vfxjSpec = parseVfxj(vfxjHit.text);
      } catch {
        vfxjSpec = null;
      }
    }

    const resp = jsonResp(200, {
      ok: true,
      miniId,
      side,
      resolvedStem: foundStem,
      sourcePath: foundPath,
      mirrorX: foundMirrorX,
      exportJson,
      atlases,
      vfxj: vfxjSpec,
    });
    return cacheMiniArmature(cacheKey, resp);
  }

  function tryCropQuestBgAtlas(baseStem: string, layerSuffix: string): Buffer | null {
    const plistPath = `resource/image_native/bg/quest/${baseStem}.plist`;
    const pngPath = `resource/image_native/bg/quest/${baseStem}.png`;
    const plistHit = resolver.readNativeResource(plistPath);
    if (!plistHit) return null;
    const pngHit = resolver.readNativeResource(pngPath);
    if (!pngHit) return null;

    const atlas = parseCocosPlist(plistHit.body.toString('utf8'));
    if (atlas.frames.size === 0) return null;

    // Pick preferred backdrop layer: _f.png (far sky/arena), then _n.png, then _g.png, then largest unrotated frame
    const preferredNames = [
      `${baseStem}_${layerSuffix}.png`,
      `${baseStem}_f.png`,
      `${baseStem}_n.png`,
      `${baseStem}_g.png`,
    ];
    let target = null as ReturnType<typeof parseCocosPlist>['frames'] extends ReadonlyMap<string, infer V> ? V | null : never;
    for (const name of preferredNames) {
      const f = atlas.frames.get(name);
      if (f && f.w > 0 && f.h > 0) {
        target = f;
        break;
      }
    }
    if (!target) {
      let bestArea = 0;
      for (const f of atlas.frames.values()) {
        if (f.w * f.h > bestArea) {
          bestArea = f.w * f.h;
          target = f;
        }
      }
    }
    if (!target) return null;

    const decoded = decodePng(pngHit.body);
    if (!decoded) return null;
    const cropW = target.rotated ? target.h : target.w;
    const cropH = target.rotated ? target.w : target.h;
    return encodeCroppedPng(decoded, {
      x: target.x,
      y: target.y,
      width: cropW,
      height: cropH,
    });
  }

  function resolveQuestBg(rawName: string, layerSuffix: string): BattleApiResponse | null {
    const clean = sanitizeToken(rawName);
    if (!clean) return null;

    const cacheKey = `${clean}|${layerSuffix}`;
    const cached = bgCache.get(cacheKey);
    if (cached) return cached;

    const stemNoExt = clean.replace(/\.(png|jpg|jpeg|webp|plist|ExportJson)$/i, '');
    const numericId = /^\d+$/.test(stemNoExt) ? stemNoExt : '';
    const bgQuestStem = numericId
      ? `bg_quest_${numericId}`
      : stemNoExt.startsWith('bg_quest_')
        ? stemNoExt
        : '';

    // 1. Try cropping quest atlas (bg_quest_<field>.plist/.png -> _f.png sky/arena backdrop)
    if (bgQuestStem) {
      const cropped = tryCropQuestBgAtlas(bgQuestStem, layerSuffix || 'f');
      if (cropped) {
        const res: BattleApiResponse = {
          status: 200,
          mime: 'image/png',
          body: cropped,
          cacheControl: 'public, max-age=3600',
        };
        if (bgCache.size > 32) bgCache.clear();
        bgCache.set(cacheKey, res);
        return res;
      }
    }

    // 2. Direct candidate paths in bg/quest/, bg/web/, bg/story/
    const candidates: string[] = [];
    if (bgQuestStem) {
      candidates.push(
        `resource/image_native/bg/quest/${bgQuestStem}.png`,
        `resource/image_native/bg/quest/${bgQuestStem}.jpg`
      );
    }
    if (numericId) {
      candidates.push(
        `resource/image_native/bg/quest/bg_map_${numericId}.png`,
        `resource/image_native/bg/web/web_${numericId}.jpg`,
        `resource/image_native/bg/story/bg_adv_${numericId}.jpg`
      );
    }
    if (clean.includes('/')) {
      candidates.push(clean.startsWith('resource/') ? clean : `resource/image_native/bg/${clean}`);
    } else {
      const hasExt = /\.(png|jpg|jpeg|webp)$/i.test(clean);
      if (hasExt) {
        candidates.push(
          `resource/image_native/bg/quest/${clean}`,
          `resource/image_native/bg/web/${clean}`,
          `resource/image_native/bg/story/${clean}`
        );
      } else {
        candidates.push(
          `resource/image_native/bg/quest/${clean}.png`,
          `resource/image_native/bg/quest/${clean}.jpg`,
          `resource/image_native/bg/web/${clean}.jpg`,
          `resource/image_native/bg/web/${clean}.png`,
          `resource/image_native/bg/story/${clean}.jpg`,
          `resource/image_native/bg/story/${clean}.png`
        );
      }
    }

    for (const rel of candidates) {
      const hit = resolver.readNativeResource(rel);
      if (hit) {
        const res: BattleApiResponse = {
          status: 200,
          mime: getMimeType(rel),
          body: hit.body,
          cacheControl: 'public, max-age=3600',
        };
        if (bgCache.size > 32) bgCache.clear();
        bgCache.set(cacheKey, res);
        return res;
      }
    }

    return null;
  }

  function resolveUnitArt(searchParams: URLSearchParams): BattleApiResponse | null {
    const cardId = sanitizeId(searchParams.get('cardId') || '');
    const explicitCharId = sanitizeId(searchParams.get('charId') || '');
    const explicitMiniId = sanitizeId(searchParams.get('miniCharId') || '');
    const kind = (searchParams.get('kind') || 'face').toLowerCase();

    const derivedCharId =
      explicitCharId || (cardId && cardId.length >= 4 ? String(Math.floor(Number(cardId) / 10)) : '');
    const derivedMiniId = explicitMiniId || (derivedCharId ? `${derivedCharId}00` : '');

    if (!cardId && !derivedCharId && !derivedMiniId) return null;

    const candidates: string[] = [];
    if (kind === 'enemy') {
      if (derivedCharId) {
        candidates.push(
          `resource/image_native/enemy_w/enemy_${derivedCharId}_c.png`,
          `resource/image_native/enemy_w/enemy_${derivedCharId}_l.png`,
          `resource/image_native/enemy_w/enemy_${derivedCharId}_s.png`,
          `resource/image_native/chara/chara_${derivedCharId}_00_b.png`,
          `resource/image_native/chara/chara_${derivedCharId}_00_n.png`
        );
      }
      if (cardId) {
        candidates.push(
          `resource/image_native/enemy_w/enemy_${cardId}_c.png`,
          `resource/image_native/enemy_w/enemy_${cardId}_s.png`,
          `resource/image_native/card/image/card_${cardId}_f.png`,
          `resource/image_native/card/image/card_${cardId}_m.png`,
          `resource/image_native/card/image/card_${cardId}_s.png`,
          `resource/image_native/card/image/card_${cardId}_d.png`
        );
      }
      if (derivedMiniId) {
        candidates.push(
          `resource/image_native/mini/image/mini_${derivedMiniId}_s.png`,
          `resource/image_native/mini/image/mini_${derivedMiniId}_d.png`
        );
      }
    } else if (kind === 'mini') {
      if (derivedMiniId) {
        candidates.push(
          `resource/image_native/mini/image/mini_${derivedMiniId}_s.png`,
          `resource/image_native/mini/image/mini_${derivedMiniId}_d.png`
        );
      }
      if (cardId) {
        candidates.push(
          `resource/image_native/card/image/card_${cardId}_s.png`,
          `resource/image_native/card/image/card_${cardId}_f.png`,
          `resource/image_native/card/image/card_${cardId}_d.png`
        );
      }
      if (derivedCharId) {
        candidates.push(`resource/image_native/enemy_w/enemy_${derivedCharId}_s.png`);
      }
    } else if (kind === 'card') {
      if (cardId) {
        candidates.push(
          `resource/image_native/card/image/card_${cardId}_d.png`,
          `resource/image_native/card/image/card_${cardId}_f.png`,
          `resource/image_native/card/image/card_${cardId}_c.png`,
          `resource/image_native/card/image/card_${cardId}_s.png`,
          `resource/image_native/card/image/card_${cardId}_m.png`
        );
      }
      if (derivedCharId) {
        candidates.push(
          `resource/image_native/chara/chara_${derivedCharId}_h.png`,
          `resource/image_native/enemy_w/enemy_${derivedCharId}_c.png`
        );
      }
    } else {
      // kind === 'face' (default crisp unit avatar for grid & disc cards)
      if (cardId) {
        candidates.push(
          `resource/image_native/card/image/card_${cardId}_f.png`,
          `resource/image_native/card/image/card_${cardId}_s.png`,
          `resource/image_native/card/image/card_${cardId}_d.png`,
          `resource/image_native/card/image/card_${cardId}_c.png`,
          `resource/image_native/card/image/card_${cardId}_m.png`
        );
      }
      if (derivedMiniId) {
        candidates.push(`resource/image_native/mini/image/mini_${derivedMiniId}_s.png`);
      }
      if (derivedCharId) {
        candidates.push(
          `resource/image_native/enemy_w/enemy_${derivedCharId}_s.png`,
          `resource/image_native/enemy_w/enemy_${derivedCharId}_c.png`,
          `resource/image_native/chara/chara_${derivedCharId}_h.png`
        );
      }
    }

    for (const rel of candidates) {
      const hit = resolver.readNativeResource(rel);
      if (hit) {
        return {
          status: 200,
          mime: getMimeType(rel),
          body: hit.body,
          cacheControl: 'public, max-age=3600',
        };
      }
    }

    return null;
  }

  function resolveUiSprite(frameName: string): BattleApiResponse | null {
    const clean = sanitizeToken(frameName);
    if (!clean) return null;

    const cached = uiSpriteCache.get(clean);
    if (cached) {
      return {
        status: 200,
        mime: 'image/png',
        body: cached,
        cacheControl: 'public, max-age=3600',
      };
    }

    // 1. Direct file under package/quest/
    const direct = resolver.readNativeResource(`package/quest/${clean}`);
    if (direct) {
      return {
        status: 200,
        mime: getMimeType(clean),
        body: direct.body,
        cacheControl: 'public, max-age=3600',
      };
    }

    // 2. Cropped frame from iconStatus.plist / field_art.plist
    for (const st of uiAtlasStates) {
      if (!st.loaded) {
        st.loaded = true;
        const pHit = resolver.readNativeResource(st.spec.plistPath);
        if (pHit) {
          st.frames = parseCocosPlist(pHit.body.toString('utf8')).frames;
        }
      }
      if (!st.frames) continue;
      const rect = st.frames.get(clean) || st.frames.get(`${clean}.png`);
      if (!rect) continue;
      if (!st.sheetLoaded) {
        st.sheetLoaded = true;
        const pngHit = resolver.readNativeResource(st.spec.pngPath);
        if (pngHit) {
          st.sheet = decodePng(pngHit.body);
        }
      }
      if (!st.sheet) continue;
      const cropW = rect.rotated ? rect.h : rect.w;
      const cropH = rect.rotated ? rect.w : rect.h;
      const cropped = encodeCroppedPng(st.sheet, {
        x: rect.x,
        y: rect.y,
        width: cropW,
        height: cropH,
      });
      if (!cropped) continue;
      uiSpriteCache.set(clean, cropped);
      return {
        status: 200,
        mime: 'image/png',
        body: cropped,
        cacheControl: 'public, max-age=3600',
      };
    }

    return null;
  }

  function handle(pathname: string, searchParams: URLSearchParams): BattleApiResponse | null {
    if (pathname === '/_battle/battle-engine.bundle.js') {
      const bundlePath = path.join(rendererDir, 'battle-engine.bundle.js');
      if (fs.existsSync(bundlePath) && fs.statSync(bundlePath).isFile()) {
        return {
          status: 200,
          mime: 'application/javascript; charset=utf-8',
          body: fs.readFileSync(bundlePath),
          cacheControl: 'no-store',
        };
      }
      return jsonResp(404, { ok: false, errorCode: 'battle_engine_bundle_not_found' });
    }

    if (pathname === '/_battle/armature-core.bundle.js') {
      const bundlePath = path.join(rendererDir, 'armature-core.bundle.js');
      if (fs.existsSync(bundlePath) && fs.statSync(bundlePath).isFile()) {
        return {
          status: 200,
          mime: 'application/javascript; charset=utf-8',
          body: fs.readFileSync(bundlePath),
          cacheControl: 'no-store',
        };
      }
      return jsonResp(404, { ok: false, errorCode: 'armature_core_bundle_not_found' });
    }

    if (!pathname.startsWith('/_battle/api/')) {
      return null;
    }

    if (pathname === '/_battle/api/mini-armature') {
      return resolveMiniArmature(searchParams.get('miniId') || '', searchParams.get('side') || 'r');
    }

    if (pathname === '/_battle/api/mini-texture') {
      const texHit = resolveMiniTexture(searchParams.get('path') || '');
      if (!texHit) {
        return jsonResp(404, {
          ok: false,
          errorCode: 'mini_texture_not_found',
          path: searchParams.get('path') || '',
        });
      }
      return texHit;
    }

    if (pathname === '/_battle/api/prologue') {
      const idxRaw = (searchParams.get('index') || '').trim().toLowerCase();
      let relPath = '';
      if (idxRaw === '1' || idxRaw === '2' || idxRaw === '3') {
        relPath = `resource/image_native/scene/quest/prologueBattle${idxRaw}.json`;
      } else if (idxRaw === 'mirror' || idxRaw === 'chapter2') {
        relPath = 'resource/image_native/scene/quest/chapter2_battle.json';
      } else {
        return jsonResp(400, { ok: false, errorCode: 'invalid_prologue_index', index: idxRaw });
      }
      const hit = resolver.readNativeResource(relPath);
      if (!hit) {
        return jsonResp(404, { ok: false, errorCode: 'prologue_battle_not_found', path: relPath });
      }
      try {
        const data = JSON.parse(hit.body.toString('utf8').replace(/^\uFEFF/, ''));
        return jsonResp(200, { ok: true, index: idxRaw, path: relPath, data });
      } catch (err) {
        return jsonResp(500, {
          ok: false,
          errorCode: 'prologue_battle_parse_failed',
          path: relPath,
          message: err instanceof Error ? err.message : String(err),
        });
      }
    }

    if (pathname === '/_battle/api/bg') {
      const name = searchParams.get('name') || '';
      const layer = (searchParams.get('layer') || 'f').trim().toLowerCase();
      const hit = resolveQuestBg(name, layer);
      if (!hit) {
        return jsonResp(404, { ok: false, errorCode: 'battle_bg_not_found', name });
      }
      return hit;
    }

    if (pathname === '/_battle/api/unit-art') {
      const hit = resolveUnitArt(searchParams);
      if (!hit) {
        return jsonResp(404, {
          ok: false,
          errorCode: 'battle_unit_art_not_found',
          cardId: searchParams.get('cardId') || '',
          kind: searchParams.get('kind') || 'face',
        });
      }
      return hit;
    }

    if (pathname === '/_battle/api/resolve-assets') {
      const bgName = searchParams.get('bg') || '';
      const bgHit = bgName ? resolveQuestBg(bgName, 'f') : null;
      const bgUrl = bgHit ? `/_battle/api/bg?name=${encodeURIComponent(bgName)}` : null;

      // units param format: "cardId:charId:miniCharId:kind,..."
      const unitsRaw = searchParams.get('units') || '';
      const units: Record<string, string | null> = {};
      if (unitsRaw) {
        for (const token of unitsRaw.split(',')) {
          const trimmed = token.trim();
          if (!trimmed) continue;
          const [cardId = '', charId = '', miniCharId = '', kind = 'face'] = trimmed.split(':');
          const key = `${cardId}:${charId}:${miniCharId}:${kind}`;
          if (Object.prototype.hasOwnProperty.call(units, key)) continue;
          const qp = new URLSearchParams();
          if (cardId) qp.set('cardId', cardId);
          if (charId) qp.set('charId', charId);
          if (miniCharId) qp.set('miniCharId', miniCharId);
          qp.set('kind', kind || 'face');
          const hit = resolveUnitArt(qp);
          units[key] = hit ? `/_battle/api/unit-art?${qp.toString()}` : null;
        }
      }
      return jsonResp(200, { ok: true, bgUrl, units });
    }

    if (pathname === '/_battle/api/ui-sprite' || pathname.startsWith('/_battle/api/ui-sprite/')) {
      let frameName = searchParams.get('frame') || searchParams.get('name') || '';
      if (!frameName && pathname.startsWith('/_battle/api/ui-sprite/')) {
        try {
          frameName = decodeURIComponent(pathname.slice('/_battle/api/ui-sprite/'.length));
        } catch {
          return jsonResp(400, { ok: false, errorCode: 'invalid_ui_sprite_name' });
        }
      }
      const hit = resolveUiSprite(frameName);
      if (!hit) {
        return jsonResp(404, { ok: false, errorCode: 'battle_ui_sprite_not_found', frameName });
      }
      return hit;
    }

    return jsonResp(404, { ok: false, errorCode: 'unknown_battle_api', pathname });
  }

  return { handle };
}
