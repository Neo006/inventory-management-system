import type { EntityStatus } from '@prisma/client';
import type { Page } from '../../utils/pagination';

/** A category as the API returns it. */
export interface CategoryDetails {
  id: string;
  /** The English name; the other names and all descriptions are optional. */
  name: string;
  nameHy: string | null;
  nameRu: string | null;
  description: string | null;
  descriptionHy: string | null;
  descriptionRu: string | null;
  status: EntityStatus;
  /** Products that are not soft-deleted. */
  productCount: number;
}

/** The names of one category, from which the name shown in each language follows. */
export type CategoryNames = Pick<CategoryDetails, 'name' | 'nameHy' | 'nameRu'>;

export type CategoryList = Page<CategoryDetails>;
