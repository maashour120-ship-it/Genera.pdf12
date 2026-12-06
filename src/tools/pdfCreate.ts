import {
  buildPrintHTML,
  callGemini,
  escapeHtml,
  htmlFromText,
  openPrintWindow,
  showToast,
} from './utils';

interface QuickTemplate {
  title: string;
  content: string;
}

const QUICK_TEMPLATES: Record<string, QuickTemplate> = {
  cv: {
    title: 'السيرة الذاتية',
    content:
      'الاسم: [اسمك الكامل]\nالبريد: example@email.com\n\n## الخبرات\n- [المسمى الوظيفي]\n\n## المهارات\n- المهارة 1 | المهارة 2',
  },
  invoice: {
    title: 'الفاتورة التجارية',
    content: 'فاتورة رقم: INV-001\nالتاريخ: 2025-01-01\n\n## الإجمالي\n**المجموع: 200 ر.س**',
  },
  letter: {
    title: 'الخطاب الرسمي',
    content: 'التاريخ: 2025/01/01\n\nالسيد/السيدة [الاسم]\n\n## الموضوع\n[موضوع الخطاب]',
  },
  report: {
    title: 'تقرير العمل الأسبوعي',
    content: 'تقرير الأسبوع: [التاريخ]\n\n## الإنجازات\n- تم إنجاز [المهمة الأولى]',
  },
  contract: {
    title: 'عقد العمل',
    content: '## أطراف العقد\n**صاحب العمل:** [اسم الشركة]\n**الموظف:** [اسم الموظف]',
  },
  proposal: {
    title: 'عرض مشروع',
    content: '## الملخص التنفيذي\n[وصف موجز للمشروع]',
  },
};

export function createPDF(): void {
  const titleEl = document.getElementById('create-title') as HTMLInputElement | null;
  const contentEl = document.getElementById('create-content') as HTMLTextAreaElement | null;
  const fontEl = document.getElementById('create-font') as HTMLSelectElement | null;
  const sizeEl = document.getElementById('create-fontsize') as HTMLSelectElement | null;

  const title = titleEl?.value.trim() || 'مستند';
  const content = contentEl?.value || '';

  if (!content.trim()) {
    showToast('❌ أدخل محتوى المستند');
    return;
  }

  const bodyHtml = htmlFromText(content);
  const html = buildPrintHTML(
    title,
    bodyHtml,
    fontEl?.value || 'Cairo',
    sizeEl?.value || '13',
    '#1d4ed8',
    'classic'
  );

  if (openPrintWindow(html)) {
    const resultEl = document.getElementById('create-result');
    if (resultEl) {
      resultEl.innerHTML =
        '<div class="info-box" style="margin-top:16px;">💡 تم فتح نافذة المعاينة — اضغط زر الطباعة بداخلها للحفظ كـ PDF</div>';
    }
    showToast('✅ افتحت نافذة المعاينة');
  }
}

export async function aiFormatAndCreate(): Promise<void> {
  const titleEl = document.getElementById('create-title') as HTMLInputElement | null;
  const contentEl = document.getElementById('create-content') as HTMLTextAreaElement | null;
  const fontEl = document.getElementById('create-font') as HTMLSelectElement | null;
  const sizeEl = document.getElementById('create-fontsize') as HTMLSelectElement | null;
  const btn = document.getElementById('btn-ai-format') as HTMLButtonElement | null;
  const resultEl = document.getElementById('create-result');

  const title = titleEl?.value.trim() || 'مستند';
  const content = contentEl?.value.trim() || '';

  if (!content) {
    showToast('❌ أدخل محتوى المستند أولاً');
    return;
  }

  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<span class="btn-ai-icon">⏳</span><span>جاري التنسيق الاحترافي...</span>';
  }
  if (resultEl) {
    resultEl.innerHTML =
      '<div class="ai-loading"><div class="spinner"></div><p>الذكاء الاصطناعي يُنسّق ويُجمّل المستند...</p></div>';
  }

  try {
    const prompt = `قم بإعادة كتابة وتنسيق هذا المستند بشكل احترافي ورائع باللغة العربية:

العنوان: ${title}

المحتوى:
${content}

المطلوب:
1. حسّن الأسلوب والصياغة
2. قسّم المحتوى إلى أقسام واضحة بعناوين
3. استخدم النص الغامق للمصطلحات المهمة
4. أضف نقاط
5. اجعل المستند متكاملاً ومنسجماً

أعد كتابة المحتوى المنسق فقط بدون أي مقدمة أو تعليق.`;

    const improved = await callGemini(prompt, 2000);
    const bodyHtml = htmlFromText(improved);
    window._lastCreateHtml = buildPrintHTML(
      title,
      bodyHtml,
      fontEl?.value || 'Cairo',
      sizeEl?.value || '13',
      '#1d4ed8',
      'classic'
    );

    if (resultEl) {
      resultEl.innerHTML = `
        <div class="section-card" style="margin-top:16px;">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <div><h3>✨ المستند جاهز للطباعة</h3></div>
            <div style="display:flex;gap:8px;">
              <button class="btn-ai" style="padding:8px 18px;font-size:13px;" onclick="openPrintWindow(window._lastCreateHtml)">🖨️ طباعة / PDF</button>
            </div>
          </div>
        </div>`;
    }

    showToast('✅ تم التنسيق الاحترافي!');
  } catch (err: any) {
    if (resultEl) {
      resultEl.innerHTML = `<div class="info-box" style="color:#ef4444;border-color:#fca5a5;background:#fef2f2;">❌ ${escapeHtml(err.message)}</div>`;
    }
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = '<span class="btn-ai-icon">✨</span><span>تنسيق احترافي بالـ AI</span>';
    }
  }
}

export function useTemplate(id: string): void {
  const tpl = QUICK_TEMPLATES[id];
  if (!tpl) return;

  const titleEl = document.getElementById('template-title');
  const contentEl = document.getElementById('template-content') as HTMLTextAreaElement | null;
  const editorEl = document.getElementById('template-editor');

  if (titleEl) titleEl.textContent = tpl.title;
  if (contentEl) contentEl.value = tpl.content;
  if (editorEl) {
    editorEl.style.display = 'block';
    editorEl.scrollIntoView({ behavior: 'smooth' });
  }
}

export function exportTemplate(): void {
  const contentEl = document.getElementById('template-content') as HTMLTextAreaElement | null;
  const titleEl = document.getElementById('template-title');
  const content = contentEl?.value || '';
  const title = titleEl?.textContent || 'مستند';

  const html = buildPrintHTML(title, htmlFromText(content), 'Cairo', '13', '#1d4ed8', 'classic');
  if (openPrintWindow(html)) {
    showToast('✅ افتحت نافذة المعاينة');
  }
}
