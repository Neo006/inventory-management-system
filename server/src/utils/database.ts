import { Prisma } from '@prisma/client';

/** Prisma leaves the LIKE wildcards in a contains filter, so they are escaped here. */
export const escapeLike = (value: string): string => value.replace(/[\\%_]/g, '\\$&');

/** P2002: unique constraint. P2025: record not found. */
export function isPrismaError(error: unknown, code: 'P2002' | 'P2025'): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === code;
}
