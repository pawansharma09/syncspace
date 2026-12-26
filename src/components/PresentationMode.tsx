import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Moon,
  Sun,
  X,
} from 'lucide-react';
import { fitRectInViewport } from '../engine/camera';
import { getElementsBoundsRect, makeElementMap } from '../engine/geometry';
import { drawBackground, renderElement } from '../engine/renderer';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { loadBoard } from '../storage/boardStorage';
import { boardStore } from '../store/boardStore';
import { useBoardStore } from '../store/useBoardStore';
import type { BoardDocument } from '../types/board';

interface PresentationModeProps {
  open: boolean;
  onClose: () => void;
}

export const PresentationMode: React.FC<PresentationModeProps> = ({ open, onClose }) => {
  const { boards, activeBoard, theme } = useBoardStore();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const slides: BoardDocument[] = useMemo(() => {
    if (!open) return [];
    const sortedMeta = [...boards].sort((a, b) => a.createdAt - b.createdAt);
    const out: BoardDocument[] = [];
    for (const meta of sortedMeta) {
      const doc = meta.id === activeBoard.id ? activeBoard : loadBoard(meta.id);
      if (doc) out.push(doc);
    }
    return out.length > 0 ? out : [activeBoard];
  }, [open, boards, activeBoard]);

  const [index, setIndex] = useState(0);

  useFocusTrap(containerRef, open);

  useEffect(() => {
    if (!open) return;
    const found = slides.findIndex((s) => s.id === activeBoard.id);
    setIndex(found >= 0 ? found : 0);
  }, [open, activeBoard.id]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') {
        e.preventDefault();
        setIndex((i) => Math.min(slides.length - 1, i + 1));
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        setIndex((i) => Math.max(0, i - 1));
      } else if (e.key === 'Home') {
        e.preventDefault();
        setIndex(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        setIndex(slides.length - 1);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, slides.length, onClose]);

  const currentSlide = slides[Math.min(index, Math.max(0, slides.length - 1))];

  useEffect(() => {
    if (!open || !currentSlide) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    let rafId: number | null = null;
    const renderSlide = () => {
      const rect = canvas.getBoundingClientRect();
      const w = Math.max(1, Math.round(rect.width));
      const h = Math.max(1, Math.round(rect.height));
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);

      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const visibleEls = currentSlide.elements.filter((e) => !e.hidden);
      const byId = makeElementMap(visibleEls);
      const bounds = getElementsBoundsRect(visibleEls, byId, false);
      const cam = bounds
        ? fitRectInViewport(bounds, w, h, 88, 1.4)
        : { x: 0, y: 0, zoom: 1 };

      drawBackground(ctx, w, h, cam, currentSlide.background, theme);

      ctx.save();
      ctx.translate(w / 2, h / 2);
      ctx.scale(cam.zoom, cam.zoom);
      ctx.translate(-cam.x, -cam.y);
      for (let i = 0; i < visibleEls.length; i++) {
        renderElement(ctx, visibleEls[i], theme, { elementsById: byId });
      }
      ctx.restore();
    };

    const scheduleSlide = () => {
      if (rafId !== null) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        renderSlide();
      });
    };

    scheduleSlide();
    window.addEventListener('resize', scheduleSlide);
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      window.removeEventListener('resize', scheduleSlide);
    };
  }, [open, currentSlide, theme]);

  if (!open || !currentSlide) return null;

  const ThemeIcon =
    theme === 'light' ? Sun : theme === 'paper' ? BookOpen : Moon;

  return (
    <div
      ref={containerRef}
      role="dialog"
      aria-modal="true"
      aria-label="Presentation mode"
      className="animate-backdrop fixed inset-0 z-50 flex flex-col bg-[#F7F8FA] text-slate-900 dark:bg-[#12151C] dark:text-slate-100"
    >
      {/* Crisp full-screen stage */}
      <div
        key={currentSlide.id}
        className="animate-slide relative flex-1 overflow-hidden"
        onClick={(e) => {
          const mid = window.innerWidth / 2;
          if (e.clientX > mid && index < slides.length - 1) setIndex(index + 1);
          else if (e.clientX <= mid && index > 0) setIndex(index - 1);
        }}
      >
        <canvas ref={canvasRef} className="block h-full w-full" aria-label={currentSlide.name} />
        {currentSlide.elements.filter((e) => !e.hidden).length === 0 && (
          <div className="pointer-events-none fixed inset-0 flex items-center justify-center">
            <p className="rounded-2xl bg-white/80 px-5 py-3 text-sm font-medium text-slate-500 backdrop-blur dark:bg-slate-900/80 dark:text-slate-400">
              This page is blank
            </p>
          </div>
        )}
      </div>

      {/* Floating bottom presentation controls */}
      <div className="pointer-events-none fixed inset-x-0 bottom-5 z-10 flex justify-center px-4 pb-[env(safe-area-inset-bottom)]">
        <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-2 rounded-2xl border border-slate-200/80 bg-white/95 px-3 py-2 shadow-panel backdrop-blur-xl dark:border-slate-700/70 dark:bg-slate-900/95 dark:shadow-panel-dark">
          <button
            type="button"
            disabled={index === 0}
            onClick={() => setIndex((i) => Math.max(0, i - 1))}
            aria-label="Previous page"
            className="flex h-8 w-8 items-center justify-center rounded-xl text-slate-700 transition hover:bg-slate-100 disabled:opacity-30 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>

          <div className="flex min-w-[140px] flex-col items-center px-2 text-center">
            <span className="max-w-[200px] truncate text-xs font-bold text-slate-800 dark:text-slate-100">
              {currentSlide.name}
            </span>
            <div className="mt-1 flex items-center gap-1.5">
              {slides.length <= 8 ? (
                slides.map((s, idx) => (
                  <button
                    key={s.id}
                    type="button"
                    aria-label={`Go to page ${idx + 1}: ${s.name}`}
                    onClick={() => setIndex(idx)}
                    className={`h-1.5 rounded-full transition-all ${
                      idx === index
                        ? 'w-5 bg-indigo-600'
                        : 'w-1.5 bg-slate-300 hover:bg-slate-400 dark:bg-slate-600'
                    }`}
                  />
                ))
              ) : (
                <span className="text-[11px] font-semibold tabular-nums text-slate-500">
                  {index + 1} / {slides.length}
                </span>
              )}
            </div>
          </div>

          <button
            type="button"
            disabled={index >= slides.length - 1}
            onClick={() => setIndex((i) => Math.min(slides.length - 1, i + 1))}
            aria-label="Next page"
            className="flex h-8 w-8 items-center justify-center rounded-xl text-slate-700 transition hover:bg-slate-100 disabled:opacity-30 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <ChevronRight className="h-4 w-4" />
          </button>

          <span className="hidden h-5 w-px bg-slate-200 dark:bg-slate-700 sm:block" />

          <div className="hidden items-center gap-1 text-[10px] font-semibold text-slate-400 sm:flex">
            <kbd className="rounded border border-slate-200 bg-slate-50 px-1 py-0.5 dark:border-slate-700 dark:bg-slate-800">
              ←
            </kbd>
            <kbd className="rounded border border-slate-200 bg-slate-50 px-1 py-0.5 dark:border-slate-700 dark:bg-slate-800">
              →
            </kbd>
            <span className="mx-1">·</span>
            <kbd className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 dark:border-slate-700 dark:bg-slate-800">
              Esc
            </kbd>
          </div>

          <span className="h-5 w-px bg-slate-200 dark:bg-slate-700" />

          <button
            type="button"
            onClick={() => boardStore.toggleTheme()}
            aria-label="Switch theme look"
            title="Switch Light, Warm Paper, or Dark look"
            className="flex h-8 w-8 items-center justify-center rounded-xl text-slate-600 transition hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <ThemeIcon className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Exit presentation"
            className="flex h-8 items-center gap-1 rounded-xl bg-slate-900 px-2.5 text-xs font-semibold text-white transition hover:bg-slate-800 dark:bg-white dark:text-slate-900"
          >
            <X className="h-3.5 w-3.5" />
            <span>Exit</span>
          </button>
        </div>
      </div>
    </div>
  );
};
