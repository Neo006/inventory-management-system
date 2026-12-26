import {
  useEffect,
  useId,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';

import { Button } from './Button';
import { classNames } from './classNames';

const FOCUSABLE = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

export interface ModalProps {
  title: string;
  /** Escape and the close button call this. */
  onClose: () => void;
  /** `false` while the dialog must stay open, for example during a request. */
  dismissible?: boolean;
  role?: 'dialog' | 'alertdialog';
  /** ID of the element that describes the dialog. */
  describedBy?: string;
  footer?: ReactNode;
  /** Added to the backdrop, for a variant such as a drawer. */
  className?: string;
  /** Whether a click outside the dialog closes it. */
  closeOnBackdrop?: boolean;
  children: ReactNode;
}

/**
 * Render it only while it is open. Focus moves to the element marked `data-autofocus`,
 * or else to the first focusable one, and returns to where it was on close.
 */
export function Modal({
  title,
  onClose,
  dismissible = true,
  role = 'dialog',
  describedBy,
  footer,
  className,
  closeOnBackdrop = false,
  children,
}: ModalProps): ReactElement {
  const { t } = useTranslation();
  const titleId = useId();
  const backdropRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  // Read during the first render, before an `autoFocus` child can move the focus.
  const [opener] = useState(() => document.activeElement);
  const latest = useRef({ onClose, dismissible });

  useEffect(() => {
    latest.current = { onClose, dismissible };
  });

  useEffect(() => {
    const backdrop = backdropRef.current;
    const dialog = dialogRef.current;
    if (!backdrop || !dialog) {
      return;
    }

    // Everything behind the dialog can be neither used nor read. Toasts stay usable.
    const behind = Array.from(document.body.children).filter(
      (element) =>
        element !== backdrop &&
        !element.hasAttribute('inert') &&
        !element.hasAttribute('data-toast-region'),
    );
    behind.forEach((element) => element.setAttribute('inert', ''));
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const focusable = (): HTMLElement[] =>
      Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE));

    if (!dialog.contains(document.activeElement)) {
      const preferred = dialog.querySelector<HTMLElement>('[data-autofocus]');
      (preferred ?? focusable()[0] ?? dialog).focus();
    }

    const handleKeyDown = (event: KeyboardEvent): void => {
      // A dialog opened above this one, or a control inside it, has the key.
      if (backdrop.hasAttribute('inert') || event.defaultPrevented) {
        return;
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        if (latest.current.dismissible) {
          latest.current.onClose();
        }
        return;
      }
      if (event.key !== 'Tab') {
        return;
      }
      const elements = focusable();
      const first = elements[0];
      const last = elements[elements.length - 1];
      const active = document.activeElement;
      const outside = !dialog.contains(active) || active === dialog;
      const target = event.shiftKey
        ? (outside || active === first) && last
        : (outside || active === last) && first;
      if (target) {
        event.preventDefault();
        target.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      behind.forEach((element) => element.removeAttribute('inert'));
      document.body.style.overflow = overflow;
      if (opener instanceof HTMLElement && opener.isConnected) {
        opener.focus();
      }
    };
  }, [opener]);

  return createPortal(
    <div
      ref={backdropRef}
      className={classNames('modal', className)}
      onClick={(event) => {
        if (closeOnBackdrop && dismissible && event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        ref={dialogRef}
        className="modal__dialog"
        role={role}
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={describedBy}
        tabIndex={-1}
      >
        <div className="modal__header">
          <h2 id={titleId} className="modal__title">
            {title}
          </h2>
          <Button
            aria-label={t('common.close')}
            disabled={!dismissible}
            onClick={onClose}
          >
            <span aria-hidden="true">×</span>
          </Button>
        </div>
        {children}
        {footer && <div className="modal__footer">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}
