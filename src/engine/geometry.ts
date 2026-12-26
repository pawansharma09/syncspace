import type {
  BoardElement,
  ConnectorElement,
  FreehandElement,
  OrientedBounds,
  Rect,
  ResizeHandle,
  Vec2,
} from '../types/board';
import { routeConnector } from './connectorRouting';

export const MIN_ELEMENT_SIZE = 16;

export function isConnector(el: BoardElement): el is ConnectorElement {
  return el.type === 'arrow' || el.type === 'line';
}

export function isFreehand(el: BoardElement): el is FreehandElement {
  return el.type === 'pen' || el.type === 'highlighter';
}

export function makeElementMap(elements: readonly BoardElement[]): Map<string, BoardElement> {
  const map = new Map<string, BoardElement>();
  for (let i = 0; i < elements.length; i++) {
    map.set(elements[i].id, elements[i]);
  }
  return map;
}

export function rotatePoint(pt: Vec2, center: Vec2, angleRad: number): Vec2 {
  if (angleRad === 0) return { x: pt.x, y: pt.y };
  const cos = Math.cos(angleRad);
  const sin = Math.sin(angleRad);
  const dx = pt.x - center.x;
  const dy = pt.y - center.y;
  return {
    x: center.x + dx * cos - dy * sin,
    y: center.y + dx * sin + dy * cos,
  };
}

export function worldToLocal(pt: Vec2, center: Vec2, rotation: number): Vec2 {
  return rotatePoint(pt, center, -rotation);
}

export function localToWorld(pt: Vec2, center: Vec2, rotation: number): Vec2 {
  return rotatePoint(pt, center, rotation);
}

export function getElementCenter(el: BoardElement): Vec2 {
  if (isConnector(el)) {
    return {
      x: (el.start.x + el.end.x) / 2,
      y: (el.start.y + el.end.y) / 2,
    };
  }
  return {
    x: el.x + el.width / 2,
    y: el.y + el.height / 2,
  };
}

export function syncConnectorBox<T extends ConnectorElement>(el: T): T {
  const minX = Math.min(el.start.x, el.end.x);
  const minY = Math.min(el.start.y, el.end.y);
  const maxX = Math.max(el.start.x, el.end.x);
  const maxY = Math.max(el.start.y, el.end.y);
  return {
    ...el,
    x: minX,
    y: minY,
    width: Math.max(1, maxX - minX),
    height: Math.max(1, maxY - minY),
    rotation: 0,
  };
}

export function getOrientedCorners(
  x: number,
  y: number,
  width: number,
  height: number,
  rotation: number,
): [Vec2, Vec2, Vec2, Vec2] {
  const c = { x: x + width / 2, y: y + height / 2 };
  return [
    localToWorld({ x, y }, c, rotation),
    localToWorld({ x: x + width, y }, c, rotation),
    localToWorld({ x: x + width, y: y + height }, c, rotation),
    localToWorld({ x, y: y + height }, c, rotation),
  ];
}

interface CachedConnectorAABB {
  hasMap: boolean;
  startTarget: BoardElement | undefined;
  endTarget: BoardElement | undefined;
  rect: Rect;
}

const elementAabbCache = new WeakMap<Exclude<BoardElement, ConnectorElement>, Rect>();
const connectorAabbCache = new WeakMap<ConnectorElement, CachedConnectorAABB>();

export function getElementAABB(
  el: BoardElement,
  elementsById?: ReadonlyMap<string, BoardElement>,
): Rect {
  if (isConnector(el)) {
    const hasMap = Boolean(elementsById);
    const startTarget =
      hasMap && el.startBinding ? elementsById!.get(el.startBinding.elementId) : undefined;
    const endTarget =
      hasMap && el.endBinding ? elementsById!.get(el.endBinding.elementId) : undefined;
    const cached = connectorAabbCache.get(el);
    if (
      cached &&
      cached.hasMap === hasMap &&
      cached.startTarget === startTarget &&
      cached.endTarget === endTarget
    ) {
      return cached.rect;
    }

    const pad = Math.max(8, el.strokeWidth * 1.5);
    const routed = routeConnector(el, elementsById);
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < routed.polyline.length; i++) {
      const p = routed.polyline[i];
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
    const rect: Rect = {
      x: minX - pad,
      y: minY - pad,
      width: maxX - minX + pad * 2,
      height: maxY - minY + pad * 2,
    };
    connectorAabbCache.set(el, { hasMap, startTarget, endTarget, rect });
    return rect;
  }

  const cached = elementAabbCache.get(el);
  if (cached) return cached;

  const pad = Math.max(0, el.strokeWidth / 2);
  let rect: Rect;
  if (!el.rotation) {
    rect = {
      x: el.x - pad,
      y: el.y - pad,
      width: el.width + pad * 2,
      height: el.height + pad * 2,
    };
  } else {
    const corners = getOrientedCorners(
      el.x - pad,
      el.y - pad,
      el.width + pad * 2,
      el.height + pad * 2,
      el.rotation,
    );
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
    rect = { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
  }
  elementAabbCache.set(el, rect);
  return rect;
}

export function getUnionRect(rects: Rect[]): Rect | null {
  if (rects.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const r of rects) {
    if (r.x < minX) minX = r.x;
    if (r.y < minY) minY = r.y;
    if (r.x + r.width > maxX) maxX = r.x + r.width;
    if (r.y + r.height > maxY) maxY = r.y + r.height;
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

export function getElementsBoundsRect(
  elements: readonly BoardElement[],
  elementsById?: ReadonlyMap<string, BoardElement>,
  includeHidden = false,
): Rect | null {
  const filtered = includeHidden ? elements : elements.filter((e) => !e.hidden);
  if (filtered.length === 0) return null;
  return getUnionRect(filtered.map((el) => getElementAABB(el, elementsById)));
}

export function getSelectionBounds(
  elements: readonly BoardElement[],
  elementsById?: ReadonlyMap<string, BoardElement>,
): OrientedBounds | null {
  if (elements.length === 0) return null;
  if (elements.length === 1) {
    const el = elements[0];
    if (isConnector(el)) {
      const box = getElementAABB(el, elementsById);
      return {
        x: box.x,
        y: box.y,
        width: box.width,
        height: box.height,
        center: { x: box.x + box.width / 2, y: box.y + box.height / 2 },
        rotation: 0,
      };
    }
    return {
      x: el.x,
      y: el.y,
      width: el.width,
      height: el.height,
      center: { x: el.x + el.width / 2, y: el.y + el.height / 2 },
      rotation: el.rotation,
    };
  }

  const union = getElementsBoundsRect(elements, elementsById, true);
  if (!union) return null;
  return {
    ...union,
    center: { x: union.x + union.width / 2, y: union.y + union.height / 2 },
    rotation: 0,
  };
}

export function rectsIntersect(a: Rect, b: Rect): boolean {
  return (
    a.x <= b.x + b.width &&
    a.x + a.width >= b.x &&
    a.y <= b.y + b.height &&
    a.y + a.height >= b.y
  );
}

export function pointToSegmentDistance(p: Vec2, a: Vec2, b: Vec2): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) {
    return Math.hypot(p.x - a.x, p.y - a.y);
  }
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/**
 * Exact Liang-Barsky line segment vs axis-aligned rectangle intersection test.
 */
export function segmentIntersectsRect(a: Vec2, b: Vec2, rect: Rect): boolean {
  const xMin = rect.x;
  const xMax = rect.x + rect.width;
  const yMin = rect.y;
  const yMax = rect.y + rect.height;

  const dx = b.x - a.x;
  const dy = b.y - a.y;
  let t0 = 0;
  let t1 = 1;

  const checks: [number, number][] = [
    [-dx, a.x - xMin],
    [dx, xMax - a.x],
    [-dy, a.y - yMin],
    [dy, yMax - a.y],
  ];

  for (let i = 0; i < 4; i++) {
    const [p, q] = checks[i];
    if (Math.abs(p) < 1e-9) {
      if (q < 0) return false;
    } else {
      const r = q / p;
      if (p < 0) {
        if (r > t1) return false;
        if (r > t0) t0 = r;
      } else {
        if (r < t0) return false;
        if (r < t1) t1 = r;
      }
    }
  }
  return t0 <= t1;
}

/**
 * Signed distance from a point (centered at origin) to a rounded rectangle edge.
 * Negative inside, 0 on boundary, positive outside.
 */
function roundedRectSignedDistance(
  px: number,
  py: number,
  halfW: number,
  halfH: number,
  radius: number,
): number {
  const r = Math.max(0, Math.min(radius, halfW, halfH));
  const qx = Math.abs(px) - (halfW - r);
  const qy = Math.abs(py) - (halfH - r);
  const outside = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
  const inside = Math.min(Math.max(qx, qy), 0);
  return outside + inside - r;
}

export function hitTestElement(
  worldPt: Vec2,
  el: BoardElement,
  zoom: number,
  elementsById?: ReadonlyMap<string, BoardElement>,
): boolean {
  if (el.hidden) return false;

  const safeZoom = Number.isFinite(zoom) && zoom > 0 ? zoom : 1;
  const tol = Math.max(8 / safeZoom, 6);

  // Fast cached AABB rejection before exact geometry distance tests
  const aabb = getElementAABB(el, elementsById);
  const aabbPad = Math.max(tol, el.strokeWidth / 2 + 5 / safeZoom);
  if (
    worldPt.x < aabb.x - aabbPad ||
    worldPt.x > aabb.x + aabb.width + aabbPad ||
    worldPt.y < aabb.y - aabbPad ||
    worldPt.y > aabb.y + aabb.height + aabbPad
  ) {
    return false;
  }

  if (isConnector(el)) {
    const routed = routeConnector(el, elementsById);
    const strokeTol = Math.max(tol, el.strokeWidth / 2 + 5 / safeZoom);
    const pts = routed.polyline;
    for (let i = 0; i < pts.length - 1; i++) {
      if (pointToSegmentDistance(worldPt, pts[i], pts[i + 1]) <= strokeTol) {
        return true;
      }
    }
    return false;
  }

  const center = getElementCenter(el);
  const local = worldToLocal(worldPt, center, el.rotation);
  const hw = el.width / 2;
  const hh = el.height / 2;
  const lx = local.x - center.x;
  const ly = local.y - center.y;

  if (isFreehand(el)) {
    if (
      Math.abs(lx) > hw + el.strokeWidth + tol ||
      Math.abs(ly) > hh + el.strokeWidth + tol
    ) {
      return false;
    }
    const pts = el.points;
    if (pts.length === 0) return false;
    const strokeTol = Math.max(tol, el.strokeWidth / 2 + 4 / safeZoom);
    if (pts.length === 1) {
      return Math.hypot(local.x - (el.x + pts[0].x), local.y - (el.y + pts[0].y)) <= strokeTol;
    }
    for (let i = 0; i < pts.length - 1; i++) {
      const a = { x: el.x + pts[i].x, y: el.y + pts[i].y };
      const b = { x: el.x + pts[i + 1].x, y: el.y + pts[i + 1].y };
      if (pointToSegmentDistance(local, a, b) <= strokeTol) return true;
    }
    return false;
  }

  if (el.type === 'sticky' || el.type === 'text') {
    const pad = 4 / safeZoom;
    return Math.abs(lx) <= hw + pad && Math.abs(ly) <= hh + pad;
  }

  const hasFill = el.fillColor !== 'transparent';
  const hasText = Boolean(el.text && el.text.trim().length > 0);
  const borderTol = Math.max(tol, el.strokeWidth / 2 + 5 / safeZoom);

  if (el.type === 'ellipse') {
    const rx = Math.max(1, hw);
    const ry = Math.max(1, hh);
    const outer = (lx * lx) / ((rx + borderTol) ** 2) + (ly * ly) / ((ry + borderTol) ** 2);
    if (outer > 1) return false;
    if (hasFill || hasText || rx <= borderTol || ry <= borderTol) return true;
    const inner = (lx * lx) / ((rx - borderTol) ** 2) + (ly * ly) / ((ry - borderTol) ** 2);
    return inner >= 1;
  }

  if (el.type === 'diamond') {
    const rx = Math.max(1, hw);
    const ry = Math.max(1, hh);
    const top = { x: 0, y: -ry };
    const right = { x: rx, y: 0 };
    const bottom = { x: 0, y: ry };
    const left = { x: -rx, y: 0 };
    const p = { x: lx, y: ly };
    const edgeDist = Math.min(
      pointToSegmentDistance(p, top, right),
      pointToSegmentDistance(p, right, bottom),
      pointToSegmentDistance(p, bottom, left),
      pointToSegmentDistance(p, left, top),
    );
    if (edgeDist <= borderTol) return true;
    if (hasFill || hasText) {
      return Math.abs(lx) / rx + Math.abs(ly) / ry <= 1;
    }
    return false;
  }

  // Rectangle / rounded rectangle using exact signed distance (fixes pill corner arcs)
  const radius =
    el.type === 'roundedRect'
      ? el.cornerRadius ?? Math.min(16, el.width * 0.16, el.height * 0.16)
      : el.cornerRadius ?? 0;
  const dist = roundedRectSignedDistance(lx, ly, hw, hh, radius);
  if (dist > borderTol) return false;
  if (hasFill || hasText) return true;
  return Math.abs(dist) <= borderTol;
}

function pointInRect(pt: Vec2, rect: Rect): boolean {
  return (
    pt.x >= rect.x &&
    pt.x <= rect.x + rect.width &&
    pt.y >= rect.y &&
    pt.y <= rect.y + rect.height
  );
}

/**
 * Exact marquee intersection test:
 * - Skips hidden elements
 * - Uses exact Liang-Barsky segment clipping across routed connector polylines
 * - Uses oriented corner/edge SAT check for rotated rectangles, stickies, shapes, text
 */
export function boxIntersectsElement(
  box: Rect,
  el: BoardElement,
  elementsById?: ReadonlyMap<string, BoardElement>,
): boolean {
  if (el.hidden) return false;

  const aabb = getElementAABB(el, elementsById);
  if (!rectsIntersect(box, aabb)) return false;

  if (isConnector(el)) {
    const routed = routeConnector(el, elementsById);
    const pts = routed.polyline;
    for (let i = 0; i < pts.length - 1; i++) {
      if (segmentIntersectsRect(pts[i], pts[i + 1], box)) {
        return true;
      }
    }
    return false;
  }

  if (isFreehand(el)) {
    const center = getElementCenter(el);
    if (el.points.length === 1) {
      const wp = localToWorld(
        { x: el.x + el.points[0].x, y: el.y + el.points[0].y },
        center,
        el.rotation,
      );
      return pointInRect(wp, box);
    }
    for (let i = 0; i < el.points.length - 1; i++) {
      const a = localToWorld(
        { x: el.x + el.points[i].x, y: el.y + el.points[i].y },
        center,
        el.rotation,
      );
      const b = localToWorld(
        { x: el.x + el.points[i + 1].x, y: el.y + el.points[i + 1].y },
        center,
        el.rotation,
      );
      if (segmentIntersectsRect(a, b, box)) return true;
    }
    return false;
  }

  if (!el.rotation) {
    return true;
  }

  // Rotated element vs axis-aligned marquee box check
  const corners = getOrientedCorners(el.x, el.y, el.width, el.height, el.rotation);
  for (let i = 0; i < 4; i++) {
    if (pointInRect(corners[i], box)) return true;
  }
  for (let i = 0; i < 4; i++) {
    if (segmentIntersectsRect(corners[i], corners[(i + 1) % 4], box)) return true;
  }
  // Check if marquee is entirely contained inside the rotated element
  const boxCenter = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const elCenter = getElementCenter(el);
  const local = worldToLocal(boxCenter, elCenter, el.rotation);
  return (
    Math.abs(local.x - elCenter.x) <= el.width / 2 &&
    Math.abs(local.y - elCenter.y) <= el.height / 2
  );
}

export interface HandleDescriptor {
  id: ResizeHandle;
  point: Vec2;
  cursor: string;
}

const ROTATE_OFFSET_PX = 28;

export function getResizeHandleCursor(handle: ResizeHandle, rotation: number): string {
  if (handle === 'rotate') return 'grab';
  if (handle === 'start' || handle === 'end') return 'crosshair';
  const baseAngles: Record<Exclude<ResizeHandle, 'rotate' | 'start' | 'end'>, number> = {
    e: 0,
    se: 45,
    s: 90,
    sw: 135,
    w: 180,
    nw: 225,
    n: 270,
    ne: 315,
  };
  const deg = (baseAngles[handle] + (rotation * 180) / Math.PI + 360) % 360;
  const normalized = Math.round(deg / 45) % 4;
  if (normalized === 0) return 'ew-resize';
  if (normalized === 1) return 'nwse-resize';
  if (normalized === 2) return 'ns-resize';
  return 'nesw-resize';
}

export function getSelectionHandles(
  bounds: OrientedBounds,
  zoom: number,
  singleConnector?: ConnectorElement | null,
): HandleDescriptor[] {
  if (singleConnector) {
    return [
      { id: 'start', point: singleConnector.start, cursor: 'crosshair' },
      { id: 'end', point: singleConnector.end, cursor: 'crosshair' },
    ];
  }

  const safeZoom = Number.isFinite(zoom) && zoom > 0 ? zoom : 1;
  const { x, y, width, height, center, rotation } = bounds;
  const rotOffset = ROTATE_OFFSET_PX / safeZoom;
  const localHandles: { id: ResizeHandle; pt: Vec2 }[] = [
    { id: 'nw', pt: { x, y } },
    { id: 'n', pt: { x: x + width / 2, y } },
    { id: 'ne', pt: { x: x + width, y } },
    { id: 'e', pt: { x: x + width, y: y + height / 2 } },
    { id: 'se', pt: { x: x + width, y: y + height } },
    { id: 's', pt: { x: x + width / 2, y: y + height } },
    { id: 'sw', pt: { x, y: y + height } },
    { id: 'w', pt: { x, y: y + height / 2 } },
    { id: 'rotate', pt: { x: x + width / 2, y: y - rotOffset } },
  ];

  return localHandles.map(({ id, pt }) => ({
    id,
    point: localToWorld(pt, center, rotation),
    cursor: getResizeHandleCursor(id, rotation),
  }));
}

export function hitTestHandles(
  worldPt: Vec2,
  handles: HandleDescriptor[],
  zoom: number,
): HandleDescriptor | null {
  const safeZoom = Number.isFinite(zoom) && zoom > 0 ? zoom : 1;
  const hitRadius = 10 / safeZoom;
  for (let i = handles.length - 1; i >= 0; i--) {
    const h = handles[i];
    if (Math.hypot(worldPt.x - h.point.x, worldPt.y - h.point.y) <= hitRadius) {
      return h;
    }
  }
  return null;
}

export function computeResizedBox(
  initial: OrientedBounds,
  handle: Exclude<ResizeHandle, 'rotate' | 'start' | 'end'>,
  worldPointer: Vec2,
  lockAspect: boolean,
): OrientedBounds {
  const localPtr = worldToLocal(worldPointer, initial.center, initial.rotation);

  let left = initial.x;
  let right = initial.x + initial.width;
  let top = initial.y;
  let bottom = initial.y + initial.height;

  const affectsLeft = handle.includes('w');
  const affectsRight = handle.includes('e');
  const affectsTop = handle.includes('n');
  const affectsBottom = handle.includes('s');

  if (affectsLeft) left = Math.min(localPtr.x, right - MIN_ELEMENT_SIZE);
  if (affectsRight) right = Math.max(localPtr.x, left + MIN_ELEMENT_SIZE);
  if (affectsTop) top = Math.min(localPtr.y, bottom - MIN_ELEMENT_SIZE);
  if (affectsBottom) bottom = Math.max(localPtr.y, top + MIN_ELEMENT_SIZE);

  let newW = right - left;
  let newH = bottom - top;

  if (lockAspect && initial.width > 0 && initial.height > 0) {
    const aspect = initial.width / initial.height;
    const isCorner = (affectsLeft || affectsRight) && (affectsTop || affectsBottom);

    // Guarantee neither axis collapses below MIN_ELEMENT_SIZE while preserving aspect
    const minW = Math.max(MIN_ELEMENT_SIZE, MIN_ELEMENT_SIZE * aspect);
    const minH = minW / aspect;

    if (isCorner) {
      if (newW / newH > aspect) {
        newH = Math.max(minH, newW / aspect);
        newW = newH * aspect;
      } else {
        newW = Math.max(minW, newH * aspect);
        newH = newW / aspect;
      }
      if (affectsLeft) left = right - newW;
      else right = left + newW;
      if (affectsTop) top = bottom - newH;
      else bottom = top + newH;
    } else if (affectsLeft || affectsRight) {
      newW = Math.max(minW, newW);
      newH = newW / aspect;
      if (affectsLeft) left = right - newW;
      else right = left + newW;
      const midY = (top + bottom) / 2;
      top = midY - newH / 2;
      bottom = midY + newH / 2;
    } else if (affectsTop || affectsBottom) {
      newH = Math.max(minH, newH);
      newW = newH * aspect;
      if (affectsTop) top = bottom - newH;
      else bottom = top + newH;
      const midX = (left + right) / 2;
      left = midX - newW / 2;
      right = midX + newW / 2;
    }
  }

  const localCenter = { x: left + newW / 2, y: top + newH / 2 };
  const worldCenter = localToWorld(localCenter, initial.center, initial.rotation);

  return {
    x: worldCenter.x - newW / 2,
    y: worldCenter.y - newH / 2,
    width: newW,
    height: newH,
    center: worldCenter,
    rotation: initial.rotation,
  };
}

export function applyBoxToElement(
  el: BoardElement,
  initial: BoardElement,
  nextBox: OrientedBounds,
): BoardElement {
  if (isConnector(el)) return el;
  const sx = initial.width > 0 ? nextBox.width / initial.width : 1;
  const sy = initial.height > 0 ? nextBox.height / initial.height : 1;

  if (isFreehand(el) && isFreehand(initial)) {
    return {
      ...el,
      x: nextBox.x,
      y: nextBox.y,
      width: nextBox.width,
      height: nextBox.height,
      rotation: nextBox.rotation,
      points: initial.points.map((p) => ({ x: p.x * sx, y: p.y * sy })),
      updatedAt: Date.now(),
    };
  }

  if (el.type === 'text' && initial.type === 'text') {
    const scaleFont = Math.min(Math.max(0.4, (sx + sy) / 2), 4);
    const nextFont = Math.max(10, Math.min(120, Math.round(initial.fontSize * scaleFont)));
    return {
      ...el,
      x: nextBox.x,
      y: nextBox.y,
      width: nextBox.width,
      height: nextBox.height,
      rotation: nextBox.rotation,
      fontSize: Math.abs(sx - sy) < 0.08 ? nextFont : initial.fontSize,
      autoWidth: false,
      updatedAt: Date.now(),
    };
  }

  return {
    ...el,
    x: nextBox.x,
    y: nextBox.y,
    width: nextBox.width,
    height: nextBox.height,
    rotation: nextBox.rotation,
    updatedAt: Date.now(),
  };
}

export function scaleGroupElement(
  initial: BoardElement,
  initialBounds: Rect,
  nextBounds: Rect,
): BoardElement {
  const sx = initialBounds.width > 0 ? Math.max(0.05, nextBounds.width / initialBounds.width) : 1;
  const sy = initialBounds.height > 0 ? Math.max(0.05, nextBounds.height / initialBounds.height) : 1;

  if (isConnector(initial)) {
    const start = {
      x: nextBounds.x + (initial.start.x - initialBounds.x) * sx,
      y: nextBounds.y + (initial.start.y - initialBounds.y) * sy,
    };
    const end = {
      x: nextBounds.x + (initial.end.x - initialBounds.x) * sx,
      y: nextBounds.y + (initial.end.y - initialBounds.y) * sy,
    };
    return syncConnectorBox({ ...initial, start, end, updatedAt: Date.now() });
  }

  const nextW = Math.max(MIN_ELEMENT_SIZE * 0.5, initial.width * sx);
  const nextH = Math.max(MIN_ELEMENT_SIZE * 0.5, initial.height * sy);
  const cx = initial.x + initial.width / 2;
  const cy = initial.y + initial.height / 2;
  const nextCx = nextBounds.x + (cx - initialBounds.x) * sx;
  const nextCy = nextBounds.y + (cy - initialBounds.y) * sy;

  const box: OrientedBounds = {
    x: nextCx - nextW / 2,
    y: nextCy - nextH / 2,
    width: nextW,
    height: nextH,
    center: { x: nextCx, y: nextCy },
    rotation: initial.rotation,
  };

  return applyBoxToElement(initial, initial, box);
}

export function rotateGroupElement(
  initial: BoardElement,
  pivot: Vec2,
  deltaRad: number,
): BoardElement {
  if (isConnector(initial)) {
    return syncConnectorBox({
      ...initial,
      start: rotatePoint(initial.start, pivot, deltaRad),
      end: rotatePoint(initial.end, pivot, deltaRad),
      updatedAt: Date.now(),
    });
  }

  const initCenter = getElementCenter(initial);
  const nextCenter = rotatePoint(initCenter, pivot, deltaRad);
  return {
    ...initial,
    x: nextCenter.x - initial.width / 2,
    y: nextCenter.y - initial.height / 2,
    rotation: initial.rotation + deltaRad,
    updatedAt: Date.now(),
  };
}

export function normalizeFreehandPoints(rawPoints: Vec2[]): {
  x: number;
  y: number;
  width: number;
  height: number;
  points: Vec2[];
} {
  if (rawPoints.length === 0) {
    return { x: 0, y: 0, width: 4, height: 4, points: [] };
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of rawPoints) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  const width = Math.max(4, maxX - minX);
  const height = Math.max(4, maxY - minY);
  return {
    x: minX,
    y: minY,
    width,
    height,
    points: rawPoints.map((p) => ({ x: p.x - minX, y: p.y - minY })),
  };
}

export function snapAngle(point: Vec2, anchor: Vec2, stepDeg = 15): Vec2 {
  const dx = point.x - anchor.x;
  const dy = point.y - anchor.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 1) return point;
  const stepRad = (stepDeg * Math.PI) / 180;
  const angle = Math.round(Math.atan2(dy, dx) / stepRad) * stepRad;
  return {
    x: anchor.x + Math.cos(angle) * dist,
    y: anchor.y + Math.sin(angle) * dist,
  };
}
