import { Prisma, StockMovementType } from '@prisma/client';
import prisma from '../../lib/prisma';
import { escapeLike } from '../../utils/database';
import type { StockMovementDetails, StockMovementRecord } from './stock-history.types';

// Named fields only: the performer's email, role and password hash must not be read.
const MOVEMENT_RECORD = {
  id: true,
  product: { select: { id: true, name: true, sku: true } },
  user: { select: { id: true, firstName: true, lastName: true } },
  type: true,
  quantity: true,
  previousStock: true,
  newStock: true,
  reason: true,
  supplier: { select: { id: true, name: true } },
  reference: true,
  notes: true,
  correctsMovementId: true,
  createdAt: true,
} satisfies Prisma.StockMovementSelect;

export interface StockMovementFilter {
  productId?: string | undefined;
  userId?: string | undefined;
  type?: StockMovementType | undefined;
  reason?: string | undefined;
  search?: string | undefined;
  /** Inclusive. */
  createdFrom?: Date | undefined;
  /** Exclusive. */
  createdBefore?: Date | undefined;
}

/** One page of matching movements, newest first, with the total number of matches. */
export async function findStockMovementsRepository(
  { productId, userId, type, reason, search, createdFrom, createdBefore }: StockMovementFilter,
  skip: number,
  take: number,
): Promise<{ items: StockMovementRecord[]; totalItems: number }> {
  const contains = search
    ? { contains: escapeLike(search), mode: 'insensitive' as const }
    : null;
  // Soft-deleted products are not excluded: their history remains.
  const where: Prisma.StockMovementWhereInput = {
    ...(productId && { productId }),
    ...(userId && { userId }),
    ...(type && { type }),
    ...(reason && { reason }),
    ...(contains && { product: { OR: [{ name: contains }, { sku: contains }] } }),
    ...((createdFrom || createdBefore) && {
      createdAt: {
        ...(createdFrom && { gte: createdFrom }),
        ...(createdBefore && { lt: createdBefore }),
      },
    }),
  };
  const [items, totalItems] = await prisma.$transaction([
    prisma.stockMovement.findMany({
      where,
      skip,
      take,
      // The id keeps pages stable between equal timestamps.
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      select: MOVEMENT_RECORD,
    }),
    prisma.stockMovement.count({ where }),
  ]);
  return { items, totalItems };
}

export async function findStockMovementByIdRepository(
  id: string,
): Promise<StockMovementDetails | null> {
  const row = await prisma.stockMovement.findUnique({
    where: { id },
    select: { ...MOVEMENT_RECORD, correctiveMovements: { select: { id: true } } },
  });
  if (!row) return null;
  const { correctiveMovements, ...movement } = row;
  // A unique index allows one direct correction at most.
  return { ...movement, correctedByMovementId: correctiveMovements[0]?.id ?? null };
}
