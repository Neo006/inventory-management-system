import { ApiError } from '../../lib/api/apiError';

const ERRORS = {
  RESOURCE_NOT_FOUND: 'categories.errors.notFound',
  RESOURCE_IN_USE: 'categories.errors.inUse',
  DUPLICATE_RESOURCE: 'categories.errors.duplicate',
  FORBIDDEN: 'errors.forbidden',
  TOO_MANY_REQUESTS: 'errors.tooManyRequests',
  NETWORK_ERROR: 'errors.network',
  TIMEOUT: 'errors.timeout',
  LOCK_TIMEOUT: 'errors.sessionBusy',
  LOCK_LOST: 'errors.sessionBusy',
} as const;

export type CategoryErrorKey = (typeof ERRORS)[keyof typeof ERRORS] | 'errors.generic';

/** The translation key for a failed category request. */
export function categoryErrorKey(error: unknown): CategoryErrorKey {
  const code = error instanceof ApiError ? error.code : '';
  return Object.prototype.hasOwnProperty.call(ERRORS, code)
    ? ERRORS[code as keyof typeof ERRORS]
    : 'errors.generic';
}
