import { Request, Response } from 'express';
import type { ListBalancesQuery, StockInInput, StockOutInput } from './stock.schema';
import { getBalancesService, stockInService, stockOutService } from './stock.service';

/** The performer comes from the authenticated account, never from the request body. */
function performerId(req: Request): string {
  if (!req.user) throw new Error('Route is missing the authenticate middleware');
  return req.user.id;
}

export async function getBalancesController(_req: Request, res: Response): Promise<void> {
  const data = await getBalancesService(res.locals['query'] as ListBalancesQuery);
  res.json({ success: true, data });
}

export async function stockInController(req: Request, res: Response): Promise<void> {
  const data = await stockInService(req.body as StockInInput, performerId(req));
  res.status(201).json({ success: true, data });
}

export async function stockOutController(req: Request, res: Response): Promise<void> {
  const data = await stockOutService(req.body as StockOutInput, performerId(req));
  res.status(201).json({ success: true, data });
}
