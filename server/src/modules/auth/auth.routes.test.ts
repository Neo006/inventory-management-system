import { createHash } from 'node:crypto';
import type { RefreshToken, User } from '@prisma/client';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../app';
import { env } from '../../config/env';
import type { LockedUserSessions } from './auth.repository';

// An in-memory stand-in for the repository; auth.integration.test.ts covers the real one.
const db = vi.hoisted(() => ({
  users: [] as User[],
  tokens: [] as RefreshToken[],
  failure: undefined as Error | undefined,
}));

vi.mock('./auth.repository', () => {
  const copy = <T extends object>(row: T | undefined): T | null => (row ? { ...row } : null);
  const findToken = async (hash: string) => copy(db.tokens.find((t) => t.tokenHash === hash));
  const revoke = (match: (token: RefreshToken) => boolean) => {
    for (const token of db.tokens) {
      if (!token.revokedAt && match(token)) token.revokedAt = new Date();
    }
  };
  const findUser = async (id: string) => {
    if (db.failure) throw db.failure;
    return copy(db.users.find((u) => u.id === id));
  };
  return {
    findUserByEmailRepository: async (email: string) => {
      if (db.failure) throw db.failure;
      return copy(db.users.find((u) => u.email === email));
    },
    findUserByIdRepository: findUser,
    findRefreshTokenRepository: findToken,
    withLockedUserRepository: async (
      userId: string,
      work: (sessions: LockedUserSessions) => Promise<unknown>,
    ) =>
      work({
        user: await findUser(userId),
        findToken,
        createToken: async (tokenHash, expiresAt) => {
          db.tokens.push({
            id: `token-${db.tokens.length}`,
            userId,
            tokenHash,
            expiresAt,
            revokedAt: null,
            createdAt: new Date(),
          });
        },
        revokeToken: async (id) => revoke((t) => t.id === id),
        revokeAllTokens: async () => revoke((t) => t.userId === userId),
      }),
  };
});

const PASSWORD = 'Correct-Horse-9';
const ORIGIN = 'http://localhost:5173';
const BASE = '/api/v1/auth';
let passwordHash: string;
let app: ReturnType<typeof createApp>;
let errorLog: ReturnType<typeof vi.spyOn>;

function makeUser(overrides: Partial<User> = {}): User {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    firstName: 'Admin',
    lastName: 'User',
    email: 'admin@test.local',
    passwordHash,
    role: 'ADMIN',
    status: 'ACTIVE',
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

const user = (): User => db.users[0]!;
const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');
const activeTokens = () => db.tokens.filter((t) => !t.revokedAt);

beforeAll(async () => {
  passwordHash = await bcrypt.hash(PASSWORD, 10);
});

const originalEnv = { ...env };

beforeEach(() => {
  db.users = [makeUser()];
  db.tokens = [];
  db.failure = undefined;
  app = createApp();
  errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
});

afterEach(() => {
  Object.assign(env, originalEnv);
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const login = (body: object = { email: 'admin@test.local', password: PASSWORD }) =>
  request(app).post(`${BASE}/login`).send(body);

function setCookie(res: request.Response): string {
  const header = res.headers['set-cookie'] as unknown as string[] | undefined;
  return header?.find((c) => c.startsWith('refreshToken=')) ?? '';
}

const tokenFrom = (res: request.Response): string =>
  /^refreshToken=([^;]*)/.exec(setCookie(res))?.[1] ?? '';

const refresh = (token?: string, origin: string | null = ORIGIN) => {
  const req = request(app).post(`${BASE}/refresh`);
  if (origin !== null) req.set('Origin', origin);
  if (token !== undefined) req.set('Cookie', `refreshToken=${token}`);
  return req;
};

const logout = (accessToken: string, cookie?: string) => {
  const req = request(app)
    .post(`${BASE}/logout`)
    .set('Origin', ORIGIN)
    .set('Authorization', `Bearer ${accessToken}`);
  if (cookie !== undefined) req.set('Cookie', `refreshToken=${cookie}`);
  return req;
};

const me = (accessToken: string) =>
  request(app).get(`${BASE}/me`).set('Authorization', `Bearer ${accessToken}`);

async function session() {
  const res = await login();
  return { accessToken: res.body.data.accessToken as string, refreshToken: tokenFrom(res) };
}

describe('POST /auth/login', () => {
  it('returns the public user and an access token, with the refresh token only in a cookie', async () => {
    const res = await login();

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      success: true,
      data: {
        user: {
          id: user().id,
          firstName: 'Admin',
          lastName: 'User',
          email: 'admin@test.local',
          role: 'ADMIN',
          status: 'ACTIVE',
        },
        accessToken: expect.any(String),
      },
    });
    const refreshToken = tokenFrom(res);
    expect(res.text).not.toContain(refreshToken);
    expect(res.text).not.toContain(passwordHash);
    expect(res.text).not.toContain(PASSWORD);
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('stores only the hash of the refresh token', async () => {
    const { refreshToken } = await session();

    expect(db.tokens).toHaveLength(1);
    expect(db.tokens[0]?.tokenHash).toBe(sha256(refreshToken));
    expect(JSON.stringify(db.tokens)).not.toContain(refreshToken);
  });

  it('sets an HttpOnly, SameSite=Strict cookie limited to the auth path', async () => {
    const cookie = setCookie(await login());

    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Strict');
    expect(cookie).toContain(`Path=${BASE};`);
    expect(cookie).toContain('Max-Age=604800');
    expect(cookie).not.toContain('Secure');
    expect(cookie).not.toContain('Domain=');
  });

  it('marks the cookie Secure in production', async () => {
    env.NODE_ENV = 'production';
    expect(setCookie(await login())).toContain('Secure');
  });

  it('issues an access token with no personal data and the configured lifetime', async () => {
    const { accessToken } = await session();
    const payload = jwt.decode(accessToken) as jwt.JwtPayload;

    expect(Object.keys(payload).sort()).toEqual(['aud', 'exp', 'iat', 'iss', 'sub']);
    expect(payload.sub).toBe(user().id);
    expect(payload.exp! - payload.iat!).toBe(15 * 60);
  });

  it('accepts an email in another case with surrounding spaces', async () => {
    const res = await login({ email: '  Admin@Test.Local ', password: PASSWORD });
    expect(res.status).toBe(200);
  });

  it.each([
    ['a wrong password', { email: 'admin@test.local', password: 'wrong' }],
    ['an unknown email', { email: 'nobody@test.local', password: PASSWORD }],
  ])('answers %s with the same 401', async (_label, body) => {
    const compare = vi.spyOn(bcrypt, 'compare');
    const res = await login(body);

    expect(res.status).toBe(401);
    expect(res.body).toEqual({
      success: false,
      error: { code: 'UNAUTHORIZED', message: 'Invalid email or password.' },
    });
    expect(compare).toHaveBeenCalledOnce();
    expect(setCookie(res)).toBe('');
    expect(db.tokens).toHaveLength(0);
  });

  it('rejects an inactive user who knows the password', async () => {
    user().status = 'INACTIVE';
    const res = await login();

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('ACCOUNT_INACTIVE');
    expect(setCookie(res)).toBe('');
    expect(db.tokens).toHaveLength(0);
  });

  it('does not reveal that an account is inactive without the password', async () => {
    user().status = 'INACTIVE';
    const res = await login({ email: 'admin@test.local', password: 'wrong' });

    expect(res.status).toBe(401);
  });

  it.each([
    ['a missing body', undefined],
    ['a missing password', { email: 'admin@test.local' }],
    ['an empty password', { email: 'admin@test.local', password: '' }],
    ['an invalid email', { email: 'admin', password: PASSWORD }],
    ['a null byte in the email', { email: 'a\u0000@test.local', password: PASSWORD }],
    ['a non-string password', { email: 'admin@test.local', password: 12345678 }],
    ['a password over 72 bytes', { email: 'admin@test.local', password: 'é'.repeat(37) }],
    ['an unknown field', { email: 'admin@test.local', password: PASSWORD, role: 'ADMIN' }],
  ])('answers %s with 400', async (_label, body) => {
    const res = await request(app).post(`${BASE}/login`).send(body);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details.length).toBeGreaterThan(0);
    expect(res.text).not.toContain(PASSWORD);
  });

  it('rejects a form-encoded login, which a cross-site page could send', async () => {
    const res = await request(app)
      .post(`${BASE}/login`)
      .type('form')
      .send({ email: 'admin@test.local', password: PASSWORD });

    expect(res.status).toBe(415);
  });

  it('answers an unexpected failure with a generic 500 and logs no detail', async () => {
    db.failure = new Error(`connection failed ${PASSWORD}`);
    const res = await login();

    expect(res.status).toBe(500);
    expect(res.body.error).toEqual({
      code: 'INTERNAL_SERVER_ERROR',
      message: 'Internal server error',
    });
    expect(JSON.stringify(errorLog.mock.calls)).not.toContain(PASSWORD);
  });

  it('does not count requests another site could send', async () => {
    env.LOGIN_RATE_LIMIT_MAX_REQUESTS = 1;
    app = createApp();

    for (let i = 0; i < 3; i += 1) {
      const res = await request(app).post(`${BASE}/login`).set('Origin', 'https://evil.test');
      expect(res.status).toBe(400);
    }
    expect((await login()).status).toBe(200);
  });

  it('marks errors raised while reading the body as not cacheable', async () => {
    const res = await request(app)
      .post(`${BASE}/login`)
      .set('Content-Type', 'application/json')
      .send('{');

    expect(res.status).toBe(400);
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it.each([
    [0, 429],
    [1, 401],
  ])('with %i trusted proxies, a new forwarded address gets %i', async (hops, status) => {
    env.LOGIN_RATE_LIMIT_MAX_REQUESTS = 1;
    env.TRUST_PROXY_HOPS = hops;
    app = createApp();
    const wrong = { email: 'admin@test.local', password: 'wrong' };

    await login(wrong).set('X-Forwarded-For', '203.0.113.1');
    const res = await login(wrong).set('X-Forwarded-For', '203.0.113.2');

    expect(res.status).toBe(status);
  });

  it('limits failed attempts but not successful logins', async () => {
    env.LOGIN_RATE_LIMIT_MAX_REQUESTS = 2;
    app = createApp();
    for (let i = 0; i < 3; i += 1) expect((await login()).status).toBe(200);

    const wrong = { email: 'admin@test.local', password: 'wrong' };
    expect((await login(wrong)).status).toBe(401);
    expect((await login(wrong)).status).toBe(401);
    const limited = await login();
    expect(limited.status).toBe(429);
    expect(limited.body).toEqual({
      success: false,
      error: { code: 'TOO_MANY_REQUESTS', message: 'Too many requests. Try again later.' },
    });
    expect(limited.headers['ratelimit']).toBeDefined();
  });

  it('does not offer registration', async () => {
    const res = await request(app).post(`${BASE}/register`).send({});
    expect(res.status).toBe(404);
  });
});

describe('POST /auth/refresh', () => {
  it('rotates the refresh token and returns only an access token', async () => {
    const first = await session();
    const res = await refresh(first.refreshToken);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true, data: { accessToken: expect.any(String) } });
    const next = tokenFrom(res);
    expect(next).not.toBe(first.refreshToken);
    expect(setCookie(res)).toContain('HttpOnly');
    expect(res.text).not.toContain(next);
    expect(db.tokens[0]?.revokedAt).toBeInstanceOf(Date);
    expect(activeTokens().map((t) => t.tokenHash)).toEqual([sha256(next)]);
    expect((await me(res.body.data.accessToken)).status).toBe(200);
    expect((await refresh(next)).status).toBe(200);
  });

  it('ends every session when a rotated token is reused', async () => {
    const first = await session();
    const other = await session();
    const second = tokenFrom(await refresh(first.refreshToken));

    const reuse = await refresh(first.refreshToken);

    expect(reuse.status).toBe(401);
    expect(setCookie(reuse)).toContain('refreshToken=;');
    expect(activeTokens()).toHaveLength(0);
    expect((await refresh(second)).status).toBe(401);
    expect((await refresh(other.refreshToken)).status).toBe(401);
  });

  it('rejects an expired token without ending other sessions', async () => {
    const first = await session();
    await session();
    db.tokens[0]!.expiresAt = new Date(Date.now() - 1);

    const res = await refresh(first.refreshToken);

    expect(res.status).toBe(401);
    expect(activeTokens()).toHaveLength(2);
    expect(db.tokens).toHaveLength(2);
  });

  it('does not end sessions for an expired token that was also revoked', async () => {
    const first = await session();
    await refresh(first.refreshToken);
    db.tokens[0]!.expiresAt = new Date(Date.now() - 1);

    expect((await refresh(first.refreshToken)).status).toBe(401);
    expect(activeTokens()).toHaveLength(1);
  });

  it('does not count requests from another origin against the limit', async () => {
    env.RATE_LIMIT_MAX_REQUESTS = 1;
    app = createApp();
    const first = await session();

    for (let i = 0; i < 3; i += 1) await refresh(undefined, 'https://evil.test');

    expect((await refresh(first.refreshToken)).status).toBe(200);
  });

  it('rejects a deactivated user and revokes their sessions', async () => {
    const first = await session();
    user().status = 'INACTIVE';

    const res = await refresh(first.refreshToken);

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('ACCOUNT_INACTIVE');
    expect(setCookie(res)).toContain('refreshToken=;');
    expect(activeTokens()).toHaveLength(0);
    expect(db.tokens).toHaveLength(1);
  });

  it.each([
    ['no cookie', undefined],
    ['an empty cookie', ''],
    ['a malformed token', 'not-a-token'],
    ['an unknown token', 'A'.repeat(43)],
    ['a JSON cookie', 'j:{"a":1}'],
  ])('answers %s with 401', async (_label, token) => {
    const res = await refresh(token);

    expect(res.status).toBe(401);
    expect(res.body).toEqual({
      success: false,
      error: { code: 'UNAUTHORIZED', message: 'Authentication required.' },
    });
  });

  it.each([
    ['no Origin', null],
    ['another origin', 'https://evil.test'],
    ['a null origin', 'null'],
    ['a lookalike origin', `${ORIGIN}.evil.test`],
  ])('refuses a request with %s and leaves the token usable', async (_label, origin) => {
    const first = await session();

    const res = await refresh(first.refreshToken, origin);

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
    expect(setCookie(res)).toBe('');
    expect((await refresh(first.refreshToken)).status).toBe(200);
  });

  it('keeps the cookie on an unexpected failure', async () => {
    const first = await session();
    db.failure = new Error('database down');

    const res = await refresh(first.refreshToken);

    expect(res.status).toBe(500);
    expect(setCookie(res)).toBe('');
  });

  it('is rate limited', async () => {
    env.RATE_LIMIT_MAX_REQUESTS = 1;
    app = createApp();

    expect((await refresh()).status).toBe(401);
    expect((await refresh()).status).toBe(429);
  });
});

describe('POST /auth/logout', () => {
  it('revokes the current session only and clears the cookie', async () => {
    const current = await session();
    const other = await session();

    const res = await logout(current.accessToken, current.refreshToken);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true, data: { message: 'Logged out successfully.' } });
    expect(setCookie(res)).toContain('refreshToken=;');
    expect(setCookie(res)).toContain(`Path=${BASE};`);
    expect(setCookie(res)).toContain('Expires=Thu, 01 Jan 1970');
    expect(activeTokens().map((t) => t.tokenHash)).toEqual([sha256(other.refreshToken)]);
  });

  it('leaves a logged out token unusable', async () => {
    const current = await session();
    await logout(current.accessToken, current.refreshToken);

    expect((await refresh(current.refreshToken)).status).toBe(401);
  });

  it('ends every session when the cookie holds a rotated token', async () => {
    const current = await session();
    const replacement = tokenFrom(await refresh(current.refreshToken));

    const res = await logout(current.accessToken, current.refreshToken);

    expect(res.status).toBe(200);
    expect(activeTokens()).toHaveLength(0);
    expect((await refresh(replacement)).status).toBe(401);
  });

  it('succeeds without a cookie', async () => {
    const current = await session();

    const res = await logout(current.accessToken);

    expect(res.status).toBe(200);
    expect(setCookie(res)).toBe('');
    expect(activeTokens()).toHaveLength(1);
  });

  it("neither revokes another user's session nor clears their cookie", async () => {
    db.users.push(
      makeUser({ id: '22222222-2222-4222-8222-222222222222', email: 'other@test.local' }),
    );
    const mine = await session();
    const theirs = await login({ email: 'other@test.local', password: PASSWORD });

    const res = await logout(mine.accessToken, tokenFrom(theirs));

    expect(res.status).toBe(200);
    expect(setCookie(res)).toBe('');
    expect(activeTokens()).toHaveLength(2);
    expect((await refresh(tokenFrom(theirs))).status).toBe(200);
  });

  it.each(['not-a-token', 'A'.repeat(43)])('clears a cookie that is no session: %s', async (cookie) => {
    const current = await session();

    const res = await logout(current.accessToken, cookie);

    expect(res.status).toBe(200);
    expect(setCookie(res)).toContain('refreshToken=;');
  });

  it('requires an access token', async () => {
    const current = await session();
    const res = await request(app)
      .post(`${BASE}/logout`)
      .set('Origin', ORIGIN)
      .set('Cookie', `refreshToken=${current.refreshToken}`);

    expect(res.status).toBe(401);
    expect(activeTokens()).toHaveLength(1);
  });

  it('refuses another origin', async () => {
    const current = await session();
    const res = await logout(current.accessToken, current.refreshToken).set(
      'Origin',
      'https://evil.test',
    );

    expect(res.status).toBe(403);
    expect(activeTokens()).toHaveLength(1);
  });
});

describe('access token authentication', () => {
  const claims = { issuer: 'ims-api', audience: 'ims-client' } as const;
  const sign = (options: jwt.SignOptions = {}, secret = env.JWT_ACCESS_SECRET, payload = {}) =>
    jwt.sign(payload, secret, { ...claims, subject: user().id, expiresIn: '15m', ...options });

  it('returns the current user from the database', async () => {
    const { accessToken } = await session();
    user().role = 'EMPLOYEE';

    const res = await me(accessToken);

    expect(res.status).toBe(200);
    expect(res.body.data.role).toBe('EMPLOYEE');
    expect(Object.keys(res.body.data).sort()).toEqual(
      ['email', 'firstName', 'id', 'lastName', 'role', 'status'].sort(),
    );
  });

  it('rejects an expired token', async () => {
    const { accessToken } = await session();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + 15 * 60 * 1000 + 1000);

    expect((await me(accessToken)).status).toBe(401);
  });

  it.each([
    ['garbage', () => 'abc.def.ghi'],
    [
      'a payload that is not JSON',
      () => `${Buffer.from('{"alg":"HS256","typ":"JWT"}').toString('base64url')}.eA.a`,
    ],
    ['another secret', () => sign({}, 'another-secret-Zk3nQ8vLp0XwR5tY7uHd2sJm')],
    ['another algorithm', () => sign({ algorithm: 'HS512' })],
    ['no signature', () => jwt.sign({ sub: user().id }, '', { algorithm: 'none', ...claims })],
    ['another issuer', () => sign({ issuer: 'other' })],
    ['another audience', () => sign({ audience: 'other' })],
    ['no expiry', () => jwt.sign({ sub: user().id }, env.JWT_ACCESS_SECRET, claims)],
    ['no subject', () => jwt.sign({}, env.JWT_ACCESS_SECRET, { ...claims, expiresIn: '1m' })],
    ['an unknown user', () => sign({ subject: '33333333-3333-4333-8333-333333333333' })],
  ])('rejects a token with %s', async (_label, token) => {
    const res = await me(token());

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it.each(['', 'Bearer', 'Basic abc', 'Bearer a b'])(
    'rejects the Authorization header "%s"',
    async (header) => {
      const res = await request(app).get(`${BASE}/me`).set('Authorization', header);
      expect(res.status).toBe(401);
    },
  );

  it('does not accept the refresh cookie as authentication', async () => {
    const { refreshToken } = await session();
    const res = await request(app).get(`${BASE}/me`).set('Cookie', `refreshToken=${refreshToken}`);

    expect(res.status).toBe(401);
  });

  it('rejects a user deactivated after the token was issued', async () => {
    const { accessToken } = await session();
    user().status = 'INACTIVE';

    const res = await me(accessToken);

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('ACCOUNT_INACTIVE');
  });
});
