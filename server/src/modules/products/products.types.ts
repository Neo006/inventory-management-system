import type { ProductStatus } from '@prisma/client';
import type { Page } from '../../utils/pagination';

export interface NamedReference {
  id: string;
  name: string;
}

/** A product as the API returns it. Prices are decimal strings. */
export interface ProductDetails {
  id: string;
  name: string;
  sku: string;
  description: string | null;
  category: NamedReference;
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
