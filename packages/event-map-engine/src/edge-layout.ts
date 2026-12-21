/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * Straight-segment (SingleRaid / EventDungeon) and 4-direction orthogonal Manhattan
 * (EventBranch with (64, 44) port half-extents and 3 Z-layers) edge builders.
 */
import { BRANCH_PORT_HALF_H, BRANCH_PORT_HALF_W } from './constants';
import type {
  BranchEdgePattern,
  BranchOrthogonalEdge,
  BranchPortDir,
  Point2D,
  StraightEdge,
} from './types';

export interface PositionedNodeRef {
  id: number | string;
  x: number;
  y: number;
}

export function buildStraightEdges(
  nodes: ReadonlyArray<PositionedNodeRef>,
  links: ReadonlyArray<{ fromId: number | string; toId: number | string }>
): StraightEdge[] {
  const byId = new Map<number | string, PositionedNodeRef>();
  for (const n of nodes) byId.set(n.id, n);

  const edges: StraightEdge[] = [];
  for (const link of links) {
    const a = byId.get(link.fromId);
    const b = byId.get(link.toId);
    if (!a || !b) continue;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const length = Math.hypot(dx, dy);
    const angleRad = Math.atan2(dy, dx);
    edges.push({
      fromId: link.fromId,
      toId: link.toId,
      x1: a.x,
      y1: a.y,
      x2: b.x,
      y2: b.y,
      length,
      angleRad,
      angleDeg: (angleRad * 180) / Math.PI,
    });
  }
  return edges;
}

/**
 * Port offset from node center in Top-Left HTML5 coordinates (64, 44 half-extents):
 * 0 = RIGHT (+64, 0)
 * 1 = DOWN  (0, +44)
 * 2 = LEFT  (-64, 0)
 * 3 = UP    (0, -44)
 */
export function getBranchPortOffset(dir: BranchPortDir): Point2D {
  switch (dir) {
    case 0:
      return { x: BRANCH_PORT_HALF_W, y: 0 };
    case 1:
      return { x: 0, y: BRANCH_PORT_HALF_H };
    case 2:
      return { x: -BRANCH_PORT_HALF_W, y: 0 };
    case 3:
      return { x: 0, y: -BRANCH_PORT_HALF_H };
  }
}

export interface BranchNodeLayoutRef {
  pointId: number;
  x: number;
  y: number;
}

export interface BranchLinkInput {
  fromId: number;
  toId: number;
  startDir?: BranchPortDir;
  endDir?: BranchPortDir;
}

function chooseDefaultDirs(dx: number, dy: number): { startDir: BranchPortDir; endDir: BranchPortDir } {
  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx >= 0 ? { startDir: 0, endDir: 2 } : { startDir: 2, endDir: 0 };
  }
  return dy >= 0 ? { startDir: 1, endDir: 3 } : { startDir: 3, endDir: 1 };
}

function computeArrowAngleDeg(from: Point2D, to: Point2D): number {
  return (Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI;
}

function dedupeSequentialPoints(pts: Point2D[]): Point2D[] {
  const out: Point2D[] = [];
  for (const p of pts) {
    const prev = out[out.length - 1];
    if (!prev || Math.abs(prev.x - p.x) > 1e-4 || Math.abs(prev.y - p.y) > 1e-4) {
      out.push({ x: p.x, y: p.y });
    }
  }
  return out;
}

/**
 * Generates 4-direction orthogonal Manhattan polylines (straight / z_bend / u_bend)
 * with 3 Z-layers matching BranchFlowView::drawLine (0x97861c):
 * - Z=2 outer outline (+8px)
 * - Z=3 inner fill (+4px)
 * - Z=4 end caps and arrow
 */
export function buildBranchOrthogonalEdges(
  nodes: ReadonlyArray<BranchNodeLayoutRef>,
  links: ReadonlyArray<BranchLinkInput>
): BranchOrthogonalEdge[] {
  const byId = new Map<number, BranchNodeLayoutRef>();
  for (const n of nodes) byId.set(n.pointId, n);

  const edges: BranchOrthogonalEdge[] = [];
  for (const link of links) {
    const a = byId.get(link.fromId);
    const b = byId.get(link.toId);
    if (!a || !b) continue;

    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const autoDirs = chooseDefaultDirs(dx, dy);
    const startDir: BranchPortDir = link.startDir ?? autoDirs.startDir;
    const endDir: BranchPortDir = link.endDir ?? autoDirs.endDir;

    const pStartOff = getBranchPortOffset(startDir);
    const pEndOff = getBranchPortOffset(endDir);
    const p0: Point2D = { x: a.x + pStartOff.x, y: a.y + pStartOff.y };
    const pEnd: Point2D = { x: b.x + pEndOff.x, y: b.y + pEndOff.y };

    const startHorizontal = startDir === 0 || startDir === 2;
    const endHorizontal = endDir === 0 || endDir === 2;

    let pattern: BranchEdgePattern;
    let rawPoints: Point2D[];

    const alignedX = Math.abs(p0.x - pEnd.x) < 1e-3;
    const alignedY = Math.abs(p0.y - pEnd.y) < 1e-3;

    if ((startHorizontal && endHorizontal && alignedY) || (!startHorizontal && !endHorizontal && alignedX)) {
      pattern = 'straight';
      rawPoints = [p0, pEnd];
    } else if (startDir === endDir) {
      // Same-side exit & entry -> U-bend detour
      pattern = 'u_bend';
      const stub = 28;
      if (startDir === 0) {
        const outerX = Math.max(p0.x, pEnd.x) + stub;
        rawPoints = [p0, { x: outerX, y: p0.y }, { x: outerX, y: pEnd.y }, pEnd];
      } else if (startDir === 2) {
        const outerX = Math.min(p0.x, pEnd.x) - stub;
        rawPoints = [p0, { x: outerX, y: p0.y }, { x: outerX, y: pEnd.y }, pEnd];
      } else if (startDir === 1) {
        const outerY = Math.max(p0.y, pEnd.y) + stub;
        rawPoints = [p0, { x: p0.x, y: outerY }, { x: pEnd.x, y: outerY }, pEnd];
      } else {
        const outerY = Math.min(p0.y, pEnd.y) - stub;
        rawPoints = [p0, { x: p0.x, y: outerY }, { x: pEnd.x, y: outerY }, pEnd];
      }
    } else if (startHorizontal && endHorizontal) {
      // Opposite horizontal ports with vertical offset -> Z-bend (or U-bend if backward)
      const forward =
        (startDir === 0 && pEnd.x >= p0.x) || (startDir === 2 && pEnd.x <= p0.x);
      if (forward) {
        pattern = 'z_bend';
        const midX = (p0.x + pEnd.x) / 2;
        rawPoints = [p0, { x: midX, y: p0.y }, { x: midX, y: pEnd.y }, pEnd];
      } else {
        pattern = 'u_bend';
        const stub = 24;
        const sX = startDir === 0 ? p0.x + stub : p0.x - stub;
        const eX = endDir === 0 ? pEnd.x + stub : pEnd.x - stub;
        const midY = (p0.y + pEnd.y) / 2;
        rawPoints = [p0, { x: sX, y: p0.y }, { x: sX, y: midY }, { x: eX, y: midY }, { x: eX, y: pEnd.y }, pEnd];
      }
    } else if (!startHorizontal && !endHorizontal) {
      // Opposite vertical ports with horizontal offset -> Z-bend (or U-bend if backward)
      const forward =
        (startDir === 1 && pEnd.y >= p0.y) || (startDir === 3 && pEnd.y <= p0.y);
      if (forward) {
        pattern = 'z_bend';
        const midY = (p0.y + pEnd.y) / 2;
        rawPoints = [p0, { x: p0.x, y: midY }, { x: pEnd.x, y: midY }, pEnd];
      } else {
        pattern = 'u_bend';
        const stub = 24;
        const sY = startDir === 1 ? p0.y + stub : p0.y - stub;
        const eY = endDir === 1 ? pEnd.y + stub : pEnd.y - stub;
        const midX = (p0.x + pEnd.x) / 2;
        rawPoints = [p0, { x: p0.x, y: sY }, { x: midX, y: sY }, { x: midX, y: eY }, { x: pEnd.x, y: eY }, pEnd];
      }
    } else {
      // Orthogonal corner (L-bend treated as Z-bend family)
      pattern = 'z_bend';
      if (startHorizontal) {
        rawPoints = [p0, { x: pEnd.x, y: p0.y }, pEnd];
      } else {
        rawPoints = [p0, { x: p0.x, y: pEnd.y }, pEnd];
      }
    }

    const points = dedupeSequentialPoints(rawPoints);
    const segFrom = points.length >= 2 ? points[points.length - 2] : p0;
    const segTo = points[points.length - 1] ?? pEnd;

    edges.push({
      fromId: link.fromId,
      toId: link.toId,
      startDir,
      endDir,
      pattern,
      points,
      outlineLayer: { zOrder: 2, strokeDeltaPx: 8, points },
      fillLayer: { zOrder: 3, strokeDeltaPx: 4, points },
      capArrowLayer: {
        zOrder: 4,
        startCap: points[0] ?? p0,
        endCap: segTo,
        arrowAngleDeg: computeArrowAngleDeg(segFrom, segTo),
      },
    });
  }
  return edges;
}
