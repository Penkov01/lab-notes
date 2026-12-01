import type { RemoteFile, SyncProvider } from '../../src/sync/types';
import { AuthRequiredError, OfflineError } from '../../src/sync/types';

/** In-memory stand-in for Google Drive (data goes through JSON like over the network). */
export class MemoryDrive implements SyncProvider {
  groups = new Map<string, { id: string; version: number; json: string }>();
  blobs = new Map<string, { id: string; bytes: Uint8Array; name: string }>();
  tokenValid = true;
  offline = false;
  reads = 0;
  private seq = 0;
  /** Runs inside readGroup, to simulate something happening during a sync. */
  onRead?: () => Promise<void>;

  private check() {
    if (this.offline) throw new OfflineError();
    if (!this.tokenValid) throw new AuthRequiredError();
  }
  async prepare() {
    this.check();
  }
  async listGroups() {
    this.check();
    return new Map([...this.groups].map(([gid, f]) => [gid, { id: f.id, version: String(f.version) }]));
  }
  async readGroup(file: RemoteFile) {
    this.check();
    this.reads++;
    await this.onRead?.();
    const f = [...this.groups.values()].find((g) => g.id === file.id)!;
    return JSON.parse(f.json) as unknown;
  }
  async writeGroup(analyzerId: string, existing: RemoteFile | undefined, data: unknown) {
    this.check();
    const prev = this.groups.get(analyzerId);
    const id = existing?.id ?? prev?.id ?? `g${++this.seq}`;
    const version = (prev?.version ?? 0) + 1;
    this.groups.set(analyzerId, { id, version, json: JSON.stringify(data) });
    return { id, version: String(version) };
  }
  async listBlobs() {
    this.check();
    return new Map([...this.blobs].map(([aid, b]) => [aid, b.id]));
  }
  async readBlob(fileId: string) {
    this.check();
    const b = [...this.blobs.values()].find((x) => x.id === fileId)!;
    return new Blob([b.bytes as BlobPart]);
  }
  async writeBlob(attachmentId: string, name: string, blob: Blob) {
    this.check();
    const id = `b${++this.seq}`;
    this.blobs.set(attachmentId, { id, name, bytes: new Uint8Array(await blob.arrayBuffer()) });
    return id;
  }
  async deleteBlob(fileId: string) {
    this.check();
    for (const [aid, b] of this.blobs) if (b.id === fileId) this.blobs.delete(aid);
  }
}
