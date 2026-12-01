import { useState } from 'react';
import type { Analyzer, AnalyzerInput } from '../db/types';
import { bg } from '../i18n/bg';
import { DEFAULT_ANALYZER_COLOR } from '../lib/color';
import { ColorPicker } from './ColorPicker';
import { Dialog, DialogBody, DialogFooter, DialogForm } from './Dialog';
import { TextField } from './fields';

interface AnalyzerFormProps {
  open: boolean;
  /** Existing analyzer when editing; undefined when creating. */
  analyzer?: Analyzer;
  defaultColor?: string;
  onClose: () => void;
  onSubmit: (input: AnalyzerInput) => Promise<void>;
}

export function AnalyzerForm(props: AnalyzerFormProps) {
  const title = props.analyzer ? bg.analyzers.formTitleEdit : bg.analyzers.formTitleNew;
  return (
    <Dialog open={props.open} title={title} onClose={props.onClose}>
      <AnalyzerFormBody {...props} />
    </Dialog>
  );
}

function AnalyzerFormBody({ analyzer, defaultColor, onClose, onSubmit }: AnalyzerFormProps) {
  const [name, setName] = useState(analyzer?.name ?? '');
  const [model, setModel] = useState(analyzer?.model ?? '');
  const [description, setDescription] = useState(analyzer?.description ?? '');
  const [color, setColor] = useState<string>(analyzer?.color ?? defaultColor ?? DEFAULT_ANALYZER_COLOR);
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
      await onSubmit({ name, model, description, color });
    } catch (err) {
      console.error(err);
      setError(bg.common.genericError);
      setBusy(false);
    }
  };

  const optional = <span className="muted">({bg.common.optional})</span>;

  return (
    <DialogForm onSubmit={() => void submit()}>
      <DialogBody>
        <TextField
          id="analyzer-name"
          label={bg.analyzers.name}
          value={name}
          onChange={(v) => {
            setName(v);
            setError('');
          }}
          placeholder={bg.analyzers.namePlaceholder}
          error={error}
          autoFocus
          maxLength={120}
        />
        <TextField
          id="analyzer-model"
          label={<>{bg.analyzers.model} {optional}</>}
          value={model}
          onChange={setModel}
          placeholder={bg.analyzers.modelPlaceholder}
          maxLength={120}
        />
        <TextField
          id="analyzer-description"
          label={<>{bg.analyzers.description} {optional}</>}
          value={description}
          onChange={setDescription}
          placeholder={bg.analyzers.descriptionPlaceholder}
          maxLength={2000}
          multiline
        />
        <ColorPicker value={color} onChange={(c) => c && setColor(c)} />
      </DialogBody>
      <DialogFooter>
        <button type="button" className="btn btn-secondary" onClick={onClose}>
          {bg.common.cancel}
        </button>
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {analyzer ? bg.common.save : bg.analyzers.create}
        </button>
      </DialogFooter>
    </DialogForm>
  );
}
