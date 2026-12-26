import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '../../../lib/api/apiError';
import { createFakeWebLocks } from '../../../test/fakeTabs';
import { deferred } from '../../../test/fakeAuthServer';
import {
  createSessionLock,
  DB_NAME,
  LEASE_LIFETIME_MS,
  LOCK_KEY,
  MAX_LOCK_WAIT_MS,
  releaseLease,
  renewLease,
  STORE_NAME,
  tryAcquireLease,
  type Lease,
} from './sessionLock';

// Provided by Node; the app's types do not include Node's.
declare function setImmediate(callback: (value?: unknown) => void): void;

let factory: IDBFactory;
const open: IDBDatabase[] = [];

function database(): Promise<IDBDatabase> {
  return new Promise((resolve) => {
    const request = factory.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE_NAME);
    request.onsuccess = () => {
      open.push(request.result);
      resolve(request.result);
    };
  });
}

async function storedLease(): Promise<Lease | undefined> {
  const db = await database();
  return new Promise((resolve) => {
    const request = db.transaction(STORE_NAME).objectStore(STORE_NAME).get(LOCK_KEY);
    request.onsuccess = () => resolve(request.result as Lease | undefined);
  });
}

async function writeLease(lease: unknown): Promise<void> {
  const db = await database();
  return new Promise((resolve) => {
    const transaction = db.transaction(STORE_NAME, 'readwrite');
    transaction.objectStore(STORE_NAME).put(lease, LOCK_KEY);
    transaction.oncomplete = () => resolve();
  });
}

const leaseLock = (): ReturnType<typeof createSessionLock> =>
  createSessionLock({ webLocks: null, indexedDb: factory });

/** Advances the fake clock in steps, so that IndexedDB can work in between. */
async function pass(ms: number): Promise<void> {
  for (let left = ms; left > 0; left -= 500) {
    await vi.advanceTimersByTimeAsync(Math.min(left, 500));
    await new Promise((resolve) => setImmediate(resolve));
  }
}

/** Holds the lock until `finish` is called. */
function occupy(lock: ReturnType<typeof createSessionLock>) {
  const gate = deferred();
  const started = deferred();
  const done = lock.run(async () => {
    started.resolve();
    await gate.promise;
  });
  return { started: started.promise, finish: gate.resolve, done };
}

beforeEach(() => {
  factory = new IDBFactory();
});

afterEach(() => {
  open.splice(0).forEach((db) => db.close());
  vi.useRealTimers();
});

describe.each([
  [
    'Web Locks',
    () => {
      const webLocks = createFakeWebLocks();
      return () => createSessionLock({ webLocks, indexedDb: null });
    },
  ],
  ['IndexedDB lease', () => leaseLock],
])('mutual exclusion with %s', (_name, setup) => {
  it('lets one contender in at a time', async () => {
    const tab = setup();
    let inside = 0;
    let most = 0;
    const task = async (): Promise<void> => {
      most = Math.max(most, ++inside);
      await new Promise((resolve) => setTimeout(resolve, 20));
      inside -= 1;
    };

    await Promise.all([tab().run(task), tab().run(task), tab().run(task)]);

    expect(most).toBe(1);
  });

  it('is free again after a task failed with a response', async () => {
    const tab = setup();

    await expect(
      tab().run(() => Promise.reject(new ApiError(500, 'INTERNAL_SERVER_ERROR', ''))),
    ).rejects.toMatchObject({ status: 500 });

    await expect(tab().run(async () => 'next')).resolves.toBe('next');
  });

  it('gives up waiting without running the task, and leaves the holder alone', async () => {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'setInterval', 'clearTimeout', 'clearInterval', 'Date'],
    });
    const tab = setup();
    const holder = occupy(tab());
    await pass(500);
    await holder.started;

    const task = vi.fn(async () => undefined);
    const waiter = expect(tab().run(task)).rejects.toMatchObject({
      code: 'LOCK_TIMEOUT',
    });
    await pass(MAX_LOCK_WAIT_MS + 1_000);
    await waiter;
    expect(task).not.toHaveBeenCalled();

    holder.finish();
    await pass(500);
    await holder.done;
  });
});

describe('IndexedDB lease', () => {
  it('gives the lease to exactly one of two simultaneous contenders', async () => {
    const [first, second] = [await database(), await database()];

    const results = await Promise.all([
      tryAcquireLease(first, 'a'),
      tryAcquireLease(second, 'b'),
    ]);

    expect(results.filter(Boolean)).toHaveLength(1);
  });

  it('uses a new owner for every acquisition', async () => {
    const owners: string[] = [];
    const lock = leaseLock();
    for (let index = 0; index < 2; index += 1) {
      await lock.run(async () => {
        owners.push((await storedLease())!.owner);
      });
    }

    expect(new Set(owners).size).toBe(2);
    expect(await storedLease()).toBeUndefined();
  });

  it.each([
    ['expired', () => ({ owner: 'x', expiresAt: Date.now() - 1 })],
    [
      'too far ahead',
      () => ({ owner: 'x', expiresAt: Date.now() + LEASE_LIFETIME_MS + 5_000 }),
    ],
    ['unreadable', () => 'nonsense'],
  ])('takes over a lease that is %s', async (_case, lease) => {
    await writeLease(lease());

    await expect(tryAcquireLease(await database(), 'mine')).resolves.toBe(true);
  });

  it('does not take over a live lease', async () => {
    await writeLease({ owner: 'x', expiresAt: Date.now() + 10_000 });

    await expect(tryAcquireLease(await database(), 'mine')).resolves.toBe(false);
  });

  it('lets a former owner neither renew nor release after a takeover', async () => {
    const db = await database();
    await writeLease({ owner: 'old', expiresAt: Date.now() - 1 });
    await tryAcquireLease(db, 'new');

    await expect(renewLease(db, 'old')).resolves.toBe(false);
    await expect(releaseLease(db, 'old')).resolves.toBe(false);
    expect((await storedLease())?.owner).toBe('new');
  });

  it('renews a lease beyond its original lifetime', async () => {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'setInterval', 'clearTimeout', 'clearInterval', 'Date'],
    });
    const holder = occupy(leaseLock());
    await pass(500);
    await holder.started;

    await pass(LEASE_LIFETIME_MS * 2);

    await expect(tryAcquireLease(await database(), 'other')).resolves.toBe(false);
    holder.finish();
    await pass(500);
    await holder.done;
    expect(await storedLease()).toBeUndefined();
  });

  it('stops a holder that lost its lease before it sends', async () => {
    const send = vi.fn();
    const task = leaseLock().run(async (hold) => {
      await writeLease({ owner: 'thief', expiresAt: Date.now() + 10_000 });
      await hold.beforeSend();
      send();
    });

    await expect(task).rejects.toMatchObject({ code: 'LOCK_LOST' });
    expect(send).not.toHaveBeenCalled();
    expect((await storedLease())?.owner).toBe('thief');
  });

  it.each(['NETWORK_ERROR', 'TIMEOUT'])(
    'leaves the lease to expire after %s',
    async (code) => {
      vi.useFakeTimers({
        toFake: ['setTimeout', 'setInterval', 'clearTimeout', 'clearInterval', 'Date'],
      });
      const failed = expect(
        leaseLock().run(() => Promise.reject(new ApiError(0, code, ''))),
      ).rejects.toMatchObject({ code });
      await pass(500);
      await failed;
      expect(await storedLease()).toBeDefined();

      const task = vi.fn(async () => undefined);
      const next = leaseLock().run(task);
      await pass(LEASE_LIFETIME_MS - 2_000);
      expect(task).not.toHaveBeenCalled();

      await pass(3_000);
      await next;
      expect(task).toHaveBeenCalledOnce();
    },
  );
});

describe('availability', () => {
  it('reports each mechanism', async () => {
    await expect(
      createSessionLock({ webLocks: createFakeWebLocks() }).isAvailable(),
    ).resolves.toBe(true);
    await expect(leaseLock().isAvailable()).resolves.toBe(true);
  });

  it.each([
    ['there is no IndexedDB', null],
    [
      'IndexedDB is blocked',
      {
        open: () => {
          throw new DOMException('no', 'SecurityError');
        },
      } as unknown as IDBFactory,
    ],
  ])('runs nothing when %s', async (_case, indexedDb) => {
    const lock = createSessionLock({ webLocks: null, indexedDb });
    const task = vi.fn(async () => undefined);

    await expect(lock.isAvailable()).resolves.toBe(false);
    await expect(lock.run(task)).rejects.toMatchObject({ code: 'LOCK_UNAVAILABLE' });
    expect(task).not.toHaveBeenCalled();
  });
});

describe('refused Web Locks request', () => {
  const refusing = {
    request: () => Promise.reject(new DOMException('no', 'SecurityError')),
  } as unknown as LockManager;

  it('falls back to the IndexedDB lease', async () => {
    const lock = createSessionLock({ webLocks: refusing, indexedDb: factory });

    await expect(lock.isAvailable()).resolves.toBe(true);
    await expect(
      lock.run(async () => (await storedLease())?.owner),
    ).resolves.toBeDefined();
  });

  it('does not fall back when the refusal may concern only this tab', async () => {
    const failing = {
      request: () => Promise.reject(new DOMException('no', 'InvalidStateError')),
    } as unknown as LockManager;
    const task = vi.fn(async () => undefined);

    await expect(
      createSessionLock({ webLocks: failing, indexedDb: factory }).run(task),
    ).rejects.toMatchObject({ name: 'InvalidStateError' });
    expect(task).not.toHaveBeenCalled();
  });

  it('runs nothing without a fallback', async () => {
    const lock = createSessionLock({ webLocks: refusing, indexedDb: null });
    const task = vi.fn(async () => undefined);

    await expect(lock.isAvailable()).resolves.toBe(false);
    await expect(lock.run(task)).rejects.toMatchObject({ code: 'LOCK_UNAVAILABLE' });
    expect(task).not.toHaveBeenCalled();
  });
});
