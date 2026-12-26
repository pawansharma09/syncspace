import React, { useState } from 'react';
import {
  AlignCenter,
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignLeft,
  AlignRight,
  AlignStartHorizontal,
  AlignStartVertical,
  ArrowDown,
  ArrowLeftRight,
  ArrowRight,
  ArrowUp,
  Bold,
  Copy,
  Minus,
  Trash2,
} from 'lucide-react';
import {
  FONT_SIZE_PRESETS,
  HIGHLIGHTER_COLORS,
  HIGHLIGHTER_WIDTH_PRESETS,
  SHAPE_FILL_COLORS,
  STICKY_THEMES,
  STICKY_THEME_LIST,
  STROKE_COLORS,
  STROKE_WIDTH_PRESETS,
} from '../constants/palette';
import { boardStore } from '../store/boardStore';
import { useBoardStore } from '../store/useBoardStore';
import type {
  ArrowTip,
  BoardElement,
  ConnectorRouting,
  FontFamily,
  StickyThemeId,
  StrokeStyle,
  TextAlign,
} from '../types/board';

function ColorDot({
  color,
  active,
  title,
  onClick,
  isNone,
}: {
  color: string;
  active: boolean;
  title: string;
  onClick: () => void;
  isNone?: boolean;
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

const Divider = () => (
  <span className="mx-1 h-5 w-px shrink-0 bg-slate-200 dark:bg-slate-700" />
);

export const StyleToolbar: React.FC = () => {
  const { tool, toolStyles, selectedIds, activeBoard } = useBoardStore();
  const [showAlignMenu, setShowAlignMenu] = useState(false);

  const selectedEls: BoardElement[] =
    selectedIds.length > 0
      ? activeBoard.elements.filter((el) => selectedIds.includes(el.id))
      : [];
  const primary = selectedEls[0] ?? null;

  // Determine which contextual panel to render
  const mode:
    | 'none'
    | 'pen'
    | 'highlighter'
    | 'shape'
    | 'connector'
    | 'text'
    | 'sticky'
    | 'mixed' = (() => {
    if (selectedEls.length > 0) {
      const types = new Set(selectedEls.map((e) => e.type));
      if (types.size > 1) {
        const allShapes = [...types].every(
          (t) =>
            t === 'rectangle' || t === 'roundedRect' || t === 'diamond' || t === 'ellipse',
        );
        if (allShapes) return 'shape';
        const allConnectors = [...types].every((t) => t === 'arrow' || t === 'line');
        if (allConnectors) return 'connector';
        return 'mixed';
      }
      const only = primary!.type;
      if (only === 'pen') return 'pen';
      if (only === 'highlighter') return 'highlighter';
      if (only === 'sticky') return 'sticky';
      if (only === 'text') return 'text';
      if (only === 'arrow' || only === 'line') return 'connector';
      return 'shape';
    }
    if (tool === 'pen') return 'pen';
    if (tool === 'highlighter') return 'highlighter';
    if (
      tool === 'rectangle' ||
      tool === 'roundedRect' ||
      tool === 'diamond' ||
      tool === 'ellipse'
    ) {
      return 'shape';
    }
    if (tool === 'arrow' || tool === 'line') return 'connector';
    if (tool === 'text') return 'text';
    if (tool === 'sticky') return 'sticky';
    return 'none';
  })();

  if (mode === 'none') return null;

  const currentStrokeColor = primary ? primary.strokeColor : mode === 'pen' ? toolStyles.penColor : mode === 'highlighter' ? toolStyles.highlighterColor : mode === 'connector' ? toolStyles.connectorColor : mode === 'text' ? toolStyles.textColor : toolStyles.shapeStrokeColor;
  const currentFillColor = primary ? primary.fillColor : toolStyles.shapeFillColor;
  const currentWidth = primary ? primary.strokeWidth : mode === 'pen' ? toolStyles.penWidth : mode === 'highlighter' ? toolStyles.highlighterWidth : mode === 'connector' ? toolStyles.connectorWidth : toolStyles.shapeStrokeWidth;
  const currentStyle: StrokeStyle = primary ? primary.strokeStyle : mode === 'connector' ? toolStyles.connectorStyle : toolStyles.shapeStrokeStyle;
  const currentOpacity = primary ? primary.opacity : mode === 'pen' ? toolStyles.penOpacity : mode === 'highlighter' ? toolStyles.highlighterOpacity : toolStyles.shapeOpacity;

  const setStrokeColor = (color: string) => {
    if (mode === 'pen') boardStore.updateToolStyles({ penColor: color });
    else if (mode === 'highlighter') boardStore.updateToolStyles({ highlighterColor: color });
    else if (mode === 'connector') boardStore.updateToolStyles({ connectorColor: color });
    else if (mode === 'text') boardStore.updateToolStyles({ textColor: color });
    else boardStore.updateToolStyles({ shapeStrokeColor: color });

    if (selectedEls.length > 0) {
      boardStore.updateSelectedElements((el) => ({ ...el, strokeColor: color }), 'color');
    }
  };

  const setFillColor = (color: string) => {
    boardStore.updateToolStyles({ shapeFillColor: color });
    if (selectedEls.length > 0) {
      boardStore.updateSelectedElements((el) => ({ ...el, fillColor: color }), 'fill');
    }
  };

  const setStrokeWidth = (width: number) => {
    if (mode === 'pen') boardStore.updateToolStyles({ penWidth: width });
    else if (mode === 'highlighter') boardStore.updateToolStyles({ highlighterWidth: width });
    else if (mode === 'connector') boardStore.updateToolStyles({ connectorWidth: width });
    else boardStore.updateToolStyles({ shapeStrokeWidth: width });

    if (selectedEls.length > 0) {
      boardStore.updateSelectedElements((el) => ({ ...el, strokeWidth: width }), 'width');
    }
  };

  const setStrokeStyle = (strokeStyle: StrokeStyle) => {
    if (mode === 'connector') boardStore.updateToolStyles({ connectorStyle: strokeStyle });
    else boardStore.updateToolStyles({ shapeStrokeStyle: strokeStyle });

    if (selectedEls.length > 0) {
      boardStore.updateSelectedElements((el) => ({ ...el, strokeStyle }), 'dash');
    }
  };

  const setOpacity = (opacity: number) => {
    if (mode === 'pen') boardStore.updateToolStyles({ penOpacity: opacity });
    else if (mode === 'highlighter') boardStore.updateToolStyles({ highlighterOpacity: opacity });
    else boardStore.updateToolStyles({ shapeOpacity: opacity });

    if (selectedEls.length > 0) {
      boardStore.updateSelectedElements((el) => ({ ...el, opacity }), 'opacity');
    }
  };

  const setStickyTheme = (themeId: StickyThemeId) => {
    boardStore.updateToolStyles({ stickyTheme: themeId });
    if (selectedEls.length > 0) {
      const fillColor = STICKY_THEMES[themeId].fill;
      boardStore.updateSelectedElements((el) =>
        el.type === 'sticky' ? { ...el, theme: themeId, fillColor } : el,
      );
    }
  };

  const setFontFamily = (family: FontFamily) => {
    if (mode === 'sticky') boardStore.updateToolStyles({ stickyFontFamily: family });
    else boardStore.updateToolStyles({ textFamily: family });
    if (selectedEls.length > 0) {
      boardStore.updateSelectedElements((el) =>
        el.type === 'text' || el.type === 'sticky' ? { ...el, fontFamily: family } : el,
      );
    }
  };

  const setTextAlign = (align: TextAlign) => {
    if (mode === 'sticky') boardStore.updateToolStyles({ stickyTextAlign: align });
    else boardStore.updateToolStyles({ textAlign: align });
    if (selectedEls.length > 0) {
      boardStore.updateSelectedElements((el) =>
        el.type === 'text' || el.type === 'sticky' ? { ...el, textAlign: align } : el,
      );
    }
  };

  const setFontSize = (size: number) => {
    if (mode === 'sticky') boardStore.updateToolStyles({ stickyFontSize: size });
    else boardStore.updateToolStyles({ textSize: size });
    if (selectedEls.length > 0) {
      boardStore.updateSelectedElements((el) =>
        el.type === 'text' || el.type === 'sticky' ? { ...el, fontSize: size } : el,
      );
    }
  };

  const toggleBold = () => {
    const curr =
      primary && primary.type === 'text' ? primary.fontWeight : toolStyles.textWeight;
    const next = curr === 'bold' ? 'normal' : 'bold';
    boardStore.updateToolStyles({ textWeight: next });
    if (selectedEls.length > 0) {
      boardStore.updateSelectedElements((el) =>
        el.type === 'text' ? { ...el, fontWeight: next } : el,
      );
    }
  };

  const setArrowMode = (startArrow: ArrowTip, endArrow: ArrowTip) => {
    boardStore.updateToolStyles({ arrowStartTip: startArrow, arrowEndTip: endArrow });
    if (selectedEls.length > 0) {
      boardStore.updateSelectedElements((el) =>
        el.type === 'arrow' || el.type === 'line'
          ? { ...el, startArrow, endArrow, type: startArrow === 'none' && endArrow === 'none' ? 'line' : 'arrow' }
          : el,
      );
    }
  };

  const currentFontFamily: FontFamily =
    primary && (primary.type === 'text' || primary.type === 'sticky')
      ? primary.fontFamily
      : mode === 'sticky'
        ? toolStyles.stickyFontFamily
        : toolStyles.textFamily;

  const currentTextAlign: TextAlign =
    primary && (primary.type === 'text' || primary.type === 'sticky')
      ? primary.textAlign
      : mode === 'sticky'
        ? toolStyles.stickyTextAlign
        : toolStyles.textAlign;

  const currentFontSize: number =
    primary && (primary.type === 'text' || primary.type === 'sticky')
      ? primary.fontSize
      : mode === 'sticky'
        ? toolStyles.stickyFontSize
        : toolStyles.textSize;

  return (
    <div className="pointer-events-auto relative flex max-w-[calc(100vw-24px)] items-center gap-1.5 overflow-x-auto no-scrollbar rounded-2xl border border-slate-200/80 bg-white/90 px-3 py-1.5 shadow-panel backdrop-blur-xl dark:border-slate-700/70 dark:bg-slate-900/90 dark:shadow-panel-dark">
      {/* Pen & Highlighter */}
      {(mode === 'pen' || mode === 'highlighter') && (
        <>
          <div className="flex items-center gap-1.5">
            {(mode === 'highlighter' ? HIGHLIGHTER_COLORS : STROKE_COLORS).map((s) => (
              <ColorDot
                key={s.color}
                color={s.color}
                title={s.label}
                active={currentStrokeColor.toLowerCase() === s.color.toLowerCase()}
                onClick={() => setStrokeColor(s.color)}
              />
            ))}
            <label
              title="Custom color"
              className="flex h-5 w-5 cursor-pointer items-center justify-center overflow-hidden rounded-full border border-slate-300 bg-gradient-to-br from-rose-400 via-amber-300 to-indigo-500 dark:border-slate-600"
            >
              <input
                type="color"
                value={currentStrokeColor.startsWith('#') ? currentStrokeColor : '#1E2430'}
                onChange={(e) => setStrokeColor(e.target.value)}
                className="h-7 w-7 cursor-pointer opacity-0"
                aria-label="Pick custom color"
              />
            </label>
          </div>
          <Divider />
          <div className="flex items-center gap-1">
            {(mode === 'highlighter' ? HIGHLIGHTER_WIDTH_PRESETS : STROKE_WIDTH_PRESETS).map((w) => (
              <button
                key={w}
                type="button"
                title={`Thickness ${w}`}
                onClick={() => setStrokeWidth(w)}
                className={`flex h-7 w-7 items-center justify-center rounded-lg transition ${
                  Math.round(currentWidth) === w
                    ? 'bg-indigo-50 text-indigo-600 ring-1 ring-indigo-300 dark:bg-indigo-500/20 dark:text-indigo-300'
                    : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <span
                  style={{
                    width: Math.min(16, Math.max(4, mode === 'highlighter' ? w * 0.36 : w * 1.4)),
                    height: Math.min(16, Math.max(4, mode === 'highlighter' ? w * 0.36 : w * 1.4)),
                  }}
                  className="rounded-full bg-current"
                />
              </button>
            ))}
          </div>
          <Divider />
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Fade
            </span>
            <input
              type="range"
              min={15}
              max={100}
              value={Math.round(currentOpacity * 100)}
              onChange={(e) => setOpacity(Number(e.target.value) / 100)}
              className="studio-slider w-16"
              aria-label="See-through level"
            />
          </div>
        </>
      )}

      {/* Shapes */}
      {mode === 'shape' && (
        <>
          <span className="text-[11px] font-medium text-slate-400">Fill</span>
          <div className="flex items-center gap-1">
            {SHAPE_FILL_COLORS.slice(0, 6).map((s) => (
              <ColorDot
                key={s.color}
                color={s.color}
                title={`Fill: ${s.label}`}
                isNone={s.color === 'transparent'}
                active={currentFillColor.toLowerCase() === s.color.toLowerCase()}
                onClick={() => setFillColor(s.color)}
              />
            ))}
          </div>
          <Divider />
          <span className="text-[11px] font-medium text-slate-400">Line</span>
          <div className="flex items-center gap-1">
            {STROKE_COLORS.slice(0, 6).map((s) => (
              <ColorDot
                key={s.color}
                color={s.color}
                title={`Outline: ${s.label}`}
                active={currentStrokeColor.toLowerCase() === s.color.toLowerCase()}
                onClick={() => setStrokeColor(s.color)}
              />
            ))}
          </div>
          <Divider />
          <div className="flex items-center gap-0.5 rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
            {(['solid', 'dashed', 'dotted'] as StrokeStyle[]).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStrokeStyle(st)}
                title={`${st[0].toUpperCase()}${st.slice(1)} line`}
                className={`flex h-6 w-7 items-center justify-center rounded-md text-[10px] font-semibold transition ${
                  currentStyle === st
                    ? 'bg-white text-indigo-600 shadow-sm dark:bg-slate-700 dark:text-indigo-300'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                }`}
              >
                {st === 'solid' ? '—' : st === 'dashed' ? '- -' : '···'}
              </button>
            ))}
          </div>
          <Divider />
          <div className="flex items-center gap-1.5">
            <input
              type="range"
              min={1}
              max={10}
              step={0.5}
              value={currentWidth}
              onChange={(e) => setStrokeWidth(Number(e.target.value))}
              className="studio-slider w-14"
              aria-label="Line thickness"
            />
          </div>
        </>
      )}

      {/* Connectors */}
      {mode === 'connector' && (
        <>
          <div className="flex items-center gap-1">
            {STROKE_COLORS.slice(0, 7).map((s) => (
              <ColorDot
                key={s.color}
                color={s.color}
                title={s.label}
                active={currentStrokeColor.toLowerCase() === s.color.toLowerCase()}
                onClick={() => setStrokeColor(s.color)}
              />
            ))}
          </div>
          <Divider />
          <div className="flex items-center gap-0.5 rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
            <button
              type="button"
              title="Plain line"
              onClick={() => setArrowMode('none', 'none')}
              className={`flex h-6 w-7 items-center justify-center rounded-md transition ${
                (primary && (primary.type === 'line' || primary.type === 'arrow')
                  ? primary.startArrow === 'none' && primary.endArrow === 'none'
                  : tool === 'line')
                  ? 'bg-white text-indigo-600 shadow-sm dark:bg-slate-700 dark:text-indigo-300'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
              }`}
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              title="Single arrow"
              onClick={() => setArrowMode('none', 'arrow')}
              className={`flex h-6 w-7 items-center justify-center rounded-md transition ${
                (primary && (primary.type === 'line' || primary.type === 'arrow')
                  ? primary.startArrow === 'none' && primary.endArrow === 'arrow'
                  : tool === 'arrow' && toolStyles.arrowStartTip === 'none')
                  ? 'bg-white text-indigo-600 shadow-sm dark:bg-slate-700 dark:text-indigo-300'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
              }`}
            >
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              title="Double arrow"
              onClick={() => setArrowMode('arrow', 'arrow')}
              className={`flex h-6 w-7 items-center justify-center rounded-md transition ${
                primary && (primary.type === 'line' || primary.type === 'arrow')
                  ? primary.startArrow === 'arrow' && primary.endArrow === 'arrow'
                    ? 'bg-white text-indigo-600 shadow-sm dark:bg-slate-700 dark:text-indigo-300'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                  : toolStyles.arrowStartTip === 'arrow' && toolStyles.arrowEndTip === 'arrow'
                    ? 'bg-white text-indigo-600 shadow-sm dark:bg-slate-700 dark:text-indigo-300'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
              }`}
            >
              <ArrowLeftRight className="h-3.5 w-3.5" />
            </button>
          </div>
          <Divider />
          <div className="flex items-center gap-0.5 rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
            {(['solid', 'dashed', 'dotted'] as StrokeStyle[]).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStrokeStyle(st)}
                title={`${st[0].toUpperCase()}${st.slice(1)} line`}
                className={`flex h-6 w-7 items-center justify-center rounded-md text-[10px] font-semibold transition ${
                  currentStyle === st
                    ? 'bg-white text-indigo-600 shadow-sm dark:bg-slate-700 dark:text-indigo-300'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                }`}
              >
                {st === 'solid' ? '—' : st === 'dashed' ? '- -' : '···'}
              </button>
            ))}
          </div>
          <Divider />
          <div className="flex items-center gap-0.5 rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
            {(
              [
                ['straight', 'Straight'],
                ['orthogonal', 'Elbow'],
                ['curved', 'Curved'],
              ] as [ConnectorRouting, string][]
            ).map(([route, label]) => {
              const activeRoute: ConnectorRouting =
                primary && (primary.type === 'arrow' || primary.type === 'line')
                  ? primary.routing ?? 'straight'
                  : toolStyles.connectorRouting;
              return (
                <button
                  key={route}
                  type="button"
                  title={`${label} line path`}
                  onClick={() => {
                    boardStore.updateToolStyles({ connectorRouting: route });
                    if (selectedEls.length > 0) {
                      boardStore.updateSelectedElements(
                        (el) =>
                          el.type === 'arrow' || el.type === 'line'
                            ? { ...el, routing: route }
                            : el,
                        { label: 'Line style' },
                      );
                    }
                  }}
                  className={`h-6 rounded-md px-1.5 text-[10px] font-semibold transition ${
                    activeRoute === route
                      ? 'bg-white text-indigo-600 shadow-sm dark:bg-slate-700 dark:text-indigo-300'
                      : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
          <Divider />
          <input
            type="range"
            min={1.5}
            max={10}
            step={0.5}
            value={currentWidth}
            onChange={(e) => setStrokeWidth(Number(e.target.value))}
            className="studio-slider w-14"
            aria-label="Line thickness"
          />
        </>
      )}

      {/* Sticky Notes */}
      {mode === 'sticky' && (
        <>
          <div className="flex items-center gap-1.5">
            {STICKY_THEME_LIST.map((theme) => {
              const active =
                primary && primary.type === 'sticky'
                  ? primary.theme === theme.id
                  : toolStyles.stickyTheme === theme.id;
              return (
                <button
                  key={theme.id}
                  type="button"
                  title={theme.label}
                  onClick={() => setStickyTheme(theme.id)}
                  style={{ backgroundColor: theme.fill, borderColor: theme.border }}
                  className={`h-5 w-5 rounded-md border transition hover:scale-110 ${
                    active ? 'ring-2 ring-indigo-500 ring-offset-2 dark:ring-offset-slate-900' : ''
                  }`}
                />
              );
            })}
          </div>
          <Divider />
          <div className="flex items-center gap-0.5 rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
            {(
              [
                ['hand', 'Hand'],
                ['sans', 'Clean'],
                ['mono', 'Note'],
              ] as [FontFamily, string][]
            ).map(([fam, label]) => (
              <button
                key={fam}
                type="button"
                onClick={() => setFontFamily(fam)}
                className={`h-6 rounded-md px-2 text-[11px] font-medium transition ${
                  currentFontFamily === fam
                    ? 'bg-white text-indigo-600 shadow-sm dark:bg-slate-700 dark:text-indigo-300'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <Divider />
          <div className="flex items-center gap-0.5">
            {(['left', 'center', 'right'] as TextAlign[]).map((align) => (
              <button
                key={align}
                type="button"
                onClick={() => setTextAlign(align)}
                title={`Align ${align}`}
                className={`flex h-7 w-7 items-center justify-center rounded-lg transition ${
                  currentTextAlign === align
                    ? 'bg-indigo-50 text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-300'
                    : 'text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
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
          </div>
        </>
      )}

      {/* Text */}
      {mode === 'text' && (
        <>
          <div className="flex items-center gap-1">
            {STROKE_COLORS.slice(0, 7).map((s) => (
              <ColorDot
                key={s.color}
                color={s.color}
                title={s.label}
                active={currentStrokeColor.toLowerCase() === s.color.toLowerCase()}
                onClick={() => setStrokeColor(s.color)}
              />
            ))}
          </div>
          <Divider />
          <div className="flex items-center gap-0.5 rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
            {(
              [
                ['sans', 'Clean'],
                ['hand', 'Hand'],
                ['mono', 'Type'],
              ] as [FontFamily, string][]
            ).map(([fam, label]) => (
              <button
                key={fam}
                type="button"
                onClick={() => setFontFamily(fam)}
                className={`h-6 rounded-md px-2 text-[11px] font-medium transition ${
                  currentFontFamily === fam
                    ? 'bg-white text-indigo-600 shadow-sm dark:bg-slate-700 dark:text-indigo-300'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <Divider />
          <select
            value={FONT_SIZE_PRESETS.includes(currentFontSize) ? currentFontSize : 24}
            onChange={(e) => setFontSize(Number(e.target.value))}
            aria-label="Text size"
            className="h-7 rounded-lg border border-slate-200 bg-white px-1.5 text-xs font-medium text-slate-700 outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            {FONT_SIZE_PRESETS.map((sz) => (
              <option key={sz} value={sz}>
                {sz}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={toggleBold}
            title="Bold"
            className={`flex h-7 w-7 items-center justify-center rounded-lg transition ${
              (primary && primary.type === 'text' ? primary.fontWeight : toolStyles.textWeight) ===
              'bold'
                ? 'bg-indigo-50 text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-300'
                : 'text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
            }`}
          >
            <Bold className="h-3.5 w-3.5" />
          </button>
          <div className="flex items-center gap-0.5">
            {(['left', 'center', 'right'] as TextAlign[]).map((align) => (
              <button
                key={align}
                type="button"
                onClick={() => setTextAlign(align)}
                title={`Align ${align}`}
                className={`flex h-7 w-7 items-center justify-center rounded-lg transition ${
                  currentTextAlign === align
                    ? 'bg-indigo-50 text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-300'
                    : 'text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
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
          </div>
        </>
      )}

      {mode === 'mixed' && (
        <span className="px-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
          {selectedEls.length} selected
        </span>
      )}

      {/* Selection actions */}
      {selectedEls.length > 0 && (
        <>
          <Divider />
          {selectedEls.length >= 2 && (
            <div className="relative">
              <button
                type="button"
                title="Line up selected items"
                onClick={() => setShowAlignMenu((v) => !v)}
                className="flex h-7 items-center gap-1 rounded-lg px-2 text-xs font-medium text-slate-600 transition hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <AlignCenterHorizontal className="h-3.5 w-3.5" />
                <span className="hidden md:inline">Align</span>
              </button>
              {showAlignMenu && (
                <div className="animate-popover fixed left-1/2 top-16 z-40 flex -translate-x-1/2 items-center gap-0.5 rounded-xl border border-slate-200 bg-white p-1 shadow-panel dark:border-slate-700 dark:bg-slate-900">
                  {[
                    { id: 'left' as const, label: 'Align left', icon: <AlignStartVertical className="h-4 w-4" /> },
                    { id: 'centerX' as const, label: 'Align center', icon: <AlignCenterVertical className="h-4 w-4" /> },
                    { id: 'right' as const, label: 'Align right', icon: <AlignEndVertical className="h-4 w-4" /> },
                    { id: 'top' as const, label: 'Align top', icon: <AlignStartHorizontal className="h-4 w-4" /> },
                    { id: 'centerY' as const, label: 'Align middle', icon: <AlignCenterHorizontal className="h-4 w-4" /> },
                    { id: 'bottom' as const, label: 'Align bottom', icon: <AlignEndHorizontal className="h-4 w-4" /> },
                  ].map((act) => (
                    <button
                      key={act.id}
                      type="button"
                      title={act.label}
                      onClick={() => {
                        boardStore.alignSelected(act.id);
                        setShowAlignMenu(false);
                      }}
                      className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-600 transition hover:bg-slate-100 hover:text-indigo-600 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      {act.icon}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={() => boardStore.reorderSelected('forward')}
            title="Bring forward (Ctrl/⌘+])"
            className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <ArrowUp className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => boardStore.reorderSelected('backward')}
            title="Send backward (Ctrl/⌘+[)"
            className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <ArrowDown className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => boardStore.duplicateSelected()}
            title="Duplicate (Ctrl/⌘+D)"
            className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <Copy className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => boardStore.deleteSelected()}
            title="Delete (Del)"
            className="flex h-7 w-7 items-center justify-center rounded-lg text-rose-500 transition hover:bg-rose-50 dark:hover:bg-rose-500/15"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </>
      )}
    </div>
  );
};
