import { z } from 'zod';

import type { CategoryReference, SupplierReference } from './types';

// The server's rules (api-specification.md 5.0). Messages are translation keys.
const MAX_NAME_LENGTH = 200;
const MAX_SKU_LENGTH = 100;
const MAX_DESCRIPTION_LENGTH = 2000;
const MAX_MINIMUM_STOCK = 2_147_483_647;
/** Fits NUMERIC(14,2) exactly. It is sent as text and never read as a number. */
const MONEY = /^\d{1,12}(\.\d{1,2})?$/;

const hasVisibleCharacter = (value: string): boolean =>
  /[^\s\p{C}\p{Default_Ignorable_Code_Point}]/u.test(value);

const requiredText = (max: number, required: string, tooLong: string) =>
  z
    .string()
    .trim()
    .min(1, required)
    .max(max, tooLong)
    .refine(hasVisibleCharacter, required);

const translatedName = z
  .string()
  .trim()
  .max(MAX_NAME_LENGTH, 'products.errors.nameTooLong')
  .refine((value) => value === '' || hasVisibleCharacter(value), 'errors.invalidValue');

// Counted in code points, as the server does: `length` would count an emoji twice.
const description = z
  .string()
  .trim()
  .refine(
    (value) => [...value].length <= MAX_DESCRIPTION_LENGTH,
    'products.errors.descriptionTooLong',
  );

// A decimal comma is accepted, as amounts are shown with one in some languages.
const money = z
  .string()
  .trim()
  .transform((value) => value.replace(',', '.'))
  .pipe(z.string().regex(MONEY, 'products.errors.price'));

export const productSchema = z.object({
  name: requiredText(
    MAX_NAME_LENGTH,
    'products.errors.nameRequired',
    'products.errors.nameTooLong',
  ),
  nameHy: translatedName,
  nameRu: translatedName,
  sku: requiredText(
    MAX_SKU_LENGTH,
    'products.errors.skuRequired',
    'products.errors.skuTooLong',
  ),
  description,
  descriptionHy: description,
  descriptionRu: description,
  category: z.custom<CategoryReference | null>().transform((value, context) => {
    if (value === null) {
      context.addIssue({ code: 'custom', message: 'products.errors.categoryRequired' });
      return z.NEVER;
    }
    return value;
  }),
  supplier: z.custom<SupplierReference | null>(),
  costPrice: money,
  sellingPrice: money,
  /** Left empty, it is zero. */
  minimumStock: z
    .string()
    .trim()
    .refine(
      (value) => /^\d*$/.test(value) && Number(value) <= MAX_MINIMUM_STOCK,
      'products.errors.minimumStock',
    )
    .transform(Number),
});

export type ProductInput = z.input<typeof productSchema>;
export type ProductValues = z.output<typeof productSchema>;
