import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';

import { Button } from '../../ui/Button';
import { ToastContext, type ToastApi } from './toastContext';

export const TOAST_DURATION_MS = 5000;

interface Toast {
  id: number;
  type: 'success' | 'error';
  message: string;
}

function ToastItem({
  toast,
  onDismiss,
}: {
  toast: Toast;
  onDismiss: (id: number) => void;
}): ReactElement {
  const { t } = useTranslation();
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const expires = toast.type === 'success' && !hovered && !focused;

  useEffect(() => {
    if (!expires) {
      return;
    }
    const timer = setTimeout(() => onDismiss(toast.id), TOAST_DURATION_MS);
    return () => clearTimeout(timer);
  }, [expires, onDismiss, toast.id]);

  return (
    <div
      className={`toast toast--${toast.type}`}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
    >
      <span>{toast.message}</span>
      <Button aria-label={t('common.dismiss')} onClick={() => onDismiss(toast.id)}>
        <span aria-hidden="true">×</span>
      </Button>
    </div>
  );
}

export function ToastProvider({ children }: { children: ReactNode }): ReactElement {
  const { t } = useTranslation();
  const [toasts, setToasts] = useState<readonly Toast[]>([]);
  const nextId = useRef(0);

  const add = useCallback((type: Toast['type'], message: string): void => {
    nextId.current += 1;
    const toast = { id: nextId.current, type, message };
    setToasts((current) => [...current, toast]);
  }, []);

  const dismiss = useCallback((id: number): void => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const api = useMemo<ToastApi>(
    () => ({
      success: (message) => add('success', message),
      error: (message) => add('error', message),
    }),
    [add],
  );

  const items = (type: Toast['type']): ReactElement[] =>
    toasts
      .filter((toast) => toast.type === type)
      .map((toast) => <ToastItem key={toast.id} toast={toast} onDismiss={dismiss} />);

  return (
    <ToastContext.Provider value={api}>
      {children}
      {createPortal(
        <section
          className="toasts"
          aria-label={t('common.notifications')}
          data-toast-region
        >
          {/* Present before any message, or screen readers may not announce it. */}
          <div aria-live="assertive">{items('error')}</div>
          <div aria-live="polite">{items('success')}</div>
        </section>,
        document.body,
      )}
    </ToastContext.Provider>
  );
}
