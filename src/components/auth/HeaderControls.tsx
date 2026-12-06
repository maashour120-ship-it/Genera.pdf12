import React, { useEffect, useState } from 'react';
import { KeyRound } from 'lucide-react';
import { useAuth } from '../../lib/AuthContext';
import { getUserApiKey, subscribeApiKeyChange } from '../../lib/userApiKey';
import { ApiKeyModal } from './ApiKeyModal';
import { GoogleLoginButton } from './GoogleLoginButton';
import { UserProfile } from './UserProfile';

export const HeaderControls: React.FC = () => {
  const { user, isLoading } = useAuth();
  const [apiModalOpen, setApiModalOpen] = useState(false);
  const [hasCustomKey, setHasCustomKey] = useState(() => Boolean(getUserApiKey()));
  const savedTheme = localStorage.getItem('theme') || 'light';
  const themeIcon = savedTheme === 'dark' ? '☀️' : '🌙';

  useEffect(() => {
    window.currentUser = user
      ? { uid: user.id, email: user.email, displayName: user.name }
      : null;

    if (user && window.triggerHistoryListener) {
      window.triggerHistoryListener();
    }
  }, [user]);

  useEffect(() => {
    return subscribeApiKeyChange(() => {
      setHasCustomKey(Boolean(getUserApiKey()));
    });
  }, []);

  return (
    <>
      <div className="header-controls-bar">
        <button
          type="button"
          className={`header-api-btn ${hasCustomKey ? 'has-key' : ''}`}
          onClick={() => setApiModalOpen(true)}
          title={hasCustomKey ? 'مفتاح Gemini API الخاص بك مفعّل' : 'إضافة مفتاح Gemini API خاص بك'}
        >
          <span className={`header-api-dot ${hasCustomKey ? 'active' : ''}`} />
          <KeyRound size={15} className="flex-shrink-0" />
          <span className="header-api-label">API</span>
        </button>

        <div className="header-auth-slot">
          {isLoading ? (
            <span className="header-auth-loading">...</span>
          ) : user ? (
            <UserProfile />
          ) : (
            <GoogleLoginButton />
          )}
        </div>

        <button
          type="button"
          className="icon-btn header-action-btn"
          onClick={() => window.toggleLang?.()}
          title="تبديل اللغة"
        >
          <span>🌐</span>
          <span id="langBtn" className="header-lang-label">
            EN
          </span>
        </button>

        <button
          type="button"
          className="icon-btn header-action-btn header-theme-btn"
          onClick={() => window.toggleTheme?.()}
          title="تبديل المظهر"
          aria-label="تبديل المظهر"
        >
          <span id="themeIcon">{themeIcon}</span>
        </button>
      </div>

      <ApiKeyModal isOpen={apiModalOpen} onClose={() => setApiModalOpen(false)} />
    </>
  );
};
