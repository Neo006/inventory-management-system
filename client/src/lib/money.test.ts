import { describe, expect, it } from 'vitest';

import { formatMoney } from './money';

describe('formatMoney', () => {
  it.each([
    ['0', '0.00 AMD'],
    ['5.5', '5.50 AMD'],
    ['1250000.00', '1,250,000.00 AMD'],
    // Beyond what a floating-point number holds exactly.
    ['90071992547409.93', '90,071,992,547,409.93 AMD'],
  ])('formats %s without changing a digit', (amount, expected) => {
    expect(formatMoney(amount, 'en')).toBe(expected);
  });

  it('uses the separators of the language', () => {
    expect(formatMoney('1234567.89', 'ru')).toMatch(/^1\s234\s567,89 AMD$/);
  });

  it('shows anything else as it is', () => {
    expect(formatMoney('n/a', 'en')).toBe('n/a');
  });
});
