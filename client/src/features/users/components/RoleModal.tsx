import { useState, type FormEvent, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';

import { FormDialog } from '../../../components/shared/FormDialog';
import { useToast } from '../../../components/shared/toast/toastContext';
import { Select } from '../../../components/ui/controls';
import { Field } from '../../../components/ui/Field';
import type { Role } from '../../auth/types';
import { useUpdateUserRole } from '../hooks/useUsers';
import type { User } from '../types';
import { endsForm, userErrorKey, type UserErrorKey } from '../userErrors';
import { fullName } from '../userName';
import { ROLES } from '../userSchema';

interface RoleModalProps {
  user: User;
  onClose: () => void;
}

export function RoleModal({ user, onClose }: RoleModalProps): ReactElement {
  const { t } = useTranslation();
  const toast = useToast();
  const change = useUpdateUserRole();
  const [role, setRole] = useState<Role>(user.role);
  const [submitError, setSubmitError] = useState<UserErrorKey | null>(null);

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    if (role === user.role) {
      onClose();
      return;
    }
    setSubmitError(null);
    try {
      await change.mutateAsync({ id: user.id, role });
      toast.success(t('users.toast.roleChanged'));
      onClose();
    } catch (error) {
      if (endsForm(error)) {
        toast.error(t(userErrorKey(error)));
        onClose();
        return;
      }
      setSubmitError(userErrorKey(error));
    }
  };

  return (
    <FormDialog
      title={t('users.roleDialog.title')}
      submitLabel={t('users.form.save')}
      pending={change.isPending}
      error={submitError && t(submitError)}
      onSubmit={(event) => void submit(event)}
      onClose={onClose}
    >
      <p>{t('users.roleDialog.message', { name: fullName(user) })}</p>
      <Field label={t('users.form.role')}>
        {(ids) => (
          <Select
            {...ids}
            value={role}
            onChange={(event) =>
              setRole(ROLES.find((value) => value === event.target.value) ?? role)
            }
            data-autofocus
          >
            {ROLES.map((value) => (
              <option key={value} value={value}>
                {t(`roles.${value}`)}
              </option>
            ))}
          </Select>
        )}
      </Field>
    </FormDialog>
  );
}
