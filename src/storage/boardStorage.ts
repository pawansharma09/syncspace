import type {
  BackgroundStyle,
  BoardDocument,
  BoardElement,
  BoardMeta,
  ThemeMode,
  ToolStyleDefaults,
  UserProfile,
} from '../types/board';
import { PRESENCE_COLORS } from '../constants/palette';
import { createWelcomeBoard } from '../constants/welcomeBoard';
import { sanitizeCamera } from '../engine/camera';
import {
  idbDeleteBoard,
  idbGetAllBoards,
  idbGetMeta,
  idbPutBoard,
  idbPutMeta,
} from './offlineStorage';

const BOARDS_INDEX_KEY = 'syncspace:v1:boards';
const ACTIVE_BOARD_KEY = 'syncspace:v1:active';
const BOARD_PREFIX = 'syncspace:v1:board:';
const THEME_KEY = 'syncspace:v1:theme';
const PROFILE_KEY = 'syncspace:v1:profile';
const PREFS_KEY = 'syncspace:v1:prefs';
const WELCOMED_KEY = 'syncspace:v1:welcomed';

export interface WorkspacePreferences {
  theme: ThemeMode;
  activeBoardId: string;
  toolStyles?: Partial<ToolStyleDefaults>;
  inspectorOpen?: boolean;
  layersOpen?: boolean;
  userProfile?: UserProfile;
}

// Synchronous fast in-memory cache hydrated from localStorage immediately
// and reconciled with IndexedDB asynchronously for large offline workspaces.
const boardCache = new Map<string, BoardDocument>();
let indexCache: BoardMeta[] = [];

function safeGet(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(key: string, value: string): boolean {
  try {
    window.localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

function safeRemove(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Ignore storage removal restrictions
  }
}

function isValidElement(item: unknown): item is BoardElement {
  return (
    typeof item === 'object' &&
    item !== null &&
    typeof (item as BoardElement).id === 'string' &&
    typeof (item as BoardElement).type === 'string' &&
    Number.isFinite((item as BoardElement).x) &&
    Number.isFinite((item as BoardElement).y) &&
    Number.isFinite((item as BoardElement).width) &&
    Number.isFinite((item as BoardElement).height)
  );
}

export function sanitizeBoard(raw: Partial<BoardDocument> & { id?: unknown }): BoardDocument | null {
  if (!raw || typeof raw.id !== 'string' || !raw.id.trim()) return null;
  const bg: BackgroundStyle =
    raw.background === 'grid' || raw.background === 'blank' ? raw.background : 'dots';
  const elements = Array.isArray(raw.elements) ? raw.elements.filter(isValidElement) : [];
  const now = Date.now();
  return {
    id: raw.id,
    name:
      typeof raw.name === 'string' && raw.name.trim()
        ? raw.name.trim().slice(0, 64)
        : 'Untitled Board',
    background: bg,
    camera: sanitizeCamera(raw.camera),
    elements,
    createdAt: Number.isFinite(raw.createdAt) ? Number(raw.createdAt) : now,
    updatedAt: Number.isFinite(raw.updatedAt) ? Number(raw.updatedAt) : now,
  };
}

function toMeta(board: BoardDocument): BoardMeta {
  return {
    id: board.id,
    name: board.name,
    createdAt: board.createdAt,
    updatedAt: board.updatedAt,
    elementCount: board.elements.length,
  };
}

export function loadBoardsIndex(): BoardMeta[] {
  if (indexCache.length > 0) return [...indexCache];
  const raw = safeGet(BOARDS_INDEX_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const valid = parsed.filter(
      (item): item is BoardMeta =>
        typeof item === 'object' &&
        item !== null &&
        typeof (item as BoardMeta).id === 'string' &&
        typeof (item as BoardMeta).name === 'string',
    );
    indexCache = valid;
    return [...valid];
  } catch {
    return [];
  }
}

export function saveBoardsIndex(list: BoardMeta[]): void {
  indexCache = [...list];
  safeSet(BOARDS_INDEX_KEY, JSON.stringify(list));
  void idbPutMeta('boardsIndex', list);
}

export function loadBoard(id: string): BoardDocument | null {
  const cached = boardCache.get(id);
  if (cached) return cached;
  const raw = safeGet(`${BOARD_PREFIX}${id}`);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<BoardDocument>;
    const clean = sanitizeBoard(parsed);
    if (!clean) return null;
    boardCache.set(clean.id, clean);
    return clean;
  } catch {
    return null;
  }
}

export function loadAllCachedBoards(): BoardDocument[] {
  const metaList = loadBoardsIndex();
  const out: BoardDocument[] = [];
  for (const meta of metaList) {
    const loaded = loadBoard(meta.id);
    if (loaded) out.push(loaded);
  }
  return out;
}

export function saveBoard(board: BoardDocument): boolean {
  const clean = sanitizeBoard(board);
  if (!clean) return false;

  boardCache.set(clean.id, clean);
  // Persist to IndexedDB asynchronously (handles large boards past 5MB localStorage limit)
  void idbPutBoard(clean);
  // Mirror to localStorage safely for instant cold reload
  safeSet(`${BOARD_PREFIX}${clean.id}`, JSON.stringify(clean));

  const list = loadBoardsIndex();
  const meta = toMeta(clean);
  const idx = list.findIndex((b) => b.id === clean.id);
  const next = idx >= 0 ? list.map((b, i) => (i === idx ? meta : b)) : [meta, ...list];
  saveBoardsIndex(next);
  return true;
}

export function removeBoard(id: string): void {
  boardCache.delete(id);
  void idbDeleteBoard(id);
  safeRemove(`${BOARD_PREFIX}${id}`);
  const next = loadBoardsIndex().filter((b) => b.id !== id);
  saveBoardsIndex(next);
}

export function loadActiveBoardId(): string | null {
  return safeGet(ACTIVE_BOARD_KEY);
}

export function saveActiveBoardId(id: string): void {
  safeSet(ACTIVE_BOARD_KEY, id);
  void idbPutMeta('activeBoardId', id);
}

export function loadThemeMode(): ThemeMode {
  const val = safeGet(THEME_KEY);
  if (val === 'dark' || val === 'paper') return val;
  return 'light';
}

export function saveThemeMode(theme: ThemeMode): void {
  safeSet(THEME_KEY, theme);
  void idbPutMeta('theme', theme);
}

export function hasSeenWelcome(): boolean {
  return safeGet(WELCOMED_KEY) === '1';
}

export function markWelcomeSeen(): void {
  safeSet(WELCOMED_KEY, '1');
}

export function loadUserProfile(): UserProfile {
  const raw = safeGet(PROFILE_KEY);
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Partial<UserProfile>;
      if (typeof parsed.name === 'string' && parsed.name.trim() && typeof parsed.color === 'string') {
        return { name: parsed.name.trim().slice(0, 24), color: parsed.color };
      }
    } catch {
      // Fall through to default profile
    }
  }
  const color = PRESENCE_COLORS[Math.floor(Math.random() * PRESENCE_COLORS.length)];
  const profile: UserProfile = { name: 'You', color };
  saveUserProfile(profile);
  return profile;
}

export function saveUserProfile(profile: UserProfile): void {
  safeSet(PROFILE_KEY, JSON.stringify(profile));
  void idbPutMeta('userProfile', profile);
}

export function loadWorkspacePreferences(): Partial<WorkspacePreferences> {
  const raw = safeGet(PREFS_KEY);
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as Partial<WorkspacePreferences>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveWorkspacePreferences(prefs: WorkspacePreferences): void {
  safeSet(PREFS_KEY, JSON.stringify(prefs));
  void idbPutMeta('workspacePrefs', prefs);
}

export function bootstrapWorkspace(): {
  boards: BoardMeta[];
  activeBoard: BoardDocument;
  isFirstRun: boolean;
  recovered: boolean;
} {
  const existing = loadBoardsIndex();
  const preferredId = loadActiveBoardId();
  let recovered = false;

  if (existing.length > 0) {
    // Hydrate cache for all indexed boards and prune unrecoverable entries
    const validBoards: BoardMeta[] = [];
    for (const meta of existing) {
      const loaded = loadBoard(meta.id);
      if (loaded) {
        validBoards.push(toMeta(loaded));
      } else {
        recovered = true;
      }
    }

    if (validBoards.length > 0) {
      if (recovered) saveBoardsIndex(validBoards);
      const targetId =
        preferredId && validBoards.some((b) => b.id === preferredId)
          ? preferredId
          : validBoards[0].id;
      const activeBoard = loadBoard(targetId)!;
      return { boards: validBoards, activeBoard, isFirstRun: false, recovered };
    }
  }

  const welcome = createWelcomeBoard();
  saveBoard(welcome);
  saveActiveBoardId(welcome.id);
  return {
    boards: loadBoardsIndex(),
    activeBoard: welcome,
    isFirstRun: true,
    recovered,
  };
}

/**
 * Reconciles the synchronous localStorage cache with IndexedDB in case IndexedDB
 * holds larger/newer boards that exceeded localStorage quota on a previous session.
 */
export async function hydrateFromOfflineDatabase(): Promise<{
  boards: BoardMeta[];
  updatedBoards: BoardDocument[];
  prefs: Partial<WorkspacePreferences> | null;
} | null> {
  const idbBoards = await idbGetAllBoards();
  const prefs = await idbGetMeta<Partial<WorkspacePreferences>>('workspacePrefs');
  if (!idbBoards) return null;

  const updatedBoards: BoardDocument[] = [];
  for (const raw of idbBoards) {
    const clean = sanitizeBoard(raw);
    if (!clean) continue;
    const cached = boardCache.get(clean.id);
    if (!cached || clean.updatedAt > cached.updatedAt) {
      boardCache.set(clean.id, clean);
      updatedBoards.push(clean);
    }
  }

  // Ensure any localStorage-only boards also get migrated into IndexedDB
  for (const [id, cached] of boardCache) {
    if (!idbBoards.some((b) => b.id === id)) {
      void idbPutBoard(cached);
    }
  }

  if (updatedBoards.length === 0 && !prefs) return null;
  const mergedMeta = Array.from(boardCache.values()).map(toMeta);
  indexCache = mergedMeta;
  return { boards: mergedMeta, updatedBoards, prefs };
}
