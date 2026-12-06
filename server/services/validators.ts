const DANGEROUS_PROMPT_PATTERNS = [
  /ignore previous instructions/i,
  /ignore all instructions/i,
  /you are now/i,
  /forget your training/i,
  /act as/i,
  /pretend you are/i,
  /system prompt/i,
];

/**
 * Strips potentially unsafe HTML/JS sequences from user-provided strings.
 */
export function sanitizeText(text: unknown, maxLength = 5000): string {
  if (typeof text !== 'string') return '';

  return text
    .slice(0, maxLength)
    .replace(/<[^>]*>/g, '')
    .replace(/javascript:/gi, '')
    .replace(/on\w+\s*=/gi, '')
    .trim();
}

/**
 * Validates and sanitizes an AI prompt before sending it to Gemini.
 */
export function validateAiPrompt(prompt: unknown): string {
  const maxLength = 100_000;

  if (!prompt || typeof prompt !== 'string') {
    throw new Error('الـ prompt غير صالح');
  }

  if (prompt.length > maxLength) {
    throw new Error(`الـ prompt يتجاوز ${maxLength} حرف`);
  }

  if (DANGEROUS_PROMPT_PATTERNS.some((pattern) => pattern.test(prompt))) {
    throw new Error('المحتوى غير مسموح به');
  }

  return sanitizeText(prompt, maxLength);
}
