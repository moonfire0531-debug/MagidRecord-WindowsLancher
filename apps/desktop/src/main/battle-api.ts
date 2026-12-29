/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * Pure HTTP route handler for M4.2 Desktop Battle Stage (`/_battle/battle-engine.bundle.js`
 * and `/_battle/api/*`) plus atomic slot nativeDir persistence for `start.json` / `send.json`.
 * Decoupled from `node:http` sockets for fast deterministic unit testing.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import type { MediaDecoderService } from '@magia/media-runtime';
import {
  parseCocosParticlePlist,
  parseCocosPlist,
  parseVfxj,
  type SpriteFrameRect,
} from '@magia/stage-live2d';
import { getMimeType, type AssetResolver } from '@magia/web-middleware';
import { readBattleLoopTextures } from './battle-loop-textures';
import { readArtCaption, readSkillEffects } from './battle-skill-effects';
import { decodePng, encodeCroppedPng, type DecodedPng } from './story-sprite-atlas';

export type BattleStageMode = 'sd' | 'card';

/** Existing boolean settings retain their meaning. 'boss' enables the action on boss waves only. */
export type BattleAutoUse = boolean | 'boss';

export interface BattleStageSettings {
  battleStageMode: BattleStageMode;
  skipMagiaInAuto: boolean;
  autoUseMagia: BattleAutoUse;
  autoUseSkill: BattleAutoUse;
  autoUseConnect: BattleAutoUse;
}

export function normalizeBattleStageSettings(raw: unknown): BattleStageSettings {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const mode = obj.battleStageMode === 'card' ? 'card' : 'sd';
  const skipMagiaInAuto = obj.skipMagiaInAuto === true;
  const autoUseMagia = obj.autoUseMagia === 'boss' ? 'boss' : obj.autoUseMagia !== false;
  const autoUseSkill = obj.autoUseSkill === 'boss' ? 'boss' : obj.autoUseSkill !== false;
  const autoUseConnect = obj.autoUseConnect === 'boss' ? 'boss' : obj.autoUseConnect !== false;
  return { battleStageMode: mode, skipMagiaInAuto, autoUseMagia, autoUseSkill, autoUseConnect };
}

export class BattleStageSettingsStore {
  private readonly filePath: string;

  constructor(filePath: string) {
    this.filePath = path.resolve(filePath);
  }

  public read(): BattleStageSettings {
    try {
      if (!fs.existsSync(this.filePath)) return normalizeBattleStageSettings({});
      const raw = JSON.parse(fs.readFileSync(this.filePath, 'utf8')) as Record<string, unknown>;
      return normalizeBattleStageSettings(raw);
    } catch {
      return normalizeBattleStageSettings({});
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
    existing.skipMagiaInAuto = next.skipMagiaInAuto;
    existing.autoUseMagia = next.autoUseMagia;
    existing.autoUseSkill = next.autoUseSkill;
    existing.autoUseConnect = next.autoUseConnect;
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
  readonly mediaDecoder?: MediaDecoderService;
}

export interface BattleApiHandler {
  handle(pathname: string, searchParams: URLSearchParams): BattleApiResponse | null;
  handleAsync(pathname: string, searchParams: URLSearchParams): Promise<BattleApiResponse | null>;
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
  readonly key: string;
  readonly plistPath: string;
  readonly pngPath: string;
  readonly fallbackPngPath?: string;
}

/**
 * Complete Android Battle UI & Window sprite atlases.
 * CN ZipVfs overrides (`resource/image_native/scene/quest/...`) are ordered BEFORE base `package/quest/`
 * so localized Simplified Chinese textures win whenever both exist.
 */
const QUEST_UI_ATLASES: readonly QuestAtlasSource[] = [
  // The loading screen uses two frames from a single sheet. The APK
  // plist matches the Tips banner and its 1024-wide battlefield background.
  {
    key: 'loading_tips',
    plistPath: 'package/loading/tips.plist',
    pngPath: 'package/loading/tips.png',
  },
  // CN ZipVfs overrides & scene/quest exclusive sheets
  {
    key: 'quest_image1',
    plistPath: 'resource/image_native/scene/quest/quest_image1.plist',
    pngPath: 'resource/image_native/scene/quest/quest_image1.png',
  },
  {
    key: 'qb_auto_settings',
    plistPath: 'package/quest/qb_auto_settings/qb_auto_settings0.plist',
    pngPath: 'resource/image_native/scene/quest/qb_auto_settings/qb_auto_settings0.png',
    fallbackPngPath: 'package/quest/qb_auto_settings/qb_auto_settings0.png',
  },
  {
    key: 'qb_help',
    // The scene override is packed in a different orientation (1108x980)
    // without a matching plist. The APK pair already contains the Chinese UI.
    plistPath: 'package/quest/qb_help/qb_help.plist',
    pngPath: 'package/quest/qb_help/qb_help.png',
  },
  {
    key: 'ui_autobattle',
    plistPath: 'resource/image_native/scene/quest/ui_autobattle0.plist',
    pngPath: 'resource/image_native/scene/quest/ui_autobattle0.png',
  },
  {
    key: 'ui_button_field',
    plistPath: 'resource/image_native/scene/quest/ui_button_field0.plist',
    pngPath: 'resource/image_native/scene/quest/ui_button_field0.png',
  },
  {
    key: 'field_art',
    plistPath: 'resource/image_native/scene/quest/field_art.plist',
    pngPath: 'resource/image_native/scene/quest/field_art.png',
  },
  // Core packaged battle UI sheets
  {
    key: 'quest_image0',
    plistPath: 'package/quest/quest_image0.plist',
    pngPath: 'package/quest/quest_image0.png',
  },
  {
    key: 'icon_status',
    plistPath: 'package/quest/iconStatus.plist',
    pngPath: 'package/quest/iconStatus.png',
  },
  {
    key: 'icon_status_scene',
    plistPath: 'resource/image_native/scene/quest/iconStatus.plist',
    pngPath: 'resource/image_native/scene/quest/iconStatus.png',
  },
  {
    key: 'ui_button_magia',
    plistPath: 'package/quest/ui_button_magia/ui_button_magia0.plist',
    pngPath: 'package/quest/ui_button_magia/ui_button_magia0.png',
  },
  {
    key: 'ui_button_disk',
    plistPath: 'package/quest/ui_button_disk/ui_button_disk0.plist',
    pngPath: 'package/quest/ui_button_disk/ui_button_disk0.png',
  },
  {
    key: 'ui_skill_ct',
    plistPath: 'package/quest/ui_skill_ct/ui_skill_ct0.plist',
    pngPath: 'package/quest/ui_skill_ct/ui_skill_ct0.png',
  },
  {
    key: 'unit_marker',
    plistPath: 'package/quest/avatar/unit_marker0.plist',
    pngPath: 'package/quest/avatar/unit_marker0.png',
  },
  {
    key: 'unitui_jem',
    plistPath: 'package/quest/avatar/unitui_jem0.plist',
    pngPath: 'package/quest/avatar/unitui_jem0.png',
  },
  {
    key: 'ef_cm_yaji',
    plistPath: 'package/quest/ef_cm_yaji0.plist',
    pngPath: 'package/quest/ef_cm_yaji0.png',
  },
  {
    key: 'connect_arrow',
    plistPath: 'package/quest/connect_arrow/connect_arrow0.plist',
    pngPath: 'package/quest/connect_arrow/connect_arrow0.png',
  },
  {
    key: 'qb_menu_top',
    plistPath: 'package/quest/qb_menu_top/qb_menu_top0.plist',
    pngPath: 'package/quest/qb_menu_top/qb_menu_top0.png',
  },
  {
    key: 'qb_continue',
    plistPath: 'package/quest/qb_continue/qb_continue.plist',
    pngPath: 'package/quest/qb_continue/qb_continue.png',
  },
  {
    key: 'ef_qb_charge',
    plistPath: 'package/quest/ef_qb_charge/ef_qb_charge0.plist',
    pngPath: 'package/quest/ef_qb_charge/ef_qb_charge0.png',
  },
  {
    key: 'ef_qb_connect',
    plistPath: 'package/quest/ef_qb_connect/ef_qb_connect0.plist',
    pngPath: 'package/quest/ef_qb_connect/ef_qb_connect0.png',
  },
  {
    key: 'ef_qb_mpup',
    plistPath: 'package/quest/ef_qb_mpup/ef_qb_mpup0.plist',
    pngPath: 'package/quest/ef_qb_mpup/ef_qb_mpup0.png',
  },
  {
    key: 'ef_skill_01',
    plistPath: 'package/quest/ef_skill_01/ef_skill_010.plist',
    pngPath: 'package/quest/ef_skill_01/ef_skill_010.png',
  },
  {
    key: 'qb_number',
    plistPath: 'package/quest/qb_number/qb_number0.plist',
    pngPath: 'package/quest/qb_number/qb_number0.png',
  },
  {
    key: 'treasure_box',
    plistPath: 'package/quest/treasure_box/treasure_box0.plist',
    pngPath: 'package/quest/treasure_box/treasure_box0.png',
  },
  {
    key: 'battle_start_clear',
    plistPath: 'package/quest/battle_start_clear/battle_start_clear0.plist',
    pngPath: 'package/quest/battle_start_clear/battle_start_clear0.png',
  },
  {
    key: 'ef_battle00_cn',
    plistPath: 'resource/image_native/scene/quest/ef_battle00/ef_battle000.plist',
    pngPath: 'resource/image_native/scene/quest/ef_battle00/ef_battle000.png',
  },
  {
    key: 'ef_battle00',
    plistPath: 'package/quest/ef_battle00/ef_battle000.plist',
    pngPath: 'package/quest/ef_battle00/ef_battle000.png',
  },
  {
    key: 'qb_ef_sp_combo_cn',
    plistPath: 'resource/image_native/scene/quest/qb_ef_sp_combo/qb_ef_sp_combo0.plist',
    pngPath: 'resource/image_native/scene/quest/qb_ef_sp_combo/qb_ef_sp_combo0.png',
  },
  {
    key: 'qb_ef_sp_combo',
    plistPath: 'package/quest/qb_ef_sp_combo/qb_ef_sp_combo0.plist',
    pngPath: 'package/quest/qb_ef_sp_combo/qb_ef_sp_combo0.png',
  },
  {
    key: 'ef_boss00',
    plistPath: 'package/quest/ef_boss00/ef_boss000.plist',
    pngPath: 'package/quest/ef_boss00/ef_boss000.png',
  },
  {
    key: 'game_over',
    plistPath: 'package/quest/game_over/game_over0.plist',
    pngPath: 'package/quest/game_over/game_over0.png',
  },
  {
    key: 'popup_bg',
    plistPath: 'package/window/popup_bg00.plist',
    pngPath: 'package/window/popup_bg00.png',
  },
  {
    key: 'common_btn',
    plistPath: 'package/window/common_btn0.plist',
    pngPath: 'package/window/common_btn0.png',
  },
];

const MINI_ARMATURE_LRU_LIMIT = 64;
const SKILL_ARMATURE_LRU_LIMIT = 6;
const SCENE_ARMATURE_LRU_LIMIT = 32;
const ALLOWED_MINI_TEXTURE_PREFIXES = [
  'resource/image_native/mini/',
  'resource/image_native/scene/quest/',
  'resource/image_native/bg/quest/bg_quest_',
  'resource/image_native/art/',
  'package/quest/',
  'package/window/',
  'package/evolution/',
  'package/memoria/',
  'resource/image_native/scene/gacha_v2/',
] as const;
const ALLOWED_SCENE_ARMATURE_PREFIXES = [
  'package/quest/',
  'resource/image_native/scene/quest/',
  'resource/image_native/bg/quest/bg_quest_',
  'package/evolution/',
  'package/memoria/',
  'resource/image_native/scene/gacha_v2/',
] as const;

export function createBattleApiHandler(options: BattleApiHandlerOptions): BattleApiHandler {
  const rendererDir = path.resolve(options.rendererDir);
  const resolver = options.resolver;
  const mediaDecoder = options.mediaDecoder;

  const bgCache = new Map<string, BattleApiResponse>();
  const uiSpriteCache = new Map<string, Buffer>();
  const miniArmatureCache = new Map<string, BattleApiResponse>();
  const skillArmatureCache = new Map<string, BattleApiResponse>();
  const sceneArmatureCache = new Map<string, BattleApiResponse>();
  let cachedI18nResp: BattleApiResponse | null = null;
  const uiAtlasStates = QUEST_UI_ATLASES.map((spec) => ({
    spec,
    loaded: false,
    frames: null as ReturnType<typeof parseCocosPlist>['frames'] | null,
    sheetLoaded: false,
    sheet: null as DecodedPng | null,
  }));

  // quest_image1 replaces command assets, but also contains older duplicate
  // frames for the unit detail pane. The client uses the packaged QUS sheet.
  const detailAtlasStates = [
    ...uiAtlasStates.filter((s) => s.spec.key === 'quest_image0'),
    ...uiAtlasStates.filter((s) => s.spec.key !== 'quest_image0'),
  ];

  // A few patched CocoStudio files (including mini_300800_r) retain the
  // native C-string terminator, both in the direct and gzipped versions.
  function decodeNativeText(data: Buffer): string {
    return data.toString('utf8').replace(/^\uFEFF/, '').replace(/\0+$/, '');
  }

  function readNativeTextMaybeGz(relPath: string): { path: string; text: string } | null {
    const direct = resolver.readNativeResource(relPath);
    if (direct) {
      return { path: relPath, text: decodeNativeText(direct.body) };
    }
    const gz = resolver.readNativeResource(`${relPath}.gz`);
    if (gz) {
      try {
        const inflated = zlib.gunzipSync(gz.body);
        return { path: `${relPath}.gz`, text: decodeNativeText(inflated) };
      } catch {
        return null;
      }
    }
    return null;
  }

  function cacheLru(
    map: Map<string, BattleApiResponse>,
    limit: number,
    key: string,
    resp: BattleApiResponse
  ): BattleApiResponse {
    if (map.has(key)) {
      map.delete(key);
    } else if (map.size >= limit) {
      const oldest = map.keys().next().value;
      if (oldest !== undefined) map.delete(oldest);
    }
    map.set(key, resp);
    return resp;
  }

  function cacheMiniArmature(key: string, resp: BattleApiResponse): BattleApiResponse {
    return cacheLru(miniArmatureCache, MINI_ARMATURE_LRU_LIMIT, key, resp);
  }

  function loadArmatureAtlasesAndParticles(
    exportJson: Record<string, unknown>,
    foundDir: string,
    fallbackDirs: readonly string[],
    defaultStem?: string
  ): {
    atlases: Array<{
      plist: string;
      texturePath: string;
      textureUrl: string;
      frames: Record<string, SpriteFrameRect>;
    }>;
    particles: Record<
      string,
      {
        config: unknown;
        textureDataUrl: string | null;
        textureUrl: string | null;
      }
    >;
  } {
    const hasExplicitPlists = Array.isArray(exportJson.config_file_path);
    const rawPlistList = hasExplicitPlists
      ? (exportJson.config_file_path as unknown[]).map((v) => String(v || '').trim()).filter(Boolean)
      : [];
    const rawPngList = Array.isArray(exportJson.config_png_path)
      ? (exportJson.config_png_path as unknown[]).map((v) => String(v || '').trim())
      : [];

    const plistCandidates =
      rawPlistList.length > 0 ? rawPlistList : !hasExplicitPlists && defaultStem ? [`${defaultStem}0.plist`] : [];

    const searchDirs = [foundDir, ...fallbackDirs.filter((d) => d !== foundDir)];
    const atlases: Array<{
      plist: string;
      texturePath: string;
      textureUrl: string;
      frames: Record<string, SpriteFrameRect>;
    }> = [];
    const particlePlistNames = new Set<string>();

    for (let i = 0; i < plistCandidates.length; i++) {
      const pName = path.posix.basename(plistCandidates[i]);
      if (!pName.endsWith('.plist')) continue;
      let pHit: { path: string; text: string } | null = null;
      for (const dir of searchDirs) {
        pHit = readNativeTextMaybeGz(`${dir}/${pName}`);
        if (pHit) break;
      }
      if (!pHit) continue;
      const parsedAtlas = parseCocosPlist(pHit.text);
      if (parsedAtlas.frames.size === 0) {
        particlePlistNames.add(pName);
        continue;
      }

      const pngBase = path.posix.basename(
        parsedAtlas.textureFileName || rawPngList[i] || pName.replace(/\.plist$/i, '.png')
      );
      const texPath =
        searchDirs.map((d) => `${d}/${pngBase}`).find((c) => resolver.hasNativeResource(c)) ||
        `${foundDir}/${pngBase}`;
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

    // Collect particle plists referenced directly by displayType === 2 bones
    const armList = Array.isArray(exportJson.armature_data) ? exportJson.armature_data : [];
    for (const arm of armList) {
      const bones = arm && typeof arm === 'object' && Array.isArray((arm as Record<string, unknown>).bone_data)
        ? ((arm as Record<string, unknown>).bone_data as Array<Record<string, unknown>>)
        : [];
      for (const bone of bones) {
        const dds = Array.isArray(bone.display_data) ? (bone.display_data as Array<Record<string, unknown>>) : [];
        for (const dd of dds) {
          if (dd && dd.displayType === 2 && typeof dd.plist === 'string' && dd.plist.trim()) {
            particlePlistNames.add(path.posix.basename(dd.plist.trim()));
          }
        }
      }
    }

    const particles: Record<
      string,
      { config: unknown; textureDataUrl: string | null; textureUrl: string | null }
    > = {};
    for (const pName of particlePlistNames) {
      let pHit: { path: string; text: string } | null = null;
      for (const dir of searchDirs) {
        pHit = readNativeTextMaybeGz(`${dir}/${pName}`);
        if (pHit) break;
      }
      if (!pHit) continue;
      const parsedParticle = parseCocosParticlePlist(pHit.text);
      if (!parsedParticle) continue;
      const textureDataUrl = parsedParticle.texturePng
        ? `data:image/png;base64,${parsedParticle.texturePng.toString('base64')}`
        : null;
      const texName = parsedParticle.config.textureFileName
        ? path.posix.basename(parsedParticle.config.textureFileName)
        : '';
      let textureUrl: string | null = null;
      if (!textureDataUrl && texName) {
        const foundTex = searchDirs.map((d) => `${d}/${texName}`).find((c) => resolver.hasNativeResource(c));
        if (foundTex) {
          textureUrl = `/_battle/api/mini-texture?path=${encodeURIComponent(foundTex)}`;
        }
      }
      particles[pName] = {
        config: parsedParticle.config,
        textureDataUrl,
        textureUrl,
      };
    }

    return { atlases, particles };
  }

  function resolveSkillArmature(
    rawMiniId: string,
    rawKind: string,
    rawSide: string,
    rawSkip: string
  ): BattleApiResponse {
    const kind = rawKind.trim().toLowerCase() === 'd' ? 'd' : 'm';
    const side = rawSide.trim().toLowerCase() === 'l' ? 'l' : 'r';
    const skip = rawSkip.trim() === '1' || rawSkip.trim().toLowerCase() === 'true';
    const miniId = skip ? 'skip' : sanitizeId(rawMiniId);

    if (!skip && !miniId) {
      return jsonResp(200, {
        ok: false,
        errorCode: 'invalid_skill_mini_id',
        miniId: rawMiniId,
        kind,
        side,
        skip,
      });
    }

    const cacheKey = `${miniId}|${kind}|${side}|${skip ? 1 : 0}`;
    const cached = skillArmatureCache.get(cacheKey);
    if (cached) {
      skillArmatureCache.delete(cacheKey);
      skillArmatureCache.set(cacheKey, cached);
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
      const stem = skip ? `mini_skip_${kind}_${attempt.s}` : `mini_${miniId}_${kind}_${attempt.s}`;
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
      return cacheLru(
        skillArmatureCache,
        SKILL_ARMATURE_LRU_LIMIT,
        cacheKey,
        jsonResp(200, {
          ok: false,
          errorCode: 'skill_armature_not_found',
          miniId,
          kind,
          side,
          skip,
        })
      );
    }

    let exportJson: Record<string, unknown>;
    try {
      exportJson = JSON.parse(exportJsonText) as Record<string, unknown>;
    } catch (err) {
      return jsonResp(200, {
        ok: false,
        errorCode: 'skill_armature_parse_failed',
        miniId,
        kind,
        side,
        skip,
        message: err instanceof Error ? err.message : String(err),
      });
    }

    const { atlases, particles } = loadArmatureAtlasesAndParticles(exportJson, foundDir, dirs, foundStem);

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

    // The resource stem comes from the resolved armature, including a
    // possible left-to-right fallback. Never use a sidecar as a path.
    const effectBanks: Record<string, NonNullable<ReturnType<typeof readSkillEffects>>> = {};
    if (vfxjSpec && !skip) {
      const names = new Set(vfxjSpec.entries.flatMap((e) => e.effects.map((binding) => binding.name)));
      for (const name of names) {
        if (!name.startsWith(foundStem + '_') || !/^ef\d{2}\.vfxb$/.test(name.slice(foundStem.length + 1))) continue;
        const path = foundDir + '/' + name;
        const bank = readSkillEffects(resolver.readNativeResource(path)?.body,
          resolver.readNativeResource(path.replace(/\.vfxb$/, '.mobile.vfxt'))?.body);
        if (bank) effectBanks[name] = bank;
        if (Object.keys(effectBanks).length >= 2) break;
      }
    }
    const resp = jsonResp(200, {
      ok: true,
      miniId,
      kind,
      side,
      skip,
      effectBanks,
      resolvedStem: foundStem,
      sourcePath: foundPath,
      mirrorX: foundMirrorX,
      exportJson,
      atlases,
      particles,
      vfxj: vfxjSpec,
    });
    return cacheLru(skillArmatureCache, SKILL_ARMATURE_LRU_LIMIT, cacheKey, resp);
  }

  function resolveSceneArmature(rawPath: string): BattleApiResponse {
    const clean = sanitizeToken(rawPath);
    if (!clean) {
      return jsonResp(200, { ok: false, errorCode: 'invalid_scene_armature_path', path: rawPath });
    }
    const allowed = ALLOWED_SCENE_ARMATURE_PREFIXES.some((prefix) => clean.startsWith(prefix));
    if (!allowed || !/\.ExportJson(\.gz)?$/i.test(clean)) {
      return jsonResp(200, { ok: false, errorCode: 'disallowed_scene_armature_path', path: clean });
    }

    const normalizedBase = clean.replace(/\.gz$/i, '');
    const cached = sceneArmatureCache.get(normalizedBase);
    if (cached) {
      sceneArmatureCache.delete(normalizedBase);
      sceneArmatureCache.set(normalizedBase, cached);
      return cached;
    }

    const hit = readNativeTextMaybeGz(normalizedBase);
    if (!hit) {
      return cacheLru(
        sceneArmatureCache,
        SCENE_ARMATURE_LRU_LIMIT,
        normalizedBase,
        jsonResp(200, { ok: false, errorCode: 'scene_armature_not_found', path: clean })
      );
    }

    let exportJson: Record<string, unknown>;
    try {
      exportJson = JSON.parse(hit.text) as Record<string, unknown>;
    } catch (err) {
      return jsonResp(200, {
        ok: false,
        errorCode: 'scene_armature_parse_failed',
        path: clean,
        message: err instanceof Error ? err.message : String(err),
      });
    }

    const foundDir = path.posix.dirname(normalizedBase);
    const foundStem = path.posix.basename(normalizedBase, '.ExportJson');
    const { atlases, particles } = loadArmatureAtlasesAndParticles(exportJson, foundDir, [], foundStem);

    const resp = jsonResp(200, {
      ok: true,
      path: clean,
      sourcePath: hit.path,
      resolvedStem: foundStem,
      exportJson,
      atlases,
      particles,
    });
    return cacheLru(sceneArmatureCache, SCENE_ARMATURE_LRU_LIMIT, normalizedBase, resp);
  }

  async function resolveSkillMovie(
    rawMiniId: string,
    rawKind: string,
    rawSide: string
  ): Promise<BattleApiResponse> {
    const miniId = sanitizeId(rawMiniId);
    const kind = rawKind.trim().toLowerCase() === 'd' ? 'd' : 'm';
    const side = rawSide.trim().toLowerCase() === 'l' ? 'l' : 'r';
    if (!miniId) {
      return jsonResp(200, {
        ok: false,
        errorCode: 'invalid_skill_movie_mini_id',
        miniId: rawMiniId,
        kind,
        side,
      });
    }

    const trySides: Array<{ s: 'r' | 'l'; mirrorX: boolean }> =
      side === 'l'
        ? [
            { s: 'l', mirrorX: false },
            { s: 'r', mirrorX: true },
          ]
        : [{ s: 'r', mirrorX: false }];

    let discoveredPaths: string[] = [];
    let resolvedSide: 'r' | 'l' = side;
    let mirrorX = false;

    for (const attempt of trySides) {
      const stem = `resource/image_native/mini/movie/movie_${miniId}_${kind}_${attempt.s}`;
      const mainPath = `${stem}.usm`;
      const parts: string[] = [];
      if (resolver.hasNativeResource(mainPath)) {
        parts.push(mainPath);
      }
      for (let idx = 1; idx <= 8; idx++) {
        const p = `${stem}_${idx}.usm`;
        if (resolver.hasNativeResource(p)) {
          parts.push(p);
        } else if (idx > 1 || parts.length > 0) {
          break;
        }
      }
      if (parts.length > 0) {
        discoveredPaths = parts;
        resolvedSide = attempt.s;
        mirrorX = attempt.mirrorX;
        break;
      }
    }

    if (discoveredPaths.length === 0) {
      return jsonResp(200, {
        ok: false,
        errorCode: 'skill_movie_not_found',
        miniId,
        kind,
        side,
      });
    }

    if (!mediaDecoder) {
      return jsonResp(200, {
        ok: false,
        errorCode: 'media_decoder_unavailable',
        miniId,
        kind,
        side: resolvedSide,
        mirrorX,
        discoveredPaths,
      });
    }

    const parts: Array<{ url: string; mime: string; hasCuePoint: boolean; sourcePath: string }> = [];
    for (const relPath of discoveredPaths) {
      const dec = await mediaDecoder.decodeMovie(relPath);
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
      return jsonResp(200, {
        ok: false,
        errorCode: 'skill_movie_decode_failed',
        miniId,
        kind,
        side: resolvedSide,
        mirrorX,
      });
    }

    return jsonResp(200, {
      ok: true,
      miniId,
      kind,
      side: resolvedSide,
      mirrorX,
      parts,
    });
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

    // This idle light belongs to the outfit. Only load it when the rear
    // and front events reference the same native effect.
    const spark = vfxjSpec?.byKeyframe.hg01R?.effects[0]?.name;
    const idleLight = spark && spark === vfxjSpec?.byKeyframe.hg01F?.effects[0]?.name &&
      /^mini_\d+_[lr]_ef\d+\.vfxb$/.test(spark)
      ? readBattleLoopTextures(resolver.readNativeResource(
          'resource/image_native/mini/anime_v2/' + spark.replace('.vfxb', '.mobile.vfxt')
        )?.body)
      : null;
    const resp = jsonResp(200, {
      ok: true,
      miniId,
      side,
      resolvedStem: foundStem,
      sourcePath: foundPath,
      mirrorX: foundMirrorX,
      idleLight,
      exportJson,
      atlases,
      vfxj: vfxjSpec,
    });
    return cacheMiniArmature(cacheKey, resp);
  }

  function unescapeI18nToken(raw: string): string {
    if (!raw.includes('\\')) return raw;
    let out = '';
    for (let i = 0; i < raw.length; i++) {
      if (raw[i] === '\\' && i + 1 < raw.length) {
        const c = raw[++i];
        if (c === 'n') out += '\n';
        else if (c === 't') out += '\t';
        else out += c;
      } else {
        out += raw[i];
      }
    }
    return out;
  }

  function resolveEngineI18n(): BattleApiResponse {
    if (cachedI18nResp) return cachedI18nResp;
    const candidates = [
      'magia/shared-localization/files/madomagi/engine_i18n.tsv',
      'madomagi/engine_i18n.tsv',
    ];
    let tsvText = '';
    let sourcePath = '';
    for (const rel of candidates) {
      const hit = resolver.readNativeResource(rel);
      if (hit && hit.body.length > 0) {
        tsvText = hit.body.toString('utf8').replace(/^\uFEFF/, '');
        sourcePath = rel;
        break;
      }
    }
    const exact: Record<string, string> = {};
    const prefix: Array<[string, string]> = [];
    if (tsvText) {
      const lines = tsvText.split(/\r?\n/);
      for (const line of lines) {
        if (!line || line[0] === '#') continue;
        const tab = line.indexOf('\t');
        if (tab <= 0) continue;
        if (line[0] === '^') {
          const ja = unescapeI18nToken(line.slice(1, tab));
          const zh = unescapeI18nToken(line.slice(tab + 1));
          if (ja) prefix.push([ja, zh]);
        } else {
          const ja = unescapeI18nToken(line.slice(0, tab));
          const zh = unescapeI18nToken(line.slice(tab + 1));
          if (ja) exact[ja] = zh;
        }
      }
    }
    cachedI18nResp = {
      status: 200,
      mime: 'application/json; charset=utf-8',
      body: Buffer.from(
        JSON.stringify({
          ok: Boolean(tsvText),
          sourcePath,
          exactCount: Object.keys(exact).length,
          prefixCount: prefix.length,
          exact,
          prefix,
        }),
        'utf8'
      ),
      cacheControl: 'public, max-age=3600',
    };
    return cachedI18nResp;
  }

  function tryCropQuestBgAtlas(baseStem: string, layerSuffix: string, strictLayer = false): Buffer | null {
    const plistPath = `resource/image_native/bg/quest/${baseStem}.plist`;
    const pngPath = `resource/image_native/bg/quest/${baseStem}.png`;
    const plistHit = resolver.readNativeResource(plistPath);
    if (!plistHit) return null;
    const pngHit = resolver.readNativeResource(pngPath);
    if (!pngHit) return null;

    const atlas = parseCocosPlist(plistHit.body.toString('utf8'));
    if (atlas.frames.size === 0) return null;

    const preferredNames = strictLayer
      ? [`${baseStem}_${layerSuffix}.png`]
      : [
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
    if (!target && !strictLayer) {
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

  function resolveQuestBg(rawName: string, layerSuffix: string, strictLayer = false): BattleApiResponse | null {
    const clean = sanitizeToken(rawName);
    if (!clean) return null;

    const cacheKey = `${clean}|${layerSuffix}|${strictLayer ? 1 : 0}`;
    const cached = bgCache.get(cacheKey);
    if (cached) return cached;

    const stemNoExt = clean.replace(/\.(png|jpg|jpeg|webp|plist|ExportJson)$/i, '');
    const numericId = /^\d+$/.test(stemNoExt) ? stemNoExt : '';
    const bgQuestStem = numericId
      ? `bg_quest_${numericId}`
      : stemNoExt.startsWith('bg_quest_')
        ? stemNoExt
        : '';

    // 1. Try cropping quest atlas (bg_quest_<field>.plist/.png -> _f/_n/_g parallax layers)
    if (bgQuestStem) {
      const cropped = tryCropQuestBgAtlas(bgQuestStem, layerSuffix || 'f', strictLayer);
      if (cropped) {
        const res: BattleApiResponse = {
          status: 200,
          mime: 'image/png',
          body: cropped,
          cacheControl: 'public, max-age=3600',
        };
        if (bgCache.size > 64) bgCache.clear();
        bgCache.set(cacheKey, res);
        return res;
      }
      if (strictLayer) {
        return null;
      }
    } else if (strictLayer) {
      return null;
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
    const visualId = sanitizeId(searchParams.get('visualId') || '');

    const derivedCharId =
      explicitCharId || (cardId && cardId.length >= 4 ? String(Math.floor(Number(cardId) / 10)) : '');
    const derivedMiniId = explicitMiniId || (derivedCharId ? `${derivedCharId}00` : '');

    if (!cardId && !derivedCharId && !derivedMiniId) return null;

    const candidates: string[] = [];
    if (visualId && visualId !== '0') {
      const suffix = kind === 'disc' ? 'd' : kind === 'bust' ? 's' : kind === 'portrait' ? 'm' : '';
      if (suffix) candidates.push(`resource/image_native/card/image/card_${visualId}_${suffix}.png`);
    }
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
    } else if (kind === 'disc') {
      // Both _d variants have transparent headroom and a pre-shaped lower
      // edge. A square face or full bust only fits as a last resort.
      if (derivedMiniId) candidates.push(`resource/image_native/mini/image/mini_${derivedMiniId}_d.png`);
      if (cardId) candidates.push(`resource/image_native/card/image/card_${cardId}_d.png`);
      if (derivedMiniId) candidates.push(`resource/image_native/mini/image/mini_${derivedMiniId}_s.png`);
      if (cardId) {
        candidates.push(
          `resource/image_native/card/image/card_${cardId}_f.png`,
          `resource/image_native/card/image/card_${cardId}_s.png`
        );
      }
      if (derivedCharId) candidates.push(`resource/image_native/chara/chara_${derivedCharId}_h.png`);
    } else if (kind === 'portrait') {
      // Character detail uses the full, transparent 512px illustration.
      if (cardId) {
        candidates.push(
          `resource/image_native/card/image/card_${cardId}_m.png`,
          `resource/image_native/card/image/card_${cardId}_s.png`,
          `resource/image_native/card/image/card_${cardId}_f.png`
        );
      }
      if (derivedCharId) candidates.push(`resource/image_native/chara/chara_${derivedCharId}_h.png`);
    } else if (kind === 'doppel') {
      if (derivedMiniId) candidates.push(`resource/image_native/doppel_w/doppel_${derivedMiniId}_s.png`);
    } else if (kind === 'bust') {
      // Transparent upper body used by faceMngr. The _c image is a full card with a background.
      if (cardId) {
        candidates.push(
          `resource/image_native/card/image/card_${cardId}_s.png`,
          `resource/image_native/card/image/card_${cardId}_m.png`,
          `resource/image_native/card/image/card_${cardId}_d.png`,
          `resource/image_native/card/image/card_${cardId}_f.png`
        );
      }
      if (derivedCharId) {
        candidates.push(
          `resource/image_native/chara/chara_${derivedCharId}_h.png`,
          `resource/image_native/enemy_w/enemy_${derivedCharId}_c.png`
        );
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

    // 1. Direct standalone file under `resource/image_native/scene/quest/` or `package/quest/`
    const directCandidates = [
      `resource/image_native/scene/quest/${clean}`,
      `package/quest/${clean}`,
      `package/quest/qb_menu_top/${clean}`,
    ];
    if (clean === 'loading_icon.png' || clean === 'loading_char.png') {
      directCandidates.push(`package/loading/${clean}`);
    }
    for (const rel of directCandidates) {
      const direct = resolver.readNativeResource(rel);
      if (direct) {
        return {
          status: 200,
          mime: getMimeType(clean),
          body: direct.body,
          cacheControl: 'public, max-age=3600',
        };
      }
    }

    // 2. Cropped (and un-rotated when rotated=true) frame from registered battle/window atlases
    for (const st of clean.startsWith('qus_') ? detailAtlasStates : uiAtlasStates) {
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
        const pngHit =
          resolver.readNativeResource(st.spec.pngPath) ||
          (st.spec.fallbackPngPath ? resolver.readNativeResource(st.spec.fallbackPngPath) : null);
        if (pngHit) {
          st.sheet = decodePng(pngHit.body);
        }
      }
      if (!st.sheet) continue;
      const cropped = encodeCroppedPng(st.sheet, {
        x: rect.x,
        y: rect.y,
        width: rect.w,
        height: rect.h,
        rotated: rect.rotated,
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

  function resolveUiAtlas(key: string, rawPng: boolean): BattleApiResponse {
    const cleanKey = sanitizeToken(key);
    const st = uiAtlasStates.find((s) => s.spec.key === cleanKey);
    if (!st) {
      return jsonResp(404, { ok: false, errorCode: 'ui_atlas_not_found', key: cleanKey });
    }
    if (rawPng) {
      const pngHit =
        resolver.readNativeResource(st.spec.pngPath) ||
        (st.spec.fallbackPngPath ? resolver.readNativeResource(st.spec.fallbackPngPath) : null);
      if (!pngHit) {
        return jsonResp(404, { ok: false, errorCode: 'ui_atlas_png_not_found', key: cleanKey });
      }
      return {
        status: 200,
        mime: 'image/png',
        body: pngHit.body,
        cacheControl: 'public, max-age=86400, immutable',
      };
    }
    if (!st.loaded) {
      st.loaded = true;
      const pHit = resolver.readNativeResource(st.spec.plistPath);
      if (pHit) {
        st.frames = parseCocosPlist(pHit.body.toString('utf8')).frames;
      }
    }
    if (!st.frames) {
      return jsonResp(200, { ok: false, errorCode: 'ui_atlas_plist_missing', key: cleanKey });
    }
    const frames: Record<string, SpriteFrameRect> = {};
    for (const [fn, rect] of st.frames.entries()) {
      frames[fn] = rect;
    }
    return jsonResp(200, {
      ok: true,
      key: cleanKey,
      imageUrl: `/_battle/api/ui-atlas?key=${encodeURIComponent(cleanKey)}&raw=1`,
      frames,
    });
  }

  function resolveSkillIcon(rawId: string): BattleApiResponse | null {
    const id = sanitizeId(rawId);
    const candidates: string[] = [];
    if (id) {
      candidates.push(`resource/image_native/art/icon_skill_${id}.png`);
    }
    candidates.push('resource/image_native/art/icon_skill_0000.png');
    for (const rel of candidates) {
      const hit = resolver.readNativeResource(rel);
      if (hit) {
        return {
          status: 200,
          mime: 'image/png',
          body: hit.body,
          cacheControl: 'public, max-age=86400, immutable',
        };
      }
    }
    return null;
  }

  function resolveTipsBg(rawId: string): BattleApiResponse | null {
    const id = sanitizeId(rawId);
    const candidates: string[] = [];
    if (id) {
      candidates.push(`resource/image_native/tips/tips_${id}.png`);
    }
    candidates.push(
      'resource/image_native/scene/loading/tips.png',
      'resource/image_native/tips/tips_21001.png'
    );
    for (const rel of candidates) {
      const hit = resolver.readNativeResource(rel);
      if (hit) {
        return {
          status: 200,
          mime: 'image/png',
          body: hit.body,
          cacheControl: 'public, max-age=86400, immutable',
        };
      }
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

    if (pathname === '/_battle/api/skill-armature') {
      return resolveSkillArmature(
        searchParams.get('miniId') || '',
        searchParams.get('kind') || 'm',
        searchParams.get('side') || 'r',
        searchParams.get('skip') || '0'
      );
    }

    if (pathname === '/_battle/api/art-caption') {
      const id = searchParams.get('id') || '';
      if (id !== 'miss' && !/^1[123]\d{2}$/.test(id)) return jsonResp(400, { ok: false });
      const path = 'resource/image_native/effect/quest_v2/' + (id === 'miss' ? 'ef_hit0016' : 'ef_art' + id);
      const caption = readArtCaption(
        resolver.readNativeResource(path + '.vfxb')?.body,
        resolver.readNativeResource(path + '.mobile.vfxt')?.body
      );
      return jsonResp(200, { ok: Boolean(caption), caption });
    }

    if (pathname === '/_battle/api/stance-textures') {
      const stance = (id: number) => readBattleLoopTextures(resolver.readNativeResource(
        `resource/image_native/effect/quest_v2/ef_loop000${id}.mobile.vfxt`
      )?.body);
      const effects: Record<string, ReturnType<typeof readSkillEffects>> = {};
      for (const name of ['ef_battle1000', 'ef_battle1001', 'ef_battle1002', 'ef_battle1003',
        'ef_battle1004', 'ef_battle1005', 'ef_hit0000', 'ef_hit0017', 'ef_hit0018', 'ef_hit0019',
        'ef_art2000', 'ef_art2001', 'ef_art2002']) {
        const path = 'resource/image_native/effect/quest_v2/' + name;
        effects[name] = readSkillEffects(
          resolver.readNativeResource(path + '.vfxb')?.body,
          resolver.readNativeResource(path + '.mobile.vfxt')?.body
        );
      }
      return jsonResp(200, { connect: stance(0), magia: stance(1), doppel: stance(2), effects });
    }

    if (pathname === '/_battle/api/scene-armature') {
      return resolveSceneArmature(searchParams.get('path') || '');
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

    if (pathname === '/_battle/api/i18n') {
      return resolveEngineI18n();
    }

    if (pathname === '/_battle/api/bg') {
      const name = searchParams.get('name') || '';
      const layer = (searchParams.get('layer') || 'f').trim().toLowerCase();
      const strict = searchParams.get('strict') === '1' || layer === 'n' || layer === 'g';
      const hit = resolveQuestBg(name, layer, strict);
      if (!hit) {
        return jsonResp(404, { ok: false, errorCode: 'battle_bg_not_found', name, layer });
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
      const bgHit = bgName ? resolveQuestBg(bgName, 'f', false) : null;
      const bgUrl = bgHit ? `/_battle/api/bg?name=${encodeURIComponent(bgName)}` : null;
      const farHit = bgName ? resolveQuestBg(bgName, 'f', true) : null;
      const nearHit = bgName ? resolveQuestBg(bgName, 'n', true) : null;
      const groundHit = bgName ? resolveQuestBg(bgName, 'g', true) : null;
      const field = /^(?:bg_quest_)?(\d+)$/.exec(bgName)?.[1];
      const effect = field ? `resource/image_native/bg/quest/bg_quest_${field}_effect.ExportJson` : '';
      const bgLayers = {
        effect: effect && (resolver.hasNativeResource(`${effect}.gz`) || resolver.hasNativeResource(effect))
          ? effect : null,
        far: farHit
          ? `/_battle/api/bg?name=${encodeURIComponent(bgName)}&layer=f&strict=1`
          : bgUrl,
        near: nearHit ? `/_battle/api/bg?name=${encodeURIComponent(bgName)}&layer=n&strict=1` : null,
        ground: groundHit ? `/_battle/api/bg?name=${encodeURIComponent(bgName)}&layer=g&strict=1` : null,
      };

      // units param format: "cardId:charId:miniCharId:kind[:visualId],..."
      const unitsRaw = searchParams.get('units') || '';
      const units: Record<string, string | null> = {};
      if (unitsRaw) {
        for (const token of unitsRaw.split(',')) {
          const trimmed = token.trim();
          if (!trimmed) continue;
          const [cardId = '', charId = '', miniCharId = '', kind = 'face', visualId = ''] = trimmed.split(':');
          const key = `${cardId}:${charId}:${miniCharId}:${kind}` + (visualId ? `:${visualId}` : '');
          if (Object.prototype.hasOwnProperty.call(units, key)) continue;
          const qp = new URLSearchParams();
          if (cardId) qp.set('cardId', cardId);
          if (charId) qp.set('charId', charId);
          if (miniCharId) qp.set('miniCharId', miniCharId);
          if (visualId) qp.set('visualId', visualId);
          qp.set('kind', kind || 'face');
          const hit = resolveUnitArt(qp);
          units[key] = hit ? `/_battle/api/unit-art?${qp.toString()}` : null;
        }
      }
      return jsonResp(200, { ok: true, bgUrl, bgLayers, units });
    }

    if (pathname === '/_battle/api/ui-atlas') {
      return resolveUiAtlas(searchParams.get('key') || '', searchParams.get('raw') === '1');
    }

    if (pathname === '/_battle/api/skill-icon') {
      const hit = resolveSkillIcon(searchParams.get('id') || '');
      if (!hit) {
        return jsonResp(404, { ok: false, errorCode: 'battle_skill_icon_not_found' });
      }
      return hit;
    }

    if (pathname === '/_battle/api/tips-bg') {
      const hit = resolveTipsBg(searchParams.get('id') || '');
      if (!hit) {
        return jsonResp(404, { ok: false, errorCode: 'battle_tips_bg_not_found' });
      }
      return hit;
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

  async function handleAsync(
    pathname: string,
    searchParams: URLSearchParams
  ): Promise<BattleApiResponse | null> {
    if (pathname === '/_battle/api/skill-movie') {
      return resolveSkillMovie(
        searchParams.get('miniId') || '',
        searchParams.get('kind') || 'm',
        searchParams.get('side') || 'r'
      );
    }
    return handle(pathname, searchParams);
  }

  return { handle, handleAsync };
}
