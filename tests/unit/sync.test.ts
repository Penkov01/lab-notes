import { afterEach, describe, expect, it } from 'vitest';
import { closeDB, DB_NAME, useDatabaseName } from '../../src/db/db';
import * as repo from '../../src/db/repo';
import type { Tab } from '../../src/db/types';
import { syncOnce } from '../../src/sync/engine';
import { mergeHistory, mergeRecord } from '../../src/sync/merge';
import { AuthRequiredError, OfflineError } from '../../src/sync/types';
import { MemoryDrive } from './memoryDrive';

const DAY = 24 * 60 * 60 * 1000;
const tick = () => new Promise((r) => setTimeout(r, 3));
const doc = (text: string) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] });

/** Switches the "current device" (each device has its own database). */
const device = (name: 'A' | 'B') => useDatabaseName(`lab-notes-device-${name}`);

afterEach(async () => {
  for (const name of ['A', 'B']) {
    await device(name as 'A' | 'B');
    await closeDB();
    await new Promise<void>((resolve) => {
      const req = indexedDB.deleteDatabase(`lab-notes-device-${name}`);
      req.onsuccess = req.onerror = req.onblocked = () => resolve();
    });
  }
  await useDatabaseName(DB_NAME);
});

async function setupTwoDevices() {
  const drive = new MemoryDrive();
  await device('A');
  const a = await repo.createAnalyzer({ name: 'Хематология', model: '', description: '', color: '#2563eb' });
  const tabs = await repo.listTabs(a.id);
  await syncOnce(drive);
  await device('B');
  await syncOnce(drive);
  return { drive, a, tabs };
}

describe('sync between two devices', () => {
  it('an edit on A appears on B, including attachment files', async () => {
    const { drive, a, tabs } = await setupTwoDevices();
    await device('A');
    await repo.updateTabContent(tabs[0].id, doc('Контролите се пускат в 7:30'));
    await repo.updateTab(tabs[1].id, { name: 'Ново име', color: '#db2777' });
    const file = await repo.addAttachment(tabs[0].id, {
      blob: new Blob(['снимка-байтове'], { type: 'image/jpeg' }),
      mime: 'image/jpeg',
      kind: 'image',
      name: 'Екран',
      width: 1,
      height: 1,
      pageCount: null,
      thumb: null,
    });
    const up = await syncOnce(drive);
    expect(up).toMatchObject({ pushed: 1, filesUp: 1 });

    await device('B');
    const down = await syncOnce(drive);
    expect(down).toMatchObject({ pulled: 1, filesDown: 1, conflicts: 0 });
    const bTabs = await repo.listTabs(a.id);
    expect(bTabs[0].text).toBe('Контролите се пускат в 7:30');
    expect(bTabs[1]).toMatchObject({ name: 'Ново име', color: '#db2777' });
    expect((await repo.listAttachments(tabs[0].id)).map((x) => x.name)).toEqual(['Екран']);
    expect(await (await repo.getAttachmentBlob(file.id))!.text()).toBe('снимка-байтове');
  });

  it('only downloads analyzers that changed', async () => {
    const drive = new MemoryDrive();
    await device('A');
    const a1 = await repo.createAnalyzer({ name: 'Едно', model: '', description: '', color: '#2563eb' });
    await repo.createAnalyzer({ name: 'Две', model: '', description: '', color: '#2563eb' });
    await syncOnce(drive);
    await device('B');
    await syncOnce(drive);
    expect((await syncOnce(drive)).pulled).toBe(0); // nothing new
    await device('A');
    await repo.updateAnalyzer(a1.id, { name: 'Едно (ново)' });
    await syncOnce(drive);
    await device('B');
    drive.reads = 0;
    await syncOnce(drive);
    expect(drive.reads).toBe(1);
    expect((await repo.listAnalyzers()).map((x) => x.name)).toEqual(['Едно (ново)', 'Две']);
  });

  it('deletions propagate and are not resurrected', async () => {
    const { drive, a, tabs } = await setupTwoDevices();
    await device('A');
    await repo.deleteAnalyzer(a.id);
    await syncOnce(drive);

    await device('B');
    await syncOnce(drive);
    expect(await repo.listAnalyzers()).toEqual([]);
    expect(await repo.listTabs(a.id)).toEqual([]);
    await syncOnce(drive); // B had the old live copy: it must not come back
    await device('A');
    await syncOnce(drive);
    expect(await repo.listAnalyzers()).toEqual([]);

    // Purge after 30 days on A also reaches B (content gone, tombstone kept).
    const deletedAt = (await repo.getAnalyzer(a.id))!.deletedAt!;
    await repo.purgeExpired(deletedAt + 30 * DAY);
    await syncOnce(drive);
    await device('B');
    await syncOnce(drive);
    expect(await repo.getAnalyzer(a.id)).toMatchObject({ purged: true, name: '' });
    expect((await repo.getTab(tabs[0].id))!.purged).toBe(true);
  });

  it('a deleted tab on one device and an untouched copy on the other: the deletion wins', async () => {
    const { drive, a, tabs } = await setupTwoDevices();
    await device('B');
    await repo.deleteTab(tabs[2].id);
    await syncOnce(drive);
    await device('A');
    await syncOnce(drive);
    expect((await repo.listTabs(a.id)).map((t) => t.id)).not.toContain(tabs[2].id);
    expect((await repo.listTrash()).map((i) => repo.trashRecord(i).id)).toEqual([tabs[2].id]);
  });

  it('same tab changed on both devices: newest wins, the older one is kept in "Предишни версии"', async () => {
    const { drive, tabs } = await setupTwoDevices();
    const id = tabs[0].id;
    await device('A');
    await repo.updateTabContent(id, doc('Версия от телефона'));
    await tick();
    await device('B');
    await repo.updateTabContent(id, doc('Версия от лаптопа')); // newer
    await device('A');
    await syncOnce(drive);
    await device('B');
    const report = await syncOnce(drive);
    expect(report.conflicts).toBe(1);
    const onB = (await repo.getTab(id))!;
    expect(onB.text).toBe('Версия от лаптопа');
    expect(onB.history!.map((v) => v.text)).toEqual(['Версия от телефона']);

    await device('A');
    await syncOnce(drive);
    const onA = (await repo.getTab(id))!;
    expect(onA.text).toBe('Версия от лаптопа');
    expect(onA.history!.map((v) => v.text)).toEqual(['Версия от телефона']);
    // Settled: another round changes nothing.
    expect(await syncOnce(drive)).toMatchObject({ pushed: 0, conflicts: 0 });
  });

  it('rename on one device and a note edit on the other: both are kept', async () => {
    const { drive, a, tabs } = await setupTwoDevices();
    await device('A');
    await repo.updateTab(tabs[3].id, { name: 'Успоредни проби' });
    await syncOnce(drive);
    await tick();
    await device('B');
    await repo.updateTabContent(tabs[3].id, doc('Пет проби'));
    await syncOnce(drive);
    const t = (await repo.listTabs(a.id)).find((x) => x.id === tabs[3].id)!;
    expect(t).toMatchObject({ name: 'Успоредни проби', text: 'Пет проби' });
    expect(t.history).toBeUndefined();
  });

  it('an expired token never loses changes', async () => {
    const { drive, a, tabs } = await setupTwoDevices();
    await device('A');
    await repo.updateTabContent(tabs[0].id, doc('Написано без връзка с Google'));
    drive.tokenValid = false;
    await expect(syncOnce(drive)).rejects.toBeInstanceOf(AuthRequiredError);
    expect((await repo.getTab(tabs[0].id))!.text).toBe('Написано без връзка с Google');
    await repo.updateTabContent(tabs[1].id, doc('Още една бележка'));

    drive.tokenValid = true; // reconnected
    await syncOnce(drive);
    await device('B');
    await syncOnce(drive);
    const bTabs = await repo.listTabs(a.id);
    expect(bTabs[0].text).toBe('Написано без връзка с Google');
    expect(bTabs[1].text).toBe('Още една бележка');
  });

  it('offline: nothing changes and the edits sync later', async () => {
    const { drive, tabs } = await setupTwoDevices();
    await device('A');
    await repo.updateTabContent(tabs[0].id, doc('офлайн'));
    drive.offline = true;
    await expect(syncOnce(drive)).rejects.toBeInstanceOf(OfflineError);
    drive.offline = false;
    expect((await syncOnce(drive)).pushed).toBe(1);
  });

  it('an edit made while a sync is running is not overwritten', async () => {
    const { drive, tabs } = await setupTwoDevices();
    const id = tabs[0].id;
    await device('A');
    await repo.updateTabContent(id, doc('От другото устройство'));
    await syncOnce(drive);
    await device('B');
    await tick();
    // While B downloads, the user keeps typing on B.
    drive.onRead = async () => {
      drive.onRead = undefined;
      await repo.updateTabContent(id, doc('Пиша в момента'));
    };
    await syncOnce(drive);
    expect((await repo.getTab(id))!.text).toBe('Пиша в момента');
    // Next round merges properly: the typing wins, the other version is kept.
    await syncOnce(drive);
    const t = (await repo.getTab(id))!;
    expect(t.text).toBe('Пиша в момента');
    expect(t.history!.map((v) => v.text)).toContain('От другото устройство');
    await device('A');
    await syncOnce(drive);
    expect((await repo.getTab(id))!.text).toBe('Пиша в момента');
  });

  it('a new device gets everything on its first sync', async () => {
    const { drive, a } = await setupTwoDevices();
    await device('B');
    expect((await repo.listAnalyzers()).map((x) => x.id)).toEqual([a.id]);
    expect(await repo.listTabs(a.id)).toHaveLength(6);
    expect((await syncOnce(drive)).pushed).toBe(0);
  });
});

describe('merge rules', () => {
  const tab = (over: Partial<Tab>): Tab => ({
    id: 't',
    analyzerId: 'a',
    name: 'Таб',
    color: null,
    order: 0,
    content: doc('x'),
    text: 'x',
    contentUpdatedAt: 1,
    createdAt: 1,
    updatedAt: 1,
    deletedAt: null,
    ...over,
  });

  it('keeps at most 5 previous versions, newest first, without duplicates', () => {
    const v = (n: number) => ({ content: null, text: `v${n}`, contentUpdatedAt: n, keptAt: n });
    const h = mergeHistory([v(1), v(2), v(3)], [v(3), v(4), v(5), v(6)]);
    expect(h.map((x) => x.text)).toEqual(['v6', 'v5', 'v4', 'v3', 'v2']);
  });

  it('no conflict when only one side changed the note since the last sync', () => {
    const base = { id: 't', updatedAt: 1, contentUpdatedAt: 1 };
    const local = tab({});
    const remote = tab({ content: doc('ново'), text: 'ново', contentUpdatedAt: 5, updatedAt: 5 });
    const { record: merged, conflict } = mergeRecord('tab', local, remote, base, 10);
    expect(conflict).toBe(false);
    expect(merged.text).toBe('ново');
    expect(merged.history).toBeUndefined();
  });

  it('a purge on either side wins', () => {
    const local = tab({ content: doc('редакция'), text: 'редакция', contentUpdatedAt: 5, updatedAt: 5 });
    const remote = tab({ purged: true, content: null, text: '', deletedAt: 1, updatedAt: 9 });
    expect(mergeRecord('tab', local, remote, undefined, 10).record.purged).toBe(true);
  });
});
