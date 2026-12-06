import 'dotenv/config';
import crypto from 'crypto';
import {
  GoogleGenAI,
  ThinkingLevel,
  type ContentListUnion,
  type GenerateContentConfig,
} from '@google/genai';
import {
  detectExternalProviders,
  generateWithExternalProvider,
  streamWithExternalProvider,
  type ExternalProviderConfig,
} from './universalAiProviders.ts';

export const FAST_TEXT_MODEL = 'gemini-4-hydrogen';
export const ULTRA_FAST_MODEL = 'gemini-3.1-flash-lite';
export const EMBEDDING_MODEL = 'gemini-embedding-2';

const GENERATION_MODEL_FALLBACKS = [
  FAST_TEXT_MODEL,
  ULTRA_FAST_MODEL,
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
] as const;

const VERIFY_MODEL_FALLBACKS = [
  ULTRA_FAST_MODEL,
  FAST_TEXT_MODEL,
  'gemini-2.5-flash-lite',
  'gemini-2.5-flash',
] as const;

interface CachedKeyProfile {
  client: GoogleGenAI;
  vertexai: boolean;
  preferredModel?: string;
}

const MAX_CACHED_CLIENTS = 20;
let defaultProfile: CachedKeyProfile | null = null;
const customKeyProfiles = new Map<string, CachedKeyProfile>();
const verifiedExternalProviders = new Map<string, ExternalProviderConfig>();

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

export function isVertexExpressKey(apiKey: string): boolean {
  return apiKey.startsWith('AQ.');
}

function createClient(apiKey: string, vertexai: boolean): GoogleGenAI {
  return new GoogleGenAI({
    apiKey,
    ...(vertexai ? { vertexai: true } : {}),
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function cacheProfile(keyHash: string, profile: CachedKeyProfile): void {
  if (customKeyProfiles.size >= MAX_CACHED_CLIENTS && !customKeyProfiles.has(keyHash)) {
    const oldestKey = customKeyProfiles.keys().next().value;
    if (oldestKey) customKeyProfiles.delete(oldestKey);
  }
  customKeyProfiles.set(keyHash, profile);
}

function cacheExternalProvider(keyHash: string, provider: ExternalProviderConfig): void {
  if (verifiedExternalProviders.size >= MAX_CACHED_CLIENTS && !verifiedExternalProviders.has(keyHash)) {
    const oldestKey = verifiedExternalProviders.keys().next().value;
    if (oldestKey) verifiedExternalProviders.delete(oldestKey);
  }
  verifiedExternalProviders.set(keyHash, provider);
}

function resolveKey(customApiKey?: string): { apiKey: string; isCustom: boolean; keyHash: string } {
  if (customApiKey) {
    const cleanedCustom = cleanApiKey(customApiKey);
    if (cleanedCustom) {
      return { apiKey: cleanedCustom, isCustom: true, keyHash: hashKey(cleanedCustom) };
    }
  }

  const envKey = cleanApiKey(process.env.GEMINI_API_KEY || '');
  if (!envKey || envKey === 'MY_GEMINI_API_KEY' || envKey.includes('change_me')) {
    throw new Error(
      'يرجى إضافة مفتاح API الخاص بك من زر API في الأعلى أو تهيئة GEMINI_API_KEY في إعدادات الخادم.'
    );
  }

  return { apiKey: envKey, isCustom: false, keyHash: '__default__' };
}

function getOrCreateProfile(customApiKey?: string, forceVertexai?: boolean): {
  profile: CachedKeyProfile;
  apiKey: string;
  isCustom: boolean;
  keyHash: string;
} {
  const { apiKey, isCustom, keyHash } = resolveKey(customApiKey);
  const desiredVertex = forceVertexai ?? isVertexExpressKey(apiKey);

  if (!isCustom) {
    if (!defaultProfile || (forceVertexai !== undefined && defaultProfile.vertexai !== desiredVertex)) {
      defaultProfile = {
        client: createClient(apiKey, desiredVertex),
        vertexai: desiredVertex,
      };
    }
    return { profile: defaultProfile, apiKey, isCustom, keyHash };
  }

  const cached = customKeyProfiles.get(keyHash);
  if (cached && (forceVertexai === undefined || cached.vertexai === desiredVertex)) {
    return { profile: cached, apiKey, isCustom, keyHash };
  }

  const profile: CachedKeyProfile = {
    client: createClient(apiKey, desiredVertex),
    vertexai: desiredVertex,
  };
  cacheProfile(keyHash, profile);
  return { profile, apiKey, isCustom, keyHash };
}

/**
 * Returns a GoogleGenAI client supporting both Google AI Studio keys (AIza...)
 * and Google Cloud Vertex AI Express keys (AQ....).
 */
export function getGemini(customApiKey?: string): GoogleGenAI {
  return getOrCreateProfile(customApiKey).profile.client;
}

/**
 * Builds model-appropriate fast generation config (thinkingLevel is only used on Gemini 3/4).
 */
export function getFastGenerationConfig(
  model: string = FAST_TEXT_MODEL,
  systemInstruction?: string
): GenerateContentConfig {
  const config: GenerateContentConfig = {};

  if (model.startsWith('gemini-4')) {
    config.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
  } else if (model.startsWith('gemini-3')) {
    config.thinkingConfig = { thinkingLevel: ThinkingLevel.MINIMAL };
  }

  if (systemInstruction) {
    config.systemInstruction = systemInstruction;
  }

  return config;
}

function extractErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  try {
    return JSON.stringify(error);
  } catch {
    return String(error);
  }
}

function isModelUnavailableError(error: unknown): boolean {
  const msg = extractErrorMessage(error).toLowerCase();
  return (
    msg.includes('not_found') ||
    msg.includes('not found') ||
    msg.includes('404') ||
    msg.includes('is not supported') ||
    msg.includes('unsupported model') ||
    msg.includes('does not have access to') ||
    msg.includes('publisher model')
  );
}

function isAuthModeMismatchError(error: unknown): boolean {
  const msg = extractErrorMessage(error).toLowerCase();
  return (
    msg.includes('api_key_invalid') ||
    msg.includes('api key not valid') ||
    msg.includes('invalid api key') ||
    msg.includes('permission_denied') ||
    msg.includes('unauthenticated') ||
    msg.includes('401') ||
    msg.includes('403')
  );
}

function buildModelOrder(preferred?: string, list: readonly string[] = GENERATION_MODEL_FALLBACKS): string[] {
  if (!preferred) return [...list];
  return [preferred, ...list.filter((m) => m !== preferred)];
}

function getExternalCandidates(apiKey: string, keyHash: string): ExternalProviderConfig[] {
  const cached = verifiedExternalProviders.get(keyHash);
  const detected = detectExternalProviders(apiKey);
  if (!cached) return detected;
  return [cached, ...detected.filter((p) => p.kind !== cached.kind)];
}

/**
 * Generates text using the fastest working provider, endpoint mode, and model for any API key:
 * - Google AI Studio (AIza...)
 * - Google Cloud Vertex AI Express (AQ....)
 * - OpenRouter (sk-or-...), Groq (gsk_...), OpenAI (sk-...), DeepSeek (sk-...), Anthropic (sk-ant-...)
 */
export async function generateTextSmart(
  contents: ContentListUnion,
  customApiKey?: string,
  options?: {
    systemInstruction?: string;
    cachedContent?: string;
    verifyMode?: boolean;
  }
): Promise<{ text: string; model: string; providerLabel: string }> {
  const { apiKey, isCustom, keyHash } = resolveKey(customApiKey);

  // Route known external provider keys (OpenRouter, Groq, OpenAI, DeepSeek, Anthropic)
  const externalCandidates = isCustom ? getExternalCandidates(apiKey, keyHash) : [];
  if (externalCandidates.length > 0) {
    let lastExternalError: unknown;
    for (const provider of externalCandidates) {
      try {
        const result = await generateWithExternalProvider(
          provider,
          apiKey,
          contents,
          options?.systemInstruction
        );
        cacheExternalProvider(keyHash, provider);
        return {
          text: result.text,
          model: result.model,
          providerLabel: provider.label,
        };
      } catch (err) {
        lastExternalError = err;
        if (!isAuthModeMismatchError(err)) throw err;
      }
    }
    throw lastExternalError;
  }

  // Google AI Studio (AIza...) and Vertex AI Express (AQ....) via @google/genai
  const baseList = options?.verifyMode ? VERIFY_MODEL_FALLBACKS : GENERATION_MODEL_FALLBACKS;
  const initial = getOrCreateProfile(customApiKey);
  const modesToTry: boolean[] = [initial.profile.vertexai, !initial.profile.vertexai];

  let lastError: unknown;

  for (let modeIndex = 0; modeIndex < modesToTry.length; modeIndex++) {
    const useVertex = modesToTry[modeIndex];
    const { profile } = getOrCreateProfile(customApiKey, useVertex);
    const models = buildModelOrder(
      modeIndex === 0 ? profile.preferredModel : undefined,
      baseList
    );

    let authFailedForMode = false;

    for (const model of models) {
      try {
        const config: GenerateContentConfig = {
          ...getFastGenerationConfig(model, options?.systemInstruction),
          ...(options?.cachedContent ? { cachedContent: options.cachedContent } : {}),
        };

        const result = await profile.client.models.generateContent({
          model,
          contents,
          ...(Object.keys(config).length > 0 ? { config } : {}),
        });

        profile.preferredModel = model;
        if (isCustom) {
          cacheProfile(keyHash, profile);
        }

        return {
          text: result.text || '',
          model,
          providerLabel: useVertex ? 'Vertex AI' : 'Google AI Studio',
        };
      } catch (err) {
        lastError = err;

        if (isModelUnavailableError(err)) {
          continue;
        }

        if (isAuthModeMismatchError(err)) {
          authFailedForMode = true;
          break;
        }

        throw err;
      }
    }

    if (!authFailedForMode && !isModelUnavailableError(lastError)) {
      break;
    }
  }

  throw lastError;
}

/**
 * Streams text chunks using the fastest working provider, endpoint mode, and model for any API key.
 */
export async function streamTextSmart(
  contents: ContentListUnion,
  customApiKey?: string,
  options?: {
    systemInstruction?: string;
  }
): Promise<AsyncIterable<{ text?: string }>> {
  const { apiKey, isCustom, keyHash } = resolveKey(customApiKey);

  // Route known external provider keys (OpenRouter, Groq, OpenAI, DeepSeek, Anthropic)
  const externalCandidates = isCustom ? getExternalCandidates(apiKey, keyHash) : [];
  if (externalCandidates.length > 0) {
    let lastExternalError: unknown;
    for (const provider of externalCandidates) {
      try {
        const gen = streamWithExternalProvider(
          provider,
          apiKey,
          contents,
          options?.systemInstruction
        );
        // Prime first chunk so auth errors can fall back cleanly (e.g., OpenAI -> DeepSeek)
        const first = await gen.next();
        cacheExternalProvider(keyHash, provider);

        return (async function* () {
          if (!first.done && first.value) {
            yield first.value;
          }
          for await (const chunk of gen) {
            yield chunk;
          }
        })();
      } catch (err) {
        lastExternalError = err;
        if (!isAuthModeMismatchError(err)) throw err;
      }
    }
    throw lastExternalError;
  }

  // Google AI Studio (AIza...) and Vertex AI Express (AQ....) via @google/genai
  const initial = getOrCreateProfile(customApiKey);
  const modesToTry: boolean[] = [initial.profile.vertexai, !initial.profile.vertexai];

  let lastError: unknown;

  for (let modeIndex = 0; modeIndex < modesToTry.length; modeIndex++) {
    const useVertex = modesToTry[modeIndex];
    const { profile } = getOrCreateProfile(customApiKey, useVertex);
    const models = buildModelOrder(
      modeIndex === 0 ? profile.preferredModel : undefined,
      GENERATION_MODEL_FALLBACKS
    );

    let authFailedForMode = false;

    for (const model of models) {
      try {
        const config = getFastGenerationConfig(model, options?.systemInstruction);
        const stream = await profile.client.models.generateContentStream({
          model,
          contents,
          ...(Object.keys(config).length > 0 ? { config } : {}),
        });

        profile.preferredModel = model;
        if (isCustom) {
          cacheProfile(keyHash, profile);
        }

        return stream;
      } catch (err) {
        lastError = err;

        if (isModelUnavailableError(err)) {
          continue;
        }

        if (isAuthModeMismatchError(err)) {
          authFailedForMode = true;
          break;
        }

        throw err;
      }
    }

    if (!authFailedForMode && !isModelUnavailableError(lastError)) {
      break;
    }
  }

  throw lastError;
}

/**
 * Verifies any user-provided AI API key (Google AI Studio, Vertex AI Express, OpenAI, OpenRouter,
 * Groq, DeepSeek, or Anthropic) and caches its optimal provider/model for instant future requests.
 */
export async function verifyUserApiKey(customApiKey: string): Promise<{
  valid: true;
  providerLabel: string;
  model: string;
}> {
  const result = await generateTextSmart(
    [{ role: 'user', parts: [{ text: 'ping' }] }],
    customApiKey,
    { verifyMode: true }
  );

  return {
    valid: true,
    providerLabel: result.providerLabel,
    model: result.model,
  };
}

export function handleGeminiError(error: unknown): Error {
  const message = extractErrorMessage(error);
  console.error('AI API Exec Error:', message);

  if (
    message.includes('API_KEY_INVALID') ||
    message.includes('API key not valid') ||
    (message.includes('INVALID_ARGUMENT') && message.toLowerCase().includes('api key')) ||
    message.includes('key not valid') ||
    message.includes('UNAUTHENTICATED')
  ) {
    return new Error(
      'مفتاح API غير صالح أو منتهي الصلاحية. تأكد من نسخ المفتاح كاملاً وتفعيله في حساب المزوّد.'
    );
  }

  if (message.includes('PERMISSION_DENIED') || message.includes('403')) {
    return new Error(
      'المفتاح لا يملك صلاحية الوصول للخدمة. تأكد من تفعيل الواجهة البرمجية (API) وصلاحيات المفتاح.'
    );
  }

  if (
    message.includes('quota') ||
    message.includes('Quota exceeded') ||
    message.includes('RESOURCE_EXHAUSTED') ||
    message.includes('429')
  ) {
    return new Error(
      'تم تجاوز حصة الاستخدام (Quota Exceeded) لهذا المفتاح. يمكنك استخدام مفتاح آخر أو المحاولة لاحقاً.'
    );
  }

  if (message.includes('NOT_FOUND') || message.includes('404')) {
    return new Error(
      'النموذج المطلوب غير متاح لهذا المفتاح حالياً. تأكد من تفعيل الخدمة على حسابك.'
    );
  }

  return error instanceof Error ? error : new Error(message);
}
