import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate';
import { authorizeRoles } from '../../middleware/authorizeRoles';
import { validateBody } from '../../middleware/validateBody';
import { validateQuery } from '../../middleware/validateRequest';
import {
  getBalancesController,
  stockInController,
  stockOutController,
} from './stock.controller';
import { listBalancesQuerySchema, stockInSchema, stockOutSchema } from './stock.schema';

export function createStockRouter(): Router {
  const router = Router();

  router.use(authenticate);
  const operators = authorizeRoles('ADMIN', 'MANAGER', 'EMPLOYEE');

  router.get('/balances', operators, validateQuery(listBalancesQuerySchema), getBalancesController);
  router.post('/in', operators, validateBody(stockInSchema), stockInController);
  router.post('/out', operators, validateBody(stockOutSchema), stockOutController);

  return router;
}
