import { describe, expect, it } from 'vitest';
import {
  clampZoom,
  sanitizeCamera,
  screenToWorld,
  worldToScreen,
  zoomAtScreenPoint,
} from '../engine/camera';
import {
  boxIntersectsElement,
  computeResizedBox,
  hitTestElement,
  makeElementMap,
  MIN_ELEMENT_SIZE,
  segmentIntersectsRect,
  syncConnectorBox,
} from '../engine/geometry';
import { computeDragSnapGuides } from '../engine/snapGuides';
import type { BoardElement, ConnectorElement, ShapeElement } from '../types/board';

function makeRect(overrides: Partial<ShapeElement> = {}): ShapeElement {
  return {
    id: 'rect-1',
    type: 'rectangle',
    x: 0,
    y: 0,
    width: 100,
    height: 60,
    rotation: 0,
    opacity: 1,
    strokeColor: '#000',
    strokeWidth: 2,
    strokeStyle: 'solid',
    fillColor: '#fff',
    updatedAt: 0,
    ...overrides,
  };
}

describe('camera coordinate math', () => {
  it('round-trips world and screen coordinates cleanly', () => {
    const cam = { x: 120, y: -45, zoom: 1.75 };
    const world = { x: 310, y: 80 };
    const screen = worldToScreen(world, cam, 1280, 720);
    const back = screenToWorld(screen, cam, 1280, 720);
    expect(back.x).toBeCloseTo(world.x, 6);
    expect(back.y).toBeCloseTo(world.y, 6);
  });

  it('keeps the world point under cursor anchored when zooming', () => {
    const cam = { x: 50, y: -30, zoom: 1 };
    const cursor = { x: 920, y: 240 };
    const before = screenToWorld(cursor, cam, 1280, 720);
    const zoomed = zoomAtScreenPoint(cam, 2.4, cursor, 1280, 720);
    const after = screenToWorld(cursor, zoomed, 1280, 720);
    expect(after.x).toBeCloseTo(before.x, 6);
    expect(after.y).toBeCloseTo(before.y, 6);
  });

  it('sanitizes invalid zoom values instead of producing NaN or Infinity', () => {
    expect(clampZoom(0)).toBe(1);
    expect(clampZoom(Number.NaN)).toBe(1);
    expect(clampZoom(0.01)).toBe(0.1);
    expect(clampZoom(99)).toBe(4);
    const safe = sanitizeCamera({ x: Number.NaN, y: 12, zoom: -3 });
    expect(safe).toEqual({ x: 0, y: 12, zoom: 1 });
    const pt = screenToWorld({ x: 100, y: 100 }, { x: 0, y: 0, zoom: 0 }, 200, 200);
    expect(Number.isFinite(pt.x)).toBe(true);
    expect(Number.isFinite(pt.y)).toBe(true);
  });
});

describe('geometry hit-testing', () => {
  it('skips hidden elements during hit-testing and marquee selection', () => {
    const hidden = makeRect({ hidden: true });
    expect(hitTestElement({ x: 50, y: 30 }, hidden, 1)).toBe(false);
    expect(boxIntersectsElement({ x: -10, y: -10, width: 200, height: 200 }, hidden)).toBe(false);
  });

  it('accurately hit-tests hollow flat diamonds without giant tip false positives', () => {
    const flatDiamond = makeRect({
      type: 'diamond',
      x: 0,
      y: 0,
      width: 240,
      height: 24,
      fillColor: 'transparent',
    });
    // Exact right vertex should hit
    expect(hitTestElement({ x: 240, y: 12 }, flatDiamond, 1)).toBe(true);
    // Point 28px inside along the center line on hollow diamond should miss (old tolNorm hit this!)
    expect(hitTestElement({ x: 120, y: 12 }, flatDiamond, 1)).toBe(false);
    // Point far outside the flat tip must miss
    expect(hitTestElement({ x: 260, y: 12 }, flatDiamond, 1)).toBe(false);
  });

  it('uses signed distance for hollow rounded rectangle corners (pill shape)', () => {
    const pill = makeRect({
      type: 'roundedRect',
      x: 0,
      y: 0,
      width: 120,
      height: 80,
      cornerRadius: 40,
      fillColor: 'transparent',
    });
    // Outer square corner (2, 2) is far away from the circular arc of radius 40
    expect(hitTestElement({ x: 2, y: 2 }, pill, 1)).toBe(false);
    // Exact top midpoint lies on the border
    expect(hitTestElement({ x: 60, y: 0 }, pill, 1)).toBe(true);
  });

  it('tests rotated rectangles accurately for both hit-test and marquee selection', () => {
    const rotated = makeRect({
      x: 0,
      y: 0,
      width: 160,
      height: 40,
      rotation: Math.PI / 4, // 45 degrees around (80, 20)
    });
    expect(hitTestElement({ x: 80, y: 20 }, rotated, 1)).toBe(true);
    // Corner inside AABB of rotated thin strip, but well outside the rotated strip itself
    expect(boxIntersectsElement({ x: 0, y: -45, width: 14, height: 14 }, rotated)).toBe(false);
    // Marquee overlapping the center must select
    expect(boxIntersectsElement({ x: 75, y: 15, width: 10, height: 10 }, rotated)).toBe(true);
  });

  it('clips long diagonal connectors accurately against tiny marquee boxes', () => {
    expect(
      segmentIntersectsRect({ x: 0, y: 0 }, { x: 1000, y: 1000 }, { x: 500, y: 498, width: 4, height: 4 }),
    ).toBe(true);
    const line: ConnectorElement = syncConnectorBox({
      id: 'c-1',
      type: 'line',
      x: 0,
      y: 0,
      width: 1,
      height: 1,
      rotation: 0,
      opacity: 1,
      strokeColor: '#000',
      strokeWidth: 2,
      strokeStyle: 'solid',
      fillColor: 'transparent',
      start: { x: 0, y: 0 },
      end: { x: 1000, y: 1000 },
      startArrow: 'none',
      endArrow: 'none',
      updatedAt: 0,
    });
    expect(boxIntersectsElement({ x: 499, y: 499, width: 2, height: 2 }, line)).toBe(true);
  });

  it('hit-tests curved connectors along the curve instead of the straight chord', () => {
    const a = makeRect({ id: 'a', x: 0, y: 0, width: 100, height: 60 });
    const b = makeRect({ id: 'b', x: 200, y: 120, width: 100, height: 60 });
    const curved: ConnectorElement = syncConnectorBox({
      id: 'c-curve',
      type: 'arrow',
      x: 0,
      y: 0,
      width: 1,
      height: 1,
      rotation: 0,
      opacity: 1,
      strokeColor: '#000',
      strokeWidth: 2,
      strokeStyle: 'solid',
      fillColor: 'transparent',
      routing: 'curved',
      start: { x: 100, y: 30 },
      end: { x: 200, y: 150 },
      startArrow: 'none',
      endArrow: 'arrow',
      startBinding: { elementId: 'a', anchor: 'right' },
      endBinding: { elementId: 'b', anchor: 'left' },
      updatedAt: 0,
    });
    const byId = makeElementMap([a, b, curved]);
    // Midpoint (150, 90) lies right on the S-curve inflection point
    expect(hitTestElement({ x: 150, y: 90 }, curved, 1, byId)).toBe(true);
    // Point near start exiting horizontally to the right (x=122, y=32) hits the curve even though chord drops sharply
    expect(hitTestElement({ x: 122, y: 32 }, curved, 1, byId)).toBe(true);
  });

  it('preserves aspect ratio and minimum bounds when resizing wide shapes with Shift', () => {
    const initial = {
      x: 0,
      y: 0,
      width: 200,
      height: 20, // 10:1 aspect ratio
      center: { x: 100, y: 10 },
      rotation: 0,
    };
    const next = computeResizedBox(initial, 'se', { x: 5, y: 5 }, true);
    expect(next.height).toBeGreaterThanOrEqual(MIN_ELEMENT_SIZE - 0.001);
    expect(next.width).toBeGreaterThanOrEqual(MIN_ELEMENT_SIZE - 0.001);
    expect(next.width / next.height).toBeCloseTo(10, 3);
  });
});

describe('live snap guides', () => {
  it('snaps a dragging box to nearby target edges regardless of stroke width', () => {
    const target: BoardElement = makeRect({
      id: 't',
      x: 100,
      y: 200,
      width: 100,
      height: 80,
      strokeWidth: 8,
    });
    const moving = { x: 103, y: 197, width: 100, height: 80 };
    const result = computeDragSnapGuides(moving, [target], new Set(['moving']), 1);
    expect(result.dx).toBeCloseTo(-3, 5);
    expect(result.dy).toBeCloseTo(3, 5);
    expect(result.guides.some((g) => g.axis === 'x' && g.pos === 100)).toBe(true);
    expect(result.guides.some((g) => g.axis === 'y' && g.pos === 200)).toBe(true);
    expect(result.guides.length).toBeGreaterThanOrEqual(2);
  });
});
