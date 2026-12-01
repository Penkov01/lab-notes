import { useCallback, useSyncExternalStore } from 'react';

export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (fn: () => void) => {
      const mql = window.matchMedia(query);
      mql.addEventListener('change', fn);
      return () => mql.removeEventListener('change', fn);
    },
    [query],
  );
  const get = () => window.matchMedia(query).matches;
  return useSyncExternalStore(subscribe, get, get);
}

export const DESKTOP_QUERY = '(min-width: 900px)';
