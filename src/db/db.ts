import { openDB, type DBSchema, type IDBPDatabase, type IDBPTransaction, type StoreNames } from 'idb';
import type { Analyzer, Attachment, BlobRecord, MetaRecord, Tab } from './types';

export const DB_NAME = 'lab-notes';

export interface LabNotesDB extends DBSchema {
  analyzers: { key: string; value: Analyzer };
  tabs: { key: string; value: Tab; indexes: { analyzerId: string } };
  meta: { key: string; value: MetaRecord };
  attachments: { key: string; value: Attachment; indexes: { tabId: string } };
  blobs: { key: string; value: BlobRecord };
  thumbs: { key: string; value: BlobRecord };
}

type UpgradeTx = IDBPTransaction<LabNotesDB, StoreNames<LabNotesDB>[], 'versionchange'>;
type Migration = (db: IDBPDatabase<LabNotesDB>, tx: UpgradeTx) => void;

/**
 * Schema migrations. NEVER edit or remove an existing entry: only append.
 * Entry i upgrades the database from version i to version i + 1, so an app
 * update only runs the new steps and existing data is kept.
 */
export const migrations: Migration[] = [
  // v1: analyzers, tabs, key-value meta (settings and app state).
  (db) => {
    db.createObjectStore('analyzers', { keyPath: 'id' });
    const tabs = db.createObjectStore('tabs', { keyPath: 'id' });
    tabs.createIndex('analyzerId', 'analyzerId');
    db.createObjectStore('meta', { keyPath: 'key' });
  },
  // v2: attachments (metadata), their files (blobs) and thumbnails.
  (db) => {
    const attachments = db.createObjectStore('attachments', { keyPath: 'id' });
    attachments.createIndex('tabId', 'tabId');
    db.createObjectStore('blobs', { keyPath: 'id' });
    db.createObjectStore('thumbs', { keyPath: 'id' });
  },
];

export const DB_VERSION = migrations.length;

let dbPromise: Promise<IDBPDatabase<LabNotesDB>> | null = null;
let blockedHandler: (() => void) | null = null;

/** Called when a newer version of the app (in another window) needs to upgrade the database. */
export function onDatabaseBlocking(fn: () => void): void {
  blockedHandler = fn;
}

export function openDatabase(version = DB_VERSION): Promise<IDBPDatabase<LabNotesDB>> {
  return openDB<LabNotesDB>(DB_NAME, version, {
    upgrade(db, oldVersion, newVersion, tx) {
      const target = newVersion ?? version;
      for (let v = oldVersion; v < target; v++) migrations[v](db, tx);
    },
    blocking() {
      // Let the newer version proceed; this window must reload to keep working.
      void closeDB();
      blockedHandler?.();
    },
  });
}

export function getDB(): Promise<IDBPDatabase<LabNotesDB>> {
  if (!dbPromise) {
    dbPromise = openDatabase().catch((err: unknown) => {
      dbPromise = null;
      throw err;
    });
  }
  return dbPromise;
}

export async function closeDB(): Promise<void> {
  const p = dbPromise;
  dbPromise = null;
  if (p) (await p.catch(() => null))?.close();
}
