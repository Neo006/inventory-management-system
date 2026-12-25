export type ErrorCode =
  | 'VALIDATION_ERROR'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'ACCOUNT_INACTIVE'
  | 'RESOURCE_NOT_FOUND'
  | 'DUPLICATE_RESOURCE'
  | 'INVALID_OPERATION'
  | 'RESOURCE_IN_USE'
  | 'INSUFFICIENT_STOCK'
  | 'TOO_MANY_REQUESTS';

export interface ErrorDetail {
  field: string;
  message: string;
}

/** An expected failure whose code and message are safe to return to the client. */
export class AppError extends Error {
  constructor(
    readonly status: number,
    readonly code: ErrorCode,
    message: string,
    readonly details?: ErrorDetail[],
  ) {
    super(message);
    this.name = 'AppError';
  }
}
