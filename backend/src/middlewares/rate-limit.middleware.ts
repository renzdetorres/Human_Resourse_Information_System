import { NextFunction, Request, Response } from 'express';
import { env } from '../config/environment';
import { TooManyRequestsError } from '../utils';

export interface RateLimitOptions {
  windowMs: number;
  max: number;
  message?: string;
  skipInTest?: boolean;
  keyGenerator?: (req: Request) => string;
}

interface BucketEntry {
  count: number;
  resetAt: number;
}

/**
 * Lightweight sliding/fixed-window in-memory rate limiter for Express routes
 * (e.g. protecting `/auth/login` and `/auth/refresh` from brute-force attempts).
 */
export function createRateLimiter(options: RateLimitOptions) {
  const buckets = new Map<string, BucketEntry>();
  const skipInTest = options.skipInTest ?? true;

  return (req: Request, res: Response, next: NextFunction): void => {
    if (skipInTest && env.NODE_ENV === 'test') {
      next();
      return;
    }

    const now = Date.now();
    // Periodic lightweight cleanup to avoid unbounded memory growth
    if (buckets.size > 5000) {
      for (const [k, entry] of buckets.entries()) {
        if (entry.resetAt <= now) buckets.delete(k);
      }
    }

    const key = options.keyGenerator
      ? options.keyGenerator(req)
      : req.ip || req.socket.remoteAddress || 'unknown';

    const existing = buckets.get(key);
    if (!existing || existing.resetAt <= now) {
      buckets.set(key, { count: 1, resetAt: now + options.windowMs });
      res.setHeader('X-RateLimit-Limit', String(options.max));
      res.setHeader('X-RateLimit-Remaining', String(Math.max(0, options.max - 1)));
      next();
      return;
    }

    existing.count += 1;
    const remaining = Math.max(0, options.max - existing.count);
    res.setHeader('X-RateLimit-Limit', String(options.max));
    res.setHeader('X-RateLimit-Remaining', String(remaining));

    if (existing.count > options.max) {
      const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      next(new TooManyRequestsError(options.message));
      return;
    }

    next();
  };
}

/**
 * Default rate limiter for authentication endpoints (20 attempts per 15 minutes per IP).
 */
export const authRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: 'Too many authentication attempts. Please try again later.',
});
