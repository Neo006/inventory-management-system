import type { UserRole } from '@prisma/client';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../app';
import { signAccessToken } from '../auth/auth.tokens';

// In-memory stand-ins for the repository; dashboard.integration.test.ts covers the real one.
const db = vi.hoisted(() => ({
  role: 'ADMIN' as UserRole,
  active: true,
  fail: false,
  calls: [] as unknown[][],
}));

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

vi.mock('./dashboard.repository', () => {
  const stub =
    (name: string, result: unknown) =>
    async (...args: unknown[]) => {
      db.calls.push([name, ...args]);
      if (db.fail) throw new Error('secret connection string');
      return result;
    };
  return {
    getOverviewRepository: stub('overview', { totalProducts: 0 }),
    findLowStockProductsRepository: stub('low', { items: [], totalItems: 0 }),
    findOutOfStockProductsRepository: stub('out', { items: [], totalItems: 41 }),
    findRecentMovementsRepository: stub('recent', []),
    sumMovementQuantitiesRepository: stub('sum', { stockIn: 250, stockOut: 180 }),
  };
});

const app = createApp();
const BASE = '/api/v1/dashboard';
const PATHS = ['overview', 'low-stock', 'out-of-stock', 'recent-movements', 'stock-statistics'];

const get = (path: string) =>
  request(app)
    .get(`${BASE}/${path}`)
    .set('Authorization', `Bearer ${signAccessToken('aaaaaaaa-1111-4111-8111-111111111111')}`);

beforeEach(() => {
  db.role = 'ADMIN';
  db.active = true;
  db.fail = false;
  db.calls = [];
});

describe.each(PATHS)('GET /dashboard/%s', (path) => {
  it.each(['ADMIN', 'MANAGER', 'EMPLOYEE'] as const)('is allowed for %s', async (role) => {
    db.role = role;
    const res = await get(path);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('requires a valid token', async () => {
    for (const authorization of ['', 'Bearer nonsense']) {
      const res = await request(app).get(`${BASE}/${path}`).set('Authorization', authorization);

      expect([res.status, res.body.error.code]).toEqual([401, 'UNAUTHORIZED']);
      expect(res.headers['cache-control']).toBe('no-store');
    }
    expect(db.calls).toEqual([]);
  });

  it('rejects an inactive user', async () => {
    db.active = false;
    const res = await get(path);

    expect([res.status, res.body.error.code]).toEqual([403, 'ACCOUNT_INACTIVE']);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(db.calls).toEqual([]);
  });

  it('rejects an unknown query parameter', async () => {
    const res = await get(`${path}?sortBy=name`);

    expect([res.status, res.body.error.code]).toEqual([400, 'VALIDATION_ERROR']);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(db.calls).toEqual([]);
  });

  it('hides the cause of an unexpected error', async () => {
    db.fail = true;
    vi.spyOn(console, 'error').mockImplementationOnce(() => {});
    const res = await get(path);

    expect(res.status).toBe(500);
    expect(res.text).not.toContain('secret');
    expect(res.headers['cache-control']).toBe('no-store');
  });
});

describe('dashboard queries', () => {
  it.each([
    ['low-stock', ['low', 'en', 0, 20]],
    ['low-stock?page=3&limit=5', ['low', 'en', 10, 5]],
    ['out-of-stock?limit=100', ['out', 'en', 0, 100]],
    ['out-of-stock?page=1000000', ['out', 'en', 19999980, 20]],
    ['low-stock?lang=hy', ['low', 'hy', 0, 20]],
    ['out-of-stock?lang=ru', ['out', 'ru', 0, 20]],
    ['recent-movements', ['recent', 10]],
    ['recent-movements?limit=100', ['recent', 100]],
    [
      'stock-statistics?from=2028-02-28&to=2028-02-29',
      ['sum', new Date('2028-02-28T00:00:00.000Z'), new Date('2028-03-01T00:00:00.000Z')],
    ],
    [
      'stock-statistics?from=9999-12-31&to=9999-12-31',
      ['sum', new Date('9999-12-31T00:00:00.000Z'), undefined],
    ],
  ])('reads %s', async (path, call) => {
    expect((await get(path)).status).toBe(200);
    expect(db.calls).toEqual([call]);
  });

  it('returns the documented pagination shape, also past the last page', async () => {
    const res = await get('out-of-stock?page=9');

    expect(res.body.data).toEqual({
      items: [],
      pagination: { page: 9, limit: 20, totalItems: 41, totalPages: 3 },
    });
  });

  it('reads the current UTC month when no dates are given', async () => {
    // Only the clock: the server's timers must keep running.
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2028-02-15T12:00:00.000Z') });
    try {
      const res = await get('stock-statistics');

      expect(res.body.data.period).toEqual({ from: '2028-02-01', to: '2028-02-29' });
      expect(db.calls).toEqual([
        ['sum', new Date('2028-02-01T00:00:00.000Z'), new Date('2028-03-01T00:00:00.000Z')],
      ]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('returns the dates used for the statistics', async () => {
    const res = await get('stock-statistics?from=2026-11-01&to=2026-11-30');

    expect(res.body.data).toEqual({
      stockIn: 250,
      stockOut: 180,
      period: { from: '2026-11-01', to: '2026-11-30' },
    });
  });

  it.each([
    'low-stock?page=0',
    'low-stock?page=1000001',
    'low-stock?limit=101',
    'low-stock?limit=1.5',
    'low-stock?page=1&page=2',
    'low-stock?search=a',
    'low-stock?lang=de',
    'out-of-stock?lang=',
    // The lists have one fixed order each: there is no direction to choose.
    'low-stock?sortOrder=desc',
    'out-of-stock?sortOrder=desc',
    'recent-movements?lang=hy',
    'out-of-stock?page=-1',
    'out-of-stock?limit=',
    'out-of-stock?limit=1&limit=2',
    'recent-movements?limit=0',
    'recent-movements?limit=101',
    'recent-movements?page=1',
    'stock-statistics?from=2026-2-01',
    'stock-statistics?from=2026-02-29',
    'stock-statistics?to=2026-13-01',
    'stock-statistics?from=2026-12-01T00:00:00Z',
    'stock-statistics?to=',
    'stock-statistics?from=2026-12-02&to=2026-12-01',
    'stock-statistics?from=2026-12-01&from=2026-12-02',
  ])('rejects %s', async (path) => {
    const res = await get(path);

    expect([res.status, res.body.error.code]).toEqual([400, 'VALIDATION_ERROR']);
    expect(db.calls).toEqual([]);
  });
});
