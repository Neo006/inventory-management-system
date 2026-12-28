import type { Product } from './types';

export type StockStatus = 'IN_STOCK' | 'LOW_STOCK' | 'OUT_OF_STOCK';

/** requirements.md 4.3: out of stock takes priority over low stock. */
export function stockStatus({
  quantity,
  minimumStock,
}: Pick<Product, 'quantity' | 'minimumStock'>): StockStatus {
  if (quantity === 0) {
    return 'OUT_OF_STOCK';
  }
  return quantity <= minimumStock ? 'LOW_STOCK' : 'IN_STOCK';
}
