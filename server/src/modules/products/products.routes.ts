import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate';
import { authorizeRoles } from '../../middleware/authorizeRoles';
import { validateBody } from '../../middleware/validateBody';
import { validateParams, validateQuery } from '../../middleware/validateRequest';
import { idParamsSchema } from '../../utils/schemas';
import {
  createProductController,
  deleteProductController,
  getProductByIdController,
  getProductsController,
  updateProductController,
} from './products.controller';
import {
  createProductSchema,
  listProductsQuerySchema,
  updateProductSchema,
} from './products.schema';

export function createProductsRouter(): Router {
  const router = Router();

  // Every role may read; writes name their roles.
  router.use(authenticate);
  const managers = authorizeRoles('ADMIN', 'MANAGER');
  const byId = validateParams(idParamsSchema);

  router.get('/', validateQuery(listProductsQuerySchema), getProductsController);
  router.post('/', managers, validateBody(createProductSchema), createProductController);
  router.get('/:id', byId, getProductByIdController);
  router.patch('/:id', managers, byId, validateBody(updateProductSchema), updateProductController);
  router.delete('/:id', managers, byId, deleteProductController);

  return router;
}
