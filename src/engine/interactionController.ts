import type {
  AnchorBinding,
  BoardElement,
  CameraState,
  ConnectorElement,
  OrientedBounds,
  Rect,
  ResizeHandle,
  ShapeElement,
  SnapGuide,
  SnapTarget,
  StickyElement,
  TextElement,
  Vec2,
} from '../types/board';
import { STICKY_THEMES } from '../constants/palette';
import { boardStore, expandIdsWithGroups, generateId } from '../store/boardStore';
import {
  fitRectInViewport,
  screenToWorld,
  zoomAtScreenPoint,
} from './camera';
import {
  applyBoxToElement,
  boxIntersectsElement,
  computeResizedBox,
  getElementCenter,
  getElementsBoundsRect,
  getSelectionBounds,
  getSelectionHandles,
  getUnionRect,
  hitTestElement,
  hitTestHandles,
  isConnector,
  makeElementMap,
  normalizeFreehandPoints,
  rotateGroupElement,
  scaleGroupElement,
  snapAngle,
  syncConnectorBox,
} from './geometry';
import { renderSceneFrame } from './renderer';
import { computeDragSnapGuides, getSnapRect } from './snapGuides';
import { findSnapTarget, recomputeBoundConnectors } from './snapping';
import { measureTextBox } from './textLayout';

type GestureState =
  | { kind: 'idle' }
  | {
      kind: 'panning';
      startScreen: Vec2;
      startCamera: CameraState;
      pointerId: number;
    }
  | {
      kind: 'marquee';
      startWorld: Vec2;
      currentWorld: Vec2;
      initialSelection: Set<string>;
      additive: boolean;
      pointerId: number;
    }
  | {
      kind: 'drawing';
      tool: 'pen' | 'highlighter';
      points: Vec2[];
      pointerId: number;
    }
  | {
      kind: 'creating-shape';
      shapeType: 'rectangle' | 'roundedRect' | 'diamond' | 'ellipse' | 'sticky';
      startWorld: Vec2;
      currentWorld: Vec2;
      pointerId: number;
    }
  | {
      kind: 'creating-connector';
      connectorType: 'arrow' | 'line';
      startWorld: Vec2;
      startBinding?: AnchorBinding;
      currentWorld: Vec2;
      endBinding?: AnchorBinding;
      pointerId: number;
    }
  | {
      kind: 'moving';
      startWorld: Vec2;
      initialBounds: Rect | null;
      snapshot: BoardElement[];
      selectedIds: Set<string>;
      moved: boolean;
      pointerId: number;
    }
  | {
      kind: 'resizing';
      handle: Exclude<ResizeHandle, 'rotate' | 'start' | 'end'>;
      initialBounds: OrientedBounds;
      snapshot: BoardElement[];
      selectedIds: Set<string>;
      singleId: string | null;
      pointerId: number;
    }
  | {
      kind: 'rotating';
      center: Vec2;
      startAngle: number;
      snapshot: BoardElement[];
      selectedIds: Set<string>;
      pointerId: number;
    }
  | {
      kind: 'dragging-endpoint';
      connectorId: string;
      endpoint: 'start' | 'end';
      snapshot: BoardElement[];
      pointerId: number;
    }
  | {
      kind: 'erasing';
      snapshot: BoardElement[];
      pendingIds: Set<string>;
      pointerId: number;
    };

export class CanvasInteractionController {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private viewportW = 1;
  private viewportH = 1;
  private dpr = 1;
  private rafId: number | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private unsubscribeScene: (() => void) | null = null;

  private isSpacePressed = false;
  private hoveredId: string | null = null;
  private snapTarget: SnapTarget | null = null;
  private snapGuides: SnapGuide[] = [];
  private eraserCursorWorld: Vec2 | null = null;
  private gesture: GestureState = { kind: 'idle' };

  private activeTouches = new Map<number, Vec2>();
  private lastPinchDist: number | null = null;
  private lastPinchCenter: Vec2 | null = null;
  private cachedElsRef: readonly BoardElement[] | null = null;
  private cachedElsMap = new Map<string, BoardElement>();

  private getElementsMap(els: readonly BoardElement[]): ReadonlyMap<string, BoardElement> {
    if (this.cachedElsRef !== els) {
      this.cachedElsRef = els;
      this.cachedElsMap = makeElementMap(els);
    }
    return this.cachedElsMap;
  }

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Could not initialize drawing context.');
    }
    this.ctx = context;
    this.measureAndResize();
    this.bindEvents();

    const snap = boardStore.getSnapshot();
    if (snap.shouldAutoFitOnMount && snap.activeBoard.elements.length > 0) {
      this.fitAllToView(false);
      boardStore.consumeAutoFitFlag();
    }

    this.scheduleRender();
  }

  private bindEvents(): void {
    this.canvas.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerUp);
    this.canvas.addEventListener('wheel', this.handleWheel, { passive: false });
    this.canvas.addEventListener('dblclick', this.handleDoubleClick);
    this.canvas.addEventListener('pointerleave', this.handlePointerLeave);
    this.canvas.addEventListener('contextmenu', this.handleContextMenu);

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        this.measureAndResize();
        this.scheduleRender();
      });
      this.resizeObserver.observe(this.canvas.parentElement ?? this.canvas);
    } else {
      window.addEventListener('resize', this.handleWindowResize);
    }

    this.unsubscribeScene = boardStore.subscribeScene(() => {
      const snap = boardStore.getSnapshot();
      if (snap.shouldAutoFitOnMount && snap.activeBoard.elements.length > 0) {
        this.fitAllToView(false);
        boardStore.consumeAutoFitFlag();
      }
      this.updateCursor();
      this.scheduleRender();
    });
  }

  destroy(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handlePointerUp);
    this.canvas.removeEventListener('wheel', this.handleWheel);
    this.canvas.removeEventListener('dblclick', this.handleDoubleClick);
    this.canvas.removeEventListener('pointerleave', this.handlePointerLeave);
    this.canvas.removeEventListener('contextmenu', this.handleContextMenu);
    window.removeEventListener('resize', this.handleWindowResize);
    this.resizeObserver?.disconnect();
    this.unsubscribeScene?.();
  }

  setSpacePanning(pressed: boolean): void {
    if (this.isSpacePressed === pressed) return;
    this.isSpacePressed = pressed;
    this.updateCursor();
  }

  getViewportSize(): { width: number; height: number } {
    return { width: this.viewportW, height: this.viewportH };
  }

  zoomTo(nextZoom: number, screenCenter?: Vec2): void {
    const snap = boardStore.getSnapshot();
    const anchor = screenCenter ?? { x: this.viewportW / 2, y: this.viewportH / 2 };
    const nextCam = zoomAtScreenPoint(
      snap.activeBoard.camera,
      nextZoom,
      anchor,
      this.viewportW,
      this.viewportH,
    );
    boardStore.setCamera(nextCam);
    this.scheduleRender();
  }

  zoomByFactor(factor: number): void {
    const snap = boardStore.getSnapshot();
    this.zoomTo(snap.activeBoard.camera.zoom * factor);
  }

  resetZoom(): void {
    this.zoomTo(1);
    boardStore.showToast('Zoom reset to 100%');
  }

  fitAllToView(showFeedback = true): void {
    const snap = boardStore.getSnapshot();
    const byId = makeElementMap(snap.activeBoard.elements);
    const bounds = getElementsBoundsRect(snap.activeBoard.elements, byId, false);
    if (!bounds) {
      boardStore.setCamera({ x: 0, y: 0, zoom: 1 });
      if (showFeedback) boardStore.showToast('Centered on board');
      return;
    }
    const cam = fitRectInViewport(bounds, this.viewportW, this.viewportH, 108, 1.15);
    boardStore.setCamera(cam);
    if (showFeedback) boardStore.showToast('Fitted everything in view');
  }

  private handleWindowResize = (): void => {
    this.measureAndResize();
    this.scheduleRender();
  };

  private handleContextMenu = (e: MouseEvent): void => {
    if (this.gesture.kind === 'panning') {
      e.preventDefault();
    }
  };

  private handlePointerLeave = (): void => {
    this.eraserCursorWorld = null;
    this.hoveredId = null;
    boardStore.broadcastCursor(null);
    this.scheduleRender();
  };

  private measureAndResize(): void {
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width));
    const h = Math.max(1, Math.round(rect.height));
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    this.viewportW = w;
    this.viewportH = h;
    this.dpr = dpr;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
  }

  private getScreenPoint(e: { clientX: number; clientY: number }): Vec2 {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  }

  private toWorld(screen: Vec2): Vec2 {
    const cam = boardStore.getSnapshot().activeBoard.camera;
    return screenToWorld(screen, cam, this.viewportW, this.viewportH);
  }

  private scheduleRender(): void {
    if (this.rafId !== null) return;
    this.rafId = requestAnimationFrame(() => {
      this.rafId = null;
      this.renderNow();
    });
  }

  private buildDraftElement(): BoardElement | null {
    const snap = boardStore.getSnapshot();
    const styles = snap.toolStyles;
    const now = Date.now();

    if (this.gesture.kind === 'drawing') {
      if (this.gesture.points.length === 0) return null;
      const norm = normalizeFreehandPoints(this.gesture.points);
      const isHl = this.gesture.tool === 'highlighter';
      return {
        id: '__draft__',
        type: this.gesture.tool,
        x: norm.x,
        y: norm.y,
        width: norm.width,
        height: norm.height,
        rotation: 0,
        opacity: isHl ? styles.highlighterOpacity : styles.penOpacity,
        strokeColor: isHl ? styles.highlighterColor : styles.penColor,
        strokeWidth: isHl ? styles.highlighterWidth : styles.penWidth,
        strokeStyle: 'solid',
        fillColor: 'transparent',
        points: norm.points,
        updatedAt: now,
      };
    }

    if (this.gesture.kind === 'creating-shape') {
      const a = this.gesture.startWorld;
      const b = this.gesture.currentWorld;
      const x = Math.min(a.x, b.x);
      const y = Math.min(a.y, b.y);
      const width = Math.max(2, Math.abs(b.x - a.x));
      const height = Math.max(2, Math.abs(b.y - a.y));

      if (this.gesture.shapeType === 'sticky') {
        const themeSpec = STICKY_THEMES[styles.stickyTheme];
        return {
          id: '__draft__',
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
          fillColor: themeSpec.fill,
          shadow: true,
          theme: styles.stickyTheme,
          text: '',
          fontSize: styles.stickyFontSize,
          fontFamily: styles.stickyFontFamily,
          textAlign: styles.stickyTextAlign,
          updatedAt: now,
        };
      }

      const shape: ShapeElement = {
        id: '__draft__',
        type: this.gesture.shapeType,
        x,
        y,
        width,
        height,
        rotation: 0,
        opacity: styles.shapeOpacity,
        strokeColor: styles.shapeStrokeColor,
        strokeWidth: styles.shapeStrokeWidth,
        strokeStyle: styles.shapeStrokeStyle,
        fillColor: styles.shapeFillColor,
        shadow: true,
        cornerRadius: this.gesture.shapeType === 'roundedRect' ? 16 : 0,
        updatedAt: now,
      };
      return shape;
    }

    if (this.gesture.kind === 'creating-connector') {
      const isArrow = this.gesture.connectorType === 'arrow';
      return syncConnectorBox({
        id: '__draft__',
        type: this.gesture.connectorType,
        x: 0,
        y: 0,
        width: 1,
        height: 1,
        rotation: 0,
        opacity: 1,
        strokeColor: styles.connectorColor,
        strokeWidth: styles.connectorWidth,
        strokeStyle: styles.connectorStyle,
        fillColor: 'transparent',
        routing: styles.connectorRouting,
        start: this.gesture.startWorld,
        end: this.gesture.currentWorld,
        startArrow: isArrow ? styles.arrowStartTip : 'none',
        endArrow: isArrow ? styles.arrowEndTip : 'none',
        startBinding: this.gesture.startBinding,
        endBinding: this.gesture.endBinding,
        updatedAt: now,
      });
    }

    return null;
  }

  private buildMarqueeRect(): Rect | null {
    if (this.gesture.kind !== 'marquee') return null;
    const a = this.gesture.startWorld;
    const b = this.gesture.currentWorld;
    return {
      x: Math.min(a.x, b.x),
      y: Math.min(a.y, b.y),
      width: Math.abs(b.x - a.x),
      height: Math.abs(b.y - a.y),
    };
  }

  private renderNow(): void {
    const nextDpr = Math.min(window.devicePixelRatio || 1, 2.5);
    if (Math.abs(nextDpr - this.dpr) > 0.01) {
      this.measureAndResize();
    }
    const snap = boardStore.getSnapshot();
    const erasePending =
      this.gesture.kind === 'erasing' ? this.gesture.pendingIds : new Set<string>();
    renderSceneFrame(
      this.ctx,
      this.viewportW,
      this.viewportH,
      this.dpr,
      snap.activeBoard.camera,
      snap.activeBoard.background,
      snap.theme,
      snap.activeBoard.elements,
      {
        selectedIds: new Set(snap.selectedIds),
        hoveredId: this.hoveredId,
        editingId: snap.activeTextEdit?.elementId ?? null,
        erasePendingIds: erasePending,
        draftElement: this.buildDraftElement(),
        marquee: this.buildMarqueeRect(),
        snapTarget: this.snapTarget,
        snapGuides: this.snapGuides,
        eraserCursorWorld: snap.tool === 'eraser' ? this.eraserCursorWorld : null,
        peers: snap.peers,
        activeBoardId: snap.activeBoard.id,
      },
    );
  }

  private updateCursor(explicit?: string): void {
    if (explicit) {
      this.canvas.style.cursor = explicit;
      return;
    }
    const snap = boardStore.getSnapshot();
    if (this.gesture.kind === 'panning') {
      this.canvas.style.cursor = 'grabbing';
      return;
    }
    if (this.isSpacePressed || snap.tool === 'hand') {
      this.canvas.style.cursor = 'grab';
      return;
    }
    if (snap.tool === 'eraser') {
      this.canvas.style.cursor = 'none';
      return;
    }
    if (snap.tool === 'text') {
      this.canvas.style.cursor = 'text';
      return;
    }
    if (
      snap.tool === 'pen' ||
      snap.tool === 'highlighter' ||
      snap.tool === 'rectangle' ||
      snap.tool === 'roundedRect' ||
      snap.tool === 'diamond' ||
      snap.tool === 'ellipse' ||
      snap.tool === 'arrow' ||
      snap.tool === 'line' ||
      snap.tool === 'sticky'
    ) {
      this.canvas.style.cursor = 'crosshair';
      return;
    }
    this.canvas.style.cursor = 'default';
  }

  private findTopElementAt(worldPt: Vec2): BoardElement | null {
    const snap = boardStore.getSnapshot();
    const els = snap.activeBoard.elements;
    const byId = this.getElementsMap(els);
    const zoom = snap.activeBoard.camera.zoom;
    for (let i = els.length - 1; i >= 0; i--) {
      if (hitTestElement(worldPt, els[i], zoom, byId)) {
        return els[i];
      }
    }
    return null;
  }

  private handleWheel = (e: WheelEvent): void => {
    e.preventDefault();
    const snap = boardStore.getSnapshot();
    const screen = this.getScreenPoint(e);

    if (e.ctrlKey || e.metaKey) {
      const sensitivity = e.deltaMode === 1 ? 0.08 : 0.0024;
      const factor = Math.exp(-e.deltaY * sensitivity);
      this.zoomTo(snap.activeBoard.camera.zoom * factor, screen);
      return;
    }

    const dx = e.deltaMode === 1 ? e.deltaX * 24 : e.deltaX;
    const dy = e.deltaMode === 1 ? e.deltaY * 24 : e.deltaY;
    const cam = snap.activeBoard.camera;
    boardStore.setCamera({
      x: cam.x + dx / cam.zoom,
      y: cam.y + dy / cam.zoom,
      zoom: cam.zoom,
    });
    this.scheduleRender();
  };

  private handlePointerDown = (e: PointerEvent): void => {
    if (e.pointerType === 'touch') {
      this.activeTouches.set(e.pointerId, this.getScreenPoint(e));
      if (this.activeTouches.size === 2) {
        const pts = Array.from(this.activeTouches.values());
        this.lastPinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        this.lastPinchCenter = {
          x: (pts[0].x + pts[1].x) / 2,
          y: (pts[0].y + pts[1].y) / 2,
        };
        this.gesture = { kind: 'idle' };
        this.snapGuides = [];
        this.scheduleRender();
        return;
      }
    }

    if (e.button !== 0 && e.button !== 1) return;

    // Fix S1: Always flush & commit active inline text edit BEFORE clearing it
    if (boardStore.getSnapshot().activeTextEdit) {
      boardStore.flushPendingTextEdit();
    }

    const snap = boardStore.getSnapshot();
    const screen = this.getScreenPoint(e);
    const world = this.toWorld(screen);

    try {
      this.canvas.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic pointer events
    }

    if (e.button === 1 || this.isSpacePressed || snap.tool === 'hand') {
      e.preventDefault();
      this.gesture = {
        kind: 'panning',
        startScreen: screen,
        startCamera: { ...snap.activeBoard.camera },
        pointerId: e.pointerId,
      };
      this.updateCursor('grabbing');
      return;
    }

    const tool = snap.tool;

    if (tool === 'pen' || tool === 'highlighter') {
      this.gesture = {
        kind: 'drawing',
        tool,
        points: [world],
        pointerId: e.pointerId,
      };
      this.scheduleRender();
      return;
    }

    if (tool === 'eraser') {
      const pending = new Set<string>();
      const hit = this.findTopElementAt(world);
      if (hit && !hit.locked) pending.add(hit.id);
      this.gesture = {
        kind: 'erasing',
        snapshot: snap.activeBoard.elements,
        pendingIds: pending,
        pointerId: e.pointerId,
      };
      this.eraserCursorWorld = world;
      this.scheduleRender();
      return;
    }

    if (
      tool === 'rectangle' ||
      tool === 'roundedRect' ||
      tool === 'diamond' ||
      tool === 'ellipse' ||
      tool === 'sticky'
    ) {
      this.gesture = {
        kind: 'creating-shape',
        shapeType: tool,
        startWorld: world,
        currentWorld: world,
        pointerId: e.pointerId,
      };
      this.scheduleRender();
      return;
    }

    if (tool === 'arrow' || tool === 'line') {
      const near = findSnapTarget(world, snap.activeBoard.elements, snap.activeBoard.camera.zoom);
      const startPt = near ? near.point : world;
      this.snapTarget = near;
      this.gesture = {
        kind: 'creating-connector',
        connectorType: tool,
        startWorld: startPt,
        startBinding: near ? { elementId: near.elementId, anchor: near.anchor } : undefined,
        currentWorld: startPt,
        pointerId: e.pointerId,
      };
      this.scheduleRender();
      return;
    }

    if (tool === 'text') {
      const styles = snap.toolStyles;
      const metrics = measureTextBox('Type here', styles.textSize, styles.textFamily, styles.textWeight);
      const el: TextElement = {
        id: generateId('text'),
        type: 'text',
        x: world.x,
        y: world.y - metrics.height / 2,
        width: Math.max(120, metrics.width),
        height: metrics.height,
        rotation: 0,
        opacity: 1,
        strokeColor: styles.textColor,
        strokeWidth: 1,
        strokeStyle: 'solid',
        fillColor: 'transparent',
        text: '',
        fontSize: styles.textSize,
        fontFamily: styles.textFamily,
        fontWeight: styles.textWeight,
        textAlign: styles.textAlign,
        autoWidth: true,
        updatedAt: Date.now(),
      };
      boardStore.addElement(el, true);
      boardStore.setTool('select');
      boardStore.setActiveTextEdit({ elementId: el.id, isNew: true, originalText: '' });
      this.scheduleRender();
      return;
    }

    const els = snap.activeBoard.elements;
    const byId = this.getElementsMap(els);
    const zoom = snap.activeBoard.camera.zoom;
    const selectedSet = new Set(snap.selectedIds);
    const selectedEls = els.filter((el) => !el.hidden && selectedSet.has(el.id));
    const allLocked = selectedEls.length > 0 && selectedEls.every((el) => el.locked);

    // Check selection handles first (only when unlocked)
    if (selectedEls.length > 0 && !allLocked) {
      const singleConnector =
        selectedEls.length === 1 && isConnector(selectedEls[0]) ? selectedEls[0] : null;
      const bounds = getSelectionBounds(selectedEls, byId);
      if (bounds) {
        const handles = getSelectionHandles(bounds, zoom, singleConnector);
        const hitHandle = hitTestHandles(world, handles, zoom);
        if (hitHandle) {
          if (hitHandle.id === 'start' || hitHandle.id === 'end') {
            if (singleConnector && !singleConnector.locked) {
              this.gesture = {
                kind: 'dragging-endpoint',
                connectorId: singleConnector.id,
                endpoint: hitHandle.id,
                snapshot: els,
                pointerId: e.pointerId,
              };
              this.updateCursor('crosshair');
              return;
            }
          } else if (hitHandle.id === 'rotate') {
            const startAngle = Math.atan2(world.y - bounds.center.y, world.x - bounds.center.x);
            this.gesture = {
              kind: 'rotating',
              center: bounds.center,
              startAngle,
              snapshot: els,
              selectedIds: new Set(selectedEls.filter((el) => !el.locked).map((el) => el.id)),
              pointerId: e.pointerId,
            };
            this.updateCursor('grabbing');
            return;
          } else {
            const unlockedIds = selectedEls.filter((el) => !el.locked).map((el) => el.id);
            this.gesture = {
              kind: 'resizing',
              handle: hitHandle.id,
              initialBounds: bounds,
              snapshot: els,
              selectedIds: new Set(unlockedIds),
              singleId: unlockedIds.length === 1 ? unlockedIds[0] : null,
              pointerId: e.pointerId,
            };
            this.updateCursor(hitHandle.cursor);
            return;
          }
        }
      }
    }

    // Check element hit (expanding groups automatically)
    const hit = this.findTopElementAt(world);
    if (hit) {
      const hitGroupIds = expandIdsWithGroups(els, [hit.id]);
      if (e.shiftKey) {
        const allIn = hitGroupIds.every((id) => selectedSet.has(id));
        if (allIn) {
          hitGroupIds.forEach((id) => selectedSet.delete(id));
        } else {
          hitGroupIds.forEach((id) => selectedSet.add(id));
        }
        boardStore.setSelectedIds(Array.from(selectedSet));
        this.scheduleRender();
        return;
      }

      if (!selectedSet.has(hit.id)) {
        selectedSet.clear();
        hitGroupIds.forEach((id) => selectedSet.add(id));
        boardStore.setSelectedIds(Array.from(selectedSet));
      }

      const movableIds = new Set(
        els.filter((el) => selectedSet.has(el.id) && !el.locked && !el.hidden).map((el) => el.id),
      );
      if (movableIds.size === 0) {
        this.updateCursor('default');
        this.scheduleRender();
        return;
      }

      const movingBoxes = els
        .filter((el) => movableIds.has(el.id))
        .map((el) => getSnapRect(el, byId));
      const initialBounds = getUnionRect(movingBoxes);

      this.gesture = {
        kind: 'moving',
        startWorld: world,
        initialBounds,
        snapshot: els,
        selectedIds: movableIds,
        moved: false,
        pointerId: e.pointerId,
      };
      this.updateCursor('move');
      this.scheduleRender();
      return;
    }

    // Empty space: begin marquee selection
    const initialSelection = e.shiftKey ? new Set(selectedSet) : new Set<string>();
    if (!e.shiftKey) {
      boardStore.setSelectedIds([]);
    }
    this.gesture = {
      kind: 'marquee',
      startWorld: world,
      currentWorld: world,
      initialSelection,
      additive: e.shiftKey,
      pointerId: e.pointerId,
    };
    this.scheduleRender();
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (e.pointerType === 'touch' && this.activeTouches.has(e.pointerId)) {
      this.activeTouches.set(e.pointerId, this.getScreenPoint(e));
      if (this.activeTouches.size === 2 && this.lastPinchDist && this.lastPinchCenter) {
        const pts = Array.from(this.activeTouches.values());
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        const center = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
        const snap = boardStore.getSnapshot();
        const cam = snap.activeBoard.camera;
        const panCam: CameraState = {
          x: cam.x - (center.x - this.lastPinchCenter.x) / cam.zoom,
          y: cam.y - (center.y - this.lastPinchCenter.y) / cam.zoom,
          zoom: cam.zoom,
        };
        const scaleRatio = dist / Math.max(10, this.lastPinchDist);
        const nextCam = zoomAtScreenPoint(
          panCam,
          panCam.zoom * scaleRatio,
          center,
          this.viewportW,
          this.viewportH,
        );
        boardStore.setCamera(nextCam);
        this.lastPinchDist = dist;
        this.lastPinchCenter = center;
        this.scheduleRender();
        return;
      }
    }

    const screen = this.getScreenPoint(e);
    const world = this.toWorld(screen);
    const snap = boardStore.getSnapshot();

    boardStore.broadcastCursor(world);

    if (this.gesture.kind === 'panning') {
      const dx = screen.x - this.gesture.startScreen.x;
      const dy = screen.y - this.gesture.startScreen.y;
      const z = this.gesture.startCamera.zoom;
      boardStore.setCamera({
        x: this.gesture.startCamera.x - dx / z,
        y: this.gesture.startCamera.y - dy / z,
        zoom: z,
      });
      this.scheduleRender();
      return;
    }

    if (this.gesture.kind === 'drawing') {
      const pts = this.gesture.points;
      const last = pts[pts.length - 1];
      const minStep = Math.max(1.2, 2.2 / snap.activeBoard.camera.zoom);
      if (!last || Math.hypot(world.x - last.x, world.y - last.y) >= minStep) {
        pts.push(world);
        this.scheduleRender();
      }
      return;
    }

    if (this.gesture.kind === 'erasing') {
      this.eraserCursorWorld = world;
      const hit = this.findTopElementAt(world);
      if (hit && !hit.locked) {
        this.gesture.pendingIds.add(hit.id);
      }
      this.scheduleRender();
      return;
    }

    if (this.gesture.kind === 'creating-shape') {
      let current = world;
      if (e.shiftKey) {
        const dx = world.x - this.gesture.startWorld.x;
        const dy = world.y - this.gesture.startWorld.y;
        const size = Math.max(Math.abs(dx), Math.abs(dy));
        current = {
          x: this.gesture.startWorld.x + Math.sign(dx || 1) * size,
          y: this.gesture.startWorld.y + Math.sign(dy || 1) * size,
        };
      }
      this.gesture.currentWorld = current;
      this.scheduleRender();
      return;
    }

    if (this.gesture.kind === 'creating-connector') {
      const near = findSnapTarget(world, snap.activeBoard.elements, snap.activeBoard.camera.zoom);
      this.snapTarget = near;
      if (near) {
        this.gesture.currentWorld = near.point;
        this.gesture.endBinding = { elementId: near.elementId, anchor: near.anchor };
      } else {
        this.gesture.endBinding = undefined;
        this.gesture.currentWorld = e.shiftKey
          ? snapAngle(world, this.gesture.startWorld, 15)
          : world;
      }
      this.scheduleRender();
      return;
    }

    if (this.gesture.kind === 'moving') {
      const moveGesture = this.gesture;
      let dx = world.x - moveGesture.startWorld.x;
      let dy = world.y - moveGesture.startWorld.y;
      if (!moveGesture.moved && Math.hypot(dx, dy) < 2 / snap.activeBoard.camera.zoom) {
        return;
      }
      moveGesture.moved = true;

      // Live alignment snap guides (hold Alt to drag freely without snapping)
      if (!e.altKey && moveGesture.initialBounds) {
        const candidateRect: Rect = {
          x: moveGesture.initialBounds.x + dx,
          y: moveGesture.initialBounds.y + dy,
          width: moveGesture.initialBounds.width,
          height: moveGesture.initialBounds.height,
        };
        const snapRes = computeDragSnapGuides(
          candidateRect,
          moveGesture.snapshot,
          moveGesture.selectedIds,
          snap.activeBoard.camera.zoom,
          makeElementMap(moveGesture.snapshot),
        );
        dx += snapRes.dx;
        dy += snapRes.dy;
        this.snapGuides = snapRes.guides;
      } else {
        this.snapGuides = [];
      }

      const sel = moveGesture.selectedIds;
      const movedEls = moveGesture.snapshot.map((el) => {
        if (!sel.has(el.id)) return el;
        if (isConnector(el)) {
          const keepStart = Boolean(el.startBinding && sel.has(el.startBinding.elementId));
          const keepEnd = Boolean(el.endBinding && sel.has(el.endBinding.elementId));
          return syncConnectorBox({
            ...el,
            start: { x: el.start.x + dx, y: el.start.y + dy },
            end: { x: el.end.x + dx, y: el.end.y + dy },
            startBinding: keepStart ? el.startBinding : undefined,
            endBinding: keepEnd ? el.endBinding : undefined,
            updatedAt: Date.now(),
          });
        }
        return { ...el, x: el.x + dx, y: el.y + dy, updatedAt: Date.now() };
      });
      const updated = recomputeBoundConnectors(movedEls, sel, sel);
      boardStore.replaceElementsTransient(updated);
      this.scheduleRender();
      return;
    }

    if (this.gesture.kind === 'resizing') {
      const resizeGesture = this.gesture;
      const nextBox = computeResizedBox(
        resizeGesture.initialBounds,
        resizeGesture.handle,
        world,
        e.shiftKey,
      );
      const sel = resizeGesture.selectedIds;
      const singleId = resizeGesture.singleId;
      const resized = resizeGesture.snapshot.map((el) => {
        if (!sel.has(el.id)) return el;
        if (singleId && el.id === singleId) {
          return applyBoxToElement(el, el, nextBox);
        }
        return scaleGroupElement(el, resizeGesture.initialBounds, nextBox);
      });
      const updated = recomputeBoundConnectors(resized, sel, sel);
      boardStore.replaceElementsTransient(updated);
      this.scheduleRender();
      return;
    }

    if (this.gesture.kind === 'rotating') {
      const rotGesture = this.gesture;
      let delta =
        Math.atan2(world.y - rotGesture.center.y, world.x - rotGesture.center.x) -
        rotGesture.startAngle;
      if (e.shiftKey) {
        const step = (15 * Math.PI) / 180;
        delta = Math.round(delta / step) * step;
      }
      const sel = rotGesture.selectedIds;
      const rotated = rotGesture.snapshot.map((el) => {
        if (!sel.has(el.id)) return el;
        return rotateGroupElement(el, rotGesture.center, delta);
      });
      const updated = recomputeBoundConnectors(rotated, sel, sel);
      boardStore.replaceElementsTransient(updated);
      this.scheduleRender();
      return;
    }

    if (this.gesture.kind === 'dragging-endpoint') {
      const dragGesture = this.gesture;
      const exclude = new Set([dragGesture.connectorId]);
      const near = findSnapTarget(world, dragGesture.snapshot, snap.activeBoard.camera.zoom, exclude);
      this.snapTarget = near;
      const nextEls = dragGesture.snapshot.map((el) => {
        if (el.id !== dragGesture.connectorId || !isConnector(el)) return el;
        const other = dragGesture.endpoint === 'start' ? el.end : el.start;
        const targetPt = near ? near.point : e.shiftKey ? snapAngle(world, other, 15) : world;
        const binding = near ? { elementId: near.elementId, anchor: near.anchor } : undefined;
        return syncConnectorBox({
          ...el,
          start: dragGesture.endpoint === 'start' ? targetPt : el.start,
          end: dragGesture.endpoint === 'end' ? targetPt : el.end,
          startBinding: dragGesture.endpoint === 'start' ? binding : el.startBinding,
          endBinding: dragGesture.endpoint === 'end' ? binding : el.endBinding,
          updatedAt: Date.now(),
        });
      });
      boardStore.replaceElementsTransient(nextEls);
      this.scheduleRender();
      return;
    }

    if (this.gesture.kind === 'marquee') {
      this.gesture.currentWorld = world;
      const rect: Rect = {
        x: Math.min(this.gesture.startWorld.x, world.x),
        y: Math.min(this.gesture.startWorld.y, world.y),
        width: Math.abs(world.x - this.gesture.startWorld.x),
        height: Math.abs(world.y - this.gesture.startWorld.y),
      };
      const ids = new Set(this.gesture.initialSelection);
      if (rect.width > 3 || rect.height > 3) {
        const byId = this.getElementsMap(snap.activeBoard.elements);
        for (const el of snap.activeBoard.elements) {
          if (boxIntersectsElement(rect, el, byId)) {
            ids.add(el.id);
          }
        }
      }
      boardStore.setSelectedIds(expandIdsWithGroups(snap.activeBoard.elements, Array.from(ids)));
      this.scheduleRender();
      return;
    }

    // Idle hover effects
    if (snap.tool === 'eraser') {
      this.eraserCursorWorld = world;
      this.scheduleRender();
      return;
    }

    if (snap.tool === 'arrow' || snap.tool === 'line') {
      const near = findSnapTarget(world, snap.activeBoard.elements, snap.activeBoard.camera.zoom);
      if (near?.elementId !== this.snapTarget?.elementId || near?.anchor !== this.snapTarget?.anchor) {
        this.snapTarget = near;
        this.scheduleRender();
      }
      return;
    }

    if (this.snapTarget) {
      this.snapTarget = null;
      this.scheduleRender();
    }

    if (snap.tool === 'select' && !this.isSpacePressed) {
      const els = snap.activeBoard.elements;
      const byId = this.getElementsMap(els);
      const zoom = snap.activeBoard.camera.zoom;
      const selectedEls = els.filter((el) => !el.hidden && snap.selectedIds.includes(el.id));
      const allLocked = selectedEls.length > 0 && selectedEls.every((el) => el.locked);
      if (selectedEls.length > 0 && !allLocked) {
        const singleConnector =
          selectedEls.length === 1 && isConnector(selectedEls[0]) ? selectedEls[0] : null;
        const bounds = getSelectionBounds(selectedEls, byId);
        if (bounds) {
          const hitHandle = hitTestHandles(
            world,
            getSelectionHandles(bounds, zoom, singleConnector),
            zoom,
          );
          if (hitHandle) {
            this.updateCursor(hitHandle.cursor);
            return;
          }
        }
      }
      const hit = this.findTopElementAt(world);
      const nextHover = hit?.id ?? null;
      if (nextHover !== this.hoveredId) {
        this.hoveredId = nextHover;
        this.scheduleRender();
      }
      this.updateCursor(hit ? (hit.locked ? 'default' : 'move') : 'default');
    }
  };

  private handlePointerUp = (e: PointerEvent): void => {
    if (e.pointerType === 'touch') {
      this.activeTouches.delete(e.pointerId);
      if (this.activeTouches.size < 2) {
        this.lastPinchDist = null;
        this.lastPinchCenter = null;
      }
    }

    try {
      if (this.canvas.hasPointerCapture(e.pointerId)) {
        this.canvas.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore release errors
    }

    const gesture = this.gesture;
    if (gesture.kind === 'idle') return;
    this.gesture = { kind: 'idle' };
    this.snapGuides = [];

    const snap = boardStore.getSnapshot();
    const styles = snap.toolStyles;

    if (gesture.kind === 'drawing') {
      const norm = normalizeFreehandPoints(gesture.points);
      const isHl = gesture.tool === 'highlighter';
      const el: BoardElement = {
        id: generateId(gesture.tool),
        type: gesture.tool,
        x: norm.x,
        y: norm.y,
        width: norm.width,
        height: norm.height,
        rotation: 0,
        opacity: isHl ? styles.highlighterOpacity : styles.penOpacity,
        strokeColor: isHl ? styles.highlighterColor : styles.penColor,
        strokeWidth: isHl ? styles.highlighterWidth : styles.penWidth,
        strokeStyle: 'solid',
        fillColor: 'transparent',
        points: norm.points,
        updatedAt: Date.now(),
      };
      boardStore.addElement(el, false);
      this.updateCursor();
      this.scheduleRender();
      return;
    }

    if (gesture.kind === 'erasing') {
      if (gesture.pendingIds.size > 0) {
        boardStore.deleteByIds(gesture.pendingIds, gesture.snapshot, 'Erase');
      }
      this.updateCursor();
      this.scheduleRender();
      return;
    }

    if (gesture.kind === 'creating-shape') {
      const dx = Math.abs(gesture.currentWorld.x - gesture.startWorld.x);
      const dy = Math.abs(gesture.currentWorld.y - gesture.startWorld.y);
      const isClick = dx < 8 && dy < 8;

      if (gesture.shapeType === 'sticky') {
        const themeSpec = STICKY_THEMES[styles.stickyTheme];
        const w = isClick ? 184 : Math.max(110, dx);
        const h = isClick ? 164 : Math.max(96, dy);
        const x = isClick
          ? gesture.startWorld.x - w / 2
          : Math.min(gesture.startWorld.x, gesture.currentWorld.x);
        const y = isClick
          ? gesture.startWorld.y - h / 2
          : Math.min(gesture.startWorld.y, gesture.currentWorld.y);
        const sticky: StickyElement = {
          id: generateId('sticky'),
          type: 'sticky',
          x,
          y,
          width: w,
          height: h,
          rotation: 0,
          opacity: 1,
          strokeColor: 'transparent',
          strokeWidth: 0,
          strokeStyle: 'solid',
          fillColor: themeSpec.fill,
          shadow: true,
          theme: styles.stickyTheme,
          text: '',
          fontSize: styles.stickyFontSize,
          fontFamily: styles.stickyFontFamily,
          textAlign: styles.stickyTextAlign,
          updatedAt: Date.now(),
        };
        boardStore.addElement(sticky, true);
        boardStore.setTool('select');
        boardStore.setActiveTextEdit({ elementId: sticky.id, isNew: true, originalText: '' });
        this.scheduleRender();
        return;
      }

      const defaultW = gesture.shapeType === 'diamond' ? 138 : 164;
      const defaultH = gesture.shapeType === 'diamond' ? 124 : 104;
      const w = isClick ? defaultW : Math.max(20, dx);
      const h = isClick ? defaultH : Math.max(20, dy);
      const x = isClick
        ? gesture.startWorld.x - w / 2
        : Math.min(gesture.startWorld.x, gesture.currentWorld.x);
      const y = isClick
        ? gesture.startWorld.y - h / 2
        : Math.min(gesture.startWorld.y, gesture.currentWorld.y);

      const shape: ShapeElement = {
        id: generateId(gesture.shapeType),
        type: gesture.shapeType,
        x,
        y,
        width: w,
        height: h,
        rotation: 0,
        opacity: styles.shapeOpacity,
        strokeColor: styles.shapeStrokeColor,
        strokeWidth: styles.shapeStrokeWidth,
        strokeStyle: styles.shapeStrokeStyle,
        fillColor: styles.shapeFillColor,
        shadow: true,
        cornerRadius: gesture.shapeType === 'roundedRect' ? 16 : 0,
        updatedAt: Date.now(),
      };
      boardStore.addElement(shape, true);
      boardStore.setTool('select');
      this.scheduleRender();
      return;
    }

    if (gesture.kind === 'creating-connector') {
      const dist = Math.hypot(
        gesture.currentWorld.x - gesture.startWorld.x,
        gesture.currentWorld.y - gesture.startWorld.y,
      );
      const isArrow = gesture.connectorType === 'arrow';
      const endPt =
        dist < 10
          ? { x: gesture.startWorld.x + 140, y: gesture.startWorld.y }
          : gesture.currentWorld;

      const conn: ConnectorElement = syncConnectorBox({
        id: generateId(gesture.connectorType),
        type: gesture.connectorType,
        x: 0,
        y: 0,
        width: 1,
        height: 1,
        rotation: 0,
        opacity: 1,
        strokeColor: styles.connectorColor,
        strokeWidth: styles.connectorWidth,
        strokeStyle: styles.connectorStyle,
        fillColor: 'transparent',
        routing: styles.connectorRouting,
        start: gesture.startWorld,
        end: endPt,
        startArrow: isArrow ? styles.arrowStartTip : 'none',
        endArrow: isArrow ? styles.arrowEndTip : 'none',
        startBinding: gesture.startBinding,
        endBinding: dist < 10 ? undefined : gesture.endBinding,
        updatedAt: Date.now(),
      });
      this.snapTarget = null;
      boardStore.addElement(conn, true);
      boardStore.setTool('select');
      this.scheduleRender();
      return;
    }

    if (gesture.kind === 'moving') {
      if (gesture.moved) {
        boardStore.commitElements(snap.activeBoard.elements, {
          previousSnapshot: gesture.snapshot,
          label: 'Move',
        });
      }
      this.updateCursor();
      this.scheduleRender();
      return;
    }

    if (
      gesture.kind === 'resizing' ||
      gesture.kind === 'rotating' ||
      gesture.kind === 'dragging-endpoint'
    ) {
      this.snapTarget = null;
      const label =
        gesture.kind === 'resizing'
          ? 'Resize'
          : gesture.kind === 'rotating'
            ? 'Rotate'
            : 'Reconnect line';
      boardStore.commitElements(snap.activeBoard.elements, {
        previousSnapshot: gesture.snapshot,
        label,
      });
      this.updateCursor();
      this.scheduleRender();
      return;
    }

    this.updateCursor();
    this.scheduleRender();
  };

  private handleDoubleClick = (e: MouseEvent): void => {
    const snap = boardStore.getSnapshot();
    const screen = this.getScreenPoint(e);
    const world = this.toWorld(screen);
    const hit = this.findTopElementAt(world);

    if (!hit) {
      if (snap.tool === 'select') {
        const styles = snap.toolStyles;
        const metrics = measureTextBox('Type', styles.textSize, styles.textFamily, styles.textWeight);
        const el: TextElement = {
          id: generateId('text'),
          type: 'text',
          x: world.x,
          y: world.y - metrics.height / 2,
          width: 140,
          height: metrics.height,
          rotation: 0,
          opacity: 1,
          strokeColor: styles.textColor,
          strokeWidth: 1,
          strokeStyle: 'solid',
          fillColor: 'transparent',
          text: '',
          fontSize: styles.textSize,
          fontFamily: styles.textFamily,
          fontWeight: styles.textWeight,
          textAlign: styles.textAlign,
          autoWidth: true,
          updatedAt: Date.now(),
        };
        boardStore.addElement(el, true);
        boardStore.setActiveTextEdit({ elementId: el.id, isNew: true, originalText: '' });
      }
      return;
    }

    if (hit.locked) {
      boardStore.showToast('Unlock this item to edit it');
      return;
    }

    if (
      hit.type === 'text' ||
      hit.type === 'sticky' ||
      hit.type === 'rectangle' ||
      hit.type === 'roundedRect' ||
      hit.type === 'diamond' ||
      hit.type === 'ellipse'
    ) {
      boardStore.setSelectedIds([hit.id]);
      boardStore.setTool('select');
      const existingText = hit.text ?? '';
      boardStore.setActiveTextEdit({
        elementId: hit.id,
        isNew: false,
        originalText: existingText,
      });
    }
  };
}

export function getElementScreenOverlayRect(
  el: BoardElement,
  camera: CameraState,
  viewportW: number,
  viewportH: number,
): { left: number; top: number; width: number; height: number; rotationDeg: number } {
  const center = getElementCenter(el);
  const screenCenterX = (center.x - camera.x) * camera.zoom + viewportW / 2;
  const screenCenterY = (center.y - camera.y) * camera.zoom + viewportH / 2;
  const width = el.width * camera.zoom;
  const height = el.height * camera.zoom;
  return {
    left: screenCenterX - width / 2,
    top: screenCenterY - height / 2,
    width,
    height,
    rotationDeg: (el.rotation * 180) / Math.PI,
  };
}
