import { loadPdfJs, PDFJS_DOCUMENT_OPTIONS } from '../lib/pdfjs-loader';
import { saveFile, showToast } from './utils';

let signPdfDoc: any = null;
let signLibPdfDoc: any = null;
let signCurrentPage = 1;
let signScale = 1.0;
let currentSignImg: string | null = null;
let signPos = { x: 0, y: 0, page: 1 };
const signLibrary: string[] = [];

let sigCanvas: HTMLCanvasElement | null = null;
let sigCtx: CanvasRenderingContext2D | null = null;

function isCanvasBlank(canvas: HTMLCanvasElement): boolean {
  const blank = document.createElement('canvas');
  blank.width = canvas.width;
  blank.height = canvas.height;
  return canvas.toDataURL('image/png') === blank.toDataURL('image/png');
}

export function initSignatureTools(): void {
  sigCanvas = document.getElementById('sig-canvas') as HTMLCanvasElement | null;
  if (sigCanvas) {
    sigCtx = sigCanvas.getContext('2d');
    if (sigCtx) {
      let drawing = false;
      let lastX = 0;
      let lastY = 0;

      sigCtx.strokeStyle = '#000';
      sigCtx.lineWidth = 2;
      sigCtx.lineCap = 'round';
      sigCtx.lineJoin = 'round';

      const getCoords = (clientX: number, clientY: number) => {
        const rect = sigCanvas!.getBoundingClientRect();
        return { x: clientX - rect.left, y: clientY - rect.top };
      };

      sigCanvas.addEventListener('mousedown', (e) => {
        drawing = true;
        const pos = getCoords(e.clientX, e.clientY);
        lastX = pos.x;
        lastY = pos.y;
      });

      sigCanvas.addEventListener('mousemove', (e) => {
        if (!drawing || !sigCtx) return;
        const pos = getCoords(e.clientX, e.clientY);
        sigCtx.beginPath();
        sigCtx.moveTo(lastX, lastY);
        sigCtx.lineTo(pos.x, pos.y);
        sigCtx.stroke();
        lastX = pos.x;
        lastY = pos.y;
      });

      const stopDrawing = () => {
        drawing = false;
      };
      sigCanvas.addEventListener('mouseup', stopDrawing);
      sigCanvas.addEventListener('mouseleave', stopDrawing);

      sigCanvas.addEventListener('touchstart', (e) => {
        e.preventDefault();
        drawing = true;
        const touch = e.touches[0];
        const pos = getCoords(touch.clientX, touch.clientY);
        lastX = pos.x;
        lastY = pos.y;
      });

      sigCanvas.addEventListener('touchmove', (e) => {
        e.preventDefault();
        if (!drawing || !sigCtx) return;
        const touch = e.touches[0];
        const pos = getCoords(touch.clientX, touch.clientY);
        sigCtx.beginPath();
        sigCtx.moveTo(lastX, lastY);
        sigCtx.lineTo(pos.x, pos.y);
        sigCtx.stroke();
        lastX = pos.x;
        lastY = pos.y;
      });

      sigCanvas.addEventListener('touchend', stopDrawing);
    }
  }

  const signCanvasPdf = document.getElementById('sign-pdf-canvas');
  if (signCanvasPdf) {
    signCanvasPdf.addEventListener('click', (e) => {
      if (!currentSignImg) {
        showToast('⚠️ ارسم واختر توقيعاً أولاً');
        return;
      }
      const rect = signCanvasPdf.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      signPos = { x, y, page: signCurrentPage };
      updateOverlayIndicator();
    });
  }
}

export function clearSig(): void {
  if (sigCanvas && sigCtx) {
    sigCtx.clearRect(0, 0, sigCanvas.width, sigCanvas.height);
  }
}

export function saveSigToLibrary(): void {
  if (!sigCanvas) return;
  if (isCanvasBlank(sigCanvas)) {
    showToast('⚠️ أرسم توقيعك أولاً');
    return;
  }

  signLibrary.push(sigCanvas.toDataURL('image/png'));
  renderSigLibrary();
  selectSignature(signLibrary.length - 1);
  showToast('✅ تم حفظ التوقيع في المكتبة');
}

function renderSigLibrary(): void {
  const lib = document.getElementById('sig-library');
  const wrap = document.getElementById('sig-library-wrap');
  if (!lib || !wrap) return;

  wrap.style.display = 'block';
  lib.innerHTML = signLibrary
    .map(
      (img, index) => `
      <div
        class="sig-lib-item"
        onclick="selectSignature(${index})"
        style="width:60px;height:40px;border:1px solid #ddd;background:white;cursor:pointer;display:flex;align-items:center;justify-content:center;border-radius:4px;overflow:hidden;"
      >
        <img src="${img}" style="max-width:100%;max-height:100%;" alt="Signature ${index + 1}">
      </div>`
    )
    .join('');
}

export function selectSignature(index: number): void {
  currentSignImg = signLibrary[index] ?? null;
  document.querySelectorAll<HTMLElement>('.sig-lib-item').forEach((el, idx) => {
    el.style.borderColor = idx === index ? '#a855f7' : '#ddd';
    el.style.boxShadow = idx === index ? '0 0 0 2px rgba(168, 85, 247, 0.2)' : 'none';
  });
  updateOverlayIndicator();
}

export function downloadCurrentSig(): void {
  let imageToDownload = currentSignImg;

  if (!imageToDownload) {
    if (!sigCanvas) {
      showToast('⚠️ لم يتم العثور على توقيع');
      return;
    }
    if (isCanvasBlank(sigCanvas)) {
      showToast('⚠️ أرسم توقيعاً أولاً');
      return;
    }
    imageToDownload = sigCanvas.toDataURL('image/png');
  }

  const link = document.createElement('a');
  link.href = imageToDownload;
  link.download = 'signature.png';
  link.click();
}

export async function loadSignPdf(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement | null;
  const file = input?.files?.[0];
  if (!file) return;

  window.saveFileHistory?.(file.name, 'توقيع PDF');

  try {
    const pdfjs = await loadPdfJs();
    const buf = await file.arrayBuffer();

    signLibPdfDoc = await window.PDFLib.PDFDocument.load(buf);
    signPdfDoc = await pdfjs.getDocument({
      data: buf,
      ...PDFJS_DOCUMENT_OPTIONS,
    }).promise;

    const dropEl = document.getElementById('sign-pdf-drop');
    const viewerEl = document.getElementById('sign-viewer-wrap');
    const panelEl = document.getElementById('sign-action-panel');
    if (dropEl) dropEl.style.display = 'none';
    if (viewerEl) viewerEl.style.display = 'block';
    if (panelEl) panelEl.style.display = 'block';

    signCurrentPage = 1;
    await renderSignPage(signCurrentPage);
  } catch (err: any) {
    showToast(`❌ ${err.message}`);
  }
}

async function renderSignPage(pageNumber: number): Promise<void> {
  if (!signPdfDoc) return;

  const page = await signPdfDoc.getPage(pageNumber);
  const container = document.getElementById('sign-pdf-container');
  const canvas = document.getElementById('sign-pdf-canvas') as HTMLCanvasElement | null;
  if (!container || !canvas) return;

  const maxWidth = container.clientWidth - 40;
  const baseViewport = page.getViewport({ scale: 1 });
  signScale = Math.min(maxWidth / baseViewport.width, 1.2);

  const outputScale = window.devicePixelRatio || 1;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) return;

  const viewport = page.getViewport({ scale: signScale * outputScale });
  canvas.width = Math.floor(viewport.width);
  canvas.height = Math.floor(viewport.height);
  canvas.style.width = `${Math.floor(viewport.width / outputScale)}px`;
  canvas.style.height = `${Math.floor(viewport.height / outputScale)}px`;

  await page.render({ canvasContext: ctx, viewport, enableWebGL: true }).promise;

  const infoEl = document.getElementById('sign-page-info');
  if (infoEl) infoEl.textContent = `${pageNumber} / ${signPdfDoc.numPages}`;
}

function updateOverlayIndicator(): void {
  const indicator = document.getElementById('sign-overlay-indicator');
  if (!indicator || !signPos.x || !currentSignImg) return;

  indicator.style.display = 'block';
  indicator.style.left = `${signPos.x - 50}px`;
  indicator.style.top = `${signPos.y - 25}px`;
  indicator.style.width = '100px';
  indicator.style.height = '50px';
}

export function signNextPage(): void {
  if (signPdfDoc && signCurrentPage < signPdfDoc.numPages) {
    signCurrentPage += 1;
    renderSignPage(signCurrentPage);
    signPos.x = 0;
    const indicator = document.getElementById('sign-overlay-indicator');
    if (indicator) indicator.style.display = 'none';
  }
}

export function signPrevPage(): void {
  if (signPdfDoc && signCurrentPage > 1) {
    signCurrentPage -= 1;
    renderSignPage(signCurrentPage);
    signPos.x = 0;
    const indicator = document.getElementById('sign-overlay-indicator');
    if (indicator) indicator.style.display = 'none';
  }
}

export async function embedAndDownload(): Promise<void> {
  if (!signLibPdfDoc || !currentSignImg || !signPos.x) {
    showToast('⚠️ تأكد من اختيار ملف، توقيع، ومكان التوقيع');
    return;
  }

  const btn = document.getElementById('btn-sign-embed') as HTMLButtonElement | null;
  if (btn) btn.disabled = true;
  showToast('جاري دمج التوقيع...');

  try {
    const pages = signLibPdfDoc.getPages();
    const page = pages[signPos.page - 1];
    const { height } = page.getSize();

    const signatureImage = await signLibPdfDoc.embedPng(currentSignImg);
    const pdfX = signPos.x / signScale;
    const pdfY = height - signPos.y / signScale;
    const sigW = 100 / signScale;
    const sigH = 50 / signScale;

    page.drawImage(signatureImage, {
      x: pdfX - sigW / 2,
      y: pdfY - sigH / 2,
      width: sigW,
      height: sigH,
    });

    const pdfBytes = await signLibPdfDoc.save();
    const blob = new Blob([pdfBytes], { type: 'application/pdf' });
    saveFile(blob, 'signed_document.pdf');
    showToast('✅ تم التوقيع بنجاح!');
  } catch (err: any) {
    showToast(`❌ ${err.message}`);
  } finally {
    if (btn) btn.disabled = false;
  }
}
