import React from 'react';
import { AlertCircle, Eye, Radio, X } from 'lucide-react';
import { boardStore } from '../store/boardStore';
import { useBoardStore } from '../store/useBoardStore';

export const CollabBanners: React.FC = () => {
  const { followingPeerId, roomParticipants, hostLeftWarning } = useBoardStore();
  const followed = followingPeerId
    ? roomParticipants.find((p) => p.peerId === followingPeerId) ?? null
    : null;

  if (!followed && !hostLeftWarning) return null;

  return (
    <div className="pointer-events-none fixed inset-x-0 top-[68px] z-30 flex flex-col items-center gap-2 px-3">
      {followed && (
        <div className="pointer-events-auto animate-popover flex items-center gap-2 rounded-full border border-indigo-200 bg-white/95 py-1 pl-2 pr-1.5 text-xs font-semibold text-slate-800 shadow-panel backdrop-blur-xl dark:border-indigo-500/40 dark:bg-slate-900/95 dark:text-slate-100">
          <span
            style={{ backgroundColor: followed.color }}
            className="flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold text-white"
          >
            <Eye className="h-3 w-3" />
          </span>
          <span>Following {followed.name}</span>
          <button
            type="button"
            onClick={() => boardStore.followParticipant(null)}
            className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600 transition hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200"
          >
            Stop
          </button>
        </div>
      )}

      {hostLeftWarning && (
        <div className="pointer-events-auto animate-popover flex max-w-xl flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50/95 px-4 py-2.5 text-xs text-amber-900 shadow-panel backdrop-blur-xl dark:border-amber-500/40 dark:bg-amber-950/90 dark:text-amber-100">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <span>
              The room host left. Your copy is safely saved on this device — start a new room to keep collaborating.
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                boardStore.dismissHostLeftWarning();
                boardStore.startLiveRoom();
              }}
              className="flex items-center gap-1 rounded-xl bg-amber-600 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-amber-700"
            >
              <Radio className="h-3 w-3" />
              New room
            </button>
            <button
              type="button"
              onClick={() => boardStore.dismissHostLeftWarning()}
              title="Keep working offline"
              className="flex h-6 w-6 items-center justify-center rounded-lg text-amber-700 hover:bg-amber-100 dark:text-amber-300 dark:hover:bg-amber-900/60"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
