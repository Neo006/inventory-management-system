import { Prisma, User, UserRole, UserStatus } from '@prisma/client';
import prisma from '../../lib/prisma';
import type { UserDetails } from './users.types';

/** Selected explicitly, so that password hashes are never read for an API response. */
const USER_DETAILS = {
  id: true,
  firstName: true,
  lastName: true,
  email: true,
  role: true,
  status: true,
  createdAt: true,
} satisfies Prisma.UserSelect;

export function findActiveAdminRepository(): Promise<User | null> {
  return prisma.user.findFirst({ where: { role: 'ADMIN', status: 'ACTIVE' } });
}

export function findUserByEmailRepository(email: string): Promise<User | null> {
  return prisma.user.findUnique({ where: { email } });
}

export function createUserRepository(data: Prisma.UserCreateInput): Promise<UserDetails> {
  return prisma.user.create({ data, select: USER_DETAILS });
}

export function findUserDetailsRepository(id: string): Promise<UserDetails | null> {
  return prisma.user.findUnique({ where: { id }, select: USER_DETAILS });
}

export interface UserFilter {
  search?: string | undefined;
  role?: UserRole | undefined;
  status?: UserStatus | undefined;
}

/** Prisma leaves the LIKE wildcards in a contains filter, so they are escaped here. */
const escapeLike = (value: string): string => value.replace(/[\\%_]/g, '\\$&');

function toWhere({ search, role, status }: UserFilter): Prisma.UserWhereInput {
  const contains = search
    ? { contains: escapeLike(search), mode: 'insensitive' as const }
    : null;
  return {
    ...(role && { role }),
    ...(status && { status }),
    ...(contains && {
      OR: [{ firstName: contains }, { lastName: contains }, { email: contains }],
    }),
  };
}

/** One page of matching users, newest first, with the total number of matches. */
export async function findUsersRepository(
  filter: UserFilter,
  skip: number,
  take: number,
): Promise<{ items: UserDetails[]; totalItems: number }> {
  const where = toWhere(filter);
  const [items, totalItems] = await prisma.$transaction([
    prisma.user.findMany({
      where,
      skip,
      take,
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      select: USER_DETAILS,
    }),
    prisma.user.count({ where }),
  ]);
  return { items, totalItems };
}

/** User management writes, valid only while the rows are locked. */
export interface LockedUsers {
  target: UserDetails | null;
  activeAdminIds: string[];
  create(data: Prisma.UserCreateInput): Promise<UserDetails>;
  /** Changes the target. */
  update(data: Prisma.UserUpdateInput): Promise<UserDetails>;
  /** Revokes the target's sessions. */
  revokeAllTokens(): Promise<void>;
}

function lockedUsers(
  tx: Prisma.TransactionClient,
  targetId: string | null,
  target: UserDetails | null,
  activeAdminIds: string[],
): LockedUsers {
  const requireTargetId = (): string => {
    if (targetId === null) throw new Error('No target user was locked');
    return targetId;
  };
  return {
    target,
    activeAdminIds,
    create: (data) => tx.user.create({ data, select: USER_DETAILS }),
    update: (data) =>
      tx.user.update({ where: { id: requireTargetId() }, data, select: USER_DETAILS }),
    revokeAllTokens: async () => {
      await tx.refreshToken.updateMany({
        where: { userId: requireTargetId(), revokedAt: null },
        data: { revokedAt: new Date() },
      });
    },
  };
}

/**
 * Runs work in a transaction holding row locks on every active Admin and on the target
 * user, if any. An Admin's access therefore cannot change while their write is made,
 * and concurrent changes cannot together remove the last one. The lock on the target
 * also serialises this with its logins and token rotations.
 */
export function withLockedUsersRepository<T>(
  targetId: string | null,
  work: (users: LockedUsers) => Promise<T>,
): Promise<T> {
  return prisma.$transaction(
    async (tx) => {
      // One statement, locking in id order, so that two of these cannot deadlock. After
      // waiting, PostgreSQL drops rows that no longer match.
      const locked = await tx.$queryRaw<{ id: string; isActiveAdmin: boolean }[]>`
        SELECT id, (role = 'ADMIN' AND status = 'ACTIVE') AS "isActiveAdmin"
        FROM users
        WHERE (role = 'ADMIN' AND status = 'ACTIVE') OR id = ${targetId}::uuid
        ORDER BY id
        FOR UPDATE`;
      const target =
        targetId === null
          ? null
          : await tx.user.findUnique({ where: { id: targetId }, select: USER_DETAILS });
      const activeAdminIds = locked.filter((row) => row.isActiveAdmin).map((row) => row.id);

      return work(lockedUsers(tx, targetId, target, activeAdminIds));
    },
    // The re-check after a lock wait described above is READ COMMITTED behavior.
    { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
  );
}
