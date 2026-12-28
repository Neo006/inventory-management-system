/**
 * Runs categories and products against a real, migrated PostgreSQL database. Skipped
 * unless TEST_DATABASE_URL is set; never point it at a database whose data matters (see
 * auth.integration.test.ts).
 */
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { PrismaClient } from '@prisma/client';

const databaseUrl = process.env['TEST_DATABASE_URL'];

// Authentication against the database is covered by its own tests. No users are created
// here, as the user management tests count the active Admins of the shared database.
vi.mock('../auth/auth.repository', () => ({
  findUserByIdRepository: async (id: string) => ({
    id,
    firstName: 'Test',
    lastName: 'Admin',
    email: 'admin@test.local',
    role: 'ADMIN',
    status: 'ACTIVE',
  }),
}));

describe.skipIf(!databaseUrl)('categories and products against PostgreSQL', () => {
  // Marks every row this file creates.
  const tag = randomUUID();
  let prisma: PrismaClient;
  let app: Parameters<typeof request>[0];
  let token: string;

  beforeAll(async () => {
    vi.stubEnv('DATABASE_URL', databaseUrl!);
    vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    ({ prisma } = await import('../../lib/prisma.js'));
    const { createApp } = await import('../../app.js');
    const { signAccessToken } = await import('../auth/auth.tokens.js');
    app = createApp();
    token = signAccessToken(randomUUID());
  });

  const removeCreatedRows = async () => {
    const product = { sku: { contains: tag } };
    await prisma.inventoryBalance.deleteMany({ where: { product } });
    await prisma.product.deleteMany({ where: product });
    await prisma.category.deleteMany({ where: { name: { contains: tag } } });
    await prisma.supplier.deleteMany({ where: { name: { contains: tag } } });
  };

  afterEach(removeCreatedRows);
  afterAll(async () => {
    await prisma?.$disconnect();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  type Method = 'get' | 'post' | 'patch' | 'delete';
  const call = (method: Method, path: string, body?: object) => {
    const req = request(app)
      [method](`/api/v1${path}`)
      .set('Authorization', `Bearer ${token}`);
    return body ? req.send(body) : req;
  };

  const newCategory = async (name = 'Category'): Promise<string> =>
    (await call('post', '/categories', { name: `${name} ${tag}` })).body.data.id;

  const newSupplier = async (): Promise<string> =>
    (await prisma.supplier.create({ data: { name: `Supplier ${tag}` } })).id;

  const productBody = (sku: string, categoryId: string, extra: object = {}) => ({
    name: `Product ${sku}`,
    sku: `${sku}-${tag}`,
    categoryId,
    costPrice: '10.00',
    sellingPrice: '20.00',
    ...extra,
  });

  const newProduct = async (sku: string, categoryId: string, extra: object = {}) =>
    (await call('post', '/products', productBody(sku, categoryId, extra))).body.data;

  /** The list limited to this file's products. */
  const list = async (query: string) =>
    (await call('get', `/products?search=${tag}&${query}`)).body.data;
  const skus = (data: { items: { sku: string }[] }) =>
    data.items.map((item) => item.sku.replace(`-${tag}`, ''));

  describe('categories', () => {
    it('creates, reads, updates and deletes', async () => {
      const created = await call('post', '/categories', { name: `Tools ${tag}`, description: 'd' });
      const { id } = created.body.data;
      const expected = {
        id,
        name: `Tools ${tag}`,
        nameHy: null,
        nameRu: null,
        description: 'd',
        descriptionHy: null,
        descriptionRu: null,
        status: 'ACTIVE',
        productCount: 0,
      };

      expect(created.status).toBe(201);
      expect(created.body.data).toEqual(expected);
      expect((await call('get', `/categories/${id}`)).body.data).toEqual(expected);

      const updated = await call('patch', `/categories/${id}`, {
        description: null,
        status: 'INACTIVE',
      });
      expect(updated.body.data).toEqual({ ...expected, description: null, status: 'INACTIVE' });

      expect((await call('delete', `/categories/${id}`)).status).toBe(200);
      expect((await call('get', `/categories/${id}`)).status).toBe(404);
      expect((await call('delete', `/categories/${id}`)).status).toBe(404);
      expect((await call('patch', `/categories/${id}`, { name: 'x' })).status).toBe(404);
    });

    it('searches literally and without case, filters by status and paginates', async () => {
      const a = await newCategory('Under_score');
      await newCategory('Underscore');
      await call('patch', `/categories/${a}`, { status: 'INACTIVE' });
      const names = async (query: string) =>
        (await call('get', `/categories?${query}`)).body.data.items.map(
          (c: { name: string }) => c.name.replace(` ${tag}`, ''),
        );

      expect(await names(`search=${encodeURIComponent(`r_score ${tag}`)}`)).toEqual([
        'Under_score',
      ]);
      expect(await names(`search=${tag}`)).toEqual(['Underscore', 'Under_score']);
      expect(await names(`search=${tag.toUpperCase()}&status=INACTIVE`)).toEqual(['Under_score']);
      expect(await names(`search=${tag}&limit=1&page=2`)).toEqual(['Under_score']);
    });

    it('keeps names unique, also when submitted concurrently', async () => {
      const results = await Promise.all(
        Array.from({ length: 4 }, () => call('post', '/categories', { name: `Twice ${tag}` })),
      );
      expect(results.map((r) => r.status).sort()).toEqual([201, 409, 409, 409]);

      const other = await newCategory('Other');
      const renamed = await call('patch', `/categories/${other}`, { name: `Twice ${tag}` });
      expect(renamed.body.error.code).toBe('DUPLICATE_RESOURCE');
    });

    it.each([
      ['Latin', 'Tools', 'tOOLS'],
      ['Armenian', 'Գործիք', 'ԳՈՐԾԻՔ'],
    ])('keeps %s names unique ignoring case', async (_script, name, variant) => {
      const id = await newCategory(name);
      const duplicate = await call('post', '/categories', { name: `${variant} ${tag}` });
      const other = await newCategory('Other');
      const renamed = await call('patch', `/categories/${other}`, { name: `${variant} ${tag}` });

      for (const res of [duplicate, renamed]) {
        expect(res.status).toBe(409);
        expect(res.body.error.code).toBe('DUPLICATE_RESOURCE');
      }
      // A category may change the case of its own name.
      const own = await call('patch', `/categories/${id}`, { name: `${variant} ${tag}` });
      expect(own.status).toBe(200);
    });

    it('creates one category from concurrent case variants', async () => {
      const results = await Promise.all(
        ['Case', 'case', 'CASE', 'cAsE'].map((name) =>
          call('post', '/categories', { name: `${name} ${tag}` }),
        ),
      );

      expect(results.map((r) => r.status).sort()).toEqual([201, 409, 409, 409]);
    });

    it('cannot be deleted while any product, even a deleted one, refers to it', async () => {
      const categoryId = await newCategory();
      const product = await newProduct('ref', categoryId);
      const count = async () =>
        (await call('get', `/categories/${categoryId}`)).body.data.productCount;

      expect(await count()).toBe(1);
      expect((await call('delete', `/categories/${categoryId}`)).body.error.code).toBe(
        'RESOURCE_IN_USE',
      );

      await call('delete', `/products/${product.id}`);
      expect(await count()).toBe(0);
      expect((await call('delete', `/categories/${categoryId}`)).status).toBe(409);
      expect(await prisma.category.count({ where: { id: categoryId } })).toBe(1);
    });

    it('keeps its products when deactivated, and accepts no new ones', async () => {
      const categoryId = await newCategory();
      const product = await newProduct('kept', categoryId);
      await call('patch', `/categories/${categoryId}`, { status: 'INACTIVE' });

      expect((await call('get', `/products/${product.id}`)).body.data.category.id).toBe(categoryId);
      expect((await call('patch', `/products/${product.id}`, { name: 'Renamed' })).status).toBe(200);
      expect((await call('post', '/products', productBody('new', categoryId))).status).toBe(409);

      const other = await newProduct('other', await newCategory('Other'));
      expect((await call('patch', `/products/${other.id}`, { categoryId })).status).toBe(409);

      await call('patch', `/categories/${categoryId}`, { status: 'ACTIVE' });
      expect((await call('patch', `/products/${other.id}`, { categoryId })).status).toBe(200);
    });
  });

  describe('products', () => {
    it('is created with one zero balance, exact prices and no stock history', async () => {
      const categoryId = await newCategory();
      const supplierId = await newSupplier();
      const created = await call(
        'post',
        '/products',
        productBody('exact', categoryId, {
          supplierId,
          costPrice: '999999999999.99',
          sellingPrice: '0.1',
          minimumStock: 3,
        }),
      );
      const { id } = created.body.data;

      expect(created.status).toBe(201);
      expect(created.body.data).toEqual({
        id,
        name: 'Product exact',
        nameHy: null,
        nameRu: null,
        sku: `exact-${tag}`,
        description: null,
        descriptionHy: null,
        descriptionRu: null,
        category: { id: categoryId, name: `Category ${tag}`, nameHy: null, nameRu: null },
        supplier: { id: supplierId, name: `Supplier ${tag}` },
        costPrice: '999999999999.99',
        sellingPrice: '0.10',
        minimumStock: 3,
        status: 'ACTIVE',
        quantity: 0,
        createdAt: expect.any(String),
        updatedAt: expect.any(String),
      });
      expect((await call('get', `/products/${id}`)).body.data).toEqual(created.body.data);
      expect(await prisma.inventoryBalance.findMany({ where: { productId: id } })).toMatchObject([
        { quantity: 0 },
      ]);
      expect(await prisma.stockMovement.count({ where: { productId: id } })).toBe(0);
    });

    it('updates fields without touching the quantity', async () => {
      const categoryId = await newCategory();
      const supplierId = await newSupplier();
      const { id } = await newProduct('upd', categoryId, { supplierId });
      await prisma.inventoryBalance.update({ where: { productId: id }, data: { quantity: 7 } });

      const res = await call('patch', `/products/${id}`, {
        name: 'Renamed',
        sku: `upd2-${tag}`,
        description: 'text',
        supplierId: null,
        sellingPrice: '8500',
        minimumStock: 15,
        status: 'INACTIVE',
      });

      expect(res.body.data).toMatchObject({
        name: 'Renamed',
        sku: `upd2-${tag}`,
        description: 'text',
        supplier: null,
        costPrice: '10.00',
        sellingPrice: '8500.00',
        minimumStock: 15,
        status: 'INACTIVE',
        quantity: 7,
      });
    });

    it('refuses unknown and inactive references without leaving rows behind', async () => {
      const categoryId = await newCategory();
      const supplierId = await newSupplier();
      await prisma.supplier.update({ where: { id: supplierId }, data: { status: 'INACTIVE' } });

      expect((await call('post', '/products', productBody('a', randomUUID()))).status).toBe(404);
      for (const [reference, status] of [
        [randomUUID(), 404],
        [supplierId, 409],
      ] as const) {
        const body = productBody('b', categoryId, { supplierId: reference });
        expect((await call('post', '/products', body)).status).toBe(status);
      }
      expect(await prisma.product.count({ where: { sku: { contains: tag } } })).toBe(0);
    });

    it('keeps SKUs unique, concurrently and after soft deletion', async () => {
      const categoryId = await newCategory();
      const results = await Promise.all(
        Array.from({ length: 4 }, () => call('post', '/products', productBody('dup', categoryId))),
      );
      expect(results.map((r) => r.status).sort()).toEqual([201, 409, 409, 409]);
      expect(
        await prisma.inventoryBalance.count({ where: { product: { sku: { contains: tag } } } }),
      ).toBe(1);

      const { id } = results.find((r) => r.status === 201)!.body.data;
      await call('delete', `/products/${id}`);
      expect((await call('post', '/products', productBody('dup', categoryId))).status).toBe(409);

      const other = await newProduct('free', categoryId);
      const taken = await call('patch', `/products/${other.id}`, { sku: `dup-${tag}` });
      expect(taken.body.error.code).toBe('DUPLICATE_RESOURCE');
    });

    it('keeps SKUs unique ignoring case, also after soft deletion', async () => {
      const categoryId = await newCategory();
      const product = await newProduct('abc', categoryId);
      const variant = `ABC-${tag}`;
      const create = () => call('post', '/products', { ...productBody('x', categoryId), sku: variant });
      const other = await newProduct('other', categoryId);

      for (const res of [
        await create(),
        await call('patch', `/products/${other.id}`, { sku: variant }),
      ]) {
        expect(res.status).toBe(409);
        expect(res.body.error.code).toBe('DUPLICATE_RESOURCE');
      }
      // A product may change the case of its own SKU.
      const own = await call('patch', `/products/${product.id}`, { sku: variant });
      expect(own.body.data.sku).toBe(variant);

      await call('delete', `/products/${product.id}`);
      expect((await create()).status).toBe(409);
    });

    it('creates one product from concurrent SKU case variants', async () => {
      const categoryId = await newCategory();
      const results = await Promise.all(
        ['sku', 'SKU', 'Sku', 'sKu'].map((sku) =>
          call('post', '/products', productBody(sku, categoryId)),
        ),
      );

      expect(results.map((r) => r.status).sort()).toEqual([201, 409, 409, 409]);
      expect(
        await prisma.inventoryBalance.count({ where: { product: { categoryId } } }),
      ).toBe(1);
    });

    it('accepts its own SKU and its current inactive category in any letter case', async () => {
      const categoryId = await newCategory();
      const { id } = await newProduct('same', categoryId);
      await call('patch', `/categories/${categoryId}`, { status: 'INACTIVE' });

      const res = await call('patch', `/products/${id}`, {
        sku: `same-${tag}`,
        categoryId: categoryId.toUpperCase(),
      });

      expect(res.status).toBe(200);
    });

    it('is soft-deleted once, keeping its rows', async () => {
      const { id } = await newProduct('gone', await newCategory());

      const results = await Promise.all(
        Array.from({ length: 4 }, () => call('delete', `/products/${id}`)),
      );
      expect(results.map((r) => r.status).sort()).toEqual([200, 404, 404, 404]);
      expect(results.find((r) => r.status === 200)!.body.data).toEqual({
        id,
        status: 'DELETED',
        deletedAt: expect.any(String),
      });

      expect((await call('get', `/products/${id}`)).status).toBe(404);
      expect((await call('patch', `/products/${id}`, { status: 'ACTIVE' })).status).toBe(404);
      expect((await list('')).items).toEqual([]);
      expect(await prisma.product.findUnique({ where: { id } })).toMatchObject({
        status: 'DELETED',
      });
      expect(await prisma.inventoryBalance.count({ where: { productId: id } })).toBe(1);
    });

    it('searches, filters, sorts and paginates', async () => {
      const first = await newCategory('First');
      const second = await newCategory('Second');
      const supplierId = await newSupplier();
      await newProduct('b', first, { costPrice: '100.00', sellingPrice: '1.00', supplierId });
      await newProduct('a', first, { costPrice: '9.00', sellingPrice: '3.00' });
      const c = await newProduct('c', second, { costPrice: '20.00', sellingPrice: '2.00' });
      await call('patch', `/products/${c.id}`, { status: 'INACTIVE' });

      expect(skus(await list(''))).toEqual(['c', 'a', 'b']);
      expect(skus(await list('sortBy=name&sortOrder=asc'))).toEqual(['a', 'b', 'c']);
      expect(skus(await list('sortBy=sku&sortOrder=desc'))).toEqual(['c', 'b', 'a']);
      // Numeric, not textual, order.
      expect(skus(await list('sortBy=costPrice&sortOrder=asc'))).toEqual(['a', 'c', 'b']);
      expect(skus(await list('sortBy=sellingPrice&sortOrder=asc'))).toEqual(['b', 'c', 'a']);
      expect(skus(await list('sortBy=createdAt&sortOrder=asc'))).toEqual(['b', 'a', 'c']);
      expect(skus(await list(`categoryId=${first}`))).toEqual(['a', 'b']);
      expect(skus(await list(`supplierId=${supplierId}`))).toEqual(['b']);
      expect(skus(await list('status=INACTIVE'))).toEqual(['c']);
      expect(skus(await list(`status=ACTIVE&categoryId=${second}`))).toEqual([]);

      const page = await list('sortBy=name&sortOrder=asc&limit=2&page=2');
      expect(skus(page)).toEqual(['c']);
      expect(page.pagination).toEqual({ page: 2, limit: 2, totalItems: 3, totalPages: 2 });

      // Name or SKU, ignoring case, with LIKE wildcards taken literally.
      const found = async (search: string) =>
        (await call('get', `/products?search=${encodeURIComponent(search)}`)).body.data;
      expect(skus(await found(`A-${tag.toUpperCase()}`))).toEqual(['a']);
      expect(skus(await found('product a'))).toContain('a');
      expect(skus(await found(`%-${tag}`))).toEqual([]);
      expect(skus(await found(`_-${tag}`))).toEqual([]);
    });
  });

  describe('concurrency', () => {
    /** Starts a request while another transaction holds an uncommitted change. */
    const whileUncommitted = async (
      change: (tx: Parameters<Parameters<PrismaClient['$transaction']>[0]>[0]) => Promise<unknown>,
      send: () => PromiseLike<request.Response>,
    ) => {
      let pending: Promise<request.Response> | undefined;
      await prisma.$transaction(
        async (tx) => {
          await change(tx);
          const [own] = await tx.$queryRaw<{ pid: number }[]>`SELECT pg_backend_pid() AS pid`;
          pending = Promise.resolve(send());
          await untilBlockedBy(own!.pid);
        },
        { timeout: 15_000 },
      );
      return pending!;
    };

    /** Waits until a query is blocked by that backend, so that it commits only afterwards. */
    const untilBlockedBy = (pid: number) =>
      vi.waitFor(
        async () => {
          const [row] = await prisma.$queryRaw<{ waiting: number }[]>`
            SELECT count(*)::int AS waiting FROM pg_stat_activity
            WHERE ${pid}::int = ANY(pg_blocking_pids(pid))`;
          expect(row!.waiting).toBeGreaterThan(0);
        },
        { timeout: 5_000, interval: 20 },
      );

    it('does not assign a category that is being deactivated', async () => {
      const categoryId = await newCategory();

      const res = await whileUncommitted(
        (tx) => tx.category.update({ where: { id: categoryId }, data: { status: 'INACTIVE' } }),
        () => call('post', '/products', productBody('late', categoryId)),
      );

      expect(res.status).toBe(409);
      expect(await prisma.product.count({ where: { categoryId } })).toBe(0);
    });

    it('does not assign a supplier that is being deactivated', async () => {
      const categoryId = await newCategory();
      const supplierId = await newSupplier();

      const res = await whileUncommitted(
        (tx) => tx.supplier.update({ where: { id: supplierId }, data: { status: 'INACTIVE' } }),
        () => call('post', '/products', productBody('late', categoryId, { supplierId })),
      );

      expect(res.status).toBe(409);
      expect(await prisma.product.count({ where: { categoryId } })).toBe(0);
    });

    it('does not move a product into a category that is being deactivated', async () => {
      const { id } = await newProduct('move', await newCategory());
      const categoryId = await newCategory('Target');

      const res = await whileUncommitted(
        (tx) => tx.category.update({ where: { id: categoryId }, data: { status: 'INACTIVE' } }),
        () => call('patch', `/products/${id}`, { categoryId }),
      );

      expect(res.status).toBe(409);
    });

    it('does not delete a category that is gaining its first product', async () => {
      const categoryId = await newCategory();

      const res = await whileUncommitted(
        (tx) =>
          tx.product.create({
            data: {
              name: 'First',
              sku: `first-${tag}`,
              categoryId,
              costPrice: '1',
              sellingPrice: '1',
              inventoryBalance: { create: {} },
            },
          }),
        () => call('delete', `/categories/${categoryId}`),
      );

      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('RESOURCE_IN_USE');
    });

    it('does not update a product that is being deleted', async () => {
      const { id } = await newProduct('race', await newCategory());

      const res = await whileUncommitted(
        (tx) =>
          tx.product.update({ where: { id }, data: { status: 'DELETED', deletedAt: new Date() } }),
        () => call('patch', `/products/${id}`, { status: 'ACTIVE' }),
      );

      expect(res.status).toBe(404);
      expect(await prisma.product.findUnique({ where: { id } })).toMatchObject({
        status: 'DELETED',
      });
    });

    it('never leaves a product without its category when creation races deletion', async () => {
      for (let i = 0; i < 5; i += 1) {
        const categoryId = await newCategory(`Race${i}`);
        const [created, deleted] = await Promise.all([
          call('post', '/products', productBody(`r${i}`, categoryId)),
          call('delete', `/categories/${categoryId}`),
        ]);
        // Whichever commits first wins.
        expect([
          [201, 409],
          [404, 200],
        ]).toContainEqual([created.status, deleted.status]);
      }
    });
  });

  it('is refused by the database for negative values', async () => {
    const { id } = await newProduct('check', await newCategory());

    await expect(
      prisma.product.update({ where: { id }, data: { costPrice: '-1' } }),
    ).rejects.toThrow();
    await expect(
      prisma.inventoryBalance.update({ where: { productId: id }, data: { quantity: -1 } }),
    ).rejects.toThrow();
  });
});
