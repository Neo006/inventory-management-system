import type { EntityStatus, ProductStatus, UserRole } from '@prisma/client';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../app';
import { signAccessToken } from '../auth/auth.tokens';
import type { StockWriter } from './stock.repository';

// In-memory stand-ins for the repository; stock.integration.test.ts covers the real one.
const db = vi.hoisted(() => ({
  role: 'ADMIN' as UserRole,
  active: true,
  productStatus: 'ACTIVE' as ProductStatus | null,
  supplierStatus: 'ACTIVE' as EntityStatus | null,
  quantity: 10,
  moved: false,
  original: null as { productId: string; type: 'IN' | 'OUT'; quantity: number } | null,
  corrected: false,
  writes: [] as object[],
  queries: [] as { filter: object; lang: string; skip: number; take: number }[],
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

vi.mock('./stock.repository', () => ({
  findBalancesRepository: async (filter: object, lang: string, skip: number, take: number) => {
    db.queries.push({ filter, lang, skip, take });
    return { items: [], totalItems: 0 };
  },
  withStockTransactionRepository: async (work: (s: StockWriter) => Promise<unknown>) =>
    work({
      lockProductStatus: async () => db.productStatus,
      lockSupplierStatus: async () => db.supplierStatus,
      lockBalance: async () => db.quantity,
      hasMovements: async () => db.moved,
      findMovement: async () => db.original,
      hasCorrection: async () => db.corrected,
      updateBalance: async (productId, quantity) => {
        db.writes.push({ balance: productId, quantity });
      },
      createMovement: async (data) => {
        db.writes.push(data);
        return {
          id: 'movement',
          productId: data.productId,
          type: data.type,
          quantity: data.quantity,
          previousStock: data.previousStock,
          newStock: data.newStock,
          reason: data.reason,
          createdAt: new Date('2026-12-01T10:30:00.000Z'),
        };
      },
    }),
}));

const PRODUCT = 'aaaaaaaa-1111-4111-8111-111111111111';
const SUPPLIER = 'bbbbbbbb-1111-4111-8111-111111111111';
const USER = 'cccccccc-1111-4111-8111-111111111111';

const app = createApp();

const send = (direction: 'in' | 'out', body: object) =>
  request(app)
    .post(`/api/v1/stock/${direction}`)
    .set('Authorization', `Bearer ${signAccessToken(USER)}`)
    .send(body);

const stockIn = { productId: PRODUCT, quantity: 4, reason: 'PURCHASE' };
const stockOut = { productId: PRODUCT, quantity: 4, reason: 'DAMAGED' };
const operations = [
  ['in', stockIn],
  ['out', stockOut],
] as const;

beforeEach(() => {
  db.role = 'ADMIN';
  db.active = true;
  db.productStatus = 'ACTIVE';
  db.supplierStatus = 'ACTIVE';
  db.quantity = 10;
  db.moved = false;
  db.original = { productId: PRODUCT, type: 'IN', quantity: 4 };
  db.corrected = false;
  db.writes = [];
  db.queries = [];
});

describe.each(operations)('POST /stock/%s', (direction, body) => {
  it.each(['ADMIN', 'MANAGER', 'EMPLOYEE'] as const)('is allowed for %s', async (role) => {
    db.role = role;
    const res = await send(direction, body);

    expect(res.status).toBe(201);
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('requires an active, signed-in user', async () => {
    const anonymous = await request(app).post(`/api/v1/stock/${direction}`).send(body);
    expect(anonymous.status).toBe(401);
    db.active = false;
    expect((await send(direction, body)).body.error.code).toBe('ACCOUNT_INACTIVE');
    expect(db.writes).toEqual([]);
  });

  it.each([
    { productId: undefined },
    { productId: 'not-a-uuid' },
    { quantity: undefined },
    { quantity: 0 },
    { quantity: -1 },
    { quantity: 1.5 },
    { quantity: '4' },
    { quantity: 2_147_483_648 },
    { reason: undefined },
    { reason: 'GIFT' },
    { reference: 'a'.repeat(151) },
    { notes: 'a\u0000b' },
    { notes: 'a'.repeat(2001) },
    { userId: USER },
    { previousStock: 100 },
    { correctsMovementId: PRODUCT },
  ])('rejects %j', async (change) => {
    const res = await send(direction, { ...body, ...change });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(db.writes).toEqual([]);
  });

  it.each([
    [null, 404, 'RESOURCE_NOT_FOUND'],
    ['DELETED', 404, 'RESOURCE_NOT_FOUND'],
    ['INACTIVE', 409, 'INVALID_OPERATION'],
  ] as const)('refuses a product with status %s', async (status, http, code) => {
    db.productStatus = status;
    const res = await send(direction, body);

    expect([res.status, res.body.error.code]).toEqual([http, code]);
    expect(db.writes).toEqual([]);
  });
});

describe.each(operations)('POST /stock/%s notes', (direction, body) => {
  // Characters are counted after trimming, so an emoji counts once.
  it.each(['a'.repeat(2000), '\u{1F4E6}'.repeat(2000), `  ${'a'.repeat(2000)}  `])(
    'accepts 2000 characters',
    async (notes) => {
      expect((await send(direction, { ...body, notes })).status).toBe(201);
    },
  );
});

describe('stock in', () => {
  it('returns the documented shape and records the signed-in user', async () => {
    const res = await send('in', {
      ...stockIn,
      supplierId: SUPPLIER.toUpperCase(),
      reference: ' INV-1 ',
      notes: '  ',
    });

    expect(res.body).toEqual({
      success: true,
      data: {
        movement: {
          id: 'movement',
          productId: PRODUCT,
          type: 'IN',
          quantity: 4,
          previousStock: 10,
          newStock: 14,
          reason: 'PURCHASE',
          createdAt: '2026-12-01T10:30:00.000Z',
        },
        balance: { productId: PRODUCT, quantity: 14 },
      },
    });
    expect(db.writes).toEqual([
      { balance: PRODUCT, quantity: 14 },
      {
        productId: PRODUCT,
        userId: USER,
        type: 'IN',
        quantity: 4,
        previousStock: 10,
        newStock: 14,
        reason: 'PURCHASE',
        supplierId: SUPPLIER,
        reference: 'INV-1',
        notes: null,
      },
    ]);
  });

  it.each([
    [null, 404, 'RESOURCE_NOT_FOUND'],
    ['INACTIVE', 409, 'INVALID_OPERATION'],
  ] as const)('refuses a supplier with status %s', async (status, http, code) => {
    db.supplierStatus = status;
    const res = await send('in', { ...stockIn, supplierId: SUPPLIER });

    expect([res.status, res.body.error.code]).toEqual([http, code]);
    expect(db.writes).toEqual([]);
  });

  it('allows initial stock only before any movement', async () => {
    const initial = { ...stockIn, reason: 'INITIAL_STOCK' };
    expect((await send('in', initial)).status).toBe(201);

    db.moved = true;
    db.writes = [];
    expect((await send('in', initial)).body.error.code).toBe('INVALID_OPERATION');
    expect(db.writes).toEqual([]);
  });

  it('accepts a result of exactly the largest storable quantity', async () => {
    db.quantity = 2_147_483_643;
    const res = await send('in', stockIn);
    expect(res.body.data.balance.quantity).toBe(2_147_483_647);
  });

  it('refuses a result above the largest storable quantity', async () => {
    db.quantity = 2_147_483_644;
    const res = await send('in', stockIn);

    expect([res.status, res.body.error.code]).toEqual([409, 'INVALID_OPERATION']);
    expect(db.writes).toEqual([]);
  });
});

describe('stock out', () => {
  it('may empty the stock', async () => {
    const res = await send('out', { ...stockOut, quantity: 10 });
    expect(res.body.data.balance).toEqual({ productId: PRODUCT, quantity: 0 });
  });

  it('refuses more than is available', async () => {
    const res = await send('out', { ...stockOut, quantity: 11 });

    expect(res.status).toBe(409);
    expect(res.body.error).toEqual({
      code: 'INSUFFICIENT_STOCK',
      message: 'Insufficient stock for this operation.',
    });
    expect(db.writes).toEqual([]);
  });

  it.each([{ supplierId: SUPPLIER }, { reason: 'PURCHASE' }])('rejects %j', async (change) => {
    expect((await send('out', { ...stockOut, ...change })).status).toBe(400);
    expect(db.writes).toEqual([]);
  });
});

describe('GET /stock/balances', () => {
  const get = (query = '') =>
    request(app)
      .get(`/api/v1/stock/balances${query}`)
      .set('Authorization', `Bearer ${signAccessToken(USER)}`);

  it.each(['ADMIN', 'MANAGER', 'EMPLOYEE'] as const)('is allowed for %s', async (role) => {
    db.role = role;
    const res = await get();

    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body.data).toEqual({
      items: [],
      pagination: { page: 1, limit: 20, totalItems: 0, totalPages: 0 },
    });
  });

  it('requires an active, signed-in user', async () => {
    expect((await request(app).get('/api/v1/stock/balances')).status).toBe(401);
    db.active = false;
    expect((await get()).body.error.code).toBe('ACCOUNT_INACTIVE');
    expect(db.queries).toEqual([]);
  });

  it('passes the filters on', async () => {
    await get(`?page=2&limit=5&productId=${PRODUCT}&categoryId=${SUPPLIER}&search=%20wm%20`);

    expect(db.queries).toEqual([
      {
        filter: { productId: PRODUCT, categoryId: SUPPLIER, search: 'wm' },
        lang: 'en',
        skip: 5,
        take: 5,
      },
    ]);
  });

  it('passes the language on for the order', async () => {
    await get('?lang=ru');
    expect(db.queries).toEqual([{ filter: {}, lang: 'ru', skip: 0, take: 20 }]);
  });

  it.each(['page=0', 'limit=101', 'productId=1', 'categoryId=x', 'status=ACTIVE', 'sortBy=name', 'lang=de'])(
    'rejects the query %s',
    async (query) => {
      expect((await get(`?${query}`)).status).toBe(400);
      expect(db.queries).toEqual([]);
    },
  );
});

describe('POST /api/v1/stock/history/:id/correction', () => {
  const ORIGINAL = 'dddddddd-1111-4111-8111-111111111111';

  const correct = (body: object = { reason: 'OTHER' }, id = ORIGINAL) =>
    request(app)
      .post(`/api/v1/stock/history/${id}/correction`)
      .set('Authorization', `Bearer ${signAccessToken(USER)}`)
      .send(body);

  it.each([
    ['IN', 'OUT', 6],
    ['OUT', 'IN', 14],
  ] as const)('reverses an %s movement with an %s one', async (original, type, newStock) => {
    db.original = { productId: PRODUCT, type: original, quantity: 4 };

    const res = await correct({ reason: 'OTHER', notes: ' Wrong count ' });

    expect(res.status).toBe(201);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body.data).toEqual({
      movement: expect.objectContaining({
        type,
        quantity: 4,
        previousStock: 10,
        newStock,
        correctsMovementId: ORIGINAL,
      }),
    });
    expect(db.writes).toEqual([
      { balance: PRODUCT, quantity: newStock },
      expect.objectContaining({
        userId: USER,
        notes: 'Wrong count',
        correctsMovementId: ORIGINAL,
      }),
    ]);
  });

  it.each(['MANAGER', 'EMPLOYEE'] as const)('is forbidden to %s', async (role) => {
    db.role = role;

    const res = await correct();

    expect(res.status).toBe(403);
    expect(db.writes).toEqual([]);
  });

  it('requires authentication', async () => {
    const res = await request(app)
      .post(`/api/v1/stock/history/${ORIGINAL}/correction`)
      .send({ reason: 'OTHER' });

    expect(res.status).toBe(401);
  });

  it.each([
    ['no reason', {}],
    ['an unknown reason', { reason: 'MISTAKE' }],
    ['a quantity', { reason: 'OTHER', quantity: 1 }],
    ['a type', { reason: 'OTHER', type: 'IN' }],
    ['long notes', { reason: 'OTHER', notes: 'x'.repeat(2001) }],
    ['a reason for the other direction', { reason: 'PURCHASE' }],
  ])('rejects %s', async (_name, body) => {
    const res = await correct(body);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(db.writes).toEqual([]);
  });

  it('rejects an invalid movement id', async () => {
    const res = await correct({ reason: 'OTHER' }, 'not-a-uuid');

    expect(res.status).toBe(400);
  });

  it.each([
    ['an unknown movement', () => (db.original = null), 404, 'RESOURCE_NOT_FOUND'],
    ['a corrected movement', () => (db.corrected = true), 409, 'INVALID_OPERATION'],
    ['an inactive product', () => (db.productStatus = 'INACTIVE'), 409, 'INVALID_OPERATION'],
    ['a deleted product', () => (db.productStatus = 'DELETED'), 404, 'RESOURCE_NOT_FOUND'],
    ['too little stock', () => (db.quantity = 3), 409, 'INSUFFICIENT_STOCK'],
  ])('refuses %s', async (_name, arrange, status, code) => {
    arrange();

    const res = await correct();

    expect([res.status, res.body.error.code]).toEqual([status, code]);
    expect(db.writes).toEqual([]);
  });
});
