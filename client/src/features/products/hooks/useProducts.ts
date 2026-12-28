import {
  keepPreviousData,
  type QueryClient,
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';

import { useLanguage } from '../../../lib/localized';
import { useSessionManager } from '../../auth/session/sessionContext';
import {
  createProduct,
  deleteProduct,
  getProduct,
  getProducts,
  updateProduct,
} from '../api/productsApi';
import type {
  Product,
  ProductChanges,
  ProductCreate,
  ProductList,
  ProductListParams,
} from '../types';

const PRODUCTS_KEY = ['products'] as const;

// `networkMode: 'always'`: without a connection a request fails and says so. It is not
// held back and sent later.

export function useProductList(params: ProductListParams): UseQueryResult<ProductList> {
  const { api } = useSessionManager();
  const language = useLanguage();
  // Sorting by name happens on the server, so only then does the language change the
  // result (architecture.md 5.6).
  const lang = params.sortBy === 'name' ? language : undefined;

  return useQuery({
    queryKey: [...PRODUCTS_KEY, 'list', params, lang],
    queryFn: ({ signal }) => getProducts(api, params, lang, signal),
    placeholderData: keepPreviousData,
    networkMode: 'always',
  });
}

export function useProduct(id: string): UseQueryResult<Product> {
  const { api } = useSessionManager();

  return useQuery({
    queryKey: [...PRODUCTS_KEY, 'detail', id],
    queryFn: ({ signal }) => getProduct(api, id, signal),
    networkMode: 'always',
  });
}

/**
 * Product changes move the categories' product counts, and a refused one can mean that a
 * picker still offers a category or supplier that is gone or inactive.
 */
function invalidateReferences(queryClient: QueryClient): Promise<unknown> {
  return Promise.all(
    ['categories', 'suppliers'].map((key) =>
      queryClient.invalidateQueries({ queryKey: [key] }),
    ),
  );
}

/** Also after a failure, which can mean that what is shown is out of date. */
function useInvalidateProducts(): () => Promise<unknown> {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: PRODUCTS_KEY }),
      invalidateReferences(queryClient),
    ]);
}

export function useCreateProduct(): UseMutationResult<Product, Error, ProductCreate> {
  const { api } = useSessionManager();

  return useMutation({
    mutationFn: (input: ProductCreate) => createProduct(api, input),
    onSettled: useInvalidateProducts(),
    networkMode: 'always',
  });
}

export function useUpdateProduct(): UseMutationResult<
  Product,
  Error,
  { id: string; changes: ProductChanges }
> {
  const { api } = useSessionManager();

  return useMutation({
    mutationFn: ({ id, changes }: { id: string; changes: ProductChanges }) =>
      updateProduct(api, id, changes),
    onSettled: useInvalidateProducts(),
    networkMode: 'always',
  });
}

export function useDeleteProduct(): UseMutationResult<unknown, Error, string> {
  const { api } = useSessionManager();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => deleteProduct(api, id),
    // The deleted product's own page must not ask for it again before it is left.
    onSettled: (_data, error, id) =>
      Promise.all([
        queryClient.invalidateQueries({
          queryKey: PRODUCTS_KEY,
          predicate: ({ queryKey }) => error !== null || queryKey[2] !== id,
        }),
        invalidateReferences(queryClient),
      ]),
    networkMode: 'always',
  });
}
