export function formatCurrency(value: number | null | undefined): string {
  const num = Number(value ?? 0);
  const safe = Number.isFinite(num) ? num : 0;
  return `${safe.toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 3,
  })} د.ل`;
}

export function formatCurrencyFixed(value: number | null | undefined): string {
  const num = Number(value ?? 0);
  const safe = Number.isFinite(num) ? num : 0;
  return `${safe.toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  })} د.ل`;
}

export function formatNumber(value: number | null | undefined): string {
  const num = Number(value ?? 0);
  return (Number.isFinite(num) ? num : 0).toLocaleString('en-US');
}

/** Format a local Date object as YYYY-MM-DD (never UTC) */
export function formatLocalDateISO(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getTodayISO(): string {
  return formatLocalDateISO(new Date());
}

export function getCurrentMonthISO(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

/** Adds months safely clamping to the last valid day of the target month (e.g. Jan 31 + 1m -> Feb 28/29) */
export function addMonthsISO(dateISO: string, months: number): string {
  const parts = dateISO.split('-').map(Number);
  const year = parts[0] || new Date().getFullYear();
  const monthIdx = (parts[1] || 1) - 1;
  const origDay = parts[2] || 1;

  const totalMonths = year * 12 + monthIdx + months;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonthIdx = ((totalMonths % 12) + 12) % 12;
  const lastDayOfTargetMonth = new Date(targetYear, targetMonthIdx + 1, 0).getDate();
  const clampedDay = Math.min(origDay, lastDayOfTargetMonth);

  return formatLocalDateISO(new Date(targetYear, targetMonthIdx, clampedDay));
}

export function getInstallmentLabel(no: number): string {
  const map: Record<number, string> = {
    1: 'القسط الأول',
    2: 'القسط الثاني',
    3: 'القسط الثالث',
    4: 'القسط الرابع',
    5: 'القسط الخامس',
    6: 'القسط السادس',
    7: 'القسط السابع',
    8: 'القسط الثامن',
    9: 'القسط التاسع',
    10: 'القسط العاشر',
    11: 'القسط الحادي عشر',
    12: 'القسط الثاني عشر',
  };
  return map[no] || `القسط ${no}`;
}

export function getGradeLabelFromScore(score: number): string {
  if (score >= 90) return 'ممتاز';
  if (score >= 80) return 'جيد جداً';
  if (score >= 65) return 'جيد';
  if (score >= 50) return 'مقبول';
  return 'راسب';
}

export function getDayName(dayOfWeek: number): string {
  const days = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
  return days[dayOfWeek] ?? '';
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const EXPENSE_CATEGORIES = [
  'إيجار',
  'كهرباء وماء',
  'صيانة',
  'مستلزمات مكتبية',
  'إنترنت واتصالات',
  'نظافة وضيافة',
  'نقل ومواصلات',
  'أخرى',
] as const;

export const PAYMENT_METHODS = ['نقدي', 'تحويل بنكي', 'بطاقة'] as const;

export const CASH_PAYMENT_METHOD = 'نقدي';

export function isCashPaymentMethod(method?: string | null): boolean {
  const m = (method || '').trim();
  return m === 'نقدي' || m === 'نقداً';
}

export const SESSION_REASONS = [
  '',
  'غياب بإذن',
  'غياب بدون إذن',
  'إلغاء حصة',
  'إجازة رسمية',
  'تعديل إداري',
  'نشاط مدرسي',
] as const;

export const DISBURSEMENT_TYPES = [
  'راتب شهري',
  'مكافأة',
  'سلفة',
  'تسوية حصص',
  'بدل نقل',
] as const;

export const SERVICE_TYPES = [
  'حافلة / نقل',
  'مقصف / وجبات',
  'أنشطة لاصفية',
  'زي مدرسي',
  'كتب ومناهج',
  'دروس تقوية',
] as const;
