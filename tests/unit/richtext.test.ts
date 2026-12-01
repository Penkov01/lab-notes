import { describe, expect, it } from 'vitest';
import { bg } from '../../src/i18n/bg';
import { buildDoc, docToText, isSafeHref, normalizeUserUrl, sanitizeDoc } from '../../src/lib/richtext';

describe('links', () => {
  it('allows only web, e-mail and phone links', () => {
    for (const ok of ['https://example.com', 'http://x.bg/a?b=1', 'mailto:a@b.bg', 'tel:+359000000000']) {
      expect(isSafeHref(ok), ok).toBe(true);
    }
    for (const bad of [
      'javascript:alert(1)',
      ' JavaScript:alert(1)',
      'java\tscript:alert(1)',
      'data:text/html,<script>',
      'vbscript:x',
      'file:///etc/passwd',
      '/relative',
      '',
      null,
      42,
    ]) {
      expect(isSafeHref(bad), String(bad)).toBe(false);
    }
  });

  it('turns typed addresses into links', () => {
    expect(normalizeUserUrl('example.com')).toBe('https://example.com');
    expect(normalizeUserUrl('https://example.com/x')).toBe('https://example.com/x');
    expect(normalizeUserUrl('javascript:alert(1)')).toBeNull();
    expect(normalizeUserUrl('две думи')).toBeNull();
  });

  it('sanitizes stored documents', () => {
    const doc = sanitizeDoc({
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'a', marks: [{ type: 'link', attrs: { href: 'javascript:x' } }, { type: 'bold' }] },
            { type: 'text', text: 'b', marks: [{ type: 'link', attrs: { href: 'https://ok.bg', target: null } }] },
          ],
        },
      ],
    });
    const [a, b] = doc.content![0].content!;
    expect(a.marks).toEqual([{ type: 'bold' }]);
    expect(b.marks![0].attrs).toMatchObject({ href: 'https://ok.bg', target: '_blank', rel: 'noopener noreferrer nofollow' });
  });
});

describe('plain text', () => {
  it('extracts one line per block, including lists, checklists and tables', () => {
    const doc = buildDoc([
      { h: 'Заглавие' },
      { p: 'Първи ред' },
      { ol: ['едно', 'две'] },
      { tasks: [['готово', true]] },
      { table: [['А', 'Б'], ['1', '2']] },
    ]);
    expect(docToText(doc)).toBe('Заглавие\nПърви ред\nедно\nдве\nготово\nА | Б\n1 | 2');
    expect(docToText(null)).toBe('');
  });

  it('builds the sample analyzer content', () => {
    for (const t of bg.sample.tabs) expect(docToText(buildDoc(t.blocks)).length).toBeGreaterThan(10);
  });
});
