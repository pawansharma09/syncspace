import { describe, expect, it } from 'vitest';
import {
  applyElementDelta,
  computeElementDelta,
  generateRoomCode,
  normalizeRoomCode,
  pickUniqueColor,
  ROOM_PASTEL_COLORS,
  roomCodeToPeerId,
} from '../collab/roomProtocol';
import type { BoardElement, ShapeElement } from '../types/board';

function makeBox(id: string, x: number, updatedAt: number): ShapeElement {
  return {
    id,
    type: 'rectangle',
    x,
    y: 0,
    width: 100,
    height: 60,
    rotation: 0,
    opacity: 1,
    strokeColor: '#000',
    strokeWidth: 2,
    strokeStyle: 'solid',
    fillColor: '#fff',
    updatedAt,
  };
}

describe('live room protocol', () => {
  it('generates human-friendly room codes without ambiguous characters', () => {
    for (let i = 0; i < 40; i++) {
      const code = generateRoomCode();
      expect(code).toMatch(/^[A-HJ-NP-Z2-9]{3}-[A-HJ-NP-Z2-9]{3}$/);
    }
  });

  it('normalizes raw codes and full invite URLs cleanly', () => {
    expect(normalizeRoomCode('k7m4np')).toBe('K7M-4NP');
    expect(normalizeRoomCode('  k7m 4np ')).toBe('K7M-4NP');
    expect(normalizeRoomCode('https://syncspace.vercel.app/?room=ab9-x3k')).toBe('AB9-X3K');
    expect(normalizeRoomCode('?room=ab9x3k')).toBe('AB9-X3K');
    expect(normalizeRoomCode('ab')).toBeNull();
    expect(normalizeRoomCode('')).toBeNull();
    expect(roomCodeToPeerId('K7M-4NP')).toBe('syncspace-room-K7M4NP');
  });

  it('assigns unique pastel colors avoiding already taken peer colors', () => {
    const used = [ROOM_PASTEL_COLORS[0], ROOM_PASTEL_COLORS[1]];
    const picked = pickUniqueColor(used, ROOM_PASTEL_COLORS[0]);
    expect(picked).toBe(ROOM_PASTEL_COLORS[2]);
    const preferredFree = pickUniqueColor(used, '#14B8A6');
    expect(preferredFree).toBe('#14B8A6');
  });

  it('computes and merges element deltas concurrently using per-element LWW timestamps', () => {
    const a = makeBox('a', 0, 100);
    const b = makeBox('b', 150, 100);
    const c = makeBox('c', 300, 100);

    // Local peer moves `a` forward at t=200
    const localAfter: BoardElement[] = [makeBox('a', 50, 200), b, c];
    // Remote peer edits `b` at t=180, deletes `c`, and also sends stale `a` at t=150
    const remoteDelta = computeElementDelta(
      [a, b, c],
      [makeBox('a', 12, 150), makeBox('b', 220, 180), makeBox('d', 400, 190)],
      2,
    );
    expect(remoteDelta).not.toBeNull();
    expect(remoteDelta!.deletedIds).toEqual(['c']);

    const merged = applyElementDelta(localAfter, remoteDelta!);
    const byId = new Map(merged.map((el) => [el.id, el]));

    // Local newer `a` wins over stale remote `a`
    expect(byId.get('a')?.x).toBe(50);
    // Remote newer `b` updates cleanly
    expect(byId.get('b')?.x).toBe(220);
    // Remote delete removes `c`
    expect(byId.has('c')).toBe(false);
    // Remote create adds `d`
    expect(byId.get('d')?.x).toBe(400);
  });

  it('preserves concurrent layer reordering while keeping newly created local items', () => {
    const a = makeBox('a', 0, 100);
    const b = makeBox('b', 120, 100);
    const localOnly = makeBox('local', 260, 250);

    const reorderDelta = computeElementDelta([a, b], [b, a], 3);
    expect(reorderDelta?.orderIds).toEqual(['b', 'a']);

    const merged = applyElementDelta([a, b, localOnly], reorderDelta!);
    expect(merged.map((e) => e.id)).toEqual(['b', 'a', 'local']);
  });
});
