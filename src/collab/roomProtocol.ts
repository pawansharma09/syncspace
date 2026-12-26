import type { BackgroundStyle, BoardElement, CameraState, Vec2 } from '../types/board';

export type RoomStatus = 'offline' | 'connecting' | 'connected' | 'reconnecting';
export type RoomRole = 'none' | 'host' | 'guest';
export type ReactionEmoji = '👍' | '🔥' | '❤️' | '👏';

export const REACTION_EMOJIS: ReactionEmoji[] = ['👍', '🔥', '❤️', '👏'];

export const ROOM_PASTEL_COLORS = [
  '#6366F1', // Periwinkle
  '#EC4899', // Rose
  '#10B981', // Mint
  '#F59E0B', // Honey
  '#0EA5E9', // Sky
  '#8B5CF6', // Lavender
  '#F43F5E', // Coral
  '#14B8A6', // Aqua
];

const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const PEER_PREFIX = 'syncspace-room-';

export interface RoomParticipant {
  peerId: string;
  name: string;
  color: string;
  isHost: boolean;
  cursor: Vec2 | null;
  camera: CameraState | null;
  updatedAt: number;
}

export interface ElementDeltaPayload {
  upserted: BoardElement[];
  deletedIds: string[];
  orderIds?: string[];
  transient?: boolean;
  rev: number;
}

export interface LiveReaction {
  id: string;
  emoji: ReactionEmoji;
  peerId: string;
  name: string;
  color: string;
  xRatio: number; // 0.15 .. 0.85 horizontal scatter
  createdAt: number;
}

export type RoomMessage =
  | {
      type: 'hello';
      name: string;
      preferredColor: string;
      camera: CameraState;
    }
  | {
      type: 'welcome';
      roomCode: string;
      boardName: string;
      background: BackgroundStyle;
      elements: BoardElement[];
      rev: number;
      assignedColor: string;
      roster: RoomParticipant[];
    }
  | {
      type: 'roster';
      roster: RoomParticipant[];
    }
  | {
      type: 'delta';
      senderId: string;
      payload: ElementDeltaPayload;
    }
  | {
      type: 'board-meta';
      senderId: string;
      name: string;
      background: BackgroundStyle;
      updatedAt: number;
    }
  | {
      type: 'cursor';
      senderId: string;
      cursor: Vec2 | null;
    }
  | {
      type: 'camera';
      senderId: string;
      camera: CameraState;
    }
  | {
      type: 'reaction';
      reaction: LiveReaction;
    }
  | {
      type: 'host-leaving';
      reason: 'closed' | 'timeout';
    };

/**
 * Generates a short, human-friendly room code such as "K7M-4NP"
 * omitting visually confusing characters (0, O, 1, I, L).
 */
export function generateRoomCode(rng: () => number = Math.random): string {
  const chars: string[] = [];
  for (let i = 0; i < 6; i++) {
    const idx = Math.floor(rng() * ROOM_ALPHABET.length) % ROOM_ALPHABET.length;
    chars.push(ROOM_ALPHABET[idx]);
  }
  return `${chars.slice(0, 3).join('')}-${chars.slice(3, 6).join('')}`;
}

/**
 * Normalizes a pasted URL ("https://app/?room=k7m4np") or raw code ("k7m 4np")
 * into canonical uppercase "XXX-XXX" form, or null if invalid.
 */
export function normalizeRoomCode(input: string): string | null {
  let raw = input.trim();
  if (!raw) return null;

  try {
    if (raw.includes('://') || raw.includes('room=')) {
      const urlStr = raw.includes('://') ? raw : `https://local.test/?${raw.replace(/^\?/, '')}`;
      const parsed = new URL(urlStr);
      const param = parsed.searchParams.get('room');
      if (param) raw = param;
    }
  } catch {
    // Fall through to character extraction
  }

  const cleaned = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (cleaned.length < 4 || cleaned.length > 10) return null;
  if (cleaned.length === 6) {
    return `${cleaned.slice(0, 3)}-${cleaned.slice(3, 6)}`;
  }
  return cleaned;
}

export function roomCodeToPeerId(code: string): string {
  const normalized = normalizeRoomCode(code) ?? code.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return `${PEER_PREFIX}${normalized.replace(/-/g, '')}`;
}

export function buildRoomShareUrl(code: string): string {
  if (typeof window === 'undefined') return `?room=${code}`;
  const url = new URL(window.location.href);
  url.hash = '';
  url.searchParams.set('room', code);
  return url.toString();
}

export function readRoomCodeFromUrl(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const params = new URLSearchParams(window.location.search);
    const raw = params.get('room');
    return raw ? normalizeRoomCode(raw) : null;
  } catch {
    return null;
  }
}

export function pickUniqueColor(usedColors: readonly string[], preferred?: string): string {
  const used = new Set(usedColors.map((c) => c.toLowerCase()));
  if (preferred && !used.has(preferred.toLowerCase())) {
    return preferred;
  }
  for (const color of ROOM_PASTEL_COLORS) {
    if (!used.has(color.toLowerCase())) return color;
  }
  return ROOM_PASTEL_COLORS[used.size % ROOM_PASTEL_COLORS.length];
}

export function computeElementDelta(
  prev: readonly BoardElement[],
  next: readonly BoardElement[],
  rev: number,
  transient = false,
): ElementDeltaPayload | null {
  const prevMap = new Map<string, BoardElement>();
  for (let i = 0; i < prev.length; i++) prevMap.set(prev[i].id, prev[i]);

  const upserted: BoardElement[] = [];
  const nextIds = new Set<string>();
  for (let i = 0; i < next.length; i++) {
    const el = next[i];
    nextIds.add(el.id);
    const old = prevMap.get(el.id);
    if (!old || old !== el) {
      upserted.push(el);
    }
  }

  const deletedIds: string[] = [];
  for (let i = 0; i < prev.length; i++) {
    if (!nextIds.has(prev[i].id)) deletedIds.push(prev[i].id);
  }

  let orderChanged = prev.length !== next.length;
  if (!orderChanged) {
    for (let i = 0; i < prev.length; i++) {
      if (prev[i].id !== next[i].id) {
        orderChanged = true;
        break;
      }
    }
  }

  if (upserted.length === 0 && deletedIds.length === 0 && !orderChanged) {
    return null;
  }

  return {
    upserted,
    deletedIds,
    orderIds: orderChanged ? next.map((e) => e.id) : undefined,
    transient,
    rev,
  };
}

/**
 * Applies a remote element delta patch immutably using per-element timestamp LWW
 * so simultaneous edits on different elements merge cleanly without losing work.
 */
export function applyElementDelta(
  current: readonly BoardElement[],
  delta: ElementDeltaPayload,
): BoardElement[] {
  const map = new Map<string, BoardElement>();
  for (let i = 0; i < current.length; i++) {
    map.set(current[i].id, current[i]);
  }

  for (let i = 0; i < delta.deletedIds.length; i++) {
    map.delete(delta.deletedIds[i]);
  }

  for (let i = 0; i < delta.upserted.length; i++) {
    const incoming = delta.upserted[i];
    const existing = map.get(incoming.id);
    if (!existing || incoming.updatedAt >= existing.updatedAt) {
      map.set(incoming.id, incoming);
    }
  }

  if (delta.orderIds && delta.orderIds.length > 0) {
    const ordered: BoardElement[] = [];
    const seen = new Set<string>();
    for (let i = 0; i < delta.orderIds.length; i++) {
      const id = delta.orderIds[i];
      const el = map.get(id);
      if (el) {
        ordered.push(el);
        seen.add(id);
      }
    }
    // Keep any locally created element not yet seen by sender
    for (let i = 0; i < current.length; i++) {
      const el = current[i];
      if (!seen.has(el.id) && map.has(el.id)) {
        ordered.push(map.get(el.id)!);
        seen.add(el.id);
      }
    }
    for (let i = 0; i < delta.upserted.length; i++) {
      const el = delta.upserted[i];
      if (!seen.has(el.id) && map.has(el.id)) {
        ordered.push(map.get(el.id)!);
        seen.add(el.id);
      }
    }
    return ordered;
  }

  const next: BoardElement[] = [];
  const placed = new Set<string>();
  for (let i = 0; i < current.length; i++) {
    const el = map.get(current[i].id);
    if (el) {
      next.push(el);
      placed.add(el.id);
    }
  }
  for (let i = 0; i < delta.upserted.length; i++) {
    const el = delta.upserted[i];
    if (!placed.has(el.id) && map.has(el.id)) {
      next.push(map.get(el.id)!);
      placed.add(el.id);
    }
  }
  return next;
}
