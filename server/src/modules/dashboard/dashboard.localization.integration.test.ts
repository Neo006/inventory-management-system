/**
 * Runs the translated names of the dashboard against a real, migrated PostgreSQL database.
 * Skipped unless TEST_DATABASE_URL is set; never point it at a database whose data matters
 * (see auth.integration.test.ts). Unlike dashboard.integration.test.ts it shares that
 * database, so it looks only at its own rows and removes only those, by id.
 */
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { PrismaClient } from '@prisma/client';

const databaseUrl = process.env['TEST_DATABASE_URL'];

// Authentication against the database is covered by its own tests.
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

interface Names {
  name: string;
  nameHy: string | null;
  nameRu: string | null;
}

type Key = 'anchor' | 'bolt' | 'clamp' | 'drill' | 'epoxy' | 'washer';

// Chosen so that each language gives a different order. Clamp has no translation and Epoxy
// no Russian one. Washer's translations are Latin and sort before "Clamp", so a missing
// translation placed first or last, rather than by its English name, changes the order.
const NAMES: Record<Key, Names> = {
  anchor: { name: 'Anchor', nameHy: 'Գամ', nameRu: 'Ведро' },
  bolt: { name: 'Bolt', nameHy: 'Ապակի', nameRu: 'Гайка' },
  clamp: { name: 'Clamp', nameHy: null, nameRu: null },
  drill: { name: 'Drill', nameHy: 'Բանալի', nameRu: 'Анкер' },
  epoxy: { name: 'Epoxy', nameHy: 'Դանակ', nameRu: null },
  washer: { name: 'Washer', nameHy: 'Aardvark', nameRu: 'Aardvark' },
};
const KEYS = Object.keys(NAMES) as Key[];

const ORDER: Record<'en' | 'hy' | 'ru', Key[]> = {
  en: ['anchor', 'bolt', 'clamp', 'drill', 'epoxy', 'washer'],
  hy: ['washer', 'clamp', 'bolt', 'drill', 'anchor', 'epoxy'],
  ru: ['washer', 'clamp', 'epoxy', 'drill', 'anchor', 'bolt'],
};
const LANGS = ['en', 'hy', 'ru'] as const;

// Each list gets its own set of the products above, told apart by quantity.
const LISTS = [
  { path: 'low-stock', quantity: 5 },
  { path: 'out-of-stock', quantity: 0 },
] as const;

describe.skipIf(!databaseUrl)('dashboard translated names against PostgreSQL', () => {
  // Every id this file creates. Cleanup deletes these and nothing else, and an empty list
  // matches no row, so a setup that fails part way cannot widen it.
  const created = {
    users: [] as string[],
    categories: [] as string[],
    products: [] as string[],
    movements: [] as string[],
  };
  const ids: Record<'low-stock' | 'out-of-stock', Partial<Record<Key, string>>> = {
    'low-stock': {},
    'out-of-stock': {},
  };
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

    // Marks the values that must be unique.
    const tag = randomUUID();
    // Not an Admin: the user management tests count the active ones.
    const user = await prisma.user.create({
      data: {
        firstName: 'Dashboard',
        lastName: 'Fixture',
        email: `dashboard-${tag}@test.local`,
        passwordHash: 'not-a-hash',
        role: 'EMPLOYEE',
      },
    });
    created.users.push(user.id);
    const category = await prisma.category.create({ data: { name: `Dashboard ${tag}` } });
    created.categories.push(category.id);

    for (const { path, quantity } of LISTS) {
      for (const key of KEYS) {
        const product = await prisma.product.create({
          data: {
            ...NAMES[key],
            sku: `${path}-${key}-${tag}`,
            categoryId: category.id,
            costPrice: '1.00',
            sellingPrice: '2.00',
            minimumStock: 10,
            inventoryBalance: { create: { quantity } },
          },
        });
        created.products.push(product.id);
        ids[path][key] = product.id;
      }
    }

    for (const key of KEYS) {
      const movement = await prisma.stockMovement.create({
        data: {
          productId: ids['low-stock'][key]!,
          userId: user.id,
          type: 'IN',
          quantity: 5,
          previousStock: 0,
          newStock: 5,
          reason: 'PURCHASE',
        },
      });
      created.movements.push(movement.id);
    }
  });

  afterAll(async () => {
    try {
      // In the order the foreign keys require.
      await prisma?.stockMovement.deleteMany({ where: { id: { in: created.movements } } });
      await prisma?.inventoryBalance.deleteMany({
        where: { productId: { in: created.products } },
      });
      await prisma?.product.deleteMany({ where: { id: { in: created.products } } });
      await prisma?.category.deleteMany({ where: { id: { in: created.categories } } });
      await prisma?.user.deleteMany({ where: { id: { in: created.users } } });
    } finally {
      await prisma?.$disconnect();
      vi.unstubAllEnvs();
      vi.restoreAllMocks();
    }
  });

  const get = async (path: string) => {
    const res = await request(app)
      .get(`/api/v1/dashboard/${path}`)
      .set('Authorization', `Bearer ${token}`);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res.body.data;
  };

  /** This file's items of a list, in the order given, read across all of its pages. */
  const ownItems = async (path: 'low-stock' | 'out-of-stock', query: string) => {
    const own = new Set(Object.values(ids[path]));
    const items: (Names & { id: string })[] = [];
    let page = 1;
    let totalPages: number;
    do {
      const data = await get(`${path}?limit=100&page=${page}${query}`);
      items.push(...data.items);
      totalPages = data.pagination.totalPages;
      page += 1;
    } while (page <= totalPages);
    return items.filter((item) => own.has(item.id));
  };

  describe.each(LISTS)('GET /dashboard/$path', ({ path }) => {
    it.each(LANGS)(
      'sorts by the name shown in %s, and returns every translation unchanged',
      async (lang) => {
        const items = await ownItems(path, `&lang=${lang}`);

        // A missing translation stays null: the English fallback only decides the order.
        expect(
          items.map(({ id, name, nameHy, nameRu }) => ({ id, name, nameHy, nameRu })),
        ).toEqual(ORDER[lang].map((key) => ({ id: ids[path][key], ...NAMES[key] })));
      },
    );

    it('sorts by the English name when no language is given', async () => {
      const items = await ownItems(path, '');

      expect(items.map((item) => item.id)).toEqual(ORDER.en.map((key) => ids[path][key]));
    });
  });

  it('returns every translation, or null, in recent movements', async () => {
    const movements: { id: string; product: Names & { id: string } }[] = await get(
      'recent-movements?limit=100',
    );

    const products = movements
      .filter((movement) => created.movements.includes(movement.id))
      .map(({ product: { id, name, nameHy, nameRu } }) => ({ id, name, nameHy, nameRu }));
    expect(products).toHaveLength(KEYS.length);
    expect(products).toEqual(
      expect.arrayContaining(KEYS.map((key) => ({ id: ids['low-stock'][key], ...NAMES[key] }))),
    );
  });
});
