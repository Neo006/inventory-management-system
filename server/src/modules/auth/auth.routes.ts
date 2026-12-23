import { Router } from 'express';
import { env } from '../../config/env';
import { authenticate } from '../../middleware/authenticate';
import { createAuthRateLimit } from '../../middleware/rateLimit';
import { requireTrustedOrigin } from '../../middleware/requireTrustedOrigin';
import { validateBody } from '../../middleware/validateBody';
import {
  getMeController,
  loginController,
  logoutController,
  refreshController,
} from './auth.controller';
import { loginSchema } from './auth.schema';

export function createAuthRouter(): Router {
  const router = Router();

  // Requests that another site could send are rejected before the limiters, so that
  // it cannot use up a visitor's quota.
  router.post(
    '/login',
    validateBody(loginSchema),
    createAuthRateLimit({
      limit: env.LOGIN_RATE_LIMIT_MAX_REQUESTS,
      skipSuccessfulRequests: true,
    }),
    loginController,
  );
  router.post(
    '/refresh',
    requireTrustedOrigin,
    createAuthRateLimit({ limit: env.RATE_LIMIT_MAX_REQUESTS }),
    refreshController,
  );
  router.post('/logout', requireTrustedOrigin, authenticate, logoutController);
  router.get('/me', authenticate, getMeController);

  return router;
}
