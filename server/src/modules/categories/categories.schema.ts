import { EntityStatus } from '@prisma/client';
import { z } from 'zod';
import {
  listQueryShape,
  optionalName,
  optionalText,
  requiredText,
} from '../../utils/schemas';

const name = requiredText(150);
const translatedName = optionalName(150).optional();
const description = optionalText().optional();

const translations = {
  nameHy: translatedName,
  nameRu: translatedName,
  description,
  descriptionHy: description,
  descriptionRu: description,
};

export const listCategoriesQuerySchema = z.strictObject({
  ...listQueryShape,
  status: z.enum(EntityStatus).optional(),
});

export const createCategorySchema = z.strictObject({
  name,
  ...translations,
});

export const updateCategorySchema = z
  .strictObject({
    name: name.optional(),
    ...translations,
    status: z.enum(EntityStatus).optional(),
  })
  .refine((value) => Object.keys(value).length > 0, 'At least one field is required');

export type ListCategoriesQuery = z.infer<typeof listCategoriesQuerySchema>;
export type CreateCategoryInput = z.infer<typeof createCategorySchema>;
export type UpdateCategoryInput = z.infer<typeof updateCategorySchema>;
