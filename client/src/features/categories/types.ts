import type { Page } from '../../types/pagination';

export type CategoryStatus = 'ACTIVE' | 'INACTIVE';

/** A category as the API returns it (api-specification.md 6). */
export interface Category {
  id: string;
  name: string;
  description: string | null;
  status: CategoryStatus;
  /** Leaves out soft-deleted products, which still block a deletion. */
  productCount: number;
}

export type CategoryList = Page<Category>;

export interface CategoryListParams {
  page: number;
  /** Empty for no search. */
  search: string;
  status: CategoryStatus | undefined;
}

export interface CategoryCreate {
  name: string;
  description?: string;
}

export interface CategoryChanges {
  name?: string;
  /** An empty string removes the description. */
  description?: string;
  status?: CategoryStatus;
}
