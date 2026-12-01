import { bg } from '../i18n/bg';
import { DriveClient, FOLDER_MIME, q, type DriveFile } from './drive';
import type { RemoteFile, SyncProvider } from './types';

const TAG = 'labNotes';
const byTag = (value: string) => `appProperties has { key='${TAG}' and value='${value}' }`;
const oldestFirst = (a: DriveFile, b: DriveFile) => (a.createdTime ?? '').localeCompare(b.createdTime ?? '');

/**
 * Google Drive layout (scope drive.file: the app only sees what it created):
 *   Лабораторни бележки/                  folder (appProperties labNotes=root)
 *     apparat-<analyzerId>.json           one per analyzer, its tabs and file records
 *     Файлове/                            folder (labNotes=files)
 *       <attachmentId>-<name>             attachment files (labNotes=blob)
 */
export class GoogleDriveProvider implements SyncProvider {
  private rootId: string | null = null;
  private filesId: string | null = null;

  constructor(private drive: DriveClient) {}

  async prepare(): Promise<void> {
    const roots = (await this.drive.list(`mimeType = '${FOLDER_MIME}' and trashed = false and ${byTag('root')}`)).sort(oldestFirst);
    this.rootId = roots[0]?.id ?? (await this.drive.createFolder(bg.sync.folderName, null, { [TAG]: 'root' })).id;
    const sub = (
      await this.drive.list(`${q(this.rootId)} in parents and mimeType = '${FOLDER_MIME}' and trashed = false and ${byTag('files')}`)
    ).sort(oldestFirst);
    this.filesId = sub[0]?.id ?? (await this.drive.createFolder(bg.sync.filesFolderName, this.rootId, { [TAG]: 'files' })).id;
  }

  async listGroups(): Promise<Map<string, RemoteFile>> {
    const files = await this.drive.list(`${q(this.rootId!)} in parents and trashed = false and ${byTag('group')}`);
    const out = new Map<string, RemoteFile & { modified: string }>();
    for (const f of files) {
      const gid = f.appProperties?.analyzerId;
      if (!gid || !f.modifiedTime) continue;
      // If two devices created the same file at once, use the most recently changed one.
      const prev = out.get(gid);
      if (!prev || f.modifiedTime > prev.modified) out.set(gid, { id: f.id, version: f.modifiedTime, modified: f.modifiedTime });
    }
    return new Map([...out].map(([gid, f]) => [gid, { id: f.id, version: f.version }]));
  }

  async readGroup(file: RemoteFile): Promise<unknown> {
    return (await this.drive.download(file.id)).json();
  }

  async writeGroup(analyzerId: string, existing: RemoteFile | undefined, data: unknown): Promise<RemoteFile> {
    const body = new Blob([JSON.stringify(data)], { type: 'application/json' });
    const f = existing
      ? await this.drive.uploadMultipart({}, body, existing.id)
      : await this.drive.uploadMultipart(
          {
            name: `apparat-${analyzerId}.json`,
            mimeType: 'application/json',
            parents: [this.rootId!],
            appProperties: { [TAG]: 'group', analyzerId },
          },
          body,
        );
    return { id: f.id, version: f.modifiedTime ?? String(Date.now()) };
  }

  async listBlobs(): Promise<Map<string, string>> {
    const files = await this.drive.list(`${q(this.filesId!)} in parents and trashed = false and ${byTag('blob')}`);
    const out = new Map<string, string>();
    for (const f of files) if (f.appProperties?.attachmentId) out.set(f.appProperties.attachmentId, f.id);
    return out;
  }

  async readBlob(fileId: string): Promise<Blob> {
    return (await this.drive.download(fileId)).blob();
  }

  async writeBlob(attachmentId: string, name: string, blob: Blob): Promise<string> {
    const f = await this.drive.uploadResumable(
      { name: `${attachmentId}-${name}`, parents: [this.filesId!], appProperties: { [TAG]: 'blob', attachmentId } },
      blob,
    );
    return f.id;
  }

  async deleteBlob(fileId: string): Promise<void> {
    await this.drive.remove(fileId);
  }
}
