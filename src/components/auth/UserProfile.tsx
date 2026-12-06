import React from 'react';
import { LogOut } from 'lucide-react';
import { useAuth } from '../../lib/AuthContext';

export const UserProfile: React.FC = () => {
  const { user, logout } = useAuth();

  if (!user) return null;

  return (
    <div className="header-user-chip">
      <img
        src={user.picture}
        alt={user.name}
        loading="lazy"
        className="header-user-avatar"
        referrerPolicy="no-referrer"
      />
      <div className="header-user-meta">
        <span className="header-user-name">{user.name}</span>
        <span className="header-user-email">{user.email}</span>
      </div>
      <button
        type="button"
        onClick={logout}
        className="header-logout-btn"
        title="تسجيل الخروج"
        aria-label="تسجيل الخروج"
      >
        <LogOut size={15} />
      </button>
    </div>
  );
};
