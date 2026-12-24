import type { EntityStatus } from '@prisma/client';
import type { Page } from '../../utils/pagination';

/** A supplier as the API returns it. */
export interface SupplierDetails {
  id: string;
  name: string;
  contactPerson: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  description: string | null;
  status: EntityStatus;
  /** Products that are not soft-deleted. */
  productCount: number;
}

export type SupplierList = Page<SupplierDetails>;
