import type { Product, SupplierReference } from '../features/products/types';
import type { StockMovement } from '../features/stock-history/types';
import { deferred } from './fakeAuthServer';

let sequence = 0;
/** The pages accept only real ids in their URLs. */
export const uuid = (): string =>
  `00000000-0000-4000-8000-${String(++sequence).padStart(12, '0')}`;

export const ELECTRONICS = {
  id: uuid(),
  name: 'Electronics',
  nameHy: 'Էլեկտրոնիկա',
  nameRu: 'Электроника',
};
export const FURNITURE = { id: uuid(), name: 'Furniture', nameHy: null, nameRu: null };
export const ACME: SupplierReference = { id: uuid(), name: 'Acme' };

export function makeProduct(name: string, overrides: Partial<Product> = {}): Product {
  return {
    id: uuid(),
    name,
    nameHy: null,
    nameRu: null,
    sku: name.toUpperCase(),
    description: null,
    descriptionHy: null,
    descriptionRu: null,
    category: ELECTRONICS,
    supplier: null,
    costPrice: '1000.00',
    sellingPrice: '1500.00',
    minimumStock: 5,
    status: 'ACTIVE',
    quantity: 20,
    createdAt: '2026-12-01T10:30:00.000Z',
    updatedAt: '2026-12-01T10:30:00.000Z',
    ...overrides,
  };
}

export interface ProductCall {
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

type Body = Record<string, unknown>;

/**
 * The product endpoints and the lists they refer to, without authentication. Other
 * requests go to `next`.
 */
export function createFakeProducts(
  initial: Product[],
  next: (url: string, init: RequestInit) => Promise<Response>,
  movements: StockMovement[] = [],
) {
  let products = [...initial];
  const categories = [ELECTRONICS, FURNITURE];
  const inactive = new Set<string>();
  const suppliers = [ACME];
  const calls: ProductCall[] = [];
  const failures = new Map<string, Failure[]>();
  const holds = new Map<string, Promise<void>>();

  const reply = (data: unknown): Response =>
    new Response(JSON.stringify({ success: true, data }));
  const refuse = (...[status, code, details]: Failure): Response =>
    new Response(
      JSON.stringify({ success: false, error: { code, message: code, details } }),
      { status },
    );
  const pageOf = <Item>(items: Item[], query: URLSearchParams): Response => {
    const page = Number(query.get('page') ?? 1);
    const limit = Number(query.get('limit') ?? 20);
    return reply({
      items: items.slice((page - 1) * limit, page * limit),
      pagination: {
        page,
        limit,
        totalItems: items.length,
        totalPages: Math.ceil(items.length / limit),
      },
    });
  };

  /** What a create or update body changes, as the server stores it. */
  const stored = (body: Body): Partial<Product> => {
    const { categoryId, supplierId, ...rest } = body;
    const result: Body = Object.fromEntries(
      Object.entries(rest).map(([key, value]) => [key, value === '' ? null : value]),
    );
    if (categoryId !== undefined) {
      result.category = categories.find((item) => item.id === categoryId);
    }
    if (supplierId !== undefined) {
      result.supplier = suppliers.find((item) => item.id === supplierId) ?? null;
    }
    return result as Partial<Product>;
  };

  return {
    calls,
    /** Makes a category inactive, as another user might. */
    deactivateCategory: (id: string): void => {
      inactive.add(id);
    },
    /** The calls that change something. */
    writes: (): ProductCall[] => calls.filter((call) => call.method !== 'GET'),
    /** The requests for a path, with their query strings. */
    reads: (path: string): string[] =>
      calls
        .filter((call) => call.method === 'GET' && call.url.split('?')[0] === path)
        .map((call) => call.url),
    /** `key` is a method and a path, such as `GET /products`. */
    failNext(key: string, failure: Failure): void {
      failures.set(key, [...(failures.get(key) ?? []), failure]);
    },
    /** Delays the next response to `key` until the returned function is called. */
    holdNext(key: string): () => void {
      const gate = deferred();
      holds.set(key, gate.promise);
      return gate.resolve;
    },

    fetch: async (url: string, init: RequestInit): Promise<Response> => {
      const { pathname, search, searchParams } = new URL(url);
      const path = pathname.replace('/api/v1', '');
      const match =
        /^\/(products|categories|suppliers|stock\/history)(?:\/([^/]+))?$/.exec(path);
      if (!match) {
        return next(url, init);
      }
      const [, resource, id] = match;
      const method = init.method ?? 'GET';
      const body = init.body ? (JSON.parse(String(init.body)) as Body) : undefined;
      calls.push({ method, url: `${path}${search}`, body });

      const key = `${method} ${id ? `/${resource}/:id` : path}`;
      const hold = holds.get(key);
      holds.delete(key);
      await hold;

      const failure = failures.get(key)?.shift();
      if (failure) {
        return refuse(...failure);
      }

      const term = searchParams.get('search')?.toLowerCase() ?? '';
      const matches = (...values: (string | null)[]): boolean =>
        values.some((value) => value?.toLowerCase().includes(term));

      if (resource === 'categories' || resource === 'suppliers') {
        const list: { id: string; name: string }[] =
          resource === 'categories' ? categories : suppliers;
        if (!id) {
          const activeOnly = searchParams.get('status') === 'ACTIVE';
          return pageOf(
            list.filter(
              (item) => matches(item.name) && !(activeOnly && inactive.has(item.id)),
            ),
            searchParams,
          );
        }
        const found = list.find((item) => item.id === id);
        return found ? reply(found) : refuse(404, 'RESOURCE_NOT_FOUND');
      }
      if (resource === 'stock/history') {
        return pageOf(movements, searchParams);
      }

      if (!id) {
        if (method === 'POST') {
          const created = makeProduct(String(body!.name), stored(body!));
          products = [created, ...products];
          return reply(created);
        }
        const status = searchParams.get('status');
        const categoryId = searchParams.get('categoryId');
        const supplierId = searchParams.get('supplierId');
        return pageOf(
          products.filter(
            (item) =>
              matches(item.name, item.nameHy, item.nameRu, item.sku) &&
              (!status || item.status === status) &&
              (!categoryId || item.category.id === categoryId) &&
              (!supplierId || item.supplier?.id === supplierId),
          ),
          searchParams,
        );
      }

      const current = products.find((item) => item.id === id);
      if (!current) {
        return refuse(404, 'RESOURCE_NOT_FOUND');
      }
      if (method === 'DELETE') {
        products = products.filter((item) => item !== current);
        return reply({ id, status: 'DELETED' });
      }
      if (method === 'PATCH') {
        const updated = { ...current, ...stored(body!) };
        products = products.map((item) => (item === current ? updated : item));
        return reply(updated);
      }
      return reply(current);
    },
  };
}
