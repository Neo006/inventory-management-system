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

/** What the recent movements of a product show of a history item. */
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

/** A whole history item (api-specification.md 9.1). */
export interface StockHistoryItem extends StockMovement {
  product: {
    id: string;
    name: string;
    nameHy: string | null;
    nameRu: string | null;
    sku: string;
  };
  supplier: { id: string; name: string } | null;
  reference: string | null;
  notes: string | null;
}

export type StockHistoryList = Page<StockHistoryItem>;

/** One movement (api-specification.md 9.2). */
export interface StockMovementDetails extends StockHistoryItem {
  correctedByMovementId: string | null;
}

/** The body of POST /stock/history/:id/correction. */
export interface CorrectionCreate {
  reason: MovementReason;
  notes?: string;
}

/** What it returns, as far as it is shown. */
export interface CorrectionResult {
  movement: { id: string; previousStock: number; newStock: number };
}

export interface StockHistoryParams {
  page: number;
  /** Empty for no search. */
  search: string;
  type: MovementType | undefined;
  reason: MovementReason | undefined;
  /** `YYYY-MM-DD`, a UTC day. */
  from: string | undefined;
  to: string | undefined;
  userId: string | undefined;
  productId: string | undefined;
}
