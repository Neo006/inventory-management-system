import type { Page } from '../../types/pagination';
import type { CategoryReference, ProductStatus } from '../products/types';

/** One item of GET /stock/balances (api-specification.md 10.1). */
export interface StockBalance {
  productId: string;
  productName: string;
  productNameHy: string | null;
  productNameRu: string | null;
  sku: string;
  category: CategoryReference;
  quantity: number;
  minimumStock: number;
  productStatus: ProductStatus;
  updatedAt: string;
}

export type StockBalanceList = Page<StockBalance>;

export interface StockListParams {
  page: number;
  /** Empty for no search. */
  search: string;
  categoryId: string | undefined;
}

/** The reasons of a stock receipt (api-specification.md 8.1). */
export const STOCK_IN_REASONS = [
  'PURCHASE',
  'CUSTOMER_RETURN',
  'INITIAL_STOCK',
  'MANUAL_ADDITION',
  'OTHER',
] as const;
export type StockInReason = (typeof STOCK_IN_REASONS)[number];

/** The body of POST /stock/in. */
export interface StockInCreate {
  productId: string;
  quantity: number;
  reason: StockInReason;
  supplierId?: string;
  reference?: string;
  notes?: string;
}

/** What POST /stock/in returns, as far as it is shown. */
export interface StockInResult {
  movement: { id: string; previousStock: number; newStock: number };
  balance: { productId: string; quantity: number };
}
