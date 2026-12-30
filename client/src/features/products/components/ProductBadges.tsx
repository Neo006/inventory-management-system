import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';

import { stockStatus } from '../stockStatus';
import type { Product } from '../types';

export function ProductStatusBadge({
  product,
}: {
  product: Pick<Product, 'status'>;
}): ReactElement {
  const { t } = useTranslation();

  return (
    <span className={`badge badge--${product.status.toLowerCase()}`}>
      {t(`products.status.${product.status}`)}
    </span>
  );
}

export function StockStatusBadge({
  product,
}: {
  product: Pick<Product, 'quantity' | 'minimumStock'>;
}): ReactElement {
  const { t } = useTranslation();
  const status = stockStatus(product);

  return (
    <span className={`badge badge--${status.toLowerCase().replace(/_/g, '-')}`}>
      {t(`products.stockStatus.${status}`)}
    </span>
  );
}
