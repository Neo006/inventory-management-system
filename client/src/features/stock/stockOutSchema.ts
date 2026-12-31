import { z } from 'zod';

import {
  limitedText,
  MAX_NOTES_LENGTH,
  MAX_REFERENCE_LENGTH,
  requiredProduct,
  stockQuantity,
} from './stockFields';
import { STOCK_OUT_REASONS, type StockOutReason } from './types';

// The server's rules (api-specification.md 8.2). Messages are translation keys. The
// available stock is not checked here: what is on screen may be out of date.
export const stockOutSchema = z.object({
  product: requiredProduct('stock.out.errors.productRequired'),
  quantity: stockQuantity('stock.out.errors.quantity'),
  reason: z.string().transform((value, context): StockOutReason => {
    const reason = STOCK_OUT_REASONS.find((item) => item === value);
    if (!reason) {
      context.addIssue({ code: 'custom', message: 'stock.out.errors.reasonRequired' });
      return z.NEVER;
    }
    return reason;
  }),
  reference: limitedText(MAX_REFERENCE_LENGTH, 'stock.out.errors.referenceTooLong'),
  notes: limitedText(MAX_NOTES_LENGTH, 'stock.out.errors.notesTooLong'),
});

export type StockOutInput = z.input<typeof stockOutSchema>;
export type StockOutValues = z.output<typeof stockOutSchema>;
