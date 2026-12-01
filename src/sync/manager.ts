import { onChange } from '../db/events';
import * as repo from '../db/repo';
import { AuthError, forgetToken, getValidToken, isSyncConfigured, loadGis, requestToken, revokeToken } from './auth';
import { DriveClient } from './drive';
import { SYNC_META_KEY, syncOnce, type SyncMeta, type SyncReport } from './engine';
import { GoogleDriveProvider } from './googleDrive';
import { AuthRequiredError, OfflineError, type SyncProvider } from './types';

export type SyncStatus = 'unconfigured' | 'off' | 'idle' | 'syncing' | 'offline' | 'needsAuth' | 'error';

export interface SyncAccount {
  email: string;
  name: string;
}

export interface SyncState {
  status: SyncStatus;
  account: SyncAccount | null;
  lastSyncAt: number | null;
  /** Conflicts found by the last sync round (for a one-time notice). */
  lastReport: SyncReport | null;
}

const ACCOUNT_KEY = 'syncAccount';
const LOCK = 'lab-notes-sync';
const AFTER_EDIT_MS = 4000;
const RETRY_MS = 60_000;

type Listener = () => void;

/**
 * Runs sync in the background: on app start, a few seconds after edits, when the
 * connection returns, when the app comes back to the screen, and on demand. One sync
 * at a time (Web Locks across windows). Never blocks editing; nothing is lost while
 * offline or signed out, because local data is the source of truth.
 */
export class SyncManager {
  private state: SyncState = { status: isSyncConfigured() ? 'off' : 'unconfigured', account: null, lastSyncAt: null, lastReport: null };
  private listeners = new Set<Listener>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private running = false;
  private again = false;
  private started = false;
  private provider: SyncProvider;

  constructor(provider?: SyncProvider) {
    this.provider =
      provider ??
      new GoogleDriveProvider(
        new DriveClient(getValidToken, async () => {
          await forgetToken();
        }),
      );
  }

  subscribe = (fn: Listener) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  getState = (): SyncState => this.state;

  private set(patch: Partial<SyncState>) {
    this.state = { ...this.state, ...patch };
    for (const fn of this.listeners) fn();
  }

  /** Loads the saved account and starts the triggers (once). */
  async start(): Promise<void> {
    if (this.started || !isSyncConfigured()) return;
    this.started = true;
    const [account, meta] = await Promise.all([repo.getMeta<SyncAccount>(ACCOUNT_KEY), repo.getMeta<SyncMeta>(SYNC_META_KEY)]);
    this.set({ account: account ?? null, lastSyncAt: meta?.lastSyncAt ?? null, status: account ? 'idle' : 'off' });

    onChange(() => {
      if (!this.state.account) return;
      if (this.running) this.again = true;
      else this.schedule(AFTER_EDIT_MS);
    });
    window.addEventListener('online', () => this.schedule(0));
    window.addEventListener('offline', () => {
      if (this.state.account && !this.running) this.set({ status: 'offline' });
    });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible' || !this.state.account) return;
      if (!this.state.lastSyncAt || Date.now() - this.state.lastSyncAt > 60_000) this.schedule(0);
    });
    if (account) {
      void loadGis().catch(() => {}); // ready for a one-tap reconnect
      this.schedule(500);
    }
  }

  private schedule(delay: number) {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.run(), delay);
  }

  /** Runs a sync round now (or right after the current one). */
  async run(): Promise<void> {
    if (!this.state.account) return;
    if (this.running) {
      this.again = true;
      return;
    }
    clearTimeout(this.timer);
    const locks = navigator.locks;
    if (locks) {
      await locks.request(LOCK, { ifAvailable: true }, async (lock) => {
        if (lock) await this.runLocked();
        else this.schedule(5000); // another window is syncing
      });
    } else {
      await this.runLocked();
    }
  }

  private async runLocked() {
    this.running = true;
    this.again = false;
    this.set({ status: 'syncing' });
    try {
      if (!navigator.onLine) throw new OfflineError();
      const report = await syncOnce(this.provider);
      const meta = await repo.getMeta<SyncMeta>(SYNC_META_KEY);
      this.set({ status: 'idle', lastSyncAt: meta?.lastSyncAt ?? Date.now(), lastReport: report });
    } catch (err) {
      if (err instanceof AuthRequiredError) this.set({ status: 'needsAuth' });
      else if (err instanceof OfflineError) this.set({ status: 'offline' });
      else {
        console.error(err);
        this.set({ status: 'error' });
        this.schedule(RETRY_MS);
      }
    } finally {
      this.running = false;
      if (this.again && this.state.status === 'idle') this.schedule(1000);
    }
  }

  /** First connection (from a tap): choose the Google account and allow access to the app's files. */
  async connect(): Promise<void> {
    await requestToken({ prompt: 'select_account' });
    await this.afterToken();
  }

  /** One-tap reconnect after the hour-long access expired. */
  async reconnect(): Promise<void> {
    await requestToken({ prompt: '', loginHint: this.state.account?.email });
    await this.afterToken();
  }

  private async afterToken() {
    const drive = new DriveClient(getValidToken);
    const user = await drive.aboutUser();
    const previous = await repo.getMeta<SyncAccount>(ACCOUNT_KEY);
    if (previous && previous.email && user.email && previous.email !== user.email) {
      // Another account: forget what was synced with the previous one (notes stay).
      await this.resetSyncState();
    }
    await repo.setMeta<SyncAccount>(ACCOUNT_KEY, user);
    this.set({ account: user, status: 'idle' });
    await this.run();
  }

  /** "Синхронизирай сега": reconnects first if needed (call from a tap). */
  async syncNow(): Promise<void> {
    if (this.state.status === 'needsAuth') return this.reconnect();
    await this.run();
  }

  /** Stops syncing with this account. Notes stay on the device and in Drive. */
  async disconnect(): Promise<void> {
    clearTimeout(this.timer);
    await revokeToken();
    await repo.setMeta(ACCOUNT_KEY, undefined);
    await this.resetSyncState();
    this.set({ status: 'off', account: null, lastSyncAt: null, lastReport: null });
  }

  private async resetSyncState() {
    await repo.setMeta(SYNC_META_KEY, undefined);
    await repo.clearSyncBases();
  }
}

export const syncManager = new SyncManager();

export { AuthError };
