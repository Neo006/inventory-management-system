import { Request, Response } from 'express';
import type {
  ProductListQuery,
  RecentMovementsQuery,
  StockStatisticsQuery,
} from './dashboard.schema';
import {
  getLowStockProductsService,
  getOutOfStockProductsService,
  getOverviewService,
  getRecentMovementsService,
  getStockStatisticsService,
} from './dashboard.service';

export async function getOverviewController(_req: Request, res: Response): Promise<void> {
  const data = await getOverviewService();
  res.json({ success: true, data });
}

export async function getLowStockProductsController(_req: Request, res: Response): Promise<void> {
  const data = await getLowStockProductsService(res.locals['query'] as ProductListQuery);
  res.json({ success: true, data });
}

export async function getOutOfStockProductsController(
  _req: Request,
  res: Response,
): Promise<void> {
  const data = await getOutOfStockProductsService(res.locals['query'] as ProductListQuery);
  res.json({ success: true, data });
}

export async function getRecentMovementsController(_req: Request, res: Response): Promise<void> {
  const { limit } = res.locals['query'] as RecentMovementsQuery;
  const data = await getRecentMovementsService(limit);
  res.json({ success: true, data });
}

export async function getStockStatisticsController(_req: Request, res: Response): Promise<void> {
  const data = await getStockStatisticsService(res.locals['query'] as StockStatisticsQuery);
  res.json({ success: true, data });
}
