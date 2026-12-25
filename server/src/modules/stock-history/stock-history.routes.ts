import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate';
import { authorizeRoles } from '../../middleware/authorizeRoles';
import { validateBody } from '../../middleware/validateBody';
import { validateParams, validateQuery } from '../../middleware/validateRequest';
import { idParamsSchema } from '../../utils/schemas';
import { createStockCorrectionController } from '../stock/stock.controller';
import { stockCorrectionSchema } from '../stock/stock.schema';
import {
  getStockHistoryController,
  getStockMovementByIdController,
} from './stock-history.controller';
import { listStockHistoryQuerySchema } from './stock-history.schema';

export function createStockHistoryRouter(): Router {
  const router = Router();

  router.use(authenticate);
  const readers = authorizeRoles('ADMIN', 'MANAGER', 'EMPLOYEE');

  router.get('/', readers, validateQuery(listStockHistoryQuerySchema), getStockHistoryController);
  router.get('/:id', readers, validateParams(idParamsSchema), getStockMovementByIdController);
  // A stock operation, but addressed by the movement it corrects.
  router.post(
    '/:id/correction',
    authorizeRoles('ADMIN'),
    validateParams(idParamsSchema),
    validateBody(stockCorrectionSchema),
    createStockCorrectionController,
  );

  return router;
}
