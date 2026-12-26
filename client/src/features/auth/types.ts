export type Role = 'ADMIN' | 'MANAGER' | 'EMPLOYEE';

/** The user as returned by `/auth/login` and `/auth/me`. */
export interface SessionUser {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  role: Role;
  status: 'ACTIVE' | 'INACTIVE';
}
