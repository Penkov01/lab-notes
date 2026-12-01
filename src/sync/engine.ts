import { toAnalyzer, toAttachment, toTab } from '../backup/validate';
import * as repo from '../db/repo';
import type { Analyzer, Attachment, BaseRecord, Id, SyncBase, Tab } from '../db/types';
import { downloadName } from '../lib/attachments';
import { docToText, sanitizeDoc } from '../lib/richtext';
import { baseFields, mergeRecord, sameRecord } from './merge';
import type { Group, RemoteFile, SyncProvider } from './types';

export const GROUP_FORMAT = 'lab-notes-sync';
const GROUP_VERSION = 1;

/** Sync bookkeeping kept on this device (meta store). */
export interface SyncMeta {
  /** Remote file versions seen at the last successful sync, by analyzer id. */
  files: Record<string, RemoteFile>;
  lastSyncAt: number | null;
}

export const SYNC_META_KEY = 'syncMeta';

export interface SyncReport {
  pulled: number;
  pushed: number;
  conflicts: number;
  filesUp: number;
  filesDown: number;
}

function parseGroup(raw: unknown, analyzerId: string): Group | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (r.format !== GROUP_FORMAT) return null;
  const list = <T>(v: unknown, fn: (x: unknown) => T | null) =>
    Array.isArray(v) ? v.map(fn).filter((x): x is T => x !== null) : [];
  const analyzer = toAnalyzer(r.analyzer);
  // The plain-text copy is not uploaded: recompute it (and clean links) from the content.
  const withText = (t: Tab): Tab => {
    const content = t.content ? sanitizeDoc(t.content) : null;
    const history = t.history?.map((v) => {
      const c = v.content ? sanitizeDoc(v.content) : null;
      return { ...v, content: c, text: docToText(c) };
    });
    return { ...t, content, text: docToText(content), ...(history && { history }) };
  };
  return {
    analyzer: analyzer && analyzer.id === analyzerId ? analyzer : null,
    tabs: list(r.tabs, toTab)
      .filter((t) => t.analyzerId === analyzerId)
      .map(withText),
    attachments: list(r.attachments, toAttachment).filter((a) => a.analyzerId === analyzerId),
  };
}

function serializeGroup(analyzerId: string, g: Group) {
  // Plain-text copies are derived data: the other device recomputes them.
  const tabs = g.tabs.map((t) => ({ ...t, text: '' }));
  return { format: GROUP_FORMAT, version: GROUP_VERSION, analyzerId, analyzer: g.analyzer, tabs, attachments: g.attachments };
}

const byId = <T extends { id: Id }>(xs: T[]) => new Map(xs.map((x) => [x.id, x]));

/**
 * One sync round (the caller makes sure only one runs at a time):
 * 1. list remote analyzer files; download the ones that changed since the last sync;
 * 2. merge record by record (analyzer, each tab, each attachment);
 * 3. upload missing attachment files, then the analyzer files that changed;
 * 4. store merged records locally (never over an edit made during the sync);
 * 5. download attachment files this device does not have yet.
 */
export async function syncOnce(provider: SyncProvider, now: () => number = Date.now): Promise<SyncReport> {
  const report: SyncReport = { pulled: 0, pushed: 0, conflicts: 0, filesUp: 0, filesDown: 0 };
  await provider.prepare();
  const meta: SyncMeta = (await repo.getMeta<SyncMeta>(SYNC_META_KEY)) ?? { files: {}, lastSyncAt: null };
  const remoteFiles = await provider.listGroups();
  const local = await repo.readSnapshot();
  const bases = await repo.getSyncBases();

  // Local records grouped by analyzer.
  const groupIds = new Set<string>(remoteFiles.keys());
  const localGroups = new Map<string, Group>();
  const groupOf = (id: string) => {
    groupIds.add(id);
    let g = localGroups.get(id);
    if (!g) localGroups.set(id, (g = { analyzer: null, tabs: [], attachments: [] }));
    return g;
  };
  for (const a of local.analyzers) groupOf(a.id).analyzer = a;
  for (const t of local.tabs) groupOf(t.analyzerId).tabs.push(t);
  for (const f of local.attachments) groupOf(f.analyzerId).attachments.push(f);

  const expected = new Map<Id, number | undefined>();
  const toWrite = { analyzers: [] as Analyzer[], tabs: [] as Tab[], attachments: [] as Attachment[] };
  const merged = new Map<string, Group>();
  const push = new Set<string>();
  const newFiles: Record<string, RemoteFile> = {};
  const changedSinceSync = (r: BaseRecord) => bases.get(r.id)?.updatedAt !== r.updatedAt;

  for (const gid of groupIds) {
    const mine = localGroups.get(gid) ?? { analyzer: null, tabs: [], attachments: [] };
    const file = remoteFiles.get(gid);
    const seen = meta.files[gid];
    const remoteChanged = file && (!seen || seen.id !== file.id || seen.version !== file.version);
    let theirs: Group | null = null;
    if (file && remoteChanged) {
      theirs = parseGroup(await provider.readGroup(file), gid);
      report.pulled++;
    }

    if (!theirs) {
      // Nothing new remotely: upload if this device has changes (or the file is missing).
      merged.set(gid, mine);
      const records: BaseRecord[] = [...(mine.analyzer ? [mine.analyzer] : []), ...mine.tabs, ...mine.attachments];
      if (!file ? records.length > 0 : records.some(changedSinceSync)) push.add(gid);
      if (file) newFiles[gid] = file;
      continue;
    }

    // Merge record by record.
    const out: Group = { analyzer: null, tabs: [], attachments: [] };
    let pushGroup = false;
    const take = <T extends Analyzer | Tab | Attachment>(
      kind: 'analyzer' | 'tab' | 'attachment',
      target: T[],
      l: T | undefined,
      r: T | undefined,
    ): T => {
      const { record, conflict } = mergeRecord(kind, l, r, bases.get((l ?? r)!.id), now());
      if (conflict) report.conflicts++;
      const same = (a: T, b: T) => a.updatedAt === b.updatedAt && sameRecord(kind, a, b);
      if (!l || !same(record, l)) {
        expected.set(record.id, l?.updatedAt);
        target.push(record);
      }
      if (!r || !same(record, r)) pushGroup = true;
      return record;
    };

    if (mine.analyzer || theirs.analyzer) {
      out.analyzer = take('analyzer', toWrite.analyzers, mine.analyzer ?? undefined, theirs.analyzer ?? undefined);
    }
    const lt = byId(mine.tabs);
    const rt = byId(theirs.tabs);
    for (const id of new Set([...lt.keys(), ...rt.keys()])) out.tabs.push(take('tab', toWrite.tabs, lt.get(id), rt.get(id)));
    const la = byId(mine.attachments);
    const ra = byId(theirs.attachments);
    for (const id of new Set([...la.keys(), ...ra.keys()])) {
      out.attachments.push(take('attachment', toWrite.attachments, la.get(id), ra.get(id)));
    }
    merged.set(gid, out);
    if (pushGroup) push.add(gid);
    else newFiles[gid] = file!;
  }

  // Attachment files: upload what the remote is missing before the records that point to them.
  const remoteBlobs = await provider.listBlobs();
  const haveBlobs = await repo.blobIds();
  const allAttachments = [...merged.values()].flatMap((g) => g.attachments);
  for (const a of allAttachments) {
    const remoteId = remoteBlobs.get(a.id);
    if (a.purged) {
      if (remoteId) await provider.deleteBlob(remoteId);
      continue;
    }
    if (!remoteId && haveBlobs.has(a.id)) {
      const blob = await repo.getAttachmentBlob(a.id);
      if (blob) {
        remoteBlobs.set(a.id, await provider.writeBlob(a.id, downloadName(a.name, a.mime), blob));
        report.filesUp++;
      }
    }
  }

  for (const gid of push) {
    const g = merged.get(gid)!;
    newFiles[gid] = await provider.writeGroup(gid, remoteFiles.get(gid), serializeGroup(gid, g));
    report.pushed++;
  }

  // Store merged records locally; skip anything edited meanwhile (it will sync next time).
  const skipped = await repo.applySync({ ...toWrite, expected });

  // Remember what is now in sync. Groups with skipped records are re-checked next time.
  const newBases: SyncBase[] = [];
  const files: Record<string, RemoteFile> = { ...meta.files };
  for (const [gid, g] of merged) {
    const records: (readonly [kind: 'analyzer' | 'tab' | 'attachment', r: Analyzer | Tab | Attachment])[] = [
      ...(g.analyzer ? [['analyzer', g.analyzer] as const] : []),
      ...g.tabs.map((t) => ['tab', t] as const),
      ...g.attachments.map((f) => ['attachment', f] as const),
    ];
    if (records.some(([, r]) => skipped.has(r.id))) {
      delete files[gid];
      continue;
    }
    if (newFiles[gid]) files[gid] = newFiles[gid];
    for (const [kind, r] of records) {
      newBases.push({
        id: r.id,
        updatedAt: r.updatedAt,
        contentUpdatedAt: kind === 'tab' ? ((r as Tab).contentUpdatedAt ?? null) : null,
        fields: baseFields(kind, r),
      });
    }
  }
  await repo.setSyncBases(newBases);

  // Download files this device does not have yet.
  for (const a of allAttachments) {
    if (a.purged || haveBlobs.has(a.id)) continue;
    const remoteId = remoteBlobs.get(a.id);
    if (!remoteId) continue; // the other device has not uploaded it yet
    await repo.putBlobIfMissing(a.id, new Blob([await provider.readBlob(remoteId)], { type: a.mime }));
    report.filesDown++;
  }

  await repo.setMeta<SyncMeta>(SYNC_META_KEY, { files, lastSyncAt: now() });
  return report;
}
