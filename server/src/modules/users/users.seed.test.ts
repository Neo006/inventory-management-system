import bcrypt from 'bcrypt';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { seedInitialAdminService } from './users.seed';

const repository = vi.hoisted(() => ({
  findActiveAdminRepository: vi.fn(),
  findUserByEmailRepository: vi.fn(),
  createUserRepository: vi.fn(),
}));

vi.mock('./users.repository', () => repository);

const PASSWORD = 'Initial-Passw0rd';
const variables = { SEED_ADMIN_EMAIL: ' Admin@Test.Local ', SEED_ADMIN_PASSWORD: PASSWORD };

beforeEach(() => {
  for (const mock of Object.values(repository)) mock.mockReset().mockResolvedValue(null);
});

describe('seedInitialAdminService', () => {
  it('creates an Admin with a lower-case email and a hashed password', async () => {
    await expect(seedInitialAdminService(variables)).resolves.toBe('created');

    const data = repository.createUserRepository.mock.calls[0]![0];
    expect(data).toMatchObject({
      email: 'admin@test.local',
      role: 'ADMIN',
      firstName: 'Admin',
      lastName: 'User',
    });
    expect(JSON.stringify(data)).not.toContain(PASSWORD);
    await expect(bcrypt.compare(PASSWORD, data.passwordHash)).resolves.toBe(true);
  });

  it('does nothing, and needs no variables, when an active Admin exists', async () => {
    repository.findActiveAdminRepository.mockResolvedValue({ id: 'x' });

    await expect(seedInitialAdminService({})).resolves.toBe('skipped');
    expect(repository.createUserRepository).not.toHaveBeenCalled();
  });

  it('leaves an existing account with that email unchanged', async () => {
    repository.findUserByEmailRepository.mockResolvedValue({ id: 'x', role: 'EMPLOYEE' });

    await expect(seedInitialAdminService(variables)).rejects.toThrow('left unchanged');
    expect(repository.createUserRepository).not.toHaveBeenCalled();
  });

  it.each([
    ['no variables', {}],
    ['an invalid email', { ...variables, SEED_ADMIN_EMAIL: 'admin' }],
    ['a short password', { ...variables, SEED_ADMIN_PASSWORD: 'short-pass' }],
    ['a password over 72 bytes', { ...variables, SEED_ADMIN_PASSWORD: 'é'.repeat(37) }],
    ['a blank name', { ...variables, SEED_ADMIN_FIRST_NAME: '  ' }],
  ])('rejects %s', async (_label, input) => {
    await expect(seedInitialAdminService(input)).rejects.toThrow();
    expect(repository.createUserRepository).not.toHaveBeenCalled();
  });
});
