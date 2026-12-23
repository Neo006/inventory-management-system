import { CookieOptions, Response } from 'express';
import { env } from '../../config/env';
import { refreshTokenLifetimeMs } from './auth.tokens';

export const REFRESH_COOKIE_NAME = 'refreshToken';

/** Limited to the auth routes, the only ones that read it. */
const COOKIE_PATH = '/api/v1/auth';

function baseOptions(): CookieOptions {
  return {
    httpOnly: true,
    secure: env.NODE_ENV === 'production',
    // The client and API must therefore be on the same site.
    sameSite: 'strict',
    path: COOKIE_PATH,
  };
}

export function setRefreshCookie(res: Response, token: string): void {
  res.cookie(REFRESH_COOKIE_NAME, token, { ...baseOptions(), maxAge: refreshTokenLifetimeMs() });
}

export function clearRefreshCookie(res: Response): void {
  res.clearCookie(REFRESH_COOKIE_NAME, baseOptions());
}
