import { z } from 'zod';

// The server's rules (api-specification.md 7.0). Messages are translation keys.
const MAX_NAME_LENGTH = 200;
export const MAX_LENGTHS = { contactPerson: 150, email: 255, phone: 50 } as const;

const hasVisibleCharacter = (value: string): boolean =>
  /[^\s\p{C}\p{Default_Ignorable_Code_Point}]/u.test(value);

/** Counted in characters, as the server does for the optional fields. */
const limited = (max: number, message: string) =>
  z
    .string()
    .trim()
    .refine((value) => [...value].length <= max, message);

export const supplierSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'suppliers.errors.nameRequired')
    .max(MAX_NAME_LENGTH, 'suppliers.errors.nameTooLong')
    .refine(hasVisibleCharacter, 'suppliers.errors.nameRequired'),
  contactPerson: limited(
    MAX_LENGTHS.contactPerson,
    'suppliers.errors.contactPersonTooLong',
  ),
  email: limited(MAX_LENGTHS.email, 'suppliers.errors.emailTooLong').refine(
    (value) => value === '' || z.email().safeParse(value).success,
    'suppliers.errors.email',
  ),
  phone: limited(MAX_LENGTHS.phone, 'suppliers.errors.phoneTooLong'),
  address: z.string().trim(),
  description: z.string().trim(),
});

export type SupplierValues = z.infer<typeof supplierSchema>;
