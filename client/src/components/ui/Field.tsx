import { useId, type ReactElement, type ReactNode } from 'react';

import { classNames } from './classNames';

export interface ControlProps {
  id: string;
  'aria-invalid': true | undefined;
  'aria-describedby': string | undefined;
  'aria-required': true | undefined;
}

export interface FieldProps {
  label: string;
  /** Marks the label with an asterisk. The schema does the checking. */
  required?: boolean | undefined;
  /** Translated text. */
  error?: string | undefined;
  /** Translated text. */
  hint?: string | undefined;
  children: (control: ControlProps) => ReactNode;
}

/** Connects a label, a hint and an error message to one control. */
export function Field({
  label,
  required,
  error,
  hint,
  children,
}: FieldProps): ReactElement {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [hint && hintId, error && errorId].filter(Boolean).join(' ');

  return (
    <div className="field">
      <label
        className={classNames('field__label', required && 'field__label--required')}
        htmlFor={id}
      >
        {label}
      </label>
      {children({
        id,
        'aria-invalid': error ? true : undefined,
        'aria-describedby': describedBy || undefined,
        'aria-required': required || undefined,
      })}
      {hint && (
        <span id={hintId} className="field__hint">
          {hint}
        </span>
      )}
      {error && (
        <span id={errorId} className="field__error">
          {error}
        </span>
      )}
    </div>
  );
}
