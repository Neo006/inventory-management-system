import { EntityStatus, Prisma } from '@prisma/client';
import prisma from '../../lib/prisma';
import { escapeLike } from '../../utils/database';
import type { CategoryDetails, CategoryNames } from './categories.types';

const CATEGORY_DETAILS = {
  id: true,
  name: true,
  nameHy: true,
  nameRu: true,
  description: true,
  descriptionHy: true,
  descriptionRu: true,
  status: true,
  _count: { select: { products: { where: { status: { not: 'DELETED' } } } } },
} satisfies Prisma.CategorySelect;

type CategoryRow = Prisma.CategoryGetPayload<{ select: typeof CATEGORY_DETAILS }>;

function toDetails({ _count, ...category }: CategoryRow): CategoryDetails {
  return { ...category, productCount: _count.products };
}

export interface CategoryFilter {
  search?: string | undefined;
  status?: EntityStatus | undefined;
}

/** Matches part of the name in any language, whichever one the client displays. */
function nameContains(search: string): Prisma.CategoryWhereInput[] {
  const filter = { contains: escapeLike(search), mode: 'insensitive' } as const;
  return [{ name: filter }, { nameHy: filter }, { nameRu: filter }];
}

/** One page of matching categories, newest first, with the total number of matches. */
export async function findCategoriesRepository(
  { search, status }: CategoryFilter,
  skip: number,
  take: number,
): Promise<{ items: CategoryDetails[]; totalItems: number }> {
  const where: Prisma.CategoryWhereInput = {
    ...(status && { status }),
    ...(search && { OR: nameContains(search) }),
  };
  const [rows, totalItems] = await prisma.$transaction([
    prisma.category.findMany({
      where,
      skip,
      take,
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      select: CATEGORY_DETAILS,
    }),
    prisma.category.count({ where }),
  ]);
  return { items: rows.map(toDetails), totalItems };
}

export async function findCategoryByIdRepository(id: string): Promise<CategoryDetails | null> {
  const row = await prisma.category.findUnique({ where: { id }, select: CATEGORY_DETAILS });
  return row && toDetails(row);
}

export async function createCategoryRepository(
  data: Prisma.CategoryCreateInput,
): Promise<CategoryDetails> {
  return toDetails(await prisma.category.create({ data, select: CATEGORY_DETAILS }));
}

export async function updateCategoryRepository(
  id: string,
  data: Prisma.CategoryUpdateInput,
): Promise<CategoryDetails> {
  return toDetails(
    await prisma.category.update({ where: { id }, data, select: CATEGORY_DETAILS }),
  );
}

/**
 * The first language in which another category already shows the name these would show,
 * as the field to report. The expressions are those of the unique indexes.
 */
export async function findTakenCategoryNameRepository(
  { name, nameHy, nameRu }: CategoryNames,
  excludeId: string | null,
): Promise<keyof CategoryNames | null> {
  const others = Prisma.sql`SELECT 1 FROM categories
    WHERE (${excludeId}::uuid IS NULL OR id <> ${excludeId}::uuid)`;
  const [taken] = await prisma.$queryRaw<Record<'en' | 'hy' | 'ru', boolean>[]>`
    SELECT
      EXISTS (${others} AND lower(name) = lower(${name})) AS en,
      EXISTS (${others} AND lower(COALESCE(name_hy, name)) = lower(${nameHy ?? name})) AS hy,
      EXISTS (${others} AND lower(COALESCE(name_ru, name)) = lower(${nameRu ?? name})) AS ru`;
  if (taken?.en) return 'name';
  if (taken?.hy) return 'nameHy';
  return taken?.ru ? 'nameRu' : null;
}

/** Category deletion, valid only inside the transaction that holds the lock. */
export interface CategoryRemover {
  /** Locks the category until commit, so that no product can be assigned to it. */
  lock(id: string): Promise<boolean>;
  /** Counts every product that refers to it, soft-deleted ones included. */
  countProducts(id: string): Promise<number>;
  delete(id: string): Promise<void>;
}

function categoryRemover(tx: Prisma.TransactionClient): CategoryRemover {
  return {
    lock: async (id) => {
      const rows = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM categories WHERE id = ${id}::uuid FOR UPDATE`;
      return rows.length > 0;
    },
    countProducts: (id) => tx.product.count({ where: { categoryId: id } }),
    delete: async (id) => {
      await tx.category.delete({ where: { id }, select: { id: true } });
    },
  };
}

export function withCategoryRemovalRepository<T>(
  work: (categories: CategoryRemover) => Promise<T>,
): Promise<T> {
  return prisma.$transaction(
    (tx) => work(categoryRemover(tx)),
    // A count made after the lock wait then sees what committed during it.
    { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
  );
}
