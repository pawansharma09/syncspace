import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Circle,
  Copy,
  Diamond,
  Eye,
  EyeOff,
  FileText,
  GripVertical,
  Highlighter,
  Layers,
  Lock,
  Minus,
  PanelLeftClose,
  PenTool,
  Plus,
  RectangleHorizontal,
  Square,
  StickyNote,
  Trash2,
  Type,
  Unlock,
} from 'lucide-react';
import { renderBoardThumbnail } from '../engine/renderer';
import { loadBoard } from '../storage/boardStorage';
import { boardStore } from '../store/boardStore';
import { useBoardStore } from '../store/useBoardStore';
import type { BoardElement, BoardMeta, ThemeMode } from '../types/board';

interface LayersPagesDrawerProps {
  open: boolean;
  onClose: () => void;
}

function getLayerLabel(el: BoardElement): string {
  if (el.layerName) return el.layerName;
  switch (el.type) {
    case 'sticky':
      return el.text.trim() ? `Note · ${el.text.trim().split('\n')[0].slice(0, 18)}` : 'Sticky Note';
    case 'text':
      return el.text.trim() ? el.text.trim().split('\n')[0].slice(0, 22) : 'Text box';
    case 'rectangle':
      return el.text?.trim() ? `Box · ${el.text.trim().split('\n')[0].slice(0, 18)}` : 'Rectangle';
    case 'roundedRect':
      return el.text?.trim()
        ? `Box · ${el.text.trim().split('\n')[0].slice(0, 18)}`
        : 'Rounded Box';
    case 'diamond':
      return el.text?.trim() ? `Decision · ${el.text.trim().split('\n')[0].slice(0, 14)}` : 'Diamond';
    case 'ellipse':
      return el.text?.trim() ? `Oval · ${el.text.trim().split('\n')[0].slice(0, 16)}` : 'Ellipse';
    case 'arrow':
      return el.routing === 'curved'
        ? 'Curved Arrow'
        : el.routing === 'orthogonal'
          ? 'Elbow Arrow'
          : 'Arrow';
    case 'line':
      return el.routing === 'curved'
        ? 'Curved Line'
        : el.routing === 'orthogonal'
          ? 'Elbow Line'
          : 'Line';
    case 'highlighter':
      return 'Highlighter';
    case 'pen':
      return 'Pen stroke';
  }
}

function LayerIcon({ type }: { type: BoardElement['type'] }) {
  const cls = 'h-3.5 w-3.5 shrink-0';
  switch (type) {
    case 'sticky':
      return <StickyNote className={cls} />;
    case 'text':
      return <Type className={cls} />;
    case 'rectangle':
      return <Square className={cls} />;
    case 'roundedRect':
      return <RectangleHorizontal className={cls} />;
    case 'diamond':
      return <Diamond className={cls} />;
    case 'ellipse':
      return <Circle className={cls} />;
    case 'arrow':
      return <ArrowUpRight className={cls} />;
    case 'line':
      return <Minus className={cls} />;
    case 'highlighter':
      return <Highlighter className={cls} />;
    case 'pen':
      return <PenTool className={cls} />;
  }
}

function formatRelativeTime(timestamp: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return new Date(timestamp).toLocaleDateString();
}

const PageThumbnail: React.FC<{
  meta: BoardMeta;
  isCurrent: boolean;
  liveElements: BoardElement[];
  theme: ThemeMode;
}> = ({ meta, isCurrent, liveElements, theme }) => {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const elements = isCurrent ? liveElements : loadBoard(meta.id)?.elements ?? [];
    renderBoardThumbnail(canvas, elements, theme, 212, 84);
  }, [meta.id, meta.updatedAt, isCurrent, liveElements, theme]);

  return (
    <canvas
      ref={ref}
      style={{ width: 212, height: 84 }}
      className="block w-full rounded-lg border border-slate-200/70 dark:border-slate-700/70"
      aria-hidden="true"
    />
  );
};

export const LayersPagesDrawer: React.FC<LayersPagesDrawerProps> = ({ open, onClose }) => {
  const { boards, activeBoard, selectedIds, theme } = useBoardStore();
  const [tab, setTab] = useState<'pages' | 'layers'>('layers');
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dropTargetId, setDropTargetId] = useState<string | null>(null);
  const [renamingLayerId, setRenamingLayerId] = useState<string | null>(null);
  const [renamingPageId, setRenamingPageId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  if (!open) return null;

  const sortedBoards = [...boards].sort((a, b) => b.updatedAt - a.updatedAt);
  // Show layers front-to-back (topmost layer at top of the list)
  const layersTopFirst = [...activeBoard.elements].reverse();

  const handleDropOnLayer = (targetId: string) => {
    if (!draggingId || draggingId === targetId) {
      setDraggingId(null);
      setDropTargetId(null);
      return;
    }
    const elements = activeBoard.elements;
    const targetIdx = elements.findIndex((e) => e.id === targetId);
    if (targetIdx >= 0) {
      boardStore.moveLayerToIndex(draggingId, targetIdx);
    }
    setDraggingId(null);
    setDropTargetId(null);
  };

  return (
    <>
      {/* Mobile tap-to-close backdrop */}
      <div
        className="animate-backdrop fixed inset-0 z-20 bg-slate-950/25 md:hidden"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        aria-label="Pages and layers"
        className="animate-sheet pointer-events-auto relative z-30 flex max-h-[58vh] w-full flex-col overflow-hidden rounded-t-3xl border border-slate-200/80 bg-white/95 shadow-2xl backdrop-blur-xl dark:border-slate-700/70 dark:bg-slate-900/95 dark:shadow-panel-dark md:max-h-[calc(100vh-148px)] md:w-64 md:rounded-2xl md:shadow-panel"
      >
        {/* Mobile grab handle */}
        <div className="flex justify-center pt-2 md:hidden" aria-hidden="true">
          <span className="h-1 w-10 rounded-full bg-slate-300 dark:bg-slate-700" />
        </div>
        {/* Tabs header */}
        <div className="flex items-center justify-between border-b border-slate-100 p-2 dark:border-slate-800">
          <div
            role="tablist"
            aria-label="Pages and layers"
            className="grid flex-1 grid-cols-2 gap-1 rounded-xl bg-slate-100 p-0.5 dark:bg-slate-800"
          >
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'pages'}
              onClick={() => setTab('pages')}
              className={`flex h-7 items-center justify-center gap-1 rounded-lg text-[11px] font-semibold transition-all duration-150 ${
                tab === 'pages'
                  ? 'bg-white text-indigo-600 shadow-sm dark:bg-slate-700 dark:text-indigo-300'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
              }`}
            >
              <FileText className="h-3.5 w-3.5" />
              Pages
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'layers'}
              onClick={() => setTab('layers')}
              className={`flex h-7 items-center justify-center gap-1 rounded-lg text-[11px] font-semibold transition-all duration-150 ${
                tab === 'layers'
                  ? 'bg-white text-indigo-600 shadow-sm dark:bg-slate-700 dark:text-indigo-300'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              Layers
            </button>
          </div>
        <button
          type="button"
          onClick={onClose}
          title="Collapse panel"
          aria-label="Collapse panel"
          className="ml-1.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
        >
          <PanelLeftClose className="h-4 w-4" />
        </button>
      </div>

      {/* Pages tab */}
      {tab === 'pages' && (
        <>
          <div className="p-2.5 pb-1">
            <button
              type="button"
              onClick={() => boardStore.createNewBoard()}
              className="flex h-8 w-full items-center justify-center gap-1.5 rounded-xl bg-indigo-600 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-700 active:scale-[0.99]"
            >
              <Plus className="h-3.5 w-3.5" />
              New page
            </button>
          </div>
          <div className="thin-scroll flex-1 space-y-2 overflow-y-auto p-2.5">
            {sortedBoards.map((meta) => {
              const isCurrent = meta.id === activeBoard.id;
              return (
                <div
                  key={meta.id}
                  onClick={() => boardStore.switchBoard(meta.id)}
                  className={`group cursor-pointer rounded-xl border p-2 transition ${
                    isCurrent
                      ? 'border-indigo-400 bg-indigo-50/70 ring-1 ring-indigo-300/60 dark:border-indigo-500/60 dark:bg-indigo-500/15'
                      : 'border-slate-200/80 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <PageThumbnail
                    meta={meta}
                    isCurrent={isCurrent}
                    liveElements={activeBoard.elements}
                    theme={theme}
                  />
                  <div className="mt-1.5 flex items-center justify-between gap-1">
                    {renamingPageId === meta.id ? (
                      <input
                        autoFocus
                        value={renameDraft}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => setRenameDraft(e.target.value)}
                        onBlur={() => {
                          boardStore.renameBoardById(meta.id, renameDraft);
                          setRenamingPageId(null);
                        }}
                        onKeyDown={(e) => {
                          e.stopPropagation();
                          if (e.key === 'Enter') {
                            boardStore.renameBoardById(meta.id, renameDraft);
                            setRenamingPageId(null);
                          }
                          if (e.key === 'Escape') setRenamingPageId(null);
                        }}
                        className="w-full rounded bg-white px-1.5 py-0.5 text-xs font-semibold text-slate-900 outline-none ring-2 ring-indigo-500/40 dark:bg-slate-900 dark:text-white"
                      />
                    ) : (
                      <div
                        className="min-w-0 flex-1"
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          setRenameDraft(meta.name);
                          setRenamingPageId(meta.id);
                        }}
                        title="Double-click to rename"
                      >
                        <p className="truncate text-xs font-semibold text-slate-800 dark:text-slate-100">
                          {meta.name}
                        </p>
                        <p className="text-[10px] text-slate-500 dark:text-slate-400">
                          {meta.elementCount} items · {formatRelativeTime(meta.updatedAt)}
                        </p>
                      </div>
                    )}
                    <div
                      className="flex items-center gap-0.5 opacity-100 sm:opacity-0 sm:group-hover:opacity-100"
                      onClick={(e) => e.stopPropagation()}
                    >
                        <button
                          type="button"
                          title="Duplicate page"
                          aria-label={`Duplicate page ${meta.name}`}
                          onClick={() => boardStore.duplicateBoard(meta.id)}
                          className="flex h-6 w-6 items-center justify-center rounded-md text-slate-500 hover:bg-white hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-700"
                        >
                          <Copy className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          title="Remove page"
                          aria-label={`Remove page ${meta.name}`}
                          onClick={() => boardStore.deleteBoardById(meta.id)}
                          className="flex h-6 w-6 items-center justify-center rounded-md text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:text-slate-400 dark:hover:bg-rose-500/15"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* Layers tab */}
      {tab === 'layers' && (
        <div className="thin-scroll flex-1 overflow-y-auto p-2">
          {layersTopFirst.length === 0 ? (
            <div className="flex flex-col items-center rounded-xl border border-dashed border-slate-200 bg-slate-50/60 px-4 py-8 text-center dark:border-slate-800 dark:bg-slate-800/30">
              <Layers className="mb-2 h-5 w-5 text-slate-300 dark:text-slate-600" />
              <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                Your board is fresh
              </p>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-400 dark:text-slate-500">
                Draw a sketch or drop a sticky note to manage layers here.
              </p>
            </div>
          ) : (
            <div className="space-y-0.5">
              {layersTopFirst.map((el) => {
                const isSelected = selectedIds.includes(el.id);
                const isDropTarget = dropTargetId === el.id && draggingId !== el.id;
                const label = getLayerLabel(el);

                return (
                  <div
                    key={el.id}
                    draggable={renamingLayerId !== el.id}
                    onDragStart={(e) => {
                      setDraggingId(el.id);
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.setData('text/plain', el.id);
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'move';
                      if (dropTargetId !== el.id) setDropTargetId(el.id);
                    }}
                    onDragLeave={() => {
                      if (dropTargetId === el.id) setDropTargetId(null);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      handleDropOnLayer(el.id);
                    }}
                    onDragEnd={() => {
                      setDraggingId(null);
                      setDropTargetId(null);
                    }}
                    onClick={(e) => {
                      if (el.hidden) return;
                      if (e.shiftKey) {
                        const set = new Set(selectedIds);
                        if (set.has(el.id)) set.delete(el.id);
                        else set.add(el.id);
                        boardStore.setSelectedIds(Array.from(set), true);
                      } else {
                        boardStore.setSelectedIds([el.id], true);
                      }
                    }}
                    className={`group relative flex cursor-pointer items-center gap-1.5 rounded-xl px-1.5 py-1.5 text-xs transition ${
                      isDropTarget ? 'border-t-2 border-indigo-500' : 'border-t-2 border-transparent'
                    } ${
                      isSelected
                        ? 'bg-indigo-50 font-semibold text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-200'
                        : 'text-slate-700 hover:bg-slate-100/80 dark:text-slate-200 dark:hover:bg-slate-800/70'
                    } ${el.hidden ? 'opacity-45' : ''} ${draggingId === el.id ? 'opacity-40' : ''}`}
                  >
                    <GripVertical className="h-3 w-3 shrink-0 cursor-grab text-slate-300 group-hover:text-slate-500 dark:text-slate-600" />
                    <span className={isSelected ? 'text-indigo-600 dark:text-indigo-300' : 'text-slate-400'}>
                      <LayerIcon type={el.type} />
                    </span>

                    {renamingLayerId === el.id ? (
                      <input
                        autoFocus
                        value={renameDraft}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => setRenameDraft(e.target.value)}
                        onBlur={() => {
                          boardStore.renameLayerById(el.id, renameDraft);
                          setRenamingLayerId(null);
                        }}
                        onKeyDown={(e) => {
                          e.stopPropagation();
                          if (e.key === 'Enter') {
                            boardStore.renameLayerById(el.id, renameDraft);
                            setRenamingLayerId(null);
                          }
                          if (e.key === 'Escape') setRenamingLayerId(null);
                        }}
                        className="min-w-0 flex-1 rounded bg-white px-1 py-0.5 text-xs text-slate-900 outline-none ring-2 ring-indigo-500/40 dark:bg-slate-900 dark:text-white"
                      />
                    ) : (
                      <span
                        className="min-w-0 flex-1 truncate text-[11px]"
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          setRenameDraft(label);
                          setRenamingLayerId(el.id);
                        }}
                        title="Double-click to rename"
                      >
                        {label}
                      </span>
                    )}

                    {el.groupId && (
                      <span
                        title="Part of a group"
                        className="h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-400"
                      />
                    )}

                    <div
                      className="flex shrink-0 items-center gap-0.5"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => boardStore.toggleLockById(el.id)}
                        title={el.locked ? 'Unlock' : 'Lock'}
                        aria-label={el.locked ? 'Unlock layer' : 'Lock layer'}
                        className={`flex h-6 w-6 items-center justify-center rounded-md transition ${
                          el.locked
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-slate-400 opacity-0 hover:bg-white hover:text-slate-700 group-hover:opacity-100 dark:hover:bg-slate-700'
                        }`}
                      >
                        {el.locked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => boardStore.toggleVisibilityById(el.id)}
                        title={el.hidden ? 'Show' : 'Hide'}
                        aria-label={el.hidden ? 'Show layer' : 'Hide layer'}
                        className={`flex h-6 w-6 items-center justify-center rounded-md transition ${
                          el.hidden
                            ? 'text-slate-600 dark:text-slate-300'
                            : 'text-slate-400 opacity-0 hover:bg-white hover:text-slate-700 group-hover:opacity-100 dark:hover:bg-slate-700'
                        }`}
                      >
                        {el.hidden ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
      </aside>
    </>
  );
};
