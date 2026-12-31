import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '../../../components/ui/Button';
import { localizedName, useLanguage } from '../../../lib/localized';
import { useProduct } from '../../products/hooks/useProducts';
import type { StockHistoryItem } from '../types';

/** Says that the history of one product is shown, and leads back to all of it. */
export function ProductFilterNotice({
  id,
  listed,
  onClear,
}: {
  id: string;
  /** From a listed movement, which also names a deleted product. */
  listed: StockHistoryItem['product'] | undefined;
  onClear: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const language = useLanguage();
  const { data } = useProduct(id);
  const product = listed?.id === id ? listed : data;

  return (
    <div className="notice">
      <p>
        {product
          ? t('stockHistory.filters.product', {
              name: localizedName(product, language),
              sku: product.sku,
            })
          : t('stockHistory.filters.oneProduct')}
      </p>
      <Button onClick={onClear}>{t('stockHistory.filters.allProducts')}</Button>
    </div>
  );
}
