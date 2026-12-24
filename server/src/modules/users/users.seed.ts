import bcrypt from 'bcrypt';
import { z } from 'zod';
import { env } from '../../config/env';
import {
  createUserRepository,
  findActiveAdminRepository,
  findUserByEmailRepository,
} from './users.repository';
import { emailSchema, nameSchema, newPasswordSchema } from './users.schema';

const initialAdminSchema = z.object({
  SEED_ADMIN_EMAIL: emailSchema,
  SEED_ADMIN_PASSWORD: newPasswordSchema,
  SEED_ADMIN_FIRST_NAME: nameSchema.default('Admin'),
  SEED_ADMIN_LAST_NAME: nameSchema.default('User'),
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
