import { escapeHtml, formatSize, showToast } from './utils';

let mergeFilesList: File[] = [];
let splitFile: File | null = null;
let splitPdfDoc: any = null;
let compressFile: File | null = null;
let numberFile: File | null = null;
let orgFile: File | null = null;
let orgPages: number[] = [];
let orgDragIdx: number | null = null;

// ===================== MERGE =====================

export function addFiles(event: Event, type: string): void {
  const input = event.target as HTMLInputElement | null;
  if (type === 'merge' && input?.files) {
    addFilesArr(Array.from(input.files), 'merge');
  }
}

export function addFilesArr(files: File[], type: string): void {
  if (type !== 'merge') return;

  files.forEach((file) => {
    if (!mergeFilesList.find((existing) => existing.name === file.name)) {
      mergeFilesList.push(file);
      window.saveFileHistory?.(file.name, 'أداة الدمج');
    }
  });

  renderMergeList();
}

export function renderMergeList(): void {
  const list = document.getElementById('merge-files');
  const action = document.getElementById('merge-action');
  if (!list || !action) return;

  if (!mergeFilesList.length) {
    list.innerHTML = '';
    action.style.display = 'none';
    return;
  }

  list.innerHTML = mergeFilesList
    .map(
      (file, index) => `
      <div class="file-item">
        <div class="file-info">
          <span class="file-icon">📄</span>
          <div>
            <div class="file-name">${escapeHtml(file.name)}</div>
            <div class="file-size">${formatSize(file.size)}</div>
          </div>
        </div>
        <button class="remove-btn" onclick="removeMergeFile(${index})">✖</button>
      </div>`
    )
    .join('');

  action.style.display = mergeFilesList.length >= 2 ? 'flex' : 'none';
}

export function removeMergeFile(index: number): void {
  mergeFilesList.splice(index, 1);
  renderMergeList();
}

export async function mergePDFs(): Promise<void> {
  if (mergeFilesList.length < 2) return;
  showToast('جاري الدمج...');

  try {
    const { PDFDocument } = window.PDFLib;
    const merged = await PDFDocument.create();

    for (const file of mergeFilesList) {
      const buf = await file.arrayBuffer();
      const doc = await PDFDocument.load(buf);
      const pages = await merged.copyPages(doc, doc.getPageIndices());
      pages.forEach((page: any) => merged.addPage(page));
    }

    const bytes = await merged.save();
    const blob = new Blob([bytes], { type: 'application/pdf' });
    window._mergeBlob = blob;

    const result = document.getElementById('merge-result');
    const uploadArea = document.getElementById('merge-upload-area');
    if (uploadArea) uploadArea.style.display = 'none';
    if (result) {
      result.style.display = 'block';
      result.innerHTML = `
        <div class="success-box">
          <div class="success-icon">✅</div>
          <h2>تم الدمج بنجاح!</h2>
          <div class="success-btns">
            <button class="btn-success" onclick="saveFile(window._mergeBlob,'merged.pdf')">⬇️ تحميل</button>
            <button class="btn-secondary" onclick="resetMerge()">🔄 دمج آخر</button>
          </div>
        </div>`;
    }

    showToast('✅ تم الدمج!');
  } catch (err: any) {
    showToast(`❌ ${err.message}`);
  }
}

export function resetMerge(): void {
  mergeFilesList = [];
  const uploadArea = document.getElementById('merge-upload-area');
  const result = document.getElementById('merge-result');
  if (uploadArea) uploadArea.style.display = 'block';
  if (result) {
    result.style.display = 'none';
    result.innerHTML = '';
  }
  renderMergeList();
}

// ===================== SPLIT =====================

export function loadSplit(event: Event): void {
  const input = event.target as HTMLInputElement | null;
  const file = input?.files?.[0];
  if (file) {
    handleSplitFile(file);
  }
}

export async function handleSplitFile(file: File): Promise<void> {
  if (!file) return;
  splitFile = file;
  window.saveFileHistory?.(file.name, 'أداة التقسيم');

  try {
    const { PDFDocument } = window.PDFLib;
    const buf = await file.arrayBuffer();
    splitPdfDoc = await PDFDocument.load(buf);
    const count = splitPdfDoc.getPageCount();

    const optionsEl = document.getElementById('split-options');
    const toInput = document.getElementById('split-to') as HTMLInputElement | null;
    const infoEl = document.getElementById('split-info');
    if (optionsEl) optionsEl.style.display = 'block';
    if (toInput) toInput.value = String(count);
    if (infoEl) infoEl.textContent = `عدد الصفحات: ${count}`;
  } catch (err: any) {
    showToast(`❌ ${err.message}`);
  }
}

export async function splitPDF(): Promise<void> {
  if (!splitPdfDoc || !splitFile) return;

  const fromInput = document.getElementById('split-from') as HTMLInputElement | null;
  const toInput = document.getElementById('split-to') as HTMLInputElement | null;
  const from = Math.max(0, (parseInt(fromInput?.value || '1', 10) || 1) - 1);
  const to = (parseInt(toInput?.value || '1', 10) || 1) - 1;

  try {
    const { PDFDocument } = window.PDFLib;
    const newDoc = await PDFDocument.create();
    const indices: number[] = [];

    for (let i = from; i <= to && i < splitPdfDoc.getPageCount(); i++) {
      indices.push(i);
    }

    if (!indices.length) {
      showToast('❌ نطاق الصفحات غير صالح');
      return;
    }

    const pages = await newDoc.copyPages(splitPdfDoc, indices);
    pages.forEach((page: any) => newDoc.addPage(page));

    const bytes = await newDoc.save();
    window._splitBlob = new Blob([bytes], { type: 'application/pdf' });

    const resultEl = document.getElementById('split-result');
    if (resultEl) {
      resultEl.innerHTML = `
        <div class="success-box" style="margin-top:16px;">
          <div class="success-icon">✅</div>
          <h2>تم التقسيم!</h2>
          <div class="success-btns">
            <button class="btn-success" onclick="saveFile(window._splitBlob,'split.pdf')">⬇️ تحميل</button>
          </div>
        </div>`;
    }

    showToast('✅');
  } catch (err: any) {
    showToast(`❌ ${err.message}`);
  }
}

// ===================== COMPRESS =====================

export function loadCompress(event: Event): void {
  const input = event.target as HTMLInputElement | null;
  const file = input?.files?.[0];
  if (!file) return;

  compressFile = file;
  window.saveFileHistory?.(file.name, 'أداة الضغط');

  const infoEl = document.getElementById('compress-info');
  const nameEl = document.getElementById('compress-filename');
  const sizeEl = document.getElementById('compress-size');
  if (infoEl) infoEl.style.display = 'block';
  if (nameEl) nameEl.textContent = file.name;
  if (sizeEl) sizeEl.textContent = `الحجم الأصلي: ${formatSize(file.size)}`;
}

export async function compressPDF(): Promise<void> {
  if (!compressFile) return;
  showToast('جاري الضغط...');

  try {
    const { PDFDocument } = window.PDFLib;
    const buf = await compressFile.arrayBuffer();
    const doc = await PDFDocument.load(buf, { ignoreEncryption: true });

    doc.setTitle('');
    doc.setAuthor('');
    doc.setSubject('');
    doc.setKeywords([]);

    const bytes = await doc.save({ useObjectStreams: true });
    window._compressBlob = new Blob([bytes], { type: 'application/pdf' });
    const pct = Math.round((1 - bytes.length / compressFile.size) * 100);

    const resultEl = document.getElementById('compress-result');
    if (resultEl) {
      resultEl.innerHTML = `
        <div class="success-box" style="margin-top:16px;">
          <div class="success-icon">🗜️</div>
          <h2>تم!</h2>
          <p style="color:var(--muted);font-size:13px;margin-bottom:20px;">
            الحجم الجديد: ${formatSize(bytes.length)} ${pct > 0 ? `(−${pct}%)` : ''}
          </p>
          <div class="success-btns">
            <button class="btn-success" onclick="saveFile(window._compressBlob,'compressed.pdf')">⬇️ تحميل</button>
          </div>
        </div>`;
    }

    showToast('✅');
  } catch (err: any) {
    showToast(`❌ ${err.message}`);
  }
}

// ===================== NUMBER =====================

export function loadNumber(event: Event): void {
  const input = event.target as HTMLInputElement | null;
  const file = input?.files?.[0];
  if (!file) return;

  numberFile = file;
  window.saveFileHistory?.(file.name, 'أداة الترقيم');

  const optionsEl = document.getElementById('number-options');
  if (optionsEl) optionsEl.style.display = 'block';
}

export async function numberPDF(): Promise<void> {
  if (!numberFile) return;
  showToast('جاري الإضافة...');

  try {
    const { PDFDocument, StandardFonts, rgb } = window.PDFLib;
    const buf = await numberFile.arrayBuffer();
    const doc = await PDFDocument.load(buf);
    const font = await doc.embedFont(StandardFonts.Helvetica);

    const posEl = document.getElementById('number-pos') as HTMLSelectElement | null;
    const startEl = document.getElementById('number-start') as HTMLInputElement | null;
    const pos = posEl?.value || 'bottom-center';
    const startN = parseInt(startEl?.value || '1', 10) || 1;

    doc.getPages().forEach((page: any, idx: number) => {
      const { width, height } = page.getSize();
      const label = String(idx + startN);
      let x = width / 2 - 8;
      let y = 25;
      if (pos.includes('right')) x = width - 50;
      if (pos.includes('left')) x = 30;
      if (pos.includes('top')) y = height - 30;

      try {
        page.drawText(label, { x, y, size: 11, font, color: rgb(0.4, 0.4, 0.4) });
      } catch {
        // Ignore pages where font drawing fails
      }
    });

    const bytes = await doc.save();
    window._numberBlob = new Blob([bytes], { type: 'application/pdf' });

    const resultEl = document.getElementById('number-result');
    if (resultEl) {
      resultEl.innerHTML = `
        <div class="success-box" style="margin-top:16px;">
          <div class="success-icon">✅</div>
          <h2>تم!</h2>
          <div class="success-btns">
            <button class="btn-success" onclick="saveFile(window._numberBlob,'numbered.pdf')">⬇️ تحميل</button>
          </div>
        </div>`;
    }

    showToast('✅');
  } catch (err: any) {
    showToast(`❌ ${err.message}`);
  }
}

// ===================== ORGANIZE =====================

export function loadOrganize(event: Event): void {
  const input = event.target as HTMLInputElement | null;
  const file = input?.files?.[0];
  if (!file) return;

  orgFile = file;
  window.saveFileHistory?.(file.name, 'أداة التنظيم');
  setupOrganize();
}

async function setupOrganize(): Promise<void> {
  if (!orgFile) return;

  try {
    const { PDFDocument } = window.PDFLib;
    const buf = await orgFile.arrayBuffer();
    const doc = await PDFDocument.load(buf);
    const count = doc.getPageCount();

    orgPages = Array.from({ length: count }, (_, i) => i);
    window._orgDoc = doc;

    renderOrgGrid();
    const dropEl = document.getElementById('org-drop');
    const areaEl = document.getElementById('org-area');
    if (dropEl) dropEl.style.display = 'none';
    if (areaEl) areaEl.style.display = 'block';
  } catch (err: any) {
    showToast(`❌ ${err.message}`);
  }
}

export function renderOrgGrid(): void {
  const grid = document.getElementById('org-grid');
  if (!grid) return;

  grid.innerHTML = orgPages
    .map(
      (orig, pos) => `
      <div
        class="thumb-card"
        draggable="true"
        data-pos="${pos}"
        ondragstart="orgDragStart(event)"
        ondragover="orgDragOver(event)"
        ondrop="orgDrop(event,${pos})"
      >
        <div class="thumb-placeholder">📄</div>
        <div class="thumb-num">صفحة ${orig + 1}</div>
        <button
          onclick="deleteOrgPage(${pos})"
          style="position:absolute;top:4px;right:4px;background:#ef4444;color:#fff;border:none;border-radius:6px;width:20px;height:20px;cursor:pointer;font-size:11px;"
        >✖</button>
      </div>`
    )
    .join('');
}

export function orgDragStart(event: DragEvent): void {
  const target = event.currentTarget as HTMLElement | null;
  orgDragIdx = target?.dataset.pos ? parseInt(target.dataset.pos, 10) : null;
}

export function orgDragOver(event: DragEvent): void {
  event.preventDefault();
}

export function orgDrop(_event: DragEvent, toPos: number): void {
  if (orgDragIdx === null || orgDragIdx === toPos) return;
  const [moved] = orgPages.splice(orgDragIdx, 1);
  orgPages.splice(toPos, 0, moved);
  orgDragIdx = null;
  renderOrgGrid();
}

export function deleteOrgPage(pos: number): void {
  orgPages.splice(pos, 1);
  renderOrgGrid();
}

export async function applyOrganize(): Promise<void> {
  if (!window._orgDoc) return;
  showToast('جاري الحفظ...');

  try {
    const { PDFDocument } = window.PDFLib;
    const newDoc = await PDFDocument.create();
    const pages = await newDoc.copyPages(window._orgDoc, orgPages);
    pages.forEach((page: any) => newDoc.addPage(page));

    const bytes = await newDoc.save();
    window._orgBlob = new Blob([bytes], { type: 'application/pdf' });

    const resultEl = document.getElementById('org-result');
    if (resultEl) {
      resultEl.innerHTML = `
        <div class="success-box" style="margin-top:16px;">
          <div class="success-icon">✅</div>
          <h2>تم الحفظ!</h2>
          <div class="success-btns">
            <button class="btn-success" onclick="saveFile(window._orgBlob,'organized.pdf')">⬇️ تحميل</button>
          </div>
        </div>`;
    }

    showToast('✅');
  } catch (err: any) {
    showToast(`❌ ${err.message}`);
  }
}
