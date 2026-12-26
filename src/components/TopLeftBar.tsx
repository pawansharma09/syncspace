import React, { useEffect, useRef, useState } from 'react';
import { Home, Layers, LayoutTemplate } from 'lucide-react';
import { boardStore } from '../store/boardStore';
import { useBoardStore } from '../store/useBoardStore';

interface TopLeftBarProps {
  layersOpen: boolean;
  onToggleLayers: () => void;
  onOpenDashboard: () => void;
  onOpenTemplates: () => void;
}

export const TopLeftBar: React.FC<TopLeftBarProps> = ({
  layersOpen,
  onToggleLayers,
  onOpenDashboard,
  onOpenTemplates,
}) => {
  const { activeBoard } = useBoardStore();
  const [editing, setEditing] = useState(false);
  const [titleDraft, setTitleDraft] = useState(activeBoard.name);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setTitleDraft(activeBoard.name);
  }, [activeBoard.id, activeBoard.name]);

  useEffect(() => {
    if (editing && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [editing]);

  const commitTitle = () => {
    setEditing(false);
    boardStore.renameActiveBoard(titleDraft);
  };

  return (
    <div className="pointer-events-auto flex items-center gap-1 rounded-2xl border border-slate-200/80 bg-white/90 px-2 py-1.5 shadow-panel backdrop-blur-xl dark:border-slate-700/70 dark:bg-slate-900/90 dark:shadow-panel-dark">
      {/* Custom SyncSpace Logo Mark -> Dashboard */}
      <button
        type="button"
        onClick={onOpenDashboard}
        title="All boards dashboard"
        aria-label="Open all boards dashboard"
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm transition hover:bg-indigo-700 active:scale-95"
      >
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
      </button>

      <div className="hidden flex-col pl-1 leading-none sm:flex">
        <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
          SyncSpace
        </span>
        {editing ? (
          <input
            ref={inputRef}
            value={titleDraft}
            onChange={(e) => setTitleDraft(e.target.value)}
            onBlur={commitTitle}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === 'Enter') commitTitle();
              if (e.key === 'Escape') {
                setTitleDraft(activeBoard.name);
                setEditing(false);
              }
            }}
            maxLength={64}
            aria-label="Board title"
            className="w-36 rounded bg-slate-100 px-1 py-0.5 text-sm font-semibold text-slate-900 outline-none ring-2 ring-indigo-500/40 dark:bg-slate-800 dark:text-slate-100"
          />
        ) : (
          <button
            type="button"
            onClick={() => setEditing(true)}
            title="Click to rename page"
            aria-label={`Rename board ${activeBoard.name}`}
            className="max-w-[164px] truncate rounded px-0.5 text-left text-sm font-semibold text-slate-800 transition hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-slate-800"
          >
            {activeBoard.name}
          </button>
        )}
      </div>

      <span className="mx-0.5 hidden h-5 w-px bg-slate-200 dark:bg-slate-700 sm:block" />

      <button
        type="button"
        onClick={onOpenDashboard}
        title="All boards"
        aria-label="All boards"
        className="flex h-8 w-8 items-center justify-center rounded-xl text-slate-600 transition-all duration-150 hover:bg-slate-100 hover:text-slate-900 active:scale-95 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
      >
        <Home className="h-3.5 w-3.5" />
      </button>

      <button
        type="button"
        onClick={onOpenTemplates}
        title="Templates"
        aria-label="Open templates"
        className="flex h-8 w-8 items-center justify-center rounded-xl text-slate-600 transition-all duration-150 hover:bg-slate-100 hover:text-slate-900 active:scale-95 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
      >
        <LayoutTemplate className="h-3.5 w-3.5" />
      </button>

      <button
        type="button"
        onClick={onToggleLayers}
        title="Pages & Layers"
        aria-label="Toggle pages and layers"
        aria-pressed={layersOpen}
        className={`flex h-8 items-center gap-1 rounded-xl px-2 text-xs font-medium transition-all duration-150 active:scale-95 ${
          layersOpen
            ? 'bg-indigo-50 text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-300'
            : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
        }`}
      >
        <Layers className="h-3.5 w-3.5" />
        <span className="hidden xl:inline">Layers</span>
      </button>
    </div>
  );
};
