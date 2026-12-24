import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate';
import { authorizeRoles } from '../../middleware/authorizeRoles';
import { validateBody } from '../../middleware/validateBody';
import { validateParams, validateQuery } from '../../middleware/validateRequest';
import {
  createUserController,
  getUserByIdController,
  getUsersController,
  resetUserPasswordController,
  updateUserController,
  updateUserRoleController,
  updateUserStatusController,
} from './users.controller';
import {
  createUserSchema,
  listUsersQuerySchema,
  resetUserPasswordSchema,
  updateUserRoleSchema,
  updateUserSchema,
  updateUserStatusSchema,
  userParamsSchema,
} from './users.schema';

export function createUsersRouter(): Router {
  const router = Router();

  // On the router, so that no route here can be added without it.
  router.use(authenticate, authorizeRoles('ADMIN'));

  const byId = validateParams(userParamsSchema);

  router.get('/', validateQuery(listUsersQuerySchema), getUsersController);
  router.post('/', validateBody(createUserSchema), createUserController);
  router.get('/:id', byId, getUserByIdController);
  router.patch('/:id', byId, validateBody(updateUserSchema), updateUserController);
  router.patch('/:id/role', byId, validateBody(updateUserRoleSchema), updateUserRoleController);
  router.patch(
    '/:id/status',
    byId,
    validateBody(updateUserStatusSchema),
    updateUserStatusController,
  );
  router.patch(
    '/:id/password',
    byId,
    validateBody(resetUserPasswordSchema),
    resetUserPasswordController,
  );

  return router;
}
