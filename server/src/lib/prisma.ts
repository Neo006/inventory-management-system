import { Prisma, PrismaClient } from '@prisma/client';
import { env } from '../config/env';

type LoggedEvent = 'error' | 'warn';

// Prisma's messages can quote query arguments and connection details, so errors and
// warnings arrive as events and only their source is logged.
function createPrismaClient(): PrismaClient<Prisma.PrismaClientOptions, LoggedEvent> {
  const log: Prisma.LogDefinition[] = [{ emit: 'event', level: 'error' }];
  if (env.NODE_ENV === 'development') {
    // Query logs carry SQL with placeholders, not parameter values.
    log.push({ emit: 'event', level: 'warn' }, { emit: 'stdout', level: 'query' });
  }

  const client = new PrismaClient<Prisma.PrismaClientOptions, LoggedEvent>({ log });
  client.$on('error', ({ target }) => console.error('Prisma error:', { target }));
  client.$on('warn', ({ target }) => console.warn('Prisma warning:', { target }));
  return client;
}

const globalForPrisma = globalThis as unknown as {
  prisma: ReturnType<typeof createPrismaClient> | undefined;
};

export const prisma = globalForPrisma.prisma ?? createPrismaClient();

if (env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma;

export default prisma;
