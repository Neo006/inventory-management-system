import type { SessionUser } from '../features/auth/types';
import type { User } from '../features/users/types';
import { deferred, type FakeServer } from './fakeAuthServer';

export function makeAccount(id: string, overrides: Partial<User> = {}): User {
  return {
    id,
    firstName: id,
    lastName: 'User',
    email: `${id}@example.com`,
    role: 'EMPLOYEE',
    status: 'ACTIVE',
    createdAt: '2026-12-01T10:30:00.000Z',
    ...overrides,
  };
}

export interface UserCall {
  method: string;
  /** Path and query, below the API base path. */
  url: string;
  body: unknown;
}

type Failure = [
  status: number,
  code: string,
  details?: { field: string; message: string }[],
];

/**
 * The user endpoints, without authentication. Changes to an account also reach `auth`,
 * which answers for the signed-in user. Other requests go to it.
 */
export function createFakeUsers(initial: User[], auth: FakeServer) {
  let users = [...initial];
  const calls: UserCall[] = [];
  const failures = new Map<string, Failure[]>();
  const holds = new Map<string, Promise<void>>();

  const reply = (data: unknown): Response =>
    new Response(JSON.stringify({ success: true, data }));
  const refuse = (...[status, code, details]: Failure): Response =>
    new Response(
      JSON.stringify({ success: false, error: { code, message: code, details } }),
      { status },
    );

  return {
    calls,
    /** The calls that change something. */
    writes: (): UserCall[] => calls.filter((call) => call.method !== 'GET'),
    failNext(method: string, failure: Failure): void {
      failures.set(method, [...(failures.get(method) ?? []), failure]);
    },
    /** Delays the next response to `method` until the returned function is called. */
    holdNext(method: string): () => void {
      const gate = deferred();
      holds.set(method, gate.promise);
      return gate.resolve;
    },

    fetch: async (url: string, init: RequestInit): Promise<Response> => {
      const { pathname, search, searchParams } = new URL(url);
      const match = /\/users(?:\/([^/]+))?(?:\/(role|status|password))?$/.exec(pathname);
      if (!match) {
        return auth.fetch(url, init);
      }
      const method = init.method ?? 'GET';
      const [, id, part] = match;
      const body = init.body
        ? (JSON.parse(String(init.body)) as Partial<User>)
        : undefined;
      calls.push({ method, url: `${match[0]}${search}`, body });

      const hold = holds.get(method);
      holds.delete(method);
      await hold;

      const failure = failures.get(method)?.shift();
      if (failure) {
        return refuse(...failure);
      }

      if (method === 'GET') {
        const page = Number(searchParams.get('page'));
        const limit = Number(searchParams.get('limit'));
        const term = searchParams.get('search')?.toLowerCase() ?? '';
        const role = searchParams.get('role');
        const status = searchParams.get('status');
        const found = users.filter(
          (item) =>
            [item.firstName, item.lastName, item.email].some((value) =>
              value.toLowerCase().includes(term),
            ) &&
            (!role || item.role === role) &&
            (!status || item.status === status),
        );
        return reply({
          items: found.slice((page - 1) * limit, page * limit),
          pagination: {
            page,
            limit,
            totalItems: found.length,
            totalPages: Math.ceil(found.length / limit),
          },
        });
      }
      if (method === 'POST') {
        const { firstName, lastName, email, role } = body as SessionUser;
        const created = makeAccount(firstName.toLowerCase(), {
          firstName,
          lastName,
          email: email.toLowerCase(),
          role,
        });
        users = [created, ...users];
        return reply(created);
      }
      const current = users.find((item) => item.id === id);
      if (!current) {
        return refuse(404, 'RESOURCE_NOT_FOUND');
      }
      if (part === 'password') {
        return reply(current);
      }
      const updated = { ...current, ...body };
      users = users.map((item) => (item === current ? updated : item));
      auth.update(updated.id, body ?? {});
      return reply(updated);
    },
  };
}
