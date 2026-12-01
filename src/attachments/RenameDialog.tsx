import { useState } from 'react';
import { Dialog, DialogBody, DialogFooter, DialogForm } from '../components/Dialog';
import { TextField } from '../components/fields';
import { bg } from '../i18n/bg';

interface RenameDialogProps {
  open: boolean;
  initial: string;
  onClose: () => void;
  onSave: (name: string) => Promise<void>;
}

export function RenameDialog(props: RenameDialogProps) {
  return (
    <Dialog open={props.open} title={bg.attachments.renameTitle} onClose={props.onClose}>
      <RenameForm {...props} />
    </Dialog>
  );
}

function RenameForm({ initial, onClose, onSave }: RenameDialogProps) {
  const [name, setName] = useState(initial);
  const [error, setError] = useState('');
  const submit = async () => {
    if (!name.trim()) {
      setError(bg.common.nameRequired);
      return;
    }
    try {
      await onSave(name);
    } catch (err) {
      console.error(err);
      setError(bg.common.genericError);
    }
  };
  return (
    <DialogForm onSubmit={() => void submit()}>
      <DialogBody>
        <TextField
          id="attachment-name"
          label={bg.attachments.name}
          value={name}
          onChange={(v) => {
            setName(v);
            setError('');
          }}
          error={error}
          autoFocus
          maxLength={200}
        />
      </DialogBody>
      <DialogFooter>
        <button type="button" className="btn btn-secondary" onClick={onClose}>
          {bg.common.cancel}
        </button>
        <button type="submit" className="btn btn-primary">
          {bg.common.save}
        </button>
      </DialogFooter>
    </DialogForm>
  );
}
