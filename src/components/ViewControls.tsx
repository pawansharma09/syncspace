import React from 'react';
import {
  Grid3X3,
  HelpCircle,
  Maximize2,
  Minus,
  MoreHorizontal,
  Plus,
  Square,
} from 'lucide-react';
import { MAX_ZOOM, MIN_ZOOM } from '../engine/camera';
import type { CanvasInteractionController } from '../engine/interactionController';
import { boardStore } from '../store/boardStore';
import { useBoardStore } from '../store/useBoardStore';
import type { BackgroundStyle } from '../types/board';

interface ViewControlsProps {
  controllerRef: React.MutableRefObject<CanvasInteractionController | null>;
  onOpenShortcuts: () => void;
}

const BG_OPTIONS: { id: BackgroundStyle; label: string; icon: React.ReactNode }[] = [
  { id: 'dots', label: 'Dots', icon: <MoreHorizontal className="h-3.5 w-3.5" /> },
  { id: 'grid', label: 'Grid', icon: <Grid3X3 className="h-3.5 w-3.5" /> },
  { id: 'blank', label: 'Blank', icon: <Square className="h-3 w-3" /> },
];

export const ViewControls: React.FC<ViewControlsProps> = ({
  controllerRef,
  onOpenShortcuts,
}) => {
  const { activeBoard } = useBoardStore();
  const zoomPct = Math.round(activeBoard.camera.zoom * 100);

  return (
    <div className="pointer-events-auto flex items-center gap-1 rounded-2xl border border-slate-200/80 bg-white/90 p-1 shadow-panel backdrop-blur-xl dark:border-slate-700/70 dark:bg-slate-900/90 dark:shadow-panel-dark">
      {/* Background toggles */}
      <div
        role="group"
        aria-label="Background pattern"
        className="hidden items-center rounded-xl bg-slate-100/80 p-0.5 dark:bg-slate-800/80 sm:flex"
      >
        {BG_OPTIONS.map((opt) => {
          const active = activeBoard.background === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              title={`${opt.label} background (G)`}
              aria-label={`${opt.label} background`}
              aria-pressed={active}
              onClick={() => boardStore.setBackground(opt.id)}
              className={`flex h-7 items-center gap-1 rounded-lg px-2 text-[11px] font-medium transition-all duration-150 active:scale-95 ${
                active
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              {opt.icon}
              <span className="hidden lg:inline">{opt.label}</span>
            </button>
          );
        })}
      </div>

      {/* Mobile compact bg cycler */}
      <button
        type="button"
        onClick={() => boardStore.cycleBackground()}
        title="Switch background pattern"
        aria-label="Switch background pattern"
        className="flex h-8 w-8 items-center justify-center rounded-xl text-slate-600 transition-all duration-150 hover:bg-slate-100 active:scale-95 dark:text-slate-300 dark:hover:bg-slate-800 sm:hidden"
      >
        <Grid3X3 className="h-4 w-4" />
      </button>

      <span className="mx-0.5 h-5 w-px bg-slate-200 dark:bg-slate-700" />

      {/* Zoom controls (10% - 400%) */}
      <button
        type="button"
        onClick={() => controllerRef.current?.zoomByFactor(0.82)}
        disabled={activeBoard.camera.zoom <= MIN_ZOOM + 0.001}
        title="Zoom out"
        aria-label="Zoom out"
        className="flex h-8 w-7 items-center justify-center rounded-xl text-slate-600 transition-all duration-150 hover:bg-slate-100 active:scale-90 disabled:opacity-35 dark:text-slate-300 dark:hover:bg-slate-800"
      >
        <Minus className="h-3.5 w-3.5" />
      </button>

      <button
        type="button"
        onClick={() => controllerRef.current?.resetZoom()}
        title="Reset zoom to 100%"
        aria-label={`Zoom level ${zoomPct}%, click to reset to 100%`}
        className="h-8 min-w-[46px] rounded-xl px-1 text-center text-xs font-semibold tabular-nums text-slate-700 transition-all duration-150 hover:bg-slate-100 active:scale-95 dark:text-slate-200 dark:hover:bg-slate-800"
      >
        {zoomPct}%
      </button>

      <button
        type="button"
        onClick={() => controllerRef.current?.zoomByFactor(1.22)}
        disabled={activeBoard.camera.zoom >= MAX_ZOOM - 0.001}
        title="Zoom in"
        aria-label="Zoom in"
        className="flex h-8 w-7 items-center justify-center rounded-xl text-slate-600 transition-all duration-150 hover:bg-slate-100 active:scale-90 disabled:opacity-35 dark:text-slate-300 dark:hover:bg-slate-800"
      >
        <Plus className="h-3.5 w-3.5" />
      </button>

      <button
        type="button"
        onClick={() => controllerRef.current?.fitAllToView(true)}
        title="Fit everything in view (Shift+1)"
        aria-label="Fit everything in view"
        className="flex h-8 w-8 items-center justify-center rounded-xl text-slate-600 transition-all duration-150 hover:bg-slate-100 hover:text-slate-900 active:scale-95 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
      >
        <Maximize2 className="h-3.5 w-3.5" />
      </button>

      <span className="mx-0.5 hidden h-5 w-px bg-slate-200 dark:bg-slate-700 sm:block" />

      <button
        type="button"
        onClick={onOpenShortcuts}
        title="Keyboard shortcuts (?)"
        aria-label="Keyboard shortcuts"
        className="hidden h-8 w-8 items-center justify-center rounded-xl text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white sm:flex"
      >
        <HelpCircle className="h-4 w-4" />
      </button>
    </div>
  );
};
