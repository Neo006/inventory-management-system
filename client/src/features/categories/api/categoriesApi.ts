import type { ApiClient } from '../../../lib/api/apiClient';
import type {
  Category,
  CategoryChanges,
  CategoryCreate,
  CategoryList,
  CategoryListParams,
} from '../types';

export const PAGE_SIZE = 20;

export function getCategories(
  api: ApiClient,
  { page, search, status }: CategoryListParams,
  signal: AbortSignal,
): Promise<CategoryList> {
  return api.get('/categories', {
    query: { page, limit: PAGE_SIZE, search: search || undefined, status },
    signal,
  });
}

export function createCategory(api: ApiClient, input: CategoryCreate): Promise<Category> {
  return api.post('/categories', input);
}

export function updateCategory(
  api: ApiClient,
  id: string,
  changes: CategoryChanges,
): Promise<Category> {
  return api.patch(`/categories/${encodeURIComponent(id)}`, changes);
}

export function deleteCategory(api: ApiClient, id: string): Promise<unknown> {
  return api.delete(`/categories/${encodeURIComponent(id)}`);
}
