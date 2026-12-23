import { RequestHandler } from 'express';
import { z } from 'zod';
import { AppError } from '../utils/appError';

/** Replaces the body with the parsed result, so controllers only see validated input. */
export function validateBody(schema: z.ZodType): RequestHandler {
  return (req, _res, next) => {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      const details = parsed.error.issues.map((issue) => ({
        field: issue.path.join('.'),
        message: issue.message,
      }));
      next(new AppError(400, 'VALIDATION_ERROR', 'Invalid request data.', details));
      return;
    }
    req.body = parsed.data;
    next();
  };
}
