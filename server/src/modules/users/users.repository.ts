import type { Prisma, User } from '@prisma/client';
import prisma from '../../lib/prisma';

export function findActiveAdminRepository(): Promise<User | null> {
  return prisma.user.findFirst({ where: { role: 'ADMIN', status: 'ACTIVE' } });
}

export function findUserByEmailRepository(email: string): Promise<User | null> {
  return prisma.user.findUnique({ where: { email } });
}

export function createUserRepository(data: Prisma.UserCreateInput): Promise<User> {
  return prisma.user.create({ data });
}
