import { z } from 'zod';

import type { Product, SupplierReference } from '../products/types';
import { STOCK_IN_REASONS, type StockInReason } from './types';

// The server's rules (api-specification.md 8.0 and 8.1). Messages are translation keys.
export const MAX_QUANTITY = 2_147_483_647;
const MAX_REFERENCE_LENGTH = 150;
const MAX_NOTES_LENGTH = 2000;

// Counted in code points, as the server does: `length` would count an emoji twice.
const text = (max: number, tooLong: string) =>
  z
    .string()
    .trim()
    .refine((value) => [...value].length <= max, tooLong);

export const stockInSchema = z.object({
  product: z.custom<Product | null>().transform((value, context) => {
    if (value === null) {
      context.addIssue({ code: 'custom', message: 'stock.in.errors.productRequired' });
      return z.NEVER;
    }
    return value;
  }),
  quantity: z
    .string()
    .trim()
    .refine(
      (value) =>
        /^\d+$/.test(value) && Number(value) >= 1 && Number(value) <= MAX_QUANTITY,
      'stock.in.errors.quantity',
    )
    .transform(Number),
  reason: z.string().transform((value, context): StockInReason => {
    const reason = STOCK_IN_REASONS.find((item) => item === value);
    if (!reason) {
      context.addIssue({ code: 'custom', message: 'stock.in.errors.reasonRequired' });
      return z.NEVER;
    }
    return reason;
  }),
  supplier: z.custom<SupplierReference | null>(),
  reference: text(MAX_REFERENCE_LENGTH, 'stock.in.errors.referenceTooLong'),
  notes: text(MAX_NOTES_LENGTH, 'stock.in.errors.notesTooLong'),
});

export type StockInInput = z.input<typeof stockInSchema>;
export type StockInValues = z.output<typeof stockInSchema>;
