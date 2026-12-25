import { AppError } from '../../utils/appError';
import { toPage } from '../../utils/pagination';
import {
  findStockMovementByIdRepository,
  findStockMovementsRepository,
} from './stock-history.repository';
import type { ListStockHistoryQuery } from './stock-history.schema';
import type { StockMovementDetails, StockMovementList } from './stock-history.types';

const DAY_MS = 24 * 60 * 60 * 1000;

const startOfUtcDay = (date: string): Date => new Date(`${date}T00:00:00.000Z`);

/** Where the day ends, or undefined after 9999-12-31: Prisma cannot send a year of five digits. */
function startOfNextUtcDay(date: string): Date | undefined {
  const next = new Date(startOfUtcDay(date).getTime() + DAY_MS);
  return next.getUTCFullYear() > 9999 ? undefined : next;
}

export async function getStockHistoryService(
  query: ListStockHistoryQuery,
): Promise<StockMovementList> {
  const { page, limit, from, to, ...filter } = query;
  const { items, totalItems } = await findStockMovementsRepository(
    {
      ...filter,
      ...(from !== undefined && { createdFrom: startOfUtcDay(from) }),
      // The whole of the last day: everything before the next one begins.
      ...(to !== undefined && { createdBefore: startOfNextUtcDay(to) }),
    },
    (page - 1) * limit,
    limit,
  );
  return toPage(items, totalItems, page, limit);
}

export async function getStockMovementByIdService(id: string): Promise<StockMovementDetails> {
  const movement = await findStockMovementByIdRepository(id);
  if (!movement) throw new AppError(404, 'RESOURCE_NOT_FOUND', 'Stock movement not found.');
  return movement;
}
