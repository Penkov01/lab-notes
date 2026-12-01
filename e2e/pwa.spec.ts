import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { attach, editor, makePdf, makePng, waitSaved } from './helpers';
import { serveDist } from './static-server';

const DIST = join(process.cwd(), 'dist');
const DIST_NEXT = join(process.cwd(), 'dist-e2e-update');
const VERSION = (JSON.parse(readFileSync(join(process.cwd(), 'package.json'), 'utf8')) as { version: string }).version;

test.beforeEach(({ page }) => {
  page.on('pageerror', (err) => {
    throw err;
  });
});

/** First visit: wait until the service worker is installed, then reload so it controls the page. */
async function firstVisit(page: Page, url: string) {
  await page.goto(url);
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
}

async function addAnalyzer(page: Page, name: string) {
  await page.getByRole('button', { name: /^Добави (първия )?апарат$/ }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Нов апарат' });
  await dialog.getByLabel('Име на апарата').fill(name);
  await dialog.getByRole('button', { name: 'Създай' }).click();
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
}

test('the manifest makes the app installable under /lab-notes/', async ({ page, request }) => {
  await page.goto('./');
  const href = await page.locator('link[rel="manifest"]').getAttribute('href');
  expect(href).toBeTruthy();
  const res = await request.get(new URL(href!, page.url()).href);
  expect(res.ok()).toBe(true);
  const manifest = await res.json();
  expect(manifest).toMatchObject({
    name: 'Лабораторни бележки',
    lang: 'bg',
    display: 'standalone',
    start_url: '/lab-notes/',
    scope: '/lab-notes/',
    id: '/lab-notes/',
  });
  const sizes = manifest.icons.map((i: { sizes: string; purpose?: string }) => `${i.sizes}${i.purpose ? `:${i.purpose}` : ''}`);
  expect(sizes).toEqual(expect.arrayContaining(['192x192', '512x512', '512x512:maskable']));
  for (const icon of manifest.icons) {
    const r = await request.get(new URL(icon.src, res.url()).href);
    expect(r.headers()['content-type']).toContain('image/png');
  }
});

test('works offline after the first visit: cold start, notes, photos and PDFs', async ({ page }) => {
  test.setTimeout(90_000);
  const server = await serveDist(() => DIST);
  try {
    await firstVisit(page, server.url);
    await addAnalyzer(page, 'Офлайн апарат');
    await editor(page).click();
    await page.keyboard.type('Бележка, написана с интернет');
    await waitSaved(page);
    await attach(page, [
      { name: 'снимка.png', mimeType: 'image/png', buffer: await makePng(page, 1200, 800) },
      { name: 'ръководство.pdf', mimeType: 'application/pdf', buffer: makePdf(['Offline page']) },
    ]);
    await expect(page.locator('.thumb img')).toHaveCount(2);
  } finally {
    // The site is gone: from now on only the app's offline copy can answer.
    await server.close();
  }
  await page.context().setOffline(true);

  // Cold start in a new window.
  const p2 = await page.context().newPage();
  p2.on('pageerror', (err) => {
    throw err;
  });
  await p2.goto(server.url);
  await p2.getByRole('link', { name: /^Офлайн апарат/ }).first().click();
  await expect(editor(p2)).toContainText('Бележка, написана с интернет');

  await p2.getByRole('button', { name: 'Отвори „ръководство“' }).click();
  await expect(p2.locator('dialog.viewer').getByRole('img', { name: 'Страница 1' }).locator('canvas')).toBeVisible();
  await p2.keyboard.press('Escape');
  await p2.getByRole('button', { name: 'Отвори „снимка“' }).click();
  await expect(p2.locator('dialog.viewer').getByRole('img', { name: 'снимка' })).toBeVisible();

  // Editing offline works too.
  await p2.keyboard.press('Escape');
  await editor(p2).click();
  await p2.keyboard.press('End');
  await p2.keyboard.type(' и без интернет');
  await waitSaved(p2);
  await p2.reload();
  await expect(editor(p2)).toContainText('и без интернет');
});

test('a new version shows "Има нова версия - Обнови" and updating keeps all data', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'one browser is enough; the build is shared');
  test.setTimeout(120_000);
  // Build a "newer" version of the app, as a deployment would.
  execSync('npx vite build --outDir dist-e2e-update --emptyOutDir --logLevel warn', {
    env: { ...process.env, BUILD_ID: 'next123' },
    stdio: 'pipe',
  });

  let root = DIST;
  const server = await serveDist(() => root);
  try {
    await firstVisit(page, server.url);
    await addAnalyzer(page, 'Преди обновяване');
    await editor(page).click();
    await page.keyboard.type('Тези бележки трябва да останат');
    await waitSaved(page);

    root = DIST_NEXT; // deploy
    await page.evaluate(async () => {
      await (await navigator.serviceWorker.getRegistration())?.update();
    });
    await expect(page.getByText('Има нова версия')).toBeVisible({ timeout: 30_000 });
    const reloaded = page.waitForEvent('load');
    await page.getByRole('button', { name: 'Обнови' }).click();
    await reloaded;

    await page.goto(`${server.url}#/settings`);
    await expect(page.getByText(`Версия ${VERSION} (next123)`)).toBeVisible();
    await page.goto(server.url);
    await page.getByRole('link', { name: /^Преди обновяване/ }).first().click();
    await expect(editor(page)).toContainText('Тези бележки трябва да останат');
  } finally {
    await server.close();
  }
});
