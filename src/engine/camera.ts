import type { CameraState, Rect, Vec2 } from '../types/board';

export const MIN_ZOOM = 0.1;
export const MAX_ZOOM = 4.0;
export const DEFAULT_CAMERA: CameraState = { x: 0, y: 0, zoom: 1 };

export function clampZoom(zoom: number): number {
  if (!Number.isFinite(zoom) || zoom <= 0) return 1;
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
}

export function sanitizeCamera(camera?: Partial<CameraState> | null): CameraState {
  if (!camera) return { ...DEFAULT_CAMERA };
  return {
    x: Number.isFinite(camera.x) ? Number(camera.x) : 0,
    y: Number.isFinite(camera.y) ? Number(camera.y) : 0,
    zoom: clampZoom(Number(camera.zoom)),
  };
}

export function worldToScreen(
  world: Vec2,
  camera: CameraState,
  viewportW: number,
  viewportH: number,
): Vec2 {
  const z = clampZoom(camera.zoom);
  return {
    x: (world.x - camera.x) * z + viewportW / 2,
    y: (world.y - camera.y) * z + viewportH / 2,
  };
}

export function screenToWorld(
  screen: Vec2,
  camera: CameraState,
  viewportW: number,
  viewportH: number,
): Vec2 {
  const z = clampZoom(camera.zoom);
  return {
    x: (screen.x - viewportW / 2) / z + camera.x,
    y: (screen.y - viewportH / 2) / z + camera.y,
  };
}

export function zoomAtScreenPoint(
  camera: CameraState,
  nextZoom: number,
  screenPoint: Vec2,
  viewportW: number,
  viewportH: number,
): CameraState {
  const safeCam = sanitizeCamera(camera);
  const clampedZoom = clampZoom(nextZoom);
  const anchorWorld = screenToWorld(screenPoint, safeCam, viewportW, viewportH);
  return {
    x: anchorWorld.x - (screenPoint.x - viewportW / 2) / clampedZoom,
    y: anchorWorld.y - (screenPoint.y - viewportH / 2) / clampedZoom,
    zoom: clampedZoom,
  };
}

export function getVisibleWorldRect(
  camera: CameraState,
  viewportW: number,
  viewportH: number,
  paddingPx = 0,
): Rect {
  const tl = screenToWorld({ x: -paddingPx, y: -paddingPx }, camera, viewportW, viewportH);
  const br = screenToWorld(
    { x: viewportW + paddingPx, y: viewportH + paddingPx },
    camera,
    viewportW,
    viewportH,
  );
  return {
    x: tl.x,
    y: tl.y,
    width: br.x - tl.x,
    height: br.y - tl.y,
  };
}

export function fitRectInViewport(
  content: Rect,
  viewportW: number,
  viewportH: number,
  marginPx = 88,
  maxZoom = 1.15,
): CameraState {
  if (content.width <= 0 || content.height <= 0 || viewportW <= 0 || viewportH <= 0) {
    return { x: 0, y: 0, zoom: 1 };
  }
  const availW = Math.max(120, viewportW - marginPx * 2);
  const availH = Math.max(120, viewportH - marginPx * 2);
  const zoom = clampZoom(Math.min(availW / content.width, availH / content.height, maxZoom));
  return {
    x: content.x + content.width / 2,
    y: content.y + content.height / 2,
    zoom,
  };
}
