import { useSyncExternalStore } from 'react';
import { installStore, type InstallState } from '../lib/install';

export function useInstall(): InstallState {
  return useSyncExternalStore(installStore.subscribe, installStore.get, installStore.get);
}
