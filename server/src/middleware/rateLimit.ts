import { isIPv6 } from 'node:net';
import { RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import { env } from '../config/env';
import { AppError } from '../utils/appError';

interface AuthRateLimitOptions {
  /** Requests allowed per window. */
  limit: number;
  /** Count only failed requests, so normal use does not exhaust the limit. */
  skipSuccessfulRequests?: boolean;
}

/**
 * An IPv6 client usually controls a whole /64, so those addresses share one counter.
 * IPv4, including its IPv6-mapped form, is counted per address.
 */
export function rateLimitKey(ip: string): string {
  if (!isIPv6(ip) || ip.includes('.')) return ip;
  const [head = '', tail = ''] = (ip.split('%')[0] ?? '').split('::');
  const start = head === '' ? [] : head.split(':');
  const end = tail === '' ? [] : tail.split(':');
  const zeros = Array<string>(8 - start.length - end.length).fill('0');
  const prefix = [...start, ...zeros, ...end]
    .slice(0, 4)
    .map((group) => Number.parseInt(group, 16).toString(16));
  return `${prefix.join(':')}::/64`;
}

/** Each call keeps its own in-memory, per-client counter. */
export function createAuthRateLimit(options: AuthRateLimitOptions): RequestHandler {
  return rateLimit({
    windowMs: env.RATE_LIMIT_WINDOW_MS,
    limit: options.limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skipSuccessfulRequests: options.skipSuccessfulRequests ?? false,
    keyGenerator: (req) => rateLimitKey(req.ip ?? ''),
    handler: (_req, _res, next) => {
      next(new AppError(429, 'TOO_MANY_REQUESTS', 'Too many requests. Try again later.'));
    },
  });
}
