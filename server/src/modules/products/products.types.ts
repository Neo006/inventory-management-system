import type { ProductStatus } from '@prisma/client';
import type { Page } from '../../utils/pagination';

export interface NamedReference {
  id: string;
  name: string;
}

/** The names of a product or category, from which the name shown in each language follows. */
export interface TranslatedNames {
  name: string;
  nameHy: string | null;
  nameRu: string | null;
}

/** A product as the API returns it. Prices are decimal strings. */
export interface ProductDetails extends TranslatedNames {
  id: string;
  sku: string;
  description: string | null;
  descriptionHy: string | null;
  descriptionRu: string | null;
  category: TranslatedNames & { id: string };
  supplier: NamedReference | null;
  costPrice: string;
  sellingPrice: string;
  minimumStock: number;
  status: ProductStatus;
  quantity: number;
  createdAt: Date;
  updatedAt: Date;
}

export type ProductList = Page<ProductDetails>;

export interface DeletedProduct {
  id: string;
  status: ProductStatus;
  deletedAt: Date | null;
}
