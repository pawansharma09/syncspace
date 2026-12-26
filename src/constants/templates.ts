import type {
  AnchorSide,
  BackgroundStyle,
  BoardDocument,
  BoardElement,
  ConnectorElement,
  ConnectorRouting,
  ShapeElement,
  StickyElement,
  StickyThemeId,
  TextElement,
} from '../types/board';
import { STICKY_THEMES } from './palette';
import { getElementAnchorPoint } from '../engine/snapping';
import { syncConnectorBox } from '../engine/geometry';

export type TemplateId =
  | 'product-roadmap'
  | 'weekly-planner'
  | 'brainstorm-grid'
  | 'system-flowchart'
  | 'study-mind-map'
  | 'sprint-retro';

export interface TemplateDefinition {
  id: TemplateId;
  title: string;
  subtitle: string;
  category: 'Planning' | 'Brainstorming' | 'Diagrams' | 'Teams';
  accent: string;
  build: () => BoardDocument;
}

function makeText(
  id: string,
  x: number,
  y: number,
  width: number,
  text: string,
  fontSize = 16,
  opts?: Partial<TextElement>,
): TextElement {
  const lines = text.split('\n').length;
  return {
    id,
    type: 'text',
    x,
    y,
    width,
    height: Math.max(fontSize * 1.4, lines * fontSize * 1.38),
    rotation: 0,
    opacity: 1,
    strokeColor: '#1E2430',
    strokeWidth: 1,
    strokeStyle: 'solid',
    fillColor: 'transparent',
    text,
    fontSize,
    fontFamily: 'sans',
    fontWeight: 'normal',
    textAlign: 'left',
    autoWidth: false,
    updatedAt: 0,
    ...opts,
  };
}

function makeShape(
  id: string,
  type: ShapeElement['type'],
  x: number,
  y: number,
  width: number,
  height: number,
  fillColor: string,
  strokeColor: string,
  opts?: Partial<ShapeElement>,
): ShapeElement {
  return {
    id,
    type,
    x,
    y,
    width,
    height,
    rotation: 0,
    opacity: 1,
    strokeColor,
    strokeWidth: 2,
    strokeStyle: 'solid',
    fillColor,
    shadow: true,
    cornerRadius: type === 'roundedRect' ? 14 : 0,
    updatedAt: 0,
    ...opts,
  };
}

function makeSticky(
  id: string,
  x: number,
  y: number,
  width: number,
  height: number,
  theme: StickyThemeId,
  text: string,
  opts?: Partial<StickyElement>,
): StickyElement {
  return {
    id,
    type: 'sticky',
    x,
    y,
    width,
    height,
    rotation: 0,
    opacity: 1,
    strokeColor: 'transparent',
    strokeWidth: 0,
    strokeStyle: 'solid',
    fillColor: STICKY_THEMES[theme].fill,
    shadow: true,
    theme,
    text,
    fontSize: 17,
    fontFamily: 'hand',
    textAlign: 'left',
    cornerRadius: 12,
    updatedAt: 0,
    ...opts,
  };
}

function makeConnector(
  id: string,
  fromEl: BoardElement,
  fromAnchor: AnchorSide,
  toEl: BoardElement,
  toAnchor: AnchorSide,
  color = '#64748B',
  routing: ConnectorRouting = 'orthogonal',
  opts?: Partial<ConnectorElement>,
): ConnectorElement {
  const start = getElementAnchorPoint(fromEl, fromAnchor);
  const end = getElementAnchorPoint(toEl, toAnchor);
  return syncConnectorBox({
    id,
    type: 'arrow',
    x: 0,
    y: 0,
    width: 1,
    height: 1,
    rotation: 0,
    opacity: 1,
    strokeColor: color,
    strokeWidth: 2.2,
    strokeStyle: 'solid',
    fillColor: 'transparent',
    routing,
    start,
    end,
    startArrow: 'none',
    endArrow: 'arrow',
    startBinding: { elementId: fromEl.id, anchor: fromAnchor },
    endBinding: { elementId: toEl.id, anchor: toAnchor },
    updatedAt: 0,
    ...opts,
  });
}

function makeFreeLine(
  id: string,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  color = '#94A3B8',
  endArrow: ConnectorElement['endArrow'] = 'none',
  width = 2,
): ConnectorElement {
  return syncConnectorBox({
    id,
    type: endArrow === 'none' ? 'line' : 'arrow',
    x: 0,
    y: 0,
    width: 1,
    height: 1,
    rotation: 0,
    opacity: 1,
    strokeColor: color,
    strokeWidth: width,
    strokeStyle: 'solid',
    fillColor: 'transparent',
    routing: 'straight',
    start: { x: x1, y: y1 },
    end: { x: x2, y: y2 },
    startArrow: 'none',
    endArrow,
    updatedAt: 0,
  });
}

function createDoc(
  prefix: string,
  name: string,
  background: BackgroundStyle,
  elements: BoardElement[],
): BoardDocument {
  const now = Date.now();
  return {
    id: `board-${prefix}-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    name,
    createdAt: now,
    updatedAt: now,
    background,
    elements: elements.map((el) => ({ ...el, updatedAt: now })),
    camera: { x: 0, y: 0, zoom: 1 },
  };
}

function buildProductRoadmap(): BoardDocument {
  const els: BoardElement[] = [];
  els.push(
    makeText('rm-title', -520, -290, 620, 'Product Roadmap', 34, { fontWeight: 'bold' }),
    makeText('rm-sub', -520, -238, 620, 'Quarterly milestones from discovery through launch.', 15, {
      strokeColor: '#64748B',
    }),
  );

  const lanes = [
    { id: 'now', label: 'NOW · Q1', sub: 'Shipping soon', x: -520, fill: '#EEF2FF', stroke: '#4F46E5', text: '#312E81' },
    { id: 'next', label: 'NEXT · Q2', sub: 'In discovery', x: -160, fill: '#E0F2FE', stroke: '#0284C7', text: '#0C4A6E' },
    { id: 'later', label: 'LATER · Q3', sub: 'Future bets', x: 200, fill: '#DCFCE7', stroke: '#059669', text: '#064E3B' },
  ];

  const headers: ShapeElement[] = [];
  for (const lane of lanes) {
    const laneBg = makeShape(`rm-bg-${lane.id}`, 'roundedRect', lane.x, -165, 320, 445, '#FFFFFF', '#E2E8F0', {
      strokeWidth: 1.5,
      cornerRadius: 18,
      shadow: true,
    });
    const header = makeShape(`rm-hdr-${lane.id}`, 'roundedRect', lane.x + 16, -148, 288, 56, lane.fill, lane.stroke, {
      strokeWidth: 2,
      cornerRadius: 12,
      shadow: false,
      text: `${lane.label}\n${lane.sub}`,
      textColor: lane.text,
      fontSize: 13,
    });
    headers.push(header);
    els.push(laneBg, header);
  }

  // Timeline connectors between lane headers
  els.push(
    makeConnector('rm-conn-1', headers[0], 'right', headers[1], 'left', '#64748B', 'straight'),
    makeConnector('rm-conn-2', headers[1], 'right', headers[2], 'left', '#64748B', 'straight'),
  );

  // Cards per lane
  const c1 = makeShape('rm-c1', 'roundedRect', -504, -68, 288, 92, '#FFFFFF', '#C7D2FE', {
    text: 'Guided onboarding flow\nOwner: Design · High priority',
    textColor: '#1E293B',
    fontSize: 14,
  });
  const c2 = makeShape('rm-c2', 'roundedRect', -504, 42, 288, 92, '#FFFFFF', '#C7D2FE', {
    text: 'Mobile touch polish\nOwner: Frontend · In review',
    textColor: '#1E293B',
    fontSize: 14,
  });
  const n1 = makeSticky('rm-n1', -504, 156, 288, 98, 'buttercup', 'Goal: Cut first-time setup\nunder 45 seconds.');

  const c3 = makeShape('rm-c3', 'roundedRect', -144, -68, 288, 92, '#FFFFFF', '#BAE6FD', {
    text: 'Shared template gallery\nOwner: Product · Researching',
    textColor: '#1E293B',
    fontSize: 14,
  });
  const c4 = makeShape('rm-c4', 'roundedRect', -144, 42, 288, 92, '#FFFFFF', '#BAE6FD', {
    text: 'Presentation slideshow mode\nOwner: Design · Drafting',
    textColor: '#1E293B',
    fontSize: 14,
  });
  const n2 = makeSticky('rm-n2', -144, 156, 288, 98, 'sky', 'Validate with 8 customer\ninterviews in April.');

  const c5 = makeShape('rm-c5', 'roundedRect', 216, -68, 288, 92, '#FFFFFF', '#A7F3D0', {
    text: 'Comment threads on notes\nOwner: Product · Exploring',
    textColor: '#1E293B',
    fontSize: 14,
  });
  const c6 = makeShape('rm-c6', 'roundedRect', 216, 42, 288, 92, '#FFFFFF', '#A7F3D0', {
    text: 'Smart auto-layout tidy\nOwner: Engineering · Backlog',
    textColor: '#1E293B',
    fontSize: 14,
  });
  const n3 = makeSticky('rm-n3', 216, 156, 288, 98, 'mint', 'Keep everything fast,\ncalm, and effortless.');

  els.push(c1, c2, n1, c3, c4, n2, c5, c6, n3);
  return createDoc('roadmap', 'Product Roadmap', 'dots', els);
}

function buildWeeklyPlanner(): BoardDocument {
  const els: BoardElement[] = [];
  els.push(
    makeText('wp-title', -560, -285, 500, 'Weekly Planner', 34, { fontWeight: 'bold' }),
    makeText('wp-sub', -560, -234, 520, 'Focus on your top three priorities each day.', 15, {
      strokeColor: '#64748B',
    }),
  );

  const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
  const themes: StickyThemeId[] = ['buttercup', 'sky', 'mint', 'lavender', 'peach', 'blush'];
  const tasks = [
    ['Team kickoff\n9:30 AM', 'Draft project\noutline'],
    ['Design review\nwith Maya', 'Send client\nupdate'],
    ['Deep work:\nbuild v1', 'Lunch walk\noutside'],
    ['User feedback\ncalls (×3)', 'Refine copy\n& labels'],
    ['Sprint demo\n2:00 PM', 'Plan next\nweek'],
  ];

  days.forEach((day, i) => {
    const x = -560 + i * 228;
    const col = makeShape(`wp-col-${day}`, 'roundedRect', x, -170, 208, 330, '#FFFFFF', '#E2E8F0', {
      strokeWidth: 1.5,
      cornerRadius: 16,
    });
    const hdr = makeShape(`wp-hdr-${day}`, 'roundedRect', x + 12, -158, 184, 38, '#EEF2FF', '#C7D2FE', {
      strokeWidth: 1.5,
      cornerRadius: 10,
      shadow: false,
      text: day.toUpperCase(),
      textColor: '#3730A3',
      fontSize: 13,
    });
    const s1 = makeSticky(`wp-${day}-1`, x + 14, -104, 180, 112, themes[i % themes.length], tasks[i][0], {
      fontSize: 17,
    });
    const s2 = makeSticky(`wp-${day}-2`, x + 14, 24, 180, 112, themes[(i + 2) % themes.length], tasks[i][1], {
      fontSize: 17,
    });
    els.push(col, hdr, s1, s2);
  });

  // Weekend + Top priorities footer band
  els.push(
    makeShape('wp-wknd', 'roundedRect', -560, 182, 540, 112, '#FFFFFF', '#E2E8F0', {
      cornerRadius: 16,
    }),
    makeText('wp-wknd-lbl', -538, 198, 220, 'TOP PRIORITIES', 11, {
      fontWeight: 'bold',
      strokeColor: '#4F46E5',
    }),
    makeText(
      'wp-wknd-txt',
      -538,
      222,
      496,
      '1. Finish core draft by Wednesday afternoon\n2. Gather feedback from two teammates\n3. Block Friday morning for calm wrap-up',
      14,
      { strokeColor: '#334155' },
    ),
    makeShape('wp-notes', 'roundedRect', 0, 182, 560, 112, '#FFFBEB', '#FDE68A', {
      cornerRadius: 16,
      shadow: false,
    }),
    makeText('wp-notes-lbl', 22, 198, 220, 'WEEKEND & NOTES', 11, {
      fontWeight: 'bold',
      strokeColor: '#B45309',
    }),
    makeText(
      'wp-notes-txt',
      22,
      222,
      512,
      '• Recharge, read a chapter, and sketch fresh ideas.\n• Double-click any note above to replace with your own tasks.',
      14,
      { strokeColor: '#78350F' },
    ),
  );

  return createDoc('weekly-planner', 'Weekly Planner', 'grid', els);
}

function buildBrainstormGrid(): BoardDocument {
  const els: BoardElement[] = [];
  els.push(
    makeText('bg-title', -460, -320, 560, 'Brainstorm Grid', 34, { fontWeight: 'bold' }),
    makeText('bg-sub', -460, -268, 560, 'Sort ideas by impact and effort to spot quick wins first.', 15, {
      strokeColor: '#64748B',
    }),
  );

  // Subtle quadrant backgrounds
  els.push(
    makeShape('bg-q1', 'roundedRect', -460, -210, 440, 250, '#ECFDF5', '#A7F3D0', { shadow: false, cornerRadius: 18 }),
    makeShape('bg-q2', 'roundedRect', 20, -210, 440, 250, '#EEF2FF', '#C7D2FE', { shadow: false, cornerRadius: 18 }),
    makeShape('bg-q3', 'roundedRect', -460, 80, 440, 250, '#FFFBEB', '#FDE68A', { shadow: false, cornerRadius: 18 }),
    makeShape('bg-q4', 'roundedRect', 20, 80, 440, 250, '#FFF1F2', '#FECDD3', { shadow: false, cornerRadius: 18 }),
  );

  // Quadrant titles
  els.push(
    makeText('bg-q1-t', -436, -190, 240, 'QUICK WINS', 13, { fontWeight: 'bold', strokeColor: '#047857' }),
    makeText('bg-q2-t', 44, -190, 240, 'BIG BETS', 13, { fontWeight: 'bold', strokeColor: '#4338CA' }),
    makeText('bg-q3-t', -436, 100, 240, 'FILL-INS', 13, { fontWeight: 'bold', strokeColor: '#B45309' }),
    makeText('bg-q4-t', 44, 100, 240, 'DEFER FOR NOW', 13, { fontWeight: 'bold', strokeColor: '#BE123C' }),
  );

  // Axis arrows
  els.push(
    makeFreeLine('bg-axis-x', -490, 60, 495, 60, '#475569', 'arrow', 2.5),
    makeFreeLine('bg-axis-y', 0, 355, 0, -238, '#475569', 'arrow', 2.5),
    makeText('bg-lbl-impact', -38, -264, 100, 'IMPACT', 11, {
      fontWeight: 'bold',
      strokeColor: '#475569',
      textAlign: 'center',
    }),
    makeText('bg-lbl-effort', 442, 34, 80, 'EFFORT', 11, {
      fontWeight: 'bold',
      strokeColor: '#475569',
      textAlign: 'right',
    }),
  );

  // Sticky ideas
  els.push(
    makeSticky('bg-s1', -428, -146, 178, 152, 'mint', 'One-click share\nlink with live\npreview', { rotation: -0.02 }),
    makeSticky('bg-s2', -226, -140, 178, 152, 'buttercup', 'Keyboard guide\naccessible right\nin toolbar', { rotation: 0.02 }),
    makeSticky('bg-s3', 52, -146, 178, 152, 'sky', 'Interactive guided\ntour for new\nteams', { rotation: 0.015 }),
    makeSticky('bg-s4', 254, -142, 178, 152, 'lavender', 'Multi-page story\npresentation\nmode', { rotation: -0.02 }),
    makeSticky('bg-s5', -428, 144, 178, 150, 'peach', 'More pastel\nnote corner\nstyles', { rotation: 0.02 }),
    makeSticky('bg-s6', -226, 148, 178, 150, 'buttercup', 'Custom grid\ndot spacing\ncontrol', { rotation: -0.015 }),
    makeSticky('bg-s7', 52, 146, 178, 150, 'blush', 'Heavy third-party\nplugins inside\neditor', { rotation: -0.02 }),
  );

  return createDoc('brainstorm', 'Brainstorm Grid', 'dots', els);
}

function buildSystemFlowchart(): BoardDocument {
  const els: BoardElement[] = [];
  els.push(
    makeText('sf-title', -460, -295, 580, 'System Flowchart', 34, { fontWeight: 'bold' }),
    makeText('sf-sub', -460, -244, 580, 'Move any box — connected elbow and curved paths stay attached.', 15, {
      strokeColor: '#64748B',
    }),
  );

  const start = makeShape('sf-start', 'ellipse', -460, -108, 140, 84, '#DCFCE7', '#059669', {
    text: 'Start\nRequest',
    textColor: '#064E3B',
    fontSize: 15,
  });
  const validate = makeShape('sf-val', 'roundedRect', -250, -112, 180, 92, '#EEF2FF', '#4F46E5', {
    text: 'Check Input\n& Format',
    textColor: '#312E81',
    fontSize: 15,
  });
  const decision = makeShape('sf-dec', 'diamond', 0, -138, 168, 144, '#FEF3C7', '#D97706', {
    text: 'Valid?',
    textColor: '#78350F',
    fontSize: 16,
  });
  const process = makeShape('sf-proc', 'roundedRect', 242, -112, 190, 92, '#E0F2FE', '#0284C7', {
    text: 'Save Record &\nUpdate View',
    textColor: '#0C4A6E',
    fontSize: 15,
  });
  const retry = makeShape('sf-err', 'roundedRect', -6, 98, 180, 86, '#FFE4E6', '#E11D48', {
    text: 'Show Helpful\nError Message',
    textColor: '#881337',
    fontSize: 14,
  });
  const done = makeShape('sf-done', 'ellipse', 262, 98, 150, 86, '#EDE9FE', '#7C3AED', {
    text: 'Done ✓',
    textColor: '#4C1D95',
    fontSize: 16,
  });

  els.push(
    makeConnector('sf-c1', start, 'right', validate, 'left', '#059669', 'straight'),
    makeConnector('sf-c2', validate, 'right', decision, 'left', '#4F46E5', 'straight'),
    makeConnector('sf-c3', decision, 'right', process, 'left', '#0284C7', 'orthogonal'),
    makeConnector('sf-c4', decision, 'bottom', retry, 'top', '#E11D48', 'orthogonal'),
    makeConnector('sf-c5', retry, 'left', validate, 'bottom', '#E11D48', 'curved', {
      strokeStyle: 'dashed',
    }),
    makeConnector('sf-c6', process, 'bottom', done, 'top', '#7C3AED', 'straight'),
    makeText('sf-yes', 180, -96, 48, 'Yes', 12, { fontWeight: 'bold', strokeColor: '#0284C7' }),
    makeText('sf-no', 96, 26, 48, 'No', 12, { fontWeight: 'bold', strokeColor: '#E11D48' }),
    makeText('sf-retry-lbl', -168, 86, 68, 'Fix & retry', 12, { strokeColor: '#BE123C' }),
  );

  els.push(start, validate, decision, process, retry, done);
  return createDoc('flowchart', 'System Flowchart', 'grid', els);
}

function buildStudyMindMap(): BoardDocument {
  const els: BoardElement[] = [];
  els.push(
    makeText('mm-title', -460, -310, 480, 'Study Mind Map', 32, { fontWeight: 'bold' }),
  );

  const center = makeShape('mm-core', 'ellipse', -120, -64, 240, 128, '#4F46E5', '#3730A3', {
    strokeWidth: 3,
    text: 'Central Topic\nVisual Thinking',
    textColor: '#FFFFFF',
    fontSize: 18,
  });

  const branches = [
    { id: 'b1', x: -450, y: -210, fill: '#EEF2FF', stroke: '#4F46E5', text: 'Core Ideas\nKeep one concept per node', anchorC: 'left' as AnchorSide, anchorB: 'right' as AnchorSide, noteX: -480, noteY: -86, theme: 'lavender' as StickyThemeId, note: 'Key takeaway:\nSimpler diagrams are\neasier to recall.' },
    { id: 'b2', x: 220, y: -210, fill: '#DCFCE7', stroke: '#059669', text: 'Examples\nSketch real-world cases', anchorC: 'right' as AnchorSide, anchorB: 'left' as AnchorSide, noteX: 256, noteY: -86, theme: 'mint' as StickyThemeId, note: 'Try drawing one\nreal example from\nmemory today.' },
    { id: 'b3', x: -450, y: 120, fill: '#FEF3C7', stroke: '#D97706', text: 'Open Questions\nWhat still feels fuzzy?', anchorC: 'left' as AnchorSide, anchorB: 'right' as AnchorSide, noteX: -480, noteY: 220, theme: 'buttercup' as StickyThemeId, note: 'Ask: how would I\nexplain this to a\nfriend in 1 minute?' },
    { id: 'b4', x: 220, y: 120, fill: '#E0F2FE', stroke: '#0284C7', text: 'Practice\nActive recall & quizzes', anchorC: 'right' as AnchorSide, anchorB: 'left' as AnchorSide, noteX: 256, noteY: 220, theme: 'sky' as StickyThemeId, note: 'Review again in:\n1 day · 3 days · 1 week' },
  ];

  for (const br of branches) {
    const node = makeShape(`mm-${br.id}`, 'roundedRect', br.x, br.y, 230, 84, br.fill, br.stroke, {
      strokeWidth: 2.5,
      cornerRadius: 16,
      text: br.text,
      textColor: '#1E293B',
      fontSize: 14,
    });
    const note = makeSticky(`mm-n-${br.id}`, br.noteX, br.noteY, 210, 108, br.theme, br.note, {
      fontSize: 16,
    });
    els.push(
      makeConnector(`mm-c-${br.id}`, center, br.anchorC, node, br.anchorB, br.stroke, 'curved', {
        strokeWidth: 2.6,
      }),
      makeConnector(`mm-nc-${br.id}`, node, 'bottom', note, 'top', br.stroke, 'curved', {
        strokeStyle: 'dashed',
        strokeWidth: 1.8,
        endArrow: 'dot',
      }),
      node,
      note,
    );
  }

  els.push(center);
  return createDoc('mindmap', 'Study Mind Map', 'dots', els);
}

function buildSprintRetro(): BoardDocument {
  const els: BoardElement[] = [];
  els.push(
    makeText('sr-title', -550, -290, 520, 'Sprint Retro', 34, { fontWeight: 'bold' }),
    makeText('sr-sub', -550, -238, 560, 'Reflect together, celebrate wins, and pick clear next steps.', 15, {
      strokeColor: '#64748B',
    }),
  );

  const cols: {
    id: string;
    title: string;
    hdrFill: string;
    hdrStroke: string;
    hdrText: string;
    theme: StickyThemeId;
    notes: string[];
  }[] = [
    {
      id: 'well',
      title: 'What went well',
      hdrFill: '#DCFCE7',
      hdrStroke: '#059669',
      hdrText: '#064E3B',
      theme: 'mint',
      notes: ['Fast reviews kept\neverything moving!', 'Clean handoff from\ndesign to build.'],
    },
    {
      id: 'improve',
      title: 'To improve',
      hdrFill: '#FFE4E6',
      hdrStroke: '#E11D48',
      hdrText: '#881337',
      theme: 'blush',
      notes: ['Share test notes\none day earlier.', 'Trim long sync\nmeetings to 15 min.'],
    },
    {
      id: 'actions',
      title: 'Action items',
      hdrFill: '#EEF2FF',
      hdrStroke: '#4F46E5',
      hdrText: '#312E81',
      theme: 'sky',
      notes: ['Add checklist to\nweekly kickoffs.', 'Assign buddy for\nnew releases.'],
    },
    {
      id: 'kudos',
      title: 'Shout-outs',
      hdrFill: '#FEF3C7',
      hdrStroke: '#D97706',
      hdrText: '#78350F',
      theme: 'buttercup',
      notes: ['Big thanks to Sam\nfor polish fixes!', 'Great user interview\nnotes from Priya.'],
    },
  ];

  cols.forEach((col, i) => {
    const x = -550 + i * 282;
    els.push(
      makeShape(`sr-bg-${col.id}`, 'roundedRect', x, -172, 260, 444, '#FFFFFF', '#E2E8F0', {
        cornerRadius: 18,
      }),
      makeShape(`sr-hdr-${col.id}`, 'roundedRect', x + 14, -156, 232, 46, col.hdrFill, col.hdrStroke, {
        shadow: false,
        cornerRadius: 12,
        text: col.title,
        textColor: col.hdrText,
        fontSize: 15,
      }),
      makeSticky(`sr-${col.id}-1`, x + 18, -90, 224, 150, col.theme, col.notes[0], {
        rotation: i % 2 === 0 ? -0.015 : 0.015,
        fontSize: 18,
      }),
      makeSticky(`sr-${col.id}-2`, x + 18, 86, 224, 150, col.theme, col.notes[1], {
        rotation: i % 2 === 0 ? 0.018 : -0.012,
        fontSize: 18,
      }),
    );
  });

  return createDoc('retro', 'Sprint Retro', 'dots', els);
}

export const BOARD_TEMPLATES: TemplateDefinition[] = [
  {
    id: 'product-roadmap',
    title: 'Product Roadmap',
    subtitle: 'Now, Next, and Later lanes with milestones and owners.',
    category: 'Planning',
    accent: '#4F46E5',
    build: buildProductRoadmap,
  },
  {
    id: 'weekly-planner',
    title: 'Weekly Planner',
    subtitle: 'Mon–Fri sticky board with top priorities and weekend notes.',
    category: 'Planning',
    accent: '#0284C7',
    build: buildWeeklyPlanner,
  },
  {
    id: 'brainstorm-grid',
    title: 'Brainstorm Grid',
    subtitle: 'Impact vs Effort matrix to quickly highlight your best wins.',
    category: 'Brainstorming',
    accent: '#059669',
    build: buildBrainstormGrid,
  },
  {
    id: 'system-flowchart',
    title: 'System Flowchart',
    subtitle: 'Connected decision diagram with elbow and curved arrows.',
    category: 'Diagrams',
    accent: '#D97706',
    build: buildSystemFlowchart,
  },
  {
    id: 'study-mind-map',
    title: 'Study Mind Map',
    subtitle: 'Central idea branching cleanly into concepts, examples, and recall.',
    category: 'Diagrams',
    accent: '#7C3AED',
    build: buildStudyMindMap,
  },
  {
    id: 'sprint-retro',
    title: 'Sprint Retro',
    subtitle: 'Four-column team check-in for wins, fixes, actions, and kudos.',
    category: 'Teams',
    accent: '#E11D48',
    build: buildSprintRetro,
  },
];
