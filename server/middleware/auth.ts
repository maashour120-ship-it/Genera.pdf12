import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import type { User } from '../services/db.ts';

export interface AuthenticatedRequest extends Request {
  userId?: string;
  sessionUser?: User;
}

const SESSION_COOKIE_NAME = 'session';
const SESSION_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

function getJwtSecret(): string {
  return process.env.JWT_SECRET || 'default_secret_for_development_only';
}

function isSecureCookieContext(): boolean {
  return process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);
}

/**
 * Signs an HttpOnly JWT cookie containing the user's profile so sessions remain
 * valid across stateless serverless cold starts (e.g. Vercel).
 */
export function setSessionCookie(res: Response, user: User): void {
  const token = jwt.sign(
    {
      userId: user.id,
      name: user.name,
      email: user.email,
      picture: user.picture,
    },
    getJwtSecret(),
    { expiresIn: '7d' }
  );

  const isProd = isSecureCookieContext();
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: true,
    sameSite: isProd ? 'lax' : 'none',
    path: '/',
    maxAge: SESSION_MAX_AGE_MS,
  });
}

export function clearSessionCookie(res: Response): void {
  const isProd = isSecureCookieContext();
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    secure: true,
    sameSite: isProd ? 'lax' : 'none',
    path: '/',
  });
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const token = req.cookies?.[SESSION_COOKIE_NAME];
  if (!token) {
    res.status(401).json({ error: 'غير مصرح' });
    return;
  }

  try {
    const decoded = jwt.verify(token, getJwtSecret()) as {
      userId?: string;
      name?: string;
      email?: string;
      picture?: string;
    };

    if (!decoded.userId) {
      res.status(401).json({ error: 'جلسة غير صالحة' });
      return;
    }

    req.userId = decoded.userId;
    if (decoded.email && decoded.name) {
      req.sessionUser = {
        id: decoded.userId,
        name: decoded.name,
        email: decoded.email,
        picture: decoded.picture || '',
      };
    }

    next();
  } catch {
    res.status(401).json({ error: 'جلسة غير صالحة' });
  }
}
