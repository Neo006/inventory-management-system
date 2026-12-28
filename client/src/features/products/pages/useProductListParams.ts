import { useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { z } from 'zod';

import { MAX_SEARCH_LENGTH } from '../../../hooks/useSearchDraft';
import { PRODUCT_SORT_FIELDS, type ProductListParams } from '../types';

// The server's limit.
const MAX_PAGE = 1_000_000;
// The server's check of an id.
const uuidSchema = z.uuid();
const DEFAULTS: Record<string, string> = { sortBy: 'createdAt', sortOrder: 'desc' };

interface ListParamsApi {
  params: ProductListParams;
  setSearch: (search: string) => void;
  /** Filters and sorting. Each change starts at the first page. */
  setFilters: (changes: Record<string, string>) => void;
  setPage: (page: number, options?: { replace: boolean }) => void;
}

/** The search, filters, sorting and page live in the URL. Anything invalid is ignored. */
export function useProductListParams(): ListParamsApi {
  const [searchParams, setSearchParams] = useSearchParams();

  const page = Number(searchParams.get('page'));
  const status = searchParams.get('status');
  const id = (key: string): string | undefined => {
    const value = searchParams.get(key) ?? '';
    return uuidSchema.safeParse(value).success ? value : undefined;
  };
  const params: ProductListParams = {
    page: Number.isInteger(page) && page >= 1 && page <= MAX_PAGE ? page : 1,
    search: (searchParams.get('search') ?? '').trim().slice(0, MAX_SEARCH_LENGTH),
    categoryId: id('categoryId'),
    supplierId: id('supplierId'),
    status: status === 'ACTIVE' || status === 'INACTIVE' ? status : undefined,
    sortBy:
      PRODUCT_SORT_FIELDS.find((field) => field === searchParams.get('sortBy')) ??
      'createdAt',
    sortOrder: searchParams.get('sortOrder') === 'asc' ? 'asc' : 'desc',
  };

  const set = useCallback(
    (changes: Record<string, string>, replace: boolean): void => {
      setSearchParams(
        (current) => {
          const next = new URLSearchParams(current);
          for (const [key, value] of Object.entries(changes)) {
            if (value && value !== DEFAULTS[key]) {
              next.set(key, value);
            } else {
              next.delete(key);
            }
          }
          return next;
        },
        { replace },
      );
    },
    [setSearchParams],
  );

  return {
    params,
    // Replaces the history entry, so that Back does not step through the typing.
    setSearch: useCallback((search) => set({ search, page: '' }, true), [set]),
    setFilters: (changes) => set({ ...changes, page: '' }, false),
    setPage: useCallback(
      (value, options) =>
        set({ page: value > 1 ? String(value) : '' }, options?.replace ?? false),
      [set],
    ),
  };
}
