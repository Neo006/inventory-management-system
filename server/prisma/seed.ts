import { z } from 'zod';
import prisma from '../src/lib/prisma';
import { seedInitialAdminService } from '../src/modules/users/users.seed';
import { logError } from '../src/utils/logError';

async function main(): Promise<void> {
  try {
    const result = await seedInitialAdminService(process.env);
    console.log(
      result === 'created'
        ? 'Initial Admin created.'
        : 'An active Admin already exists; nothing to do.',
    );
  } catch (error) {
    process.exitCode = 1;
    if (error instanceof z.ZodError) {
      // Field names and messages only, never the values.
      for (const issue of error.issues) console.error(`${issue.path.join('.')}: ${issue.message}`);
    } else if (error instanceof Error && error.message.startsWith('A user with')) {
      console.error(error.message);
    } else {
      logError('Seeding failed:', error);
    }
  } finally {
    await prisma.$disconnect();
  }
}

void main();
