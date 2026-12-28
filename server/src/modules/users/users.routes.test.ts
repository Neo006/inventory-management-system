import { Prisma, User, UserRole } from '@prisma/client';
import bcrypt from 'bcrypt';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../app';
import { env } from '../../config/env';
import { signAccessToken } from '../auth/auth.tokens';
import type { LockedUsers, UserFilter } from './users.repository';
import type { UserDetails } from './users.types';

// An in-memory stand-in for the repositories; users.integration.test.ts covers the real ones.
const db = vi.hoisted(() => ({
  users: [] as User[],
  revoked: [] as string[],
  queries: [] as { filter: UserFilter; skip: number; take: number }[],
  /** Runs when the lock is taken, to imitate a change committed just before it. */
  onLock: undefined as (() => void) | undefined,
}));

vi.mock('../auth/auth.repository', () => ({
  findUserByIdRepository: async (id: string) => db.users.find((u) => u.id === id) ?? null,
}));

vi.mock('./users.repository', () => {
  const details = ({ passwordHash: _hash, updatedAt: _updatedAt, ...user }: User): UserDetails =>
    user;
  const find = (id: string) => db.users.find((u) => u.id === id);
  const assertFreeEmail = (email: unknown, ownId?: string) => {
    if (db.users.some((u) => u.email === email && u.id !== ownId)) {
      throw new Prisma.PrismaClientKnownRequestError('Unique constraint', {
        code: 'P2002',
        clientVersion: 'test',
      });
    }
  };
  const update = async (id: string, data: Partial<User>) => {
    assertFreeEmail(data.email, id);
    return details(Object.assign(find(id)!, data));
  };
  const create = async (data: User) => {
    assertFreeEmail(data.email);
    const user = makeUser(db.users.length + 1, data.role, data);
    db.users.push(user);
    return details(user);
  };
  return {
    findUsersRepository: async (filter: UserFilter, skip: number, take: number) => {
      db.queries.push({ filter, skip, take });
      return { items: db.users.slice(skip, skip + take).map(details), totalItems: db.users.length };
    },
    findUserDetailsRepository: async (id: string) => {
      const user = find(id);
      return user ? details(user) : null;
    },
    withLockedUsersRepository: async (
      targetId: string | null,
      work: (users: LockedUsers) => Promise<unknown>,
    ) => {
      db.onLock?.();
      const target = targetId === null ? undefined : find(targetId);
      return work({
        target: target ? details(target) : null,
        activeAdminIds: db.users
          .filter((u) => u.role === 'ADMIN' && u.status === 'ACTIVE')
          .map((u) => u.id),
        create: (data) => create(data as User),
        update: (data) => update(targetId!, data as Partial<User>),
        revokeAllTokens: async () => {
          db.revoked.push(targetId!);
        },
      });
    },
  };
});

const BASE = '/api/v1/users';
const PASSWORD = 'New-Passw0rd-123';

const idOf = (n: number) => `${String(n).padStart(8, 'a')}-1111-4111-8111-111111111111`;

function makeUser(n: number, role: UserRole, overrides: Partial<User> = {}): User {
  return {
    firstName: 'First',
    lastName: 'Last',
    email: `user${n}@test.local`,
    passwordHash: 'stored-password-hash',
    role,
    status: 'ACTIVE',
    createdAt: new Date('2026-12-01T10:30:00.000Z'),
    updatedAt: new Date('2026-12-01T10:30:00.000Z'),
    ...overrides,
    id: idOf(n),
  };
}

const ADMIN = idOf(1);
const MANAGER = idOf(2);
const EMPLOYEE = idOf(3);
const MISSING = idOf(99);
const originalEnv = { ...env };
let app: ReturnType<typeof createApp>;

beforeEach(() => {
  db.users = [makeUser(1, 'ADMIN'), makeUser(2, 'MANAGER'), makeUser(3, 'EMPLOYEE')];
  db.revoked = [];
  db.queries = [];
  db.onLock = undefined;
  env.BCRYPT_SALT_ROUNDS = 10;
  app = createApp();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
});

afterEach(() => {
  Object.assign(env, originalEnv);
  vi.restoreAllMocks();
});

type Method = 'get' | 'post' | 'patch';

function call(method: Method, path: string, body?: object, actor: string | null = ADMIN) {
  const req = request(app)[method](`${BASE}${path}`);
  if (actor !== null) req.set('Authorization', `Bearer ${signAccessToken(actor)}`);
  return body === undefined ? req : req.send(body);
}

const newUser = {
  firstName: 'John',
  lastName: 'Smith',
  email: 'john@test.local',
  password: PASSWORD,
  role: 'EMPLOYEE',
};

const endpoints: [Method, string, object | undefined][] = [
  ['get', '', undefined],
  ['get', `/${EMPLOYEE}`, undefined],
  ['post', '', newUser],
  ['patch', `/${EMPLOYEE}`, { firstName: 'Changed' }],
  ['patch', `/${EMPLOYEE}/role`, { role: 'ADMIN' }],
  ['patch', `/${EMPLOYEE}/status`, { status: 'INACTIVE' }],
  ['patch', `/${EMPLOYEE}/password`, { password: PASSWORD }],
];

describe.each(endpoints)('access to %s /users%s', (method, path, body) => {
  it.each([
    ['no token', null, 401, 'UNAUTHORIZED'],
    ['a Manager', MANAGER, 403, 'FORBIDDEN'],
    ['an Employee', EMPLOYEE, 403, 'FORBIDDEN'],
    ['a deleted account', MISSING, 401, 'UNAUTHORIZED'],
  ] as const)('refuses %s and changes nothing', async (_label, actor, status, code) => {
    const before = structuredClone(db.users);

    const res = await call(method, path, body, actor);

    expect(res.status).toBe(status);
    expect(res.body.error.code).toBe(code);
    expect(db.users).toEqual(before);
    expect(db.queries).toHaveLength(0);
  });

  it('refuses a deactivated Admin whose token is still valid', async () => {
    db.users[0]!.status = 'INACTIVE';

    const res = await call(method, path, body);

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('ACCOUNT_INACTIVE');
  });

  it('never returns a password hash and is not cached', async () => {
    const res = await call(method, path, body);

    expect(res.status).toBeLessThan(300);
    expect(res.text).not.toMatch(/password|stored-|\$2b\$|token/i);
    expect(res.headers['cache-control']).toBe('no-store');
  });
});

it('does not tell a non-Admin whether a request is valid', async () => {
  const res = await call('post', '', {}, EMPLOYEE);
  expect(res.status).toBe(403);
});

it('offers no way to delete a user', async () => {
  const res = await request(app)
    .delete(`${BASE}/${EMPLOYEE}`)
    .set('Authorization', `Bearer ${signAccessToken(ADMIN)}`);

  expect(res.status).toBe(404);
  expect(db.users).toHaveLength(3);
});

describe('GET /users', () => {
  it('returns the documented page shape with default pagination', async () => {
    const res = await call('get', '');

    expect(res.status).toBe(200);
    expect(res.body.data.pagination).toEqual({ page: 1, limit: 20, totalItems: 3, totalPages: 1 });
    expect(res.body.data.items[0]).toEqual({
      id: ADMIN,
      firstName: 'First',
      lastName: 'Last',
      email: 'user1@test.local',
      role: 'ADMIN',
      status: 'ACTIVE',
      createdAt: '2026-12-01T10:30:00.000Z',
    });
    expect(db.queries).toEqual([{ filter: {}, skip: 0, take: 20 }]);
  });

  it('passes pagination and filters to the query', async () => {
    const res = await call('get', '?page=2&limit=2&role=MANAGER&status=ACTIVE&search=%20jo%20');

    expect(res.body.data.pagination).toEqual({ page: 2, limit: 2, totalItems: 3, totalPages: 2 });
    expect(db.queries).toEqual([
      { filter: { role: 'MANAGER', status: 'ACTIVE', search: 'jo' }, skip: 2, take: 2 },
    ]);
  });

  it('ignores a blank search', async () => {
    await call('get', '?search=%20');
    expect(db.queries[0]?.filter).toEqual({ search: '' });
  });

  it.each([
    'page=0',
    'page=-1',
    'page=1.5',
    'page=abc',
    'page=',
    'page=1000001',
    'page=1&page=2',
    'limit=0',
    'limit=101',
    'role=OWNER',
    'status=DELETED',
    'search=a%00',
    'limit=1&limit=2',
    `search=${'a'.repeat(256)}`,
    'sortBy=passwordHash',
  ])('rejects ?%s', async (query) => {
    const res = await call('get', `?${query}`);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(db.queries).toHaveLength(0);
  });
});

describe('GET /users/:id', () => {
  it('returns one user', async () => {
    const res = await call('get', `/${MANAGER}`);

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ id: MANAGER, role: 'MANAGER' });
  });

  it('returns 404 for an unknown id and 400 for a malformed one', async () => {
    const missing = await call('get', `/${MISSING}`);
    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe('RESOURCE_NOT_FOUND');

    const malformed = await call('get', '/123');
    expect(malformed.status).toBe(400);
    expect(malformed.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('POST /users', () => {
  it('creates an active user with a normalised email and a hashed password', async () => {
    const res = await call('post', '', {
      ...newUser,
      firstName: ' John ',
      email: ' John@Test.Local ',
    });

    expect(res.status).toBe(201);
    expect(res.body.data).toEqual({
      id: expect.any(String),
      firstName: 'John',
      lastName: 'Smith',
      email: 'john@test.local',
      role: 'EMPLOYEE',
      status: 'ACTIVE',
    });
    const stored = db.users[3]!;
    await expect(bcrypt.compare(PASSWORD, stored.passwordHash)).resolves.toBe(true);
    expect(stored).not.toHaveProperty('password');
  });

  it.each(['ADMIN', 'MANAGER', 'EMPLOYEE'])('can assign the %s role', async (role) => {
    const res = await call('post', '', { ...newUser, role });
    expect(res.body.data.role).toBe(role);
  });

  it.each([
    ['of exactly 12 characters', 'a'.repeat(12)],
    ['of exactly 72 bytes', 'é'.repeat(36)],
  ])('accepts a password %s', async (_label, password) => {
    expect((await call('post', '', { ...newUser, password })).status).toBe(201);
  });

  it('accepts a name of 100 characters, including a paired surrogate', async () => {
    const firstName = `${'a'.repeat(98)}\u{1F600}`;
    expect((await call('post', '', { ...newUser, firstName })).status).toBe(201);
  });

  it.each([
    ['spaces inside a password', { password: 'four little words' }],
    ['an invisible joiner inside a name', { firstName: 'Ab\u200Cc' }],
  ])('accepts %s', async (_label, change) => {
    expect((await call('post', '', { ...newUser, ...change })).status).toBe(201);
  });

  it('creates nothing for an Admin who lost access while the request was running', async () => {
    db.onLock = () => {
      db.users[0]!.status = 'INACTIVE';
    };

    const res = await call('post', '', { ...newUser, role: 'ADMIN' });

    expect(res.status).toBe(403);
    expect(db.users).toHaveLength(3);
  });

  it('rejects an email in use, whatever its case', async () => {
    const res = await call('post', '', { ...newUser, email: 'USER2@test.local' });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('DUPLICATE_RESOURCE');
    expect(res.body.error.details).toEqual([
      { field: 'email', message: 'This email is already taken.' },
    ]);
    expect(db.users).toHaveLength(3);
  });

  it.each([
    ['no first name', { firstName: undefined }],
    ['a blank last name', { lastName: '  ' }],
    ['a long name', { firstName: 'a'.repeat(101) }],
    ['a null byte in a name', { firstName: 'a\u0000' }],
    ['a name of zero-width spaces', { firstName: '\u200B\u200B' }],
    ['a name of invisible fillers', { lastName: '\u3164\u2060' }],
    ['a password of spaces', { password: ' '.repeat(12) }],
    ['a password of invisible characters', { password: '\u200B'.repeat(12) }],
    ['an unpaired surrogate in a name', { lastName: 'a\ud800' }],
    ['six emoji as a password', { password: '\u{1F600}'.repeat(6) }],
    ['a long email', { email: `${'a'.repeat(250)}@test.local` }],
    ['an invalid email', { email: 'john' }],
    ['a short password', { password: 'a'.repeat(11) }],
    ['a password over 72 bytes', { password: 'é'.repeat(37) }],
    ['no role', { role: undefined }],
    ['an unknown role', { role: 'OWNER' }],
    ['a status', { status: 'INACTIVE' }],
    ['a password hash', { passwordHash: 'x' }],
    ['an id', { id: MISSING }],
  ])('rejects %s', async (_label, change) => {
    const res = await call('post', '', { ...newUser, ...change });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(db.users).toHaveLength(3);
  });
});

describe('PATCH /users/:id', () => {
  it('updates only the fields sent', async () => {
    const res = await call('patch', `/${EMPLOYEE}`, { email: ' New@Test.Local ' });

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ email: 'new@test.local', firstName: 'First' });
  });

  it('accepts the current email of the same user', async () => {
    const res = await call('patch', `/${EMPLOYEE}`, { email: 'user3@test.local' });
    expect(res.status).toBe(200);
  });

  it('rejects the email of another user', async () => {
    const res = await call('patch', `/${EMPLOYEE}`, { email: 'user2@test.local' });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('DUPLICATE_RESOURCE');
    expect(res.body.error.details).toEqual([
      { field: 'email', message: 'This email is already taken.' },
    ]);
  });

  it('changes nothing for an Admin who lost access while the request was running', async () => {
    db.onLock = () => {
      db.users[0]!.role = 'EMPLOYEE';
    };

    const res = await call('patch', `/${MANAGER}`, { email: 'taken@test.local' });

    expect(res.status).toBe(403);
    expect(db.users[1]!.email).toBe('user2@test.local');
  });

  it('returns 404 for an unknown user', async () => {
    const res = await call('patch', `/${MISSING}`, { firstName: 'A' });
    expect(res.status).toBe(404);
  });

  it.each([
    ['an empty body', {}],
    ['a role', { firstName: 'A', role: 'ADMIN' }],
    ['a status', { status: 'INACTIVE' }],
    ['a password', { password: PASSWORD }],
    ['a null name', { firstName: null }],
  ])('rejects %s', async (_label, body) => {
    const before = structuredClone(db.users);
    const res = await call('patch', `/${EMPLOYEE}`, body);

    expect(res.status).toBe(400);
    expect(db.users).toEqual(before);
  });
});

describe('PATCH /users/:id/role', () => {
  it('changes a role, which applies to the next request', async () => {
    const res = await call('patch', `/${MANAGER}/role`, { role: 'ADMIN' });

    expect(res.status).toBe(200);
    expect(res.body.data.role).toBe('ADMIN');
    expect((await call('get', '', undefined, MANAGER)).status).toBe(200);
    expect(db.revoked).toEqual([]);
  });

  it('removes access from a demoted Admin at once', async () => {
    db.users[1]!.role = 'ADMIN';

    expect((await call('patch', `/${MANAGER}/role`, { role: 'EMPLOYEE' })).status).toBe(200);
    expect((await call('get', '', undefined, MANAGER)).status).toBe(403);
  });

  it.each([
    ['as stored', ADMIN],
    ['in upper case', ADMIN.toUpperCase()],
  ])('refuses a change of the own role, with the id %s', async (_label, id) => {
    db.users[1]!.role = 'ADMIN';

    const res = await call('patch', `/${id}/role`, { role: 'MANAGER' });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('INVALID_OPERATION');
    expect(db.users[0]!.role).toBe('ADMIN');
  });

  it('refuses an Admin who lost access while the request was running', async () => {
    db.users[1]!.role = 'ADMIN';
    db.onLock = () => {
      db.users[0]!.role = 'MANAGER';
    };

    const res = await call('patch', `/${MANAGER}/role`, { role: 'EMPLOYEE' });

    expect(res.status).toBe(403);
    expect(db.users[1]!.role).toBe('ADMIN');
  });

  it('returns 404 for an unknown user', async () => {
    const res = await call('patch', `/${MISSING}/role`, { role: 'ADMIN' });
    expect(res.status).toBe(404);
  });

  it.each([{}, { role: 'OWNER' }, { role: 'ADMIN', status: 'ACTIVE' }])(
    'rejects %j',
    async (body) => {
      expect((await call('patch', `/${EMPLOYEE}/role`, body)).status).toBe(400);
    },
  );
});

describe('PATCH /users/:id/status', () => {
  it('deactivates, revoking sessions, and reactivates', async () => {
    const off = await call('patch', `/${EMPLOYEE}/status`, { status: 'INACTIVE' });
    expect(off.body.data.status).toBe('INACTIVE');
    expect(db.revoked).toEqual([EMPLOYEE]);

    const on = await call('patch', `/${EMPLOYEE}/status`, { status: 'ACTIVE' });
    expect(on.body.data.status).toBe('ACTIVE');
    expect(db.revoked).toEqual([EMPLOYEE]);
  });

  it.each([
    ['as stored', ADMIN],
    ['in upper case', ADMIN.toUpperCase()],
  ])('refuses self-deactivation despite another Admin, with the id %s', async (_label, id) => {
    db.users[1]!.role = 'ADMIN';

    const res = await call('patch', `/${id}/status`, { status: 'INACTIVE' });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('INVALID_OPERATION');
    expect(db.users[0]!.status).toBe('ACTIVE');
    expect(db.revoked).toEqual([]);
  });

  it('allows setting the own status to ACTIVE, which changes nothing', async () => {
    expect((await call('patch', `/${ADMIN}/status`, { status: 'ACTIVE' })).status).toBe(200);
  });

  it('returns 404 for an unknown user', async () => {
    const res = await call('patch', `/${MISSING}/status`, { status: 'INACTIVE' });
    expect(res.status).toBe(404);
    expect(db.revoked).toEqual([]);
  });

  it.each([{}, { status: 'DELETED' }, { status: 'ACTIVE', role: 'ADMIN' }])(
    'rejects %j',
    async (body) => {
      expect((await call('patch', `/${EMPLOYEE}/status`, body)).status).toBe(400);
    },
  );
});

describe('PATCH /users/:id/password', () => {
  const reset = (id: string, body: object = { password: PASSWORD }) =>
    call('patch', `/${id}/password`, body);

  it('stores a hash of the new password and revokes the sessions of that user', async () => {
    const res = await reset(EMPLOYEE);

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ id: EMPLOYEE, role: 'EMPLOYEE', status: 'ACTIVE' });
    expect(res.text).not.toContain(PASSWORD);
    await expect(bcrypt.compare(PASSWORD, db.users[2]!.passwordHash)).resolves.toBe(true);
    expect(db.revoked).toEqual([EMPLOYEE]);
    expect(db.users[0]!.passwordHash).toBe('stored-password-hash');
  });

  it('lets an Admin reset their own password', async () => {
    expect((await reset(ADMIN)).status).toBe(200);
    expect(db.revoked).toEqual([ADMIN]);
  });

  it('returns 404 for an unknown user', async () => {
    expect((await reset(MISSING)).status).toBe(404);
    expect(db.revoked).toEqual([]);
  });

  it('changes nothing for an Admin who lost access while the request was running', async () => {
    db.onLock = () => {
      db.users[0]!.status = 'INACTIVE';
    };

    expect((await reset(EMPLOYEE)).status).toBe(403);
    expect(db.users[2]!.passwordHash).toBe('stored-password-hash');
    expect(db.revoked).toEqual([]);
  });

  it.each([
    ['an empty body', {}],
    ['a short password', { password: 'a'.repeat(11) }],
    ['a password over 72 bytes', { password: 'é'.repeat(37) }],
    ['a password of spaces', { password: ' '.repeat(12) }],
    ['a password hash', { password: PASSWORD, passwordHash: 'x' }],
    ['a role', { password: PASSWORD, role: 'ADMIN' }],
  ])('rejects %s', async (_label, body) => {
    const res = await reset(EMPLOYEE, body);

    expect(res.status).toBe(400);
    expect(db.users[2]!.passwordHash).toBe('stored-password-hash');
    expect(db.revoked).toEqual([]);
  });
});
