/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * Zero-DOM pure TypeScript 59-command Frame Event DSL parser & dispatcher (`FrameEventInterpreter`).
 * Matches `M4_BATTLE_PRESENTATION_SPEC.md §4` (`CommonFrameEvent` 18 + `QbFrameEvent` 41).
 *
 * Handles real `.ExportJson` compound event strings:
 * - Comma-separated clauses, underscore-separated parameters:
 *   e.g. `shake_F40_15,playUnit_arm50_h0_efhU,attackH_0,se_6001`
 *        `whiteOut_L55_F30_bot100`
 *        `zoomUnit_F60_250_front,jingle_100101_doppel`
 *        `vfx_attacks`, `vfx_f01a_stop`, `vfx_f01a_finish2`, `attack_efOnDaOff`
 */

export const COMMON_FRAME_EVENT_COMMANDS = [
  'bgm',
  'se',
  'jingle',
  'surround',
  'voice',
  'shake',
  'shakeIn',
  'shakeOut',
  'whiteIn',
  'whiteOut',
  'blackIn',
  'blackOut',
  'colorIn',
  'colorOut',
  'playAnime',
  'vfx',
  'playSelf',
  'playSelfSub',
] as const;

export const BATTLE_FRAME_EVENT_COMMANDS = [
  'slow',
  'slowCancel',
  'zoomSelf',
  'zoomSelfCancel',
  'pan',
  'tilt',
  'end',
  'cutIn',
  'commonAnime',
  'bossNameAnime',
  'moveTarget',
  'jumpHome',
  'vanish',
  'attack',
  'attackH',
  'attackV',
  'attackS',
  'attackB',
  'attackW',
  'attackR',
  'attackF',
  'attackN',
  'nameAnime',
  'playUnit',
  'playField',
  'repeat',
  'bound',
  'zoomTarget',
  'zoomUnit',
  'zoomUnitCancel',
  'silhouette',
  'freeze',
  'resetMotion',
  'clipAnime',
  'clipSprite',
  'clipAnimeSelf',
  'clipSpriteSelf',
  'playMovie',
  'changeBg',
  'hidePlayer',
  'showPlayer',
] as const;

export const ALL_FRAME_EVENT_COMMANDS = [
  ...COMMON_FRAME_EVENT_COMMANDS,
  ...BATTLE_FRAME_EVENT_COMMANDS,
] as const;

export type KnownFrameEventCommand = (typeof ALL_FRAME_EVENT_COMMANDS)[number];

const PLAY_UNIT_Z_ANCHORS: Readonly<Record<string, number>> = {
  cam: 9000,
  cir: 10000,
  arm: 30000,
};

const PLAY_FIELD_Z_ANCHORS: Readonly<Record<string, number>> = {
  cam: 10000,
  ava: 19999000,
  act: 20000000,
  nam: 30000000,
  top: 40000000,
};

export interface ParsedFrameEventCommand {
  readonly raw: string;
  readonly cmd: string;
  readonly args: readonly string[];
  // Structured fields populated according to command family:
  readonly name?: string;
  readonly seId?: number;
  readonly voiceId?: number;
  readonly voiceCharId?: number;
  readonly cutInType?: string;
  readonly frames?: number;
  readonly durationSec?: number;
  readonly amplitude?: number;
  readonly color?: { readonly r: number; readonly g: number; readonly b: number };
  readonly fadeDirection?: 'in' | 'out';
  readonly fadeLayer?: number;
  readonly fadeOpacity?: number;
  readonly fadePlacement?: 'top' | 'bot' | null;
  readonly percent?: number;
  readonly scalePct?: number;
  readonly easeOff?: boolean;
  readonly targetExpr?: string;
  readonly direction?: number;
  readonly multiplier?: number;
  readonly jump?: boolean;
  readonly off?: boolean;
  readonly bgSlot?: number;
  // Attack commands:
  readonly attackMode?: 'all' | 'H' | 'V' | 'S' | 'B' | 'W' | 'R' | 'F' | 'N';
  readonly index?: number;
  readonly hitRatePct?: number;
  readonly efOn?: boolean;
  readonly daOn?: boolean;
  // VFX commands:
  readonly vfxAction?: 'play' | 'stop' | 'finish';
  readonly vfxKeyframe?: string;
  readonly vfxTriggerId?: number | null;
  // playUnit / playField commands:
  readonly zAnchor?: string;
  readonly zOffset?: number;
  readonly zOrder?: number;
  readonly spatialMode?: string;
  readonly spatialIndex?: number;
  readonly clip?: string;
  readonly flags?: string;
}

export interface FrameEventContext {
  readonly actorUniqueId?: number;
  readonly boneName?: string;
  readonly frameIndex?: number;
  readonly [key: string]: unknown;
}

export interface FrameEventHandlers {
  onBgm?: (cmd: ParsedFrameEventCommand, ctx: FrameEventContext) => void;
  onSe?: (cmd: ParsedFrameEventCommand, ctx: FrameEventContext) => void;
  onVoice?: (cmd: ParsedFrameEventCommand, ctx: FrameEventContext) => void;
  onJingle?: (cmd: ParsedFrameEventCommand, ctx: FrameEventContext) => void;
  onSurround?: (cmd: ParsedFrameEventCommand, ctx: FrameEventContext) => void;
  onShake?: (cmd: ParsedFrameEventCommand, ctx: FrameEventContext) => void;
  onFade?: (cmd: ParsedFrameEventCommand, ctx: FrameEventContext) => void;
  onSlow?: (cmd: ParsedFrameEventCommand, ctx: FrameEventContext) => void;
  onSlowCancel?: (cmd: ParsedFrameEventCommand, ctx: FrameEventContext) => void;
  onZoom?: (cmd: ParsedFrameEventCommand, ctx: FrameEventContext) => void;
  onCameraShift?: (cmd: ParsedFrameEventCommand, ctx: FrameEventContext) => void;
  onMoveTarget?: (cmd: ParsedFrameEventCommand, ctx: FrameEventContext) => void;
  onJumpHome?: (cmd: ParsedFrameEventCommand, ctx: FrameEventContext) => void;
  onVanish?: (cmd: ParsedFrameEventCommand, ctx: FrameEventContext) => void;
  onSilhouette?: (cmd: ParsedFrameEventCommand, ctx: FrameEventContext) => void;
  onFreeze?: (cmd: ParsedFrameEventCommand, ctx: FrameEventContext) => void;
  onChangeBg?: (cmd: ParsedFrameEventCommand, ctx: FrameEventContext) => void;
  onAttack?: (cmd: ParsedFrameEventCommand, ctx: FrameEventContext) => void;
  onVfx?: (cmd: ParsedFrameEventCommand, ctx: FrameEventContext) => void;
  onPlayUnit?: (cmd: ParsedFrameEventCommand, ctx: FrameEventContext) => void;
  onPlayField?: (cmd: ParsedFrameEventCommand, ctx: FrameEventContext) => void;
  onCutIn?: (cmd: ParsedFrameEventCommand, ctx: FrameEventContext) => void;
  onNameAnime?: (cmd: ParsedFrameEventCommand, ctx: FrameEventContext) => void;
  onBossNameAnime?: (cmd: ParsedFrameEventCommand, ctx: FrameEventContext) => void;
  onPlayMovie?: (cmd: ParsedFrameEventCommand, ctx: FrameEventContext) => void;
  onStopMovie?: (cmd: ParsedFrameEventCommand, ctx: FrameEventContext) => void;
  onCommonAnime?: (cmd: ParsedFrameEventCommand, ctx: FrameEventContext) => void;
  onEnd?: (cmd: ParsedFrameEventCommand, ctx: FrameEventContext) => void;
  onControl?: (cmd: ParsedFrameEventCommand, ctx: FrameEventContext) => void;
  onUnhandled?: (cmd: ParsedFrameEventCommand, ctx: FrameEventContext) => void;
}

function parseFrameToken(token: string | undefined, fallback: number): number {
  if (!token) return fallback;
  const cleaned = token.startsWith('F') || token.startsWith('f') ? token.slice(1) : token;
  const n = Number.parseInt(cleaned, 10);
  return Number.isFinite(n) ? n : fallback;
}

function parseIntSafe(token: string | undefined, fallback: number): number {
  if (!token) return fallback;
  const n = Number.parseInt(token, 10);
  return Number.isFinite(n) ? n : fallback;
}

function parseZSpec(
  token: string | undefined,
  anchorTable: Readonly<Record<string, number>>,
  fallbackBase: number
): { anchor: string; offset: number; zOrder: number } {
  if (!token) return { anchor: '', offset: 0, zOrder: fallbackBase };
  const prefix = token.slice(0, 3).toLowerCase();
  const base = anchorTable[prefix];
  if (base !== undefined) {
    const offset = parseIntSafe(token.slice(3), 0);
    return { anchor: prefix, offset, zOrder: base + offset };
  }
  const num = parseIntSafe(token, 0);
  return { anchor: '', offset: num, zOrder: fallbackBase + num };
}

function parseSpatialModeToken(token: string | undefined): { mode: string; index: number } {
  if (!token) return { mode: 'a', index: 0 };
  const lower = token.toLowerCase();
  if (lower.startsWith('hb') || lower.startsWith('vb')) {
    return { mode: lower.slice(0, 2), index: parseIntSafe(lower.slice(2), 0) };
  }
  const m = /^([a-z]+)(-?\d+)?$/i.exec(lower);
  if (m) {
    return { mode: m[1], index: m[2] !== undefined ? parseIntSafe(m[2], 0) : 0 };
  }
  return { mode: lower, index: 0 };
}

function parseAttackModifierFlags(tokens: readonly string[]): {
  hitRatePct: number;
  efOn: boolean;
  daOn: boolean;
} {
  let hitRatePct = 100;
  let efOn = true;
  let daOn = true;
  for (const tok of tokens) {
    if (!tok) continue;
    const lower = tok.toLowerCase();
    if (/^\d+$/.test(tok)) {
      hitRatePct = Math.max(1, parseIntSafe(tok, 100));
    } else {
      if (lower.includes('efoff')) efOn = false;
      else if (lower.includes('efon')) efOn = true;
      if (lower.includes('daoff')) daOn = false;
      else if (lower.includes('daon')) daOn = true;
    }
  }
  return { hitRatePct, efOn, daOn };
}

function parseFadeCommand(
  raw: string,
  cmd: string,
  args: readonly string[],
  color: { r: number; g: number; b: number },
  direction: 'in' | 'out',
  isCustomColor: boolean
): ParsedFrameEventCommand {
  let frames = 15;
  let fadeLayer: number | undefined;
  let fadeOpacity = 100;
  let fadePlacement: 'top' | 'bot' | null = null;
  let r = color.r;
  let g = color.g;
  let b = color.b;

  const numericArgs: number[] = [];
  for (const tok of args) {
    if (!tok) continue;
    if (/^F\d+$/i.test(tok)) {
      frames = parseIntSafe(tok.slice(1), frames);
    } else if (/^L\d+$/i.test(tok)) {
      fadeLayer = parseIntSafe(tok.slice(1), 0);
    } else if (/^(top|bot)\d*$/i.test(tok)) {
      fadePlacement = tok.toLowerCase().startsWith('top') ? 'top' : 'bot';
      const op = parseIntSafe(tok.slice(3), 100);
      if (Number.isFinite(op)) fadeOpacity = op;
    } else if (/^\d+$/.test(tok)) {
      numericArgs.push(parseIntSafe(tok, 0));
    }
  }

  if (isCustomColor) {
    // colorIn / colorOut: <frames>,<r>,<g>,<b> (or F<frames>_<r>_<g>_<b>)
    if (numericArgs.length >= 4 && !args.some((a) => /^F\d+$/i.test(a))) {
      frames = numericArgs[0];
      r = numericArgs[1];
      g = numericArgs[2];
      b = numericArgs[3];
    } else if (numericArgs.length >= 3) {
      r = numericArgs[0];
      g = numericArgs[1];
      b = numericArgs[2];
    }
  } else if (numericArgs.length >= 1 && !args.some((a) => /^F\d+$/i.test(a))) {
    frames = numericArgs[0];
  }

  return {
    raw,
    cmd,
    args,
    frames,
    durationSec: frames / 60,
    color: { r, g, b },
    fadeDirection: direction,
    fadeLayer,
    fadeOpacity,
    fadePlacement,
  };
}

function parseSingleClause(clause: string): ParsedFrameEventCommand | null {
  const raw = clause.trim();
  if (!raw) return null;
  const parts = raw.split('_');
  const cmd = parts[0];
  const args = parts.slice(1);

  switch (cmd) {
    case 'bgm':
    case 'jingle':
    case 'surround':
      return { raw, cmd, args, name: args.join('_') };

    case 'se':
      return { raw, cmd, args, seId: parseIntSafe(args[0], 0), name: args.join('_') };

    case 'voice': {
      const voiceId = parseIntSafe(args[0], 0);
      const charOverride =
        args.length >= 2 && /^\d+$/.test(args[1]) ? parseIntSafe(args[1], 0) : undefined;
      return {
        raw,
        cmd,
        args,
        voiceId,
        voiceCharId: charOverride,
        name: args.join('_'),
      };
    }

    case 'shake':
    case 'shakeIn':
    case 'shakeOut': {
      const frames = parseFrameToken(args[0], 10);
      const amplitude = parseIntSafe(args[1], 18);
      return { raw, cmd, args, frames, durationSec: frames / 60, amplitude };
    }

    case 'whiteIn':
      return parseFadeCommand(raw, cmd, args, { r: 255, g: 255, b: 255 }, 'in', false);
    case 'whiteOut':
      return parseFadeCommand(raw, cmd, args, { r: 255, g: 255, b: 255 }, 'out', false);
    case 'blackIn':
      return parseFadeCommand(raw, cmd, args, { r: 0, g: 0, b: 0 }, 'in', false);
    case 'blackOut':
      return parseFadeCommand(raw, cmd, args, { r: 0, g: 0, b: 0 }, 'out', false);
    case 'colorIn':
      return parseFadeCommand(raw, cmd, args, { r: 255, g: 255, b: 255 }, 'in', true);
    case 'colorOut':
      return parseFadeCommand(raw, cmd, args, { r: 255, g: 255, b: 255 }, 'out', true);

    case 'vfx': {
      if (args.length === 0) {
        return { raw, cmd, args, vfxKeyframe: '', vfxAction: 'play', vfxTriggerId: null };
      }
      const last = args[args.length - 1];
      if (args.length >= 2 && last === 'stop') {
        return {
          raw,
          cmd,
          args,
          vfxKeyframe: args.slice(0, -1).join('_'),
          vfxAction: 'stop',
          vfxTriggerId: null,
        };
      }
      if (args.length >= 2 && /^finish\d*$/i.test(last)) {
        const trig = last.length > 6 ? parseIntSafe(last.slice(6), 1) : 1;
        return {
          raw,
          cmd,
          args,
          vfxKeyframe: args.slice(0, -1).join('_'),
          vfxAction: 'finish',
          vfxTriggerId: trig,
        };
      }
      return {
        raw,
        cmd,
        args,
        vfxKeyframe: args.join('_'),
        vfxAction: 'play',
        vfxTriggerId: null,
      };
    }

    case 'slow': {
      const frames = parseFrameToken(args[0], 20);
      const percent = Math.max(1, parseIntSafe(args[1], 50));
      return { raw, cmd, args, frames, durationSec: frames / 60, percent };
    }
    case 'slowCancel':
      return { raw, cmd, args };

    case 'zoomSelf':
    case 'zoomTarget':
    case 'zoomUnit': {
      const frames = parseFrameToken(args[0], 20);
      const scalePct = parseIntSafe(args[1], 150);
      const easeOff = args.some((a) => a === 'eaOff');
      const targetExpr = args
        .slice(2)
        .filter((a) => a !== 'eaOff')
        .join('_');
      return {
        raw,
        cmd,
        args,
        frames,
        durationSec: frames / 60,
        scalePct,
        easeOff,
        targetExpr,
      };
    }

    case 'zoomSelfCancel':
    case 'zoomUnitCancel': {
      const frames = parseFrameToken(args[0], 20);
      const easeOff = args.some((a) => a === 'eaOff');
      return { raw, cmd, args, frames, durationSec: frames / 60, easeOff };
    }

    case 'pan':
    case 'tilt': {
      const frames = parseFrameToken(args[0], 20);
      const direction = parseIntSafe(args[1], 0);
      const multiplier = parseIntSafe(args[2], 1);
      return {
        raw,
        cmd,
        args,
        frames,
        durationSec: frames / 60,
        direction,
        multiplier,
      };
    }

    case 'moveTarget':
      return { raw, cmd, args, jump: parseIntSafe(args[0], 0) !== 0 };

    case 'jumpHome':
    case 'vanish':
    case 'end':
    case 'repeat':
    case 'bound':
    case 'resetMotion':
    case 'hidePlayer':
    case 'showPlayer':
    case 'bossNameAnime':
    case 'nameAnime':
      return { raw, cmd, args, name: args.join('_') };

    case 'silhouette': {
      const targetExpr = args[0] || 'a';
      const off = args.some((a) => a === 'off');
      const fTok = args.find((a, idx) => idx >= 1 && (/^F\d+$/i.test(a) || /^\d+$/.test(a)));
      const frames = parseFrameToken(fTok, 10);
      return { raw, cmd, args, targetExpr, off, frames, durationSec: frames / 60 };
    }

    case 'freeze': {
      const targetExpr = args[0] || 'a';
      const off = args.some((a) => a === 'off');
      return { raw, cmd, args, targetExpr, off };
    }

    case 'changeBg':
      return { raw, cmd, args, bgSlot: parseIntSafe(args[0], 0) };

    case 'attack': {
      const mod = parseAttackModifierFlags(args);
      return {
        raw,
        cmd,
        args,
        attackMode: 'all',
        hitRatePct: mod.hitRatePct,
        efOn: mod.efOn,
        daOn: mod.daOn,
      };
    }

    case 'attackH':
    case 'attackV':
    case 'attackS':
    case 'attackB':
    case 'attackW':
    case 'attackR':
    case 'attackF':
    case 'attackN': {
      const mode = cmd.slice(6) as 'H' | 'V' | 'S' | 'B' | 'W' | 'R' | 'F' | 'N';
      const index = parseIntSafe(args[0], 0);
      const mod = parseAttackModifierFlags(args.slice(1));
      return {
        raw,
        cmd,
        args,
        attackMode: mode,
        index,
        hitRatePct: mod.hitRatePct,
        efOn: mod.efOn,
        daOn: mod.daOn,
      };
    }

    case 'playUnit': {
      const zSpec = parseZSpec(args[0], PLAY_UNIT_Z_ANCHORS, 30000);
      const spatial = parseSpatialModeToken(args[1]);
      const clip = args[2] || '';
      const flags = args.slice(3).join('_');
      return {
        raw,
        cmd,
        args,
        zAnchor: zSpec.anchor,
        zOffset: zSpec.offset,
        zOrder: zSpec.zOrder,
        spatialMode: spatial.mode,
        spatialIndex: spatial.index,
        clip,
        flags,
      };
    }

    case 'playField': {
      const zSpec = parseZSpec(args[0], PLAY_FIELD_Z_ANCHORS, 20000000);
      const spatial = parseSpatialModeToken(args[1]);
      const clip = args[2] || '';
      const flags = args.slice(3).join('_');
      return {
        raw,
        cmd,
        args,
        zAnchor: zSpec.anchor,
        zOffset: zSpec.offset,
        zOrder: zSpec.zOrder,
        spatialMode: spatial.mode,
        spatialIndex: spatial.index,
        clip,
        flags,
      };
    }

    case 'cutIn': {
      const cutInType = args.join('_') || 'default';
      return { raw, cmd, args, name: cutInType, cutInType };
    }

    case 'playMovie': {
      const movieIndex = args.length >= 1 && /^\d+$/.test(args[0]) ? parseIntSafe(args[0], 0) : undefined;
      return { raw, cmd, args, name: args.join('_'), index: movieIndex };
    }

    case 'stopMovie':
      return { raw, cmd, args, name: args.join('_') };

    case 'playSelf':
    case 'playSelfSub':
      return { raw, cmd, args, name: args.join('_') };

    case 'commonAnime':
      return { raw, cmd, args, clip: args[0] || '', zOrder: parseIntSafe(args[1], 0) };

    case 'playAnime':
      return { raw, cmd, args, clip: args[0] || '' };

    case 'clipAnime':
    case 'clipSprite':
    case 'clipAnimeSelf':
    case 'clipSpriteSelf':
      return {
        raw,
        cmd,
        args,
        targetExpr: args[0] || '',
        clip: args[2] || '',
        flags: args[1] || '',
      };

    default:
      return { raw, cmd, args };
  }
}

/**
 * Splits a raw CocoStudio frame event string (comma-separated compound clauses)
 * into structured `ParsedFrameEventCommand[]`.
 */
export function parseFrameEventString(rawEvt: string): ParsedFrameEventCommand[] {
  if (!rawEvt || typeof rawEvt !== 'string') return [];
  const clauses = rawEvt.split(',');
  const out: ParsedFrameEventCommand[] = [];
  for (const clause of clauses) {
    const parsed = parseSingleClause(clause);
    if (parsed) out.push(parsed);
  }
  return out;
}

export class FrameEventInterpreter {
  private readonly handlers: FrameEventHandlers;
  public processedCount = 0;

  constructor(handlers: FrameEventHandlers = {}) {
    this.handlers = handlers;
  }

  public dispatch(rawEvt: string, ctx: FrameEventContext = {}): ParsedFrameEventCommand[] {
    const commands = parseFrameEventString(rawEvt);
    for (const c of commands) {
      this.processedCount += 1;
      this.dispatchCommand(c, ctx);
    }
    return commands;
  }

  public dispatchCommand(c: ParsedFrameEventCommand, ctx: FrameEventContext = {}): void {
    const h = this.handlers;
    switch (c.cmd) {
      case 'bgm':
        h.onBgm?.(c, ctx);
        return;
      case 'se':
        h.onSe?.(c, ctx);
        return;
      case 'voice':
        h.onVoice?.(c, ctx);
        return;
      case 'jingle':
        h.onJingle?.(c, ctx);
        return;
      case 'surround':
        h.onSurround?.(c, ctx);
        return;
      case 'shake':
      case 'shakeIn':
      case 'shakeOut':
        h.onShake?.(c, ctx);
        return;
      case 'whiteIn':
      case 'whiteOut':
      case 'blackIn':
      case 'blackOut':
      case 'colorIn':
      case 'colorOut':
        h.onFade?.(c, ctx);
        return;
      case 'slow':
        h.onSlow?.(c, ctx);
        return;
      case 'slowCancel':
        h.onSlowCancel?.(c, ctx);
        return;
      case 'zoomSelf':
      case 'zoomSelfCancel':
      case 'zoomTarget':
      case 'zoomUnit':
      case 'zoomUnitCancel':
        h.onZoom?.(c, ctx);
        return;
      case 'pan':
      case 'tilt':
        h.onCameraShift?.(c, ctx);
        return;
      case 'moveTarget':
        h.onMoveTarget?.(c, ctx);
        return;
      case 'jumpHome':
        h.onJumpHome?.(c, ctx);
        return;
      case 'vanish':
        h.onVanish?.(c, ctx);
        return;
      case 'silhouette':
        h.onSilhouette?.(c, ctx);
        return;
      case 'freeze':
        h.onFreeze?.(c, ctx);
        return;
      case 'changeBg':
        h.onChangeBg?.(c, ctx);
        return;
      case 'attack':
      case 'attackH':
      case 'attackV':
      case 'attackS':
      case 'attackB':
      case 'attackW':
      case 'attackR':
      case 'attackF':
      case 'attackN':
        h.onAttack?.(c, ctx);
        return;
      case 'vfx':
        h.onVfx?.(c, ctx);
        return;
      case 'playUnit':
        h.onPlayUnit?.(c, ctx);
        return;
      case 'playField':
        h.onPlayField?.(c, ctx);
        return;
      case 'cutIn':
        h.onCutIn?.(c, ctx);
        return;
      case 'nameAnime':
        h.onNameAnime?.(c, ctx);
        return;
      case 'bossNameAnime':
        h.onBossNameAnime?.(c, ctx);
        return;
      case 'playMovie':
        h.onPlayMovie?.(c, ctx);
        return;
      case 'stopMovie':
        h.onStopMovie?.(c, ctx);
        return;
      case 'commonAnime':
        h.onCommonAnime?.(c, ctx);
        return;
      case 'end':
        h.onEnd?.(c, ctx);
        return;
      case 'repeat':
      case 'bound':
      case 'resetMotion':
      case 'hidePlayer':
      case 'showPlayer':
      case 'playAnime':
      case 'playSelf':
      case 'playSelfSub':
      case 'clipAnime':
      case 'clipSprite':
      case 'clipAnimeSelf':
      case 'clipSpriteSelf':
        h.onControl?.(c, ctx);
        return;
      default:
        h.onUnhandled?.(c, ctx);
    }
  }
}
