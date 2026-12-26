import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  FONT_FAMILY_CSS,
  STICKY_THEMES,
  resolveAdaptiveColor,
} from '../constants/palette';
import {
  CanvasInteractionController,
  getElementScreenOverlayRect,
} from '../engine/interactionController';
import { measureTextBox } from '../engine/textLayout';
import { boardStore } from '../store/boardStore';
import { useBoardStore } from '../store/useBoardStore';
import type { BoardElement } from '../types/board';

interface CanvasViewportProps {
  controllerRef: React.MutableRefObject<CanvasInteractionController | null>;
}

export const CanvasViewport: React.FC<CanvasViewportProps> = ({ controllerRef }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const beforeElementRef = useRef<BoardElement | null>(null);
  const draftTextRef = useRef('');
  const committedRef = useRef(false);

  const snapshot = useBoardStore();
  const [draftText, setDraftText] = useState('');

  const activeEdit = snapshot.activeTextEdit;
  const editingEl = activeEdit
    ? snapshot.activeBoard.elements.find((e) => e.id === activeEdit.elementId) ?? null
    : null;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctrl = new CanvasInteractionController(canvas);
    controllerRef.current = ctrl;
    return () => {
      ctrl.destroy();
      controllerRef.current = null;
    };
  }, [controllerRef]);

  const commitInlineEdit = useCallback((value: string, cancel = false) => {
    if (committedRef.current) return;
    const currentEdit = boardStore.getSnapshot().activeTextEdit;
    if (!currentEdit) return;
    const target = boardStore
      .getSnapshot()
      .activeBoard.elements.find((e) => e.id === currentEdit.elementId);
    if (!target) {
      boardStore.setActiveTextEdit(null);
      return;
    }

    committedRef.current = true;
    const finalText = cancel ? currentEdit.originalText : value;
    const trimmed = finalText.trim();

    if (target.type === 'text' && !trimmed) {
      boardStore.deleteByIds(new Set([target.id]), undefined, 'Remove empty text');
      boardStore.setActiveTextEdit(null);
      return;
    }

    const beforeEl = beforeElementRef.current ?? undefined;
    const didChange = finalText !== currentEdit.originalText;

    // Fix S6: Apply targeted delta onto latest elements so remote tab updates aren't clobbered
    boardStore.updateElementById(
      target.id,
      (el) => {
        if (el.type === 'text') {
          const metrics = measureTextBox(
            finalText || ' ',
            el.fontSize,
            el.fontFamily,
            el.fontWeight,
            el.autoWidth ? undefined : el.width,
          );
          return {
            ...el,
            text: finalText,
            width: el.autoWidth ? Math.max(48, metrics.width) : el.width,
            height: Math.max(el.fontSize * 1.4, metrics.height),
            updatedAt: Date.now(),
          };
        }
        if (el.type === 'sticky') {
          return { ...el, text: finalText, updatedAt: Date.now() };
        }
        if (
          el.type === 'rectangle' ||
          el.type === 'roundedRect' ||
          el.type === 'diamond' ||
          el.type === 'ellipse'
        ) {
          return { ...el, text: finalText, updatedAt: Date.now() };
        }
        return el;
      },
      {
        beforeElement: didChange ? beforeEl : undefined,
        recordHistory: didChange && !currentEdit.isNew,
        label: 'Edit text',
      },
    );

    boardStore.setActiveTextEdit(null);
  }, []);

  useEffect(() => {
    if (!activeEdit || !editingEl) {
      setDraftText('');
      draftTextRef.current = '';
      beforeElementRef.current = null;
      committedRef.current = false;
      boardStore.registerTextEditCommitter(null);
      return;
    }

    const existing =
      editingEl.type === 'text' ||
      editingEl.type === 'sticky' ||
      editingEl.type === 'rectangle' ||
      editingEl.type === 'roundedRect' ||
      editingEl.type === 'diamond' ||
      editingEl.type === 'ellipse'
        ? editingEl.text ?? ''
        : '';

    committedRef.current = false;
    beforeElementRef.current = editingEl;
    draftTextRef.current = existing;
    setDraftText(existing);

    // Fix S1: Allow pointerdown / tool switch to safely flush before unmounting textarea
    boardStore.registerTextEditCommitter(() => {
      commitInlineEdit(draftTextRef.current, false);
    });

    return () => {
      boardStore.registerTextEditCommitter(null);
    };
  }, [activeEdit?.elementId, commitInlineEdit]);

  useLayoutEffect(() => {
    if (activeEdit && textareaRef.current) {
      textareaRef.current.focus();
      const len = textareaRef.current.value.length;
      textareaRef.current.setSelectionRange(len, len);
    }
  }, [activeEdit?.elementId]);

  const handleTextChange = (nextVal: string) => {
    setDraftText(nextVal);
    draftTextRef.current = nextVal;
    if (!editingEl) return;

    if (editingEl.type === 'text') {
      const metrics = measureTextBox(
        nextVal || ' ',
        editingEl.fontSize,
        editingEl.fontFamily,
        editingEl.fontWeight,
        editingEl.autoWidth ? undefined : editingEl.width,
      );
      boardStore.replaceElementsTransient(
        boardStore.getSnapshot().activeBoard.elements.map((el) =>
          el.id === editingEl.id && el.type === 'text'
            ? {
                ...el,
                text: nextVal,
                width: editingEl.autoWidth ? Math.max(60, metrics.width) : el.width,
                height: Math.max(editingEl.fontSize * 1.4, metrics.height),
              }
            : el,
        ),
      );
    } else if (editingEl.type === 'sticky') {
      boardStore.replaceElementsTransient(
        boardStore.getSnapshot().activeBoard.elements.map((el) =>
          el.id === editingEl.id && el.type === 'sticky' ? { ...el, text: nextVal } : el,
        ),
      );
    } else if (
      editingEl.type === 'rectangle' ||
      editingEl.type === 'roundedRect' ||
      editingEl.type === 'diamond' ||
      editingEl.type === 'ellipse'
    ) {
      boardStore.replaceElementsTransient(
        boardStore.getSnapshot().activeBoard.elements.map((el) =>
          el.id === editingEl.id &&
          (el.type === 'rectangle' ||
            el.type === 'roundedRect' ||
            el.type === 'diamond' ||
            el.type === 'ellipse')
            ? { ...el, text: nextVal }
            : el,
        ),
      );
    }
  };

  // Fix C6: Read real canvas wrapper dimensions instead of window size
  const canvasRect = canvasRef.current?.getBoundingClientRect();
  const viewportSize =
    canvasRect && canvasRect.width > 0
      ? { width: canvasRect.width, height: canvasRect.height }
      : controllerRef.current?.getViewportSize() ?? {
          width: window.innerWidth,
          height: window.innerHeight,
        };
  const cam = snapshot.activeBoard.camera;

  let editorStyle: React.CSSProperties | null = null;
  let editorPlaceholder = 'Type a note...';

  if (activeEdit && editingEl) {
    const rect = getElementScreenOverlayRect(editingEl, cam, viewportSize.width, viewportSize.height);
    const zoom = cam.zoom;

    if (editingEl.type === 'text') {
      editorPlaceholder = 'Start typing...';
      editorStyle = {
        left: `${rect.left}px`,
        top: `${rect.top}px`,
        width: `${Math.max(120, rect.width + 24)}px`,
        minHeight: `${Math.max(editingEl.fontSize * 1.5 * zoom, rect.height + 6)}px`,
        transform: `rotate(${rect.rotationDeg}deg)`,
        transformOrigin: 'center center',
        fontFamily: FONT_FAMILY_CSS[editingEl.fontFamily],
        fontSize: `${editingEl.fontSize * zoom}px`,
        fontWeight:
          editingEl.fontWeight === 'bold'
            ? 700
            : editingEl.fontWeight === 'semibold'
              ? 600
              : 500,
        lineHeight: 1.35,
        textAlign: editingEl.textAlign,
        color: resolveAdaptiveColor(editingEl.strokeColor, snapshot.theme, 'text'),
        padding: '0px',
      };
    } else if (editingEl.type === 'sticky') {
      const themeSpec = STICKY_THEMES[editingEl.theme] ?? STICKY_THEMES.buttercup;
      editorPlaceholder = 'Write an idea...';
      editorStyle = {
        left: `${rect.left}px`,
        top: `${rect.top}px`,
        width: `${rect.width}px`,
        height: `${rect.height}px`,
        transform: `rotate(${rect.rotationDeg}deg)`,
        transformOrigin: 'center center',
        fontFamily: FONT_FAMILY_CSS[editingEl.fontFamily],
        fontSize: `${editingEl.fontSize * zoom}px`,
        lineHeight: 1.32,
        textAlign: editingEl.textAlign,
        color: themeSpec.text,
        padding: `${16 * zoom}px`,
      };
    } else if (
      editingEl.type === 'rectangle' ||
      editingEl.type === 'roundedRect' ||
      editingEl.type === 'diamond' ||
      editingEl.type === 'ellipse'
    ) {
      editorPlaceholder = 'Add label...';
      const fontSize = (editingEl.fontSize ?? 16) * zoom;
      const padX = editingEl.type === 'diamond' ? Math.max(12, rect.width * 0.18) : 14 * zoom;
      const padY = Math.max(8, (rect.height - fontSize * 1.5) / 2);
      editorStyle = {
        left: `${rect.left}px`,
        top: `${rect.top}px`,
        width: `${rect.width}px`,
        height: `${rect.height}px`,
        transform: `rotate(${rect.rotationDeg}deg)`,
        transformOrigin: 'center center',
        fontFamily: FONT_FAMILY_CSS[editingEl.fontFamily ?? 'sans'],
        fontSize: `${fontSize}px`,
        fontWeight: 600,
        lineHeight: 1.3,
        textAlign: editingEl.textAlign ?? 'center',
        color:
          editingEl.textColor ??
          resolveAdaptiveColor(editingEl.strokeColor, snapshot.theme, 'text'),
        padding: `${padY}px ${padX}px`,
      };
    }
  }

  return (
    <div className="relative h-full w-full overflow-hidden select-none">
      <canvas
        ref={canvasRef}
        className="block h-full w-full touch-none outline-none"
        aria-label="SyncSpace whiteboard workspace"
      />
      {editorStyle && editingEl && (
        <textarea
          ref={textareaRef}
          value={draftText}
          placeholder={editorPlaceholder}
          onChange={(e) => handleTextChange(e.target.value)}
          onBlur={() => commitInlineEdit(draftTextRef.current, false)}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Escape') {
              e.preventDefault();
              commitInlineEdit(draftTextRef.current, true);
            } else if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
              e.preventDefault();
              commitInlineEdit(draftTextRef.current, false);
            }
          }}
          style={editorStyle}
          className="absolute z-30 resize-none overflow-hidden bg-transparent outline-none ring-0 placeholder:opacity-45"
          spellCheck
        />
      )}
    </div>
  );
};
