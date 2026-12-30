import type { ProductStatus, StockMovementType } from '@prisma/client';
import type { Page } from '../../utils/pagination';

/** A movement as a stock operation returns it. */
export interface StockMovementSummary {
  id: string;
  productId: string;
  type: StockMovementType;
  quantity: number;
  previousStock: number;
  newStock: number;
  reason: string;
  createdAt: Date;
}

export interface StockOperationResult {
  movement: StockMovementSummary;
  balance: { productId: string; quantity: number };
}

export interface StockCorrectionResult {
  movement: StockMovementSummary & { correctsMovementId: string };
}

export interface StockBalance {
  productId: string;
  productName: string;
  productNameHy: string | null;
  productNameRu: string | null;
  sku: string;
  category: { id: string; name: string; nameHy: string | null; nameRu: string | null };
  quantity: number;
  minimumStock: number;
  /** Deleted products are not listed. */
  productStatus: Exclude<ProductStatus, 'DELETED'>;
  updatedAt: Date;
}

export type StockBalanceList = Page<StockBalance>;
