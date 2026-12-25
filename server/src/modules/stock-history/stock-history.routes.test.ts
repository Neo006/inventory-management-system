import type { UserRole } from '@prisma/client';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../app';
import { signAccessToken } from '../auth/auth.tokens';

// In-memory stand-ins for the repository; stock-history.integration.test.ts covers the real one.
const db = vi.hoisted(() => ({
  role: 'ADMIN' as UserRole,
  active: true,
  queries: [] as { filter: object; skip: number; take: number }[],
  reads: [] as string[],
}));

const ID = 'aaaaaaaa-1111-4111-8111-111111111111';
const OTHER_ID = 'bbbbbbbb-1111-4111-8111-111111111111';

vi.mock('../auth/auth.repository', () => ({
  findUserByIdRepository: async (id: string) => ({
    id,
    firstName: 'Test',
    lastName: 'User',
    email: 'user@test.local',
    role: db.role,
    status: db.active ? 'ACTIVE' : 'INACTIVE',
  }),
}));

vi.mock('./stock-history.repository', () => ({
  findStockMovementsRepository: async (filter: object, skip: number, take: number) => {
    db.queries.push({ filter, skip, take });
    return { items: [{ id: ID }], totalItems: 41 };
  },
  findStockMovementByIdRepository: async (id: string) => {
    db.reads.push(id);
    return id === ID ? { id, correctedByMovementId: null } : null;
  },
}));

const app = createApp();
const BASE = '/api/v1/stock/history';

const get = (path = '') =>
  request(app)
    .get(`${BASE}${path}`)
    .set('Authorization', `Bearer ${signAccessToken(OTHER_ID)}`);

beforeEach(() => {
  db.role = 'ADMIN';
  db.active = true;
  db.queries = [];
  db.reads = [];
});

describe.each(['', `/${ID}`])('GET /stock/history%s', (path) => {
  it.each(['ADMIN', 'MANAGER', 'EMPLOYEE'] as const)('is allowed for %s', async (role) => {
    db.role = role;
    const res = await get(path);

    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('requires an active, signed-in user', async () => {
    const anonymous = await request(app).get(`${BASE}${path}`);
    expect(anonymous.status).toBe(401);
    expect(anonymous.headers['cache-control']).toBe('no-store');
    db.active = false;
    expect((await get(path)).body.error.code).toBe('ACCOUNT_INACTIVE');
    expect([...db.queries, ...db.reads]).toEqual([]);
  });
});

describe('history list', () => {
  it('uses the default page and the documented pagination shape', async () => {
    const res = await get();

    expect(res.body).toEqual({
      success: true,
      data: {
        items: [{ id: ID }],
        pagination: { page: 1, limit: 20, totalItems: 41, totalPages: 3 },
      },
    });
    expect(db.queries).toEqual([{ filter: {}, skip: 0, take: 20 }]);
  });

  it('passes every filter on, with whole UTC days for the dates', async () => {
    await get(
      `?page=3&limit=5&productId=${ID.toUpperCase()}&userId=${OTHER_ID}&type=OUT&reason=LOST` +
        '&search=%20mouse%20&from=2028-02-28&to=2028-02-29',
    );

    expect(db.queries).toEqual([
      {
        filter: {
          productId: ID,
          userId: OTHER_ID,
          type: 'OUT',
          reason: 'LOST',
          search: 'mouse',
          createdFrom: new Date('2028-02-28T00:00:00.000Z'),
          createdBefore: new Date('2028-03-01T00:00:00.000Z'),
        },
        skip: 10,
        take: 5,
      },
    ]);
  });

  it('accepts a range of one day', async () => {
    expect((await get('?from=2026-12-01&to=2026-12-01')).status).toBe(200);
  });

  it.each([
    'page=0',
    'limit=101',
    'productId=1',
    'userId=me',
    'type=in',
    'reason=GIFT',
    'from=2026-2-01',
    'from=2026-02-29',
    'to=2026-13-01',
    'from=2026-12-01T00:00:00Z',
    'to=',
    'from=2026-12-02&to=2026-12-01',
    'from=2026-12-01&from=2026-12-02',
    'sortBy=createdAt',
    'search=%00',
  ])('rejects the query %s', async (query) => {
    const res = await get(`?${query}`);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.headers['cache-control']).toBe('no-store');
    expect(db.queries).toEqual([]);
  });
});

describe('history detail', () => {
  it('returns 404 for an unknown movement', async () => {
    const res = await get(`/${OTHER_ID}`);

    expect([res.status, res.body.error.code]).toEqual([404, 'RESOURCE_NOT_FOUND']);
  });

  it('rejects an id that is not a UUID', async () => {
    expect((await get('/abc')).status).toBe(400);
    expect(db.reads).toEqual([]);
  });

  it('has no correction endpoint yet', async () => {
    const res = await request(app)
      .post(`${BASE}/${ID}/correction`)
      .set('Authorization', `Bearer ${signAccessToken(OTHER_ID)}`)
      .send({ reason: 'OTHER' });

    expect(res.status).toBe(404);
  });
});
