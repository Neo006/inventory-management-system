import type { UserRole, UserStatus } from '@prisma/client';

/** The only user fields that may leave the API. */
export interface PublicUser {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  role: UserRole;
  status: UserStatus;
}

export interface SessionTokens {
  accessToken: string;
  refreshToken: string;
}
