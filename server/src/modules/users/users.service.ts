import { Prisma, UserRole, UserStatus } from '@prisma/client';
import bcrypt from 'bcrypt';
import { env } from '../../config/env';
import { AppError } from '../../utils/appError';
import type { PublicUser } from '../auth/auth.types';
import {
  findUserDetailsRepository,
  findUsersRepository,
  LockedUsers,
  withLockedUsersRepository,
} from './users.repository';
import type { CreateUserInput, ListUsersQuery, UpdateUserInput } from './users.schema';
import type { UserDetails, UserList } from './users.types';

const userNotFound = () => new AppError(404, 'RESOURCE_NOT_FOUND', 'User not found.');

/** Email is the only unique field a caller can set. */
function toDuplicateEmailError(error: unknown): unknown {
  const isDuplicate =
    error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
  return isDuplicate
    ? new AppError(409, 'DUPLICATE_RESOURCE', 'A user with this email already exists.', [
        { field: 'email', message: 'This email is already taken.' },
      ])
    : error;
}

export async function getUsersService(query: ListUsersQuery): Promise<UserList> {
  const { page, limit, ...filter } = query;
  const { items, totalItems } = await findUsersRepository(filter, (page - 1) * limit, limit);
  return {
    items,
    pagination: { page, limit, totalItems, totalPages: Math.ceil(totalItems / limit) },
  };
}

export async function getUserByIdService(id: string): Promise<UserDetails> {
  const user = await findUserDetailsRepository(id);
  if (!user) throw userNotFound();
  return user;
}

/**
 * Runs a write under lock, after confirming that the actor is still an active Admin:
 * they were checked before the lock was held, and may have lost access since.
 */
function asActiveAdmin<T>(
  actorId: string,
  targetId: string | null,
  work: (users: LockedUsers) => Promise<T>,
): Promise<T> {
  return withLockedUsersRepository(targetId, async (users) => {
    if (!users.activeAdminIds.includes(actorId)) {
      throw new AppError(403, 'FORBIDDEN', 'Insufficient permissions.');
    }
    return work(users);
  });
}

export async function createUserService(
  actorId: string,
  input: CreateUserInput,
): Promise<PublicUser> {
  const { password, ...fields } = input;
  // Before the lock: hashing is slow, and access may be revoked while it runs.
  const passwordHash = await bcrypt.hash(password, env.BCRYPT_SALT_ROUNDS);
  try {
    const { createdAt: _createdAt, ...user } = await asActiveAdmin(actorId, null, (users) =>
      users.create({ ...fields, passwordHash }),
    );
    return user;
  } catch (error) {
    throw toDuplicateEmailError(error);
  }
}

export async function updateUserService(
  actorId: string,
  targetId: string,
  input: UpdateUserInput,
): Promise<UserDetails> {
  const { firstName, lastName, email } = input;
  try {
    return await asActiveAdmin(actorId, targetId, async (users) => {
      if (!users.target) throw userNotFound();
      return users.update({
        ...(firstName !== undefined && { firstName }),
        ...(lastName !== undefined && { lastName }),
        ...(email !== undefined && { email }),
      });
    });
  } catch (error) {
    throw toDuplicateEmailError(error);
  }
}

/**
 * Applies a role or status change. Both can remove an Admin's access, so both are
 * checked against the current set of active Admins.
 */
function changeUserAccess(
  actorId: string,
  targetId: string,
  change: { role: UserRole } | { status: UserStatus },
): Promise<UserDetails> {
  return asActiveAdmin(actorId, targetId, async (users) => {
    const { target, activeAdminIds } = users;
    if (!target) throw userNotFound();

    const next = { ...target, ...change };
    // A backstop: the actor is an active Admin and cannot remove their own access.
    const removesActiveAdmin =
      activeAdminIds.includes(target.id) && (next.role !== 'ADMIN' || next.status !== 'ACTIVE');
    if (removesActiveAdmin && activeAdminIds.length <= 1) {
      throw new AppError(409, 'INVALID_OPERATION', 'The last active Admin cannot be removed.');
    }

    // Also when already inactive, so no session can outlast a repeated deactivation.
    if (next.status === 'INACTIVE') await users.revokeAllTokens();

    return users.update(change);
  });
}

export async function updateUserRoleService(
  actorId: string,
  targetId: string,
  role: UserRole,
): Promise<UserDetails> {
  if (actorId === targetId) {
    throw new AppError(409, 'INVALID_OPERATION', 'You cannot change your own role.');
  }
  return changeUserAccess(actorId, targetId, { role });
}

export async function updateUserStatusService(
  actorId: string,
  targetId: string,
  status: UserStatus,
): Promise<UserDetails> {
  if (actorId === targetId && status === 'INACTIVE') {
    throw new AppError(409, 'INVALID_OPERATION', 'You cannot deactivate your own account.');
  }
  return changeUserAccess(actorId, targetId, { status });
}

/** Sets a new password and ends the user's refresh sessions. */
export async function resetUserPasswordService(
  actorId: string,
  targetId: string,
  password: string,
): Promise<UserDetails> {
  // Before the lock, as in createUserService.
  const passwordHash = await bcrypt.hash(password, env.BCRYPT_SALT_ROUNDS);
  return asActiveAdmin(actorId, targetId, async (users) => {
    if (!users.target) throw userNotFound();
    await users.revokeAllTokens();
    return users.update({ passwordHash });
  });
}
