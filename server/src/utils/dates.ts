const DAY_MS = 24 * 60 * 60 * 1000;

/** The first instant of a YYYY-MM-DD calendar date, read as a UTC day. */
export const startOfUtcDay = (date: string): Date => new Date(`${date}T00:00:00.000Z`);

/** Where the day ends, or undefined after 9999-12-31: Prisma cannot send a year of five digits. */
export function startOfNextUtcDay(date: string): Date | undefined {
  const next = new Date(startOfUtcDay(date).getTime() + DAY_MS);
  return next.getUTCFullYear() > 9999 ? undefined : next;
}
