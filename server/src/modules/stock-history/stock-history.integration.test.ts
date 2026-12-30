/**
 * Runs stock history and balances against a real, migrated PostgreSQL database. Skipped
 * unless TEST_DATABASE_URL is set; never point it at a database whose data matters (see
 * auth.integration.test.ts).
 */
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { PrismaClient, ProductStatus } from '@prisma/client';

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

describe.skipIf(!databaseUrl)('stock history and balances against PostgreSQL', () => {
  // Marks every row this file creates. Other files write movements at the same time, so
  // every list request is narrowed to these rows.
  const tag = randomUUID();
  let prisma: PrismaClient;
  let app: Parameters<typeof request>[0];
  let token: string;
  let categoryId: string;
  let otherCategoryId: string;
  let userId: string;
  let otherUserId: string;

  beforeAll(async () => {
    vi.stubEnv('DATABASE_URL', databaseUrl!);
    vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    ({ prisma } = await import('../../lib/prisma.js'));
    const { createApp } = await import('../../app.js');
    const { signAccessToken } = await import('../auth/auth.tokens.js');
    app = createApp();

    const newUser = async (firstName: string) =>
      (
        await prisma.user.create({
          data: {
            firstName,
            lastName: 'Performer',
            email: `history-${firstName}-${tag}@test.local`,
            passwordHash: 'secret-hash',
            role: 'EMPLOYEE',
            status: 'INACTIVE',
          },
        })
      ).id;
    userId = await newUser('First');
    otherUserId = await newUser('Second');
    token = signAccessToken(userId);
    categoryId = (await prisma.category.create({ data: { name: `History ${tag}` } })).id;
    otherCategoryId = (await prisma.category.create({ data: { name: `Other ${tag}` } })).id;
  });

  afterEach(async () => {
    const product = { categoryId: { in: [categoryId, otherCategoryId] } };
    // Corrections first: they refer to other movements.
    await prisma.stockMovement.deleteMany({ where: { product, correctsMovementId: { not: null } } });
    await prisma.stockMovement.deleteMany({ where: { product } });
    await prisma.inventoryBalance.deleteMany({ where: { product } });
    await prisma.product.deleteMany({ where: product });
    await prisma.supplier.deleteMany({ where: { name: { contains: tag } } });
  });

  afterAll(async () => {
    await prisma?.user.deleteMany({ where: { email: { contains: tag } } });
    await prisma?.category.deleteMany({ where: { name: { contains: tag } } });
    await prisma?.$disconnect();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  const newProduct = async (
    name: string,
    {
      quantity = 0,
      status = 'ACTIVE' as ProductStatus,
      category = categoryId,
      sku = `${name}-${tag}`,
    } = {},
  ): Promise<string> =>
    (
      await prisma.product.create({
        data: {
          name: `${name} ${tag}`,
          sku,
          status,
          categoryId: category,
          costPrice: '1',
          sellingPrice: '2',
          minimumStock: 3,
          inventoryBalance: { create: { quantity } },
        },
      })
    ).id;

  const newMovement = async (
    productId: string,
    data: Partial<Parameters<PrismaClient['stockMovement']['create']>[0]['data']> = {},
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
          ...data,
        } as Parameters<PrismaClient['stockMovement']['create']>[0]['data'],
      })
    ).id;

  const get = (path: string) =>
    request(app).get(`/api/v1/stock${path}`).set('Authorization', `Bearer ${token}`);

  const historyIds = async (query: string): Promise<string[]> => {
    const res = await get(`/history?${query}`);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res.body.data.items.map((item: { id: string }) => item.id);
  };

  describe('history', () => {
    it('returns the documented fields and nothing else about the performer', async () => {
      const productId = await newProduct('Mouse');
      const supplierId = (await prisma.supplier.create({ data: { name: `ABC ${tag}` } })).id;
      const id = await newMovement(productId, {
        supplierId,
        reference: 'INV-1',
        notes: 'First',
        createdAt: new Date('2026-12-01T10:30:00.000Z'),
      });
      const expected = {
        id,
        product: {
          id: productId,
          name: `Mouse ${tag}`,
          nameHy: null,
          nameRu: null,
          sku: `Mouse-${tag}`,
        },
        user: { id: userId, firstName: 'First', lastName: 'Performer' },
        type: 'IN',
        quantity: 1,
        previousStock: 0,
        newStock: 1,
        reason: 'PURCHASE',
        supplier: { id: supplierId, name: `ABC ${tag}` },
        reference: 'INV-1',
        notes: 'First',
        correctsMovementId: null,
        createdAt: '2026-12-01T10:30:00.000Z',
      };

      expect((await get(`/history?productId=${productId}`)).body.data.items).toEqual([expected]);
      expect((await get(`/history/${id}`)).body.data).toEqual({
        ...expected,
        correctedByMovementId: null,
      });
      expect((await get(`/history/${randomUUID()}`)).status).toBe(404);
    });

    it('shows a correction from both sides', async () => {
      const productId = await newProduct('Fixed');
      const original = await newMovement(productId);
      const correction = await newMovement(productId, {
        type: 'OUT',
        previousStock: 1,
        newStock: 0,
        reason: 'OTHER',
        correctsMovementId: original,
      });

      expect((await get(`/history/${original}`)).body.data).toMatchObject({
        correctsMovementId: null,
        correctedByMovementId: correction,
        supplier: null,
      });
      expect((await get(`/history/${correction}`)).body.data).toMatchObject({
        correctsMovementId: original,
        correctedByMovementId: null,
      });
    });

    it('filters by product, user, type, reason and search, newest first', async () => {
      const mouse = await newProduct('Mouse');
      // A soft-deleted product keeps its history.
      const cable = await newProduct('Cable', { status: 'DELETED', sku: `CB_1-${tag}` });
      const at = (day: number) => ({ createdAt: new Date(Date.UTC(2026, 0, day)) });
      const a = await newMovement(mouse, at(1));
      const b = await newMovement(mouse, { ...at(2), type: 'OUT', reason: 'LOST' });
      const c = await newMovement(cable, { ...at(3), userId: otherUserId });

      expect(await historyIds(`search=${tag}`)).toEqual([c, b, a]);
      expect(await historyIds(`productId=${mouse}`)).toEqual([b, a]);
      expect(await historyIds(`userId=${otherUserId}`)).toEqual([c]);
      expect(await historyIds(`productId=${mouse}&type=OUT`)).toEqual([b]);
      expect(await historyIds(`search=${tag}&reason=PURCHASE`)).toEqual([c, a]);
      expect(await historyIds(`search=${encodeURIComponent(`cable ${tag.toUpperCase()}`)}`)).toEqual([
        c,
      ]);
      expect(await historyIds(`search=cb_1-${tag}`)).toEqual([c]);
      expect(await historyIds(`search=cb%25-${tag}`)).toEqual([]);

      const second = await get(`/history?search=${tag}&limit=2&page=2`);
      expect(second.body.data.pagination).toEqual({
        page: 2,
        limit: 2,
        totalItems: 3,
        totalPages: 2,
      });
      expect(second.body.data.items.map((i: { id: string }) => i.id)).toEqual([a]);
    });

    it('includes both dates of a range as whole UTC days', async () => {
      const productId = await newProduct('Dated');
      const at = (time: string) => newMovement(productId, { createdAt: new Date(time) });
      const before = await at('2026-03-09T23:59:59.999Z');
      const first = await at('2026-03-10T00:00:00.000Z');
      const last = await at('2026-03-11T23:59:59.999Z');
      const after = await at('2026-03-12T00:00:00.000Z');
      const range = (query: string) => historyIds(`productId=${productId}&${query}`);

      expect(await range('from=2026-03-10&to=2026-03-11')).toEqual([last, first]);
      expect(await range('from=2026-03-10')).toEqual([after, last, first]);
      expect(await range('to=2026-03-10')).toEqual([first, before]);
      expect(await range('from=0000-01-01&to=9999-12-31')).toEqual([after, last, first, before]);
    });

    it('lists concurrent operations in the order their balances followed', async () => {
      const productId = await newProduct('Busy');

      await Promise.all(
        Array.from({ length: 10 }, () =>
          request(app)
            .post('/api/v1/stock/in')
            .set('Authorization', `Bearer ${token}`)
            .send({ productId, quantity: 1, reason: 'PURCHASE' }),
        ),
      );
      const items = (await get(`/history?productId=${productId}`)).body.data.items as {
        newStock: number;
        createdAt: string;
      }[];

      const times = items.map((i) => i.createdAt);
      expect(times).toEqual([...times].sort().reverse());
      // Movements written within one millisecond have no order between them.
      const sorted = [...items].sort(
        (x, y) => y.createdAt.localeCompare(x.createdAt) || y.newStock - x.newStock,
      );
      expect(sorted.map((i) => i.newStock)).toEqual([10, 9, 8, 7, 6, 5, 4, 3, 2, 1]);
    });
  });

  describe('balances', () => {
    const names = async (query: string): Promise<string[]> => {
      const res = await get(`/balances?${query}`);
      expect(res.status).toBe(200);
      return res.body.data.items.map((i: { productName: string }) =>
        i.productName.replace(` ${tag}`, ''),
      );
    };

    it('lists active and inactive products by name, without deleted ones', async () => {
      await newProduct('Cherry', { category: otherCategoryId });
      const apple = await newProduct('Apple', { quantity: 25, status: 'INACTIVE' });
      await newProduct('Banana');
      const gone = await newProduct('Aardvark', { status: 'DELETED' });

      expect(await names(`search=${tag}`)).toEqual(['Apple', 'Banana', 'Cherry']);
      expect(await names(`search=${tag}&limit=2&page=2`)).toEqual(['Cherry']);
      expect(await names(`categoryId=${categoryId}`)).toEqual(['Apple', 'Banana']);
      expect(await names(`search=banana-${tag}`)).toEqual(['Banana']);
      expect(await names(`productId=${gone}`)).toEqual([]);
      // Both filters apply, each narrowing the other.
      expect(await names(`categoryId=${categoryId}&search=banana-${tag}`)).toEqual(['Banana']);
      expect(await names(`categoryId=${otherCategoryId}&search=banana-${tag}`)).toEqual([]);
      expect(await names(`categoryId=${randomUUID()}`)).toEqual([]);
      const listed = (await get(`/balances?categoryId=${categoryId}`)).body.data.items;
      expect(listed.map((i: { productStatus: string }) => i.productStatus)).toEqual([
        'INACTIVE',
        'ACTIVE',
      ]);
      // Each product carries its own category.
      const all = (await get(`/balances?search=${tag}`)).body.data.items;
      expect(all.map((i: { category: { id: string } }) => i.category.id)).toEqual([
        categoryId,
        categoryId,
        otherCategoryId,
      ]);
      expect((await get(`/balances?productId=${apple}`)).body.data).toEqual({
        items: [
          {
            productId: apple,
            productName: `Apple ${tag}`,
            productNameHy: null,
            productNameRu: null,
            sku: `Apple-${tag}`,
            // A category without translations has them as null.
            category: { id: categoryId, name: `History ${tag}`, nameHy: null, nameRu: null },
            quantity: 25,
            minimumStock: 3,
            productStatus: 'INACTIVE',
            updatedAt: expect.stringMatching(/Z$/),
          },
        ],
        pagination: { page: 1, limit: 20, totalItems: 1, totalPages: 1 },
      });
    });
  });
});
