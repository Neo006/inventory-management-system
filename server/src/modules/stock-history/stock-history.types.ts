import type { StockMovementType } from '@prisma/client';
import type { Page } from '../../utils/pagination';
import type { TranslatedNames } from '../products/products.types';

/** A movement as history returns it. */
export interface StockMovementRecord {
  id: string;
  product: TranslatedNames & { id: string; sku: string };
  user: { id: string; firstName: string; lastName: string };
  type: StockMovementType;
  quantity: number;
  previousStock: number;
  newStock: number;
  reason: string;
  supplier: { id: string; name: string } | null;
  reference: string | null;
  notes: string | null;
  correctsMovementId: string | null;
  createdAt: Date;
}

export interface StockMovementDetails extends StockMovementRecord {
  /** The movement that corrects this one, if any. */
  correctedByMovementId: string | null;
}

export type StockMovementList = Page<StockMovementRecord>;
