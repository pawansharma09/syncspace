import React from 'react';
import {
  AlignCenter,
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignHorizontalDistributeCenter,
  AlignLeft,
  AlignRight,
  AlignStartHorizontal,
  AlignStartVertical,
  AlignVerticalDistributeCenter,
  ArrowDown,
  ArrowDownToLine,
  ArrowUp,
  ArrowUpToLine,
  Bold,
  BookOpen,
  Copy,
  Group,
  Lock,
  Moon,
  PanelRightClose,
  Sun,
  Trash2,
  Ungroup,
  Unlock,
} from 'lucide-react';
import {
  SHAPE_FILL_COLORS,
  STICKY_THEMES,
  STICKY_THEME_LIST,
  STROKE_COLORS,
} from '../constants/palette';
import { boardStore } from '../store/boardStore';
import { useBoardStore } from '../store/useBoardStore';
import type {
  AlignMode,
  ArrowTip,
  BackgroundStyle,
  BoardElement,
  ConnectorRouting,
  DistributeMode,
  FontFamily,
  StickyThemeId,
  StrokeStyle,
  TextAlign,
  ThemeMode,
} from '../types/board';

interface InspectorPanelProps {
  open: boolean;
  onClose: () => void;
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <h3 className="mb-2 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
      {children}
    </h3>
  );
}

function ColorSwatch({
  color,
  active,
  title,
  isNone,
  onClick,
}: {
  color: string;
  active: boolean;
  title: string;
  isNone?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      onClick={onClick}
      style={isNone ? undefined : { backgroundColor: color }}
      className={`relative h-5 w-5 shrink-0 rounded-full border transition hover:scale-110 ${
        isNone
          ? 'border-slate-300 bg-white dark:border-slate-600 dark:bg-slate-800'
          : 'border-black/15 dark:border-white/20'
      } ${active ? 'ring-2 ring-indigo-500 ring-offset-2 dark:ring-offset-slate-900' : ''}`}
    >
      {isNone && (
        <span className="absolute left-1/2 top-1/2 h-px w-4 -translate-x-1/2 -translate-y-1/2 -rotate-45 bg-rose-500" />
      )}
    </button>
  );
}

export const InspectorPanel: React.FC<InspectorPanelProps> = ({ open, onClose }) => {
  const { selectedIds, activeBoard, theme, undoCount, redoCount } = useBoardStore();
  if (!open) return null;

  const selectedEls: BoardElement[] =
    selectedIds.length > 0
      ? activeBoard.elements.filter((e) => selectedIds.includes(e.id))
      : [];
  const primary = selectedEls[0] ?? null;

  const allLocked = selectedEls.length > 0 && selectedEls.every((e) => e.locked);
  const anyGrouped = selectedEls.some((e) => Boolean(e.groupId));
  const hasShapes = selectedEls.some(
    (e) =>
      e.type === 'rectangle' ||
      e.type === 'roundedRect' ||
      e.type === 'diamond' ||
      e.type === 'ellipse',
  );
  const hasCornerRadius = selectedEls.some(
    (e) => e.type === 'rectangle' || e.type === 'roundedRect' || e.type === 'sticky',
  );
  const hasConnectors = selectedEls.some((e) => e.type === 'arrow' || e.type === 'line');
  const hasStickies = selectedEls.some((e) => e.type === 'sticky');
  const hasTextProps = selectedEls.some(
    (e) =>
      e.type === 'text' ||
      e.type === 'sticky' ||
      e.type === 'rectangle' ||
      e.type === 'roundedRect' ||
      e.type === 'diamond' ||
      e.type === 'ellipse',
  );
  const hasTextOnly = selectedEls.some((e) => e.type === 'text');
  const hasDash = hasShapes || hasConnectors;

  const currentCornerRadius = (() => {
    if (!primary) return 0;
    if (primary.type === 'roundedRect') return primary.cornerRadius ?? 16;
    if (primary.type === 'rectangle') return primary.cornerRadius ?? 0;
    if (primary.type === 'sticky') return primary.cornerRadius ?? 12;
    return 0;
  })();

  const currentFontSize = (() => {
    if (!primary) return 16;
    if (primary.type === 'text' || primary.type === 'sticky') return primary.fontSize;
    if (
      primary.type === 'rectangle' ||
      primary.type === 'roundedRect' ||
      primary.type === 'diamond' ||
      primary.type === 'ellipse'
    ) {
      return primary.fontSize ?? 16;
    }
    return 16;
  })();

  const currentFontFamily: FontFamily = (() => {
    if (!primary) return 'sans';
    if (primary.type === 'text' || primary.type === 'sticky') return primary.fontFamily;
    if (
      primary.type === 'rectangle' ||
      primary.type === 'roundedRect' ||
      primary.type === 'diamond' ||
      primary.type === 'ellipse'
    ) {
      return primary.fontFamily ?? 'sans';
    }
    return 'sans';
  })();

  const currentTextAlign: TextAlign = (() => {
    if (!primary) return 'left';
    if (primary.type === 'text' || primary.type === 'sticky') return primary.textAlign;
    if (
      primary.type === 'rectangle' ||
      primary.type === 'roundedRect' ||
      primary.type === 'diamond' ||
      primary.type === 'ellipse'
    ) {
      return primary.textAlign ?? 'center';
    }
    return 'left';
  })();

  const currentShadow = (() => {
    if (!primary) return false;
    if (primary.type === 'text' || primary.type === 'arrow' || primary.type === 'line') {
      return Boolean(primary.shadow);
    }
    return primary.shadow !== false;
  })();

  const currentRouting: ConnectorRouting =
    primary && (primary.type === 'arrow' || primary.type === 'line')
      ? primary.routing ?? 'straight'
      : 'straight';

  const setAlign = (mode: AlignMode) => boardStore.alignSelected(mode);
  const setDistribute = (mode: DistributeMode) => boardStore.distributeSelected(mode);

  const selectionTitle = (() => {
    if (selectedEls.length === 0) return 'Style';
    if (selectedEls.length > 1) return `${selectedEls.length} items`;
    const names: Record<BoardElement['type'], string> = {
      pen: 'Pen stroke',
      highlighter: 'Highlighter',
      rectangle: 'Rectangle',
      roundedRect: 'Rounded Box',
      diamond: 'Diamond',
      ellipse: 'Ellipse',
      arrow: 'Arrow',
      line: 'Line',
      text: 'Text box',
      sticky: 'Sticky Note',
    };
    return primary!.layerName || names[primary!.type];
  })();

  return (
    <>
      {/* Mobile tap-to-close backdrop */}
      <div
        className="animate-backdrop fixed inset-0 z-20 bg-slate-950/25 md:hidden"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        aria-label="Item properties"
        className="animate-sheet pointer-events-auto relative z-30 flex max-h-[58vh] w-full flex-col overflow-hidden rounded-t-3xl border border-slate-200/80 bg-white/95 shadow-2xl backdrop-blur-xl dark:border-slate-700/70 dark:bg-slate-900/95 dark:shadow-panel-dark md:max-h-[calc(100vh-148px)] md:w-64 md:rounded-2xl md:shadow-panel"
      >
        {/* Mobile grab handle */}
        <div className="flex justify-center pt-2 md:hidden" aria-hidden="true">
          <span className="h-1 w-10 rounded-full bg-slate-300 dark:bg-slate-700" />
        </div>
        {/* Header */}
      <div className="flex items-center justify-between border-b border-slate-100 px-3.5 py-2.5 dark:border-slate-800">
        <div className="min-w-0">
          <h2 className="truncate text-xs font-bold text-slate-800 dark:text-slate-100">
            {selectionTitle}
          </h2>
          {allLocked && (
            <p className="text-[10px] font-medium text-amber-600 dark:text-amber-400">
              Locked in place
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          title="Collapse panel"
          aria-label="Collapse panel"
          className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
        >
          <PanelRightClose className="h-4 w-4" />
        </button>
      </div>

      {/* Body */}
      <div className="thin-scroll flex-1 space-y-4 overflow-y-auto p-3.5">
        {selectedEls.length === 0 ? (
          <>
            <div>
              <SectionLabel>Look</SectionLabel>
              <div
                role="group"
                aria-label="Workspace look"
                className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800"
              >
                {(
                  [
                    ['light', 'Light', <Sun className="h-3.5 w-3.5" />],
                    ['paper', 'Paper', <BookOpen className="h-3.5 w-3.5" />],
                    ['dark', 'Dark', <Moon className="h-3.5 w-3.5" />],
                  ] as [ThemeMode, string, React.ReactNode][]
                ).map(([modeId, label, icon]) => (
                  <button
                    key={modeId}
                    type="button"
                    aria-pressed={theme === modeId}
                    onClick={() => boardStore.setTheme(modeId)}
                    className={`flex items-center justify-center gap-1 rounded-lg py-1.5 text-[11px] font-semibold transition-all duration-150 ${
                      theme === modeId
                        ? 'bg-white text-indigo-600 shadow-sm dark:bg-slate-700 dark:text-indigo-300'
                        : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                    }`}
                  >
                    {icon}
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <SectionLabel>Background</SectionLabel>
              <div
                role="group"
                aria-label="Background pattern"
                className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800"
              >
                {(['dots', 'grid', 'blank'] as BackgroundStyle[]).map((bg) => (
                  <button
                    key={bg}
                    type="button"
                    aria-pressed={activeBoard.background === bg}
                    onClick={() => boardStore.setBackground(bg)}
                    className={`rounded-lg py-1.5 text-[11px] font-semibold capitalize transition-all duration-150 ${
                      activeBoard.background === bg
                        ? 'bg-white text-indigo-600 shadow-sm dark:bg-slate-700 dark:text-indigo-300'
                        : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                    }`}
                  >
                    {bg}
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/80 p-3.5 text-center text-xs text-slate-600 dark:border-slate-700/80 dark:bg-slate-800/40 dark:text-slate-300">
              <p className="font-semibold text-slate-700 dark:text-slate-200">
                Select an item to edit
              </p>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                Tap any shape, note, arrow, or sketch to customize colors, corners, shadows, alignment, and locking.
              </p>
            </div>

            <div className="flex items-center justify-between border-t border-slate-100 pt-3 text-[11px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
              <span>{activeBoard.elements.length} items</span>
              <span>
                {undoCount} undo · {redoCount} redo
              </span>
            </div>
          </>
        ) : (
          <>
            {/* Quick Actions: Lock, Group/Ungroup, Duplicate, Delete */}
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => boardStore.toggleLockSelected()}
                title={allLocked ? 'Unlock selection' : 'Lock selection'}
                className={`flex h-8 flex-1 items-center justify-center gap-1 rounded-xl border text-[11px] font-semibold transition ${
                  allLocked
                    ? 'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300'
                    : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                {allLocked ? <Unlock className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
                <span>{allLocked ? 'Unlock' : 'Lock'}</span>
              </button>
              <button
                type="button"
                onClick={() => boardStore.duplicateSelected()}
                title="Duplicate"
                aria-label="Duplicate"
                className="flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200 text-slate-600 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <Copy className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                disabled={allLocked}
                onClick={() => boardStore.deleteSelected()}
                title="Delete"
                aria-label="Delete"
                className="flex h-8 w-8 items-center justify-center rounded-xl border border-rose-200/70 text-rose-500 transition hover:bg-rose-50 disabled:opacity-35 dark:border-rose-500/30 dark:hover:bg-rose-500/15"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Group / Ungroup */}
            {(selectedEls.length >= 2 || anyGrouped) && (
              <div className="flex gap-1">
                {selectedEls.length >= 2 && (
                  <button
                    type="button"
                    onClick={() => boardStore.groupSelected()}
                    className="flex h-8 flex-1 items-center justify-center gap-1.5 rounded-xl bg-slate-100 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  >
                    <Group className="h-3.5 w-3.5" />
                    <span>Group</span>
                  </button>
                )}
                {anyGrouped && (
                  <button
                    type="button"
                    onClick={() => boardStore.ungroupSelected()}
                    className="flex h-8 flex-1 items-center justify-center gap-1.5 rounded-xl bg-indigo-50 text-[11px] font-semibold text-indigo-700 transition hover:bg-indigo-100 dark:bg-indigo-500/20 dark:text-indigo-300"
                  >
                    <Ungroup className="h-3.5 w-3.5" />
                    <span>Ungroup</span>
                  </button>
                )}
              </div>
            )}

            {/* Align & Distribute */}
            <div>
              <SectionLabel>Align & Space</SectionLabel>
              <div className="grid grid-cols-6 gap-1">
                {(
                  [
                    ['left', 'Align left', <AlignStartVertical className="h-3.5 w-3.5" />],
                    ['centerX', 'Align center', <AlignCenterVertical className="h-3.5 w-3.5" />],
                    ['right', 'Align right', <AlignEndVertical className="h-3.5 w-3.5" />],
                    ['top', 'Align top', <AlignStartHorizontal className="h-3.5 w-3.5" />],
                    ['centerY', 'Align middle', <AlignCenterHorizontal className="h-3.5 w-3.5" />],
                    ['bottom', 'Align bottom', <AlignEndHorizontal className="h-3.5 w-3.5" />],
                  ] as [AlignMode, string, React.ReactNode][]
                ).map(([mode, label, icon]) => (
                  <button
                    key={mode}
                    type="button"
                    disabled={selectedEls.length < 2 || allLocked}
                    title={label}
                    aria-label={label}
                    onClick={() => setAlign(mode)}
                    className="flex h-7 items-center justify-center rounded-lg bg-slate-100 text-slate-600 transition hover:bg-indigo-50 hover:text-indigo-600 disabled:opacity-30 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-indigo-500/20 dark:hover:text-indigo-300"
                  >
                    {icon}
                  </button>
                ))}
              </div>
              <div className="mt-1.5 grid grid-cols-2 gap-1">
                <button
                  type="button"
                  disabled={selectedEls.length < 3 || allLocked}
                  onClick={() => setDistribute('horizontal')}
                  className="flex h-7 items-center justify-center gap-1 rounded-lg bg-slate-100 text-[10px] font-semibold text-slate-600 transition hover:bg-indigo-50 hover:text-indigo-600 disabled:opacity-30 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-indigo-500/20"
                >
                  <AlignHorizontalDistributeCenter className="h-3.5 w-3.5" />
                  Space across
                </button>
                <button
                  type="button"
                  disabled={selectedEls.length < 3 || allLocked}
                  onClick={() => setDistribute('vertical')}
                  className="flex h-7 items-center justify-center gap-1 rounded-lg bg-slate-100 text-[10px] font-semibold text-slate-600 transition hover:bg-indigo-50 hover:text-indigo-600 disabled:opacity-30 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-indigo-500/20"
                >
                  <AlignVerticalDistributeCenter className="h-3.5 w-3.5" />
                  Space down
                </button>
              </div>
            </div>

            {/* Layer Order */}
            <div>
              <SectionLabel>Order</SectionLabel>
              <div className="grid grid-cols-4 gap-1">
                {(
                  [
                    ['back', 'Send to back', <ArrowDownToLine className="h-3.5 w-3.5" />],
                    ['backward', 'Send backward', <ArrowDown className="h-3.5 w-3.5" />],
                    ['forward', 'Bring forward', <ArrowUp className="h-3.5 w-3.5" />],
                    ['front', 'Bring to front', <ArrowUpToLine className="h-3.5 w-3.5" />],
                  ] as const
                ).map(([dir, label, icon]) => (
                  <button
                    key={dir}
                    type="button"
                    title={label}
                    aria-label={label}
                    onClick={() => boardStore.reorderSelected(dir)}
                    className="flex h-7 items-center justify-center rounded-lg bg-slate-100 text-slate-600 transition hover:bg-slate-200 hover:text-slate-900 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                  >
                    {icon}
                  </button>
                ))}
              </div>
            </div>

            {/* Sticky Theme */}
            {hasStickies && (
              <div>
                <SectionLabel>Note Color</SectionLabel>
                <div className="grid grid-cols-6 gap-1.5">
                  {STICKY_THEME_LIST.map((theme) => (
                    <button
                      key={theme.id}
                      type="button"
                      title={theme.label}
                      onClick={() => {
                        const themeId: StickyThemeId = theme.id;
                        const fillColor = STICKY_THEMES[themeId].fill;
                        boardStore.updateSelectedElements(
                          (el) => (el.type === 'sticky' ? { ...el, theme: themeId, fillColor } : el),
                          { label: 'Note color' },
                        );
                      }}
                      style={{ backgroundColor: theme.fill, borderColor: theme.border }}
                      className={`h-7 rounded-lg border-2 transition hover:scale-105 ${
                        primary?.type === 'sticky' && primary.theme === theme.id
                          ? 'ring-2 ring-indigo-500 ring-offset-1 dark:ring-offset-slate-900'
                          : ''
                      }`}
                    />
                  ))}
                </div>
              </div>
            )}

            {/* Fill Color */}
            {hasShapes && (
              <div>
                <SectionLabel>Fill</SectionLabel>
                <div className="flex flex-wrap items-center gap-1.5">
                  {SHAPE_FILL_COLORS.map((s) => (
                    <ColorSwatch
                      key={s.color}
                      color={s.color}
                      title={s.label}
                      isNone={s.color === 'transparent'}
                      active={primary?.fillColor.toLowerCase() === s.color.toLowerCase()}
                      onClick={() =>
                        boardStore.updateSelectedElements(
                          (el) => ({ ...el, fillColor: s.color }),
                          { coalesceKey: 'fill', label: 'Change fill' },
                        )
                      }
                    />
                  ))}
                </div>
              </div>
            )}

            {/* Stroke / Line Color */}
            {!hasStickies && (
              <div>
                <SectionLabel>{hasTextOnly ? 'Text Color' : 'Line Color'}</SectionLabel>
                <div className="flex flex-wrap items-center gap-1.5">
                  {STROKE_COLORS.map((s) => (
                    <ColorSwatch
                      key={s.color}
                      color={s.color}
                      title={s.label}
                      active={primary?.strokeColor.toLowerCase() === s.color.toLowerCase()}
                      onClick={() =>
                        boardStore.updateSelectedElements(
                          (el) => ({ ...el, strokeColor: s.color }),
                          { coalesceKey: 'stroke', label: 'Change color' },
                        )
                      }
                    />
                  ))}
                  <label
                    title="Custom color"
                    className="flex h-5 w-5 cursor-pointer items-center justify-center overflow-hidden rounded-full border border-slate-300 bg-gradient-to-br from-rose-400 via-amber-300 to-indigo-500 dark:border-slate-600"
                  >
                    <input
                      type="color"
                      value={primary?.strokeColor.startsWith('#') ? primary.strokeColor : '#1E2430'}
                      onChange={(e) =>
                        boardStore.updateSelectedElements(
                          (el) => ({ ...el, strokeColor: e.target.value }),
                          { coalesceKey: 'stroke', label: 'Change color' },
                        )
                      }
                      className="h-7 w-7 cursor-pointer opacity-0"
                    />
                  </label>
                </div>
              </div>
            )}

            {/* Connector Style & Tips */}
            {hasConnectors && (
              <div className="space-y-3">
                <div>
                  <SectionLabel>Path Style</SectionLabel>
                  <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
                    {(
                      [
                        ['straight', 'Straight'],
                        ['orthogonal', 'Elbow'],
                        ['curved', 'Curved'],
                      ] as [ConnectorRouting, string][]
                    ).map(([route, label]) => (
                      <button
                        key={route}
                        type="button"
                        onClick={() => {
                          boardStore.updateToolStyles({ connectorRouting: route });
                          boardStore.updateSelectedElements(
                            (el) =>
                              el.type === 'arrow' || el.type === 'line'
                                ? { ...el, routing: route }
                                : el,
                            { label: 'Line style' },
                          );
                        }}
                        className={`rounded-lg py-1 text-[11px] font-semibold transition ${
                          currentRouting === route
                            ? 'bg-white text-indigo-600 shadow-sm dark:bg-slate-700 dark:text-indigo-300'
                            : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <SectionLabel>Start Tip</SectionLabel>
                    <select
                      value={
                        primary && (primary.type === 'arrow' || primary.type === 'line')
                          ? primary.startArrow
                          : 'none'
                      }
                      onChange={(e) => {
                        const startArrow = e.target.value as ArrowTip;
                        boardStore.updateSelectedElements(
                          (el) =>
                            el.type === 'arrow' || el.type === 'line'
                              ? {
                                  ...el,
                                  startArrow,
                                  type: startArrow === 'none' && el.endArrow === 'none' ? 'line' : 'arrow',
                                }
                              : el,
                          { label: 'Line tip' },
                        );
                      }}
                      className="h-7 w-full rounded-lg border border-slate-200 bg-white px-1.5 text-[11px] font-medium text-slate-700 outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                      <option value="none">None</option>
                      <option value="arrow">Arrow</option>
                      <option value="dot">Dot</option>
                    </select>
                  </div>
                  <div>
                    <SectionLabel>End Tip</SectionLabel>
                    <select
                      value={
                        primary && (primary.type === 'arrow' || primary.type === 'line')
                          ? primary.endArrow
                          : 'arrow'
                      }
                      onChange={(e) => {
                        const endArrow = e.target.value as ArrowTip;
                        boardStore.updateSelectedElements(
                          (el) =>
                            el.type === 'arrow' || el.type === 'line'
                              ? {
                                  ...el,
                                  endArrow,
                                  type: el.startArrow === 'none' && endArrow === 'none' ? 'line' : 'arrow',
                                }
                              : el,
                          { label: 'Line tip' },
                        );
                      }}
                      className="h-7 w-full rounded-lg border border-slate-200 bg-white px-1.5 text-[11px] font-medium text-slate-700 outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                      <option value="none">None</option>
                      <option value="arrow">Arrow</option>
                      <option value="dot">Dot</option>
                    </select>
                  </div>
                </div>
              </div>
            )}

            {/* Line Thickness & Dash Style */}
            {!hasTextOnly && !hasStickies && (
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Thickness
                  </span>
                  <span className="text-[11px] font-semibold tabular-nums text-slate-600 dark:text-slate-300">
                    {Math.round((primary?.strokeWidth ?? 2) * 10) / 10}
                  </span>
                </div>
                <input
                  type="range"
                  min={primary?.type === 'highlighter' ? 8 : 1}
                  max={primary?.type === 'highlighter' ? 48 : 14}
                  step={0.5}
                  value={primary?.strokeWidth ?? 2.5}
                  onChange={(e) =>
                    boardStore.updateSelectedElements(
                      (el) => ({ ...el, strokeWidth: Number(e.target.value) }),
                      { coalesceKey: 'width', label: 'Line thickness' },
                    )
                  }
                  className="studio-slider w-full"
                />
              </div>
            )}

            {hasDash && (
              <div>
                <SectionLabel>Dash Style</SectionLabel>
                <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
                  {(['solid', 'dashed', 'dotted'] as StrokeStyle[]).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() =>
                        boardStore.updateSelectedElements(
                          (el) => ({ ...el, strokeStyle: st }),
                          { label: 'Dash style' },
                        )
                      }
                      className={`rounded-lg py-1 text-[11px] font-semibold capitalize transition ${
                        primary?.strokeStyle === st
                          ? 'bg-white text-indigo-600 shadow-sm dark:bg-slate-700 dark:text-indigo-300'
                          : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Corner Radius */}
            {hasCornerRadius && (
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Corners
                  </span>
                  <span className="text-[11px] font-semibold tabular-nums text-slate-600 dark:text-slate-300">
                    {Math.round(currentCornerRadius)}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={48}
                  step={1}
                  value={currentCornerRadius}
                  onChange={(e) => {
                    const r = Number(e.target.value);
                    boardStore.updateSelectedElements(
                      (el) =>
                        el.type === 'rectangle' ||
                        el.type === 'roundedRect' ||
                        el.type === 'sticky'
                          ? { ...el, cornerRadius: r }
                          : el,
                      { coalesceKey: 'corner', label: 'Round corners' },
                    );
                  }}
                  className="studio-slider w-full"
                />
              </div>
            )}

            {/* Text Formatting */}
            {hasTextProps && (
              <div className="space-y-2.5">
                <SectionLabel>Text</SectionLabel>
                <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
                  {(
                    [
                      ['sans', 'Clean'],
                      ['hand', 'Hand'],
                      ['mono', 'Note'],
                    ] as [FontFamily, string][]
                  ).map(([fam, label]) => (
                    <button
                      key={fam}
                      type="button"
                      onClick={() =>
                        boardStore.updateSelectedElements(
                          (el) =>
                            el.type === 'text' ||
                            el.type === 'sticky' ||
                            el.type === 'rectangle' ||
                            el.type === 'roundedRect' ||
                            el.type === 'diamond' ||
                            el.type === 'ellipse'
                              ? { ...el, fontFamily: fam }
                              : el,
                          { label: 'Font style' },
                        )
                      }
                      className={`rounded-lg py-1 text-[11px] font-semibold transition ${
                        currentFontFamily === fam
                          ? 'bg-white text-indigo-600 shadow-sm dark:bg-slate-700 dark:text-indigo-300'
                          : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">Size</span>
                    <span className="text-[11px] font-semibold tabular-nums text-slate-600 dark:text-slate-300">
                      {currentFontSize}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={11}
                    max={64}
                    step={1}
                    value={currentFontSize}
                    onChange={(e) => {
                      const sz = Number(e.target.value);
                      boardStore.updateSelectedElements(
                        (el) =>
                          el.type === 'text' ||
                          el.type === 'sticky' ||
                          el.type === 'rectangle' ||
                          el.type === 'roundedRect' ||
                          el.type === 'diamond' ||
                          el.type === 'ellipse'
                            ? { ...el, fontSize: sz }
                            : el,
                        { coalesceKey: 'fontSize', label: 'Text size' },
                      );
                    }}
                    className="studio-slider w-full"
                  />
                </div>

                <div className="flex items-center gap-1">
                  {(['left', 'center', 'right'] as TextAlign[]).map((align) => (
                    <button
                      key={align}
                      type="button"
                      aria-label={`Align text ${align}`}
                      aria-pressed={currentTextAlign === align}
                      onClick={() =>
                        boardStore.updateSelectedElements(
                          (el) =>
                            el.type === 'text' ||
                            el.type === 'sticky' ||
                            el.type === 'rectangle' ||
                            el.type === 'roundedRect' ||
                            el.type === 'diamond' ||
                            el.type === 'ellipse'
                              ? { ...el, textAlign: align }
                              : el,
                          { label: 'Text alignment' },
                        )
                      }
                      className={`flex h-7 flex-1 items-center justify-center rounded-lg transition ${
                        currentTextAlign === align
                          ? 'bg-indigo-50 text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-300'
                          : 'bg-slate-100 text-slate-500 hover:text-slate-800 dark:bg-slate-800 dark:text-slate-400'
                      }`}
                    >
                      {align === 'left' ? (
                        <AlignLeft className="h-3.5 w-3.5" />
                      ) : align === 'center' ? (
                        <AlignCenter className="h-3.5 w-3.5" />
                      ) : (
                        <AlignRight className="h-3.5 w-3.5" />
                      )}
                    </button>
                  ))}
                  {hasTextOnly && (
                    <button
                      type="button"
                      aria-label="Bold text"
                      aria-pressed={primary?.type === 'text' && primary.fontWeight === 'bold'}
                      onClick={() =>
                        boardStore.updateSelectedElements(
                          (el) =>
                            el.type === 'text'
                              ? { ...el, fontWeight: el.fontWeight === 'bold' ? 'normal' : 'bold' }
                              : el,
                          { label: 'Bold text' },
                        )
                      }
                      className={`flex h-7 w-9 items-center justify-center rounded-lg transition ${
                        primary?.type === 'text' && primary.fontWeight === 'bold'
                          ? 'bg-indigo-50 text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-300'
                          : 'bg-slate-100 text-slate-500 hover:text-slate-800 dark:bg-slate-800 dark:text-slate-400'
                      }`}
                    >
                      <Bold className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Appearance: Opacity & Shadow */}
            <div className="space-y-3 border-t border-slate-100 pt-3 dark:border-slate-800">
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    See-through
                  </span>
                  <span className="text-[11px] font-semibold tabular-nums text-slate-600 dark:text-slate-300">
                    {Math.round((primary?.opacity ?? 1) * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={10}
                  max={100}
                  step={1}
                  value={Math.round((primary?.opacity ?? 1) * 100)}
                  onChange={(e) =>
                    boardStore.updateSelectedElements(
                      (el) => ({ ...el, opacity: Number(e.target.value) / 100 }),
                      { coalesceKey: 'opacity', label: 'Fade level' },
                    )
                  }
                  className="studio-slider w-full"
                />
              </div>

              <label className="flex cursor-pointer items-center justify-between">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                  Soft shadow
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-label="Soft shadow"
                  aria-checked={currentShadow}
                  onClick={() => {
                    const nextShadow = !currentShadow;
                    boardStore.updateSelectedElements(
                      (el) => ({ ...el, shadow: nextShadow }),
                      { label: nextShadow ? 'Add shadow' : 'Remove shadow' },
                    );
                  }}
                  className={`relative h-5 w-9 rounded-full transition ${
                    currentShadow ? 'bg-indigo-600' : 'bg-slate-300 dark:bg-slate-700'
                  }`}
                >
                  <span
                    className={`absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform ${
                      currentShadow ? 'translate-x-4' : 'translate-x-0'
                    }`}
                  />
                </button>
              </label>
            </div>
          </>
        )}
      </div>
      </aside>
    </>
  );
};
