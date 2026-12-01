import { describe, expect, it } from 'vitest';
import { getDB } from '../../src/db/db';
import * as repo from '../../src/db/repo';
import { AttachmentError, MAX_FILE_BYTES, baseName, downloadName, kindOf, processFile } from '../../src/lib/attachments';

const DAY = 24 * 60 * 60 * 1000;
const input = (name: string) => ({ name, model: '', description: '', color: '#2563eb' });

async function setup() {
  const a = await repo.createAnalyzer(input('Апарат'));
  const [tab] = await repo.listTabs(a.id);
  return { a, tab };
}

const file = (name: string, bytes = 'данни') => ({
  blob: new Blob([bytes], { type: 'image/jpeg' }),
  mime: 'image/jpeg',
  kind: 'image' as const,
  name,
  width: 10,
  height: 10,
  pageCount: null,
  thumb: new Blob(['thumb'], { type: 'image/jpeg' }),
});

describe('attachments in the database', () => {
  it('stores the file, its thumbnail and metadata', async () => {
    const { tab } = await setup();
    const att = await repo.addAttachment(tab.id, file('Грешка E-12'));
    expect(att).toMatchObject({ tabId: tab.id, name: 'Грешка E-12', mime: 'image/jpeg', kind: 'image', deletedAt: null });
    expect(att.size).toBe(new Blob(['данни']).size);
    expect(await (await repo.getAttachmentBlob(att.id))!.text()).toBe('данни');
    expect(await (await repo.getThumb(att.id))!.text()).toBe('thumb');
    expect((await repo.listAttachments(tab.id)).map((x) => x.id)).toEqual([att.id]);
  });

  it('renames without touching the file', async () => {
    const { tab } = await setup();
    const att = await repo.addAttachment(tab.id, file('стар'));
    const renamed = await repo.renameAttachment(att.id, '  нов  ');
    expect(renamed.name).toBe('нов');
    expect(await (await repo.getAttachmentBlob(att.id))!.text()).toBe('данни');
    await expect(repo.renameAttachment(att.id, ' ')).rejects.toThrow();
  });

  it('refuses files for deleted tabs', async () => {
    const { tab } = await setup();
    await repo.deleteTab(tab.id);
    await expect(repo.addAttachment(tab.id, file('x'))).rejects.toThrow();
  });

  it('moves a file to the trash and restores it', async () => {
    const { tab } = await setup();
    const att = await repo.addAttachment(tab.id, file('снимка'));
    await repo.deleteAttachment(att.id);
    expect(await repo.listAttachments(tab.id)).toEqual([]);
    const trash = await repo.listTrash();
    expect(trash).toHaveLength(1);
    expect(trash[0]).toMatchObject({ kind: 'attachment', tabName: tab.name, analyzerName: 'Апарат' });
    await repo.restoreAttachment(att.id);
    expect(await repo.listAttachments(tab.id)).toHaveLength(1);
  });

  it('restoring a file brings back its deleted tab and analyzer', async () => {
    const { a, tab } = await setup();
    const att = await repo.addAttachment(tab.id, file('снимка'));
    await repo.deleteAttachment(att.id);
    await repo.deleteTab(tab.id);
    await repo.deleteAnalyzer(a.id);
    await repo.restoreAttachment(att.id);
    expect((await repo.listAnalyzers()).map((x) => x.id)).toEqual([a.id]);
    expect((await repo.listTabs(a.id)).map((t) => t.id)).toContain(tab.id);
    expect(await repo.listAttachments(tab.id)).toHaveLength(1);
    // The other tabs deleted with the analyzer are still in the trash, listed one by one.
    const trash = await repo.listTrash();
    expect(trash.filter((i) => i.kind === 'tab')).toHaveLength(5);
  });

  it('files of a deleted tab are hidden and counted in the trash', async () => {
    const { a, tab } = await setup();
    await repo.addAttachment(tab.id, file('1'));
    await repo.addAttachment(tab.id, file('2'));
    await repo.deleteTab(tab.id);
    const [item] = await repo.listTrash();
    expect(item).toMatchObject({ kind: 'tab', fileCount: 2 });
    await repo.restoreTab(tab.id);
    expect(await repo.listAttachments(tab.id)).toHaveLength(2);
    await repo.deleteAnalyzer(a.id);
    const [analyzerItem] = await repo.listTrash();
    expect(analyzerItem).toMatchObject({ kind: 'analyzer', tabCount: 6, fileCount: 2 });
  });

  it('purging removes file data but keeps tombstones', async () => {
    const { a, tab } = await setup();
    const kept = await repo.addAttachment(tab.id, file('остава'));
    const gone = await repo.addAttachment(tab.id, file('изтрит'));
    await repo.deleteAttachment(gone.id);
    const deletedAt = (await repo.getAttachment(gone.id))!.deletedAt!;
    await repo.purgeExpired(deletedAt + 30 * DAY);
    const db = await getDB();
    expect(await db.get('blobs', gone.id)).toBeUndefined();
    expect(await db.get('thumbs', gone.id)).toBeUndefined();
    expect(await repo.getAttachment(gone.id)).toMatchObject({ purged: true, name: '', size: 0 });
    expect(await repo.getAttachmentBlob(kept.id)).toBeDefined();

    // Purging an analyzer purges the files of all its tabs.
    await repo.deleteAnalyzer(a.id);
    await repo.emptyTrash();
    expect(await db.get('blobs', kept.id)).toBeUndefined();
    expect(await repo.getAttachment(kept.id)).toMatchObject({ purged: true });
  });
});

describe('file helpers', () => {
  it('accepts images and PDFs only', () => {
    expect(kindOf({ type: 'image/jpeg', name: 'a.jpg' })).toBe('image');
    expect(kindOf({ type: '', name: 'IMG_1.HEIC' })).toBe('image');
    expect(kindOf({ type: 'application/pdf', name: 'x' })).toBe('pdf');
    expect(kindOf({ type: '', name: 'Ръководство.PDF' })).toBe('pdf');
    expect(kindOf({ type: 'text/plain', name: 'a.txt' })).toBeNull();
    expect(kindOf({ type: 'image/svg+xml', name: 'a.svg' })).toBeNull();
  });

  it('builds display and download names', () => {
    expect(baseName('scan.final.pdf')).toBe('scan.final');
    expect(baseName('.hidden')).toBe('.hidden');
    expect(downloadName('Грешка E-12', 'image/jpeg')).toBe('Грешка E-12.jpg');
    expect(downloadName('ръководство.pdf', 'application/pdf')).toBe('ръководство.pdf');
    expect(downloadName('a/b:c?', 'application/pdf')).toBe('a_b_c_.pdf');
  });

  it('rejects unsupported and too large files before storing', async () => {
    await expect(processFile(new File(['x'], 'бележка.txt', { type: 'text/plain' }))).rejects.toMatchObject({
      code: 'unsupported',
    });
    const big = new File([new Uint8Array(MAX_FILE_BYTES + 1)], 'голям.pdf', { type: 'application/pdf' });
    const err = await processFile(big).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AttachmentError);
    expect(err).toMatchObject({ code: 'tooLarge', fileName: 'голям.pdf' });
  });
});
