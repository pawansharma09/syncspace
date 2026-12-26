import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Copy,
  FileDown,
  FileUp,
  LayoutTemplate,
  Moon,
  Plus,
  Search,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import { renderBoardThumbnail } from '../engine/renderer';
import { loadBoard } from '../storage/boardStorage';
import { downloadBoardBackup, readBackupFile } from '../storage/shareCodec';
import { boardStore } from '../store/boardStore';
import { useBoardStore } from '../store/useBoardStore';
import type { BoardDocument, BoardMeta, ThemeMode } from '../types/board';

interface DashboardViewProps {
  open: boolean;
  onClose: () => void;
  onOpenTemplates: () => void;
}

type SortKey = 'recent' | 'name' | 'items';

const BoardCardThumb: React.FC<{
  meta: BoardMeta;
  isCurrent: boolean;
  liveElements: BoardDocument['elements'];
  theme: ThemeMode;
}> = ({ meta, isCurrent, liveElements, theme }) => {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const elements = isCurrent ? liveElements : loadBoard(meta.id)?.elements ?? [];
    renderBoardThumbnail(canvas, elements, theme, 320, 168);
  }, [meta.id, meta.updatedAt, isCurrent, liveElements, theme]);

  return (
    <canvas
      ref={ref}
      style={{ width: 320, height: 168 }}
      className="block h-[168px] w-full rounded-xl border border-slate-200/70 dark:border-slate-700/70"
      aria-hidden="true"
    />
  );
};

function formatRelativeTime(timestamp: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) return `${diffDay}d ago`;
  return new Date(timestamp).toLocaleDateString();
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  open,
  onClose,
  onOpenTemplates,
}) => {
  const { boards, activeBoard, theme } = useBoardStore();
  const [query, setQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortKey>('recent');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? boards.filter((b) => b.name.toLowerCase().includes(q))
      : [...boards];
    list.sort((a, b) => {
      if (sortBy === 'name') return a.name.localeCompare(b.name);
      if (sortBy === 'items') return b.elementCount - a.elementCount;
      return b.updatedAt - a.updatedAt;
    });
    return list;
  }, [boards, query, sortBy]);

  if (!open) return null;

  const themeMeta =
    theme === 'light'
      ? { icon: <Sun className="h-4 w-4" />, label: 'Light look — switch to Warm Paper' }
      : theme === 'paper'
        ? { icon: <BookOpen className="h-4 w-4" />, label: 'Warm Paper look — switch to Dark' }
        : { icon: <Moon className="h-4 w-4" />, label: 'Dark look — switch to Light' };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setRestoreError(null);
    try {
      const parsed = await readBackupFile(file);
      if (parsed.kind === 'workspace') {
        boardStore.importWorkspaceBackup({
          boards: parsed.boards,
          activeBoardId: parsed.activeBoardId,
          preferences: parsed.preferences,
        });
      } else {
        boardStore.importBoard(parsed.board);
      }
      onClose();
    } catch (err) {
      setRestoreError(
        err instanceof Error
          ? err.message
          : 'Could not open that backup file. Please try again.',
      );
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="All boards"
      className="animate-backdrop fixed inset-0 z-40 flex flex-col bg-[#F7F8FA] text-slate-900 dark:bg-[#12151C] dark:text-slate-100"
    >
      {/* Top Header */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 bg-white/90 px-5 py-3.5 backdrop-blur-xl dark:border-slate-800 dark:bg-slate-900/90">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to board</span>
          </button>
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" aria-hidden="true">
                <rect x="4" y="4" width="7" height="7" rx="2" fill="currentColor" />
                <circle cx="17" cy="7.5" r="3.2" fill="#C7D2FE" />
                <path
                  d="M4.8 17.6C7.3 14 10.6 14 13.1 17.6C14.7 19.6 16.9 19.6 19.2 16.2"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                />
              </svg>
            </span>
            <div>
              <h1 className="text-sm font-bold leading-none">SyncSpace Boards</h1>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                All changes saved automatically on this device
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => boardStore.toggleTheme()}
            title={themeMeta.label}
            aria-label={themeMeta.label}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 text-slate-600 transition-all duration-150 hover:bg-slate-100 active:scale-95 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            {themeMeta.icon}
          </button>
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <FileUp className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Restore backup</span>
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".syncspace,.syncspace-workspace"
            onChange={handleRestoreFile}
            className="hidden"
          />
          <button
            type="button"
            onClick={onOpenTemplates}
            className="flex h-9 items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100 dark:border-indigo-500/40 dark:bg-indigo-500/15 dark:text-indigo-300"
          >
            <LayoutTemplate className="h-3.5 w-3.5" />
            <span>Templates</span>
          </button>
          <button
            type="button"
            onClick={() => {
              boardStore.createNewBoard();
              onClose();
            }}
            className="flex h-9 items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-700 active:scale-[0.98]"
          >
            <Plus className="h-4 w-4" />
            <span>New board</span>
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="thin-scroll flex-1 overflow-y-auto px-5 py-6">
        <div className="mx-auto max-w-6xl">
          {/* Search & Sort Controls */}
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 sm:max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => e.stopPropagation()}
                placeholder="Search your boards..."
                className="h-9 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-8 text-xs font-medium text-slate-800 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {filtered.length} {filtered.length === 1 ? 'board' : 'boards'}
              </span>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortKey)}
                aria-label="Sort boards"
                className="h-9 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                <option value="recent">Recently edited</option>
                <option value="name">Name (A–Z)</option>
                <option value="items">Most items</option>
              </select>
            </div>
          </div>

          {restoreError && (
            <p className="mb-4 rounded-xl bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-700 dark:bg-rose-500/15 dark:text-rose-300">
              {restoreError}
            </p>
          )}

          {filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-slate-300 bg-white/60 py-16 text-center dark:border-slate-700 dark:bg-slate-900/40">
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                No boards match "{query}"
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Try a different search or start from a template.
              </p>
              <button
                type="button"
                onClick={() => setQuery('')}
                className="mt-4 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
              >
                Show all boards
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {filtered.map((meta) => {
                const isCurrent = meta.id === activeBoard.id;
                const confirmingDelete = confirmDeleteId === meta.id;

                return (
                  <div
                    key={meta.id}
                    onClick={() => {
                      boardStore.switchBoard(meta.id);
                      onClose();
                    }}
                    className={`group flex cursor-pointer flex-col overflow-hidden rounded-2xl border bg-white p-2.5 transition hover:shadow-lg dark:bg-slate-900 ${
                      isCurrent
                        ? 'border-indigo-400 ring-1 ring-indigo-300/60 dark:border-indigo-500/60'
                        : 'border-slate-200/80 hover:border-indigo-300 dark:border-slate-800 dark:hover:border-indigo-500/40'
                    }`}
                  >
                    <div className="relative">
                      <BoardCardThumb
                        meta={meta}
                        isCurrent={isCurrent}
                        liveElements={activeBoard.elements}
                        theme={theme}
                      />
                      {isCurrent && (
                        <span className="absolute left-2 top-2 rounded-full bg-indigo-600 px-2 py-0.5 text-[10px] font-semibold text-white shadow-sm">
                          Open
                        </span>
                      )}
                    </div>

                    <div className="mt-2.5 flex items-start justify-between gap-2 px-1">
                      <div className="min-w-0 flex-1">
                        {renamingId === meta.id ? (
                          <input
                            autoFocus
                            value={renameDraft}
                            onClick={(e) => e.stopPropagation()}
                            onChange={(e) => setRenameDraft(e.target.value)}
                            onBlur={() => {
                              boardStore.renameBoardById(meta.id, renameDraft);
                              setRenamingId(null);
                            }}
                            onKeyDown={(e) => {
                              e.stopPropagation();
                              if (e.key === 'Enter') {
                                boardStore.renameBoardById(meta.id, renameDraft);
                                setRenamingId(null);
                              }
                              if (e.key === 'Escape') setRenamingId(null);
                            }}
                            className="w-full rounded bg-slate-100 px-1.5 py-0.5 text-sm font-semibold text-slate-900 outline-none ring-2 ring-indigo-500/40 dark:bg-slate-800 dark:text-white"
                          />
                        ) : (
                          <h3
                            onDoubleClick={(e) => {
                              e.stopPropagation();
                              setRenameDraft(meta.name);
                              setRenamingId(meta.id);
                            }}
                            title="Double-click to rename"
                            className="truncate text-sm font-bold text-slate-800 dark:text-slate-100"
                          >
                            {meta.name}
                          </h3>
                        )}
                        <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                          {meta.elementCount} {meta.elementCount === 1 ? 'item' : 'items'} ·{' '}
                          {formatRelativeTime(meta.updatedAt)}
                        </p>
                      </div>

                      <div
                        className="flex shrink-0 items-center gap-0.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {confirmingDelete ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="rounded-lg px-2 py-1 text-[10px] font-medium text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                boardStore.deleteBoardById(meta.id);
                                setConfirmDeleteId(null);
                              }}
                              className="rounded-lg bg-rose-600 px-2 py-1 text-[10px] font-semibold text-white hover:bg-rose-700"
                            >
                              Delete
                            </button>
                          </div>
                        ) : (
                          <>
                            <button
                              type="button"
                              title="Duplicate board"
                              aria-label={`Duplicate ${meta.name}`}
                              onClick={() => boardStore.duplicateBoard(meta.id)}
                              className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-800 dark:hover:bg-slate-800 dark:hover:text-white"
                            >
                              <Copy className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              title="Save backup"
                              aria-label={`Save backup of ${meta.name}`}
                              onClick={() => {
                                const doc = isCurrent ? activeBoard : loadBoard(meta.id);
                                if (doc) {
                                  downloadBoardBackup(doc);
                                  boardStore.showToast('Saved backup copy');
                                }
                              }}
                              className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-800 dark:hover:bg-slate-800 dark:hover:text-white"
                            >
                              <FileDown className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              title="Delete board"
                              aria-label={`Delete ${meta.name}`}
                              onClick={() => setConfirmDeleteId(meta.id)}
                              className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/15"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </main>
    </div>
  );
};
