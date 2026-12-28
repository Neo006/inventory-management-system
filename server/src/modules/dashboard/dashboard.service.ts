import { startOfNextUtcDay, startOfUtcDay } from '../../utils/dates';
import { toPage } from '../../utils/pagination';
import {
  findLowStockProductsRepository,
  findOutOfStockProductsRepository,
  findRecentMovementsRepository,
  getOverviewRepository,
  sumMovementQuantitiesRepository,
} from './dashboard.repository';
import type { ProductListQuery, StockStatisticsQuery } from './dashboard.schema';
import type {
  DashboardOverview,
  RecentMovement,
  StockLevelProductList,
  StockStatistics,
} from './dashboard.types';

export function getOverviewService(): Promise<DashboardOverview> {
  return getOverviewRepository();
}

export async function getLowStockProductsService({
  page,
  limit,
  lang,
}: ProductListQuery): Promise<StockLevelProductList> {
  const { items, totalItems } = await findLowStockProductsRepository(
    lang,
    (page - 1) * limit,
    limit,
  );
  return toPage(items, totalItems, page, limit);
}

export async function getOutOfStockProductsService({
  page,
  limit,
  lang,
}: ProductListQuery): Promise<StockLevelProductList> {
  const { items, totalItems } = await findOutOfStockProductsRepository(
    lang,
    (page - 1) * limit,
    limit,
  );
  return toPage(items, totalItems, page, limit);
}

export function getRecentMovementsService(limit: number): Promise<RecentMovement[]> {
  return findRecentMovementsRepository(limit);
}

export async function getStockStatisticsService({
  from,
  to,
}: StockStatisticsQuery): Promise<StockStatistics> {
  // The whole of the last day: everything before the next one begins.
  const totals = await sumMovementQuantitiesRepository(startOfUtcDay(from), startOfNextUtcDay(to));
  return { ...totals, period: { from, to } };
}
