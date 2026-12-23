import { NextFunction, Request, Response } from 'express';
import { env } from '../config/env';
import { AppError } from '../utils/appError';

/**
 * CSRF protection for routes that act on the refresh cookie. Browsers set Origin on
 * every POST and pages cannot forge it, so anything but the client's origin is rejected.
 */
export function requireTrustedOrigin(req: Request, _res: Response, next: NextFunction): void {
  if (req.headers.origin !== env.CLIENT_URL) {
    next(new AppError(403, 'FORBIDDEN', 'Request origin is not allowed.'));
    return;
  }
  next();
}
