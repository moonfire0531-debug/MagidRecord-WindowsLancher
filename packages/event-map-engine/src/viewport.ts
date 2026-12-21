/* SPDX-License-Identifier: GPL-3.0-only */
import {
  BRANCH_DRAWER_SHIFT_THRESHOLD_X,
  STAGE_HEIGHT,
  STAGE_WIDTH,
} from './constants';
import type { Point2D, ViewportSnapshot } from './types';

export interface MapViewportOptions {
  visibleWidth?: number;
  visibleHeight?: number;
  contentWidth: number;
  contentHeight: number;
  baseScale?: number;
}

/**
 * 2D pan/clamp viewport controller supporting:
 * - clamping to [visibleSize - innerSize, 0]
 * - center-preserving integer-percentage zoom (SingleRaid 386, ignores non-integer)
 * - Cocos2d focus offset positioning (Dungeon (0,+190), EventRaid (-104,-90))
 * - Branch drawer auto-shift (screenX >= 600) and smooth restore (372)
 */
export class MapViewportController {
  public readonly visibleWidth: number;
  public readonly visibleHeight: number;
  public contentWidth: number;
  public contentHeight: number;
  public readonly baseScale: number;
  public scale: number;
  public scalePercent: number;
  public scrollX = 0;
  public scrollY = 0;
  private savedBranchScroll: { scrollX: number; scrollY: number } | null = null;

  constructor(opts: MapViewportOptions) {
    this.visibleWidth = opts.visibleWidth ?? STAGE_WIDTH;
    this.visibleHeight = opts.visibleHeight ?? STAGE_HEIGHT;
    this.contentWidth = Math.max(this.visibleWidth, opts.contentWidth);
    this.contentHeight = Math.max(this.visibleHeight, opts.contentHeight);
    this.baseScale = opts.baseScale && opts.baseScale > 0 ? opts.baseScale : 1;
    this.scale = this.baseScale;
    this.scalePercent = 100;
    this.clamp();
  }

  public get scaledWidth(): number {
    return this.contentWidth * this.scale;
  }

  public get scaledHeight(): number {
    return this.contentHeight * this.scale;
  }

  public clamp(): void {
    const minX = Math.min(0, this.visibleWidth - this.scaledWidth);
    const minY = Math.min(0, this.visibleHeight - this.scaledHeight);
    this.scrollX = Math.max(minX, Math.min(0, this.scrollX));
    this.scrollY = Math.max(minY, Math.min(0, this.scrollY));
  }

  public panBy(dx: number, dy: number): void {
    this.scrollX += dx;
    this.scrollY += dy;
    this.clamp();
  }

  public worldToScreen(worldX: number, worldY: number): Point2D {
    return {
      x: worldX * this.scale + this.scrollX,
      y: worldY * this.scale + this.scrollY,
    };
  }

  public screenToWorld(screenX: number, screenY: number): Point2D {
    const inv = this.scale > 0 ? 1 / this.scale : 1;
    return {
      x: (screenX - this.scrollX) * inv,
      y: (screenY - this.scrollY) * inv,
    };
  }

  /**
   * Centers the entire map inside the viewport (EventRaid initial focus).
   */
  public focusMapCenter(): void {
    this.scrollX = (this.visibleWidth - this.scaledWidth) / 2;
    this.scrollY = (this.visibleHeight - this.scaledHeight) / 2;
    this.clamp();
  }

  /**
   * Focuses a world point (Top-Left HTML5 coordinates) using native Cocos2d bottom-left focus offsets.
   * Positive offsetCocosX moves the point right of viewport center; positive offsetCocosY moves the
   * point upward in Cocos2d (which is smaller Y in Top-Left screen space).
   */
  public focusWorldPoint(
    worldX: number,
    worldY: number,
    offsetCocosX = 0,
    offsetCocosY = 0
  ): void {
    const targetScreenX = this.visibleWidth / 2 + offsetCocosX;
    const targetScreenY = this.visibleHeight / 2 - offsetCocosY;
    this.scrollX = targetScreenX - worldX * this.scale;
    this.scrollY = targetScreenY - worldY * this.scale;
    this.clamp();
  }

  /**
   * SingleRaid 386 center-preserving zoom.
   * Strictly requires an integer percentage > 0; non-integers or non-numbers are ignored.
   */
  public setScalePercentPreserveCenter(scalePercent: unknown): boolean {
    if (typeof scalePercent !== 'number' || !Number.isInteger(scalePercent) || scalePercent <= 0) {
      return false;
    }
    const centerBefore = this.screenToWorld(this.visibleWidth / 2, this.visibleHeight / 2);
    this.scalePercent = scalePercent;
    this.scale = this.baseScale * (scalePercent * 0.01);
    this.scrollX = this.visibleWidth / 2 - centerBefore.x * this.scale;
    this.scrollY = this.visibleHeight / 2 - centerBefore.y * this.scale;
    this.clamp();
    return true;
  }

  /**
   * EventBranch drawer anti-occlusion check (BranchFlowView::checkShift).
   * If tapped node's screenX >= 600, saves scroll offset and shifts canvas left to clear #questDetail.
   */
  public applyBranchDrawerShift(nodeWorldX: number): boolean {
    const screenX = nodeWorldX * this.scale + this.scrollX;
    if (screenX < BRANCH_DRAWER_SHIFT_THRESHOLD_X) {
      return false;
    }
    if (!this.savedBranchScroll) {
      this.savedBranchScroll = { scrollX: this.scrollX, scrollY: this.scrollY };
    }
    // Shift left so the tapped node sits comfortably to the left of the right-hand #questDetail drawer
    const targetScreenX = 360;
    const shiftDelta = targetScreenX - screenX;
    this.scrollX += shiftDelta;
    this.clamp();
    return true;
  }

  /**
   * EventBranch 372 resumeEventBranch: smoothly restores saved scroll offset before drawer shift.
   */
  public restoreBranchDrawerShift(): boolean {
    if (!this.savedBranchScroll) return false;
    this.scrollX = this.savedBranchScroll.scrollX;
    this.scrollY = this.savedBranchScroll.scrollY;
    this.savedBranchScroll = null;
    this.clamp();
    return true;
  }

  public isShiftedForDrawer(): boolean {
    return this.savedBranchScroll !== null;
  }

  public getSnapshot(): ViewportSnapshot {
    return {
      visibleWidth: this.visibleWidth,
      visibleHeight: this.visibleHeight,
      contentWidth: this.contentWidth,
      contentHeight: this.contentHeight,
      baseScale: this.baseScale,
      scale: this.scale,
      scalePercent: this.scalePercent,
      scrollX: this.scrollX,
      scrollY: this.scrollY,
      shiftedForDrawer: this.savedBranchScroll !== null,
    };
  }
}
