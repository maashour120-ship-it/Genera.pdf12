import { escapeHtml, showToast } from './utils';

const CACHE_KEY = 'pdf_processed_cache';
const MAX_CACHE_ENTRIES = 10;

export interface CachedPdfEntry {
  name: string;
  size: number;
  text: string;
  timestamp: number;
}

type RecentFileHandler = (entry: CachedPdfEntry, tool: string) => void;
let onRecentFileSelected: RecentFileHandler | null = null;

export function setRecentFileHandler(handler: RecentFileHandler): void {
  onRecentFileSelected = handler;
}

export function getPdfCache(): CachedPdfEntry[] {
  try {
    return JSON.parse(localStorage.getItem(CACHE_KEY) || '[]');
  } catch {
    return [];
  }
}

export function getCachedPdfText(name: string, size: number): string | null {
  const match = getPdfCache().find((item) => item.name === name && item.size === size);
  return match ? match.text : null;
}

export function saveToPdfCache(name: string, size: number, text: string): void {
  try {
    let cache = getPdfCache().filter((item) => !(item.name === name && item.size === size));
    cache.unshift({ name, size, text, timestamp: Date.now() });

    if (cache.length > MAX_CACHE_ENTRIES) {
      cache = cache.slice(0, MAX_CACHE_ENTRIES);
    }

    let saved = false;
    let attempts = 0;
    while (!saved && attempts < 5) {
      try {
        localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
        saved = true;
      } catch {
        if (cache.length > 1) {
          cache.pop();
          attempts += 1;
        } else {
          break;
        }
      }
    }

    renderRecentFilesLists();
  } catch (err) {
    console.error('Error saving to PDF cache:', err);
  }
}

export function selectRecentFile(index: number, tool: string): void {
  try {
    const fileItem = getPdfCache()[index];
    if (!fileItem) return;

    showToast(`📂 تم تحميل: ${fileItem.name} من الذاكرة المؤقتة`);
    if (onRecentFileSelected) {
      onRecentFileSelected(fileItem, tool);
    }
  } catch (err) {
    console.error('Error selecting recent file:', err);
  }
}

export function renderRecentFilesLists(): void {
  try {
    const cache = getPdfCache();
    const containers = document.querySelectorAll<HTMLElement>('.recent-files-container');

    containers.forEach((container) => {
      const tool = container.getAttribute('data-tool');
      if (!tool) return;

      if (cache.length === 0) {
        container.innerHTML = '';
        container.style.display = 'none';
        return;
      }

      container.style.display = 'block';
      const safeTool = escapeHtml(tool);
      const buttons = cache
        .map((item, idx) => {
          const formattedSize = `${(item.size / 1024).toFixed(1)} KB`;
          const safeName = escapeHtml(item.name);
          return `
            <button
              type="button"
              class="icon-btn"
              style="padding: 5px 8px; font-size: 11px; display: inline-flex; align-items: center; gap: 4px; background: var(--card); border: 1px solid var(--border); border-radius: 8px; cursor: pointer; color: var(--text); font-weight: 500;"
              onclick="selectRecentFile(${idx}, '${safeTool}')"
            >
              <span>📄</span>
              <span style="max-width: 110px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;" title="${safeName}">${safeName}</span>
              <span style="font-size: 8px; opacity: 0.6;">(${formattedSize})</span>
            </button>
          `;
        })
        .join('');

      container.innerHTML = `
        <div style="margin-top: 15px; direction: rtl; text-align: right;">
          <p style="font-size: 11px; font-weight: bold; color: var(--muted); margin-bottom: 6px; display: flex; align-items: center; gap: 5px;">
            🕒 ملفات معالجة مؤخراً (تحميل سريع):
          </p>
          <div style="display: flex; gap: 6px; flex-wrap: wrap;">
            ${buttons}
          </div>
        </div>
      `;
    });
  } catch (err) {
    console.error('Error rendering recent files list:', err);
  }
}
