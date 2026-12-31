import { zodResolver } from '@hookform/resolvers/zod';
import { useState, type ReactElement } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';

import { FormDialog } from '../../../components/shared/FormDialog';
import { useToast } from '../../../components/shared/toast/toastContext';
import { ApiError } from '../../../lib/api/apiError';
import { useSessionManager } from '../../auth/session/sessionContext';
import { useResetUserPassword } from '../hooks/useUsers';
import type { User } from '../types';
import { endsForm, userErrorKey, type UserErrorKey } from '../userErrors';
import { fullName } from '../userName';
import { passwordSchema } from '../userSchema';
import { PasswordFields } from './PasswordFields';

interface ResetPasswordModalProps {
  user: User;
  /** Whether this is the signed-in user, who is then signed out. */
  own: boolean;
  onClose: () => void;
}

export function ResetPasswordModal({
  user,
  own,
  onClose,
}: ResetPasswordModalProps): ReactElement {
  const { t } = useTranslation();
  const toast = useToast();
  const session = useSessionManager();
  const reset = useResetUserPassword();
  const [submitError, setSubmitError] = useState<UserErrorKey | null>(null);
  const {
    control,
    handleSubmit,
    setError,
    formState: { isSubmitting },
  } = useForm({
    resolver: zodResolver(passwordSchema),
    defaultValues: { password: '', confirmPassword: '' },
  });

  const onSubmit = handleSubmit(async ({ password }) => {
    setSubmitError(null);
    try {
      await reset.mutateAsync({ id: user.id, password });
    } catch (error) {
      if (endsForm(error)) {
        toast.error(t(userErrorKey(error)));
        onClose();
      } else if (
        error instanceof ApiError &&
        error.details.some((detail) => detail.field === 'password')
      ) {
        setError('password', { message: 'errors.invalidValue' });
      } else {
        setSubmitError(userErrorKey(error));
      }
      return;
    }

    if (!own) {
      toast.success(t('users.toast.passwordReset'));
      onClose();
      return;
    }
    // The server has ended every session of this account, so this one ends now rather
    // than when its access token expires.
    try {
      await session.logout('passwordChanged');
    } catch {
      toast.error(t('users.toast.passwordResetStillSignedIn'));
      onClose();
    }
  });

  return (
    <FormDialog
      title={t('users.passwordDialog.title')}
      submitLabel={t('users.actions.password')}
      pending={isSubmitting}
      error={submitError && t(submitError)}
      onSubmit={(event) => void onSubmit(event)}
      onClose={onClose}
    >
      <p>
        {own
          ? t('users.passwordDialog.ownMessage')
          : t('users.passwordDialog.message', { name: fullName(user) })}
      </p>
      <PasswordFields control={control} />
    </FormDialog>
  );
}
