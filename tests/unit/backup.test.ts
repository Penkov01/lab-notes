import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { BackupError, createBackup, readBackup, restoreBackup } from '../../src/backup/archive';
import { isBackupOverdue } from '../../src/backup/reminder';
import { closeDB, DB_NAME, DB_VERSION } from '../../src/db/db';
import * as repo from '../../src/db/repo';

const DAY = 24 * 60 * 60 * 1000;
const doc = (text: string) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] });

async function wipe() {
  await closeDB();
  await new Promise<void>((resolve, reject) => {
    const req = indexedDB.deleteDatabase(DB_NAME);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

/** A device with a bit of everything: notes, colors, files, trash, settings. */
async function seed() {
  await repo.updateSettings({ theme: 'dark' });
  const a = await repo.createAnalyzer({ name: 'Хематология', model: 'Sysmex', description: 'стая 3', color: '#dc2626' });
  const tabs = await repo.listTabs(a.id);
  await repo.updateTabContent(tabs[0].id, doc('Контролите се пускат всяка сутрин'));
  await repo.updateTab(tabs[1].id, { color: '#db2777' });
  const photo = await repo.addAttachment(tabs[0].id, {
    blob: new Blob(['jpeg-байтове'], { type: 'image/jpeg' }),
    mime: 'image/jpeg',
    kind: 'image',
    name: 'Грешка E-12',
    width: 10,
    height: 10,
    pageCount: null,
    thumb: new Blob(['малка'], { type: 'image/jpeg' }),
  });
  const deleted = (await repo.createTab(a.id, { name: 'За кошчето', color: null }, 'one'))[0];
  await repo.deleteTab(deleted.id);
  return { a, tabs, photo, deleted };
}

describe('backup', () => {
  it('round trip: export, clear everything, import -> everything is restored', async () => {
    const { a, tabs, photo, deleted } = await seed();
    const before = await repo.readSnapshot();
    const zip = await createBackup();

    await wipe();
    expect(await repo.listAnalyzers()).toEqual([]);

    const parsed = await readBackup(zip);
    expect(parsed.summary).toMatchObject({ analyzers: 1, tabs: 6, files: 1 });
    const result = await restoreBackup(parsed);
    expect(result).toMatchObject({ analyzers: 1, tabs: 7, files: 1, missingFiles: 0, settings: true });

    const after = await repo.readSnapshot();
    expect(after.analyzers).toEqual(before.analyzers);
    expect(after.tabs).toEqual(before.tabs);
    expect(after.attachments).toEqual(before.attachments);
    expect(after.settings).toEqual(before.settings);
    expect((await repo.getSettings()).theme).toBe('dark');
    expect(await (await repo.getAttachmentBlob(photo.id))!.text()).toBe('jpeg-байтове');
    expect((await repo.listTabs(a.id))[0].text).toBe('Контролите се пускат всяка сутрин');
    expect((await repo.listTabs(a.id))[1].color).toBe('#db2777');
    expect((await repo.listTrash()).map((i) => repo.trashRecord(i).id)).toEqual([deleted.id]);
    expect(tabs).toHaveLength(6);
  });

  it('keeps newer local changes when an older backup is restored', async () => {
    const { tabs } = await seed();
    const zip = await createBackup();
    await new Promise((r) => setTimeout(r, 5));
    await repo.updateTabContent(tabs[0].id, doc('По-нова бележка'));
    const r = await restoreBackup(await readBackup(zip));
    expect(r.tabs).toBe(0);
    expect((await repo.getTab(tabs[0].id))!.text).toBe('По-нова бележка');
  });

  it('restoring the same backup twice changes nothing the second time', async () => {
    await seed();
    const zip = await createBackup();
    const r = await restoreBackup(await readBackup(zip));
    expect(r).toMatchObject({ analyzers: 0, tabs: 0, files: 0, settings: false });
  });

  it('brings deletions from the backup (tombstones win when newer)', async () => {
    const { a } = await seed();
    const otherDevice = await createBackup();
    await new Promise((r) => setTimeout(r, 5));
    await repo.deleteAnalyzer(a.id);
    const withDeletion = await createBackup();
    await wipe();
    await restoreBackup(await readBackup(otherDevice));
    expect(await repo.listAnalyzers()).toHaveLength(1);
    await restoreBackup(await readBackup(withDeletion));
    expect(await repo.listAnalyzers()).toEqual([]);
  });

  it('refuses damaged files, foreign zips and backups from a newer app', async () => {
    const code = (p: Promise<unknown>) => p.then(() => 'ok', (e: unknown) => (e instanceof BackupError ? e.code : 'other'));
    expect(await code(readBackup(new Blob(['това не е zip'])))).toBe('invalid');
    expect(await code(readBackup(new Blob([zipSync({ 'snimka.jpg': strToU8('x') })])))).toBe('invalid');
    const manifest = (extra: object) =>
      new Blob([zipSync({ 'backup.json': strToU8(JSON.stringify({ format: 'lab-notes-backup', version: 1, exportedAt: 1, data: {}, ...extra })) })]);
    expect(await code(readBackup(manifest({ schema: DB_VERSION + 1 })))).toBe('newer');
    expect(await code(readBackup(manifest({ version: 99 })))).toBe('newer');
    expect(await code(readBackup(manifest({ format: 'other' })))).toBe('invalid');
  });

  it('drops malformed records and unsafe links from a backup', async () => {
    const data = {
      analyzers: [{ id: 'a1', name: 'Добър', createdAt: 1, updatedAt: 1, deletedAt: null, order: 0, color: '#123456' }, { name: 'без id' }],
      tabs: [
        {
          id: 't1',
          analyzerId: 'a1',
          name: 'Таб',
          createdAt: 1,
          updatedAt: 1,
          deletedAt: null,
          order: 0,
          color: 'not-a-color',
          content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'връзка', marks: [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }] }] }] },
        },
      ],
      attachments: [{ id: 'f1', tabId: 't1', analyzerId: 'a1', kind: 'exe', createdAt: 1, updatedAt: 1, deletedAt: null }],
      settings: { theme: 'neon', templateTabs: [{ id: 'x', name: 'Шаблон' }, { id: 'y' }] },
    };
    const zip = new Blob([zipSync({ 'backup.json': strToU8(JSON.stringify({ format: 'lab-notes-backup', version: 1, schema: 2, exportedAt: 1, data })) })]);
    const parsed = await readBackup(zip);
    expect(parsed.manifest.data.analyzers).toHaveLength(1);
    expect(parsed.manifest.data.attachments).toHaveLength(0);
    expect(parsed.manifest.data.tabs[0].color).toBeNull();
    expect(parsed.manifest.data.settings).toMatchObject({ theme: 'system', templateTabs: [{ id: 'x', name: 'Шаблон', color: null }] });
    await restoreBackup(parsed);
    const tab = (await repo.getTab('t1'))!;
    expect(tab.text).toBe('връзка');
    expect(JSON.stringify(tab.content)).not.toContain('javascript:');
  });

  it('records the time of the last backup', async () => {
    expect((await repo.getBackupState()).lastBackupAt).toBeNull();
    await repo.markBackupDone(12345);
    expect((await repo.getBackupState()).lastBackupAt).toBe(12345);
  });
});

describe('backup reminder', () => {
  const now = 100 * DAY;
  it('stays quiet without data or with a recent backup', () => {
    expect(isBackupOverdue({ lastBackupAt: null, firstDataAt: null, now })).toBe(false);
    expect(isBackupOverdue({ lastBackupAt: now - 13 * DAY, firstDataAt: 0, now })).toBe(false);
    expect(isBackupOverdue({ lastBackupAt: null, firstDataAt: now - 3 * DAY, now })).toBe(false);
  });
  it('reminds 14 days after the last backup or sync, or after the first data', () => {
    expect(isBackupOverdue({ lastBackupAt: now - 14 * DAY, firstDataAt: 0, now })).toBe(true);
    expect(isBackupOverdue({ lastBackupAt: null, firstDataAt: now - 20 * DAY, now })).toBe(true);
    expect(isBackupOverdue({ lastBackupAt: now - 30 * DAY, lastSyncAt: now - DAY, firstDataAt: 0, now })).toBe(false);
  });
});
