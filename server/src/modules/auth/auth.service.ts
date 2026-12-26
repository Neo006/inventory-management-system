import type { User } from '@prisma/client';
import bcrypt from 'bcrypt';
import { env } from '../../config/env';
import { AppError } from '../../utils/appError';
import {
  findRefreshTokenRepository,
  findUserByEmailRepository,
  findUserByIdRepository,
  LockedUserSessions,
  withLockedUserRepository,
} from './auth.repository';
import { LoginInput, refreshTokenSchema } from './auth.schema';
import {
  generateRefreshToken,
  hashRefreshToken,
  refreshTokenLifetimeMs,
  signAccessToken,
  verifyAccessToken,
} from './auth.tokens';
import type { PublicUser, SessionTokens } from './auth.types';

const invalidCredentials = () => new AppError(401, 'UNAUTHORIZED', 'Invalid email or password.');
const unauthenticated = () => new AppError(401, 'UNAUTHORIZED', 'Authentication required.');
const accountInactive = () => new AppError(403, 'ACCOUNT_INACTIVE', 'User account is inactive.');

// Compared against when the email is unknown, so that response time does not reveal
// which emails exist.
const dummyPasswordHash = bcrypt.hash(generateRefreshToken(), env.BCRYPT_SALT_ROUNDS);

function toPublicUser(user: User): PublicUser {
  const { id, firstName, lastName, email, role, status } = user;
  return { id, firstName, lastName, email, role, status };
}

async function issueSession(userId: string, sessions: LockedUserSessions): Promise<SessionTokens> {
  const refreshToken = generateRefreshToken();
  const expiresAt = new Date(Date.now() + refreshTokenLifetimeMs());
  await sessions.createToken(hashRefreshToken(refreshToken), expiresAt);
  return { accessToken: signAccessToken(userId), refreshToken };
}

export async function loginService(
  input: LoginInput,
): Promise<SessionTokens & { user: PublicUser }> {
  const found = await findUserByEmailRepository(input.email);
  const passwordMatches = await bcrypt.compare(
    input.password,
    found?.passwordHash ?? (await dummyPasswordHash),
  );
  if (!found || !passwordMatches) throw invalidCredentials();

  // Checked under the lock, so a concurrent deactivation cannot leave a live session.
  // The status is only revealed to someone who knows the password.
  return withLockedUserRepository(found.id, async (sessions) => {
    const { user } = sessions;
    if (!user || user.passwordHash !== found.passwordHash) throw invalidCredentials();
    if (user.status !== 'ACTIVE') throw accountInactive();
    return { ...(await issueSession(user.id, sessions)), user: toPublicUser(user) };
  });
}

/** Rotates the refresh token: the presented one is revoked and a new pair is issued. */
export async function refreshService(presentedToken: unknown): Promise<SessionTokens> {
  const parsed = refreshTokenSchema.safeParse(presentedToken);
  if (!parsed.success) throw unauthenticated();
  const tokenHash = hashRefreshToken(parsed.data);

  const known = await findRefreshTokenRepository(tokenHash);
  if (!known) throw unauthenticated();

  // Failures are returned, not thrown, where their revocations must be committed.
  const result = await withLockedUserRepository(known.userId, async (sessions) => {
    const stored = await sessions.findToken(tokenHash);
    if (!stored) return unauthenticated();

    // Checked first: an old leaked token must not be able to end sessions for ever.
    if (stored.expiresAt.getTime() <= Date.now()) return unauthenticated();

    // A revoked token presented again may have been stolen: end every session.
    if (stored.revokedAt) {
      await sessions.revokeAllTokens();
      return unauthenticated();
    }

    const { user } = sessions;
    if (!user || user.status !== 'ACTIVE') {
      await sessions.revokeAllTokens();
      return accountInactive();
    }

    await sessions.revokeToken(stored.id);
    return issueSession(user.id, sessions);
  });

  if (result instanceof AppError) throw result;
  return result;
}

/**
 * Revokes the session of the presented cookie, if it belongs to the signed-in user.
 * Resolves whether the response should clear the cookie. It must not when the browser may
 * hold someone else's: another user can have signed in while this logout was on its way,
 * and a request without a cookie has nothing to clear.
 */
export async function logoutService(userId: string, presentedToken: unknown): Promise<boolean> {
  if (presentedToken === undefined) return false;
  const parsed = refreshTokenSchema.safeParse(presentedToken);
  if (!parsed.success) return true;
  const tokenHash = hashRefreshToken(parsed.data);

  return withLockedUserRepository(userId, async (sessions) => {
    const stored = await sessions.findToken(tokenHash);
    if (!stored) return true;
    if (stored.userId !== userId) return false;
    if (stored.expiresAt.getTime() <= Date.now()) return true;

    // Already rotated, possibly by a thief or a concurrent refresh: the replacement
    // cannot be identified, so every session ends.
    if (stored.revokedAt) await sessions.revokeAllTokens();
    else await sessions.revokeToken(stored.id);
    return true;
  });
}

/** Resolves an access token to the user's current database record. */
export async function authenticateService(accessToken: string | undefined): Promise<PublicUser> {
  const userId = accessToken === undefined ? null : verifyAccessToken(accessToken);
  if (userId === null) throw unauthenticated();

  const user = await findUserByIdRepository(userId);
  if (!user) throw unauthenticated();
  if (user.status !== 'ACTIVE') throw accountInactive();
  return toPublicUser(user);
}
