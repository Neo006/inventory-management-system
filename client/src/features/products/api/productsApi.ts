import type { ApiClient } from '../../../lib/api/apiClient';
import type { Language } from '../../../lib/i18n';
import type { Page } from '../../../types/pagination';
import type {
  CategoryReference,
  Product,
  ProductChanges,
  ProductCreate,
  ProductList,
  ProductListParams,
  ProductStatus,
  SupplierReference,
} from '../types';

export const PAGE_SIZE = 20;

export function getProducts(
  api: ApiClient,
  params: ProductListParams,
  /** Only for a list sorted by name. */
  lang: Language | undefined,
  signal: AbortSignal,
): Promise<ProductList> {
  const { search, ...rest } = params;
  return api.get('/products', {
    query: { ...rest, limit: PAGE_SIZE, search: search || undefined, lang },
    signal,
  });
}

const productPath = (id: string): `/${string}` => `/products/${encodeURIComponent(id)}`;

export function getProduct(
  api: ApiClient,
  id: string,
  signal: AbortSignal,
): Promise<Product> {
  return api.get(productPath(id), { signal });
}

export function createProduct(api: ApiClient, input: ProductCreate): Promise<Product> {
  return api.post('/products', input);
}

export function updateProduct(
  api: ApiClient,
  id: string,
  changes: ProductChanges,
): Promise<Product> {
  return api.patch(productPath(id), changes);
}

export function deleteProduct(api: ApiClient, id: string): Promise<unknown> {
  return api.delete(productPath(id));
}

// The category and supplier lists that the pickers search. The server does the searching.

export interface ReferenceQuery {
  search: string;
  /** Only active ones can be newly assigned; a filter offers all. */
  status: ProductStatus | undefined;
}

export function searchCategories(
  api: ApiClient,
  { search, status }: ReferenceQuery,
  signal: AbortSignal,
): Promise<Page<CategoryReference>> {
  return api.get('/categories', {
    query: { limit: PAGE_SIZE, search: search || undefined, status },
    signal,
  });
}

export function searchSuppliers(
  api: ApiClient,
  { search, status }: ReferenceQuery,
  signal: AbortSignal,
): Promise<Page<SupplierReference>> {
  return api.get('/suppliers', {
    query: { limit: PAGE_SIZE, search: search || undefined, status },
    signal,
  });
}

export function getCategory(
  api: ApiClient,
  id: string,
  signal: AbortSignal,
): Promise<CategoryReference> {
  return api.get(`/categories/${encodeURIComponent(id)}`, { signal });
}

export function getSupplier(
  api: ApiClient,
  id: string,
  signal: AbortSignal,
): Promise<SupplierReference> {
  return api.get(`/suppliers/${encodeURIComponent(id)}`, { signal });
}
