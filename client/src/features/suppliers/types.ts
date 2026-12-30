import type { StatusListParams } from '../../hooks/useStatusListParams';
import type { Page } from '../../types/pagination';

export type SupplierStatus = 'ACTIVE' | 'INACTIVE';

/** A supplier as the API returns it (api-specification.md 7). */
export interface Supplier {
  id: string;
  name: string;
  contactPerson: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  description: string | null;
  status: SupplierStatus;
  /** Leaves out soft-deleted products, which still block a deletion. */
  productCount: number;
}

export type SupplierList = Page<Supplier>;

export type SupplierListParams = StatusListParams;

/** The optional details. In a change, an empty string removes a value. */
interface SupplierOptionalFields {
  contactPerson?: string;
  email?: string;
  phone?: string;
  address?: string;
  description?: string;
}

export interface SupplierCreate extends SupplierOptionalFields {
  name: string;
}

export interface SupplierChanges extends SupplierOptionalFields {
  name?: string;
  status?: SupplierStatus;
}
