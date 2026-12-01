import { useState } from 'react';
import { Dialog, DialogBody, DialogFooter, DialogForm } from '../components/Dialog';
import { TextField } from '../components/fields';
import { bg } from '../i18n/bg';
import { normalizeUserUrl } from '../lib/richtext';

interface LinkDialogProps {
  open: boolean;
  initialUrl: string;
  canRemove: boolean;
  onClose: () => void;
  onSave: (href: string) => void;
  onRemove: () => void;
}

export function LinkDialog(props: LinkDialogProps) {
  return (
    <Dialog open={props.open} title={bg.editor.linkTitle} onClose={props.onClose}>
      <LinkForm {...props} />
    </Dialog>
  );
}

function LinkForm({ initialUrl, canRemove, onClose, onSave, onRemove }: LinkDialogProps) {
  const [url, setUrl] = useState(initialUrl);
  const [error, setError] = useState('');

  const submit = () => {
    const href = normalizeUserUrl(url);
    if (!href) {
      setError(bg.editor.linkInvalid);
      return;
    }
    onSave(href);
  };

  return (
    <DialogForm onSubmit={submit}>
      <DialogBody>
        <TextField
          id="link-url"
          label={bg.editor.linkUrl}
          value={url}
          onChange={(v) => {
            setUrl(v);
            setError('');
          }}
          placeholder={bg.editor.linkPlaceholder}
          error={error}
          autoFocus
          maxLength={2000}
        />
      </DialogBody>
      <DialogFooter>
        {canRemove && (
          <button type="button" className="btn btn-ghost btn-danger-text footer-start" onClick={onRemove}>
            {bg.editor.linkRemove}
          </button>
        )}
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
