import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Handler = (event: { message: string; target: string }) => void;

const mocks = vi.hoisted(() => ({
  options: undefined as { log: unknown[] } | undefined,
  handlers: new Map<string, Handler>(),
}));

vi.mock('@prisma/client', () => ({
  PrismaClient: class {
    constructor(options: { log: unknown[] }) {
      mocks.options = options;
    }
    $on(event: string, handler: Handler): void {
      mocks.handlers.set(event, handler);
    }
  },
}));

const SENSITIVE = 'S3cret-Passw0rd';

beforeEach(() => {
  vi.resetModules();
  Reflect.deleteProperty(globalThis, 'prisma');
  mocks.handlers.clear();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('prisma client logging', () => {
  it.each([
    ['error', 'error'],
    ['warn', 'warn'],
  ] as const)('logs the source of a %s event without its message', async (event, method) => {
    const output = vi.spyOn(console, method).mockImplementation(() => {});
    await import('./prisma.js');

    mocks.handlers.get(event)?.({ message: SENSITIVE, target: 'user.findUnique' });

    expect(JSON.stringify(output.mock.calls)).toContain('user.findUnique');
    expect(JSON.stringify(output.mock.calls)).not.toContain(SENSITIVE);
  });

  it('only subscribes to errors outside development', async () => {
    vi.stubEnv('NODE_ENV', 'test');
    await import('./prisma.js');

    expect(mocks.options?.log).toEqual([{ emit: 'event', level: 'error' }]);
  });

  it('logs warnings and queries in development', async () => {
    vi.stubEnv('NODE_ENV', 'development');
    await import('./prisma.js');

    expect(mocks.options?.log).toEqual([
      { emit: 'event', level: 'error' },
      { emit: 'event', level: 'warn' },
      { emit: 'stdout', level: 'query' },
    ]);
  });
});
