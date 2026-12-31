import type { SessionUser } from '../features/auth/types';

export function makeUser(id: string, overrides: Partial<SessionUser> = {}): SessionUser {
  return {
    id,
    firstName: id,
    lastName: 'User',
    email: `${id}@example.com`,
    role: 'EMPLOYEE',
    status: 'ACTIVE',
    ...overrides,
  };
}

export function deferred(): { promise: Promise<void>; resolve: () => void } {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

type Failure = [status: number, code: string] | 'network' | 'hang';

export interface SentCall {
  path: string;
  token: string | null;
}

const reply = (data: unknown): Response =>
  new Response(JSON.stringify({ success: true, data }));
const refuse = (status: number, code: string): Response =>
  new Response(JSON.stringify({ success: false, error: { code, message: code } }), {
    status,
  });

/**
 * The part of the API that the session depends on, including the rotating refresh
 * cookie: presenting a rotated cookie again is treated as theft. All tabs share one
 * cookie, which changes only when a response arrives.
 */
export function createFakeServer(users: SessionUser[] = [makeUser('anna')]) {
  const accounts = new Map(users.map((user) => [user.id, user]));
  const accessTokens = new Map<string, string>();
  const refreshTokens = new Map<string, { userId: string; revoked: boolean }>();
  const failures = new Map<string, Failure[]>();
  const holds = new Map<string, Promise<void>[]>();
  const calls: SentCall[] = [];
  let cookie: string | null = null;
  let counter = 0;
  let refreshesInFlight = 0;

  const server = {
    calls,
    reuses: 0,
    maxRefreshesInFlight: 0,
    get cookie() {
      return cookie;
    },

    count: (path: string): number => calls.filter((call) => call.path === path).length,

    /** Makes the browser hold a valid session of this user. */
    signIn(userId: string): void {
      cookie = `refresh-${++counter}`;
      refreshTokens.set(cookie, { userId, revoked: false });
    },

    expireAccessTokens: (): void => accessTokens.clear(),

    update(userId: string, changes: Partial<SessionUser>): void {
      accounts.set(userId, { ...accounts.get(userId)!, ...changes });
    },

    failNext(path: string, failure: Failure): void {
      failures.set(path, [...(failures.get(path) ?? []), failure]);
    },

    /** Delays the next response of `path` until the returned function is called. */
    holdNext(path: string): () => void {
      const gate = deferred();
      holds.set(path, [...(holds.get(path) ?? []), gate.promise]);
      return gate.resolve;
    },

    fetch: async (url: string, init: RequestInit): Promise<Response> => {
      const path = new URL(url).pathname.replace('/api/v1', '');
      const header = new Headers(init.headers).get('Authorization');
      const token = header?.replace('Bearer ', '') ?? null;
      const sentCookie = cookie;
      calls.push({ path, token });

      const isRefresh = path === '/auth/refresh';
      if (isRefresh) {
        refreshesInFlight += 1;
        server.maxRefreshesInFlight = Math.max(
          server.maxRefreshesInFlight,
          refreshesInFlight,
        );
      }

      try {
        const failure = failures.get(path)?.shift();
        const hold = holds.get(path)?.shift();
        if (failure === 'hang') {
          return await new Promise<Response>((_resolve, reject) => {
            init.signal?.addEventListener('abort', () => reject(init.signal?.reason));
          });
        }

        // The server acts when the request arrives; the answer can be delayed.
        let setCookie: string | null | undefined;
        const respond = (): Response => {
          if (failure === 'network') {
            throw new TypeError('Failed to fetch');
          }
          if (failure) {
            return refuse(...failure);
          }
          return handle();
        };

        const handle = (): Response => {
          if (path === '/auth/login') {
            const { email } = JSON.parse(String(init.body)) as { email: string };
            const user = [...accounts.values()].find((item) => item.email === email);
            if (!user) {
              return refuse(401, 'UNAUTHORIZED');
            }
            setCookie = `refresh-${++counter}`;
            refreshTokens.set(setCookie, { userId: user.id, revoked: false });
            return reply({ user, accessToken: issue(user.id) });
          }

          if (isRefresh) {
            const stored = sentCookie ? refreshTokens.get(sentCookie) : undefined;
            setCookie = null;
            if (!stored) {
              return refuse(401, 'UNAUTHORIZED');
            }
            if (stored.revoked) {
              server.reuses += 1;
              refreshTokens.forEach((item) => {
                item.revoked ||= item.userId === stored.userId;
              });
              return refuse(401, 'UNAUTHORIZED');
            }
            stored.revoked = true;
            if (accounts.get(stored.userId)?.status !== 'ACTIVE') {
              return refuse(403, 'ACCOUNT_INACTIVE');
            }
            setCookie = `refresh-${++counter}`;
            refreshTokens.set(setCookie, { userId: stored.userId, revoked: false });
            return reply({ accessToken: issue(stored.userId) });
          }

          const user = accounts.get(accessTokens.get(token ?? '') ?? '');
          if (!user) {
            return refuse(401, 'UNAUTHORIZED');
          }
          if (user.status !== 'ACTIVE') {
            return refuse(403, 'ACCOUNT_INACTIVE');
          }
          if (path === '/auth/logout') {
            const stored = sentCookie ? refreshTokens.get(sentCookie) : undefined;
            // As the server: another user's cookie is neither revoked nor cleared.
            if (stored && stored.userId === user.id) {
              stored.revoked = true;
              setCookie = null;
            }
            return reply({ message: 'Logged out successfully.' });
          }
          // The list pages read their lists when a test opens them.
          const lists = [
            '/categories',
            '/products',
            '/stock/balances',
            '/stock/history',
            '/suppliers',
            '/users',
          ];
          if (lists.includes(path)) {
            const pagination = { page: 1, limit: 20, totalItems: 0, totalPages: 0 };
            return reply({ items: [], pagination });
          }
          return reply(path === '/auth/me' ? user : { by: user.id });
        };

        let response: Response | undefined;
        let error: unknown;
        try {
          response = respond();
        } catch (thrown) {
          error = thrown;
        }
        await hold;
        if (!response) {
          throw error;
        }
        if (setCookie !== undefined) {
          cookie = setCookie;
        }
        return response;
      } finally {
        if (isRefresh) {
          refreshesInFlight -= 1;
        }
      }
    },
  };

  function issue(userId: string): string {
    const token = `access-${userId}-${++counter}`;
    accessTokens.set(token, userId);
    return token;
  }

  return server;
}

export type FakeServer = ReturnType<typeof createFakeServer>;
