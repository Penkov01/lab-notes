import { bg } from '../i18n/bg';

export type ColorKey = keyof typeof bg.colors.names;

export interface PaletteColor {
  key: ColorKey;
  hex: string;
}

/** Curated palette: distinct, calm hues that work in light and dark themes. */
export const PALETTE: readonly PaletteColor[] = [
  { key: 'blue', hex: '#2563eb' },
  { key: 'sky', hex: '#0284c7' },
  { key: 'teal', hex: '#0f766e' },
  { key: 'green', hex: '#15803d' },
  { key: 'olive', hex: '#65a30d' },
  { key: 'amber', hex: '#d97706' },
  { key: 'orange', hex: '#ea580c' },
  { key: 'red', hex: '#dc2626' },
  { key: 'pink', hex: '#db2777' },
  { key: 'purple', hex: '#9333ea' },
  { key: 'indigo', hex: '#4f46e5' },
  { key: 'slate', hex: '#475569' },
];

const byKey = (key: ColorKey) => PALETTE.find((c) => c.key === key)!.hex;

export const DEFAULT_ANALYZER_COLOR: string = byKey('blue');

/** Colors of the six default tabs, in order. */
export const DEFAULT_TAB_COLORS: readonly string[] = [
  byKey('blue'),
  byKey('teal'),
  byKey('green'),
  byKey('purple'),
  byKey('red'),
  byKey('amber'),
];

/** Returns a lowercase #rrggbb string, or null when the input is not a hex color. */
export function normalizeHex(input: string | null | undefined): string | null {
  if (!input) return null;
  const s = input.trim().toLowerCase();
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(s);
  if (short) return `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}`;
  return /^#[0-9a-f]{6}$/.test(s) ? s : null;
}

export function hexToRgb(hex: string): [number, number, number] {
  const h = normalizeHex(hex) ?? '#000000';
  return [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
}

/** WCAG 2.x relative luminance. */
export function relativeLuminance([r, g, b]: [number, number, number]): number {
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

export function contrastRatio(a: [number, number, number], b: [number, number, number]): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

const TEXT_CANDIDATES = ['#ffffff', '#16181d'];

/**
 * Text color for content drawn on `background`: white or near-black, whichever
 * contrasts more. Falls back to pure black so the result is always >= 4.5:1.
 */
export function readableTextColor(background: string): string {
  const bgRgb = hexToRgb(background);
  let best = TEXT_CANDIDATES[0];
  let bestRatio = 0;
  for (const c of TEXT_CANDIDATES) {
    const r = contrastRatio(bgRgb, hexToRgb(c));
    if (r > bestRatio) {
      best = c;
      bestRatio = r;
    }
  }
  return bestRatio >= 4.5 ? best : '#000000';
}

/** Human-readable (Bulgarian) name of a color, for screen readers. */
export function colorLabel(hex: string | null): string {
  if (!hex) return bg.colors.none;
  const match = PALETTE.find((c) => c.hex === normalizeHex(hex));
  return match ? bg.colors.names[match.key] : `${bg.colors.custom} ${hex}`;
}
