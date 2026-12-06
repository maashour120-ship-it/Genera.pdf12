/// <reference types="vite/client" />

declare global {
  type ImageDataArray = any;

  interface Window {
    PDFLib?: any;
    pdfjsLib?: any;
    median?: { open?: { browser?: (opts: { url: string }) => void } };
    currentUser?: { uid: string; email: string; displayName: string } | null;
    triggerHistoryListener?: () => Promise<void>;
    getFileHistoryCache?: () => HistoryItem[];
    isHistoryLoaded?: () => boolean;
    saveFileHistory?: (fileName: string, toolName: string) => Promise<void>;
    fetchFileHistory?: () => Promise<HistoryItem[]>;
    renderHistory?: () => void;
    toggleLang?: () => void;
    toggleTheme?: () => void;
    [key: string]: any;
  }

  interface HistoryItem {
    id: string;
    uid: string;
    fileName: string;
    toolName: string;
    timestamp?: { seconds: number };
  }
}

export {};
