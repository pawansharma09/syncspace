import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Link2,
  LogOut,
  Radio,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  ROOM_PASTEL_COLORS,
  buildRoomShareUrl,
} from '../collab/roomProtocol';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { boardStore } from '../store/boardStore';
import { useBoardStore } from '../store/useBoardStore';

interface LiveRoomModalProps {
  open: boolean;
  onClose: () => void;
}

function StatusPill({ status }: { status: string }) {
  if (status === 'connected') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
        <span className="h-2 w-2 rounded-full bg-emerald-500" />
        Connected
      </span>
    );
  }
  if (status === 'reconnecting' || status === 'connecting') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700 dark:bg-amber-500/20 dark:text-amber-300">
        <span className="h-2 w-2 animate-pulse rounded-full bg-amber-500" />
        {status === 'connecting' ? 'Connecting...' : 'Reconnecting...'}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
      <span className="h-2 w-2 rounded-full bg-slate-400" />
      Working offline
    </span>
  );
}

export const LiveRoomModal: React.FC<LiveRoomModalProps> = ({ open, onClose }) => {
  const {
    roomStatus,
    roomCode,
    roomError,
    roomParticipants,
    localPeerId,
    followingPeerId,
    userProfile,
  } = useBoardStore();
  const [joinInput, setJoinInput] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const copiedLinkTimerRef = useRef<number | null>(null);
  const copiedCodeTimerRef = useRef<number | null>(null);

  useFocusTrap(dialogRef, open);

  useEffect(() => {
    return () => {
      if (copiedLinkTimerRef.current !== null) window.clearTimeout(copiedLinkTimerRef.current);
      if (copiedCodeTimerRef.current !== null) window.clearTimeout(copiedCodeTimerRef.current);
    };
  }, []);

  if (!open) return null;

  const isInRoom = roomCode !== null && roomStatus !== 'offline';
  const shareUrl = roomCode ? buildRoomShareUrl(roomCode) : '';

  const handleCopy = async (text: string, kind: 'link' | 'code') => {
    try {
      await navigator.clipboard.writeText(text);
      if (kind === 'link') {
        setCopiedLink(true);
        boardStore.showToast('Room invite link copied');
        if (copiedLinkTimerRef.current !== null) window.clearTimeout(copiedLinkTimerRef.current);
        copiedLinkTimerRef.current = window.setTimeout(() => {
          copiedLinkTimerRef.current = null;
          setCopiedLink(false);
        }, 2000);
      } else {
        setCopiedCode(true);
        boardStore.showToast('Room code copied');
        if (copiedCodeTimerRef.current !== null) window.clearTimeout(copiedCodeTimerRef.current);
        copiedCodeTimerRef.current = window.setTimeout(() => {
          copiedCodeTimerRef.current = null;
          setCopiedCode(false);
        }, 2000);
      }
    } catch {
      boardStore.showToast('Copy was blocked — highlight and copy the code manually');
    }
  };

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const ok = boardStore.joinLiveRoom(joinInput);
    if (ok) {
      setJoinInput('');
    }
  };

  return (
    <div
      className="animate-backdrop fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Live collaboration room"
        className="animate-popover w-full max-w-md overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700/80 dark:bg-slate-900"
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-300">
              <Radio className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Live Room
              </h2>
              <div className="mt-0.5">
                <StatusPill status={roomStatus} />
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-8 w-8 items-center justify-center rounded-xl text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          {/* Your name & color */}
          <div className="rounded-2xl border border-slate-200/80 bg-slate-50/80 p-3 dark:border-slate-800 dark:bg-slate-800/50">
            <p className="mb-2 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              How others see you
            </p>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={userProfile.name}
                onChange={(e) => boardStore.updateUserProfile({ name: e.target.value })}
                onKeyDown={(e) => e.stopPropagation()}
                maxLength={24}
                placeholder="Your name"
                className="h-8 flex-1 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-800 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
              <div className="flex items-center gap-1">
                {ROOM_PASTEL_COLORS.slice(0, 6).map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => boardStore.updateUserProfile({ color: c })}
                    style={{ backgroundColor: c }}
                    aria-label="Pick cursor color"
                    className={`h-5 w-5 rounded-full transition hover:scale-110 ${
                      userProfile.color === c
                        ? 'ring-2 ring-indigo-500 ring-offset-2 dark:ring-offset-slate-900'
                        : ''
                    }`}
                  />
                ))}
              </div>
            </div>
          </div>

          {!isInRoom ? (
            <>
              <button
                type="button"
                onClick={() => boardStore.startLiveRoom()}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 active:scale-[0.99]"
              >
                <Radio className="h-4 w-4" />
                <span>Share Live Room</span>
              </button>

              <div className="flex items-center gap-2">
                <span className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
                <span className="text-[11px] font-medium text-slate-400">or join a friend</span>
                <span className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
              </div>

              <form onSubmit={handleJoinSubmit} className="flex gap-2">
                <input
                  type="text"
                  value={joinInput}
                  onChange={(e) => setJoinInput(e.target.value)}
                  onKeyDown={(e) => e.stopPropagation()}
                  placeholder="Enter room code or paste link"
                  className="h-10 flex-1 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold uppercase tracking-wide text-slate-800 outline-none placeholder:normal-case placeholder:font-normal placeholder:tracking-normal focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
                <button
                  type="submit"
                  disabled={!joinInput.trim()}
                  className="flex h-10 items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:opacity-40 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-100"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  <span>Join Room</span>
                </button>
              </form>
            </>
          ) : (
            <>
              {/* Active Room Code & Share Link */}
              <div className="rounded-2xl border border-indigo-200 bg-indigo-50/70 p-4 text-center dark:border-indigo-500/40 dark:bg-indigo-500/10">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-300">
                  Room code
                </p>
                <div className="mt-1 flex items-center justify-center gap-2">
                  <span className="font-mono text-2xl font-bold tracking-widest text-slate-900 dark:text-white">
                    {roomCode}
                  </span>
                  <button
                    type="button"
                    onClick={() => roomCode && handleCopy(roomCode, 'code')}
                    title="Copy room code"
                    aria-label="Copy room code"
                    className="flex h-8 w-8 items-center justify-center rounded-lg bg-white text-indigo-600 shadow-sm transition hover:bg-indigo-50 dark:bg-slate-800 dark:text-indigo-300"
                  >
                    {copiedCode ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => handleCopy(shareUrl, 'link')}
                  className="mt-3 flex h-9 w-full items-center justify-center gap-1.5 rounded-xl bg-indigo-600 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-700"
                >
                  {copiedLink ? <Check className="h-3.5 w-3.5" /> : <Link2 className="h-3.5 w-3.5" />}
                  <span>{copiedLink ? 'Invite link copied!' : 'Copy invite link'}</span>
                </button>
              </div>

              {/* Active Participants */}
              <div>
                <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <Users className="h-3.5 w-3.5" />
                  <span>
                    In this room ({Math.max(1, roomParticipants.length)})
                  </span>
                </div>
                <div className="max-h-36 space-y-1.5 overflow-y-auto thin-scroll">
                  {roomParticipants.map((p) => {
                    const isSelf = p.peerId === localPeerId;
                    const isFollowing = followingPeerId === p.peerId;
                    return (
                      <div
                        key={p.peerId}
                        className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2 dark:border-slate-800 dark:bg-slate-800/50"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            style={{ backgroundColor: p.color }}
                            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white"
                          >
                            {(p.name || 'G').slice(0, 1).toUpperCase()}
                          </span>
                          <span className="truncate text-xs font-semibold text-slate-800 dark:text-slate-100">
                            {p.name}
                            {isSelf ? ' (you)' : ''}
                          </span>
                          {p.isHost && (
                            <span className="rounded-full bg-indigo-100 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300">
                              Host
                            </span>
                          )}
                        </div>
                        {!isSelf && (
                          <button
                            type="button"
                            onClick={() => {
                              boardStore.followParticipant(isFollowing ? null : p.peerId);
                              onClose();
                            }}
                            className={`rounded-lg px-2 py-1 text-[10px] font-semibold transition ${
                              isFollowing
                                ? 'bg-indigo-600 text-white'
                                : 'bg-white text-slate-600 hover:bg-indigo-50 hover:text-indigo-600 dark:bg-slate-700 dark:text-slate-200'
                            }`}
                          >
                            {isFollowing ? 'Following' : 'Follow'}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  boardStore.leaveLiveRoom();
                  onClose();
                }}
                className="flex h-9 w-full items-center justify-center gap-1.5 rounded-xl border border-rose-200 text-xs font-semibold text-rose-600 transition hover:bg-rose-50 dark:border-rose-500/30 dark:text-rose-400 dark:hover:bg-rose-500/15"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Leave room</span>
              </button>
            </>
          )}

          {roomError && (
            <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:bg-rose-500/15 dark:text-rose-300">
              {roomError}
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
