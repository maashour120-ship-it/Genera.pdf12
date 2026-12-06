import { Router } from 'express';
import { OAuth2Client } from 'google-auth-library';
import {
  clearSessionCookie,
  requireAuth,
  setSessionCookie,
  type AuthenticatedRequest,
} from '../middleware/auth.ts';
import { getUserById, upsertUser, type User } from '../services/db.ts';

export function createAuthRouter(): Router {
  const router = Router();
  const googleClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

  router.get('/config', (_req, res) => {
    res.json({
      googleClientId: process.env.GOOGLE_CLIENT_ID || '',
    });
  });

  router.post('/auth/google', async (req, res) => {
    const { credential, firebaseUid } = req.body ?? {};
    if (!credential) {
      res.status(400).json({ error: 'Token is missing' });
      return;
    }

    try {
      const ticket = await googleClient.verifyIdToken({
        idToken: credential,
        audience: process.env.GOOGLE_CLIENT_ID || undefined,
      });

      const payload = ticket.getPayload();
      if (!payload) {
        res.status(400).json({ error: 'Invalid token payload' });
        return;
      }

      const { sub: id, name, email, picture } = payload;
      if (!id || !name || !email) {
        res.status(400).json({ error: 'Incomplete user data from Google' });
        return;
      }

      const userId = firebaseUid || id;
      const user: User = { id: userId, name, email, picture: picture || '' };

      upsertUser(user);
      setSessionCookie(res, user);

      res.json({ success: true, user });
    } catch (error) {
      console.error('Google Auth Error:', error instanceof Error ? error.message : error);
      res.status(401).json({ error: 'فشل التحقق من Google Token' });
    }
  });

  router.post('/auth/firebase', (req, res) => {
    const { uid, name, email, picture } = req.body ?? {};
    if (!uid || !email) {
      res.status(400).json({ error: 'بيانات حساب Firebase غير مكتملة.' });
      return;
    }

    try {
      const user: User = {
        id: String(uid),
        name: String(name || String(email).split('@')[0]),
        email: String(email),
        picture: String(picture || ''),
      };

      upsertUser(user);
      setSessionCookie(res, user);

      res.json({ success: true, user });
    } catch (error) {
      console.error('Firebase Auth Sync Error:', error);
      res.status(500).json({ error: 'فشل مزامنة جلسة الحساب.' });
    }
  });

  router.post('/auth/demo', (req, res) => {
    try {
      const { firebaseUid } = req.body ?? {};
      const userId = firebaseUid || 'demo-user-id';
      const demoUser: User = {
        id: userId,
        name: 'مستخدم تجريبي',
        email: firebaseUid ? `${firebaseUid}@internal.pdfsmart.com` : 'demo@internal.pdfsmart.com',
        picture: 'https://lh3.googleusercontent.com/a/default-user',
      };

      upsertUser(demoUser);
      setSessionCookie(res, demoUser);

      res.json({ success: true, user: demoUser });
    } catch (error) {
      console.error('Demo login error:', error);
      res.status(500).json({ error: 'فشل تسجيل الدخول التجريبي.' });
    }
  });

  router.get('/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = (req.userId ? getUserById(req.userId) : undefined) || req.sessionUser;
    if (!user) {
      res.status(404).json({ error: 'المستخدم غير موجود' });
      return;
    }
    res.json({ user });
  });

  router.post('/auth/logout', (_req, res) => {
    clearSessionCookie(res);
    res.json({ success: true });
  });

  return router;
}
