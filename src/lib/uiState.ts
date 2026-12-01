/**
 * Small per-device UI preferences (not user data, never synced): stored in localStorage.
 */
const LAST_TAB = 'lab-notes:lastTab:';
const THEME = 'lab-notes:theme';
const INSTALL_CARD = 'lab-notes:installCardDismissed';
const BACKUP_REMINDER = 'lab-notes:backupReminderShownOn';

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

export const installCard = {
  dismissed: () => safeGet(INSTALL_CARD) === '1',
  dismiss: () => safeSet(INSTALL_CARD, '1'),
};

/** Day (YYYY-MM-DD) the backup reminder was last shown, so it appears at most once a day. */
export const backupReminder = {
  shownOn: () => safeGet(BACKUP_REMINDER),
  markShown: (day: string) => safeSet(BACKUP_REMINDER, day),
};

/** Mirror of the theme setting, read by the inline script in index.html before first paint. */
export const themeMirror = {
  get: () => safeGet(THEME),
  set: (theme: string) => safeSet(THEME, theme),
};
