/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * Cocos2d-x 15 easing functions (`StoryUnitBase::applyEasing @ 0xcfd0d8`) and
 * deterministic Action DSL parser/evaluator (`sequence`, `spawn`, `moveTo`,
 * `moveBy`, `scaleTo`, `fadeTo`, `splineTo`).
 */
import { EASING_TYPE_SET, isUnsetCoord, UNSET_COORD, type EasingType } from './constants';
import type { ActionNode, ActionPoint, ActionTargetState } from './types';

function clamp01(t: number): number {
  if (!Number.isFinite(t) || t <= 0) return 0;
  if (t >= 1) return 1;
  return t;
}

function bounceOut(t: number): number {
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

function bounceIn(t: number): number {
  return 1 - bounceOut(1 - t);
}

/**
 * Evaluates all 15 Cocos2d-x easing curves.
 * Only `EaseIn`, `EaseOut`, and `EaseInOut` consume `easingParam` (as power rate; default 2.0).
 * All other 12 easings ignore `easingParam` per `StoryUnitBase::applyEasing`.
 */
export function applyEasing(
  easing: EasingType | string | undefined,
  rawT: number,
  easingParam?: number
): number {
  const t = clamp01(rawT);
  if (!easing) return t;

  const rate =
    typeof easingParam === 'number' && Number.isFinite(easingParam) && easingParam > 0
      ? easingParam
      : 2.0;

  switch (easing) {
    case 'EaseIn':
      return Math.pow(t, rate);
    case 'EaseOut':
      return Math.pow(t, 1 / rate);
    case 'EaseInOut': {
      const u = t * 2;
      if (u < 1) return 0.5 * Math.pow(u, rate);
      return 1.0 - 0.5 * Math.pow(2 - u, rate);
    }
    case 'EaseSineIn':
      return -Math.cos((t * Math.PI) / 2) + 1;
    case 'EaseSineOut':
      return Math.sin((t * Math.PI) / 2);
    case 'EaseSineInOut':
      return -0.5 * (Math.cos(Math.PI * t) - 1);
    case 'EaseBackIn': {
      const s = 1.70158;
      return t * t * ((s + 1) * t - s);
    }
    case 'EaseBackOut': {
      const s = 1.70158;
      const u = t - 1;
      return u * u * ((s + 1) * u + s) + 1;
    }
    case 'EaseBackInOut': {
      const s = 1.70158 * 1.525;
      const u = t * 2;
      if (u < 1) return 0.5 * (u * u * ((s + 1) * u - s));
      const v = u - 2;
      return 0.5 * (v * v * ((s + 1) * v + s) + 2);
    }
    case 'EaseExponentialIn':
      return t === 0 ? 0 : Math.pow(2, 10 * (t - 1));
    case 'EaseExponentialOut':
      return t === 1 ? 1 : 1 - Math.pow(2, -10 * t);
    case 'EaseExponentialInOut':
      if (t === 0) return 0;
      if (t === 1) return 1;
      if (t < 0.5) return 0.5 * Math.pow(2, 10 * (2 * t - 1));
      return 0.5 * (2 - Math.pow(2, -10 * (2 * t - 1)));
    case 'EaseBounceIn':
      return bounceIn(t);
    case 'EaseBounceOut':
      return bounceOut(t);
    case 'EaseBounceInOut':
      return t < 0.5 ? bounceIn(t * 2) * 0.5 : bounceOut(t * 2 - 1) * 0.5 + 0.5;
    default:
      // Tolerant fallback: unknown easing string -> linear
      return t;
  }
}

function asFiniteNumber(val: unknown): number | undefined {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim().length > 0) {
    const n = Number(val);
    if (Number.isFinite(n)) return n;
  }
  return undefined;
}

function parseEasingSpec(obj: Record<string, unknown>): {
  readonly easing?: EasingType;
  readonly easingParam?: number;
} {
  const rawEasing = typeof obj.easing === 'string' ? obj.easing : undefined;
  const easing = rawEasing && EASING_TYPE_SET.has(rawEasing) ? (rawEasing as EasingType) : undefined;
  const easingParam = asFiniteNumber(obj.easingParam);
  return {
    ...(easing !== undefined ? { easing } : {}),
    ...(easingParam !== undefined ? { easingParam } : {}),
  };
}

function parsePoints(rawPoints: unknown): ActionPoint[] {
  if (!Array.isArray(rawPoints)) return [];
  const out: ActionPoint[] = [];
  for (const pt of rawPoints) {
    if (Array.isArray(pt) && pt.length >= 2) {
      const x = asFiniteNumber(pt[0]);
      const y = asFiniteNumber(pt[1]);
      if (x !== undefined && y !== undefined) out.push({ x, y });
    } else if (pt && typeof pt === 'object') {
      const rec = pt as Record<string, unknown>;
      const x = asFiniteNumber(rec.x ?? rec.posX);
      const y = asFiniteNumber(rec.y ?? rec.posY);
      if (x !== undefined && y !== undefined) out.push({ x, y });
    }
  }
  return out;
}

/**
 * Parses a raw Action DSL JSON object into a typed `ActionNode` AST.
 * Omitted `posX`/`posY` in `moveTo` are encoded with `UNSET_COORD = 2147483648`
 * so the evaluator preserves the current axis value.
 * Never throws on malformed data.
 */
export function parseActionDsl(raw: unknown): ActionNode | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;

  if (Array.isArray(obj.sequence)) {
    const actions: ActionNode[] = [];
    for (const child of obj.sequence) {
      const parsed = parseActionDsl(child);
      if (parsed) actions.push(parsed);
    }
    return { verb: 'sequence', actions };
  }

  if (Array.isArray(obj.spawn)) {
    const actions: ActionNode[] = [];
    for (const child of obj.spawn) {
      const parsed = parseActionDsl(child);
      if (parsed) actions.push(parsed);
    }
    return { verb: 'spawn', actions };
  }

  if (obj.moveTo && typeof obj.moveTo === 'object' && !Array.isArray(obj.moveTo)) {
    const p = obj.moveTo as Record<string, unknown>;
    const duration = Math.max(0, asFiniteNumber(p.duration) ?? 0);
    const posX = asFiniteNumber(p.posX) ?? UNSET_COORD;
    const posY = asFiniteNumber(p.posY) ?? UNSET_COORD;
    return { verb: 'moveTo', duration, posX, posY, ...parseEasingSpec(p) };
  }

  if (obj.moveBy && typeof obj.moveBy === 'object' && !Array.isArray(obj.moveBy)) {
    const p = obj.moveBy as Record<string, unknown>;
    const duration = Math.max(0, asFiniteNumber(p.duration) ?? 0);
    const offsetX = asFiniteNumber(p.offsetX ?? p.posX) ?? 0;
    const offsetY = asFiniteNumber(p.offsetY ?? p.posY) ?? 0;
    return { verb: 'moveBy', duration, offsetX, offsetY, ...parseEasingSpec(p) };
  }

  if (obj.scaleTo && typeof obj.scaleTo === 'object' && !Array.isArray(obj.scaleTo)) {
    const p = obj.scaleTo as Record<string, unknown>;
    const duration = Math.max(0, asFiniteNumber(p.duration) ?? 0);
    const scale = asFiniteNumber(p.scale) ?? 1;
    return { verb: 'scaleTo', duration, scale, ...parseEasingSpec(p) };
  }

  if (obj.fadeTo && typeof obj.fadeTo === 'object' && !Array.isArray(obj.fadeTo)) {
    const p = obj.fadeTo as Record<string, unknown>;
    const duration = Math.max(0, asFiniteNumber(p.duration) ?? 0);
    const opacity = asFiniteNumber(p.opacity) ?? 255;
    return { verb: 'fadeTo', duration, opacity, ...parseEasingSpec(p) };
  }

  if (obj.splineTo && typeof obj.splineTo === 'object' && !Array.isArray(obj.splineTo)) {
    const p = obj.splineTo as Record<string, unknown>;
    const duration = Math.max(0, asFiniteNumber(p.duration) ?? 0);
    const points = parsePoints(p.points);
    const tension = asFiniteNumber(p.tension) ?? 0.5;
    return { verb: 'splineTo', duration, points, tension, ...parseEasingSpec(p) };
  }

  return null;
}

/** Returns total duration in seconds of an `ActionNode` tree. */
export function getActionDuration(node: ActionNode): number {
  switch (node.verb) {
    case 'sequence':
      return node.actions.reduce((sum, child) => sum + getActionDuration(child), 0);
    case 'spawn':
      return node.actions.reduce((max, child) => Math.max(max, getActionDuration(child)), 0);
    default:
      return Math.max(0, node.duration);
  }
}

/** Cocos2d-x Cardinal Spline interpolation (`ccCardinalSplineAt`). */
function cardinalSplineAt(
  p0: ActionPoint,
  p1: ActionPoint,
  p2: ActionPoint,
  p3: ActionPoint,
  tension: number,
  t: number
): ActionPoint {
  const t2 = t * t;
  const t3 = t2 * t;
  const s = (1 - tension) / 2;

  const b1 = s * (-t3 + 2 * t2 - t);
  const b2 = s * (-t3 + t2) + (2 * t3 - 3 * t2 + 1);
  const b3 = s * (t3 - 2 * t2 + t) + (-2 * t3 + 3 * t2);
  const b4 = s * (t3 - t2);

  return {
    x: p0.x * b1 + p1.x * b2 + p2.x * b3 + p3.x * b4,
    y: p0.y * b1 + p1.y * b2 + p2.y * b3 + p3.y * b4,
  };
}

interface ChannelMask {
  x: boolean;
  y: boolean;
  scale: boolean;
  opacity: boolean;
}

function evalWithMask(
  node: ActionNode,
  initial: ActionTargetState,
  elapsedSec: number
): { state: ActionTargetState; touched: ChannelMask } {
  const tSec = Math.max(0, elapsedSec);

  switch (node.verb) {
    case 'sequence': {
      let current = { ...initial };
      const touched: ChannelMask = { x: false, y: false, scale: false, opacity: false };
      let remaining = tSec;

      for (const child of node.actions) {
        const dur = getActionDuration(child);
        if (remaining >= dur) {
          const res = evalWithMask(child, current, dur);
          current = { ...res.state };
          touched.x ||= res.touched.x;
          touched.y ||= res.touched.y;
          touched.scale ||= res.touched.scale;
          touched.opacity ||= res.touched.opacity;
          remaining -= dur;
        } else {
          const res = evalWithMask(child, current, remaining);
          current = { ...res.state };
          touched.x ||= res.touched.x;
          touched.y ||= res.touched.y;
          touched.scale ||= res.touched.scale;
          touched.opacity ||= res.touched.opacity;
          break;
        }
      }
      return { state: current, touched };
    }

    case 'spawn': {
      let x = initial.x;
      let y = initial.y;
      let scale = initial.scale;
      let opacity = initial.opacity;
      const touched: ChannelMask = { x: false, y: false, scale: false, opacity: false };

      for (const child of node.actions) {
        const res = evalWithMask(child, initial, tSec);
        if (res.touched.x) {
          x = res.state.x;
          touched.x = true;
        }
        if (res.touched.y) {
          y = res.state.y;
          touched.y = true;
        }
        if (res.touched.scale) {
          scale = res.state.scale;
          touched.scale = true;
        }
        if (res.touched.opacity) {
          opacity = res.state.opacity;
          touched.opacity = true;
        }
      }
      return { state: { x, y, scale, opacity }, touched };
    }

    case 'moveTo': {
      const progress = node.duration <= 0 ? 1 : clamp01(tSec / node.duration);
      const eased = applyEasing(node.easing, progress, node.easingParam);
      const hasX = !isUnsetCoord(node.posX);
      const hasY = !isUnsetCoord(node.posY);
      return {
        state: {
          ...initial,
          x: hasX ? initial.x + (node.posX - initial.x) * eased : initial.x,
          y: hasY ? initial.y + (node.posY - initial.y) * eased : initial.y,
        },
        touched: { x: hasX, y: hasY, scale: false, opacity: false },
      };
    }

    case 'moveBy': {
      const progress = node.duration <= 0 ? 1 : clamp01(tSec / node.duration);
      const eased = applyEasing(node.easing, progress, node.easingParam);
      return {
        state: {
          ...initial,
          x: initial.x + node.offsetX * eased,
          y: initial.y + node.offsetY * eased,
        },
        touched: { x: node.offsetX !== 0, y: node.offsetY !== 0, scale: false, opacity: false },
      };
    }

    case 'scaleTo': {
      const progress = node.duration <= 0 ? 1 : clamp01(tSec / node.duration);
      const eased = applyEasing(node.easing, progress, node.easingParam);
      return {
        state: {
          ...initial,
          scale: initial.scale + (node.scale - initial.scale) * eased,
        },
        touched: { x: false, y: false, scale: true, opacity: false },
      };
    }

    case 'fadeTo': {
      const progress = node.duration <= 0 ? 1 : clamp01(tSec / node.duration);
      const eased = applyEasing(node.easing, progress, node.easingParam);
      return {
        state: {
          ...initial,
          opacity: initial.opacity + (node.opacity - initial.opacity) * eased,
        },
        touched: { x: false, y: false, scale: false, opacity: true },
      };
    }

    case 'splineTo': {
      const pts = node.points;
      if (pts.length === 0) {
        return {
          state: { ...initial },
          touched: { x: false, y: false, scale: false, opacity: false },
        };
      }
      if (pts.length === 1) {
        return {
          state: { ...initial, x: pts[0].x, y: pts[0].y },
          touched: { x: true, y: true, scale: false, opacity: false },
        };
      }
      const progress = node.duration <= 0 ? 1 : clamp01(tSec / node.duration);
      const eased = applyEasing(node.easing, progress, node.easingParam);
      const segCount = pts.length - 1;
      const clampedEased = clamp01(eased);
      const idx = clampedEased >= 1 ? segCount - 1 : Math.floor(clampedEased * segCount);
      const localT = clampedEased >= 1 ? 1 : clampedEased * segCount - idx;

      const getPt = (i: number): ActionPoint =>
        pts[Math.max(0, Math.min(pts.length - 1, i))];
      const pos = cardinalSplineAt(
        getPt(idx - 1),
        getPt(idx),
        getPt(idx + 1),
        getPt(idx + 2),
        node.tension,
        localT
      );
      return {
        state: { ...initial, x: pos.x, y: pos.y },
        touched: { x: true, y: true, scale: false, opacity: false },
      };
    }
  }
}

/**
 * Deterministically evaluates an `ActionNode` at `elapsedSec` given `initialState`.
 */
export function evaluateAction(
  node: ActionNode,
  initialState: ActionTargetState,
  elapsedSec: number
): ActionTargetState {
  return evalWithMask(node, initialState, elapsedSec).state;
}
