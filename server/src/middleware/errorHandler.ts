import { NextFunction, Request, Response } from 'express';
import { AppError } from '../utils/appError';
import { logError } from '../utils/logError';

export function notFoundHandler(_req: Request, res: Response): void {
  res.status(404).json({
    success: false,
    error: { code: 'RESOURCE_NOT_FOUND', message: 'Route not found' },
  });
}

/** Errors the body parser raises because of the request, with the status each one carries. */
const BODY_PARSER_ERRORS: ReadonlyMap<unknown, number> = new Map([
  ['entity.parse.failed', 400],
  ['request.aborted', 400],
  ['request.size.invalid', 400],
  ['entity.too.large', 413],
  ['charset.unsupported', 415],
  ['encoding.unsupported', 415],
]);

/** zlib, zstd and Brotli codes for a corrupt or truncated compressed body. */
const DECOMPRESSION_CODE = /^(Z_|ZSTD_error_|ERR_BROTLI_|ERR__ERROR_)/;

/**
 * Status of a recognised client error raised while reading a request, or null for
 * anything else, which is treated as a server fault.
 */
function clientErrorStatus(error: unknown): number | null {
  if (typeof error !== 'object' || error === null) return null;
  const { type, code, status } = error as { type?: unknown; code?: unknown; status?: unknown };
  if (typeof status !== 'number') return null;

  if (BODY_PARSER_ERRORS.get(type) === status) return status;

  // The body parser marks decompression failures, and the router undecodable URL
  // parameters, with status 400.
  const isDecompressionError = typeof code === 'string' && DECOMPRESSION_CODE.test(code);
  return status === 400 && (isDecompressionError || error instanceof URIError) ? status : null;
}

export function sendInvalidRequest(res: Response, status: number): void {
  res.status(status).json({
    success: false,
    error: { code: 'VALIDATION_ERROR', message: 'Invalid request' },
  });
}

export function errorHandler(
  error: unknown,
  req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (error instanceof AppError && !res.headersSent) {
    const { status, code, message, details } = error;
    res.status(status).json({
      success: false,
      error: { code, message, ...(details && { details }) },
    });
    return;
  }

  const clientStatus = clientErrorStatus(error);

  if (clientStatus === null || res.headersSent) {
    logError('Unhandled error:', error, { method: req.method, path: req.path });
  }

  // Express's default handler would print the full error, so close the connection here.
  if (res.headersSent) {
    res.destroy();
    return;
  }

  if (clientStatus !== null) {
    sendInvalidRequest(res, clientStatus);
    return;
  }

  res.status(500).json({
    success: false,
    error: { code: 'INTERNAL_SERVER_ERROR', message: 'Internal server error' },
  });
}
