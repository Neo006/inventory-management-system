import type { ApiClient } from '../../../lib/api/apiClient';
import type {
  CorrectionCreate,
  CorrectionResult,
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

/**
 * Sent once, like the stock operations, without the client's replay after a `401`. A
 * second request could not correct the movement twice.
 */
export function postCorrection(
  api: ApiClient,
  movementId: string,
  input: CorrectionCreate,
): Promise<CorrectionResult> {
  return api.post(`/stock/history/${encodeURIComponent(movementId)}/correction`, input, {
    onUnauthorized: null,
  });
}
