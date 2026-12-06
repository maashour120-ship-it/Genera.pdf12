import {
  FAST_TEXT_MODEL,
  getFastGenerationConfig,
  getGemini,
} from './gemini.ts';
import { searchInVectorDB } from './ragVectorStore.ts';

/**
 * Creates a Gemini context cache for large documents queried multiple times in one session.
 */
export async function createDocumentCache(
  documentText: string,
  displayName = 'Large-Doc-Cache',
  customApiKey?: string
): Promise<string | undefined> {
  const ai = getGemini(customApiKey);
  const ttlSeconds = 60 * 60;

  const cache = await ai.caches.create({
    model: FAST_TEXT_MODEL,
    config: {
      displayName,
      ttl: `${ttlSeconds}s`,
      contents: [
        {
          role: 'user',
          parts: [{ text: documentText }],
        },
      ],
    },
  });

  return cache.name;
}

/**
 * Queries a previously cached Gemini document context.
 */
export async function askQuestionWithCache(
  cacheName: string,
  question: string,
  customApiKey?: string
): Promise<string> {
  const ai = getGemini(customApiKey);
  const result = await ai.models.generateContent({
    model: FAST_TEXT_MODEL,
    contents: question,
    config: {
      ...getFastGenerationConfig(),
      cachedContent: cacheName,
    },
  });

  return result.text || '';
}

/**
 * Retrieves relevant document chunks via RAG and answers the user's question with Gemini.
 */
export async function answerQuestionWithRAG(
  question: string,
  fileId: string,
  customApiKey?: string
): Promise<string> {
  const relevantContext = await searchInVectorDB(question, fileId, 5, customApiKey);

  if (!relevantContext) {
    return 'لم أجد معلومات مطابقة داخل الملف لهذا السؤال.';
  }

  const prompt = `أنت مساعد خبير. بناءً على 'السياق المستخرج' التالي، أجب على سؤال المستخدم بدقة وإيجاز.
لا تذكر معلومات خارجية غير موجودة في السياق.

[السياق المستخرج من الكتاب/الملف]:
${relevantContext}

[سؤال المستخدم]:
${question}`;

  const ai = getGemini(customApiKey);
  const result = await ai.models.generateContent({
    model: FAST_TEXT_MODEL,
    contents: prompt,
    config: getFastGenerationConfig(),
  });

  return result.text || '';
}
