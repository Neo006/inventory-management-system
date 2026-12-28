import type { Page } from '../../types/pagination';

export type MovementType = 'IN' | 'OUT';

/** The Stock In and Stock Out reasons (api-specification.md 8). */
export type MovementReason =
  | 'PURCHASE'
  | 'CUSTOMER_RETURN'
  | 'INITIAL_STOCK'
  | 'MANUAL_ADDITION'
  | 'DAMAGED'
  | 'EXPIRED'
  | 'LOST'
  | 'INTERNAL_USE'
  | 'OTHER';

/** The part of a history item (api-specification.md 9.1) that is shown so far. */
export interface StockMovement {
  id: string;
  user: { id: string; firstName: string; lastName: string };
  type: MovementType;
  quantity: number;
  previousStock: number;
  newStock: number;
  reason: MovementReason;
  correctsMovementId: string | null;
  createdAt: string;
}

export type StockMovementList = Page<StockMovement>;
