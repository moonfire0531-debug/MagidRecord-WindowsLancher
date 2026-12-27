/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * Zero-DOM pure TypeScript CocoStudio Armature (`.ExportJson` + `.plist`) core engine.
 * Shared across Node unit tests and browser Canvas 2D renderers (`window.MagiaArmatureCore`).
 *
 * Implements:
 * - 60 FPS * `mov.sc` animation timeline + per-bone track scale
 * - All 17+ Cocos2d-x `frame.twE` easing curves (Sine/Quad/Cubic/Quart/Quint/Expo/Circ/Elastic/Back/Bounce)
 * - Hierarchical parent-child 2D affine matrices + `skin_data[0]` local offsets
 * - `dI === -1000` (and `dI < 0`) hidden bones
 * - RGB color & Alpha interpolation + additive blending (`bd_dst === 1`)
 * - Dynamic `skinOverrides` (by bone name or display name, ready for M5.2 Magia cut-in/nameplate)
 * - Horizontal mirroring (`mirrorX: true` -> root `scaleX = -scale`)
 * - World-space bone anchor queries (`point_mid`, `point_top`, `point_bar`, `vfx_rear`, `vfx_front`)
 * - Non-duplicate per-cycle frame event (`evt`) emission & single-shot `onComplete` callback
 */
import { parseCocosPlist, type ParsedPlistAtlas, type SpriteFrameRect } from './plist-parser';

export interface AffineMatrix2D {
  readonly a: number;
  readonly b: number;
  readonly c: number;
  readonly d: number;
  readonly tx: number;
  readonly ty: number;
}

export interface ArmatureColorRgba {
  readonly r: number;
  readonly g: number;
  readonly b: number;
  readonly a: number;
}

export interface ArmatureSkinData {
  readonly x: number;
  readonly y: number;
  readonly cX: number;
  readonly cY: number;
  readonly kX: number;
  readonly kY: number;
}

export interface ArmatureDisplayData {
  readonly name: string;
  readonly displayType: number;
  readonly plist?: string;
  readonly skin: ArmatureSkinData | null;
}

export interface ArmatureBoneData {
  readonly name: string;
  readonly parent: string;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly cX: number;
  readonly cY: number;
  readonly kX: number;
  readonly kY: number;
  readonly dI: number;
  readonly displayData: readonly ArmatureDisplayData[];
}

export interface ArmatureKeyframeData {
  readonly fi: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly cX: number;
  readonly cY: number;
  readonly kX: number;
  readonly kY: number;
  readonly dI?: number;
  readonly twE: number;
  readonly tweenFrame: boolean;
  readonly color?: ArmatureColorRgba;
  readonly bdSrc?: number;
  readonly bdDst?: number;
  readonly evt?: string;
}

export interface ArmatureBoneTrack {
  readonly boneName: string;
  readonly scale: number;
  readonly frames: readonly ArmatureKeyframeData[];
}

export interface ArmatureFrameEventEntry {
  readonly fi: number;
  readonly bone: string;
  readonly evt: string;
}

export interface ArmatureMovementData {
  readonly name: string;
  readonly durationFrames: number;
  readonly loop: boolean;
  readonly speedScale: number;
  readonly tracks: ReadonlyMap<string, ArmatureBoneTrack>;
  readonly events: readonly ArmatureFrameEventEntry[];
}

export interface ArmatureTextureMeta {
  readonly name: string;
  readonly width: number;
  readonly height: number;
  readonly pX: number;
  readonly pY: number;
}

export interface ArmatureSpriteRef {
  readonly atlasKey: string;
  readonly frame: SpriteFrameRect;
}

export interface ArmatureAttackMoveTypes {
  readonly normal: number;
  readonly horizontal: number;
  readonly vertical: number;
}

export interface ParsedArmatureData {
  readonly name: string;
  readonly bones: readonly ArmatureBoneData[];
  readonly boneByName: ReadonlyMap<string, ArmatureBoneData>;
  readonly movements: ReadonlyMap<string, ArmatureMovementData>;
  readonly movementNames: readonly string[];
  readonly textures: ReadonlyMap<string, ArmatureTextureMeta>;
  readonly configFilePaths: readonly string[];
  readonly configPngPaths: readonly string[];
  readonly frames: ReadonlyMap<string, ArmatureSpriteRef>;
  readonly boneEvents: Readonly<Record<string, string>>;
  readonly attackMoveTypes: ArmatureAttackMoveTypes;
}

export interface EvaluatedDrawItem {
  readonly boneName: string;
  readonly z: number;
  readonly displayName: string;
  readonly resolvedName: string;
  readonly isOverridden: boolean;
  readonly world: AffineMatrix2D;
  readonly alpha: number;
  readonly color: { readonly r: number; readonly g: number; readonly b: number };
  readonly additive: boolean;
  readonly pivotX: number;
  readonly pivotY: number;
  readonly sprite: ArmatureSpriteRef | null;
}

export interface BoneWorldPoint {
  readonly x: number;
  readonly y: number;
  readonly found: boolean;
  readonly z: number;
}

export interface ArmatureAnchors {
  readonly point_mid: BoneWorldPoint;
  readonly point_top: BoneWorldPoint;
  readonly point_bar: BoneWorldPoint;
  readonly vfx_rear: BoneWorldPoint;
  readonly vfx_front: BoneWorldPoint;
}

export interface EvaluatedParticleSlot {
  readonly boneName: string;
  readonly plist: string;
  readonly world: AffineMatrix2D;
  readonly alpha: number;
  readonly z: number;
}

export interface EvaluatedArmaturePose {
  readonly particleSlots: readonly EvaluatedParticleSlot[];
  readonly movementName: string;
  readonly currentFrame: number;
  readonly drawList: readonly EvaluatedDrawItem[];
  readonly boneWorldMats: ReadonlyMap<string, AffineMatrix2D>;
  readonly anchors: ArmatureAnchors;
  readonly vfxRearZ: number;
  readonly vfxFrontZ: number;
}

export interface ArmaturePlayOptions {
  readonly loop?: boolean;
  readonly reset?: boolean;
  readonly fallbackChain?: readonly string[];
}

export interface ArmatureAdvanceHooks {
  readonly onFrameEvent?: (evt: string, boneName: string, frameIndex: number) => void;
  readonly onComplete?: (movementName: string) => void;
}

const IDENTITY_MATRIX: AffineMatrix2D = { a: 1, b: 0, c: 0, d: 1, tx: 0, ty: 0 };

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function bounceEaseOut(t: number): number {
  if (t < 1 / 2.75) {
    return 7.5625 * t * t;
  }
  if (t < 2 / 2.75) {
    const u = t - 1.5 / 2.75;
    return 7.5625 * u * u + 0.75;
  }
  if (t < 2.5 / 2.75) {
    const u = t - 2.25 / 2.75;
    return 7.5625 * u * u + 0.9375;
  }
  const u = t - 2.625 / 2.75;
  return 7.5625 * u * u + 0.984375;
}

/**
 * Evaluates Cocos2d-x CocoStudio `frame.twE` easing curves (all 17+ standard curves).
 */
export function evalCocosTween(t: number, twE: number): number {
  if (!twE || twE <= 0 || t <= 0 || t >= 1) return t;
  const PI = Math.PI;
  switch (twE) {
    case 1:
      return 1 - Math.cos((t * PI) / 2); // Sine_EaseIn
    case 2:
      return Math.sin((t * PI) / 2); // Sine_EaseOut
    case 3:
      return -0.5 * (Math.cos(PI * t) - 1); // Sine_EaseInOut
    case 4:
      return t * t; // Quad_EaseIn
    case 5:
      return -t * (t - 2); // Quad_EaseOut
    case 6:
      return t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t; // Quad_EaseInOut
    case 7:
      return t * t * t; // Cubic_EaseIn
    case 8: {
      const u = t - 1;
      return u * u * u + 1; // Cubic_EaseOut
    }
    case 9:
      return t < 0.5 ? 4 * t * t * t : (t - 1) * (2 * t - 2) * (2 * t - 2) + 1; // Cubic_EaseInOut
    case 10:
      return t * t * t * t; // Quart_EaseIn
    case 11: {
      const u = t - 1;
      return 1 - u * u * u * u; // Quart_EaseOut
    }
    case 12: {
      const u = t - 1;
      return t < 0.5 ? 8 * t * t * t * t : 1 - 8 * u * u * u * u; // Quart_EaseInOut
    }
    case 13:
      return t * t * t * t * t; // Quint_EaseIn
    case 14: {
      const u = t - 1;
      return 1 + u * u * u * u * u; // Quint_EaseOut
    }
    case 15: {
      const u = t - 1;
      return t < 0.5 ? 16 * t * t * t * t * t : 1 + 16 * u * u * u * u * u; // Quint_EaseInOut
    }
    case 16:
      return Math.pow(2, 10 * (t - 1)); // Expo_EaseIn
    case 17:
      return 1 - Math.pow(2, -10 * t); // Expo_EaseOut
    case 18:
      return t < 0.5 ? 0.5 * Math.pow(2, 20 * t - 10) : 1 - 0.5 * Math.pow(2, -20 * t + 10); // Expo_EaseInOut
    case 19:
      return 1 - Math.sqrt(Math.max(0, 1 - t * t)); // Circ_EaseIn
    case 20: {
      const u = t - 1;
      return Math.sqrt(Math.max(0, 1 - u * u)); // Circ_EaseOut
    }
    case 21:
      return t < 0.5
        ? 0.5 * (1 - Math.sqrt(Math.max(0, 1 - 4 * t * t)))
        : 0.5 * (Math.sqrt(Math.max(0, 1 - (2 * t - 2) * (2 * t - 2))) + 1); // Circ_EaseInOut
    case 22: {
      const p = 0.3;
      const s = p / 4;
      const u = t - 1;
      return -Math.pow(2, 10 * u) * Math.sin(((u - s) * 2 * PI) / p); // Elastic_EaseIn
    }
    case 23: {
      const p = 0.3;
      const s = p / 4;
      return Math.pow(2, -10 * t) * Math.sin(((t - s) * 2 * PI) / p) + 1; // Elastic_EaseOut
    }
    case 24: {
      const p = 0.45;
      const s = p / 4;
      const u = t * 2 - 1;
      return u < 0
        ? -0.5 * Math.pow(2, 10 * u) * Math.sin(((u - s) * 2 * PI) / p)
        : 0.5 * Math.pow(2, -10 * u) * Math.sin(((u - s) * 2 * PI) / p) + 1; // Elastic_EaseInOut
    }
    case 25: {
      const s = 1.70158;
      return t * t * ((s + 1) * t - s); // Back_EaseIn
    }
    case 26: {
      const s = 1.70158;
      const u = t - 1;
      return u * u * ((s + 1) * u + s) + 1; // Back_EaseOut
    }
    case 27: {
      const s = 1.70158 * 1.525;
      const u = t * 2;
      return u < 1
        ? 0.5 * (u * u * ((s + 1) * u - s))
        : 0.5 * ((u - 2) * (u - 2) * ((s + 1) * (u - 2) + s) + 2); // Back_EaseInOut
    }
    case 28:
      return 1 - bounceEaseOut(1 - t); // Bounce_EaseIn
    case 29:
      return bounceEaseOut(t); // Bounce_EaseOut
    case 30:
      return t < 0.5 ? 0.5 * (1 - bounceEaseOut(1 - t * 2)) : 0.5 * bounceEaseOut(t * 2 - 1) + 0.5; // Bounce_EaseInOut
    default:
      return t;
  }
}

export function makeAffineMatrix(
  x: number,
  y: number,
  cX: number,
  cY: number,
  kX: number,
  kY: number
): AffineMatrix2D {
  return {
    a: cX * Math.cos(kY),
    b: cX * Math.sin(kY),
    c: cY * Math.sin(kX),
    d: cY * Math.cos(kX),
    tx: x,
    ty: y,
  };
}

export function mulAffineMatrix(p: AffineMatrix2D, l: AffineMatrix2D): AffineMatrix2D {
  return {
    a: p.a * l.a + p.c * l.b,
    b: p.b * l.a + p.d * l.b,
    c: p.a * l.c + p.c * l.d,
    d: p.b * l.c + p.d * l.d,
    tx: p.a * l.tx + p.c * l.ty + p.tx,
    ty: p.b * l.tx + p.d * l.ty + p.ty,
  };
}

function detectAttackMoveType(boneNames: ReadonlySet<string>, prefix: string): number {
  if (boneNames.has(`${prefix}0`)) return 1; // dash melee
  if (boneNames.has(`${prefix}1`)) return 2; // jump melee
  if (boneNames.has(`${prefix}2`)) return 3; // stationary ranged
  return 4; // pure VFX ranged (or attack_type3)
}

function asNum(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

function normalizeDisplayNameKey(name: string): string {
  return name.replace(/\.png$/i, '');
}

/**
 * Parses a CocoStudio `.ExportJson` payload (string or already-parsed object) and optional
 * `.plist` atlas definitions (raw XML string or already-parsed `ParsedPlistAtlas`).
 */
export function parseExportJsonArmature(
  rawJson: string | Record<string, unknown>,
  plists?: Record<string, string | ParsedPlistAtlas | Record<string, SpriteFrameRect>>
): ParsedArmatureData {
  const json =
    typeof rawJson === 'string'
      ? (JSON.parse(rawJson.replace(/^\uFEFF/, '')) as Record<string, unknown>)
      : rawJson;

  const armList = Array.isArray(json.armature_data) ? (json.armature_data as Record<string, unknown>[]) : [];
  const arm = armList[0] || {};
  const armName = typeof arm.name === 'string' ? arm.name : 'armature';

  const rawBones = Array.isArray(arm.bone_data) ? (arm.bone_data as Record<string, unknown>[]) : [];
  const bones: ArmatureBoneData[] = [];
  const boneByName = new Map<string, ArmatureBoneData>();
  const boneNameSet = new Set<string>();
  const boneEvents: Record<string, string> = {};

  for (const rb of rawBones) {
    const name = typeof rb.name === 'string' ? rb.name : '';
    if (!name) continue;
    boneNameSet.add(name);
    if (name.startsWith('boneEvent@')) {
      const parts = name.split('@');
      if (parts.length >= 3 && parts[1]) {
        boneEvents[parts[1]] = parts.slice(2).join('@');
      }
    }
    const rawDisplays = Array.isArray(rb.display_data)
      ? (rb.display_data as Record<string, unknown>[])
      : [];
    const displayData: ArmatureDisplayData[] = rawDisplays.map((dd) => {
      const rawSkinArr = Array.isArray(dd.skin_data) ? (dd.skin_data as Record<string, unknown>[]) : null;
      const rs = rawSkinArr && rawSkinArr[0] ? rawSkinArr[0] : null;
      const skin: ArmatureSkinData | null = rs
        ? {
            x: asNum(rs.x, 0),
            y: asNum(rs.y, 0),
            cX: asNum(rs.cX, 1),
            cY: asNum(rs.cY, 1),
            kX: asNum(rs.kX, 0),
            kY: asNum(rs.kY, 0),
          }
        : null;
      return {
        name: typeof dd.name === 'string' ? dd.name : '',
        displayType: asNum(dd.displayType, 0),
        plist: typeof dd.plist === 'string' ? dd.plist : undefined,
        skin,
      };
    });

    const bone: ArmatureBoneData = {
      name,
      parent: typeof rb.parent === 'string' ? rb.parent : '',
      x: asNum(rb.x, 0),
      y: asNum(rb.y, 0),
      z: asNum(rb.z, 0),
      cX: asNum(rb.cX, 1),
      cY: asNum(rb.cY, 1),
      kX: asNum(rb.kX, 0),
      kY: asNum(rb.kY, 0),
      dI: asNum(rb.dI, 0),
      displayData,
    };
    bones.push(bone);
    boneByName.set(name, bone);
  }

  // Parse animations / movements
  const animList = Array.isArray(json.animation_data)
    ? (json.animation_data as Record<string, unknown>[])
    : [];
  const anim = animList[0] || {};
  const rawMovs = Array.isArray(anim.mov_data) ? (anim.mov_data as Record<string, unknown>[]) : [];
  const movements = new Map<string, ArmatureMovementData>();
  const movementNames: string[] = [];

  for (const rm of rawMovs) {
    const movName = typeof rm.name === 'string' ? rm.name : '';
    if (!movName) continue;
    const tracks = new Map<string, ArmatureBoneTrack>();
    const events: ArmatureFrameEventEntry[] = [];
    let maxFi = 0;

    const rawBoneTracks = Array.isArray(rm.mov_bone_data)
      ? (rm.mov_bone_data as Record<string, unknown>[])
      : [];
    for (const rbt of rawBoneTracks) {
      const bName = typeof rbt.name === 'string' ? rbt.name : '';
      if (!bName) continue;
      const trackScale = asNum(rbt.sc, 1) > 0 ? asNum(rbt.sc, 1) : 1;
      const rawFrames = Array.isArray(rbt.frame_data)
        ? (rbt.frame_data as Record<string, unknown>[])
        : [];
      const frames: ArmatureKeyframeData[] = [];
      for (const rf of rawFrames) {
        const fi = Math.max(0, Math.trunc(asNum(rf.fi, 0)));
        if (fi > maxFi) maxFi = fi;
        const rawColor = rf.color && typeof rf.color === 'object' ? (rf.color as Record<string, unknown>) : null;
        const color: ArmatureColorRgba | undefined = rawColor
          ? {
              r: clamp(asNum(rawColor.r, 255), 0, 255),
              g: clamp(asNum(rawColor.g, 255), 0, 255),
              b: clamp(asNum(rawColor.b, 255), 0, 255),
              a: clamp(asNum(rawColor.a, 255), 0, 255),
            }
          : undefined;
        const evt = typeof rf.evt === 'string' && rf.evt.trim() ? rf.evt.trim() : undefined;
        if (evt) {
          events.push({ fi, bone: bName, evt });
        }
        frames.push({
          fi,
          x: asNum(rf.x, 0),
          y: asNum(rf.y, 0),
          z: asNum(rf.z, 0),
          cX: asNum(rf.cX, 1),
          cY: asNum(rf.cY, 1),
          kX: asNum(rf.kX, 0),
          kY: asNum(rf.kY, 0),
          dI: typeof rf.dI === 'number' && Number.isFinite(rf.dI) ? rf.dI : undefined,
          twE: asNum(rf.twE, 0),
          tweenFrame: rf.tweenFrame !== false,
          color,
          bdSrc: typeof rf.bd_src === 'number' ? rf.bd_src : undefined,
          bdDst: typeof rf.bd_dst === 'number' ? rf.bd_dst : undefined,
          evt,
        });
      }
      frames.sort((a, b) => a.fi - b.fi);
      tracks.set(bName, { boneName: bName, scale: trackScale, frames });
    }

    events.sort((a, b) => a.fi - b.fi);
    const dr = asNum(rm.dr, 0);
    const durationFrames = Math.max(1, dr > 0 ? Math.trunc(dr) : maxFi + 1);
    const loop = rm.lp !== false && rm.lp !== 0;
    const speedScale = asNum(rm.sc, 1) > 0 ? asNum(rm.sc, 1) : 1;

    movements.set(movName, {
      name: movName,
      durationFrames,
      loop,
      speedScale,
      tracks,
      events,
    });
    movementNames.push(movName);
  }

  // Parse texture_data pivot metadata
  const rawTextures = Array.isArray(json.texture_data)
    ? (json.texture_data as Record<string, unknown>[])
    : [];
  const textures = new Map<string, ArmatureTextureMeta>();
  for (const rt of rawTextures) {
    const tName = typeof rt.name === 'string' ? rt.name : '';
    if (!tName) continue;
    const meta: ArmatureTextureMeta = {
      name: tName,
      width: asNum(rt.width, 0),
      height: asNum(rt.height, 0),
      pX: asNum(rt.pX, 0.5),
      pY: asNum(rt.pY, 0.5),
    };
    textures.set(tName, meta);
    textures.set(`${normalizeDisplayNameKey(tName)}.png`, meta);
  }

  const configFilePaths = Array.isArray(json.config_file_path)
    ? (json.config_file_path as unknown[]).map((v) => String(v || '')).filter(Boolean)
    : [];
  const configPngPaths = Array.isArray(json.config_png_path)
    ? (json.config_png_path as unknown[]).map((v) => String(v || '')).filter(Boolean)
    : [];

  // Build sprite frame lookup map from provided plists
  const frames = new Map<string, ArmatureSpriteRef>();
  if (plists) {
    for (const [atlasKey, source] of Object.entries(plists)) {
      if (!source) continue;
      if (typeof source === 'string') {
        const parsed = parseCocosPlist(source);
        for (const [frameName, frame] of parsed.frames.entries()) {
          frames.set(frameName, { atlasKey, frame });
        }
      } else if ('frames' in source && source.frames instanceof Map) {
        const parsed = source as ParsedPlistAtlas;
        for (const [frameName, frame] of parsed.frames.entries()) {
          frames.set(frameName, { atlasKey, frame });
        }
      } else {
        const plain = source as Record<string, SpriteFrameRect>;
        for (const [frameName, frame] of Object.entries(plain)) {
          if (frame && typeof frame === 'object') {
            frames.set(frameName, { atlasKey, frame });
          }
        }
      }
    }
  }

  const attackMoveTypes: ArmatureAttackMoveTypes = {
    normal: detectAttackMoveType(boneNameSet, 'attack_type'),
    horizontal: detectAttackMoveType(boneNameSet, 'attackh_type'),
    vertical: detectAttackMoveType(boneNameSet, 'attackv_type'),
  };

  return {
    name: armName,
    bones,
    boneByName,
    movements,
    movementNames,
    textures,
    configFilePaths,
    configPngPaths,
    frames,
    boneEvents,
    attackMoveTypes,
  };
}

/**
 * Default battle clip fallback chain:
 * e.g. `attackh_out -> attack_out -> attack_in -> wait -> stance -> first movement`.
 */
export function resolveArmatureMovement(
  armature: ParsedArmatureData,
  preferred: string,
  customFallbackChain?: readonly string[]
): string {
  if (preferred && armature.movements.has(preferred)) {
    return preferred;
  }
  const chain: string[] = [];
  if (customFallbackChain) {
    chain.push(...customFallbackChain);
  }
  if (/^attack[hvsb]_out$/i.test(preferred)) {
    chain.push('attack_out', 'attack_in');
  } else if (/^attack[hvsb]_in$/i.test(preferred)) {
    chain.push('attack_in', 'attack_out');
  } else if (preferred === 'attack_out') {
    chain.push('attack_in');
  } else if (preferred === 'stance_con' || preferred === 'flatline' || preferred === 'stance') {
    chain.push('wait', 'stance');
  } else if (preferred === 'reaction' || preferred === 'activate' || preferred === 'meta' || preferred === 'app') {
    chain.push('stance', 'wait');
  }
  chain.push('wait', 'stance');
  for (const candidate of chain) {
    if (candidate && armature.movements.has(candidate)) {
      return candidate;
    }
  }
  return armature.movementNames[0] || '';
}

export class ArmatureInstance {
  public readonly armature: ParsedArmatureData;
  public x = 0;
  public y = 0;
  public scale = 1;
  public mirrorX = false;
  public opacity = 1;
  public tintColor: { r: number; g: number; b: number } | null = null;
  public onlyTrackedBones = false;
  public speedMultiplier = 1;
  public paused = false;

  private _movementName = '';
  private _loop = true;
  private _elapsedFrames = 0;
  private _currentFrame = 0;
  private _finished = false;
  private _completeEmitted = false;
  private _lastCycle = 0;
  private readonly _firedEvents = new Set<string>();
  private readonly _skinOverrides = new Map<string, string>();
  private _cachedWorldMats = new Map<string, AffineMatrix2D>();
  private _cachedBoneZ = new Map<string, number>();

  constructor(
    armature: ParsedArmatureData,
    opts?: {
      x?: number;
      y?: number;
      scale?: number;
      mirrorX?: boolean;
      movement?: string;
      loop?: boolean;
      onlyTrackedBones?: boolean;
    }
  ) {
    this.armature = armature;
    if (opts) {
      if (typeof opts.x === 'number') this.x = opts.x;
      if (typeof opts.y === 'number') this.y = opts.y;
      if (typeof opts.scale === 'number') this.scale = opts.scale;
      if (typeof opts.mirrorX === 'boolean') this.mirrorX = opts.mirrorX;
      if (typeof opts.onlyTrackedBones === 'boolean') this.onlyTrackedBones = opts.onlyTrackedBones;
    }
    const initialMov = opts?.movement || 'wait';
    this.play(initialMov, { loop: opts?.loop, reset: true });
  }

  public get movementName(): string {
    return this._movementName;
  }

  public get currentFrame(): number {
    return this._currentFrame;
  }

  public get elapsedFrames(): number {
    return this._elapsedFrames;
  }

  public get loop(): boolean {
    return this._loop;
  }

  public get finished(): boolean {
    return this._finished;
  }

  public get currentMovement(): ArmatureMovementData | null {
    return this.armature.movements.get(this._movementName) || null;
  }

  /**
   * Registers or clears a dynamic display texture override (keyed by bone name or display name).
   * Enables M5.2 Magia cut-in card image & boss nameplate skinning with zero engine changes.
   */
  public setSkinOverride(boneOrDisplayName: string, replacementDisplayName: string | null): void {
    if (!boneOrDisplayName) return;
    if (replacementDisplayName === null) {
      this._skinOverrides.delete(boneOrDisplayName);
    } else {
      this._skinOverrides.set(boneOrDisplayName, replacementDisplayName);
    }
  }

  public clearSkinOverrides(): void {
    this._skinOverrides.clear();
  }

  public play(preferredMovement: string, opts?: ArmaturePlayOptions): string {
    const resolved = resolveArmatureMovement(this.armature, preferredMovement, opts?.fallbackChain);
    const mov = this.armature.movements.get(resolved) || null;
    const sameMov = resolved === this._movementName;
    const shouldReset = opts?.reset !== false || !sameMov;

    this._movementName = resolved;
    this._loop = opts?.loop !== undefined ? opts.loop : mov ? mov.loop : true;
    if (shouldReset) {
      this._elapsedFrames = 0;
      this._currentFrame = 0;
      this._finished = false;
      this._completeEmitted = false;
      this._lastCycle = 0;
      this._firedEvents.clear();
    }
    return resolved;
  }

  /**
   * Advances timeline by `dtSec` seconds (at 60 FPS * `mov.sc` * `speedMultiplier`).
   * Emits each frame event once per cycle in frame order and invokes `onComplete` once for non-loop clips.
   */
  public advance(dtSec: number, hooks?: ArmatureAdvanceHooks): string[] {
    const mov = this.currentMovement;
    if (!mov) return [];
    const emitted: string[] = [];

    if (!this.paused && dtSec > 0) {
      const deltaFrames = dtSec * 60 * mov.speedScale * this.speedMultiplier;
      this._elapsedFrames += deltaFrames;
    }

    const duration = Math.max(1, mov.durationFrames);
    const maxFrame = Math.max(0, duration - 1);

    if (this._loop) {
      const cycle = duration > 1 ? Math.floor(this._elapsedFrames / duration) : 0;
      if (cycle !== this._lastCycle) {
        // Before clearing for new cycle, flush any tail events missed in the previous cycle
        for (const ev of mov.events) {
          const prevKey = `${this._lastCycle}:${ev.fi}:${ev.bone}:${ev.evt}`;
          if (!this._firedEvents.has(prevKey)) {
            this._firedEvents.add(prevKey);
            emitted.push(ev.evt);
            hooks?.onFrameEvent?.(ev.evt, ev.bone, ev.fi);
          }
        }
        this._firedEvents.clear();
        this._lastCycle = cycle;
      }
      this._currentFrame = duration > 1 ? this._elapsedFrames % duration : 0;
      for (const ev of mov.events) {
        if (ev.fi <= this._currentFrame) {
          const key = `${cycle}:${ev.fi}:${ev.bone}:${ev.evt}`;
          if (!this._firedEvents.has(key)) {
            this._firedEvents.add(key);
            emitted.push(ev.evt);
            hooks?.onFrameEvent?.(ev.evt, ev.bone, ev.fi);
          }
        }
      }
    } else {
      this._currentFrame = Math.min(maxFrame, this._elapsedFrames);
      for (const ev of mov.events) {
        if (ev.fi <= this._currentFrame) {
          const key = `0:${ev.fi}:${ev.bone}:${ev.evt}`;
          if (!this._firedEvents.has(key)) {
            this._firedEvents.add(key);
            emitted.push(ev.evt);
            hooks?.onFrameEvent?.(ev.evt, ev.bone, ev.fi);
          }
        }
      }
      if (this._elapsedFrames >= maxFrame) {
        this._finished = true;
        if (!this._completeEmitted) {
          this._completeEmitted = true;
          hooks?.onComplete?.(this._movementName);
        }
      }
    }

    return emitted;
  }

  /**
   * Evaluates all bone transforms, colors, visibility (`dI === -1000`), skin overrides,
   * sorted draw list, and world-space anchors at the current frame.
   */
  public evaluatePose(): EvaluatedArmaturePose {
    const mov = this.currentMovement;
    const duration = mov ? Math.max(1, mov.durationFrames) : 1;
    const maxFrame = Math.max(0, duration - 1);
    const rootMat = makeAffineMatrix(
      this.x,
      this.y,
      this.mirrorX ? -this.scale : this.scale,
      this.scale,
      0,
      0
    );

    interface LocalBoneEval {
      bone: ArmatureBoneData;
      order: number;
      mat: AffineMatrix2D;
      z: number;
      dI: number;
      alpha: number;
      r: number;
      g: number;
      b: number;
      additive: boolean;
    }

    const localStates = new Map<string, LocalBoneEval>();
    for (let idx = 0; idx < this.armature.bones.length; idx++) {
      const bone = this.armature.bones[idx];
      const track = mov ? mov.tracks.get(bone.name) : undefined;
      if (this.onlyTrackedBones && !track) {
        continue;
      }

      const boneScale = track ? track.scale : 1;
      const boneFrame =
        boneScale === 1
          ? this._currentFrame
          : this._loop
            ? duration > 1
              ? (this._elapsedFrames * boneScale) % duration
              : 0
            : Math.min(maxFrame, this._elapsedFrames * boneScale);

      let fx = 0;
      let fy = 0;
      let fcX = 1;
      let fcY = 1;
      let fkX = 0;
      let fkY = 0;
      let fz = 0;
      let dI = bone.dI;
      let r = 255;
      let g = 255;
      let b = 255;
      let alpha = 1;
      let additive = false;

      if (track && track.frames.length > 0) {
        const frames = track.frames;
        let f0 = frames[0];
        let f1 = frames[0];
        for (let i = 0; i < frames.length; i++) {
          if (frames[i].fi <= boneFrame) {
            f0 = frames[i];
            f1 = frames[Math.min(i + 1, frames.length - 1)];
          } else {
            break;
          }
        }
        const span = f1.fi - f0.fi;
        const rawT =
          f0.tweenFrame && span > 0 ? clamp((boneFrame - f0.fi) / span, 0, 1) : 0;
        const t = rawT > 0 && rawT < 1 && f0.twE ? evalCocosTween(rawT, f0.twE) : rawT;

        fx = lerp(f0.x, f1.x, t);
        fy = lerp(f0.y, f1.y, t);
        fcX = lerp(f0.cX, f1.cX, t);
        fcY = lerp(f0.cY, f1.cY, t);
        fkX = lerp(f0.kX, f1.kX, t);
        fkY = lerp(f0.kY, f1.kY, t);
        fz = f0.z;
        if (f0.dI !== undefined) {
          dI = f0.dI;
        }
        const c0 = f0.color || { r: 255, g: 255, b: 255, a: 255 };
        const c1 = f1.color || { r: 255, g: 255, b: 255, a: 255 };
        r = Math.round(lerp(c0.r, c1.r, t));
        g = Math.round(lerp(c0.g, c1.g, t));
        b = Math.round(lerp(c0.b, c1.b, t));
        alpha = lerp(c0.a, c1.a, t) / 255;
        additive = f0.bdDst === 1;
      }

      if (this.tintColor) {
        r = Math.round((r * this.tintColor.r) / 255);
        g = Math.round((g * this.tintColor.g) / 255);
        b = Math.round((b * this.tintColor.b) / 255);
      }
      alpha = clamp(alpha * this.opacity, 0, 1);

      const mat = makeAffineMatrix(
        bone.x + fx,
        bone.y + fy,
        bone.cX * fcX,
        bone.cY * fcY,
        bone.kX + fkX,
        bone.kY + fkY
      );
      localStates.set(bone.name, {
        bone,
        order: idx,
        mat,
        z: bone.z + fz,
        dI,
        alpha,
        r,
        g,
        b,
        additive,
      });
    }

    const worldMats = new Map<string, AffineMatrix2D>();
    const boneZMap = new Map<string, number>();

    const getWorld = (name: string, depth: number): AffineMatrix2D => {
      const hit = worldMats.get(name);
      if (hit) return hit;
      const st = localStates.get(name);
      // An unkeyed ancestor still contributes its bind transform. Resolve
      // only the ancestors of tracked bones so unrelated displays and
      // anchors from other movements remain absent.
      const bone = st?.bone ?? this.armature.boneByName.get(name);
      if (!bone) return rootMat;
      const parentName = bone.parent;
      const parentMat =
        parentName && parentName !== name && depth < 64
          ? getWorld(parentName, depth + 1)
          : rootMat;
      const local = st?.mat ?? makeAffineMatrix(bone.x, bone.y, bone.cX, bone.cY, bone.kX, bone.kY);
      const mat = mulAffineMatrix(parentMat, local);
      worldMats.set(name, mat);
      boneZMap.set(name, st?.z ?? bone.z);
      return mat;
    };

    const particleSlots: EvaluatedParticleSlot[] = [];
    const drawList: Array<EvaluatedDrawItem & { _order: number }> = [];
    let minSpriteZ = Infinity;
    let maxSpriteZ = -Infinity;

    for (const st of localStates.values()) {
      const world = getWorld(st.bone.name, 0);
      // `dI === -1000` (or any negative dI) hides the bone display
      if (st.dI < 0 || st.alpha <= 0.002) continue;
      const disp = st.bone.displayData[st.dI];
      if (disp?.displayType === 2 && disp.plist) {
        particleSlots.push({ boneName: st.bone.name, plist: disp.plist, world, z: st.z, alpha: st.alpha });
        continue;
      }
      if (!disp || disp.displayType !== 0 || !disp.name) continue;

      const byBone = this._skinOverrides.get(st.bone.name);
      const byDisp = this._skinOverrides.get(disp.name);
      const resolvedName = byBone ?? byDisp ?? disp.name;
      const isOverridden = resolvedName !== disp.name;

      let drawWorld = world;
      if (disp.skin) {
        const skinMat = makeAffineMatrix(
          disp.skin.x,
          disp.skin.y,
          disp.skin.cX,
          disp.skin.cY,
          disp.skin.kX,
          disp.skin.kY
        );
        drawWorld = mulAffineMatrix(world, skinMat);
      }

      const sprite =
        this.armature.frames.get(resolvedName) ||
        this.armature.frames.get(`${normalizeDisplayNameKey(resolvedName)}.png`) ||
        null;
      const texMeta =
        this.armature.textures.get(resolvedName) ||
        this.armature.textures.get(normalizeDisplayNameKey(resolvedName)) ||
        null;

      if (st.z < minSpriteZ) minSpriteZ = st.z;
      if (st.z > maxSpriteZ) maxSpriteZ = st.z;

      drawList.push({
        boneName: st.bone.name,
        z: st.z,
        displayName: disp.name,
        resolvedName,
        isOverridden,
        world: drawWorld,
        alpha: st.alpha,
        color: { r: st.r, g: st.g, b: st.b },
        additive: st.additive,
        pivotX: texMeta ? texMeta.pX : 0.5,
        pivotY: texMeta ? texMeta.pY : 0.5,
        sprite,
        _order: st.order,
      });
    }

    drawList.sort((a, b) => (a.z !== b.z ? a.z - b.z : a._order - b._order));
    this._cachedWorldMats = worldMats;
    this._cachedBoneZ = boneZMap;

    const queryAnchor = (boneName: string, fallbackLocalY: number, fallbackZ: number): BoneWorldPoint => {
      const m = worldMats.get(boneName);
      if (m) {
        return { x: m.tx, y: m.ty, found: true, z: boneZMap.get(boneName) ?? fallbackZ };
      }
      return {
        x: this.x,
        y: this.y + fallbackLocalY * this.scale,
        found: false,
        z: fallbackZ,
      };
    };

    const safeRearZ = Number.isFinite(minSpriteZ) ? minSpriteZ - 1 : -1;
    const safeFrontZ = Number.isFinite(maxSpriteZ) ? maxSpriteZ + 1 : 1000;

    const anchors: ArmatureAnchors = {
      point_mid: queryAnchor('point_mid', 100, 0),
      point_top: queryAnchor('point_top', 252, 0),
      point_bar: queryAnchor('point_bar', -12, 0),
      vfx_rear: queryAnchor('vfx_rear', 80, safeRearZ),
      vfx_front: queryAnchor('vfx_front', 80, safeFrontZ),
    };

    return {
      movementName: this._movementName,
      currentFrame: this._currentFrame,
      drawList,
      particleSlots,
      boneWorldMats: worldMats,
      anchors,
      vfxRearZ: anchors.vfx_rear.found ? anchors.vfx_rear.z : safeRearZ,
      vfxFrontZ: anchors.vfx_front.found ? anchors.vfx_front.z : safeFrontZ,
    };
  }

  /**
   * Queries world-space coordinates of any named bone (evaluating pose if not yet cached).
   */
  public getBoneWorldPosition(boneName: string): BoneWorldPoint {
    if (this._cachedWorldMats.size === 0) {
      this.evaluatePose();
    }
    const m = this._cachedWorldMats.get(boneName);
    if (m) {
      return {
        x: m.tx,
        y: m.ty,
        found: true,
        z: this._cachedBoneZ.get(boneName) ?? 0,
      };
    }
    return { x: this.x, y: this.y, found: false, z: 0 };
  }
}

export { IDENTITY_MATRIX };
