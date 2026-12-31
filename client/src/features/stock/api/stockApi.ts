import type { ApiClient } from '../../../lib/api/apiClient';
import type { Language } from '../../../lib/i18n';
import type {
  StockBalanceList,
  StockInCreate,
  StockInResult,
  StockListParams,
  StockOutCreate,
  StockOutResult,
} from '../types';

export const PAGE_SIZE = 20;

/** `lang` decides the order: that of the names shown in it. */
export function getStockBalances(
  api: ApiClient,
  { page, search, categoryId }: StockListParams,
  lang: Language,
  signal: AbortSignal,
): Promise<StockBalanceList> {
  return api.get('/stock/balances', {
    query: { page, limit: PAGE_SIZE, search: search || undefined, categoryId, lang },
    signal,
  });
}

/**
 * Sent once. The server has no protection against duplicates, so the client's replay
 * after a `401` is turned off.
 */
export function postStockIn(
  api: ApiClient,
  input: StockInCreate,
): Promise<StockInResult> {
  return api.post('/stock/in', input, { onUnauthorized: null });
}

/** Sent once, for the same reason as a receipt. */
export function postStockOut(
  api: ApiClient,
  input: StockOutCreate,
): Promise<StockOutResult> {
  return api.post('/stock/out', input, { onUnauthorized: null });
}
