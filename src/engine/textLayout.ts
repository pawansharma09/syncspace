import { FONT_FAMILY_CSS } from '../constants/palette';
import type { FontFamily } from '../types/board';

let measureCanvas: HTMLCanvasElement | null = null;
let measureCtx: CanvasRenderingContext2D | null = null;

function getMeasureContext(): CanvasRenderingContext2D | null {
  if (typeof document === 'undefined') return null;
  if (!measureCanvas) {
    measureCanvas = document.createElement('canvas');
    measureCtx = measureCanvas.getContext('2d');
  }
  return measureCtx;
}

export function buildFontString(
  size: number,
  family: FontFamily,
  weight: 'normal' | 'semibold' | 'bold' = 'normal',
): string {
  const numericWeight = weight === 'bold' ? 700 : weight === 'semibold' ? 600 : 500;
  return `${numericWeight} ${size}px ${FONT_FAMILY_CSS[family]}`;
}

export function wrapTextLines(
  text: string,
  maxWidth: number,
  font: string,
  ctx?: CanvasRenderingContext2D | null,
): string[] {
  const context = ctx ?? getMeasureContext();
  if (!text) return [];
  const paragraphs = text.split('\n');
  if (!context || maxWidth <= 10) return paragraphs;

  const prevFont = context.font;
  context.font = font;
  const lines: string[] = [];

  for (const para of paragraphs) {
    if (para === '') {
      lines.push('');
      continue;
    }
    const words = para.split(' ');
    let currentLine = '';

    for (let i = 0; i < words.length; i++) {
      const word = words[i];
      const testLine = currentLine ? `${currentLine} ${word}` : word;
      if (context.measureText(testLine).width <= maxWidth) {
        currentLine = testLine;
        continue;
      }

      if (currentLine) {
        lines.push(currentLine);
        currentLine = '';
      }

      // Break unusually long single words character by character
      if (context.measureText(word).width > maxWidth) {
        let chunk = '';
        for (const ch of word) {
          const nextChunk = chunk + ch;
          if (chunk && context.measureText(nextChunk).width > maxWidth) {
            lines.push(chunk);
            chunk = ch;
          } else {
            chunk = nextChunk;
          }
        }
        currentLine = chunk;
      } else {
        currentLine = word;
      }
    }

    lines.push(currentLine);
  }

  context.font = prevFont;
  return lines;
}

export function measureTextBox(
  text: string,
  fontSize: number,
  family: FontFamily,
  weight: 'normal' | 'semibold' | 'bold',
  maxWidth?: number,
): { width: number; height: number } {
  const lineHeight = fontSize * 1.35;
  const ctx = getMeasureContext();
  const font = buildFontString(fontSize, family, weight);
  const raw = text || ' ';

  if (!ctx) {
    const approxLines = raw.split('\n');
    const longest = Math.max(...approxLines.map((l) => l.length), 1);
    return {
      width: Math.max(24, maxWidth ?? longest * fontSize * 0.56),
      height: Math.max(lineHeight, approxLines.length * lineHeight),
    };
  }

  ctx.font = font;
  if (maxWidth && maxWidth > 0) {
    const lines = wrapTextLines(raw, maxWidth, font, ctx);
    return {
      width: maxWidth,
      height: Math.max(lineHeight, lines.length * lineHeight),
    };
  }

  const lines = raw.split('\n');
  let maxW = 0;
  for (const line of lines) {
    const w = ctx.measureText(line || ' ').width;
    if (w > maxW) maxW = w;
  }
  return {
    width: Math.max(24, Math.ceil(maxW) + 8),
    height: Math.max(lineHeight, Math.ceil(lines.length * lineHeight)),
  };
}
