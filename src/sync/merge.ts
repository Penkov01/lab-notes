import type { Analyzer, Attachment, SyncBase, Tab, TabVersion } from '../db/types';

export const HISTORY_LIMIT = 5;

/**
 * Fields merged one by one. Each entry is a unit (e.g. deletedAt and deletedWithAnalyzer
 * travel together). A unit changed on only one side since the last sync takes that side;
 * changed on both sides, the newer record wins.
 */
const UNITS = {
  analyzer: [['name'], ['model'], ['description'], ['color'], ['order'], ['deletedAt']],
  tab: [['name'], ['color'], ['order'], ['deletedAt', 'deletedWithAnalyzer']],
  attachment: [['name'], ['deletedAt']],
} as const;

type Kind = keyof typeof UNITS;
type AnyRecord = Analyzer | Tab | Attachment;

const json = (v: unknown) => JSON.stringify(v ?? null);
const get = (r: AnyRecord, key: string) => (r as unknown as Record<string, unknown>)[key];

/** Snapshot of the mergeable fields, stored as the sync base after a successful sync. */
export function baseFields(kind: Kind, r: AnyRecord): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const unit of UNITS[kind]) for (const key of unit) out[key] = get(r, key) ?? null;
  return out;
}

function sameFields(kind: Kind, a: AnyRecord, b: AnyRecord) {
  return UNITS[kind].every((unit) => unit.every((key) => json(get(a, key)) === json(get(b, key))));
}

const versionKey = (v: TabVersion) => `${v.contentUpdatedAt}|${v.text}`;

/** Union of histories, newest first, without duplicates, at most 5. */
export function mergeHistory(...lists: (TabVersion[] | undefined)[]): TabVersion[] {
  const byKey = new Map<string, TabVersion>();
  for (const list of lists) for (const v of list ?? []) if (!byKey.has(versionKey(v))) byKey.set(versionKey(v), v);
  return [...byKey.values()].sort((a, b) => b.contentUpdatedAt - a.contentUpdatedAt).slice(0, HISTORY_LIMIT);
}

function sameContent(a: Tab, b: Tab) {
  return a.contentUpdatedAt === b.contentUpdatedAt && json(a.content) === json(b.content);
}

/** True when two records hold the same data (ignoring updatedAt). */
export function sameRecord(kind: Kind, a: AnyRecord, b: AnyRecord): boolean {
  if (!!a.purged !== !!b.purged || !sameFields(kind, a, b)) return false;
  if (kind !== 'tab') return true;
  const ta = a as Tab;
  const tb = b as Tab;
  return sameContent(ta, tb) && json((ta.history ?? []).map(versionKey)) === json((tb.history ?? []).map(versionKey));
}

export interface MergeResult<T> {
  record: T;
  /** Tabs: the same note was changed on both sides; the older one went into the history. */
  conflict: boolean;
}

/**
 * Three-way merge of one record changed on two devices, using what was last synced
 * (`base`). For tabs the note itself is merged separately: the newer note wins, and if
 * BOTH sides changed it since the last sync, the other note is kept in "Предишни версии".
 * A purge on either side wins. When the result differs from both inputs it gets a fresh
 * `updatedAt`, so that both devices take it.
 */
export function mergeRecord<T extends AnyRecord>(
  kind: Kind,
  local: T | undefined,
  remote: T | undefined,
  base: SyncBase | undefined,
  now: number,
): MergeResult<T> {
  if (!local || !remote) return { record: (local ?? remote)!, conflict: false };
  if (local.updatedAt === remote.updatedAt && sameRecord(kind, local, remote)) return { record: local, conflict: false };
  if (local.purged || remote.purged) {
    const purged = local.purged && remote.purged ? (remote.updatedAt > local.updatedAt ? remote : local) : local.purged ? local : remote;
    return { record: purged, conflict: false };
  }

  const newer = remote.updatedAt > local.updatedAt ? remote : local;
  const merged = { ...newer } as Record<string, unknown>;
  for (const unit of UNITS[kind]) {
    const l = json(unit.map((k) => get(local, k)));
    const r = json(unit.map((k) => get(remote, k)));
    if (l === r || !base?.fields) continue; // equal, or nothing to compare with: newer record's values
    const b = json(unit.map((k) => base.fields![k] ?? null));
    const pick = l === b ? remote : r === b ? local : newer;
    for (const k of unit) merged[k] = get(pick, k);
  }

  let conflict = false;
  if (kind === 'tab') {
    const lt = local as Tab;
    const rt = remote as Tab;
    const lc = lt.contentUpdatedAt ?? 0;
    const rc = rt.contentUpdatedAt ?? 0;
    const winner = rc > lc ? rt : lt;
    const loser = winner === rt ? lt : rt;
    const baseContent = base ? (base.contentUpdatedAt ?? 0) : undefined;
    const bothChanged = baseContent === undefined || (lc !== baseContent && rc !== baseContent);
    conflict = bothChanged && json(lt.content) !== json(rt.content) && loser.text.trim() !== '';
    let history = mergeHistory(lt.history, rt.history);
    if (conflict) {
      const at = lc === rc ? loser.updatedAt : (loser.contentUpdatedAt ?? loser.updatedAt);
      history = mergeHistory([{ content: loser.content, text: loser.text, contentUpdatedAt: at, keptAt: now }], history);
    }
    merged.content = winner.content;
    merged.text = winner.text;
    merged.contentUpdatedAt = winner.contentUpdatedAt;
    if (history.length) merged.history = history;
    else delete merged.history;
  }

  const record = merged as unknown as T;
  if (!sameRecord(kind, record, local) && !sameRecord(kind, record, remote)) {
    record.updatedAt = Math.max(now, local.updatedAt + 1, remote.updatedAt + 1);
  }
  return { record, conflict };
}
