import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  createFakeServer,
  makeUser,
  type FakeServer,
} from '../../../test/fakeAuthServer';
import { createFakeChannels, createFakeWebLocks } from '../../../test/fakeTabs';
import { AUTH_REQUEST_TIMEOUT_MS } from '../../../lib/api/apiClient';
import {
  createSessionLock,
  DB_NAME,
  tryAcquireLease,
  type SessionLock,
} from './sessionLock';
import {
  createSessionManager,
  type SessionManager,
  type SessionSnapshot,
} from './sessionManager';

const anna = makeUser('anna');
const ben = makeUser('ben', { role: 'ADMIN' });
const password = 'secret';

let server: FakeServer;
let channels: ReturnType<typeof createFakeChannels>;
let makeLock: () => SessionLock;
let stops: (() => void)[];

function useWebLocks(): void {
  const webLocks = createFakeWebLocks();
  makeLock = () => createSessionLock({ webLocks, indexedDb: null });
}

function useLease(): void {
  const indexedDb = new IDBFactory();
  makeLock = () => createSessionLock({ webLocks: null, indexedDb });
}

const useNoLock = (): void => {
  makeLock = () => createSessionLock({ webLocks: null, indexedDb: null });
};

/** A tab: its own manager, sharing the cookie, the lock and the channel. */
function openTab(): SessionManager {
  const tab = createSessionManager({ lock: makeLock(), createChannel: channels });
  stops.push(tab.start());
  return tab;
}

async function until(
  tab: SessionManager,
  status: SessionSnapshot['status'],
): Promise<void> {
  await vi.waitFor(() => expect(tab.getSnapshot().status).toBe(status), {
    timeout: 3_000,
  });
}

async function signedInTab(userId = 'anna'): Promise<SessionManager> {
  server.signIn(userId);
  const tab = openTab();
  await until(tab, 'authenticated');
  return tab;
}

const userOf = (tab: SessionManager): string | undefined => {
  const snapshot = tab.getSnapshot();
  return snapshot.status === 'authenticated' ? snapshot.user.id : undefined;
};

const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 30));

beforeEach(() => {
  server = createFakeServer([anna, ben]);
  channels = createFakeChannels();
  stops = [];
  useWebLocks();
  vi.stubGlobal('fetch', server.fetch);
});

afterEach(() => {
  stops.forEach((stop) => stop());
  vi.unstubAllGlobals();
  vi.useRealTimers();
  // Holds for every scenario.
  expect(server.maxRefreshesInFlight).toBeLessThanOrEqual(1);
});

describe('session restoration', () => {
  it('refreshes, then asks who the user is', async () => {
    const tab = await signedInTab();

    expect(userOf(tab)).toBe('anna');
    expect(server.calls.map((call) => call.path)).toEqual(['/auth/refresh', '/auth/me']);
    expect(server.calls[1]?.token).toMatch(/^access-anna/);
  });

  it('keeps the token out of web storage', async () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem');

    await signedInTab();

    expect(setItem).not.toHaveBeenCalled();
  });

  it('is anonymous without a session', async () => {
    const tab = openTab();

    await until(tab, 'anonymous');
    expect(tab.getSnapshot()).toMatchObject({ reason: 'none', canRefresh: true });
  });

  it('restores only once when started again', async () => {
    server.signIn('anna');
    const tab = createSessionManager({ lock: makeLock(), createChannel: channels });
    tab.start()();
    stops.push(tab.start());

    await until(tab, 'authenticated');
    expect(server.count('/auth/refresh')).toBe(1);
  });

  it('says so when the account is inactive', async () => {
    server.signIn('anna');
    server.update('anna', { status: 'INACTIVE' });
    const tab = openTab();

    await until(tab, 'anonymous');
    expect(tab.getSnapshot()).toMatchObject({ reason: 'accountInactive' });
  });

  it.each([
    ['a rate limit', [429, 'TOO_MANY_REQUESTS'] as const, 'TOO_MANY_REQUESTS'],
    ['a server error', [500, 'INTERNAL_SERVER_ERROR'] as const, 'INTERNAL_SERVER_ERROR'],
    ['an origin rejection', [403, 'FORBIDDEN'] as const, 'FORBIDDEN'],
    ['a network error', 'network' as const, 'NETWORK_ERROR'],
  ])('keeps the session retryable after %s', async (_case, failure, errorCode) => {
    server.signIn('anna');
    server.failNext('/auth/refresh', failure === 'network' ? failure : [...failure]);
    const tab = openTab();

    await until(tab, 'restoreFailed');
    expect(tab.getSnapshot()).toMatchObject({ errorCode });

    await tab.restore();
    expect(userOf(tab)).toBe('anna');
  });

  it('can be retried when the user could not be loaded', async () => {
    server.signIn('anna');
    server.failNext('/auth/me', [500, 'INTERNAL_SERVER_ERROR']);
    const tab = openTab();
    await until(tab, 'restoreFailed');

    await tab.restore();

    expect(userOf(tab)).toBe('anna');
    expect(server.reuses).toBe(0);
  });

  it('gives up on a refresh that never answers', async () => {
    vi.useFakeTimers();
    server.signIn('anna');
    server.failNext('/auth/refresh', 'hang');
    const tab = openTab();

    await vi.advanceTimersByTimeAsync(AUTH_REQUEST_TIMEOUT_MS);

    expect(tab.getSnapshot()).toMatchObject({
      status: 'restoreFailed',
      errorCode: 'TIMEOUT',
    });
  });
});

describe('401 handling', () => {
  it('refreshes once for several simultaneous requests and replays them', async () => {
    const tab = await signedInTab();
    server.expireAccessTokens();

    const results = await Promise.all(
      ['/a', '/b', '/c'].map((path) => tab.api.get(path as `/${string}`)),
    );

    expect(results).toEqual([{ by: 'anna' }, { by: 'anna' }, { by: 'anna' }]);
    expect(server.count('/auth/refresh')).toBe(2);
    expect(server.reuses).toBe(0);
  });

  it('only replays when another request has already refreshed', async () => {
    const tab = await signedInTab();
    server.expireAccessTokens();
    const release = server.holdNext('/slow');
    const slow = tab.api.get('/slow');

    await tab.api.get('/fast');
    release();

    await expect(slow).resolves.toEqual({ by: 'anna' });
    expect(server.count('/auth/refresh')).toBe(2);
  });

  it.each([
    ['401', [401, 'UNAUTHORIZED'] as const, 'expired'],
    ['ACCOUNT_INACTIVE', [403, 'ACCOUNT_INACTIVE'] as const, 'accountInactive'],
  ])('ends the session when the refresh answers %s', async (_case, failure, reason) => {
    const tab = await signedInTab();
    server.expireAccessTokens();
    server.failNext('/auth/refresh', [...failure]);

    await expect(tab.api.get('/a')).rejects.toMatchObject({ status: 401 });

    expect(tab.getSnapshot()).toMatchObject({ status: 'anonymous', reason });
    expect(server.count('/a')).toBe(1);
  });

  it.each([
    ['429', [429, 'TOO_MANY_REQUESTS'] as const, 429],
    ['500', [500, 'INTERNAL_SERVER_ERROR'] as const, 500],
  ])('stays signed in when the refresh answers %s', async (_case, failure, status) => {
    const tab = await signedInTab();
    server.expireAccessTokens();
    server.failNext('/auth/refresh', [...failure]);

    await expect(tab.api.get('/a')).rejects.toMatchObject({ status });
    expect(userOf(tab)).toBe('anna');

    await expect(tab.api.get('/a')).resolves.toEqual({ by: 'anna' });
  });

  it('ends the session on ACCOUNT_INACTIVE from any request', async () => {
    const tab = await signedInTab();
    const cleared = vi.fn();
    tab.onUserChange(cleared);
    server.update('anna', { status: 'INACTIVE' });

    await expect(tab.api.get('/a')).rejects.toMatchObject({ code: 'ACCOUNT_INACTIVE' });

    expect(tab.getSnapshot()).toMatchObject({ reason: 'accountInactive' });
    expect(cleared).toHaveBeenCalled();
  });

  it('fetches the user again after FORBIDDEN', async () => {
    const tab = await signedInTab();
    const roleChanged = vi.fn();
    tab.onRoleChange(roleChanged);
    server.update('anna', { role: 'MANAGER' });
    server.failNext('/users', [403, 'FORBIDDEN']);

    await expect(tab.api.get('/users')).rejects.toMatchObject({ code: 'FORBIDDEN' });

    await vi.waitFor(() =>
      expect(tab.getSnapshot()).toMatchObject({ user: { role: 'MANAGER' } }),
    );
    expect(roleChanged).toHaveBeenCalledOnce();
    expect(server.count('/users')).toBe(1);
  });

  it('asks anew after a change, although a reload is already on its way', async () => {
    const tab = await signedInTab();
    const release = server.holdNext('/auth/me');
    window.dispatchEvent(new Event('focus'));
    await vi.waitFor(() => expect(server.count('/auth/me')).toBe(2));
    // Changed after the server answered that request.
    server.update('anna', { firstName: 'Anahit' });

    const reloaded = tab.reloadUser();
    release();
    await reloaded;

    expect(tab.getSnapshot()).toMatchObject({ user: { firstName: 'Anahit' } });
    expect(server.count('/auth/me')).toBe(3);
  });

  it('fetches the user again on return to the window', async () => {
    const tab = await signedInTab();
    server.update('anna', { role: 'ADMIN' });

    window.dispatchEvent(new Event('focus'));
    window.dispatchEvent(new Event('focus'));

    await vi.waitFor(() =>
      expect(tab.getSnapshot()).toMatchObject({ user: { role: 'ADMIN' } }),
    );
    expect(server.count('/auth/me')).toBe(2);
  });
});

describe('login', () => {
  it('signs in and tells the other tabs', async () => {
    const [first, second] = [openTab(), openTab()];
    await Promise.all([until(first, 'anonymous'), until(second, 'anonymous')]);

    await first.login({ email: anna.email, password });

    expect(userOf(first)).toBe('anna');
    await until(second, 'authenticated');
    expect(userOf(second)).toBe('anna');
    expect(server.reuses).toBe(0);
  });

  it('stays signed out after a wrong password, without refreshing', async () => {
    const tab = openTab();
    await until(tab, 'anonymous');

    await expect(tab.login({ email: 'no@example.com', password })).rejects.toMatchObject({
      status: 401,
    });

    expect(tab.getSnapshot().status).toBe('anonymous');
    expect(server.count('/auth/refresh')).toBe(1);
  });

  it('waits for a refresh of another tab', async () => {
    const first = await signedInTab();
    const second = openTab();
    await until(second, 'authenticated');
    server.expireAccessTokens();
    const release = server.holdNext('/auth/refresh');
    const request = first.api.get('/a');
    await settle();

    const login = second.login({ email: ben.email, password });
    await settle();
    expect(server.count('/auth/login')).toBe(0);
    release();

    await login;
    await request.catch(() => undefined);
    await until(first, 'authenticated');
    await vi.waitFor(() => expect(userOf(first)).toBe('ben'));
    expect(server.reuses).toBe(0);
  });
});

describe('logout', () => {
  it('signs out every tab and clears their data', async () => {
    const first = await signedInTab();
    const second = openTab();
    await until(second, 'authenticated');
    const cleared = vi.fn();
    second.onUserChange(cleared);

    await first.logout();

    expect(first.getSnapshot()).toMatchObject({ status: 'anonymous', reason: 'logout' });
    await until(second, 'anonymous');
    expect(cleared).toHaveBeenCalled();
    expect(server.cookie).toBeNull();
  });

  it.each([
    ['Web Locks', useWebLocks],
    ['the IndexedDB lease', useLease],
  ])('refreshes inside its own lock with %s', async (_name, use) => {
    use();
    const tab = await signedInTab();
    server.expireAccessTokens();

    await tab.logout();

    expect(tab.getSnapshot().status).toBe('anonymous');
    expect(server.calls.slice(2).map((call) => call.path)).toEqual([
      '/auth/logout',
      '/auth/refresh',
      '/auth/me',
      '/auth/logout',
    ]);
    expect(server.cookie).toBeNull();
    expect(server.reuses).toBe(0);
  });

  it('sends one logout for a double click', async () => {
    const tab = await signedInTab();

    await Promise.all([tab.logout(), tab.logout()]);

    expect(server.count('/auth/logout')).toBe(1);
  });

  it('does nothing when nobody is signed in', async () => {
    const tab = openTab();
    await until(tab, 'anonymous');

    await tab.logout();

    expect(server.count('/auth/logout')).toBe(0);
    expect(server.count('/auth/refresh')).toBe(1);
  });

  it.each([
    ['logout fails', '/auth/logout', false],
    ['its refresh fails', '/auth/refresh', true],
  ])('stays signed in when %s', async (_case, path, expired) => {
    const tab = await signedInTab();
    if (expired) {
      server.expireAccessTokens();
    }
    server.failNext(path, [500, 'INTERNAL_SERVER_ERROR']);

    await expect(tab.logout()).rejects.toMatchObject({ status: 500 });

    expect(userOf(tab)).toBe('anna');
    await tab.logout();
    expect(tab.getSnapshot().status).toBe('anonymous');
  });

  it('signs out when its refresh shows that the session is over', async () => {
    const tab = await signedInTab();
    server.expireAccessTokens();
    server.failNext('/auth/refresh', [401, 'UNAUTHORIZED']);

    await tab.logout();

    expect(tab.getSnapshot()).toMatchObject({ status: 'anonymous', reason: 'expired' });
    expect(server.count('/auth/logout')).toBe(1);
  });

  it('does not log out another user whose cookie replaced this one', async () => {
    const tab = await signedInTab();
    server.expireAccessTokens();
    server.signIn('ben');
    const benCookie = server.cookie;

    await tab.logout();

    expect(userOf(tab)).toBe('ben');
    expect(server.count('/auth/logout')).toBe(1);
    expect(server.cookie).not.toBeNull();
    expect(server.cookie).not.toBe(benCookie);
  });

  it('runs after a refresh in flight, which keeps its lock', async () => {
    const tab = await signedInTab();
    server.expireAccessTokens();
    const release = server.holdNext('/auth/refresh');
    const request = tab.api.get('/a').catch(() => undefined);
    await settle();

    const logout = tab.logout();
    await settle();
    expect(server.count('/auth/refresh')).toBe(2);
    expect(server.calls[server.calls.length - 1]?.path).toBe('/auth/refresh');
    release();

    await Promise.all([request, logout]);
    expect(tab.getSnapshot().status).toBe('anonymous');
    expect(server.cookie).toBeNull();
    expect(server.reuses).toBe(0);
  });
});

// A tab can act before it hears that another one switched accounts.
describe.each([
  ['Web Locks', useWebLocks],
  ['the IndexedDB lease', useLease],
  ['no lock mechanism', useNoLock],
])("logout never ends another user's session with %s", (name, use) => {
  beforeEach(() => use());

  /** A tab signed in as anna that hears nothing from other tabs. */
  async function deafTab(): Promise<SessionManager> {
    const tab = createSessionManager({ lock: makeLock(), createChannel: () => null });
    stops.push(tab.start());
    await until(tab, 'anonymous');
    await tab.login({ email: anna.email, password });
    return tab;
  }

  it('keeps the cookie of a user who signed in before the logout', async () => {
    const tab = await deafTab();
    server.signIn('ben');
    const benCookie = server.cookie;

    await tab.logout();

    expect(tab.getSnapshot().status).toBe('anonymous');
    expect(server.cookie).toBe(benCookie);
    expect(server.reuses).toBe(0);
    // Without a lock no tab can restore, so only the cookie can be checked.
    if (name !== 'no lock mechanism') {
      const ben = openTab();
      await until(ben, 'authenticated');
      expect(userOf(ben)).toBe('ben');
    }
  });
});

it('lets another user sign in while a logout is unanswered, without losing them', async () => {
  const first = await signedInTab();
  const second = createSessionManager({ lock: makeLock(), createChannel: () => null });
  stops.push(second.start());
  await until(second, 'authenticated');
  const release = server.holdNext('/auth/logout');
  const logout = first.logout();
  await settle();

  const login = second.login({ email: ben.email, password });
  await settle();
  expect(server.count('/auth/login')).toBe(0);
  release();
  await Promise.all([logout, login]);

  expect(first.getSnapshot().status).toBe('anonymous');
  expect(userOf(second)).toBe('ben');
  const third = openTab();
  await until(third, 'authenticated');
  expect(userOf(third)).toBe('ben');
});

it('keeps the lease of an unanswered logout even after a logout message', async () => {
  const indexedDb = new IDBFactory();
  makeLock = () => createSessionLock({ webLocks: null, indexedDb });
  const tab = await signedInTab();
  const release = server.holdNext('/auth/logout');
  server.failNext('/auth/logout', 'network');
  const assertion = expect(tab.logout()).rejects.toMatchObject({ code: 'NETWORK_ERROR' });
  await settle();

  channels().postMessage({ type: 'logout', userId: 'anna' });
  await until(tab, 'anonymous');
  release();
  await assertion;

  const db = await new Promise<IDBDatabase>((resolve) => {
    const request = indexedDb.open(DB_NAME, 1);
    request.onsuccess = () => resolve(request.result);
  });
  await expect(tryAcquireLease(db, 'other')).resolves.toBe(false);
  db.close();
});

describe('different users', () => {
  it('does not replay a request after the cookie changed to another user', async () => {
    const tab = await signedInTab();
    const cleared = vi.fn();
    tab.onUserChange(cleared);
    server.expireAccessTokens();
    server.signIn('ben');

    await expect(tab.api.post('/stock/in', {})).rejects.toMatchObject({ status: 401 });

    expect(server.count('/stock/in')).toBe(1);
    expect(userOf(tab)).toBe('ben');
    expect(cleared).toHaveBeenCalled();
  });

  it('does not replay a late 401 after another user signed in here', async () => {
    const tab = await signedInTab();
    server.expireAccessTokens();
    const release = server.holdNext('/stock/in');
    const late = tab.api.post('/stock/in', {});
    await settle();

    await tab.logout();
    await tab.login({ email: ben.email, password });
    release();

    await expect(late).rejects.toMatchObject({ status: 401 });
    expect(server.count('/stock/in')).toBe(1);
    expect(userOf(tab)).toBe('ben');
  });

  it('discards a refresh that answers after a logout message', async () => {
    const tab = await signedInTab();
    const other = channels();
    server.expireAccessTokens();
    const release = server.holdNext('/auth/me');
    const request = tab.api.get('/a');
    const assertion = expect(request).rejects.toMatchObject({ status: 401 });
    await settle();

    other.postMessage({ type: 'logout', userId: 'anna' });
    await until(tab, 'anonymous');
    release();

    await assertion;
    expect(tab.getSnapshot().status).toBe('anonymous');
    expect(server.count('/a')).toBe(1);
  });

  it('ignores a logout message about a previous user and unknown messages', async () => {
    const tab = await signedInTab();
    const other = channels();

    other.postMessage({ type: 'logout', userId: 'ben' });
    other.postMessage('logout');
    other.postMessage(null);
    await settle();

    expect(userOf(tab)).toBe('anna');
  });
});

describe.each([
  ['Web Locks', useWebLocks],
  ['the IndexedDB lease', useLease],
])('two tabs with %s', (_name, use) => {
  beforeEach(() => use());

  it('never presents a cookie twice when both restore and refresh at once', async () => {
    server.signIn('anna');
    const [first, second] = [openTab(), openTab()];
    await Promise.all([until(first, 'authenticated'), until(second, 'authenticated')]);
    server.expireAccessTokens();

    await Promise.all([first.api.get('/a'), second.api.get('/b')]);

    expect(server.count('/auth/refresh')).toBe(4);
    expect(server.reuses).toBe(0);
    expect(server.maxRefreshesInFlight).toBe(1);
  });
});

describe('without a lock mechanism', () => {
  beforeEach(() => useNoLock());

  async function loggedIn(): Promise<SessionManager> {
    const tab = openTab();
    await until(tab, 'anonymous');
    await tab.login({ email: anna.email, password });
    return tab;
  }

  it('never calls refresh, but still logs in and out', async () => {
    const tab = await loggedIn();

    expect(tab.getSnapshot()).toMatchObject({
      status: 'authenticated',
      canRefresh: false,
    });
    await tab.logout();

    expect(tab.getSnapshot()).toMatchObject({ reason: 'logout' });
    expect(server.cookie).toBeNull();
    expect(server.count('/auth/refresh')).toBe(0);
  });

  it('ends the session when the access token expires', async () => {
    const tab = await loggedIn();
    server.expireAccessTokens();

    await expect(tab.api.get('/a')).rejects.toMatchObject({ status: 401 });

    expect(tab.getSnapshot()).toMatchObject({ reason: 'expired' });
    expect(server.count('/auth/refresh')).toBe(0);
  });

  it('says that an expired logout did not revoke the server session', async () => {
    const tab = await loggedIn();
    server.expireAccessTokens();

    await tab.logout();

    expect(tab.getSnapshot()).toMatchObject({ reason: 'notRevoked' });
    expect(server.cookie).not.toBeNull();
    expect(server.count('/auth/refresh')).toBe(0);
  });
});
