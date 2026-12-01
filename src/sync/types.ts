import type { Analyzer, Attachment, Tab } from '../db/types';

/** Everything about one analyzer: stored remotely as one file. */
export interface Group {
  analyzer: Analyzer | null;
  tabs: Tab[];
  attachments: Attachment[];
}

export interface RemoteFile {
  id: string;
  /** Changes whenever the file changes (Drive: modifiedTime). */
  version: string;
}

/**
 * A sync backend. GoogleDriveProvider is the real one; tests use an in-memory one.
 * Layout: one file per analyzer (its tabs and attachment records) + one file per
 * attachment's binary data.
 */
export interface SyncProvider {
  /** Creates the folders if needed. Throws AuthRequiredError / OfflineError. */
  prepare(): Promise<void>;
  listGroups(): Promise<Map<string, RemoteFile>>;
  readGroup(file: RemoteFile): Promise<unknown>;
  writeGroup(analyzerId: string, existing: RemoteFile | undefined, data: unknown): Promise<RemoteFile>;
  listBlobs(): Promise<Map<string, string>>;
  readBlob(fileId: string): Promise<Blob>;
  writeBlob(attachmentId: string, name: string, blob: Blob): Promise<string>;
  deleteBlob(fileId: string): Promise<void>;
}

/** The access token is missing or expired: the user must reconnect (one tap). */
export class AuthRequiredError extends Error {
  constructor() {
    super('auth required');
  }
}

/** No connection to the sync service. */
export class OfflineError extends Error {
  constructor() {
    super('offline');
  }
}
