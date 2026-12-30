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
