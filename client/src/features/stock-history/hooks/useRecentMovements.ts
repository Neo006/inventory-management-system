import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useSessionManager } from '../../auth/session/sessionContext';
import { getRecentMovements } from '../api/stockHistoryApi';
import type { StockMovementList } from '../types';

export function useRecentMovements(productId: string): UseQueryResult<StockMovementList> {
  const { api } = useSessionManager();

  return useQuery({
    queryKey: ['stockHistory', 'recent', productId],
    queryFn: ({ signal }) => getRecentMovements(api, productId, signal),
    networkMode: 'always',
  });
}
