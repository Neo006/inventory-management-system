import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate';
import { authorizeRoles } from '../../middleware/authorizeRoles';
import { validateParams, validateQuery } from '../../middleware/validateRequest';
import { idParamsSchema } from '../../utils/schemas';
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

  return router;
}
