import { ApiError } from '../../lib/api/apiError';

const ERRORS = {
  RESOURCE_NOT_FOUND: 'users.errors.notFound',
  INVALID_OPERATION: 'users.errors.notAllowed',
  DUPLICATE_RESOURCE: 'users.errors.emailTaken',
  FORBIDDEN: 'errors.forbidden',
  TOO_MANY_REQUESTS: 'errors.tooManyRequests',
  NETWORK_ERROR: 'errors.network',
  TIMEOUT: 'errors.timeout',
  LOCK_TIMEOUT: 'errors.sessionBusy',
  LOCK_LOST: 'errors.sessionBusy',
} as const;

export type UserErrorKey = (typeof ERRORS)[keyof typeof ERRORS] | 'errors.generic';

/** The translation key for a failed user request. */
export function userErrorKey(error: unknown): UserErrorKey {
  const code = error instanceof ApiError ? error.code : '';
  return Object.prototype.hasOwnProperty.call(ERRORS, code)
    ? ERRORS[code as keyof typeof ERRORS]
    : 'errors.generic';
}

/** Nothing left to change, or no longer allowed to: the form is of no more use. */
export function endsForm(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    (error.code === 'RESOURCE_NOT_FOUND' || error.code === 'FORBIDDEN')
  );
}
