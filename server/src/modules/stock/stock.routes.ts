import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate';
import { authorizeRoles } from '../../middleware/authorizeRoles';
import { validateBody } from '../../middleware/validateBody';
import { stockInController, stockOutController } from './stock.controller';
import { stockInSchema, stockOutSchema } from './stock.schema';

export function createStockRouter(): Router {
  const router = Router();

  router.use(authenticate);
  const operators = authorizeRoles('ADMIN', 'MANAGER', 'EMPLOYEE');

  router.post('/in', operators, validateBody(stockInSchema), stockInController);
  router.post('/out', operators, validateBody(stockOutSchema), stockOutController);

  return router;
}
