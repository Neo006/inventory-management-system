import type { ReactElement, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams } from 'react-router-dom';

import { ErrorState, LoadingState } from '../../../components/shared/states';
import { ApiError } from '../../../lib/api/apiError';
import { formatDateTime } from '../../../lib/dates';
import { localizedDescription, localizedName, useLanguage } from '../../../lib/localized';
import { formatMoney } from '../../../lib/money';
import { RecentMovements } from '../../stock-history/components/RecentMovements';
import { ProductActionButtons } from '../components/ProductActionButtons';
import { ProductStatusBadge, StockStatusBadge } from '../components/ProductBadges';
import { useProductActions } from '../components/useProductActions';
import { useProduct } from '../hooks/useProducts';
import { productErrorKey } from '../productErrors';
import type { Product } from '../types';

/** Also for an address that is not an id at all, which the server calls invalid. */
function isAbsent(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    (error.code === 'RESOURCE_NOT_FOUND' || error.code === 'VALIDATION_ERROR')
  );
}

function ProductFacts({ product }: { product: Product }): ReactElement {
  const { t } = useTranslation();
  const language = useLanguage();
  const description = localizedDescription(product, language);

  const facts: [string, ReactNode][] = [
    [t('products.columns.sku'), product.sku],
    [t('products.columns.category'), localizedName(product.category, language)],
    [t('products.columns.supplier'), product.supplier?.name ?? t('products.noSupplier')],
    [t('products.columns.costPrice'), formatMoney(product.costPrice, language)],
    [t('products.columns.sellingPrice'), formatMoney(product.sellingPrice, language)],
    [t('products.columns.quantity'), product.quantity],
    [t('products.details.minimumStock'), product.minimumStock],
    [t('products.columns.stock'), <StockStatusBadge product={product} />],
    [t('products.columns.status'), <ProductStatusBadge product={product} />],
    [t('products.details.createdAt'), formatDateTime(product.createdAt, language)],
    [t('products.details.updatedAt'), formatDateTime(product.updatedAt, language)],
  ];

  return (
    <>
      <dl className="facts">
        {facts.map(([term, value]) => (
          <div key={term} className="facts__item">
            <dt>{term}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {description && <p className="product-description">{description}</p>}
    </>
  );
}

export function ProductDetailsPage(): ReactElement {
  const { id = '' } = useParams();
  const { t } = useTranslation();
  const language = useLanguage();
  const navigate = useNavigate();
  const query = useProduct(id);
  const actions = useProductActions(() => navigate('/products', { replace: true }));
  const { data: product } = query;
  // A product deleted elsewhere is no longer shown, even if it was loaded before.
  const absent = query.isError && isAbsent(query.error);

  return (
    <>
      <p>
        <Link to="/products">{t('products.details.back')}</Link>
      </p>
      <div className="page-header">
        <h1>
          {product && !absent
            ? localizedName(product, language)
            : t('products.details.title')}
        </h1>
        {product && !absent && actions.canManage && (
          <ProductActionButtons product={product} actions={actions} />
        )}
      </div>
      {absent ? (
        <p role="alert">{t('products.details.absent')}</p>
      ) : (
        <>
          {query.isError && (
            <ErrorState
              message={t(productErrorKey(query.error))}
              onRetry={() => void query.refetch()}
            />
          )}
          {!product && !query.isError && <LoadingState />}
          {product && (
            <>
              <ProductFacts product={product} />
              <RecentMovements productId={product.id} />
              <p>
                <Link to={`/stock/history?productId=${encodeURIComponent(product.id)}`}>
                  {t('products.details.fullHistory')}
                </Link>
              </p>
            </>
          )}
        </>
      )}
      {actions.dialogs}
    </>
  );
}
