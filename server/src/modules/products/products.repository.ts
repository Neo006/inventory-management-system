import { EntityStatus, Prisma, ProductStatus } from '@prisma/client';
import prisma from '../../lib/prisma';
import { displayedProductName, productSearchSql, productSearchWhere } from '../../utils/database';
import type { Lang } from '../../utils/schemas';
import type { DeletedProduct, ProductDetails } from './products.types';

const PRODUCT_DETAILS = {
  id: true,
  name: true,
  nameHy: true,
  nameRu: true,
  sku: true,
  description: true,
  descriptionHy: true,
  descriptionRu: true,
  category: { select: { id: true, name: true, nameHy: true, nameRu: true } },
  supplier: { select: { id: true, name: true } },
  costPrice: true,
  sellingPrice: true,
  minimumStock: true,
  status: true,
  inventoryBalance: { select: { quantity: true } },
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.ProductSelect;

type ProductRow = Prisma.ProductGetPayload<{ select: typeof PRODUCT_DETAILS }>;

function toDetails({ inventoryBalance, costPrice, sellingPrice, ...product }: ProductRow): ProductDetails {
  // Created with the product, so a missing balance is corrupt data rather than zero stock.
  if (!inventoryBalance) throw new Error('Product has no inventory balance');
  return {
    ...product,
    costPrice: costPrice.toFixed(2),
    sellingPrice: sellingPrice.toFixed(2),
    quantity: inventoryBalance.quantity,
  };
}

export interface ProductFilter {
  search?: string | undefined;
  categoryId?: string | undefined;
  supplierId?: string | undefined;
  status?: 'ACTIVE' | 'INACTIVE' | undefined;
}

export interface ProductSort {
  sortBy: 'name' | 'sku' | 'costPrice' | 'sellingPrice' | 'createdAt';
  sortOrder: 'asc' | 'desc';
  /** Matters for the name order only. */
  lang: Lang;
}

type ProductPage = Promise<{ items: ProductDetails[]; totalItems: number }>;

/**
 * The page ordered by a translated name, which Prisma cannot express. The page and the
 * total share one SQL condition, matching the Prisma one of the other orders.
 */
function findByTranslatedName(
  { search, categoryId, supplierId, status }: ProductFilter,
  { sortOrder, lang }: ProductSort,
  skip: number,
  take: number,
): ProductPage {
  const where = Prisma.join(
    [
      status ? Prisma.sql`p.status = ${status}::"ProductStatus"` : Prisma.sql`p.status <> 'DELETED'`,
      ...(categoryId ? [Prisma.sql`p.category_id = ${categoryId}::uuid`] : []),
      ...(supplierId ? [Prisma.sql`p.supplier_id = ${supplierId}::uuid`] : []),
      ...(search ? [productSearchSql(search)] : []),
    ],
    ' AND ',
  );
  const direction = sortOrder === 'asc' ? Prisma.sql`ASC` : Prisma.sql`DESC`;

  return prisma.$transaction(
    async (tx) => {
      const ordered = await tx.$queryRaw<{ id: string }[]>`
        SELECT p.id FROM products p WHERE ${where}
        ORDER BY ${displayedProductName[lang]} ${direction}, p.id
        LIMIT ${take} OFFSET ${skip}`;
      const [count] = await tx.$queryRaw<{ total: bigint }[]>`
        SELECT COUNT(*) AS total FROM products p WHERE ${where}`;
      const rows = await tx.product.findMany({
        where: { id: { in: ordered.map((row) => row.id) } },
        select: PRODUCT_DETAILS,
      });
      const byId = new Map(rows.map((row) => [row.id, row]));
      return {
        items: ordered.map((row) => toDetails(byId.get(row.id)!)),
        totalItems: Number(count!.total),
      };
    },
    // All three reads then see the same rows.
    { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
  );
}

/** One page of matching products, without soft-deleted ones, and the number of matches. */
export async function findProductsRepository(
  filter: ProductFilter,
  sort: ProductSort,
  skip: number,
  take: number,
): ProductPage {
  const { sortBy, sortOrder, lang } = sort;
  if (sortBy === 'name' && lang !== 'en') return findByTranslatedName(filter, sort, skip, take);

  const { search, categoryId, supplierId, status } = filter;
  const where: Prisma.ProductWhereInput = {
    status: status ?? { not: 'DELETED' },
    ...(categoryId && { categoryId }),
    ...(supplierId && { supplierId }),
    ...(search && productSearchWhere(search)),
  };
  const [rows, totalItems] = await prisma.$transaction([
    prisma.product.findMany({
      where,
      skip,
      take,
      // The id keeps pages stable between equal values.
      orderBy: [{ [sortBy]: sortOrder }, { id: 'asc' }],
      select: PRODUCT_DETAILS,
    }),
    prisma.product.count({ where }),
  ]);
  return { items: rows.map(toDetails), totalItems };
}

/** A product that has not been soft-deleted. */
export async function findProductByIdRepository(id: string): Promise<ProductDetails | null> {
  const row = await prisma.product.findFirst({
    where: { id, status: { not: 'DELETED' } },
    select: PRODUCT_DETAILS,
  });
  return row && toDetails(row);
}

/** A single statement, so that a product is deleted once. Throws P2025 otherwise. */
export function softDeleteProductRepository(id: string): Promise<DeletedProduct> {
  return prisma.product.update({
    where: { id, status: { not: 'DELETED' } },
    data: { status: 'DELETED', deletedAt: new Date() },
    select: { id: true, status: true, deletedAt: true },
  });
}

export interface LockedProduct {
  status: ProductStatus;
  categoryId: string;
  supplierId: string | null;
}

/** Product writes, valid only inside the transaction that holds the locks. */
export interface ProductWriter {
  /** Locks the product against other writes until commit. */
  lockProduct(id: string): Promise<LockedProduct | null>;
  /** Reads the status and keeps it from changing until commit. */
  lockCategoryStatus(id: string): Promise<EntityStatus | null>;
  lockSupplierStatus(id: string): Promise<EntityStatus | null>;
  /** Creates the product together with its zero inventory balance. */
  create(data: Prisma.ProductUncheckedCreateWithoutInventoryBalanceInput): Promise<ProductDetails>;
  update(id: string, data: Prisma.ProductUncheckedUpdateInput): Promise<ProductDetails>;
}

function productWriter(tx: Prisma.TransactionClient): ProductWriter {
  return {
    lockProduct: async (id) => {
      const rows = await tx.$queryRaw<LockedProduct[]>`
        SELECT status, category_id AS "categoryId", supplier_id AS "supplierId"
        FROM products WHERE id = ${id}::uuid FOR UPDATE`;
      return rows[0] ?? null;
    },
    lockCategoryStatus: async (id) => {
      const rows = await tx.$queryRaw<{ status: EntityStatus }[]>`
        SELECT status FROM categories WHERE id = ${id}::uuid FOR SHARE`;
      return rows[0]?.status ?? null;
    },
    lockSupplierStatus: async (id) => {
      const rows = await tx.$queryRaw<{ status: EntityStatus }[]>`
        SELECT status FROM suppliers WHERE id = ${id}::uuid FOR SHARE`;
      return rows[0]?.status ?? null;
    },
    create: async (data) =>
      toDetails(
        await tx.product.create({
          data: { ...data, inventoryBalance: { create: { quantity: 0 } } },
          select: PRODUCT_DETAILS,
        }),
      ),
    update: async (id, data) =>
      toDetails(await tx.product.update({ where: { id }, data, select: PRODUCT_DETAILS })),
  };
}

export function withProductTransactionRepository<T>(
  work: (products: ProductWriter) => Promise<T>,
): Promise<T> {
  return prisma.$transaction(
    (tx) => work(productWriter(tx)),
    // A locking read then returns the latest committed row after any wait.
    { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
  );
}
