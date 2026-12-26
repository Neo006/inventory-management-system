import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '../ui/Button';

export interface PaginationProps {
  /** Starts at 1. */
  page: number;
  totalPages: number;
  totalItems?: number;
  onPageChange: (page: number) => void;
  disabled?: boolean;
}

export function Pagination({
  page,
  totalPages,
  totalItems,
  onPageChange,
  disabled = false,
}: PaginationProps): ReactElement | null {
  const { t } = useTranslation();
  const lastPage = Math.max(totalPages, 1);

  // Kept on a page beyond the last one, so that the user can get back.
  if (lastPage === 1 && page === 1) {
    return null;
  }

  return (
    <nav className="pagination" aria-label={t('pagination.label')}>
      <Button
        disabled={disabled || page <= 1}
        onClick={() => onPageChange(Math.min(page - 1, lastPage))}
      >
        {t('pagination.previous')}
      </Button>
      <span aria-live="polite">
        {t('pagination.page', { page, totalPages: lastPage })}
        {totalItems !== undefined && (
          <span className="pagination__total">
            {t('pagination.items', { count: totalItems })}
          </span>
        )}
      </span>
      <Button
        disabled={disabled || page >= lastPage}
        onClick={() => onPageChange(page + 1)}
      >
        {t('pagination.next')}
      </Button>
    </nav>
  );
}
