import type { Snapshot } from '../db/repo';
import type { Analyzer, Attachment, Settings, Tab, TabVersion, TemplateTab } from '../db/types';
import { DEFAULT_ANALYZER_COLOR, normalizeHex } from '../lib/color';

/**
 * Checks and normalizes records read from a backup file. Anything malformed is dropped
 * rather than written to the database.
 */

type Raw = Record<string, unknown>;

const isObj = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown, fallback = '') => (typeof v === 'string' ? v : fallback);
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const id = (v: unknown) => (typeof v === 'string' && v.length > 0 && v.length <= 100 ? v : null);

function base(r: Raw) {
  const rid = id(r.id);
  const createdAt = num(r.createdAt);
  const updatedAt = num(r.updatedAt);
  if (!rid || createdAt === null || updatedAt === null) return null;
  const deletedAt = r.deletedAt === null || r.deletedAt === undefined ? null : num(r.deletedAt);
  if (r.deletedAt !== null && r.deletedAt !== undefined && deletedAt === null) return null;
  return { id: rid, createdAt, updatedAt, deletedAt, ...(r.purged === true && { purged: true as const }) };
}

export function toAnalyzer(v: unknown): Analyzer | null {
  if (!isObj(v)) return null;
  const b = base(v);
  if (!b) return null;
  return {
    ...b,
    name: str(v.name),
    model: str(v.model),
    description: str(v.description),
    color: normalizeHex(str(v.color)) ?? (b.purged ? '' : DEFAULT_ANALYZER_COLOR),
    order: num(v.order) ?? 0,
  };
}

export function toTab(v: unknown): Tab | null {
  if (!isObj(v)) return null;
  const b = base(v);
  const analyzerId = id(v.analyzerId);
  if (!b || !analyzerId) return null;
  return {
    ...b,
    analyzerId,
    name: str(v.name),
    color: normalizeHex(typeof v.color === 'string' ? v.color : null),
    order: num(v.order) ?? 0,
    content: isObj(v.content) && v.content.type === 'doc' ? (v.content as Tab['content']) : null,
    text: '', // recomputed from the content when restoring
    contentUpdatedAt: num(v.contentUpdatedAt),
    ...(typeof v.deletedWithAnalyzer === 'boolean' && { deletedWithAnalyzer: v.deletedWithAnalyzer }),
    ...(Array.isArray(v.history) && { history: v.history.map(toVersion).filter((x): x is TabVersion => x !== null).slice(0, 5) }),
  };
}

function toVersion(v: unknown): TabVersion | null {
  if (!isObj(v)) return null;
  const contentUpdatedAt = num(v.contentUpdatedAt);
  const keptAt = num(v.keptAt);
  if (contentUpdatedAt === null || keptAt === null) return null;
  return {
    content: isObj(v.content) && v.content.type === 'doc' ? (v.content as TabVersion['content']) : null,
    text: str(v.text),
    contentUpdatedAt,
    keptAt,
  };
}

export function toAttachment(v: unknown): Attachment | null {
  if (!isObj(v)) return null;
  const b = base(v);
  const tabId = id(v.tabId);
  const analyzerId = id(v.analyzerId);
  if (!b || !tabId || !analyzerId || (v.kind !== 'image' && v.kind !== 'pdf')) return null;
  return {
    ...b,
    tabId,
    analyzerId,
    name: str(v.name),
    mime: str(v.mime, 'application/octet-stream'),
    kind: v.kind,
    size: num(v.size) ?? 0,
    width: num(v.width),
    height: num(v.height),
    pageCount: num(v.pageCount),
  };
}

export function toSettings(v: unknown): Settings | null {
  if (!isObj(v)) return null;
  const theme = v.theme === 'light' || v.theme === 'dark' || v.theme === 'system' ? v.theme : 'system';
  const templateTabs: TemplateTab[] = Array.isArray(v.templateTabs)
    ? v.templateTabs.flatMap((t): TemplateTab[] => {
        if (!isObj(t) || !id(t.id) || typeof t.name !== 'string' || !t.name.trim()) return [];
        return [{ id: t.id as string, name: t.name, color: normalizeHex(typeof t.color === 'string' ? t.color : null) }];
      })
    : [];
  return { theme, templateTabs, updatedAt: num(v.updatedAt) ?? 0 };
}

export function toSnapshot(v: unknown): Snapshot | null {
  if (!isObj(v)) return null;
  const list = <T>(arr: unknown, fn: (x: unknown) => T | null): T[] =>
    Array.isArray(arr) ? arr.map(fn).filter((x): x is T => x !== null) : [];
  return {
    analyzers: list(v.analyzers, toAnalyzer),
    tabs: list(v.tabs, toTab),
    attachments: list(v.attachments, toAttachment),
    settings: v.settings === null || v.settings === undefined ? null : toSettings(v.settings),
  };
}
