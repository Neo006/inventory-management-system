import type { Prisma, RefreshToken, User } from '@prisma/client';
import prisma from '../../lib/prisma';

export function findUserByEmailRepository(email: string): Promise<User | null> {
  return prisma.user.findUnique({ where: { email } });
}

export function findUserByIdRepository(id: string): Promise<User | null> {
  return prisma.user.findUnique({ where: { id } });
}

export function findRefreshTokenRepository(tokenHash: string): Promise<RefreshToken | null> {
  return prisma.refreshToken.findUnique({ where: { tokenHash } });
}

/** Session operations for one user, valid only while that user's row is locked. */
export interface LockedUserSessions {
  user: User | null;
  findToken(tokenHash: string): Promise<RefreshToken | null>;
  createToken(tokenHash: string, expiresAt: Date): Promise<void>;
  revokeToken(id: string): Promise<void>;
  revokeAllTokens(): Promise<void>;
}

function lockedSessions(
  tx: Prisma.TransactionClient,
  userId: string,
  user: User | null,
): LockedUserSessions {
  return {
    user,
    findToken: (tokenHash) => tx.refreshToken.findUnique({ where: { tokenHash } }),
    createToken: async (tokenHash, expiresAt) => {
      await tx.refreshToken.create({ data: { userId, tokenHash, expiresAt } });
    },
    revokeToken: async (id) => {
      await tx.refreshToken.update({ where: { id }, data: { revokedAt: new Date() } });
    },
    revokeAllTokens: async () => {
      await tx.refreshToken.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    },
  };
}

/**
 * Runs work in a transaction holding a row lock on the user, so that concurrent
 * logins, rotations, revocations and status changes of one user are serialised.
 * Throwing from work rolls everything back.
 */
export function withLockedUserRepository<T>(
  userId: string,
  work: (sessions: LockedUserSessions) => Promise<T>,
): Promise<T> {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId}::uuid FOR UPDATE`;
    const user = await tx.user.findUnique({ where: { id: userId } });
    return work(lockedSessions(tx, userId, user));
  });
}
