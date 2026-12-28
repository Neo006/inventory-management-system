import type { StockMovementType } from '@prisma/client';
import { AppError } from '../../utils/appError';
import { isPrismaError } from '../../utils/database';
import { toPage } from '../../utils/pagination';
import { MAX_STOCK_QUANTITY, STOCK_IN_REASONS, STOCK_OUT_REASONS } from './stock.constants';
import {
  findBalancesRepository,
  StockWriter,
  withStockTransactionRepository,
} from './stock.repository';
import type {
  ListBalancesQuery,
  StockCorrectionInput,
  StockInInput,
  StockOutInput,
} from './stock.schema';
import type {
  StockBalanceList,
  StockCorrectionResult,
  StockOperationResult,
} from './stock.types';

const notFound = (label: 'Product' | 'Supplier') =>
  new AppError(404, 'RESOURCE_NOT_FOUND', `${label} not found.`);

const invalidOperation = (message: string) => new AppError(409, 'INVALID_OPERATION', message);

/** A soft-deleted product is reported as unknown. */
async function assertProductActive(stock: StockWriter, productId: string): Promise<void> {
  const status = await stock.lockProductStatus(productId);
  if (status === null || status === 'DELETED') throw notFound('Product');
  if (status !== 'ACTIVE') {
    throw invalidOperation('Product is inactive and cannot be used in stock operations.');
  }
}

async function assertSupplierActive(stock: StockWriter, supplierId: string): Promise<void> {
  const status = await stock.lockSupplierStatus(supplierId);
  if (status === null) throw notFound('Supplier');
  if (status !== 'ACTIVE') {
    throw invalidOperation('Supplier is inactive and cannot be used in stock operations.');
  }
}

async function lockQuantity(stock: StockWriter, productId: string): Promise<number> {
  const quantity = await stock.lockBalance(productId);
  // Created with the product, so a missing balance is corrupt data rather than zero stock.
  if (quantity === null) throw new Error('Product has no inventory balance');
  return quantity;
}

/** Both checks need the locked quantity, so that concurrent requests cannot both pass. */
async function assertCanReceive(
  stock: StockWriter,
  productId: string,
  reason: string,
  quantity: number,
  previousStock: number,
): Promise<void> {
  if (reason === 'INITIAL_STOCK' && (await stock.hasMovements(productId))) {
    throw invalidOperation('Initial stock can only be recorded before any stock movement.');
  }
  if (quantity > MAX_STOCK_QUANTITY - previousStock) {
    throw invalidOperation('The resulting stock would exceed the maximum quantity.');
  }
}

function assertCanRemove(quantity: number, previousStock: number): void {
  if (quantity > previousStock) {
    throw new AppError(409, 'INSUFFICIENT_STOCK', 'Insufficient stock for this operation.');
  }
}

function assertReasonFits(type: StockMovementType, reason: string): void {
  const allowed: readonly string[] = type === 'IN' ? STOCK_IN_REASONS : STOCK_OUT_REASONS;
  if (!allowed.includes(reason)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid request data.', [
      { field: 'reason', message: `A corrective ${type} requires one of: ${allowed.join(', ')}` },
    ]);
  }
}

const alreadyCorrected = () => invalidOperation('Stock movement has already been corrected.');

interface Movement {
  productId: string;
  userId: string;
  type: StockMovementType;
  quantity: number;
  previousStock: number;
  newStock: number;
  reason: string;
  supplierId?: string | null;
  reference?: string | null | undefined;
  notes?: string | null | undefined;
  correctsMovementId?: string;
}

/** Writes the new balance and its history record, which must never exist apart. */
async function applyMovement(
  stock: StockWriter,
  { reference, notes, ...movement }: Movement,
): Promise<StockOperationResult> {
  const { productId, newStock } = movement;
  await stock.updateBalance(productId, newStock);
  const created = await stock.createMovement({
    ...movement,
    ...(reference !== undefined && { reference }),
    ...(notes !== undefined && { notes }),
  });
  return { movement: created, balance: { productId, quantity: newStock } };
}

export async function getBalancesService(query: ListBalancesQuery): Promise<StockBalanceList> {
  const { page, limit, lang, ...filter } = query;
  const { items, totalItems } = await findBalancesRepository(
    filter,
    lang,
    (page - 1) * limit,
    limit,
  );
  return toPage(items, totalItems, page, limit);
}

export function stockInService(
  input: StockInInput,
  userId: string,
): Promise<StockOperationResult> {
  const { productId, quantity, reason, supplierId, reference, notes } = input;
  return withStockTransactionRepository(async (stock) => {
    await assertProductActive(stock, productId);
    if (supplierId) await assertSupplierActive(stock, supplierId);

    const previousStock = await lockQuantity(stock, productId);
    await assertCanReceive(stock, productId, reason, quantity, previousStock);

    return applyMovement(stock, {
      productId,
      userId,
      type: 'IN',
      quantity,
      previousStock,
      newStock: previousStock + quantity,
      reason,
      ...(supplierId !== undefined && { supplierId }),
      reference,
      notes,
    });
  });
}

export function stockOutService(
  input: StockOutInput,
  userId: string,
): Promise<StockOperationResult> {
  const { productId, quantity, reason, reference, notes } = input;
  return withStockTransactionRepository(async (stock) => {
    await assertProductActive(stock, productId);

    const previousStock = await lockQuantity(stock, productId);
    assertCanRemove(quantity, previousStock);

    return applyMovement(stock, {
      productId,
      userId,
      type: 'OUT',
      quantity,
      previousStock,
      newStock: previousStock - quantity,
      reason,
      reference,
      notes,
    });
  });
}

/** Reverses a movement with a new one; the original is only read. */
export async function createStockCorrectionService(
  movementId: string,
  { reason, notes }: StockCorrectionInput,
  userId: string,
): Promise<StockCorrectionResult> {
  try {
    return await withStockTransactionRepository(async (stock) => {
      const original = await stock.findMovement(movementId);
      if (!original) {
        throw new AppError(404, 'RESOURCE_NOT_FOUND', 'Stock movement not found.');
      }
      const { productId, quantity } = original;
      const type: StockMovementType = original.type === 'IN' ? 'OUT' : 'IN';
      assertReasonFits(type, reason);
      await assertProductActive(stock, productId);

      const previousStock = await lockQuantity(stock, productId);
      // Every correction of this movement needs the same lock, so one sees the other.
      if (await stock.hasCorrection(movementId)) throw alreadyCorrected();
      if (type === 'IN') {
        await assertCanReceive(stock, productId, reason, quantity, previousStock);
      } else {
        assertCanRemove(quantity, previousStock);
      }

      const { movement } = await applyMovement(stock, {
        productId,
        userId,
        type,
        quantity,
        previousStock,
        newStock: type === 'IN' ? previousStock + quantity : previousStock - quantity,
        reason,
        notes,
        correctsMovementId: movementId,
      });
      return { movement: { ...movement, correctsMovementId: movementId } };
    });
  } catch (error) {
    // The unique index on the corrected movement, should anything get past the check.
    if (isPrismaError(error, 'P2002')) throw alreadyCorrected();
    throw error;
  }
}
