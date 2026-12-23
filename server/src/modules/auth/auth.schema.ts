import { z } from 'zod';

/** bcrypt ignores everything after 72 bytes, so longer input must not be accepted. */
export const MAX_PASSWORD_BYTES = 72;

export const loginSchema = z.strictObject({
  // Emails are stored in lower case.
  email: z.string().trim().toLowerCase().max(255).pipe(z.email('A valid email is required')),
  password: z
    .string()
    .min(1, 'Password is required')
    .refine(
      (value) => Buffer.byteLength(value, 'utf8') <= MAX_PASSWORD_BYTES,
      `Password must be at most ${MAX_PASSWORD_BYTES} bytes`,
    ),
});

/** 32 random bytes in base64url. */
export const refreshTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);

export type LoginInput = z.infer<typeof loginSchema>;
