import type { JSONContent } from '@tiptap/core';

const SAFE_PROTOCOLS = new Set(['http:', 'https:', 'mailto:', 'tel:']);
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

/** Only web, e-mail and phone links are allowed (no javascript:, data:, file: ...). */
export function isSafeHref(href: unknown): href is string {
  if (typeof href !== 'string') return false;
  const s = href.trim();
  if (!s || CONTROL_CHARS.test(s)) return false;
  try {
    return SAFE_PROTOCOLS.has(new URL(s).protocol);
  } catch {
    return false;
  }
}

/** Turns what the user typed into a safe link, e.g. "example.com" -> "https://example.com". */
export function normalizeUserUrl(input: string): string | null {
  const s = input.trim();
  if (!s) return null;
  if (isSafeHref(s)) return s;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(s) && /^[^\s/]+\.[^\s]+$/.test(s)) {
    const withScheme = `https://${s}`;
    return isSafeHref(withScheme) ? withScheme : null;
  }
  return null;
}

export const LINK_ATTRS = { target: '_blank', rel: 'noopener noreferrer nofollow' } as const;

/** Returns a copy of the document with unsafe links removed. Use on anything stored or imported. */
export function sanitizeDoc(doc: JSONContent): JSONContent {
  const walk = (node: JSONContent): JSONContent => {
    const out: JSONContent = { ...node };
    if (node.marks) {
      out.marks = node.marks
        .filter((m) => m.type !== 'link' || isSafeHref(m.attrs?.href))
        .map((m) => (m.type === 'link' ? { ...m, attrs: { ...m.attrs, href: String(m.attrs!.href).trim(), ...LINK_ATTRS } } : m));
      if (out.marks.length === 0) delete out.marks;
    }
    if (node.content) out.content = node.content.map(walk);
    return out;
  };
  return walk(doc);
}

const TEXT_BLOCKS = new Set(['paragraph', 'heading', 'codeBlock']);

function inlineText(node: JSONContent): string {
  if (node.type === 'text') return node.text ?? '';
  if (node.type === 'hardBreak') return '\n';
  return (node.content ?? []).map(inlineText).join('');
}

function collectBlocks(node: JSONContent, out: string[]): void {
  if (node.type && TEXT_BLOCKS.has(node.type)) {
    out.push(inlineText(node));
    return;
  }
  if (node.type === 'tableRow') {
    const cells = (node.content ?? []).map((cell) => {
      const parts: string[] = [];
      collectBlocks(cell, parts);
      return parts.join(' ').trim();
    });
    out.push(cells.join(' | '));
    return;
  }
  for (const child of node.content ?? []) collectBlocks(child, out);
}

/** Plain-text copy of a TipTap document (one line per block), used for search. */
export function docToText(doc: JSONContent | null | undefined): string {
  if (!doc) return '';
  const blocks: string[] = [];
  collectBlocks(doc, blocks);
  return blocks
    .join('\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Compact block format used for the sample analyzer content. */
export type DocBlock =
  | { readonly h: string }
  | { readonly p: string }
  | { readonly ol: readonly string[] }
  | { readonly ul: readonly string[] }
  | { readonly tasks: readonly (readonly [string, boolean])[] }
  | { readonly table: readonly (readonly string[])[] };

/** Builds a TipTap document from compact blocks. */
export function buildDoc(blocks: readonly DocBlock[]): JSONContent {
  const text = (s: string): JSONContent[] | undefined => (s ? [{ type: 'text', text: s }] : undefined);
  const para = (s: string): JSONContent => ({ type: 'paragraph', content: text(s) });
  const item = (s: string): JSONContent => ({ type: 'listItem', content: [para(s)] });

  const toNode = (b: DocBlock): JSONContent => {
    if ('h' in b) return { type: 'heading', attrs: { level: 2 }, content: text(b.h) };
    if ('p' in b) return para(b.p);
    if ('ol' in b) return { type: 'orderedList', attrs: { start: 1 }, content: b.ol.map(item) };
    if ('ul' in b) return { type: 'bulletList', content: b.ul.map(item) };
    if ('tasks' in b) {
      return {
        type: 'taskList',
        content: b.tasks.map(([s, checked]) => ({ type: 'taskItem', attrs: { checked }, content: [para(s)] })),
      };
    }
    return {
      type: 'table',
      content: b.table.map((row, i) => ({
        type: 'tableRow',
        content: row.map((cell) => ({
          type: i === 0 ? 'tableHeader' : 'tableCell',
          attrs: { colspan: 1, rowspan: 1, colwidth: null },
          content: [para(cell)],
        })),
      })),
    };
  };

  const content = blocks.map(toNode);
  // The editor always keeps a paragraph at the end; add it here so opening the note is not a change.
  if (content.at(-1)?.type !== 'paragraph') content.push({ type: 'paragraph' });
  return { type: 'doc', content };
}
