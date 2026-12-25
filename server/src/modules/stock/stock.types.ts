import type { StockMovementType } from '@prisma/client';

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
