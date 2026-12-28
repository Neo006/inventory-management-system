import type { TranslatedDescriptions, TranslatedNames } from '../../lib/localized';
import type { Page } from '../../types/pagination';

export type CategoryStatus = 'ACTIVE' | 'INACTIVE';

/** A category as the API returns it (api-specification.md 6). */
export interface Category extends TranslatedNames, TranslatedDescriptions {
  id: string;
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

/** The optional text of a category. In a change, an empty string removes a value. */
interface CategoryTranslations {
  nameHy?: string;
  nameRu?: string;
  description?: string;
  descriptionHy?: string;
  descriptionRu?: string;
}

export interface CategoryCreate extends CategoryTranslations {
  name: string;
}

export interface CategoryChanges extends CategoryTranslations {
  name?: string;
  status?: CategoryStatus;
}
