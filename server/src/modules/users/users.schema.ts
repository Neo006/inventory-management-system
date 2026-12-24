import { UserRole, UserStatus } from '@prisma/client';
import { z } from 'zod';
import { hasVisibleCharacter, listQueryShape, requiredText } from '../../utils/schemas';
import { loginSchema } from '../auth/auth.schema';

export const MIN_PASSWORD_LENGTH = 12;

export const nameSchema = requiredText(100);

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

export const listUsersQuerySchema = z.strictObject({
  ...listQueryShape,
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
