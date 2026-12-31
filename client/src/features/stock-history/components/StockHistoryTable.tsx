import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '../../../components/ui/Button';
import { Table, type TableColumn } from '../../../components/ui/Table';
import { formatDateTime } from '../../../lib/dates';
import { localizedName, useLanguage } from '../../../lib/localized';
import { useMovementLabel } from '../movementLabel';
import type { StockHistoryItem } from '../types';

export function StockHistoryTable({
  movements,
  onOpen,
}: {
  movements: readonly StockHistoryItem[];
  onOpen: (id: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  const language = useLanguage();
  const movementLabel = useMovementLabel();

  const columns: TableColumn<StockHistoryItem>[] = [
    {
      key: 'date',
      header: t('movements.columns.date'),
      cell: (row) => formatDateTime(row.createdAt, language),
    },
    {
      key: 'product',
      header: t('stockHistory.columns.product'),
      // Not a link: a deleted product has no page.
      cell: (row) => `${localizedName(row.product, language)} (${row.product.sku})`,
    },
    { key: 'movement', header: t('movements.columns.movement'), cell: movementLabel },
    {
      // The balance that the movement left, as in the recent movements.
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
    {
      key: 'actions',
      header: t('stockHistory.columns.actions'),
      cell: (row) => (
        <Button
          aria-label={t('stockHistory.openDetails', {
            name: localizedName(row.product, language),
            date: formatDateTime(row.createdAt, language),
          })}
          onClick={() => onOpen(row.id)}
        >
          {t('stockHistory.detailsButton')}
        </Button>
      ),
      align: 'end',
    },
  ];

  return (
    <Table
      caption={t('stockHistory.tableCaption')}
      columns={columns}
      rows={movements}
      getRowKey={(row) => row.id}
    />
  );
}
