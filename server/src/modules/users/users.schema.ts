import { UserRole, UserStatus } from '@prisma/client';
import { z } from 'zod';
import { loginSchema } from '../auth/auth.schema';

export const MIN_PASSWORD_LENGTH = 12;
export const MAX_PAGE_SIZE = 100;
const MAX_PAGE = 1_000_000;

// Neither a null byte nor an unpaired surrogate can be stored, so neither may reach a query.
const isStorableText = (value: string): boolean => !/[\u0000\p{Surrogate}]/u.test(value);

// Whitespace, control, format and other default-ignorable characters show nothing. They
// are allowed among visible characters, as some scripts and emoji need them.
const hasVisibleCharacter = (value: string): boolean =>
  /[^\s\p{C}\p{Default_Ignorable_Code_Point}]/u.test(value);

export const nameSchema = z
  .string()
  .trim()
  .min(1, 'Required')
  .max(100)
  .refine(isStorableText, 'Contains an invalid character')
  .refine(hasVisibleCharacter, 'Must contain a visible character');

/** Normalised exactly as at login, which looks the address up in this form. */
export const emailSchema = loginSchema.shape.email;

/** The rule for a new password; login accepts whatever was set. */
export const newPasswordSchema = loginSchema.shape.password
  .refine(
    // Counted in characters: length would count an emoji twice.
    (value) => [...value].length >= MIN_PASSWORD_LENGTH,
    `Password must be at least ${MIN_PASSWORD_LENGTH} characters`,
  )
  .refine(hasVisibleCharacter, 'Password cannot consist only of spaces or invisible characters');

const positiveInteger = (max: number) =>
  z
    .string()
    .regex(/^\d+$/, 'Must be a positive integer')
    .transform(Number)
    .pipe(z.number().min(1).max(max));

export const listUsersQuerySchema = z.strictObject({
  page: positiveInteger(MAX_PAGE).default(1),
  limit: positiveInteger(MAX_PAGE_SIZE).default(20),
  search: z.string().trim().max(255).refine(isStorableText, 'Contains an invalid character').optional(),
  role: z.enum(UserRole).optional(),
  status: z.enum(UserStatus).optional(),
});

export const userParamsSchema = z.strictObject({
  // Lower case, as the database returns it: PostgreSQL ignores the case of a UUID, but
  // the rules that compare this id with the signed-in user's would not.
  id: z.uuid('A valid user id is required').toLowerCase(),
});

export const createUserSchema = z.strictObject({
  firstName: nameSchema,
  lastName: nameSchema,
  email: emailSchema,
  password: newPasswordSchema,
  role: z.enum(UserRole),
});

// Role, status and password are rejected here: each has its own rules.
export const updateUserSchema = z
  .strictObject({
    firstName: nameSchema.optional(),
    lastName: nameSchema.optional(),
    email: emailSchema.optional(),
  })
  .refine((value) => Object.keys(value).length > 0, 'At least one field is required');

export const updateUserRoleSchema = z.strictObject({ role: z.enum(UserRole) });

export const updateUserStatusSchema = z.strictObject({ status: z.enum(UserStatus) });

export const resetUserPasswordSchema = z.strictObject({ password: newPasswordSchema });

export type ListUsersQuery = z.infer<typeof listUsersQuerySchema>;
export type UserParams = z.infer<typeof userParamsSchema>;
export type CreateUserInput = z.infer<typeof createUserSchema>;
export type UpdateUserInput = z.infer<typeof updateUserSchema>;
export type UpdateUserRoleInput = z.infer<typeof updateUserRoleSchema>;
export type UpdateUserStatusInput = z.infer<typeof updateUserStatusSchema>;
export type ResetUserPasswordInput = z.infer<typeof resetUserPasswordSchema>;
