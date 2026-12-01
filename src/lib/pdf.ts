import type { PDFDocumentLoadingTask } from 'pdfjs-dist';
// Only the URL is imported here; the worker file is fetched when a PDF is first opened.
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';

type PdfJs = typeof import('pdfjs-dist');

let loader: Promise<PdfJs> | null = null;

/** Loads pdf.js on demand (it is large and only needed for PDFs). */
export function loadPdfjs(): Promise<PdfJs> {
  loader ??= import('pdfjs-dist/legacy/build/pdf.min.mjs')
    .then((pdfjs) => {
      pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
      return pdfjs;
    })
    .catch((err: unknown) => {
      loader = null;
      throw err;
    });
  return loader;
}

/** Bundled data files (copied to public/pdfjs by scripts/copy-pdfjs-assets.mjs), so PDFs render offline. */
function assetOptions() {
  const base = new URL(`${import.meta.env.BASE_URL}pdfjs/`, window.location.href).href;
  return {
    cMapUrl: `${base}cmaps/`,
    cMapPacked: true,
    standardFontDataUrl: `${base}standard_fonts/`,
    wasmUrl: `${base}wasm/`,
    iccUrl: `${base}iccs/`,
  };
}

export async function openPdf(blob: Blob): Promise<PDFDocumentLoadingTask> {
  const pdfjs = await loadPdfjs();
  const data = new Uint8Array(await blob.arrayBuffer());
  return pdfjs.getDocument({ data, enableXfa: false, ...assetOptions() });
}

export function isPasswordError(err: unknown): boolean {
  return (err as { name?: string } | null)?.name === 'PasswordException';
}

export function isCancelled(err: unknown): boolean {
  return (err as { name?: string } | null)?.name === 'RenderingCancelledException';
}

/** First-page thumbnail and page count of a PDF. */
export async function pdfInfo(blob: Blob, thumbSide: number): Promise<{ thumb: Blob | null; pageCount: number }> {
  const task = await openPdf(blob);
  try {
    const doc = await task.promise;
    const page = await doc.getPage(1);
    const base = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: thumbSide / Math.max(base.width, base.height) });
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.floor(viewport.width));
    canvas.height = Math.max(1, Math.floor(viewport.height));
    await page.render({ canvas, viewport, background: '#ffffff' }).promise;
    const thumb = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.8));
    return { thumb, pageCount: doc.numPages };
  } finally {
    await task.destroy();
  }
}
