/**
 * Runs stock operations against a real, migrated PostgreSQL database. Skipped unless
 * TEST_DATABASE_URL is set; never point it at a database whose data matters (see
 * auth.integration.test.ts).
 */
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Prisma, PrismaClient, UserRole } from '@prisma/client';

const databaseUrl = process.env['TEST_DATABASE_URL'];

// The role comes from here, so that no active Admin is stored: other tests count those.
const roles = vi.hoisted(() => new Map<string, UserRole>());

vi.mock('../auth/auth.repository', () => ({
  findUserByIdRepository: async (id: string) => ({
    id,
    firstName: 'Test',
    lastName: 'User',
    email: 'user@test.local',
    role: roles.get(id),
    status: 'ACTIVE',
  }),
}));

describe.skipIf(!databaseUrl)('stock operations against PostgreSQL', () => {
  // Marks every row this file creates.
  const tag = randomUUID();
  let prisma: PrismaClient;
  let app: Parameters<typeof request>[0];
  let sign: (userId: string) => string;
  let service: typeof import('./stock.service.js');
  let categoryId: string;
  const users = {} as Record<UserRole, string>;

  beforeAll(async () => {
    vi.stubEnv('DATABASE_URL', databaseUrl!);
    vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    ({ prisma } = await import('../../lib/prisma.js'));
    const { createApp } = await import('../../app.js');
    ({ signAccessToken: sign } = await import('../auth/auth.tokens.js'));
    service = await import('./stock.service.js');
    app = createApp();
    categoryId = (await prisma.category.create({ data: { name: `Stock ${tag}` } })).id;
    for (const role of ['ADMIN', 'MANAGER', 'EMPLOYEE'] as const) {
      const user = await prisma.user.create({
        data: {
          firstName: 'Test',
          lastName: role,
          email: `stock-${role}-${tag}@test.local`,
          passwordHash: 'unused',
          role: 'EMPLOYEE',
          status: 'INACTIVE',
        },
      });
      users[role] = user.id;
      roles.set(user.id, role);
    }
  });

  afterEach(async () => {
    const product = { categoryId };
    await prisma.stockMovement.deleteMany({ where: { product } });
    await prisma.inventoryBalance.deleteMany({ where: { product } });
    await prisma.product.deleteMany({ where: product });
    await prisma.supplier.deleteMany({ where: { name: { contains: tag } } });
  });

  afterAll(async () => {
    await prisma?.user.deleteMany({ where: { email: { contains: tag } } });
    if (categoryId) await prisma.category.delete({ where: { id: categoryId } });
    await prisma?.$disconnect();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  const newProduct = async (quantity = 0): Promise<string> => {
    const product = await prisma.product.create({
      data: {
        name: 'Stocked',
        sku: `stock-${randomUUID()}`,
        categoryId,
        costPrice: '1',
        sellingPrice: '2',
        inventoryBalance: { create: { quantity } },
      },
    });
    return product.id;
  };

  const newSupplier = async (): Promise<string> =>
    (await prisma.supplier.create({ data: { name: `Supplier ${tag}` } })).id;

  const send = (direction: 'in' | 'out', body: object, role: UserRole = 'EMPLOYEE') =>
    request(app)
      .post(`/api/v1/stock/${direction}`)
      .set('Authorization', `Bearer ${sign(users[role])}`)
      .send(body);

  const stockIn = (productId: string, quantity: number, extra: object = {}) =>
    send('in', { productId, quantity, reason: 'PURCHASE', ...extra });

  const stockOut = (productId: string, quantity: number) =>
    send('out', { productId, quantity, reason: 'DAMAGED' });

  const quantityOf = async (productId: string) =>
    (await prisma.inventoryBalance.findUniqueOrThrow({ where: { productId } })).quantity;

  const movementsOf = (productId: string) => prisma.stockMovement.findMany({ where: { productId } });

  /** Every movement starts where another ended, from `start` to the current balance. */
  const expectUnbrokenHistory = async (productId: string, start: number) => {
    const remaining = await movementsOf(productId);
    let level = start;
    while (remaining.length > 0) {
      const next = remaining.findIndex((m) => m.previousStock === level);
      expect(next, `no movement starts at ${level}`).toBeGreaterThanOrEqual(0);
      const [movement] = remaining.splice(next, 1);
      const change = movement!.type === 'IN' ? movement!.quantity : -movement!.quantity;
      expect(movement!.newStock).toBe(level + change);
      level = movement!.newStock;
    }
    expect(await quantityOf(productId)).toBe(level);
  };

  it('records stock in and stock out with the balance and history', async () => {
    const productId = await newProduct();
    const supplierId = await newSupplier();

    const received = await send('in', {
      productId,
      quantity: 20,
      reason: 'INITIAL_STOCK',
      supplierId,
      reference: 'INV-1',
      notes: 'First',
    });
    const removed = await stockOut(productId, 5);

    expect(received.status).toBe(201);
    expect(received.body.data.movement).toMatchObject({
      type: 'IN',
      previousStock: 0,
      newStock: 20,
    });
    expect(removed.body.data.balance).toEqual({ productId, quantity: 15 });
    expect(
      await prisma.stockMovement.findUnique({ where: { id: received.body.data.movement.id } }),
    ).toMatchObject({ supplierId, reference: 'INV-1', notes: 'First', correctsMovementId: null });
    expect(await movementsOf(productId)).toHaveLength(2);
    await expectUnbrokenHistory(productId, 0);
  });

  it.each(['ADMIN', 'MANAGER', 'EMPLOYEE'] as const)(
    'lets %s move stock and records them as the performer',
    async (role) => {
      const productId = await newProduct(1);

      const results = [
        await send('in', { productId, quantity: 2, reason: 'PURCHASE' }, role),
        await send('out', { productId, quantity: 3, reason: 'LOST' }, role),
      ];

      expect(results.map((r) => r.status)).toEqual([201, 201]);
      expect((await movementsOf(productId)).map((m) => m.userId)).toEqual([
        users[role],
        users[role],
      ]);
    },
  );

  it('changes nothing when an operation is refused', async () => {
    const productId = await newProduct(3);
    const supplierId = await newSupplier();
    await prisma.supplier.update({ where: { id: supplierId }, data: { status: 'INACTIVE' } });
    const inactive = await newProduct(3);
    await prisma.product.update({ where: { id: inactive }, data: { status: 'INACTIVE' } });
    const deleted = await newProduct(3);
    await prisma.product.update({ where: { id: deleted }, data: { status: 'DELETED' } });

    const results = [
      await stockOut(productId, 4),
      await stockIn(productId, 1, { supplierId }),
      await stockIn(productId, 1, { supplierId: randomUUID() }),
      await stockIn(productId, 2_147_483_647),
      await stockIn(inactive, 1),
      await stockOut(inactive, 1),
      await stockIn(deleted, 1),
      await stockOut(randomUUID(), 1),
    ];

    expect(results.map((r) => [r.status, r.body.error.code])).toEqual([
      [409, 'INSUFFICIENT_STOCK'],
      [409, 'INVALID_OPERATION'],
      [404, 'RESOURCE_NOT_FOUND'],
      [409, 'INVALID_OPERATION'],
      [409, 'INVALID_OPERATION'],
      [409, 'INVALID_OPERATION'],
      [404, 'RESOURCE_NOT_FOUND'],
      [404, 'RESOURCE_NOT_FOUND'],
    ]);
    for (const id of [productId, inactive, deleted]) {
      expect(await quantityOf(id)).toBe(3);
      expect(await movementsOf(id)).toEqual([]);
    }
  });

  it.each(['in', 'out'] as const)(
    'rolls the balance back when stock %s cannot write its history record',
    async (direction) => {
      const productId = await newProduct(8);
      const input = { productId, quantity: 5 };
      // No such user, so the insert that follows the balance update fails.
      const operation =
        direction === 'in'
          ? service.stockInService({ ...input, reason: 'PURCHASE' }, randomUUID())
          : service.stockOutService({ ...input, reason: 'LOST' }, randomUUID());

      await expect(operation).rejects.toThrow();
      expect(await quantityOf(productId)).toBe(8);
      expect(await movementsOf(productId)).toEqual([]);
    },
  );

  it('refuses initial stock after any movement', async () => {
    const productId = await newProduct();
    await stockIn(productId, 1);
    await stockOut(productId, 1);

    const res = await stockIn(productId, 5, { reason: 'INITIAL_STOCK' });

    expect(res.body.error.code).toBe('INVALID_OPERATION');
    expect(await quantityOf(productId)).toBe(0);
  });

  describe('concurrency', () => {
    /** Starts a request while another transaction holds an uncommitted change. */
    const whileUncommitted = async (
      change: (tx: Prisma.TransactionClient) => Promise<unknown>,
      start: () => PromiseLike<request.Response>,
    ) => {
      let pending: Promise<request.Response> | undefined;
      await prisma.$transaction(
        async (tx) => {
          await change(tx);
          const [own] = await tx.$queryRaw<{ pid: number }[]>`SELECT pg_backend_pid() AS pid`;
          pending = Promise.resolve(start());
          // Commit only once the request is waiting for this very transaction.
          await vi.waitFor(
            async () => {
              const [row] = await prisma.$queryRaw<{ waiting: number }[]>`
                SELECT count(*)::int AS waiting FROM pg_stat_activity
                WHERE ${own!.pid}::int = ANY(pg_blocking_pids(pid))`;
              expect(row!.waiting).toBeGreaterThan(0);
            },
            { timeout: 3_000, interval: 20 },
          );
        },
        { timeout: 15_000 },
      );
      return pending!;
    };

    it('waits for the balance lock and then uses the committed quantity', async () => {
      const productId = await newProduct(10);

      const res = await whileUncommitted(
        (tx) => tx.inventoryBalance.update({ where: { productId }, data: { quantity: 2 } }),
        () => stockOut(productId, 5),
      );

      expect(res.body.error.code).toBe('INSUFFICIENT_STOCK');
      expect(await quantityOf(productId)).toBe(2);
    });

    it.each(['INACTIVE', 'DELETED'] as const)(
      'does not move stock of a product that is becoming %s',
      async (status) => {
        const productId = await newProduct(10);

        const res = await whileUncommitted(
          (tx) => tx.product.update({ where: { id: productId }, data: { status } }),
          () => stockIn(productId, 1),
        );

        expect(res.status).toBe(status === 'DELETED' ? 404 : 409);
        expect(await quantityOf(productId)).toBe(10);
        expect(await movementsOf(productId)).toEqual([]);
      },
    );

    it('does not receive from a supplier that is being deactivated', async () => {
      const productId = await newProduct();
      const supplierId = await newSupplier();

      const res = await whileUncommitted(
        (tx) => tx.supplier.update({ where: { id: supplierId }, data: { status: 'INACTIVE' } }),
        () => stockIn(productId, 1, { supplierId }),
      );

      expect(res.body.error.code).toBe('INVALID_OPERATION');
      expect(await movementsOf(productId)).toEqual([]);
    });

    it('never sells more than is in stock', async () => {
      const productId = await newProduct(5);

      const results = await Promise.all(Array.from({ length: 12 }, () => stockOut(productId, 1)));

      expect(results.map((r) => r.status).sort()).toEqual([
        ...Array<number>(5).fill(201),
        ...Array<number>(7).fill(409),
      ]);
      expect(await quantityOf(productId)).toBe(0);
      expect(await movementsOf(productId)).toHaveLength(5);
      await expectUnbrokenHistory(productId, 5);
    });

    it('loses no update when stock moves in both directions at once', async () => {
      const productId = await newProduct(100);

      const results = await Promise.all(
        Array.from({ length: 12 }, (_, i) =>
          i % 2 === 0 ? stockIn(productId, 7) : stockOut(productId, 3),
        ),
      );

      expect(results.map((r) => r.status)).toEqual(Array<number>(12).fill(201));
      expect(await quantityOf(productId)).toBe(124);
      await expectUnbrokenHistory(productId, 100);
    });

    it('records initial stock once', async () => {
      const productId = await newProduct();

      const results = await Promise.all(
        Array.from({ length: 6 }, () => stockIn(productId, 9, { reason: 'INITIAL_STOCK' })),
      );

      expect(results.map((r) => r.status).sort()).toEqual([201, 409, 409, 409, 409, 409]);
      expect(await quantityOf(productId)).toBe(9);
      expect(await movementsOf(productId)).toHaveLength(1);
    });
  });
});
