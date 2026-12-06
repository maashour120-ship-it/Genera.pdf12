import { Pinecone } from '@pinecone-database/pinecone';
import { EMBEDDING_MODEL, getGemini } from './gemini.ts';

const PINECONE_INDEX_NAME = 'generalpdf-index';

let pineconeClient: Pinecone | null = null;

function getPinecone(): Pinecone {
  if (!pineconeClient) {
    const apiKey = process.env.PINECONE_API_KEY;
    if (!apiKey) {
      throw new Error('PINECONE_API_KEY environment variable is required');
    }
    pineconeClient = new Pinecone({ apiKey });
  }
  return pineconeClient;
}

/**
 * Splits long text into overlapping chunks to preserve semantic context.
 */
export function chunkText(text: string, chunkSize = 500, overlap = 100): string[] {
  const chunks: string[] = [];
  let cursor = 0;

  while (cursor < text.length) {
    const end = Math.min(cursor + chunkSize, text.length);
    chunks.push(text.slice(cursor, end));
    cursor += chunkSize - overlap;
  }

  return chunks;
}

/**
 * Generates embeddings for document chunks and upserts them into Pinecone.
 */
export async function vectorizeAndStore(
  text: string,
  fileId: string,
  customApiKey?: string
): Promise<void> {
  const chunks = chunkText(text, 500, 100);
  const index = getPinecone().Index(PINECONE_INDEX_NAME);
  const batchSize = 100;
  const ai = getGemini(customApiKey);

  for (let i = 0; i < chunks.length; i += batchSize) {
    const batchChunks = chunks.slice(i, i + batchSize);

    const result = await ai.models.embedContent({
      model: EMBEDDING_MODEL,
      contents: batchChunks,
    });

    if (!result.embeddings) {
      throw new Error('فشل توليد المتجهات من خادم Gemini');
    }

    const vectors = batchChunks.map((chunk, idx) => {
      const embedding = result.embeddings?.[idx];
      if (!embedding?.values) {
        throw new Error(`فشل استرجاع متجه للفرع رقم ${idx}`);
      }

      return {
        id: `${fileId}-chunk-${i + idx}`,
        values: embedding.values,
        metadata: {
          fileId,
          text: chunk,
          chunkIndex: i + idx,
        },
      };
    });

    // @ts-ignore - Pinecone SDK upsert signature varies across minor versions
    await index.upsert(vectors);
  }
}

/**
 * Queries Pinecone for the top-K chunks most relevant to a user question.
 */
export async function searchInVectorDB(
  question: string,
  fileId: string,
  topK = 5,
  customApiKey?: string
): Promise<string> {
  const ai = getGemini(customApiKey);
  const result = await ai.models.embedContent({
    model: EMBEDDING_MODEL,
    contents: question,
  });

  const queryValues = result.embeddings?.[0]?.values;
  if (!queryValues) {
    throw new Error('فشل توليد متجه لسؤال المستخدم.');
  }

  const index = getPinecone().Index(PINECONE_INDEX_NAME);
  const queryResponse = await index.query({
    vector: queryValues,
    topK,
    includeMetadata: true,
    filter: {
      fileId: { $eq: fileId },
    },
  });

  const contexts =
    queryResponse.matches?.map((match) => String(match.metadata?.text || '')) || [];
  return contexts.filter(Boolean).join('\n\n---\n\n');
}
