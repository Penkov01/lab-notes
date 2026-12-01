import { strFromU8, strToU8, Unzip, UnzipInflate, Zip, ZipDeflate, ZipPassThrough } from 'fflate';
import { DB_VERSION } from '../db/db';
import * as repo from '../db/repo';
import { bg } from '../i18n/bg';
import { downloadName } from '../lib/attachments';
import { fileStamp } from '../lib/format';
import { toSnapshot } from './validate';

/**
 * Backup file: a ZIP with
 *   backup.json                 every record (incl. trash and tombstones) + settings
 *   files/<attachment id>/<name> the attachment files, stored as they are
 */

export const BACKUP_FORMAT = 'lab-notes-backup';
export const BACKUP_VERSION = 1;
const MANIFEST = 'backup.json';

export interface BackupManifest {
  format: typeof BACKUP_FORMAT;
  version: number;
  /** Database schema version of the app that wrote the backup. */
  schema: number;
  exportedAt: number;
  app: { version: string; build: string };
  data: repo.Snapshot;
}

export type BackupErrorCode = 'invalid' | 'newer';

export class BackupError extends Error {
  constructor(readonly code: BackupErrorCode) {
    super(`backup: ${code}`);
  }
}

export function backupFileName(at: number): string {
  return `${bg.backup.fileName(fileStamp(at))}.zip`;
}

type Progress = (done: number, total: number) => void;

/** Builds the backup ZIP piece by piece (one file in memory at a time). */
export async function createBackup(onProgress?: Progress, at: number = Date.now()): Promise<Blob> {
  const data = await repo.readSnapshot();
  const manifest: BackupManifest = {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    schema: DB_VERSION,
    exportedAt: at,
    app: { version: __APP_VERSION__, build: __APP_BUILD__ },
    data,
  };

  const parts: Blob[] = [];
  let pending: Uint8Array[] = [];
  let pendingBytes = 0;
  // Move finished chunks into Blobs regularly so the browser can keep them out of memory.
  const compact = () => {
    if (pending.length) parts.push(new Blob(pending as BlobPart[]));
    pending = [];
    pendingBytes = 0;
  };

  let zip!: Zip;
  const finished = new Promise<void>((resolve, reject) => {
    zip = new Zip((err, chunk, final) => {
      if (err) return reject(err);
      pending.push(chunk);
      pendingBytes += chunk.length;
      if (pendingBytes > 16 * 1024 * 1024) compact();
      if (final) resolve();
    });
  });

  const json = new ZipDeflate(MANIFEST, { level: 6 });
  zip.add(json);
  json.push(strToU8(JSON.stringify(manifest)), true);

  const files = data.attachments.filter((a) => !a.purged);
  onProgress?.(0, files.length);
  for (const [i, a] of files.entries()) {
    const blob = await repo.getAttachmentBlob(a.id);
    if (blob) {
      // Photos and PDFs are already compressed: store them as they are.
      const entry = new ZipPassThrough(`files/${a.id}/${downloadName(a.name, a.mime)}`);
      zip.add(entry);
      entry.push(new Uint8Array(await blob.arrayBuffer()), true);
    }
    onProgress?.(i + 1, files.length);
  }
  zip.end();
  await finished;
  compact();
  return new Blob(parts, { type: 'application/zip' });
}

export interface ParsedBackup {
  manifest: BackupManifest;
  files: Map<string, Blob>;
  summary: { exportedAt: number; analyzers: number; tabs: number; files: number };
}

/** Reads and checks a backup ZIP. Throws BackupError('invalid' | 'newer'). */
export async function readBackup(file: Blob): Promise<ParsedBackup> {
  const files = new Map<string, Blob>();
  let manifestText: string | null = null;

  try {
    await new Promise<void>((resolve, reject) => {
      const unzip = new Unzip((entry) => {
        const chunks: Uint8Array[] = [];
        entry.ondata = (err, data, final) => {
          if (err) return reject(err);
          chunks.push(data);
          if (!final) return;
          if (entry.name === MANIFEST) {
            manifestText = strFromU8(concat(chunks));
          } else {
            const m = /^files\/([^/]+)\//.exec(entry.name);
            if (m) files.set(m[1], new Blob(chunks as BlobPart[]));
          }
        };
        entry.start();
      });
      unzip.register(UnzipInflate);
      const reader = file.stream().getReader();
      const pump = async (): Promise<void> => {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) {
            unzip.push(new Uint8Array(0), true);
            return resolve();
          }
          unzip.push(value);
        }
      };
      pump().catch(reject);
    });
  } catch {
    throw new BackupError('invalid');
  }

  if (manifestText === null) throw new BackupError('invalid');
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(manifestText) as Record<string, unknown>;
  } catch {
    throw new BackupError('invalid');
  }
  if (raw.format !== BACKUP_FORMAT || typeof raw.version !== 'number' || typeof raw.exportedAt !== 'number') {
    throw new BackupError('invalid');
  }
  if (raw.version > BACKUP_VERSION || (typeof raw.schema === 'number' && raw.schema > DB_VERSION)) {
    throw new BackupError('newer');
  }
  const data = toSnapshot(raw.data);
  if (!data) throw new BackupError('invalid');

  const live = <T extends { deletedAt: number | null }>(xs: T[]) => xs.filter((x) => x.deletedAt === null).length;
  return {
    manifest: { ...(raw as unknown as BackupManifest), data },
    files,
    summary: {
      exportedAt: raw.exportedAt,
      analyzers: live(data.analyzers),
      tabs: live(data.tabs),
      files: live(data.attachments),
    },
  };
}

export function restoreBackup(parsed: ParsedBackup): Promise<repo.MergeResult> {
  return repo.mergeSnapshot(parsed.manifest.data, parsed.files);
}

function concat(chunks: Uint8Array[]): Uint8Array {
  if (chunks.length === 1) return chunks[0];
  const out = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
  let o = 0;
  for (const c of chunks) {
    out.set(c, o);
    o += c.length;
  }
  return out;
}
