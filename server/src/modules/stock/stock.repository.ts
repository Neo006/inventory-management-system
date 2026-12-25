import { EntityStatus, Prisma, ProductStatus } from '@prisma/client';
import prisma from '../../lib/prisma';
import { escapeLike } from '../../utils/database';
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

/** One page of balances by product name, without soft-deleted products, and the match count. */
export async function findBalancesRepository(
  { productId, categoryId, search }: BalanceFilter,
  skip: number,
  take: number,
): Promise<{ items: StockBalance[]; totalItems: number }> {
  const contains = search
    ? { contains: escapeLike(search), mode: 'insensitive' as const }
    : null;
  const where: Prisma.InventoryBalanceWhereInput = {
    ...(productId && { productId }),
    product: {
      status: { not: 'DELETED' },
      ...(categoryId && { categoryId }),
      ...(contains && { OR: [{ name: contains }, { sku: contains }] }),
    },
  };
  const [rows, totalItems] = await prisma.$transaction([
    prisma.inventoryBalance.findMany({
      where,
      skip,
      take,
      // The id keeps pages stable between equal names.
      orderBy: [{ product: { name: 'asc' } }, { productId: 'asc' }],
      select: {
        productId: true,
        quantity: true,
        updatedAt: true,
        product: { select: { name: true, sku: true, minimumStock: true } },
      },
    }),
    prisma.inventoryBalance.count({ where }),
  ]);
  const items = rows.map(({ productId, quantity, updatedAt, product }) => ({
    productId,
    productName: product.name,
    sku: product.sku,
    quantity,
    minimumStock: product.minimumStock,
    updatedAt,
  }));
  return { items, totalItems };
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
