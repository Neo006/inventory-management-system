import bcrypt from 'bcrypt';
import { z } from 'zod';
import { env } from '../../config/env';
import { loginSchema } from '../auth/auth.schema';
import {
  createUserRepository,
  findActiveAdminRepository,
  findUserByEmailRepository,
} from './users.repository';

const MIN_PASSWORD_LENGTH = 12;
const name = z.string().trim().min(1, 'Required').max(100);

const initialAdminSchema = z.object({
  SEED_ADMIN_EMAIL: loginSchema.shape.email,
  SEED_ADMIN_PASSWORD: loginSchema.shape.password.refine(
    (value) => value.length >= MIN_PASSWORD_LENGTH,
    `Password must be at least ${MIN_PASSWORD_LENGTH} characters`,
  ),
  SEED_ADMIN_FIRST_NAME: name.default('Admin'),
  SEED_ADMIN_LAST_NAME: name.default('User'),
});

export type SeedResult = 'created' | 'skipped';

/**
 * Creates the first Admin from SEED_ADMIN_* variables. Does nothing when an active
 * Admin exists, and never changes an existing account.
 */
export async function seedInitialAdminService(
  variables: Record<string, string | undefined>,
): Promise<SeedResult> {
  if (await findActiveAdminRepository()) return 'skipped';

  const input = initialAdminSchema.parse(variables);
  if (await findUserByEmailRepository(input.SEED_ADMIN_EMAIL)) {
    throw new Error('A user with SEED_ADMIN_EMAIL already exists and was left unchanged');
  }

  await createUserRepository({
    firstName: input.SEED_ADMIN_FIRST_NAME,
    lastName: input.SEED_ADMIN_LAST_NAME,
    email: input.SEED_ADMIN_EMAIL,
    passwordHash: await bcrypt.hash(input.SEED_ADMIN_PASSWORD, env.BCRYPT_SALT_ROUNDS),
    role: 'ADMIN',
  });
  return 'created';
}
