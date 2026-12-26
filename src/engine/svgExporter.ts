import type {
  ArrowTip,
  BackgroundStyle,
  BoardElement,
  ConnectorElement,
  FreehandElement,
  ShapeElement,
  StickyElement,
  StrokeStyle,
  TextElement,
  ThemeMode,
  Vec2,
} from '../types/board';
import { FONT_FAMILY_CSS, STICKY_THEMES, resolveAdaptiveColor, resolveAdaptiveFill } from '../constants/palette';
import { routeConnector } from './connectorRouting';
import { getElementCenter, isConnector, isFreehand } from './geometry';
import { resolveExportTarget } from './pngExporter';
import { getSurfaceColors } from './renderer';
import { buildFontString, wrapTextLines } from './textLayout';

export interface SvgExportOptions {
  backgroundMode: 'solid' | 'transparent';
  includePattern: boolean;
  background: BackgroundStyle;
  scope: 'board' | 'selection';
  selectedIds?: string[];
  title?: string;
  padding?: number;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function num(n: number): string {
  if (!Number.isFinite(n)) return '0';
  const rounded = Math.round(n * 100) / 100;
  return Object.is(rounded, -0) ? '0' : String(rounded);
}

function dashArrayAttr(style: StrokeStyle, width: number): string {
  if (style === 'dashed') {
    return ` stroke-dasharray="${num(Math.max(8, width * 3.4))} ${num(Math.max(5, width * 2.2))}"`;
  }
  if (style === 'dotted') {
    return ` stroke-dasharray="0.5 ${num(Math.max(6, width * 2.6))}"`;
  }
  return '';
}

function rotateTransformAttr(el: BoardElement): string {
  if (!el.rotation) return '';
  const c = getElementCenter(el);
  const deg = (el.rotation * 180) / Math.PI;
  return ` transform="rotate(${num(deg)} ${num(c.x)} ${num(c.y)})"`;
}

function textAnchorFromAlign(align: 'left' | 'center' | 'right'): 'start' | 'middle' | 'end' {
  if (align === 'left') return 'start';
  if (align === 'right') return 'end';
  return 'middle';
}

function buildRoundedPolylinePath(pts: Vec2[], cornerRadius = 12): string {
  if (pts.length === 0) return '';
  if (pts.length === 1) return `M ${num(pts[0].x)} ${num(pts[0].y)}`;
  let d = `M ${num(pts[0].x)} ${num(pts[0].y)}`;
  if (pts.length === 2) {
    return `${d} L ${num(pts[1].x)} ${num(pts[1].y)}`;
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
      d += ` L ${num(curr.x)} ${num(curr.y)}`;
      continue;
    }

    const r = Math.min(cornerRadius, len1 / 2, len2 / 2);
    const p1x = curr.x - (v1x / len1) * r;
    const p1y = curr.y - (v1y / len1) * r;
    const p2x = curr.x + (v2x / len2) * r;
    const p2y = curr.y + (v2y / len2) * r;
    d += ` L ${num(p1x)} ${num(p1y)} Q ${num(curr.x)} ${num(curr.y)} ${num(p2x)} ${num(p2y)}`;
  }

  const last = pts[pts.length - 1];
  d += ` L ${num(last.x)} ${num(last.y)}`;
  return d;
}

function renderMultilineTextSvg(
  lines: string[],
  anchorX: number,
  firstBaselineY: number,
  lineHeight: number,
  attrs: {
    fontFamily: string;
    fontSize: number;
    fontWeight: number;
    fill: string;
    align: 'left' | 'center' | 'right';
    filter?: string;
    clipPathId?: string;
  },
): string {
  if (lines.length === 0) return '';
  const clip = attrs.clipPathId ? ` clip-path="url(#${attrs.clipPathId})"` : '';
  const filter = attrs.filter ? ` filter="url(#${attrs.filter})"` : '';
  const tspans = lines
    .map((line, i) => {
      const y = firstBaselineY + i * lineHeight;
      const safe = line === '' ? '&#160;' : escapeXml(line);
      return `<tspan x="${num(anchorX)}" y="${num(y)}">${safe}</tspan>`;
    })
    .join('');

  return `<text font-family="${escapeXml(attrs.fontFamily)}" font-size="${num(attrs.fontSize)}" font-weight="${attrs.fontWeight}" fill="${escapeXml(attrs.fill)}" text-anchor="${textAnchorFromAlign(attrs.align)}" dominant-baseline="central"${filter}${clip}>${tspans}</text>`;
}

function renderFreehandSvg(el: FreehandElement, theme: ThemeMode): string {
  const pts = el.points;
  if (pts.length === 0) return '';
  const isHighlighter = el.type === 'highlighter';
  const strokeColor = resolveAdaptiveColor(el.strokeColor, theme, 'stroke');
  const alpha = isHighlighter
    ? Math.min(theme === 'dark' ? el.opacity * 0.65 : el.opacity, 0.85)
    : el.opacity;
  const blendStyle = isHighlighter
    ? ` style="mix-blend-mode:${theme === 'dark' ? 'screen' : 'multiply'}"`
    : '';
  const transform = rotateTransformAttr(el);

  if (pts.length === 1) {
    return `<circle cx="${num(el.x + pts[0].x)}" cy="${num(el.y + pts[0].y)}" r="${num(el.strokeWidth / 2)}" fill="${escapeXml(strokeColor)}" opacity="${num(alpha)}"${blendStyle}${transform} />`;
  }

  let d = `M ${num(el.x + pts[0].x)} ${num(el.y + pts[0].y)}`;
  if (pts.length === 2) {
    d += ` L ${num(el.x + pts[1].x)} ${num(el.y + pts[1].y)}`;
  } else {
    for (let i = 1; i < pts.length - 1; i++) {
      const curr = pts[i];
      const next = pts[i + 1];
      const midX = el.x + (curr.x + next.x) / 2;
      const midY = el.y + (curr.y + next.y) / 2;
      d += ` Q ${num(el.x + curr.x)} ${num(el.y + curr.y)} ${num(midX)} ${num(midY)}`;
    }
    const last = pts[pts.length - 1];
    d += ` L ${num(el.x + last.x)} ${num(el.y + last.y)}`;
  }

  return `<path d="${d}" fill="none" stroke="${escapeXml(strokeColor)}" stroke-width="${num(Math.max(1, el.strokeWidth))}" stroke-linecap="round" stroke-linejoin="round" opacity="${num(alpha)}"${blendStyle}${transform} />`;
}

function renderShapeSvg(el: ShapeElement, theme: ThemeMode): string {
  const { x, y, width: w, height: h } = el;
  const stroke = resolveAdaptiveColor(el.strokeColor, theme, 'stroke');
  const radius =
    el.type === 'roundedRect'
      ? Math.max(0, Math.min(el.cornerRadius ?? Math.min(16, w * 0.16, h * 0.16), w / 2, h / 2))
      : Math.max(0, Math.min(el.cornerRadius ?? 0, w / 2, h / 2));
  const hasFill = el.fillColor !== 'transparent';
  const fill = hasFill ? escapeXml(resolveAdaptiveFill(el.fillColor, theme)) : 'none';
  const strokeAttr =
    el.strokeWidth > 0 && stroke !== 'transparent'
      ? ` stroke="${escapeXml(stroke)}" stroke-width="${num(el.strokeWidth)}" stroke-linecap="round" stroke-linejoin="round"${dashArrayAttr(el.strokeStyle, el.strokeWidth)}`
      : ' stroke="none"';
  const filterAttr =
    hasFill && el.shadow !== false
      ? ` filter="url(#${theme === 'dark' ? 'shadow-shape-dark' : 'shadow-shape-light'})"`
      : '';

  let geom = '';
  if (el.type === 'rectangle' || el.type === 'roundedRect') {
    geom = `<rect x="${num(x)}" y="${num(y)}" width="${num(w)}" height="${num(h)}" rx="${num(radius)}" ry="${num(radius)}" fill="${fill}"${strokeAttr}${filterAttr} />`;
  } else if (el.type === 'ellipse') {
    geom = `<ellipse cx="${num(x + w / 2)}" cy="${num(y + h / 2)}" rx="${num(Math.max(0.5, w / 2))}" ry="${num(Math.max(0.5, h / 2))}" fill="${fill}"${strokeAttr}${filterAttr} />`;
  } else {
    const pts = `${num(x + w / 2)},${num(y)} ${num(x + w)},${num(y + h / 2)} ${num(x + w / 2)},${num(y + h)} ${num(x)},${num(y + h / 2)}`;
    geom = `<polygon points="${pts}" fill="${fill}"${strokeAttr}${filterAttr} />`;
  }

  let label = '';
  if (el.text && el.text.trim()) {
    const fontSize = el.fontSize ?? 16;
    const family = el.fontFamily ?? 'sans';
    const fontStr = buildFontString(fontSize, family, 'semibold');
    const padX = el.type === 'diamond' ? Math.max(16, w * 0.18) : 14;
    const maxW = Math.max(24, w - padX * 2);
    const lines = wrapTextLines(el.text, maxW, fontStr);
    const lineHeight = fontSize * 1.3;
    const totalH = lines.length * lineHeight;
    const align = el.textAlign ?? 'center';
    const anchorX = align === 'left' ? x + padX : align === 'right' ? x + w - padX : x + w / 2;
    const firstY = y + h / 2 - totalH / 2 + lineHeight / 2;
    label = renderMultilineTextSvg(lines, anchorX, firstY, lineHeight, {
      fontFamily: FONT_FAMILY_CSS[family],
      fontSize,
      fontWeight: 600,
      fill: el.textColor ?? resolveAdaptiveColor(el.strokeColor, theme, 'text'),
      align,
    });
  }

  return `<g opacity="${num(el.opacity)}"${rotateTransformAttr(el)}>${geom}${label}</g>`;
}

function renderStickySvg(
  el: StickyElement,
  theme: ThemeMode,
  clipDefs: string[],
  clipIndex: number,
): string {
  const spec = STICKY_THEMES[el.theme] ?? STICKY_THEMES.buttercup;
  const { x, y, width: w, height: h } = el;
  const r = Math.max(0, Math.min(el.cornerRadius ?? Math.min(12, w * 0.08, h * 0.08), w / 2, h / 2));
  const foldSize = Math.min(20, w * 0.14, h * 0.14);
  const clipCardId = `sticky-clip-${clipIndex}`;
  const clipTextId = `sticky-txt-${clipIndex}`;

  clipDefs.push(
    `<clipPath id="${clipCardId}"><rect x="${num(x)}" y="${num(y)}" width="${num(w)}" height="${num(h)}" rx="${num(r)}" ry="${num(r)}" /></clipPath>`,
    `<clipPath id="${clipTextId}"><rect x="${num(x + 6)}" y="${num(y + 6)}" width="${num(Math.max(1, w - 12))}" height="${num(Math.max(1, h - 12))}" /></clipPath>`,
  );

  const filterAttr =
    el.shadow !== false
      ? ` filter="url(#${theme === 'dark' ? 'shadow-sticky-dark' : 'shadow-sticky-light'})"`
      : '';

  const baseRect = `<rect x="${num(x)}" y="${num(y)}" width="${num(w)}" height="${num(h)}" rx="${num(r)}" ry="${num(r)}" fill="${escapeXml(spec.fill)}"${filterAttr} />`;
  const sheen = `<rect x="${num(x)}" y="${num(y)}" width="${num(w)}" height="6" fill="#FFFFFF" opacity="0.34" clip-path="url(#${clipCardId})" />`;
  const fold =
    foldSize > 8
      ? `<polygon points="${num(x + w - foldSize)},${num(y + h)} ${num(x + w)},${num(y + h - foldSize)} ${num(x + w)},${num(y + h)}" fill="${escapeXml(spec.fold)}" stroke="${escapeXml(spec.border)}" stroke-width="0.75" clip-path="url(#${clipCardId})" />`
      : '';
  const border = `<rect x="${num(x)}" y="${num(y)}" width="${num(w)}" height="${num(h)}" rx="${num(r)}" ry="${num(r)}" fill="none" stroke="${escapeXml(spec.border)}" stroke-width="1.25" />`;

  let textSvg = '';
  if (el.text) {
    const pad = 16;
    const maxW = Math.max(24, w - pad * 2);
    const fontStr = buildFontString(el.fontSize, el.fontFamily, 'normal');
    const lines = wrapTextLines(el.text, maxW, fontStr);
    const lineHeight = el.fontSize * 1.32;
    const totalH = lines.length * lineHeight;
    const anchorX =
      el.textAlign === 'left'
        ? x + pad
        : el.textAlign === 'right'
          ? x + w - pad
          : x + w / 2;
    const firstY =
      totalH > h - pad * 2
        ? y + pad + lineHeight / 2
        : y + h / 2 - totalH / 2 + lineHeight / 2;
    textSvg = renderMultilineTextSvg(lines, anchorX, firstY, lineHeight, {
      fontFamily: FONT_FAMILY_CSS[el.fontFamily],
      fontSize: el.fontSize,
      fontWeight: 500,
      fill: spec.text,
      align: el.textAlign,
      clipPathId: clipTextId,
    });
  }

  return `<g opacity="${num(el.opacity)}"${rotateTransformAttr(el)}>${baseRect}${sheen}${fold}${border}${textSvg}</g>`;
}

function renderTextSvg(el: TextElement, theme: ThemeMode): string {
  if (!el.text) return '';
  const color = resolveAdaptiveColor(el.strokeColor, theme, 'text');
  const fontStr = buildFontString(el.fontSize, el.fontFamily, el.fontWeight);
  const lineHeight = el.fontSize * 1.35;
  const lines = el.autoWidth
    ? el.text.split('\n')
    : wrapTextLines(el.text, Math.max(24, el.width), fontStr);
  const anchorX =
    el.textAlign === 'left'
      ? el.x
      : el.textAlign === 'right'
        ? el.x + el.width
        : el.x + el.width / 2;
  const numericWeight =
    el.fontWeight === 'bold' ? 700 : el.fontWeight === 'semibold' ? 600 : 500;
  const filter = el.shadow ? (theme === 'dark' ? 'shadow-text-dark' : 'shadow-text-light') : undefined;

  return `<g opacity="${num(el.opacity)}"${rotateTransformAttr(el)}>${renderMultilineTextSvg(lines, anchorX, el.y + 2 + el.fontSize * 0.56, lineHeight, {
    fontFamily: FONT_FAMILY_CSS[el.fontFamily],
    fontSize: el.fontSize,
    fontWeight: numericWeight,
    fill: color,
    align: el.textAlign,
    filter,
  })}</g>`;
}

function renderTipSvg(
  tip: ArrowTip,
  point: Vec2,
  angleRad: number,
  size: number,
  color: string,
): string {
  if (tip === 'none') return '';
  const deg = (angleRad * 180) / Math.PI;
  if (tip === 'dot') {
    return `<circle cx="${num(point.x)}" cy="${num(point.y)}" r="${num(Math.max(4, size * 0.45))}" fill="${escapeXml(color)}" />`;
  }
  const strokeW = Math.max(2, size * 0.24);
  return `<path d="M ${num(-size)} ${num(-size * 0.56)} L 0 0 L ${num(-size)} ${num(size * 0.56)}" fill="none" stroke="${escapeXml(color)}" stroke-width="${num(strokeW)}" stroke-linecap="round" stroke-linejoin="round" transform="translate(${num(point.x)} ${num(point.y)}) rotate(${num(deg)})" />`;
}

function renderConnectorSvg(
  el: ConnectorElement,
  theme: ThemeMode,
  elementsById: ReadonlyMap<string, BoardElement>,
): string {
  const color = resolveAdaptiveColor(el.strokeColor, theme, 'stroke');
  const routed = routeConnector(el, elementsById);
  const tipSize = Math.max(10, el.strokeWidth * 4.2);
  const dist = Math.hypot(el.end.x - el.start.x, el.end.y - el.start.y);
  const dash = dashArrayAttr(el.strokeStyle, el.strokeWidth);
  const filterAttr = el.shadow
    ? ` filter="url(#${theme === 'dark' ? 'shadow-text-dark' : 'shadow-text-light'})"`
    : '';

  let body = '';
  if (routed.routing === 'curved' && routed.bezier) {
    const [p0, p1, p2, p3] = routed.bezier;
    body = `<path d="M ${num(p0.x)} ${num(p0.y)} C ${num(p1.x)} ${num(p1.y)} ${num(p2.x)} ${num(p2.y)} ${num(p3.x)} ${num(p3.y)}" fill="none" stroke="${escapeXml(color)}" stroke-width="${num(el.strokeWidth)}" stroke-linecap="round" stroke-linejoin="round"${dash} />`;
  } else if (routed.routing === 'orthogonal') {
    const d = buildRoundedPolylinePath(routed.polyline, 12);
    body = `<path d="${d}" fill="none" stroke="${escapeXml(color)}" stroke-width="${num(el.strokeWidth)}" stroke-linecap="round" stroke-linejoin="round"${dash} />`;
  } else {
    body = `<line x1="${num(el.start.x)}" y1="${num(el.start.y)}" x2="${num(el.end.x)}" y2="${num(el.end.y)}" stroke="${escapeXml(color)}" stroke-width="${num(el.strokeWidth)}" stroke-linecap="round"${dash} />`;
  }

  let tips = '';
  if (dist > 4) {
    if (el.startArrow !== 'none') {
      tips += renderTipSvg(el.startArrow, el.start, routed.startTipAngle, tipSize, color);
    }
    if (el.endArrow !== 'none') {
      tips += renderTipSvg(el.endArrow, el.end, routed.endTipAngle, tipSize, color);
    }
  }

  return `<g opacity="${num(el.opacity)}"${filterAttr}>${body}${tips}</g>`;
}

export function exportBoardToSvgString(
  elements: readonly BoardElement[],
  theme: ThemeMode,
  options: SvgExportOptions,
): string {
  const info = resolveExportTarget(
    elements,
    options.scope,
    options.selectedIds,
    options.padding ?? 48,
  );
  const colors = getSurfaceColors(theme);
  const centerX = info.contentRect.x + info.contentRect.width / 2;
  const centerY = info.contentRect.y + info.contentRect.height / 2;
  const minX = centerX - info.logicalWidth / 2;
  const minY = centerY - info.logicalHeight / 2;

  const clipDefs: string[] = [];
  let clipCounter = 0;

  const bodyParts: string[] = [];
  for (let i = 0; i < info.targetElements.length; i++) {
    const el = info.targetElements[i];
    if (isConnector(el)) {
      bodyParts.push(renderConnectorSvg(el, theme, info.allElementsById));
    } else if (isFreehand(el)) {
      bodyParts.push(renderFreehandSvg(el, theme));
    } else if (el.type === 'sticky') {
      bodyParts.push(renderStickySvg(el, theme, clipDefs, ++clipCounter));
    } else if (el.type === 'text') {
      bodyParts.push(renderTextSvg(el, theme));
    } else {
      bodyParts.push(renderShapeSvg(el, theme));
    }
  }

  const patternDefs: string[] = [];
  let backgroundSvg = '';
  if (options.backgroundMode === 'solid') {
    backgroundSvg = `<rect x="${num(minX)}" y="${num(minY)}" width="${num(info.logicalWidth)}" height="${num(info.logicalHeight)}" fill="${colors.bg}" />`;
    if (options.includePattern && options.background === 'dots') {
      patternDefs.push(
        `<pattern id="bg-dots" width="28" height="28" patternUnits="userSpaceOnUse"><circle cx="14" cy="14" r="1.3" fill="${colors.dot}" /></pattern>`,
      );
      backgroundSvg += `<rect x="${num(minX)}" y="${num(minY)}" width="${num(info.logicalWidth)}" height="${num(info.logicalHeight)}" fill="url(#bg-dots)" />`;
    } else if (options.includePattern && options.background === 'grid') {
      patternDefs.push(
        `<pattern id="bg-grid" width="28" height="28" patternUnits="userSpaceOnUse"><path d="M 28 0 L 0 0 0 28" fill="none" stroke="${colors.gridMinor}" stroke-width="1" /></pattern>`,
      );
      backgroundSvg += `<rect x="${num(minX)}" y="${num(minY)}" width="${num(info.logicalWidth)}" height="${num(info.logicalHeight)}" fill="url(#bg-grid)" />`;
    }
  }

  const defs = [
    '<filter id="shadow-shape-light" x="-15%" y="-15%" width="130%" height="140%"><feDropShadow dx="0" dy="4" stdDeviation="6" flood-color="#0F172A" flood-opacity="0.08" /></filter>',
    '<filter id="shadow-shape-dark" x="-15%" y="-15%" width="130%" height="140%"><feDropShadow dx="0" dy="4" stdDeviation="6" flood-color="#000000" flood-opacity="0.42" /></filter>',
    '<filter id="shadow-sticky-light" x="-18%" y="-18%" width="136%" height="146%"><feDropShadow dx="0" dy="6" stdDeviation="8" flood-color="#0F172A" flood-opacity="0.13" /></filter>',
    '<filter id="shadow-sticky-dark" x="-18%" y="-18%" width="136%" height="146%"><feDropShadow dx="0" dy="6" stdDeviation="8" flood-color="#000000" flood-opacity="0.48" /></filter>',
    '<filter id="shadow-text-light" x="-15%" y="-15%" width="130%" height="140%"><feDropShadow dx="0" dy="2" stdDeviation="3" flood-color="#0F172A" flood-opacity="0.2" /></filter>',
    '<filter id="shadow-text-dark" x="-15%" y="-15%" width="130%" height="140%"><feDropShadow dx="0" dy="2" stdDeviation="3" flood-color="#000000" flood-opacity="0.65" /></filter>',
    ...patternDefs,
    ...clipDefs,
  ].join('');

  const titleTag = options.title ? `<title>${escapeXml(options.title)}</title>` : '';

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<svg xmlns="http://www.w3.org/2000/svg" width="${info.logicalWidth}" height="${info.logicalHeight}" viewBox="${num(minX)} ${num(minY)} ${info.logicalWidth} ${info.logicalHeight}">`,
    titleTag,
    `<defs>${defs}</defs>`,
    backgroundSvg,
    bodyParts.join(''),
    '</svg>',
  ].join('');
}

export function exportBoardToSvgBlob(
  elements: readonly BoardElement[],
  theme: ThemeMode,
  options: SvgExportOptions,
): Blob {
  const svg = exportBoardToSvgString(elements, theme, options);
  return new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
}
