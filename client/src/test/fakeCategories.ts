import type { Category } from '../features/categories/types';
import { deferred } from './fakeAuthServer';

export function makeCategory(name: string, overrides: Partial<Category> = {}): Category {
  return {
    id: name.toLowerCase(),
    name,
    nameHy: null,
    nameRu: null,
    description: null,
    descriptionHy: null,
    descriptionRu: null,
    status: 'ACTIVE',
    productCount: 0,
    ...overrides,
  };
}

export interface CategoryCall {
  method: string;
  /** Path and query, below the API base path. */
  url: string;
  body: unknown;
}

const TRANSLATED_FIELDS = [
  'nameHy',
  'nameRu',
  'description',
  'descriptionHy',
  'descriptionRu',
] as const;

/** As the server stores them: an empty optional string means none. */
function stored(body: Partial<Category>): Partial<Category> {
  const result = { ...body };
  for (const field of TRANSLATED_FIELDS) {
    if (result[field] === '') {
      result[field] = null;
    }
  }
  return result;
}

type Failure = [
  status: number,
  code: string,
  details?: { field: string; message: string }[],
];

/**
 * The category endpoints, without authentication. Other requests go to `next`.
 */
export function createFakeCategories(
  initial: Category[],
  next: (url: string, init: RequestInit) => Promise<Response>,
) {
  let categories = [...initial];
  const calls: CategoryCall[] = [];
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
    writes: (): CategoryCall[] => calls.filter((call) => call.method !== 'GET'),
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
      const match = /\/categories(?:\/([^/]+))?$/.exec(pathname);
      if (!match) {
        return next(url, init);
      }
      const method = init.method ?? 'GET';
      const id = match[1];
      const body = init.body
        ? (JSON.parse(String(init.body)) as Partial<Category>)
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
        const status = searchParams.get('status');
        const found = categories.filter(
          (item) =>
            [item.name, item.nameHy, item.nameRu].some((name) =>
              name?.toLowerCase().includes(term),
            ) &&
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
        const created = makeCategory(body!.name!, stored(body!));
        categories = [created, ...categories];
        return reply(created);
      }
      const current = categories.find((item) => item.id === id);
      if (!current) {
        return refuse(404, 'RESOURCE_NOT_FOUND');
      }
      if (method === 'DELETE') {
        categories = categories.filter((item) => item !== current);
        return reply({ message: 'Category deleted successfully.' });
      }
      const updated = { ...current, ...stored(body ?? {}) };
      categories = categories.map((item) => (item === current ? updated : item));
      return reply(updated);
    },
  };
}
