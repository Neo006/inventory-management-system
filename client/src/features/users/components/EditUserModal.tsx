import { zodResolver } from '@hookform/resolvers/zod';
import { useState, type ReactElement } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';

import { TextField } from '../../../components/shared/formFields';
import { FormDialog } from '../../../components/shared/FormDialog';
import { useToast } from '../../../components/shared/toast/toastContext';
import { ApiError } from '../../../lib/api/apiError';
import { useSessionManager } from '../../auth/session/sessionContext';
import { useUpdateUser } from '../hooks/useUsers';
import type { User, UserDetailsChanges } from '../types';
import { endsForm, userErrorKey, type UserErrorKey } from '../userErrors';
import { editUserSchema, type EditUserValues } from '../userSchema';

const FIELDS = ['firstName', 'lastName', 'email'] as const;

interface EditUserModalProps {
  user: User;
  /** Whether this is the signed-in user. */
  own: boolean;
  onClose: () => void;
}

export function EditUserModal({ user, own, onClose }: EditUserModalProps): ReactElement {
  const { t } = useTranslation();
  const toast = useToast();
  const session = useSessionManager();
  const update = useUpdateUser();
  const [submitError, setSubmitError] = useState<UserErrorKey | null>(null);
  const before: EditUserValues = {
    firstName: user.firstName,
    lastName: user.lastName,
    email: user.email,
  };
  const {
    control,
    handleSubmit,
    setError,
    formState: { isSubmitting },
  } = useForm({ resolver: zodResolver(editUserSchema), defaultValues: before });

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
    // Only the fields that differ, so that others' changes to the rest are kept.
    const changes: UserDetailsChanges = Object.fromEntries(
      FIELDS.filter((field) => values[field] !== before[field]).map((field) => [
        field,
        values[field],
      ]),
    );
    // The server rejects an update without any field.
    if (Object.keys(changes).length === 0) {
      onClose();
      return;
    }
    try {
      await update.mutateAsync({ id: user.id, changes });
      // The header shows these too.
      if (own) {
        await session.reloadUser();
      }
      toast.success(t('users.toast.updated'));
      onClose();
    } catch (error) {
      showError(error);
    }
  });

  return (
    <FormDialog
      title={t('users.form.editTitle')}
      submitLabel={t('users.form.save')}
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
    </FormDialog>
  );
}
