import { z } from 'zod';

// The server's rules (api-specification.md 6.0). Messages are translation keys.
const MAX_NAME_LENGTH = 150;

const hasVisibleCharacter = (value: string): boolean =>
  /[^\s\p{C}\p{Default_Ignorable_Code_Point}]/u.test(value);

/** A translation of the name, which may be left empty. */
const translatedName = z
  .string()
  .trim()
  .max(MAX_NAME_LENGTH, 'categories.errors.nameTooLong')
  .refine((value) => value === '' || hasVisibleCharacter(value), 'errors.invalidValue');

export const categorySchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'categories.errors.nameRequired')
    .max(MAX_NAME_LENGTH, 'categories.errors.nameTooLong')
    .refine(hasVisibleCharacter, 'categories.errors.nameRequired'),
  nameHy: translatedName,
  nameRu: translatedName,
  description: z.string().trim(),
  descriptionHy: z.string().trim(),
  descriptionRu: z.string().trim(),
});

export type CategoryValues = z.infer<typeof categorySchema>;
