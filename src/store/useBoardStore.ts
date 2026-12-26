import { useSyncExternalStore } from 'react';
import { boardStore, type BoardStoreSnapshot } from './boardStore';

export function useBoardStore(): BoardStoreSnapshot {
  return useSyncExternalStore(
    boardStore.subscribe,
    boardStore.getSnapshot,
    boardStore.getSnapshot,
  );
}
