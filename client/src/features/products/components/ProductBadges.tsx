import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';

import { stockStatus } from '../stockStatus';
import type { Product } from '../types';

export function ProductStatusBadge({ product }: { product: Product }): ReactElement {
  const { t } = useTranslation();

  return (
    <span className={`badge badge--${product.status.toLowerCase()}`}>
      {t(`products.status.${product.status}`)}
    </span>
  );
}

export function StockStatusBadge({ product }: { product: Product }): ReactElement {
  const { t } = useTranslation();
  const status = stockStatus(product);

  return (
    <span className={`badge badge--${status.toLowerCase().replace(/_/g, '-')}`}>
      {t(`products.stockStatus.${status}`)}
    </span>
  );
}
