import React, { useRef } from 'react';
import { ArrowRight, FolderOpen } from 'lucide-react';
import { useFocusTrap } from '../hooks/useFocusTrap';

interface WelcomeScreenProps {
  open: boolean;
  onEnterBoard: () => void;
  onBrowseBoards: () => void;
  onStartBlank: () => void;
}

export const WelcomeScreen: React.FC<WelcomeScreenProps> = ({
  open,
  onEnterBoard,
  onBrowseBoards,
  onStartBlank,
}) => {
  const cardRef = useRef<HTMLDivElement | null>(null);
  useFocusTrap(cardRef, open);

  if (!open) return null;

  return (
    <div
      className="animate-backdrop fixed inset-0 z-50 flex items-center justify-center bg-[#F7F8FA]/80 p-6 backdrop-blur-md dark:bg-[#12151C]/80"
      role="dialog"
      aria-modal="true"
      aria-label="Welcome to SyncSpace"
    >
      <div
        ref={cardRef}
        className="animate-popover flex w-full max-w-sm flex-col items-center rounded-3xl border border-slate-200/80 bg-white/95 px-8 py-10 text-center shadow-2xl dark:border-slate-700/70 dark:bg-slate-900/95"
      >
        <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-600 text-white shadow-md">
          <svg viewBox="0 0 24 24" className="h-7 w-7" fill="none" aria-hidden="true">
            <rect x="4" y="4" width="7" height="7" rx="2" fill="currentColor" />
            <circle cx="17" cy="7.5" r="3.2" fill="#C7D2FE" />
            <path
              d="M4.8 17.6C7.3 14 10.6 14 13.1 17.6C14.7 19.6 16.9 19.6 19.2 16.2"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
          </svg>
        </div>

        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          SyncSpace
        </h1>
        <p className="mt-2 max-w-[260px] text-sm leading-relaxed text-slate-500 dark:text-slate-400">
          A calm space to sketch, organize ideas, and work together live.
        </p>

        <div className="mt-7 flex w-full flex-col gap-2.5">
          <button
            type="button"
            onClick={onEnterBoard}
            className="flex h-11 w-full items-center justify-center gap-2 rounded-2xl bg-indigo-600 px-5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 active:scale-[0.99]"
          >
            <span>Open board</span>
            <ArrowRight className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={onBrowseBoards}
            className="flex h-10 w-full items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white px-5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 active:scale-[0.99] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <FolderOpen className="h-4 w-4" />
            <span>Browse boards</span>
          </button>
        </div>

        <button
          type="button"
          onClick={onStartBlank}
          className="mt-4 text-xs font-medium text-slate-400 transition hover:text-slate-700 dark:hover:text-slate-200"
        >
          Start from a blank page
        </button>
      </div>
    </div>
  );
};
