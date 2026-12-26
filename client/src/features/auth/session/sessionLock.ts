import { ApiError } from '../../../lib/api/apiError';

// The cross-tab lock of architecture.md 5.5: Web Locks, or a lease in IndexedDB.

export const LOCK_NAME = 'ims-auth-session';
export const DB_NAME = 'ims-auth';
export const STORE_NAME = 'locks';
export const LOCK_KEY = 'session';

export const LEASE_LIFETIME_MS = 30_000;
export const LEASE_RENEWAL_MS = 5_000;
export const RETRY_MIN_MS = 200;
export const RETRY_MAX_MS = 400;
export const MAX_LOCK_WAIT_MS = 45_000;

export interface Lease {
  owner: string;
  expiresAt: number;
}

export interface LockHold {
  /** Must be awaited right before every request. Rejects if the lock was lost. */
  beforeSend(): Promise<void>;
}

export interface SessionLock {
  /** Whether either mechanism works here. */
  isAvailable(): Promise<boolean>;
  /**
   * Runs `task` while holding the lock. Rejects with `LOCK_UNAVAILABLE` or
   * `LOCK_TIMEOUT` without running it.
   */
  run<T>(task: (hold: LockHold) => Promise<T>): Promise<T>;
}

export interface SessionLockOptions {
  /** `null` forces the IndexedDB fallback. */
  webLocks?: LockManager | null;
  /** `null` disables the fallback. */
  indexedDb?: IDBFactory | null;
}

const unavailable = (): ApiError =>
  new ApiError(0, 'LOCK_UNAVAILABLE', 'No cross-tab lock is available.');
const waitTimeout = (): ApiError =>
  new ApiError(0, 'LOCK_TIMEOUT', 'Another tab kept the session lock.');
const lockLost = (): ApiError =>
  new ApiError(0, 'LOCK_LOST', 'The session lock was taken over.');

/** The server may still be processing a request that got no response. */
export function gotNoResponse(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    (error.code === 'NETWORK_ERROR' || error.code === 'TIMEOUT')
  );
}

function openDatabase(factory: IDBFactory): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    // Some browsers can leave an open request pending for ever.
    let gaveUp = false;
    const timer = setTimeout(() => {
      gaveUp = true;
      reject(unavailable());
    }, MAX_LOCK_WAIT_MS);
    const fail = (): void => {
      clearTimeout(timer);
      reject(unavailable());
    };

    try {
      const request = factory.open(DB_NAME, 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore(STORE_NAME);
      };
      request.onsuccess = () => {
        clearTimeout(timer);
        if (gaveUp) {
          request.result.close();
        } else {
          resolve(request.result);
        }
      };
      request.onerror = fail;
    } catch {
      fail();
    }
  });
}

function isLive(value: unknown, now: number): boolean {
  const expiresAt = (value as Partial<Lease> | undefined)?.expiresAt;
  // An expiry further ahead than one lifetime means the clock was changed.
  return (
    typeof expiresAt === 'number' &&
    expiresAt > now &&
    expiresAt <= now + LEASE_LIFETIME_MS
  );
}

/**
 * One atomic read-then-write of the lease record. `change` must be synchronous, and the
 * result counts only once the transaction has completed.
 */
function updateLease(
  db: IDBDatabase,
  change: (current: unknown, store: IDBObjectStore) => boolean,
): Promise<boolean> {
  return new Promise((resolve, reject) => {
    try {
      const transaction = db.transaction(STORE_NAME, 'readwrite');
      const store = transaction.objectStore(STORE_NAME);
      let result = false;
      const read = store.get(LOCK_KEY);
      read.onsuccess = () => {
        result = change(read.result, store);
      };
      transaction.oncomplete = () => resolve(result);
      transaction.onabort = () => reject(unavailable());
    } catch {
      reject(unavailable());
    }
  });
}

const newLease = (owner: string): Lease => ({
  owner,
  expiresAt: Date.now() + LEASE_LIFETIME_MS,
});

const isOwnedBy = (value: unknown, owner: string): boolean =>
  (value as Partial<Lease> | undefined)?.owner === owner;

export function tryAcquireLease(db: IDBDatabase, owner: string): Promise<boolean> {
  return updateLease(db, (current, store) => {
    if (isLive(current, Date.now())) {
      return false;
    }
    store.put(newLease(owner), LOCK_KEY);
    return true;
  });
}

export function renewLease(db: IDBDatabase, owner: string): Promise<boolean> {
  return updateLease(db, (current, store) => {
    if (!isOwnedBy(current, owner)) {
      return false;
    }
    store.put(newLease(owner), LOCK_KEY);
    return true;
  });
}

export function releaseLease(db: IDBDatabase, owner: string): Promise<boolean> {
  return updateLease(db, (current, store) => {
    if (!isOwnedBy(current, owner)) {
      return false;
    }
    store.delete(LOCK_KEY);
    return true;
  });
}

function randomId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

const delay = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

async function runWithLease<T>(
  factory: IDBFactory,
  task: (hold: LockHold) => Promise<T>,
): Promise<T> {
  const deadline = Date.now() + MAX_LOCK_WAIT_MS;
  const db = await openDatabase(factory);

  try {
    const owner = randomId();
    while (!(await tryAcquireLease(db, owner))) {
      if (Date.now() >= deadline) {
        throw waitTimeout();
      }
      await delay(RETRY_MIN_MS + Math.random() * (RETRY_MAX_MS - RETRY_MIN_MS));
    }

    const renewal = setInterval(() => {
      // A failure shows at the next `beforeSend`.
      void renewLease(db, owner).catch(() => undefined);
    }, LEASE_RENEWAL_MS);

    const hold: LockHold = {
      async beforeSend() {
        if (!(await renewLease(db, owner).catch(() => false))) {
          throw lockLost();
        }
      },
    };

    let keep = false;
    try {
      return await task(hold);
    } catch (error) {
      keep = gotNoResponse(error);
      throw error;
    } finally {
      clearInterval(renewal);
      // A kept lease is no longer renewed, so it expires on its own.
      if (!keep) {
        // If this fails, the lease expires too.
        await releaseLease(db, owner).catch(() => false);
      }
    }
  } finally {
    db.close();
  }
}

/** Storage is blocked for this origin, so Web Locks fail the same way in every tab. */
const isRefusal = (error: unknown): boolean =>
  (error as Partial<DOMException> | null)?.name === 'SecurityError';

/**
 * Resolves or rejects with the task, which keeps the lock until it has settled. If the
 * browser refuses Web Locks, `fallback` is used instead. Any other failure may affect
 * only this tab, and a lease would not exclude tabs that still use Web Locks.
 */
async function runWithWebLock<T>(
  webLocks: LockManager,
  task: (hold: LockHold) => Promise<T>,
  fallback: () => Promise<T>,
): Promise<T> {
  const waiting = new AbortController();
  // Aborting only ends the wait; it has no effect once the lock is granted.
  const timer = setTimeout(() => waiting.abort(), MAX_LOCK_WAIT_MS);
  let granted = false;

  try {
    return await webLocks.request(LOCK_NAME, { signal: waiting.signal }, () => {
      granted = true;
      clearTimeout(timer);
      return task({ beforeSend: () => Promise.resolve() });
    });
  } catch (error) {
    if (granted) {
      throw error;
    }
    if (waiting.signal.aborted) {
      throw waitTimeout();
    }
    if (!isRefusal(error)) {
      throw error;
    }
    return await fallback();
  } finally {
    clearTimeout(timer);
  }
}

export function createSessionLock({
  webLocks = globalThis.navigator?.locks ?? null,
  indexedDb = globalThis.indexedDB ?? null,
}: SessionLockOptions = {}): SessionLock {
  const runFallback = <T>(task: (hold: LockHold) => Promise<T>): Promise<T> =>
    indexedDb ? runWithLease(indexedDb, task) : Promise.reject(unavailable());

  const run = <T>(task: (hold: LockHold) => Promise<T>): Promise<T> =>
    webLocks
      ? runWithWebLock(webLocks, task, () => runFallback(task))
      : runFallback(task);

  return {
    async isAvailable() {
      // Taking the lock is the only reliable check.
      if (webLocks) {
        try {
          await webLocks.request(`${LOCK_NAME}-probe`, {}, () => undefined);
          return true;
        } catch {
          // Try the fallback.
        }
      }
      if (!indexedDb) {
        return false;
      }
      try {
        (await openDatabase(indexedDb)).close();
        return true;
      } catch {
        return false;
      }
    },

    run,
  };
}
