import type { JSONContent } from '@tiptap/core';

export type SaveStatus = 'idle' | 'dirty' | 'saving' | 'saved' | 'error';

/** Anything with toJSON(): a ProseMirror document node (immutable, cheap to keep). */
export interface DocSnapshot {
  toJSON(): JSONContent;
}

interface RecentSave {
  content: JSONContent;
  at: number;
}

/**
 * Content handed to the saver in this session, per tab. When the editor of a tab is
 * re-opened before the database read reflects the last save, it starts from this.
 */
const recent = new Map<string, RecentSave>();

/** Savers of the open editors and saves still in progress (flushed before an app update). */
const active = new Set<{ flush: () => Promise<void> }>();
const inflight = new Set<Promise<void>>();

/** Saves everything that is still pending in any open editor. */
export async function flushAllSavers(): Promise<void> {
  await Promise.all([...[...active].map((s) => s.flush()), ...inflight]);
}

/** Starting content for a tab: the session's latest content if it is newer than the stored one. */
export function initialContent(
  tabId: string,
  stored: JSONContent | null,
  storedAt: number | null,
): JSONContent | null {
  const r = recent.get(tabId);
  return r && r.at > (storedAt ?? 0) ? r.content : stored;
}

export interface AutosaverOptions {
  tabId: string;
  /**
   * Stores the content. `basedOn` is the stored version the editor started from; returns
   * the new stored version (contentUpdatedAt).
   */
  save: (content: JSONContent, basedOn: number | null) => Promise<number | null | void>;
  /** Stored version shown when the editor opened. */
  initialVersion?: number | null;
  onStatus: (status: SaveStatus) => void;
  delayMs?: number;
  retryMs?: number;
  now?: () => number;
}

/**
 * Debounced autosave. `change()` on every edit (cheap: keeps a reference only),
 * `flush()` on blur / page hide / unmount. Saves run one at a time, in order;
 * a failed save keeps the content and retries, so nothing is lost.
 */
export function createAutosaver({
  tabId,
  save,
  initialVersion = null,
  onStatus,
  delayMs = 700,
  retryMs = 3000,
  now = Date.now,
}: AutosaverOptions) {
  let pending: DocSnapshot | null = null;
  let version: number | null = initialVersion;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let chain: Promise<void> = Promise.resolve();

  const flush = (): Promise<void> => {
    clearTimeout(timer);
    timer = undefined;
    const doc = pending;
    if (!doc) return chain;
    pending = null;
    const content = doc.toJSON();
    recent.set(tabId, { content, at: now() });
    onStatus('saving');
    const run = chain.then(async () => {
      try {
        version = (await save(content, version)) ?? version;
        if (!pending) onStatus('saved');
      } catch (err) {
        console.error(err);
        if (!pending) pending = doc;
        onStatus('error');
        clearTimeout(timer);
        timer = setTimeout(() => void flush(), retryMs);
      }
    });
    chain = run;
    inflight.add(run);
    void run.finally(() => inflight.delete(run));
    return run;
  };

  const saver = {
    change(doc: DocSnapshot) {
      pending = doc;
      onStatus('dirty');
      clearTimeout(timer);
      timer = setTimeout(() => void flush(), delayMs);
    },
    flush,
    hasPending: () => pending !== null,
    /** The stored version of the note the editor currently shows. */
    version: () => version,
    /** The editor now shows a version saved elsewhere. */
    showVersion: (v: number | null) => {
      version = v;
    },
    /** Stops tracking this saver (editor closed); a save in progress still completes. */
    dispose: () => {
      active.delete(saver);
    },
  };
  active.add(saver);
  return saver;
}
