import { RequestHandler } from 'express';
import { z } from 'zod';
import { validationError } from './validationError';

/** Replaces the body with the parsed result, so controllers only see validated input. */
export function validateBody(schema: z.ZodType): RequestHandler {
  return (req, _res, next) => {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      next(validationError(parsed.error));
      return;
    }
    req.body = parsed.data;
    next();
  };
}
