import { useId, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';

import { EmptyState, ErrorState, LoadingState } from '../../../components/shared/states';
import { Table, type TableColumn } from '../../../components/ui/Table';
import { formatDateTime } from '../../../lib/dates';
import { useLanguage } from '../../../lib/localized';
import { useRecentMovements } from '../hooks/useRecentMovements';
import type { StockMovement } from '../types';

const SIGN: Record<StockMovement['type'], string> = { IN: '+', OUT: '−' };

export function RecentMovements({ productId }: { productId: string }): ReactElement {
  const { t } = useTranslation();
  const language = useLanguage();
  const headingId = useId();
  const query = useRecentMovements(productId);

  const columns: TableColumn<StockMovement>[] = [
    {
      key: 'date',
      header: t('movements.columns.date'),
      cell: (row) => formatDateTime(row.createdAt, language),
    },
    {
      key: 'movement',
      header: t('movements.columns.movement'),
      // One key for each type, as translated fragments are not joined (architecture.md
      // 5.6). The signed change that follows is a number, not a fragment.
      cell: (row) => {
        const type = t(
          row.correctsMovementId === null
            ? `movements.type.${row.type}`
            : `movements.correctionType.${row.type}`,
        );
        return `${type} ${SIGN[row.type]}${row.quantity}`;
      },
    },
    {
      // The balance that the movement left, not the amount moved.
      key: 'quantity',
      header: t('movements.columns.quantity'),
      cell: (row) => row.newStock,
      align: 'end',
    },
    {
      key: 'reason',
      header: t('movements.columns.reason'),
      cell: (row) => t(`movements.reason.${row.reason}`),
    },
    {
      key: 'user',
      header: t('movements.columns.user'),
      cell: (row) => `${row.user.firstName} ${row.user.lastName}`,
    },
  ];

  const content = (): ReactElement | null => {
    if (query.isError) {
      return (
        <ErrorState
          message={t('movements.failed')}
          onRetry={() => void query.refetch()}
        />
      );
    }
    if (!query.data) {
      return <LoadingState />;
    }
    if (query.data.items.length === 0) {
      return <EmptyState message={t('movements.empty')} />;
    }
    return (
      <Table
        caption={t('movements.recent')}
        columns={columns}
        rows={query.data.items}
        getRowKey={(row) => row.id}
      />
    );
  };

  return (
    <section aria-labelledby={headingId}>
      <h2 id={headingId}>{t('movements.recent')}</h2>
      {content()}
    </section>
  );
}
