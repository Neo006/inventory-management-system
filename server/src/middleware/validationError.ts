import { z } from 'zod';
import { AppError } from '../utils/appError';

export function validationError(error: z.ZodError): AppError {
  const details = error.issues.map((issue) => ({
    field: issue.path.join('.'),
    message: issue.message,
  }));
  return new AppError(400, 'VALIDATION_ERROR', 'Invalid request data.', details);
}
