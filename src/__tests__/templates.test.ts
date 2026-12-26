import { describe, expect, it } from 'vitest';
import { BOARD_TEMPLATES } from '../constants/templates';
import { isConnector } from '../engine/geometry';

describe('template gallery generator', () => {
  it('provides exactly 6 rich, distinct starter templates', () => {
    expect(BOARD_TEMPLATES).toHaveLength(6);
    const titles = BOARD_TEMPLATES.map((t) => t.title);
    expect(new Set(titles).size).toBe(6);
    expect(titles).toEqual([
      'Product Roadmap',
      'Weekly Planner',
      'Brainstorm Grid',
      'System Flowchart',
      'Study Mind Map',
      'Sprint Retro',
    ]);
  });

  it('generates valid boards with unique IDs, finite geometry, and intact connector bindings', () => {
    for (const tpl of BOARD_TEMPLATES) {
      const doc = tpl.build();
      expect(doc.elements.length).toBeGreaterThanOrEqual(10);

      const ids = new Set<string>();
      for (const el of doc.elements) {
        expect(ids.has(el.id)).toBe(false);
        ids.add(el.id);
        expect(Number.isFinite(el.x)).toBe(true);
        expect(Number.isFinite(el.y)).toBe(true);
        expect(el.width).toBeGreaterThan(0);
        expect(el.height).toBeGreaterThan(0);
      }

      // Every bound arrow endpoint must reference a real element in the same template
      for (const el of doc.elements) {
        if (!isConnector(el)) continue;
        if (el.startBinding) {
          expect(ids.has(el.startBinding.elementId)).toBe(true);
        }
        if (el.endBinding) {
          expect(ids.has(el.endBinding.elementId)).toBe(true);
        }
      }
    }
  });
});
