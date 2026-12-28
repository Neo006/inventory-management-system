import { z } from 'zod';

export const MAX_PAGE_SIZE = 100;
const MAX_PAGE = 1_000_000;

// Neither a null byte nor an unpaired surrogate can be stored, so neither may reach a query.
export const isStorableText = (value: string): boolean => !/[\u0000\p{Surrogate}]/u.test(value);

// Whitespace, control, format and other default-ignorable characters show nothing. They
// are allowed among visible characters, as some scripts and emoji need them.
export const hasVisibleCharacter = (value: string): boolean =>
  /[^\s\p{C}\p{Default_Ignorable_Code_Point}]/u.test(value);

/** A required, trimmed, single value such as a name. */
export const requiredText = (max: number) =>
  z
    .string()
    .trim()
    .min(1, 'Required')
    .max(max)
    .refine(isStorableText, 'Contains an invalid character')
    .refine(hasVisibleCharacter, 'Must contain a visible character');

/** An optional name, such as a translation; null and blank both mean none. */
export const optionalName = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .refine(isStorableText, 'Contains an invalid character')
    .refine(
      (value) => value === '' || hasVisibleCharacter(value),
      'Must contain a visible character',
    )
    .transform((value) => (value === '' ? null : value))
    .nullable();

/**
 * Optional free text; null and blank both mean none. The limit, if any, applies to the
 * trimmed value and counts characters: length would count an emoji twice.
 */
export const optionalText = (maxCharacters = Infinity) =>
  z
    .string()
    .trim()
    .refine(isStorableText, 'Contains an invalid character')
    .refine(
      (value) => [...value].length <= maxCharacters,
      `Must be at most ${maxCharacters} characters`,
    )
    .transform((value) => (value === '' ? null : value))
    .nullable();

const positiveInteger = (max: number) =>
  z
    .string()
    .regex(/^\d+$/, 'Must be a positive integer')
    .transform(Number)
    .pipe(z.number().min(1).max(max));

/** The language whose displayed names decide the order of a list. */
export const langSchema = z.enum(['en', 'hy', 'ru']).default('en');
export type Lang = z.infer<typeof langSchema>;

/** Query fields shared by every list endpoint. */
export const listQueryShape = {
  page: positiveInteger(MAX_PAGE).default(1),
  limit: positiveInteger(MAX_PAGE_SIZE).default(20),
  search: z.string().trim().max(255).refine(isStorableText, 'Contains an invalid character').optional(),
};

/** Lower case, as the database returns it. */
export const uuidSchema = (message: string) => z.uuid(message).toLowerCase();

export const idParamsSchema = z.strictObject({ id: uuidSchema('A valid id is required') });

export type IdParams = z.infer<typeof idParamsSchema>;
