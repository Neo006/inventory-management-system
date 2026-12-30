import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';

import { useSessionManager } from '../../auth/session/sessionContext';
import {
  createSupplier,
  deleteSupplier,
  getSupplier,
  getSuppliers,
  updateSupplier,
} from '../api/suppliersApi';
import type {
  Supplier,
  SupplierChanges,
  SupplierCreate,
  SupplierList,
  SupplierListParams,
} from '../types';

// The pickers of the product screens use keys that start the same way.
const SUPPLIERS_KEY = ['suppliers'] as const;

// `networkMode: 'always'`: without a connection a request fails and says so. It is not
// held back and sent later.

export function useSupplierList(
  params: SupplierListParams,
): UseQueryResult<SupplierList> {
  const { api } = useSessionManager();

  return useQuery({
    queryKey: [...SUPPLIERS_KEY, 'list', params],
    queryFn: ({ signal }) => getSuppliers(api, params, signal),
    placeholderData: keepPreviousData,
    networkMode: 'always',
  });
}

export function useSupplier(id: string): UseQueryResult<Supplier> {
  const { api } = useSessionManager();

  return useQuery({
    queryKey: [...SUPPLIERS_KEY, 'detail', id],
    queryFn: ({ signal }) => getSupplier(api, id, signal),
    networkMode: 'always',
  });
}

/**
 * Also after a failure, which can mean that what is shown is out of date. Products are
 * included, as they carry their supplier's name.
 */
function useInvalidateSuppliers(): () => Promise<unknown> {
  const queryClient = useQueryClient();
  return () =>
    Promise.all(
      [SUPPLIERS_KEY, ['products']].map((queryKey) =>
        queryClient.invalidateQueries({ queryKey }),
      ),
    );
}

export function useCreateSupplier(): UseMutationResult<Supplier, Error, SupplierCreate> {
  const { api } = useSessionManager();

  return useMutation({
    mutationFn: (input: SupplierCreate) => createSupplier(api, input),
    onSettled: useInvalidateSuppliers(),
    networkMode: 'always',
  });
}

export function useUpdateSupplier(): UseMutationResult<
  Supplier,
  Error,
  { id: string; changes: SupplierChanges }
> {
  const { api } = useSessionManager();

  return useMutation({
    mutationFn: ({ id, changes }: { id: string; changes: SupplierChanges }) =>
      updateSupplier(api, id, changes),
    onSettled: useInvalidateSuppliers(),
    networkMode: 'always',
  });
}

export function useDeleteSupplier(): UseMutationResult<unknown, Error, string> {
  const { api } = useSessionManager();

  return useMutation({
    mutationFn: (id: string) => deleteSupplier(api, id),
    onSettled: useInvalidateSuppliers(),
    networkMode: 'always',
  });
}
