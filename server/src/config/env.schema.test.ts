import { describe, expect, it } from 'vitest';
import { envSchema } from './env.schema';

const SECRET = 'k3J9xQm2Lp7RzT4vWc8NhB6yDf1GsA5u';

const base = {
  NODE_ENV: 'development',
  DATABASE_URL: 'postgresql://user:password@localhost:5432/ims',
  JWT_ACCESS_SECRET: SECRET,
};

const production = { ...base, NODE_ENV: 'production', CLIENT_URL: 'https://ims.test' };

function failedFields(input: Record<string, string | undefined>): string[] {
  const result = envSchema.safeParse(input);
  return result.success ? [] : result.error.issues.map((issue) => String(issue.path[0]));
}

describe('envSchema', () => {
  it('applies the documented defaults', () => {
    expect(envSchema.parse(base)).toMatchObject({
      PORT: 5000,
      CLIENT_URL: 'http://localhost:5173',
      ACCESS_TOKEN_EXPIRES_IN: '15m',
      REFRESH_TOKEN_EXPIRES_IN: '7d',
      BCRYPT_SALT_ROUNDS: 12,
    });
  });

  it('accepts a valid production configuration', () => {
    expect(envSchema.parse(production).CLIENT_URL).toBe('https://ims.test');
  });

  it.each([undefined, '', 'prod', 'Production'])('rejects NODE_ENV %j', (NODE_ENV) => {
    expect(failedFields({ ...base, NODE_ENV })).toContain('NODE_ENV');
  });

  it.each(['DATABASE_URL', 'JWT_ACCESS_SECRET'])('requires %s', (field) => {
    expect(failedFields({ ...base, [field]: undefined })).toContain(field);
  });

  it.each([
    ['empty', ''],
    ['short', SECRET.slice(0, 31)],
    ['the formerly published example', 'your-super-secret-jwt-access-key-min-32-chars'],
    ['a change-me placeholder', 'changeme-changeme-changeme-changeme'],
    ['repeated characters', 'a'.repeat(64)],
  ])('rejects a JWT secret that is %s', (_label, JWT_ACCESS_SECRET) => {
    expect(failedFields({ ...base, JWT_ACCESS_SECRET })).toContain('JWT_ACCESS_SECRET');
  });

  it('rejects a test-only secret in production but not under test', () => {
    const JWT_ACCESS_SECRET = 'vitest-only-Qm7xL2pRk9TzWc4HnB6yJd3F';
    expect(failedFields({ ...production, JWT_ACCESS_SECRET })).toContain('JWT_ACCESS_SECRET');
    expect(failedFields({ ...base, NODE_ENV: 'test', JWT_ACCESS_SECRET })).toEqual([]);
  });

  it('does not echo a rejected secret in the error', () => {
    const result = envSchema.safeParse({ ...base, JWT_ACCESS_SECRET: 'hunter2-hunter2' });
    expect(result.success).toBe(false);
    expect(JSON.stringify(result.error?.flatten())).not.toContain('hunter2');
  });

  it('trims a trailing slash from CLIENT_URL', () => {
    const parsed = envSchema.parse({ ...base, CLIENT_URL: 'http://localhost:3000/' });
    expect(parsed.CLIENT_URL).toBe('http://localhost:3000');
  });

  it.each([
    '',
    '*',
    'localhost:5173',
    'ftp://ims.test',
    'https://*.ims.test',
    'https://ims.test/app',
    'https://ims.test?a=1',
    'https://user:pass@ims.test',
  ])('rejects CLIENT_URL %j', (CLIENT_URL) => {
    expect(failedFields({ ...base, CLIENT_URL })).toContain('CLIENT_URL');
  });

  it.each([undefined, 'http://ims.test'])('rejects CLIENT_URL %j in production', (CLIENT_URL) => {
    expect(failedFields({ ...production, CLIENT_URL })).toContain('CLIENT_URL');
  });

  it.each(['', '0m', '15', '15 minutes', '-5m', '2h', '1d'])(
    'rejects access token lifetime %j',
    (ACCESS_TOKEN_EXPIRES_IN) => {
      expect(failedFields({ ...base, ACCESS_TOKEN_EXPIRES_IN })).toContain(
        'ACCESS_TOKEN_EXPIRES_IN',
      );
    },
  );

  it.each(['forever', '31d', '10m', '15m'])(
    'rejects refresh token lifetime %j',
    (REFRESH_TOKEN_EXPIRES_IN) => {
      expect(failedFields({ ...base, REFRESH_TOKEN_EXPIRES_IN })).toContain(
        'REFRESH_TOKEN_EXPIRES_IN',
      );
    },
  );

  it.each([
    ['PORT', '1'],
    ['PORT', '65535'],
    ['BCRYPT_SALT_ROUNDS', '10'],
    ['BCRYPT_SALT_ROUNDS', '15'],
    ['RATE_LIMIT_WINDOW_MS', '1'],
    ['RATE_LIMIT_WINDOW_MS', '2147483647'],
    ['RATE_LIMIT_MAX_REQUESTS', '1'],
  ])('accepts the boundary %s=%s', (field, value) => {
    expect(envSchema.parse({ ...base, [field]: value })).toMatchObject({ [field]: Number(value) });
  });

  it.each([
    ['PORT', ''],
    ['PORT', '0'],
    ['PORT', '-1'],
    ['PORT', '65536'],
    ['PORT', '80.5'],
    ['PORT', 'http'],
    ['BCRYPT_SALT_ROUNDS', ''],
    ['BCRYPT_SALT_ROUNDS', '9'],
    ['BCRYPT_SALT_ROUNDS', '16'],
    ['BCRYPT_SALT_ROUNDS', '10.5'],
    ['RATE_LIMIT_WINDOW_MS', '0'],
    ['RATE_LIMIT_WINDOW_MS', '-1'],
    ['RATE_LIMIT_WINDOW_MS', '1.5'],
    ['RATE_LIMIT_WINDOW_MS', '2147483648'],
    ['RATE_LIMIT_WINDOW_MS', '15m'],
    ['RATE_LIMIT_MAX_REQUESTS', '0'],
  ])('rejects %s=%j', (field, value) => {
    expect(failedFields({ ...base, [field]: value })).toContain(field);
  });

  it.each([
    { ACCESS_TOKEN_EXPIRES_IN: '1h' },
    { REFRESH_TOKEN_EXPIRES_IN: '30d' },
    { ACCESS_TOKEN_EXPIRES_IN: '15m', REFRESH_TOKEN_EXPIRES_IN: '901s' },
  ])('accepts the token lifetime limit %j', (lifetimes) => {
    expect(failedFields({ ...base, ...lifetimes })).toEqual([]);
  });

  it('rejects an access token lifetime one second over an hour', () => {
    expect(failedFields({ ...base, ACCESS_TOKEN_EXPIRES_IN: '3601s' })).toContain(
      'ACCESS_TOKEN_EXPIRES_IN',
    );
  });

  it.each(['1.5', 'many'])('rejects RATE_LIMIT_MAX_REQUESTS=%s', (value) => {
    expect(failedFields({ ...base, RATE_LIMIT_MAX_REQUESTS: value })).toContain(
      'RATE_LIMIT_MAX_REQUESTS',
    );
  });

  it('accepts a JWT secret of 32 characters with 8 distinct ones', () => {
    expect(failedFields({ ...base, JWT_ACCESS_SECRET: 'abcdefgh'.repeat(4) })).toEqual([]);
  });

  it('rejects a JWT secret with only 7 distinct characters', () => {
    const JWT_ACCESS_SECRET = 'abcdefg'.repeat(5);
    expect(failedFields({ ...base, JWT_ACCESS_SECRET })).toContain('JWT_ACCESS_SECRET');
  });

  it.each([
    'postgres://user:password@localhost:5432/ims',
    'postgresql://user:p%40ss@db.internal/ims?schema=public&sslmode=require',
    'postgresql://user:password@localhost/ims?host=/var/run/postgresql',
  ])('accepts DATABASE_URL %s', (DATABASE_URL) => {
    expect(failedFields({ ...base, DATABASE_URL })).toEqual([]);
  });

  it.each(['', 'localhost:5432/ims', 'postgresql:ims', 'http://localhost/ims', 'postgresqlx://h/db'])(
    'rejects DATABASE_URL %j',
    (DATABASE_URL) => {
      expect(failedFields({ ...base, DATABASE_URL })).toContain('DATABASE_URL');
    },
  );
});
