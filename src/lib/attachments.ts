import type { NewAttachment } from '../db/repo';
import type { AttachmentKind } from '../db/types';
import { pdfInfo } from './pdf';

export const MAX_FILE_BYTES = 25 * 1024 * 1024;
export const MAX_IMAGE_SIDE = 1600;
export const IMAGE_QUALITY = 0.8;
export const THUMB_SIDE = 360;

export type AttachmentErrorCode = 'tooLarge' | 'unsupported' | 'readFailed';

export class AttachmentError extends Error {
  constructor(
    readonly code: AttachmentErrorCode,
    readonly fileName: string,
  ) {
    super(`${code}: ${fileName}`);
  }
}

const IMAGE_EXT = /\.(jpe?g|png|webp|gif|bmp|avif|heic|heif)$/i;

export function kindOf(file: { type: string; name: string }): AttachmentKind | null {
  const type = file.type.toLowerCase();
  if (type === 'application/pdf' || /\.pdf$/i.test(file.name)) return 'pdf';
  if ((type.startsWith('image/') && type !== 'image/svg+xml') || IMAGE_EXT.test(file.name)) return 'image';
  return null;
}

/** File name without its extension ("scan.final.pdf" -> "scan.final"). */
export function baseName(fileName: string): string {
  const trimmed = fileName.trim();
  const dot = trimmed.lastIndexOf('.');
  const base = dot > 0 ? trimmed.slice(0, dot) : trimmed;
  return base.trim() || trimmed || '-';
}

const EXT_BY_MIME: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/bmp': 'bmp',
  'image/avif': 'avif',
  'image/heic': 'heic',
  'image/heif': 'heif',
  'application/pdf': 'pdf',
};

/** Name for saving the file: Windows-safe, with the right extension. */
export function downloadName(name: string, mime: string): string {
  const ext = EXT_BY_MIME[mime] ?? '';
  // eslint-disable-next-line no-control-regex
  const safe = name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/[. ]+$/, '') || 'file';
  if (!ext || safe.toLowerCase().endsWith(`.${ext}`)) return safe;
  return `${safe}.${ext}`;
}

/** Draws an image source scaled to w x h and encodes it (white background for JPEG). */
async function drawToBlob(source: CanvasImageSource, w: number, h: number, type: string, quality: number): Promise<Blob> {
  if (typeof OffscreenCanvas !== 'undefined') {
    const canvas = new OffscreenCanvas(w, h);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('No 2D context');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, 0, 0, w, h);
    return canvas.convertToBlob({ type, quality });
  }
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('No 2D context');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, w, h);
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Encoding failed'))), type, quality),
  );
}

const fit = (w: number, h: number, max: number) => {
  const s = Math.min(1, max / Math.max(w, h));
  return { w: Math.max(1, Math.round(w * s)), h: Math.max(1, Math.round(h * s)), scaled: s < 1 };
};

interface ImageResult {
  blob: Blob;
  mime: string;
  width: number;
  height: number;
  thumb: Blob;
}

/**
 * Downscales to at most 1600 px (longest side) and re-encodes as JPEG (quality 0.8).
 * Keeps the original when re-encoding would not make it smaller, and for GIFs (animation).
 * Re-encoding also drops EXIF data such as GPS location.
 */
export async function compressImage(file: Blob): Promise<ImageResult> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  try {
    const { width, height } = bitmap;
    const target = fit(width, height, MAX_IMAGE_SIDE);
    let blob: Blob = file;
    let mime = file.type || 'image/jpeg';
    let size = { w: width, h: height };
    if (mime !== 'image/gif') {
      const jpeg = await drawToBlob(bitmap, target.w, target.h, 'image/jpeg', IMAGE_QUALITY);
      if (target.scaled || jpeg.size < file.size) {
        blob = jpeg;
        mime = 'image/jpeg';
        size = target;
      }
    }
    const t = fit(width, height, THUMB_SIDE);
    const thumb = await drawToBlob(bitmap, t.w, t.h, 'image/jpeg', 0.75);
    return { blob, mime, width: size.w, height: size.h, thumb };
  } finally {
    bitmap.close();
  }
}

/** Thumbnail for an existing attachment file (used when it is missing, e.g. after a restore). */
export async function makeThumb(blob: Blob, kind: AttachmentKind): Promise<Blob | null> {
  if (kind === 'pdf') return (await pdfInfo(blob, THUMB_SIDE)).thumb;
  const bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' });
  try {
    const t = fit(bitmap.width, bitmap.height, THUMB_SIDE);
    return await drawToBlob(bitmap, t.w, t.h, 'image/jpeg', 0.75);
  } finally {
    bitmap.close();
  }
}

/**
 * Turns a picked file into an attachment ready to store. Images are compressed (if that
 * fails, the original is kept); PDFs get a first-page thumbnail when possible.
 * Throws AttachmentError for unsupported or too large files.
 */
export async function processFile(file: File, displayName?: string): Promise<NewAttachment> {
  const kind = kindOf(file);
  if (!kind) throw new AttachmentError('unsupported', file.name);
  const name = displayName ?? baseName(file.name);

  if (kind === 'pdf') {
    if (file.size > MAX_FILE_BYTES) throw new AttachmentError('tooLarge', file.name);
    let thumb: Blob | null = null;
    let pageCount: number | null = null;
    try {
      ({ thumb, pageCount } = await pdfInfo(file, THUMB_SIDE));
    } catch (err) {
      console.warn('PDF preview failed', err);
    }
    const blob = file.type === 'application/pdf' ? file : new Blob([file], { type: 'application/pdf' });
    return { blob, mime: 'application/pdf', kind, name, width: null, height: null, pageCount, thumb };
  }

  let result: ImageResult | null = null;
  try {
    result = await compressImage(file);
  } catch (err) {
    // E.g. a format this browser cannot decode: keep the original file.
    console.warn('Image compression failed, keeping the original', err);
  }
  const blob = result?.blob ?? file;
  if (blob.size > MAX_FILE_BYTES) throw new AttachmentError('tooLarge', file.name);
  return {
    blob,
    mime: result?.mime ?? (file.type || 'application/octet-stream'),
    kind,
    name,
    width: result?.width ?? null,
    height: result?.height ?? null,
    pageCount: null,
    thumb: result?.thumb ?? null,
  };
}

export function isQuotaError(err: unknown): boolean {
  const name = (err as { name?: string } | null)?.name;
  return name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED';
}

/** Saves a file to the device (Downloads folder / browser download prompt). */
export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.rel = 'noopener';
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
