import { createHash, randomBytes } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { env } from '../../config/env';
import { toSeconds } from '../../config/env.schema';

const ALGORITHM = 'HS256';
const ISSUER = 'ims-api';
const AUDIENCE = 'ims-client';

export function signAccessToken(userId: string): string {
  return jwt.sign({}, env.JWT_ACCESS_SECRET, {
    algorithm: ALGORITHM,
    expiresIn: env.ACCESS_TOKEN_EXPIRES_IN,
    issuer: ISSUER,
    audience: AUDIENCE,
    subject: userId,
  });
}

/** The user id of a valid, unexpired access token, or null. */
export function verifyAccessToken(token: string): string | null {
  try {
    const payload = jwt.verify(token, env.JWT_ACCESS_SECRET, {
      algorithms: [ALGORITHM],
      issuer: ISSUER,
      audience: AUDIENCE,
    });
    // jsonwebtoken accepts a token without exp; this application never issues one.
    if (typeof payload === 'string' || typeof payload.exp !== 'number') return null;
    return typeof payload.sub === 'string' ? payload.sub : null;
  } catch (error) {
    // A payload that is not JSON escapes jsonwebtoken as a bare SyntaxError.
    if (error instanceof jwt.JsonWebTokenError || error instanceof SyntaxError) return null;
    throw error;
  }
}

export function generateRefreshToken(): string {
  return randomBytes(32).toString('base64url');
}

/**
 * A fast hash is enough for a 256-bit random token, and unlike bcrypt it is
 * deterministic, so the session can be looked up by it.
 */
export function hashRefreshToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function refreshTokenLifetimeMs(): number {
  const seconds = toSeconds(env.REFRESH_TOKEN_EXPIRES_IN);
  if (seconds === null) throw new Error('Invalid REFRESH_TOKEN_EXPIRES_IN');
  return seconds * 1000;
}
