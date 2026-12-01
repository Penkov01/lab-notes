/**
 * Change notifications. Every write calls `emitChange()`; live queries (useLive)
 * re-run. A BroadcastChannel forwards changes to other open windows of the app.
 */

type Listener = () => void;

const listeners = new Set<Listener>();
let scheduled = false;

const channel: BroadcastChannel | null =
  typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('lab-notes-changes');
channel?.addEventListener('message', () => notifyLocal());
// In Node (unit tests) an open channel would keep the process alive.
(channel as unknown as { unref?: () => void } | null)?.unref?.();

function notifyLocal() {
  // Batch bursts of writes into one notification.
  if (scheduled) return;
  scheduled = true;
  queueMicrotask(() => {
    scheduled = false;
    for (const fn of [...listeners]) fn();
  });
}

export function onChange(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function emitChange(): void {
  notifyLocal();
  channel?.postMessage('change');
}
