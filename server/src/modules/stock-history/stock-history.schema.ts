import { z } from 'zod';
import { listQueryShape, uuidSchema } from '../../utils/schemas';
import { STOCK_IN_REASONS, STOCK_OUT_REASONS } from '../stock/stock.constants';

/** A calendar date, read as a UTC day. */
const date = z.iso.date('Must be a date in YYYY-MM-DD format');

export const listStockHistoryQuerySchema = z
  .strictObject({
    ...listQueryShape,
    productId: uuidSchema('A valid product id is required').optional(),
    userId: uuidSchema('A valid user id is required').optional(),
    type: z.enum(['IN', 'OUT']).optional(),
    reason: z.enum([...STOCK_IN_REASONS, ...STOCK_OUT_REASONS]).optional(),
    from: date.optional(),
    to: date.optional(),
  })
  // Both are YYYY-MM-DD, so their text order is their date order.
  .refine(({ from, to }) => from === undefined || to === undefined || from <= to, {
    path: ['to'],
    message: 'Must not be before from',
  });

export type ListStockHistoryQuery = z.infer<typeof listStockHistoryQuerySchema>;
