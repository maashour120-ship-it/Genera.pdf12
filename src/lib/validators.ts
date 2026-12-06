/**
 * Strips potentially unsafe HTML/JS sequences from user-provided text.
 */
export function sanitizeText(text: unknown, maxLength = 5000): string {
  if (typeof text !== 'string') return '';

  return text
    .slice(0, maxLength)
    .replace(/<[^>]*>/g, '')
    .replace(/javascript:/gi, '')
    .replace(/on\w+\s*=/gi, '')
    .trim();
}

/**
 * Validates that a browser File object is a genuine PDF within the 50MB size limit.
 */
export async function validatePdfFile(file: File): Promise<boolean> {
  if (file.type !== 'application/pdf') {
    throw new Error('الملف يجب أن يكون PDF');
  }

  const maxSize = 50 * 1024 * 1024;
  if (file.size > maxSize) {
    throw new Error('حجم الملف يتجاوز 50MB');
  }

  const buffer = await file.slice(0, 4).arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const isPdf =
    bytes[0] === 0x25 && // %
    bytes[1] === 0x50 && // P
    bytes[2] === 0x44 && // D
    bytes[3] === 0x46; // F

  if (!isPdf) {
    throw new Error('الملف ليس PDF صحيحاً');
  }

  return true;
}

/**
 * Validates that a browser File object is a supported image within the 10MB size limit.
 */
export async function validateImageFile(file: File): Promise<boolean> {
  const allowedTypes = ['image/jpeg', 'image/png', 'image/webp'];
  if (!allowedTypes.includes(file.type)) {
    throw new Error('نوع الصورة غير مدعوم');
  }

  const maxSize = 10 * 1024 * 1024;
  if (file.size > maxSize) {
    throw new Error('حجم الصورة يتجاوز 10MB');
  }

  return true;
}
