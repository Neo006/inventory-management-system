import type { EntityStatus } from '@prisma/client';
import type { Page } from '../../utils/pagination';

/** A category as the API returns it. */
export interface CategoryDetails {
  id: string;
  name: string;
  description: string | null;
  status: EntityStatus;
  /** Products that are not soft-deleted. */
  productCount: number;
}

export type CategoryList = Page<CategoryDetails>;
