import { z } from 'zod';

import { limitedText, MAX_NOTES_LENGTH } from '../stock/stockFields';
import { reasonsFor } from './reasons';
import type { MovementReason, MovementType } from './types';

/**
 * The reasons of a correction: those of its own direction. Initial stock is left out, as
 * a product with a movement to correct can no longer receive it.
 */
export const correctionReasons = (type: MovementType): readonly MovementReason[] =>
  reasonsFor(type).filter((reason) => reason !== 'INITIAL_STOCK');

// The server's rules (api-specification.md 11.1). Messages are translation keys.
export const correctionSchema = (type: MovementType) =>
  z.object({
    reason: z.string().transform((value, context): MovementReason => {
      const reason = correctionReasons(type).find((item) => item === value);
      if (!reason) {
        context.addIssue({
          code: 'custom',
          message: 'stockHistory.correction.errors.reasonRequired',
        });
        return z.NEVER;
      }
      return reason;
    }),
    notes: limitedText(MAX_NOTES_LENGTH, 'stockHistory.correction.errors.notesTooLong'),
  });

export type CorrectionInput = z.input<ReturnType<typeof correctionSchema>>;
export type CorrectionValues = z.output<ReturnType<typeof correctionSchema>>;
