import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate';
import { authorizeRoles } from '../../middleware/authorizeRoles';
import { validateBody } from '../../middleware/validateBody';
import { validateParams, validateQuery } from '../../middleware/validateRequest';
import { idParamsSchema } from '../../utils/schemas';
import {
  createSupplierController,
  deleteSupplierController,
  getSuppliersController,
  getSupplierByIdController,
  updateSupplierController,
} from './suppliers.controller';
import {
  createSupplierSchema,
  listSuppliersQuerySchema,
  updateSupplierSchema,
} from './suppliers.schema';

export function createSuppliersRouter(): Router {
  const router = Router();

  // Every role may read; writes name their roles.
  router.use(authenticate);
  const managers = authorizeRoles('ADMIN', 'MANAGER');
  const adminOnly = authorizeRoles('ADMIN');
  const byId = validateParams(idParamsSchema);

  router.get('/', validateQuery(listSuppliersQuerySchema), getSuppliersController);
  router.post('/', managers, validateBody(createSupplierSchema), createSupplierController);
  router.get('/:id', byId, getSupplierByIdController);
  router.patch(
    '/:id',
    managers,
    byId,
    validateBody(updateSupplierSchema),
    updateSupplierController,
  );
  router.delete('/:id', adminOnly, byId, deleteSupplierController);

  return router;
}
