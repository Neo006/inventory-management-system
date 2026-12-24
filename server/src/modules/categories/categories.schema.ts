import { EntityStatus } from '@prisma/client';
import { z } from 'zod';
import { listQueryShape, optionalText, requiredText } from '../../utils/schemas';

const name = requiredText(150);

export const listCategoriesQuerySchema = z.strictObject({
  ...listQueryShape,
  status: z.enum(EntityStatus).optional(),
});

export const createCategorySchema = z.strictObject({
  name,
  description: optionalText().optional(),
});

export const updateCategorySchema = z
  .strictObject({
    name: name.optional(),
    description: optionalText().optional(),
    status: z.enum(EntityStatus).optional(),
  })
  .refine((value) => Object.keys(value).length > 0, 'At least one field is required');

export type ListCategoriesQuery = z.infer<typeof listCategoriesQuerySchema>;
export type CreateCategoryInput = z.infer<typeof createCategorySchema>;
export type UpdateCategoryInput = z.infer<typeof updateCategorySchema>;
