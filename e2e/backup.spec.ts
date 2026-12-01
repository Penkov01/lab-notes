import { readFileSync } from 'node:fs';
import { unzipSync, strFromU8 } from 'fflate';
import { expect, test, type Page } from '@playwright/test';
import { attach, createAnalyzer, editor, makePdf, makePng, tabBar, waitSaved, DEFAULT_TABS } from './helpers';

test.beforeEach(({ page }) => {
  page.on('pageerror', (err) => {
    throw err;
  });
});

/** Like "Clear browsing data" for this site: database and local settings are gone. */
async function clearSiteData(page: Page) {
  await page.evaluate(async () => {
    localStorage.clear();
    await new Promise<void>((resolve, reject) => {
      const req = indexedDB.deleteDatabase('lab-notes');
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  });
  await page.goto('./#/');
  await page.reload();
}

async function downloadBackup(page: Page, button = 'Изтегли резервно копие'): Promise<string> {
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: button }).click();
  const d = await download;
  expect(d.suggestedFilename()).toMatch(/^Лабораторни бележки - копие \d{4}-\d{2}-\d{2} \d{2}\.\d{2}\.zip$/);
  const path = test.info().outputPath('backup.zip');
  await d.saveAs(path);
  return path;
}

test('export, clear browser data, import: everything is restored', async ({ page }) => {
  test.setTimeout(60_000);
  // Some data of every kind.
  await createAnalyzer(page, 'Биохимия', 'Cobas c311');
  await editor(page).click();
  await page.keyboard.type('Контролите се пускат в 7:30');
  await waitSaved(page);
  await attach(page, [
    { name: 'грешка.png', mimeType: 'image/png', buffer: await makePng(page, 900, 600) },
    { name: 'ръководство.pdf', mimeType: 'application/pdf', buffer: makePdf(['Manual page']) },
  ]);
  await expect(page.locator('.thumb img')).toHaveCount(2);
  await tabBar(page).getByRole('button', { name: 'Добави таб' }).click();
  const tabDialog = page.getByRole('dialog', { name: 'Нов таб' });
  await tabDialog.getByLabel('Име на таба').fill('Калибрации');
  await tabDialog.getByRole('radio', { name: 'Розово' }).check();
  await tabDialog.getByRole('button', { name: 'Добави' }).click();
  await expect(tabBar(page).getByRole('link', { name: 'Калибрации' })).toHaveAttribute('aria-current', 'page');

  await page.goto('./#/settings');
  await page.getByText('Тъмна', { exact: true }).click();
  const path = await downloadBackup(page);
  await expect(page.getByTestId('last-backup')).toContainText('Последно резервно копие:');

  // The ZIP holds the data and the files under readable names.
  const entries = unzipSync(new Uint8Array(readFileSync(path)));
  const names = Object.keys(entries);
  expect(names).toContain('backup.json');
  expect(names.filter((n) => /^files\/[^/]+\/грешка\.(jpg|png)$/.test(n))).toHaveLength(1);
  expect(names.filter((n) => /^files\/[^/]+\/ръководство\.pdf$/.test(n))).toHaveLength(1);
  expect(JSON.parse(strFromU8(entries['backup.json'])).format).toBe('lab-notes-backup');

  await clearSiteData(page);
  await expect(page.getByRole('heading', { name: 'Все още няма апарати' })).toBeVisible();

  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Възстанови от резервно копие' }).click();
  await (await chooser).setFiles(path);
  const confirm = page.getByRole('dialog', { name: 'Възстановяване от резервно копие' });
  await expect(confirm).toContainText('1 апарат, 7 таба, 2 файла');
  await confirm.getByRole('button', { name: 'Възстанови' }).click();
  await expect(page.getByText(/^Възстановени: 1 апарат/)).toBeVisible();

  // Everything is back.
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.getByRole('link', { name: /^Биохимия/ }).first().click();
  await expect(tabBar(page).getByRole('link')).toHaveText([...DEFAULT_TABS, 'Калибрации']);
  await tabBar(page).getByRole('link', { name: DEFAULT_TABS[0] }).click();
  await expect(editor(page)).toContainText('Контролите се пускат в 7:30');
  await page.getByRole('button', { name: 'Отвори „ръководство“' }).click();
  await expect(page.locator('dialog.viewer').getByRole('img', { name: 'Страница 1' }).locator('canvas')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Отвори „грешка“' }).click();
  await expect(page.locator('dialog.viewer').getByRole('img', { name: 'грешка' })).toBeVisible();
  await page.keyboard.press('Escape');
  const pill = tabBar(page).getByRole('link', { name: 'Калибрации' });
  await pill.click();
  await expect(pill).toHaveCSS('background-color', 'rgb(219, 39, 119)');

  // Restoring the same file again adds nothing.
  await page.goto('./#/settings');
  const again = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Възстанови от резервно копие' }).click();
  await (await again).setFiles(path);
  await page.getByRole('dialog', { name: 'Възстановяване от резервно копие' }).getByRole('button', { name: 'Възстанови' }).click();
  await expect(page.getByText('Всичко от архива вече е тук. Нищо не е променено.')).toBeVisible();
});

test('a damaged or foreign file is refused with a Bulgarian message', async ({ page }) => {
  await page.goto('./#/settings');
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Възстанови от резервно копие' }).click();
  await (await chooser).setFiles({ name: 'архив.zip', mimeType: 'application/zip', buffer: Buffer.from('това не е архив') });
  await expect(page.getByText('Файлът не е резервно копие на „Лабораторни бележки“ или е повреден.')).toBeVisible();
});

test('reminds to make a backup after 14 days without one', async ({ page }) => {
  await createAnalyzer(page, 'Напомняне');
  // No reminder while the data is new.
  await page.reload();
  await page.waitForTimeout(2500);
  await expect(page.getByText(/резервно копие на бележките/)).toHaveCount(0);

  // Fifteen days later...
  await page.clock.setFixedTime(new Date(Date.now() + 15 * 24 * 60 * 60 * 1000));
  await page.reload();
  await expect(page.getByText('Още нямаш резервно копие на бележките си. Направи го сега – отнема секунди.')).toBeVisible();
  await downloadBackup(page, 'Направи копие');
  await expect(page.getByText('Резервното копие е изтеглено. Запази файла на сигурно място.')).toBeVisible();

  // Backed up: no more reminders.
  await page.reload();
  await page.waitForTimeout(2500);
  await expect(page.getByText(/резервно копие на бележките/)).toHaveCount(0);
});
