import { useEffect, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';

import { Pagination } from '../../../components/shared/Pagination';
import { EmptyState, ErrorState, LoadingState } from '../../../components/shared/states';
import { useSession } from '../../auth/session/sessionContext';
import { stockErrorKey } from '../../stock/stockErrors';
import { MovementDetailsModal } from '../components/MovementDetailsModal';
import { ProductFilterNotice } from '../components/ProductFilterNotice';
import { StockHistoryFilters } from '../components/StockHistoryFilters';
import { StockHistoryTable } from '../components/StockHistoryTable';
import { useStockHistory } from '../hooks/useStockHistory';
import { useStockHistoryParams } from './useStockHistoryParams';

/** Every stock movement. Read-only; only an Admin can filter by user. */
export function StockHistoryPage(): ReactElement {
  const { t } = useTranslation();
  const session = useSession();
  const isAdmin = session.status === 'authenticated' && session.user.role === 'ADMIN';
  const url = useStockHistoryParams();
  const { setSearch, setFilter, setPage } = url;
  // Others have no user filter, so one in their address is not applied unseen.
  const params = { ...url.params, userId: isAdmin ? url.params.userId : undefined };
  const invalidRange = !!params.from && !!params.to && params.from > params.to;
  const list = useStockHistory(params, !invalidRange);
  const [openId, setOpenId] = useState<string | null>(null);

  // For example a page number from an old link.
  const data = invalidRange ? undefined : list.data;
  const { isPlaceholderData } = list;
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

  const filtered = Object.entries(params).some(
    ([name, value]) => name !== 'page' && !!value,
  );

  const content = (): ReactElement | null => {
    if (invalidRange) {
      return null;
    }
    if (!data) {
      return list.isError ? null : <LoadingState />;
    }
    if (beyondLastPage) {
      return <LoadingState />;
    }
    if (data.items.length === 0) {
      return (
        <EmptyState
          message={t(filtered ? 'stockHistory.noMatches' : 'movements.empty')}
        />
      );
    }
    return <StockHistoryTable movements={data.items} onOpen={setOpenId} />;
  };

  return (
    <>
      <div className="page-header">
        <h1>{t('pages.stockHistory')}</h1>
      </div>
      {params.productId && (
        <ProductFilterNotice
          id={params.productId}
          listed={data?.items[0]?.product}
          onClear={() => setFilter('productId', '')}
        />
      )}
      <StockHistoryFilters
        params={params}
        onSearchChange={setSearch}
        onFilterChange={setFilter}
        showUser={isAdmin}
        invalidRange={invalidRange}
      />
      {list.isError && !invalidRange && (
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
      {openId && (
        <MovementDetailsModal
          id={openId}
          onOpen={setOpenId}
          onClose={() => setOpenId(null)}
        />
      )}
    </>
  );
}
