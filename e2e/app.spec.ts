import { expect, test } from '@playwright/test';
import {
  DEFAULT_TABS,
  contrast,
  createAnalyzer,
  editor,
  goHome,
  openAnalyzer,
  parseColor,
  tabBar,
  tabNames,
  waitSaved,
} from './helpers';

// Fail any test that triggers an uncaught error in the page.
test.beforeEach(({ page }) => {
  page.on('pageerror', (err) => {
    throw err;
  });
});

test('fresh start shows the empty state; a new analyzer gets the six default tabs in order', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'Все още няма апарати' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Добави първия апарат' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Зареди примерен апарат' })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'bg');

  await createAnalyzer(page, 'Биохимичен анализатор', 'Cobas c311');
  expect(await tabNames(page)).toEqual(DEFAULT_TABS);
  await expect(tabBar(page).getByRole('link', { name: DEFAULT_TABS[0] })).toHaveAttribute('aria-current', 'page');
});

test('add a tab to one analyzer and to all; colors persist and meet contrast', async ({ page }) => {
  await createAnalyzer(page, 'Апарат А');
  await createAnalyzer(page, 'Апарат Б');

  // Only this analyzer, pink.
  await tabBar(page).getByRole('button', { name: 'Добави таб' }).click();
  let dialog = page.getByRole('dialog', { name: 'Нов таб' });
  await dialog.getByLabel('Име на таба').fill('Само тук');
  await dialog.getByRole('radio', { name: 'Розово' }).check();
  await expect(dialog.getByRole('radio', { name: 'Само за този апарат' })).toBeChecked();
  await dialog.getByRole('button', { name: 'Добави' }).click();
  await expect(tabBar(page).getByRole('link', { name: 'Само тук' })).toHaveAttribute('aria-current', 'page');

  // All analyzers, teal.
  await tabBar(page).getByRole('button', { name: 'Добави таб' }).click();
  dialog = page.getByRole('dialog', { name: 'Нов таб' });
  await dialog.getByLabel('Име на таба').fill('Общ таб');
  await dialog.getByRole('radio', { name: 'Синьозелено' }).check();
  await dialog.getByRole('radio', { name: 'За всички апарати' }).check();
  await dialog.getByRole('button', { name: 'Добави' }).click();
  await expect(page.getByText('Табът „Общ таб“ е добавен към 2 апарата')).toBeVisible();

  await page.reload();
  expect(await tabNames(page)).toEqual([...DEFAULT_TABS, 'Само тук', 'Общ таб']);

  // Colors persist after reload; the active tab's text is readable.
  const pill = tabBar(page).getByRole('link', { name: 'Само тук' });
  await pill.click();
  await expect(pill).toHaveAttribute('aria-current', 'page');
  const [bgColor, fgColor] = await pill.evaluate((el) => [getComputedStyle(el).backgroundColor, getComputedStyle(el).color]);
  expect(parseColor(bgColor)).toEqual([219, 39, 119]);
  expect(contrast(parseColor(bgColor), parseColor(fgColor))).toBeGreaterThanOrEqual(4.5);

  // Inactive colored tabs are readable too.
  const inactive = tabBar(page).getByRole('link', { name: 'Общ таб' });
  const [ibg, ifg] = await inactive.evaluate((el) => [getComputedStyle(el).backgroundColor, getComputedStyle(el).color]);
  expect(contrast(parseColor(ibg), parseColor(ifg))).toBeGreaterThanOrEqual(4.5);

  // The other analyzer got its own copy of "Общ таб" only.
  await openAnalyzer(page, 'Апарат А');
  expect(await tabNames(page)).toEqual([...DEFAULT_TABS, 'Общ таб']);
});

test('Bulgarian text persists across reload and search finds it regardless of case', async ({ page }) => {
  await createAnalyzer(page, 'Хематология');
  const text = 'Контролите се пускат всяка сутрин преди РЕКАЛИБРИРАНЕ на апарата.';
  await editor(page).click();
  await page.keyboard.type(text);
  await waitSaved(page);
  await expect(page.getByTestId('last-change')).toContainText('Последна промяна');

  await page.reload();
  await expect(editor(page)).toContainText(text);

  for (const query of ['КОНТРОЛИТЕ', 'контролите', 'калибр', 'сутр']) {
    await page.goto(`./#/search`);
    await page.getByRole('searchbox', { name: 'Търси' }).fill(query);
    await expect(page.getByRole('link', { name: /Как се въвеждат контроли/ })).toBeVisible();
  }

  await page.getByRole('link', { name: /Как се въвеждат контроли/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Хематология' })).toBeVisible();
  await expect(tabBar(page).getByRole('link', { name: 'Как се въвеждат контроли' })).toHaveAttribute('aria-current', 'page');
  await expect(editor(page)).toContainText(text);
});

test('edits in one tab are kept when switching tabs quickly', async ({ page }) => {
  await createAnalyzer(page, 'Имунология');
  await editor(page).click();
  await page.keyboard.type('Първи таб');
  await tabBar(page).getByRole('link', { name: 'Особености' }).click();
  await editor(page).click();
  await page.keyboard.type('Втори таб');
  await tabBar(page).getByRole('link', { name: DEFAULT_TABS[0] }).click();
  await expect(editor(page)).toHaveText('Първи таб');
  await tabBar(page).getByRole('link', { name: 'Особености' }).click();
  await expect(editor(page)).toHaveText('Втори таб');
});

test('delete moves an analyzer to the trash; undo and restore bring it back', async ({ page }) => {
  await createAnalyzer(page, 'За изтриване');
  page.on('dialog', () => {
    throw new Error('Native dialogs must not be used');
  });

  await page.getByRole('button', { name: 'Изтрий апарата' }).click();
  await page.getByRole('dialog', { name: 'Изтриване на апарат' }).getByRole('button', { name: 'Изтрий' }).click();
  await expect(page.getByText('„За изтриване“ е преместен в кошчето')).toBeVisible();
  await page.getByRole('button', { name: 'Отмени' }).click();
  await expect(page.getByRole('link', { name: /^За изтриване/ })).toBeVisible();

  await openAnalyzer(page, 'За изтриване');
  await page.getByRole('button', { name: 'Изтрий апарата' }).click();
  await page.getByRole('dialog', { name: 'Изтриване на апарат' }).getByRole('button', { name: 'Изтрий' }).click();
  await expect(page.getByText('„За изтриване“ е преместен в кошчето').last()).toBeVisible();
  await page.goto('./#/trash');
  await expect(page.getByText('За изтриване', { exact: true })).toBeVisible();
  await expect(page.getByText(/остават 30 дни/)).toBeVisible();
  await page.getByRole('button', { name: 'Възстанови' }).click();
  await expect(page.getByText('Кошчето е празно.')).toBeVisible();
  await openAnalyzer(page, 'За изтриване');
  expect(await tabNames(page)).toEqual(DEFAULT_TABS);
});

test('the sample analyzer can be loaded from the empty state', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: 'Зареди примерен апарат' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Примерен анализатор' })).toBeVisible();
  await expect(editor(page)).toContainText('Нов лот контроли');
  await tabBar(page).getByRole('link', { name: DEFAULT_TABS[4] }).click();
  await expect(editor(page).getByRole('table')).toContainText('Съсирек в пробата');
});

test('analyzers can be reordered with the up/down buttons', async ({ page }) => {
  for (const name of ['Първи', 'Втори', 'Трети']) await createAnalyzer(page, name);
  await goHome(page);
  await page.getByRole('button', { name: 'Подреди' }).click();
  await page.getByRole('button', { name: 'Премести „Трети“ нагоре' }).click();
  await page.getByRole('button', { name: 'Премести „Трети“ нагоре' }).click();
  await page.getByRole('button', { name: 'Готово' }).click();
  await page.reload();
  const list = page.getByRole('list', { name: 'Апарати' });
  await expect(list.getByRole('link')).toHaveText([/^Трети/, /^Първи/, /^Втори/]);
});

test('tabs can be renamed and reordered', async ({ page }) => {
  await createAnalyzer(page, 'Коагулация');
  await page.getByRole('button', { name: 'Подреди и редактирай табовете' }).click();
  const manager = page.getByRole('dialog', { name: 'Табове' });
  await manager.getByRole('button', { name: 'Премести „Особености“ нагоре' }).click();
  await manager.getByRole('button', { name: 'Редактирай „Особености“' }).click();
  const form = page.getByRole('dialog', { name: 'Редактиране на таб' });
  await form.getByLabel('Име на таба').fill('Важни особености');
  await form.getByRole('button', { name: 'Запази' }).click();
  await manager.getByRole('button', { name: 'Готово' }).click();
  await page.reload();
  expect(await tabNames(page)).toEqual([...DEFAULT_TABS.slice(0, 4), 'Важни особености', DEFAULT_TABS[4]]);
});

test('template tabs from settings are used for new analyzers', async ({ page }) => {
  await page.goto('./#/settings');
  await page.getByRole('button', { name: 'Добави таб в шаблона' }).click();
  const dialog = page.getByRole('dialog', { name: 'Нов таб' });
  await dialog.getByLabel('Име на таба').fill('Калибрации');
  await dialog.getByRole('button', { name: 'Добави' }).click();
  await createAnalyzer(page, 'С шаблон');
  expect(await tabNames(page)).toEqual([...DEFAULT_TABS, 'Калибрации']);
});

test('the theme setting is applied and remembered', async ({ page }) => {
  await page.goto('./#/settings');
  await page.getByText('Тъмна', { exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.getByText('Светла', { exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
});

test('editor tools: bold, checklist, table and safe links', async ({ page }) => {
  await createAnalyzer(page, 'Редактор');
  const ed = editor(page);
  const tool = (name: string) => page.getByRole('toolbar', { name: 'Форматиране' }).getByRole('button', { name });

  await ed.click();
  await tool('Удебелен').click();
  await page.keyboard.type('важно');
  await expect(ed.locator('strong')).toHaveText('важно');
  await page.keyboard.press('Enter');
  await tool('Удебелен').click();

  await tool('Списък с отметки').click();
  await page.keyboard.type('провери реагента');
  await expect(ed.getByRole('checkbox', { name: 'Отметка: провери реагента' })).toBeVisible();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');

  await tool('Вмъкни таблица').click();
  await expect(ed.getByRole('table')).toBeVisible();
  await expect(tool('Добави ред')).toBeVisible();
  await tool('Изтрий таблицата').click();
  await expect(ed.getByRole('table')).toHaveCount(0);

  // Unsafe addresses are refused; plain domains become https links.
  await tool('Връзка').click();
  let dialog = page.getByRole('dialog', { name: 'Връзка' });
  await dialog.getByLabel('Адрес').fill('javascript:alert(1)');
  await dialog.getByRole('button', { name: 'Запази' }).click();
  await expect(dialog.getByText(/Въведи адрес/)).toBeVisible();
  await dialog.getByLabel('Адрес').fill('example.com');
  await dialog.getByRole('button', { name: 'Запази' }).click();
  await expect(ed.locator('a[href="https://example.com"]')).toHaveText('https://example.com');

  await waitSaved(page);
  await page.reload();
  await expect(editor(page).locator('strong')).toHaveText('важно');
  await expect(editor(page).getByRole('checkbox')).toHaveCount(1);
  await expect(editor(page).locator('a[href="https://example.com"]')).toHaveAttribute('rel', /noopener/);
  dialog = page.getByRole('dialog', { name: 'Връзка' });
  await expect(dialog).toBeHidden();
});
