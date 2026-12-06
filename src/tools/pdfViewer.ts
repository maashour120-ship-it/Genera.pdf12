import { loadPdfJs, PDFJS_DOCUMENT_OPTIONS } from '../lib/pdfjs-loader';
import { escapeHtml, saveFile, showToast } from './utils';

let viewPdfDoc: any = null;
let viewCurrentPage = 1;
let viewScale = 1.2;

let img2pdfFiles: File[] = [];
let imgPreviewUrls: string[] = [];

// ===================== PDF VIEWER =====================

export async function loadPDFView(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement | null;
  const file = input?.files?.[0];
  if (!file) return;

  window.saveFileHistory?.(file.name, 'أداة العرض');
  showToast('جاري تحميل الملف...');

  try {
    const pdfjs = await loadPdfJs();
    const arrayBuffer = await file.arrayBuffer();

    const loadingTask = pdfjs.getDocument({
      data: arrayBuffer,
      ...PDFJS_DOCUMENT_OPTIONS,
    });

    viewPdfDoc = await loadingTask.promise;
    viewCurrentPage = 1;
    viewScale = 1.5;

    const dropEl = document.getElementById('view-drop');
    const containerEl = document.getElementById('view-viewer-container');
    const countEl = document.getElementById('view-page-count');
    if (dropEl) dropEl.style.display = 'none';
    if (containerEl) containerEl.style.display = 'block';
    if (countEl) countEl.textContent = String(viewPdfDoc.numPages);

    await renderViewPage(viewCurrentPage);
    showToast('✅ تم التحميل');
  } catch (err: any) {
    showToast(`❌ ${err.message}`);
  }
}

async function renderViewPage(pageNumber: number): Promise<void> {
  if (!viewPdfDoc) return;

  const page = await viewPdfDoc.getPage(pageNumber);
  const outputScale = window.devicePixelRatio || 1;
  const viewport = page.getViewport({ scale: viewScale * outputScale });
  const canvas = document.getElementById('view-pdf-canvas') as HTMLCanvasElement | null;
  if (!canvas) return;

  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) return;

  canvas.width = Math.floor(viewport.width);
  canvas.height = Math.floor(viewport.height);
  canvas.style.width = `${Math.floor(viewport.width / outputScale)}px`;
  canvas.style.height = `${Math.floor(viewport.height / outputScale)}px`;

  await page.render({ canvasContext: ctx, viewport, enableWebGL: true }).promise;

  const numEl = document.getElementById('view-page-num');
  const zoomEl = document.getElementById('view-zoom-val');
  if (numEl) numEl.textContent = String(pageNumber);
  if (zoomEl) zoomEl.textContent = `${Math.round(viewScale * 100)}%`;
}

export function viewNextPage(): void {
  if (viewPdfDoc && viewCurrentPage < viewPdfDoc.numPages) {
    viewCurrentPage += 1;
    renderViewPage(viewCurrentPage);
  }
}

export function viewPrevPage(): void {
  if (viewPdfDoc && viewCurrentPage > 1) {
    viewCurrentPage -= 1;
    renderViewPage(viewCurrentPage);
  }
}

export function viewZoomIn(): void {
  viewScale += 0.2;
  renderViewPage(viewCurrentPage);
}

export function viewZoomOut(): void {
  if (viewScale > 0.4) {
    viewScale -= 0.2;
    renderViewPage(viewCurrentPage);
  }
}

export function resetView(): void {
  viewPdfDoc = null;
  const dropEl = document.getElementById('view-drop');
  const containerEl = document.getElementById('view-viewer-container');
  if (dropEl) dropEl.style.display = 'block';
  if (containerEl) containerEl.style.display = 'none';
}

// ===================== IMAGE TO PDF =====================

function revokePreviewUrls(): void {
  imgPreviewUrls.forEach((url) => URL.revokeObjectURL(url));
  imgPreviewUrls = [];
}

export function handleImgToPdfFiles(event: Event): void {
  const input = event.target as HTMLInputElement | null;
  const files = input?.files ? Array.from(input.files) : [];
  if (!files.length) return;

  files.forEach((file) => {
    if (!img2pdfFiles.find((existing) => existing.name === file.name)) {
      img2pdfFiles.push(file);
      window.saveFileHistory?.(file.name, 'صورة إلى PDF');
    }
  });

  renderImgToPdfGrid();
}

function renderImgToPdfGrid(): void {
  const area = document.getElementById('img2pdf-preview-area');
  const grid = document.getElementById('img2pdf-grid');
  if (!area || !grid) return;

  revokePreviewUrls();

  if (!img2pdfFiles.length) {
    area.style.display = 'none';
    grid.innerHTML = '';
    return;
  }

  area.style.display = 'block';
  grid.innerHTML = img2pdfFiles
    .map((file, index) => {
      const url = URL.createObjectURL(file);
      imgPreviewUrls.push(url);
      return `
        <div class="thumb-card" style="cursor:default;">
          <img src="${url}" style="width:100%;height:100px;object-fit:cover;border-radius:6px;" alt="${escapeHtml(file.name)}">
          <div class="thumb-num">${escapeHtml(file.name.substring(0, 10))}...</div>
          <button class="remove-btn" onclick="removeImg2PdfFile(${index})" style="position:absolute;top:-8px;right:-8px;">✖</button>
        </div>
      `;
    })
    .join('');
}

export function removeImg2PdfFile(index: number): void {
  img2pdfFiles.splice(index, 1);
  renderImgToPdfGrid();
}

export function resetImgToPdf(): void {
  img2pdfFiles = [];
  renderImgToPdfGrid();
  const input = document.getElementById('img2pdf-input') as HTMLInputElement | null;
  if (input) input.value = '';
}

export async function convertImagesToPdf(): Promise<void> {
  if (!img2pdfFiles.length) return;

  const btn = document.getElementById('btn-convert-img') as HTMLButtonElement | null;
  if (btn) btn.disabled = true;
  showToast('جاري تحويل الصور...');

  try {
    const { PDFDocument } = window.PDFLib;
    const pdfDoc = await PDFDocument.create();

    for (const file of img2pdfFiles) {
      const imgBytes = await file.arrayBuffer();
      let image: any;

      if (file.type === 'image/jpeg' || file.type === 'image/jpg') {
        image = await pdfDoc.embedJpg(imgBytes);
      } else if (file.type === 'image/png') {
        image = await pdfDoc.embedPng(imgBytes);
      } else {
        try {
          image = await pdfDoc.embedJpg(imgBytes);
        } catch {
          image = await pdfDoc.embedPng(imgBytes);
        }
      }

      const page = pdfDoc.addPage([image.width, image.height]);
      page.drawImage(image, {
        x: 0,
        y: 0,
        width: image.width,
        height: image.height,
      });
    }

    const pdfBytes = await pdfDoc.save();
    const blob = new Blob([pdfBytes], { type: 'application/pdf' });
    saveFile(blob, 'images_to_pdf.pdf');
    showToast('✅ تم التحويل بنجاح');
    resetImgToPdf();
  } catch (err: any) {
    showToast(`❌ ${err.message}`);
    console.error(err);
  } finally {
    if (btn) btn.disabled = false;
  }
}
