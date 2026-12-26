import type {
  BackgroundStyle,
  BoardElement,
  BoardMeta,
  CollaboratorPresence,
  UserProfile,
  Vec2,
} from '../types/board';

type SyncMessage =
  | {
      kind: 'board-update';
      senderId: string;
      boardId: string;
      name: string;
      elements: BoardElement[];
      background: BackgroundStyle;
      updatedAt: number;
      rev: number;
    }
  | {
      kind: 'index-update';
      senderId: string;
      boards: BoardMeta[];
    }
  | {
      kind: 'cursor';
      senderId: string;
      boardId: string;
      name: string;
      color: string;
      cursor: Vec2 | null;
      updatedAt: number;
    }
  | {
      kind: 'leave';
      senderId: string;
    };

export interface LiveSyncCallbacks {
  onRemoteBoardUpdate: (payload: {
    boardId: string;
    name: string;
    elements: BoardElement[];
    background: BackgroundStyle;
    updatedAt: number;
    rev: number;
  }) => void;
  onRemoteIndexUpdate?: (boards: BoardMeta[]) => void;
  onPeersChange: (peers: CollaboratorPresence[]) => void;
}

const CHANNEL_NAME = 'syncspace-live-v1';
const PEER_TTL_MS = 8000;

export class LiveSyncBridge {
  public readonly tabId: string;
  private channel: BroadcastChannel | null = null;
  private peers = new Map<string, CollaboratorPresence>();
  private lastCursorBroadcast = 0;
  private pruneTimer: number | null = null;
  private callbacks: LiveSyncCallbacks;

  constructor(callbacks: LiveSyncCallbacks) {
    this.callbacks = callbacks;
    this.tabId = `tab-${Math.random().toString(36).slice(2, 10)}`;

    if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
      try {
        this.channel = new BroadcastChannel(CHANNEL_NAME);
        this.channel.onmessage = (event: MessageEvent<SyncMessage>) => {
          this.handleMessage(event.data);
        };
        this.pruneTimer = window.setInterval(() => this.pruneStalePeers(), 2500);
        window.addEventListener('beforeunload', this.handleBeforeUnload);
      } catch {
        this.channel = null;
      }
    }
  }

  private handleBeforeUnload = (): void => {
    this.post({ kind: 'leave', senderId: this.tabId });
  };

  private post(msg: SyncMessage): void {
    try {
      this.channel?.postMessage(msg);
    } catch {
      // Ignore closed channel errors
    }
  }

  private handleMessage(msg: SyncMessage): void {
    if (!msg || msg.senderId === this.tabId) return;

    if (msg.kind === 'board-update') {
      this.callbacks.onRemoteBoardUpdate({
        boardId: msg.boardId,
        name: msg.name,
        elements: msg.elements,
        background: msg.background,
        updatedAt: msg.updatedAt,
        rev: typeof msg.rev === 'number' ? msg.rev : 0,
      });
      return;
    }

    if (msg.kind === 'index-update') {
      this.callbacks.onRemoteIndexUpdate?.(msg.boards);
      return;
    }

    if (msg.kind === 'cursor') {
      this.peers.set(msg.senderId, {
        tabId: msg.senderId,
        name: msg.name,
        color: msg.color,
        boardId: msg.boardId,
        cursor: msg.cursor,
        updatedAt: Date.now(),
      });
      this.emitPeers();
      return;
    }

    if (msg.kind === 'leave') {
      if (this.peers.delete(msg.senderId)) {
        this.emitPeers();
      }
    }
  }

  private pruneStalePeers(): void {
    const now = Date.now();
    let changed = false;
    for (const [id, peer] of this.peers) {
      if (now - peer.updatedAt > PEER_TTL_MS) {
        this.peers.delete(id);
        changed = true;
      }
    }
    if (changed) this.emitPeers();
  }

  private emitPeers(): void {
    this.callbacks.onPeersChange(Array.from(this.peers.values()));
  }

  broadcastBoardUpdate(
    boardId: string,
    name: string,
    elements: BoardElement[],
    background: BackgroundStyle,
    updatedAt: number,
    rev: number,
  ): void {
    this.post({
      kind: 'board-update',
      senderId: this.tabId,
      boardId,
      name,
      elements,
      background,
      updatedAt,
      rev,
    });
  }

  broadcastIndexUpdate(boards: BoardMeta[]): void {
    this.post({
      kind: 'index-update',
      senderId: this.tabId,
      boards,
    });
  }

  broadcastCursor(boardId: string, profile: UserProfile, cursor: Vec2 | null): void {
    const now = Date.now();
    if (cursor !== null && now - this.lastCursorBroadcast < 55) return;
    this.lastCursorBroadcast = now;
    this.post({
      kind: 'cursor',
      senderId: this.tabId,
      boardId,
      name: profile.name || 'Guest',
      color: profile.color,
      cursor,
      updatedAt: now,
    });
  }

  destroy(): void {
    this.post({ kind: 'leave', senderId: this.tabId });
    if (this.pruneTimer !== null) {
      window.clearInterval(this.pruneTimer);
      this.pruneTimer = null;
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('beforeunload', this.handleBeforeUnload);
    }
    this.channel?.close();
    this.channel = null;
    this.peers.clear();
  }
}
