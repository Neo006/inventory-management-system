import { zodResolver } from '@hookform/resolvers/zod';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { useForm } from 'react-hook-form';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import { renderWithI18n } from '../../test/renderWithI18n';
import { SelectField, TextAreaField, TextField } from './formFields';

const schema = z.object({
  quantity: z.coerce.number().int().positive('errors.generic'),
  notes: z.string().max(3),
  unit: z.string().min(1, 'errors.network'),
});

function ExampleForm({
  onValid,
}: {
  onValid: (values: z.output<typeof schema>) => void;
}): ReactElement {
  const { control, handleSubmit } = useForm({
    resolver: zodResolver(schema),
    defaultValues: { quantity: '', notes: '', unit: '' },
  });

  return (
    <form onSubmit={(event) => void handleSubmit(onValid)(event)} noValidate>
      <TextField control={control} name="quantity" label="Quantity" inputMode="numeric" />
      <TextAreaField control={control} name="notes" label="Notes" />
      <SelectField control={control} name="unit" label="Unit">
        <option value="">-</option>
        <option value="pcs">Pieces</option>
      </SelectField>
      <button type="submit">Save</button>
    </form>
  );
}

describe('form fields', () => {
  it('shows translated errors, never a raw schema message', async () => {
    const onValid = vi.fn();
    renderWithI18n(<ExampleForm onValid={onValid} />);

    await userEvent.type(screen.getByLabelText('Notes'), 'too long');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(screen.getByLabelText('Quantity')).toHaveAccessibleDescription(
      'Something went wrong. Try again.',
    );
    // Zod's own message is not a translation key.
    expect(screen.getByLabelText('Notes')).toHaveAccessibleDescription(
      'Enter a valid value.',
    );
    expect(screen.getByLabelText('Unit')).toHaveAccessibleDescription(
      'The server could not be reached.',
    );
    expect(screen.getByLabelText('Quantity')).toHaveFocus();
    expect(onValid).not.toHaveBeenCalled();
  });

  it('submits the values that the schema converted', async () => {
    const onValid = vi.fn();
    renderWithI18n(<ExampleForm onValid={onValid} />);

    await userEvent.type(screen.getByLabelText('Quantity'), '5');
    await userEvent.selectOptions(screen.getByLabelText('Unit'), 'pcs');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(onValid.mock.calls[0]?.[0]).toEqual({ quantity: 5, notes: '', unit: 'pcs' });
  });
});
