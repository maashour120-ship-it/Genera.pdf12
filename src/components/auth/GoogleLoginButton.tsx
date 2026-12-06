import React, { useEffect, useState } from 'react';
import { auth, provider, signInWithPopup } from '../../firebase';
import { useAuth } from '../../lib/AuthContext';

export const GoogleLoginButton: React.FC = () => {
  const { login } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [clientId, setClientId] = useState<string | null>(null);

  const reportError = (msg: string) => {
    setError(msg);
    window.showToast?.(`❌ ${msg}`, 4000);
  };

  useEffect(() => {
    const viteClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;
    if (viteClientId) {
      setClientId(viteClientId);
      return;
    }

    fetch('/api/config', { credentials: 'include' })
      .then((res) => {
        const contentType = res.headers.get('content-type') || '';
        if (!res.ok || !contentType.includes('application/json')) {
          return null;
        }
        return res.json();
      })
      .then((data) => {
        if (data?.googleClientId) {
          setClientId(data.googleClientId);
        }
      })
      .catch(() => {
        // Fallback to Firebase Auth popup when custom OAuth client ID is unavailable
      });
  }, []);

  useEffect(() => {
    const handleMessage = async (event: MessageEvent) => {
      const origin = event.origin;
      if (
        origin !== window.location.origin &&
        !origin.endsWith('.run.app') &&
        !origin.endsWith('vercel.app')
      ) {
        return;
      }

      if (event.data?.type === 'GOOGLE_IMPLICIT_SUCCESS' && event.data?.idToken) {
        setLoading(true);
        setError(null);
        try {
          const res = await fetch('/api/auth/google', {
            method: 'POST',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ credential: event.data.idToken }),
          });

          const contentType = res.headers.get('content-type') || '';
          const data = contentType.includes('application/json')
            ? await res.json().catch(() => ({}))
            : {};

          if (res.ok && data.success && data.user) {
            login(data.user);
            window.showToast?.('✅ تم تسجيل الدخول بنجاح');
          } else {
            reportError(data.error || `فشل تسجيل الدخول من الخادم (${res.status}).`);
          }
        } catch (err: any) {
          reportError('حدث خطأ أثناء الاتصال بالخادم: ' + err.message);
        } finally {
          setLoading(false);
        }
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [login]);

  const handleFirebaseGoogleLogin = async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await signInWithPopup(auth, provider);
      const fbUser = result.user;
      const userPayload = {
        uid: fbUser.uid,
        name: fbUser.displayName || fbUser.email?.split('@')[0] || 'مستخدم',
        email: fbUser.email || '',
        picture: fbUser.photoURL || '',
      };

      // Sync stateless server session cookie (non-blocking if backend is restarting)
      try {
        await fetch('/api/auth/firebase', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(userPayload),
        });
      } catch {
        // Firebase client session remains active even if cookie sync fails
      }

      login({
        id: userPayload.uid,
        name: userPayload.name,
        email: userPayload.email,
        picture: userPayload.picture,
      });
      window.showToast?.('✅ تم تسجيل الدخول بحساب Google بنجاح');
    } catch (err: any) {
      const code = err?.code || '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setLoading(false);
        return;
      }
      if (code === 'auth/unauthorized-domain') {
        reportError(
          `النطاق (${window.location.hostname}) غير مضاف في Firebase Authorized Domains. يمكنك استخدام الدخول التجريبي مؤقتاً.`
        );
      } else if (code === 'auth/popup-blocked') {
        reportError('المتصفح حظر نافذة تسجيل الدخول المنبثقة. يرجى السماح بها.');
      } else {
        reportError('تعذر تسجيل الدخول بحساب Google. يمكنك تجربة الدخول التجريبي.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = () => {
    // Prefer Firebase Auth when GOOGLE_CLIENT_ID is not configured on the server
    if (!clientId) {
      void handleFirebaseGoogleLogin();
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const redirectUri = `${window.location.origin}/auth-callback.html`;
      const authUrl = `https://accounts.google.com/o/oauth2/v2/auth?client_id=${encodeURIComponent(
        clientId
      )}&redirect_uri=${encodeURIComponent(
        redirectUri
      )}&response_type=id_token&scope=openid%20profile%20email&nonce=implicit_${Date.now()}`;

      const width = 500;
      const height = 650;
      const left = window.screen.width / 2 - width / 2;
      const top = window.screen.height / 2 - height / 2;

      const popup = window.open(
        authUrl,
        'google_auth_popup',
        `width=${width},height=${height},left=${left},top=${top},status=no,resizable=yes,scrollbars=yes`
      );

      if (!popup) {
        setLoading(false);
        reportError('تم حظر النافذة المنبثقة من المتصفح.');
        return;
      }

      const timer = setInterval(() => {
        if (popup.closed) {
          clearInterval(timer);
          setLoading(false);
        }
      }, 1000);
    } catch (err: any) {
      setLoading(false);
      reportError('فشل فتح نافذة تسجيل الدخول: ' + err.message);
    }
  };

  const handleDemoLogin = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/demo', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });

      const contentType = res.headers.get('content-type') || '';
      const data = contentType.includes('application/json')
        ? await res.json().catch(() => ({}))
        : {};

      if (res.ok && data.success && data.user) {
        login(data.user);
        window.showToast?.('✅ تم تسجيل الدخول التجريبي');
      } else {
        reportError(data.error || `فشل تسجيل الدخول التجريبي (${res.status}).`);
      }
    } catch {
      reportError('حدث خطأ في الاتصال بالخادم.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-btn-group">
      {loading ? (
        <div className="auth-loading-chip">
          <span className="auth-spinner" />
          <span className="auth-label-desktop">جاري التحقق...</span>
        </div>
      ) : (
        <>
          <button
            type="button"
            onClick={handleGoogleLogin}
            className="header-google-btn"
            title="تسجيل الدخول بحساب Google"
          >
            <svg className="w-4 h-4 flex-shrink-0" viewBox="0 0 24 24" width="16" height="16">
              <path
                fill="#4285F4"
                d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
              />
              <path
                fill="#34A853"
                d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
              />
              <path
                fill="#FBBC05"
                d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
              />
              <path
                fill="#EA4335"
                d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
              />
            </svg>
            <span className="auth-label-tablet">دخول</span>
            <span className="auth-label-desktop">تسجيل الدخول</span>
          </button>

          <button
            type="button"
            onClick={handleDemoLogin}
            className="header-demo-btn"
            title="تجربة فورية بحساب تجريبي"
          >
            <span>🔑</span>
            <span className="auth-label-tablet">تجريبي</span>
          </button>
        </>
      )}

      {error && (
        <span className="sr-only" role="alert">
          {error}
        </span>
      )}
    </div>
  );
};
