import { z } from 'zod';
import { optionalText, uuidSchema } from '../../utils/schemas';
import { MAX_NOTES_LENGTH, MAX_STOCK_QUANTITY } from './stock.constants';

const productId = uuidSchema('A valid product id is required');
const quantity = z.number().int().min(1).max(MAX_STOCK_QUANTITY);
const reference = optionalText(150).optional();
const notes = optionalText(MAX_NOTES_LENGTH).optional();

export const stockInSchema = z.strictObject({
  productId,
  quantity,
  reason: z.enum(['PURCHASE', 'CUSTOMER_RETURN', 'INITIAL_STOCK', 'MANUAL_ADDITION', 'OTHER']),
  supplierId: uuidSchema('A valid supplier id is required').nullable().optional(),
  reference,
  notes,
});

// No supplier: it applies to incoming stock only.
export const stockOutSchema = z.strictObject({
  productId,
  quantity,
  reason: z.enum(['DAMAGED', 'EXPIRED', 'LOST', 'INTERNAL_USE', 'OTHER']),
  reference,
  notes,
});

export type StockInInput = z.infer<typeof stockInSchema>;
export type StockOutInput = z.infer<typeof stockOutSchema>;
