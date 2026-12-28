/**
 * Runs the multilingual category behaviour against a real, migrated PostgreSQL database.
 * Skipped unless TEST_DATABASE_URL is set; never point it at a database whose data matters
 * (see auth.integration.test.ts).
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

describe.skipIf(!databaseUrl)('multilingual categories against PostgreSQL', () => {
  // Part of every name, so that rows of this file neither collide with nor match others.
  const tag = randomUUID();
  const t = (name: string) => `${name} ${tag}`;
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

  afterEach(async () => {
    await prisma.category.deleteMany({ where: { name: { contains: tag } } });
  });
  afterAll(async () => {
    await prisma?.$disconnect();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  type Method = 'get' | 'post' | 'patch';
  const call = (method: Method, path = '', body?: object) => {
    const req = request(app)
      [method](`/api/v1/categories${path}`)
      .set('Authorization', `Bearer ${token}`);
    return body ? req.send(body) : req;
  };
  const create = async (body: object): Promise<string> => {
    const res = await call('post', '', body);
    expect(res.status).toBe(201);
    return res.body.data.id;
  };
  const read = async (id: string) => (await call('get', `/${id}`)).body.data;
  const expectTaken = (res: request.Response, field: string) => {
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('DUPLICATE_RESOURCE');
    expect(res.body.error.details).toEqual([{ field, message: 'This name is already taken.' }]);
  };

  const full = () => ({
    name: t('Electronics'),
    nameHy: t('Էլեկտրոնիկա'),
    nameRu: t('Электроника'),
    description: 'Electronic products',
    descriptionHy: 'Նկարագրություն',
    descriptionRu: 'Описание',
  });

  it('stores and returns all six fields', async () => {
    const res = await call('post', '', full());
    const expected = { ...full(), id: res.body.data.id, status: 'ACTIVE', productCount: 0 };

    expect(res.status).toBe(201);
    expect(res.body.data).toEqual(expected);
    expect(await read(expected.id)).toEqual(expected);
    const list = await call('get', `?search=${tag}`);
    expect(list.body.data.items).toEqual([expected]);
  });

  it('keeps omitted fields, and removes translations sent as null or blank', async () => {
    const id = await create(full());

    const renamed = await call('patch', `/${id}`, { nameRu: t('Техника') });
    expect(renamed.body.data).toMatchObject({ ...full(), nameRu: t('Техника') });

    await call('patch', `/${id}`, { nameHy: '  ', descriptionRu: null });
    expect(await read(id)).toMatchObject({
      ...full(),
      nameRu: t('Техника'),
      nameHy: null,
      descriptionRu: null,
    });
    const [row] = await prisma.$queryRaw<{ blanks: boolean }[]>`
      SELECT (name_hy IS NULL AND description_ru IS NULL) AS blanks
      FROM categories WHERE id = ${id}::uuid`;
    expect(row?.blanks).toBe(true);
  });

  it.each([
    ['English', 'name', 'name'],
    ['Armenian', 'nameHy', 'nameHy'],
    ['Russian', 'nameRu', 'nameRu'],
  ])('refuses a taken %s name, ignoring case', async (_language, key, field) => {
    const names = { name: t('Tools'), nameHy: t('Գործիք'), nameRu: t('Инструмент') };
    await create(names);
    const taken = names[key as keyof typeof names].toUpperCase();

    // A new English name keeps the other two languages apart.
    expectTaken(await call('post', '', { name: t('Other'), [key]: taken }), field);
    const other = await create({ name: t('Another') });
    expectTaken(await call('patch', `/${other}`, { [key]: taken }), field);
  });

  describe.each(['nameHy', 'nameRu'])('the English fallback for %s', (field) => {
    const translated = () => ({ name: t('Ink'), [field]: t('Paint') });
    const untranslated = () => ({ name: t('paint') });

    it('refuses an untranslated English name that equals a translation', async () => {
      await create(translated());
      // The conflict is in a language that was not sent.
      expectTaken(await call('post', '', untranslated()), field);
    });

    it('refuses a translation that equals an untranslated English name', async () => {
      await create(untranslated());
      expectTaken(await call('post', '', translated()), field);
    });

    it('refuses removing a translation that uncovers a taken English name', async () => {
      await create({ name: t('Coatings'), [field]: t('Paint') });
      const id = await create({ name: t('Paint'), [field]: t('Ink') });

      expectTaken(await call('patch', `/${id}`, { [field]: null }), field);
      expect((await read(id))[field]).toBe(t('Ink'));
    });

    it('refuses renaming into a name shown through the fallback', async () => {
      await create(translated());
      const id = await create({ name: t('Other') });

      expectTaken(await call('patch', `/${id}`, { name: t('Paint') }), field);
    });
  });

  it('allows the same text where no language shows it twice', async () => {
    await create({ name: t('Same'), nameHy: t('Same'), nameRu: t('Same') });
    await create({ name: t('First'), nameHy: t('Ձև') });
    await create({ name: t('Second'), nameRu: t('Ձև') });
  });

  it('lets a category resend or recase its own names', async () => {
    const id = await create(full());
    const res = await call('patch', `/${id}`, {
      ...full(),
      nameHy: full().nameHy.toUpperCase(),
    });
    expect(res.status).toBe(200);
  });

  it('creates one category from concurrent translations of the same name', async () => {
    const results = await Promise.all(
      ['A', 'B', 'C', 'D'].map((name) =>
        call('post', '', { name: t(name), nameRu: t('Краска') }),
      ),
    );

    expect(results.map((r) => r.status).sort()).toEqual([201, 409, 409, 409]);
    for (const res of results.filter((r) => r.status === 409)) expectTaken(res, 'nameRu');
  });

  it('searches names in every language, literally and without case, with matching totals', async () => {
    await create({ name: t('Alpha'), nameHy: t('Գույն_մեկ'), nameRu: t('Ёлка') });
    await create({ name: t('Beta'), nameHy: t('Գույնխմեկ'), description: 'only-in-description' });
    const search = async (term: string, extra = '') =>
      (await call('get', `?search=${encodeURIComponent(term)}${extra}`)).body.data;

    for (const term of [t('alpha'), t('ԳՈՒՅՆ_ՄԵԿ'), t('ёлка')]) {
      const { items, pagination } = await search(term);
      expect(items.map((c: { name: string }) => c.name)).toEqual([t('Alpha')]);
      expect(pagination.totalItems).toBe(1);
    }
    // Both match in two languages or more, yet each is listed and counted once.
    const page = await search(tag, '&limit=1&page=2');
    expect(page.pagination).toEqual({ page: 2, limit: 1, totalItems: 2, totalPages: 2 });
    expect(page.items.map((c: { name: string }) => c.name)).toEqual([t('Alpha')]);
    expect((await search('only-in-description')).items).toEqual([]);
  });
});
