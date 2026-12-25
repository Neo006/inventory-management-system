import type { StockMovementType } from '@prisma/client';
import { AppError } from '../../utils/appError';
import { toPage } from '../../utils/pagination';
import { MAX_STOCK_QUANTITY } from './stock.constants';
import {
  findBalancesRepository,
  StockWriter,
  withStockTransactionRepository,
} from './stock.repository';
import type { ListBalancesQuery, StockInInput, StockOutInput } from './stock.schema';
import type { StockBalanceList, StockOperationResult } from './stock.types';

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
  const { page, limit, ...filter } = query;
  const { items, totalItems } = await findBalancesRepository(filter, (page - 1) * limit, limit);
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
    // Checked under the lock, so that concurrent requests cannot both pass.
    if (reason === 'INITIAL_STOCK' && (await stock.hasMovements(productId))) {
      throw invalidOperation('Initial stock can only be recorded before any stock movement.');
    }
    if (quantity > MAX_STOCK_QUANTITY - previousStock) {
      throw invalidOperation('The resulting stock would exceed the maximum quantity.');
    }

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
    if (quantity > previousStock) {
      throw new AppError(409, 'INSUFFICIENT_STOCK', 'Insufficient stock for this operation.');
    }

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
