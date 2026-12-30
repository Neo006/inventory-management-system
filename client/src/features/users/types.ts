import type { Page } from '../../types/pagination';
import type { Role, SessionUser } from '../auth/types';

export type UserStatus = SessionUser['status'];

/** A user as the management endpoints return it (api-specification.md 12). */
export interface User extends SessionUser {
  createdAt: string;
}

export type UserList = Page<User>;

export interface UserListParams {
  page: number;
  /** Empty for no search. */
  search: string;
  status: UserStatus | undefined;
  role: Role | undefined;
}

export interface UserCreate {
  firstName: string;
  lastName: string;
  email: string;
  password: string;
  role: Role;
}

/** Role, status and password each have their own request. */
export type UserDetailsChanges = Partial<
  Pick<UserCreate, 'firstName' | 'lastName' | 'email'>
>;
