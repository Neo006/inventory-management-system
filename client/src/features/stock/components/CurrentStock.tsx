import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';

import { useProduct } from '../../products/hooks/useProducts';

/** The balance as it is now, not as it was when the product was picked. */
export function CurrentStock({ id }: { id: string }): ReactElement | null {
  const { t } = useTranslation();
  const { data, isError } = useProduct(id);

  return data && !isError ? (
    <p className="field__hint">{t('stock.currentStock', { quantity: data.quantity })}</p>
  ) : null;
}
