import { useEffect, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';

import { Pagination } from '../../../components/shared/Pagination';
import { EmptyState, ErrorState, LoadingState } from '../../../components/shared/states';
import { StockBalanceTable } from '../components/StockBalanceTable';
import { StockFilters } from '../components/StockFilters';
import { useStockBalances } from '../hooks/useStockBalances';
import { stockErrorKey } from '../stockErrors';
import { useStockListParams } from './useStockListParams';

/** The inventory balances. Read-only, and the same for every role. */
export function StockPage(): ReactElement {
  const { t } = useTranslation();
  const { params, setSearch, setCategory, setPage } = useStockListParams();
  const list = useStockBalances(params);

  // For example a page number from an old link.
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

  const filtered = params.search !== '' || params.categoryId !== undefined;

  const content = (): ReactElement | null => {
    if (!data) {
      return list.isError ? null : <LoadingState />;
    }
    if (beyondLastPage) {
      return <LoadingState />;
    }
    if (data.items.length === 0) {
      return (
        <EmptyState
          message={t(filtered ? 'stock.balances.noMatches' : 'stock.balances.empty')}
        />
      );
    }
    return <StockBalanceTable balances={data.items} />;
  };

  return (
    <>
      <div className="page-header">
        <h1>{t('pages.stock')}</h1>
      </div>
      <StockFilters
        params={params}
        onSearchChange={setSearch}
        onCategoryChange={setCategory}
      />
      {list.isError && (
        <ErrorState
          message={t(stockErrorKey(list.error))}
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
    </>
  );
}
