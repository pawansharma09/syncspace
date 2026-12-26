import type {
  BackgroundStyle,
  BoardElement,
  CameraState,
  Rect,
  ThemeMode,
} from '../types/board';
import { getElementsBoundsRect, makeElementMap } from './geometry';
import { drawBackground, getSurfaceColors, renderElement } from './renderer';

export interface PngExportOptions {
  scale: 1 | 2 | 3;
  backgroundMode: 'solid' | 'transparent';
  includePattern: boolean;
  background: BackgroundStyle;
  scope: 'board' | 'selection';
  selectedIds?: string[];
  padding?: number;
}

export interface ExportBoundsInfo {
  targetElements: BoardElement[];
  allElementsById: Map<string, BoardElement>;
  contentRect: Rect;
  logicalWidth: number;
  logicalHeight: number;
  pixelWidth: number;
  pixelHeight: number;
  effectiveScale: number;
  clamped: boolean;
}

const MAX_CANVAS_SIDE = 8192;
const MAX_CANVAS_AREA = 36_000_000;

export function resolveExportTarget(
  elements: readonly BoardElement[],
  scope: 'board' | 'selection',
  selectedIds?: readonly string[],
  padding = 48,
): {
  targetElements: BoardElement[];
  allElementsById: Map<string, BoardElement>;
  contentRect: Rect;
  logicalWidth: number;
  logicalHeight: number;
} {
  const allVisible = elements.filter((e) => !e.hidden);
  const allElementsById = makeElementMap(allVisible);

  const selSet = new Set(selectedIds ?? []);
  const targetElements =
    scope === 'selection' && selSet.size > 0
      ? allVisible.filter((e) => selSet.has(e.id))
      : allVisible;

  const bounds = getElementsBoundsRect(targetElements, allElementsById, false);
  const contentRect: Rect = bounds ?? { x: -400, y: -250, width: 800, height: 500 };
  const logicalWidth = Math.max(120, Math.ceil(contentRect.width + padding * 2));
  const logicalHeight = Math.max(90, Math.ceil(contentRect.height + padding * 2));

  return { targetElements, allElementsById, contentRect, logicalWidth, logicalHeight };
}

export function estimateExportDimensions(
  elements: readonly BoardElement[],
  scope: 'board' | 'selection',
  selectedIds: readonly string[] | undefined,
  requestedScale: 1 | 2 | 3,
  padding = 48,
): ExportBoundsInfo {
  const base = resolveExportTarget(elements, scope, selectedIds, padding);
  const maxBySide = Math.min(
    MAX_CANVAS_SIDE / base.logicalWidth,
    MAX_CANVAS_SIDE / base.logicalHeight,
  );
  const maxByArea = Math.sqrt(MAX_CANVAS_AREA / (base.logicalWidth * base.logicalHeight));
  const effectiveScale = Math.max(0.1, Math.min(requestedScale, maxBySide, maxByArea));
  const clamped = effectiveScale < requestedScale - 0.01;

  return {
    ...base,
    pixelWidth: Math.max(1, Math.round(base.logicalWidth * effectiveScale)),
    pixelHeight: Math.max(1, Math.round(base.logicalHeight * effectiveScale)),
    effectiveScale,
    clamped,
  };
}

export function renderExportToCanvas(
  elements: readonly BoardElement[],
  theme: ThemeMode,
  options: PngExportOptions,
): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const info = estimateExportDimensions(
    elements,
    options.scope,
    options.selectedIds,
    options.scale,
    options.padding ?? 48,
  );

  const canvas = document.createElement('canvas');
  canvas.width = info.pixelWidth;
  canvas.height = info.pixelHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.setTransform(info.effectiveScale, 0, 0, info.effectiveScale, 0, 0);
  const exportCam: CameraState = {
    x: info.contentRect.x + info.contentRect.width / 2,
    y: info.contentRect.y + info.contentRect.height / 2,
    zoom: 1,
  };

  if (options.backgroundMode === 'solid') {
    if (options.includePattern) {
      drawBackground(ctx, info.logicalWidth, info.logicalHeight, exportCam, options.background, theme);
    } else {
      ctx.fillStyle = getSurfaceColors(theme).bg;
      ctx.fillRect(0, 0, info.logicalWidth, info.logicalHeight);
    }
  } else {
    ctx.clearRect(0, 0, info.logicalWidth, info.logicalHeight);
  }

  ctx.save();
  ctx.translate(info.logicalWidth / 2 - exportCam.x, info.logicalHeight / 2 - exportCam.y);
  for (let i = 0; i < info.targetElements.length; i++) {
    renderElement(ctx, info.targetElements[i], theme, {
      elementsById: info.allElementsById,
    });
  }
  ctx.restore();

  return canvas;
}

export async function exportBoardToPngBlob(
  elements: readonly BoardElement[],
  theme: ThemeMode,
  options: PngExportOptions,
): Promise<Blob | null> {
  const canvas = renderExportToCanvas(elements, theme, options);
  if (!canvas) return null;
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/png');
  });
}
