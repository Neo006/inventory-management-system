import type { FormEventHandler, ReactElement, ReactNode } from 'react';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '../../../components/ui/Button';
import { Modal } from '../../../components/ui/Modal';

interface UserDialogProps {
  title: string;
  submitLabel: string;
  /** While the form is sent, the dialog cannot be closed. */
  pending: boolean;
  /** Translated text for an error that belongs to no field. */
  error: string | null;
  onSubmit: FormEventHandler<HTMLFormElement>;
  onClose: () => void;
  children: ReactNode;
}

/** A dialog around one of the user forms. */
export function UserDialog({
  title,
  submitLabel,
  pending,
  error,
  onSubmit,
  onClose,
  children,
}: UserDialogProps): ReactElement {
  const { t } = useTranslation();
  const formId = useId();

  return (
    <Modal
      title={title}
      dismissible={!pending}
      onClose={onClose}
      footer={
        <>
          <Button disabled={pending} onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" form={formId} variant="primary" loading={pending}>
            {submitLabel}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={onSubmit} noValidate>
        {error && (
          <p role="alert" className="form-error">
            {error}
          </p>
        )}
        {children}
      </form>
    </Modal>
  );
}
