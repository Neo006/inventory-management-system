import { ApiError } from '../../lib/api/apiError';

const ERRORS = {
  FORBIDDEN: 'errors.forbidden',
  TOO_MANY_REQUESTS: 'errors.tooManyRequests',
  NETWORK_ERROR: 'errors.network',
  TIMEOUT: 'errors.timeout',
  LOCK_TIMEOUT: 'errors.sessionBusy',
  LOCK_LOST: 'errors.sessionBusy',
} as const;

export type StockErrorKey = (typeof ERRORS)[keyof typeof ERRORS] | 'errors.generic';

/** The translation key for a failed stock request. */
export function stockErrorKey(error: unknown): StockErrorKey {
  const code = error instanceof ApiError ? error.code : '';
  return Object.prototype.hasOwnProperty.call(ERRORS, code)
    ? ERRORS[code as keyof typeof ERRORS]
    : 'errors.generic';
}

/**
 * Whether a failed write may still have been carried out: no answer arrived, the answer
 * could not be read, or the server failed. Anything else is a refusal.
 */
export function isOutcomeUnknown(error: unknown): boolean {
  return (
    !(error instanceof ApiError) ||
    error.code === 'NETWORK_ERROR' ||
    error.code === 'TIMEOUT' ||
    error.code === 'INVALID_RESPONSE' ||
    error.status >= 500
  );
}
