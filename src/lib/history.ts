let fileHistoryCache: HistoryItem[] = [];
let historyLoaded = false;

export function getFileHistoryCache(): HistoryItem[] {
  return fileHistoryCache;
}

export function isHistoryLoaded(): boolean {
  return historyLoaded;
}

export async function refreshFileHistory(): Promise<void> {
  if (!window.currentUser) {
    fileHistoryCache = [];
    historyLoaded = false;
    notifyHistoryPage();
    return;
  }

  try {
    const res = await fetch('/api/history');
    if (res.ok) {
      const data = await res.json();
      fileHistoryCache = data.history || [];
      historyLoaded = true;
      notifyHistoryPage();
    } else {
      console.error('Failed to load history from server');
    }
  } catch (error) {
    console.error('Error loading history from server:', error);
    const container = document.getElementById('history-list');
    if (container) {
      container.innerHTML =
        '<div class="loading-state">فشل تحميل السجل. تأكد من إعدادات قاعدة البيانات.</div>';
    }
  }
}

export async function saveFileHistory(fileName: string, toolName: string): Promise<void> {
  if (!window.currentUser) return;

  try {
    const res = await fetch('/api/history', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fileName, toolName }),
    });

    if (res.ok) {
      await refreshFileHistory();
    }
  } catch (error) {
    console.error('Error saving file history:', error);
  }
}

export async function fetchFileHistory(): Promise<HistoryItem[]> {
  if (!window.currentUser) return [];

  try {
    const res = await fetch('/api/history');
    if (res.ok) {
      const data = await res.json();
      return data.history || [];
    }
    return [];
  } catch (error) {
    console.error('Error fetching file history:', error);
    return [];
  }
}

function notifyHistoryPage(): void {
  const historyPage = document.getElementById('page-history');
  if (historyPage?.classList.contains('active') && window.renderHistory) {
    window.renderHistory();
  }
}

export function registerHistoryGlobals(): void {
  window.triggerHistoryListener = refreshFileHistory;
  window.getFileHistoryCache = getFileHistoryCache;
  window.isHistoryLoaded = isHistoryLoaded;
  window.saveFileHistory = saveFileHistory;
  window.fetchFileHistory = fetchFileHistory;
}
