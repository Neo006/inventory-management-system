import { RequestHandler } from 'express';
import { z } from 'zod';
import { validationError } from './validationError';

// Express 5 makes req.query read-only, so parsed values are handed on in res.locals.
function validatePart(part: 'params' | 'query', schema: z.ZodType): RequestHandler {
  return (req, res, next) => {
    const parsed = schema.safeParse(req[part]);
    if (!parsed.success) {
      next(validationError(parsed.error));
      return;
    }
    res.locals[part] = parsed.data;
    next();
  };
}

export const validateParams = (schema: z.ZodType): RequestHandler => validatePart('params', schema);

export const validateQuery = (schema: z.ZodType): RequestHandler => validatePart('query', schema);
