import { z } from 'zod';

// The server's rules (api-specification.md 6.0). Messages are translation keys.
const MAX_NAME_LENGTH = 150;

const hasVisibleCharacter = (value: string): boolean =>
  /[^\s\p{C}\p{Default_Ignorable_Code_Point}]/u.test(value);

export const categorySchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'categories.errors.nameRequired')
    .max(MAX_NAME_LENGTH, 'categories.errors.nameTooLong')
    .refine(hasVisibleCharacter, 'categories.errors.nameRequired'),
  description: z.string().trim(),
});

export type CategoryValues = z.infer<typeof categorySchema>;
