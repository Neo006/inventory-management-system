import type { Supplier } from '../features/suppliers/types';
import { deferred } from './fakeAuthServer';

export function makeSupplier(name: string, overrides: Partial<Supplier> = {}): Supplier {
  return {
    id: name.toLowerCase(),
    name,
    contactPerson: null,
    email: null,
    phone: null,
    address: null,
    description: null,
    status: 'ACTIVE',
    productCount: 0,
    ...overrides,
  };
}

export interface SupplierCall {
  method: string;
  /** Path and query, below the API base path. */
  url: string;
  body: unknown;
}

const OPTIONAL_FIELDS = [
  'contactPerson',
  'email',
  'phone',
  'address',
  'description',
] as const;

/** As the server stores them: an empty optional string means none. */
function stored(body: Partial<Supplier>): Partial<Supplier> {
  const result = { ...body };
  for (const field of OPTIONAL_FIELDS) {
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
 * The supplier endpoints, without authentication. Other requests go to `next`.
 */
export function createFakeSuppliers(
  initial: Supplier[],
  next: (url: string, init: RequestInit) => Promise<Response>,
) {
  let suppliers = [...initial];
  const calls: SupplierCall[] = [];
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
    writes: (): SupplierCall[] => calls.filter((call) => call.method !== 'GET'),
    failNext(method: string, failure: Failure): void {
      failures.set(method, [...(failures.get(method) ?? []), failure]);
    },
    /** Delays the next response to `method` until the returned function is called. */
    holdNext(method: string): () => void {
      const gate = deferred();
      holds.set(method, gate.promise);
      return gate.resolve;
    },
    /** As if someone else had deleted it. */
    forget(id: string): void {
      suppliers = suppliers.filter((item) => item.id !== id);
    },

    fetch: async (url: string, init: RequestInit): Promise<Response> => {
      const { pathname, search, searchParams } = new URL(url);
      const match = /\/suppliers(?:\/([^/]+))?$/.exec(pathname);
      if (!match) {
        return next(url, init);
      }
      const method = init.method ?? 'GET';
      const id = match[1];
      const body = init.body
        ? (JSON.parse(String(init.body)) as Partial<Supplier>)
        : undefined;
      calls.push({ method, url: `${match[0]}${search}`, body });

      const hold = holds.get(method);
      holds.delete(method);
      await hold;

      const failure = failures.get(method)?.shift();
      if (failure) {
        return refuse(...failure);
      }

      if (method === 'GET' && !id) {
        const page = Number(searchParams.get('page'));
        const limit = Number(searchParams.get('limit'));
        const term = searchParams.get('search')?.toLowerCase() ?? '';
        const status = searchParams.get('status');
        const found = suppliers.filter(
          (item) =>
            item.name.toLowerCase().includes(term) && (!status || item.status === status),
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
        const created = makeSupplier(body!.name!, stored(body!));
        suppliers = [created, ...suppliers];
        return reply(created);
      }
      const current = suppliers.find((item) => item.id === id);
      if (!current) {
        return refuse(404, 'RESOURCE_NOT_FOUND');
      }
      if (method === 'GET') {
        return reply(current);
      }
      if (method === 'DELETE') {
        suppliers = suppliers.filter((item) => item !== current);
        return reply({ message: 'Supplier deleted successfully.' });
      }
      const updated = { ...current, ...stored(body ?? {}) };
      suppliers = suppliers.map((item) => (item === current ? updated : item));
      return reply(updated);
    },
  };
}
