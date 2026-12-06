const PDFJS_VERSION = '3.11.174';
const PDFJS_CDN_BASE = `https://unpkg.com/pdfjs-dist@${PDFJS_VERSION}`;

export const PDFJS_DOCUMENT_OPTIONS = {
  cMapUrl: `${PDFJS_CDN_BASE}/cmaps/`,
  cMapPacked: true,
  standardFontDataUrl: `${PDFJS_CDN_BASE}/standard_fonts/`,
  fontExtraProperties: true,
  disableFontFace: false,
} as const;

let loadPromise: Promise<any> | null = null;

/**
 * Lazily loads PDF.js from CDN once per browser session and configures its worker.
 */
export async function loadPdfJs(): Promise<any> {
  if (typeof window !== 'undefined' && window.pdfjsLib) {
    return window.pdfjsLib;
  }

  if (loadPromise) {
    return loadPromise;
  }

  loadPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = `${PDFJS_CDN_BASE}/build/pdf.min.js`;
    script.onload = () => {
      if (window.pdfjsLib) {
        window.pdfjsLib.GlobalWorkerOptions.workerSrc = `${PDFJS_CDN_BASE}/build/pdf.worker.min.js`;
        resolve(window.pdfjsLib);
      } else {
        loadPromise = null;
        reject(new Error('Failed to load pdfjsLib from window'));
      }
    };
    script.onerror = () => {
      loadPromise = null;
      reject(new Error('Failed to load pdf.js script'));
    };
    document.head.appendChild(script);
  });

  return loadPromise;
}
