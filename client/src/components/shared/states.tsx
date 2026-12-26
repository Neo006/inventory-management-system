import type { ReactElement, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '../ui/Button';
import { Spinner } from '../ui/Spinner';

export function LoadingState({ message }: { message?: string }): ReactElement {
  const { t } = useTranslation();

  return (
    <div className="state" role="status">
      <Spinner />
      <span>{message ?? t('common.loading')}</span>
    </div>
  );
}

interface EmptyStateProps {
  message?: string;
  /** For example, a button that creates the first item. */
  action?: ReactNode;
}

export function EmptyState({ message, action }: EmptyStateProps): ReactElement {
  const { t } = useTranslation();

  return (
    <div className="state">
      <p>{message ?? t('common.empty')}</p>
      {action}
    </div>
  );
}

interface ErrorStateProps {
  /** Translated text chosen from the error code, never the server's message. */
  message?: string;
  onRetry?: () => void;
}

export function ErrorState({ message, onRetry }: ErrorStateProps): ReactElement {
  const { t } = useTranslation();

  return (
    <div className="state state--error">
      <p role="alert">{message ?? t('errors.generic')}</p>
      {onRetry && <Button onClick={onRetry}>{t('common.retry')}</Button>}
    </div>
  );
}
