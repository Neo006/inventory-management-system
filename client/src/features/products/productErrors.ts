import { ApiError } from '../../lib/api/apiError';

const ERRORS = {
  RESOURCE_NOT_FOUND: 'products.errors.notFound',
  DUPLICATE_RESOURCE: 'products.errors.duplicateSku',
  INVALID_OPERATION: 'products.errors.inactiveReference',
  FORBIDDEN: 'errors.forbidden',
  TOO_MANY_REQUESTS: 'errors.tooManyRequests',
  NETWORK_ERROR: 'errors.network',
  TIMEOUT: 'errors.timeout',
  LOCK_TIMEOUT: 'errors.sessionBusy',
  LOCK_LOST: 'errors.sessionBusy',
} as const;

export type ProductErrorKey = (typeof ERRORS)[keyof typeof ERRORS] | 'errors.generic';

/** The translation key for a failed product request. */
export function productErrorKey(error: unknown): ProductErrorKey {
  const code = error instanceof ApiError ? error.code : '';
  return Object.prototype.hasOwnProperty.call(ERRORS, code)
    ? ERRORS[code as keyof typeof ERRORS]
    : 'errors.generic';
}
