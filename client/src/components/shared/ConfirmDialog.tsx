import { useId, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';

export interface ConfirmDialogProps {
  title: string;
  message: string;
  /** Names the action, for example "Delete". */
  confirmLabel: string;
  destructive?: boolean;
  /** While the action runs, the dialog cannot be closed or confirmed again. */
  pending?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/** Render it only while it is open. */
export function ConfirmDialog({
  title,
  message,
  confirmLabel,
  destructive = false,
  pending = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps): ReactElement {
  const { t } = useTranslation();
  const messageId = useId();

  return (
    <Modal
      title={title}
      role="alertdialog"
      describedBy={messageId}
      dismissible={!pending}
      onClose={onCancel}
      footer={
        <>
          {/* Focused first, so that Enter does not run the action by accident. */}
          <Button data-autofocus disabled={pending} onClick={onCancel}>
            {t('common.cancel')}
          </Button>
          <Button
            variant={destructive ? 'danger' : 'primary'}
            loading={pending}
            onClick={onConfirm}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      <p id={messageId}>{message}</p>
    </Modal>
  );
}
