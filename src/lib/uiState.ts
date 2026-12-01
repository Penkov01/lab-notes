/**
 * Small per-device UI preferences (not user data, never synced): stored in localStorage.
 */
const LAST_TAB = 'lab-notes:lastTab:';
const THEME = 'lab-notes:theme';

function safeGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Storage full or disabled: ignore, these are only conveniences.
  }
}

export const lastTab = {
  get: (analyzerId: string) => safeGet(LAST_TAB + analyzerId),
  set: (analyzerId: string, tabId: string) => safeSet(LAST_TAB + analyzerId, tabId),
};

/** Mirror of the theme setting, read by the inline script in index.html before first paint. */
export const themeMirror = {
  get: () => safeGet(THEME),
  set: (theme: string) => safeSet(THEME, theme),
};
