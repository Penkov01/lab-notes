import type { ReactNode } from 'react';

/** Labelled text input with an optional error message. */
export function TextField(props: {
  id: string;
  label: ReactNode;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  error?: string;
  autoFocus?: boolean;
  maxLength?: number;
  multiline?: boolean;
}) {
  const { id, label, value, onChange, placeholder, error, autoFocus, maxLength = 200, multiline } = props;
  const common = {
    id,
    className: multiline ? 'input textarea' : 'input',
    value,
    placeholder,
    autoFocus,
    maxLength,
    'aria-invalid': error ? true : undefined,
    'aria-describedby': error ? `${id}-error` : undefined,
  };
  return (
    <div className="field">
      <label className="field-label" htmlFor={id}>
        {label}
      </label>
      {multiline ? (
        <textarea {...common} rows={3} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <input {...common} autoComplete="off" onChange={(e) => onChange(e.target.value)} />
      )}
      {error && (
        <p id={`${id}-error`} className="field-error">
          {error}
        </p>
      )}
    </div>
  );
}
