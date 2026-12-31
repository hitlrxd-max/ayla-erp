import {formatLocalDateISO} from './format';

export const WHATSAPP_VARIABLES = [
  {token: '{اسم_الولي}', label: 'اسم الولي'},
  {token: '{اسم_الطالب}', label: 'اسم الطالب'},
  {token: '{الشعبة}', label: 'الشعبة'},
  {token: '{المتبقي}', label: 'المتبقي'},
  {token: '{التاريخ}', label: 'التاريخ'},
  {token: '{الوقت}', label: 'الوقت'},
] as const;

export const TEMPLATE_CATEGORIES = ['مالي', 'حضور', 'إداري', 'إعلان'] as const;
export const TEMPLATE_AUDIENCES = ['طالب', 'مجموعة', 'معلم'] as const;

export function generateUUID(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/**
 * Normalizes Libyan (or default-country) phone numbers for wa.me links.
 * Strips spaces/symbols/leading 0 and prepends country code (default 218).
 */
export function normalizePhoneForWhatsApp(rawPhone: string, countryCode = '+218'): string {
  const ccDigits = (countryCode || '+218').replace(/\D/g, '') || '218';
  let digits = (rawPhone || '').replace(/\D/g, '');
  if (!digits) return '';

  if (digits.startsWith('00')) {
    digits = digits.slice(2);
  }
  if (digits.startsWith(`${ccDigits}0`)) {
    digits = ccDigits + digits.slice(ccDigits.length + 1);
  } else if (digits.startsWith('0')) {
    digits = ccDigits + digits.slice(1);
  } else if (!digits.startsWith(ccDigits) && digits.length <= 10) {
    digits = ccDigits + digits;
  }
  return digits;
}

export function isValidWhatsAppPhone(normalizedDigits: string): boolean {
  return /^\d{10,15}$/.test(normalizedDigits);
}

export function buildWhatsAppUrl(
  rawPhone: string,
  message: string,
  countryCode = '+218'
): string | null {
  const normalized = normalizePhoneForWhatsApp(rawPhone, countryCode);
  if (!isValidWhatsAppPhone(normalized)) return null;
  const encoded = encodeURIComponent(message || '');
  return `https://wa.me/${normalized}${encoded ? `?text=${encoded}` : ''}`;
}

export function isSafeHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

/**
 * Opens an external WhatsApp link via a transient anchor tag to stay compliant
 * with iframe sandboxes (no window.open / popup blockers).
 */
export function launchWhatsAppLink(url: string): void {
  if (!isSafeHttpUrl(url)) return;
  const link = document.createElement('a');
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const el = document.createElement('textarea');
    el.value = text;
    el.setAttribute('readonly', '');
    el.style.position = 'fixed';
    el.style.opacity = '0';
    document.body.appendChild(el);
    el.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(el);
    return ok;
  } catch {
    return false;
  }
}

export function applySignature(message: string, signature: string): string {
  const cleanMsg = message.trim();
  const cleanSig = signature.trim();
  if (!cleanSig) return cleanMsg;
  if (!cleanMsg) return cleanSig;
  if (cleanMsg.endsWith(cleanSig)) return cleanMsg;
  return `${cleanMsg}\n\n${cleanSig}`;
}

export function applyTemplateVariables(
  template: string,
  values: {
    guardianName?: string;
    studentName?: string;
    sectionLabel?: string;
    remaining?: string;
    date?: string;
    time?: string;
  }
): string {
  const now = new Date();
  const defaultDate = values.date ?? formatLocalDateISO(now);
  const defaultTime =
    values.time ??
    `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

  return template
    .replaceAll('{اسم_الولي}', values.guardianName ?? '')
    .replaceAll('{اسم_الطالب}', values.studentName ?? '')
    .replaceAll('{الشعبة}', values.sectionLabel ?? '')
    .replaceAll('{المتبقي}', values.remaining ?? '')
    .replaceAll('{التاريخ}', defaultDate)
    .replaceAll('{الوقت}', defaultTime);
}

export function isDraftDue(scheduledAt: string): boolean {
  if (!scheduledAt) return false;
  const parsed = new Date(scheduledAt);
  if (Number.isNaN(parsed.getTime())) return false;
  return parsed.getTime() <= Date.now();
}

export function formatScheduleLabel(scheduledAt: string): string {
  if (!scheduledAt) return 'غير مجدول';
  const normalized = scheduledAt.replace('T', ' ').slice(0, 16);
  return normalized;
}

export function formatLogTimestamp(iso: string): string {
  if (!iso) return '-';
  return iso.replace('T', ' ').slice(0, 16);
}

/**
 * Maps JS Date.getDay() (0=Sunday .. 6=Saturday) to the ERP timetable day_of_week
 * (0=الأحد .. 4=الخميس). Returns 5/6 for Fri/Sat which have no school timetable.
 */
export function getTodayTimetableDay(): number {
  return new Date().getDay();
}
