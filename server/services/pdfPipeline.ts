import fs from 'fs';
import {
  FAST_TEXT_MODEL,
  getFastGenerationConfig,
  getGemini,
} from './gemini.ts';

// Polyfills for Promise methods required by newer pdfjs-dist versions in older Node environments
if (typeof (Promise as any).withResolvers === 'undefined') {
  (Promise as any).withResolvers = function <T>() {
    let resolve!: (value: T | PromiseLike<T>) => void;
    let reject!: (reason?: unknown) => void;
    const promise = new Promise<T>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    return { promise, resolve, reject };
  };
}

if (typeof (Promise as any).try === 'undefined') {
  (Promise as any).try = function <T>(fn: () => T | PromiseLike<T>) {
    return new Promise<T>((resolve) => resolve(fn()));
  };
}

// Lightweight DOMMatrix polyfill for pdfjs-dist under Node.js
if (typeof (globalThis as any).DOMMatrix === 'undefined') {
  class DOMMatrixPolyfill {
    a = 1;
    b = 0;
    c = 0;
    d = 1;
    e = 0;
    f = 0;

    constructor(init?: any) {
      if (typeof init === 'string') {
        const match = init.match(/matrix\(([^)]+)\)/);
        if (match) {
          const vals = match[1].split(',').map(parseFloat);
          if (vals.length === 6) {
            [this.a, this.b, this.c, this.d, this.e, this.f] = vals;
          }
        }
      } else if (Array.isArray(init)) {
        if (init.length === 6) {
          [this.a, this.b, this.c, this.d, this.e, this.f] = init;
        } else if (init.length === 16) {
          this.a = init[0];
          this.b = init[1];
          this.c = init[4];
          this.d = init[5];
          this.e = init[12];
          this.f = init[13];
        }
      } else if (init && typeof init === 'object') {
        this.a = init.a ?? init.m11 ?? 1;
        this.b = init.b ?? init.m12 ?? 0;
        this.c = init.c ?? init.m21 ?? 0;
        this.d = init.d ?? init.m22 ?? 1;
        this.e = init.e ?? init.m41 ?? 0;
        this.f = init.f ?? init.m42 ?? 0;
      }
    }

    get m11() { return this.a; }
    set m11(v: number) { this.a = v; }
    get m12() { return this.b; }
    set m12(v: number) { this.b = v; }
    get m13() { return 0; }
    get m14() { return 0; }

    get m21() { return this.c; }
    set m21(v: number) { this.c = v; }
    get m22() { return this.d; }
    set m22(v: number) { this.d = v; }
    get m23() { return 0; }
    get m24() { return 0; }

    get m31() { return 0; }
    get m32() { return 0; }
    get m33() { return 1; }
    get m34() { return 0; }

    get m41() { return this.e; }
    set m41(v: number) { this.e = v; }
    get m42() { return this.f; }
    set m42(v: number) { this.f = v; }
    get m43() { return 0; }
    get m44() { return 1; }

    get is2D() { return true; }
    get isIdentity() {
      return (
        this.a === 1 &&
        this.b === 0 &&
        this.c === 0 &&
        this.d === 1 &&
        this.e === 0 &&
        this.f === 0
      );
    }

    translate(tx = 0, ty = 0) {
      const res = new DOMMatrixPolyfill();
      res.a = this.a;
      res.b = this.b;
      res.c = this.c;
      res.d = this.d;
      res.e = this.a * tx + this.c * ty + this.e;
      res.f = this.b * tx + this.d * ty + this.f;
      return res;
    }

    scale(sx = 1, sy = sx) {
      const res = new DOMMatrixPolyfill();
      res.a = this.a * sx;
      res.b = this.b * sx;
      res.c = this.c * sy;
      res.d = this.d * sy;
      res.e = this.e;
      res.f = this.f;
      return res;
    }

    multiply(other: any) {
      const res = new DOMMatrixPolyfill();
      const o = new DOMMatrixPolyfill(other);
      res.a = this.a * o.a + this.c * o.b;
      res.b = this.b * o.a + this.d * o.b;
      res.c = this.a * o.c + this.c * o.d;
      res.d = this.b * o.c + this.d * o.d;
      res.e = this.a * o.e + this.c * o.f + this.e;
      res.f = this.b * o.e + this.d * o.f + this.f;
      return res;
    }

    toString() {
      return `matrix(${this.a}, ${this.b}, ${this.c}, ${this.d}, ${this.e}, ${this.f})`;
    }
  }

  (globalThis as any).DOMMatrix = DOMMatrixPolyfill;
  (globalThis as any).DOMMatrixReadOnly = DOMMatrixPolyfill;
}

export interface PdfTriageResult {
  isScanned: boolean;
  textLength: number;
  numPages: number;
  rawText: string;
}

const OCR_PROMPT =
  'أنت خبير OCR دقيق جداً. استخرج جميع النصوص من هذا الملف بدقة متناهية كما هي، سواء كانت باللغة العربية أو الإنجليزية. لا تضف أي تعليقات، ولا تقم بتلخيص أي شيء. فقط النص الأصلي.';

const PARALLEL_PAGE_BATCH = 6;

let pdfjsLib: any = null;

async function getPdfJs() {
  if (!pdfjsLib) {
    try {
      pdfjsLib = await import('pdfjs-dist/legacy/build/pdf.mjs');
    } catch (legacyError) {
      console.warn('Failed to import legacy pdfjs-dist:', legacyError);
      pdfjsLib = await import('pdfjs-dist');
    }
  }
  return pdfjsLib;
}

async function extractPageBatch(pdfDocument: any, startPage: number, endPage: number): Promise<string[]> {
  const tasks: Promise<string>[] = [];
  for (let pageNum = startPage; pageNum <= endPage; pageNum++) {
    tasks.push(
      (async () => {
        try {
          const page = await pdfDocument.getPage(pageNum);
          const textContent = await page.getTextContent();
          return textContent.items.map((item: any) => item.str || '').join(' ');
        } catch (pageErr) {
          console.warn(`Failed to extract text from page ${pageNum}:`, pageErr);
          return '';
        }
      })()
    );
  }
  return Promise.all(tasks);
}

/**
 * Inspects a PDF to determine whether it contains extractable digital text or scanned images.
 * Uses async file I/O, parallel page batches, and fast early-exit for scanned/Arabic documents.
 */
export async function triagePdf(filePath: string): Promise<PdfTriageResult> {
  try {
    const dataBuffer = await fs.promises.readFile(filePath);
    const pdfjs = await getPdfJs();

    const loadingTask = pdfjs.getDocument({
      data: new Uint8Array(dataBuffer),
      useSystemFonts: true,
      disableFontFace: true,
    });

    const pdfDocument = await loadingTask.promise;
    const numPages: number = pdfDocument.numPages;

    // Sample the first batch of pages first so scanned/Arabic PDFs skip full-document parsing
    const sampleEnd = Math.min(numPages, PARALLEL_PAGE_BATCH);
    const samplePages = await extractPageBatch(pdfDocument, 1, sampleEnd);
    let rawText = samplePages.join('\n') + '\n';

    const sampleAvgChars = rawText.trim().length / (sampleEnd || 1);
    const sampleHasArabic = /[\u0600-\u06FF]/.test(rawText);

    if (sampleAvgChars < 50 || sampleHasArabic) {
      await pdfDocument.destroy();
      return {
        isScanned: sampleAvgChars < 50,
        textLength: rawText.length,
        numPages,
        rawText,
      };
    }

    // Digital non-Arabic PDF: extract remaining pages in parallel batches
    for (let start = sampleEnd + 1; start <= numPages; start += PARALLEL_PAGE_BATCH) {
      const end = Math.min(numPages, start + PARALLEL_PAGE_BATCH - 1);
      const batchTexts = await extractPageBatch(pdfDocument, start, end);
      rawText += batchTexts.join('\n') + '\n';
    }

    await pdfDocument.destroy();

    const textLength = rawText.length;
    const avgCharsPerPage = textLength / (numPages || 1);

    return {
      isScanned: avgCharsPerPage < 50,
      textLength,
      numPages,
      rawText,
    };
  } catch (error) {
    console.warn('pdfjs-dist failed to parse PDF, falling back to Gemini OCR:', error);
    return {
      isScanned: true,
      textLength: 0,
      numPages: 1,
      rawText: '',
    };
  }
}

/**
 * Extracts text from a scanned PDF or document using Gemini multimodal OCR.
 */
export async function processScannedPdfWithGemini(
  filePath: string,
  mimeType = 'application/pdf',
  customApiKey?: string
): Promise<string> {
  try {
    const dataBuffer = await fs.promises.readFile(filePath);
    const base64Data = dataBuffer.toString('base64');
    const ai = getGemini(customApiKey);

    const result = await ai.models.generateContent({
      model: FAST_TEXT_MODEL,
      contents: [
        {
          inlineData: {
            data: base64Data,
            mimeType,
          },
        },
        { text: OCR_PROMPT },
      ],
      config: getFastGenerationConfig(),
    });

    return result.text || '';
  } catch (error) {
    console.error('OCR Processing Error:', error);
    throw new Error('عطل في معالجة الصور واستخراج النصوص (OCR)');
  }
}

/**
 * Streams OCR text chunks directly from Gemini for scanned PDFs or images.
 */
export async function streamScannedFileWithGemini(
  filePath: string,
  mimeType: string,
  onChunk: (text: string) => void,
  customApiKey?: string
): Promise<string> {
  const dataBuffer = await fs.promises.readFile(filePath);
  const base64Data = dataBuffer.toString('base64');
  const ai = getGemini(customApiKey);

  const stream = await ai.models.generateContentStream({
    model: FAST_TEXT_MODEL,
    contents: [
      {
        inlineData: {
          data: base64Data,
          mimeType,
        },
      },
      { text: OCR_PROMPT },
    ],
    config: getFastGenerationConfig(),
  });

  let fullText = '';
  for await (const chunk of stream) {
    const piece = chunk.text || '';
    if (piece) {
      fullText += piece;
      onChunk(piece);
    }
  }

  return fullText;
}

/**
 * Full extraction pipeline: triages the PDF and routes scanned/Arabic PDFs to Gemini OCR.
 */
export async function extractTextPipeline(
  filePath: string,
  customApiKey?: string
): Promise<string> {
  const triageInfo = await triagePdf(filePath);
  const containsArabic = /[\u0600-\u06FF]/.test(triageInfo.rawText);

  if (triageInfo.isScanned || containsArabic) {
    return processScannedPdfWithGemini(filePath, 'application/pdf', customApiKey);
  }

  return triageInfo.rawText;
}

/**
 * Streaming extraction pipeline: returns digital text immediately or streams Gemini OCR live.
 */
export async function extractTextPipelineStream(
  filePath: string,
  onChunk: (text: string) => void,
  customApiKey?: string
): Promise<string> {
  const triageInfo = await triagePdf(filePath);
  const containsArabic = /[\u0600-\u06FF]/.test(triageInfo.rawText);

  if (triageInfo.isScanned || containsArabic) {
    return streamScannedFileWithGemini(filePath, 'application/pdf', onChunk, customApiKey);
  }

  if (triageInfo.rawText) {
    onChunk(triageInfo.rawText);
  }
  return triageInfo.rawText;
}
