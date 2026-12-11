/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * Exact pure-Cubism 4 Live2D stage math & parameters verified against `libmadomagi_native.so` (T3):
 * - Pure Cubism 4 (`resource/image_native/live2d_v4/<id>/model.model3.json`)
 * - Legacy shims: `exp.json -> exp3.json` regex upgrade & `resource/image_native/live2d/xxxxxx.png` fallback
 * - 3-slot coordinates `[216, 512, 808]` at 1024x576, `offset.y * 0.5`, quest offset `(0, -110)`
 * - Breath cycle `3.2345s`, LipSync dual-mode (Voice RMS * 10 vs text fallback oscillator)
 * - 3-model LRU cache & Z-Order focus protection (`4`/`5` without overriding `>20`)
 * - ZERO native HitTest (DOM `.live2dArea` owns home taps)
 */

export const STAGE_DESIGN_WIDTH = 1024;
export const STAGE_DESIGN_HEIGHT = 576;

/** Static table `dword_176F740[0..2]` in `StoryCharaLive2DSprite::setPosNum` (`0xca5dd0`) */
export const STORY_SLOT_BASE_X: readonly [number, number, number] = [216, 512, 808];

/** Default `LAppOtherParams` (`0x9d6c50`) when `params.json` omits fields */
export const DEFAULT_LAPP_PARAMS = {
  textureWidth: 512,
  height: 0,
  modelScale: 1.3,
} as const;

export const LIVE2D_PARAM_IDS = {
  breath: 'ParamBreath',
  mouthOpenY: 'ParamMouthOpenY',
  dollMouthOpenY: 'ParamDollMouthOpenY',
  tear: 'ParamTear',
  cheek: 'ParamCheek',
  soulgem: 'ParamSoulgem', // Lowercase 'g' verified at 0x1d03ff8
} as const;

export interface Live2dModelPaths {
  readonly id: string;
  readonly dir: string;
  readonly modelJsonPath: string;
  readonly paramsJsonPath: string;
  readonly fallbackPngPath: string;
  readonly defaultTextureFallback: string;
}

export function resolveLive2dPaths(id: string | number): Live2dModelPaths {
  const strId = String(id).trim();
  const dir = `resource/image_native/live2d_v4/${strId}/`;
  return {
    id: strId,
    dir,
    modelJsonPath: `${dir}model.model3.json`,
    paramsJsonPath: `${dir}params.json`,
    fallbackPngPath: 'resource/image_native/live2d/xxxxxx.png',
    defaultTextureFallback: `${dir}model.2048/texture_00.png`,
  };
}

/**
 * Replicates `StoryCharaLive2DSprite::setFace` (`0xca64fc`):
 * `std::regex_replace(face, "exp.json", "exp3.json")`.
 */
export function upgradeFaceExpressionName(face: string): string {
  if (!face) return '';
  return String(face).replace(/exp\.json/g, 'exp3.json');
}

/**
 * Replicates `LAppModelCustom::StartMotion` (`0x9d6208`) motion key assembly.
 */
export function buildMotionKey(motionIndex: number): string {
  const idx = Math.max(0, Math.trunc(motionIndex));
  return `mtn/motion_${String(idx).padStart(3, '0')}.motion3.json`;
}

/**
 * Replicates `StoryCharaLive2DSprite::setPosNum` (`0xca5dd0`) for 3 story slots `[216, 512, 808]`.
 */
export function computeSlotPosition(
  posSlot: number,
  visHeight = STAGE_DESIGN_HEIGHT,
  screenRatio = 1.0
): { x: number; y: number } {
  const baseX = posSlot >= 0 && posSlot < 3 ? STORY_SLOT_BASE_X[posSlot] : STORY_SLOT_BASE_X[1];
  const x = baseX + Math.floor(512 - baseX - screenRatio * (512 - baseX));
  const y = 0.5 * visHeight;
  return { x, y };
}

/**
 * Replicates `StoryCharaLive2DSprite::setOffset` (`0xca5ff8`) + `setQuestOffset` (`0xca6094`):
 * Y offset is strictly halved (`* 0.5`). Quest mode injects `questOffsetY = -110.0`.
 */
export function computeViewOffset(
  offsetX: number,
  offsetY: number,
  isQuestStory = false
): { offsetX: number; offsetY: number } {
  const questY = isQuestStory ? -110.0 : 0.0;
  return {
    offsetX,
    offsetY: (offsetY + questY) * 0.5,
  };
}

/**
 * Replicates `LAppModelCustom::Update` (`0x9d541c`) custom breath waveform (cycle = `3.2345s`).
 */
export function computeBreathValue(elapsedSeconds: number): number {
  return 0.5 * Math.sin((2 * 3.14159 * elapsedSeconds) / 3.2345) + 0.5;
}

/**
 * Replicates `StoryCharaSpriteBase::focus()` (`0xca8428`) and `unFocus()` (`0xca8478`):
 * Never overrides explicit Z-Orders `> 20`.
 */
export function computeFocusZOrder(currentZ: number, focused: boolean): number {
  if (currentZ > 20) return currentZ;
  return focused ? 5 : 4;
}

/**
 * Replicates `LAppModelCustom::MouthMotion` (`0x9d5afc`) dual-track lip sync:
 * - Voice playing: `openY = max(0, voiceRms * 10.0)`
 * - Text fallback (no voice): cosine oscillator advancing `60 deg/frame` with `.rodata` tables
 *   `amp = [0.15, 0.30]`, `base = [0.85, 0.70]` (25% wide-mouth toggle when `cos(phase) < 0`)
 * - Lip sync off: linear decay `max(0, openY - 0.3)` per frame
 */
export class LipSyncController {
  private static readonly AMP_TABLE = [0.15, 0.3] as const;
  private static readonly BASE_TABLE = [0.85, 0.7] as const;

  private openY = 0;
  private phaseDeg = 0;
  private tableIdx: 0 | 1 = 0;

  public step(params: {
    lipSynchEnabled: boolean;
    voicePlaying: boolean;
    voiceRms: number;
    rng?: () => number;
  }): number {
    if (!params.lipSynchEnabled) {
      this.openY = Math.max(0, this.openY - 0.3);
      return this.openY;
    }

    if (params.voicePlaying) {
      this.openY = Math.max(0, params.voiceRms * 10.0);
      return this.openY;
    }

    this.phaseDeg = (this.phaseDeg + 60) % 360;
    const rad = (this.phaseDeg * Math.PI) / 180;
    const c = Math.cos(rad);
    if (c >= 0) {
      this.openY = 0.85 + 0.15 * c;
    } else {
      const r = params.rng ? params.rng() : Math.random();
      this.tableIdx = r > 0.75 ? 1 : 0;
      this.openY = LipSyncController.BASE_TABLE[this.tableIdx] + LipSyncController.AMP_TABLE[this.tableIdx] * c;
    }
    return this.openY;
  }

  public reset(): void {
    this.openY = 0;
    this.phaseDeg = 0;
    this.tableIdx = 0;
  }
}

/**
 * Replicates `StoryCharaUnit::createChara` (`0xcccbf8`) 3-model resident Live2D LRU cache.
 */
export class Live2dModelLru<T> {
  private readonly maxModels: number;
  private readonly map = new Map<string, T>();

  constructor(maxModels = 3) {
    this.maxModels = Math.max(1, maxModels);
  }

  public get(id: string): T | undefined {
    const val = this.map.get(id);
    if (val !== undefined) {
      this.map.delete(id);
      this.map.set(id, val);
    }
    return val;
  }

  public set(id: string, value: T, onEvict?: (evictedId: string, evicted: T) => void): void {
    if (this.map.has(id)) {
      this.map.delete(id);
    }
    this.map.set(id, value);
    while (this.map.size > this.maxModels) {
      const oldestKey = this.map.keys().next().value as string;
      const oldestVal = this.map.get(oldestKey) as T;
      this.map.delete(oldestKey);
      if (onEvict) onEvict(oldestKey, oldestVal);
    }
  }

  public clear(onEvict?: (evictedId: string, evicted: T) => void): void {
    if (onEvict) {
      for (const [k, v] of this.map.entries()) onEvict(k, v);
    }
    this.map.clear();
  }

  public get size(): number {
    return this.map.size;
  }
}
