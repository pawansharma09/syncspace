import type { BackgroundStyle, BoardDocument, BoardElement, ThemeMode, ToolStyleDefaults, UserProfile } from '../types/board';
import { sanitizeCamera } from '../engine/camera';
import { sanitizeBoard } from './boardStorage';

interface SingleBoardBackupPayload {
  app: 'syncspace';
  kind?: 'board';
  v: 1;
  name: string;
  background: BackgroundStyle;
  elements: BoardElement[];
}

export interface WorkspaceBackupPayload {
  app: 'syncspace';
  kind: 'workspace';
  v: 2;
  exportedAt: number;
  activeBoardId?: string;
  preferences?: {
    theme?: ThemeMode;
    toolStyles?: Partial<ToolStyleDefaults>;
    userProfile?: UserProfile;
  };
  boards: BoardDocument[];
}

export type ParsedBackup =
  | { kind: 'board'; board: BoardDocument }
  | {
      kind: 'workspace';
      boards: BoardDocument[];
      activeBoardId?: string;
      preferences?: WorkspaceBackupPayload['preferences'];
    };

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(encoded: string): Uint8Array {
  const padded = encoded.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const binary = atob(padded + '='.repeat(padLen));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function slugifyFileName(name: string, fallback: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || fallback
  );
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function triggerDownload(blob: Blob, filename: string): void {
  downloadBlob(blob, filename);
}

export function buildBoardShareUrl(board: BoardDocument): { url: string; tooLarge: boolean } {
  const payload: SingleBoardBackupPayload = {
    app: 'syncspace',
    kind: 'board',
    v: 1,
    name: board.name,
    background: board.background,
    elements: board.elements,
  };
  const encodedBytes = new TextEncoder().encode(JSON.stringify(payload));
  const token = toBase64Url(encodedBytes);
  const base = `${window.location.origin}${window.location.pathname}`;
  const url = `${base}#board=${token}`;
  return { url, tooLarge: url.length > 32000 };
}

export function parseSharedBoardFromHash(): BoardDocument | null {
  try {
    const hash = window.location.hash;
    if (!hash || !hash.startsWith('#board=')) return null;
    const token = hash.slice('#board='.length);
    if (!token) return null;
    const bytes = fromBase64Url(token);
    const decoded = new TextDecoder().decode(bytes);
    const parsed = parseBackupText(decoded);
    if (parsed.kind !== 'board') return null;
    return parsed.board;
  } catch {
    return null;
  }
}

export function serializeSingleBoardBackup(board: BoardDocument): string {
  const payload: SingleBoardBackupPayload = {
    app: 'syncspace',
    kind: 'board',
    v: 1,
    name: board.name,
    background: board.background,
    elements: board.elements,
  };
  return JSON.stringify(payload, null, 2);
}

export function serializeWorkspaceBackup(
  boards: BoardDocument[],
  activeBoardId: string,
  preferences?: WorkspaceBackupPayload['preferences'],
): string {
  const payload: WorkspaceBackupPayload = {
    app: 'syncspace',
    kind: 'workspace',
    v: 2,
    exportedAt: Date.now(),
    activeBoardId,
    preferences,
    boards,
  };
  return JSON.stringify(payload, null, 2);
}

export function parseBackupText(text: string): ParsedBackup {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error("We couldn't read that file. Please choose a saved SyncSpace backup.");
  }

  if (!raw || typeof raw !== 'object') {
    throw new Error("That file doesn't look like a saved SyncSpace backup.");
  }

  const candidate = raw as Record<string, unknown>;
  if (candidate.app !== 'syncspace') {
    throw new Error("That file doesn't look like a saved SyncSpace backup.");
  }

  if (candidate.kind === 'workspace' && Array.isArray(candidate.boards)) {
    const boards: BoardDocument[] = [];
    for (const item of candidate.boards) {
      if (item && typeof item === 'object') {
        const clean = sanitizeBoard(item as Partial<BoardDocument>);
        if (clean) boards.push(clean);
      }
    }
    if (boards.length === 0) {
      throw new Error('That backup file did not contain any valid boards.');
    }
    return {
      kind: 'workspace',
      boards,
      activeBoardId: typeof candidate.activeBoardId === 'string' ? candidate.activeBoardId : undefined,
      preferences:
        candidate.preferences && typeof candidate.preferences === 'object'
          ? (candidate.preferences as WorkspaceBackupPayload['preferences'])
          : undefined,
    };
  }

  if (Array.isArray(candidate.elements)) {
    const now = Date.now();
    const bg: BackgroundStyle =
      candidate.background === 'grid' || candidate.background === 'blank'
        ? candidate.background
        : 'dots';
    const clean = sanitizeBoard({
      id: `board-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      name:
        typeof candidate.name === 'string' && candidate.name.trim()
          ? candidate.name.trim().slice(0, 64)
          : 'Restored Board',
      background: bg,
      elements: candidate.elements as BoardElement[],
      camera: sanitizeCamera({ x: 0, y: 0, zoom: 1 }),
      createdAt: now,
      updatedAt: now,
    });
    if (!clean) {
      throw new Error('That backup file could not be restored.');
    }
    return { kind: 'board', board: clean };
  }

  throw new Error("That file doesn't look like a saved SyncSpace backup.");
}

export function downloadBoardBackup(board: BoardDocument): void {
  const blob = new Blob([serializeSingleBoardBackup(board)], {
    type: 'application/octet-stream',
  });
  triggerDownload(blob, `${slugifyFileName(board.name, 'board')}.syncspace`);
}

export function downloadWorkspaceBackup(
  boards: BoardDocument[],
  activeBoardId: string,
  preferences?: WorkspaceBackupPayload['preferences'],
): void {
  const dateStamp = new Date().toISOString().slice(0, 10);
  const blob = new Blob([serializeWorkspaceBackup(boards, activeBoardId, preferences)], {
    type: 'application/octet-stream',
  });
  triggerDownload(blob, `syncspace-workspace-${dateStamp}.syncspace-workspace`);
}

export async function readBackupFile(file: File): Promise<ParsedBackup> {
  const text = await file.text();
  return parseBackupText(text);
}
