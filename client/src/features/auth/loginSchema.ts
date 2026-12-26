import { z } from 'zod';

// The server's limit (api-specification.md 3.1).
const MAX_PASSWORD_BYTES = 72;

// Messages are translation keys.
export const loginSchema = z.object({
  email: z.string().trim().pipe(z.email('login.errors.email')),
  password: z
    .string()
    .min(1, 'login.errors.passwordRequired')
    .refine(
      (value) => new TextEncoder().encode(value).length <= MAX_PASSWORD_BYTES,
      'login.errors.passwordTooLong',
    ),
});

export type LoginValues = z.infer<typeof loginSchema>;

export const LOGIN_FIELD_ERRORS = [
  'login.errors.email',
  'login.errors.passwordRequired',
  'login.errors.passwordTooLong',
] as const;
