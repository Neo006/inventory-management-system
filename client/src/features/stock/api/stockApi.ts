import type { ApiClient } from '../../../lib/api/apiClient';
import type { Language } from '../../../lib/i18n';
import type { StockBalanceList, StockListParams } from '../types';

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
