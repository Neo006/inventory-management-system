import type { ApiClient } from '../../../lib/api/apiClient';
import type {
  Supplier,
  SupplierChanges,
  SupplierCreate,
  SupplierList,
  SupplierListParams,
} from '../types';

export const PAGE_SIZE = 20;

const supplierPath = (id: string): `/${string}` => `/suppliers/${encodeURIComponent(id)}`;

export function getSuppliers(
  api: ApiClient,
  { page, search, status }: SupplierListParams,
  signal: AbortSignal,
): Promise<SupplierList> {
  return api.get('/suppliers', {
    query: { page, limit: PAGE_SIZE, search: search || undefined, status },
    signal,
  });
}

export function getSupplier(
  api: ApiClient,
  id: string,
  signal: AbortSignal,
): Promise<Supplier> {
  return api.get(supplierPath(id), { signal });
}

export function createSupplier(api: ApiClient, input: SupplierCreate): Promise<Supplier> {
  return api.post('/suppliers', input);
}

export function updateSupplier(
  api: ApiClient,
  id: string,
  changes: SupplierChanges,
): Promise<Supplier> {
  return api.patch(supplierPath(id), changes);
}

export function deleteSupplier(api: ApiClient, id: string): Promise<unknown> {
  return api.delete(supplierPath(id));
}
