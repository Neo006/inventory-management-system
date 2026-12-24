import type { UserRole } from '@prisma/client';
import { RequestHandler } from 'express';
import { AppError } from '../utils/appError';

/** Allows only the listed roles. Must run after authenticate, which reads the current role. */
export function authorizeRoles(...roles: [UserRole, ...UserRole[]]): RequestHandler {
  return (req, _res, next) => {
    if (!req.user) {
      next(new Error('Route is missing the authenticate middleware'));
      return;
    }
    if (!roles.includes(req.user.role)) {
      next(new AppError(403, 'FORBIDDEN', 'Insufficient permissions.'));
      return;
    }
    next();
  };
}
