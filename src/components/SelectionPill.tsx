import React from 'react';
import { Copy, Group, Lock, Trash2, Ungroup, Unlock } from 'lucide-react';
import { boardStore } from '../store/boardStore';
import { useBoardStore } from '../store/useBoardStore';

export const SelectionPill: React.FC = () => {
  const { selectedIds, activeBoard, activeTextEdit } = useBoardStore();
  if (selectedIds.length === 0 || activeTextEdit) return null;

  const selectedEls = activeBoard.elements.filter((e) => selectedIds.includes(e.id));
  if (selectedEls.length === 0) return null;

  const allLocked = selectedEls.every((e) => e.locked);
  const anyGrouped = selectedEls.some((e) => Boolean(e.groupId));

  return (
    <div
      role="toolbar"
      aria-label="Selection quick actions"
      className="pointer-events-auto animate-popover mb-2 flex items-center gap-1 rounded-full border border-slate-200/80 bg-white/95 px-2 py-1 shadow-panel backdrop-blur-xl dark:border-slate-700/70 dark:bg-slate-900/95 dark:shadow-panel-dark"
    >
      <span className="px-2 text-[11px] font-semibold text-indigo-600 dark:text-indigo-300">
        {selectedEls.length} selected
      </span>
      <span className="h-4 w-px bg-slate-200 dark:bg-slate-700" />
      <button
        type="button"
        onClick={() => boardStore.toggleLockSelected()}
        title={allLocked ? 'Unlock' : 'Lock'}
        aria-label={allLocked ? 'Unlock selection' : 'Lock selection'}
        className={`flex h-7 w-7 items-center justify-center rounded-full transition hover:scale-105 ${
          allLocked
            ? 'bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300'
            : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
        }`}
      >
        {allLocked ? <Unlock className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
      </button>
      {selectedEls.length >= 2 && (
        <button
          type="button"
          onClick={() => boardStore.groupSelected()}
          title="Group (Ctrl/⌘+G)"
          aria-label="Group selection"
          className="flex h-7 w-7 items-center justify-center rounded-full text-slate-600 transition hover:scale-105 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          <Group className="h-3.5 w-3.5" />
        </button>
      )}
      {anyGrouped && (
        <button
          type="button"
          onClick={() => boardStore.ungroupSelected()}
          title="Ungroup (Ctrl/⌘+Shift+G)"
          aria-label="Ungroup selection"
          className="flex h-7 w-7 items-center justify-center rounded-full text-indigo-600 transition hover:scale-105 hover:bg-indigo-50 dark:text-indigo-300 dark:hover:bg-indigo-500/20"
        >
          <Ungroup className="h-3.5 w-3.5" />
        </button>
      )}
      <button
        type="button"
        onClick={() => boardStore.duplicateSelected()}
        title="Duplicate (Ctrl/⌘+D)"
        aria-label="Duplicate selection"
        className="flex h-7 w-7 items-center justify-center rounded-full text-slate-600 transition hover:scale-105 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
      >
        <Copy className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        disabled={allLocked}
        onClick={() => boardStore.deleteSelected()}
        title="Delete"
        aria-label="Delete selection"
        className="flex h-7 w-7 items-center justify-center rounded-full text-rose-500 transition hover:scale-105 hover:bg-rose-50 disabled:opacity-35 dark:hover:bg-rose-500/15"
      >
        <Trash2 className="h-3.5 w-3.5" />
      </button>
    </div>
  );
};
