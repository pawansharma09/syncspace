import React, { useEffect, useMemo, useRef } from 'react';
import { LayoutTemplate, X } from 'lucide-react';
import { BOARD_TEMPLATES, type TemplateDefinition } from '../constants/templates';
import { renderBoardThumbnail } from '../engine/renderer';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { boardStore } from '../store/boardStore';
import { useBoardStore } from '../store/useBoardStore';
import type { ThemeMode } from '../types/board';

interface TemplateGalleryModalProps {
  open: boolean;
  onClose: () => void;
  onCreated?: () => void;
}

const TemplatePreview: React.FC<{ template: TemplateDefinition; theme: ThemeMode }> = ({
  template,
  theme,
}) => {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const previewBoard = useMemo(() => template.build(), [template]);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    renderBoardThumbnail(canvas, previewBoard.elements, theme, 290, 148);
  }, [previewBoard, theme]);

  return (
    <canvas
      ref={ref}
      style={{ width: 290, height: 148 }}
      className="block h-[148px] w-full rounded-xl border border-slate-200/70 dark:border-slate-700/70"
      aria-hidden="true"
    />
  );
};

export const TemplateGalleryModal: React.FC<TemplateGalleryModalProps> = ({
  open,
  onClose,
  onCreated,
}) => {
  const { theme } = useBoardStore();
  const dialogRef = useRef<HTMLDivElement | null>(null);
  useFocusTrap(dialogRef, open);
  if (!open) return null;

  const handleUseTemplate = (template: TemplateDefinition) => {
    const doc = template.build();
    boardStore.createBoardFromDocument(doc, true);
    onClose();
    onCreated?.();
  };

  return (
    <div
      className="animate-backdrop fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Template gallery"
        className="animate-popover flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700/80 dark:bg-slate-900"
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-300">
              <LayoutTemplate className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Start from a template
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Pick a ready-made layout and make it your own
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-8 w-8 items-center justify-center rounded-xl text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="thin-scroll grid grid-cols-1 gap-4 overflow-y-auto p-6 sm:grid-cols-2 lg:grid-cols-3">
          {BOARD_TEMPLATES.map((tpl) => (
            <div
              key={tpl.id}
              onClick={() => handleUseTemplate(tpl)}
              className="group flex cursor-pointer flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-2.5 transition hover:border-indigo-300 hover:shadow-lg dark:border-slate-800 dark:bg-slate-900/90 dark:hover:border-indigo-500/50"
            >
              <TemplatePreview template={tpl} theme={theme} />
              <div className="mt-3 flex flex-1 flex-col px-1">
                <div className="mb-1 flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    {tpl.title}
                  </h3>
                  <span
                    style={{ color: tpl.accent, backgroundColor: `${tpl.accent}18` }}
                    className="rounded-full px-2 py-0.5 text-[10px] font-semibold"
                  >
                    {tpl.category}
                  </span>
                </div>
                <p className="mb-3 flex-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  {tpl.subtitle}
                </p>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleUseTemplate(tpl);
                  }}
                  className="h-8 w-full rounded-xl bg-slate-100 text-xs font-semibold text-slate-700 transition group-hover:bg-indigo-600 group-hover:text-white dark:bg-slate-800 dark:text-slate-200"
                >
                  Use template
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
