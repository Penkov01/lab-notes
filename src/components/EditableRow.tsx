import { Pencil } from 'lucide-react';
import { bg } from '../i18n/bg';
import { colorLabel } from '../lib/color';

/** Row content in reorderable tab lists: color dot + name; tapping opens the edit dialog. */
export function EditableRow({ name, color, onEdit }: { name: string; color: string | null; onEdit: () => void }) {
  return (
    <button type="button" className="editable-row" onClick={onEdit} aria-label={bg.tabs.edit(name)}>
      <span
        className={color ? 'color-dot' : 'color-dot color-dot-none'}
        style={color ? { background: color } : undefined}
        title={colorLabel(color)}
      />
      <span className="editable-name">{name}</span>
      <Pencil className="editable-icon" aria-hidden />
    </button>
  );
}
