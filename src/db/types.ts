import type { JSONContent } from '@tiptap/core';

export type Id = string;

/**
 * Every synced record carries these fields.
 * - `deletedAt` set: the record is in the trash (or purged, see `purged`).
 * - `purged`: content was removed after 30 days in the trash. The tiny tombstone
 *   stays forever so that deletions propagate correctly during sync.
 */
export interface BaseRecord {
  id: Id;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
  purged?: true;
}

export interface Analyzer extends BaseRecord {
  name: string;
  /** Manufacturer / model, optional (empty string when not set). */
  model: string;
  description: string;
  color: string;
  /** Sort key (fractional, so moving one item only changes that item). */
  order: number;
}

export interface Tab extends BaseRecord {
  analyzerId: Id;
  name: string;
  /** Hex color, or null for the neutral style. */
  color: string | null;
  order: number;
  /** TipTap document JSON, or null when nothing was written yet. */
  content: JSONContent | null;
  /** Plain-text copy of `content`, used by search. */
  text: string;
  /** When the note text last changed (null when never edited). */
  contentUpdatedAt: number | null;
  /**
   * "Предишни версии": when the same tab was changed on two devices, the newest content
   * wins and the other one is kept here (newest first, at most 5).
   */
  history?: TabVersion[];
  /**
   * True when the tab went to the trash because its analyzer was deleted;
   * restoring the analyzer restores these tabs too.
   */
  deletedWithAnalyzer?: boolean;
}

export interface TabVersion {
  content: JSONContent | null;
  text: string;
  /** When this version of the note was written. */
  contentUpdatedAt: number;
  /** When it was moved into the history. */
  keptAt: number;
}

/** What this device last synced for a record (local only, never uploaded). */
export interface SyncBase {
  id: Id;
  updatedAt: number;
  contentUpdatedAt?: number | null;
  /** Values of the mergeable fields at the last sync (for three-way merging). */
  fields?: Record<string, unknown>;
}

export type AttachmentKind = 'image' | 'pdf';

/**
 * A file attached to a tab. The file itself is immutable and lives in the `blobs`
 * store under the same id; renaming changes only this metadata record.
 */
export interface Attachment extends BaseRecord {
  tabId: Id;
  analyzerId: Id;
  /** Display name, without extension (added back on download). */
  name: string;
  mime: string;
  kind: AttachmentKind;
  /** Size of the stored file in bytes. */
  size: number;
  width: number | null;
  height: number | null;
  pageCount: number | null;
}

/** Binary data (the attachment file or its thumbnail), keyed by attachment id. */
export interface BlobRecord {
  id: Id;
  blob: Blob;
}

export interface TemplateTab {
  id: Id;
  name: string;
  color: string | null;
}

export type ThemeSetting = 'light' | 'dark' | 'system';

export interface Settings {
  theme: ThemeSetting;
  /** Tabs created for every new analyzer. */
  templateTabs: TemplateTab[];
  /** When the settings last changed (0 = never); the newer copy wins on restore. */
  updatedAt?: number;
}

export interface MetaRecord<T = unknown> {
  key: string;
  value: T;
}

export type AnalyzerInput = Pick<Analyzer, 'name' | 'model' | 'description' | 'color'>;
export type TabInput = Pick<Tab, 'name' | 'color'>;
export type TabScope = 'one' | 'all';
