import { loadPdfJs, PDFJS_DOCUMENT_OPTIONS } from '../lib/pdfjs-loader';
import { getApiKeyHeaders } from '../lib/userApiKey';
import { getCachedPdfText, saveToPdfCache } from './pdfCache';

export interface FileLike {
  name: string;
  size: number;
  arrayBuffer?: () => Promise<ArrayBuffer>;
}

const ARABIC_MONTHS = [
  'يناير',
  'فبراير',
  'مارس',
  'أبريل',
  'مايو',
  'يونيو',
  'يوليو',
  'أغسطس',
  'سبتمبر',
  'أكتوبر',
  'نوفمبر',
  'ديسمبر',
];

const PDF_EXTRACT_BATCH_SIZE = 6;
const MAX_OCR_IMAGE_DIMENSION = 2048;
const OCR_COMPRESS_THRESHOLD_BYTES = 1_200_000;

const inFlightExtractions = new Map<string, Promise<string>>();

export function escapeHtml(str: string): string {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function showToast(message: string, duration = 2800): void {
  const toast = document.getElementById('toast');
  if (!toast) return;
  toast.textContent = message;
  toast.classList.add('show');
  setTimeout(() => toast.classList.remove('show'), duration);
}

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1_048_576) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1_048_576).toFixed(2)} MB`;
}

export function copyText(elementId: string): void {
  const el = document.getElementById(elementId);
  if (!el) return;
  const text = el.innerText;

  if (navigator.clipboard && window.isSecureContext) {
    navigator.clipboard
      .writeText(text)
      .then(() => showToast('✅ تم النسخ'))
      .catch(() => fallbackCopy(text));
  } else {
    fallbackCopy(text);
  }
}

function fallbackCopy(text: string): void {
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.cssText = 'position:fixed;top:-9999px;left:-9999px;opacity:0;';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const copied = document.execCommand('copy');
    document.body.removeChild(textarea);
    showToast(copied ? '✅ تم النسخ' : '❌ فشل النسخ');
  } catch {
    showToast('❌ فشل النسخ');
  }
}

export function saveFile(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  if (window.median?.open?.browser) {
    window.median.open.browser({ url });
  } else {
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.target = '_blank';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export function buildPrintHTML(
  title: string,
  bodyHtml: string,
  fontFamily = 'Cairo',
  fontSize: string | number = 13,
  accentColor = '#1d4ed8',
  _style = 'classic'
): string {
  const resolvedFont = fontFamily || 'Cairo';
  const resolvedSize = parseInt(String(fontSize), 10) || 13;
  const resolvedAccent = accentColor || '#1d4ed8';

  const googleFontImport =
    resolvedFont === 'Cairo' || resolvedFont === 'Tajawal'
      ? `@import url("https://fonts.googleapis.com/css2?family=${resolvedFont}:wght@400;600;700;800&display=swap");`
      : '';

  const now = new Date();
  const dateStr = `${now.getDate()} ${ARABIC_MONTHS[now.getMonth()]} ${now.getFullYear()}`;
  const safeTitle = escapeHtml(title);

  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8">
  <title>${safeTitle}</title>
  <style>
    ${googleFontImport}
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: "${resolvedFont}", Arial, sans-serif;
      direction: rtl;
      padding: 50px 60px;
      color: #1e293b;
      line-height: 1.9;
      font-size: ${resolvedSize}px;
      background: #fff;
    }
    .doc-header { border-bottom: 3px solid ${resolvedAccent}; padding-bottom: 14px; margin-bottom: 28px; }
    h1 { color: ${resolvedAccent}; font-size: ${resolvedSize + 10}px; margin-bottom: 6px; font-weight: 800; }
    .doc-date { color: #94a3b8; font-size: ${resolvedSize - 2}px; }
    h2 { color: ${resolvedAccent}; font-size: ${resolvedSize + 4}px; margin: 22px 0 8px; font-weight: 700; border-right: 4px solid ${resolvedAccent}; padding-right: 10px; }
    h3 { color: #374151; font-size: ${resolvedSize + 2}px; margin: 16px 0 6px; font-weight: 700; }
    p { margin: 6px 0; text-align: justify; line-height: 1.9; }
    ul, ol { padding-right: 20px; margin: 8px 0; }
    li { margin: 5px 0; }
    .divider { border: none; border-top: 1px solid #e2e8f0; margin: 18px 0; }
    strong { color: ${resolvedAccent}; font-weight: 700; }
    .print-btn {
      display: block;
      margin: 0 auto 24px;
      padding: 10px 36px;
      background: ${resolvedAccent};
      color: #fff;
      border: none;
      border-radius: 10px;
      font-size: 15px;
      font-family: inherit;
      cursor: pointer;
      font-weight: 700;
    }
    @media print {
      .print-btn { display: none; }
      body { padding: 30px 40px; }
    }
  </style>
</head>
<body>
  <button class="print-btn" onclick="window.print()">🖨️ طباعة / حفظ كـ PDF</button>
  <div class="doc-header">
    <h1>${safeTitle}</h1>
    <div class="doc-date">📅 ${dateStr}</div>
  </div>
  ${bodyHtml}
</body>
</html>`;
}

export function htmlFromText(text: string): string {
  return text
    .split('\n')
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return '<div style="height:10px"></div>';

      if (/^#{1,2} /.test(trimmed) || /^\*\*[^*]+\*\*$/.test(trimmed)) {
        const heading = escapeHtml(trimmed.replace(/^#+ */, '').replace(/^\*\*|\*\*$/g, ''));
        return `<h2>${heading}</h2>`;
      }
      if (/^### /.test(trimmed)) {
        return `<h3>${escapeHtml(trimmed.replace(/^### /, ''))}</h3>`;
      }
      if (/^[-•*] /.test(trimmed)) {
        return `<ul><li>${escapeHtml(trimmed.replace(/^[-•*] /, ''))}</li></ul>`;
      }
      if (/^\d+\. /.test(trimmed)) {
        return `<ol><li>${escapeHtml(trimmed.replace(/^\d+\. /, ''))}</li></ol>`;
      }
      if (trimmed === '---' || trimmed === '***') {
        return '<hr class="divider">';
      }

      const formatted = escapeHtml(trimmed).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
      return `<p>${formatted}</p>`;
    })
    .join('');
}

export function openPrintWindow(htmlContent: string): boolean {
  const popup = window.open('', '_blank', 'width=900,height=750');
  if (!popup) {
    showToast('❌ المتصفح حجب النافذة — اسمح بالنوافذ المنبثقة');
    return false;
  }
  popup.document.open();
  popup.document.write(htmlContent);
  popup.document.close();
  return true;
}

export async function callGemini(prompt: string, maxTokens = 2000): Promise<string> {
  const res = await fetch('/api/gemini', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...getApiKeyHeaders(),
    },
    body: JSON.stringify({ prompt, maxTokens }),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.error || `HTTP ${res.status}`);
  }

  const data = await res.json();
  return data.result || '';
}

async function consumeSseTextStream(
  res: Response,
  onUpdate: (fullText: string) => void
): Promise<string> {
  if (!res.body) {
    const data = await res.json().catch(() => ({}));
    const fallbackText = data.result || data.text || '';
    if (fallbackText) onUpdate(fallbackText);
    return fallbackText;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let fullText = '';
  let rafPending = false;

  const scheduleUpdate = () => {
    if (rafPending) return;
    rafPending = true;
    requestAnimationFrame(() => {
      rafPending = false;
      onUpdate(fullText);
    });
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line.startsWith('data:')) continue;
      const jsonStr = line.slice(5).trim();
      if (!jsonStr) continue;

      let parsed: { text?: string; error?: string; done?: boolean };
      try {
        parsed = JSON.parse(jsonStr);
      } catch {
        continue;
      }

      if (parsed.error) {
        throw new Error(parsed.error);
      }
      if (parsed.text) {
        fullText += parsed.text;
        scheduleUpdate();
      }
    }
  }

  // Final flush so the last chunk is always rendered
  onUpdate(fullText);
  return fullText;
}

/**
 * Streams a Gemini response in real time over SSE so text starts appearing immediately.
 */
export async function streamGemini(
  prompt: string,
  onUpdate: (fullText: string) => void,
  signal?: AbortSignal
): Promise<string> {
  const res = await fetch('/api/gemini/stream', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
      ...getApiKeyHeaders(),
    },
    body: JSON.stringify({ prompt }),
    signal,
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.error || `HTTP ${res.status}`);
  }

  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('text/event-stream')) {
    const data = await res.json().catch(() => ({}));
    const text = data.result || '';
    onUpdate(text);
    return text;
  }

  return consumeSseTextStream(res, onUpdate);
}

/**
 * Downscales very large raster images client-side before OCR upload to dramatically reduce
 * upload and Gemini vision latency without sacrificing text legibility.
 */
async function optimizeImageForOcr(file: File): Promise<File> {
  const isCompressibleImage =
    file.type.startsWith('image/') &&
    file.type !== 'image/svg+xml' &&
    file.size > OCR_COMPRESS_THRESHOLD_BYTES;

  if (!isCompressibleImage) return file;

  try {
    const bitmap = await createImageBitmap(file);
    const longestSide = Math.max(bitmap.width, bitmap.height);
    const scale = longestSide > MAX_OCR_IMAGE_DIMENSION ? MAX_OCR_IMAGE_DIMENSION / longestSide : 1;

    const targetWidth = Math.max(1, Math.round(bitmap.width * scale));
    const targetHeight = Math.max(1, Math.round(bitmap.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      bitmap.close();
      return file;
    }

    ctx.drawImage(bitmap, 0, 0, targetWidth, targetHeight);
    bitmap.close();

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', 0.86)
    );

    if (!blob || blob.size >= file.size) return file;

    const newName = file.name.replace(/\.[^.]+$/, '') + '.jpg';
    return new File([blob], newName, { type: 'image/jpeg' });
  } catch {
    return file;
  }
}

/**
 * Streams OCR extraction results over SSE with automatic large-image optimization.
 */
export async function streamOcr(
  file: File,
  onUpdate: (fullText: string) => void,
  signal?: AbortSignal
): Promise<string> {
  const preparedFile = await optimizeImageForOcr(file);
  const formData = new FormData();
  formData.append('file', preparedFile);

  const res = await fetch('/api/ocr/stream', {
    method: 'POST',
    headers: {
      Accept: 'text/event-stream',
      ...getApiKeyHeaders(),
    },
    body: formData,
    signal,
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.error || 'فشلت عملية استخراج النصوص.');
  }

  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('text/event-stream')) {
    const data = await res.json().catch(() => ({}));
    const text = data.text || '';
    onUpdate(text);
    return text;
  }

  return consumeSseTextStream(res, onUpdate);
}

/**
 * Extracts text from a PDF using cache lookup, deduplicated in-flight promises,
 * and parallel page batches for 3x-5x faster extraction.
 */
export async function extractPdfText(file: FileLike, maxChars = 12_000): Promise<string> {
  if (file?.name && file?.size) {
    const cached = getCachedPdfText(file.name, file.size);
    if (cached && cached.length >= Math.min(maxChars, 1000)) {
      return cached.substring(0, maxChars);
    }
  }

  if (!file || typeof file.arrayBuffer !== 'function') {
    const fallbackCached = file?.name && file?.size ? getCachedPdfText(file.name, file.size) : null;
    if (fallbackCached) return fallbackCached.substring(0, maxChars);
    throw new Error(
      'يرجى إعادة اختيار أو رفع ملف PDF الفعلي لأن النسخة المؤقتة غير متوفرة حالياً.'
    );
  }

  const dedupeKey = `${file.name}:${file.size}:${maxChars}`;
  const existingTask = inFlightExtractions.get(dedupeKey);
  if (existingTask) {
    return existingTask;
  }

  const task = (async () => {
    const [pdfjs, buffer] = await Promise.all([loadPdfJs(), file.arrayBuffer!()]);
    const pdf = await pdfjs.getDocument({
      data: buffer,
      ...PDFJS_DOCUMENT_OPTIONS,
    }).promise;

    let text = '';
    for (let start = 1; start <= pdf.numPages; start += PDF_EXTRACT_BATCH_SIZE) {
      const end = Math.min(pdf.numPages, start + PDF_EXTRACT_BATCH_SIZE - 1);
      const batchPromises: Promise<string>[] = [];

      for (let pageNum = start; pageNum <= end; pageNum++) {
        batchPromises.push(
          pdf
            .getPage(pageNum)
            .then((page: any) => page.getTextContent())
            .then((content: any) =>
              content.items.map((item: any) => item.str || '').join(' ')
            )
            .catch(() => '')
        );
      }

      const batchTexts = await Promise.all(batchPromises);
      text += `${batchTexts.join('\n')}\n`;
      if (text.length >= maxChars) break;
    }

    await pdf.destroy?.().catch(() => {});

    const extracted = text.trim().substring(0, maxChars);
    if (file.name && file.size && extracted) {
      saveToPdfCache(file.name, file.size, extracted);
    }

    return extracted;
  })();

  inFlightExtractions.set(dedupeKey, task);
  try {
    return await task;
  } finally {
    inFlightExtractions.delete(dedupeKey);
  }
}

/**
 * Silently pre-extracts PDF text right when the user selects a file so clicking Run is instant.
 */
export function warmExtractPdfText(file: FileLike, maxChars = 12_000): void {
  if (!file || typeof file.arrayBuffer !== 'function') return;
  void extractPdfText(file, maxChars).catch(() => {
    // Ignore background warm-up errors; explicit Run will surface actionable errors if needed.
  });
}
