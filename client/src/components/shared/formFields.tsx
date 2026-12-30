import type { ComponentPropsWithoutRef, ReactElement } from 'react';
import {
  useController,
  type Control,
  type FieldPath,
  type FieldValues,
} from 'react-hook-form';

import { Input, Select, TextArea } from '../ui/controls';
import { Field } from '../ui/Field';
import { useFieldError } from './useFieldError';

/**
 * Form state holds what the control holds: a string. Schemas convert numbers, and the
 * form starts with a default value for every field.
 */
interface FormFieldProps<Values extends FieldValues, Output> {
  control: Control<Values, unknown, Output>;
  name: FieldPath<Values>;
  label: string;
  hint?: string;
}

type NativeProps<Tag extends 'input' | 'textarea' | 'select'> = Omit<
  ComponentPropsWithoutRef<Tag>,
  'name' | 'value' | 'defaultValue' | 'onChange' | 'onBlur' | 'id'
>;

export function TextField<Values extends FieldValues, Output>({
  control,
  name,
  label,
  hint,
  required,
  ...props
}: FormFieldProps<Values, Output> & NativeProps<'input'>): ReactElement {
  const { field, fieldState } = useController({ control, name });
  const error = useFieldError(fieldState.error?.message);

  return (
    <Field label={label} required={required} hint={hint} error={error}>
      {(ids) => <Input {...props} {...field} {...ids} value={field.value ?? ''} />}
    </Field>
  );
}

export function TextAreaField<Values extends FieldValues, Output>({
  control,
  name,
  label,
  hint,
  ...props
}: FormFieldProps<Values, Output> & NativeProps<'textarea'>): ReactElement {
  const { field, fieldState } = useController({ control, name });
  const error = useFieldError(fieldState.error?.message);

  return (
    <Field label={label} hint={hint} error={error}>
      {(ids) => <TextArea {...props} {...field} {...ids} value={field.value ?? ''} />}
    </Field>
  );
}

/** `children` are the `<option>` elements. */
export function SelectField<Values extends FieldValues, Output>({
  control,
  name,
  label,
  hint,
  required,
  ...props
}: FormFieldProps<Values, Output> & NativeProps<'select'>): ReactElement {
  const { field, fieldState } = useController({ control, name });
  const error = useFieldError(fieldState.error?.message);

  return (
    <Field label={label} required={required} hint={hint} error={error}>
      {(ids) => <Select {...props} {...field} {...ids} value={field.value ?? ''} />}
    </Field>
  );
}
