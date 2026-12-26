export interface ApiErrorDetail {
  /** Dot-separated path of the invalid value; empty for the input as a whole. */
  field: string;
  message: string;
}

/**
 * Every failed request is reported as an `ApiError`. `code` is the server's error code,
 * or one of these when the server's error format is not available:
 *
 * - `NETWORK_ERROR` (status 0): no response was received.
 * - `TIMEOUT` (status 0): the request was given up on; the server may still process it.
 * - `INVALID_RESPONSE`: the response was not in the documented format.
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
