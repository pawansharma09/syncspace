import { describe, expect, it } from 'vitest';
import { routeConnector } from '../engine/connectorRouting';
import { makeElementMap, syncConnectorBox } from '../engine/geometry';
import {
  findSnapTarget,
  getAnchorNormal,
  getElementAnchorPoint,
  recomputeBoundConnectors,
} from '../engine/snapping';
import type { BoardElement, ConnectorElement, ShapeElement, StickyElement } from '../types/board';

function makeBox(id: string, x: number, y: number, w = 120, h = 80, rotation = 0): ShapeElement {
  return {
    id,
    type: 'roundedRect',
    x,
    y,
    width: w,
    height: h,
    rotation,
    opacity: 1,
    strokeColor: '#4F46E5',
    strokeWidth: 2,
    strokeStyle: 'solid',
    fillColor: '#EEF2FF',
    updatedAt: 0,
  };
}

function makeSticky(id: string, x: number, y: number): StickyElement {
  return {
    id,
    type: 'sticky',
    x,
    y,
    width: 160,
    height: 140,
    rotation: 0,
    opacity: 1,
    strokeColor: 'transparent',
    strokeWidth: 0,
    strokeStyle: 'solid',
    fillColor: '#FEF3C7',
    theme: 'buttercup',
    text: 'Note',
    fontSize: 18,
    fontFamily: 'hand',
    textAlign: 'left',
    updatedAt: 0,
  };
}

describe('connector anchoring & routing', () => {
  it('computes rotated anchor points and outward normal vectors accurately', () => {
    const box = makeBox('a', 0, 0, 100, 60, Math.PI / 2); // rotated 90° clockwise around (50, 30)
    const topAnchor = getElementAnchorPoint(box, 'top');
    const topNormal = getAnchorNormal(box, 'top');
    // Top was (50, 0), offset (0, -30) -> rotated 90° -> (30, 0) -> world (80, 30)
    expect(topAnchor.x).toBeCloseTo(80, 5);
    expect(topAnchor.y).toBeCloseTo(30, 5);
    expect(topNormal.x).toBeCloseTo(1, 5);
    expect(topNormal.y).toBeCloseTo(0, 5);
  });

  it('ignores hidden targets when searching for snap anchors', () => {
    const hidden = { ...makeBox('h', 0, 0, 100, 60), hidden: true };
    const visible = makeBox('v', 300, 0, 100, 60);
    expect(findSnapTarget({ x: 102, y: 30 }, [hidden, visible], 1)).toBeNull();
    const hit = findSnapTarget({ x: 302, y: 30 }, [hidden, visible], 1);
    expect(hit).not.toBeNull();
    expect(hit?.elementId).toBe('v');
    expect(hit?.anchor).toBe('left');
  });

  it('keeps bound connectors magnetically attached when shapes or sticky notes move or resize', () => {
    const shape = makeBox('s1', 0, 0, 100, 60);
    const note = makeSticky('n1', 260, 40);
    const arrow: ConnectorElement = syncConnectorBox({
      id: 'a1',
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
      routing: 'orthogonal',
      start: getElementAnchorPoint(shape, 'right'),
      end: getElementAnchorPoint(note, 'left'),
      startArrow: 'none',
      endArrow: 'arrow',
      startBinding: { elementId: 's1', anchor: 'right' },
      endBinding: { elementId: 'n1', anchor: 'left' },
      updatedAt: 0,
    });

    // Resize shape and move sticky note
    const movedShape = { ...shape, width: 160, height: 100 };
    const movedNote = { ...note, x: 400, y: 120 };
    const elements: BoardElement[] = [movedShape, movedNote, arrow];
    const updated = recomputeBoundConnectors(elements, new Set(['s1', 'n1']));
    const nextArrow = updated.find((e) => e.id === 'a1') as ConnectorElement;

    expect(nextArrow.start).toEqual({ x: 160, y: 50 });
    expect(nextArrow.end).toEqual({ x: 400, y: 190 });
  });

  it('produces strictly horizontal/vertical segments for orthogonal routing across pairings', () => {
    const a = makeBox('a', 0, 0, 100, 60);
    const b = makeBox('b', 260, 140, 100, 60);
    const base: ConnectorElement = syncConnectorBox({
      id: 'o1',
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
      routing: 'orthogonal',
      start: getElementAnchorPoint(a, 'right'),
      end: getElementAnchorPoint(b, 'left'),
      startArrow: 'none',
      endArrow: 'arrow',
      startBinding: { elementId: 'a', anchor: 'right' },
      endBinding: { elementId: 'b', anchor: 'left' },
      updatedAt: 0,
    });

    const byId = makeElementMap([a, b, base]);
    const routed = routeConnector(base, byId);
    expect(routed.polyline[0]).toEqual(base.start);
    expect(routed.polyline[routed.polyline.length - 1]).toEqual(base.end);

    for (let i = 0; i < routed.polyline.length - 1; i++) {
      const p1 = routed.polyline[i];
      const p2 = routed.polyline[i + 1];
      const isHoriz = Math.abs(p1.y - p2.y) < 0.01;
      const isVert = Math.abs(p1.x - p2.x) < 0.01;
      expect(isHoriz || isVert).toBe(true);
    }

    // Backwards facing detour case (right -> left where target is to the LEFT of source)
    const c = makeBox('c', 300, 0, 100, 60);
    const d = makeBox('d', 40, 0, 100, 60);
    const detour: ConnectorElement = syncConnectorBox({
      ...base,
      start: getElementAnchorPoint(c, 'right'),
      end: getElementAnchorPoint(d, 'left'),
      startBinding: { elementId: 'c', anchor: 'right' },
      endBinding: { elementId: 'd', anchor: 'left' },
    });
    const routedDetour = routeConnector(detour, makeElementMap([c, d, detour]));
    expect(routedDetour.polyline.length).toBeGreaterThanOrEqual(4);
    for (let i = 0; i < routedDetour.polyline.length - 1; i++) {
      const p1 = routedDetour.polyline[i];
      const p2 = routedDetour.polyline[i + 1];
      expect(Math.abs(p1.y - p2.y) < 0.01 || Math.abs(p1.x - p2.x) < 0.01).toBe(true);
    }
  });

  it('produces smooth cubic Bezier curves matching exact start/end anchors', () => {
    const a = makeBox('a', 0, 0, 100, 60);
    const b = makeBox('b', 240, 120, 100, 60);
    const curved: ConnectorElement = syncConnectorBox({
      id: 'cv1',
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
      start: getElementAnchorPoint(a, 'right'),
      end: getElementAnchorPoint(b, 'left'),
      startArrow: 'none',
      endArrow: 'arrow',
      startBinding: { elementId: 'a', anchor: 'right' },
      endBinding: { elementId: 'b', anchor: 'left' },
      updatedAt: 0,
    });
    const routed = routeConnector(curved, makeElementMap([a, b, curved]));
    expect(routed.bezier).toBeDefined();
    expect(routed.polyline[0]).toEqual(curved.start);
    expect(routed.polyline[routed.polyline.length - 1]).toEqual(curved.end);
    // Outward tangent from right anchor points along +X (angle 0)
    expect(routed.endTipAngle).toBeCloseTo(0, 4);
  });
});
