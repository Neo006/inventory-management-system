import { z } from 'zod';
import {
  langSchema,
  listQueryShape,
  optionalName,
  optionalText,
  requiredText,
  uuidSchema,
} from '../../utils/schemas';

/** The largest value of a PostgreSQL INTEGER. */
const MAX_MINIMUM_STOCK = 2_147_483_647;

/**
 * A decimal string that fits NUMERIC(14,2) exactly. It is never converted to a number,
 * and more than two decimals are refused rather than rounded.
 */
const money = z
  .string()
  .regex(/^\d{1,12}(\.\d{1,2})?$/, 'Must be a non-negative amount with at most 2 decimals');

export const MAX_DESCRIPTION_LENGTH = 2000;

const name = requiredText(200);
const translatedName = optionalName(200).optional();
const description = optionalText(MAX_DESCRIPTION_LENGTH).optional();
const translations = {
  nameHy: translatedName,
  nameRu: translatedName,
  description,
  descriptionHy: description,
  descriptionRu: description,
};
const sku = requiredText(100);
const categoryId = uuidSchema('A valid category id is required');
const supplierId = uuidSchema('A valid supplier id is required');
const minimumStock = z.number().int().min(0).max(MAX_MINIMUM_STOCK);
/** DELETED is reached only through DELETE. */
const status = z.enum(['ACTIVE', 'INACTIVE']);

export const listProductsQuerySchema = z.strictObject({
  ...listQueryShape,
  categoryId: categoryId.optional(),
  supplierId: supplierId.optional(),
  status: status.optional(),
  sortBy: z.enum(['name', 'sku', 'costPrice', 'sellingPrice', 'createdAt']).default('createdAt'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
  lang: langSchema,
});

export const createProductSchema = z.strictObject({
  name,
  sku,
  ...translations,
  categoryId,
  supplierId: supplierId.nullable().optional(),
  costPrice: money,
  sellingPrice: money,
  minimumStock: minimumStock.optional(),
});

// Quantity is absent on purpose: only stock operations may change it.
export const updateProductSchema = z
  .strictObject({
    name: name.optional(),
    sku: sku.optional(),
    ...translations,
    categoryId: categoryId.optional(),
    supplierId: supplierId.nullable().optional(),
    costPrice: money.optional(),
    sellingPrice: money.optional(),
    minimumStock: minimumStock.optional(),
    status: status.optional(),
  })
  .refine((value) => Object.keys(value).length > 0, 'At least one field is required');

export type ListProductsQuery = z.infer<typeof listProductsQuerySchema>;
export type CreateProductInput = z.infer<typeof createProductSchema>;
export type UpdateProductInput = z.infer<typeof updateProductSchema>;
