import { renderRecentFilesLists } from './pdfCache';
import { addFilesArr } from './pdfBasic';
import { escapeHtml } from './utils';

let lang: 'ar' | 'en' = 'ar';
let dark = false;

const AI_PAGES_WITH_RECENT = new Set(['summarize', 'studynote', 'chat', 'translate', 'compare']);

export function initTheme(): void {
  const saved = localStorage.getItem('theme');
  dark = saved === 'dark';
  document.documentElement.classList.toggle('dark', dark);
}

export function toggleTheme(): void {
  dark = !dark;
  document.documentElement.classList.toggle('dark', dark);
  const icon = document.getElementById('themeIcon');
  if (icon) icon.textContent = dark ? '☀️' : '🌙';
  localStorage.setItem('theme', dark ? 'dark' : 'light');
}

export function toggleLang(): void {
  lang = lang === 'ar' ? 'en' : 'ar';
  const isAr = lang === 'ar';
  document.documentElement.setAttribute('lang', lang);
  document.documentElement.setAttribute('dir', isAr ? 'rtl' : 'ltr');

  const langBtn = document.getElementById('langBtn');
  if (langBtn) langBtn.textContent = isAr ? 'EN' : 'عربي';

  const logoText = document.getElementById('logoText');
  if (logoText) logoText.textContent = isAr ? 'أدوات PDF الذكية' : 'Smart PDF Tools';
}

export function goPage(id: string): void {
  document.querySelectorAll('.page').forEach((p) => p.classList.remove('active'));
  document
    .querySelectorAll<HTMLElement>('.nav-link')
    .forEach((btn) => btn.classList.toggle('active', btn.dataset.page === id));

  const target = document.getElementById(`page-${id}`);
  if (target) target.classList.add('active');

  window.scrollTo(0, 0);

  if (id === 'history') renderHistory();
  if (AI_PAGES_WITH_RECENT.has(id)) renderRecentFilesLists();
}

export function toggleNavMenu(): void {
  const toggle = document.getElementById('navToggle');
  const dropdown = document.getElementById('navDropdown');
  if (!toggle || !dropdown) return;

  const isOpen = dropdown.classList.contains('open');
  dropdown.classList.toggle('open', !isOpen);
  toggle.classList.toggle('open', !isOpen);
}

export function navGoPage(page: string): void {
  document.getElementById('navDropdown')?.classList.remove('open');
  document.getElementById('navToggle')?.classList.remove('open');
  document
    .querySelectorAll<HTMLElement>('#navDropdown .nav-link')
    .forEach((btn) => btn.classList.toggle('active', btn.dataset.page === page));
  goPage(page);
}

export function initNavigationListeners(): void {
  document.addEventListener('click', (event) => {
    const nav = document.getElementById('mainNav');
    const dropdown = document.getElementById('navDropdown');
    const target = event.target as Node | null;

    if (nav && dropdown && target && !nav.contains(target) && !dropdown.contains(target)) {
      dropdown.classList.remove('open');
      document.getElementById('navToggle')?.classList.remove('open');
    }
  });
}

export function dragOver(event: DragEvent, id: string): void {
  event.preventDefault();
  document.getElementById(id)?.classList.add('drag-over');
}

export function dragLeave(id: string): void {
  document.getElementById(id)?.classList.remove('drag-over');
}

export function dropFiles(event: DragEvent, type: string): void {
  event.preventDefault();
  const files = event.dataTransfer ? Array.from(event.dataTransfer.files) : [];
  if (type === 'merge') {
    addFilesArr(files, 'merge');
  }
}

export function renderHistory(): void {
  const loadingEl = document.getElementById('history-loading');
  const emptyEl = document.getElementById('history-empty');
  const loggedOutEl = document.getElementById('history-logged-out');
  const listContainer = document.getElementById('history-list');

  if (!loadingEl || !emptyEl || !loggedOutEl || !listContainer) return;

  loadingEl.style.display = 'none';
  emptyEl.style.display = 'none';
  loggedOutEl.style.display = 'none';
  listContainer.style.display = 'none';

  if (!window.currentUser) {
    loggedOutEl.style.display = 'block';
    return;
  }

  const loaded = window.isHistoryLoaded ? window.isHistoryLoaded() : false;
  if (!loaded) {
    loadingEl.style.display = 'block';
    return;
  }

  const list = window.getFileHistoryCache ? window.getFileHistoryCache() : [];
  if (!list.length) {
    emptyEl.style.display = 'block';
    return;
  }

  listContainer.innerHTML = list
    .map((item) => {
      const date = item.timestamp
        ? new Date(item.timestamp.seconds * 1000).toLocaleString('ar-EG')
        : '...';
      return `
        <div class="file-item">
          <div class="file-info">
            <span class="file-icon">📄</span>
            <div>
              <div class="file-name">${escapeHtml(item.fileName)}</div>
              <div class="file-size">${escapeHtml(item.toolName)} • ${escapeHtml(date)}</div>
            </div>
          </div>
        </div>
      `;
    })
    .join('');

  listContainer.style.display = 'block';
}
