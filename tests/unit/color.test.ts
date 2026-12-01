import { describe, expect, it } from 'vitest';
import { PALETTE, colorLabel, contrastRatio, hexToRgb, normalizeHex, readableTextColor } from '../../src/lib/color';

const ratio = (bgHex: string) => contrastRatio(hexToRgb(bgHex), hexToRgb(readableTextColor(bgHex)));

describe('colors', () => {
  it('normalizes hex input', () => {
    expect(normalizeHex('#ABC')).toBe('#aabbcc');
    expect(normalizeHex(' #12ab9F ')).toBe('#12ab9f');
    expect(normalizeHex('red')).toBeNull();
    expect(normalizeHex('#12345')).toBeNull();
    expect(normalizeHex(null)).toBeNull();
  });

  it('computes WCAG contrast', () => {
    expect(contrastRatio([0, 0, 0], [255, 255, 255])).toBeCloseTo(21, 5);
    expect(contrastRatio([255, 255, 255], [255, 255, 255])).toBeCloseTo(1, 5);
  });

  it('gives readable text (>= 4.5:1) on every palette color', () => {
    for (const c of PALETTE) expect(ratio(c.hex), c.key).toBeGreaterThanOrEqual(4.5);
  });

  it('gives readable text on any custom color', () => {
    for (let i = 0; i < 5000; i++) {
      const hex = `#${Math.floor(Math.random() * 0xffffff).toString(16).padStart(6, '0')}`;
      expect(ratio(hex), hex).toBeGreaterThanOrEqual(4.5);
    }
    for (const hex of ['#000000', '#ffffff', '#777777', '#767676', '#808080', '#ff0000', '#00ff00', '#0000ff']) {
      expect(ratio(hex), hex).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('names colors in Bulgarian', () => {
    expect(colorLabel('#dc2626')).toBe('Червено');
    expect(colorLabel(null)).toBe('Без цвят');
    expect(colorLabel('#123456')).toContain('#123456');
  });
});
