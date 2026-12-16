/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * Resource path resolver and fallback chains mirroring `StoryResourceUtility`
 * (`0xc6fa28..0xc708a0`), `StoryJsonRequestToLocal`, and `StoryCharaUnit` positioning.
 */
import {
  CHARA_POS_X_TABLE,
  LIVE2D_ID_THRESHOLD,
  STORY_BASE_HEIGHT,
  STORY_BASE_WIDTH,
  UNIT_ASSET_CONSTANTS,
} from './constants';

export type ResourceExistsFn = (relPath: string) => boolean;

export interface ResolvedStoryJson {
  readonly path: string;
  readonly fallbackIndex: number;
  readonly isCharaOneShot?: boolean;
}

export interface ResolvedBgResource {
  readonly kind: 'frame' | 'image';
  readonly path: string;
  readonly isFallback: boolean;
}

export interface ResolvedLive2dResource {
  readonly modelPath: string;
  readonly isCubism4: boolean;
  readonly fallbackTexturePath: string;
}

export interface ResolvedChapterCards {
  readonly chapterPath: string;
  readonly titlePath: string;
  readonly armaturePath: string;
}

export interface CharaPositionInput {
  readonly id: number;
  /** Slot index 0=left(216), 1=center(512), 2=right(808) */
  readonly pos?: number;
  readonly posX?: number;
  readonly posY?: number;
  readonly questPosY?: number;
  readonly isQuest?: boolean;
  readonly screenRatio?: number;
  readonly stageHeight?: number;
}

export interface ComputedCharaPosition {
  readonly isLive2d: boolean;
  readonly isEnemy: boolean;
  readonly slotX: number;
  readonly x: number;
  /** Live2D: `(posY + questY) * 0.5` (halved!); Enemy: `posY + questY` (NOT halved!) */
  readonly offsetY: number;
  /** Absolute Y in stage coordinates (`stageHeight * 0.5 + offsetY`) */
  readonly y: number;
}

function cleanPath(raw: string): string {
  return String(raw || '')
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\/+/, '');
}

/** Adv / BranchAdv JSON path: `resource/scenario/json/adv/scenario_<id[0]>/<storyId>.json` */
export function resolveAdvJsonPath(storyId: string): string {
  const id = cleanPath(storyId).replace(/\.json$/i, '');
  const bucket = id.length > 0 ? id[0] : '0';
  return `resource/scenario/json/adv/scenario_${bucket}/${id}.json`;
}

/**
 * OneShot (`482`) 4-level fallback candidate chain:
 * 1. `resource/scenario/json/charaOneShot/<live2dId>.json` (`isCharaOneShot = true`)
 * 2. `resource/scenario/json/charaOneShot/<live2dId[0..3]>00.json` (`isCharaOneShot = true`)
 * 3. `resource/scenario/json/oneShot/<storyId>.json`
 * 4. `resource/scenario/json/oneShot/idle.json`
 */
export function getOneShotJsonCandidates(
  storyId: string,
  live2dId?: string | number
): ReadonlyArray<{ readonly path: string; readonly isCharaOneShot: boolean }> {
  const list: Array<{ readonly path: string; readonly isCharaOneShot: boolean }> = [];
  const seen = new Set<string>();
  const add = (p: string, isCharaOneShot: boolean): void => {
    if (!seen.has(p)) {
      seen.add(p);
      list.push({ path: p, isCharaOneShot });
    }
  };

  const l2d = live2dId !== undefined && live2dId !== null ? cleanPath(String(live2dId)) : '';
  if (l2d) {
    add(`resource/scenario/json/charaOneShot/${l2d}.json`, true);
    if (l2d.length >= 4) {
      add(`resource/scenario/json/charaOneShot/${l2d.slice(0, 4)}00.json`, true);
    }
  }
  const sid = cleanPath(storyId).replace(/\.json$/i, '');
  if (sid) {
    add(`resource/scenario/json/oneShot/${sid}.json`, false);
  }
  add('resource/scenario/json/oneShot/idle.json', false);
  return list;
}

export function resolveOneShotJsonPath(
  storyId: string,
  live2dId: string | number | undefined,
  exists: ResourceExistsFn
): ResolvedStoryJson | null {
  const candidates = getOneShotJsonCandidates(storyId, live2dId);
  for (let i = 0; i < candidates.length; i++) {
    if (exists(candidates[i].path)) {
      return {
        path: candidates[i].path,
        fallbackIndex: i,
        isCharaOneShot: candidates[i].isCharaOneShot,
      };
    }
  }
  return null;
}

/**
 * General (`481`) 3-level fallback candidate chain:
 * 1. `resource/scenario/json/general/<live2dId>.json`
 * 2. `resource/scenario/json/general/<live2dId[0..3]>00.json`
 * 3. `resource/scenario/json/general/xxxx.json`
 */
export function getGeneralJsonCandidates(live2dId: string | number): readonly string[] {
  const list: string[] = [];
  const seen = new Set<string>();
  const add = (p: string): void => {
    if (!seen.has(p)) {
      seen.add(p);
      list.push(p);
    }
  };
  const l2d = cleanPath(String(live2dId ?? ''));
  if (l2d) {
    add(`resource/scenario/json/general/${l2d}.json`);
    if (l2d.length >= 4) {
      add(`resource/scenario/json/general/${l2d.slice(0, 4)}00.json`);
    }
  }
  add('resource/scenario/json/general/xxxx.json');
  return list;
}

export function resolveGeneralJsonPath(
  live2dId: string | number,
  exists: ResourceExistsFn
): ResolvedStoryJson | null {
  const candidates = getGeneralJsonCandidates(live2dId);
  for (let i = 0; i < candidates.length; i++) {
    if (exists(candidates[i])) {
      return { path: candidates[i], fallbackIndex: i };
    }
  }
  return null;
}

/**
 * `StoryResourceUtility::getBg`:
 * - `"black"` -> frame `"adv_black.jpg"`
 * - `"white"` -> frame `"adv_white.jpg"`
 * - `"narration"` -> `"package/story/narration.png"`
 * - otherwise -> `"resource/image_native/bg/story/<name>"` (fallback `"resource/image_native/bg/story/bg_adv_xxxxx.jpg"`)
 */
export function resolveStoryBgPath(
  bgName: string,
  exists?: ResourceExistsFn
): ResolvedBgResource {
  const clean = cleanPath(bgName);
  if (clean === 'black' || clean === 'white') {
    return { kind: 'frame', path: `adv_${clean}.jpg`, isFallback: false };
  }
  if (clean === 'narration') {
    return { kind: 'image', path: 'package/story/narration.png', isFallback: false };
  }
  const primary = clean.startsWith('resource/')
    ? clean
    : `resource/image_native/bg/story/${clean}`;
  if (!exists || exists(primary)) {
    return { kind: 'image', path: primary, isFallback: false };
  }
  return {
    kind: 'image',
    path: 'resource/image_native/bg/story/bg_adv_xxxxx.jpg',
    isFallback: true,
  };
}

/** Live2D vs Enemy discriminator (`id > 99999` -> Live2D, `id <= 99999` -> Enemy) */
export function isLive2dCharaId(id: number): boolean {
  return Number.isFinite(id) && id > LIVE2D_ID_THRESHOLD;
}

export function isEnemyCharaId(id: number): boolean {
  return Number.isFinite(id) && id <= LIVE2D_ID_THRESHOLD;
}

/**
 * Resolves Live2D model path prioritizing Cubism 4 `live2d_v4/` in this repo's ZipVfs:
 * 1. `resource/image_native/live2d_v4/<id>/model.model3.json`
 * 2. `resource/image_native/live2d/<id>/model.model3.json`
 * 3. `resource/image_native/live2d/<id>/model.json`
 * with `<baseDir>/model.2048/texture_00.png` texture fallback.
 */
export function resolveLive2dModelPaths(
  charaId: number | string,
  exists?: ResourceExistsFn
): ResolvedLive2dResource {
  const id = cleanPath(String(charaId));
  const v4Dir = `resource/image_native/live2d_v4/${id}`;
  const legacyDir = `resource/image_native/live2d/${id}`;
  const v4Model = `${v4Dir}/model.model3.json`;
  const legacyV4Model = `${legacyDir}/model.model3.json`;
  const legacyV2Model = `${legacyDir}/model.json`;
  const v4FallbackTexture = `${v4Dir}/model.2048/texture_00.png`;
  const legacyFallbackTexture = `${legacyDir}/model.2048/texture_00.png`;

  if (!exists || exists(v4Model)) {
    return { modelPath: v4Model, isCubism4: true, fallbackTexturePath: v4FallbackTexture };
  }
  if (exists(legacyV4Model)) {
    return { modelPath: legacyV4Model, isCubism4: true, fallbackTexturePath: legacyFallbackTexture };
  }
  if (exists(legacyV2Model)) {
    return { modelPath: legacyV2Model, isCubism4: false, fallbackTexturePath: legacyFallbackTexture };
  }
  return { modelPath: v4Model, isCubism4: true, fallbackTexturePath: v4FallbackTexture };
}

/**
 * Resolves Enemy sprite path per `QbUtility::getCutinFileName(id, cutInId, "_b.png")`:
 * `resource/image_native/chara/chara_<id>_<cutInId:02d>_b.png`
 * (fallbacks: `cutInId=00`, then `chara_xxxx_00_b.png`).
 */
export function resolveEnemySpritePath(
  enemyId: number | string,
  cutInId = 0,
  exists?: ResourceExistsFn
): string {
  const id = cleanPath(String(enemyId));
  const variant = String(Math.max(0, Math.trunc(cutInId || 0))).padStart(2, '0');
  const primary = `resource/image_native/chara/chara_${id}_${variant}_b.png`;
  if (!exists || exists(primary)) return primary;

  const zeroVariant = `resource/image_native/chara/chara_${id}_00_b.png`;
  if (variant !== '00' && exists(zeroVariant)) return zeroVariant;

  return 'resource/image_native/chara/chara_xxxx_00_b.png';
}

/**
 * Computes exact character coordinates matching `StoryCharaUnit` (`33_story_chara_message_log.cpp`):
 * - Slot X table `[216, 512, 808]` compressed toward center `512` by `screenRatio`
 * - **CRITICAL native difference**:
 *   - Live2D (`id > 99999`): `offsetY = (posY + questY) * 0.5` (**halved!**)
 *   - Enemy (`id <= 99999`): `offsetY = posY + questY` (**NOT halved!**)
 */
export function computeCharaPosition(input: CharaPositionInput): ComputedCharaPosition {
  const isLive2d = isLive2dCharaId(input.id);
  const slotIdx =
    typeof input.pos === 'number' && input.pos >= 0 && input.pos < CHARA_POS_X_TABLE.length
      ? Math.trunc(input.pos)
      : 1;
  const screenRatio =
    typeof input.screenRatio === 'number' && Number.isFinite(input.screenRatio) && input.screenRatio > 0
      ? input.screenRatio
      : 1.0;
  const stageHeight =
    typeof input.stageHeight === 'number' && Number.isFinite(input.stageHeight) && input.stageHeight > 0
      ? input.stageHeight
      : STORY_BASE_HEIGHT;

  const rawSlotX = CHARA_POS_X_TABLE[slotIdx];
  const centerX = STORY_BASE_WIDTH * 0.5;
  const slotX = centerX + (rawSlotX - centerX) * screenRatio;
  const posX = input.posX ?? 0;
  const posY = input.posY ?? 0;
  const questY = input.isQuest ? (input.questPosY ?? 0) : 0;

  const rawOffsetY = posY + questY;
  const offsetY = isLive2d ? rawOffsetY * 0.5 : rawOffsetY;

  return {
    isLive2d,
    isEnemy: !isLive2d,
    slotX,
    x: slotX + posX,
    offsetY,
    y: stageHeight * 0.5 + offsetY,
  };
}

/** Story effect ExportJson path: `resource/image_native/effect/story/<name>.ExportJson` */
export function resolveStoryEffectPath(effectName: string): string {
  const clean = cleanPath(effectName);
  if (!clean) return '';
  const withExt = clean.endsWith('.ExportJson') ? clean : `${clean}.ExportJson`;
  if (withExt.startsWith('resource/')) return withExt;
  return `resource/image_native/effect/story/${withExt}`;
}

/**
 * Chapter card textures (`StoryChapterUnit` @ `0xcbf5d4`):
 * `resource/image_native/scene/story/scenario_<id[0]>/story_{chapter,title}_<id[0..5]>.png`
 * with `xxxxxx.png` fallback.
 */
export function resolveChapterCardPaths(
  chapterId: string,
  exists?: ResourceExistsFn
): ResolvedChapterCards {
  const clean = cleanPath(chapterId);
  const id6 = clean.slice(0, 6);
  const bucket = id6.length > 0 ? id6[0] : '0';

  const chapterPrimary = `resource/image_native/scene/story/scenario_${bucket}/story_chapter_${id6}.png`;
  const chapterFallback = 'resource/image_native/scene/story/story_chapter_xxxxxx.png';
  const titlePrimary = `resource/image_native/scene/story/scenario_${bucket}/story_title_${id6}.png`;
  const titleFallback = 'resource/image_native/scene/story/story_title_xxxxxx.png';

  return {
    chapterPath: !exists || exists(chapterPrimary) ? chapterPrimary : chapterFallback,
    titlePath: !exists || exists(titlePrimary) ? titlePrimary : titleFallback,
    armaturePath: UNIT_ASSET_CONSTANTS.StoryChapterUnit.armaturePath,
  };
}

/**
 * `StoryMovieUnit` 3-level search order:
 * 1. `resource/image_native/movie/<name>`
 * 2. `resource/movie/char/<name>`
 * 3. `resource/movie/other/<name>`
 */
export function getStoryMovieCandidates(movieName: string): readonly string[] {
  const clean = cleanPath(movieName);
  if (!clean) return [];
  if (clean.startsWith('resource/')) return [clean];
  const file = clean.endsWith('.usm') ? clean : `${clean}.usm`;
  return UNIT_ASSET_CONSTANTS.StoryMovieUnit.searchDirs.map((dir) => `${dir}${file}`);
}

export function resolveStoryMoviePath(
  movieName: string,
  exists: ResourceExistsFn
): string | null {
  for (const cand of getStoryMovieCandidates(movieName)) {
    if (exists(cand)) return cand;
  }
  return null;
}

/**
 * Resolves faction logo PNG for `fadeInLogo_<Faction>` / `rollInLogo_<Faction>` / `fadeOutLogo_<Faction>`:
 * extracts substring after first `_`, lowercases it -> `resource/image_native/effect/story/logo_<faction>.png`.
 */
export function resolveTurnChangeLogoPath(turnChangeAction: string): string | null {
  const idx = turnChangeAction.indexOf('_');
  if (idx < 0 || idx + 1 >= turnChangeAction.length) return null;
  const faction = turnChangeAction.slice(idx + 1).toLowerCase();
  return `${UNIT_ASSET_CONSTANTS.StoryTurnChangeUnit.assetDir}logo_${faction}.png`;
}
