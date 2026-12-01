import type { JSONContent } from '@tiptap/core';
import { bg } from '../i18n/bg';
import { DEFAULT_ANALYZER_COLOR, DEFAULT_TAB_COLORS, PALETTE, normalizeHex } from '../lib/color';
import { newId } from '../lib/ids';
import { byOrder, nextOrder, planMove } from '../lib/order';
import { buildDoc, docToText, sanitizeDoc } from '../lib/richtext';
import { mergeHistory } from '../sync/merge';
import { getDB } from './db';
import { emitChange } from './events';
import type {
  Analyzer,
  AnalyzerInput,
  Attachment,
  AttachmentKind,
  BaseRecord,
  Id,
  MetaRecord,
  Settings,
  SyncBase,
  Tab,
  TabInput,
  TabScope,
  TemplateTab,
} from './types';

export const TRASH_DAYS = 30;
export const TRASH_MS = TRASH_DAYS * 24 * 60 * 60 * 1000;

const now = () => Date.now();
const isLive = (r: BaseRecord) => r.deletedAt === null;

function requireName(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) throw new Error('Name must not be empty');
  return trimmed;
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

const SETTINGS_KEY = 'settings';

/** Default template: the six standard tabs (stable ids so lists do not re-key). */
export function defaultTemplateTabs(): TemplateTab[] {
  return bg.tabs.defaults.map((name, i) => ({ id: `default-${i}`, name, color: DEFAULT_TAB_COLORS[i] ?? null }));
}

export function defaultSettings(): Settings {
  return { theme: 'system', templateTabs: defaultTemplateTabs() };
}

export async function getSettings(): Promise<Settings> {
  const db = await getDB();
  const rec = (await db.get('meta', SETTINGS_KEY)) as MetaRecord<Partial<Settings>> | undefined;
  return { ...defaultSettings(), ...rec?.value };
}

export async function updateSettings(patch: Partial<Settings>): Promise<Settings> {
  const db = await getDB();
  const tx = db.transaction('meta', 'readwrite');
  const rec = (await tx.store.get(SETTINGS_KEY)) as MetaRecord<Partial<Settings>> | undefined;
  const value: Settings = { ...defaultSettings(), ...rec?.value, ...patch, updatedAt: now() };
  await Promise.all([tx.store.put({ key: SETTINGS_KEY, value }), tx.done]);
  emitChange();
  return value;
}

// ---------------------------------------------------------------------------
// Analyzers
// ---------------------------------------------------------------------------

export async function listAnalyzers(): Promise<Analyzer[]> {
  const db = await getDB();
  return (await db.getAll('analyzers')).filter(isLive).sort(byOrder);
}

export async function getAnalyzer(id: Id): Promise<Analyzer | undefined> {
  const db = await getDB();
  return db.get('analyzers', id);
}

interface NewTab extends TabInput {
  content: JSONContent | null;
}

async function insertAnalyzer(input: AnalyzerInput, tabs: NewTab[]): Promise<Analyzer> {
  const name = requireName(input.name);
  const db = await getDB();
  const tx = db.transaction(['analyzers', 'tabs'], 'readwrite');
  const analyzers = tx.objectStore('analyzers');
  const all = await analyzers.getAll();
  const t = now();
  const analyzer: Analyzer = {
    id: newId(),
    name,
    model: input.model.trim(),
    description: input.description.trim(),
    color: normalizeHex(input.color) ?? DEFAULT_ANALYZER_COLOR,
    order: nextOrder(all.filter(isLive)),
    createdAt: t,
    updatedAt: t,
    deletedAt: null,
  };
  const writes: Promise<unknown>[] = [analyzers.put(analyzer)];
  tabs.forEach((tab, i) => {
    const content = tab.content ? sanitizeDoc(tab.content) : null;
    const record: Tab = {
      id: newId(),
      analyzerId: analyzer.id,
      name: requireName(tab.name),
      color: normalizeHex(tab.color),
      order: i,
      content,
      text: docToText(content),
      contentUpdatedAt: content ? t : null,
      createdAt: t,
      updatedAt: t,
      deletedAt: null,
    };
    writes.push(tx.objectStore('tabs').put(record));
  });
  await Promise.all([...writes, tx.done]);
  emitChange();
  return analyzer;
}

/** Creates an analyzer with the template tabs from Settings. */
export async function createAnalyzer(input: AnalyzerInput): Promise<Analyzer> {
  const { templateTabs } = await getSettings();
  return insertAnalyzer(
    input,
    templateTabs.map((t) => ({ name: t.name, color: t.color, content: null })),
  );
}

/** Creates the optional sample analyzer with example notes. */
export async function createSampleAnalyzer(): Promise<Analyzer> {
  const teal = PALETTE.find((c) => c.key === 'teal')!.hex;
  return insertAnalyzer(
    { name: bg.sample.name, model: bg.sample.model, description: bg.sample.description, color: teal },
    bg.sample.tabs.map((t, i) => ({
      name: t.name,
      color: DEFAULT_TAB_COLORS[i] ?? null,
      content: buildDoc(t.blocks),
    })),
  );
}

export async function updateAnalyzer(id: Id, patch: Partial<AnalyzerInput>): Promise<Analyzer> {
  const db = await getDB();
  const tx = db.transaction('analyzers', 'readwrite');
  const a = await tx.store.get(id);
  if (!a) throw new Error(`Analyzer ${id} not found`);
  const next: Analyzer = {
    ...a,
    ...(patch.name !== undefined && { name: requireName(patch.name) }),
    ...(patch.model !== undefined && { model: patch.model.trim() }),
    ...(patch.description !== undefined && { description: patch.description.trim() }),
    ...(patch.color !== undefined && { color: normalizeHex(patch.color) ?? a.color }),
    updatedAt: now(),
  };
  await Promise.all([tx.store.put(next), tx.done]);
  emitChange();
  return next;
}

/** Moves an analyzer to position `toIndex` in the (live) list. */
export async function moveAnalyzer(id: Id, toIndex: number): Promise<void> {
  const db = await getDB();
  const tx = db.transaction('analyzers', 'readwrite');
  const sorted = (await tx.store.getAll()).filter(isLive).sort(byOrder);
  const t = now();
  const writes = planMove(sorted, id, toIndex).map(({ item, order }) =>
    tx.store.put({ ...item, order, updatedAt: t }),
  );
  await Promise.all([...writes, tx.done]);
  if (writes.length) emitChange();
}

/** Moves the analyzer and its tabs to the trash. */
export async function deleteAnalyzer(id: Id): Promise<void> {
  const db = await getDB();
  const tx = db.transaction(['analyzers', 'tabs'], 'readwrite');
  const a = await tx.objectStore('analyzers').get(id);
  if (!a || !isLive(a)) return;
  const t = now();
  const tabs = await tx.objectStore('tabs').index('analyzerId').getAll(id);
  await Promise.all([
    tx.objectStore('analyzers').put({ ...a, deletedAt: t, updatedAt: t }),
    ...tabs
      .filter(isLive)
      .map((tab) => tx.objectStore('tabs').put({ ...tab, deletedAt: t, updatedAt: t, deletedWithAnalyzer: true })),
    tx.done,
  ]);
  emitChange();
}

/** Restores an analyzer from the trash, together with the tabs deleted with it. */
export async function restoreAnalyzer(id: Id): Promise<void> {
  const db = await getDB();
  const tx = db.transaction(['analyzers', 'tabs'], 'readwrite');
  const a = await tx.objectStore('analyzers').get(id);
  if (!a || isLive(a) || a.purged) return;
  const t = now();
  const tabs = await tx.objectStore('tabs').index('analyzerId').getAll(id);
  await Promise.all([
    tx.objectStore('analyzers').put({ ...a, deletedAt: null, updatedAt: t }),
    ...tabs
      .filter((tab) => tab.deletedWithAnalyzer && !tab.purged)
      .map((tab) =>
        tx.objectStore('tabs').put({ ...tab, deletedAt: null, deletedWithAnalyzer: false, updatedAt: t }),
      ),
    tx.done,
  ]);
  emitChange();
}

// ---------------------------------------------------------------------------
// Tabs
// ---------------------------------------------------------------------------

export async function listTabs(analyzerId: Id): Promise<Tab[]> {
  const db = await getDB();
  return (await db.getAllFromIndex('tabs', 'analyzerId', analyzerId)).filter(isLive).sort(byOrder);
}

export async function getTab(id: Id): Promise<Tab | undefined> {
  const db = await getDB();
  return db.get('tabs', id);
}

/**
 * Adds a tab to one analyzer, or an independent copy to every analyzer.
 * Returns the created tabs (the first one belongs to `analyzerId`).
 */
export async function createTab(analyzerId: Id, input: TabInput, scope: TabScope): Promise<Tab[]> {
  const name = requireName(input.name);
  const db = await getDB();
  const tx = db.transaction(['analyzers', 'tabs'], 'readwrite');
  const live = (await tx.objectStore('analyzers').getAll()).filter(isLive).sort(byOrder);
  if (!live.some((a) => a.id === analyzerId)) throw new Error(`Analyzer ${analyzerId} not found`);
  const targets = scope === 'all' ? [analyzerId, ...live.map((a) => a.id).filter((x) => x !== analyzerId)] : [analyzerId];
  const t = now();
  const created: Tab[] = [];
  for (const aId of targets) {
    const existing = (await tx.objectStore('tabs').index('analyzerId').getAll(aId)).filter(isLive);
    created.push({
      id: newId(),
      analyzerId: aId,
      name,
      color: normalizeHex(input.color),
      order: nextOrder(existing),
      content: null,
      text: '',
      contentUpdatedAt: null,
      createdAt: t,
      updatedAt: t,
      deletedAt: null,
    });
  }
  await Promise.all([...created.map((tab) => tx.objectStore('tabs').put(tab)), tx.done]);
  emitChange();
  return created;
}

export async function updateTab(id: Id, patch: Partial<TabInput>): Promise<Tab> {
  const db = await getDB();
  const tx = db.transaction('tabs', 'readwrite');
  const tab = await tx.store.get(id);
  if (!tab) throw new Error(`Tab ${id} not found`);
  const next: Tab = {
    ...tab,
    ...(patch.name !== undefined && { name: requireName(patch.name) }),
    ...(patch.color !== undefined && { color: normalizeHex(patch.color) }),
    updatedAt: now(),
  };
  await Promise.all([tx.store.put(next), tx.done]);
  emitChange();
  return next;
}

/**
 * Saves the note of a tab (TipTap JSON) and its plain-text copy for search.
 * `basedOn` is the version the editor started from: if the stored note changed meanwhile
 * (sync, another window), that version is kept in "Предишни версии" instead of being lost.
 */
export async function updateTabContent(id: Id, content: JSONContent, basedOn?: number | null): Promise<Tab> {
  const clean = sanitizeDoc(content);
  const db = await getDB();
  const tx = db.transaction('tabs', 'readwrite');
  const tab = await tx.store.get(id);
  if (!tab) throw new Error(`Tab ${id} not found`);
  const t = Math.max(now(), (tab.contentUpdatedAt ?? 0) + 1);
  let history = tab.history;
  if (basedOn !== undefined && (tab.contentUpdatedAt ?? null) !== basedOn && tab.text.trim()) {
    history = mergeHistory(
      [{ content: tab.content, text: tab.text, contentUpdatedAt: tab.contentUpdatedAt ?? tab.updatedAt, keptAt: t }],
      tab.history,
    );
  }
  const next: Tab = {
    ...tab,
    content: clean,
    text: docToText(clean),
    contentUpdatedAt: t,
    updatedAt: t,
    ...(history && { history }),
  };
  await Promise.all([tx.store.put(next), tx.done]);
  emitChange();
  return next;
}

export async function moveTab(id: Id, toIndex: number): Promise<void> {
  const db = await getDB();
  const tx = db.transaction('tabs', 'readwrite');
  const tab = await tx.store.get(id);
  if (!tab) return;
  const sorted = (await tx.store.index('analyzerId').getAll(tab.analyzerId)).filter(isLive).sort(byOrder);
  const t = now();
  const writes = planMove(sorted, id, toIndex).map(({ item, order }) =>
    tx.store.put({ ...item, order, updatedAt: t }),
  );
  await Promise.all([...writes, tx.done]);
  if (writes.length) emitChange();
}

export async function deleteTab(id: Id): Promise<void> {
  const db = await getDB();
  const tx = db.transaction('tabs', 'readwrite');
  const tab = await tx.store.get(id);
  if (!tab || !isLive(tab)) return;
  const t = now();
  await Promise.all([tx.store.put({ ...tab, deletedAt: t, updatedAt: t, deletedWithAnalyzer: false }), tx.done]);
  emitChange();
}

/** Restores a tab; if its analyzer is in the trash, the analyzer comes back too. */
export async function restoreTab(id: Id): Promise<void> {
  const db = await getDB();
  const tx = db.transaction(['analyzers', 'tabs'], 'readwrite');
  const tab = await tx.objectStore('tabs').get(id);
  if (!tab || isLive(tab) || tab.purged) return;
  const a = await tx.objectStore('analyzers').get(tab.analyzerId);
  if (!a || a.purged) return;
  const t = now();
  const writes: Promise<unknown>[] = [
    tx.objectStore('tabs').put({ ...tab, deletedAt: null, deletedWithAnalyzer: false, updatedAt: t }),
  ];
  if (!isLive(a)) writes.push(tx.objectStore('analyzers').put({ ...a, deletedAt: null, updatedAt: t }));
  await Promise.all([...writes, tx.done]);
  emitChange();
}

// ---------------------------------------------------------------------------
// Attachments
// ---------------------------------------------------------------------------

const byCreated = (a: Attachment, b: Attachment) => a.createdAt - b.createdAt;

export async function listAttachments(tabId: Id): Promise<Attachment[]> {
  const db = await getDB();
  return (await db.getAllFromIndex('attachments', 'tabId', tabId)).filter(isLive).sort(byCreated);
}

export async function getAttachment(id: Id): Promise<Attachment | undefined> {
  const db = await getDB();
  return db.get('attachments', id);
}

/** The stored file of an attachment. */
export async function getAttachmentBlob(id: Id): Promise<Blob | undefined> {
  const db = await getDB();
  return (await db.get('blobs', id))?.blob;
}

export async function getThumb(id: Id): Promise<Blob | undefined> {
  const db = await getDB();
  return (await db.get('thumbs', id))?.blob;
}

/** Stores a (re)generated thumbnail. Derived data: no change notification. */
export async function putThumb(id: Id, blob: Blob): Promise<void> {
  const db = await getDB();
  await db.put('thumbs', { id, blob });
}

export interface NewAttachment {
  blob: Blob;
  mime: string;
  kind: AttachmentKind;
  name: string;
  width: number | null;
  height: number | null;
  pageCount: number | null;
  thumb: Blob | null;
}

/** Adds a file to a tab: metadata, file and thumbnail are written in one transaction. */
export async function addAttachment(tabId: Id, file: NewAttachment): Promise<Attachment> {
  const name = requireName(file.name);
  const db = await getDB();
  const tx = db.transaction(['tabs', 'attachments', 'blobs', 'thumbs'], 'readwrite');
  const tab = await tx.objectStore('tabs').get(tabId);
  if (!tab || !isLive(tab)) throw new Error(`Tab ${tabId} not found`);
  const t = now();
  const attachment: Attachment = {
    id: newId(),
    tabId,
    analyzerId: tab.analyzerId,
    name,
    mime: file.mime,
    kind: file.kind,
    size: file.blob.size,
    width: file.width,
    height: file.height,
    pageCount: file.pageCount,
    createdAt: t,
    updatedAt: t,
    deletedAt: null,
  };
  const writes: Promise<unknown>[] = [
    tx.objectStore('attachments').put(attachment),
    tx.objectStore('blobs').put({ id: attachment.id, blob: file.blob }),
  ];
  if (file.thumb) writes.push(tx.objectStore('thumbs').put({ id: attachment.id, blob: file.thumb }));
  await Promise.all([...writes, tx.done]);
  emitChange();
  return attachment;
}

/** Renaming changes only the metadata; the file itself is immutable. */
export async function renameAttachment(id: Id, name: string): Promise<Attachment> {
  const clean = requireName(name);
  const db = await getDB();
  const tx = db.transaction('attachments', 'readwrite');
  const a = await tx.store.get(id);
  if (!a) throw new Error(`Attachment ${id} not found`);
  const next: Attachment = { ...a, name: clean, updatedAt: now() };
  await Promise.all([tx.store.put(next), tx.done]);
  emitChange();
  return next;
}

export async function deleteAttachment(id: Id): Promise<void> {
  const db = await getDB();
  const tx = db.transaction('attachments', 'readwrite');
  const a = await tx.store.get(id);
  if (!a || !isLive(a)) return;
  const t = now();
  await Promise.all([tx.store.put({ ...a, deletedAt: t, updatedAt: t }), tx.done]);
  emitChange();
}

/** Restores an attachment; its tab and analyzer come back too if they are in the trash. */
export async function restoreAttachment(id: Id): Promise<void> {
  const db = await getDB();
  const tx = db.transaction(['analyzers', 'tabs', 'attachments'], 'readwrite');
  const att = await tx.objectStore('attachments').get(id);
  if (!att || isLive(att) || att.purged) return;
  const tab = await tx.objectStore('tabs').get(att.tabId);
  const analyzer = tab && (await tx.objectStore('analyzers').get(tab.analyzerId));
  if (!tab || tab.purged || !analyzer || analyzer.purged) return;
  const t = now();
  const writes: Promise<unknown>[] = [
    tx.objectStore('attachments').put({ ...att, deletedAt: null, updatedAt: t }),
  ];
  if (!isLive(tab)) {
    writes.push(tx.objectStore('tabs').put({ ...tab, deletedAt: null, deletedWithAnalyzer: false, updatedAt: t }));
  }
  if (!isLive(analyzer)) writes.push(tx.objectStore('analyzers').put({ ...analyzer, deletedAt: null, updatedAt: t }));
  await Promise.all([...writes, tx.done]);
  emitChange();
}

// ---------------------------------------------------------------------------
// Trash
// ---------------------------------------------------------------------------

export interface TrashedAnalyzer {
  kind: 'analyzer';
  analyzer: Analyzer;
  tabCount: number;
  fileCount: number;
}

export interface TrashedTab {
  kind: 'tab';
  tab: Tab;
  analyzerName: string;
  fileCount: number;
}

export interface TrashedAttachment {
  kind: 'attachment';
  attachment: Attachment;
  tabName: string;
  analyzerName: string;
}

export type TrashItem = TrashedAnalyzer | TrashedTab | TrashedAttachment;

const inTrash = (r: BaseRecord) => r.deletedAt !== null && !r.purged;

export function trashRecord(item: TrashItem): Analyzer | Tab | Attachment {
  return item.kind === 'analyzer' ? item.analyzer : item.kind === 'tab' ? item.tab : item.attachment;
}

/** Items in the trash, most recently deleted first. */
export async function listTrash(): Promise<TrashItem[]> {
  const db = await getDB();
  const tx = db.transaction(['analyzers', 'tabs', 'attachments']);
  const [analyzers, tabs, attachments] = await Promise.all([
    tx.objectStore('analyzers').getAll(),
    tx.objectStore('tabs').getAll(),
    tx.objectStore('attachments').getAll(),
  ]);
  const analyzerById = new Map(analyzers.map((a) => [a.id, a]));
  const tabById = new Map(tabs.map((t) => [t.id, t]));
  const liveFiles = (tabId: Id) => attachments.filter((f) => f.tabId === tabId && isLive(f)).length;
  const items: TrashItem[] = [];

  for (const a of analyzers.filter(inTrash)) {
    const its = tabs.filter((t) => t.analyzerId === a.id && t.deletedWithAnalyzer && inTrash(t));
    items.push({
      kind: 'analyzer',
      analyzer: a,
      tabCount: its.length,
      fileCount: its.reduce((n, t) => n + liveFiles(t.id), 0),
    });
  }
  for (const tab of tabs.filter(inTrash)) {
    const a = analyzerById.get(tab.analyzerId);
    if (!a || a.purged) continue;
    // Tabs deleted together with their analyzer are shown as part of it (while it is in the trash).
    if (tab.deletedWithAnalyzer && !isLive(a)) continue;
    items.push({ kind: 'tab', tab, analyzerName: a.name, fileCount: liveFiles(tab.id) });
  }
  for (const att of attachments.filter(inTrash)) {
    const tab = tabById.get(att.tabId);
    const a = tab && analyzerById.get(tab.analyzerId);
    if (!tab || tab.purged || !a || a.purged) continue;
    items.push({ kind: 'attachment', attachment: att, tabName: tab.name, analyzerName: a.name });
  }
  return items.sort((x, y) => trashRecord(y).deletedAt! - trashRecord(x).deletedAt!);
}

function purgedAnalyzer(a: Analyzer, t: number): Analyzer {
  return { ...a, name: '', model: '', description: '', purged: true, deletedAt: a.deletedAt ?? t, updatedAt: t };
}

function purgedTab(tab: Tab, t: number): Tab {
  return {
    ...tab,
    name: '',
    color: null,
    content: null,
    text: '',
    purged: true,
    deletedAt: tab.deletedAt ?? t,
    updatedAt: t,
  };
}

function purgedAttachment(att: Attachment, t: number): Attachment {
  return {
    ...att,
    name: '',
    size: 0,
    width: null,
    height: null,
    pageCount: null,
    purged: true,
    deletedAt: att.deletedAt ?? t,
    updatedAt: t,
  };
}

/**
 * Removes content of trash items. `shouldPurge` picks the records; tombstones stay.
 * Purging an analyzer purges all its tabs; purging a tab purges its files.
 */
async function purgeWhere(shouldPurge: (r: BaseRecord) => boolean): Promise<number> {
  const db = await getDB();
  const tx = db.transaction(['analyzers', 'tabs', 'attachments', 'blobs', 'thumbs'], 'readwrite');
  const [analyzers, tabs, attachments] = await Promise.all([
    tx.objectStore('analyzers').getAll(),
    tx.objectStore('tabs').getAll(),
    tx.objectStore('attachments').getAll(),
  ]);
  const t = now();
  const purgedAnalyzers = new Set<Id>();
  const purgedTabs = new Set<Id>();
  const writes: Promise<unknown>[] = [];
  let count = 0;
  for (const a of analyzers) {
    if (inTrash(a) && shouldPurge(a)) {
      purgedAnalyzers.add(a.id);
      writes.push(tx.objectStore('analyzers').put(purgedAnalyzer(a, t)));
      count++;
    }
  }
  for (const tab of tabs) {
    if (tab.purged) {
      purgedTabs.add(tab.id);
      continue;
    }
    if (purgedAnalyzers.has(tab.analyzerId) || (inTrash(tab) && !tab.deletedWithAnalyzer && shouldPurge(tab))) {
      purgedTabs.add(tab.id);
      writes.push(tx.objectStore('tabs').put(purgedTab(tab, t)));
      count++;
    }
  }
  for (const att of attachments) {
    if (att.purged) continue;
    if (purgedTabs.has(att.tabId) || (inTrash(att) && shouldPurge(att))) {
      writes.push(
        tx.objectStore('attachments').put(purgedAttachment(att, t)),
        tx.objectStore('blobs').delete(att.id),
        tx.objectStore('thumbs').delete(att.id),
      );
      count++;
    }
  }
  await Promise.all([...writes, tx.done]);
  if (count) emitChange();
  return count;
}

/** Purges everything that has been in the trash for 30 days or more. */
export function purgeExpired(at: number = now()): Promise<number> {
  return purgeWhere((r) => at - r.deletedAt! >= TRASH_MS);
}

export function purgeNow(id: Id): Promise<number> {
  return purgeWhere((r) => r.id === id);
}

export function emptyTrash(): Promise<number> {
  return purgeWhere(() => true);
}

export function daysLeftInTrash(deletedAt: number, at: number = now()): number {
  return Math.max(0, Math.ceil((deletedAt + TRASH_MS - at) / (24 * 60 * 60 * 1000)));
}

// ---------------------------------------------------------------------------
// Backup state and snapshots (export / restore)
// ---------------------------------------------------------------------------

const BACKUP_KEY = 'backup';

export interface BackupState {
  lastBackupAt: number | null;
}

export async function getBackupState(): Promise<BackupState> {
  const db = await getDB();
  const rec = (await db.get('meta', BACKUP_KEY)) as MetaRecord<BackupState> | undefined;
  return { lastBackupAt: rec?.value.lastBackupAt ?? null };
}

export async function markBackupDone(at: number = now()): Promise<void> {
  const db = await getDB();
  await db.put('meta', { key: BACKUP_KEY, value: { lastBackupAt: at } });
  emitChange();
}

/** Earliest time any analyzer was created (null when there is no data yet). */
export async function firstDataAt(): Promise<number | null> {
  const db = await getDB();
  const all = (await db.getAll('analyzers')).filter((a) => !a.purged);
  return all.length ? Math.min(...all.map((a) => a.createdAt)) : null;
}

/** Every record, including the trash and tombstones (so a restore also restores deletions). */
export interface Snapshot {
  analyzers: Analyzer[];
  tabs: Tab[];
  attachments: Attachment[];
  settings: Settings | null;
}

export async function readSnapshot(): Promise<Snapshot> {
  const db = await getDB();
  const tx = db.transaction(['analyzers', 'tabs', 'attachments', 'meta']);
  const [analyzers, tabs, attachments, settings] = await Promise.all([
    tx.objectStore('analyzers').getAll(),
    tx.objectStore('tabs').getAll(),
    tx.objectStore('attachments').getAll(),
    tx.objectStore('meta').get(SETTINGS_KEY) as Promise<MetaRecord<Settings> | undefined>,
  ]);
  return { analyzers, tabs, attachments, settings: settings?.value ?? null };
}

export interface MergeResult {
  analyzers: number;
  tabs: number;
  files: number;
  /** Attachments whose file was missing from the archive. */
  missingFiles: number;
  settings: boolean;
}

/**
 * Merges a snapshot into the database, record by record: a record is taken when it is
 * new here or its `updatedAt` is newer than the local copy, so nothing newer is lost.
 * `files` holds attachment files by attachment id. Runs in one transaction.
 */
export async function mergeSnapshot(incoming: Snapshot, files: Map<Id, Blob>): Promise<MergeResult> {
  const db = await getDB();
  const tx = db.transaction(['analyzers', 'tabs', 'attachments', 'blobs', 'thumbs', 'meta'], 'readwrite');
  const [analyzers, tabs, attachments, blobKeys, settingsRec] = await Promise.all([
    tx.objectStore('analyzers').getAll(),
    tx.objectStore('tabs').getAll(),
    tx.objectStore('attachments').getAll(),
    tx.objectStore('blobs').getAllKeys(),
    tx.objectStore('meta').get(SETTINGS_KEY) as Promise<MetaRecord<Settings> | undefined>,
  ]);
  const local = {
    analyzers: new Map(analyzers.map((r) => [r.id, r])),
    tabs: new Map(tabs.map((r) => [r.id, r])),
    attachments: new Map(attachments.map((r) => [r.id, r])),
  };
  const haveBlob = new Set(blobKeys);
  const newer = (mine: BaseRecord | undefined, theirs: BaseRecord) => !mine || theirs.updatedAt > mine.updatedAt;
  const result: MergeResult = { analyzers: 0, tabs: 0, files: 0, missingFiles: 0, settings: false };
  const writes: Promise<unknown>[] = [];

  for (const a of incoming.analyzers) {
    if (!newer(local.analyzers.get(a.id), a)) continue;
    writes.push(tx.objectStore('analyzers').put(a));
    result.analyzers++;
  }
  for (const t of incoming.tabs) {
    if (!newer(local.tabs.get(t.id), t)) continue;
    const content = t.content ? sanitizeDoc(t.content) : null;
    const history = t.history?.map((v) => {
      const c = v.content ? sanitizeDoc(v.content) : null;
      return { ...v, content: c, text: docToText(c) };
    });
    writes.push(tx.objectStore('tabs').put({ ...t, content, text: docToText(content), ...(history && { history }) }));
    result.tabs++;
  }
  for (const f of incoming.attachments) {
    const file = files.get(f.id);
    if (!newer(local.attachments.get(f.id), f)) {
      // Local record wins, but restore its file if it went missing.
      if (file && !haveBlob.has(f.id) && !local.attachments.get(f.id)?.purged) {
        writes.push(tx.objectStore('blobs').put({ id: f.id, blob: new Blob([file], { type: f.mime }) }));
      }
      continue;
    }
    if (f.purged) {
      writes.push(
        tx.objectStore('attachments').put(f),
        tx.objectStore('blobs').delete(f.id),
        tx.objectStore('thumbs').delete(f.id),
      );
      result.files++;
      continue;
    }
    if (!file && !haveBlob.has(f.id)) {
      result.missingFiles++;
      continue;
    }
    writes.push(tx.objectStore('attachments').put(f));
    if (file && !haveBlob.has(f.id)) {
      writes.push(tx.objectStore('blobs').put({ id: f.id, blob: new Blob([file], { type: f.mime }) }));
    }
    result.files++;
  }
  const mySettings = settingsRec?.value;
  if (incoming.settings && (!mySettings || (incoming.settings.updatedAt ?? 0) > (mySettings.updatedAt ?? 0))) {
    writes.push(tx.objectStore('meta').put({ key: SETTINGS_KEY, value: incoming.settings }));
    result.settings = true;
  }
  await Promise.all([...writes, tx.done]);
  if (writes.length) emitChange();
  return result;
}

// ---------------------------------------------------------------------------
// Search data
// ---------------------------------------------------------------------------

/** Live analyzers and the live tabs that belong to them. */
export async function listAllLive(): Promise<{ analyzers: Analyzer[]; tabs: Tab[] }> {
  const db = await getDB();
  const tx = db.transaction(['analyzers', 'tabs']);
  const [analyzers, tabs] = await Promise.all([
    tx.objectStore('analyzers').getAll(),
    tx.objectStore('tabs').getAll(),
  ]);
  const live = analyzers.filter(isLive).sort(byOrder);
  const ids = new Set(live.map((a) => a.id));
  return { analyzers: live, tabs: tabs.filter((t) => isLive(t) && ids.has(t.analyzerId)).sort(byOrder) };
}

// ---------------------------------------------------------------------------
// Sync support (local side). Sync state and tokens never leave this device.
// ---------------------------------------------------------------------------

export async function getSyncBases(): Promise<Map<Id, SyncBase>> {
  const db = await getDB();
  return new Map((await db.getAll('syncBase')).map((b) => [b.id, b]));
}

export async function setSyncBases(bases: SyncBase[]): Promise<void> {
  if (!bases.length) return;
  const db = await getDB();
  const tx = db.transaction('syncBase', 'readwrite');
  await Promise.all([...bases.map((b) => tx.store.put(b)), tx.done]);
}

export async function blobIds(): Promise<Set<Id>> {
  const db = await getDB();
  return new Set(await db.getAllKeys('blobs'));
}

/** Stores a downloaded attachment file (files are immutable, so an existing one is kept). */
export async function putBlobIfMissing(id: Id, blob: Blob): Promise<void> {
  const db = await getDB();
  const tx = db.transaction('blobs', 'readwrite');
  if (!(await tx.store.getKey(id))) await tx.store.put({ id, blob });
  await tx.done;
}

export interface SyncWrite {
  analyzers: Analyzer[];
  tabs: Tab[];
  attachments: Attachment[];
  /** updatedAt of each record when sync read it (undefined = it did not exist). */
  expected: Map<Id, number | undefined>;
}

/**
 * Writes merged records from a sync. A record that was changed locally while the sync
 * was running is NOT overwritten (the user's newer edit wins; the next sync merges it).
 * Returns the ids that were skipped for that reason.
 */
export async function applySync(w: SyncWrite): Promise<Set<Id>> {
  const db = await getDB();
  const tx = db.transaction(['analyzers', 'tabs', 'attachments', 'blobs', 'thumbs'], 'readwrite');
  const skipped = new Set<Id>();
  const writes: Promise<unknown>[] = [];
  const unchanged = async (store: 'analyzers' | 'tabs' | 'attachments', id: Id) => {
    const current = await tx.objectStore(store).get(id);
    if (current?.updatedAt === w.expected.get(id)) return true;
    skipped.add(id);
    return false;
  };
  for (const a of w.analyzers) {
    if (await unchanged('analyzers', a.id)) writes.push(tx.objectStore('analyzers').put(a));
  }
  for (const t of w.tabs) {
    if (!(await unchanged('tabs', t.id))) continue;
    const content = t.content ? sanitizeDoc(t.content) : null;
    const history = t.history?.map((v) => {
      const c = v.content ? sanitizeDoc(v.content) : null;
      return { ...v, content: c, text: docToText(c) };
    });
    writes.push(tx.objectStore('tabs').put({ ...t, content, text: docToText(content), ...(history && { history }) }));
  }
  for (const f of w.attachments) {
    if (!(await unchanged('attachments', f.id))) continue;
    writes.push(tx.objectStore('attachments').put(f));
    if (f.purged) writes.push(tx.objectStore('blobs').delete(f.id), tx.objectStore('thumbs').delete(f.id));
  }
  await Promise.all([...writes, tx.done]);
  if (writes.length) emitChange();
  return skipped;
}

/** Forgets what was synced (after disconnecting). Notes on the device are kept. */
export async function clearSyncBases(): Promise<void> {
  const db = await getDB();
  await db.clear('syncBase');
}

export async function getMeta<T>(key: string): Promise<T | undefined> {
  const db = await getDB();
  return ((await db.get('meta', key)) as MetaRecord<T> | undefined)?.value;
}

export async function setMeta<T>(key: string, value: T | undefined): Promise<void> {
  const db = await getDB();
  if (value === undefined) await db.delete('meta', key);
  else await db.put('meta', { key, value });
}

/** Restores a previous version of a tab's note; the current note goes into the history. */
export async function restoreTabVersion(tabId: Id, keptAt: number, contentUpdatedAt: number): Promise<Tab> {
  const db = await getDB();
  const tx = db.transaction('tabs', 'readwrite');
  const tab = await tx.store.get(tabId);
  if (!tab) throw new Error(`Tab ${tabId} not found`);
  const version = tab.history?.find((v) => v.keptAt === keptAt && v.contentUpdatedAt === contentUpdatedAt);
  if (!version) throw new Error('Version not found');
  const t = now();
  const others = (tab.history ?? []).filter((v) => v !== version);
  const current = { content: tab.content, text: tab.text, contentUpdatedAt: tab.contentUpdatedAt ?? tab.updatedAt, keptAt: t };
  const history = [current, ...others].sort((x, y) => y.contentUpdatedAt - x.contentUpdatedAt).slice(0, 5);
  const next: Tab = { ...tab, content: version.content, text: version.text, contentUpdatedAt: t, updatedAt: t, history };
  await Promise.all([tx.store.put(next), tx.done]);
  emitChange();
  return next;
}
