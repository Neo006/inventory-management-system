import { createApp } from './app';
import { env } from './config/env';
import prisma from './lib/prisma';
import { logError } from './utils/logError';

const SHUTDOWN_TIMEOUT_MS = 10_000;

const server = createApp().listen(env.PORT);

let hasStarted = false;
let isShuttingDown = false;
let finalExitCode = 0;

const closeResources = async (closeError?: Error): Promise<void> => {
  if (closeError) {
    logError('Failed to close the HTTP server:', closeError);
    finalExitCode = 1;
  } else {
    console.log('HTTP server closed.');
  }

  try {
    await prisma.$disconnect();
    console.log('Prisma disconnected.');
  } catch (error) {
    logError('Failed to disconnect Prisma:', error);
    finalExitCode = 1;
  }

  process.exit(finalExitCode);
};

const shutdown = (reason: string, exitCode = 0): void => {
  // A failure during a clean shutdown must still end with a non-zero code.
  finalExitCode = Math.max(finalExitCode, exitCode);
  if (isShuttingDown) {
    console.log(`\n${reason} received. Shutdown already in progress...`);
    return;
  }
  isShuttingDown = true;

  console.log(`\n${reason} received. Shutting down gracefully...`);

  // Kept ref'd: a hanging disconnect must not let the process exit on its own with code 0.
  setTimeout(() => {
    console.error('Forced shutdown after timeout');
    process.exit(1);
  }, SHUTDOWN_TIMEOUT_MS);

  // Drop keep-alive connections as soon as their in-flight request finishes.
  server.keepAliveTimeout = 1;
  // A client that keeps sending requests is told to disconnect after its next response.
  server.prependListener('request', (_req, res) => res.setHeader('Connection', 'close'));
  server.close((error) => void closeResources(error));
};

server.on('listening', () => {
  hasStarted = true;
  console.log(`🚀 Server running on port ${env.PORT} in ${env.NODE_ENV} mode`);
});

server.on('error', (error: Error) => {
  // server.listening is also false after close(), so it cannot identify a startup failure.
  if (!hasStarted) {
    logError('Server failed to start:', error);
    process.exit(1);
  } else {
    logError('HTTP server error:', error);
    shutdown('server error', 1);
  }
});

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

process.on('unhandledRejection', (reason: unknown) => {
  logError('Unhandled Rejection:', reason);
  shutdown('unhandledRejection', 1);
});

process.on('uncaughtException', (error: Error) => {
  logError('Uncaught Exception:', error);
  shutdown('uncaughtException', 1);
});
