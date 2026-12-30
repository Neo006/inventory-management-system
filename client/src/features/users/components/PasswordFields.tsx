import type { ReactElement } from 'react';
import type { Control, FieldPath } from 'react-hook-form';
import { useTranslation } from 'react-i18next';

import { TextField } from '../../../components/shared/formFields';
import type { PasswordValues } from '../userSchema';

/** A new password, typed twice. */
export function PasswordFields<Values extends PasswordValues, Output>({
  control,
}: {
  control: Control<Values, unknown, Output>;
}): ReactElement {
  const { t } = useTranslation();

  return (
    <>
      <TextField
        control={control}
        // Every form of this kind holds these two fields.
        name={'password' as FieldPath<Values>}
        label={t('users.form.password')}
        hint={t('users.form.passwordHint')}
        type="password"
        autoComplete="new-password"
        required
      />
      <TextField
        control={control}
        name={'confirmPassword' as FieldPath<Values>}
        label={t('users.form.confirmPassword')}
        type="password"
        autoComplete="new-password"
        required
      />
    </>
  );
}
