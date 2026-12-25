import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stockStatisticsQuerySchema } from './dashboard.schema';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const parse = (now: string, query: object = {}) => {
  vi.setSystemTime(new Date(now));
  return stockStatisticsQuerySchema.safeParse(query);
};

describe('stock statistics period', () => {
  it.each([
    ['2026-12-31T23:59:59.999Z', '2026-12-01', '2026-12-31'],
    ['2027-01-01T00:00:00.000Z', '2027-01-01', '2027-01-31'],
    ['2028-02-15T12:00:00.000Z', '2028-02-01', '2028-02-29'],
    // Already December where the offset says so, but still November in UTC.
    ['2026-12-01T01:00:00.000+04:00', '2026-11-01', '2026-11-30'],
  ])('defaults at %s to the UTC month', (now, from, to) => {
    expect(parse(now).data).toEqual({ from, to });
  });

  it('defaults each end on its own', () => {
    const now = '2026-11-15T00:00:00.000Z';

    expect(parse(now, { from: '2026-01-05' }).data).toEqual({
      from: '2026-01-05',
      to: '2026-11-30',
    });
    expect(parse(now, { to: '2026-11-02' }).data).toEqual({
      from: '2026-11-01',
      to: '2026-11-02',
    });
  });

  it('checks the order after applying the defaults', () => {
    const now = '2026-11-15T00:00:00.000Z';

    expect(parse(now, { from: '2026-12-01' }).success).toBe(false);
    expect(parse(now, { to: '2026-10-31' }).success).toBe(false);
    expect(parse(now, { from: '2026-12-01', to: '2026-12-01' }).success).toBe(true);
  });
});
