import { Request, Response } from 'express';
import type { IdParams } from '../../utils/schemas';
import type { ListStockHistoryQuery } from './stock-history.schema';
import { getStockHistoryService, getStockMovementByIdService } from './stock-history.service';

export async function getStockHistoryController(_req: Request, res: Response): Promise<void> {
  const data = await getStockHistoryService(res.locals['query'] as ListStockHistoryQuery);
  res.json({ success: true, data });
}

export async function getStockMovementByIdController(
  _req: Request,
  res: Response,
): Promise<void> {
  const { id } = res.locals['params'] as IdParams;
  const data = await getStockMovementByIdService(id);
  res.json({ success: true, data });
}
