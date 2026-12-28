import { Prisma, UserRole } from '@prisma/client';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../app';
import { signAccessToken } from '../auth/auth.tokens';
import type { CategoryRemover } from './categories.repository';
import type { CategoryDetails } from './categories.types';

// In-memory stand-ins for the repositories; catalog.integration.test.ts covers the real ones.
const db = vi.hoisted(() => ({
  role: 'ADMIN' as UserRole,
  active: true,
  categories: [] as CategoryDetails[],
  queries: [] as { filter: object; skip: number; take: number }[],
  writes: [] as object[],
  failWith: undefined as string | undefined,
  productCount: 0,
  taken: null as 'name' | 'nameHy' | 'nameRu' | null,
  lookups: [] as { names: object; excludeId: string | null }[],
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

vi.mock('./categories.repository', () => {
  const fail = () => {
    if (!db.failWith) return;
    throw new Prisma.PrismaClientKnownRequestError('secret database detail', {
      code: db.failWith,
      clientVersion: 'test',
    });
  };
  return {
    findCategoriesRepository: async (filter: object, skip: number, take: number) => {
      db.queries.push({ filter, skip, take });
      return { items: db.categories.slice(skip, skip + take), totalItems: db.categories.length };
    },
    findTakenCategoryNameRepository: async (names: object, excludeId: string | null) => {
      db.lookups.push({ names, excludeId });
      return db.taken;
    },
    findCategoryByIdRepository: async (id: string) =>
      db.categories.find((c) => c.id === id) ?? null,
    createCategoryRepository: async (data: object) => {
      fail();
      db.writes.push(data);
      return { ...db.categories[0]!, ...data };
    },
    updateCategoryRepository: async (_id: string, data: object) => {
      fail();
      db.writes.push(data);
      return { ...db.categories[0]!, ...data };
    },
    withCategoryRemovalRepository: async (work: (c: CategoryRemover) => Promise<unknown>) =>
      work({
        lock: async (id) => db.categories.some((c) => c.id === id),
        countProducts: async () => db.productCount,
        delete: async (id) => {
          db.writes.push({ deleted: id });
        },
      }),
  };
});

const BASE = '/api/v1/categories';
const ID = 'aaaaaaaa-1111-4111-8111-111111111111';
const OTHER_ID = 'bbbbbbbb-1111-4111-8111-111111111111';
const category: CategoryDetails = {
  id: ID,
  name: 'Electronics',
  nameHy: null,
  nameRu: null,
  description: null,
  descriptionHy: null,
  descriptionRu: null,
  status: 'ACTIVE',
  productCount: 0,
};

const app = createApp();

type Method = 'get' | 'post' | 'patch' | 'delete';
const call = (method: Method, path = '', body?: object) => {
  const req = request(app)
    [method](`${BASE}${path}`)
    .set('Authorization', `Bearer ${signAccessToken(OTHER_ID)}`);
  return body ? req.send(body) : req;
};

beforeEach(() => {
  db.role = 'ADMIN';
  db.active = true;
  db.categories = [category];
  db.queries = [];
  db.writes = [];
  db.failWith = undefined;
  db.productCount = 0;
  db.taken = null;
  db.lookups = [];
});

const endpoints: [Method, string, object | undefined, number, UserRole[]][] = [
  ['get', '', undefined, 200, ['ADMIN', 'MANAGER', 'EMPLOYEE']],
  ['get', `/${ID}`, undefined, 200, ['ADMIN', 'MANAGER', 'EMPLOYEE']],
  ['post', '', { name: 'Tools' }, 201, ['ADMIN', 'MANAGER']],
  ['patch', `/${ID}`, { status: 'INACTIVE' }, 200, ['ADMIN', 'MANAGER']],
  ['delete', `/${ID}`, undefined, 200, ['ADMIN']],
];

describe('category permissions', () => {
  it.each(endpoints)('%s %s', async (method, path, body, status, allowed) => {
    for (const role of ['ADMIN', 'MANAGER', 'EMPLOYEE'] as const) {
      db.role = role;
      db.writes = [];
      const res = await call(method, path, body);
      expect(res.status, role).toBe(allowed.includes(role) ? status : 403);
      if (!allowed.includes(role)) expect(db.writes).toEqual([]);
    }
  });

  it.each(endpoints)('%s %s requires an active, signed-in user', async (method, path) => {
    expect((await request(app)[method](`${BASE}${path}`)).status).toBe(401);
    db.active = false;
    expect((await call(method, path)).body.error.code).toBe('ACCOUNT_INACTIVE');
    expect(db.writes).toEqual([]);
  });
});

describe('category requests', () => {
  it('lists with the documented shape and pagination', async () => {
    const res = await call('get', '?page=2&limit=5&search=%20ele%20&status=INACTIVE');

    expect(res.body.data.pagination).toEqual({ page: 2, limit: 5, totalItems: 1, totalPages: 1 });
    expect(db.queries).toEqual([
      { filter: { search: 'ele', status: 'INACTIVE' }, skip: 5, take: 5 },
    ]);
  });

  it.each([
    'page=0',
    'page=1.5',
    'limit=101',
    'status=DELETED',
    'sortBy=name',
    'search=a&search=b',
    'search=%00',
    `search=${'a'.repeat(256)}`,
  ])('rejects the query %s', async (query) => {
    const res = await call('get', `?${query}`);
    expect(res.status).toBe(400);
    expect(db.queries).toEqual([]);
  });

  it('trims input and stores a blank description as none', async () => {
    await call('post', '', { name: '  Tools  ', description: '   ' });
    expect(db.writes).toEqual([{ name: 'Tools', description: null }]);
  });

  it('trims translations and stores blank or null ones as none', async () => {
    await call('post', '', {
      name: 'Tools',
      nameHy: '  Գործիքներ ',
      nameRu: '   ',
      description: null,
      descriptionHy: ' Նկարագրություն ',
      descriptionRu: '',
    });
    expect(db.writes).toEqual([
      {
        name: 'Tools',
        nameHy: 'Գործիքներ',
        nameRu: null,
        description: null,
        descriptionHy: 'Նկարագրություն',
        descriptionRu: null,
      },
    ]);
  });

  it('writes only the fields an update sends', async () => {
    await call('patch', `/${ID}`, { nameRu: ' Инструменты ' });
    await call('patch', `/${ID}`, { nameHy: '  ', descriptionRu: null });
    expect(db.writes).toEqual([
      { nameRu: 'Инструменты' },
      { nameHy: null, descriptionRu: null },
    ]);
  });

  it.each([
    { name: 'Tools', nameHy: 'a'.repeat(151) },
    { name: 'Tools', nameRu: '\u200b' },
    { name: 'Tools', nameRu: 5 },
    { name: 'Tools', nameHy: 'a\u0000b' },
    { name: 'Tools', descriptionHy: 5 },
    { name: 'Tools', nameEn: 'Tools' },
    { nameHy: 'Գործիքներ' },
    {},
    { name: '' },
    { name: '   ' },
    { name: '\u200b' },
    { name: 'a\u0000b' },
    { name: 'a'.repeat(151) },
    { name: 'Tools', status: 'INACTIVE' },
    { name: 'Tools', id: ID },
    { name: 'Tools', description: 5 },
  ])('rejects creating %j', async (body) => {
    const res = await call('post', '', body);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(db.writes).toEqual([]);
  });

  it('accepts a name of exactly 150 characters', async () => {
    expect((await call('post', '', { name: 'a'.repeat(150) })).status).toBe(201);
  });

  it.each([{}, { name: null }, { name: ' ' }, { status: 'DELETED' }, { productCount: 1 }])(
    'rejects updating with %j',
    async (body) => {
      expect((await call('patch', `/${ID}`, body)).status).toBe(400);
      expect(db.writes).toEqual([]);
    },
  );

  it.each(['get', 'patch', 'delete'] as const)('rejects a malformed id on %s', async (method) => {
    const res = await call(method, '/not-a-uuid', method === 'patch' ? { name: 'x' } : undefined);
    expect(res.status).toBe(400);
  });

  it('reports an unknown category', async () => {
    const res = await call('get', `/${OTHER_ID}`);
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('RESOURCE_NOT_FOUND');
  });

  it.each([
    [ID, 1, 409, 'RESOURCE_IN_USE'],
    [OTHER_ID, 0, 404, 'RESOURCE_NOT_FOUND'],
  ])('refuses to delete %s with %d products', async (id, products, status, code) => {
    db.productCount = products;
    const res = await call('delete', `/${id}`);
    expect(res.status).toBe(status);
    expect(res.body.error.code).toBe(code);
    expect(db.writes).toEqual([]);
  });

  it.each([
    ['post', '', 'P2002', 409, 'DUPLICATE_RESOURCE'],
    ['patch', `/${ID}`, 'P2002', 409, 'DUPLICATE_RESOURCE'],
    ['patch', `/${ID}`, 'P2025', 404, 'RESOURCE_NOT_FOUND'],
  ] as const)('maps %s %s failing with %s', async (method, path, code, status, errorCode) => {
    db.failWith = code;
    const res = await call(method, path, { name: 'Tools' });
    expect(res.status).toBe(status);
    expect(res.body.error.code).toBe(errorCode);
    expect(res.text).not.toContain('secret');
  });

  it.each(['name', 'nameHy', 'nameRu'] as const)(
    'names %s as the conflicting field',
    async (field) => {
      db.failWith = 'P2002';
      db.taken = field;
      const res = await call('post', '', { name: 'Tools' });
      expect(res.body.error.details).toEqual([{ field, message: 'This name is already taken.' }]);
      expect(db.lookups).toEqual([
        { names: { name: 'Tools', nameHy: null, nameRu: null }, excludeId: null },
      ]);
    },
  );

  it('looks up the names the category would have had after the update', async () => {
    db.categories = [{ ...category, nameHy: 'Հին', nameRu: 'Старое' }];
    db.failWith = 'P2002';
    const res = await call('patch', `/${ID}`, { nameHy: null });
    expect(res.status).toBe(409);
    expect(db.lookups).toMatchObject([
      { names: { name: 'Electronics', nameHy: null, nameRu: 'Старое' }, excludeId: ID },
    ]);
    // The other category may have gone meanwhile.
    expect(res.body.error.details[0].field).toBe('name');
  });
});
