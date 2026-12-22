import { NextFunction, Request, Response } from 'express';
import { sendInvalidRequest } from './errorHandler';

/**
 * Rejects a request body that is not JSON; express.json() would silently skip it.
 * Requests without a body pass.
 */
export function requireJson(req: Request, res: Response, next: NextFunction): void {
  if (req.headers['content-length'] !== '0' && req.is('application/json') === false) {
    sendInvalidRequest(res, 415);
    return;
  }
  next();
}
