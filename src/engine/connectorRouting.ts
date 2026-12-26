import type { BoardElement, ConnectorElement, ConnectorRouting, Vec2 } from '../types/board';
import { getAnchorNormal } from './snapping';

export interface RoutedConnector {
  routing: ConnectorRouting;
  /** Polyline waypoints for hit-testing, AABB, marquee, and orthogonal rendering */
  polyline: Vec2[];
  /** Cubic Bezier control points when routing === 'curved' */
  bezier?: [Vec2, Vec2, Vec2, Vec2];
  /** Tangent angle (radians) at the start tip pointing away from the line */
  startTipAngle: number;
  /** Tangent angle (radians) at the end tip pointing along the incoming line */
  endTipAngle: number;
}

function snapToCardinal(v: Vec2): Vec2 {
  if (Math.abs(v.x) >= Math.abs(v.y)) {
    return { x: v.x >= 0 ? 1 : -1, y: 0 };
  }
  return { x: 0, y: v.y >= 0 ? 1 : -1 };
}

function simplifyOrthogonal(points: Vec2[]): Vec2[] {
  const out: Vec2[] = [];
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    const prev = out[out.length - 1];
    if (prev && Math.hypot(p.x - prev.x, p.y - prev.y) < 0.5) continue;
    out.push(p);
    while (out.length >= 3) {
      const a = out[out.length - 3];
      const b = out[out.length - 2];
      const c = out[out.length - 1];
      const colX = Math.abs(a.x - b.x) < 0.5 && Math.abs(b.x - c.x) < 0.5;
      const colY = Math.abs(a.y - b.y) < 0.5 && Math.abs(b.y - c.y) < 0.5;
      if (colX || colY) {
        out.splice(out.length - 2, 1);
      } else {
        break;
      }
    }
  }
  return out.length >= 2 ? out : points.slice(0, 2);
}

export function sampleCubicBezier(
  p0: Vec2,
  p1: Vec2,
  p2: Vec2,
  p3: Vec2,
  segments = 24,
): Vec2[] {
  const pts: Vec2[] = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const mt = 1 - t;
    const mt2 = mt * mt;
    const t2 = t * t;
    pts.push({
      x: mt2 * mt * p0.x + 3 * mt2 * t * p1.x + 3 * mt * t2 * p2.x + t2 * t * p3.x,
      y: mt2 * mt * p0.y + 3 * mt2 * t * p1.y + 3 * mt * t2 * p2.y + t2 * t * p3.y,
    });
  }
  return pts;
}

function resolveNormals(
  el: ConnectorElement,
  elementsById?: ReadonlyMap<string, BoardElement>,
): { startNormal: Vec2; endNormal: Vec2 } {
  const dx = el.end.x - el.start.x;
  const dy = el.end.y - el.start.y;
  const fallbackStart = snapToCardinal({ x: dx || 1, y: dy });
  const fallbackEnd = { x: -fallbackStart.x, y: -fallbackStart.y };

  let startNormal = fallbackStart;
  let endNormal = fallbackEnd;

  if (el.startBinding && elementsById) {
    const target = elementsById.get(el.startBinding.elementId);
    if (target) startNormal = getAnchorNormal(target, el.startBinding.anchor);
  }
  if (el.endBinding && elementsById) {
    const target = elementsById.get(el.endBinding.elementId);
    if (target) endNormal = getAnchorNormal(target, el.endBinding.anchor);
  }

  return { startNormal, endNormal };
}

function buildOrthogonalPath(
  start: Vec2,
  end: Vec2,
  rawStartNormal: Vec2,
  rawEndNormal: Vec2,
): Vec2[] {
  const n1 = snapToCardinal(rawStartNormal);
  const n2 = snapToCardinal(rawEndNormal);
  const dist = Math.hypot(end.x - start.x, end.y - start.y);
  const stub = Math.max(20, Math.min(34, dist * 0.28));

  const s = { x: start.x + n1.x * stub, y: start.y + n1.y * stub };
  const t = { x: end.x + n2.x * stub, y: end.y + n2.y * stub };

  const n1Horiz = n1.x !== 0;
  const n2Horiz = n2.x !== 0;

  let mid: Vec2[] = [];

  if (n1Horiz && n2Horiz) {
    if (n1.x === -n2.x) {
      // Opposite horizontal anchors (e.g. right -> left)
      const facing = (t.x - s.x) * n1.x >= 0;
      if (facing) {
        const midX = (s.x + t.x) / 2;
        mid = [
          { x: midX, y: s.y },
          { x: midX, y: t.y },
        ];
      } else {
        // Detour neatly above or below
        const dy = t.y - s.y;
        const detourY =
          Math.abs(dy) >= 64
            ? (s.y + t.y) / 2
            : Math.min(s.y, t.y) - Math.max(48, stub * 1.6);
        mid = [
          { x: s.x, y: detourY },
          { x: t.x, y: detourY },
        ];
      }
    } else {
      // Same horizontal direction (U-turn)
      const loopX = n1.x > 0 ? Math.max(s.x, t.x) + stub * 0.5 : Math.min(s.x, t.x) - stub * 0.5;
      mid = [
        { x: loopX, y: s.y },
        { x: loopX, y: t.y },
      ];
    }
  } else if (!n1Horiz && !n2Horiz) {
    if (n1.y === -n2.y) {
      const facing = (t.y - s.y) * n1.y >= 0;
      if (facing) {
        const midY = (s.y + t.y) / 2;
        mid = [
          { x: s.x, y: midY },
          { x: t.x, y: midY },
        ];
      } else {
        const dx = t.x - s.x;
        const detourX =
          Math.abs(dx) >= 64
            ? (s.x + t.x) / 2
            : Math.min(s.x, t.x) - Math.max(48, stub * 1.6);
        mid = [
          { x: detourX, y: s.y },
          { x: detourX, y: t.y },
        ];
      }
    } else {
      const loopY = n1.y > 0 ? Math.max(s.y, t.y) + stub * 0.5 : Math.min(s.y, t.y) - stub * 0.5;
      mid = [
        { x: s.x, y: loopY },
        { x: t.x, y: loopY },
      ];
    }
  } else if (n1Horiz && !n2Horiz) {
    // Horizontal start -> Vertical end
    const xAhead = (t.x - s.x) * n1.x >= 0;
    const yAhead = (s.y - t.y) * n2.y >= 0;
    if (xAhead && yAhead) {
      mid = [{ x: t.x, y: s.y }];
    } else if (xAhead) {
      mid = [
        { x: (s.x + t.x) / 2, y: s.y },
        { x: (s.x + t.x) / 2, y: t.y },
      ];
    } else {
      mid = [
        { x: s.x, y: t.y },
      ];
    }
  } else {
    // Vertical start -> Horizontal end
    const yAhead = (t.y - s.y) * n1.y >= 0;
    const xAhead = (s.x - t.x) * n2.x >= 0;
    if (yAhead && xAhead) {
      mid = [{ x: s.x, y: t.y }];
    } else if (yAhead) {
      mid = [
        { x: s.x, y: (s.y + t.y) / 2 },
        { x: t.x, y: (s.y + t.y) / 2 },
      ];
    } else {
      mid = [
        { x: t.x, y: s.y },
      ];
    }
  }

  return simplifyOrthogonal([start, s, ...mid, t, end]);
}

interface CachedRouteEntry {
  hasMap: boolean;
  startTarget: BoardElement | undefined;
  endTarget: BoardElement | undefined;
  value: RoutedConnector;
}

const routeCache = new WeakMap<ConnectorElement, CachedRouteEntry>();

export function routeConnector(
  el: ConnectorElement,
  elementsById?: ReadonlyMap<string, BoardElement>,
): RoutedConnector {
  const hasMap = Boolean(elementsById);
  const startTarget =
    hasMap && el.startBinding ? elementsById!.get(el.startBinding.elementId) : undefined;
  const endTarget =
    hasMap && el.endBinding ? elementsById!.get(el.endBinding.elementId) : undefined;

  const cached = routeCache.get(el);
  if (
    cached &&
    cached.hasMap === hasMap &&
    cached.startTarget === startTarget &&
    cached.endTarget === endTarget
  ) {
    return cached.value;
  }

  const value = computeRoutedConnector(el, elementsById);
  routeCache.set(el, { hasMap, startTarget, endTarget, value });
  return value;
}

function computeRoutedConnector(
  el: ConnectorElement,
  elementsById?: ReadonlyMap<string, BoardElement>,
): RoutedConnector {
  const routing: ConnectorRouting = el.routing ?? 'straight';
  const dx = el.end.x - el.start.x;
  const dy = el.end.y - el.start.y;
  const dist = Math.hypot(dx, dy);

  if (routing === 'straight' || dist < 1) {
    const endAngle = Math.atan2(dy, dx);
    return {
      routing: 'straight',
      polyline: [el.start, el.end],
      startTipAngle: endAngle + Math.PI,
      endTipAngle: endAngle,
    };
  }

  const { startNormal, endNormal } = resolveNormals(el, elementsById);

  if (routing === 'curved') {
    const handleLen = Math.max(36, Math.min(180, dist * 0.45));
    const p0 = el.start;
    const p1 = { x: p0.x + startNormal.x * handleLen, y: p0.y + startNormal.y * handleLen };
    const p3 = el.end;
    const p2 = { x: p3.x + endNormal.x * handleLen, y: p3.y + endNormal.y * handleLen };
    const polyline = sampleCubicBezier(p0, p1, p2, p3, 24);
    const startTipAngle = Math.atan2(p0.y - p1.y, p0.x - p1.x);
    const endTipAngle = Math.atan2(p3.y - p2.y, p3.x - p2.x);
    return {
      routing: 'curved',
      polyline,
      bezier: [p0, p1, p2, p3],
      startTipAngle,
      endTipAngle,
    };
  }

  // Orthogonal routing
  const polyline = buildOrthogonalPath(el.start, el.end, startNormal, endNormal);
  const first = polyline[0];
  const second = polyline[1];
  const penult = polyline[polyline.length - 2];
  const last = polyline[polyline.length - 1];

  return {
    routing: 'orthogonal',
    polyline,
    startTipAngle: Math.atan2(first.y - second.y, first.x - second.x),
    endTipAngle: Math.atan2(last.y - penult.y, last.x - penult.x),
  };
}
