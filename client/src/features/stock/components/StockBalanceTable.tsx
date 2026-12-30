import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

import { Table, type TableColumn } from '../../../components/ui/Table';
import { formatDateTime } from '../../../lib/dates';
import { localizedName, useLanguage } from '../../../lib/localized';
import {
  ProductStatusBadge,
  StockStatusBadge,
} from '../../products/components/ProductBadges';
import type { StockBalance } from '../types';

export function StockBalanceTable({
  balances,
}: {
  balances: readonly StockBalance[];
}): ReactElement {
  const { t } = useTranslation();
  const language = useLanguage();

  const columns: TableColumn<StockBalance>[] = [
    {
      key: 'product',
      header: t('stock.balances.columns.product'),
      cell: (row) => (
        <Link to={`/products/${encodeURIComponent(row.productId)}`}>
          {localizedName(row, language)}
        </Link>
      ),
    },
    {
      key: 'category',
      header: t('stock.balances.columns.category'),
      cell: (row) => localizedName(row.category, language),
    },
    { key: 'sku', header: t('stock.balances.columns.sku'), cell: (row) => row.sku },
    {
      key: 'quantity',
      header: t('stock.balances.columns.quantity'),
      cell: (row) => row.quantity,
      align: 'end',
    },
    {
      key: 'minimumStock',
      header: t('stock.balances.columns.minimumStock'),
      cell: (row) => row.minimumStock,
      align: 'end',
    },
    {
      key: 'stock',
      header: t('stock.balances.columns.stockStatus'),
      cell: (row) => <StockStatusBadge product={row} />,
    },
    {
      key: 'status',
      header: t('stock.balances.columns.productStatus'),
      cell: (row) => <ProductStatusBadge product={{ status: row.productStatus }} />,
    },
    {
      key: 'updatedAt',
      header: t('stock.balances.columns.updatedAt'),
      cell: (row) => formatDateTime(row.updatedAt, language),
    },
  ];

  return (
    <Table
      caption={t('stock.balances.tableCaption')}
      columns={columns}
      rows={balances}
      getRowKey={(row) => row.productId}
    />
  );
}
