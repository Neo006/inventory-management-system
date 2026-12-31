import { zodResolver } from '@hookform/resolvers/zod';
import { useState, type ReactElement } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';

import { SelectField, TextField } from '../../../components/shared/formFields';
import { FormDialog } from '../../../components/shared/FormDialog';
import { useToast } from '../../../components/shared/toast/toastContext';
import { ApiError } from '../../../lib/api/apiError';
import { useCreateUser } from '../hooks/useUsers';
import { endsForm, userErrorKey, type UserErrorKey } from '../userErrors';
import { createUserSchema, ROLES } from '../userSchema';
import { PasswordFields } from './PasswordFields';

const FIELDS = ['firstName', 'lastName', 'email', 'password', 'role'] as const;

export function CreateUserModal({ onClose }: { onClose: () => void }): ReactElement {
  const { t } = useTranslation();
  const toast = useToast();
  const create = useCreateUser();
  const [submitError, setSubmitError] = useState<UserErrorKey | null>(null);
  const {
    control,
    handleSubmit,
    setError,
    formState: { isSubmitting },
  } = useForm({
    resolver: zodResolver(createUserSchema),
    defaultValues: {
      firstName: '',
      lastName: '',
      email: '',
      // The least access, unless chosen otherwise.
      role: 'EMPLOYEE' as const,
      password: '',
      confirmPassword: '',
    },
  });

  const showError = (error: unknown): void => {
    if (endsForm(error)) {
      toast.error(t(userErrorKey(error)));
      onClose();
      return;
    }
    if (error instanceof ApiError) {
      if (error.code === 'DUPLICATE_RESOURCE') {
        setError('email', { message: 'users.errors.emailTaken' }, { shouldFocus: true });
        return;
      }
      const fields = FIELDS.filter((field) =>
        error.details.some((detail) => detail.field === field),
      );
      if (fields.length > 0) {
        fields.forEach((field) => setError(field, { message: 'errors.invalidValue' }));
        return;
      }
    }
    setSubmitError(userErrorKey(error));
  };

  const onSubmit = handleSubmit(async (values) => {
    setSubmitError(null);
    const { firstName, lastName, email, role, password } = values;
    try {
      await create.mutateAsync({ firstName, lastName, email, role, password });
      toast.success(t('users.toast.created'));
      onClose();
    } catch (error) {
      showError(error);
    }
  });

  return (
    <FormDialog
      title={t('users.form.createTitle')}
      submitLabel={t('users.form.create')}
      pending={isSubmitting}
      error={submitError && t(submitError)}
      onSubmit={(event) => void onSubmit(event)}
      onClose={onClose}
    >
      <TextField
        control={control}
        name="firstName"
        label={t('users.form.firstName')}
        required
        autoComplete="off"
        data-autofocus
      />
      <TextField
        control={control}
        name="lastName"
        label={t('users.form.lastName')}
        required
        autoComplete="off"
      />
      <TextField
        control={control}
        name="email"
        label={t('users.form.email')}
        type="email"
        required
        autoComplete="off"
      />
      <SelectField control={control} name="role" label={t('users.form.role')} required>
        {ROLES.map((role) => (
          <option key={role} value={role}>
            {t(`roles.${role}`)}
          </option>
        ))}
      </SelectField>
      <PasswordFields control={control} />
    </FormDialog>
  );
}
