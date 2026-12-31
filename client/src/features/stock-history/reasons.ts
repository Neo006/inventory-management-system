import { STOCK_IN_REASONS, STOCK_OUT_REASONS } from '../stock/types';
import type { MovementReason, MovementType } from './types';

/** The reasons that a movement of a type can have; of either type if none is given. */
export function reasonsFor(type: MovementType | undefined): readonly MovementReason[] {
  if (type === 'IN') {
    return STOCK_IN_REASONS;
  }
  if (type === 'OUT') {
    return STOCK_OUT_REASONS;
  }
  return [...new Set([...STOCK_IN_REASONS, ...STOCK_OUT_REASONS])];
}
