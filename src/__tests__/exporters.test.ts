import { describe, expect, it } from 'vitest';
import { BOARD_TEMPLATES } from '../constants/templates';
import { buildPdfFromJpeg } from '../engine/pdfExporter';
import { estimateExportDimensions } from '../engine/pngExporter';
import { exportBoardToSvgString } from '../engine/svgExporter';
import {
  parseBackupText,
  serializeSingleBoardBackup,
  serializeWorkspaceBackup,
} from '../storage/shareCodec';
import type { BoardElement } from '../types/board';

describe('SVG export engine', () => {
  it('escapes XML special characters, preserves curves/elbows/stickies, and skips hidden items', () => {
    const template = BOARD_TEMPLATES.find((t) => t.id === 'system-flowchart')!.build();
    const specialText: BoardElement = {
      id: 'xml-test',
      type: 'text',
      x: 0,
      y: 0,
      width: 240,
      height: 36,
      rotation: 0.25,
      opacity: 0.9,
      strokeColor: '#1E2430',
      strokeWidth: 1,
      strokeStyle: 'solid',
      fillColor: 'transparent',
      text: 'A & B < "C" > \'D\'',
      fontSize: 16,
      fontFamily: 'sans',
      fontWeight: 'bold',
      textAlign: 'left',
      autoWidth: true,
      updatedAt: 0,
    };
    const hiddenRect: BoardElement = {
      id: 'hidden-el',
      type: 'rectangle',
      x: 500,
      y: 500,
      width: 100,
      height: 100,
      rotation: 0,
      opacity: 1,
      strokeColor: '#123456',
      strokeWidth: 2,
      strokeStyle: 'solid',
      fillColor: '#ABCDEF',
      updatedAt: 0,
      hidden: true,
    };

    const bentElbow: BoardElement = {
      id: 'bent-elbow',
      type: 'arrow',
      x: 0,
      y: 0,
      width: 140,
      height: 110,
      rotation: 0,
      opacity: 1,
      strokeColor: '#334155',
      strokeWidth: 2,
      strokeStyle: 'solid',
      fillColor: 'transparent',
      routing: 'orthogonal',
      start: { x: 0, y: 0 },
      end: { x: 140, y: 110 },
      startArrow: 'none',
      endArrow: 'arrow',
      updatedAt: 0,
    };
    const highlighter: BoardElement = {
      id: 'hl-stroke',
      type: 'highlighter',
      x: 10,
      y: 10,
      width: 80,
      height: 12,
      rotation: 0,
      opacity: 0.45,
      strokeColor: '#FDE047',
      strokeWidth: 20,
      strokeStyle: 'solid',
      fillColor: 'transparent',
      points: [
        { x: 0, y: 4 },
        { x: 40, y: 8 },
        { x: 80, y: 3 },
      ],
      updatedAt: 0,
    };

    const svg = exportBoardToSvgString(
      [...template.elements, specialText, bentElbow, highlighter, hiddenRect],
      'light',
      {
        backgroundMode: 'solid',
        includePattern: true,
        background: 'grid',
        scope: 'board',
        title: 'Flow & Chart <1>',
      },
    );

    expect(svg.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
    expect(svg).toContain('<title>Flow &amp; Chart &lt;1&gt;</title>');
    expect(svg).toContain('A &amp; B &lt; &quot;C&quot; &gt; &#39;D&#39;');
    expect(svg).toContain('id="bg-grid"');
    expect(svg).toContain('<ellipse');
    expect(svg).toContain('<polygon');
    expect(svg).toContain('mix-blend-mode:multiply');
    // Curved Bezier command C and rounded elbow / quadratic smoothing Q must appear
    expect(svg).toMatch(/ d="M [^"]+ C /);
    expect(svg).toMatch(/ Q /);
    // Hidden element must never be exported
    expect(svg).not.toContain('#ABCDEF');
  });

  it('supports transparent background and selection-only scope cleanly', () => {
    const roadmap = BOARD_TEMPLATES.find((t) => t.id === 'product-roadmap')!.build();
    const sticky = roadmap.elements.find((e) => e.type === 'sticky')!;
    const svg = exportBoardToSvgString(roadmap.elements, 'light', {
      backgroundMode: 'transparent',
      includePattern: false,
      background: 'dots',
      scope: 'selection',
      selectedIds: [sticky.id],
    });

    expect(svg).not.toContain('id="bg-dots"');
    expect(svg).toContain('sticky-clip-1');
    expect(svg).not.toContain('Product Roadmap');
  });
});

describe('PNG dimension estimation & clamping', () => {
  it('scales cleanly at 1x, 2x, 3x and clamps extreme sizes safely', () => {
    const small: BoardElement[] = [
      {
        id: 'r1',
        type: 'rectangle',
        x: 0,
        y: 0,
        width: 200,
        height: 100,
        rotation: 0,
        opacity: 1,
        strokeColor: '#000',
        strokeWidth: 2,
        strokeStyle: 'solid',
        fillColor: '#fff',
        updatedAt: 0,
      },
    ];
    const e1 = estimateExportDimensions(small, 'board', undefined, 1, 50);
    const e3 = estimateExportDimensions(small, 'board', undefined, 3, 50);
    expect(e3.pixelWidth).toBe(e1.pixelWidth * 3);
    expect(e3.pixelHeight).toBe(e1.pixelHeight * 3);
    expect(e3.clamped).toBe(false);

    const huge: BoardElement[] = [
      { ...small[0], id: 'a', x: 0, y: 0 },
      { ...small[0], id: 'b', x: 6000, y: 2000 },
    ];
    const clamped = estimateExportDimensions(huge, 'board', undefined, 3, 48);
    expect(clamped.clamped).toBe(true);
    expect(clamped.pixelWidth).toBeLessThanOrEqual(8192);
  });
});

describe('binary PDF exporter', () => {
  it('builds a valid PDF 1.4 binary with exact xref byte offsets and orientation matching', () => {
    const fakeJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0xff, 0xd9]);
    const pdfLandscape = buildPdfFromJpeg(fakeJpeg, 1600, 900, {
      paper: 'letter',
      title: 'Roadmap (Q1 \\ Final)',
      includeHeader: true,
    });
    const text = new TextDecoder('latin1').decode(pdfLandscape);

    expect(text.startsWith('%PDF-1.4\n')).toBe(true);
    expect(text).toContain('/MediaBox [0 0 792.00 612.00]');
    expect(text).toContain('/Subtype /Image /Width 1600 /Height 900');
    expect(text).toContain('(Roadmap \\(Q1 \\\\ Final\\)) Tj');
    expect(text).toContain('%%EOF');

    // Verify xref byte offsets actually point to "N 0 obj"
    const xrefMatch = text.match(/startxref\n(\d+)\n%%EOF/);
    expect(xrefMatch).not.toBeNull();
    const xrefOffset = Number(xrefMatch![1]);
    expect(text.slice(xrefOffset, xrefOffset + 4)).toBe('xref');

    const objLines = text.slice(xrefOffset).match(/\d{10} 00000 n /g) ?? [];
    expect(objLines).toHaveLength(6);
    objLines.forEach((line, idx) => {
      const bytePos = Number(line.slice(0, 10));
      expect(text.slice(bytePos, bytePos + 7)).toBe(`${idx + 1} 0 obj`);
    });

    // Portrait image picks portrait A4 MediaBox
    const pdfPortrait = buildPdfFromJpeg(fakeJpeg, 600, 1000, { paper: 'a4' });
    const portraitText = new TextDecoder('latin1').decode(pdfPortrait);
    expect(portraitText).toContain('/MediaBox [0 0 595.28 841.89]');
  });
});

describe('workspace & board backup codec', () => {
  it('round-trips single-board and full multi-board workspace backups safely', () => {
    const b1 = BOARD_TEMPLATES[0].build();
    const b2 = BOARD_TEMPLATES[1].build();

    const singleParsed = parseBackupText(serializeSingleBoardBackup(b1));
    expect(singleParsed.kind).toBe('board');
    if (singleParsed.kind === 'board') {
      expect(singleParsed.board.name).toBe(b1.name);
      expect(singleParsed.board.elements.length).toBe(b1.elements.length);
    }

    const wsParsed = parseBackupText(
      serializeWorkspaceBackup([b1, b2], b2.id, { theme: 'dark' }),
    );
    expect(wsParsed.kind).toBe('workspace');
    if (wsParsed.kind === 'workspace') {
      expect(wsParsed.boards).toHaveLength(2);
      expect(wsParsed.activeBoardId).toBe(b2.id);
      expect(wsParsed.preferences?.theme).toBe('dark');
    }

    expect(() => parseBackupText('not valid backup')).toThrow(/couldn't read/i);
  });
});
