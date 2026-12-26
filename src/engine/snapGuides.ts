import type { BoardElement, Rect, SnapGuide } from '../types/board';
import { getElementAABB, getOrientedCorners, isConnector } from './geometry';

export function getSnapRect(
  el: BoardElement,
  elementsById?: ReadonlyMap<string, BoardElement>,
): Rect {
  if (isConnector(el)) {
    return getElementAABB(el, elementsById);
  }
  if (!el.rotation) {
    return { x: el.x, y: el.y, width: el.width, height: el.height };
  }
  const corners = getOrientedCorners(el.x, el.y, el.width, el.height, el.rotation);
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const pt of corners) {
    if (pt.x < minX) minX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y > maxY) maxY = pt.y;
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

export interface DragSnapResult {
  dx: number;
  dy: number;
  guides: SnapGuide[];
}

interface CandidateLine {
  pos: number;
  minPerp: number;
  maxPerp: number;
}

/**
 * Computes magnetic alignment snapping & live guide lines for a moving selection box
 * relative to all other visible board elements using geometric (stroke-free) bounds.
 */
export function computeDragSnapGuides(
  movingRect: Rect,
  elements: readonly BoardElement[],
  excludeIds: ReadonlySet<string>,
  zoom: number,
  elementsById?: ReadonlyMap<string, BoardElement>,
): DragSnapResult {
  const safeZoom = Number.isFinite(zoom) && zoom > 0 ? zoom : 1;
  const threshold = Math.max(4, Math.min(18, 7 / safeZoom));

  const xCandidates: CandidateLine[] = [];
  const yCandidates: CandidateLine[] = [];

  for (let i = 0; i < elements.length; i++) {
    const el = elements[i];
    if (el.hidden || excludeIds.has(el.id)) continue;
    const box = getSnapRect(el, elementsById);
    const minY = box.y;
    const maxY = box.y + box.height;
    const minX = box.x;
    const maxX = box.x + box.width;

    xCandidates.push(
      { pos: minX, minPerp: minY, maxPerp: maxY },
      { pos: minX + box.width / 2, minPerp: minY, maxPerp: maxY },
      { pos: maxX, minPerp: minY, maxPerp: maxY },
    );
    yCandidates.push(
      { pos: minY, minPerp: minX, maxPerp: maxX },
      { pos: minY + box.height / 2, minPerp: minX, maxPerp: maxX },
      { pos: maxY, minPerp: minX, maxPerp: maxX },
    );
  }

  const movingXs = [movingRect.x, movingRect.x + movingRect.width / 2, movingRect.x + movingRect.width];
  const movingYs = [movingRect.y, movingRect.y + movingRect.height / 2, movingRect.y + movingRect.height];

  let bestDx = 0;
  let bestXDist = threshold;
  let hasXSnap = false;

  for (const mx of movingXs) {
    for (const c of xCandidates) {
      const dist = Math.abs(c.pos - mx);
      if (dist <= threshold && (!hasXSnap || dist < bestXDist)) {
        hasXSnap = true;
        bestXDist = dist;
        bestDx = c.pos - mx;
      }
    }
  }

  let bestDy = 0;
  let bestYDist = threshold;
  let hasYSnap = false;

  for (const my of movingYs) {
    for (const c of yCandidates) {
      const dist = Math.abs(c.pos - my);
      if (dist <= threshold && (!hasYSnap || dist < bestYDist)) {
        hasYSnap = true;
        bestYDist = dist;
        bestDy = c.pos - my;
      }
    }
  }

  const guides: SnapGuide[] = [];
  const pad = 22;

  if (hasXSnap) {
    const snappedMovingXs = movingXs.map((x) => x + bestDx);
    const matchedXPositions = new Set<number>();
    for (const smx of snappedMovingXs) {
      for (const c of xCandidates) {
        if (Math.abs(c.pos - smx) < 0.75) {
          matchedXPositions.add(c.pos);
        }
      }
    }
    for (const pos of matchedXPositions) {
      let from = movingRect.y + bestDy;
      let to = movingRect.y + movingRect.height + bestDy;
      for (const c of xCandidates) {
        if (Math.abs(c.pos - pos) < 0.75) {
          if (c.minPerp < from) from = c.minPerp;
          if (c.maxPerp > to) to = c.maxPerp;
        }
      }
      guides.push({ axis: 'x', pos, from: from - pad, to: to + pad });
    }
  }

  if (hasYSnap) {
    const snappedMovingYs = movingYs.map((y) => y + bestDy);
    const matchedYPositions = new Set<number>();
    for (const smy of snappedMovingYs) {
      for (const c of yCandidates) {
        if (Math.abs(c.pos - smy) < 0.75) {
          matchedYPositions.add(c.pos);
        }
      }
    }
    for (const pos of matchedYPositions) {
      let from = movingRect.x + bestDx;
      let to = movingRect.x + movingRect.width + bestDx;
      for (const c of yCandidates) {
        if (Math.abs(c.pos - pos) < 0.75) {
          if (c.minPerp < from) from = c.minPerp;
          if (c.maxPerp > to) to = c.maxPerp;
        }
      }
      guides.push({ axis: 'y', pos, from: from - pad, to: to + pad });
    }
  }

  return { dx: bestDx, dy: bestDy, guides };
}
