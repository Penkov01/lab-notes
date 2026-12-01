import { expect, type Page } from '@playwright/test';

export const DEFAULT_TABS = [
  'Как се въвеждат контроли',
  'Как се проследяват контролите',
  'Как се пускат пациентски проби',
  'Как се пускат успоредни',
  'Често възникващи грешки и как се разрешават',
  'Особености',
];

export const tabBar = (page: Page) => page.getByRole('navigation', { name: 'Табове' });

export async function tabNames(page: Page): Promise<string[]> {
  return tabBar(page).getByRole('link').allInnerTexts();
}

/** Opens the start screen (or desktop home) and waits for the app to load. */
export async function goHome(page: Page) {
  await page.goto('./#/');
  await expect(page.getByRole('button', { name: /^Добави (първия )?апарат$/ }).first()).toBeVisible();
}

export async function createAnalyzer(page: Page, name: string, model = '') {
  await goHome(page);
  await page.getByRole('button', { name: /^Добави (първия )?апарат$/ }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Нов апарат' });
  await dialog.getByLabel('Име на апарата').fill(name);
  if (model) await dialog.getByLabel(/Производител/).fill(model);
  await dialog.getByRole('button', { name: 'Създай' }).click();
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
}

export async function openAnalyzer(page: Page, name: string) {
  await goHome(page);
  await page.getByRole('link', { name: new RegExp(`^${name}`) }).first().click();
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
}

export const editor = (page: Page) => page.getByRole('textbox', { name: /^Бележки:/ });

/** Waits until the editor reports that everything is saved. */
export async function waitSaved(page: Page) {
  await expect(page.locator('.save-indicator')).toHaveAttribute('data-status', /^(saved|idle)$/);
}

type RGB = [number, number, number];

/** Parses computed CSS colors: rgb()/rgba() or color(srgb r g b). */
export function parseColor(css: string): RGB {
  const rgb = /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/.exec(css);
  if (rgb) return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
  const srgb = /color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)/.exec(css);
  if (srgb) return [Number(srgb[1]) * 255, Number(srgb[2]) * 255, Number(srgb[3]) * 255];
  throw new Error(`Unsupported color: ${css}`);
}

export function contrast(a: RGB, b: RGB): number {
  const lum = ([r, g, b2]: RGB) => {
    const f = (c: number) => {
      const s = c / 255;
      return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b2);
  };
  const [x, y] = [lum(a), lum(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** A small valid PDF with one line of text per page (Helvetica, not embedded: exercises the bundled fonts). */
export function makePdf(pages: string[]): Buffer {
  const objs: string[] = [];
  objs[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objs[2] = `<< /Type /Pages /Kids [${pages.map((_, i) => `${4 + i * 2} 0 R`).join(' ')}] /Count ${pages.length} >>`;
  objs[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>';
  pages.forEach((text, i) => {
    const stream = `BT /F1 48 Tf 72 680 Td (${text}) Tj ET`;
    objs[4 + i * 2] =
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + i * 2} 0 R >>`;
    objs[5 + i * 2] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
  });
  let out = '%PDF-1.4\n';
  const offsets: number[] = [];
  for (let i = 1; i < objs.length; i++) {
    offsets[i] = Buffer.byteLength(out, 'latin1');
    out += `${i} 0 obj\n${objs[i]}\nendobj\n`;
  }
  const xref = Buffer.byteLength(out, 'latin1');
  out += `xref\n0 ${objs.length}\n0000000000 65535 f \n`;
  for (let i = 1; i < objs.length; i++) out += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  out += `trailer\n<< /Size ${objs.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

/** A PNG of the given size, drawn in the browser (a grid, so scaling is visible). */
export async function makePng(page: Page, width: number, height: number): Promise<Buffer> {
  const b64 = await page.evaluate(
    async ([w, h]) => {
      const canvas = new OffscreenCanvas(w, h);
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#dbeafe';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#1d4ed8';
      ctx.lineWidth = 8;
      for (let x = 0; x < w; x += 200) ctx.strokeRect(x, 0, 200, h);
      for (let y = 0; y < h; y += 200) ctx.strokeRect(0, y, w, 200);
      const blob = await canvas.convertToBlob({ type: 'image/png' });
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let bin = '';
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      return btoa(bin);
    },
    [width, height] as const,
  );
  return Buffer.from(b64, 'base64');
}

type UploadFile = { name: string; mimeType: string; buffer: Buffer };

/** Uses the "Прикачи файл" button and the real file chooser. */
export async function attach(page: Page, files: UploadFile[]) {
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Прикачи файл' }).click();
  await (await chooser).setFiles(files);
}
