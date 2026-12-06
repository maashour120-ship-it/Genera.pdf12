const STORAGE_KEY = 'generalpdf_user_gemini_key';
export const USER_API_KEY_HEADER = 'X-User-Gemini-Key';
const CHANGE_EVENT = 'generalpdf-api-key-changed';

export function getUserApiKey(): string {
  try {
    return (localStorage.getItem(STORAGE_KEY) || '').trim();
  } catch {
    return '';
  }
}

export function setUserApiKey(apiKey: string): void {
  const cleaned = apiKey.trim();
  try {
    if (cleaned) {
      localStorage.setItem(STORAGE_KEY, cleaned);
    } else {
      localStorage.removeItem(STORAGE_KEY);
    }
    window.dispatchEvent(new CustomEvent(CHANGE_EVENT));
  } catch (err) {
    console.error('Failed to store user API key locally:', err);
  }
}

export function clearUserApiKey(): void {
  setUserApiKey('');
}

export function getApiKeyHeaders(): Record<string, string> {
  const key = getUserApiKey();
  return key ? { [USER_API_KEY_HEADER]: key } : {};
}

export function subscribeApiKeyChange(listener: () => void): () => void {
  window.addEventListener(CHANGE_EVENT, listener);
  window.addEventListener('storage', listener);
  return () => {
    window.removeEventListener(CHANGE_EVENT, listener);
    window.removeEventListener('storage', listener);
  };
}
