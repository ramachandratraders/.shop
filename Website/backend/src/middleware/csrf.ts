import type { NextFunction, Request, Response } from 'express';
import { allowedOrigins, isProd } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Parse an Origin/Referer header into a scheme://host:port origin.
 * Returns null for missing or malformed values ("null" from sandboxed iframes
 * is deliberately not treated as an origin).
 */
function parseOrigin(value: string | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.origin;
  } catch {
    return null;
  }
}

function isSameHost(origin: string, req: Request): boolean {
  const forwarded = String(req.headers['x-forwarded-proto'] ?? '')
    .split(',')[0]
    .trim();
  const protocol = forwarded || req.protocol;
  return origin === `${protocol}://${req.get('host')}`;
}

function isDevLocalhost(origin: string): boolean {
  return /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
}

/**
 * CSRF protection for cookie-authenticated state changes.
 *
 * The production cookie is SameSite=None (the API and web app live on different
 * sites), so browsers attach it to cross-site requests too. CORS only stops a
 * malicious page from *reading* the response; it does not stop the request from
 * being executed. Checking Origin/Referer here makes a cross-site form/fetch
 * fail before any handler runs, while non-browser clients (mobile app with a
 * Bearer token, Razorpay/carrier webhooks, curl) send neither header and pass.
 */
export function originGuard(req: Request, _res: Response, next: NextFunction): void {
  if (SAFE_METHODS.has(req.method)) return next();

  const origin = parseOrigin(req.get('origin')) ?? parseOrigin(req.get('referer'));
  if (!origin) return next();

  if (isSameHost(origin, req)) return next();
  if (allowedOrigins.includes(origin)) return next();
  if (!isProd && isDevLocalhost(origin)) return next();

  throw new ApiError(403, 'Request blocked: origin not allowed.');
}
