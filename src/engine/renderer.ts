import type {
  ArrowTip,
  BackgroundStyle,
  BoardElement,
  CameraState,
  CollaboratorPresence,
  ConnectorElement,
  FreehandElement,
  Rect,
  ShapeElement,
  SnapGuide,
  SnapTarget,
  StickyElement,
  TextElement,
  ThemeMode,
  Vec2,
} from '../types/board';
import {
  STICKY_THEMES,
  resolveAdaptiveColor,
  resolveAdaptiveFill,
} from '../constants/palette';
import { fitRectInViewport, getVisibleWorldRect } from './camera';
import { routeConnector } from './connectorRouting';
import {
  getElementAABB,
  getElementCenter,
  getElementsBoundsRect,
  getSelectionBounds,
  getSelectionHandles,
  isConnector,
  isFreehand,
  makeElementMap,
  rectsIntersect,
} from './geometry';
import { getElementAnchors, isSnappableTarget } from './snapping';
import { buildFontString, wrapTextLines } from './textLayout';

export interface RenderOverlayState {
  selectedIds: Set<string>;
  hoveredId: string | null;
  editingId: string | null;
  erasePendingIds: Set<string>;
  draftElement: BoardElement | null;
  marquee: Rect | null;
  snapTarget: SnapTarget | null;
  snapGuides: SnapGuide[];
  eraserCursorWorld: Vec2 | null;
  peers: CollaboratorPresence[];
  activeBoardId: string;
}

export function getSurfaceColors(theme: ThemeMode): {
  bg: string;
  dot: string;
  gridMinor: string;
  gridMajor: string;
} {
  if (theme === 'dark') {
    return {
      bg: '#12151C',
      dot: '#2D3546',
      gridMinor: '#1C222E',
      gridMajor: '#2A3344',
    };
  }
  if (theme === 'paper') {
    return {
      bg: '#F6EFE2',
      dot: '#D3C4AA',
      gridMinor: '#EAE0CD',
      gridMajor: '#D8C9AE',
    };
  }
  return {
    bg: '#F7F8FA',
    dot: '#CBD5E1',
    gridMinor: '#E7ECF2',
    gridMajor: '#D4DCE6',
  };
}

function chooseAdaptiveGridStep(zoom: number): number {
  let step = 28;
  while (step * zoom < 18) step *= 2;
  while (step * zoom > 92) step /= 2;
  return step;
}

function applyStrokeStyle(
  ctx: CanvasRenderingContext2D,
  style: BoardElement['strokeStyle'],
  width: number,
): void {
  if (style === 'dashed') {
    ctx.setLineDash([Math.max(8, width * 3.4), Math.max(5, width * 2.2)]);
    ctx.lineCap = 'round';
  } else if (style === 'dotted') {
    ctx.setLineDash([0.5, Math.max(6, width * 2.6)]);
    ctx.lineCap = 'round';
  } else {
    ctx.setLineDash([]);
    ctx.lineCap = 'round';
  }
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function traceRoundedPolyline(
  ctx: CanvasRenderingContext2D,
  pts: Vec2[],
  cornerRadius = 12,
): void {
  if (pts.length === 0) return;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  if (pts.length === 2) {
    ctx.lineTo(pts[1].x, pts[1].y);
    return;
  }

  for (let i = 1; i < pts.length - 1; i++) {
    const prev = pts[i - 1];
    const curr = pts[i];
    const next = pts[i + 1];

    const v1x = curr.x - prev.x;
    const v1y = curr.y - prev.y;
    const v2x = next.x - curr.x;
    const v2y = next.y - curr.y;
    const len1 = Math.hypot(v1x, v1y);
    const len2 = Math.hypot(v2x, v2y);

    if (len1 < 1 || len2 < 1) {
      ctx.lineTo(curr.x, curr.y);
      continue;
    }

    const r = Math.min(cornerRadius, len1 / 2, len2 / 2);
    const p1x = curr.x - (v1x / len1) * r;
    const p1y = curr.y - (v1y / len1) * r;
    const p2x = curr.x + (v2x / len2) * r;
    const p2y = curr.y + (v2y / len2) * r;
    ctx.lineTo(p1x, p1y);
    ctx.quadraticCurveTo(curr.x, curr.y, p2x, p2y);
  }

  const last = pts[pts.length - 1];
  ctx.lineTo(last.x, last.y);
}

export function drawBackground(
  ctx: CanvasRenderingContext2D,
  viewportW: number,
  viewportH: number,
  camera: CameraState,
  background: BackgroundStyle,
  theme: ThemeMode,
): void {
  const colors = getSurfaceColors(theme);
  ctx.fillStyle = colors.bg;
  ctx.fillRect(0, 0, viewportW, viewportH);

  if (background === 'blank') return;

  const step = chooseAdaptiveGridStep(camera.zoom);
  const visible = getVisibleWorldRect(camera, viewportW, viewportH, 40);
  const startX = Math.floor(visible.x / step) * step;
  const endX = Math.ceil((visible.x + visible.width) / step) * step;
  const startY = Math.floor(visible.y / step) * step;
  const endY = Math.ceil((visible.y + visible.height) / step) * step;

  const toScreenX = (wx: number) => (wx - camera.x) * camera.zoom + viewportW / 2;
  const toScreenY = (wy: number) => (wy - camera.y) * camera.zoom + viewportH / 2;

  if (background === 'dots') {
    const screenStep = step * camera.zoom;
    const alpha = Math.min(1, Math.max(0.28, (screenStep - 12) / 28));
    const radius = Math.min(1.8, Math.max(1.0, 0.9 + camera.zoom * 0.35));

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = colors.dot;
    ctx.beginPath();
    for (let x = startX; x <= endX; x += step) {
      const sx = toScreenX(x);
      for (let y = startY; y <= endY; y += step) {
        const sy = toScreenY(y);
        ctx.moveTo(sx + radius, sy);
        ctx.arc(sx, sy, radius, 0, Math.PI * 2);
      }
    }
    ctx.fill();
    ctx.restore();
    return;
  }

  const majorStep = step * 4;
  ctx.save();
  ctx.lineWidth = 1;

  ctx.strokeStyle = colors.gridMinor;
  ctx.beginPath();
  for (let x = startX; x <= endX; x += step) {
    if (Math.abs(x % majorStep) < 0.001) continue;
    const sx = Math.round(toScreenX(x)) + 0.5;
    ctx.moveTo(sx, 0);
    ctx.lineTo(sx, viewportH);
  }
  for (let y = startY; y <= endY; y += step) {
    if (Math.abs(y % majorStep) < 0.001) continue;
    const sy = Math.round(toScreenY(y)) + 0.5;
    ctx.moveTo(0, sy);
    ctx.lineTo(viewportW, sy);
  }
  ctx.stroke();

  ctx.strokeStyle = colors.gridMajor;
  ctx.beginPath();
  for (let x = startX; x <= endX; x += step) {
    if (Math.abs(x % majorStep) >= 0.001) continue;
    const sx = Math.round(toScreenX(x)) + 0.5;
    ctx.moveTo(sx, 0);
    ctx.lineTo(sx, viewportH);
  }
  for (let y = startY; y <= endY; y += step) {
    if (Math.abs(y % majorStep) >= 0.001) continue;
    const sy = Math.round(toScreenY(y)) + 0.5;
    ctx.moveTo(0, sy);
    ctx.lineTo(viewportW, sy);
  }
  ctx.stroke();
  ctx.restore();
}

function drawFreehand(
  ctx: CanvasRenderingContext2D,
  el: FreehandElement,
  theme: ThemeMode,
): void {
  const pts = el.points;
  if (pts.length === 0) return;

  const isHighlighter = el.type === 'highlighter';
  const strokeColor = resolveAdaptiveColor(el.strokeColor, theme, 'stroke');

  ctx.save();
  if (isHighlighter) {
    ctx.globalCompositeOperation = theme === 'dark' ? 'screen' : 'multiply';
    ctx.globalAlpha = Math.min(theme === 'dark' ? el.opacity * 0.65 : el.opacity, 0.85);
  } else {
    ctx.globalAlpha *= el.opacity;
  }

  ctx.strokeStyle = strokeColor;
  ctx.fillStyle = strokeColor;
  ctx.lineWidth = Math.max(1, el.strokeWidth);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.setLineDash([]);

  if (pts.length === 1) {
    ctx.beginPath();
    ctx.arc(el.x + pts[0].x, el.y + pts[0].y, el.strokeWidth / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  ctx.beginPath();
  ctx.moveTo(el.x + pts[0].x, el.y + pts[0].y);
  if (pts.length === 2) {
    ctx.lineTo(el.x + pts[1].x, el.y + pts[1].y);
  } else {
    for (let i = 1; i < pts.length - 1; i++) {
      const curr = pts[i];
      const next = pts[i + 1];
      const midX = el.x + (curr.x + next.x) / 2;
      const midY = el.y + (curr.y + next.y) / 2;
      ctx.quadraticCurveTo(el.x + curr.x, el.y + curr.y, midX, midY);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(el.x + last.x, el.y + last.y);
  }
  ctx.stroke();
  ctx.restore();
}

function drawShape(
  ctx: CanvasRenderingContext2D,
  el: ShapeElement,
  theme: ThemeMode,
  hideText: boolean,
): void {
  const { x, y, width: w, height: h } = el;
  const stroke = resolveAdaptiveColor(el.strokeColor, theme, 'stroke');
  const radius =
    el.type === 'roundedRect'
      ? el.cornerRadius ?? Math.min(16, w * 0.16, h * 0.16)
      : el.cornerRadius ?? 0;
  const showShadow = el.shadow !== false;

  ctx.save();
  ctx.beginPath();
  if (el.type === 'rectangle') {
    if (radius > 0) drawRoundedRectPath(ctx, x, y, w, h, radius);
    else ctx.rect(x, y, w, h);
  } else if (el.type === 'roundedRect') {
    drawRoundedRectPath(ctx, x, y, w, h, radius);
  } else if (el.type === 'ellipse') {
    ctx.ellipse(x + w / 2, y + h / 2, Math.max(0.5, w / 2), Math.max(0.5, h / 2), 0, 0, Math.PI * 2);
  } else {
    ctx.moveTo(x + w / 2, y);
    ctx.lineTo(x + w, y + h / 2);
    ctx.lineTo(x + w / 2, y + h);
    ctx.lineTo(x, y + h / 2);
    ctx.closePath();
  }

  if (el.fillColor !== 'transparent') {
    ctx.save();
    if (showShadow) {
      ctx.shadowColor =
        theme === 'dark'
          ? 'rgba(0,0,0,0.42)'
          : theme === 'paper'
            ? 'rgba(68, 50, 26, 0.09)'
            : 'rgba(15,23,42,0.08)';
      ctx.shadowBlur = 14;
      ctx.shadowOffsetY = 4;
    }
    ctx.fillStyle = resolveAdaptiveFill(el.fillColor, theme);
    ctx.fill();
    ctx.restore();
  }

  if (el.strokeWidth > 0 && stroke !== 'transparent') {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = el.strokeWidth;
    ctx.lineJoin = 'round';
    applyStrokeStyle(ctx, el.strokeStyle, el.strokeWidth);
    ctx.stroke();
  }

  if (!hideText && el.text && el.text.trim()) {
    ctx.setLineDash([]);
    const fontSize = el.fontSize ?? 16;
    const family = el.fontFamily ?? 'sans';
    const font = buildFontString(fontSize, family, 'semibold');
    const padX = el.type === 'diamond' ? Math.max(16, w * 0.18) : 14;
    const maxW = Math.max(24, w - padX * 2);
    const lines = wrapTextLines(el.text, maxW, font, ctx);
    const lineHeight = fontSize * 1.3;
    const totalH = lines.length * lineHeight;
    const textColor = el.textColor ?? resolveAdaptiveColor(el.strokeColor, theme, 'text');
    const align = el.textAlign ?? 'center';

    ctx.font = font;
    ctx.fillStyle = textColor;
    ctx.textBaseline = 'middle';
    ctx.textAlign = align;

    const anchorX = align === 'left' ? x + padX : align === 'right' ? x + w - padX : x + w / 2;
    let currY = y + h / 2 - totalH / 2 + lineHeight / 2;
    for (const line of lines) {
      ctx.fillText(line, anchorX, currY);
      currY += lineHeight;
    }
  }
  ctx.restore();
}

function drawSticky(
  ctx: CanvasRenderingContext2D,
  el: StickyElement,
  theme: ThemeMode,
  hideText: boolean,
): void {
  const spec = STICKY_THEMES[el.theme] ?? STICKY_THEMES.buttercup;
  const { x, y, width: w, height: h } = el;
  const radius = el.cornerRadius ?? Math.min(12, w * 0.08, h * 0.08);
  const foldSize = Math.min(20, w * 0.14, h * 0.14);
  const showShadow = el.shadow !== false;

  ctx.save();
  ctx.save();
  if (showShadow) {
    ctx.shadowColor = theme === 'dark' ? 'rgba(0,0,0,0.48)' : 'rgba(15,23,42,0.13)';
    ctx.shadowBlur = 18;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 6;
  }
  drawRoundedRectPath(ctx, x, y, w, h, radius);
  ctx.fillStyle = spec.fill;
  ctx.fill();
  ctx.restore();

  ctx.save();
  drawRoundedRectPath(ctx, x, y, w, h, radius);
  ctx.clip();
  ctx.fillStyle = 'rgba(255,255,255,0.34)';
  ctx.fillRect(x, y, w, 6);

  if (foldSize > 8) {
    ctx.beginPath();
    ctx.moveTo(x + w - foldSize, y + h);
    ctx.lineTo(x + w, y + h - foldSize);
    ctx.lineTo(x + w, y + h);
    ctx.closePath();
    ctx.fillStyle = spec.fold;
    ctx.fill();
    ctx.strokeStyle = spec.border;
    ctx.lineWidth = 0.75;
    ctx.stroke();
  }
  ctx.restore();

  drawRoundedRectPath(ctx, x, y, w, h, radius);
  ctx.strokeStyle = spec.border;
  ctx.lineWidth = 1.25;
  ctx.stroke();

  if (!hideText && el.text) {
    const pad = 16;
    const maxW = Math.max(24, w - pad * 2);
    const font = buildFontString(el.fontSize, el.fontFamily, 'normal');
    const lines = wrapTextLines(el.text, maxW, font, ctx);
    const lineHeight = el.fontSize * 1.32;
    const totalH = lines.length * lineHeight;

    ctx.font = font;
    ctx.fillStyle = spec.text;
    ctx.textBaseline = 'middle';
    ctx.textAlign = el.textAlign;

    const anchorX =
      el.textAlign === 'left'
        ? x + pad
        : el.textAlign === 'right'
          ? x + w - pad
          : x + w / 2;

    let startY = y + h / 2 - totalH / 2 + lineHeight / 2;
    if (totalH > h - pad * 2) {
      startY = y + pad + lineHeight / 2;
    }

    ctx.save();
    ctx.beginPath();
    ctx.rect(x + 6, y + 6, w - 12, h - 12);
    ctx.clip();
    for (const line of lines) {
      ctx.fillText(line, anchorX, startY);
      startY += lineHeight;
    }
    ctx.restore();
  }
  ctx.restore();
}

function drawTextElement(
  ctx: CanvasRenderingContext2D,
  el: TextElement,
  theme: ThemeMode,
  hideText: boolean,
): void {
  if (hideText || !el.text) return;
  const color = resolveAdaptiveColor(el.strokeColor, theme, 'text');
  const font = buildFontString(el.fontSize, el.fontFamily, el.fontWeight);
  const lineHeight = el.fontSize * 1.35;
  const lines = el.autoWidth
    ? el.text.split('\n')
    : wrapTextLines(el.text, Math.max(24, el.width), font, ctx);

  ctx.save();
  if (el.shadow) {
    ctx.shadowColor = theme === 'dark' ? 'rgba(0,0,0,0.65)' : 'rgba(15,23,42,0.2)';
    ctx.shadowBlur = 8;
    ctx.shadowOffsetY = 2;
  }
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textBaseline = 'top';
  ctx.textAlign = el.textAlign;

  const anchorX =
    el.textAlign === 'left'
      ? el.x
      : el.textAlign === 'right'
        ? el.x + el.width
        : el.x + el.width / 2;

  let cy = el.y + 2;
  for (const line of lines) {
    ctx.fillText(line, anchorX, cy);
    cy += lineHeight;
  }
  ctx.restore();
}

function drawTip(
  ctx: CanvasRenderingContext2D,
  tip: ArrowTip,
  point: Vec2,
  angle: number,
  size: number,
  color: string,
): void {
  if (tip === 'none') return;
  ctx.save();
  ctx.translate(point.x, point.y);
  ctx.rotate(angle);
  ctx.setLineDash([]);

  if (tip === 'dot') {
    ctx.beginPath();
    ctx.fillStyle = color;
    ctx.arc(0, 0, Math.max(4, size * 0.45), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  ctx.beginPath();
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(2, size * 0.24);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.moveTo(-size, -size * 0.56);
  ctx.lineTo(0, 0);
  ctx.lineTo(-size, size * 0.56);
  ctx.stroke();
  ctx.restore();
}

function drawConnector(
  ctx: CanvasRenderingContext2D,
  el: ConnectorElement,
  theme: ThemeMode,
  elementsById?: ReadonlyMap<string, BoardElement>,
): void {
  const color = resolveAdaptiveColor(el.strokeColor, theme, 'stroke');
  const routed = routeConnector(el, elementsById);
  const tipSize = Math.max(10, el.strokeWidth * 4.2);
  const dist = Math.hypot(el.end.x - el.start.x, el.end.y - el.start.y);

  ctx.save();
  if (el.shadow) {
    ctx.shadowColor = theme === 'dark' ? 'rgba(0,0,0,0.5)' : 'rgba(15,23,42,0.16)';
    ctx.shadowBlur = 8;
    ctx.shadowOffsetY = 2;
  }
  ctx.strokeStyle = color;
  ctx.lineWidth = el.strokeWidth;
  ctx.lineJoin = 'round';
  applyStrokeStyle(ctx, el.strokeStyle, el.strokeWidth);

  if (routed.routing === 'curved' && routed.bezier) {
    const [p0, p1, p2, p3] = routed.bezier;
    ctx.beginPath();
    ctx.moveTo(p0.x, p0.y);
    ctx.bezierCurveTo(p1.x, p1.y, p2.x, p2.y, p3.x, p3.y);
    ctx.stroke();
  } else if (routed.routing === 'orthogonal') {
    traceRoundedPolyline(ctx, routed.polyline, 12);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(el.start.x, el.start.y);
    ctx.lineTo(el.end.x, el.end.y);
    ctx.stroke();
  }

  if (dist > 4) {
    if (el.startArrow !== 'none') {
      drawTip(ctx, el.startArrow, el.start, routed.startTipAngle, tipSize, color);
    }
    if (el.endArrow !== 'none') {
      drawTip(ctx, el.endArrow, el.end, routed.endTipAngle, tipSize, color);
    }
  }
  ctx.restore();
}

export function renderElement(
  ctx: CanvasRenderingContext2D,
  el: BoardElement,
  theme: ThemeMode,
  options?: {
    hideText?: boolean;
    erasePreview?: boolean;
    elementsById?: ReadonlyMap<string, BoardElement>;
  },
): void {
  if (el.hidden) return;
  ctx.save();
  const baseAlpha = options?.erasePreview ? el.opacity * 0.26 : el.opacity;
  ctx.globalAlpha = baseAlpha;

  if (isConnector(el)) {
    drawConnector(ctx, el, theme, options?.elementsById);
    ctx.restore();
    return;
  }

  if (el.rotation !== 0) {
    const center = getElementCenter(el);
    ctx.translate(center.x, center.y);
    ctx.rotate(el.rotation);
    ctx.translate(-center.x, -center.y);
  }

  const hideText = Boolean(options?.hideText);
  if (isFreehand(el)) {
    drawFreehand(ctx, el, theme);
  } else if (el.type === 'sticky') {
    drawSticky(ctx, el, theme, hideText);
  } else if (el.type === 'text') {
    drawTextElement(ctx, el, theme, hideText);
  } else {
    drawShape(ctx, el, theme, hideText);
  }

  ctx.restore();
}

function drawSnapGuides(
  ctx: CanvasRenderingContext2D,
  guides: SnapGuide[],
  zoom: number,
): void {
  if (guides.length === 0) return;
  ctx.save();
  ctx.strokeStyle = '#EC4899';
  ctx.lineWidth = 1.15 / zoom;
  ctx.setLineDash([4 / zoom, 3 / zoom]);
  for (const g of guides) {
    ctx.beginPath();
    if (g.axis === 'x') {
      ctx.moveTo(g.pos, g.from);
      ctx.lineTo(g.pos, g.to);
    } else {
      ctx.moveTo(g.from, g.pos);
      ctx.lineTo(g.to, g.pos);
    }
    ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.restore();
}

function drawLockBadge(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  zoom: number,
): void {
  const s = 1 / zoom;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.fillStyle = '#FFFFFF';
  ctx.strokeStyle = '#64748B';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(0, 0, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // Tiny padlock silhouette
  ctx.strokeStyle = '#475569';
  ctx.fillStyle = '#475569';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(0, -2, 2.5, Math.PI, 0);
  ctx.stroke();
  ctx.fillRect(-3.5, -1.5, 7, 5.2);
  ctx.restore();
}

function drawSelectionChrome(
  ctx: CanvasRenderingContext2D,
  elements: BoardElement[],
  elementsById: ReadonlyMap<string, BoardElement>,
  camera: CameraState,
  overlay: RenderOverlayState,
): void {
  const zoom = camera.zoom;
  const accent = '#4F46E5';

  if (overlay.hoveredId && !overlay.selectedIds.has(overlay.hoveredId) && !overlay.editingId) {
    const hovered = elementsById.get(overlay.hoveredId);
    if (hovered && !hovered.hidden) {
      ctx.save();
      ctx.strokeStyle = hovered.locked
        ? 'rgba(100, 116, 139, 0.55)'
        : 'rgba(79, 70, 229, 0.45)';
      ctx.lineWidth = 1.5 / zoom;
      if (isConnector(hovered)) {
        const routed = routeConnector(hovered, elementsById);
        if (routed.routing === 'curved' && routed.bezier) {
          const [p0, p1, p2, p3] = routed.bezier;
          ctx.beginPath();
          ctx.moveTo(p0.x, p0.y);
          ctx.bezierCurveTo(p1.x, p1.y, p2.x, p2.y, p3.x, p3.y);
          ctx.stroke();
        } else {
          traceRoundedPolyline(ctx, routed.polyline, 12);
          ctx.stroke();
        }
      } else {
        const c = getElementCenter(hovered);
        ctx.translate(c.x, c.y);
        ctx.rotate(hovered.rotation);
        ctx.translate(-c.x, -c.y);
        ctx.strokeRect(
          hovered.x - 2 / zoom,
          hovered.y - 2 / zoom,
          hovered.width + 4 / zoom,
          hovered.height + 4 / zoom,
        );
      }
      ctx.restore();
    }
  }

  const selectedEls = elements.filter((e) => !e.hidden && overlay.selectedIds.has(e.id));
  if (selectedEls.length === 0) return;

  const allLocked = selectedEls.every((e) => e.locked);
  const frameColor = allLocked ? '#64748B' : accent;

  const singleConnector =
    selectedEls.length === 1 && isConnector(selectedEls[0]) ? selectedEls[0] : null;
  const bounds = getSelectionBounds(selectedEls, elementsById);
  if (!bounds) return;

  ctx.save();
  if (singleConnector) {
    if (allLocked) {
      drawLockBadge(ctx, singleConnector.end.x, singleConnector.end.y, zoom);
      ctx.restore();
      return;
    }
    const handles = getSelectionHandles(bounds, zoom, singleConnector);
    const r = 6 / zoom;
    for (const h of handles) {
      ctx.beginPath();
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = frameColor;
      ctx.lineWidth = 2 / zoom;
      ctx.arc(h.point.x, h.point.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  ctx.save();
  ctx.translate(bounds.center.x, bounds.center.y);
  ctx.rotate(bounds.rotation);
  ctx.translate(-bounds.center.x, -bounds.center.y);

  ctx.strokeStyle = frameColor;
  ctx.lineWidth = 1.5 / zoom;
  ctx.setLineDash(allLocked ? [5 / zoom, 4 / zoom] : []);
  ctx.strokeRect(bounds.x, bounds.y, bounds.width, bounds.height);

  if (selectedEls.length > 1) {
    ctx.strokeStyle = allLocked ? 'rgba(100,116,139,0.35)' : 'rgba(79, 70, 229, 0.32)';
    ctx.lineWidth = 1 / zoom;
    ctx.setLineDash([4 / zoom, 3 / zoom]);
    for (const el of selectedEls) {
      if (isConnector(el)) continue;
      ctx.save();
      const c = getElementCenter(el);
      ctx.translate(c.x, c.y);
      ctx.rotate(el.rotation);
      ctx.translate(-c.x, -c.y);
      ctx.strokeRect(el.x, el.y, el.width, el.height);
      ctx.restore();
    }
    ctx.setLineDash([]);
  }

  if (allLocked) {
    drawLockBadge(ctx, bounds.x + bounds.width, bounds.y, zoom);
    ctx.restore();
    ctx.restore();
    return;
  }

  const rotOffset = 28 / zoom;
  const topMidX = bounds.x + bounds.width / 2;
  ctx.strokeStyle = frameColor;
  ctx.lineWidth = 1.5 / zoom;
  ctx.beginPath();
  ctx.moveTo(topMidX, bounds.y);
  ctx.lineTo(topMidX, bounds.y - rotOffset);
  ctx.stroke();
  ctx.restore();

  const handles = getSelectionHandles(bounds, zoom);
  const hs = 8 / zoom;
  for (const h of handles) {
    ctx.beginPath();
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = frameColor;
    ctx.lineWidth = 1.75 / zoom;
    if (h.id === 'rotate') {
      ctx.arc(h.point.x, h.point.y, 5.5 / zoom, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.rect(h.point.x - hs / 2, h.point.y - hs / 2, hs, hs);
      ctx.fill();
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawSnapIndicator(
  ctx: CanvasRenderingContext2D,
  elementsById: ReadonlyMap<string, BoardElement>,
  snap: SnapTarget,
  zoom: number,
): void {
  const target = elementsById.get(snap.elementId);
  ctx.save();
  if (target && isSnappableTarget(target)) {
    const c = getElementCenter(target);
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate(target.rotation);
    ctx.translate(-c.x, -c.y);
    ctx.strokeStyle = 'rgba(79, 70, 229, 0.55)';
    ctx.lineWidth = 2 / zoom;
    ctx.setLineDash([5 / zoom, 4 / zoom]);
    ctx.strokeRect(target.x - 4 / zoom, target.y - 4 / zoom, target.width + 8 / zoom, target.height + 8 / zoom);
    ctx.restore();

    const anchors = getElementAnchors(target);
    for (const a of anchors) {
      const isActive = a.anchor === snap.anchor;
      ctx.beginPath();
      if (isActive) {
        ctx.fillStyle = 'rgba(79, 70, 229, 0.22)';
        ctx.arc(a.point.x, a.point.y, 12 / zoom, 0, Math.PI * 2);
        ctx.fill();

        ctx.beginPath();
        ctx.fillStyle = '#4F46E5';
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 2 / zoom;
        ctx.arc(a.point.x, a.point.y, 5 / zoom, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.fillStyle = '#FFFFFF';
        ctx.strokeStyle = 'rgba(79, 70, 229, 0.65)';
        ctx.lineWidth = 1.5 / zoom;
        ctx.arc(a.point.x, a.point.y, 3.5 / zoom, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }
  }
  ctx.restore();
}

function drawPeerCursors(
  ctx: CanvasRenderingContext2D,
  peers: CollaboratorPresence[],
  activeBoardId: string,
  camera: CameraState,
  viewportW: number,
  viewportH: number,
): void {
  for (const peer of peers) {
    if (peer.boardId !== activeBoardId || !peer.cursor) continue;
    const sx = (peer.cursor.x - camera.x) * camera.zoom + viewportW / 2;
    const sy = (peer.cursor.y - camera.y) * camera.zoom + viewportH / 2;
    if (sx < -60 || sy < -60 || sx > viewportW + 60 || sy > viewportH + 60) continue;

    ctx.save();
    ctx.translate(sx, sy);

    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, 16);
    ctx.lineTo(4.5, 12);
    ctx.lineTo(11, 12.5);
    ctx.closePath();
    ctx.fillStyle = peer.color;
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 1.5;
    ctx.fill();
    ctx.stroke();

    ctx.font = '600 11px "Plus Jakarta Sans", system-ui, sans-serif';
    const label = peer.name || 'Guest';
    const textW = ctx.measureText(label).width;
    const pillX = 12;
    const pillY = 14;
    const pillW = textW + 14;
    const pillH = 20;
    drawRoundedRectPath(ctx, pillX, pillY, pillW, pillH, 10);
    ctx.fillStyle = peer.color;
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText(label, pillX + 7, pillY + pillH / 2 + 0.5);

    ctx.restore();
  }
}

export function renderSceneFrame(
  ctx: CanvasRenderingContext2D,
  viewportW: number,
  viewportH: number,
  dpr: number,
  camera: CameraState,
  background: BackgroundStyle,
  theme: ThemeMode,
  elements: BoardElement[],
  overlay: RenderOverlayState,
): void {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  drawBackground(ctx, viewportW, viewportH, camera, background, theme);

  const elementsById = makeElementMap(elements);
  const visible = getVisibleWorldRect(camera, viewportW, viewportH, 140);
  ctx.save();
  ctx.translate(viewportW / 2, viewportH / 2);
  ctx.scale(camera.zoom, camera.zoom);
  ctx.translate(-camera.x, -camera.y);

  for (let i = 0; i < elements.length; i++) {
    const el = elements[i];
    if (el.hidden) continue;
    if (!rectsIntersect(visible, getElementAABB(el, elementsById))) continue;
    renderElement(ctx, el, theme, {
      hideText: el.id === overlay.editingId,
      erasePreview: overlay.erasePendingIds.has(el.id),
      elementsById,
    });
  }

  if (overlay.draftElement) {
    renderElement(ctx, overlay.draftElement, theme, { elementsById });
  }

  if (overlay.snapGuides.length > 0) {
    drawSnapGuides(ctx, overlay.snapGuides, camera.zoom);
  }

  if (overlay.snapTarget) {
    drawSnapIndicator(ctx, elementsById, overlay.snapTarget, camera.zoom);
  }

  if (overlay.marquee) {
    ctx.save();
    ctx.fillStyle = 'rgba(79, 70, 229, 0.1)';
    ctx.strokeStyle = '#4F46E5';
    ctx.lineWidth = 1.25 / camera.zoom;
    ctx.fillRect(overlay.marquee.x, overlay.marquee.y, overlay.marquee.width, overlay.marquee.height);
    ctx.strokeRect(overlay.marquee.x, overlay.marquee.y, overlay.marquee.width, overlay.marquee.height);
    ctx.restore();
  }

  if (overlay.eraserCursorWorld) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(overlay.eraserCursorWorld.x, overlay.eraserCursorWorld.y, 12 / camera.zoom, 0, Math.PI * 2);
    ctx.fillStyle = theme === 'dark' ? 'rgba(244, 63, 94, 0.18)' : 'rgba(244, 63, 94, 0.12)';
    ctx.strokeStyle = 'rgba(225, 29, 72, 0.72)';
    ctx.lineWidth = 1.5 / camera.zoom;
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  if (!overlay.editingId) {
    drawSelectionChrome(ctx, elements, elementsById, camera, overlay);
  }

  ctx.restore();

  if (overlay.peers.length > 0) {
    drawPeerCursors(ctx, overlay.peers, overlay.activeBoardId, camera, viewportW, viewportH);
  }
}

export function renderBoardThumbnail(
  canvas: HTMLCanvasElement,
  elements: BoardElement[],
  theme: ThemeMode,
  width: number,
  height: number,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const colors = getSurfaceColors(theme);
  ctx.fillStyle = colors.bg;
  ctx.fillRect(0, 0, width, height);

  const visibleEls = elements.filter((e) => !e.hidden);
  if (visibleEls.length === 0) return;

  const elementsById = makeElementMap(visibleEls);
  const bounds = getElementsBoundsRect(visibleEls, elementsById, false);
  if (!bounds) return;

  const cam = fitRectInViewport(bounds, width, height, 8, 1.0);
  ctx.save();
  ctx.translate(width / 2, height / 2);
  ctx.scale(cam.zoom, cam.zoom);
  ctx.translate(-cam.x, -cam.y);
  for (let i = 0; i < visibleEls.length; i++) {
    renderElement(ctx, visibleEls[i], theme, { elementsById });
  }
  ctx.restore();
}
