import { describe, expect, it } from 'vitest';
import { HistoryManager } from '../store/history';
import type { BoardElement, ShapeElement } from '../types/board';

function makeShape(id: string, x: number): ShapeElement {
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
    updatedAt: 0,
  };
}

describe('immutable command-history engine', () => {
  it('supports 150+ undo and redo steps with exact round-trip accuracy and structural sharing', () => {
    const history = new HistoryManager(250);
    const untouched = makeShape('static', 500);
    let current: BoardElement[] = [makeShape('mover', 0), untouched];
    const startTs = 1000;

    for (let step = 1; step <= 160; step++) {
      const next: BoardElement[] = [
        { ...current[0], x: step * 10 },
        untouched,
      ];
      const recorded = history.record(current, next, `Move ${step}`, undefined, startTs + step * 1000);
      expect(recorded).toBe(true);
      current = next;
    }

    expect(history.undoCount).toBe(160);
    expect(current[0].x).toBe(1600);

    // Undo all 160 steps
    for (let step = 159; step >= 0; step--) {
      const res = history.undo(current);
      expect(res).not.toBeNull();
      current = res!.elements;
      expect(current[0].x).toBe(step * 10);
      // Untouched element shares exact object reference
      expect(current[1]).toBe(untouched);
    }

    expect(history.canUndo).toBe(false);
    expect(history.redoCount).toBe(160);

    // Redo all 160 steps
    for (let step = 1; step <= 160; step++) {
      const res = history.redo(current);
      expect(res).not.toBeNull();
      current = res!.elements;
      expect(current[0].x).toBe(step * 10);
      expect(current[1]).toBe(untouched);
    }
    expect(history.canRedo).toBe(false);
  });

  it('coalesces rapid edits with the same coalesceKey inside the window', () => {
    const history = new HistoryManager();
    const initial: BoardElement[] = [makeShape('s1', 0)];
    let curr = initial;

    for (let i = 1; i <= 5; i++) {
      const next: BoardElement[] = [{ ...curr[0], opacity: 1 - i * 0.1 }];
      history.record(curr, next, 'Opacity', 'opacity', 1000 + i * 60);
      curr = next;
    }

    expect(history.undoCount).toBe(1);
    const undone = history.undo(curr);
    expect(undone?.elements[0].opacity).toBe(1);
  });

  it('restores exact layer ordering on undo and redo', () => {
    const history = new HistoryManager();
    const a = makeShape('a', 0);
    const b = makeShape('b', 120);
    const c = makeShape('c', 240);
    const initial: BoardElement[] = [a, b, c];
    const reordered: BoardElement[] = [c, a, b];

    history.record(initial, reordered, 'Reorder', undefined, 2000);
    const undone = history.undo(reordered);
    expect(undone?.elements.map((e) => e.id)).toEqual(['a', 'b', 'c']);
    const redone = history.redo(undone!.elements);
    expect(redone?.elements.map((e) => e.id)).toEqual(['c', 'a', 'b']);
  });

  it('clears redo stack when a new edit happens after undo and handles add/delete deltas', () => {
    const history = new HistoryManager();
    const s1 = makeShape('s1', 0);
    const s2 = makeShape('s2', 100);

    history.record([s1], [s1, s2], 'Add s2', undefined, 1000);
    const afterUndo = history.undo([s1, s2])!.elements;
    expect(afterUndo.map((e) => e.id)).toEqual(['s1']);
    expect(history.canRedo).toBe(true);

    const s3 = makeShape('s3', 200);
    history.record(afterUndo, [s1, s3], 'Add s3', undefined, 3000);
    expect(history.canRedo).toBe(false);

    const backToS1 = history.undo([s1, s3])!.elements;
    expect(backToS1.map((e) => e.id)).toEqual(['s1']);
  });
});
