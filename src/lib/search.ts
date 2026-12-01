import MiniSearch from 'minisearch';
import type { Analyzer, Tab } from '../db/types';

/**
 * Search normalization: lowercase (Bulgarian locale) and drop stress/grave accents
 * (ѝ -> и). Letters like й keep their identity.
 */
function normalizeChar(ch: string): string {
  return ch
    .normalize('NFD')
    .replace(/[̀́]/g, '')
    .normalize('NFC')
    .toLocaleLowerCase('bg');
}

export function normalize(text: string): string {
  let out = '';
  for (const ch of text) out += normalizeChar(ch);
  return out;
}

/** Normalized text plus a map from each normalized index back to the original index. */
function normalizeWithMap(text: string): { norm: string; map: number[] } {
  let norm = '';
  const map: number[] = [];
  let i = 0;
  for (const ch of text) {
    const n = normalizeChar(ch);
    for (let k = 0; k < n.length; k++) map.push(i);
    norm += n;
    i += ch.length;
  }
  map.push(i);
  return { norm, map };
}

const TOKEN_SPLIT = /[\s\p{P}\p{S}]+/u;

export function tokenize(q: string): string[] {
  return normalize(q)
    .split(TOKEN_SPLIT)
    .filter((t) => t.length > 0);
}

interface SearchDoc {
  id: string;
  kind: 'analyzer' | 'tab';
  analyzerId: string;
  tabId: string | null;
  title: string;
  analyzerName: string;
  text: string;
}

export interface Snippet {
  before: string;
  match: string;
  after: string;
}

export interface SearchResult {
  id: string;
  kind: 'analyzer' | 'tab';
  analyzerId: string;
  tabId: string | null;
  title: string;
  analyzerName: string;
  snippet: Snippet | null;
}

const SNIPPET_RADIUS = 60;

function makeSnippet(text: string, terms: string[]): Snippet | null {
  if (!text) return null;
  const { norm, map } = normalizeWithMap(text);
  let best = -1;
  let len = 0;
  for (const term of terms) {
    const idx = norm.indexOf(term);
    if (idx >= 0 && (best < 0 || idx < best)) {
      best = idx;
      len = term.length;
    }
  }
  const oneLine = (s: string) => s.replace(/[ \t]*\n\s*/g, ' · ').replace(/[ \t]+/g, ' ');
  if (best < 0) {
    const head = oneLine(text.slice(0, SNIPPET_RADIUS * 2));
    return { before: head, match: '', after: text.length > SNIPPET_RADIUS * 2 ? '…' : '' };
  }
  const start = map[best];
  const end = map[best + len];
  const from = Math.max(0, start - SNIPPET_RADIUS);
  const to = Math.min(text.length, end + SNIPPET_RADIUS);
  return {
    before: (from > 0 ? '…' : '') + oneLine(text.slice(from, start)),
    match: oneLine(text.slice(start, end)),
    after: oneLine(text.slice(end, to)) + (to < text.length ? '…' : ''),
  };
}

/**
 * In-memory full-text index over analyzer names/models/descriptions, tab names and note text.
 * Case-insensitive, matches word prefixes ("контр" -> "контроли"), small typos in longer
 * words, and as a fallback any substring ("калибр" in "рекалибриране").
 */
export function createSearchIndex(analyzers: Analyzer[], tabs: Tab[]) {
  const names = new Map(analyzers.map((a) => [a.id, a.name]));
  const docs: SearchDoc[] = [
    ...analyzers.map((a) => ({
      id: `a:${a.id}`,
      kind: 'analyzer' as const,
      analyzerId: a.id,
      tabId: null,
      title: a.name,
      analyzerName: a.model,
      text: a.description,
    })),
    ...tabs
      .filter((t) => names.has(t.analyzerId))
      .map((t) => ({
        id: `t:${t.id}`,
        kind: 'tab' as const,
        analyzerId: t.analyzerId,
        tabId: t.id,
        title: t.name,
        analyzerName: names.get(t.analyzerId) ?? '',
        text: t.text,
      })),
  ];
  const byId = new Map(docs.map((d) => [d.id, d]));
  const haystacks = new Map(docs.map((d) => [d.id, normalize(`${d.title}\n${d.analyzerName}\n${d.text}`)]));

  const mini = new MiniSearch<SearchDoc>({
    fields: ['title', 'analyzerName', 'text'],
    tokenize: (s) => s.split(TOKEN_SPLIT),
    processTerm: (term) => {
      const n = normalize(term);
      return n.length ? n : null;
    },
    searchOptions: {
      boost: { title: 3, analyzerName: 1.5 },
      prefix: true,
      fuzzy: (term) => (term.length >= 5 ? 0.2 : false),
      combineWith: 'AND',
    },
  });
  mini.addAll(docs);

  return {
    size: docs.length,
    search(query: string, limit = 50): SearchResult[] {
      const terms = tokenize(query);
      if (terms.length === 0) return [];
      const ids: string[] = mini.search(terms.join(' ')).map((r) => String(r.id));
      const seen = new Set(ids);
      // Substring fallback: every term must appear somewhere in the document.
      for (const [id, hay] of haystacks) {
        if (!seen.has(id) && terms.every((t) => hay.includes(t))) {
          ids.push(id);
          seen.add(id);
        }
      }
      return ids.slice(0, limit).map((id) => {
        const d = byId.get(id)!;
        return {
          id: d.id,
          kind: d.kind,
          analyzerId: d.analyzerId,
          tabId: d.tabId,
          title: d.title,
          analyzerName: d.analyzerName,
          snippet: makeSnippet(d.text, terms),
        };
      });
    },
  };
}

export type SearchIndex = ReturnType<typeof createSearchIndex>;
