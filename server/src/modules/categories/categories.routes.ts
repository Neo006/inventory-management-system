import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate';
import { authorizeRoles } from '../../middleware/authorizeRoles';
import { validateBody } from '../../middleware/validateBody';
import { validateParams, validateQuery } from '../../middleware/validateRequest';
import { idParamsSchema } from '../../utils/schemas';
import {
  createCategoryController,
  deleteCategoryController,
  getCategoriesController,
  getCategoryByIdController,
  updateCategoryController,
} from './categories.controller';
import {
  createCategorySchema,
  listCategoriesQuerySchema,
  updateCategorySchema,
} from './categories.schema';

export function createCategoriesRouter(): Router {
  const router = Router();

  // Every role may read; writes name their roles.
  router.use(authenticate);
  const managers = authorizeRoles('ADMIN', 'MANAGER');
  const adminOnly = authorizeRoles('ADMIN');
  const byId = validateParams(idParamsSchema);

  router.get('/', validateQuery(listCategoriesQuerySchema), getCategoriesController);
  router.post('/', managers, validateBody(createCategorySchema), createCategoryController);
  router.get('/:id', byId, getCategoryByIdController);
  router.patch(
    '/:id',
    managers,
    byId,
    validateBody(updateCategorySchema),
    updateCategoryController,
  );
  router.delete('/:id', adminOnly, byId, deleteCategoryController);

  return router;
}
