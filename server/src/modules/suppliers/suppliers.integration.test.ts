/**
 * Runs suppliers against a real, migrated PostgreSQL database. Skipped unless
 * TEST_DATABASE_URL is set; never point it at a database whose data matters (see
 * auth.integration.test.ts).
 */
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Prisma, PrismaClient } from '@prisma/client';

const databaseUrl = process.env['TEST_DATABASE_URL'];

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

describe.skipIf(!databaseUrl)('suppliers against PostgreSQL', () => {
  // Marks every row this file creates.
  const tag = randomUUID();
  let prisma: PrismaClient;
  let app: Parameters<typeof request>[0];
  let token: string;
  let categoryId: string;
  let userId: string;

  beforeAll(async () => {
    vi.stubEnv('DATABASE_URL', databaseUrl!);
    vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    ({ prisma } = await import('../../lib/prisma.js'));
    const { createApp } = await import('../../app.js');
    const { signAccessToken } = await import('../auth/auth.tokens.js');
    app = createApp();
    token = signAccessToken(randomUUID());
    categoryId = (await prisma.category.create({ data: { name: `Suppliers ${tag}` } })).id;
    // Stock movements need a performer. Not an active Admin, as other tests count those.
    userId = (
      await prisma.user.create({
        data: {
          firstName: 'Test',
          lastName: 'User',
          email: `supplier-test-${tag}@test.local`,
          passwordHash: 'unused',
          role: 'EMPLOYEE',
          status: 'INACTIVE',
        },
      })
    ).id;
  });

  const removeCreatedRows = async () => {
    await prisma.stockMovement.deleteMany({ where: { userId } });
    await prisma.inventoryBalance.deleteMany({ where: { product: { categoryId } } });
    await prisma.product.deleteMany({ where: { categoryId } });
    await prisma.supplier.deleteMany({ where: { name: { contains: tag } } });
  };

  afterEach(removeCreatedRows);
  afterAll(async () => {
    if (userId) await prisma.user.delete({ where: { id: userId } });
    if (categoryId) await prisma.category.delete({ where: { id: categoryId } });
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

  const newSupplier = async (name = 'Supplier'): Promise<string> =>
    (await call('post', '/suppliers', { name: `${name} ${tag}` })).body.data.id;

  const productBody = (sku: string, supplierId: string) => ({
    name: `Product ${sku}`,
    sku: `${sku}-${tag}`,
    categoryId,
    supplierId,
    costPrice: '10.00',
    sellingPrice: '20.00',
  });

  const newProduct = async (sku: string, supplierId: string): Promise<string> =>
    (await call('post', '/products', productBody(sku, supplierId))).body.data.id;

  /** A movement that names the supplier, for a product that does not. */
  const movementData = async (supplierId: string) => {
    const product = await prisma.product.create({
      data: {
        name: 'Moved',
        sku: `moved-${randomUUID()}`,
        categoryId,
        costPrice: '1',
        sellingPrice: '1',
      },
    });
    return {
      productId: product.id,
      userId,
      supplierId,
      type: 'IN' as const,
      quantity: 1,
      previousStock: 0,
      newStock: 1,
      reason: 'PURCHASE',
    };
  };

  const expectInUse = async (res: request.Response, supplierId: string) => {
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('RESOURCE_IN_USE');
    expect(await prisma.supplier.count({ where: { id: supplierId } })).toBe(1);
  };

  it('creates, reads, updates and deletes', async () => {
    const fields = {
      name: `ABC ${tag}`,
      contactPerson: 'John Smith',
      email: 'Contact@example.com',
      phone: '+37400000000',
      address: 'Yerevan, Armenia',
      description: 'Electronics supplier',
    };
    const created = await call('post', '/suppliers', fields);
    const { id } = created.body.data;
    const expected = { id, ...fields, status: 'ACTIVE', productCount: 0 };

    expect(created.status).toBe(201);
    expect(created.body.data).toEqual(expected);
    expect((await call('get', `/suppliers/${id}`)).body.data).toEqual(expected);

    const updated = await call('patch', `/suppliers/${id}`, { email: null, status: 'INACTIVE' });
    expect(updated.body.data).toEqual({ ...expected, email: null, status: 'INACTIVE' });

    const deleted = await call('delete', `/suppliers/${id}`);
    expect(deleted.body.data).toEqual({ message: 'Supplier deleted successfully.' });
    expect((await call('get', `/suppliers/${id}`)).status).toBe(404);
    expect((await call('delete', `/suppliers/${id}`)).status).toBe(404);
    expect((await call('patch', `/suppliers/${id}`, { name: 'x' })).status).toBe(404);
  });

  // Each decoy matches the search only if the wildcard is left unescaped.
  it.each([
    ['_', 'Under_score', 'UnderXscore'],
    ['%', 'Per%cent', 'PerXXcent'],
  ])('takes %s in a search literally', async (_wildcard, name, decoy) => {
    await newSupplier(name);
    await newSupplier(decoy);

    const res = await call('get', `/suppliers?search=${encodeURIComponent(`${name} ${tag}`)}`);

    expect(res.body.data.items.map((s: { name: string }) => s.name)).toEqual([`${name} ${tag}`]);
  });

  it('searches names without case, filters by status and paginates', async () => {
    const a = await newSupplier('Under_score');
    await newSupplier('Underscore');
    await call('patch', `/suppliers/${a}`, { status: 'INACTIVE' });
    const names = async (query: string) =>
      (await call('get', `/suppliers?${query}`)).body.data.items.map((s: { name: string }) =>
        s.name.replace(` ${tag}`, ''),
      );

    expect(await names(`search=${tag}`)).toEqual(['Underscore', 'Under_score']);
    expect(await names(`search=${tag.toUpperCase()}&status=INACTIVE`)).toEqual(['Under_score']);
    expect(await names(`search=${tag}&limit=1&page=2`)).toEqual(['Under_score']);
  });

  it('allows two suppliers with the same name', async () => {
    expect(await newSupplier('Twin')).not.toBe(await newSupplier('Twin'));
  });

  it('cannot be deleted while any product, even a deleted one, refers to it', async () => {
    const id = await newSupplier();
    const productId = await newProduct('ref', id);
    const count = async () => (await call('get', `/suppliers/${id}`)).body.data.productCount;

    expect(await count()).toBe(1);
    await expectInUse(await call('delete', `/suppliers/${id}`), id);

    await call('delete', `/products/${productId}`);
    expect(await count()).toBe(0);
    await expectInUse(await call('delete', `/suppliers/${id}`), id);
  });

  it('cannot be deleted while a stock movement refers to it', async () => {
    const id = await newSupplier();
    await prisma.stockMovement.create({ data: await movementData(id) });

    await expectInUse(await call('delete', `/suppliers/${id}`), id);
  });

  describe('concurrency', () => {
    /** Starts a request while another transaction holds an uncommitted change. */
    const whileUncommitted = async (
      change: (tx: Prisma.TransactionClient) => Promise<unknown>,
      send: () => PromiseLike<request.Response>,
    ) => {
      let pending: Promise<request.Response> | undefined;
      await prisma.$transaction(
        async (tx) => {
          await change(tx);
          const [own] = await tx.$queryRaw<{ pid: number }[]>`SELECT pg_backend_pid() AS pid`;
          pending = Promise.resolve(send());
          // Commit only once the request is waiting for this very transaction.
          await vi.waitFor(
            async () => {
              const [row] = await prisma.$queryRaw<{ waiting: number }[]>`
                SELECT count(*)::int AS waiting FROM pg_stat_activity
                WHERE ${own!.pid}::int = ANY(pg_blocking_pids(pid))`;
              expect(row!.waiting).toBeGreaterThan(0);
            },
            { timeout: 5_000, interval: 20 },
          );
        },
        { timeout: 15_000 },
      );
      return pending!;
    };

    it('does not delete a supplier that is gaining its first product', async () => {
      const id = await newSupplier();

      const res = await whileUncommitted(
        (tx) =>
          tx.product.create({
            data: {
              name: 'First',
              sku: `first-${tag}`,
              categoryId,
              supplierId: id,
              costPrice: '1',
              sellingPrice: '1',
            },
          }),
        () => call('delete', `/suppliers/${id}`),
      );

      await expectInUse(res, id);
    });

    it('does not delete a supplier that is gaining its first stock movement', async () => {
      const id = await newSupplier();
      const data = await movementData(id);

      const res = await whileUncommitted(
        (tx) => tx.stockMovement.create({ data }),
        () => call('delete', `/suppliers/${id}`),
      );

      await expectInUse(res, id);
    });

    it('does not assign a supplier that is being deleted', async () => {
      const id = await newSupplier();

      const res = await whileUncommitted(
        (tx) => tx.supplier.delete({ where: { id } }),
        () => call('post', '/products', productBody('late', id)),
      );

      expect(res.status).toBe(404);
      expect(await prisma.product.count({ where: { categoryId } })).toBe(0);
    });

    it('lets one side win when assignment races deletion', async () => {
      for (let i = 0; i < 5; i += 1) {
        const id = await newSupplier(`Race${i}`);
        const [created, deleted] = await Promise.all([
          call('post', '/products', productBody(`r${i}`, id)),
          call('delete', `/suppliers/${id}`),
        ]);
        expect([
          [201, 409],
          [404, 200],
        ]).toContainEqual([created.status, deleted.status]);
      }
    });
  });
});
