import {
  createApiClient,
  type ApiClient,
  type ApiClientOptions,
  type ApiErrorContext,
  type UnauthorizedContext,
} from '../../../lib/api/apiClient';
import { ApiError } from '../../../lib/api/apiError';
import type { SessionUser } from '../types';
import {
  createSessionLock,
  gotNoResponse,
  type LockHold,
  type SessionLock,
} from './sessionLock';

// The session rules of architecture.md 5.5.

export const CHANNEL_NAME = 'ims-auth';

/** Why the user is signed out. */
export type SignOutReason =
  'none' | 'logout' | 'expired' | 'accountInactive' | 'notRevoked' | 'passwordChanged';

export type SessionState =
  | { status: 'restoring' }
  | { status: 'restoreFailed'; errorCode: string }
  | { status: 'anonymous'; reason: SignOutReason }
  | { status: 'authenticated'; user: SessionUser };

export type SessionSnapshot = SessionState & {
  /** False if no lock works, so the session cannot be refreshed. */
  canRefresh: boolean;
};

export interface Credentials {
  email: string;
  password: string;
}

export interface SessionChannel {
  postMessage(message: unknown): void;
  onmessage: ((event: MessageEvent) => void) | null;
  close(): void;
}

export interface SessionManagerOptions {
  baseUrl?: string;
  lock?: SessionLock;
  createChannel?: () => SessionChannel | null;
}

export interface SessionManager {
  /** The client for all requests of the application. */
  readonly api: ApiClient;
  getSnapshot(): SessionSnapshot;
  subscribe(listener: () => void): () => void;
  /** Called when cached server data no longer belongs to the signed-in user. */
  onUserChange(listener: () => void): () => void;
  /** Called when the signed-in user has a different role. */
  onRoleChange(listener: () => void): () => void;
  /** Restores the session once and listens to the tab and window. Returns a cleanup. */
  start(): () => void;
  /** Retries after `restoreFailed`. */
  restore(): Promise<void>;
  login(credentials: Credentials): Promise<void>;
  /** Rejects if the logout failed and the user is still signed in. */
  logout(reason?: LogoutReason): Promise<void>;
  /** Fetches the signed-in user again, after their details were changed. */
  reloadUser(): Promise<void>;
}

/** `passwordChanged` for a user who has just set their own password. */
export type LogoutReason = Extract<SignOutReason, 'logout' | 'passwordChanged'>;

type TabMessage = { type: 'login' | 'logout'; userId: string };

type RefreshResult = 'refreshed' | 'superseded' | 'ended';

function isTabMessage(value: unknown): value is TabMessage {
  const message = value as Partial<TabMessage> | null;
  return (
    (message?.type === 'login' || message?.type === 'logout') &&
    typeof message.userId === 'string'
  );
}

const isInactive = (error: unknown): boolean =>
  error instanceof ApiError && error.status === 403 && error.code === 'ACCOUNT_INACTIVE';

/** The only answers to a refresh that end the session. */
const endsSession = (error: unknown): boolean =>
  isInactive(error) ||
  (error instanceof ApiError && error.status === 401 && error.code === 'UNAUTHORIZED');

const unlockedHold: LockHold = { beforeSend: () => Promise.resolve() };

export function createSessionManager({
  baseUrl,
  lock = createSessionLock(),
  createChannel = () =>
    typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(CHANNEL_NAME),
}: SessionManagerOptions = {}): SessionManager {
  let snapshot: SessionSnapshot = { status: 'restoring', canRefresh: true };

  // Held in memory only.
  let accessToken: string | null = null;
  // Every token of the current user. A request sent with another one is never replayed.
  const ownTokens = new Set<string>();
  // Changes whenever the user changes, so that late responses can be discarded.
  let epoch = 0;

  let refreshing: { epoch: number; result: Promise<RefreshResult> } | null = null;
  let loggingOut: Promise<void> | null = null;
  let reloading: Promise<void> | null = null;
  let channel: SessionChannel | null = null;
  let restoreStarted = false;

  const listeners = new Set<() => void>();
  const userListeners = new Set<() => void>();
  const roleListeners = new Set<() => void>();

  function subscribeTo(set: Set<() => void>, listener: () => void): () => void {
    set.add(listener);
    return () => set.delete(listener);
  }

  const notify = (set: Set<() => void>): void => set.forEach((listener) => listener());

  function setState(state: SessionState): void {
    snapshot = { ...state, canRefresh: snapshot.canRefresh };
    notify(listeners);
  }

  function setCanRefresh(canRefresh: boolean): void {
    if (snapshot.canRefresh !== canRefresh) {
      snapshot = { ...snapshot, canRefresh };
      notify(listeners);
    }
  }

  const currentUser = (): SessionUser | null =>
    snapshot.status === 'authenticated' ? snapshot.user : null;

  /** Forgets the token and the cached data of the current user. */
  function dropUser(): void {
    epoch += 1;
    accessToken = null;
    ownTokens.clear();
    notify(userListeners);
  }

  function signIn(token: string, user: SessionUser): void {
    const previous = currentUser();
    if (previous?.id !== user.id) {
      dropUser();
    }
    accessToken = token;
    ownTokens.add(token);
    setState({ status: 'authenticated', user });
    if (previous?.id === user.id && previous.role !== user.role) {
      notify(roleListeners);
    }
  }

  function signOut(reason: SignOutReason, announce: boolean): void {
    const user = currentUser();
    dropUser();
    setState({ status: 'anonymous', reason });
    if (user && announce) {
      channel?.postMessage({ type: 'logout', userId: user.id } satisfies TabMessage);
    }
  }

  /** Signs out after the server rejected the session. */
  function endRejectedSession(error: unknown): void {
    if (isInactive(error)) {
      signOut('accountInactive', true);
    } else {
      signOut(currentUser() ? 'expired' : 'none', true);
    }
  }

  const client = (options: ApiClientOptions): ApiClient =>
    createApiClient({ ...options, ...(baseUrl === undefined ? {} : { baseUrl }) });

  const api = client({
    getAccessToken: () => accessToken,
    onUnauthorized: handleUnauthorized,
    onError: handleError,
  });

  /** Sends the refresh request. The caller holds the lock. */
  async function requestRefresh(hold: LockHold): Promise<string> {
    await hold.beforeSend();
    const data = await api.post<{ accessToken: string }>('/auth/refresh');
    return data.accessToken;
  }

  /** Asks whose token this is, before it is used for anything else. */
  function fetchOwner(token: string): Promise<SessionUser> {
    return client({ getAccessToken: () => token }).get<SessionUser>('/auth/me');
  }

  async function performRefresh(startEpoch: number): Promise<RefreshResult> {
    let token: string | null;
    try {
      token = await lock.run(async (hold) =>
        // The user may have changed while this waited for the lock.
        startEpoch === epoch ? requestRefresh(hold) : null,
      );
    } catch (error) {
      if (startEpoch !== epoch) {
        return 'superseded';
      }
      if (error instanceof ApiError && error.code === 'LOCK_UNAVAILABLE') {
        setCanRefresh(false);
        // Only this tab gives up: the server session is untouched.
        signOut(currentUser() ? 'expired' : 'none', false);
        return 'ended';
      }
      if (endsSession(error)) {
        endRejectedSession(error);
        return 'ended';
      }
      throw error;
    }

    if (token === null || startEpoch !== epoch) {
      return 'superseded';
    }

    let user: SessionUser;
    try {
      user = await fetchOwner(token);
    } catch (error) {
      if (startEpoch !== epoch) {
        return 'superseded';
      }
      if (isInactive(error)) {
        endRejectedSession(error);
        return 'ended';
      }
      throw error;
    }

    if (startEpoch !== epoch) {
      return 'superseded';
    }
    signIn(token, user);
    return 'refreshed';
  }

  /** At most one refresh per tab and user; concurrent callers share its result. */
  function refresh(): Promise<RefreshResult> {
    if (refreshing?.epoch === epoch) {
      return refreshing.result;
    }
    const entry = { epoch, result: performRefresh(epoch) };
    refreshing = entry;
    const clear = (): void => {
      if (refreshing === entry) {
        refreshing = null;
      }
    };
    entry.result.then(clear, clear);
    return entry.result;
  }

  async function handleUnauthorized(context: UnauthorizedContext): Promise<boolean> {
    const sent = context.accessToken;
    if (sent === null || !ownTokens.has(sent)) {
      return false;
    }
    // Already replaced by another caller's refresh.
    if (sent !== accessToken) {
      return true;
    }
    const startEpoch = epoch;
    await refresh();
    return startEpoch === epoch && currentUser() !== null;
  }

  function handleError(error: ApiError, context: ApiErrorContext): void {
    if (context.accessToken === null || !ownTokens.has(context.accessToken)) {
      return;
    }
    if (isInactive(error)) {
      signOut('accountInactive', true);
    } else if (
      error.status === 403 &&
      error.code === 'FORBIDDEN' &&
      !context.path.startsWith('/auth/')
    ) {
      void reloadUser();
    }
  }

  /** Fetches the user again, because the role may have changed. */
  function reloadUser(): Promise<void> {
    if (!currentUser()) {
      return Promise.resolve();
    }
    reloading ??= (async () => {
      const startEpoch = epoch;
      try {
        const user = await api.get<SessionUser>('/auth/me');
        if (startEpoch === epoch && accessToken !== null) {
          signIn(accessToken, user);
        }
      } catch {
        // The user stays as known. Errors that end the session are handled already.
      } finally {
        reloading = null;
      }
    })();
    return reloading;
  }

  /** A reload already on its way may answer with what was true before the change. */
  async function reloadChangedUser(): Promise<void> {
    await reloading;
    await reloadUser();
  }

  async function restore(): Promise<void> {
    setState({ status: 'restoring' });
    const startEpoch = epoch;
    try {
      await refresh();
    } catch (error) {
      if (startEpoch === epoch) {
        const errorCode = error instanceof ApiError ? error.code : 'UNKNOWN';
        setState({ status: 'restoreFailed', errorCode });
      }
    }
  }

  async function login(credentials: Credentials): Promise<void> {
    const attempt = async (hold: LockHold): Promise<void> => {
      await hold.beforeSend();
      const data = await api.post<{ user: SessionUser; accessToken: string }>(
        '/auth/login',
        credentials,
      );
      signIn(data.accessToken, data.user);
      channel?.postMessage({ type: 'login', userId: data.user.id } satisfies TabMessage);
    };

    try {
      await lock.run(attempt);
    } catch (error) {
      if (!(error instanceof ApiError && error.code === 'LOCK_UNAVAILABLE')) {
        throw error;
      }
      // Login still works without a lock; only refreshing does not.
      setCanRefresh(false);
      await attempt(unlockedHold);
    }
  }

  async function performLogout(reason: LogoutReason): Promise<void> {
    const startEpoch = epoch;

    const attempt = async (hold: LockHold, locked: boolean): Promise<void> => {
      if (startEpoch !== epoch) {
        return;
      }

      // Logout needs a valid token. The refresh runs inside the lock already held;
      // asking for the lock again would deadlock.
      const refreshInsideLock = async (
        context: UnauthorizedContext,
      ): Promise<boolean> => {
        if (startEpoch !== epoch) {
          return false;
        }
        if (context.accessToken === accessToken) {
          if (!locked) {
            signOut('notRevoked', true);
            return false;
          }
          try {
            const token = await requestRefresh(hold);
            await hold.beforeSend();
            const user = await fetchOwner(token);
            if (startEpoch !== epoch) {
              return false;
            }
            // Another user's cookie changes the user, and the logout is not replayed.
            signIn(token, user);
          } catch (error) {
            if (startEpoch === epoch && endsSession(error)) {
              endRejectedSession(error);
              return false;
            }
            throw error;
          }
        }
        if (startEpoch !== epoch) {
          return false;
        }
        await hold.beforeSend();
        return true;
      };

      await hold.beforeSend();
      try {
        await api.post('/auth/logout', undefined, { onUnauthorized: refreshInsideLock });
      } catch (error) {
        // Signed out, or a different user, while logging out: nothing left to do.
        // An unanswered request still fails, so that the lock keeps its lease.
        if (startEpoch !== epoch && !gotNoResponse(error)) {
          return;
        }
        throw error;
      }
      if (startEpoch === epoch) {
        signOut(reason, true);
      }
    };

    try {
      await lock.run((hold) => attempt(hold, true));
    } catch (error) {
      if (!(error instanceof ApiError && error.code === 'LOCK_UNAVAILABLE')) {
        throw error;
      }
      setCanRefresh(false);
      await attempt(unlockedHold, false);
    }
  }

  function logout(reason: LogoutReason = 'logout'): Promise<void> {
    // Without a user there is nothing to end, and a refresh could sign one in.
    if (!currentUser()) {
      return Promise.resolve();
    }
    loggingOut ??= performLogout(reason).finally(() => {
      loggingOut = null;
    });
    return loggingOut;
  }

  function handleMessage(event: MessageEvent): void {
    const message: unknown = event.data;
    if (!isTabMessage(message)) {
      return;
    }
    const user = currentUser();
    if (message.type === 'logout') {
      // A late message about a previous user does not sign out the current one.
      if (snapshot.status !== 'anonymous' && (!user || user.id === message.userId)) {
        signOut('logout', false);
      }
    } else if (user?.id !== message.userId) {
      // Another user signed in: forget this one and take over the new session.
      dropUser();
      void restore();
    }
  }

  function handleReturn(): void {
    if (document.visibilityState === 'visible') {
      void reloadUser();
    }
  }

  function start(): () => void {
    channel = createChannel();
    if (channel) {
      channel.onmessage = handleMessage;
    }
    window.addEventListener('focus', handleReturn);
    document.addEventListener('visibilitychange', handleReturn);

    if (!restoreStarted) {
      restoreStarted = true;
      void lock.isAvailable().then(setCanRefresh);
      void restore();
    }

    return () => {
      window.removeEventListener('focus', handleReturn);
      document.removeEventListener('visibilitychange', handleReturn);
      channel?.close();
      channel = null;
    };
  }

  return {
    api,
    getSnapshot: () => snapshot,
    subscribe: (listener) => subscribeTo(listeners, listener),
    onUserChange: (listener) => subscribeTo(userListeners, listener),
    onRoleChange: (listener) => subscribeTo(roleListeners, listener),
    start,
    restore,
    login,
    logout,
    reloadUser: reloadChangedUser,
  };
}
