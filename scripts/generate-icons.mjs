// Renders the app icons (PNG) from the flask logo with Playwright's Chromium.
// Run once after changing the design: node scripts/generate-icons.mjs
import { chromium } from '@playwright/test';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');
const TEAL = '#0f766e';
const flask = `
  <path d="M26 14h12M28 14v14L17 47a4 4 0 0 0 3.5 6h23a4 4 0 0 0 3.5-6L36 28V14" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M21.5 42h21" stroke="#fff" stroke-width="4" stroke-linecap="round"/>`;

/** rounded: transparent corners ("any" icons); scale: logo size inside the square. */
const svg = (size, { rounded, scale }) => `
<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 64 64">
  ${rounded ? `<rect width="64" height="64" rx="14" fill="${TEAL}"/>` : `<rect width="64" height="64" fill="${TEAL}"/>`}
  <g transform="translate(32 33) scale(${scale}) translate(-32 -33)">${flask}</g>
</svg>`;

const icons = [
  ['pwa-192x192.png', 192, { rounded: true, scale: 1 }],
  ['pwa-512x512.png', 512, { rounded: true, scale: 1 }],
  // Maskable: full-bleed background, logo inside the central safe zone.
  ['maskable-icon-512x512.png', 512, { rounded: false, scale: 0.72 }],
  ['apple-touch-icon-180x180.png', 180, { rounded: false, scale: 0.85 }],
];

const browser = await chromium.launch();
const page = await browser.newPage();
for (const [file, size, opts] of icons) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<html><body style="margin:0;background:transparent">${svg(size, opts)}</body></html>`);
  await page.locator('svg').screenshot({ path: join(out, file), omitBackground: true });
  console.log('wrote', file);
}
await browser.close();
