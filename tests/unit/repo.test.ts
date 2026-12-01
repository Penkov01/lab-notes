import { describe, expect, it } from 'vitest';
import * as repo from '../../src/db/repo';
import { getDB } from '../../src/db/db';
import { DEFAULT_TAB_COLORS } from '../../src/lib/color';

const DEFAULT_TAB_NAMES = [
  'Как се въвеждат контроли',
  'Как се проследяват контролите',
  'Как се пускат пациентски проби',
  'Как се пускат успоредни',
  'Често възникващи грешки и как се разрешават',
  'Особености',
];

const input = (name: string) => ({ name, model: '', description: '', color: '#2563eb' });
const DAY = 24 * 60 * 60 * 1000;

describe('analyzers', () => {
  it('creates the six default tabs with the exact Bulgarian names, in order', async () => {
    const a = await repo.createAnalyzer(input('Биохимия'));
    const tabs = await repo.listTabs(a.id);
    expect(tabs.map((t) => t.name)).toEqual(DEFAULT_TAB_NAMES);
    expect(tabs.map((t) => t.color)).toEqual(DEFAULT_TAB_COLORS);
    expect(tabs.every((t) => t.content === null && t.text === '' && t.deletedAt === null)).toBe(true);
  });

  it('trims fields, rejects empty names and sets timestamps', async () => {
    const a = await repo.createAnalyzer({ name: '  Хематология  ', model: ' Sysmex ', description: '', color: '#ABC' });
    expect(a).toMatchObject({ name: 'Хематология', model: 'Sysmex', color: '#aabbcc', deletedAt: null });
    expect(a.createdAt).toBeGreaterThan(0);
    expect(a.updatedAt).toBe(a.createdAt);
    await expect(repo.createAnalyzer(input('   '))).rejects.toThrow();
  });

  it('uses the template from settings for new analyzers only', async () => {
    const first = await repo.createAnalyzer(input('Първи'));
    await repo.updateSettings({ templateTabs: [{ id: 'x', name: 'Калибрации', color: null }] });
    const second = await repo.createAnalyzer(input('Втори'));
    expect((await repo.listTabs(second.id)).map((t) => t.name)).toEqual(['Калибрации']);
    expect((await repo.listTabs(first.id)).map((t) => t.name)).toEqual(DEFAULT_TAB_NAMES);
  });

  it('renames and recolors', async () => {
    const a = await repo.createAnalyzer(input('Стар'));
    const b = await repo.updateAnalyzer(a.id, { name: 'Нов', color: '#dc2626' });
    expect(b).toMatchObject({ name: 'Нов', color: '#dc2626' });
    expect(b.updatedAt).toBeGreaterThanOrEqual(a.updatedAt);
  });

  it('reorders analyzers', async () => {
    const a = await repo.createAnalyzer(input('А'));
    await repo.createAnalyzer(input('Б'));
    await repo.createAnalyzer(input('В'));
    await repo.moveAnalyzer(a.id, 2);
    expect((await repo.listAnalyzers()).map((x) => x.name)).toEqual(['Б', 'В', 'А']);
    await repo.moveAnalyzer(a.id, 0);
    expect((await repo.listAnalyzers()).map((x) => x.name)).toEqual(['А', 'Б', 'В']);
  });
});

describe('tabs', () => {
  it('adds a tab only to one analyzer', async () => {
    const a = await repo.createAnalyzer(input('А'));
    const b = await repo.createAnalyzer(input('Б'));
    const created = await repo.createTab(a.id, { name: 'Калибрации', color: '#db2777' }, 'one');
    expect(created).toHaveLength(1);
    expect((await repo.listTabs(a.id)).at(-1)).toMatchObject({ name: 'Калибрации', color: '#db2777' });
    expect((await repo.listTabs(b.id)).map((t) => t.name)).not.toContain('Калибрации');
  });

  it('adds independent copies to all analyzers', async () => {
    const a = await repo.createAnalyzer(input('А'));
    const b = await repo.createAnalyzer(input('Б'));
    const created = await repo.createTab(b.id, { name: 'Поддръжка', color: null }, 'all');
    expect(created).toHaveLength(2);
    expect(created[0].analyzerId).toBe(b.id);
    expect(new Set(created.map((t) => t.id)).size).toBe(2);

    // Renaming one copy does not change the other.
    await repo.updateTab(created[0].id, { name: 'Само в Б' });
    const inA = (await repo.listTabs(a.id)).at(-1)!;
    expect(inA.name).toBe('Поддръжка');
  });

  it('saves note content with a plain-text copy and removes unsafe links', async () => {
    const a = await repo.createAnalyzer(input('А'));
    const [tab] = await repo.listTabs(a.id);
    const saved = await repo.updateTabContent(tab.id, {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'Контролите ' },
            { type: 'text', text: 'тук', marks: [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }] },
            { type: 'text', text: ' и там', marks: [{ type: 'link', attrs: { href: 'https://example.com' } }] },
          ],
        },
      ],
    });
    expect(saved.text).toBe('Контролите тук и там');
    expect(saved.contentUpdatedAt).not.toBeNull();
    const json = JSON.stringify(saved.content);
    expect(json).not.toContain('javascript:');
    expect(json).toContain('https://example.com');
    expect((await repo.getTab(tab.id))!.text).toBe('Контролите тук и там');
  });

  it('reorders tabs within an analyzer', async () => {
    const a = await repo.createAnalyzer(input('А'));
    const tabs = await repo.listTabs(a.id);
    await repo.moveTab(tabs[5].id, 0);
    const names = (await repo.listTabs(a.id)).map((t) => t.name);
    expect(names[0]).toBe('Особености');
    expect(names.slice(1)).toEqual(DEFAULT_TAB_NAMES.slice(0, 5));
  });
});

describe('trash', () => {
  it('moves an analyzer and its tabs to the trash and restores them', async () => {
    const a = await repo.createAnalyzer(input('А'));
    await repo.deleteAnalyzer(a.id);
    expect(await repo.listAnalyzers()).toEqual([]);
    expect(await repo.listTabs(a.id)).toEqual([]);
    const trash = await repo.listTrash();
    expect(trash).toHaveLength(1);
    expect(trash[0]).toMatchObject({ kind: 'analyzer', tabCount: 6 });

    await repo.restoreAnalyzer(a.id);
    expect((await repo.listAnalyzers()).map((x) => x.id)).toEqual([a.id]);
    expect(await repo.listTabs(a.id)).toHaveLength(6);
    expect(await repo.listTrash()).toEqual([]);
  });

  it('keeps an individually deleted tab in the trash when its analyzer is restored', async () => {
    const a = await repo.createAnalyzer(input('А'));
    const [first] = await repo.listTabs(a.id);
    await repo.deleteTab(first.id);
    await repo.deleteAnalyzer(a.id);
    await repo.restoreAnalyzer(a.id);
    expect(await repo.listTabs(a.id)).toHaveLength(5);
    const trash = await repo.listTrash();
    expect(trash).toHaveLength(1);
    expect(trash[0]).toMatchObject({ kind: 'tab', analyzerName: 'А' });
  });

  it('restoring a tab of a deleted analyzer brings the analyzer back', async () => {
    const a = await repo.createAnalyzer(input('А'));
    const [first] = await repo.listTabs(a.id);
    await repo.deleteTab(first.id);
    await repo.deleteAnalyzer(a.id);
    await repo.restoreTab(first.id);
    expect((await repo.listAnalyzers()).map((x) => x.id)).toEqual([a.id]);
    expect((await repo.listTabs(a.id)).map((t) => t.id)).toEqual([first.id]);
  });

  it('purges content after 30 days but keeps tombstones', async () => {
    const a = await repo.createAnalyzer(input('А'));
    const [tab] = await repo.listTabs(a.id);
    await repo.updateTabContent(tab.id, { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'тайна' }] }] });
    await repo.deleteAnalyzer(a.id);
    const deletedAt = (await repo.getAnalyzer(a.id))!.deletedAt!;

    expect(await repo.purgeExpired(deletedAt + 29 * DAY)).toBe(0);
    expect(await repo.listTrash()).toHaveLength(1);

    expect(await repo.purgeExpired(deletedAt + 30 * DAY)).toBe(7);
    expect(await repo.listTrash()).toEqual([]);

    const db = await getDB();
    const tomb = (await db.get('analyzers', a.id))!;
    expect(tomb).toMatchObject({ id: a.id, purged: true, name: '', deletedAt });
    const tabs = await db.getAllFromIndex('tabs', 'analyzerId', a.id);
    expect(tabs).toHaveLength(6);
    expect(tabs.every((t) => t.purged && t.content === null && t.text === '' && t.deletedAt !== null)).toBe(true);

    // A purged analyzer cannot come back.
    await repo.restoreAnalyzer(a.id);
    expect(await repo.listAnalyzers()).toEqual([]);
  });

  it('empties the trash and deletes single items forever', async () => {
    const a = await repo.createAnalyzer(input('А'));
    const b = await repo.createAnalyzer(input('Б'));
    const [tab] = await repo.listTabs(b.id);
    await repo.deleteAnalyzer(a.id);
    await repo.deleteTab(tab.id);
    expect(await repo.listTrash()).toHaveLength(2);
    await repo.purgeNow(tab.id);
    expect((await repo.listTrash()).map((i) => i.kind)).toEqual(['analyzer']);
    await repo.emptyTrash();
    expect(await repo.listTrash()).toEqual([]);
    expect(await repo.listTabs(b.id)).toHaveLength(5);
  });

  it('counts days left in the trash', () => {
    expect(repo.daysLeftInTrash(0, 0)).toBe(30);
    expect(repo.daysLeftInTrash(0, 29.5 * DAY)).toBe(1);
    expect(repo.daysLeftInTrash(0, 31 * DAY)).toBe(0);
  });
});

describe('sample analyzer', () => {
  it('creates example notes in the six default tabs', async () => {
    const a = await repo.createSampleAnalyzer();
    const tabs = await repo.listTabs(a.id);
    expect(tabs.map((t) => t.name)).toEqual(DEFAULT_TAB_NAMES);
    expect(tabs.every((t) => t.text.length > 0)).toBe(true);
    expect(tabs[4].text).toContain('Съсирек в пробата');
  });
});

describe('search data', () => {
  it('returns only live analyzers and their live tabs', async () => {
    const a = await repo.createAnalyzer(input('А'));
    const b = await repo.createAnalyzer(input('Б'));
    await repo.deleteAnalyzer(b.id);
    const [tab] = await repo.listTabs(a.id);
    await repo.deleteTab(tab.id);
    const { analyzers, tabs } = await repo.listAllLive();
    expect(analyzers.map((x) => x.id)).toEqual([a.id]);
    expect(tabs).toHaveLength(5);
    expect(tabs.every((t) => t.analyzerId === a.id)).toBe(true);
  });
});
