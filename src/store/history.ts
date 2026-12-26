import type { BoardElement } from '../types/board';

export const DEFAULT_MAX_HISTORY = 250;
const COALESCE_WINDOW_MS = 550;

/**
 * Immutable delta command storing only changed element references
 * and ordering snapshots when z-order or membership actually changes.
 */
export interface ElementDeltaCommand {
  readonly label: string;
  readonly before: ReadonlyMap<string, BoardElement>;
  readonly after: ReadonlyMap<string, BoardElement>;
  readonly orderBefore: readonly string[] | null;
  readonly orderAfter: readonly string[] | null;
  readonly timestamp: number;
  readonly coalesceKey?: string;
}

export function buildDeltaCommand(
  prev: readonly BoardElement[],
  next: readonly BoardElement[],
  label = 'Edit',
  coalesceKey?: string,
  timestamp = Date.now(),
): ElementDeltaCommand | null {
  const prevMap = new Map<string, BoardElement>();
  const nextMap = new Map<string, BoardElement>();
  for (let i = 0; i < prev.length; i++) prevMap.set(prev[i].id, prev[i]);
  for (let i = 0; i < next.length; i++) nextMap.set(next[i].id, next[i]);

  const before = new Map<string, BoardElement>();
  const after = new Map<string, BoardElement>();

  for (const [id, prevEl] of prevMap) {
    const nextEl = nextMap.get(id);
    if (!nextEl) {
      before.set(id, prevEl);
    } else if (nextEl !== prevEl) {
      before.set(id, prevEl);
      after.set(id, nextEl);
    }
  }

  for (const [id, nextEl] of nextMap) {
    if (!prevMap.has(id)) {
      after.set(id, nextEl);
    }
  }

  let orderChanged = prev.length !== next.length;
  if (!orderChanged) {
    for (let i = 0; i < prev.length; i++) {
      if (prev[i].id !== next[i].id) {
        orderChanged = true;
        break;
      }
    }
  }

  if (before.size === 0 && after.size === 0 && !orderChanged) {
    return null;
  }

  return {
    label,
    before,
    after,
    orderBefore: orderChanged ? prev.map((el) => el.id) : null,
    orderAfter: orderChanged ? next.map((el) => el.id) : null,
    timestamp,
    coalesceKey,
  };
}

function mergeDeltaCommands(
  earlier: ElementDeltaCommand,
  later: ElementDeltaCommand,
): ElementDeltaCommand {
  const before = new Map<string, BoardElement>(earlier.before);
  const after = new Map<string, BoardElement>(earlier.after);

  // Record original `before` for any element touched for the first time in `later`
  for (const [id, el] of later.before) {
    if (!before.has(id) && !after.has(id)) {
      before.set(id, el);
    }
  }

  // Update `after` with `later`'s final state (or delete if removed)
  for (const [id] of later.before) {
    if (!later.after.has(id)) {
      after.delete(id);
      if (!before.has(id)) {
        before.set(id, later.before.get(id)!);
      }
    }
  }
  for (const [id, el] of later.after) {
    after.set(id, el);
  }

  // Prune any element that reverted strictly back to its original reference
  for (const [id, afterEl] of Array.from(after)) {
    const beforeEl = before.get(id);
    if (beforeEl && beforeEl === afterEl) {
      before.delete(id);
      after.delete(id);
    }
  }

  const orderBefore = earlier.orderBefore ?? later.orderBefore;
  const orderAfter = later.orderAfter ?? earlier.orderAfter;

  return {
    label: later.label,
    before,
    after,
    orderBefore,
    orderAfter,
    timestamp: later.timestamp,
    coalesceKey: later.coalesceKey,
  };
}

function applyDelta(
  current: readonly BoardElement[],
  removeAndRestore: ReadonlyMap<string, BoardElement>,
  applyNew: ReadonlyMap<string, BoardElement>,
  targetOrder: readonly string[] | null,
): BoardElement[] {
  const map = new Map<string, BoardElement>();
  for (let i = 0; i < current.length; i++) {
    map.set(current[i].id, current[i]);
  }

  for (const id of removeAndRestore.keys()) {
    if (!applyNew.has(id)) {
      map.delete(id);
    }
  }

  for (const [id, el] of applyNew) {
    map.set(id, el);
  }

  if (targetOrder) {
    const ordered: BoardElement[] = [];
    const placed = new Set<string>();
    for (let i = 0; i < targetOrder.length; i++) {
      const id = targetOrder[i];
      const el = map.get(id);
      if (el) {
        ordered.push(el);
        placed.add(id);
      }
    }
    // Preserve any concurrent elements not in the recorded order
    for (let i = 0; i < current.length; i++) {
      const el = current[i];
      if (!placed.has(el.id) && map.has(el.id)) {
        ordered.push(map.get(el.id)!);
      }
    }
    return ordered;
  }

  const next: BoardElement[] = [];
  for (let i = 0; i < current.length; i++) {
    const id = current[i].id;
    const el = map.get(id);
    if (el) next.push(el);
  }
  return next;
}

export function applyCommandBackward(
  current: readonly BoardElement[],
  cmd: ElementDeltaCommand,
): BoardElement[] {
  return applyDelta(current, cmd.after, cmd.before, cmd.orderBefore);
}

export function applyCommandForward(
  current: readonly BoardElement[],
  cmd: ElementDeltaCommand,
): BoardElement[] {
  return applyDelta(current, cmd.before, cmd.after, cmd.orderAfter);
}

export class HistoryManager {
  private past: ElementDeltaCommand[] = [];
  private future: ElementDeltaCommand[] = [];
  private readonly maxDepth: number;

  constructor(maxDepth = DEFAULT_MAX_HISTORY) {
    this.maxDepth = Math.max(100, maxDepth);
  }

  record(
    prev: readonly BoardElement[],
    next: readonly BoardElement[],
    label = 'Edit',
    coalesceKey?: string,
    timestamp = Date.now(),
  ): boolean {
    const cmd = buildDeltaCommand(prev, next, label, coalesceKey, timestamp);
    if (!cmd) return false;
    this.pushCommand(cmd);
    return true;
  }

  pushCommand(cmd: ElementDeltaCommand): void {
    const top = this.past[this.past.length - 1];
    if (
      cmd.coalesceKey &&
      top &&
      top.coalesceKey === cmd.coalesceKey &&
      cmd.timestamp - top.timestamp <= COALESCE_WINDOW_MS
    ) {
      this.past[this.past.length - 1] = mergeDeltaCommands(top, cmd);
      this.future = [];
      return;
    }

    this.past.push(cmd);
    if (this.past.length > this.maxDepth) {
      this.past.shift();
    }
    this.future = [];
  }

  undo(current: readonly BoardElement[]): { elements: BoardElement[]; label: string } | null {
    const cmd = this.past.pop();
    if (!cmd) return null;
    this.future.push(cmd);
    return {
      elements: applyCommandBackward(current, cmd),
      label: cmd.label,
    };
  }

  redo(current: readonly BoardElement[]): { elements: BoardElement[]; label: string } | null {
    const cmd = this.future.pop();
    if (!cmd) return null;
    this.past.push(cmd);
    return {
      elements: applyCommandForward(current, cmd),
      label: cmd.label,
    };
  }

  clear(): void {
    this.past = [];
    this.future = [];
  }

  get canUndo(): boolean {
    return this.past.length > 0;
  }

  get canRedo(): boolean {
    return this.future.length > 0;
  }

  get undoCount(): number {
    return this.past.length;
  }

  get redoCount(): number {
    return this.future.length;
  }

  get lastUndoLabel(): string | null {
    return this.past.length > 0 ? this.past[this.past.length - 1].label : null;
  }

  get lastRedoLabel(): string | null {
    return this.future.length > 0 ? this.future[this.future.length - 1].label : null;
  }
}
