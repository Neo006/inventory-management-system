import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import type { Page } from '../../../types/pagination';
import { useSessionManager } from '../../auth/session/sessionContext';
import {
  getCategory,
  getSupplier,
  searchCategories,
  searchSuppliers,
} from '../api/productsApi';
import type { CategoryReference, ProductStatus, SupplierReference } from '../types';

export type ReferenceKind = 'categories' | 'suppliers';
export type Reference = CategoryReference | SupplierReference;

// The keys start with the list's own name, so that changes made there invalidate them.

/** The matches for a picker's term. Nothing is asked while `search` is null. */
export function useReferenceSearch(
  kind: ReferenceKind,
  search: string | null,
  status: ProductStatus | undefined,
): UseQueryResult<Page<Reference>> {
  const { api } = useSessionManager();
  const run = kind === 'categories' ? searchCategories : searchSuppliers;

  return useQuery({
    queryKey: [kind, 'options', search, status],
    queryFn: ({ signal }): Promise<Page<Reference>> =>
      run(api, { search: search ?? '', status }, signal),
    enabled: search !== null,
    networkMode: 'always',
  });
}

export const referenceKey = (kind: ReferenceKind, id: string | undefined) =>
  [kind, 'detail', id] as const;

/** One category or supplier, to name a filter that only the URL holds. */
export function useReference(
  kind: ReferenceKind,
  id: string | undefined,
): UseQueryResult<Reference> {
  const { api } = useSessionManager();
  const get = kind === 'categories' ? getCategory : getSupplier;

  return useQuery({
    queryKey: referenceKey(kind, id),
    queryFn: ({ signal }): Promise<Reference> => get(api, id ?? '', signal),
    enabled: id !== undefined,
    networkMode: 'always',
  });
}
