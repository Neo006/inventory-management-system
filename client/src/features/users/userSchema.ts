import { z } from 'zod';

// The server's rules (api-specification.md 12.0). Messages are translation keys.
const MAX_NAME_LENGTH = 100;
const MAX_EMAIL_LENGTH = 255;
const MIN_PASSWORD_LENGTH = 12;
const MAX_PASSWORD_BYTES = 72;

export const ROLES = ['ADMIN', 'MANAGER', 'EMPLOYEE'] as const;

const hasVisibleCharacter = (value: string): boolean =>
  /[^\s\p{C}\p{Default_Ignorable_Code_Point}]/u.test(value);

const personName = (required: string) =>
  z
    .string()
    .trim()
    .min(1, required)
    .max(MAX_NAME_LENGTH, 'users.errors.nameTooLong')
    .refine(hasVisibleCharacter, required);

const details = {
  firstName: personName('users.errors.firstNameRequired'),
  lastName: personName('users.errors.lastNameRequired'),
  email: z
    .string()
    .trim()
    .max(MAX_EMAIL_LENGTH, 'users.errors.emailTooLong')
    .refine((value) => z.email().safeParse(value).success, 'users.errors.email'),
};

// Never trimmed: spaces are part of a password.
const newPassword = {
  password: z
    .string()
    // Characters for the minimum and bytes for the maximum, as the server counts.
    .refine(
      (value) => [...value].length >= MIN_PASSWORD_LENGTH,
      'users.errors.passwordTooShort',
    )
    .refine(
      (value) => new TextEncoder().encode(value).length <= MAX_PASSWORD_BYTES,
      'users.errors.passwordTooLong',
    )
    .refine(
      (value) => value === '' || hasVisibleCharacter(value),
      'users.errors.passwordInvisible',
    ),
  confirmPassword: z.string(),
};

const passwordsMatch = (values: { password: string; confirmPassword: string }): boolean =>
  values.password === values.confirmPassword;
const MISMATCH = { path: ['confirmPassword'], message: 'users.errors.passwordMismatch' };

export const editUserSchema = z.object(details);

export const createUserSchema = z
  .object({ ...details, role: z.enum(ROLES), ...newPassword })
  .refine(passwordsMatch, MISMATCH);

export const passwordSchema = z.object(newPassword).refine(passwordsMatch, MISMATCH);

export type EditUserValues = z.infer<typeof editUserSchema>;
export type CreateUserValues = z.infer<typeof createUserSchema>;
export type PasswordValues = z.infer<typeof passwordSchema>;
