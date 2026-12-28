import type { ApiClient } from '../../../lib/api/apiClient';
import type { StockMovementList } from '../types';

export const RECENT_MOVEMENTS = 10;

/** The newest movements of one product. */
export function getRecentMovements(
  api: ApiClient,
  productId: string,
  signal: AbortSignal,
): Promise<StockMovementList> {
  return api.get('/stock/history', {
    query: { productId, limit: RECENT_MOVEMENTS },
    signal,
  });
}
