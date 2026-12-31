import { z } from 'zod';

import type { SupplierReference } from '../products/types';
import {
  limitedText,
  MAX_NOTES_LENGTH,
  MAX_REFERENCE_LENGTH,
  requiredProduct,
  stockQuantity,
} from './stockFields';
import { STOCK_IN_REASONS, type StockInReason } from './types';

// The server's rules (api-specification.md 8.1). Messages are translation keys.
export const stockInSchema = z.object({
  product: requiredProduct('stock.in.errors.productRequired'),
  quantity: stockQuantity('stock.in.errors.quantity'),
  reason: z.string().transform((value, context): StockInReason => {
    const reason = STOCK_IN_REASONS.find((item) => item === value);
    if (!reason) {
      context.addIssue({ code: 'custom', message: 'stock.in.errors.reasonRequired' });
      return z.NEVER;
    }
    return reason;
  }),
  supplier: z.custom<SupplierReference | null>(),
  reference: limitedText(MAX_REFERENCE_LENGTH, 'stock.in.errors.referenceTooLong'),
  notes: limitedText(MAX_NOTES_LENGTH, 'stock.in.errors.notesTooLong'),
});

export type StockInInput = z.input<typeof stockInSchema>;
export type StockInValues = z.output<typeof stockInSchema>;
