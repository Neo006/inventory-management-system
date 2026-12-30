import { useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { z } from 'zod';

import { MAX_SEARCH_LENGTH } from '../../../hooks/useSearchDraft';
import type { StockListParams } from '../types';

// The server's limit.
const MAX_PAGE = 1_000_000;
// The server's check of an id.
const uuidSchema = z.uuid();

interface ListParamsApi {
  params: StockListParams;
  setSearch: (search: string) => void;
  setCategory: (categoryId: string) => void;
  setPage: (page: number, options?: { replace: boolean }) => void;
}

/** The search, category and page live in the URL. Anything invalid is ignored. */
export function useStockListParams(): ListParamsApi {
  const [searchParams, setSearchParams] = useSearchParams();

  const page = Number(searchParams.get('page'));
  const categoryId = searchParams.get('categoryId') ?? '';
  const params: StockListParams = {
    page: Number.isInteger(page) && page >= 1 && page <= MAX_PAGE ? page : 1,
    search: (searchParams.get('search') ?? '').trim().slice(0, MAX_SEARCH_LENGTH),
    categoryId: uuidSchema.safeParse(categoryId).success ? categoryId : undefined,
  };

  const set = useCallback(
    (changes: Record<string, string>, replace: boolean): void => {
      setSearchParams(
        (current) => {
          const next = new URLSearchParams(current);
          for (const [key, value] of Object.entries(changes)) {
            if (value) {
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
    setCategory: (value) => set({ categoryId: value, page: '' }, false),
    setPage: useCallback(
      (value, options) =>
        set({ page: value > 1 ? String(value) : '' }, options?.replace ?? false),
      [set],
    ),
  };
}
