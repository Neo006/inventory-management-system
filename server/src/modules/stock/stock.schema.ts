import { z } from 'zod';
import { langSchema, listQueryShape, optionalText, uuidSchema } from '../../utils/schemas';
import {
  MAX_NOTES_LENGTH,
  MAX_STOCK_QUANTITY,
  STOCK_IN_REASONS,
  STOCK_OUT_REASONS,
} from './stock.constants';

const productId = uuidSchema('A valid product id is required');
const quantity = z.number().int().min(1).max(MAX_STOCK_QUANTITY);
const reference = optionalText(150).optional();
const notes = optionalText(MAX_NOTES_LENGTH).optional();

export const stockInSchema = z.strictObject({
  productId,
  quantity,
  reason: z.enum(STOCK_IN_REASONS),
  supplierId: uuidSchema('A valid supplier id is required').nullable().optional(),
  reference,
  notes,
});

// No supplier: it applies to incoming stock only.
export const stockOutSchema = z.strictObject({
  productId,
  quantity,
  reason: z.enum(STOCK_OUT_REASONS),
  reference,
  notes,
});

// Only why: the product, direction and quantity come from the movement being corrected. Which
// reasons fit depends on that direction, so the service checks it.
export const stockCorrectionSchema = z.strictObject({
  reason: z.enum([...STOCK_IN_REASONS, ...STOCK_OUT_REASONS]),
  notes,
});

export const listBalancesQuerySchema = z.strictObject({
  ...listQueryShape,
  productId: productId.optional(),
  categoryId: uuidSchema('A valid category id is required').optional(),
  lang: langSchema,
});

export type ListBalancesQuery = z.infer<typeof listBalancesQuerySchema>;
export type StockInInput = z.infer<typeof stockInSchema>;
export type StockOutInput = z.infer<typeof stockOutSchema>;
export type StockCorrectionInput = z.infer<typeof stockCorrectionSchema>;
