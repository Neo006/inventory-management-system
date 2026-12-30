/**
 * Runs the multilingual product behaviour against a real, migrated PostgreSQL database.
 * Skipped unless TEST_DATABASE_URL is set; never point it at a database whose data matters
 * (see auth.integration.test.ts). It creates and removes only rows of its own.
 */
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { PrismaClient } from '@prisma/client';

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

describe.skipIf(!databaseUrl)('multilingual products against PostgreSQL', () => {
  // Part of every name and SKU, so that rows of this file neither collide with nor match others.
  const tag = randomUUID();
  const t = (name: string) => `${name} ${tag}`;
  let prisma: PrismaClient;
  let app: Parameters<typeof request>[0];
  let token: string;
  let userId: string;
  let categoryId: string;

  const category = () => ({
    name: t('Category'),
    nameHy: t('Բաժին'),
    nameRu: t('Раздел'),
  });

  beforeAll(async () => {
    vi.stubEnv('DATABASE_URL', databaseUrl!);
    vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    ({ prisma } = await import('../../lib/prisma.js'));
    const { createApp } = await import('../../app.js');
    const { signAccessToken } = await import('../auth/auth.tokens.js');
    app = createApp();
    // Stock movements need a performer. Not an active Admin, as other tests count those.
    userId = (
      await prisma.user.create({
        data: {
          firstName: 'Test',
          lastName: 'Performer',
          email: `products-test-${tag}@test.local`,
          passwordHash: 'unused',
          role: 'EMPLOYEE',
          status: 'INACTIVE',
        },
      })
    ).id;
    token = signAccessToken(userId);
    categoryId = (await prisma.category.create({ data: category() })).id;
  });

  afterEach(async () => {
    const product = { sku: { contains: tag } };
    await prisma.stockMovement.deleteMany({ where: { product } });
    await prisma.inventoryBalance.deleteMany({ where: { product } });
    await prisma.product.deleteMany({ where: product });
  });
  afterAll(async () => {
    if (categoryId) await prisma.category.delete({ where: { id: categoryId } });
    if (userId) await prisma.user.delete({ where: { id: userId } });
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
  const get = async (path: string) => {
    const res = await call('get', path);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res.body.data;
  };

  const body = (sku: string, extra: object = {}) => ({
    name: t(sku),
    sku: `${sku}-${tag}`,
    categoryId,
    costPrice: '1.00',
    sellingPrice: '2.00',
    minimumStock: 5,
    ...extra,
  });
  const create = async (sku: string, extra: object = {}): Promise<string> => {
    const res = await call('post', '/products', body(sku, extra));
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    return res.body.data.id;
  };

  /** Three products whose order differs between all three languages. */
  const createSortable = async () => ({
    a: await create('a', { name: t('Aaa'), nameHy: t('Գ'), nameRu: t('В') }),
    b: await create('b', { name: t('Bbb'), nameHy: t('Ա') }),
    c: await create('c', { name: t('Ccc'), nameRu: t('А') }),
  });
  // Latin letters sort before Cyrillic and Armenian ones.
  const ORDERS = [
    ['en', ['a', 'b', 'c']],
    ['hy', ['c', 'b', 'a']],
    ['ru', ['b', 'c', 'a']],
  ] as const;

  const full = () => ({
    name: t('Mouse'),
    nameHy: t('Մկնիկ'),
    nameRu: t('Мышь_ёж'),
    description: 'Optical',
    descriptionHy: 'Օպտիկական',
    descriptionRu: 'Оптическая',
  });

  it('returns every translation, also of the category', async () => {
    const res = await call('post', '/products', body('full', full()));

    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({
      ...full(),
      category: { id: categoryId, ...category() },
    });
    expect(await get(`/products/${res.body.data.id}`)).toEqual(res.body.data);
    expect((await get(`/products?search=${tag}`)).items).toEqual([res.body.data]);
  });

  it('keeps omitted fields, and removes translations sent as null or blank', async () => {
    const id = await create('partial', full());

    await call('patch', `/products/${id}`, { minimumStock: 1 });
    expect(await get(`/products/${id}`)).toMatchObject(full());

    await call('patch', `/products/${id}`, { nameHy: ' ', descriptionRu: null });
    expect(await get(`/products/${id}`)).toMatchObject({
      ...full(),
      nameHy: null,
      descriptionRu: null,
    });
  });

  it('accepts repeated names, and names the SKU as the duplicate field', async () => {
    await create('one', full());
    const other = await create('two', full());
    const details = [{ field: 'sku', message: 'This SKU is already taken.' }];

    const created = await call('post', '/products', body('ONE'));
    const updated = await call('patch', `/products/${other}`, { sku: `One-${tag}` });

    for (const res of [created, updated]) {
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('DUPLICATE_RESOURCE');
      expect(res.body.error.details).toEqual(details);
    }
  });

  it.each(ORDERS)('orders products by the names shown in %s, across pages', async (lang, order) => {
    const ids = await createSortable();
    const expected = order.map((key) => ids[key]);
    const query = `/products?categoryId=${categoryId}&sortBy=name&lang=${lang}`;

    for (const [sortOrder, sorted] of [
      ['asc', expected],
      ['desc', [...expected].reverse()],
    ] as const) {
      const paged: string[] = [];
      for (const page of [1, 2, 3]) {
        const data = await get(`${query}&sortOrder=${sortOrder}&limit=1&page=${page}`);
        expect(data.pagination).toEqual({ page, limit: 1, totalItems: 3, totalPages: 3 });
        paged.push(...data.items.map((item: { id: string }) => item.id));
      }
      expect(paged).toEqual(sorted);
    }
    expect((await get(`${query}&page=2`)).items).toEqual([]);
  });

  it.each(['en', 'hy', 'ru'])('breaks ties between equal %s names by id', async (lang) => {
    const ids = [await create('x', full()), await create('y', full())].sort();

    for (const sortOrder of ['asc', 'desc']) {
      const data = await get(
        `/products?search=${tag}&sortBy=name&sortOrder=${sortOrder}&lang=${lang}`,
      );
      expect(data.items.map((item: { id: string }) => item.id)).toEqual(ids);
    }
  });

  it.each(['en', 'hy', 'ru'])('applies every filter the same way in %s', async (lang) => {
    const ids = await createSortable();
    await call('patch', `/products/${ids.b}`, { status: 'INACTIVE' });
    await call('delete', `/products/${ids.c}`);
    const found = async (query: string) => {
      const data = await get(`/products?sortBy=name&sortOrder=asc&lang=${lang}&${query}`);
      expect(data.pagination.totalItems).toBe(data.items.length);
      return data.items.map((item: { id: string }) => item.id).sort();
    };

    expect(await found(`search=${tag}`)).toEqual([ids.a, ids.b].sort());
    expect(await found(`categoryId=${categoryId}&status=INACTIVE`)).toEqual([ids.b]);
    expect(await found(`categoryId=${categoryId}&status=ACTIVE`)).toEqual([ids.a]);
    expect(await found(`supplierId=${randomUUID()}`)).toEqual([]);
    expect(await found(`search=${encodeURIComponent(t('Ա'))}`)).toEqual([ids.b]);
  });

  it('searches products, balances and history in every language and by SKU', async () => {
    const id = await create('find', full());
    await create('other');
    const movement = await call('post', '/stock/in', {
      productId: id,
      quantity: 3,
      reason: 'PURCHASE',
    });
    expect(movement.status).toBe(201);
    const names = { name: t('Mouse'), nameHy: t('Մկնիկ'), nameRu: t('Мышь_ёж') };

    for (const term of [t('mouse'), t('ՄԿՆԻԿ'), t('МЫШЬ_ЁЖ'), `FIND-${tag}`]) {
      const search = `search=${encodeURIComponent(term)}`;
      for (const lang of ['en', 'hy']) {
        const products = await get(`/products?sortBy=name&lang=${lang}&${search}`);
        expect(products.items.map((item: { id: string }) => item.id)).toEqual([id]);
      }
      const balances = await get(`/stock/balances?${search}`);
      expect(balances.pagination.totalItems).toBe(1);
      expect(balances.items[0]).toEqual({
        productId: id,
        productName: names.name,
        productNameHy: names.nameHy,
        productNameRu: names.nameRu,
        sku: `find-${tag}`,
        category: { id: categoryId, ...category() },
        quantity: 3,
        minimumStock: 5,
        productStatus: 'ACTIVE',
        updatedAt: expect.stringMatching(/Z$/),
      });
      const history = await get(`/stock/history?${search}`);
      expect(history.pagination.totalItems).toBe(1);
      expect(history.items[0].product).toEqual({ id, ...names, sku: `find-${tag}` });
    }
    // The wildcard is taken literally.
    expect((await get(`/stock/balances?search=${encodeURIComponent('Мышь%ёж')}`)).items).toEqual([]);

    const movementId = movement.body.data.movement.id;
    expect((await get(`/stock/history/${movementId}`)).product).toMatchObject(names);
    const recent = await get('/dashboard/recent-movements?limit=100');
    expect(recent.find((item: { id: string }) => item.id === movementId).product).toEqual({
      id,
      ...names,
      sku: `find-${tag}`,
    });
  });

  it.each(ORDERS)('orders balances by the names shown in %s', async (lang, order) => {
    const ids = await createSortable();
    const paged: string[] = [];
    for (const page of [1, 2]) {
      const data = await get(`/stock/balances?search=${tag}&lang=${lang}&limit=2&page=${page}`);
      expect(data.pagination.totalItems).toBe(3);
      paged.push(...data.items.map((item: { productId: string }) => item.productId));
    }
    expect(paged).toEqual(order.map((key) => ids[key]));
  });

  describe.each([
    ['out-of-stock', 0],
    ['low-stock', 1],
  ] as const)('the %s list', (list, quantity) => {
    it.each(ORDERS)('is ordered by the names shown in %s', async (lang, order) => {
      const ids = await createSortable();
      await prisma.inventoryBalance.updateMany({
        where: { productId: { in: Object.values(ids) } },
        data: { quantity },
      });
      const own = new Set(Object.values(ids));
      type Item = { id: string; sku: string; nameHy: string | null };

      // The list covers the whole database, so other test files can shift its pages
      // while they are read: retried until a walk is undisturbed.
      await vi.waitFor(
        async () => {
          const items: Item[] = [];
          let page = 1;
          let totalPages = 1;
          let totalItems = -1;
          do {
            const data = await get(`/dashboard/${list}?lang=${lang}&limit=2&page=${page}`);
            if (totalItems >= 0) expect(data.pagination.totalItems).toBe(totalItems);
            ({ totalPages, totalItems } = data.pagination);
            items.push(...data.items);
            page += 1;
          } while (page <= totalPages);

          expect(items).toHaveLength(totalItems);
          expect(items.filter((item) => own.has(item.id)).map((item) => item.id)).toEqual(
            order.map((key) => ids[key]),
          );
          expect(items.find((item) => item.id === ids.b)).toMatchObject({
            nameHy: t('Ա'),
            nameRu: null,
          });
        },
        { timeout: 4000 },
      );
    });
  });
});
