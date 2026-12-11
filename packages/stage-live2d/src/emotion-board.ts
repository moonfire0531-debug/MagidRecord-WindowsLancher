/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * Complete TypeScript implementation of the Spirit Enhancement (Emotion Board) core engine
 * strictly matching `libmadomagi_native.so` (`emotionBoard::EmotionBoardView` / `EmotionBoardPoint`, T2 spec).
 */

export type EmotionPointType = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;
export type EmotionPointStatus = 0 | 1 | 2 | 3; // 0=START, 1=LOCKED, 2=UNLOCKABLE, 3=OPENED

export const EMOTION_BOARD_SIZE = 4096;
export const EMOTION_TAP_MAX_DRAG_PX = 12.0; // sub_9718B0 (0x9718b0)
export const EMOTION_CELL_HIT_RADIUS = 60.0; // tapCell (0x96fbc4) -> LbUtility::isInRange
export const EMOTION_CENTERING_DURATION_MS = 200; // centering (0x96f32c) -> 0.2f

/** Exact icon prefix table `qword_1C1E360[0..9]` (`0x1c1e360`) */
export const EMOTION_ICON_PREFIX: Readonly<Record<EmotionPointType, string | null>> = {
  1: null, // START uses point_start
  2: 'web_emotion_atkup',
  3: 'web_emotion_defup',
  4: 'web_emotion_hpup',
  5: 'web_emotion_acceleup',
  6: 'web_emotion_chargeup',
  7: 'web_emotion_blastup',
  8: 'web_emotion_skill',
  9: 'web_emotion_ability',
};

/** Exact connecting line sprites `qword_1C1E8F0[0..3]` (`0x1c1e8f0`) */
export const EMOTION_LINE_SPRITE: Readonly<Record<EmotionPointStatus, string | null>> = {
  0: null,
  1: 'web_emotion_line_gray.png',
  2: 'web_emotion_line_on.png',
  3: 'web_emotion_line_out.png',
};

export const EMOTION_STATUS_NAME_SUFFIX: Readonly<Record<number, string>> = {
  2: '_atk.png',
  3: '_def.png',
  4: '_hp.png',
  5: '_accele.png',
  6: '_charge.png',
  7: '_blast.png',
};

export interface RawEmotionCell {
  readonly charaEnhancementCellId: number;
  readonly sourceCellId?: number;
  readonly needOpenedCellId?: number;
  readonly enhancementType: string;
  readonly effectValue?: number;
  readonly pointX: number;
  readonly pointY: number;
  readonly emotionSkill?: {
    readonly name?: string;
    readonly shortDescription?: string;
    readonly groupId?: number;
    readonly type?: string;
  } | null;
}

export interface EmotionBoardNode {
  readonly cellId: number;
  readonly parentId: number;
  readonly type: EmotionPointType;
  readonly effectValue: number;
  readonly pointX: number;
  readonly pointY: number;
  readonly skillName: string;
  readonly skillInfo: string;
  readonly skillIconGroupId: number;
  status: EmotionPointStatus;
  applying: boolean;
}

export interface EmotionCamera {
  x: number;
  y: number;
}

export function clamp(v: number, min: number, max: number): number {
  if (max < min) return min;
  return v < min ? min : v > max ? max : v;
}

/**
 * Replicates `EmotionBoardPoint::setup` (`0x96a6a0`) with `emotionSkill.type` override
 * distinguishing active `SKILL (8)` from passive `ABILITY (9)`.
 */
export function resolveEmotionPointType(cell: RawEmotionCell): EmotionPointType {
  const baseMap: Record<string, EmotionPointType> = {
    START: 1,
    ATTACK: 2,
    DEFENSE: 3,
    HP: 4,
    DISK_ACCELE: 5,
    DISK_CHARGE: 6,
    DISK_BLAST: 7,
    SKILL: 8,
    ABILITY: 9,
  };
  let t: EmotionPointType = baseMap[cell.enhancementType] ?? 1;
  if (cell.emotionSkill?.type === 'SKILL') t = 8;
  else if (cell.emotionSkill?.type === 'ABILITY') t = 9;
  return t;
}

/**
 * Handles the verified dual-end parent field difference:
 * Native C++ reads `sourceCellId`; frontend/offline backend reads `needOpenedCellId`.
 */
export function resolveEmotionParentId(cell: RawEmotionCell): number {
  if (typeof cell.sourceCellId === 'number' && cell.sourceCellId > 0) return cell.sourceCellId;
  if (typeof cell.needOpenedCellId === 'number' && cell.needOpenedCellId > 0) return cell.needOpenedCellId;
  return 0;
}

export function computeEmotionPointStatus(
  cellId: number,
  openedIds: ReadonlySet<number>,
  cellMap: ReadonlyMap<number, { readonly type: EmotionPointType; readonly parentId: number }>
): EmotionPointStatus {
  const node = cellMap.get(cellId);
  if (!node || node.type === 1) return 0; // START
  if (openedIds.has(cellId)) return 3; // OPENED
  const parent = cellMap.get(node.parentId);
  if (parent && (parent.type === 1 || openedIds.has(node.parentId))) return 2; // UNLOCKABLE
  return 1; // LOCKED
}

/**
 * Replicates `EmotionBoardView::pushStackOpenCell` (`0x971084`):
 * walks upward along `parentId` while `status === 1 || status === 2`,
 * stopping immediately upon hitting `OPENED (3)` or `START (0)`.
 * Returns LIFO unlock sequence: root-most unopened ancestor first -> target leaf last.
 */
export function buildEmotionUnlockOrder(
  targetCellId: number,
  statusMap: ReadonlyMap<number, EmotionPointStatus>,
  parentMap: ReadonlyMap<number, number>
): number[] {
  const stack: number[] = [];
  const seen = new Set<number>();
  let cur: number | undefined = targetCellId;
  while (cur && !seen.has(cur)) {
    seen.add(cur);
    stack.push(cur);
    const parentId = parentMap.get(cur);
    const parentStatus = parentId ? statusMap.get(parentId) : undefined;
    if (parentId && (parentStatus === 1 || parentStatus === 2)) {
      cur = parentId;
    } else {
      break;
    }
  }
  return stack.reverse();
}

/**
 * Y-down camera centering formula mathematically identical to `EmotionBoardView::centering` (`0x96f32c`).
 */
export function computeCenteringCamera(
  pointX: number,
  pointY: number,
  scale: number,
  viewW = 1024,
  viewH = 576
): EmotionCamera {
  const maxX = Math.max(0, EMOTION_BOARD_SIZE * scale - viewW);
  const maxY = Math.max(0, EMOTION_BOARD_SIZE * scale - viewH);
  return {
    x: clamp(pointX * scale - viewW * 0.5, 0, maxX),
    y: clamp(pointY * scale - viewH * 0.5, 0, maxY),
  };
}

/**
 * Viewport-center-preserving zoom formula mathematically identical to `EmotionBoardView::setScaleView` (`0x96cdc8`).
 */
export function computeScaleKeepingCenter(
  camX: number,
  camY: number,
  oldScale: number,
  newScale: number,
  viewW = 1024,
  viewH = 576
): EmotionCamera {
  const worldCenterX = (camX + viewW * 0.5) / oldScale;
  const worldCenterY = (camY + viewH * 0.5) / oldScale;
  const maxX = Math.max(0, EMOTION_BOARD_SIZE * newScale - viewW);
  const maxY = Math.max(0, EMOTION_BOARD_SIZE * newScale - viewH);
  return {
    x: clamp(worldCenterX * newScale - viewW * 0.5, 0, maxX),
    y: clamp(worldCenterY * newScale - viewH * 0.5, 0, maxY),
  };
}

/**
 * Circular hit test in unscaled 4096x4096 board space (`LbUtility::isInRange`, `r = 60.0f`).
 */
export function hitTestEmotionCell(
  tapX: number,
  tapY: number,
  camX: number,
  camY: number,
  scale: number,
  nodes: Iterable<EmotionBoardNode>
): EmotionBoardNode | null {
  const boardX = (tapX + camX) / scale;
  const boardY = (tapY + camY) / scale;
  const r2 = EMOTION_CELL_HIT_RADIUS * EMOTION_CELL_HIT_RADIUS;
  let hit: EmotionBoardNode | null = null;
  for (const node of nodes) {
    const dx = boardX - node.pointX;
    const dy = boardY - node.pointY;
    if (dx * dx + dy * dy <= r2) {
      hit = node; // Native loop does not early-break
    }
  }
  return hit;
}

/**
 * Replicates `EmotionBoardView::cutinCorrection` (`0x970a38`) + `setDigit` (`0x971280`):
 * 5 left-aligned digit slots (`status_nm05` .. `status_nm01`), skipping leading zeros,
 * formatting Disk types (5/6/7) as `Math.trunc(effectValue * 0.1)` with trailing `'%'`.
 */
export function formatEmotionCorrectionSlots(
  type: EmotionPointType,
  effectValue: number
): {
  readonly displayValue: number;
  readonly isPercent: boolean;
  readonly slots: readonly (string | null)[]; // [status_nm05, status_nm04, status_nm03, status_nm02, status_nm01]
} {
  const isPercent = type === 5 || type === 6 || type === 7;
  const displayValue = isPercent ? Math.trunc(effectValue * 0.1) : Math.trunc(effectValue);
  const digits = String(Math.max(0, displayValue)).split('');
  const tokens: string[] = [...digits];
  if (isPercent) tokens.push('%');
  const slots: (string | null)[] = [null, null, null, null, null];
  for (let i = 0; i < Math.min(5, tokens.length); i++) {
    slots[i] = tokens[i];
  }
  return { displayValue, isPercent, slots };
}

/**
 * Replicates `EmotionBoardView::isOverMessage` (`0x9711d0`) + `cutinSkill` (`0x970170`)
 * truncation loop: trims 2 Unicode code points and appends `U+2026` (`"…"`) until fitting box.
 */
export function truncateEmotionSkillDescription(
  text: string,
  fits: (candidate: string) => boolean
): string {
  let current = String(text || '');
  while (current.length > 0 && !fits(current)) {
    const cps = Array.from(current);
    if (cps.length <= 2) {
      return '…';
    }
    current = cps.slice(0, cps.length - 2).join('') + '…';
  }
  return current;
}

/**
 * Resolves skill icon filename matching `QbUtility::getSkillIcon` (`0xa7d7b8`).
 */
export function formatSkillIconPath(groupId: number): string {
  const n = Math.max(0, Math.trunc(groupId));
  return `resource/image_native/art/icon_skill_${String(n).padStart(4, '0')}.png`;
}

/**
 * Pure state machine controller for Emotion Board (`1000–1004` + `5–8` touch).
 */
export class EmotionBoardEngine {
  public mounted = false;
  public scale = 1.0;
  public camera: EmotionCamera = { x: 0, y: 0 };
  public readonly nodes = new Map<number, EmotionBoardNode>();
  public readonly openedIds = new Set<number>();
  public startNode: EmotionBoardNode | null = null;
  public selectedCellId: number | null = null;
  public unlockQueue: number[] = [];

  private readonly viewW: number;
  private readonly viewH: number;

  constructor(viewW = 1024, viewH = 576) {
    this.viewW = viewW;
    this.viewH = viewH;
  }

  /** Command 1000: pushEmotionBoard */
  public push(payload: {
    readonly pointList?: readonly RawEmotionCell[];
    readonly openedPointList?: ReadonlyArray<{ readonly charaEnhancementCellId?: number }>;
  }): void {
    this.pop();
    this.mounted = true;
    this.scale = 1.0;
    this.nodes.clear();
    this.openedIds.clear();
    this.startNode = null;
    this.selectedCellId = null;
    this.unlockQueue = [];

    const pointList = Array.isArray(payload?.pointList) ? payload.pointList : [];
    const openedList = Array.isArray(payload?.openedPointList) ? payload.openedPointList : [];

    for (const row of openedList) {
      const id = Number(row?.charaEnhancementCellId || 0);
      if (id > 0) this.openedIds.add(id);
    }

    for (const raw of pointList) {
      const cellId = Number(raw?.charaEnhancementCellId || 0);
      if (cellId <= 0) continue;
      const type = resolveEmotionPointType(raw);
      const node: EmotionBoardNode = {
        cellId,
        parentId: resolveEmotionParentId(raw),
        type,
        effectValue: Number(raw.effectValue || 0),
        pointX: Number(raw.pointX || 0),
        pointY: Number(raw.pointY || 0),
        skillName: String(raw.emotionSkill?.name || ''),
        skillInfo: String(raw.emotionSkill?.shortDescription || ''),
        skillIconGroupId: Number(raw.emotionSkill?.groupId || 0),
        status: 0,
        applying: false,
      };
      this.nodes.set(cellId, node);
      if (type === 1) this.startNode = node;
    }

    this.recomputeAllStatuses();
    const cx = this.startNode ? this.startNode.pointX : 2048;
    const cy = this.startNode ? this.startNode.pointY : 2048;
    this.camera = computeCenteringCamera(cx, cy, this.scale, this.viewW, this.viewH);
  }

  /** Command 1001: idempotent popEmotionBoard (safe under reset's double-pop!) */
  public pop(): void {
    this.mounted = false;
    this.nodes.clear();
    this.openedIds.clear();
    this.startNode = null;
    this.selectedCellId = null;
    this.unlockQueue = [];
  }

  /** Command 1002: scaleEmotionBoard({ scale: 50 | 75 | 100 }) */
  public setScalePercent(scaleInt: number): EmotionCamera {
    if (!this.mounted) return this.camera;
    const clampedPct = clamp(Number(scaleInt) || 50, 25, 150);
    const oldScale = this.scale;
    const newScale = clampedPct * 0.01;
    this.camera = computeScaleKeepingCenter(
      this.camera.x,
      this.camera.y,
      oldScale,
      newScale,
      this.viewW,
      this.viewH
    );
    this.scale = newScale;
    return this.camera;
  }

  /** Command 1004: centeringEmotionBoard */
  public centerOnStart(): EmotionCamera {
    if (!this.mounted) return this.camera;
    const cx = this.startNode ? this.startNode.pointX : 2048;
    const cy = this.startNode ? this.startNode.pointY : 2048;
    this.camera = computeCenteringCamera(cx, cy, this.scale, this.viewW, this.viewH);
    return this.camera;
  }

  /** Command 1003: aplayEmotionBoard — uses ONLY the first valid charaEnhancementCellId, builds LIFO stack */
  public prepareUnlockStack(payload: {
    readonly aplayList?: ReadonlyArray<{ readonly charaEnhancementCellId?: number }>;
  }): number[] {
    if (!this.mounted) return [];
    const list = Array.isArray(payload?.aplayList) ? payload.aplayList : [];
    let targetId = 0;
    for (const row of list) {
      const id = Number(row?.charaEnhancementCellId || 0);
      if (id > 0 && this.nodes.has(id)) {
        targetId = id;
        break; // Native strictly breaks on first valid entry
      }
    }
    if (!targetId) return [];

    const statusMap = new Map<number, EmotionPointStatus>();
    const parentMap = new Map<number, number>();
    for (const [id, node] of this.nodes.entries()) {
      statusMap.set(id, node.status);
      parentMap.set(id, node.parentId);
    }
    this.unlockQueue = buildEmotionUnlockOrder(targetId, statusMap, parentMap);
    return this.unlockQueue.slice();
  }

  /** Applies one step from `unlockQueue` and returns unlocked node + newly UNLOCKABLE direct children */
  public applyNextUnlockStep(): {
    readonly unlocked: EmotionBoardNode;
    readonly newlyUnlockableChildren: EmotionBoardNode[];
  } | null {
    const nextId = this.unlockQueue.shift();
    if (!nextId) return null;
    const node = this.nodes.get(nextId);
    if (!node) return null;

    this.openedIds.add(nextId);
    node.status = 3;
    node.applying = true;
    this.selectedCellId = null;

    const newlyUnlockableChildren: EmotionBoardNode[] = [];
    for (const child of this.nodes.values()) {
      if (child.parentId === nextId && child.status === 1) {
        child.status = 2;
        newlyUnlockableChildren.push(child);
      }
    }
    node.applying = false;
    return { unlocked: node, newlyUnlockableChildren };
  }

  /** Handles tap at viewport coordinates; returns emitted alternativeIdList cellId or null */
  public handleTap(
    tapX: number,
    tapY: number
  ): { readonly hit: EmotionBoardNode | null; readonly notifyCellId: number | null; readonly targetCamera: EmotionCamera | null } {
    if (!this.mounted) return { hit: null, notifyCellId: null, targetCamera: null };
    const hit = hitTestEmotionCell(tapX, tapY, this.camera.x, this.camera.y, this.scale, this.nodes.values());
    if (!hit) {
      this.selectedCellId = null;
      return { hit: null, notifyCellId: null, targetCamera: null };
    }
    const targetCamera = computeCenteringCamera(hit.pointX, hit.pointY, this.scale, this.viewW, this.viewH);
    if (hit.type === 1) {
      this.selectedCellId = null;
      return { hit, notifyCellId: null, targetCamera };
    }
    this.selectedCellId = hit.cellId;
    return { hit, notifyCellId: hit.cellId, targetCamera };
  }

  public panBy(dx: number, dy: number): EmotionCamera {
    const maxX = Math.max(0, EMOTION_BOARD_SIZE * this.scale - this.viewW);
    const maxY = Math.max(0, EMOTION_BOARD_SIZE * this.scale - this.viewH);
    this.camera = {
      x: clamp(this.camera.x - dx, 0, maxX),
      y: clamp(this.camera.y - dy, 0, maxY),
    };
    return this.camera;
  }

  private recomputeAllStatuses(): void {
    for (const node of this.nodes.values()) {
      node.status = computeEmotionPointStatus(node.cellId, this.openedIds, this.nodes);
    }
  }
}
