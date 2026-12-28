import { describe, expect, it } from 'vitest';

import { stockStatus } from './stockStatus';

describe('stockStatus', () => {
  it.each([
    [0, 0, 'OUT_OF_STOCK'],
    [0, 5, 'OUT_OF_STOCK'],
    [1, 0, 'IN_STOCK'],
    [5, 5, 'LOW_STOCK'],
    [6, 5, 'IN_STOCK'],
  ])('with %i of a minimum of %i is %s', (quantity, minimumStock, expected) => {
    expect(stockStatus({ quantity, minimumStock })).toBe(expected);
  });
});
