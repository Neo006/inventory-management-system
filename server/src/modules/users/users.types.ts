import type { PublicUser } from '../auth/auth.types';

/** A user as the management endpoints return it. */
export interface UserDetails extends PublicUser {
  createdAt: Date;
}

export interface UserList {
  items: UserDetails[];
  pagination: {
    page: number;
    limit: number;
    totalItems: number;
    totalPages: number;
  };
}
