import { z } from 'zod';
import { langSchema, listQueryShape } from '../../utils/schemas';

export const emptyQuerySchema = z.strictObject({});

export const productListQuerySchema = z.strictObject({
  page: listQueryShape.page,
  limit: listQueryShape.limit,
  lang: langSchema,
});

export const recentMovementsQuerySchema = z.strictObject({
  limit: listQueryShape.limit.removeDefault().default(10),
});

/** A calendar date, read as a UTC day. */
const date = z.iso.date('Must be a date in YYYY-MM-DD format');

export const stockStatisticsQuerySchema = z
  .strictObject({ from: date.optional(), to: date.optional() })
  // Each end defaults on its own to that of the current UTC month.
  .transform(({ from, to }) => {
    const now = new Date();
    const dayOfMonth = (monthOffset: number, day: number): string =>
      new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + monthOffset, day))
        .toISOString()
        .slice(0, 10);
    // Day 0 of the next month is the last day of this one.
    return { from: from ?? dayOfMonth(0, 1), to: to ?? dayOfMonth(1, 0) };
  })
  // Both are YYYY-MM-DD, so their text order is their date order.
  .refine(({ from, to }) => from <= to, { path: ['to'], message: 'Must not be before from' });

export type ProductListQuery = z.infer<typeof productListQuerySchema>;
export type RecentMovementsQuery = z.infer<typeof recentMovementsQuerySchema>;
export type StockStatisticsQuery = z.infer<typeof stockStatisticsQuerySchema>;
