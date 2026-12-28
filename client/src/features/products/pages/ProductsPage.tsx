import { useEffect, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';

import { Pagination } from '../../../components/shared/Pagination';
import { EmptyState, ErrorState, LoadingState } from '../../../components/shared/states';
import { Button } from '../../../components/ui/Button';
import { ProductFilters } from '../components/ProductFilters';
import { ProductTable } from '../components/ProductTable';
import { useProductActions } from '../components/useProductActions';
import { useProductList } from '../hooks/useProducts';
import { productErrorKey } from '../productErrors';
import { useProductListParams } from './useProductListParams';

export function ProductsPage(): ReactElement {
  const { t } = useTranslation();
  const { params, setSearch, setFilters, setPage } = useProductListParams();
  const list = useProductList(params);
  const actions = useProductActions();

  // For example after the last product of the last page was deleted.
  const { data, isPlaceholderData } = list;
  const beyondLastPage =
    data !== undefined &&
    !isPlaceholderData &&
    data.items.length === 0 &&
    params.page > 1;
  const lastPage = Math.max(data?.pagination.totalPages ?? 1, 1);

  useEffect(() => {
    if (beyondLastPage) {
      setPage(lastPage, { replace: true });
    }
  }, [beyondLastPage, lastPage, setPage]);

  const filtered =
    params.search !== '' ||
    params.categoryId !== undefined ||
    params.supplierId !== undefined ||
    params.status !== undefined;

  const content = (): ReactElement | null => {
    if (!data) {
      return list.isError ? null : <LoadingState />;
    }
    if (beyondLastPage) {
      return <LoadingState />;
    }
    if (data.items.length === 0) {
      return (
        <EmptyState message={t(filtered ? 'products.noMatches' : 'products.empty')} />
      );
    }
    return <ProductTable products={data.items} actions={actions} />;
  };

  return (
    <>
      <div className="page-header">
        <h1>{t('pages.products')}</h1>
        {actions.canManage && (
          <Button variant="primary" onClick={actions.create}>
            {t('products.new')}
          </Button>
        )}
      </div>
      <ProductFilters params={params} onSearchChange={setSearch} onChange={setFilters} />
      {list.isError && (
        <ErrorState
          message={t(productErrorKey(list.error))}
          onRetry={() => void list.refetch()}
        />
      )}
      {content()}
      {data && (
        <Pagination
          page={params.page}
          totalPages={data.pagination.totalPages}
          totalItems={data.pagination.totalItems}
          onPageChange={setPage}
          disabled={isPlaceholderData}
        />
      )}
      {actions.dialogs}
    </>
  );
}
