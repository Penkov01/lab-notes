import { devices, expect, test, type Browser, type Page } from '@playwright/test';
import { FakeGoogle } from './fake-google';
import { attach, editor, makePng, tabBar, waitSaved, DEFAULT_TABS } from './helpers';

// Each test opens its own phone and laptop, so one project is enough.
test.beforeEach(({ browserName }, info) => {
  test.skip(info.project.name !== 'desktop' || browserName !== 'chromium', 'two devices in one test');
  test.setTimeout(120_000);
});

async function openDevice(browser: Browser, google: FakeGoogle, kind: 'phone' | 'laptop', baseURL: string): Promise<Page> {
  const context = await browser.newContext({
    ...(kind === 'phone' ? devices['Pixel 7'] : { viewport: { width: 1280, height: 800 } }),
    baseURL,
    locale: 'bg-BG',
    // Without the offline worker every request reaches the fake Google routes.
    serviceWorkers: 'block',
  });
  await google.install(context);
  const page = await context.newPage();
  page.on('pageerror', (err) => {
    throw err;
  });
  await page.goto('./');
  return page;
}

async function connect(page: Page) {
  await page.goto('./#/settings');
  await page.getByRole('button', { name: 'Свържи с Google' }).click();
  await expect(page.getByText('Свързан акаунт: test@example.com')).toBeVisible();
  await expect(page.getByTestId('sync-status')).toContainText('Синхронизирано');
}

/** Taps the sync indicator and waits until the round is done. */
async function syncNow(page: Page) {
  const button = page.locator('.sync-status').first();
  await button.click();
  await expect(button).toHaveAttribute('data-status', 'idle');
}

test('two devices: notes, photos, conflicts, deletions and an expired login', async ({ browser }, info) => {
  const baseURL = info.project.use.baseURL!;
  const google = new FakeGoogle();
  const phone = await openDevice(browser, google, 'phone', baseURL);
  const laptop = await openDevice(browser, google, 'laptop', baseURL);

  // Phone: some notes and a photo, then connect.
  await phone.getByRole('button', { name: 'Добави първия апарат' }).click();
  const dialog = phone.getByRole('dialog', { name: 'Нов апарат' });
  await dialog.getByLabel('Име на апарата').fill('Биохимия');
  await dialog.getByRole('button', { name: 'Създай' }).click();
  await editor(phone).click();
  await phone.keyboard.type('Бележка от телефона');
  await waitSaved(phone);
  await attach(phone, [{ name: 'екран.png', mimeType: 'image/png', buffer: await makePng(phone, 800, 600) }]);
  await expect(phone.locator('.thumb img')).toHaveCount(1);
  await connect(phone);
  expect([...google.files.values()].map((f) => f.name)).toEqual(
    expect.arrayContaining(['Лабораторни бележки', 'Файлове', expect.stringMatching(/^apparat-.+\.json$/), expect.stringMatching(/екран\.png$/)]),
  );

  // Laptop: connect -> everything arrives, including the photo.
  await connect(laptop);
  await laptop.goto('./#/');
  await laptop.getByRole('link', { name: /^Биохимия/ }).first().click();
  await expect(tabBar(laptop).getByRole('link')).toHaveText(DEFAULT_TABS);
  await expect(editor(laptop)).toHaveText('Бележка от телефона');
  await expect(laptop.getByRole('button', { name: 'Отвори „екран“' }).locator('img')).toBeVisible();

  // Edit on the laptop; the phone gets it.
  await editor(laptop).click();
  await laptop.keyboard.press('End');
  await laptop.keyboard.type(' и от лаптопа');
  await waitSaved(laptop);
  await syncNow(laptop);
  await phone.goto('./#/');
  await syncNow(phone);
  await phone.getByRole('link', { name: /^Биохимия/ }).first().click();
  await expect(editor(phone)).toHaveText('Бележка от телефона и от лаптопа');

  // The laptop keeps the tab open while the phone changes it: the open editor follows.
  await editor(phone).click();
  await phone.keyboard.press('End');
  await phone.keyboard.type('!');
  await waitSaved(phone);
  await phone.goto('./#/');
  await syncNow(phone);
  await syncNow(laptop);
  await expect(editor(laptop)).toHaveText('Бележка от телефона и от лаптопа!');

  // Conflict: the same tab changed on both before syncing. Newest wins, older is kept.
  await phone.getByRole('link', { name: /^Биохимия/ }).first().click();
  await tabBar(phone).getByRole('link', { name: 'Особености' }).click();
  await editor(phone).click();
  await phone.keyboard.type('Версия от телефона');
  await waitSaved(phone);
  await tabBar(laptop).getByRole('link', { name: 'Особености' }).click();
  await editor(laptop).click();
  await laptop.keyboard.type('Версия от лаптопа');
  await waitSaved(laptop);
  await phone.goto('./#/');
  await syncNow(phone);
  await syncNow(laptop);
  await expect(laptop.getByText(/Един таб е променен и на двете устройства/)).toBeVisible();
  await expect(editor(laptop)).toHaveText('Версия от лаптопа');
  await laptop.getByRole('button', { name: 'Предишни версии (1)' }).click();
  const history = laptop.getByRole('dialog', { name: 'Предишни версии' });
  await expect(history).toContainText('Версия от телефона');
  await history.getByRole('button', { name: 'Възстанови тази версия' }).click();
  await laptop.getByRole('dialog', { name: 'Възстановяване на версия' }).getByRole('button', { name: 'Възстанови' }).click();
  await expect(editor(laptop)).toHaveText('Версия от телефона');
  await expect(laptop.getByRole('button', { name: 'Предишни версии (1)' })).toBeVisible(); // the laptop text is kept now

  // Expired login on the laptop: editing goes on, a one-tap reconnect syncs it.
  google.tokenValid = false; // the hour has passed: Google no longer accepts the access
  await editor(laptop).click();
  await laptop.keyboard.press('End');
  await laptop.keyboard.type(' (без връзка)');
  await waitSaved(laptop);
  await laptop.locator('.sync-status').first().click();
  await expect(laptop.getByRole('button', { name: 'Свържи отново с Google' }).first()).toBeVisible();
  await laptop.reload();
  await expect(editor(laptop)).toHaveText('Версия от телефона (без връзка)'); // nothing lost
  google.tokenValid = true;
  await laptop.getByRole('button', { name: 'Свържи отново с Google' }).first().click();
  await expect(laptop.locator('.sync-status').first()).toHaveAttribute('data-status', 'idle');
  await syncNow(phone);
  await phone.getByRole('link', { name: /^Биохимия/ }).first().click();
  await tabBar(phone).getByRole('link', { name: 'Особености' }).click();
  await expect(editor(phone)).toHaveText('Версия от телефона (без връзка)');

  // Delete on the phone: gone on the laptop too, and it stays gone.
  await phone.getByRole('button', { name: 'Изтрий апарата' }).click();
  await phone.getByRole('dialog', { name: 'Изтриване на апарат' }).getByRole('button', { name: 'Изтрий' }).click();
  await syncNow(phone);
  await laptop.goto('./#/');
  await syncNow(laptop);
  await expect(laptop.getByRole('link', { name: /^Биохимия/ })).toHaveCount(0);
  await syncNow(laptop);
  await syncNow(phone);
  await expect(phone.getByRole('link', { name: /^Биохимия/ })).toHaveCount(0);
  await expect(laptop.getByRole('link', { name: /^Биохимия/ })).toHaveCount(0);
});

test('disconnecting keeps the notes on the device', async ({ browser }, info) => {
  const google = new FakeGoogle();
  const page = await openDevice(browser, google, 'laptop', info.project.use.baseURL!);
  await page.getByRole('button', { name: 'Зареди примерен апарат' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Примерен анализатор' })).toBeVisible();
  await connect(page);
  await page.getByRole('button', { name: 'Прекъсни връзката' }).click();
  await page.getByRole('dialog', { name: 'Прекъсване на синхронизацията' }).getByRole('button', { name: 'Прекъсни' }).click();
  await expect(page.getByRole('button', { name: 'Свържи с Google' })).toBeVisible();
  await expect(page.getByRole('link', { name: /^Примерен анализатор/ })).toBeVisible();
});
