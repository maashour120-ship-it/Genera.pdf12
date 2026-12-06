import type { NextFunction, Request, Response } from 'express';

const CSP_DIRECTIVES = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval' blob: https://unpkg.com https://cdnjs.cloudflare.com https://cdn.jsdelivr.net",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  "img-src 'self' data: blob: https:",
  "worker-src 'self' blob:",
  "connect-src 'self' https://generativelanguage.googleapis.com https://aiplatform.googleapis.com blob: https://unpkg.com https://cdnjs.cloudflare.com https://cdn.jsdelivr.net https://*.googleapis.com https://*.firebaseio.com wss://*.firebaseio.com https://*.firebaseapp.com",
].join('; ');

const BLOCKED_PATHS = ['/.env', '/config', '/.git'];

interface RateLimitEntry {
  count: number;
  resetTime: number;
}

const rateLimitMap = new Map<string, RateLimitEntry>();

/**
 * Applies standard HTTP security headers to all responses.
 */
export function securityHeaders(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Content-Security-Policy', CSP_DIRECTIVES);
  res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  next();
}

/**
 * Blocks requests targeting sensitive dotfiles or configuration paths.
 */
export function blockSensitivePaths(req: Request, res: Response, next: NextFunction): void {
  if (BLOCKED_PATHS.some((blocked) => req.path.startsWith(blocked))) {
    res.status(403).json({ error: 'غير مسموح' });
    return;
  }
  next();
}

/**
 * Simple in-memory IP rate limiter for API routes.
 */
export function createRateLimiter(maxRequests = 30, windowMs = 60_000) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const forwarded = req.headers['x-forwarded-for']?.toString().split(',')[0]?.trim();
    const ip = forwarded || req.socket.remoteAddress || 'unknown';
    const now = Date.now();

    const entry = rateLimitMap.get(ip) ?? { count: 0, resetTime: now + windowMs };
    if (now > entry.resetTime) {
      entry.count = 0;
      entry.resetTime = now + windowMs;
    }

    entry.count += 1;
    rateLimitMap.set(ip, entry);

    if (rateLimitMap.size > 10_000) {
      rateLimitMap.clear();
    }

    res.setHeader('X-RateLimit-Limit', String(maxRequests));

    if (entry.count > maxRequests) {
      res.setHeader('Retry-After', String(Math.ceil(windowMs / 1000)));
      res.setHeader('X-RateLimit-Remaining', '0');
      res.status(429).json({ error: 'طلبات كثيرة جداً، حاول لاحقاً' });
      return;
    }

    res.setHeader('X-RateLimit-Remaining', String(maxRequests - entry.count));
    next();
  };
}
