import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '../../../components/ui/Button';
import { localizedName, useLanguage } from '../../../lib/localized';
import type { Product } from '../types';
import type { ProductActions } from './useProductActions';

/** Render it only for those who can manage products. */
export function ProductActionButtons({
  product,
  actions,
}: {
  product: Product;
  actions: ProductActions;
}): ReactElement {
  const { t } = useTranslation();
  // Names may repeat, so the SKU tells which product a button belongs to.
  const name = `${localizedName(product, useLanguage())} (${product.sku})`;
  // One status change at a time.
  const busy = actions.pendingId !== undefined && actions.pendingId !== product.id;
  const active = product.status === 'ACTIVE';

  return (
    <div className="row-actions">
      <Button
        aria-label={t('products.actions.editNamed', { name })}
        onClick={() => actions.edit(product)}
      >
        {t('products.actions.edit')}
      </Button>
      <Button
        aria-label={t(
          active ? 'products.actions.deactivateNamed' : 'products.actions.activateNamed',
          { name },
        )}
        loading={actions.pendingId === product.id}
        disabled={busy}
        onClick={() => actions.toggleStatus(product)}
      >
        {t(active ? 'products.actions.deactivate' : 'products.actions.activate')}
      </Button>
      <Button
        variant="danger"
        aria-label={t('products.actions.deleteNamed', { name })}
        onClick={() => actions.remove(product)}
      >
        {t('products.actions.delete')}
      </Button>
    </div>
  );
}
