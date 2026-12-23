import { NextFunction, Request, Response } from 'express';
import { authenticateService } from '../modules/auth/auth.service';
import type { PublicUser } from '../modules/auth/auth.types';

declare global {
  namespace Express {
    interface Request {
      /** Set by authenticate, from the database rather than from the token. */
      user?: PublicUser;
    }
  }
}

const BEARER = /^Bearer ([^\s]+)$/i;

export async function authenticate(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  const token = BEARER.exec(req.headers.authorization ?? '')?.[1];
  req.user = await authenticateService(token);
  next();
}
