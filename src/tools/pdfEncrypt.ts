import { showToast } from './utils';

let encpdfFile: File | null = null;

const STRENGTH_COLORS = ['#ef4444', '#f97316', '#eab308', '#22c55e'];
const STRENGTH_LABELS = ['ضعيفة', 'متوسطة', 'جيدة', 'قوية'];

export function initEncryptTools(): void {
  const passInput = document.getElementById('enc-pass');
  if (passInput) {
    passInput.addEventListener('input', updateStrength);
  }
}

export function loadEncPdf(event: Event): void {
  const input = event.target as HTMLInputElement | null;
  const file = input?.files?.[0];
  if (!file) return;

  encpdfFile = file;
  window.saveFileHistory?.(file.name, 'أداة التشفير');

  const optionsEl = document.getElementById('encpdf-options');
  if (optionsEl) optionsEl.style.display = 'block';
}

export async function encryptPDF(): Promise<void> {
  if (!encpdfFile) return;
  showToast('⚠️ تشفير كلمة مرور PDF يتطلب معالجة خادم');
  const resultEl = document.getElementById('encpdf-result');
  if (resultEl) {
    resultEl.innerHTML =
      '<div class="info-box" style="margin-top:16px;">⚠️ تشفير كلمة مرور PDF يتطلب معالجة خادم. استخدم أداة التشفير العسكري بدلاً من ذلك.</div>';
  }
}

export function updateStrength(): void {
  const input = document.getElementById('enc-pass') as HTMLInputElement | null;
  const value = input?.value || '';
  const segments = ['s1', 's2', 's3', 's4']
    .map((id) => document.getElementById(id))
    .filter((el): el is HTMLElement => Boolean(el));

  let score = 0;
  if (value.length > 7) score += 1;
  if (/[A-Z]/.test(value)) score += 1;
  if (/[0-9]/.test(value)) score += 1;
  if (/[^A-Za-z0-9]/.test(value)) score += 1;

  segments.forEach((seg, idx) => {
    seg.style.background = idx < score ? STRENGTH_COLORS[score - 1] : 'var(--border)';
  });

  const labelEl = document.getElementById('strength-label');
  if (labelEl) labelEl.textContent = score > 0 ? STRENGTH_LABELS[score - 1] : '';
}

export async function encryptFile(): Promise<void> {
  const fileInput = document.getElementById('enc-file') as HTMLInputElement | null;
  const passInput = document.getElementById('enc-pass') as HTMLInputElement | null;
  const file = fileInput?.files?.[0];
  const pass = passInput?.value || '';

  if (!file || !pass) {
    showToast('يرجى اختيار ملف وكلمة مرور');
    return;
  }

  showToast('جاري التشفير...');

  try {
    window.saveFileHistory?.(file.name, 'التشفير العسكري');

    const buf = await file.arrayBuffer();
    const encoder = new TextEncoder();
    const keyMaterial = await crypto.subtle.importKey(
      'raw',
      encoder.encode(pass),
      'PBKDF2',
      false,
      ['deriveKey']
    );

    const salt = crypto.getRandomValues(new Uint8Array(16));
    const key = await crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt, iterations: 310_000, hash: 'SHA-256' },
      keyMaterial,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt']
    );

    const iv = crypto.getRandomValues(new Uint8Array(12));
    const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, buf);

    const output = new Uint8Array(16 + 12 + encrypted.byteLength);
    output.set(salt, 0);
    output.set(iv, 16);
    output.set(new Uint8Array(encrypted), 28);

    window._encBlob = new Blob([output], { type: 'application/octet-stream' });
    window._encFileName = `${file.name}.enc`;

    const resultEl = document.getElementById('enc-result');
    if (resultEl) {
      resultEl.innerHTML = `
        <div class="success-box" style="margin-top:16px;">
          <div class="success-icon">🔒</div>
          <h2>تم التشفير!</h2>
          <div class="success-btns">
            <button class="btn-success" onclick="saveFile(window._encBlob, window._encFileName)">⬇️ تحميل</button>
          </div>
        </div>`;
    }

    showToast('✅ AES-256-GCM');
  } catch (err: any) {
    showToast(`❌ ${err.message}`);
  }
}

export async function decryptFile(): Promise<void> {
  const fileInput = document.getElementById('dec-file') as HTMLInputElement | null;
  const passInput = document.getElementById('dec-pass') as HTMLInputElement | null;
  const file = fileInput?.files?.[0];
  const pass = passInput?.value || '';

  if (!file || !pass) {
    showToast('يرجى اختيار ملف وكلمة مرور');
    return;
  }

  showToast('جاري فك التشفير...');

  try {
    window.saveFileHistory?.(file.name, 'فك التشفير العسكري');

    const data = new Uint8Array(await file.arrayBuffer());
    const salt = data.slice(0, 16);
    const iv = data.slice(16, 28);
    const encrypted = data.slice(28);

    const encoder = new TextEncoder();
    const keyMaterial = await crypto.subtle.importKey(
      'raw',
      encoder.encode(pass),
      'PBKDF2',
      false,
      ['deriveKey']
    );

    const key = await crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt, iterations: 310_000, hash: 'SHA-256' },
      keyMaterial,
      { name: 'AES-GCM', length: 256 },
      false,
      ['decrypt']
    );

    const decrypted = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, encrypted);
    window._decBlob = new Blob([decrypted]);
    window._decFileName = file.name.replace(/\.enc$/, '');

    const resultEl = document.getElementById('enc-result');
    if (resultEl) {
      resultEl.innerHTML = `
        <div class="success-box" style="margin-top:16px;">
          <div class="success-icon">🔓</div>
          <h2>تم فك التشفير!</h2>
          <div class="success-btns">
            <button class="btn-success" onclick="saveFile(window._decBlob, window._decFileName)">⬇️ تحميل</button>
          </div>
        </div>`;
    }

    showToast('✅');
  } catch {
    showToast('❌ كلمة مرور خاطئة أو ملف تالف');
  }
}
