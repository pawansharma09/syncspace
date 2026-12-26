import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Moon,
  Play,
  Radio,
  Share2,
  SlidersHorizontal,
  SmilePlus,
  Sun,
} from 'lucide-react';
import { REACTION_EMOJIS } from '../collab/roomProtocol';
import { boardStore } from '../store/boardStore';
import { useBoardStore } from '../store/useBoardStore';

interface TopRightBarProps {
  inspectorOpen: boolean;
  onToggleInspector: () => void;
  onOpenShare: () => void;
  onOpenLiveRoom: () => void;
  onOpenPresent: () => void;
}

export const TopRightBar: React.FC<TopRightBarProps> = ({
  inspectorOpen,
  onToggleInspector,
  onOpenShare,
  onOpenLiveRoom,
  onOpenPresent,
}) => {
  const {
    theme,
    peers,
    activeBoard,
    userProfile,
    roomStatus,
    roomCode,
    roomParticipants,
    localPeerId,
    followingPeerId,
  } = useBoardStore();
  const [showReactions, setShowReactions] = useState(false);
  const reactionsRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!showReactions) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setShowReactions(false);
      }
    };
    const onPointerDown = (e: PointerEvent) => {
      if (reactionsRef.current && !reactionsRef.current.contains(e.target as Node)) {
        setShowReactions(false);
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onPointerDown);
    };
  }, [showReactions]);

  const themeMeta =
    theme === 'light'
      ? { icon: <Sun className="h-4 w-4" />, label: 'Light look — switch to Warm Paper' }
      : theme === 'paper'
        ? { icon: <BookOpen className="h-4 w-4" />, label: 'Warm Paper look — switch to Dark' }
        : { icon: <Moon className="h-4 w-4" />, label: 'Dark look — switch to Light' };

  const remoteRoomPeers = roomParticipants.filter((p) => p.peerId !== localPeerId);
  const localWindowPeers =
    roomStatus !== 'connected' ? peers.filter((p) => p.boardId === activeBoard.id) : [];

  const statusDot =
    roomStatus === 'connected'
      ? 'bg-emerald-500'
      : roomStatus === 'reconnecting' || roomStatus === 'connecting'
        ? 'bg-amber-500 animate-pulse'
        : 'bg-slate-400';

  const statusLabel =
    roomStatus === 'connected'
      ? 'Connected'
      : roomStatus === 'reconnecting'
        ? 'Reconnecting...'
        : roomStatus === 'connecting'
          ? 'Connecting...'
          : 'Working offline';

  return (
    <div className="pointer-events-auto relative flex items-center gap-1 rounded-2xl border border-slate-200/80 bg-white/90 px-2 py-1.5 shadow-panel backdrop-blur-xl dark:border-slate-700/70 dark:bg-slate-900/90 dark:shadow-panel-dark">
      {/* Presence bar — click any avatar to jump to and follow their view */}
      <div className="flex items-center -space-x-1.5 pr-1">
        <button
          type="button"
          onClick={onOpenLiveRoom}
          title={`${userProfile.name} (you)`}
          aria-label={`Open live room (${userProfile.name})`}
          style={{ backgroundColor: userProfile.color }}
          className="flex h-7 w-7 items-center justify-center rounded-full border-2 border-white text-[11px] font-bold text-white shadow-sm transition hover:scale-105 dark:border-slate-900"
        >
          {(userProfile.name || 'Y').slice(0, 1).toUpperCase()}
        </button>

        {remoteRoomPeers.slice(0, 4).map((p) => {
          const isFollowing = followingPeerId === p.peerId;
          return (
            <button
              key={p.peerId}
              type="button"
              onClick={() => boardStore.followParticipant(isFollowing ? null : p.peerId)}
              title={isFollowing ? `Stop following ${p.name}` : `Click to follow ${p.name}`}
              aria-label={isFollowing ? `Stop following ${p.name}` : `Follow ${p.name}`}
              aria-pressed={isFollowing}
              style={{ backgroundColor: p.color }}
              className={`flex h-7 w-7 items-center justify-center rounded-full border-2 border-white text-[11px] font-bold text-white shadow-sm transition hover:z-10 hover:scale-110 dark:border-slate-900 ${
                isFollowing ? 'z-10 ring-2 ring-indigo-500 ring-offset-1' : ''
              }`}
            >
              {(p.name || 'G').slice(0, 1).toUpperCase()}
            </button>
          );
        })}

        {localWindowPeers.slice(0, 3).map((peer) => (
          <div
            key={peer.tabId}
            title={`${peer.name} (open window)`}
            style={{ backgroundColor: peer.color }}
            className="flex h-7 w-7 items-center justify-center rounded-full border-2 border-white text-[11px] font-bold text-white shadow-sm dark:border-slate-900"
          >
            {(peer.name || 'G').slice(0, 1).toUpperCase()}
          </div>
        ))}
        {remoteRoomPeers.length > 4 && (
          <div className="flex h-7 w-7 items-center justify-center rounded-full border-2 border-white bg-slate-200 text-[10px] font-bold text-slate-700 dark:border-slate-900 dark:bg-slate-700 dark:text-slate-100">
            +{remoteRoomPeers.length - 4}
          </div>
        )}
      </div>

      {/* Reactions burst trigger */}
      <div ref={reactionsRef} className="relative">
        <button
          type="button"
          onClick={() => setShowReactions((v) => !v)}
          title="Send a reaction"
          aria-label="Send a reaction"
          aria-haspopup="menu"
          aria-expanded={showReactions}
          className="flex h-8 w-8 items-center justify-center rounded-xl text-slate-600 transition-all duration-150 hover:bg-slate-100 hover:text-slate-900 active:scale-95 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
        >
          <SmilePlus className="h-4 w-4" />
        </button>
        {showReactions && (
          <div
            role="menu"
            aria-label="Reactions"
            className="animate-popover absolute right-0 top-10 z-40 flex items-center gap-1 rounded-2xl border border-slate-200/80 bg-white/95 p-1.5 shadow-panel backdrop-blur-xl dark:border-slate-700 dark:bg-slate-900/95"
          >
            {REACTION_EMOJIS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                role="menuitem"
                onClick={() => {
                  boardStore.sendReaction(emoji);
                  setShowReactions(false);
                }}
                className="flex h-8 w-8 items-center justify-center rounded-xl text-lg transition hover:scale-125 hover:bg-slate-100 active:scale-95 dark:hover:bg-slate-800"
                aria-label={`React with ${emoji}`}
              >
                {emoji}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Live Room button + clear status label */}
      <button
        type="button"
        onClick={onOpenLiveRoom}
        title={statusLabel}
        aria-label={`Live room — ${statusLabel}`}
        className={`flex h-8 items-center gap-1.5 rounded-xl border px-2.5 text-xs font-semibold transition-all duration-150 active:scale-[0.98] ${
          roomStatus === 'connected'
            ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300'
            : roomStatus === 'reconnecting' || roomStatus === 'connecting'
              ? 'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300'
              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
        }`}
      >
        <span className={`h-2 w-2 rounded-full ${statusDot}`} />
        <Radio className="hidden h-3.5 w-3.5 sm:block" />
        <span className="hidden md:inline">
          {roomStatus === 'connected' && roomCode ? roomCode : statusLabel === 'Working offline' ? 'Live Room' : statusLabel}
        </span>
      </button>

      <button
        type="button"
        onClick={onOpenPresent}
        title="Present pages"
        aria-label="Present pages"
        className="flex h-8 w-8 items-center justify-center rounded-xl text-slate-600 transition-all duration-150 hover:bg-slate-100 hover:text-slate-900 active:scale-95 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
      >
        <Play className="h-3.5 w-3.5" />
      </button>

      <button
        type="button"
        onClick={onToggleInspector}
        title="Style & Arrange panel"
        aria-label="Toggle style panel"
        aria-pressed={inspectorOpen}
        className={`flex h-8 w-8 items-center justify-center rounded-xl transition-all duration-150 active:scale-95 ${
          inspectorOpen
            ? 'bg-indigo-50 text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-300'
            : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
        }`}
      >
        <SlidersHorizontal className="h-4 w-4" />
      </button>

      <button
        type="button"
        onClick={() => boardStore.toggleTheme()}
        title={themeMeta.label}
        aria-label={themeMeta.label}
        className="flex h-8 w-8 items-center justify-center rounded-xl text-slate-600 transition-all duration-150 hover:bg-slate-100 hover:text-slate-900 active:scale-95 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
      >
        {themeMeta.icon}
      </button>

      <button
        type="button"
        onClick={onOpenShare}
        aria-label="Export and share"
        className="flex h-8 items-center gap-1.5 rounded-xl bg-indigo-600 px-3 text-xs font-semibold text-white shadow-sm transition-all duration-150 hover:bg-indigo-700 active:scale-[0.98]"
      >
        <Share2 className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">Export</span>
      </button>
    </div>
  );
};
