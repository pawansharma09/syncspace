import React, { useEffect, useState } from 'react';
import {
  ArrowUpRight,
  Circle,
  Diamond,
  Eraser,
  Hand,
  Highlighter,
  Minus,
  MousePointer2,
  PenTool,
  RectangleHorizontal,
  Square,
  StickyNote,
  Type,
} from 'lucide-react';
import { STICKY_THEME_LIST, STICKY_THEMES } from '../constants/palette';
import { boardStore } from '../store/boardStore';
import { useBoardStore } from '../store/useBoardStore';
import type { StickyThemeId, ToolType } from '../types/board';
import { SelectionPill } from './SelectionPill';

interface ToolButtonDef {
  id: ToolType;
  label: string;
  shortcut: string;
  icon: React.ReactNode;
}

const TOOL_GROUPS: ToolButtonDef[][] = [
  [
    {
      id: 'select',
      label: 'Select',
      shortcut: 'V',
      icon: <MousePointer2 className="h-[18px] w-[18px]" />,
    },
    {
      id: 'hand',
      label: 'Hand',
      shortcut: 'H',
      icon: <Hand className="h-[18px] w-[18px]" />,
    },
  ],
  [
    {
      id: 'pen',
      label: 'Pen',
      shortcut: 'P',
      icon: <PenTool className="h-[18px] w-[18px]" />,
    },
    {
      id: 'highlighter',
      label: 'Highlighter',
      shortcut: 'M',
      icon: <Highlighter className="h-[18px] w-[18px]" />,
    },
  ],
  [
    {
      id: 'rectangle',
      label: 'Rectangle',
      shortcut: 'R',
      icon: <Square className="h-[17px] w-[17px]" />,
    },
    {
      id: 'roundedRect',
      label: 'Rounded Box',
      shortcut: 'Shift+R',
      icon: <RectangleHorizontal className="h-[18px] w-[18px]" />,
    },
    {
      id: 'diamond',
      label: 'Diamond',
      shortcut: 'D',
      icon: <Diamond className="h-[17px] w-[17px]" />,
    },
    {
      id: 'ellipse',
      label: 'Ellipse',
      shortcut: 'O',
      icon: <Circle className="h-[17px] w-[17px]" />,
    },
  ],
  [
    {
      id: 'arrow',
      label: 'Arrow',
      shortcut: 'A',
      icon: <ArrowUpRight className="h-[18px] w-[18px]" />,
    },
    {
      id: 'line',
      label: 'Line',
      shortcut: 'L',
      icon: <Minus className="h-[18px] w-[18px] -rotate-45" />,
    },
  ],
  [
    {
      id: 'text',
      label: 'Text',
      shortcut: 'T',
      icon: <Type className="h-[18px] w-[18px]" />,
    },
    {
      id: 'sticky',
      label: 'Sticky Note',
      shortcut: 'N',
      icon: <StickyNote className="h-[18px] w-[18px]" />,
    },
    {
      id: 'eraser',
      label: 'Eraser',
      shortcut: 'E',
      icon: <Eraser className="h-[18px] w-[18px]" />,
    },
  ],
];

export const ToolDock: React.FC = () => {
  const { tool, toolStyles } = useBoardStore();
  const [showStickyPicker, setShowStickyPicker] = useState(false);

  useEffect(() => {
    if (tool !== 'sticky') setShowStickyPicker(false);
  }, [tool]);

  const handleSelectStickyTheme = (themeId: StickyThemeId) => {
    boardStore.updateToolStyles({ stickyTheme: themeId });
    boardStore.setTool('sticky');
    setShowStickyPicker(false);
  };

  return (
    <div className="pointer-events-auto relative flex flex-col items-center">
      {!showStickyPicker && <SelectionPill />}
      {showStickyPicker && (
        <div className="animate-popover mb-2 flex items-center gap-1.5 rounded-2xl border border-slate-200/80 bg-white/95 px-2.5 py-2 shadow-panel backdrop-blur-xl dark:border-slate-700/70 dark:bg-slate-900/95 dark:shadow-panel-dark">
          {STICKY_THEME_LIST.map((theme) => {
            const active = toolStyles.stickyTheme === theme.id;
            return (
              <button
                key={theme.id}
                type="button"
                title={theme.label}
                aria-label={`${theme.label} sticky note`}
                onClick={() => handleSelectStickyTheme(theme.id)}
                style={{ backgroundColor: theme.fill, borderColor: theme.border }}
                className={`h-7 w-7 rounded-lg border-2 transition hover:scale-110 ${
                  active ? 'ring-2 ring-indigo-500 ring-offset-2 dark:ring-offset-slate-900' : ''
                }`}
              />
            );
          })}
        </div>
      )}

      <nav
        aria-label="Drawing tools"
        className="no-scrollbar flex max-w-[calc(100vw-24px)] items-center gap-0.5 overflow-x-auto rounded-2xl border border-slate-200/80 bg-white/90 p-1.5 shadow-panel backdrop-blur-xl dark:border-slate-700/70 dark:bg-slate-900/90 dark:shadow-panel-dark"
      >
        {TOOL_GROUPS.map((group, groupIdx) => (
          <React.Fragment key={groupIdx}>
            {groupIdx > 0 && (
              <span className="mx-1 h-6 w-px shrink-0 bg-slate-200/90 dark:bg-slate-700/80" />
            )}
            {group.map((item) => {
              const isActive = tool === item.id;
              const isSticky = item.id === 'sticky';
              const stickySpec = STICKY_THEMES[toolStyles.stickyTheme];
              return (
                <button
                  key={item.id}
                  type="button"
                  title={`${item.label} (${item.shortcut})`}
                  aria-label={`${item.label} (${item.shortcut})`}
                  aria-pressed={isActive}
                  onClick={() => {
                    if (isSticky && tool === 'sticky') {
                      setShowStickyPicker((v) => !v);
                    } else {
                      boardStore.setTool(item.id);
                      setShowStickyPicker(isSticky);
                    }
                  }}
                  className={`group relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-all duration-150 active:scale-95 sm:h-9 sm:w-9 ${
                    isActive
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
                  }`}
                >
                  {item.icon}
                  {isSticky && (
                    <span
                      style={{ backgroundColor: stickySpec.swatch }}
                      className="absolute bottom-1 right-1 h-2 w-2 rounded-full border border-white shadow-sm"
                    />
                  )}
                </button>
              );
            })}
          </React.Fragment>
        ))}
      </nav>
    </div>
  );
};
