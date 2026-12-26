export interface ApiErrorDetail {
  /** Dot-separated path of the invalid value; empty for the input as a whole. */
  field: string;
  message: string;
}

/**
 * The error for a request that did not return data. `code` is the server's error code,
 * or one of these when the server's error format is not available:
 *
 * - `NETWORK_ERROR` (status 0): the request or the reading of its response failed.
 * - `TIMEOUT` (status 0): an `/auth` request was given up on; the server may still
 *   process it.
 * - `INVALID_RESPONSE`: the response was not in the documented format.
 *
 * The session lock uses it too (status 0): `LOCK_UNAVAILABLE`, `LOCK_TIMEOUT` and
 * `LOCK_LOST`. The request concerned was not sent.
 *
 * Not everything a request can throw is wrapped. A cancellation through the caller's
 * `signal` is passed on as its abort reason (by default an `AbortError`), and an error
 * from preparing the request, such as a body that cannot be serialized, is thrown as
 * it is.
 *
 * `message` is for debugging only. The UI chooses its own text from `code`.
 */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: readonly ApiErrorDetail[];

  constructor(
    status: number,
    code: string,
    message: string,
    details: readonly ApiErrorDetail[] = [],
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}
