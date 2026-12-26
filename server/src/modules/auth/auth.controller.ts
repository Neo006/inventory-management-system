import { Request, Response } from 'express';
import { AppError } from '../../utils/appError';
import { clearRefreshCookie, REFRESH_COOKIE_NAME, setRefreshCookie } from './auth.cookies';
import type { LoginInput } from './auth.schema';
import { loginService, logoutService, refreshService } from './auth.service';
import type { PublicUser } from './auth.types';

function currentUser(req: Request): PublicUser {
  if (!req.user) throw new Error('Route is missing the authenticate middleware');
  return req.user;
}

function readRefreshCookie(req: Request): unknown {
  return (req.cookies as Record<string, unknown>)[REFRESH_COOKIE_NAME];
}

export async function loginController(req: Request, res: Response): Promise<void> {
  const { user, accessToken, refreshToken } = await loginService(req.body as LoginInput);
  setRefreshCookie(res, refreshToken);
  res.json({ success: true, data: { user, accessToken } });
}

export async function refreshController(req: Request, res: Response): Promise<void> {
  try {
    const { accessToken, refreshToken } = await refreshService(readRefreshCookie(req));
    setRefreshCookie(res, refreshToken);
    res.json({ success: true, data: { accessToken } });
  } catch (error) {
    // The cookie is unusable. An unexpected error leaves it, so the client can retry.
    if (error instanceof AppError) clearRefreshCookie(res);
    throw error;
  }
}

export async function logoutController(req: Request, res: Response): Promise<void> {
  const clearCookie = await logoutService(currentUser(req).id, readRefreshCookie(req));
  if (clearCookie) clearRefreshCookie(res);
  res.json({ success: true, data: { message: 'Logged out successfully.' } });
}

export function getMeController(req: Request, res: Response): void {
  res.json({ success: true, data: currentUser(req) });
}
