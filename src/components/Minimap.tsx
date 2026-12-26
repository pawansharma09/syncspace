import React, { useEffect, useRef, useState } from 'react';
import { Map, Redo2, Undo2 } from 'lucide-react';
import { STICKY_THEMES } from '../constants/palette';
import { getVisibleWorldRect } from '../engine/camera';
import { routeConnector } from '../engine/connectorRouting';
import { getElementAABB, getElementsBoundsRect, isConnector, makeElementMap } from '../engine/geometry';
import type { CanvasInteractionController } from '../engine/interactionController';
import { boardStore } from '../store/boardStore';
import { useBoardStore } from '../store/useBoardStore';
import type { Rect } from '../types/board';

interface MinimapProps {
  controllerRef: React.MutableRefObject<CanvasInteractionController | null>;
}

const MAP_W = 164;
const MAP_H = 108;

export const Minimap: React.FC<MinimapProps> = ({ controllerRef }) => {
  const { activeBoard, canUndo, canRedo, lastUndoLabel, lastRedoLabel, theme } = useBoardStore();
  const [open, setOpen] = useState(false);
  const mapCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const draggingRef = useRef(false);
  const projectionRef = useRef<{ worldBox: Rect; scale: number; offsetX: number; offsetY: number } | null>(null);

  useEffect(() => {
    if (!open) return;
    const canvas = mapCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const rafId = requestAnimationFrame(() => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = MAP_W * dpr;
      canvas.height = MAP_H * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      ctx.fillStyle =
        theme === 'dark' ? '#171C26' : theme === 'paper' ? '#F3EADB' : '#F8FAFC';
      ctx.fillRect(0, 0, MAP_W, MAP_H);

      const vp = controllerRef.current?.getViewportSize() ?? {
        width: window.innerWidth,
        height: window.innerHeight,
      };
      const visible = getVisibleWorldRect(activeBoard.camera, vp.width, vp.height, 0);
      const content = getElementsBoundsRect(activeBoard.elements);

      const unionMinX = Math.min(visible.x, content?.x ?? -400) - 80;
      const unionMinY = Math.min(visible.y, content?.y ?? -260) - 80;
      const unionMaxX =
        Math.max(visible.x + visible.width, content ? content.x + content.width : 400) + 80;
      const unionMaxY =
        Math.max(visible.y + visible.height, content ? content.y + content.height : 260) + 80;

      const worldBox: Rect = {
        x: unionMinX,
        y: unionMinY,
        width: Math.max(200, unionMaxX - unionMinX),
        height: Math.max(150, unionMaxY - unionMinY),
      };

      const scale = Math.min((MAP_W - 14) / worldBox.width, (MAP_H - 14) / worldBox.height);
      const offsetX = (MAP_W - worldBox.width * scale) / 2;
      const offsetY = (MAP_H - worldBox.height * scale) / 2;
      projectionRef.current = { worldBox, scale, offsetX, offsetY };

      const toMap = (wx: number, wy: number) => ({
        x: (wx - worldBox.x) * scale + offsetX,
        y: (wy - worldBox.y) * scale + offsetY,
      });

      const byId = makeElementMap(activeBoard.elements);
      for (const el of activeBoard.elements) {
        if (el.hidden) continue;
        if (isConnector(el)) {
          const routed = routeConnector(el, byId);
          const pts = routed.polyline;
          if (pts.length < 2) continue;
          ctx.strokeStyle = theme === 'dark' ? '#64748B' : '#94A3B8';
          ctx.lineWidth = 1;
          ctx.beginPath();
          const start = toMap(pts[0].x, pts[0].y);
          ctx.moveTo(start.x, start.y);
          for (let i = 1; i < pts.length; i++) {
            const mp = toMap(pts[i].x, pts[i].y);
            ctx.lineTo(mp.x, mp.y);
          }
          ctx.stroke();
          continue;
        }

        const box = getElementAABB(el, byId);
        const p = toMap(box.x, box.y);
        const w = Math.max(2, box.width * scale);
        const h = Math.max(2, box.height * scale);

        if (el.type === 'sticky') {
          ctx.fillStyle = STICKY_THEMES[el.theme]?.swatch ?? '#FDE047';
        } else if (el.fillColor !== 'transparent') {
          ctx.fillStyle = el.fillColor;
        } else {
          ctx.fillStyle = el.strokeColor;
        }
        ctx.globalAlpha = el.type === 'highlighter' ? 0.45 : 0.85;
        ctx.fillRect(p.x, p.y, w, h);
      }
      ctx.globalAlpha = 1;

      // Viewport rectangle
      const vpPos = toMap(visible.x, visible.y);
      const vpW = Math.max(8, visible.width * scale);
      const vpH = Math.max(6, visible.height * scale);
      ctx.fillStyle = 'rgba(79, 70, 229, 0.14)';
      ctx.strokeStyle = '#4F46E5';
      ctx.lineWidth = 1.5;
      ctx.fillRect(vpPos.x, vpPos.y, vpW, vpH);
      ctx.strokeRect(vpPos.x, vpPos.y, vpW, vpH);
    });

    return () => cancelAnimationFrame(rafId);
  }, [open, activeBoard, theme, controllerRef]);

  const jumpToPointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const proj = projectionRef.current;
    const canvas = mapCanvasRef.current;
    if (!proj || !canvas) return;
    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const wx = (mx - proj.offsetX) / proj.scale + proj.worldBox.x;
    const wy = (my - proj.offsetY) / proj.scale + proj.worldBox.y;
    boardStore.setCamera({ x: wx, y: wy, zoom: activeBoard.camera.zoom });
  };

  return (
    <div className="pointer-events-auto flex flex-col items-start gap-2">
      {open && (
        <div className="animate-popover hidden overflow-hidden rounded-2xl border border-slate-200/80 bg-white/95 p-1.5 shadow-panel backdrop-blur-xl dark:border-slate-700/70 dark:bg-slate-900/95 dark:shadow-panel-dark sm:block">
          <canvas
            ref={mapCanvasRef}
            style={{ width: MAP_W, height: MAP_H }}
            onPointerDown={(e) => {
              draggingRef.current = true;
              e.currentTarget.setPointerCapture(e.pointerId);
              jumpToPointer(e);
            }}
            onPointerMove={(e) => {
              if (!draggingRef.current) return;
              jumpToPointer(e);
            }}
            onPointerUp={(e) => {
              draggingRef.current = false;
              if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                e.currentTarget.releasePointerCapture(e.pointerId);
              }
            }}
            className="block cursor-pointer rounded-xl border border-slate-200/60 dark:border-slate-700/60"
            aria-label="Board overview map"
          />
        </div>
      )}

      <div className="flex items-center gap-0.5 rounded-2xl border border-slate-200/80 bg-white/90 p-1 shadow-panel backdrop-blur-xl dark:border-slate-700/70 dark:bg-slate-900/90 dark:shadow-panel-dark">
        <button
          type="button"
          onClick={() => boardStore.undo()}
          disabled={!canUndo}
          title={lastUndoLabel ? `Undo ${lastUndoLabel.toLowerCase()} (Ctrl/⌘+Z)` : 'Undo (Ctrl/⌘+Z)'}
          aria-label="Undo"
          className="flex h-8 w-8 items-center justify-center rounded-xl text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 disabled:opacity-30 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
        >
          <Undo2 className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => boardStore.redo()}
          disabled={!canRedo}
          title={lastRedoLabel ? `Redo ${lastRedoLabel.toLowerCase()} (Ctrl/⌘+Y)` : 'Redo (Ctrl/⌘+Y)'}
          aria-label="Redo"
          className="flex h-8 w-8 items-center justify-center rounded-xl text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 disabled:opacity-30 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
        >
          <Redo2 className="h-4 w-4" />
        </button>
        <span className="mx-0.5 hidden h-5 w-px bg-slate-200 dark:bg-slate-700 sm:block" />
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          title={open ? 'Hide overview map' : 'Show overview map'}
          aria-label="Toggle overview map"
          aria-pressed={open}
          className={`hidden h-8 w-8 items-center justify-center rounded-xl transition sm:flex ${
            open
              ? 'bg-indigo-50 text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-300'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
          }`}
        >
          <Map className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
};
