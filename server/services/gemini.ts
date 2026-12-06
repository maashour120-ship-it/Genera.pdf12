import 'dotenv/config';
import crypto from 'crypto';
import { GoogleGenAI, ThinkingLevel, type GenerateContentConfig } from '@google/genai';

export const FAST_TEXT_MODEL = 'gemini-4-hydrogen';
export const ULTRA_FAST_MODEL = 'gemini-3.1-flash-lite';
export const EMBEDDING_MODEL = 'gemini-embedding-2';

const MAX_CACHED_CLIENTS = 10;
let defaultAiInstance: GoogleGenAI | null = null;
const customAiClients = new Map<string, GoogleGenAI>();

function cleanApiKey(rawKey: string): string {
  let key = rawKey.trim();
  if (
    (key.startsWith('"') && key.endsWith('"')) ||
    (key.startsWith("'") && key.endsWith("'"))
  ) {
    key = key.slice(1, -1).trim();
  }
  return key;
}

function hashKey(apiKey: string): string {
  return crypto.createHash('sha256').update(apiKey).digest('hex');
}

function createClient(apiKey: string): GoogleGenAI {
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

/**
 * Returns a fast generation config tuned for minimum latency on gemini-4-hydrogen.
 */
export function getFastGenerationConfig(systemInstruction?: string): GenerateContentConfig {
  return {
    thinkingConfig: {
      thinkingLevel: ThinkingLevel.LOW,
    },
    ...(systemInstruction ? { systemInstruction } : {}),
  };
}

/**
 * Returns a GoogleGenAI client using the user's supplied API key when provided,
 * falling back to the server's GEMINI_API_KEY environment variable.
 * Reuses pooled clients by hashed key to preserve HTTP keep-alive connections.
 */
export function getGemini(customApiKey?: string): GoogleGenAI {
  if (customApiKey) {
    const cleanedCustom = cleanApiKey(customApiKey);
    if (cleanedCustom) {
      const keyHash = hashKey(cleanedCustom);
      const cached = customAiClients.get(keyHash);
      if (cached) {
        return cached;
      }

      if (customAiClients.size >= MAX_CACHED_CLIENTS) {
        const oldestKey = customAiClients.keys().next().value;
        if (oldestKey) customAiClients.delete(oldestKey);
      }

      const client = createClient(cleanedCustom);
      customAiClients.set(keyHash, client);
      return client;
    }
  }

  const key = cleanApiKey(process.env.GEMINI_API_KEY || '');
  if (!key || key === 'MY_GEMINI_API_KEY' || key.includes('change_me')) {
    throw new Error(
      'يرجى إضافة مفتاح Gemini API الخاص بك من زر API في الأعلى أو تهيئة GEMINI_API_KEY في إعدادات الخادم.'
    );
  }

  if (!defaultAiInstance) {
    defaultAiInstance = createClient(key);
  }

  return defaultAiInstance;
}

export function handleGeminiError(error: unknown): Error {
  const message = error instanceof Error ? error.message : String(error);
  console.error('Gemini API Exec Error:', message);

  if (
    message.includes('API_KEY_INVALID') ||
    message.includes('API key not valid') ||
    message.includes('key not valid') ||
    message.includes('PERMISSION_DENIED')
  ) {
    return new Error(
      'مفتاح Gemini API غير صالح أو لا يملك الصلاحية. يرجى التأكد من المفتاح المدخل في زر API بأعلى الصفحة.'
    );
  }

  if (
    message.includes('quota') ||
    message.includes('Quota exceeded') ||
    message.includes('RESOURCE_EXHAUSTED') ||
    message.includes('429')
  ) {
    return new Error(
      'تم تجاوز حصة الاستخدام المجانية لخادم Gemini (Quota Exceeded). يمكنك إضافة مفتاح API خاص بك من الأعلى أو المحاولة لاحقاً.'
    );
  }

  return error instanceof Error ? error : new Error(message);
}
