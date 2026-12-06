import { setRecentFileHandler, type CachedPdfEntry } from './pdfCache';
import {
  buildPrintHTML,
  escapeHtml,
  extractPdfText,
  htmlFromText,
  openPrintWindow,
  showToast,
  streamGemini,
  streamOcr,
  warmExtractPdfText,
  type FileLike,
} from './utils';

interface ChatTurn {
  role: 'user';
  q: string;
  a?: string;
}

let sumFile: FileLike | null = null;
let studynoteFile: FileLike | null = null;
let chatFile: FileLike | null = null;
let chatHistory: ChatTurn[] = [];
let chatPdfText = '';
let trFile: FileLike | null = null;
let cmpFile1: FileLike | null = null;
let cmpFile2: FileLike | null = null;

const activeControllers: Record<string, AbortController | null> = {};

function nextAbortSignal(key: string): AbortSignal {
  activeControllers[key]?.abort();
  const controller = new AbortController();
  activeControllers[key] = controller;
  return controller.signal;
}

function abortActive(key: string): void {
  activeControllers[key]?.abort();
  activeControllers[key] = null;
}

function isAbortError(err: unknown): boolean {
  return err instanceof Error && err.name === 'AbortError';
}

function formatMultilineSafe(text: string): string {
  return escapeHtml(text).replace(/\n/g, '<br>');
}

function renderStreamingContent(el: HTMLElement | null, text: string, streaming: boolean): void {
  if (!el) return;
  el.innerHTML =
    formatMultilineSafe(text) +
    (streaming ? '<span class="ai-streaming-cursor" aria-hidden="true"></span>' : '');
}

export function initAiTools(): void {
  setRecentFileHandler((entry: CachedPdfEntry, tool: string) => {
    const cachedFile: FileLike = { name: entry.name, size: entry.size };

    if (tool === 'summarize') {
      window._activeSumCachedText = entry.text;
      sumFile = cachedFile;
      window.saveFileHistory?.(entry.name, 'أداة التلخيص الذكي');
      const nameEl = document.getElementById('sum-file-name');
      const infoEl = document.getElementById('sum-file-info');
      const dzEl = document.getElementById('sum-dz');
      if (nameEl) nameEl.textContent = `📄 ${entry.name} (مخزن مؤقتاً)`;
      if (infoEl) infoEl.style.display = 'block';
      if (dzEl) dzEl.style.display = 'none';
    } else if (tool === 'studynote') {
      window._activeStudynoteCachedText = entry.text;
      studynoteFile = cachedFile;
      window.saveFileHistory?.(entry.name, 'مذكرة من كتاب');
      const nameEl = document.getElementById('studynote-file-name');
      const infoEl = document.getElementById('studynote-file-info');
      const dzEl = document.getElementById('studynote-dz');
      if (nameEl) nameEl.textContent = `📄 ${entry.name} (مخزن مؤقتاً)`;
      if (infoEl) infoEl.style.display = 'block';
      if (dzEl) dzEl.style.display = 'none';
    } else if (tool === 'chat') {
      chatFile = cachedFile;
      chatHistory = [];
      chatPdfText = entry.text;
      window.saveFileHistory?.(entry.name, 'تحدث مع PDF');
      const dzEl = document.getElementById('chat-dz');
      const areaEl = document.getElementById('chat-area');
      const nameEl = document.getElementById('chat-file-name');
      const msgsEl = document.getElementById('chat-messages');
      if (dzEl) dzEl.style.display = 'none';
      if (areaEl) areaEl.style.display = 'block';
      if (nameEl) nameEl.textContent = `📄 ${entry.name} (مخزن مؤقتاً)`;
      if (msgsEl) {
        msgsEl.innerHTML = `<div class="chat-msg ai">مرحباً! تم تحميل <strong>${escapeHtml(entry.name)}</strong> مباشرةً من التخزين المؤقت في جهازك. اسألني أي سؤال عنه بدون الحاجة لرفعه.</div>`;
      }
    } else if (tool === 'translate') {
      window._activeTrCachedText = entry.text;
      trFile = cachedFile;
      window.saveFileHistory?.(entry.name, 'ترجمة فورية');
      const nameEl = document.getElementById('tr-file-name');
      const optionsEl = document.getElementById('tr-options');
      const dzEl = document.getElementById('tr-dz');
      if (nameEl) nameEl.textContent = `📄 ${entry.name} (مخزن مؤقتاً)`;
      if (optionsEl) optionsEl.style.display = 'block';
      if (dzEl) dzEl.style.display = 'none';
    } else if (tool === 'compare1') {
      window._activeCmp1CachedText = entry.text;
      cmpFile1 = cachedFile;
      window.saveFileHistory?.(entry.name, 'مقارنة الملفات');
      const nameEl = document.getElementById('cmp-name1');
      if (nameEl) nameEl.textContent = `✅ ${entry.name} (مخزن مؤقتاً)`;
      if (cmpFile1 && cmpFile2) {
        const actEl = document.getElementById('cmp-action');
        if (actEl) actEl.style.display = 'flex';
      }
    } else if (tool === 'compare2') {
      window._activeCmp2CachedText = entry.text;
      cmpFile2 = cachedFile;
      window.saveFileHistory?.(entry.name, 'مقارنة الملفات');
      const nameEl = document.getElementById('cmp-name2');
      if (nameEl) nameEl.textContent = `✅ ${entry.name} (مخزن مؤقتاً)`;
      if (cmpFile1 && cmpFile2) {
        const actEl = document.getElementById('cmp-action');
        if (actEl) actEl.style.display = 'flex';
      }
    }
  });
}

// ===================== SUMMARIZE =====================

export function handleSumFile(file?: File): void {
  if (!file) return;
  sumFile = file;
  warmExtractPdfText(file, 12_000);
  window.saveFileHistory?.(file.name, 'أداة التلخيص الذكي');

  const nameEl = document.getElementById('sum-file-name');
  const infoEl = document.getElementById('sum-file-info');
  const dzEl = document.getElementById('sum-dz');
  if (nameEl) nameEl.textContent = `📄 ${file.name}`;
  if (infoEl) infoEl.style.display = 'block';
  if (dzEl) dzEl.style.display = 'none';
}

export async function runSummarize(): Promise<void> {
  if (!sumFile) return;
  const signal = nextAbortSignal('summarize');
  const resultEl = document.getElementById('sum-result');
  if (resultEl) {
    resultEl.innerHTML =
      '<div class="ai-loading"><div class="spinner"></div><p>جاري استخراج النص وتلخيصه...</p></div>';
  }

  try {
    const text = await extractPdfText(sumFile, 12_000);
    if (signal.aborted) return;
    if (text.length < 30) throw new Error('لم نتمكن من استخراج نص كافٍ.');

    const typeEl = document.getElementById('sum-type') as HTMLSelectElement | null;
    const type = typeEl?.value || 'short';
    const instructions: Record<string, string> = {
      short: 'لخص في 5-7 نقاط رئيسية بوضوح وإيجاز',
      detailed: 'اكتب ملخصاً تفصيلياً منظماً بعناوين واضحة',
      bullets: 'حوّل إلى قائمة نقاط منظمة ومباشرة',
    };

    let outputBox: HTMLElement | null = null;
    const ensureCard = () => {
      if (outputBox || !resultEl) return;
      resultEl.innerHTML = `
        <div class="section-card" style="margin-top:16px;">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
            <h3>🧠 الملخص</h3>
            <div style="display:flex;gap:8px;">
              <button class="btn-secondary" style="padding:6px 12px;font-size:12px;" onclick="copyText('sum-text')">📋 نسخ</button>
              <button class="btn-primary" style="padding:6px 12px;font-size:12px;" onclick="exportSummaryPDF()">⬇️ PDF</button>
            </div>
          </div>
          <div class="ai-result-box" id="sum-text"></div>
        </div>`;
      outputBox = document.getElementById('sum-text');
    };

    const result = await streamGemini(
      `${instructions[type] || instructions.short}:\n\n${text}`,
      (partial) => {
        ensureCard();
        renderStreamingContent(outputBox, partial, true);
      },
      signal
    );

    if (signal.aborted) return;
    ensureCard();
    renderStreamingContent(outputBox, result, false);
    window._sumResult = result;
    window._sumFileName = sumFile.name.replace(/\.pdf$/i, '');
  } catch (err: any) {
    if (isAbortError(err)) return;
    if (resultEl) {
      resultEl.innerHTML = `<div class="info-box" style="color:#ef4444;border-color:#fca5a5;background:#fef2f2;">❌ ${escapeHtml(err.message)}</div>`;
    }
  }
}

export function exportSummaryPDF(): void {
  if (!window._sumResult) return;
  const html = buildPrintHTML(
    `ملخص: ${window._sumFileName || 'ملخص'}`,
    htmlFromText(window._sumResult),
    'Cairo',
    '13',
    '#1d4ed8',
    'classic'
  );
  openPrintWindow(html);
  showToast('✅ افتحت نافذة المعاينة');
}

// ===================== STUDY NOTE =====================

export function handleStudynoteFile(file?: File): void {
  if (!file) return;
  studynoteFile = file;
  warmExtractPdfText(file, 15_000);
  window.saveFileHistory?.(file.name, 'مذكرة من كتاب');

  const nameEl = document.getElementById('studynote-file-name');
  const infoEl = document.getElementById('studynote-file-info');
  const dzEl = document.getElementById('studynote-dz');
  if (nameEl) nameEl.textContent = `📄 ${file.name}`;
  if (infoEl) infoEl.style.display = 'block';
  if (dzEl) dzEl.style.display = 'none';
}

export async function runStudynote(): Promise<void> {
  if (!studynoteFile) return;
  const signal = nextAbortSignal('studynote');
  const resultEl = document.getElementById('studynote-result');
  if (resultEl) {
    resultEl.innerHTML =
      '<div class="ai-loading"><div class="spinner"></div><p>جاري تحليل الكتاب وإنشاء المذكرة والأسئلة...</p></div>';
  }

  try {
    const text = await extractPdfText(studynoteFile, 15_000);
    if (signal.aborted) return;
    if (text.length < 30) throw new Error('لم نتمكن من استخراج نص كافٍ.');

    const prompt = `أنت معلم خبير وصانع محتوى تعليمي. بناءً على النص التالي المستخرج من كتاب أو ملف تعليمي، قم بإعداد مذكرة منظمة للطلاب تتضمن:
1. ملخص واضح لأهم المفاهيم والأفكار مستخدما نقاط والتنسيق الجيد.
2. أسئلة متوقعة تغطي أهم أجزاء النص (5 أسئلة اختيار من متعدد، 5 أسئلة صح وخطأ، 3 أسئلة مقالية قصيرة).
3. إجابات نموذجية واضحة للأسئلة في نهاية المذكرة مفصولة بخط.
النص:
${text}`;

    let outputBox: HTMLElement | null = null;
    const ensureCard = () => {
      if (outputBox || !resultEl) return;
      resultEl.innerHTML = `
        <div class="section-card" style="margin-top:16px;">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
            <h3>📚 المذكرة</h3>
            <div style="display:flex;gap:8px;">
              <button class="btn-secondary" style="padding:6px 12px;font-size:12px;" onclick="copyText('studynote-text')">📋 نسخ</button>
              <button class="btn-primary" style="padding:6px 12px;font-size:12px;" onclick="exportStudynotePDF()">⬇️ PDF</button>
            </div>
          </div>
          <div class="ai-result-box" id="studynote-text"></div>
        </div>`;
      outputBox = document.getElementById('studynote-text');
    };

    const result = await streamGemini(
      prompt,
      (partial) => {
        ensureCard();
        renderStreamingContent(outputBox, partial, true);
      },
      signal
    );

    if (signal.aborted) return;
    ensureCard();
    renderStreamingContent(outputBox, result, false);
    window._studynoteResult = result;
    window._studynoteFileName = studynoteFile.name.replace(/\.pdf$/i, '');
  } catch (err: any) {
    if (isAbortError(err)) return;
    if (resultEl) {
      resultEl.innerHTML = `<div class="info-box" style="color:#ef4444;border-color:#fca5a5;background:#fef2f2;">❌ ${escapeHtml(err.message)}</div>`;
    }
  }
}

export function exportStudynotePDF(): void {
  if (!window._studynoteResult) return;
  const html = buildPrintHTML(
    `مذكرة: ${window._studynoteFileName || ''}`,
    htmlFromText(window._studynoteResult),
    'Cairo',
    '13',
    '#ef4444',
    'classic'
  );
  openPrintWindow(html);
  showToast('✅ افتحت نافذة المعاينة');
}

// ===================== OCR =====================

export async function handleOcrFile(file?: File): Promise<void> {
  if (!file) return;
  const signal = nextAbortSignal('ocr');
  window.saveFileHistory?.(file.name, 'استخراج نصوص OCR');

  const dzEl = document.getElementById('ocr-dz');
  const resultEl = document.getElementById('ocr-result');
  if (dzEl) dzEl.style.display = 'none';
  if (resultEl) {
    resultEl.innerHTML =
      '<div class="ai-loading"><div class="spinner"></div><p>جاري استخراج النصوص بدقة وسرعة عالية...</p></div>';
  }

  let outputBox: HTMLElement | null = null;
  const ensureCard = () => {
    if (outputBox || !resultEl) return;
    resultEl.innerHTML = `
      <div class="section-card" style="margin-top:16px;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
          <h3>📝 النص المستخرج</h3>
          <div style="display:flex;gap:8px;">
            <button class="btn-secondary" style="padding:6px 12px;font-size:12px;" onclick="copyText('ocr-text')">📋 نسخ</button>
            <button class="btn-primary" style="padding:6px 12px;font-size:12px;background:var(--muted);" onclick="resetOcr()">🔄 رفع ملف آخر</button>
          </div>
        </div>
        <div class="ai-result-box" id="ocr-text"></div>
      </div>`;
    outputBox = document.getElementById('ocr-text');
  };

  try {
    const text = await streamOcr(
      file,
      (partial) => {
        ensureCard();
        renderStreamingContent(outputBox, partial, true);
      },
      signal
    );

    if (signal.aborted) return;
    ensureCard();
    if (outputBox) {
      outputBox.innerHTML = text
        ? formatMultilineSafe(text)
        : 'لم نتمكن من العثور على أي نصوص في هذا الملف.';
    }
  } catch (err: any) {
    if (isAbortError(err)) return;
    if (resultEl) {
      resultEl.innerHTML = `
        <div class="info-box" style="color:#ef4444;border-color:#fca5a5;background:#fef2f2;">
          ❌ حدث خطأ: ${escapeHtml(err.message)}
          <div style="margin-top:10px;">
            <button class="btn-primary" style="font-size:11px;padding:4px 8px;" onclick="resetOcr()">إعادة المحاولة / رفع ملف آخر</button>
          </div>
        </div>`;
    }
  }
}

export function resetOcr(): void {
  abortActive('ocr');
  const input = document.getElementById('ocr-input') as HTMLInputElement | null;
  const dzEl = document.getElementById('ocr-dz');
  const resultEl = document.getElementById('ocr-result');
  if (input) input.value = '';
  if (dzEl) dzEl.style.display = 'block';
  if (resultEl) resultEl.innerHTML = '';
}

// ===================== CHAT =====================

export function handleChatFile(file?: File): void {
  if (!file) return;
  abortActive('chat');
  chatFile = file;
  chatHistory = [];
  chatPdfText = '';
  // Pre-extract PDF text immediately so the first question gets an instant start
  void extractPdfText(file, 10_000)
    .then((extracted) => {
      if (chatFile === file) {
        chatPdfText = extracted;
      }
    })
    .catch(() => {});

  window.saveFileHistory?.(file.name, 'تحدث مع PDF');

  const dzEl = document.getElementById('chat-dz');
  const areaEl = document.getElementById('chat-area');
  const nameEl = document.getElementById('chat-file-name');
  const msgsEl = document.getElementById('chat-messages');

  if (dzEl) dzEl.style.display = 'none';
  if (areaEl) areaEl.style.display = 'block';
  if (nameEl) nameEl.textContent = `📄 ${file.name}`;
  if (msgsEl) {
    msgsEl.innerHTML = `<div class="chat-msg ai">مرحباً! رفعت <strong>${escapeHtml(file.name)}</strong>. اسألني أي سؤال عنه.</div>`;
  }
}

export function resetChat(): void {
  abortActive('chat');
  chatFile = null;
  chatHistory = [];
  chatPdfText = '';
  const dzEl = document.getElementById('chat-dz');
  const areaEl = document.getElementById('chat-area');
  const msgsEl = document.getElementById('chat-messages');
  if (dzEl) dzEl.style.display = 'block';
  if (areaEl) areaEl.style.display = 'none';
  if (msgsEl) msgsEl.innerHTML = '';
}

export async function sendChatMsg(): Promise<void> {
  if (!chatFile) return;

  const input = document.getElementById('chat-q') as HTMLInputElement | null;
  const msgs = document.getElementById('chat-messages');
  const question = input?.value.trim() || '';
  if (!question || !input || !msgs) return;

  const signal = nextAbortSignal('chat');
  input.value = '';
  msgs.innerHTML += `<div class="chat-msg user">${escapeHtml(question)}</div>`;

  const replyEl = document.createElement('div');
  replyEl.className = 'chat-msg ai';
  replyEl.innerHTML = '<em>جاري التفكير...</em>';
  msgs.appendChild(replyEl);
  msgs.scrollTop = msgs.scrollHeight;

  try {
    if (!chatPdfText) {
      chatPdfText = await extractPdfText(chatFile, 10_000);
      if (signal.aborted) return;
    }

    chatHistory.push({ role: 'user', q: question });
    const context = chatHistory
      .slice(-4)
      .map((turn) => `س: ${turn.q}\nج: ${turn.a || ''}`)
      .join('\n');

    const answer = await streamGemini(
      `أنت مساعد يجيب بسرعة ودقة وإيجاز على أسئلة حول ملف PDF:\n${chatPdfText}\n\n${context}\n\nالسؤال: ${question}`,
      (partial) => {
        renderStreamingContent(replyEl, partial, true);
        msgs.scrollTop = msgs.scrollHeight;
      },
      signal
    );

    if (signal.aborted) return;
    chatHistory[chatHistory.length - 1].a = answer;
    renderStreamingContent(replyEl, answer, false);
    msgs.scrollTop = msgs.scrollHeight;
  } catch (err: any) {
    if (isAbortError(err)) return;
    replyEl.textContent = `❌ ${err.message}`;
  }
}

// ===================== TRANSLATE =====================

export function handleTrFile(file?: File): void {
  if (!file) return;
  trFile = file;
  warmExtractPdfText(file, 8_000);
  window.saveFileHistory?.(file.name, 'ترجمة فورية');

  const nameEl = document.getElementById('tr-file-name');
  const optionsEl = document.getElementById('tr-options');
  const dzEl = document.getElementById('tr-dz');
  if (nameEl) nameEl.textContent = `📄 ${file.name}`;
  if (optionsEl) optionsEl.style.display = 'block';
  if (dzEl) dzEl.style.display = 'none';
}

export async function runTranslate(): Promise<void> {
  if (!trFile) return;
  const signal = nextAbortSignal('translate');
  const langEl = document.getElementById('tr-lang') as HTMLSelectElement | null;
  const targetLang = langEl?.value || 'الإنجليزية';
  const resultEl = document.getElementById('tr-result');

  if (resultEl) {
    resultEl.innerHTML =
      '<div class="ai-loading"><div class="spinner"></div><p>جاري الترجمة...</p></div>';
  }

  try {
    const text = await extractPdfText(trFile, 8_000);
    if (signal.aborted) return;
    if (text.length < 20) throw new Error('لم نتمكن من استخراج نص كافٍ.');

    let outputBox: HTMLElement | null = null;
    const ensureCard = () => {
      if (outputBox || !resultEl) return;
      resultEl.innerHTML = `
        <div class="section-card" style="margin-top:16px;">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
            <h3>🌐 الترجمة — ${escapeHtml(targetLang)}</h3>
            <button class="btn-secondary" style="padding:6px 12px;font-size:12px;" onclick="copyText('tr-text')">📋 نسخ</button>
          </div>
          <div class="ai-result-box" id="tr-text"></div>
        </div>`;
      outputBox = document.getElementById('tr-text');
    };

    const result = await streamGemini(
      `ترجم إلى ${targetLang} بشكل احترافي ومباشر دون مقدمات:\n\n${text}`,
      (partial) => {
        ensureCard();
        renderStreamingContent(outputBox, partial, true);
      },
      signal
    );

    if (signal.aborted) return;
    ensureCard();
    renderStreamingContent(outputBox, result, false);
  } catch (err: any) {
    if (isAbortError(err)) return;
    if (resultEl) {
      resultEl.innerHTML = `<div class="info-box" style="color:#ef4444;">❌ ${escapeHtml(err.message)}</div>`;
    }
  }
}

// ===================== COMPARE =====================

export function handleCmpFile(file: File | undefined, slot: 1 | 2): void {
  if (!file) return;
  warmExtractPdfText(file, 5_000);
  window.saveFileHistory?.(file.name, 'مقارنة الملفات');

  if (slot === 1) {
    cmpFile1 = file;
    const name1 = document.getElementById('cmp-name1');
    if (name1) name1.textContent = `✅ ${file.name}`;
  } else {
    cmpFile2 = file;
    const name2 = document.getElementById('cmp-name2');
    if (name2) name2.textContent = `✅ ${file.name}`;
  }

  if (cmpFile1 && cmpFile2) {
    const actEl = document.getElementById('cmp-action');
    if (actEl) actEl.style.display = 'flex';
  }
}

export async function runCompare(): Promise<void> {
  if (!cmpFile1 || !cmpFile2) return;
  const signal = nextAbortSignal('compare');
  const resultEl = document.getElementById('cmp-result');
  if (resultEl) {
    resultEl.innerHTML =
      '<div class="ai-loading"><div class="spinner"></div><p>جاري المقارنة...</p></div>';
  }

  try {
    const [t1, t2] = await Promise.all([
      extractPdfText(cmpFile1, 5_000),
      extractPdfText(cmpFile2, 5_000),
    ]);
    if (signal.aborted) return;

    let outputBox: HTMLElement | null = null;
    const ensureCard = () => {
      if (outputBox || !resultEl) return;
      resultEl.innerHTML = `
        <div class="section-card" style="margin-top:16px;">
          <h3>📑 نتيجة المقارنة</h3>
          <div class="ai-result-box" id="cmp-text"></div>
        </div>`;
      outputBox = document.getElementById('cmp-text');
    };

    const result = await streamGemini(
      `قارن بين هذين الملفين:\nالملف الأول (${cmpFile1.name}):\n${t1}\n\nالملف الثاني (${cmpFile2.name}):\n${t2}\n\nأخبرني: أوجه التشابه، الاختلافات، ما أُضيف، ما حُذف، التقييم العام.`,
      (partial) => {
        ensureCard();
        renderStreamingContent(outputBox, partial, true);
      },
      signal
    );

    if (signal.aborted) return;
    ensureCard();
    renderStreamingContent(outputBox, result, false);
  } catch (err: any) {
    if (isAbortError(err)) return;
    if (resultEl) {
      resultEl.innerHTML = `<div class="info-box" style="color:#ef4444;">❌ ${escapeHtml(err.message)}</div>`;
    }
  }
}

// ===================== AI CREATE =====================

const AI_CREATE_TYPES: Record<string, string> = {
  report: 'تقرير',
  letter: 'خطاب رسمي',
  proposal: 'عرض مشروع',
  summary: 'ملخص',
  plan: 'خطة عمل',
  cv: 'سيرة ذاتية',
  other: 'مستند',
};

export async function runAiCreate(): Promise<void> {
  const descEl = document.getElementById('aicreate-desc') as HTMLTextAreaElement | null;
  const typeEl = document.getElementById('aic-type') as HTMLSelectElement | null;
  const btn = document.getElementById('btn-aic-run') as HTMLButtonElement | null;
  const resultEl = document.getElementById('aic-result');

  const desc = descEl?.value.trim() || '';
  if (!desc) {
    showToast('❌ أدخل وصف الملف');
    return;
  }

  const signal = nextAbortSignal('aicreate');
  const type = typeEl?.value || 'other';
  const typeName = AI_CREATE_TYPES[type] || 'مستند';

  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<span class="btn-ai-icon">⏳</span><span>جاري الإنشاء والتنسيق...</span>';
  }
  if (resultEl) {
    resultEl.innerHTML =
      '<div class="ai-loading"><div class="spinner"></div><p>الذكاء الاصطناعي يُنشئ ويُنسّق مستندك الاحترافي...</p></div>';
  }

  try {
    const prompt = `أنشئ ${typeName} احترافياً باللغة العربية بناءً على هذا الطلب: "${desc}"

يجب أن يكون المستند منظماً بعناوين واضحة
أعد المحتوى فقط بدون أي مقدمة.`;

    let outputBox: HTMLElement | null = null;
    const ensureCard = () => {
      if (outputBox || !resultEl) return;
      resultEl.innerHTML = `
        <div class="section-card" style="margin-top:16px;">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;">
            <div><h3>✨ ${escapeHtml(typeName)} جاهز</h3></div>
            <div style="display:flex;gap:8px;">
              <button class="btn-secondary" style="padding:8px 14px;font-size:12px;" onclick="copyText('aic-preview-text')">📋 نسخ</button>
              <button class="btn-ai" style="padding:8px 18px;font-size:13px;" onclick="openPrintWindow(window._lastAicHtml)">🖨️ طباعة / PDF</button>
            </div>
          </div>
          <div class="ai-result-box" id="aic-preview-text"></div>
        </div>`;
      outputBox = document.getElementById('aic-preview-text');
    };

    const result = await streamGemini(
      prompt,
      (partial) => {
        ensureCard();
        renderStreamingContent(outputBox, partial, true);
      },
      signal
    );

    if (signal.aborted) return;
    ensureCard();
    renderStreamingContent(outputBox, result, false);

    window._lastAicHtml = buildPrintHTML(
      typeName,
      htmlFromText(result),
      'Cairo',
      '13',
      '#1d4ed8',
      'classic'
    );
  } catch (err: any) {
    if (isAbortError(err)) return;
    if (resultEl) {
      resultEl.innerHTML = `<div class="info-box" style="color:#ef4444;border-color:#fca5a5;background:#fef2f2;">❌ ${escapeHtml(err.message)}</div>`;
    }
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = '<span class="btn-ai-icon">✨</span><span>إنشاء وتنسيق احترافي</span>';
    }
  }
}
