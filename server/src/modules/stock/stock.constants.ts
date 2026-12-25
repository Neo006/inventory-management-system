/** The largest value of a PostgreSQL INTEGER, the type of balances and quantities. */
export const MAX_STOCK_QUANTITY = 2_147_483_647;

export const MAX_NOTES_LENGTH = 2000;

export const STOCK_IN_REASONS = [
  'PURCHASE',
  'CUSTOMER_RETURN',
  'INITIAL_STOCK',
  'MANUAL_ADDITION',
  'OTHER',
] as const;

export const STOCK_OUT_REASONS = ['DAMAGED', 'EXPIRED', 'LOST', 'INTERNAL_USE', 'OTHER'] as const;
