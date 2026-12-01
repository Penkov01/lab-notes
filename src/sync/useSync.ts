import { useCallback, useSyncExternalStore } from 'react';
import { useToast } from '../components/Toast';
import { bg } from '../i18n/bg';
import { AuthError } from './auth';
import { syncManager, type SyncState } from './manager';
import { OfflineError } from './types';

export function useSyncState(): SyncState {
  return useSyncExternalStore(syncManager.subscribe, syncManager.getState, syncManager.getState);
}

/** Runs a sync action started by a tap and explains failures in Bulgarian. */
export function useSyncAction() {
  const toast = useToast();
  return useCallback(
    async (action: () => Promise<void>) => {
      try {
        await action();
      } catch (err) {
        if (err instanceof AuthError) {
          if (err.code === 'popup_closed') return; // the user closed Google's window
          const message =
            err.code === 'popup_failed_to_open'
              ? bg.sync.popupBlocked
              : err.code === 'scope_denied'
                ? bg.sync.scopeDenied
                : bg.sync.authFailed;
          toast({ message, duration: 10_000 });
        } else if (err instanceof OfflineError) {
          toast({ message: bg.sync.offline });
        } else {
          console.error(err);
          toast({ message: bg.sync.authFailed, duration: 10_000 });
        }
      }
    },
    [toast],
  );
}

export function statusLabel(s: SyncState): string {
  switch (s.status) {
    case 'syncing':
      return bg.sync.syncing;
    case 'offline':
      return bg.sync.offline;
    case 'needsAuth':
      return bg.sync.needsAuth;
    case 'error':
      return bg.sync.error;
    case 'idle':
      return s.lastSyncAt ? bg.sync.synced : bg.sync.neverSynced;
    default:
      return bg.sync.off;
  }
}
