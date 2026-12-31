import type { ApiClient } from '../../../lib/api/apiClient';
import type { Role } from '../../auth/types';
import type {
  User,
  UserCreate,
  UserDetailsChanges,
  UserList,
  UserListParams,
  UserStatus,
} from '../types';

export const PAGE_SIZE = 20;

const userPath = (id: string): `/${string}` => `/users/${encodeURIComponent(id)}`;

export function getUsers(
  api: ApiClient,
  { page, search, status, role }: UserListParams,
  signal: AbortSignal,
): Promise<UserList> {
  return api.get('/users', {
    query: { page, limit: PAGE_SIZE, search: search || undefined, role, status },
    signal,
  });
}

export function getUser(api: ApiClient, id: string, signal: AbortSignal): Promise<User> {
  return api.get(userPath(id), { signal });
}

/** The response has no `createdAt`. */
export function createUser(api: ApiClient, input: UserCreate): Promise<unknown> {
  return api.post('/users', input);
}

export function updateUser(
  api: ApiClient,
  id: string,
  changes: UserDetailsChanges,
): Promise<User> {
  return api.patch(userPath(id), changes);
}

export function updateUserRole(api: ApiClient, id: string, role: Role): Promise<User> {
  return api.patch(`${userPath(id)}/role`, { role });
}

export function updateUserStatus(
  api: ApiClient,
  id: string,
  status: UserStatus,
): Promise<User> {
  return api.patch(`${userPath(id)}/status`, { status });
}

export function resetUserPassword(
  api: ApiClient,
  id: string,
  password: string,
): Promise<User> {
  return api.patch(`${userPath(id)}/password`, { password });
}
