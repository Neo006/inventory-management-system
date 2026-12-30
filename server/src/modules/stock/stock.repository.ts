import { EntityStatus, Prisma, ProductStatus } from '@prisma/client';
import prisma from '../../lib/prisma';
import { displayedProductName, productSearchSql } from '../../utils/database';
import type { Lang } from '../../utils/schemas';
import type { StockBalance, StockMovementSummary } from './stock.types';

const MOVEMENT_SUMMARY = {
  id: true,
  productId: true,
  type: true,
  quantity: true,
  previousStock: true,
  newStock: true,
  reason: true,
  createdAt: true,
} satisfies Prisma.StockMovementSelect;

export interface BalanceFilter {
  productId?: string | undefined;
  categoryId?: string | undefined;
  search?: string | undefined;
}

/**
 * One page of balances by displayed product name, without soft-deleted products, and the
 * match count. Raw SQL, as Prisma cannot order by a translation with its fallback.
 */
export async function findBalancesRepository(
  { productId, categoryId, search }: BalanceFilter,
  lang: Lang,
  skip: number,
  take: number,
): Promise<{ items: StockBalance[]; totalItems: number }> {
  const conditions = [
    Prisma.sql`p.status <> 'DELETED'`,
    ...(productId ? [Prisma.sql`p.id = ${productId}::uuid`] : []),
    ...(categoryId ? [Prisma.sql`p.category_id = ${categoryId}::uuid`] : []),
    ...(search ? [productSearchSql(search)] : []),
  ];
  const balances = Prisma.sql`
    FROM inventory_balances b JOIN products p ON p.id = b.product_id
      JOIN categories c ON c.id = p.category_id
    WHERE ${Prisma.join(conditions, ' AND ')}`;
  const [items, counts] = await prisma.$transaction([
    prisma.$queryRaw<StockBalance[]>`
      SELECT b.product_id AS "productId", p.name AS "productName",
        p.name_hy AS "productNameHy", p.name_ru AS "productNameRu", p.sku, b.quantity,
        json_build_object('id', c.id, 'name', c.name, 'nameHy', c.name_hy,
          'nameRu', c.name_ru) AS category,
        p.minimum_stock AS "minimumStock", p.status AS "productStatus",
        b.updated_at AS "updatedAt"
      ${balances}
      ORDER BY ${displayedProductName[lang]}, p.id
      LIMIT ${take} OFFSET ${skip}`,
    prisma.$queryRaw<{ total: bigint }[]>`SELECT COUNT(*) AS total ${balances}`,
  ]);
  return { items, totalItems: Number(counts[0]!.total) };
}

/** Stock reads and writes, valid only inside the transaction that holds the locks. */
export interface StockWriter {
  /** Reads the status and keeps it from changing until commit. */
  lockProductStatus(id: string): Promise<ProductStatus | null>;
  lockSupplierStatus(id: string): Promise<EntityStatus | null>;
  /** Locks the balance until commit, so that operations on one product run in turn. */
  lockBalance(productId: string): Promise<number | null>;
  hasMovements(productId: string): Promise<boolean>;
  /** The parts a correction is derived from. Movements never change, so no lock is needed. */
  findMovement(
    id: string,
  ): Promise<Pick<StockMovementSummary, 'productId' | 'type' | 'quantity'> | null>;
  hasCorrection(movementId: string): Promise<boolean>;
  updateBalance(productId: string, quantity: number): Promise<void>;
  createMovement(data: Prisma.StockMovementUncheckedCreateInput): Promise<StockMovementSummary>;
}

function stockWriter(tx: Prisma.TransactionClient): StockWriter {
  return {
    lockProductStatus: async (id) => {
      const rows = await tx.$queryRaw<{ status: ProductStatus }[]>`
        SELECT status FROM products WHERE id = ${id}::uuid FOR SHARE`;
      return rows[0]?.status ?? null;
    },
    lockSupplierStatus: async (id) => {
      const rows = await tx.$queryRaw<{ status: EntityStatus }[]>`
        SELECT status FROM suppliers WHERE id = ${id}::uuid FOR SHARE`;
      return rows[0]?.status ?? null;
    },
    lockBalance: async (productId) => {
      const rows = await tx.$queryRaw<{ quantity: number }[]>`
        SELECT quantity FROM inventory_balances
        WHERE product_id = ${productId}::uuid FOR UPDATE`;
      return rows[0]?.quantity ?? null;
    },
    hasMovements: async (productId) =>
      (await tx.stockMovement.findFirst({ where: { productId }, select: { id: true } })) !== null,
    findMovement: (id) =>
      tx.stockMovement.findUnique({
        where: { id },
        select: { productId: true, type: true, quantity: true },
      }),
    hasCorrection: async (movementId) =>
      (await tx.stockMovement.findFirst({
        where: { correctsMovementId: movementId },
        select: { id: true },
      })) !== null,
    updateBalance: async (productId, quantity) => {
      await tx.inventoryBalance.update({
        where: { productId },
        data: { quantity },
        select: { id: true },
      });
    },
    createMovement: (data) => tx.stockMovement.create({ data, select: MOVEMENT_SUMMARY }),
  };
}

export function withStockTransactionRepository<T>(
  work: (stock: StockWriter) => Promise<T>,
): Promise<T> {
  return prisma.$transaction(
    (tx) => work(stockWriter(tx)),
    // Reads made after a lock wait then see what committed during it.
    { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
  );
}
