import { useId, type CSSProperties } from 'react';
import { Check } from 'lucide-react';
import { bg } from '../i18n/bg';
import { PALETTE, normalizeHex, readableTextColor } from '../lib/color';

interface ColorPickerProps {
  value: string | null;
  onChange: (color: string | null) => void;
  /** Offer "Без цвят" (tabs only). */
  allowNone?: boolean;
  legend?: string;
}

/** Curated accessible palette plus a custom color input. Native radios for keyboard and screen readers. */
export function ColorPicker({ value, onChange, allowNone, legend = bg.colors.label }: ColorPickerProps) {
  const name = useId();
  const current = normalizeHex(value);
  const isCustom = current !== null && !PALETTE.some((c) => c.hex === current);

  const swatch = (hex: string): CSSProperties =>
    ({ '--swatch': hex, '--swatch-text': readableTextColor(hex) }) as CSSProperties;

  return (
    <fieldset className="color-picker">
      <legend className="field-label">{legend}</legend>
      <div className="swatches">
        {allowNone && (
          <label className="swatch swatch-none" title={bg.colors.none}>
            <input type="radio" name={name} checked={current === null} onChange={() => onChange(null)} aria-label={bg.colors.none} />
            <span aria-hidden>{current === null && <Check />}</span>
          </label>
        )}
        {PALETTE.map((c) => (
          <label key={c.key} className="swatch" style={swatch(c.hex)} title={bg.colors.names[c.key]}>
            <input
              type="radio"
              name={name}
              checked={current === c.hex}
              onChange={() => onChange(c.hex)}
              aria-label={bg.colors.names[c.key]}
            />
            <span aria-hidden>{current === c.hex && <Check />}</span>
          </label>
        ))}
        <label
          className={isCustom ? 'swatch swatch-custom is-selected' : 'swatch swatch-custom'}
          style={isCustom ? swatch(current) : undefined}
          title={bg.colors.custom}
        >
          <input
            type="color"
            value={current ?? '#6b7280'}
            onChange={(e) => onChange(e.target.value)}
            aria-label={bg.colors.custom}
          />
          <span aria-hidden>{isCustom && <Check />}</span>
        </label>
      </div>
    </fieldset>
  );
}
