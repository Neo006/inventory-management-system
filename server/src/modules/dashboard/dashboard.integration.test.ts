/**
 * Runs the dashboard against a real PostgreSQL database. Skipped unless TEST_DATABASE_URL
 * is set (see auth.integration.test.ts). The figures cover whole tables, so this file
 * creates a database of its own on that server and drops it afterwards: the role needs
 * CREATEDB.
 */
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { EntityStatus, PrismaClient, ProductStatus } from '@prisma/client';

const databaseUrl = process.env['TEST_DATABASE_URL'];

vi.mock('../auth/auth.repository', () => ({
  findUserByIdRepository: async (id: string) => ({
    id,
    firstName: 'Test',
    lastName: 'User',
    email: 'user@test.local',
    role: 'EMPLOYEE',
    status: 'ACTIVE',
  }),
}));

describe.skipIf(!databaseUrl)('dashboard against PostgreSQL', () => {
  const database = `ims_dashboard_test_${randomUUID().replaceAll('-', '')}`;
  let admin: PrismaClient;
  let prisma: PrismaClient;
  let app: Parameters<typeof request>[0];
  let token: string;
  let userId: string;
  let categoryId: string;

  beforeAll(async () => {
    const { PrismaClient: Client } = await import('@prisma/client');
    admin = new Client({ datasourceUrl: databaseUrl! });
    await admin.$executeRawUnsafe(`CREATE DATABASE "${database}"`);
    const url = new URL(databaseUrl!);
    url.pathname = `/${database}`;
    execFileSync(
      process.execPath,
      [require.resolve('prisma/build/index.js'), 'migrate', 'deploy'],
      {
        cwd: resolve(__dirname, '../../..'),
        env: { ...process.env, DATABASE_URL: url.href },
        stdio: 'pipe',
      },
    );

    vi.stubEnv('DATABASE_URL', url.href);
    vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    ({ prisma } = await import('../../lib/prisma.js'));
    const { createApp } = await import('../../app.js');
    const { signAccessToken } = await import('../auth/auth.tokens.js');
    app = createApp();

    userId = (
      await prisma.user.create({
        data: {
          firstName: 'John',
          lastName: 'Smith',
          email: 'dashboard@test.local',
          passwordHash: 'secret-hash',
          role: 'EMPLOYEE',
        },
      })
    ).id;
    token = signAccessToken(userId);
  }, 60_000);

  afterEach(async () => {
    await prisma.stockMovement.deleteMany({ where: { correctsMovementId: { not: null } } });
    await prisma.stockMovement.deleteMany();
    await prisma.inventoryBalance.deleteMany();
    await prisma.product.deleteMany();
    await prisma.category.deleteMany();
    await prisma.supplier.deleteMany();
    categoryId = '';
  });

  afterAll(async () => {
    await prisma?.$disconnect();
    await admin?.$executeRawUnsafe(`DROP DATABASE IF EXISTS "${database}" WITH (FORCE)`);
    await admin?.$disconnect();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  const newCategory = async (name: string, status: EntityStatus = 'ACTIVE') =>
    (await prisma.category.create({ data: { name, status } })).id;

  const newProduct = async (
    name: string,
    {
      quantity = 0,
      minimumStock = 10,
      costPrice = '1.00',
      status = 'ACTIVE' as ProductStatus,
    } = {},
  ): Promise<string> => {
    categoryId ||= await newCategory('Products');
    const product = await prisma.product.create({
      data: {
        name,
        sku: randomUUID(),
        status,
        categoryId,
        costPrice,
        sellingPrice: '2',
        minimumStock,
        ...(status === 'DELETED' && { deletedAt: new Date() }),
        inventoryBalance: { create: { quantity } },
      },
    });
    return product.id;
  };

  const newMovement = async (
    productId: string,
    createdAt: string,
    data: {
      type?: 'IN' | 'OUT';
      quantity?: number;
      correctsMovementId?: string;
      id?: string;
    } = {},
  ): Promise<string> =>
    (
      await prisma.stockMovement.create({
        data: {
          productId,
          userId,
          type: 'IN',
          quantity: 1,
          previousStock: 0,
          newStock: 1,
          reason: 'PURCHASE',
          createdAt: new Date(createdAt),
          ...data,
        },
      })
    ).id;

  const get = async (path: string) => {
    const res = await request(app)
      .get(`/api/v1/dashboard/${path}`)
      .set('Authorization', `Bearer ${token}`);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res.body.data;
  };

  const names = (data: { items: { name: string }[] }) => data.items.map((item) => item.name);

  it('returns zeros and empty lists for an empty database', async () => {
    const emptyPage = {
      items: [],
      pagination: { page: 1, limit: 20, totalItems: 0, totalPages: 0 },
    };

    expect(await get('overview')).toEqual({
      totalProducts: 0,
      totalCategories: 0,
      totalSuppliers: 0,
      totalStockQuantity: 0,
      lowStockProducts: 0,
      outOfStockProducts: 0,
      totalInventoryCostValue: '0.00',
    });
    expect(await get('low-stock')).toEqual(emptyPage);
    expect(await get('out-of-stock')).toEqual(emptyPage);
    expect(await get('recent-movements')).toEqual([]);
    expect(await get('stock-statistics')).toMatchObject({ stockIn: 0, stockOut: 0 });
  });

  it('counts only active products, categories and suppliers', async () => {
    await newCategory('Inactive', 'INACTIVE');
    await prisma.supplier.createMany({
      data: [{ name: 'A' }, { name: 'B' }, { name: 'C', status: 'INACTIVE' }],
    });
    await newProduct('Plenty', { quantity: 11, costPrice: '0.10' });
    await newProduct('At minimum', { quantity: 10, costPrice: '0.20' });
    await newProduct('One', { quantity: 1 });
    await newProduct('Empty');
    await newProduct('Empty without minimum', { minimumStock: 0 });
    await newProduct('No minimum', { quantity: 1, minimumStock: 0 });
    for (const status of ['INACTIVE', 'DELETED'] as const) {
      await newProduct(`${status} low`, { quantity: 5, costPrice: '1000', status });
      await newProduct(`${status} empty`, { status });
    }

    expect(await get('overview')).toEqual({
      totalProducts: 6,
      totalCategories: 1,
      totalSuppliers: 2,
      totalStockQuantity: 23,
      lowStockProducts: 2,
      outOfStockProducts: 2,
      totalInventoryCostValue: '5.10',
    });
    const low = await get('low-stock');
    const out = await get('out-of-stock');
    expect(names(low)).toEqual(['One', 'At minimum']);
    expect(names(out)).toEqual(['Empty', 'Empty without minimum']);
    // Counted by a query of its own, which must exclude the same products.
    expect([low.pagination.totalItems, out.pagination.totalItems]).toEqual([2, 2]);
  });

  it('keeps the cost value and quantity exact beyond floating point and INTEGER', async () => {
    for (const name of ['First', 'Second']) {
      await newProduct(name, { quantity: 2_147_483_647, costPrice: '999999999999.99' });
    }

    expect(await get('overview')).toMatchObject({
      totalStockQuantity: 4_294_967_294,
      // 999999999999.99 * 4294967294
      totalInventoryCostValue: '4294967293999957050327.06',
    });
  });

  it('pages the low-stock list by quantity, name and id', async () => {
    await newProduct('Banana', { quantity: 2 });
    const twins = [
      await newProduct('Apple', { quantity: 2 }),
      await newProduct('Apple', { quantity: 2 }),
    ].sort();
    await newProduct('Zebra', { quantity: 1 });

    const first = await get('low-stock?limit=3');
    const second = await get('low-stock?limit=3&page=2');

    expect(names(first)).toEqual(['Zebra', 'Apple', 'Apple']);
    expect(first.items.slice(1).map((item: { id: string }) => item.id)).toEqual(twins);
    expect(second.pagination).toEqual({ page: 2, limit: 3, totalItems: 4, totalPages: 2 });
    expect(second.items).toEqual([
      {
        id: expect.any(String),
        name: 'Banana',
        nameHy: null,
        nameRu: null,
        sku: expect.any(String),
        quantity: 2,
        minimumStock: 10,
      },
    ]);
    expect((await get('low-stock?page=3&limit=3')).items).toEqual([]);
  });

  it('pages the out-of-stock list by name and id', async () => {
    await newProduct('Cherry');
    await newProduct('Apple');
    const id = await newProduct('Banana', { minimumStock: 4 });

    const second = await get('out-of-stock?limit=1&page=2');

    expect(second).toEqual({
      items: [
        {
          id,
          name: 'Banana',
          nameHy: null,
          nameRu: null,
          sku: expect.any(String),
          quantity: 0,
          minimumStock: 4,
        },
      ],
      pagination: { page: 2, limit: 1, totalItems: 3, totalPages: 3 },
    });
  });

  it('lists recent movements of every product, newest first, without private fields', async () => {
    const active = await newProduct('Mouse');
    const inactive = await newProduct('Old', { status: 'INACTIVE' });
    const deleted = await newProduct('Gone', { status: 'DELETED' });
    const a = await newMovement(active, '2026-01-01T00:00:00.000Z');
    const b = await newMovement(inactive, '2026-01-02T00:00:00.000Z');
    const tied = ['11111111-1111-4111-8111-111111111111', '22222222-1111-4111-8111-111111111111'];
    for (const id of [...tied].reverse()) {
      await newMovement(deleted, '2026-01-03T00:00:00.000Z', { id });
    }
    const correction = await newMovement(active, '2026-01-04T00:00:00.000Z', {
      type: 'OUT',
      correctsMovementId: a,
    });

    const data = await get('recent-movements');

    expect(data.map((item: { id: string }) => item.id)).toEqual([correction, ...tied, b, a]);
    expect(data.at(-1)).toStrictEqual({
      id: a,
      product: { id: active, name: 'Mouse', nameHy: null, nameRu: null, sku: expect.any(String) },
      type: 'IN',
      quantity: 1,
      reason: 'PURCHASE',
      createdAt: '2026-01-01T00:00:00.000Z',
      user: { id: userId, firstName: 'John', lastName: 'Smith' },
    });
    expect(await get('recent-movements?limit=2')).toHaveLength(2);
  });

  it('sums units by type over whole UTC days, for every product status', async () => {
    const active = await newProduct('Mouse');
    const inactive = await newProduct('Old', { status: 'INACTIVE' });
    const deleted = await newProduct('Gone', { status: 'DELETED' });
    await newMovement(active, '2026-03-09T23:59:59.999Z', { quantity: 1000 });
    const original = await newMovement(active, '2026-03-10T00:00:00.000Z', { quantity: 100 });
    await newMovement(active, '2026-03-10T12:00:00.000Z', {
      type: 'OUT',
      quantity: 100,
      correctsMovementId: original,
    });
    await newMovement(inactive, '2026-03-11T00:00:00.000Z', { quantity: 20 });
    await newMovement(deleted, '2026-03-11T23:59:59.999Z', { type: 'OUT', quantity: 3 });
    await newMovement(active, '2026-03-12T00:00:00.000Z', { quantity: 1000 });

    expect(await get('stock-statistics?from=2026-03-10&to=2026-03-11')).toEqual({
      stockIn: 120,
      stockOut: 103,
      period: { from: '2026-03-10', to: '2026-03-11' },
    });
  });

  it('sums beyond the INTEGER range', async () => {
    const productId = await newProduct('Bulk');
    for (let i = 0; i < 2; i += 1) {
      await newMovement(productId, '2026-03-10T00:00:00.000Z', { quantity: 2_147_483_647 });
    }

    expect(await get('stock-statistics?from=2026-03-10&to=2026-03-10')).toMatchObject({
      stockIn: 4_294_967_294,
      stockOut: 0,
    });
  });
});
