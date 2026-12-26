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
  createCategory,
  deleteCategory,
  getCategories,
  updateCategory,
} from '../api/categoriesApi';
import type {
  Category,
  CategoryChanges,
  CategoryCreate,
  CategoryList,
  CategoryListParams,
} from '../types';

const CATEGORIES_KEY = ['categories'] as const;

// `networkMode: 'always'`: without a connection a request fails and says so. It is not
// held back and sent later.

export function useCategoryList(
  params: CategoryListParams,
): UseQueryResult<CategoryList> {
  const { api } = useSessionManager();

  return useQuery({
    queryKey: [...CATEGORIES_KEY, 'list', params],
    queryFn: ({ signal }) => getCategories(api, params, signal),
    placeholderData: keepPreviousData,
    networkMode: 'always',
  });
}

/** Also after a failure, which can mean that the list is out of date. */
function useInvalidateCategories(): () => Promise<void> {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: CATEGORIES_KEY });
}

export function useCreateCategory(): UseMutationResult<Category, Error, CategoryCreate> {
  const { api } = useSessionManager();

  return useMutation({
    mutationFn: (input: CategoryCreate) => createCategory(api, input),
    onSettled: useInvalidateCategories(),
    networkMode: 'always',
  });
}

export function useUpdateCategory(): UseMutationResult<
  Category,
  Error,
  { id: string; changes: CategoryChanges }
> {
  const { api } = useSessionManager();

  return useMutation({
    mutationFn: ({ id, changes }: { id: string; changes: CategoryChanges }) =>
      updateCategory(api, id, changes),
    onSettled: useInvalidateCategories(),
    networkMode: 'always',
  });
}

export function useDeleteCategory(): UseMutationResult<unknown, Error, string> {
  const { api } = useSessionManager();

  return useMutation({
    mutationFn: (id: string) => deleteCategory(api, id),
    onSettled: useInvalidateCategories(),
    networkMode: 'always',
  });
}
