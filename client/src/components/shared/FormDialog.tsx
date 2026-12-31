import type { FormEventHandler, ReactElement, ReactNode } from 'react';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';

interface FormDialogProps {
  title: string;
  submitLabel: string;
  /** While the form is sent, the dialog cannot be closed. */
  pending: boolean;
  /** While there is nothing that could be sent. */
  submitDisabled?: boolean;
  /** Translated text for an error that belongs to no field. */
  error: string | null;
  onSubmit: FormEventHandler<HTMLFormElement>;
  onClose: () => void;
  children: ReactNode;
}

/** A dialog around one form, with its cancel and submit buttons. */
export function FormDialog({
  title,
  submitLabel,
  pending,
  submitDisabled = false,
  error,
  onSubmit,
  onClose,
  children,
}: FormDialogProps): ReactElement {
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
          <Button
            type="submit"
            form={formId}
            variant="primary"
            loading={pending}
            disabled={submitDisabled}
          >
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
