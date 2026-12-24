import { EntityStatus, Prisma, ProductStatus } from '@prisma/client';
import prisma from '../../lib/prisma';
import { escapeLike } from '../../utils/database';
import type { DeletedProduct, ProductDetails } from './products.types';

const PRODUCT_DETAILS = {
  id: true,
  name: true,
  sku: true,
  description: true,
  category: { select: { id: true, name: true } },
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
}

/** One page of matching products, without soft-deleted ones, and the number of matches. */
export async function findProductsRepository(
  { search, categoryId, supplierId, status }: ProductFilter,
  { sortBy, sortOrder }: ProductSort,
  skip: number,
  take: number,
): Promise<{ items: ProductDetails[]; totalItems: number }> {
  const contains = search
    ? { contains: escapeLike(search), mode: 'insensitive' as const }
    : null;
  const where: Prisma.ProductWhereInput = {
    status: status ?? { not: 'DELETED' },
    ...(categoryId && { categoryId }),
    ...(supplierId && { supplierId }),
    ...(contains && { OR: [{ name: contains }, { sku: contains }] }),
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
