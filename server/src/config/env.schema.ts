import { z } from 'zod';

export type Duration = `${number}${'s' | 'm' | 'h' | 'd'}`;

const SECONDS_PER_UNIT = { s: 1, m: 60, h: 3600, d: 86400 } as const;
const MAX_ACCESS_TOKEN_SECONDS = 3600;
const MAX_REFRESH_TOKEN_SECONDS = 30 * 86400;
const MIN_SECRET_DISTINCT_CHARS = 8;
const PLACEHOLDER_SECRET = /your[-_ ]|change[-_ ]?me|super[-_ ]?secret|placeholder|example/i;
const TEST_ONLY_SECRET = /vitest|test[-_]?only/i;
// Longer delays overflow Node's timers, which would reset the rate limit window every millisecond.
const MAX_TIMER_DELAY_MS = 2_147_483_647;
const DEVELOPMENT_CLIENT_URL = 'http://localhost:5173';

export function toSeconds(value: string): number | null {
  const match = /^([1-9]\d*)([smhd])$/.exec(value);
  if (!match) return null;
  return Number(match[1]) * SECONDS_PER_UNIT[match[2] as keyof typeof SECONDS_PER_UNIT];
}

function tokenLifetime(defaultValue: Duration, maxSeconds: number, maxLabel: Duration) {
  return z
    .custom<Duration>(
      (value) => {
        if (typeof value !== 'string') return false;
        const seconds = toSeconds(value);
        return seconds !== null && seconds <= maxSeconds;
      },
      { message: `Use a positive duration such as 15m or 7d, at most ${maxLabel}` },
    )
    .default(defaultValue);
}

/** A bare http(s) origin, normalised so that it matches the browser's Origin header. */
const originUrl = z.string().transform((value, ctx) => {
  const url = URL.canParse(value) ? new URL(value) : null;
  const isBareOrigin =
    url !== null &&
    (url.protocol === 'http:' || url.protocol === 'https:') &&
    !url.hostname.includes('*') &&
    url.username === '' &&
    url.password === '' &&
    url.pathname === '/' &&
    url.search === '' &&
    url.hash === '';

  if (!isBareOrigin) {
    ctx.addIssue({
      code: 'custom',
      message: 'Must be a single http(s) origin, for example https://app.example.com',
    });
    return z.NEVER;
  }
  return url.origin;
});

const jwtSecret = z
  .string()
  .min(32, 'Must be at least 32 characters')
  .refine((value) => !PLACEHOLDER_SECRET.test(value), 'Must not be a placeholder value')
  .refine(
    (value) => new Set(value).size >= MIN_SECRET_DISTINCT_CHARS,
    'Must be a randomly generated value',
  );

export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'production', 'test']),
    PORT: z.coerce.number().int().positive().max(65535).default(5000),
    DATABASE_URL: z
      .string()
      .url()
      .regex(/^postgres(ql)?:\/\//, 'Must be a PostgreSQL connection string'),
    CLIENT_URL: originUrl.optional(),

    // Auth configuration
    JWT_ACCESS_SECRET: jwtSecret,
    ACCESS_TOKEN_EXPIRES_IN: tokenLifetime('15m', MAX_ACCESS_TOKEN_SECONDS, '1h'),
    REFRESH_TOKEN_EXPIRES_IN: tokenLifetime('7d', MAX_REFRESH_TOKEN_SECONDS, '30d'),
    BCRYPT_SALT_ROUNDS: z.coerce.number().int().min(10).max(15).default(12),

    // Rate limiting
    RATE_LIMIT_WINDOW_MS: z.coerce
      .number()
      .int()
      .positive()
      .max(MAX_TIMER_DELAY_MS)
      .default(900000), // 15 minutes
    RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().positive().default(100),
    LOGIN_RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().positive().default(10),

    // Number of reverse proxies in front of the server, whose X-Forwarded-For is trusted.
    TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(10).default(0),
  })
  .superRefine((value, ctx) => {
    if (value.NODE_ENV === 'production' && !value.CLIENT_URL?.startsWith('https://')) {
      ctx.addIssue({
        code: 'custom',
        path: ['CLIENT_URL'],
        message: 'Required in production and must use https',
      });
    }

    if (value.NODE_ENV === 'production' && TEST_ONLY_SECRET.test(value.JWT_ACCESS_SECRET)) {
      ctx.addIssue({
        code: 'custom',
        path: ['JWT_ACCESS_SECRET'],
        message: 'Must not be a test value in production',
      });
    }

    const access = toSeconds(value.ACCESS_TOKEN_EXPIRES_IN);
    const refresh = toSeconds(value.REFRESH_TOKEN_EXPIRES_IN);
    if (access !== null && refresh !== null && refresh <= access) {
      ctx.addIssue({
        code: 'custom',
        path: ['REFRESH_TOKEN_EXPIRES_IN'],
        message: 'Must be longer than ACCESS_TOKEN_EXPIRES_IN',
      });
    }
  })
  .transform((value) => ({
    ...value,
    CLIENT_URL: value.CLIENT_URL ?? DEVELOPMENT_CLIENT_URL,
  }));

export type Env = z.infer<typeof envSchema>;
