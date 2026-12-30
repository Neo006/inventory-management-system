import { useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';

import { MAX_SEARCH_LENGTH } from './useSearchDraft';

// The server's limit.
const MAX_PAGE = 1_000_000;

export interface StatusListParams {
  page: number;
  /** Empty for no search. */
  search: string;
  status: 'ACTIVE' | 'INACTIVE' | undefined;
}

interface ListParamsApi {
  params: StatusListParams;
  setSearch: (search: string) => void;
  setStatus: (status: string) => void;
  setPage: (page: number, options?: { replace: boolean }) => void;
}

/** The search, filter and page live in the URL. Anything invalid there is ignored. */
export function useStatusListParams(): ListParamsApi {
  const [searchParams, setSearchParams] = useSearchParams();

  const page = Number(searchParams.get('page'));
  const status = searchParams.get('status');
  const params: StatusListParams = {
    page: Number.isInteger(page) && page >= 1 && page <= MAX_PAGE ? page : 1,
    search: (searchParams.get('search') ?? '').trim().slice(0, MAX_SEARCH_LENGTH),
    status: status === 'ACTIVE' || status === 'INACTIVE' ? status : undefined,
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
    setStatus: (value) => set({ status: value, page: '' }, false),
    setPage: useCallback(
      (value, options) =>
        set({ page: value > 1 ? String(value) : '' }, options?.replace ?? false),
      [set],
    ),
  };
}
