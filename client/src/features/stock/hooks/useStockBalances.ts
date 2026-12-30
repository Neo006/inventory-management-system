import { keepPreviousData, useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useLanguage } from '../../../lib/localized';
import { useSessionManager } from '../../auth/session/sessionContext';
import { getStockBalances } from '../api/stockApi';
import type { StockBalanceList, StockListParams } from '../types';

export function useStockBalances(
  params: StockListParams,
): UseQueryResult<StockBalanceList> {
  const { api } = useSessionManager();
  const lang = useLanguage();

  return useQuery({
    queryKey: ['stockBalances', params, lang],
    queryFn: ({ signal }) => getStockBalances(api, params, lang, signal),
    placeholderData: keepPreviousData,
    // Without a connection the request fails and says so.
    networkMode: 'always',
  });
}
