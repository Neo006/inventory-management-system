import { z } from 'zod';

import type { Product } from '../products/types';

// The rules that stock in and stock out share (api-specification.md 8.0). Messages are
// translation keys.
export const MAX_QUANTITY = 2_147_483_647;
export const MAX_REFERENCE_LENGTH = 150;
export const MAX_NOTES_LENGTH = 2000;

// Counted in code points, as the server does: `length` would count an emoji twice.
export const limitedText = (max: number, tooLong: string) =>
  z
    .string()
    .trim()
    .refine((value) => [...value].length <= max, tooLong);

export const requiredProduct = (message: string) =>
  z.custom<Product | null>().transform((value, context) => {
    if (value === null) {
      context.addIssue({ code: 'custom', message });
      return z.NEVER;
    }
    return value;
  });

/** Typed as text, sent as a number. */
export const stockQuantity = (message: string) =>
  z
    .string()
    .trim()
    .refine(
      (value) =>
        /^\d+$/.test(value) && Number(value) >= 1 && Number(value) <= MAX_QUANTITY,
      message,
    )
    .transform(Number);
