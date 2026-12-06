import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, Eye, EyeOff, KeyRound, ShieldCheck, Trash2, X } from 'lucide-react';
import {
  clearUserApiKey,
  getUserApiKey,
  setUserApiKey,
  USER_API_KEY_HEADER,
} from '../../lib/userApiKey';

interface ApiKeyModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const ApiKeyModal: React.FC<ApiKeyModalProps> = ({ isOpen, onClose }) => {
  const [inputKey, setInputKey] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [hasSavedKey, setHasSavedKey] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [status, setStatus] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null
  );

  useEffect(() => {
    if (!isOpen) return;
    const saved = getUserApiKey();
    setInputKey(saved);
    setHasSavedKey(Boolean(saved));
    setShowKey(false);
    setStatus(null);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = inputKey.trim();

    if (!trimmed) {
      setStatus({ type: 'error', message: 'يرجى إدخال مفتاح API أولاً.' });
      return;
    }

    if (trimmed.length < 10) {
      setStatus({ type: 'error', message: 'صيغة المفتاح قصيرة جداً. تأكد من نسخه كاملاً.' });
      return;
    }

    setIsVerifying(true);
    setStatus(null);

    try {
      const res = await fetch('/api/gemini/verify', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          [USER_API_KEY_HEADER]: trimmed,
        },
        body: JSON.stringify({ apiKey: trimmed }),
      });

      const contentType = res.headers.get('content-type') || '';
      const data = contentType.includes('application/json')
        ? await res.json().catch(() => ({}))
        : {};

      if (!res.ok || !data.valid) {
        const fallbackMsg =
          res.status === 404
            ? 'مسار التحقق غير متاح على الخادم حالياً (404). أعد نشر آخر تحديث للخادم.'
            : res.status >= 500
              ? `حدث خطأ مؤقت في الخادم (${res.status}). حاول مرة أخرى.`
              : 'تعذر التحقق من صحة المفتاح. تأكد من أنه مفتاح صالح ومفعّل.';

        setStatus({
          type: 'error',
          message: data.error || fallbackMsg,
        });
        return;
      }

      setUserApiKey(trimmed);
      setHasSavedKey(true);
      const keyLabel = data.providerLabel || 'AI';
      setStatus({
        type: 'success',
        message: `تم التحقق من مفتاح ${keyLabel} وحفظه بأمان في متصفحك!`,
      });
      window.showToast?.(`✅ تم تفعيل مفتاح ${keyLabel} بنجاح`);
      setTimeout(() => onClose(), 900);
    } catch {
      setStatus({ type: 'error', message: 'تعذر الاتصال بالخادم للتحقق من المفتاح. تحقق من الإنترنت وحاول مجدداً.' });
    } finally {
      setIsVerifying(false);
    }
  };

  const handleDelete = () => {
    clearUserApiKey();
    setInputKey('');
    setHasSavedKey(false);
    setStatus({ type: 'success', message: 'تم حذف مفتاحك بنجاح والعودة للوضع الافتراضي.' });
    window.showToast?.('🗑️ تم حذف مفتاح API المحلي');
  };

  return createPortal(
    <div
      className="api-modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="api-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="api-modal-card">
        <button
          type="button"
          className="api-modal-close"
          onClick={onClose}
          aria-label="إغلاق"
        >
          <X size={18} />
        </button>

        <div className="api-modal-head">
          <div className="api-modal-icon">
            <KeyRound size={24} />
          </div>
          <div>
            <h2 id="api-modal-title" className="api-modal-title">
              مفتاح AI API الخاص بك
            </h2>
            <p className="api-modal-subtitle">
              يدعم جميع المفاتيح تلقائياً: Google AI Studio (AIza...) و Vertex AI (AQ....) و OpenAI و OpenRouter و Groq و Claude و DeepSeek.
            </p>
          </div>
        </div>

        <div className={`api-status-strip ${hasSavedKey ? 'active' : ''}`}>
          <span className={`api-status-dot ${hasSavedKey ? 'active' : ''}`} />
          <span>
            {hasSavedKey
              ? 'مفتاحك الخاص مفعّل حالياً لجميع أدوات الذكاء الاصطناعي'
              : 'لم يتم إضافة مفتاح خاص (يُستخدم إعداد الخادم الافتراضي)'}
          </span>
        </div>

        <form onSubmit={handleSave} className="api-modal-form">
          <label htmlFor="user-gemini-key-input" className="api-modal-label">
            مفتاح API (Gemini / Vertex AI / OpenAI / Groq / OpenRouter / Claude)
          </label>
          <div className="api-input-group">
            <input
              id="user-gemini-key-input"
              type={showKey ? 'text' : 'password'}
              value={inputKey}
              onChange={(e) => setInputKey(e.target.value)}
              placeholder="AIzaSy... أو AQ.... أو sk-... أو gsk_..."
              autoComplete="off"
              spellCheck={false}
              dir="ltr"
              className="api-key-input"
            />
            <button
              type="button"
              className="api-eye-btn"
              onClick={() => setShowKey((prev) => !prev)}
              aria-label={showKey ? 'إخفاء المفتاح' : 'إظهار المفتاح'}
            >
              {showKey ? <EyeOff size={17} /> : <Eye size={17} />}
            </button>
          </div>

          <div className="api-security-note">
            <ShieldCheck size={16} className="api-security-icon" />
            <span>
              يُحفظ المفتاح محلياً في متصفحك فقط ولا يُخزّن في أي قاعدة بيانات خارجية، ويُرسل عبر اتصال مشفّر عند استخدام أدوات AI فقط.
            </span>
          </div>

          {status && (
            <div className={`api-feedback ${status.type}`}>
              {status.type === 'success' && <CheckCircle2 size={16} />}
              <span>{status.message}</span>
            </div>
          )}

          <div className="api-modal-actions">
            <button type="submit" className="btn-primary api-save-btn" disabled={isVerifying}>
              {isVerifying ? 'جاري التحقق...' : 'تحقق وحفظ المفتاح'}
            </button>

            {hasSavedKey && (
              <button
                type="button"
                className="api-delete-btn"
                onClick={handleDelete}
                disabled={isVerifying}
              >
                <Trash2 size={15} />
                <span>حذف</span>
              </button>
            )}
          </div>
        </form>

        <div className="api-modal-footer">
          لا تملك مفتاحاً؟{' '}
          <a
            href="https://aistudio.google.com/apikey"
            target="_blank"
            rel="noopener noreferrer"
          >
            احصل على مفتاح مجاني من Google AI Studio
          </a>
        </div>
      </div>
    </div>,
    document.body
  );
};
