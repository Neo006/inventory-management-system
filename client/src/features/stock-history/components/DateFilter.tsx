import { useState, type ReactElement } from 'react';

import { Input } from '../../../components/ui/controls';
import { Field } from '../../../components/ui/Field';

/** No date, or one whose year has all four digits. */
const isFinished = (date: string): boolean => date === '' || /^[1-9]\d{3}-/.test(date);

/**
 * A date input that holds what is typed. A browser reports a date after each digit of its
 * year, and the address changes too late to be the value of the input: the input would be
 * put back in between, and the year could not be typed.
 */
export function DateFilter({
  label,
  value,
  onChange,
  error,
}: {
  label: string;
  /** `YYYY-MM-DD`, or empty for no date. */
  value: string;
  onChange: (value: string) => void;
  error?: string | undefined;
}): ReactElement {
  const [draft, setDraft] = useState(value);
  const [seen, setSeen] = useState(value);

  // The date can change from outside, for example with the Back button.
  if (value !== seen) {
    setSeen(value);
    setDraft(value);
  }

  return (
    <Field label={label} error={error}>
      {(ids) => (
        <Input
          {...ids}
          type="date"
          value={draft}
          onChange={(event) => {
            const next = event.target.value;
            setDraft(next);
            if (isFinished(next)) {
              onChange(next);
            }
          }}
          // An unfinished year is not applied, so it must not look as if it were.
          onBlur={() => {
            if (!isFinished(draft)) {
              setDraft(value);
            }
          }}
        />
      )}
    </Field>
  );
}
