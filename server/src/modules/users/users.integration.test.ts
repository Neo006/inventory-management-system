/**
 * Runs user management against a real, migrated PostgreSQL database. Skipped unless
 * TEST_DATABASE_URL is set; never point it at a database whose data matters (see
 * auth.integration.test.ts).
 */
import { randomUUID } from 'node:crypto';
import bcrypt from 'bcrypt';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PrismaClient, UserRole } from '@prisma/client';

const databaseUrl = process.env['TEST_DATABASE_URL'];
const PASSWORD = 'Correct-Horse-99';
const NEW_PASSWORD = 'Battery-Staple-42';
const BASE = '/api/v1/users';

describe.skipIf(!databaseUrl)('user management against PostgreSQL', () => {
  // Marks every row this file creates.
  const tag = randomUUID();
  const emailOf = (name: string) => `${name}-${tag}@test.local`;
  let prisma: PrismaClient;
  let app: Parameters<typeof request>[0];
  let tokenFor: (id: string) => string;
  let passwordHash: string;
  let first: string;
  let second: string;

  const createUser = async (name: string, role: UserRole, firstName = 'Test') =>
    (
      await prisma.user.create({
        data: { firstName, lastName: 'User', email: emailOf(name), passwordHash, role },
      })
    ).id;

  const removeCreatedRows = async () => {
    const where = { email: { contains: tag } };
    await prisma.refreshToken.deleteMany({ where: { user: where } });
    await prisma.user.deleteMany({ where });
  };

  beforeAll(async () => {
    vi.stubEnv('DATABASE_URL', databaseUrl!);
    vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    ({ prisma } = await import('../../lib/prisma.js'));
    const { createApp } = await import('../../app.js');
    ({ signAccessToken: tokenFor } = await import('../auth/auth.tokens.js'));
    app = createApp();
    passwordHash = await bcrypt.hash(PASSWORD, 10);
  });

  beforeEach(async () => {
    await removeCreatedRows();
    first = await createUser('first-admin', 'ADMIN');
    second = await createUser('second-admin', 'ADMIN');
  });

  afterAll(async () => {
    if (prisma) await removeCreatedRows();
    await prisma?.$disconnect();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  const as = (actor: string) => ({
    get: (path: string) =>
      request(app).get(`${BASE}${path}`).set('Authorization', `Bearer ${tokenFor(actor)}`),
    post: (body: object) =>
      request(app).post(BASE).set('Authorization', `Bearer ${tokenFor(actor)}`).send(body),
    patch: (path: string, body: object) =>
      request(app)
        .patch(`${BASE}${path}`)
        .set('Authorization', `Bearer ${tokenFor(actor)}`)
        .send(body),
  });

  const login = (email: string, password = PASSWORD) =>
    request(app).post('/api/v1/auth/login').send({ email, password });

  const refreshWith = (session: request.Response) =>
    request(app)
      .post('/api/v1/auth/refresh')
      .set('Origin', 'http://localhost:5173')
      .set('Cookie', String(session.headers['set-cookie']).split(';')[0]!);

  const liveSessions = (userId: string) =>
    prisma.refreshToken.count({ where: { userId, revokedAt: null } });

  const newUser = (name: string) => ({
    firstName: 'New',
    lastName: 'Person',
    email: emailOf(name),
    password: PASSWORD,
    role: 'EMPLOYEE',
  });

  it('returns only the documented fields from every endpoint', async () => {
    const fields = ['email', 'firstName', 'id', 'lastName', 'role', 'status'];
    const detailed = ['createdAt', ...fields];
    const keys = (user: object) => Object.keys(user).sort();

    const created = await as(first).post(newUser('shape'));
    const { id } = created.body.data;
    expect(keys(created.body.data)).toEqual(fields);

    const listed = await as(first).get(`?search=${tag}`);
    for (const user of listed.body.data.items) expect(keys(user)).toEqual(detailed);

    for (const res of [
      await as(first).get(`/${id}`),
      await as(first).patch(`/${id}`, { firstName: 'Renamed' }),
      await as(first).patch(`/${id}/role`, { role: 'MANAGER' }),
      await as(first).patch(`/${id}/status`, { status: 'INACTIVE' }),
      await as(first).patch(`/${id}/password`, { password: PASSWORD }),
    ]) {
      expect(res.status).toBe(200);
      expect(keys(res.body.data)).toEqual(detailed);
    }
  });

  it('lists the newest users first, and nothing for a search without matches', async () => {
    const res = await as(first).get(`?search=${tag}`);
    const times: string[] = res.body.data.items.map((u: { createdAt: string }) => u.createdAt);
    expect(times).toHaveLength(2);
    expect(times).toEqual([...times].sort().reverse());

    const none = await as(first).get(`?search=nobody-${tag}`);
    expect(none.body.data.pagination).toMatchObject({ totalItems: 0, totalPages: 0 });
  });

  const writes = [
    ['create', () => as(first).post({ ...newUser('late'), role: 'ADMIN' })],
    ['update', () => as(first).patch(`/${second}`, { email: emailOf('late') })],
    ['password reset', () => as(first).patch(`/${second}/password`, { password: NEW_PASSWORD })],
  ] as const;

  it.each(writes)(
    'refuses a %s by an Admin deactivated while it was in progress',
    async (_label, write) => {
      let pending: Promise<request.Response> | undefined;

      await prisma.$transaction(async (tx) => {
        await tx.user.update({ where: { id: first }, data: { status: 'INACTIVE' } });
        // Authentication still sees the committed ACTIVE row; the write must wait.
        pending = write().then((res) => res);
        await new Promise((resolve) => setTimeout(resolve, 500));
      });

      const res = await pending!;
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('FORBIDDEN');
      expect(await prisma.user.count({ where: { email: emailOf('late') } })).toBe(0);
      expect((await login(emailOf('second-admin'))).status).toBe(200);
    },
  );

  it('creates a user who can then log in', async () => {
    const res = await as(first).post(newUser('created'));

    expect(res.status).toBe(201);
    expect((await login(emailOf('created'))).status).toBe(200);
  });

  it('creates one account when the same email is submitted concurrently', async () => {
    const results = await Promise.all(
      Array.from({ length: 4 }, () => as(first).post(newUser('twice'))),
    );

    expect(results.map((r) => r.status).sort()).toEqual([201, 409, 409, 409]);
    expect(await prisma.user.count({ where: { email: emailOf('twice') } })).toBe(1);
  });

  it('reports an email taken by another user on update', async () => {
    const res = await as(first).patch(`/${second}`, { email: emailOf('first-admin') });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('DUPLICATE_RESOURCE');
    expect(res.body.error.details).toEqual([
      { field: 'email', message: 'This email is already taken.' },
    ]);
  });

  it('searches without regard to case and paginates', async () => {
    await createUser('findable', 'EMPLOYEE', 'Zyxwv');

    const res = await as(first).get('?search=zYXW&role=EMPLOYEE&status=ACTIVE&limit=1');
    expect(res.body.data.items.map((u: { email: string }) => u.email)).toEqual([
      emailOf('findable'),
    ]);

    const byTag = await as(first).get(`?search=${tag}&limit=2&page=2`);
    expect(byTag.body.data.pagination).toEqual({
      page: 2,
      limit: 2,
      totalItems: 3,
      totalPages: 2,
    });
    expect(byTag.body.data.items).toHaveLength(1);
  });

  it.each(['under_score', 'per%cent', 'back\\slash'])('finds the name %s literally', async (name) => {
    await createUser('literal', 'EMPLOYEE', name);

    const res = await as(first).get(`?search=${encodeURIComponent(name)}`);
    expect(res.body.data.items.map((u: { firstName: string }) => u.firstName)).toContain(name);
  });

  it.each(['%', '_'])('treats %s in a search as plain text', async (character) => {
    const res = await as(first).get(`?search=${encodeURIComponent(`${character}${tag}`)}`);
    expect(res.body.data.items).toEqual([]);
  });

  it('ends the sessions of a deactivated user for good', async () => {
    const employee = await createUser('employee', 'EMPLOYEE');
    const session = await login(emailOf('employee'));
    const cookie = String(session.headers['set-cookie']).split(';')[0]!;
    const refresh = () =>
      request(app)
        .post('/api/v1/auth/refresh')
        .set('Origin', 'http://localhost:5173')
        .set('Cookie', cookie);

    expect((await as(first).patch(`/${employee}/status`, { status: 'INACTIVE' })).status).toBe(200);
    expect(await prisma.refreshToken.count({ where: { userId: employee, revokedAt: null } })).toBe(
      0,
    );
    expect((await login(emailOf('employee'))).status).toBe(403);

    expect((await as(first).patch(`/${employee}/status`, { status: 'ACTIVE' })).status).toBe(200);
    expect((await refresh()).status).toBe(401);
  });

  it('leaves no live session when a login races the deactivation', async () => {
    const employee = await createUser('racer', 'EMPLOYEE');

    for (let i = 0; i < 5; i += 1) {
      await prisma.user.update({ where: { id: employee }, data: { status: 'ACTIVE' } });

      const [, off] = await Promise.all([
        login(emailOf('racer')),
        as(first).patch(`/${employee}/status`, { status: 'INACTIVE' }),
      ]);

      expect(off.status).toBe(200);
      expect(
        await prisma.refreshToken.count({ where: { userId: employee, revokedAt: null } }),
      ).toBe(0);
    }
  });

  const changes = [
    ['demote', 'role', { role: 'MANAGER' }],
    ['deactivate', 'status', { status: 'INACTIVE' }],
  ] as const;

  it.each(changes)(
    'keeps one active Admin when two %s each other at once',
    async (_label, path, body) => {
      // The rule counts every Admin, so others in the database would hide a failure.
      const others = await prisma.user.count({
        where: { role: 'ADMIN', status: 'ACTIVE', NOT: { email: { contains: tag } } },
      });
      expect(others, 'the test database must hold no other active Admin').toBe(0);

      for (let i = 0; i < 5; i += 1) {
        await prisma.user.updateMany({
          where: { id: { in: [first, second] } },
          data: { role: 'ADMIN', status: 'ACTIVE' },
        });

        const results = await Promise.all([
          as(first).patch(`/${second}/${path}`, body),
          as(second).patch(`/${first}/${path}`, body),
        ]);

        // The loser is refused, either at authentication or under the lock.
        expect(results.map((r) => r.status).sort()).toEqual([200, 403]);
        expect(await prisma.user.count({ where: { role: 'ADMIN', status: 'ACTIVE' } })).toBe(1);
      }
    },
  );

  it('applies a role change to an access token issued before it', async () => {
    const employee = await createUser('promoted', 'EMPLOYEE');
    const session = await login(emailOf('promoted'));
    const list = () =>
      request(app).get(BASE).set('Authorization', `Bearer ${session.body.data.accessToken}`);
    const setRole = (role: UserRole) => as(first).patch(`/${employee}/role`, { role });

    expect((await list()).status).toBe(403);
    await setRole('ADMIN');
    expect((await list()).status).toBe(200);
    await setRole('EMPLOYEE');
    expect((await list()).status).toBe(403);
    // The session survives: it grants only what the current role allows.
    expect((await refreshWith(session)).status).toBe(200);
  });

  it('resets a password and ends every session of that user only', async () => {
    const employee = await createUser('reset', 'EMPLOYEE');
    const sessions = [await login(emailOf('reset')), await login(emailOf('reset'))];
    await login(emailOf('second-admin'));

    const res = await as(first).patch(`/${employee}/password`, { password: NEW_PASSWORD });

    expect(res.status).toBe(200);
    expect(await liveSessions(employee)).toBe(0);
    expect(await liveSessions(second)).toBe(1);
    for (const session of sessions) expect((await refreshWith(session)).status).toBe(401);
    expect((await login(emailOf('reset'))).status).toBe(401);
    expect((await login(emailOf('reset'), NEW_PASSWORD)).status).toBe(200);
  });

  it('leaves no session for the old password when a login races the reset', async () => {
    const employee = await createUser('reset-racer', 'EMPLOYEE');

    for (let i = 0; i < 5; i += 1) {
      await prisma.user.update({ where: { id: employee }, data: { passwordHash } });

      const [, reset] = await Promise.all([
        login(emailOf('reset-racer')),
        as(first).patch(`/${employee}/password`, { password: NEW_PASSWORD }),
      ]);

      expect(reset.status).toBe(200);
      expect(await liveSessions(employee)).toBe(0);
    }
  });
});
