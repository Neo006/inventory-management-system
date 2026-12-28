import { EntityStatus, Prisma, UserRole } from '@prisma/client';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../app';
import { signAccessToken } from '../auth/auth.tokens';
import type { LockedProduct, ProductWriter } from './products.repository';
import type { ProductDetails } from './products.types';

// In-memory stand-ins for the repositories; catalog.integration.test.ts covers the real ones.
const db = vi.hoisted(() => ({
  role: 'ADMIN' as UserRole,
  active: true,
  current: null as LockedProduct | null,
  categories: {} as Record<string, EntityStatus>,
  suppliers: {} as Record<string, EntityStatus>,
  queries: [] as unknown[],
  writes: [] as object[],
  failWith: undefined as string | undefined,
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

vi.mock('./products.repository', () => {
  const fail = () => {
    if (!db.failWith) return;
    throw new Prisma.PrismaClientKnownRequestError('secret database detail', {
      code: db.failWith,
      clientVersion: 'test',
    });
  };
  const write = async (data: object) => {
    fail();
    db.writes.push(data);
    return { id: 'x' } as ProductDetails;
  };
  return {
    findProductsRepository: async (...args: unknown[]) => {
      db.queries.push(args);
      return { items: [], totalItems: 41 };
    },
    findProductByIdRepository: async () => (db.current ? ({ id: 'x' } as ProductDetails) : null),
    softDeleteProductRepository: async (id: string) => {
      fail();
      db.writes.push({ deleted: id });
      return { id, status: 'DELETED', deletedAt: new Date() };
    },
    withProductTransactionRepository: async (
      work: (products: ProductWriter) => Promise<unknown>,
    ) =>
      work({
        lockProduct: async () => db.current,
        lockCategoryStatus: async (id) => db.categories[id] ?? null,
        lockSupplierStatus: async (id) => db.suppliers[id] ?? null,
        create: write,
        update: (_id, data) => write(data),
      }),
  };
});

const BASE = '/api/v1/products';
const uuid = (c: string) => `${c.repeat(8)}-1111-4111-8111-111111111111`;
const ID = uuid('a');
const CATEGORY = uuid('b');
const INACTIVE_CATEGORY = uuid('c');
const SUPPLIER = uuid('d');
const INACTIVE_SUPPLIER = uuid('e');
const UNKNOWN = uuid('f');

const valid = {
  name: 'Wireless Mouse',
  sku: 'WM-001',
  categoryId: CATEGORY,
  costPrice: '5000.00',
  sellingPrice: '7500.5',
};

const app = createApp();

type Method = 'get' | 'post' | 'patch' | 'delete';
const call = (method: Method, path = '', body?: object) => {
  const req = request(app)
    [method](`${BASE}${path}`)
    .set('Authorization', `Bearer ${signAccessToken(ID)}`);
  return body ? req.send(body) : req;
};

beforeEach(() => {
  db.role = 'ADMIN';
  db.active = true;
  db.current = { status: 'ACTIVE', categoryId: CATEGORY, supplierId: null };
  db.categories = { [CATEGORY]: 'ACTIVE', [INACTIVE_CATEGORY]: 'INACTIVE' };
  db.suppliers = { [SUPPLIER]: 'ACTIVE', [INACTIVE_SUPPLIER]: 'INACTIVE' };
  db.queries = [];
  db.writes = [];
  db.failWith = undefined;
});

const endpoints: [Method, string, object | undefined, number, UserRole[]][] = [
  ['get', '', undefined, 200, ['ADMIN', 'MANAGER', 'EMPLOYEE']],
  ['get', `/${ID}`, undefined, 200, ['ADMIN', 'MANAGER', 'EMPLOYEE']],
  ['post', '', valid, 201, ['ADMIN', 'MANAGER']],
  ['patch', `/${ID}`, { status: 'INACTIVE' }, 200, ['ADMIN', 'MANAGER']],
  ['delete', `/${ID}`, undefined, 200, ['ADMIN', 'MANAGER']],
];

describe('product permissions', () => {
  it.each(endpoints)('%s %s', async (method, path, body, status, allowed) => {
    for (const role of ['ADMIN', 'MANAGER', 'EMPLOYEE'] as const) {
      db.role = role;
      db.writes = [];
      const res = await call(method, path, body);
      expect(res.status, role).toBe(allowed.includes(role) ? status : 403);
      if (!allowed.includes(role)) expect(db.writes).toEqual([]);
    }
  });

  it.each(endpoints)('%s %s requires authentication', async (method, path) => {
    expect((await request(app)[method](`${BASE}${path}`)).status).toBe(401);
  });
});

describe('inactive users', () => {
  it.each(endpoints)('cannot use %s %s', async (method, path, body) => {
    db.active = false;
    expect((await call(method, path, body)).body.error.code).toBe('ACCOUNT_INACTIVE');
    expect(db.writes).toEqual([]);
  });
});

describe('product lists', () => {
  it('defaults to the newest first', async () => {
    const res = await call('get');

    expect(res.body.data.pagination).toEqual({ page: 1, limit: 20, totalItems: 41, totalPages: 3 });
    expect(db.queries).toEqual([
      [{}, { sortBy: 'createdAt', sortOrder: 'desc', lang: 'en' }, 0, 20],
    ]);
  });

  it('passes search, filters, sorting and paging on', async () => {
    await call(
      'get',
      `?search=wm&categoryId=${CATEGORY.toUpperCase()}&supplierId=${SUPPLIER}` +
        '&status=INACTIVE&sortBy=costPrice&sortOrder=asc&page=3&limit=10',
    );

    expect(db.queries).toEqual([
      [
        { search: 'wm', categoryId: CATEGORY, supplierId: SUPPLIER, status: 'INACTIVE' },
        { sortBy: 'costPrice', sortOrder: 'asc', lang: 'en' },
        20,
        10,
      ],
    ]);
  });

  it.each(['en', 'hy', 'ru'])('passes the language %s on for the name order', async (lang) => {
    await call('get', `?sortBy=name&lang=${lang}`);
    expect(db.queries).toEqual([[{}, { sortBy: 'name', sortOrder: 'desc', lang }, 0, 20]]);
  });

  it.each([
    'lang=de',
    'lang=',
    'lang=hy&lang=ru',
    'status=DELETED',
    'sortBy=quantity',
    'sortBy=deletedAt',
    'sortOrder=up',
    'categoryId=1',
    'supplierId=',
    'limit=101',
    'includeDeleted=true',
    'status=ACTIVE&status=INACTIVE',
  ])('rejects the query %s', async (query) => {
    expect((await call('get', `?${query}`)).status).toBe(400);
    expect(db.queries).toEqual([]);
  });
});

describe('product input', () => {
  it('trims translations and stores blank or null ones as none', async () => {
    const res = await call('post', '', {
      ...valid,
      nameHy: '  Մկնիկ ',
      nameRu: '   ',
      descriptionHy: null,
      descriptionRu: ' Описание ',
    });

    expect(res.status).toBe(201);
    expect(db.writes).toEqual([
      { ...valid, nameHy: 'Մկնիկ', nameRu: null, descriptionHy: null, descriptionRu: 'Описание' },
    ]);
  });

  it('writes only the translations an update sends', async () => {
    await call('patch', `/${ID}`, { nameHy: '  ' });
    await call('patch', `/${ID}`, { nameRu: ' Мышь ', descriptionRu: null });
    expect(db.writes).toEqual([{ nameHy: null }, { nameRu: 'Мышь', descriptionRu: null }]);
  });

  it.each([
    { nameHy: 'a'.repeat(201) },
    { nameRu: '\u200b' },
    { nameRu: 5 },
    { descriptionHy: 'a'.repeat(2001) },
    { descriptionRu: 'a\u0000b' },
  ])('rejects the translation %j', async (translation) => {
    for (const res of [
      await call('post', '', { ...valid, ...translation }),
      await call('patch', `/${ID}`, translation),
    ]) {
      expect(res.status).toBe(400);
      expect(res.body.error.details[0].field).toBe(Object.keys(translation)[0]);
    }
    expect(db.writes).toEqual([]);
  });

  it('keeps prices as strings and leaves quantity to stock operations', async () => {
    await call('post', '', valid);
    expect(db.writes).toEqual([valid]);
  });

  it.each(['0', '0.1', '12.34', '999999999999.99'])('accepts the price %s', async (costPrice) => {
    expect((await call('post', '', { ...valid, costPrice })).status).toBe(201);
    expect(db.writes).toEqual([{ ...valid, costPrice }]);
  });

  it.each([5000, '-1', '-0', '1.234', '1000000000000', '1e3', '1,5', '.5', '5.', ' 5', 'NaN', '', null])(
    'rejects the price %j',
    async (price) => {
      expect((await call('post', '', { ...valid, costPrice: price })).status).toBe(400);
      expect((await call('patch', `/${ID}`, { sellingPrice: price })).status).toBe(400);
      expect(db.writes).toEqual([]);
    },
  );

  it.each([0, 2_147_483_647])('accepts a minimum stock of %d', async (minimumStock) => {
    expect((await call('post', '', { ...valid, minimumStock })).status).toBe(201);
  });

  it.each([-1, 1.5, 2_147_483_648, '5', null])('rejects a minimum stock of %j', async (value) => {
    expect((await call('post', '', { ...valid, minimumStock: value })).status).toBe(400);
  });

  it.each([
    ['a short one', 'Optical mouse', 'Optical mouse'],
    ['exactly 2000 characters', 'a'.repeat(2000), 'a'.repeat(2000)],
    ['2000 characters of two code units each', '\u{1F5B1}'.repeat(2000), '\u{1F5B1}'.repeat(2000)],
    ['2000 characters once trimmed', `  ${'a'.repeat(2000)}  `, 'a'.repeat(2000)],
  ])('accepts a description: %s', async (_label, description, stored) => {
    expect((await call('post', '', { ...valid, description })).status).toBe(201);
    expect((await call('patch', `/${ID}`, { description })).status).toBe(200);
    expect(db.writes).toEqual([{ ...valid, description: stored }, { description: stored }]);
  });

  it.each(['a'.repeat(2001), '\u{1F5B1}'.repeat(2001)])(
    'rejects a description over 2000 characters',
    async (description) => {
      for (const res of [
        await call('post', '', { ...valid, description }),
        await call('patch', `/${ID}`, { description }),
      ]) {
        expect(res.status).toBe(400);
        expect(res.body.error.details).toEqual([
          { field: 'description', message: 'Must be at most 2000 characters' },
        ]);
      }
      expect(db.writes).toEqual([]);
    },
  );

  it.each(['name', 'sku', 'categoryId', 'costPrice', 'sellingPrice'] as const)(
    'requires %s on creation',
    async (field) => {
      const { [field]: _omitted, ...body } = valid;
      expect((await call('post', '', body)).status).toBe(400);
    },
  );

  it.each([
    { quantity: 5 },
    { inventoryBalance: { quantity: 5 } },
    { deletedAt: null },
    { id: ID },
    { status: 'DELETED' },
    { categoryId: null },
    { name: ' ' },
    { sku: 'a'.repeat(101) },
    { name: 'a'.repeat(201) },
  ])('rejects %j on creation and update', async (extra) => {
    expect((await call('post', '', { ...valid, ...extra })).status).toBe(400);
    expect((await call('patch', `/${ID}`, extra)).status).toBe(400);
    expect(db.writes).toEqual([]);
  });

  it('does not let a new product choose its status', async () => {
    expect((await call('post', '', { ...valid, status: 'INACTIVE' })).status).toBe(400);
  });

  it('requires at least one field on update', async () => {
    expect((await call('patch', `/${ID}`, {})).status).toBe(400);
  });
});

describe('product references', () => {
  it.each([
    [{ categoryId: UNKNOWN }, 404, 'RESOURCE_NOT_FOUND'],
    [{ categoryId: INACTIVE_CATEGORY }, 409, 'INVALID_OPERATION'],
    [{ supplierId: UNKNOWN }, 404, 'RESOURCE_NOT_FOUND'],
    [{ supplierId: INACTIVE_SUPPLIER }, 409, 'INVALID_OPERATION'],
  ])('refuses to assign %j', async (reference, status, code) => {
    for (const res of [
      await call('post', '', { ...valid, ...reference }),
      await call('patch', `/${ID}`, reference),
    ]) {
      expect(res.status).toBe(status);
      expect(res.body.error.code).toBe(code);
    }
    expect(db.writes).toEqual([]);
  });

  it('lets a product keep references that were deactivated later', async () => {
    db.current = { status: 'ACTIVE', categoryId: INACTIVE_CATEGORY, supplierId: INACTIVE_SUPPLIER };
    const body = { categoryId: INACTIVE_CATEGORY, supplierId: INACTIVE_SUPPLIER, name: 'Renamed' };

    expect((await call('patch', `/${ID}`, body)).status).toBe(200);
  });

  it('removes a supplier with null', async () => {
    expect((await call('patch', `/${ID}`, { supplierId: null })).status).toBe(200);
    expect(db.writes).toEqual([{ supplierId: null }]);
  });

  it.each([null, 'DELETED'] as const)('treats a product in state %s as absent', async (state) => {
    db.current = state && { status: state, categoryId: CATEGORY, supplierId: null };
    const res = await call('patch', `/${ID}`, { name: 'x' });

    expect(res.status).toBe(404);
    expect(db.writes).toEqual([]);
  });

  it.each([
    ['post', '', 'P2002', 409, 'DUPLICATE_RESOURCE'],
    ['patch', `/${ID}`, 'P2002', 409, 'DUPLICATE_RESOURCE'],
    ['delete', `/${ID}`, 'P2025', 404, 'RESOURCE_NOT_FOUND'],
  ] as const)('maps %s %s failing with %s', async (method, path, code, status, errorCode) => {
    db.failWith = code;
    const res = await call(method, path, method === 'delete' ? undefined : valid);
    expect(res.status).toBe(status);
    expect(res.body.error.code).toBe(errorCode);
    expect(res.text).not.toContain('secret');
    if (code === 'P2002') {
      expect(res.body.error.details).toEqual([
        { field: 'sku', message: 'This SKU is already taken.' },
      ]);
    }
  });
});
