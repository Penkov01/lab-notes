import { useSyncExternalStore } from 'react';

export type Route =
  | { name: 'home' }
  | { name: 'analyzer'; analyzerId: string; tabId: string | null }
  | { name: 'search'; q: string }
  | { name: 'settings' }
  | { name: 'trash' };

/** Hash routes (GitHub Pages has no SPA fallback, so the path never changes). */
export const paths = {
  home: () => '#/',
  analyzer: (id: string) => `#/a/${encodeURIComponent(id)}`,
  tab: (analyzerId: string, tabId: string) =>
    `#/a/${encodeURIComponent(analyzerId)}/t/${encodeURIComponent(tabId)}`,
  search: (q = '') => (q ? `#/search?q=${encodeURIComponent(q)}` : '#/search'),
  settings: () => '#/settings',
  trash: () => '#/trash',
};

export function parseHash(hash: string): Route {
  const raw = hash.replace(/^#/, '');
  const [path, query = ''] = raw.split('?');
  const parts = path.split('/').filter(Boolean).map(decodeURIComponent);
  if (parts[0] === 'a' && parts[1]) {
    return { name: 'analyzer', analyzerId: parts[1], tabId: parts[2] === 't' && parts[3] ? parts[3] : null };
  }
  if (parts[0] === 'search') return { name: 'search', q: new URLSearchParams(query).get('q') ?? '' };
  if (parts[0] === 'settings') return { name: 'settings' };
  if (parts[0] === 'trash') return { name: 'trash' };
  return { name: 'home' };
}

const ROUTE_EVENT = 'lab-notes:route';

/** Position in the app's own history; > 0 means "Back" stays inside the app. */
function historyIndex(): number {
  const idx = (history.state as { idx?: unknown } | null)?.idx;
  return typeof idx === 'number' ? idx : 0;
}

/** Navigates to a hash path. `replace` does not add a history entry (used for tab switches). */
export function navigate(path: string, opts: { replace?: boolean } = {}): void {
  if (path === window.location.hash) return;
  const idx = historyIndex();
  if (opts.replace) history.replaceState({ idx }, '', path);
  else history.pushState({ idx: idx + 1 }, '', path);
  window.dispatchEvent(new Event(ROUTE_EVENT));
}

/** Goes back within the app, or to `fallback` when the app was opened on this page. */
export function goBack(fallback: string = paths.home()): void {
  if (historyIndex() > 0) history.back();
  else navigate(fallback, { replace: true });
}

function subscribe(fn: () => void) {
  window.addEventListener('hashchange', fn);
  window.addEventListener('popstate', fn);
  window.addEventListener(ROUTE_EVENT, fn);
  return () => {
    window.removeEventListener('hashchange', fn);
    window.removeEventListener('popstate', fn);
    window.removeEventListener(ROUTE_EVENT, fn);
  };
}

const getHash = () => window.location.hash;

export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribe, getHash, getHash);
  return parseHash(hash);
}
