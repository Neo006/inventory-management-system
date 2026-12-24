import { Prisma, UserRole } from '@prisma/client';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../app';
import { signAccessToken } from '../auth/auth.tokens';
import type { SupplierRemover } from './suppliers.repository';
import type { SupplierDetails } from './suppliers.types';

// In-memory stand-ins for the repositories; suppliers.integration.test.ts covers the real ones.
const db = vi.hoisted(() => ({
  role: 'ADMIN' as UserRole,
  active: true,
  suppliers: [] as SupplierDetails[],
  queries: [] as { filter: object; skip: number; take: number }[],
  writes: [] as object[],
  failWith: undefined as string | undefined,
  productCount: 0,
  movementCount: 0,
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

vi.mock('./suppliers.repository', () => {
  const fail = () => {
    if (!db.failWith) return;
    throw new Prisma.PrismaClientKnownRequestError('secret database detail', {
      code: db.failWith,
      clientVersion: 'test',
    });
  };
  return {
    findSuppliersRepository: async (filter: object, skip: number, take: number) => {
      db.queries.push({ filter, skip, take });
      return { items: db.suppliers.slice(skip, skip + take), totalItems: db.suppliers.length };
    },
    findSupplierByIdRepository: async (id: string) =>
      db.suppliers.find((s) => s.id === id) ?? null,
    createSupplierRepository: async (data: object) => {
      db.writes.push(data);
      return { ...db.suppliers[0]!, ...data };
    },
    updateSupplierRepository: async (_id: string, data: object) => {
      fail();
      db.writes.push(data);
      return { ...db.suppliers[0]!, ...data };
    },
    withSupplierRemovalRepository: async (work: (s: SupplierRemover) => Promise<unknown>) =>
      work({
        lock: async (id) => db.suppliers.some((s) => s.id === id),
        countProducts: async () => db.productCount,
        countStockMovements: async () => db.movementCount,
        delete: async (id) => {
          db.writes.push({ deleted: id });
        },
      }),
  };
});

const BASE = '/api/v1/suppliers';
const ID = 'aaaaaaaa-1111-4111-8111-111111111111';
const OTHER_ID = 'bbbbbbbb-1111-4111-8111-111111111111';
const supplier: SupplierDetails = {
  id: ID,
  name: 'ABC Supplies',
  contactPerson: null,
  email: null,
  phone: null,
  address: null,
  description: null,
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
  db.suppliers = [supplier];
  db.queries = [];
  db.writes = [];
  db.failWith = undefined;
  db.productCount = 0;
  db.movementCount = 0;
});

const endpoints: [Method, string, object | undefined, number, UserRole[]][] = [
  ['get', '', undefined, 200, ['ADMIN', 'MANAGER', 'EMPLOYEE']],
  ['get', `/${ID}`, undefined, 200, ['ADMIN', 'MANAGER', 'EMPLOYEE']],
  ['post', '', { name: 'Acme' }, 201, ['ADMIN', 'MANAGER']],
  ['patch', `/${ID}`, { status: 'INACTIVE' }, 200, ['ADMIN', 'MANAGER']],
  ['delete', `/${ID}`, undefined, 200, ['ADMIN']],
];

describe('supplier permissions', () => {
  it.each(endpoints)('%s %s', async (method, path, body, status, allowed) => {
    for (const role of ['ADMIN', 'MANAGER', 'EMPLOYEE'] as const) {
      db.role = role;
      db.writes = [];
      const res = await call(method, path, body);
      expect(res.status, role).toBe(allowed.includes(role) ? status : 403);
      expect(res.headers['cache-control']).toBe('no-store');
      if (!allowed.includes(role)) expect(db.writes).toEqual([]);
    }
  });

  it.each(endpoints)('%s %s requires an active, signed-in user', async (method, path) => {
    const anonymous = await request(app)[method](`${BASE}${path}`);
    expect(anonymous.status).toBe(401);
    expect(anonymous.headers['cache-control']).toBe('no-store');
    db.active = false;
    expect((await call(method, path)).body.error.code).toBe('ACCOUNT_INACTIVE');
    expect(db.writes).toEqual([]);
  });
});

describe('supplier requests', () => {
  it('lists with the documented shape and pagination', async () => {
    const res = await call('get', '?page=2&limit=5&search=%20abc%20&status=INACTIVE');

    expect(res.body.data.pagination).toEqual({ page: 2, limit: 5, totalItems: 1, totalPages: 1 });
    expect(db.queries).toEqual([
      { filter: { search: 'abc', status: 'INACTIVE' }, skip: 5, take: 5 },
    ]);
  });

  it.each(['page=0', 'limit=101', 'status=DELETED', 'sortBy=name', 'search=%00'])(
    'rejects the query %s',
    async (query) => {
      expect((await call('get', `?${query}`)).status).toBe(400);
      expect(db.queries).toEqual([]);
    },
  );

  it('trims input, keeps the email as entered and stores blanks as none', async () => {
    await call('post', '', {
      name: '  Acme  ',
      contactPerson: '   ',
      email: '  Sales@Example.COM ',
      phone: '',
      address: null,
      description: ' d ',
    });

    expect(db.writes).toEqual([
      {
        name: 'Acme',
        contactPerson: null,
        email: 'Sales@Example.COM',
        phone: null,
        address: null,
        description: 'd',
      },
    ]);
  });

  it.each([
    {},
    { name: '' },
    { name: '\u200b' },
    { name: 'a'.repeat(201) },
    { name: 'Acme', contactPerson: 'a'.repeat(151) },
    { name: 'Acme', email: 'not-an-email' },
    { name: 'Acme', email: `${'a'.repeat(250)}@x.com` },
    { name: 'Acme', phone: '1'.repeat(51) },
    { name: 'Acme', phone: 374 },
    { name: 'Acme', address: 'a\u0000b' },
    { name: 'Acme', status: 'INACTIVE' },
    { name: 'Acme', id: ID },
  ])('rejects creating %j', async (body) => {
    const res = await call('post', '', body);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(db.writes).toEqual([]);
  });

  it('accepts values exactly at the column limits', async () => {
    const res = await call('post', '', {
      name: 'a'.repeat(200),
      contactPerson: 'a'.repeat(150),
      phone: '1'.repeat(50),
    });
    expect(res.status).toBe(201);
  });

  it('updates only the fields sent, clearing those sent as null', async () => {
    await call('patch', `/${ID}`, { email: null, phone: '+37400000001' });
    expect(db.writes).toEqual([{ email: null, phone: '+37400000001' }]);
  });

  it.each([{}, { name: null }, { status: 'DELETED' }, { email: 'x@' }, { productCount: 1 }])(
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

  it('reports an unknown supplier', async () => {
    const res = await call('get', `/${OTHER_ID}`);
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('RESOURCE_NOT_FOUND');
  });

  it.each([
    [ID, 1, 0, 409, 'RESOURCE_IN_USE'],
    [ID, 0, 1, 409, 'RESOURCE_IN_USE'],
    [OTHER_ID, 0, 0, 404, 'RESOURCE_NOT_FOUND'],
  ])(
    'refuses to delete %s with %d products and %d movements',
    async (id, products, movements, status, code) => {
      db.productCount = products;
      db.movementCount = movements;
      const res = await call('delete', `/${id}`);
      expect(res.status).toBe(status);
      expect(res.body.error.code).toBe(code);
      expect(db.writes).toEqual([]);
    },
  );

  it('maps an update of a vanished supplier', async () => {
    db.failWith = 'P2025';
    const res = await call('patch', `/${ID}`, { name: 'Acme' });
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('RESOURCE_NOT_FOUND');
    expect(res.text).not.toContain('secret');
  });
});
