/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * Zero-DOM pure TypeScript Battle Stage 2A presentation geometry & `BattleClock`.
 * Strictly aligned with `M4_BATTLE_PRESENTATION_SPEC.md §2.3, §2.4, §2.5`.
 */

export const STAGE_LOGICAL_WIDTH = 1024;
export const STAGE_LOGICAL_HEIGHT = 576;

export const FIELD_BASE_LEFT = { x: -258, y: -60 } as const;
export const FIELD_BASE_RIGHT = { x: 258, y: -60 } as const;
export const FIELD_UNIT_SCALE = 0.55;
export const FIELD_GRID_COL_STEP_X = 136;
export const FIELD_GRID_ROW_SKEW_X = 40;
export const FIELD_GRID_ROW_STEP_Y = 55;

export const GAME_RAPID_SPEED: readonly [1, 2, 3] = [1, 2, 3];

export const GRID_RANGE_BIAS_TABLE_1: readonly (readonly [number, number])[] = [
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [-1, -1],
  [0, -1],
  [1, -1],
];

export const GRID_RANGE_BIAS_TABLE_2: readonly (readonly [number, number])[] = [
  [2, 0],
  [2, 1],
  [2, 2],
  [1, 2],
  [0, 2],
  [-1, 2],
  [-2, 2],
  [-2, 1],
  [-2, 0],
  [-2, -1],
  [-2, -2],
  [-1, -2],
  [0, -2],
  [1, -2],
  [2, -2],
  [2, -1],
];

export interface GridWorldPos {
  readonly gx: number;
  readonly gy: number;
  readonly dx: number;
  readonly dy: number;
  readonly worldX: number;
  readonly worldY: number;
  readonly canvasX: number;
  readonly canvasY: number;
}

/**
 * QbUnit.setupGrid numbers columns front to back. Positions within a
 * column run bottom to top for allies and top to bottom for enemies.
 * gx points up in Cocos coordinates and gy increases towards the rear.
 */
export function posToGridXY(pos: number, side: 'player' | 'enemy' = 'enemy'): { gx: number; gy: number } {
  const idx = Math.max(0, Math.min(8, Math.trunc(pos) - 1));
  const y = idx % 3;
  return { gx: side === 'player' ? y : 2 - y, gy: Math.floor(idx / 3) };
}

/**
 * Exact parallelogram 3x3 grid coordinate formula (`M4_BATTLE_PRESENTATION_SPEC.md §2.3`):
 * `dx = 136 * (gy - 1) - 40 * (gx - 1)`, `dy = 55 * (gx - 1)`
 * Player camp (`FIELD_BASE_RIGHT = (+258, -60)`): `+dx, +dy`
 * Enemy camp (`FIELD_BASE_LEFT = (-258, -60)`): `-dx, +dy`
 */
export function getGridWorldPos(side: 'player' | 'enemy', pos: number): GridWorldPos {
  const { gx, gy } = posToGridXY(pos, side);
  const dx = FIELD_GRID_COL_STEP_X * (gy - 1) - FIELD_GRID_ROW_SKEW_X * (gx - 1);
  const dy = FIELD_GRID_ROW_STEP_Y * (gx - 1);
  const base = side === 'player' ? FIELD_BASE_RIGHT : FIELD_BASE_LEFT;
  const worldX = base.x + (side === 'player' ? dx : -dx);
  const worldY = base.y + dy;
  return {
    gx,
    gy,
    dx,
    dy,
    worldX,
    worldY,
    canvasX: STAGE_LOGICAL_WIDTH / 2 + worldX,
    canvasY: STAGE_LOGICAL_HEIGHT / 2 - worldY,
  };
}

/**
 * QbTicket::getUnitGrid projects the targeted line onto the middle of
 * the formation, including empty cells. A short corner diagonal that
 * misses the midline retains the selected cell.
 */
export function getAttackCameraTarget(
  side: 'player' | 'enemy',
  pos: number,
  pattern: 'unit' | 'h' | 'v' | 's' | 'b'
): { x: number; y: number } {
  let { gx, gy } = posToGridXY(pos, side);
  if (pattern === 'h') gy = 1;
  if (pattern === 'v') gx = 1;
  if (pattern === 's' || pattern === 'b') {
    const center = gy + (pattern === 's' ? gx - 1 : 1 - gx);
    if (center >= 0 && center < 3) {
      gx = 1;
      gy = center;
    }
  }
  const focused = gy * 3 + (side === 'player' ? gx + 1 : 3 - gx);
  const pt = getGridWorldPos(side, focused);
  // The player's portrait occupies the right of the shot when attacking.
  return { x: pt.worldX + (side === 'enemy' ? 100 : 0), y: pt.worldY + 80 };
}

export function worldToCanvas(worldX: number, worldY: number): { x: number; y: number } {
  return {
    x: STAGE_LOGICAL_WIDTH / 2 + worldX,
    y: STAGE_LOGICAL_HEIGHT / 2 - worldY,
  };
}

export function canvasToWorld(canvasX: number, canvasY: number): { x: number; y: number } {
  return {
    x: canvasX - STAGE_LOGICAL_WIDTH / 2,
    y: STAGE_LOGICAL_HEIGHT / 2 - canvasY,
  };
}

/**
 * Exact dynamic Z-order priority formula (`QbUtility::getPriority`, `0xa7ae18`):
 * Units lower on screen (smaller `y`) render in front; ties favor units closer to center (`|x|` smaller).
 */
export function getPriority(x: number, y: number, winHeight = STAGE_LOGICAL_HEIGHT): number {
  const py = Math.min(999, Math.trunc(1000 - Math.trunc(y) + (1000 - winHeight) * -0.5));
  const px = Math.min(127, Math.trunc((128 - Math.abs(Math.trunc(x))) / 10));
  return 4 * (px + (py << 7));
}

export function easeOutPower(t: number, power = 4.0): number {
  const u = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - u, power);
}

interface SlowOverrideEntry {
  scale: number;
  remainingSec: number;
}

/**
 * Global BattleClock managing `baseRapidScale ∈ {1, 2, 3}` and a temporary `slow`/`slowCancel` stack.
 * Drives armature frame advancement, camera tweens, shake decay, particle simulation, and ticket timing.
 */
export class BattleClock {
  private _rapidScale: 1 | 2 | 3 = 1;
  private _slowStack: SlowOverrideEntry[] = [];
  private _paused = false;

  public get rapidScale(): 1 | 2 | 3 {
    return this._rapidScale;
  }

  public get paused(): boolean {
    return this._paused;
  }

  public get hasSlowOverride(): boolean {
    return this._slowStack.length > 0;
  }

  public setRapidScale(scale: number): 1 | 2 | 3 {
    this._rapidScale = scale === 3 ? 3 : scale === 2 ? 2 : 1;
    return this._rapidScale;
  }

  public setPaused(paused: boolean): void {
    this._paused = Boolean(paused);
  }

  public pushSlow(frames: number, percent: number): void {
    const durationSec = Math.max(0.016, (Number.isFinite(frames) ? frames : 20) / 60);
    const scale = Math.max(0.05, Math.min(3.0, (Number.isFinite(percent) ? percent : 50) / 100));
    this._slowStack.push({ scale, remainingSec: durationSec });
  }

  public cancelSlow(): void {
    this._slowStack.length = 0;
  }

  public getTimeScale(): number {
    if (this._paused) return 0;
    if (this._slowStack.length > 0) {
      return this._slowStack[this._slowStack.length - 1].scale;
    }
    return this._rapidScale;
  }

  /**
   * Steps clock by `rawDtSec` (clamped to prevent huge tab-switch jumps) and returns scaled `dtSec`.
   */
  public step(rawDtSec: number): number {
    if (this._paused || !Number.isFinite(rawDtSec) || rawDtSec <= 0) {
      return 0;
    }
    const clampedRaw = Math.min(rawDtSec, 0.1);
    const activeScale = this.getTimeScale();
    const scaledDt = clampedRaw * activeScale;

    if (this._slowStack.length > 0) {
      const top = this._slowStack[this._slowStack.length - 1];
      top.remainingSec -= scaledDt;
      if (top.remainingSec <= 0) {
        this._slowStack.pop();
      }
    }
    return scaledDt;
  }

  public reset(): void {
    this._slowStack.length = 0;
    this._paused = false;
  }
}
