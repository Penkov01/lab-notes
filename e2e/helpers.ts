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
  await page.goto('/#/');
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
