import { describe, expect, it } from 'vitest';
import { closeDB, DB_VERSION, migrations, openDatabase } from '../../src/db/db';
import * as repo from '../../src/db/repo';

describe('database migrations', () => {
  it('has one migration per version', () => {
    expect(DB_VERSION).toBe(migrations.length);
    expect(DB_VERSION).toBeGreaterThanOrEqual(1);
  });

  // Simulates an app update from every older schema version: data written by the old
  // version must still be there after the new version opens the database.
  for (let from = 1; from <= DB_VERSION; from++) {
    it(`keeps all data when upgrading from v${from} to v${DB_VERSION}`, async () => {
      const old = await openDatabase(from);
      const t = Date.now();
      await old.put('analyzers', {
        id: 'a1',
        name: 'Стар апарат',
        model: '',
        description: '',
        color: '#2563eb',
        order: 0,
        createdAt: t,
        updatedAt: t,
        deletedAt: null,
      });
      await old.put('tabs', {
        id: 't1',
        analyzerId: 'a1',
        name: 'Особености',
        color: null,
        order: 0,
        content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Бележка' }] }] },
        text: 'Бележка',
        contentUpdatedAt: t,
        createdAt: t,
        updatedAt: t,
        deletedAt: null,
      });
      await old.put('meta', { key: 'settings', value: { theme: 'dark' } });
      old.close();

      await closeDB();
      expect((await repo.listAnalyzers()).map((a) => a.name)).toEqual(['Стар апарат']);
      expect((await repo.listTabs('a1'))[0].text).toBe('Бележка');
      expect((await repo.getSettings()).theme).toBe('dark');
    });
  }
});
