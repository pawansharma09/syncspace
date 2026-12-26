import type {
  AnchorSide,
  BoardElement,
  ConnectorElement,
  Vec2,
} from '../types/board';
import { getElementCenter, isConnector, localToWorld, rotatePoint, syncConnectorBox } from './geometry';

export function isSnappableTarget(el: BoardElement): boolean {
  if (el.hidden) return false;
  return (
    el.type === 'rectangle' ||
    el.type === 'roundedRect' ||
    el.type === 'diamond' ||
    el.type === 'ellipse' ||
    el.type === 'sticky' ||
    el.type === 'text'
  );
}

export function getAnchorNormal(el: BoardElement, anchor: AnchorSide): Vec2 {
  let base: Vec2;
  switch (anchor) {
    case 'top':
      base = { x: 0, y: -1 };
      break;
    case 'right':
      base = { x: 1, y: 0 };
      break;
    case 'bottom':
      base = { x: 0, y: 1 };
      break;
    case 'left':
      base = { x: -1, y: 0 };
      break;
    default:
      base = { x: 1, y: 0 };
      break;
  }
  return rotatePoint(base, { x: 0, y: 0 }, el.rotation);
}

export function getElementAnchorPoint(el: BoardElement, anchor: AnchorSide): Vec2 {
  const center = getElementCenter(el);
  if (anchor === 'center') return center;

  const hw = el.width / 2;
  const hh = el.height / 2;
  let local: Vec2;
  switch (anchor) {
    case 'top':
      local = { x: center.x, y: center.y - hh };
      break;
    case 'right':
      local = { x: center.x + hw, y: center.y };
      break;
    case 'bottom':
      local = { x: center.x, y: center.y + hh };
      break;
    case 'left':
      local = { x: center.x - hw, y: center.y };
      break;
  }
  return localToWorld(local, center, el.rotation);
}

export function getElementAnchors(el: BoardElement): { anchor: AnchorSide; point: Vec2 }[] {
  const sides: AnchorSide[] = ['top', 'right', 'bottom', 'left'];
  return sides.map((anchor) => ({
    anchor,
    point: getElementAnchorPoint(el, anchor),
  }));
}

export function findSnapTarget(
  worldPt: Vec2,
  elements: BoardElement[],
  zoom: number,
  excludeIds?: Set<string>,
): { elementId: string; anchor: AnchorSide; point: Vec2 } | null {
  const safeZoom = Number.isFinite(zoom) && zoom > 0 ? zoom : 1;
  const radius = Math.min(52, Math.max(12, 24 / safeZoom));
  let best: { elementId: string; anchor: AnchorSide; point: Vec2 } | null = null;
  let bestDist = radius;

  for (let i = elements.length - 1; i >= 0; i--) {
    const el = elements[i];
    if (!isSnappableTarget(el)) continue;
    if (excludeIds?.has(el.id)) continue;

    const anchors = getElementAnchors(el);
    for (const { anchor, point } of anchors) {
      const dist = Math.hypot(worldPt.x - point.x, worldPt.y - point.y);
      if (dist <= bestDist) {
        bestDist = dist;
        best = { elementId: el.id, anchor, point };
      }
    }
  }

  return best;
}

/**
 * Recomputes world endpoints for any arrow/line bound to modified elements.
 */
export function recomputeBoundConnectors(
  elements: BoardElement[],
  movedShapeIds: Set<string>,
  skipConnectorIds?: Set<string>,
): BoardElement[] {
  if (movedShapeIds.size === 0) return elements;
  const byId = new Map<string, BoardElement>();
  for (const el of elements) {
    byId.set(el.id, el);
  }

  let changed = false;
  const next = elements.map((el) => {
    if (!isConnector(el)) return el;
    if (skipConnectorIds?.has(el.id)) return el;

    let start = el.start;
    let end = el.end;
    let updated = false;

    if (el.startBinding && movedShapeIds.has(el.startBinding.elementId)) {
      const target = byId.get(el.startBinding.elementId);
      if (target && !target.hidden && isSnappableTarget(target)) {
        const nextStart = getElementAnchorPoint(target, el.startBinding.anchor);
        if (Math.hypot(nextStart.x - start.x, nextStart.y - start.y) > 0.01) {
          start = nextStart;
          updated = true;
        }
      }
    }

    if (el.endBinding && movedShapeIds.has(el.endBinding.elementId)) {
      const target = byId.get(el.endBinding.elementId);
      if (target && !target.hidden && isSnappableTarget(target)) {
        const nextEnd = getElementAnchorPoint(target, el.endBinding.anchor);
        if (Math.hypot(nextEnd.x - end.x, nextEnd.y - end.y) > 0.01) {
          end = nextEnd;
          updated = true;
        }
      }
    }

    if (!updated) return el;
    changed = true;
    return syncConnectorBox({ ...el, start, end, updatedAt: Date.now() } as ConnectorElement);
  });

  return changed ? next : elements;
}
