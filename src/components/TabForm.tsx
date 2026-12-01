import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import type { TabInput, TabScope } from '../db/types';
import { bg } from '../i18n/bg';
import { ColorPicker } from './ColorPicker';
import { Dialog, DialogBody, DialogFooter, DialogForm } from './Dialog';
import { TextField } from './fields';

interface TabFormProps {
  open: boolean;
  /** Existing values when editing. */
  initial?: TabInput;
  /** Show the "only this analyzer / all analyzers" choice (adding to an analyzer). */
  showScope?: boolean;
  onClose: () => void;
  onSubmit: (input: TabInput, scope: TabScope) => Promise<void>;
  /** Shows a delete button (editing only). */
  onDelete?: () => void;
}

export function TabForm(props: TabFormProps) {
  return (
    <Dialog open={props.open} title={props.initial ? bg.tabs.formTitleEdit : bg.tabs.formTitleNew} onClose={props.onClose}>
      <TabFormBody {...props} />
    </Dialog>
  );
}

function TabFormBody({ initial, showScope, onClose, onSubmit, onDelete }: TabFormProps) {
  const [name, setName] = useState(initial?.name ?? '');
  const [color, setColor] = useState<string | null>(initial?.color ?? null);
  const [scope, setScope] = useState<TabScope>('one');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (busy) return;
    if (!name.trim()) {
      setError(bg.common.nameRequired);
      return;
    }
    setBusy(true);
    try {
      await onSubmit({ name, color }, scope);
    } catch (err) {
      console.error(err);
      setError(bg.common.genericError);
      setBusy(false);
    }
  };

  return (
    <DialogForm onSubmit={() => void submit()}>
      <DialogBody>
        <TextField
          id="tab-name"
          label={bg.tabs.name}
          value={name}
          onChange={(v) => {
            setName(v);
            setError('');
          }}
          placeholder={bg.tabs.namePlaceholder}
          error={error}
          autoFocus
          maxLength={120}
        />
        <ColorPicker value={color} onChange={setColor} allowNone />
        {showScope && (
          <fieldset className="radio-group">
            <legend className="field-label">{bg.tabs.scope}</legend>
            <label className="radio">
              <input type="radio" name="tab-scope" checked={scope === 'one'} onChange={() => setScope('one')} />
              <span>{bg.tabs.scopeOne}</span>
            </label>
            <label className="radio">
              <input type="radio" name="tab-scope" checked={scope === 'all'} onChange={() => setScope('all')} />
              <span>{bg.tabs.scopeAll}</span>
            </label>
            {scope === 'all' && <p className="hint">{bg.tabs.scopeAllHint}</p>}
          </fieldset>
        )}
      </DialogBody>
      <DialogFooter>
        {onDelete && (
          <button type="button" className="btn btn-ghost btn-danger-text footer-start" onClick={onDelete}>
            <Trash2 aria-hidden />
            {bg.common.delete}
          </button>
        )}
        <button type="button" className="btn btn-secondary" onClick={onClose}>
          {bg.common.cancel}
        </button>
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {initial ? bg.common.save : bg.common.add}
        </button>
      </DialogFooter>
    </DialogForm>
  );
}
