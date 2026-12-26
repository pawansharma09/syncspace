import React from 'react';
import { useBoardStore } from '../store/useBoardStore';

export const ReactionBurst: React.FC = () => {
  const { reactions } = useBoardStore();
  if (reactions.length === 0) return null;

  return (
    <div
      className="pointer-events-none fixed inset-0 z-40 overflow-hidden"
      aria-hidden="true"
    >
      {reactions.map((r) => (
        <div
          key={r.id}
          style={{ left: `${r.xRatio * 100}%`, bottom: '84px' }}
          className="animate-reaction absolute flex flex-col items-center gap-0.5"
        >
          <span className="text-3xl drop-shadow-md">{r.emoji}</span>
          <span
            style={{ backgroundColor: r.color }}
            className="rounded-full px-1.5 py-0.5 text-[10px] font-bold text-white shadow-sm"
          >
            {r.name}
          </span>
        </div>
      ))}
    </div>
  );
};
