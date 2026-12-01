/**
 * "Install app" support. Chrome/Edge fire `beforeinstallprompt` when the app can be
 * installed; we keep the event and show our own button instead of the browser's banner.
 * Call initInstallPrompt() before React renders (the event can fire very early).
 */

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export interface InstallState {
  canInstall: boolean;
  installed: boolean;
}

let deferred: BeforeInstallPromptEvent | null = null;
let installedNow = false;
let snapshot: InstallState = { canInstall: false, installed: false };
const listeners = new Set<() => void>();

const standalone = () =>
  window.matchMedia('(display-mode: standalone)').matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

function update() {
  const next = { canInstall: deferred !== null && !installedNow, installed: installedNow || standalone() };
  if (next.canInstall !== snapshot.canInstall || next.installed !== snapshot.installed) {
    snapshot = next;
    for (const fn of listeners) fn();
  }
}

export function initInstallPrompt(): void {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e as BeforeInstallPromptEvent;
    update();
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    installedNow = true;
    update();
  });
  window.matchMedia('(display-mode: standalone)').addEventListener('change', update);
  update();
}

export const installStore = {
  subscribe(fn: () => void) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
  get: (): InstallState => snapshot,
};

/** Shows the browser's install dialog. Returns true when the user accepted. */
export async function promptInstall(): Promise<boolean> {
  const e = deferred;
  if (!e) return false;
  deferred = null; // the event can be used only once
  update();
  await e.prompt();
  const { outcome } = await e.userChoice;
  return outcome === 'accepted';
}
