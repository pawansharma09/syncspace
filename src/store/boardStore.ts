import type {
  ActiveTextEdit,
  AlignMode,
  BackgroundStyle,
  BoardDocument,
  BoardElement,
  BoardMeta,
  CameraState,
  CollaboratorPresence,
  DistributeMode,
  ThemeMode,
  ToolStyleDefaults,
  ToolType,
  UserProfile,
  Vec2,
} from '../types/board';
import { createEmptyBoard, createWelcomeBoard } from '../constants/welcomeBoard';
import {
  bootstrapWorkspace,
  hydrateFromOfflineDatabase,
  loadAllCachedBoards,
  loadBoard,
  loadThemeMode,
  loadUserProfile,
  loadWorkspacePreferences,
  removeBoard,
  saveActiveBoardId,
  saveBoard,
  saveThemeMode,
  saveUserProfile,
  saveWorkspacePreferences,
} from '../storage/boardStorage';
import { PeerRoomManager } from '../collab/peerRoom';
import {
  applyElementDelta,
  computeElementDelta,
  readRoomCodeFromUrl,
  type LiveReaction,
  type ReactionEmoji,
  type RoomParticipant,
  type RoomRole,
  type RoomStatus,
} from '../collab/roomProtocol';
import { LiveSyncBridge } from '../storage/liveSync';
import { parseSharedBoardFromHash, type WorkspaceBackupPayload } from '../storage/shareCodec';
import { sanitizeCamera } from '../engine/camera';
import { getSnapRect } from '../engine/snapGuides';
import {
  getUnionRect,
  isConnector,
  makeElementMap,
  syncConnectorBox,
} from '../engine/geometry';
import { recomputeBoundConnectors } from '../engine/snapping';
import { DEFAULT_MAX_HISTORY, HistoryManager } from './history';

export const DEFAULT_TOOL_STYLES: ToolStyleDefaults = {
  penColor: '#1E2430',
  penWidth: 4,
  penOpacity: 1,
  highlighterColor: '#FDE047',
  highlighterWidth: 22,
  highlighterOpacity: 0.45,
  shapeStrokeColor: '#4F46E5',
  shapeFillColor: '#EEF2FF',
  shapeStrokeWidth: 2.5,
  shapeStrokeStyle: 'solid',
  shapeOpacity: 1,
  connectorColor: '#475569',
  connectorWidth: 2.5,
  connectorStyle: 'solid',
  connectorRouting: 'straight',
  arrowStartTip: 'none',
  arrowEndTip: 'arrow',
  textColor: '#1E2430',
  textSize: 22,
  textFamily: 'sans',
  textAlign: 'left',
  textWeight: 'normal',
  stickyTheme: 'buttercup',
  stickyFontSize: 19,
  stickyFontFamily: 'hand',
  stickyTextAlign: 'left',
};

export interface ToastNotice {
  id: number;
  message: string;
}

export interface BoardStoreSnapshot {
  boards: BoardMeta[];
  activeBoard: BoardDocument;
  tool: ToolType;
  theme: ThemeMode;
  selectedIds: string[];
  canUndo: boolean;
  canRedo: boolean;
  undoCount: number;
  redoCount: number;
  lastUndoLabel: string | null;
  lastRedoLabel: string | null;
  toolStyles: ToolStyleDefaults;
  activeTextEdit: ActiveTextEdit | null;
  toast: ToastNotice | null;
  peers: CollaboratorPresence[];
  userProfile: UserProfile;
  shouldAutoFitOnMount: boolean;
  inspectorOpen: boolean;
  layersOpen: boolean;
  roomStatus: RoomStatus;
  roomRole: RoomRole;
  roomCode: string | null;
  localPeerId: string | null;
  roomParticipants: RoomParticipant[];
  followingPeerId: string | null;
  hostLeftWarning: boolean;
  roomError: string | null;
  reactions: LiveReaction[];
  version: number;
}

type Listener = () => void;

function applyThemeClass(theme: ThemeMode): void {
  if (typeof document === 'undefined') return;
  document.documentElement.classList.toggle('dark', theme === 'dark');
  document.documentElement.classList.toggle('paper', theme === 'paper');
}

export function generateId(prefix = 'el'): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function expandIdsWithGroups(
  elements: readonly BoardElement[],
  ids: readonly string[],
): string[] {
  const idSet = new Set(ids);
  const groupIds = new Set<string>();
  for (let i = 0; i < elements.length; i++) {
    const el = elements[i];
    if (idSet.has(el.id) && el.groupId) {
      groupIds.add(el.groupId);
    }
  }
  if (groupIds.size === 0) return Array.from(idSet);
  for (let i = 0; i < elements.length; i++) {
    const el = elements[i];
    if (el.groupId && groupIds.has(el.groupId) && !el.hidden) {
      idSet.add(el.id);
    }
  }
  return Array.from(idSet);
}

export class BoardStore {
  private state: BoardStoreSnapshot;
  private listeners = new Set<Listener>();
  private sceneListeners = new Set<() => void>();
  private historyMap = new Map<string, HistoryManager>();
  private clipboard: BoardElement[] = [];
  private pasteCount = 0;
  private saveTimer: number | null = null;
  private toastTimer: number | null = null;
  private autoJoinTimer: number | null = null;
  private reactionTimers = new Set<number>();
  private toastSeq = 0;
  private syncRev = 0;
  private lastRemoteRev = 0;
  private pendingTextCommit: (() => void) | null = null;
  private localTabPeers: CollaboratorPresence[] = [];
  private room: PeerRoomManager;
  private sync: LiveSyncBridge;

  constructor() {
    const shared = parseSharedBoardFromHash();
    const initial = bootstrapWorkspace();
    const savedPrefs = loadWorkspacePreferences();
    let activeBoard = initial.activeBoard;
    let boards = initial.boards;
    let shouldAutoFit = initial.isFirstRun;

    if (shared) {
      saveBoard(shared);
      saveActiveBoardId(shared.id);
      activeBoard = shared;
      boards = [
        {
          id: shared.id,
          name: shared.name,
          createdAt: shared.createdAt,
          updatedAt: shared.updatedAt,
          elementCount: shared.elements.length,
        },
        ...boards.filter((b) => b.id !== shared.id),
      ];
      shouldAutoFit = true;
      try {
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
      } catch {
        // Ignore history restrictions
      }
    }

    const theme = savedPrefs.theme ?? loadThemeMode();
    applyThemeClass(theme);

    const defaultInspector =
      typeof savedPrefs.inspectorOpen === 'boolean'
        ? savedPrefs.inspectorOpen
        : typeof window !== 'undefined'
          ? window.innerWidth >= 1180
          : false;

    const defaultLayers =
      typeof savedPrefs.layersOpen === 'boolean' ? savedPrefs.layersOpen : false;

    const toolStyles: ToolStyleDefaults = {
      ...DEFAULT_TOOL_STYLES,
      ...(savedPrefs.toolStyles ?? {}),
    };

    this.state = {
      boards,
      activeBoard,
      tool: 'select',
      theme,
      selectedIds: [],
      canUndo: false,
      canRedo: false,
      undoCount: 0,
      redoCount: 0,
      lastUndoLabel: null,
      lastRedoLabel: null,
      toolStyles,
      activeTextEdit: null,
      toast: initial.recovered ? { id: ++this.toastSeq, message: 'Recovered your saved workspace' } : null,
      peers: [],
      userProfile: savedPrefs.userProfile ?? loadUserProfile(),
      shouldAutoFitOnMount: shouldAutoFit,
      inspectorOpen: defaultInspector,
      layersOpen: defaultLayers,
      roomStatus: 'offline',
      roomRole: 'none',
      roomCode: null,
      localPeerId: null,
      roomParticipants: [],
      followingPeerId: null,
      hostLeftWarning: false,
      roomError: null,
      reactions: [],
      version: 1,
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('beforeunload', this.flushPendingSave);
      window.addEventListener('pagehide', this.flushPendingSave);
      document.addEventListener('visibilitychange', this.handleVisibilityChange);

      // Asynchronously reconcile with IndexedDB for large offline boards
      void hydrateFromOfflineDatabase().then((hydrated) => {
        if (!hydrated) return;
        const activeFromDb = hydrated.updatedBoards.find(
          (b) => b.id === this.state.activeBoard.id,
        );
        const shouldSwapActive =
          activeFromDb && activeFromDb.updatedAt > this.state.activeBoard.updatedAt;
        this.state = {
          ...this.state,
          boards: hydrated.boards,
          activeBoard: shouldSwapActive ? activeFromDb : this.state.activeBoard,
          version: this.state.version + 1,
        };
        this.emit();
        if (shouldSwapActive) this.emitScene();
      });
    }

    this.sync = new LiveSyncBridge({
      onRemoteBoardUpdate: (payload) => {
        if (payload.boardId !== this.state.activeBoard.id) return;
        const currUpdated = this.state.activeBoard.updatedAt;
        if (
          payload.updatedAt < currUpdated ||
          (payload.updatedAt === currUpdated && payload.rev <= this.lastRemoteRev)
        ) {
          return;
        }
        this.lastRemoteRev = payload.rev;
        const nextBoard: BoardDocument = {
          ...this.state.activeBoard,
          name: payload.name,
          elements: payload.elements,
          background: payload.background,
          updatedAt: payload.updatedAt,
        };
        const validIds = new Set(payload.elements.filter((e) => !e.hidden).map((e) => e.id));
        const selectedIds = this.state.selectedIds.filter((id) => validIds.has(id));
        this.state = {
          ...this.state,
          activeBoard: nextBoard,
          selectedIds,
          boards: this.upsertMeta(nextBoard),
          version: this.state.version + 1,
        };
        this.emit();
        this.emitScene();
      },
      onRemoteIndexUpdate: (remoteBoards) => {
        if (!Array.isArray(remoteBoards) || remoteBoards.length === 0) return;
        this.state = {
          ...this.state,
          boards: remoteBoards,
          version: this.state.version + 1,
        };
        this.emit();
      },
      onPeersChange: (peers) => {
        this.localTabPeers = peers;
        this.rebuildMergedPeers();
        this.emit();
        this.emitScene();
      },
    });

    this.room = new PeerRoomManager({
      getBoardSnapshot: () => ({
        board: this.state.activeBoard,
        rev: this.syncRev,
      }),
      getLocalProfile: () => this.state.userProfile,
      onStateChange: (roomState) => {
        const stillPresent =
          roomState.participants.some((p) => p.peerId === this.state.followingPeerId);
        const nextFollowing = stillPresent ? this.state.followingPeerId : null;
        this.state = {
          ...this.state,
          roomStatus: roomState.status,
          roomRole: roomState.role,
          roomCode: roomState.roomCode,
          localPeerId: roomState.localPeerId,
          roomParticipants: roomState.participants,
          followingPeerId: nextFollowing,
          hostLeftWarning: roomState.hostLeftWarning,
          roomError: roomState.errorMessage,
        };
        this.rebuildMergedPeers();

        // Sync followed collaborator's camera smoothly when following
        if (nextFollowing) {
          const target = roomState.participants.find((p) => p.peerId === nextFollowing);
          if (target?.camera) {
            const curr = this.state.activeBoard.camera;
            if (
              Math.abs(curr.x - target.camera.x) > 0.5 ||
              Math.abs(curr.y - target.camera.y) > 0.5 ||
              Math.abs(curr.zoom - target.camera.zoom) > 0.005
            ) {
              this.state = {
                ...this.state,
                activeBoard: {
                  ...this.state.activeBoard,
                  camera: sanitizeCamera(target.camera),
                },
              };
            }
          }
        }
        this.emit();
        this.emitScene();
      },
      onWelcomeSnapshot: (payload) => {
        const now = Date.now();
        const boardId = `room-${payload.roomCode.replace(/[^A-Z0-9]/gi, '').toLowerCase()}`;
        const joinedBoard: BoardDocument = {
          id: boardId,
          name: payload.boardName || `Live Room ${payload.roomCode}`,
          createdAt: now,
          updatedAt: now,
          background: payload.background,
          elements: payload.elements,
          camera: { x: 0, y: 0, zoom: 1 },
        };
        this.openPreparedBoard(joinedBoard, true);
      },
      onRemoteDelta: (_senderId, delta) => {
        const nextElements = applyElementDelta(this.state.activeBoard.elements, delta);
        if (delta.transient) {
          this.replaceElementsTransient(nextElements, false);
          return;
        }
        this.commitElements(nextElements, {
          recordHistory: false,
          broadcast: false,
        });
      },
      onRemoteBoardMeta: (payload) => {
        const nextBoard: BoardDocument = {
          ...this.state.activeBoard,
          name: payload.name || this.state.activeBoard.name,
          background: payload.background,
          updatedAt: Math.max(this.state.activeBoard.updatedAt, payload.updatedAt),
        };
        this.state = {
          ...this.state,
          activeBoard: nextBoard,
          boards: this.upsertMeta(nextBoard),
          version: this.state.version + 1,
        };
        this.schedulePersist(false, false);
        this.emit();
        this.emitScene();
      },
      onReaction: (reaction) => {
        this.state = {
          ...this.state,
          reactions: [...this.state.reactions.slice(-14), reaction],
        };
        this.emit();
        const tid = window.setTimeout(() => {
          this.reactionTimers.delete(tid);
          this.state = {
            ...this.state,
            reactions: this.state.reactions.filter((r) => r.id !== reaction.id),
          };
          this.emit();
        }, 2500);
        this.reactionTimers.add(tid);
      },
      onNotify: (message) => {
        this.showToast(message);
      },
    });

    // Auto-join when opening a shared live room URL (?room=CODE)
    if (typeof window !== 'undefined') {
      const urlRoom = readRoomCodeFromUrl();
      if (urlRoom) {
        this.autoJoinTimer = window.setTimeout(() => {
          this.autoJoinTimer = null;
          this.joinLiveRoom(urlRoom);
        }, 80);
      }
    }
  }

  private rebuildMergedPeers(): void {
    const merged: CollaboratorPresence[] = [];
    const activeId = this.state.activeBoard.id;

    for (const p of this.state.roomParticipants) {
      if (p.peerId === this.state.localPeerId) continue;
      merged.push({
        tabId: p.peerId,
        name: p.name,
        color: p.color,
        boardId: activeId,
        cursor: p.cursor,
        updatedAt: p.updatedAt,
      });
    }

    // Include local same-device browser tabs when not duplicating the same room
    if (this.state.roomStatus !== 'connected') {
      for (const tab of this.localTabPeers) {
        merged.push(tab);
      }
    }

    this.state = { ...this.state, peers: merged };
  }

  startLiveRoom(): void {
    this.room.startHosting();
  }

  joinLiveRoom(codeOrUrl: string): boolean {
    return this.room.joinRoom(codeOrUrl);
  }

  leaveLiveRoom(): void {
    this.state = { ...this.state, followingPeerId: null };
    this.room.leaveRoom();
  }

  dismissHostLeftWarning(): void {
    this.room.dismissHostLeftWarning();
  }

  followParticipant(peerId: string | null): void {
    if (!peerId || peerId === this.state.localPeerId) {
      this.state = { ...this.state, followingPeerId: null };
      this.emit();
      return;
    }
    const target = this.state.roomParticipants.find((p) => p.peerId === peerId);
    if (!target) return;
    this.state = {
      ...this.state,
      followingPeerId: peerId,
      activeBoard: target.camera
        ? { ...this.state.activeBoard, camera: sanitizeCamera(target.camera) }
        : this.state.activeBoard,
    };
    this.showToast(`Following ${target.name}`);
    this.emit();
    this.emitScene();
  }

  sendReaction(emoji: ReactionEmoji): void {
    this.room.sendReaction(emoji);
  }

  private get history(): HistoryManager {
    const id = this.state.activeBoard.id;
    let mgr = this.historyMap.get(id);
    if (!mgr) {
      mgr = new HistoryManager(DEFAULT_MAX_HISTORY);
      this.historyMap.set(id, mgr);
    }
    return mgr;
  }

  private persistPreferences(): void {
    saveWorkspacePreferences({
      theme: this.state.theme,
      activeBoardId: this.state.activeBoard.id,
      toolStyles: this.state.toolStyles,
      inspectorOpen: this.state.inspectorOpen,
      layersOpen: this.state.layersOpen,
      userProfile: this.state.userProfile,
    });
  }

  private handleVisibilityChange = (): void => {
    if (document.visibilityState === 'hidden') {
      this.flushPendingSave();
    }
  };

  flushPendingSave = (): void => {
    if (this.saveTimer !== null) {
      window.clearTimeout(this.saveTimer);
      this.saveTimer = null;
      saveBoard(this.state.activeBoard);
      this.persistPreferences();
    }
  };

  registerTextEditCommitter(fn: (() => void) | null): void {
    this.pendingTextCommit = fn;
  }

  flushPendingTextEdit(): void {
    const fn = this.pendingTextCommit;
    if (fn) {
      this.pendingTextCommit = null;
      fn();
    } else if (this.state.activeTextEdit) {
      this.setActiveTextEdit(null);
    }
  }

  subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  subscribeScene = (listener: () => void): (() => void) => {
    this.sceneListeners.add(listener);
    return () => this.sceneListeners.delete(listener);
  };

  getSnapshot = (): BoardStoreSnapshot => this.state;

  private emit(): void {
    for (const l of this.listeners) l();
  }

  private emitScene(): void {
    for (const l of this.sceneListeners) l();
  }

  private historyMeta() {
    const h = this.history;
    return {
      canUndo: h.canUndo,
      canRedo: h.canRedo,
      undoCount: h.undoCount,
      redoCount: h.redoCount,
      lastUndoLabel: h.lastUndoLabel,
      lastRedoLabel: h.lastRedoLabel,
    };
  }

  private upsertMeta(board: BoardDocument): BoardMeta[] {
    const meta: BoardMeta = {
      id: board.id,
      name: board.name,
      createdAt: board.createdAt,
      updatedAt: board.updatedAt,
      elementCount: board.elements.length,
    };
    const idx = this.state.boards.findIndex((b) => b.id === board.id);
    if (idx >= 0) {
      return this.state.boards.map((b, i) => (i === idx ? meta : b));
    }
    return [meta, ...this.state.boards];
  }

  private schedulePersist(broadcast = false, broadcastIndex = false): void {
    if (this.saveTimer !== null) {
      window.clearTimeout(this.saveTimer);
    }
    const board = this.state.activeBoard;
    if (broadcast) {
      this.syncRev += 1;
      this.sync.broadcastBoardUpdate(
        board.id,
        board.name,
        board.elements,
        board.background,
        board.updatedAt,
        this.syncRev,
      );
    }
    if (broadcastIndex) {
      this.sync.broadcastIndexUpdate(this.state.boards);
    }
    this.saveTimer = window.setTimeout(() => {
      saveBoard(this.state.activeBoard);
      this.persistPreferences();
      this.saveTimer = null;
    }, 180);
  }

  consumeAutoFitFlag(): void {
    if (!this.state.shouldAutoFitOnMount) return;
    this.state = { ...this.state, shouldAutoFitOnMount: false };
    this.emit();
  }

  showToast(message: string): void {
    const id = ++this.toastSeq;
    this.state = { ...this.state, toast: { id, message } };
    this.emit();
    if (this.toastTimer !== null) {
      window.clearTimeout(this.toastTimer);
    }
    this.toastTimer = window.setTimeout(() => {
      if (this.state.toast?.id === id) {
        this.state = { ...this.state, toast: null };
        this.emit();
      }
      this.toastTimer = null;
    }, 2400);
  }

  setInspectorOpen(open: boolean): void {
    if (this.state.inspectorOpen === open) return;
    this.state = { ...this.state, inspectorOpen: open };
    this.persistPreferences();
    this.emit();
  }

  setLayersOpen(open: boolean): void {
    if (this.state.layersOpen === open) return;
    this.state = { ...this.state, layersOpen: open };
    this.persistPreferences();
    this.emit();
  }

  setTool(tool: ToolType): void {
    if (this.state.tool === tool) return;
    if (this.state.activeTextEdit) {
      this.flushPendingTextEdit();
    }
    this.state = {
      ...this.state,
      tool,
      activeTextEdit: null,
      version: this.state.version + 1,
    };
    this.emit();
    this.emitScene();
  }

  setTheme(theme: ThemeMode): void {
    if (this.state.theme === theme) return;
    saveThemeMode(theme);
    applyThemeClass(theme);
    this.state = { ...this.state, theme, version: this.state.version + 1 };
    this.persistPreferences();
    this.emit();
    this.emitScene();
  }

  toggleTheme(): void {
    const order: ThemeMode[] = ['light', 'paper', 'dark'];
    const labels: Record<ThemeMode, string> = {
      light: 'Light look',
      paper: 'Warm Paper look',
      dark: 'Dark look',
    };
    const next = order[(order.indexOf(this.state.theme) + 1) % order.length];
    this.setTheme(next);
    this.showToast(labels[next]);
  }

  setBackground(background: BackgroundStyle): void {
    const updatedAt = Date.now();
    const nextBoard: BoardDocument = {
      ...this.state.activeBoard,
      background,
      updatedAt,
    };
    this.state = {
      ...this.state,
      activeBoard: nextBoard,
      version: this.state.version + 1,
    };
    this.room.broadcastBoardMeta(nextBoard.name, nextBoard.background, updatedAt);
    this.schedulePersist(true);
    this.emit();
    this.emitScene();
  }

  cycleBackground(): void {
    const order: BackgroundStyle[] = ['dots', 'grid', 'blank'];
    const labels: Record<BackgroundStyle, string> = {
      dots: 'Dot background',
      grid: 'Grid background',
      blank: 'Blank background',
    };
    const next = order[(order.indexOf(this.state.activeBoard.background) + 1) % order.length];
    this.setBackground(next);
    this.showToast(labels[next]);
  }

  setCamera(camera: CameraState, options?: { fromFollow?: boolean }): void {
    const nextCam = sanitizeCamera(camera);
    const clearFollow = !options?.fromFollow && this.state.followingPeerId !== null;
    this.state = {
      ...this.state,
      followingPeerId: clearFollow ? null : this.state.followingPeerId,
      activeBoard: {
        ...this.state.activeBoard,
        camera: nextCam,
      },
    };
    if (!options?.fromFollow) {
      this.room.broadcastCamera(nextCam);
    }
    this.schedulePersist(false);
    this.emit();
    this.emitScene();
  }

  setSelectedIds(ids: string[], expandGroups = false): void {
    const nextIds = expandGroups
      ? expandIdsWithGroups(this.state.activeBoard.elements, ids)
      : ids;
    const current = this.state.selectedIds;
    if (current.length === nextIds.length && current.every((v, i) => v === nextIds[i])) return;
    this.state = {
      ...this.state,
      selectedIds: nextIds,
      version: this.state.version + 1,
    };
    this.emit();
    this.emitScene();
  }

  selectAll(): void {
    this.setSelectedIds(
      this.state.activeBoard.elements.filter((e) => !e.hidden).map((e) => e.id),
    );
    if (this.state.activeBoard.elements.length > 0) {
      this.setTool('select');
    }
  }

  clearSelection(): void {
    if (this.state.selectedIds.length === 0) return;
    this.setSelectedIds([]);
  }

  updateToolStyles(patch: Partial<ToolStyleDefaults>): void {
    this.state = {
      ...this.state,
      toolStyles: { ...this.state.toolStyles, ...patch },
      version: this.state.version + 1,
    };
    this.persistPreferences();
    this.emit();
  }

  setActiveTextEdit(edit: ActiveTextEdit | null): void {
    this.state = {
      ...this.state,
      activeTextEdit: edit,
      version: this.state.version + 1,
    };
    this.emit();
    this.emitScene();
  }

  broadcastCursor(cursor: Vec2 | null): void {
    this.sync.broadcastCursor(this.state.activeBoard.id, this.state.userProfile, cursor);
    this.room.broadcastCursor(cursor);
  }

  updateUserProfile(patch: Partial<UserProfile>): void {
    const next: UserProfile = {
      name: (patch.name ?? this.state.userProfile.name).trim().slice(0, 24) || 'You',
      color: patch.color ?? this.state.userProfile.color,
    };
    saveUserProfile(next);
    this.state = { ...this.state, userProfile: next };
    this.persistPreferences();
    this.emit();
  }

  commitElements(
    nextElements: BoardElement[],
    options?: {
      previousSnapshot?: BoardElement[];
      coalesceKey?: string;
      label?: string;
      recordHistory?: boolean;
      selectedIds?: string[];
      broadcast?: boolean;
    },
  ): void {
    const prevElements = this.state.activeBoard.elements;
    const shouldRecord = options?.recordHistory !== false;
    if (shouldRecord) {
      this.history.record(
        options?.previousSnapshot ?? prevElements,
        nextElements,
        options?.label ?? 'Edit',
        options?.coalesceKey,
      );
    }

    const updatedAt = Date.now();
    const nextBoard: BoardDocument = {
      ...this.state.activeBoard,
      elements: nextElements,
      updatedAt,
    };

    const validIds = new Set(nextElements.filter((e) => !e.hidden).map((e) => e.id));
    const selectedIds = (options?.selectedIds ?? this.state.selectedIds).filter((id) =>
      validIds.has(id),
    );

    this.state = {
      ...this.state,
      activeBoard: nextBoard,
      boards: this.upsertMeta(nextBoard),
      selectedIds,
      ...this.historyMeta(),
      version: this.state.version + 1,
    };

    if (options?.broadcast !== false) {
      const diffBase = options?.previousSnapshot ?? prevElements;
      const delta = computeElementDelta(diffBase, nextElements, this.syncRev + 1, false);
      if (delta) this.room.broadcastDelta(delta);
    }

    this.schedulePersist(options?.broadcast !== false);
    this.emit();
    this.emitScene();
  }

  replaceElementsTransient(nextElements: BoardElement[], broadcast = true): void {
    const prevElements = this.state.activeBoard.elements;
    this.state = {
      ...this.state,
      activeBoard: {
        ...this.state.activeBoard,
        elements: nextElements,
        updatedAt: Date.now(),
      },
    };
    if (broadcast) {
      const delta = computeElementDelta(prevElements, nextElements, this.syncRev + 1, true);
      if (delta) this.room.broadcastDelta(delta);
    }
    this.emitScene();
  }

  addElement(el: BoardElement, selectAfter = false): void {
    const next = [...this.state.activeBoard.elements, el];
    this.commitElements(next, {
      label: `Add ${el.type === 'roundedRect' ? 'box' : el.type}`,
      selectedIds: selectAfter ? [el.id] : this.state.selectedIds,
    });
  }

  updateSelectedElements(
    updater: (el: BoardElement) => BoardElement,
    options?: string | { coalesceKey?: string; label?: string; allowLocked?: boolean },
  ): void {
    const opts = typeof options === 'string' ? { coalesceKey: options } : options;
    const selected = new Set(this.state.selectedIds);
    if (selected.size === 0) return;
    const prev = this.state.activeBoard.elements;
    const touchedIds = new Set<string>();
    let changed = false;

    const mapped = prev.map((el) => {
      if (!selected.has(el.id)) return el;
      if (el.locked && !opts?.allowLocked) return el;
      const updated = updater(el);
      if (updated !== el) {
        changed = true;
        touchedIds.add(el.id);
      }
      return updated;
    });
    if (!changed) return;
    const withBindings = recomputeBoundConnectors(mapped, touchedIds, touchedIds);
    this.commitElements(withBindings, {
      previousSnapshot: prev,
      coalesceKey: opts?.coalesceKey,
      label: opts?.label ?? 'Style',
    });
  }

  updateElementById(
    id: string,
    updater: (el: BoardElement) => BoardElement,
    options?: {
      recordHistory?: boolean;
      coalesceKey?: string;
      label?: string;
      beforeElement?: BoardElement;
      allowLocked?: boolean;
    },
  ): void {
    const curr = this.state.activeBoard.elements;
    const target = curr.find((e) => e.id === id);
    if (!target || (target.locked && !options?.allowLocked)) return;

    const updated = updater(target);
    if (updated === target && !options?.beforeElement) return;

    const prevForHistory = options?.beforeElement
      ? curr.map((el) => (el.id === id ? options.beforeElement! : el))
      : curr;

    const mapped = curr.map((el) => (el.id === id ? updated : el));
    const withBindings = recomputeBoundConnectors(mapped, new Set([id]));
    this.commitElements(withBindings, {
      previousSnapshot: prevForHistory,
      recordHistory: options?.recordHistory,
      coalesceKey: options?.coalesceKey,
      label: options?.label ?? 'Edit item',
    });
  }

  toggleLockSelected(): void {
    const selected = new Set(this.state.selectedIds);
    if (selected.size === 0) return;
    const selectedEls = this.state.activeBoard.elements.filter((e) => selected.has(e.id));
    const nextLocked = !selectedEls.every((e) => e.locked);
    this.updateSelectedElements(
      (el) => ({ ...el, locked: nextLocked, updatedAt: Date.now() }),
      { allowLocked: true, label: nextLocked ? 'Lock items' : 'Unlock items' },
    );
    this.showToast(nextLocked ? 'Locked selection' : 'Unlocked selection');
  }

  toggleLockById(id: string): void {
    const el = this.state.activeBoard.elements.find((e) => e.id === id);
    if (!el) return;
    const nextLocked = !el.locked;
    this.updateElementById(
      id,
      (item) => ({ ...item, locked: nextLocked, updatedAt: Date.now() }),
      { allowLocked: true, label: nextLocked ? 'Lock item' : 'Unlock item' },
    );
  }

  toggleVisibilityById(id: string): void {
    const el = this.state.activeBoard.elements.find((e) => e.id === id);
    if (!el) return;
    const nextHidden = !el.hidden;
    const prev = this.state.activeBoard.elements;
    const next = prev.map((item) =>
      item.id === id ? { ...item, hidden: nextHidden, updatedAt: Date.now() } : item,
    );
    this.commitElements(next, {
      previousSnapshot: prev,
      label: nextHidden ? 'Hide layer' : 'Show layer',
      selectedIds: nextHidden
        ? this.state.selectedIds.filter((s) => s !== id)
        : this.state.selectedIds,
    });
  }

  renameLayerById(id: string, layerName: string): void {
    const trimmed = layerName.trim().slice(0, 48);
    this.updateElementById(
      id,
      (el) => ({ ...el, layerName: trimmed || undefined, updatedAt: Date.now() }),
      { allowLocked: true, label: 'Rename layer' },
    );
  }

  moveLayerToIndex(draggedId: string, targetIndex: number): void {
    const prev = this.state.activeBoard.elements;
    const fromIdx = prev.findIndex((e) => e.id === draggedId);
    if (fromIdx < 0) return;
    const clampedTo = Math.max(0, Math.min(prev.length - 1, targetIndex));
    if (fromIdx === clampedTo) return;
    const next = [...prev];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(clampedTo, 0, moved);
    this.commitElements(next, { previousSnapshot: prev, label: 'Reorder layers' });
  }

  groupSelected(): void {
    const unlockedIds = this.state.activeBoard.elements
      .filter((e) => this.state.selectedIds.includes(e.id) && !e.locked)
      .map((e) => e.id);
    if (unlockedIds.length < 2) return;
    const idSet = new Set(unlockedIds);
    const groupId = generateId('grp');
    const prev = this.state.activeBoard.elements;
    const next = prev.map((el) =>
      idSet.has(el.id) ? { ...el, groupId, updatedAt: Date.now() } : el,
    );
    this.commitElements(next, {
      previousSnapshot: prev,
      label: 'Group items',
      selectedIds: unlockedIds,
    });
    this.showToast(`Grouped ${unlockedIds.length} items`);
  }

  ungroupSelected(): void {
    const selected = new Set(this.state.selectedIds);
    const hasGroup = this.state.activeBoard.elements.some(
      (e) => selected.has(e.id) && Boolean(e.groupId),
    );
    if (!hasGroup) return;
    const prev = this.state.activeBoard.elements;
    const next = prev.map((el) =>
      selected.has(el.id) && el.groupId ? { ...el, groupId: undefined, updatedAt: Date.now() } : el,
    );
    this.commitElements(next, { previousSnapshot: prev, label: 'Ungroup items' });
    this.showToast('Ungrouped selection');
  }

  deleteSelected(): void {
    const selected = new Set(this.state.selectedIds);
    if (selected.size === 0) return;
    const deletable = new Set(
      this.state.activeBoard.elements
        .filter((el) => selected.has(el.id) && !el.locked)
        .map((el) => el.id),
    );
    if (deletable.size === 0) {
      this.showToast('Unlock selected items before deleting');
      return;
    }
    const remaining = this.state.activeBoard.elements
      .filter((el) => !deletable.has(el.id))
      .map((el) => {
        if (!isConnector(el)) return el;
        const startBinding =
          el.startBinding && deletable.has(el.startBinding.elementId) ? undefined : el.startBinding;
        const endBinding =
          el.endBinding && deletable.has(el.endBinding.elementId) ? undefined : el.endBinding;
        if (startBinding !== el.startBinding || endBinding !== el.endBinding) {
          return { ...el, startBinding, endBinding };
        }
        return el;
      });
    this.commitElements(remaining, {
      selectedIds: this.state.selectedIds.filter((id) => !deletable.has(id)),
      label: deletable.size === 1 ? 'Delete item' : `Delete ${deletable.size} items`,
    });
    this.showToast(deletable.size === 1 ? 'Deleted 1 item' : `Deleted ${deletable.size} items`);
  }

  deleteByIds(ids: Set<string>, previousSnapshot?: BoardElement[], label = 'Erase'): void {
    if (ids.size === 0) return;
    const base = previousSnapshot ?? this.state.activeBoard.elements;
    const deletable = new Set(
      base.filter((el) => ids.has(el.id) && !el.locked).map((el) => el.id),
    );
    if (deletable.size === 0) return;
    const remaining = base
      .filter((el) => !deletable.has(el.id))
      .map((el) => {
        if (!isConnector(el)) return el;
        const startBinding =
          el.startBinding && deletable.has(el.startBinding.elementId) ? undefined : el.startBinding;
        const endBinding =
          el.endBinding && deletable.has(el.endBinding.elementId) ? undefined : el.endBinding;
        if (startBinding !== el.startBinding || endBinding !== el.endBinding) {
          return { ...el, startBinding, endBinding };
        }
        return el;
      });
    this.commitElements(remaining, { previousSnapshot: base, label });
  }

  nudgeSelected(dx: number, dy: number): void {
    const selected = new Set(
      this.state.activeBoard.elements
        .filter((e) => this.state.selectedIds.includes(e.id) && !e.locked)
        .map((e) => e.id),
    );
    if (selected.size === 0) return;
    const prev = this.state.activeBoard.elements;
    const moved = prev.map((el) => {
      if (!selected.has(el.id)) return el;
      if (isConnector(el)) {
        return syncConnectorBox({
          ...el,
          start: { x: el.start.x + dx, y: el.start.y + dy },
          end: { x: el.end.x + dx, y: el.end.y + dy },
          startBinding: el.startBinding && selected.has(el.startBinding.elementId) ? el.startBinding : undefined,
          endBinding: el.endBinding && selected.has(el.endBinding.elementId) ? el.endBinding : undefined,
          updatedAt: Date.now(),
        });
      }
      return { ...el, x: el.x + dx, y: el.y + dy, updatedAt: Date.now() };
    });
    const withBindings = recomputeBoundConnectors(moved, selected, selected);
    this.commitElements(withBindings, {
      previousSnapshot: prev,
      coalesceKey: 'nudge',
      label: 'Nudge',
    });
  }

  private cloneElementsWithOffset(
    source: BoardElement[],
    offsetX: number,
    offsetY: number,
  ): BoardElement[] {
    const idMap = new Map<string, string>();
    const groupMap = new Map<string, string>();
    for (const el of source) {
      idMap.set(el.id, generateId(el.type));
      if (el.groupId && !groupMap.has(el.groupId)) {
        groupMap.set(el.groupId, generateId('grp'));
      }
    }
    const now = Date.now();
    return source.map((el) => {
      const nextId = idMap.get(el.id)!;
      const nextGroupId = el.groupId ? groupMap.get(el.groupId) : undefined;
      if (isConnector(el)) {
        const mappedStart =
          el.startBinding && idMap.has(el.startBinding.elementId)
            ? { elementId: idMap.get(el.startBinding.elementId)!, anchor: el.startBinding.anchor }
            : undefined;
        const mappedEnd =
          el.endBinding && idMap.has(el.endBinding.elementId)
            ? { elementId: idMap.get(el.endBinding.elementId)!, anchor: el.endBinding.anchor }
            : undefined;
        return syncConnectorBox({
          ...el,
          id: nextId,
          groupId: nextGroupId,
          locked: false,
          start: { x: el.start.x + offsetX, y: el.start.y + offsetY },
          end: { x: el.end.x + offsetX, y: el.end.y + offsetY },
          startBinding: mappedStart,
          endBinding: mappedEnd,
          updatedAt: now,
        });
      }
      if (el.type === 'pen' || el.type === 'highlighter') {
        return {
          ...el,
          id: nextId,
          groupId: nextGroupId,
          locked: false,
          x: el.x + offsetX,
          y: el.y + offsetY,
          points: el.points.map((p) => ({ ...p })),
          updatedAt: now,
        };
      }
      return {
        ...el,
        id: nextId,
        groupId: nextGroupId,
        locked: false,
        x: el.x + offsetX,
        y: el.y + offsetY,
        updatedAt: now,
      };
    });
  }

  copySelected(): void {
    const selected = new Set(this.state.selectedIds);
    if (selected.size === 0) return;
    this.clipboard = this.state.activeBoard.elements
      .filter((el) => selected.has(el.id))
      .map((el) => JSON.parse(JSON.stringify(el)) as BoardElement);
    this.pasteCount = 0;
    this.showToast(
      this.clipboard.length === 1 ? 'Copied 1 item' : `Copied ${this.clipboard.length} items`,
    );
  }

  pasteClipboard(): void {
    if (this.clipboard.length === 0) return;
    this.pasteCount += 1;
    const step = 26 * this.pasteCount;
    const clones = this.cloneElementsWithOffset(this.clipboard, step, step);
    const next = [...this.state.activeBoard.elements, ...clones];
    this.commitElements(next, {
      selectedIds: clones.map((c) => c.id),
      label: clones.length === 1 ? 'Paste item' : `Paste ${clones.length} items`,
    });
    this.setTool('select');
    this.showToast(clones.length === 1 ? 'Pasted 1 item' : `Pasted ${clones.length} items`);
  }

  duplicateSelected(): void {
    const selected = new Set(this.state.selectedIds);
    if (selected.size === 0) return;
    const source = this.state.activeBoard.elements.filter((el) => selected.has(el.id));
    const clones = this.cloneElementsWithOffset(source, 28, 28);
    const next = [...this.state.activeBoard.elements, ...clones];
    this.commitElements(next, {
      selectedIds: clones.map((c) => c.id),
      label: clones.length === 1 ? 'Duplicate item' : `Duplicate ${clones.length} items`,
    });
    this.showToast(clones.length === 1 ? 'Duplicated 1 item' : `Duplicated ${clones.length} items`);
  }

  reorderSelected(direction: 'forward' | 'backward' | 'front' | 'back'): void {
    const selected = new Set(this.state.selectedIds);
    if (selected.size === 0) return;
    const elements = [...this.state.activeBoard.elements];

    if (direction === 'front') {
      const rest = elements.filter((e) => !selected.has(e.id));
      const picked = elements.filter((e) => selected.has(e.id));
      this.commitElements([...rest, ...picked], { label: 'Bring to front' });
      return;
    }

    if (direction === 'back') {
      const rest = elements.filter((e) => !selected.has(e.id));
      const picked = elements.filter((e) => selected.has(e.id));
      this.commitElements([...picked, ...rest], { label: 'Send to back' });
      return;
    }

    if (direction === 'forward') {
      for (let i = elements.length - 2; i >= 0; i--) {
        if (selected.has(elements[i].id) && !selected.has(elements[i + 1].id)) {
          const tmp = elements[i];
          elements[i] = elements[i + 1];
          elements[i + 1] = tmp;
        }
      }
      this.commitElements(elements, { label: 'Bring forward' });
      return;
    }

    for (let i = 1; i < elements.length; i++) {
      if (selected.has(elements[i].id) && !selected.has(elements[i - 1].id)) {
        const tmp = elements[i];
        elements[i] = elements[i - 1];
        elements[i - 1] = tmp;
      }
    }
    this.commitElements(elements, { label: 'Send backward' });
  }

  alignSelected(mode: AlignMode): void {
    const prev = this.state.activeBoard.elements;
    const byId = makeElementMap(prev);
    const selectedEls = prev.filter(
      (e) => this.state.selectedIds.includes(e.id) && !e.locked && !e.hidden,
    );
    if (selectedEls.length < 2) return;
    const selectedSet = new Set(selectedEls.map((e) => e.id));
    const bounds = getUnionRect(selectedEls.map((el) => getSnapRect(el, byId)));
    if (!bounds) return;

    const moved = prev.map((el) => {
      if (!selectedSet.has(el.id)) return el;
      const elBounds = getSnapRect(el, byId);
      let dx = 0;
      let dy = 0;
      if (mode === 'left') dx = bounds.x - elBounds.x;
      if (mode === 'centerX') dx = bounds.x + bounds.width / 2 - (elBounds.x + elBounds.width / 2);
      if (mode === 'right') dx = bounds.x + bounds.width - (elBounds.x + elBounds.width);
      if (mode === 'top') dy = bounds.y - elBounds.y;
      if (mode === 'centerY') dy = bounds.y + bounds.height / 2 - (elBounds.y + elBounds.height / 2);
      if (mode === 'bottom') dy = bounds.y + bounds.height - (elBounds.y + elBounds.height);
      if (dx === 0 && dy === 0) return el;
      if (isConnector(el)) {
        return syncConnectorBox({
          ...el,
          start: { x: el.start.x + dx, y: el.start.y + dy },
          end: { x: el.end.x + dx, y: el.end.y + dy },
          startBinding: el.startBinding && selectedSet.has(el.startBinding.elementId) ? el.startBinding : undefined,
          endBinding: el.endBinding && selectedSet.has(el.endBinding.elementId) ? el.endBinding : undefined,
          updatedAt: Date.now(),
        });
      }
      return { ...el, x: el.x + dx, y: el.y + dy, updatedAt: Date.now() };
    });
    const withBindings = recomputeBoundConnectors(moved, selectedSet, selectedSet);
    this.commitElements(withBindings, { previousSnapshot: prev, label: 'Align items' });
  }

  distributeSelected(mode: DistributeMode): void {
    const prev = this.state.activeBoard.elements;
    const byId = makeElementMap(prev);
    const selectedEls = prev.filter(
      (e) => this.state.selectedIds.includes(e.id) && !e.locked && !e.hidden,
    );
    if (selectedEls.length < 3) return;
    const selectedSet = new Set(selectedEls.map((e) => e.id));

    const items = selectedEls.map((el) => {
      const box = getSnapRect(el, byId);
      return {
        id: el.id,
        box,
        center: mode === 'horizontal' ? box.x + box.width / 2 : box.y + box.height / 2,
      };
    });
    items.sort((a, b) => a.center - b.center);

    const first = items[0];
    const last = items[items.length - 1];
    const totalSpan =
      mode === 'horizontal'
        ? last.box.x + last.box.width - first.box.x
        : last.box.y + last.box.height - first.box.y;
    const sumSizes = items.reduce(
      (sum, item) => sum + (mode === 'horizontal' ? item.box.width : item.box.height),
      0,
    );
    const gap = (totalSpan - sumSizes) / (items.length - 1);

    const deltas = new Map<string, number>();
    let cursor =
      mode === 'horizontal'
        ? first.box.x + first.box.width + gap
        : first.box.y + first.box.height + gap;

    for (let i = 1; i < items.length - 1; i++) {
      const item = items[i];
      const targetStart = cursor;
      const currentStart = mode === 'horizontal' ? item.box.x : item.box.y;
      deltas.set(item.id, targetStart - currentStart);
      cursor += (mode === 'horizontal' ? item.box.width : item.box.height) + gap;
    }

    const moved = prev.map((el) => {
      const d = deltas.get(el.id);
      if (!d) return el;
      const dx = mode === 'horizontal' ? d : 0;
      const dy = mode === 'vertical' ? d : 0;
      if (isConnector(el)) {
        return syncConnectorBox({
          ...el,
          start: { x: el.start.x + dx, y: el.start.y + dy },
          end: { x: el.end.x + dx, y: el.end.y + dy },
          startBinding: el.startBinding && selectedSet.has(el.startBinding.elementId) ? el.startBinding : undefined,
          endBinding: el.endBinding && selectedSet.has(el.endBinding.elementId) ? el.endBinding : undefined,
          updatedAt: Date.now(),
        });
      }
      return { ...el, x: el.x + dx, y: el.y + dy, updatedAt: Date.now() };
    });

    const withBindings = recomputeBoundConnectors(moved, selectedSet, selectedSet);
    this.commitElements(withBindings, {
      previousSnapshot: prev,
      label: mode === 'horizontal' ? 'Distribute across' : 'Distribute down',
    });
  }

  undo(): void {
    const result = this.history.undo(this.state.activeBoard.elements);
    if (!result) return;
    this.commitElements(result.elements, { recordHistory: false });
    this.showToast(`Undid ${result.label.toLowerCase()}`);
  }

  redo(): void {
    const result = this.history.redo(this.state.activeBoard.elements);
    if (!result) return;
    this.commitElements(result.elements, { recordHistory: false });
    this.showToast(`Redid ${result.label.toLowerCase()}`);
  }

  renameBoardById(id: string, name: string): void {
    const trimmed = name.trim().slice(0, 64) || 'Untitled Board';
    if (id === this.state.activeBoard.id) {
      if (trimmed === this.state.activeBoard.name) return;
      const updatedAt = Date.now();
      const nextBoard: BoardDocument = {
        ...this.state.activeBoard,
        name: trimmed,
        updatedAt,
      };
      this.state = {
        ...this.state,
        activeBoard: nextBoard,
        boards: this.upsertMeta(nextBoard),
        version: this.state.version + 1,
      };
      this.room.broadcastBoardMeta(trimmed, nextBoard.background, updatedAt);
      this.schedulePersist(true, true);
      this.emit();
      return;
    }

    const loaded = loadBoard(id);
    if (!loaded || loaded.name === trimmed) return;
    const updated = { ...loaded, name: trimmed, updatedAt: Date.now() };
    saveBoard(updated);
    this.state = {
      ...this.state,
      boards: this.upsertMeta(updated),
      version: this.state.version + 1,
    };
    this.sync.broadcastIndexUpdate(this.state.boards);
    this.emit();
  }

  renameActiveBoard(name: string): void {
    this.renameBoardById(this.state.activeBoard.id, name);
  }

  createNewBoard(name?: string): void {
    this.flushPendingTextEdit();
    this.flushPendingSave();
    saveBoard(this.state.activeBoard);
    const id = generateId('board');
    const boardName = name?.trim() || `Board ${this.state.boards.length + 1}`;
    const board = createEmptyBoard(id, boardName);
    this.openPreparedBoard(board, false);
    this.showToast(`Created "${board.name}"`);
  }

  createBoardFromDocument(board: BoardDocument, autoFit = true): void {
    this.flushPendingTextEdit();
    this.flushPendingSave();
    saveBoard(this.state.activeBoard);
    this.openPreparedBoard(board, autoFit);
    this.showToast(`Created "${board.name}"`);
  }

  private openPreparedBoard(board: BoardDocument, autoFit: boolean): void {
    saveBoard(board);
    saveActiveBoardId(board.id);
    const nextBoards = this.upsertMeta(board);
    this.state = {
      ...this.state,
      boards: nextBoards,
      activeBoard: board,
      selectedIds: [],
      activeTextEdit: null,
      shouldAutoFitOnMount: autoFit && board.elements.length > 0,
      version: this.state.version + 1,
    };
    this.state = { ...this.state, ...this.historyMeta() };
    this.persistPreferences();
    this.sync.broadcastIndexUpdate(nextBoards);
    this.emit();
    this.emitScene();
  }

  switchBoard(id: string): void {
    if (id === this.state.activeBoard.id) return;
    this.flushPendingTextEdit();
    this.flushPendingSave();
    saveBoard(this.state.activeBoard);
    const loaded = loadBoard(id);
    if (!loaded) return;
    saveActiveBoardId(id);
    this.state = {
      ...this.state,
      activeBoard: loaded,
      selectedIds: [],
      activeTextEdit: null,
      shouldAutoFitOnMount: loaded.elements.length > 0,
      version: this.state.version + 1,
    };
    this.state = { ...this.state, ...this.historyMeta() };
    this.persistPreferences();
    this.emit();
    this.emitScene();
  }

  duplicateBoard(id: string): void {
    this.flushPendingTextEdit();
    this.flushPendingSave();
    const source =
      id === this.state.activeBoard.id ? this.state.activeBoard : loadBoard(id);
    if (!source) return;
    const now = Date.now();
    const copy: BoardDocument = {
      ...JSON.parse(JSON.stringify(source)),
      id: generateId('board'),
      name: `${source.name} Copy`.slice(0, 64),
      createdAt: now,
      updatedAt: now,
    };
    this.openPreparedBoard(copy, false);
    this.showToast('Duplicated board');
  }

  importBoard(board: BoardDocument): void {
    this.flushPendingTextEdit();
    this.flushPendingSave();
    saveBoard(this.state.activeBoard);
    this.openPreparedBoard(board, true);
    this.showToast(`Opened "${board.name}"`);
  }

  importWorkspaceBackup(payload: {
    boards: BoardDocument[];
    activeBoardId?: string;
    preferences?: WorkspaceBackupPayload['preferences'];
  }): void {
    this.flushPendingTextEdit();
    this.flushPendingSave();
    saveBoard(this.state.activeBoard);

    const existingIds = new Set(this.state.boards.map((b) => b.id));
    const imported: BoardDocument[] = [];
    for (const rawBoard of payload.boards) {
      const nextId = existingIds.has(rawBoard.id) ? generateId('board') : rawBoard.id;
      const normalized: BoardDocument = { ...rawBoard, id: nextId };
      saveBoard(normalized);
      imported.push(normalized);
      existingIds.add(nextId);
    }

    if (imported.length === 0) return;

    const chosen =
      imported.find((b) => b.id === payload.activeBoardId) ?? imported[0];
    saveActiveBoardId(chosen.id);

    const nextTheme = payload.preferences?.theme ?? this.state.theme;
    saveThemeMode(nextTheme);
    applyThemeClass(nextTheme);

    const nextToolStyles = payload.preferences?.toolStyles
      ? { ...this.state.toolStyles, ...payload.preferences.toolStyles }
      : this.state.toolStyles;

    const nextProfile = payload.preferences?.userProfile ?? this.state.userProfile;
    if (payload.preferences?.userProfile) saveUserProfile(nextProfile);

    let nextMeta = [...this.state.boards];
    for (const b of imported) {
      const meta: BoardMeta = {
        id: b.id,
        name: b.name,
        createdAt: b.createdAt,
        updatedAt: b.updatedAt,
        elementCount: b.elements.length,
      };
      nextMeta = [meta, ...nextMeta.filter((m) => m.id !== b.id)];
    }

    this.state = {
      ...this.state,
      boards: nextMeta,
      activeBoard: chosen,
      theme: nextTheme,
      toolStyles: nextToolStyles,
      userProfile: nextProfile,
      selectedIds: [],
      activeTextEdit: null,
      shouldAutoFitOnMount: chosen.elements.length > 0,
      version: this.state.version + 1,
    };
    this.state = { ...this.state, ...this.historyMeta() };
    this.persistPreferences();
    this.sync.broadcastIndexUpdate(nextMeta);
    this.emit();
    this.emitScene();
    this.showToast(
      imported.length === 1
        ? `Restored "${imported[0].name}"`
        : `Restored ${imported.length} boards`,
    );
  }

  getAllBoardsForBackup(): BoardDocument[] {
    this.flushPendingSave();
    saveBoard(this.state.activeBoard);
    const all = loadAllCachedBoards();
    const map = new Map<string, BoardDocument>();
    for (const b of all) map.set(b.id, b);
    map.set(this.state.activeBoard.id, this.state.activeBoard);
    return Array.from(map.values());
  }

  deleteBoardById(id: string): void {
    this.flushPendingTextEdit();
    removeBoard(id);
    this.historyMap.delete(id);
    const remaining = this.state.boards.filter((b) => b.id !== id);
    if (remaining.length === 0) {
      const fresh = createWelcomeBoard(generateId('board'));
      this.openPreparedBoard(fresh, true);
      this.showToast('Started a fresh welcome board');
      return;
    }

    if (id === this.state.activeBoard.id) {
      const next = loadBoard(remaining[0].id);
      if (next) {
        saveActiveBoardId(next.id);
        this.state = {
          ...this.state,
          boards: remaining,
          activeBoard: next,
          selectedIds: [],
          activeTextEdit: null,
          shouldAutoFitOnMount: next.elements.length > 0,
          version: this.state.version + 1,
        };
        this.state = { ...this.state, ...this.historyMeta() };
        this.persistPreferences();
        this.sync.broadcastIndexUpdate(remaining);
        this.emit();
        this.emitScene();
        this.showToast('Board removed');
        return;
      }
    }

    this.state = { ...this.state, boards: remaining };
    this.sync.broadcastIndexUpdate(remaining);
    this.emit();
    this.showToast('Board removed');
  }

  clearActiveBoard(): void {
    if (this.state.activeBoard.elements.length === 0) return;
    this.commitElements([], { selectedIds: [], label: 'Clear board' });
    this.showToast('Board cleared');
  }

  destroy(): void {
    this.flushPendingSave();
    if (typeof window !== 'undefined') {
      window.removeEventListener('beforeunload', this.flushPendingSave);
      window.removeEventListener('pagehide', this.flushPendingSave);
      document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    }
    if (this.toastTimer !== null) {
      window.clearTimeout(this.toastTimer);
      this.toastTimer = null;
    }
    if (this.autoJoinTimer !== null) {
      window.clearTimeout(this.autoJoinTimer);
      this.autoJoinTimer = null;
    }
    for (const tid of this.reactionTimers) {
      window.clearTimeout(tid);
    }
    this.reactionTimers.clear();
    this.room.destroy();
    this.sync.destroy();
  }
}

export const boardStore = new BoardStore();
