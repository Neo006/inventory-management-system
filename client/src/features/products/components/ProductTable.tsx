import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

import { Table, type TableColumn } from '../../../components/ui/Table';
import { localizedName, useLanguage } from '../../../lib/localized';
import { formatMoney } from '../../../lib/money';
import type { Product } from '../types';
import { ProductActionButtons } from './ProductActionButtons';
import { ProductStatusBadge, StockStatusBadge } from './ProductBadges';
import type { ProductActions } from './useProductActions';

export function ProductTable({
  products,
  actions,
}: {
  products: readonly Product[];
  actions: ProductActions;
}): ReactElement {
  const { t } = useTranslation();
  const language = useLanguage();

  const columns: TableColumn<Product>[] = [
    {
      key: 'name',
      header: t('products.columns.name'),
      cell: (row) => (
        <Link to={`/products/${encodeURIComponent(row.id)}`}>
          {localizedName(row, language)}
        </Link>
      ),
    },
    { key: 'sku', header: t('products.columns.sku'), cell: (row) => row.sku },
    {
      key: 'category',
      header: t('products.columns.category'),
      cell: (row) => localizedName(row.category, language),
    },
    {
      key: 'supplier',
      header: t('products.columns.supplier'),
      cell: (row) => row.supplier?.name,
    },
    {
      key: 'costPrice',
      header: t('products.columns.costPrice'),
      cell: (row) => formatMoney(row.costPrice, language),
      align: 'end',
    },
    {
      key: 'sellingPrice',
      header: t('products.columns.sellingPrice'),
      cell: (row) => formatMoney(row.sellingPrice, language),
      align: 'end',
    },
    {
      key: 'quantity',
      header: t('products.columns.quantity'),
      cell: (row) => row.quantity,
      align: 'end',
    },
    {
      key: 'stock',
      header: t('products.columns.stock'),
      cell: (row) => <StockStatusBadge product={row} />,
    },
    {
      key: 'status',
      header: t('products.columns.status'),
      cell: (row) => <ProductStatusBadge product={row} />,
    },
  ];

  if (actions.canManage) {
    columns.push({
      key: 'actions',
      header: t('products.columns.actions'),
      align: 'end',
      cell: (row) => <ProductActionButtons product={row} actions={actions} />,
    });
  }

  return (
    <Table
      caption={t('products.tableCaption')}
      columns={columns}
      rows={products}
      getRowKey={(row) => row.id}
    />
  );
}
