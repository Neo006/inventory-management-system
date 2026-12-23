import { EventEmitter } from 'node:events';
import type { AddressInfo } from 'node:net';
import { createServer } from 'node:net';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type CloseCallback = (error?: Error) => void;

const mocks = vi.hoisted(() => ({
  useRealApp: false,
  server: undefined as unknown,
  disconnect: vi.fn(),
  close: vi.fn(),
}));

// The real Prisma client would load server/.env and open a database connection.
vi.mock('./lib/prisma', () => ({ default: { $disconnect: mocks.disconnect } }));
vi.mock('./app', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./app')>();
  return {
    createApp: () => (mocks.useRealApp ? actual.createApp() : { listen: () => mocks.server }),
  };
});

type Handler = (reason?: unknown) => void;
let handlers: Map<string | symbol, Handler>;
let exit: ReturnType<typeof vi.fn>;
let fakeServer: EventEmitter & { keepAliveTimeout: number; close: typeof mocks.close };

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ['setTimeout'] });
  mocks.useRealApp = false;
  mocks.disconnect.mockReset().mockResolvedValue(undefined);
  mocks.close.mockReset().mockImplementation((done: CloseCallback) => done());
  fakeServer = Object.assign(new EventEmitter(), { keepAliveTimeout: 5000, close: mocks.close });
  mocks.server = fakeServer;
  handlers = new Map();
  exit = vi.fn();
  vi.spyOn(process, 'exit').mockImplementation(exit as unknown as typeof process.exit);
  vi.spyOn(process, 'on').mockImplementation((event, listener) => {
    handlers.set(event, listener as Handler);
    return process;
  });
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const logged = (): string => JSON.stringify(vi.mocked(console.error).mock.calls);

async function start(): Promise<void> {
  await import('./server.js');
}

async function emit(event: string, reason: unknown = new Error('S3cret-Passw0rd')): Promise<void> {
  handlers.get(event)?.(reason);
  await vi.advanceTimersByTimeAsync(0);
}

describe('server startup', () => {
  it('exits with code 1 when the port is already in use', async () => {
    const blocker = createServer();
    await new Promise<void>((resolve) => blocker.listen(0, resolve));
    vi.stubEnv('PORT', String((blocker.address() as AddressInfo).port));
    mocks.useRealApp = true;

    try {
      await start();
      await vi.waitFor(() => expect(exit).toHaveBeenCalledWith(1));
      expect(logged()).toContain('EADDRINUSE');
      expect(console.log).not.toHaveBeenCalled();
    } finally {
      blocker.close();
    }
    // Imports the whole real application cold, which can be slow on a busy machine.
  }, 15_000);

  it('logs a listen error without its message and exits with code 1', async () => {
    await start();
    fakeServer.emit('error', Object.assign(new Error('S3cret-Passw0rd'), { code: 'EACCES' }));

    expect(exit).toHaveBeenCalledWith(1);
    expect(logged()).toContain('EACCES');
    expect(logged()).not.toContain('S3cret-Passw0rd');
  });

  it('shuts down with code 1 on a server error after startup', async () => {
    await start();
    fakeServer.emit('listening');
    expect(console.log).toHaveBeenCalledWith(expect.stringContaining('running on port'));
    fakeServer.emit('error', new Error('boom'));
    await vi.advanceTimersByTimeAsync(0);

    expect(mocks.disconnect).toHaveBeenCalledOnce();
    expect(exit).toHaveBeenCalledWith(1);
  });
});

describe('server shutdown', () => {
  it('disconnects once when the server errors during shutdown', async () => {
    let finishClose: CloseCallback = () => {};
    mocks.close.mockImplementation((done: CloseCallback) => {
      finishClose = done;
    });
    await start();
    fakeServer.emit('listening');
    await emit('SIGTERM');
    fakeServer.emit('error', new Error('boom'));
    finishClose();
    await vi.advanceTimersByTimeAsync(0);

    expect(mocks.disconnect).toHaveBeenCalledOnce();
    expect(exit).toHaveBeenCalledExactlyOnceWith(1);
  });

  it.each([
    ['SIGTERM', 0],
    ['SIGINT', 0],
    ['uncaughtException', 1],
    ['unhandledRejection', 1],
  ])('on %s closes the server, disconnects and exits with code %i', async (event, code) => {
    await start();
    await emit(event);

    expect(mocks.close).toHaveBeenCalledOnce();
    expect(mocks.disconnect).toHaveBeenCalledOnce();
    expect(exit).toHaveBeenCalledExactlyOnceWith(code);
    expect(logged()).not.toContain('S3cret-Passw0rd');
  });

  it('shortens keep-alive so finished requests do not hold up closing', async () => {
    await start();
    await emit('SIGTERM');
    expect(fakeServer.keepAliveTimeout).toBe(1);
  });

  it('asks clients to disconnect after requests that arrive during shutdown', async () => {
    await start();
    await emit('SIGTERM');
    const res = { setHeader: vi.fn() };
    fakeServer.emit('request', {}, res);
    expect(res.setHeader).toHaveBeenCalledWith('Connection', 'close');
  });

  it('waits for the HTTP server to close before disconnecting Prisma', async () => {
    let finishClose: CloseCallback = () => {};
    mocks.close.mockImplementation((done: CloseCallback) => {
      finishClose = done;
    });
    await start();
    await emit('SIGTERM');
    expect(mocks.disconnect).not.toHaveBeenCalled();

    finishClose();
    await vi.advanceTimersByTimeAsync(0);
    expect(mocks.disconnect).toHaveBeenCalledOnce();
    expect(exit).toHaveBeenCalledWith(0);
  });

  it('shuts down once, keeping the failure code of a later fatal error', async () => {
    let finishClose: CloseCallback = () => {};
    mocks.close.mockImplementation((done: CloseCallback) => {
      finishClose = done;
    });
    await start();
    await emit('SIGTERM');
    await emit('uncaughtException');
    await emit('SIGINT');
    finishClose();
    await vi.advanceTimersByTimeAsync(0);

    expect(mocks.close).toHaveBeenCalledOnce();
    expect(exit).toHaveBeenCalledExactlyOnceWith(1);
  });

  it('exits with code 1 when the server cannot be closed, and still disconnects', async () => {
    mocks.close.mockImplementation((done: CloseCallback) => done(new Error('not running')));
    await start();
    await emit('SIGTERM');

    expect(mocks.disconnect).toHaveBeenCalledOnce();
    expect(exit).toHaveBeenCalledExactlyOnceWith(1);
  });

  it('exits with code 1 when Prisma cannot disconnect', async () => {
    mocks.disconnect.mockRejectedValue(new Error('postgresql://user:S3cret-Passw0rd@db/ims'));
    await start();
    await emit('SIGTERM');

    expect(exit).toHaveBeenCalledExactlyOnceWith(1);
    expect(logged()).not.toContain('S3cret-Passw0rd');
  });

  it('forces exit code 1 when shutdown hangs', async () => {
    mocks.disconnect.mockReturnValue(new Promise(() => {}));
    await start();
    await emit('SIGTERM');

    await vi.advanceTimersByTimeAsync(9_999);
    expect(exit).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(exit).toHaveBeenCalledExactlyOnceWith(1);
  });
});
