/**
 * Runs the auth flows against a real, migrated PostgreSQL database. Skipped unless
 * TEST_DATABASE_URL is set; never point it at a database whose data matters:
 *
 *   DATABASE_URL=<test db> npx prisma migrate deploy
 *   TEST_DATABASE_URL=<test db> npm test
 */
import { randomUUID } from 'node:crypto';
import bcrypt from 'bcrypt';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PrismaClient } from '@prisma/client';

const databaseUrl = process.env['TEST_DATABASE_URL'];
const PASSWORD = 'Correct-Horse-9';
const ORIGIN = 'http://localhost:5173';
const BASE = '/api/v1/auth';

describe.skipIf(!databaseUrl)('auth against PostgreSQL', () => {
  const email = `auth-test-${randomUUID()}@test.local`;
  let prisma: PrismaClient;
  let app: Parameters<typeof request>[0];
  let userId: string;

  beforeAll(async () => {
    vi.stubEnv('DATABASE_URL', databaseUrl!);
    vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    ({ prisma } = await import('../../lib/prisma.js'));
    const { createApp } = await import('../../app.js');
    app = createApp();
    const user = await prisma.user.create({
      data: {
        firstName: 'Test',
        lastName: 'User',
        email,
        passwordHash: await bcrypt.hash(PASSWORD, 10),
        role: 'EMPLOYEE',
      },
    });
    userId = user.id;
  });

  beforeEach(async () => {
    await prisma.refreshToken.deleteMany({ where: { userId } });
    await prisma.user.update({ where: { id: userId }, data: { status: 'ACTIVE' } });
  });

  // Only the rows this file created.
  afterAll(async () => {
    if (userId) {
      await prisma.refreshToken.deleteMany({ where: { userId } });
      await prisma.user.delete({ where: { id: userId } });
    }
    await prisma?.$disconnect();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  const login = () => request(app).post(`${BASE}/login`).send({ email, password: PASSWORD });
  const tokenFrom = (res: request.Response): string =>
    /refreshToken=([^;,]*)/.exec(String(res.headers['set-cookie']))?.[1] ?? '';
  const refresh = (token: string) =>
    request(app)
      .post(`${BASE}/refresh`)
      .set('Origin', ORIGIN)
      .set('Cookie', `refreshToken=${token}`);
  const activeCount = () => prisma.refreshToken.count({ where: { userId, revokedAt: null } });

  it('logs in, rotates and logs out, storing only hashes', async () => {
    const loggedIn = await login();
    expect(loggedIn.status).toBe(200);
    const first = tokenFrom(loggedIn);

    const rotated = await refresh(first);
    expect(rotated.status).toBe(200);
    const second = tokenFrom(rotated);

    const stored = await prisma.refreshToken.findMany({ where: { userId } });
    expect(stored).toHaveLength(2);
    expect(JSON.stringify(stored)).not.toContain(first);
    expect(JSON.stringify(stored)).not.toContain(second);
    expect(await activeCount()).toBe(1);

    const out = await request(app)
      .post(`${BASE}/logout`)
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${rotated.body.data.accessToken}`)
      .set('Cookie', `refreshToken=${second}`);
    expect(out.status).toBe(200);
    expect(await activeCount()).toBe(0);
    expect((await refresh(second)).status).toBe(401);
  });

  it('commits the revocation of every session on reuse', async () => {
    const first = tokenFrom(await login());
    await login();
    await refresh(first);
    expect(await activeCount()).toBe(2);

    expect((await refresh(first)).status).toBe(401);
    expect(await activeCount()).toBe(0);
  });

  it('commits the revocation for an inactive user', async () => {
    const token = tokenFrom(await login());
    await prisma.user.update({ where: { id: userId }, data: { status: 'INACTIVE' } });

    expect((await refresh(token)).status).toBe(403);
    expect(await activeCount()).toBe(0);
    expect((await login()).status).toBe(403);
  });

  it('never lets concurrent rotations of one token leave a live session', async () => {
    const token = tokenFrom(await login());

    const results = await Promise.all(Array.from({ length: 5 }, () => refresh(token)));

    // One wins; the others are reuse, which also ends the winner's session.
    expect(results.map((r) => r.status).sort()).toEqual([200, 401, 401, 401, 401]);
    expect(await activeCount()).toBe(0);
  });

  it('leaves no session when logout races a refresh of the same token', async () => {
    for (let i = 0; i < 5; i += 1) {
      const loggedIn = await login();
      const token = tokenFrom(loggedIn);
      const logout = request(app)
        .post(`${BASE}/logout`)
        .set('Origin', ORIGIN)
        .set('Authorization', `Bearer ${loggedIn.body.data.accessToken}`)
        .set('Cookie', `refreshToken=${token}`);

      const [refreshed, loggedOut] = await Promise.all([refresh(token), logout]);

      expect([200, 401]).toContain(refreshed.status);
      expect(loggedOut.status).toBe(200);
      expect(await activeCount()).toBe(0);
    }
  });

  it('issues no session to a login overlapping a deactivation', async () => {
    let pending: Promise<request.Response> | undefined;

    await prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: userId }, data: { status: 'INACTIVE' } });
      pending = login().then((res) => res);
      await new Promise((resolve) => setTimeout(resolve, 300));
    });

    expect((await pending!).status).toBe(403);
    expect(await activeCount()).toBe(0);
  });

  it('waits for a concurrent deactivation before issuing a session', async () => {
    const token = tokenFrom(await login());
    let pending: Promise<request.Response> | undefined;

    await prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: userId }, data: { status: 'INACTIVE' } });
      await tx.refreshToken.updateMany({ where: { userId }, data: { revokedAt: new Date() } });
      pending = refresh(token).then((res) => res);
      await new Promise((resolve) => setTimeout(resolve, 300));
    });

    expect((await pending!).status).toBe(401);
    expect(await activeCount()).toBe(0);
  });
});
