import { useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { z } from 'zod';

import { MAX_SEARCH_LENGTH } from '../../../hooks/useSearchDraft';
import { reasonsFor } from '../reasons';
import type { StockHistoryParams } from '../types';

// The server's limit.
const MAX_PAGE = 1_000_000;
// The server's checks.
const uuidSchema = z.uuid();
const dateSchema = z.iso.date();

export type FilterName = 'type' | 'reason' | 'from' | 'to' | 'userId' | 'productId';

interface ListParamsApi {
  params: StockHistoryParams;
  setSearch: (search: string) => void;
  setFilter: (name: FilterName, value: string) => void;
  setPage: (page: number, options?: { replace: boolean }) => void;
}

/** The filters and page live in the URL. Anything invalid there is ignored. */
export function useStockHistoryParams(): ListParamsApi {
  const [searchParams, setSearchParams] = useSearchParams();

  const read = (name: string, schema: z.ZodType<string>): string | undefined =>
    schema.safeParse(searchParams.get(name)).data;
  const page = Number(searchParams.get('page'));
  const type = (['IN', 'OUT'] as const).find((item) => item === searchParams.get('type'));
  const params: StockHistoryParams = {
    page: Number.isInteger(page) && page >= 1 && page <= MAX_PAGE ? page : 1,
    search: (searchParams.get('search') ?? '').trim().slice(0, MAX_SEARCH_LENGTH),
    type,
    reason: reasonsFor(type).find((item) => item === searchParams.get('reason')),
    from: read('from', dateSchema),
    to: read('to', dateSchema),
    userId: read('userId', uuidSchema),
    productId: read('productId', uuidSchema),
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
    setFilter: (name, value) => {
      // A reason that the new type does not have would match nothing.
      const dropReason =
        name === 'type' &&
        !reasonsFor(value === 'IN' || value === 'OUT' ? value : undefined).some(
          (item) => item === params.reason,
        );
      // A date can be typed, and each digit of its day or month can change it.
      set(
        { [name]: value, ...(dropReason && { reason: '' }), page: '' },
        name === 'from' || name === 'to',
      );
    },
    setPage: useCallback(
      (value, options) =>
        set({ page: value > 1 ? String(value) : '' }, options?.replace ?? false),
      [set],
    ),
  };
}
