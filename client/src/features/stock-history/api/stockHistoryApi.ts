import type { ApiClient } from '../../../lib/api/apiClient';
import type {
  StockHistoryList,
  StockHistoryParams,
  StockMovementDetails,
  StockMovementList,
} from '../types';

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

export const PAGE_SIZE = 20;

/** Newest first; the server has no other order. */
export function getStockHistory(
  api: ApiClient,
  { search, ...params }: StockHistoryParams,
  signal: AbortSignal,
): Promise<StockHistoryList> {
  return api.get('/stock/history', {
    query: { ...params, limit: PAGE_SIZE, search: search || undefined },
    signal,
  });
}

export function getStockMovement(
  api: ApiClient,
  id: string,
  signal: AbortSignal,
): Promise<StockMovementDetails> {
  return api.get(`/stock/history/${encodeURIComponent(id)}`, { signal });
}
