import { ApiError } from '../../lib/api/apiError';

const ERRORS = {
  RESOURCE_NOT_FOUND: 'suppliers.errors.notFound',
  RESOURCE_IN_USE: 'suppliers.errors.inUse',
  FORBIDDEN: 'errors.forbidden',
  TOO_MANY_REQUESTS: 'errors.tooManyRequests',
  NETWORK_ERROR: 'errors.network',
  TIMEOUT: 'errors.timeout',
  LOCK_TIMEOUT: 'errors.sessionBusy',
  LOCK_LOST: 'errors.sessionBusy',
} as const;

export type SupplierErrorKey = (typeof ERRORS)[keyof typeof ERRORS] | 'errors.generic';

/** The translation key for a failed supplier request. */
export function supplierErrorKey(error: unknown): SupplierErrorKey {
  const code = error instanceof ApiError ? error.code : '';
  return Object.prototype.hasOwnProperty.call(ERRORS, code)
    ? ERRORS[code as keyof typeof ERRORS]
    : 'errors.generic';
}
