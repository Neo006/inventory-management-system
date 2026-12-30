import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';

import type { Role } from '../../auth/types';
import { useSessionManager } from '../../auth/session/sessionContext';
import {
  createUser,
  getUsers,
  resetUserPassword,
  updateUser,
  updateUserRole,
  updateUserStatus,
} from '../api/usersApi';
import type {
  User,
  UserCreate,
  UserDetailsChanges,
  UserList,
  UserListParams,
  UserStatus,
} from '../types';

const USERS_KEY = ['users'] as const;

// `networkMode: 'always'`: without a connection a request fails and says so. It is not
// held back and sent later.

export function useUserList(params: UserListParams): UseQueryResult<UserList> {
  const { api } = useSessionManager();

  return useQuery({
    queryKey: [...USERS_KEY, 'list', params],
    queryFn: ({ signal }) => getUsers(api, params, signal),
    placeholderData: keepPreviousData,
    networkMode: 'always',
  });
}

/**
 * Also after a failure, which can mean that the list is out of date. Stock history is
 * included, as it carries the names of users.
 */
function useInvalidateUsers(): () => Promise<unknown> {
  const queryClient = useQueryClient();
  return () =>
    Promise.all(
      [USERS_KEY, ['stockHistory']].map((queryKey) =>
        queryClient.invalidateQueries({ queryKey }),
      ),
    );
}

// `gcTime: 0` where the input holds a password: it is not kept once the form is gone.

export function useCreateUser(): UseMutationResult<unknown, Error, UserCreate> {
  const { api } = useSessionManager();

  return useMutation({
    mutationFn: (input: UserCreate) => createUser(api, input),
    onSettled: useInvalidateUsers(),
    networkMode: 'always',
    gcTime: 0,
  });
}

export function useUpdateUser(): UseMutationResult<
  User,
  Error,
  { id: string; changes: UserDetailsChanges }
> {
  const { api } = useSessionManager();

  return useMutation({
    mutationFn: ({ id, changes }: { id: string; changes: UserDetailsChanges }) =>
      updateUser(api, id, changes),
    onSettled: useInvalidateUsers(),
    networkMode: 'always',
  });
}

export function useUpdateUserRole(): UseMutationResult<
  User,
  Error,
  { id: string; role: Role }
> {
  const { api } = useSessionManager();

  return useMutation({
    mutationFn: ({ id, role }: { id: string; role: Role }) =>
      updateUserRole(api, id, role),
    onSettled: useInvalidateUsers(),
    networkMode: 'always',
  });
}

export function useUpdateUserStatus(): UseMutationResult<
  User,
  Error,
  { id: string; status: UserStatus }
> {
  const { api } = useSessionManager();

  return useMutation({
    mutationFn: ({ id, status }: { id: string; status: UserStatus }) =>
      updateUserStatus(api, id, status),
    onSettled: useInvalidateUsers(),
    networkMode: 'always',
  });
}

/** Changes nothing that is shown, so nothing is fetched again. */
export function useResetUserPassword(): UseMutationResult<
  User,
  Error,
  { id: string; password: string }
> {
  const { api } = useSessionManager();

  return useMutation({
    mutationFn: ({ id, password }: { id: string; password: string }) =>
      resetUserPassword(api, id, password),
    networkMode: 'always',
    gcTime: 0,
  });
}
