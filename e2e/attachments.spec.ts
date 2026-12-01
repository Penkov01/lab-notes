import { expect, test } from '@playwright/test';
import { attach, createAnalyzer, makePdf, makePng } from './helpers';

test.beforeEach(({ page }) => {
  page.on('pageerror', (err) => {
    throw err;
  });
});

const viewer = (page: import('@playwright/test').Page) => page.locator('dialog.viewer');

test('photos are compressed, viewed full-screen, renamed, downloaded and deleted', async ({ page }) => {
  await createAnalyzer(page, 'Снимки');
  await attach(page, [{ name: 'grid.png', mimeType: 'image/png', buffer: await makePng(page, 3000, 2000) }]);
  await expect(page.getByText('Файлът е добавен')).toBeVisible();
  const thumb = page.getByRole('button', { name: 'Отвори „grid“' });
  await expect(thumb.locator('img')).toBeVisible();

  await thumb.click();
  await expect(viewer(page)).toBeVisible();
  const img = viewer(page).getByRole('img', { name: 'grid' });
  await expect(img).toBeVisible();
  // Downscaled to 1600 px on the longest side and re-encoded as JPEG.
  expect(await img.evaluate((el: HTMLImageElement) => [el.naturalWidth, el.naturalHeight])).toEqual([1600, 1067]);
  await expect(viewer(page).getByText(/КБ/)).toBeVisible();

  await viewer(page).getByRole('button', { name: 'Увеличи' }).click();
  await expect(img).toHaveCSS('transform', /matrix\(1\.5, 0, 0, 1\.5/);
  await viewer(page).getByRole('button', { name: 'Цял екран' }).click();
  await expect(img).toHaveCSS('transform', /matrix\(1, 0, 0, 1/);

  const download = page.waitForEvent('download');
  await viewer(page).getByRole('button', { name: 'Изтегли' }).click();
  expect((await download).suggestedFilename()).toBe('grid.jpg');

  await viewer(page).getByRole('button', { name: 'Преименувай' }).click();
  const rename = page.getByRole('dialog', { name: 'Преименуване на файл' });
  await rename.getByLabel('Име на файла').fill('Грешка E-12');
  await rename.getByRole('button', { name: 'Запази' }).click();
  await expect(viewer(page).getByText('Грешка E-12', { exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(viewer(page)).toBeHidden();

  await page.reload();
  await page.getByRole('button', { name: 'Отвори „Грешка E-12“' }).click();
  await viewer(page).getByRole('button', { name: 'Изтрий файла' }).click();
  await page.getByRole('dialog', { name: 'Изтриване на файл' }).getByRole('button', { name: 'Изтрий' }).click();
  await expect(viewer(page)).toBeHidden();
  await expect(page.getByRole('button', { name: 'Отвори „Грешка E-12“' })).toHaveCount(0);
  await expect(page.getByText('„Грешка E-12“ е преместен в кошчето')).toBeVisible();

  await page.goto('./#/trash');
  await expect(page.getByText(/^Файл в „Как се въвеждат контроли“/)).toBeVisible();
  await page.getByRole('button', { name: 'Възстанови' }).click();
  await page.goBack();
  await expect(page.getByRole('button', { name: 'Отвори „Грешка E-12“' })).toBeVisible();
});

test('PDFs open in the bundled pdf.js viewer with page navigation and zoom', async ({ page }) => {
  const warnings: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'warning' || msg.type() === 'error') warnings.push(msg.text());
  });
  await createAnalyzer(page, 'Ръководства');
  await attach(page, [{ name: 'manual.pdf', mimeType: 'application/pdf', buffer: makePdf(['Page one', 'Page two']) }]);
  const thumb = page.getByRole('button', { name: 'Отвори „manual“' });
  await expect(thumb.getByText('PDF')).toBeVisible();
  await expect(thumb.locator('img')).toBeVisible(); // first-page thumbnail

  await thumb.click();
  await expect(viewer(page).getByText(/PDF · 2 страници/)).toBeVisible();
  const first = viewer(page).getByRole('img', { name: 'Страница 1' });
  await expect(first.locator('canvas')).toBeVisible();
  // Text was drawn: the page is not blank.
  const inked = await first.locator('canvas').evaluate((c: HTMLCanvasElement) => {
    const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
    let dark = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i] < 100 && d[i + 1] < 100 && d[i + 2] < 100) dark++;
    return dark;
  });
  expect(inked).toBeGreaterThan(100);

  const pageInput = viewer(page).getByRole('textbox', { name: 'Номер на страница' });
  await expect(pageInput).toHaveValue('1');
  await viewer(page).getByRole('button', { name: 'Следваща страница' }).click();
  await expect(pageInput).toHaveValue('2');
  await expect(viewer(page).getByRole('img', { name: 'Страница 2' }).locator('canvas')).toBeVisible();

  const width = async () => (await first.boundingBox())!.width;
  const before = await width();
  await viewer(page).getByRole('button', { name: 'Увеличи' }).click();
  await expect.poll(width).toBeGreaterThan(before * 1.2);
  await viewer(page).getByRole('button', { name: 'Побери по ширина' }).click();
  await expect.poll(width).toBeCloseTo(before, 0);

  expect(warnings.filter((w) => /font|standardFontDataUrl|wasm|cmap/i.test(w))).toEqual([]);
});

test('files over 25 MB and unsupported types are refused with a Bulgarian message', async ({ page }) => {
  await createAnalyzer(page, 'Лимити');
  await attach(page, [
    { name: 'big.pdf', mimeType: 'application/pdf', buffer: Buffer.alloc(26 * 1024 * 1024, 1) },
    { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('текст') },
  ]);
  await expect(page.getByText('„big.pdf“ е по-голям от 25 МБ и не е добавен.')).toBeVisible();
  await expect(page.getByText('„notes.txt“ не е снимка или PDF и не е добавен.')).toBeVisible();
  await expect(page.locator('.thumb')).toHaveCount(0);
});

test('phones get a camera button; computers do not', async ({ page }, info) => {
  await createAnalyzer(page, 'Камера');
  const camera = page.getByRole('button', { name: 'Снимай' });
  if (info.project.name === 'mobile') {
    await expect(camera).toBeVisible();
    await expect(page.locator('input[type="file"][capture="environment"]')).toHaveAttribute('accept', 'image/*');
  } else {
    await expect(camera).toHaveCount(0);
  }
  await expect(page.locator('input[type="file"][multiple]')).toHaveAttribute('accept', 'image/*,application/pdf,.pdf');
});

test('gestures: pinch and double-tap zoom photos, swipe moves between them, pinch zooms PDFs', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile', 'touch gestures');
  await createAnalyzer(page, 'Жестове');
  await attach(page, [
    { name: 'first.png', mimeType: 'image/png', buffer: await makePng(page, 800, 600) },
    { name: 'second.png', mimeType: 'image/png', buffer: await makePng(page, 800, 600) },
    { name: 'doc.pdf', mimeType: 'application/pdf', buffer: makePdf(['Zoom me']) },
  ]);
  await expect(page.locator('.thumb')).toHaveCount(3);
  await page.getByRole('button', { name: 'Отвори „first“' }).click();
  const img = viewer(page).getByRole('img', { name: 'first' });
  await expect(img).toBeVisible();

  const stage = viewer(page).locator('.viewer-stage');
  const pointer = (type: string, id: number, x: number, y: number) =>
    stage.dispatchEvent(type, { pointerId: id, pointerType: 'touch', isPrimary: id === 1, clientX: x, clientY: y, button: 0, bubbles: true });

  // Pinch: two fingers move apart.
  await pointer('pointerdown', 1, 180, 400);
  await pointer('pointerdown', 2, 220, 400);
  await pointer('pointermove', 2, 300, 400);
  await pointer('pointermove', 1, 100, 400);
  await pointer('pointerup', 1, 100, 400);
  await pointer('pointerup', 2, 300, 400);
  const scale = () => img.evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).a);
  expect(await scale()).toBeGreaterThan(3);

  // Double tap returns to the full view.
  for (let i = 0; i < 2; i++) {
    await pointer('pointerdown', 1, 200, 400);
    await pointer('pointerup', 1, 200, 400);
  }
  expect(await scale()).toBe(1);

  // Swipe left: next photo.
  await pointer('pointerdown', 1, 300, 400);
  await pointer('pointermove', 1, 150, 405);
  await pointer('pointerup', 1, 100, 405);
  await expect(viewer(page).getByRole('img', { name: 'second' })).toBeVisible();

  // Next file is the PDF: pinch with real touch events zooms the pages.
  await viewer(page).getByRole('button', { name: 'Следващ файл' }).click();
  const pdfPage = viewer(page).getByRole('img', { name: 'Страница 1' });
  await expect(pdfPage.locator('canvas')).toBeVisible();
  const before = (await pdfPage.boundingBox())!.width;
  await viewer(page).locator('.pdf-scroll').evaluate((el) => {
    const touch = (id: number, x: number) => new Touch({ identifier: id, target: el, clientX: x, clientY: 300 });
    const fire = (type: string, touches: Touch[]) =>
      el.dispatchEvent(new TouchEvent(type, { touches, changedTouches: touches, bubbles: true, cancelable: true }));
    fire('touchstart', [touch(1, 150), touch(2, 250)]);
    fire('touchmove', [touch(1, 50), touch(2, 350)]);
    fire('touchend', []);
  });
  await expect.poll(async () => (await pdfPage.boundingBox())!.width).toBeGreaterThan(before * 2);
});
