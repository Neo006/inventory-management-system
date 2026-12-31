import { keepPreviousData, useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useSessionManager } from '../../auth/session/sessionContext';
import { getStockHistory, getStockMovement } from '../api/stockHistoryApi';
import type {
  StockHistoryList,
  StockHistoryParams,
  StockMovementDetails,
} from '../types';

export function useStockHistory(
  params: StockHistoryParams,
  enabled: boolean,
): UseQueryResult<StockHistoryList> {
  const { api } = useSessionManager();

  return useQuery({
    queryKey: ['stockHistory', 'list', params],
    queryFn: ({ signal }) => getStockHistory(api, params, signal),
    enabled,
    placeholderData: keepPreviousData,
    // Without a connection the request fails and says so.
    networkMode: 'always',
  });
}

export function useStockMovement(id: string): UseQueryResult<StockMovementDetails> {
  const { api } = useSessionManager();

  return useQuery({
    queryKey: ['stockHistory', 'detail', id],
    queryFn: ({ signal }) => getStockMovement(api, id, signal),
    networkMode: 'always',
  });
}
