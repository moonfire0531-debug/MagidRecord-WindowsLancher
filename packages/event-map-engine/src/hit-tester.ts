/* SPDX-License-Identifier: GPL-3.0-only */
import { STAGE_HEIGHT, STAGE_WIDTH } from './constants';
import type { Rect2D, SafeScreenRect } from './types';

export function hasExceededDragThreshold(
  startX: number,
  startY: number,
  curX: number,
  curY: number,
  thresholdPx: number
): boolean {
  const dx = curX - startX;
  const dy = curY - startY;
  return dx * dx + dy * dy >= thresholdPx * thresholdPx;
}

/**
 * Checks if a Top-Left logical screen point (1024x576) lies inside the native safe screen rect.
 * Native checks Cocos2d bottom-left: touchX >= minX, touchY >= minBottomY (36),
 * visibleW - touchX >= maxRightMargin, visibleH - touchY >= minTopY (50).
 * In Top-Left HTML5 coordinates (y=0 at top, y=stageHeight at bottom):
 * - screenX >= minX && screenX <= stageWidth - maxRightMargin
 * - screenY >= minTopY && screenY <= stageHeight - minBottomY
 */
export function isWithinSafeScreenRect(
  screenX: number,
  screenY: number,
  rect: SafeScreenRect,
  stageWidth = STAGE_WIDTH,
  stageHeight = STAGE_HEIGHT
): boolean {
  if (screenX < rect.minX) return false;
  if (screenX > stageWidth - rect.maxRightMargin) return false;
  if (screenY < rect.minTopY) return false;
  if (screenY > stageHeight - rect.minBottomY) return false;
  return true;
}

export interface RadialCandidate<T> {
  x: number;
  y: number;
  zOrder?: number;
  data: T;
}

export function hitTestRadial<T>(
  x: number,
  y: number,
  candidates: ReadonlyArray<RadialCandidate<T>>,
  radiusPx: number
): T | null {
  const rSq = radiusPx * radiusPx;
  let best: { distSq: number; zOrder: number; data: T } | null = null;
  for (const c of candidates) {
    const dx = x - c.x;
    const dy = y - c.y;
    const distSq = dx * dx + dy * dy;
    if (distSq > rSq) continue;
    const zOrder = c.zOrder ?? 0;
    if (
      !best ||
      distSq < best.distSq - 1e-6 ||
      (Math.abs(distSq - best.distSq) <= 1e-6 && zOrder > best.zOrder)
    ) {
      best = { distSq, zOrder, data: c.data };
    }
  }
  return best ? best.data : null;
}

export function rectContainsPoint(rect: Rect2D, x: number, y: number): boolean {
  return x >= rect.x && x <= rect.x + rect.width && y >= rect.y && y <= rect.y + rect.height;
}

export interface RectCandidate<T> {
  rect: Rect2D;
  data: T;
}

export function hitTestRect<T>(
  x: number,
  y: number,
  candidates: ReadonlyArray<RectCandidate<T>>
): T | null {
  // Check top-to-bottom (reverse order so later-drawn items win overlap)
  for (let i = candidates.length - 1; i >= 0; i -= 1) {
    if (rectContainsPoint(candidates[i].rect, x, y)) {
      return candidates[i].data;
    }
  }
  return null;
}
