import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate';
import { authorizeRoles } from '../../middleware/authorizeRoles';
import { validateQuery } from '../../middleware/validateRequest';
import {
  getLowStockProductsController,
  getOutOfStockProductsController,
  getOverviewController,
  getRecentMovementsController,
  getStockStatisticsController,
} from './dashboard.controller';
import {
  emptyQuerySchema,
  productListQuerySchema,
  recentMovementsQuerySchema,
  stockStatisticsQuerySchema,
} from './dashboard.schema';

export function createDashboardRouter(): Router {
  const router = Router();

  router.use(authenticate);
  router.use(authorizeRoles('ADMIN', 'MANAGER', 'EMPLOYEE'));

  router.get('/overview', validateQuery(emptyQuerySchema), getOverviewController);
  router.get('/low-stock', validateQuery(productListQuerySchema), getLowStockProductsController);
  router.get(
    '/out-of-stock',
    validateQuery(productListQuerySchema),
    getOutOfStockProductsController,
  );
  router.get(
    '/recent-movements',
    validateQuery(recentMovementsQuerySchema),
    getRecentMovementsController,
  );
  router.get(
    '/stock-statistics',
    validateQuery(stockStatisticsQuerySchema),
    getStockStatisticsController,
  );

  return router;
}
