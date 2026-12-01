import { describe, expect, it } from 'vitest';
import { bg } from '../../src/i18n/bg';

/** All leaf strings of the UI dictionary (functions are called with sample arguments). */
function leaves(value: unknown, path = 'bg'): Array<[string, string]> {
  if (typeof value === 'string') return [[path, value]];
  if (typeof value === 'function') return [[path, String(value('Х', 2, 3, 4))]];
  if (Array.isArray(value)) return value.flatMap((v, i) => leaves(v, `${path}[${i}]`));
  if (value && typeof value === 'object') return Object.entries(value).flatMap(([k, v]) => leaves(v, `${path}.${k}`));
  return [];
}

// Words that legitimately stay in Latin script inside Bulgarian UI text.
const ALLOWED_LATIN = new Set(['QC', 'SD', 'Levey', 'Jennings', 'Westgard', 's', 'URL', 'https', 'http', 'mailto', 'tel', 'Enter', 'Escape', 'Roche', 'cobas', 'c', 'bg', 'BG', 'X', 'PDF', 'Chrome', 'ZIP', 'Google', 'Drive']);

describe('Bulgarian UI dictionary', () => {
  it('has the six default tab names exactly as specified', () => {
    expect(bg.tabs.defaults).toEqual([
      'Как се въвеждат контроли',
      'Как се проследяват контролите',
      'Как се пускат пациентски проби',
      'Как се пускат успоредни',
      'Често възникващи грешки и как се разрешават',
      'Особености',
    ]);
  });

  it('has no empty strings', () => {
    for (const [path, text] of leaves(bg)) expect(text.trim(), path).not.toBe('');
  });

  it('contains no English UI text', () => {
    for (const [path, text] of leaves(bg)) {
      const latinWords = text.match(/[A-Za-z]+/g) ?? [];
      for (const w of latinWords) expect(ALLOWED_LATIN.has(w), `${path}: "${w}" in "${text}"`).toBe(true);
    }
  });
});
