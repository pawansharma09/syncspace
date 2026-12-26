export type ToolType =
  | 'select'
  | 'hand'
  | 'pen'
  | 'highlighter'
  | 'rectangle'
  | 'roundedRect'
  | 'diamond'
  | 'ellipse'
  | 'arrow'
  | 'line'
  | 'text'
  | 'sticky'
  | 'eraser';

export type ShapeKind = 'rectangle' | 'roundedRect' | 'diamond' | 'ellipse';
export type ConnectorKind = 'arrow' | 'line';
export type ConnectorRouting = 'straight' | 'orthogonal' | 'curved';
export type BackgroundStyle = 'dots' | 'grid' | 'blank';
export type ThemeMode = 'light' | 'dark' | 'paper';
export type StrokeStyle = 'solid' | 'dashed' | 'dotted';
export type FontFamily = 'sans' | 'hand' | 'mono';
export type TextAlign = 'left' | 'center' | 'right';
export type ArrowTip = 'none' | 'arrow' | 'dot';

export type StickyThemeId =
  | 'buttercup'
  | 'blush'
  | 'mint'
  | 'sky'
  | 'lavender'
  | 'peach';

export type AnchorSide = 'top' | 'right' | 'bottom' | 'left' | 'center';

export type ResizeHandle =
  | 'nw'
  | 'n'
  | 'ne'
  | 'e'
  | 'se'
  | 's'
  | 'sw'
  | 'w'
  | 'rotate'
  | 'start'
  | 'end';

export interface Vec2 {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CameraState {
  x: number;
  y: number;
  zoom: number;
}

export interface AnchorBinding {
  elementId: string;
  anchor: AnchorSide;
}

export interface SnapTarget {
  elementId: string;
  anchor: AnchorSide;
  point: Vec2;
}

export interface SnapGuide {
  axis: 'x' | 'y';
  pos: number;
  from: number;
  to: number;
}

export interface BaseElement {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number; // radians
  opacity: number; // 0..1
  strokeColor: string;
  strokeWidth: number;
  strokeStyle: StrokeStyle;
  fillColor: string;
  shadow?: boolean;
  locked?: boolean;
  hidden?: boolean;
  groupId?: string;
  layerName?: string;
  updatedAt: number;
}

export interface FreehandElement extends BaseElement {
  type: 'pen' | 'highlighter';
  points: Vec2[]; // relative to (x, y)
}

export interface ShapeElement extends BaseElement {
  type: ShapeKind;
  text?: string;
  textColor?: string;
  fontSize?: number;
  fontFamily?: FontFamily;
  textAlign?: TextAlign;
  cornerRadius?: number;
}

export interface ConnectorElement extends BaseElement {
  type: ConnectorKind;
  start: Vec2; // world space
  end: Vec2; // world space
  startArrow: ArrowTip;
  endArrow: ArrowTip;
  routing?: ConnectorRouting;
  startBinding?: AnchorBinding;
  endBinding?: AnchorBinding;
}

export interface TextElement extends BaseElement {
  type: 'text';
  text: string;
  fontSize: number;
  fontFamily: FontFamily;
  fontWeight: 'normal' | 'semibold' | 'bold';
  textAlign: TextAlign;
  autoWidth: boolean;
}

export interface StickyElement extends BaseElement {
  type: 'sticky';
  theme: StickyThemeId;
  text: string;
  fontSize: number;
  fontFamily: FontFamily;
  textAlign: TextAlign;
  cornerRadius?: number;
}

export type BoardElement =
  | FreehandElement
  | ShapeElement
  | ConnectorElement
  | TextElement
  | StickyElement;

export interface BoardDocument {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  elements: BoardElement[];
  background: BackgroundStyle;
  camera: CameraState;
}

export interface BoardMeta {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  elementCount: number;
}

export interface ToolStyleDefaults {
  penColor: string;
  penWidth: number;
  penOpacity: number;
  highlighterColor: string;
  highlighterWidth: number;
  highlighterOpacity: number;
  shapeStrokeColor: string;
  shapeFillColor: string;
  shapeStrokeWidth: number;
  shapeStrokeStyle: StrokeStyle;
  shapeOpacity: number;
  connectorColor: string;
  connectorWidth: number;
  connectorStyle: StrokeStyle;
  connectorRouting: ConnectorRouting;
  arrowStartTip: ArrowTip;
  arrowEndTip: ArrowTip;
  textColor: string;
  textSize: number;
  textFamily: FontFamily;
  textAlign: TextAlign;
  textWeight: 'normal' | 'semibold' | 'bold';
  stickyTheme: StickyThemeId;
  stickyFontSize: number;
  stickyFontFamily: FontFamily;
  stickyTextAlign: TextAlign;
}

export interface OrientedBounds {
  x: number;
  y: number;
  width: number;
  height: number;
  center: Vec2;
  rotation: number;
}

export interface ActiveTextEdit {
  elementId: string;
  isNew: boolean;
  originalText: string;
}

export interface CollaboratorPresence {
  tabId: string;
  name: string;
  color: string;
  boardId: string;
  cursor: Vec2 | null;
  updatedAt: number;
}

export interface UserProfile {
  name: string;
  color: string;
}

export type AlignMode = 'left' | 'centerX' | 'right' | 'top' | 'centerY' | 'bottom';
export type DistributeMode = 'horizontal' | 'vertical';
