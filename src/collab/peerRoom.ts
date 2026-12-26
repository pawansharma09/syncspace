import Peer, { type DataConnection } from 'peerjs';
import type { BackgroundStyle, BoardDocument, CameraState, UserProfile, Vec2 } from '../types/board';
import {
  generateRoomCode,
  normalizeRoomCode,
  pickUniqueColor,
  roomCodeToPeerId,
  type ElementDeltaPayload,
  type LiveReaction,
  type ReactionEmoji,
  type RoomMessage,
  type RoomParticipant,
  type RoomRole,
  type RoomStatus,
} from './roomProtocol';

export interface PeerRoomCallbacks {
  getBoardSnapshot: () => { board: BoardDocument; rev: number };
  getLocalProfile: () => UserProfile;
  onStateChange: (state: {
    status: RoomStatus;
    role: RoomRole;
    roomCode: string | null;
    localPeerId: string | null;
    participants: RoomParticipant[];
    hostLeftWarning: boolean;
    errorMessage: string | null;
  }) => void;
  onWelcomeSnapshot: (payload: {
    roomCode: string;
    boardName: string;
    background: BackgroundStyle;
    elements: BoardDocument['elements'];
    rev: number;
  }) => void;
  onRemoteDelta: (senderId: string, delta: ElementDeltaPayload) => void;
  onRemoteBoardMeta: (payload: {
    name: string;
    background: BackgroundStyle;
    updatedAt: number;
  }) => void;
  onReaction: (reaction: LiveReaction) => void;
  onNotify: (message: string) => void;
}

const MAX_RECONNECT_ATTEMPTS = 4;

export class PeerRoomManager {
  private peer: Peer | null = null;
  private role: RoomRole = 'none';
  private status: RoomStatus = 'offline';
  private roomCode: string | null = null;
  private localPeerId: string | null = null;
  private hostLeftWarning = false;
  private errorMessage: string | null = null;

  private guestConns = new Map<string, DataConnection>();
  private hostConn: DataConnection | null = null;
  private participants = new Map<string, RoomParticipant>();

  private reconnectAttempts = 0;
  private reconnectTimer: number | null = null;
  private intentionalClose = false;

  private lastCursorSent = 0;
  private lastCameraSent = 0;
  private lastDeltaSent = 0;
  private pendingTransientDelta: ElementDeltaPayload | null = null;
  private transientFlushTimer: number | null = null;

  private callbacks: PeerRoomCallbacks;

  constructor(callbacks: PeerRoomCallbacks) {
    this.callbacks = callbacks;
    if (typeof window !== 'undefined') {
      window.addEventListener('beforeunload', this.handleWindowUnload);
    }
  }

  private handleWindowUnload = (): void => {
    if (this.role === 'host') {
      this.relayToGuests({ type: 'host-leaving', reason: 'closed' });
    }
  };

  private emitState(): void {
    this.callbacks.onStateChange({
      status: this.status,
      role: this.role,
      roomCode: this.roomCode,
      localPeerId: this.localPeerId,
      participants: Array.from(this.participants.values()),
      hostLeftWarning: this.hostLeftWarning,
      errorMessage: this.errorMessage,
    });
  }

  private clearTimers(): void {
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.transientFlushTimer !== null) {
      window.clearTimeout(this.transientFlushTimer);
      this.transientFlushTimer = null;
    }
  }

  private setUrlRoomParam(code: string | null): void {
    if (typeof window === 'undefined') return;
    try {
      const url = new URL(window.location.href);
      if (code) url.searchParams.set('room', code);
      else url.searchParams.delete('room');
      window.history.replaceState(null, '', url.toString());
    } catch {
      // Ignore history API restrictions
    }
  }

  private teardownPeer(): void {
    this.clearTimers();
    this.guestConns.forEach((conn) => {
      try {
        conn.removeAllListeners?.();
        conn.close();
      } catch {
        // Ignore close errors
      }
    });
    this.guestConns.clear();
    if (this.hostConn) {
      try {
        this.hostConn.removeAllListeners?.();
        this.hostConn.close();
      } catch {
        // Ignore close errors
      }
      this.hostConn = null;
    }
    if (this.peer) {
      try {
        this.peer.removeAllListeners?.();
        this.peer.destroy();
      } catch {
        // Ignore destroy errors
      }
      this.peer = null;
    }
    this.participants.clear();
    this.localPeerId = null;
  }

  startHosting(existingCode?: string, retryCount = 0): void {
    this.intentionalClose = false;
    this.teardownPeer();
    this.role = 'host';
    this.status = 'connecting';
    this.hostLeftWarning = false;
    this.errorMessage = null;
    const code = existingCode ? normalizeRoomCode(existingCode) ?? generateRoomCode() : generateRoomCode();
    this.roomCode = code;
    this.emitState();

    const hostPeerId = roomCodeToPeerId(code);
    const peer = new Peer(hostPeerId, { debug: 0 });
    this.peer = peer;

    peer.on('open', (id) => {
      this.localPeerId = id;
      this.status = 'connected';
      this.reconnectAttempts = 0;
      const profile = this.callbacks.getLocalProfile();
      const { board } = this.callbacks.getBoardSnapshot();
      this.participants.set(id, {
        peerId: id,
        name: profile.name || 'Host',
        color: profile.color,
        isHost: true,
        cursor: null,
        camera: board.camera,
        updatedAt: Date.now(),
      });
      this.setUrlRoomParam(code);
      this.emitState();
      this.callbacks.onNotify(`Live room ready: ${code}`);
    });

    peer.on('connection', (conn) => {
      this.setupHostGuestConnection(conn);
    });

    peer.on('disconnected', () => {
      if (this.intentionalClose) return;
      this.schedulePeerReconnect();
    });

    peer.on('error', (err) => {
      if (this.intentionalClose) return;
      const type = (err as { type?: string }).type;
      if (type === 'unavailable-id' && retryCount < 3) {
        this.startHosting(undefined, retryCount + 1);
        return;
      }
      if (type === 'network' || type === 'server-error' || type === 'socket-error') {
        this.schedulePeerReconnect();
        return;
      }
      this.status = 'offline';
      this.errorMessage = "We couldn't open a live room right now. Your board stays saved offline.";
      this.emitState();
    });
  }

  private setupHostGuestConnection(conn: DataConnection): void {
    const guestId = conn.peer;
    this.guestConns.set(guestId, conn);

    conn.on('data', (raw) => {
      const msg = raw as RoomMessage;
      if (!msg || typeof msg !== 'object') return;
      this.handleHostMessage(guestId, conn, msg);
    });

    conn.on('close', () => {
      this.guestConns.delete(guestId);
      const leaving = this.participants.get(guestId);
      if (this.participants.delete(guestId)) {
        this.broadcastRoster();
        this.emitState();
        if (leaving) {
          this.callbacks.onNotify(`${leaving.name} left the room`);
        }
      }
    });

    conn.on('error', () => {
      try {
        conn.removeAllListeners?.();
        conn.close();
      } catch {
        // Ignore close errors
      }
      this.guestConns.delete(guestId);
      if (this.participants.delete(guestId)) {
        this.broadcastRoster();
        this.emitState();
      }
    });
  }

  private handleHostMessage(guestId: string, conn: DataConnection, msg: RoomMessage): void {
    if (msg.type === 'hello') {
      const used = Array.from(this.participants.values()).map((p) => p.color);
      const assignedColor = pickUniqueColor(used, msg.preferredColor);
      const participant: RoomParticipant = {
        peerId: guestId,
        name: (msg.name || 'Guest').trim().slice(0, 24) || 'Guest',
        color: assignedColor,
        isHost: false,
        cursor: null,
        camera: msg.camera ?? null,
        updatedAt: Date.now(),
      };
      this.participants.set(guestId, participant);

      const { board, rev } = this.callbacks.getBoardSnapshot();
      const welcome: RoomMessage = {
        type: 'welcome',
        roomCode: this.roomCode ?? '',
        boardName: board.name,
        background: board.background,
        elements: board.elements,
        rev,
        assignedColor,
        roster: Array.from(this.participants.values()),
      };
      try {
        conn.send(welcome);
      } catch {
        // Ignore send errors
      }
      this.broadcastRoster();
      this.emitState();
      this.callbacks.onNotify(`${participant.name} joined the room`);
      return;
    }

    if (msg.type === 'delta') {
      this.callbacks.onRemoteDelta(guestId, msg.payload);
      this.relayToGuests(msg, guestId);
      return;
    }

    if (msg.type === 'board-meta') {
      this.callbacks.onRemoteBoardMeta({
        name: msg.name,
        background: msg.background,
        updatedAt: msg.updatedAt,
      });
      this.relayToGuests(msg, guestId);
      return;
    }

    if (msg.type === 'cursor') {
      const p = this.participants.get(guestId);
      if (p) {
        p.cursor = msg.cursor;
        p.updatedAt = Date.now();
        this.emitState();
      }
      this.relayToGuests(msg, guestId);
      return;
    }

    if (msg.type === 'camera') {
      const p = this.participants.get(guestId);
      if (p) {
        p.camera = msg.camera;
        p.updatedAt = Date.now();
        this.emitState();
      }
      this.relayToGuests(msg, guestId);
      return;
    }

    if (msg.type === 'reaction') {
      this.callbacks.onReaction(msg.reaction);
      this.relayToGuests(msg, guestId);
    }
  }

  private relayToGuests(msg: RoomMessage, excludePeerId?: string): void {
    this.guestConns.forEach((conn, id) => {
      if (id === excludePeerId || !conn.open) return;
      try {
        conn.send(msg);
      } catch {
        // Ignore closed channel
      }
    });
  }

  private broadcastRoster(): void {
    this.relayToGuests({
      type: 'roster',
      roster: Array.from(this.participants.values()),
    });
  }

  joinRoom(rawCodeOrUrl: string): boolean {
    const code = normalizeRoomCode(rawCodeOrUrl);
    if (!code) {
      this.errorMessage = 'Please check that room code and try again.';
      this.emitState();
      return false;
    }

    this.intentionalClose = false;
    this.teardownPeer();
    this.role = 'guest';
    this.status = 'connecting';
    this.roomCode = code;
    this.hostLeftWarning = false;
    this.errorMessage = null;
    this.reconnectAttempts = 0;
    this.emitState();

    this.connectAsGuest(code);
    return true;
  }

  private connectAsGuest(code: string): void {
    const peer = new Peer({ debug: 0 });
    this.peer = peer;

    peer.on('open', (id) => {
      this.localPeerId = id;
      const targetHostId = roomCodeToPeerId(code);
      const conn = peer.connect(targetHostId, { reliable: true, serialization: 'json' });
      this.hostConn = conn;

      conn.on('open', () => {
        this.reconnectAttempts = 0;
        this.status = 'connected';
        this.hostLeftWarning = false;
        this.errorMessage = null;
        this.setUrlRoomParam(code);
        const profile = this.callbacks.getLocalProfile();
        const { board } = this.callbacks.getBoardSnapshot();
        const hello: RoomMessage = {
          type: 'hello',
          name: profile.name || 'Guest',
          preferredColor: profile.color,
          camera: board.camera,
        };
        try {
          conn.send(hello);
        } catch {
          // Ignore send errors
        }
        this.emitState();
      });

      conn.on('data', (raw) => {
        const msg = raw as RoomMessage;
        if (!msg || typeof msg !== 'object') return;
        this.handleGuestMessage(msg);
      });

      conn.on('close', () => {
        if (this.intentionalClose) return;
        if (this.hostLeftWarning) {
          this.status = 'offline';
          this.emitState();
          return;
        }
        this.scheduleGuestReconnect();
      });

      conn.on('error', () => {
        if (this.intentionalClose) return;
        this.scheduleGuestReconnect();
      });
    });

    peer.on('disconnected', () => {
      if (this.intentionalClose) return;
      this.schedulePeerReconnect();
    });

    peer.on('error', (err) => {
      if (this.intentionalClose) return;
      const type = (err as { type?: string }).type;
      if (type === 'peer-unavailable') {
        this.teardownPeer();
        this.role = 'none';
        this.status = 'offline';
        this.errorMessage = `We couldn't find live room ${code}. Ask your friend to share a fresh link.`;
        this.hostLeftWarning = false;
        this.emitState();
        return;
      }
      this.scheduleGuestReconnect();
    });
  }

  private handleGuestMessage(msg: RoomMessage): void {
    if (msg.type === 'welcome') {
      this.participants.clear();
      for (const p of msg.roster) {
        this.participants.set(p.peerId, p);
      }
      this.callbacks.onWelcomeSnapshot({
        roomCode: msg.roomCode || this.roomCode || '',
        boardName: msg.boardName,
        background: msg.background,
        elements: msg.elements,
        rev: msg.rev,
      });
      this.emitState();
      this.callbacks.onNotify(`Connected to room ${this.roomCode}`);
      return;
    }

    if (msg.type === 'roster') {
      this.participants.clear();
      for (const p of msg.roster) {
        this.participants.set(p.peerId, p);
      }
      this.emitState();
      return;
    }

    if (msg.type === 'delta') {
      this.callbacks.onRemoteDelta(msg.senderId, msg.payload);
      return;
    }

    if (msg.type === 'board-meta') {
      this.callbacks.onRemoteBoardMeta({
        name: msg.name,
        background: msg.background,
        updatedAt: msg.updatedAt,
      });
      return;
    }

    if (msg.type === 'cursor') {
      const p = this.participants.get(msg.senderId);
      if (p) {
        p.cursor = msg.cursor;
        p.updatedAt = Date.now();
        this.emitState();
      }
      return;
    }

    if (msg.type === 'camera') {
      const p = this.participants.get(msg.senderId);
      if (p) {
        p.camera = msg.camera;
        p.updatedAt = Date.now();
        this.emitState();
      }
      return;
    }

    if (msg.type === 'reaction') {
      this.callbacks.onReaction(msg.reaction);
      return;
    }

    if (msg.type === 'host-leaving') {
      this.hostLeftWarning = true;
      this.status = 'offline';
      this.emitState();
      this.callbacks.onNotify('The room host left — your copy is safely saved');
    }
  }

  private schedulePeerReconnect(): void {
    if (this.intentionalClose || this.reconnectTimer !== null) return;
    if (this.reconnectAttempts >= MAX_RECONNECT_ATTEMPTS) {
      this.status = 'offline';
      this.hostLeftWarning = this.role === 'guest';
      this.emitState();
      return;
    }
    this.reconnectAttempts += 1;
    this.status = 'reconnecting';
    this.emitState();
    const delay = Math.min(8000, 1200 * 2 ** (this.reconnectAttempts - 1));
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      if (this.intentionalClose) return;
      try {
        this.peer?.reconnect();
      } catch {
        this.schedulePeerReconnect();
      }
    }, delay);
  }

  private scheduleGuestReconnect(): void {
    if (this.intentionalClose || this.reconnectTimer !== null || !this.roomCode) return;
    if (this.reconnectAttempts >= MAX_RECONNECT_ATTEMPTS) {
      this.status = 'offline';
      this.hostLeftWarning = true;
      this.errorMessage = null;
      this.emitState();
      return;
    }
    this.reconnectAttempts += 1;
    this.status = 'reconnecting';
    this.emitState();
    const delay = Math.min(8000, 1200 * 2 ** (this.reconnectAttempts - 1));
    const code = this.roomCode;
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      if (this.intentionalClose) return;
      this.teardownPeer();
      this.role = 'guest';
      this.roomCode = code;
      this.connectAsGuest(code);
    }, delay);
  }

  private sendOutbound(msg: RoomMessage): void {
    if (this.status !== 'connected') return;
    if (this.role === 'host') {
      this.relayToGuests(msg);
      return;
    }
    if (this.role === 'guest' && this.hostConn?.open) {
      try {
        this.hostConn.send(msg);
      } catch {
        // Ignore transient write errors
      }
    }
  }

  broadcastDelta(delta: ElementDeltaPayload): void {
    if (this.status !== 'connected' || !this.localPeerId) return;

    if (delta.transient) {
      const now = Date.now();
      if (now - this.lastDeltaSent < 40) {
        this.pendingTransientDelta = delta;
        if (this.transientFlushTimer === null) {
          this.transientFlushTimer = window.setTimeout(() => {
            this.transientFlushTimer = null;
            if (this.pendingTransientDelta && this.localPeerId) {
              const queued = this.pendingTransientDelta;
              this.pendingTransientDelta = null;
              this.lastDeltaSent = Date.now();
              this.sendOutbound({
                type: 'delta',
                senderId: this.localPeerId,
                payload: queued,
              });
            }
          }, 42);
        }
        return;
      }
      this.lastDeltaSent = now;
    } else if (this.transientFlushTimer !== null) {
      window.clearTimeout(this.transientFlushTimer);
      this.transientFlushTimer = null;
      this.pendingTransientDelta = null;
    }

    this.sendOutbound({
      type: 'delta',
      senderId: this.localPeerId,
      payload: delta,
    });
  }

  broadcastBoardMeta(name: string, background: BackgroundStyle, updatedAt: number): void {
    if (this.status !== 'connected' || !this.localPeerId) return;
    this.sendOutbound({
      type: 'board-meta',
      senderId: this.localPeerId,
      name,
      background,
      updatedAt,
    });
  }

  broadcastCursor(cursor: Vec2 | null): void {
    if (this.status !== 'connected' || !this.localPeerId) return;
    const now = Date.now();
    if (cursor !== null && now - this.lastCursorSent < 45) return;
    this.lastCursorSent = now;
    this.sendOutbound({
      type: 'cursor',
      senderId: this.localPeerId,
      cursor,
    });
  }

  broadcastCamera(camera: CameraState): void {
    if (this.status !== 'connected' || !this.localPeerId) return;
    const now = Date.now();
    if (now - this.lastCameraSent < 100) return;
    this.lastCameraSent = now;
    this.sendOutbound({
      type: 'camera',
      senderId: this.localPeerId,
      camera,
    });
  }

  sendReaction(emoji: ReactionEmoji): LiveReaction {
    const profile = this.callbacks.getLocalProfile();
    const self = this.localPeerId ? this.participants.get(this.localPeerId) : null;
    const reaction: LiveReaction = {
      id: `rx-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      emoji,
      peerId: this.localPeerId ?? 'local',
      name: profile.name || 'You',
      color: self?.color ?? profile.color,
      xRatio: 0.25 + Math.random() * 0.5,
      createdAt: Date.now(),
    };
    this.callbacks.onReaction(reaction);
    this.sendOutbound({ type: 'reaction', reaction });
    return reaction;
  }

  dismissHostLeftWarning(): void {
    this.hostLeftWarning = false;
    this.emitState();
  }

  leaveRoom(): void {
    this.intentionalClose = true;
    if (this.role === 'host') {
      this.relayToGuests({ type: 'host-leaving', reason: 'closed' });
    }
    this.teardownPeer();
    this.role = 'none';
    this.status = 'offline';
    this.roomCode = null;
    this.hostLeftWarning = false;
    this.errorMessage = null;
    this.setUrlRoomParam(null);
    this.emitState();
  }

  get isActive(): boolean {
    return this.role !== 'none' && this.status === 'connected';
  }

  destroy(): void {
    if (typeof window !== 'undefined') {
      window.removeEventListener('beforeunload', this.handleWindowUnload);
    }
    this.leaveRoom();
  }
}
