import type { TranslatedDescriptions, TranslatedNames } from '../../lib/localized';
import type { Page } from '../../types/pagination';

export type ProductStatus = 'ACTIVE' | 'INACTIVE';

/** The category of a product, as the product carries it. */
export interface CategoryReference extends TranslatedNames {
  id: string;
}

/** Supplier names have one language. */
export interface SupplierReference {
  id: string;
  name: string;
}

/** A product as the API returns it (api-specification.md 5). Prices are decimal strings. */
export interface Product extends TranslatedNames, TranslatedDescriptions {
  id: string;
  sku: string;
  category: CategoryReference;
  supplier: SupplierReference | null;
  costPrice: string;
  sellingPrice: string;
  minimumStock: number;
  status: ProductStatus;
  quantity: number;
  createdAt: string;
  updatedAt: string;
}

export type ProductList = Page<Product>;

export const PRODUCT_SORT_FIELDS = [
  'createdAt',
  'name',
  'sku',
  'costPrice',
  'sellingPrice',
] as const;
export type ProductSortField = (typeof PRODUCT_SORT_FIELDS)[number];
export type SortOrder = 'asc' | 'desc';

export interface ProductListParams {
  page: number;
  /** Empty for no search. */
  search: string;
  categoryId: string | undefined;
  supplierId: string | undefined;
  status: ProductStatus | undefined;
  sortBy: ProductSortField;
  sortOrder: SortOrder;
}

/** The optional text of a product. In a change, an empty string removes a value. */
interface ProductTranslations {
  nameHy?: string;
  nameRu?: string;
  description?: string;
  descriptionHy?: string;
  descriptionRu?: string;
}

export interface ProductCreate extends ProductTranslations {
  name: string;
  sku: string;
  categoryId: string;
  supplierId?: string;
  costPrice: string;
  sellingPrice: string;
  minimumStock: number;
}

/** There is no quantity: only stock operations change it. */
export interface ProductChanges extends ProductTranslations {
  name?: string;
  sku?: string;
  categoryId?: string;
  /** Null removes the supplier. */
  supplierId?: string | null;
  costPrice?: string;
  sellingPrice?: string;
  minimumStock?: number;
  status?: ProductStatus;
}
