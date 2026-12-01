import { useEffect } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { flushAllSavers } from '../editor/autosave';
import { bg } from '../i18n/bg';
import { useToast } from './Toast';

const HOUR = 60 * 60 * 1000;

/** Looks for a new version every hour and whenever the app comes back to the screen. */
function watchForUpdates(swUrl: string, registration: ServiceWorkerRegistration) {
  const check = async () => {
    if (registration.installing || !navigator.onLine) return;
    try {
      const resp = await fetch(swUrl, { cache: 'no-store', headers: { cache: 'no-store', 'cache-control': 'no-cache' } });
      if (resp.status === 200) await registration.update();
    } catch {
      // Offline or server unreachable: try again later.
    }
  };
  setInterval(() => void check(), HOUR);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void check();
  });
}

/**
 * Registers the service worker (offline support) and shows:
 * - "Приложението вече работи и без интернет." after the first install,
 * - "Има нова версия - Обнови" when a new version has been deployed.
 */
export function PwaStatus() {
  const toast = useToast();
  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(swUrl, registration) {
      if (registration) watchForUpdates(swUrl, registration);
    },
    onRegisterError(error) {
      console.error(error);
    },
    onOfflineReady() {
      toast({ message: bg.pwa.offlineReady });
    },
  });

  useEffect(() => {
    if (!needRefresh) return;
    toast({
      message: bg.pwa.updateAvailable,
      duration: Infinity,
      action: {
        label: bg.pwa.update,
        onClick: () => {
          // Save what is being typed, then switch to the new version (the page reloads).
          void flushAllSavers().finally(() => updateServiceWorker(true));
        },
      },
    });
  }, [needRefresh, toast, updateServiceWorker]);

  return null;
}
