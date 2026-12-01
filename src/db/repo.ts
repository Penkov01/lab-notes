import type { JSONContent } from '@tiptap/core';
import { bg } from '../i18n/bg';
import { DEFAULT_ANALYZER_COLOR, DEFAULT_TAB_COLORS, PALETTE, normalizeHex } from '../lib/color';
import { newId } from '../lib/ids';
import { byOrder, nextOrder, planMove } from '../lib/order';
import { buildDoc, docToText, sanitizeDoc } from '../lib/richtext';
import { getDB } from './db';
import { emitChange } from './events';
import type {
  Analyzer,
  AnalyzerInput,
  BaseRecord,
  Id,
  MetaRecord,
  Settings,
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
  const value: Settings = { ...defaultSettings(), ...rec?.value, ...patch };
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

/** Saves the note of a tab (TipTap JSON) and its plain-text copy for search. */
export async function updateTabContent(id: Id, content: JSONContent): Promise<Tab> {
  const clean = sanitizeDoc(content);
  const db = await getDB();
  const tx = db.transaction('tabs', 'readwrite');
  const tab = await tx.store.get(id);
  if (!tab) throw new Error(`Tab ${id} not found`);
  const t = now();
  const next: Tab = { ...tab, content: clean, text: docToText(clean), contentUpdatedAt: t, updatedAt: t };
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
// Trash
// ---------------------------------------------------------------------------

export interface TrashedAnalyzer {
  kind: 'analyzer';
  analyzer: Analyzer;
  tabCount: number;
}

export interface TrashedTab {
  kind: 'tab';
  tab: Tab;
  analyzerName: string;
}

export type TrashItem = TrashedAnalyzer | TrashedTab;

const inTrash = (r: BaseRecord) => r.deletedAt !== null && !r.purged;
const deletedAtOf = (item: TrashItem) => (item.kind === 'analyzer' ? item.analyzer.deletedAt! : item.tab.deletedAt!);

/** Items in the trash, most recently deleted first. */
export async function listTrash(): Promise<TrashItem[]> {
  const db = await getDB();
  const tx = db.transaction(['analyzers', 'tabs']);
  const [analyzers, tabs] = await Promise.all([
    tx.objectStore('analyzers').getAll(),
    tx.objectStore('tabs').getAll(),
  ]);
  const byId = new Map(analyzers.map((a) => [a.id, a]));
  const items: TrashItem[] = [];
  for (const a of analyzers.filter(inTrash)) {
    const tabCount = tabs.filter((t) => t.analyzerId === a.id && t.deletedWithAnalyzer && inTrash(t)).length;
    items.push({ kind: 'analyzer', analyzer: a, tabCount });
  }
  for (const tab of tabs.filter((t) => inTrash(t) && !t.deletedWithAnalyzer)) {
    const a = byId.get(tab.analyzerId);
    if (!a || a.purged) continue;
    items.push({ kind: 'tab', tab, analyzerName: a.name });
  }
  return items.sort((x, y) => deletedAtOf(y) - deletedAtOf(x));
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

/**
 * Removes content of trash items. `shouldPurge` picks the records; tombstones stay.
 * Purging an analyzer purges all its tabs.
 */
async function purgeWhere(shouldPurge: (r: BaseRecord) => boolean): Promise<number> {
  const db = await getDB();
  const tx = db.transaction(['analyzers', 'tabs'], 'readwrite');
  const [analyzers, tabs] = await Promise.all([
    tx.objectStore('analyzers').getAll(),
    tx.objectStore('tabs').getAll(),
  ]);
  const t = now();
  const purgedIds = new Set<Id>();
  const writes: Promise<unknown>[] = [];
  for (const a of analyzers) {
    if (inTrash(a) && shouldPurge(a)) {
      purgedIds.add(a.id);
      writes.push(tx.objectStore('analyzers').put(purgedAnalyzer(a, t)));
    }
  }
  for (const tab of tabs) {
    if (tab.purged) continue;
    if (purgedIds.has(tab.analyzerId) || (inTrash(tab) && !tab.deletedWithAnalyzer && shouldPurge(tab))) {
      writes.push(tx.objectStore('tabs').put(purgedTab(tab, t)));
    }
  }
  await Promise.all([...writes, tx.done]);
  if (writes.length) emitChange();
  return writes.length;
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
