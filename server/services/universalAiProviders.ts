import type { ContentListUnion } from '@google/genai';

export type ExternalProviderKind =
  | 'openrouter'
  | 'groq'
  | 'openai'
  | 'deepseek'
  | 'anthropic';

export interface ExternalProviderConfig {
  kind: ExternalProviderKind;
  label: string;
  endpoint: string;
  textModel: string;
  visionModel?: string;
}

const PROVIDERS: Record<ExternalProviderKind, ExternalProviderConfig> = {
  openrouter: {
    kind: 'openrouter',
    label: 'OpenRouter',
    endpoint: 'https://openrouter.ai/api/v1/chat/completions',
    textModel: 'google/gemini-2.5-flash',
    visionModel: 'google/gemini-2.5-flash',
  },
  groq: {
    kind: 'groq',
    label: 'Groq',
    endpoint: 'https://api.groq.com/openai/v1/chat/completions',
    textModel: 'llama-3.3-70b-versatile',
    visionModel: 'meta-llama/llama-4-scout-17b-16e-instruct',
  },
  openai: {
    kind: 'openai',
    label: 'OpenAI',
    endpoint: 'https://api.openai.com/v1/chat/completions',
    textModel: 'gpt-4o-mini',
    visionModel: 'gpt-4o-mini',
  },
  deepseek: {
    kind: 'deepseek',
    label: 'DeepSeek',
    endpoint: 'https://api.deepseek.com/chat/completions',
    textModel: 'deepseek-chat',
  },
  anthropic: {
    kind: 'anthropic',
    label: 'Anthropic Claude',
    endpoint: 'https://api.anthropic.com/v1/messages',
    textModel: 'claude-3-5-haiku-latest',
    visionModel: 'claude-3-5-haiku-latest',
  },
};

export function detectExternalProviders(apiKey: string): ExternalProviderConfig[] {
  if (apiKey.startsWith('sk-or-')) return [PROVIDERS.openrouter];
  if (apiKey.startsWith('gsk_')) return [PROVIDERS.groq];
  if (apiKey.startsWith('sk-ant-')) return [PROVIDERS.anthropic];
  if (apiKey.startsWith('sk-proj-')) return [PROVIDERS.openai];
  if (apiKey.startsWith('sk-')) return [PROVIDERS.openai, PROVIDERS.deepseek];
  return [];
}

interface NormalizedInput {
  text: string;
  inlineFiles: Array<{ mimeType: string; data: string }>;
}

function normalizeContents(contents: ContentListUnion): NormalizedInput {
  const texts: string[] = [];
  const inlineFiles: Array<{ mimeType: string; data: string }> = [];

  const visit = (item: any) => {
    if (!item) return;
    if (typeof item === 'string') {
      texts.push(item);
      return;
    }
    if (Array.isArray(item)) {
      for (const child of item) visit(child);
      return;
    }
    if (typeof item === 'object') {
      if (typeof item.text === 'string') texts.push(item.text);
      if (item.inlineData?.data && item.inlineData?.mimeType) {
        inlineFiles.push({
          mimeType: String(item.inlineData.mimeType),
          data: String(item.inlineData.data),
        });
      }
      if (Array.isArray(item.parts)) {
        for (const part of item.parts) visit(part);
      }
    }
  };

  visit(contents);
  return { text: texts.join('\n').trim(), inlineFiles };
}

function buildOpenAiMessages(input: NormalizedInput, systemInstruction?: string) {
  const messages: any[] = [];
  if (systemInstruction) {
    messages.push({ role: 'system', content: systemInstruction });
  }

  const imageFiles = input.inlineFiles.filter((f) => f.mimeType.startsWith('image/'));
  const hasNonImageBinary = input.inlineFiles.some((f) => !f.mimeType.startsWith('image/'));

  if (hasNonImageBinary && imageFiles.length === 0) {
    throw new Error(
      'استخراج النصوص من ملفات PDF المصوّرة مباشرةً يتطلب مفتاح Gemini أو Vertex AI.'
    );
  }

  if (imageFiles.length > 0) {
    const contentParts: any[] = [];
    if (input.text) {
      contentParts.push({ type: 'text', text: input.text });
    }
    for (const img of imageFiles) {
      contentParts.push({
        type: 'image_url',
        image_url: { url: `data:${img.mimeType};base64,${img.data}` },
      });
    }
    messages.push({ role: 'user', content: contentParts });
  } else {
    messages.push({ role: 'user', content: input.text });
  }

  return messages;
}

function buildAnthropicBody(
  provider: ExternalProviderConfig,
  input: NormalizedInput,
  stream: boolean,
  systemInstruction?: string
) {
  const content: any[] = [];
  for (const file of input.inlineFiles) {
    if (file.mimeType.startsWith('image/')) {
      content.push({
        type: 'image',
        source: {
          type: 'base64',
          media_type: file.mimeType,
          data: file.data,
        },
      });
    } else if (file.mimeType === 'application/pdf') {
      content.push({
        type: 'document',
        source: {
          type: 'base64',
          media_type: 'application/pdf',
          data: file.data,
        },
      });
    }
  }
  if (input.text) {
    content.push({ type: 'text', text: input.text });
  }

  return {
    model: provider.textModel,
    max_tokens: 4096,
    stream,
    ...(systemInstruction ? { system: systemInstruction } : {}),
    messages: [{ role: 'user', content }],
  };
}

function getHeaders(provider: ExternalProviderConfig, apiKey: string): Record<string, string> {
  if (provider.kind === 'anthropic') {
    return {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    };
  }

  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${apiKey}`,
    ...(provider.kind === 'openrouter'
      ? { 'HTTP-Referer': 'https://generalpdf.app', 'X-Title': 'GeneralPDF' }
      : {}),
  };
}

async function parseUpstreamError(res: Response, providerLabel: string): Promise<Error> {
  const body = await res.text().catch(() => '');
  let detail = '';
  try {
    const parsed = JSON.parse(body);
    detail = parsed?.error?.message || parsed?.message || '';
  } catch {
    detail = body.slice(0, 180);
  }

  if (res.status === 401 || res.status === 403) {
    return new Error(`API_KEY_INVALID (${providerLabel}): ${detail || res.status}`);
  }
  if (res.status === 429) {
    return new Error(`RESOURCE_EXHAUSTED (${providerLabel}): ${detail || '429'}`);
  }
  return new Error(`${providerLabel} error (${res.status}): ${detail || res.statusText}`);
}

export async function generateWithExternalProvider(
  provider: ExternalProviderConfig,
  apiKey: string,
  contents: ContentListUnion,
  systemInstruction?: string
): Promise<{ text: string; model: string }> {
  const input = normalizeContents(contents);
  const hasImages = input.inlineFiles.some((f) => f.mimeType.startsWith('image/'));
  const model = hasImages && provider.visionModel ? provider.visionModel : provider.textModel;

  const body =
    provider.kind === 'anthropic'
      ? buildAnthropicBody(provider, input, false, systemInstruction)
      : {
          model,
          messages: buildOpenAiMessages(input, systemInstruction),
          stream: false,
        };

  const res = await fetch(provider.endpoint, {
    method: 'POST',
    headers: getHeaders(provider, apiKey),
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    throw await parseUpstreamError(res, provider.label);
  }

  const data: any = await res.json();
  const text =
    provider.kind === 'anthropic'
      ? (data?.content || [])
          .filter((block: any) => block?.type === 'text')
          .map((block: any) => block.text || '')
          .join('')
      : data?.choices?.[0]?.message?.content || '';

  return { text, model };
}

export async function* streamWithExternalProvider(
  provider: ExternalProviderConfig,
  apiKey: string,
  contents: ContentListUnion,
  systemInstruction?: string
): AsyncGenerator<{ text: string }> {
  const input = normalizeContents(contents);
  const hasImages = input.inlineFiles.some((f) => f.mimeType.startsWith('image/'));
  const model = hasImages && provider.visionModel ? provider.visionModel : provider.textModel;

  const body =
    provider.kind === 'anthropic'
      ? buildAnthropicBody(provider, input, true, systemInstruction)
      : {
          model,
          messages: buildOpenAiMessages(input, systemInstruction),
          stream: true,
        };

  const res = await fetch(provider.endpoint, {
    method: 'POST',
    headers: getHeaders(provider, apiKey),
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    throw await parseUpstreamError(res, provider.label);
  }

  if (!res.body) {
    const fallback = await generateWithExternalProvider(
      provider,
      apiKey,
      contents,
      systemInstruction
    );
    if (fallback.text) yield { text: fallback.text };
    return;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line.startsWith('data:')) continue;
      const payload = line.slice(5).trim();
      if (!payload || payload === '[DONE]') continue;

      let parsed: any;
      try {
        parsed = JSON.parse(payload);
      } catch {
        continue;
      }

      if (provider.kind === 'anthropic') {
        const deltaText = parsed?.delta?.text;
        if (deltaText) yield { text: deltaText };
      } else {
        const deltaText = parsed?.choices?.[0]?.delta?.content;
        if (deltaText) yield { text: deltaText };
      }
    }
  }
}
