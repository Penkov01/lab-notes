import { describe, expect, it } from 'vitest';
import type { Analyzer, Tab } from '../../src/db/types';
import { createSearchIndex, normalize } from '../../src/lib/search';

const analyzer = (id: string, name: string, model = '', description = ''): Analyzer => ({
  id,
  name,
  model,
  description,
  color: '#2563eb',
  order: 0,
  createdAt: 1,
  updatedAt: 1,
  deletedAt: null,
});

const tab = (id: string, analyzerId: string, name: string, text: string): Tab => ({
  id,
  analyzerId,
  name,
  color: null,
  order: 0,
  content: null,
  text,
  contentUpdatedAt: 1,
  createdAt: 1,
  updatedAt: 1,
  deletedAt: null,
});

const index = createSearchIndex(
  [analyzer('a1', 'Биохимичен анализатор', 'Cobas c311', 'В стая 12'), analyzer('a2', 'Хематология')],
  [
    tab('t1', 'a1', 'Как се въвеждат контроли', 'Контролите се въвеждат всяка сутрин преди РЕКАЛИБРИРАНЕ на апарата.'),
    tab('t2', 'a1', 'Особености', 'Пробите с хемолиза се маркират.'),
    tab('t3', 'a2', 'Често възникващи грешки', 'Съсирек в пробата: центрофугирай отново.'),
  ],
);

const ids = (q: string) => index.search(q).map((r) => r.id);

describe('search', () => {
  it('normalizes case and accents', () => {
    expect(normalize('КОНТРОЛИ')).toBe('контроли');
    expect(normalize('ѝ')).toBe('и');
    expect(normalize('Й')).toBe('й');
  });

  it('finds Bulgarian note text regardless of case', () => {
    expect(ids('контролите')).toContain('t:t1');
    expect(ids('КОНТРОЛИТЕ')).toContain('t:t1');
    expect(ids('КоНтРоЛиТе')).toContain('t:t1');
  });

  it('finds partial words: prefixes and parts inside words', () => {
    expect(ids('контр')).toContain('t:t1');
    expect(ids('калибр')).toContain('t:t1'); // inside "РЕКАЛИБРИРАНЕ"
    expect(ids('хемол')).toContain('t:t2');
  });

  it('searches tab names and analyzer names, models and descriptions', () => {
    expect(ids('особености')[0]).toBe('t:t2');
    expect(ids('хематология')).toContain('a:a2');
    expect(ids('cobas')).toContain('a:a1');
    expect(ids('стая')).toContain('a:a1');
  });

  it('requires all words to match', () => {
    expect(ids('съсирек центрофугирай')).toEqual(['t:t3']);
    expect(ids('съсирек калибриране')).toEqual([]);
  });

  it('returns nothing for empty queries and unknown words', () => {
    expect(ids('')).toEqual([]);
    expect(ids('   ')).toEqual([]);
    expect(ids('несъществуващадума')).toEqual([]);
  });

  it('opens the exact tab: results carry analyzer and tab ids', () => {
    const [r] = index.search('съсирек');
    expect(r).toMatchObject({ kind: 'tab', analyzerId: 'a2', tabId: 't3', analyzerName: 'Хематология' });
  });

  it('builds a snippet around the first match, keeping original case', () => {
    const [r] = index.search('рекалибриране');
    expect(r.snippet?.match).toBe('РЕКАЛИБРИРАНЕ');
    expect(r.snippet?.before).toContain('преди');
  });
});
