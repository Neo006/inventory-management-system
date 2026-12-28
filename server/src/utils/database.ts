import { Prisma } from '@prisma/client';
import type { Lang } from './schemas';

/** Prisma leaves the LIKE wildcards in a contains filter, so they are escaped here. */
export const escapeLike = (value: string): string => value.replace(/[\\%_]/g, '\\$&');

/** The name a product p shows in a language: the translation, or else the English name. */
export const displayedProductName: Readonly<Record<Lang, Prisma.Sql>> = {
  en: Prisma.sql`p.name`,
  hy: Prisma.sql`COALESCE(p.name_hy, p.name)`,
  ru: Prisma.sql`COALESCE(p.name_ru, p.name)`,
};

/** Products whose name in any language, or SKU, contains the term, ignoring case. */
export function productSearchWhere(search: string): Prisma.ProductWhereInput {
  const filter = { contains: escapeLike(search), mode: 'insensitive' } as const;
  return { OR: [{ name: filter }, { nameHy: filter }, { nameRu: filter }, { sku: filter }] };
}

/** The same condition as productSearchWhere, for raw queries on products p. */
export function productSearchSql(search: string): Prisma.Sql {
  const pattern = `%${escapeLike(search)}%`;
  return Prisma.sql`(p.name ILIKE ${pattern} OR p.name_hy ILIKE ${pattern}
    OR p.name_ru ILIKE ${pattern} OR p.sku ILIKE ${pattern})`;
}

/** P2002: unique constraint. P2025: record not found. */
export function isPrismaError(error: unknown, code: 'P2002' | 'P2025'): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === code;
}
