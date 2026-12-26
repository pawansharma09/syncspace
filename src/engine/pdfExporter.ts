import type { BackgroundStyle, BoardElement, ThemeMode } from '../types/board';
import { renderExportToCanvas } from './pngExporter';

export interface PdfBuildOptions {
  paper: 'a4' | 'letter';
  title?: string;
  includeHeader?: boolean;
  marginPt?: number;
}

export interface PdfExportOptions extends PdfBuildOptions {
  background: BackgroundStyle;
  includePattern: boolean;
  scope: 'board' | 'selection';
  selectedIds?: string[];
}

function escapePdfText(raw: string): string {
  // Keep ASCII printable range for built-in Helvetica Type1 font safety
  const ascii = raw.replace(/[^\x20-\x7E]/g, ' ').trim();
  return ascii
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function concatBytes(chunks: Uint8Array[]): Uint8Array {
  let total = 0;
  for (const c of chunks) total += c.length;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

function encodeAscii(str: string): Uint8Array {
  const out = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i++) {
    out[i] = str.charCodeAt(i) & 0xff;
  }
  return out;
}

/**
 * Pure, zero-dependency binary PDF 1.4 builder wrapping a JPEG image
 * with automatic Landscape/Portrait sizing, margins, optional header/footer,
 * and exact byte-offset xref table.
 */
export function buildPdfFromJpeg(
  jpegBytes: Uint8Array,
  imgWidthPx: number,
  imgHeightPx: number,
  options: PdfBuildOptions = { paper: 'letter' },
): Uint8Array {
  const landscape = imgWidthPx >= imgHeightPx;
  const shortPt = options.paper === 'a4' ? 595.28 : 612;
  const longPt = options.paper === 'a4' ? 841.89 : 792;
  const pageW = landscape ? longPt : shortPt;
  const pageH = landscape ? shortPt : longPt;
  const margin = options.marginPt ?? 32;
  const headerReserve = options.includeHeader && options.title ? 28 : 0;
  const footerReserve = 18;

  const availW = Math.max(72, pageW - margin * 2);
  const availH = Math.max(72, pageH - margin * 2 - headerReserve - footerReserve);
  const safeW = Math.max(1, imgWidthPx);
  const safeH = Math.max(1, imgHeightPx);
  const scale = Math.min(availW / safeW, availH / safeH);
  const drawW = safeW * scale;
  const drawH = safeH * scale;
  const drawX = margin + (availW - drawW) / 2;
  const drawY = margin + footerReserve + (availH - drawH) / 2;

  const streamLines: string[] = [
    'q',
    `${drawW.toFixed(2)} 0 0 ${drawH.toFixed(2)} ${drawX.toFixed(2)} ${drawY.toFixed(2)} cm`,
    '/Im0 Do',
    'Q',
  ];

  if (options.includeHeader && options.title) {
    const safeTitle = escapePdfText(options.title).slice(0, 72);
    streamLines.push(
      'BT',
      '/F1 12 Tf',
      '0.12 0.14 0.19 rg',
      `${margin.toFixed(2)} ${(pageH - margin - 10).toFixed(2)} Td`,
      `(${safeTitle}) Tj`,
      'ET',
    );
  }

  const dateText = escapePdfText(`Exported from SyncSpace · ${new Date().toLocaleDateString()}`);
  streamLines.push(
    'BT',
    '/F1 8 Tf',
    '0.45 0.50 0.58 rg',
    `${margin.toFixed(2)} ${(margin * 0.55).toFixed(2)} Td`,
    `(${dateText}) Tj`,
    'ET',
  );

  const contentBytes = encodeAscii(streamLines.join('\n'));

  const objParts: Uint8Array[] = [];
  const offsets: number[] = [0];
  let cursor = 0;

  const pushBytes = (bytes: Uint8Array) => {
    objParts.push(bytes);
    cursor += bytes.length;
  };

  pushBytes(encodeAscii('%PDF-1.4\n%\xFF\xFF\xFF\xFF\n'));

  // 1: Catalog
  offsets.push(cursor);
  pushBytes(encodeAscii('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n'));

  // 2: Pages
  offsets.push(cursor);
  pushBytes(encodeAscii('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n'));

  // 3: Page
  offsets.push(cursor);
  pushBytes(
    encodeAscii(
      `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW.toFixed(2)} ${pageH.toFixed(2)}] /Resources << /XObject << /Im0 5 0 R >> /Font << /F1 6 0 R >> >> /Contents 4 0 R >>\nendobj\n`,
    ),
  );

  // 4: Content Stream
  offsets.push(cursor);
  pushBytes(encodeAscii(`4 0 obj\n<< /Length ${contentBytes.length} >>\nstream\n`));
  pushBytes(contentBytes);
  pushBytes(encodeAscii('\nendstream\nendobj\n'));

  // 5: Image XObject (DCTDecode / JPEG)
  offsets.push(cursor);
  pushBytes(
    encodeAscii(
      `5 0 obj\n<< /Type /XObject /Subtype /Image /Width ${safeW} /Height ${safeH} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.length} >>\nstream\n`,
    ),
  );
  pushBytes(jpegBytes);
  pushBytes(encodeAscii('\nendstream\nendobj\n'));

  // 6: Helvetica Font
  offsets.push(cursor);
  pushBytes(encodeAscii('6 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n'));

  // Cross-reference table
  const xrefStart = cursor;
  const xrefLines = [`xref\n0 ${offsets.length}\n`, '0000000000 65535 f \n'];
  for (let i = 1; i < offsets.length; i++) {
    xrefLines.push(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }
  pushBytes(encodeAscii(xrefLines.join('')));
  pushBytes(
    encodeAscii(
      `trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`,
    ),
  );

  return concatBytes(objParts);
}

async function canvasToJpegBytes(canvas: HTMLCanvasElement, quality = 0.92): Promise<Uint8Array | null> {
  const blob: Blob | null = await new Promise((resolve) =>
    canvas.toBlob((b) => resolve(b), 'image/jpeg', quality),
  );
  if (!blob) return null;
  const buf = await blob.arrayBuffer();
  return new Uint8Array(buf);
}

export async function exportBoardToPdfBlob(
  elements: readonly BoardElement[],
  theme: ThemeMode,
  options: PdfExportOptions,
): Promise<Blob | null> {
  const canvas = renderExportToCanvas(elements, theme, {
    scale: 2,
    backgroundMode: 'solid',
    includePattern: options.includePattern,
    background: options.background,
    scope: options.scope,
    selectedIds: options.selectedIds,
    padding: 48,
  });
  if (!canvas) return null;

  const jpegBytes = await canvasToJpegBytes(canvas, 0.92);
  if (!jpegBytes) return null;

  const pdfBytes = buildPdfFromJpeg(jpegBytes, canvas.width, canvas.height, {
    paper: options.paper,
    title: options.title,
    includeHeader: options.includeHeader,
    marginPt: options.marginPt,
  });

  // Ensure standard ArrayBuffer slice for BlobPart compatibility across TS targets
  const copy = new Uint8Array(pdfBytes.byteLength);
  copy.set(pdfBytes);
  return new Blob([copy], { type: 'application/pdf' });
}
