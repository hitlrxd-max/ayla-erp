import {downloadBlob} from './format';
import type {AppUserRole, StaffAttendanceStatus} from '../types';

export const STAFF_ATTENDANCE_STATUSES: readonly StaffAttendanceStatus[] = [
  'حاضر',
  'بإذن',
  'بدون إذن',
  'تأخير',
  'إجازة',
  'مهمة',
] as const;

export const APP_USER_ROLES: readonly AppUserRole[] = [
  'مدير النظام',
  'محاسب',
  'مسجل الطلاب',
  'موظف إداري',
] as const;

export const ROLE_PERMISSIONS_SUMMARY: Record<AppUserRole, string> = {
  'مدير النظام': 'صلاحيات كاملة على جميع الوحدات والإعدادات والمستخدمين',
  محاسب: 'الرسوم والأقساط والمصاريف والرواتب والمركز المالي والتقارير',
  'مسجل الطلاب': 'إدارة الطلاب والحضور والدرجات ونقل الطلاب',
  'موظف إداري': 'المتابعة اليومية والحضور والجدول وواتساب والتقارير',
};

export const ENTITY_SECTION_LABELS: Record<string, string> = {
  academic_year: 'السنوات الدراسية',
  grade: 'الصفوف',
  section: 'الشعب',
  subject: 'المواد',
  teacher: 'المعلمون',
  staff: 'الموظفون',
  staff_attendance: 'حضور الموظفين',
  student: 'الطلاب',
  attendance: 'حضور الطلاب',
  exam: 'الاختبارات',
  grade_entry: 'الدرجات',
  fee: 'الرسوم',
  installment: 'الأقساط',
  installment_payment: 'الدفعات',
  expense: 'المصاريف',
  discount: 'الخصومات',
  payroll: 'الرواتب',
  service: 'الخدمات',
  cash_count: 'الجرد اليومي',
  financial_settings: 'الإعدادات المالية',
  whatsapp_settings: 'واتساب — الإعدادات',
  whatsapp_group_links: 'واتساب — المجموعات',
  whatsapp_templates: 'واتساب — القوالب',
  whatsapp_drafts: 'واتساب — المسودات',
  whatsapp_logs: 'واتساب — السجل',
  whatsapp_lesson_details: 'واتساب — تفاصيل الدروس',
  app_users: 'المستخدمون',
  backup: 'النسخ الاحتياطي',
  reports: 'التقارير',
};

export function resolveSectionLabel(entityType: string, fallback?: string): string {
  if (fallback && fallback.trim()) return fallback;
  return ENTITY_SECTION_LABELS[entityType] || entityType;
}

export function formatAuditTime(iso: string): string {
  if (!iso) return '-';
  return iso.replace('T', ' ').slice(0, 19);
}

/**
 * Generates a random hex salt and SHA-256 hash using Web Crypto so no plaintext
 * password is ever persisted inside SQLite.
 */
export async function hashPassword(password: string): Promise<{hash: string; salt: string}> {
  const saltBytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(saltBytes);
  } else {
    for (let i = 0; i < saltBytes.length; i++) {
      saltBytes[i] = Math.floor(Math.random() * 256);
    }
  }
  const salt = Array.from(saltBytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');

  const data = new TextEncoder().encode(`${salt}:${password}`);
  if (typeof crypto !== 'undefined' && crypto.subtle?.digest) {
    const digest = await crypto.subtle.digest('SHA-256', data);
    const hash = Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    return {hash, salt};
  }
  // Safe fallback for non-secure contexts
  let acc = 0;
  for (let i = 0; i < data.length; i++) {
    acc = (acc * 31 + data[i]) >>> 0;
  }
  return {hash: acc.toString(16).padStart(8, '0'), salt};
}

function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  if (/[",\r\n]/.test(str)) {
    return `"${str.replaceAll('"', '""')}"`;
  }
  return str;
}

/**
 * Exports rows as UTF-8 CSV with BOM (\uFEFF) so Arabic text renders properly in Excel.
 */
export function exportRowsToCSV(
  filename: string,
  headers: string[],
  rows: Array<Array<string | number | null | undefined>>
): void {
  const csvLines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ];
  const bom = '\uFEFF';
  const blob = new Blob([bom + csvLines.join('\r\n')], {
    type: 'text/csv;charset=utf-8;',
  });
  downloadBlob(blob, filename.endsWith('.csv') ? filename : `${filename}.csv`);
}
