import {execute, getDB, queryAll, queryOne} from './client';
import {appendAuditEntry, enqueueAdminSync} from './adminRepository';
import {computeStudentYearBalance} from './balanceHelper';
import {
  computeInstallmentStatus,
  reconcileStudentInstallmentsSync,
} from './studentProfileRepository';
import type {
  InvoiceFeeRow,
  InvoicePaymentMethodOption,
  PaymentMethodType,
  SchoolSettings,
  Student,
  TuitionInvoiceData,
} from '../types';
import {generateUUID} from '../utils/whatsapp';

const BASE_URL = (import.meta.env.BASE_URL || './').endsWith('/')
  ? import.meta.env.BASE_URL || './'
  : `${import.meta.env.BASE_URL}/`;

const OFFICIAL_LOGO_RELATIVE_PATH =
  'assets/aistudio/b4a3dfb5-c3d6-44f9-9c6f-c52cce606dc6_7c52fb42.jpg';

export const DEFAULT_SCHOOL_LOGO_URL = `${BASE_URL}${OFFICIAL_LOGO_RELATIVE_PATH}`;

function resolveLogoUrl(raw?: string | null): string {
  const trimmed = raw?.trim() || '';
  if (!trimmed) return DEFAULT_SCHOOL_LOGO_URL;
  if (trimmed === `/${OFFICIAL_LOGO_RELATIVE_PATH}` || trimmed === OFFICIAL_LOGO_RELATIVE_PATH) {
    return DEFAULT_SCHOOL_LOGO_URL;
  }
  return trimmed;
}

export const DEFAULT_SCHOOL_SETTINGS: SchoolSettings = {
  id: 1,
  uuid: '',
  school_name: 'مدرسة ضياء المستقبل',
  school_name_en: 'DHIAA AL-MUSTAQBAL SCHOOL',
  logo_data_url: DEFAULT_SCHOOL_LOGO_URL,
  address: 'ليبيا - طرابلس',
  phone: '0915463080',
  website: 'www.dhiaa-al-mustaqbal.ly',
  tagline: 'رؤية تعليمية نحو مستقبل مشرق',
  updated_at: '',
};

function mapPaymentMethodToInvoiceOption(
  method?: PaymentMethodType | string | null
): InvoicePaymentMethodOption | null {
  if (!method) return null;
  const normalized = method.trim();
  if (normalized === 'نقدي' || normalized === 'نقداً') return 'نقداً';
  if (normalized === 'صك' || normalized === 'صك مصدق') return 'صك مصدق';
  if (
    normalized === 'مصرفي' ||
    normalized === 'تحويل بنكي' ||
    normalized === 'تحويل مصرفي' ||
    normalized === 'بطاقة'
  ) {
    return 'تحويل مصرفي';
  }
  return null;
}

function formatDateSlash(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}/${m}/${d}`;
}

export async function getSchoolSettings(): Promise<SchoolSettings> {
  const db = await getDB();
  const row = queryOne<SchoolSettings>(db, 'SELECT * FROM school_settings WHERE id = 1');
  if (!row) return {...DEFAULT_SCHOOL_SETTINGS};
  return {
    ...DEFAULT_SCHOOL_SETTINGS,
    ...row,
    school_name: row.school_name?.trim() || DEFAULT_SCHOOL_SETTINGS.school_name,
    school_name_en: row.school_name_en?.trim() || DEFAULT_SCHOOL_SETTINGS.school_name_en,
    address: row.address?.trim() || DEFAULT_SCHOOL_SETTINGS.address,
    phone: row.phone?.trim() || DEFAULT_SCHOOL_SETTINGS.phone,
    website: row.website?.trim() || DEFAULT_SCHOOL_SETTINGS.website,
    tagline: row.tagline?.trim() || DEFAULT_SCHOOL_SETTINGS.tagline,
    logo_data_url: resolveLogoUrl(row.logo_data_url),
  };
}

export async function saveSchoolSettings(input: {
  school_name: string;
  school_name_en: string;
  logo_data_url: string;
  address: string;
  phone: string;
  website: string;
  tagline: string;
}): Promise<SchoolSettings> {
  const db = await getDB();
  const existing = queryOne<SchoolSettings>(db, 'SELECT * FROM school_settings WHERE id = 1');
  const uuid = existing?.uuid || generateUUID();
  const ts = new Date().toISOString();

  const schoolName = input.school_name.trim() || DEFAULT_SCHOOL_SETTINGS.school_name;
  const schoolNameEn = input.school_name_en.trim() || DEFAULT_SCHOOL_SETTINGS.school_name_en;
  const address = input.address.trim() || DEFAULT_SCHOOL_SETTINGS.address;
  const phone = input.phone.trim() || DEFAULT_SCHOOL_SETTINGS.phone;
  const website = input.website.trim() || DEFAULT_SCHOOL_SETTINGS.website;
  const tagline = input.tagline.trim() || DEFAULT_SCHOOL_SETTINGS.tagline;
  const logoDataUrl = resolveLogoUrl(input.logo_data_url);

  execute(
    db,
    `INSERT INTO school_settings (
      id, uuid, school_name, school_name_en, logo_data_url, address, phone, website, tagline, updated_at
    ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      school_name = excluded.school_name,
      school_name_en = excluded.school_name_en,
      logo_data_url = excluded.logo_data_url,
      address = excluded.address,
      phone = excluded.phone,
      website = excluded.website,
      tagline = excluded.tagline,
      updated_at = excluded.updated_at`,
    [uuid, schoolName, schoolNameEn, logoDataUrl, address, phone, website, tagline, ts]
  );

  await enqueueAdminSync('school_settings', uuid, existing ? 'UPDATE' : 'CREATE', {
    school_name: schoolName,
    school_name_en: schoolNameEn,
    address,
    phone,
    website,
    tagline,
    updated_at: ts,
  });
  await appendAuditEntry({
    entityType: 'school_settings',
    entityId: uuid,
    action: existing ? 'UPDATE' : 'CREATE',
    summary: `تحديث بيانات وهوية المدرسة (${schoolName})`,
    sectionLabel: 'الفواتير والإعدادات',
  });

  return {
    id: 1,
    uuid,
    school_name: schoolName,
    school_name_en: schoolNameEn,
    logo_data_url: logoDataUrl,
    address,
    phone,
    website,
    tagline,
    updated_at: ts,
  };
}

export async function getStudentInvoiceData(studentId: number): Promise<TuitionInvoiceData | null> {
  const db = await getDB();
  reconcileStudentInstallmentsSync(db, studentId);

  const student = queryOne<Student>(
    db,
    `SELECT st.*, COALESCE(g.name, '-') AS grade_name, COALESCE(sec.name, '-') AS section_name
     FROM students st
     LEFT JOIN grades g ON g.id = st.grade_id
     LEFT JOIN sections sec ON sec.id = st.section_id
     WHERE st.id = ?`,
    [studentId]
  );
  if (!student) return null;

  const yearId = student.academic_year_id;
  const yearRow = queryOne<{name: string}>(
    db,
    'SELECT name FROM academic_years WHERE id = ?',
    [yearId]
  );
  const academicYearName = yearRow?.name || '-';

  // Unified balance strictly scoped to the student's current academic year + separate previous years debt
  const balance = computeStudentYearBalance(db, studentId, yearId);

  const rawInstallments = queryAll<{
    id: number;
    installment_no: number;
    label: string;
    amount: number;
    paid_amount: number;
    due_date: string;
  }>(
    db,
    `SELECT id, installment_no, label, amount, paid_amount, due_date
     FROM installments
     WHERE student_id = ? AND academic_year_id = ?
     ORDER BY due_date ASC, installment_no ASC, id ASC`,
    [studentId, yearId]
  );

  const latestInstPayment = queryOne<{
    id: number;
    receipt_no: string;
    method: PaymentMethodType;
    paid_at: string;
  }>(
    db,
    `SELECT p.id, p.receipt_no, p.method, p.paid_at
     FROM installment_payments p
     JOIN installments i ON i.id = p.installment_id
     WHERE p.student_id = ? AND i.academic_year_id = ?
     ORDER BY p.paid_at DESC, p.id DESC
     LIMIT 1`,
    [studentId, yearId]
  );

  // Active service subscriptions for this student (exclude cancelled unless unpaid balance remains)
  const serviceSubs = queryAll<{
    subscription_id: number;
    service_name: string;
    service_type: string;
    base_amount: number;
    status: string;
    charged_total: number;
    paid_total: number;
    latest_method: string | null;
    latest_paid_at: string | null;
  }>(
    db,
    `SELECT
       sub.id AS subscription_id,
       srv.name AS service_name,
       srv.service_type AS service_type,
       sub.amount AS base_amount,
       COALESCE(sub.status, 'نشط') AS status,
       COALESCE((SELECT SUM(sc.amount) FROM service_charges sc WHERE sc.subscription_id = sub.id), 0) AS charged_total,
       COALESCE((SELECT SUM(sp.amount) FROM service_payments sp WHERE sp.subscription_id = sub.id), 0) AS paid_total,
       (SELECT sp.method FROM service_payments sp WHERE sp.subscription_id = sub.id ORDER BY sp.paid_at DESC, sp.id DESC LIMIT 1) AS latest_method,
       (SELECT sp.paid_at FROM service_payments sp WHERE sp.subscription_id = sub.id ORDER BY sp.paid_at DESC, sp.id DESC LIMIT 1) AS latest_paid_at
     FROM service_subscriptions sub
     JOIN services srv ON srv.id = sub.service_id
     WHERE sub.student_id = ?
     ORDER BY sub.id ASC`,
    [studentId]
  );

  const rows: InvoiceFeeRow[] = [];
  const overallInstFullyPaid = balance.totalDue > 0 && balance.remaining <= 0.01;

  if (rawInstallments.length > 0) {
    for (const inst of rawInstallments) {
      const due = Number(Number(inst.amount || 0).toFixed(2));
      const paid = Number(Number(inst.paid_amount || 0).toFixed(2));
      const rem = Math.max(0, Number((due - paid).toFixed(2)));
      const status = computeInstallmentStatus(due, paid, inst.due_date, overallInstFullyPaid);
      rows.push({
        key: `inst-${inst.id}`,
        label: inst.label,
        due,
        paid,
        remaining: rem,
        statusNote: status,
      });
    }
  } else if (balance.totalDue > 0 || balance.totalDiscounts > 0) {
    const status =
      balance.remaining <= 0.01 && balance.totalDue > 0
        ? 'مدفوع'
        : balance.totalPaid > 0.01
        ? 'جزئي'
        : 'مستحق';
    rows.push({
      key: `tuition-${student.id}`,
      label: balance.totalDiscounts > 0 ? 'الرسوم الدراسية (بعد الخصم)' : 'الرسوم الدراسية',
      due: balance.totalDue,
      paid: balance.totalPaid,
      remaining: balance.remaining,
      statusNote: status,
    });
  }

  let servicesDueSum = 0;
  let servicesPaidSum = 0;
  let latestServicePayment: {method: string; paid_at: string} | null = null;

  for (const sub of serviceSubs) {
    const due = Number(
      (Number(sub.charged_total) > 0
        ? Number(sub.charged_total)
        : sub.status === 'ملغي'
        ? 0
        : Number(sub.base_amount || 0)
      ).toFixed(2)
    );
    const paid = Number(Number(sub.paid_total || 0).toFixed(2));
    if (due <= 0.01 && paid <= 0.01) continue;
    const rem = Math.max(0, Number((due - paid).toFixed(2)));
    servicesDueSum += due;
    servicesPaidSum += paid;

    if (sub.latest_method && sub.latest_paid_at) {
      if (!latestServicePayment || sub.latest_paid_at > latestServicePayment.paid_at) {
        latestServicePayment = {method: sub.latest_method, paid_at: sub.latest_paid_at};
      }
    }

    const label =
      sub.service_type === 'حافلة / نقل' && !sub.service_name.includes('نقل')
        ? `رسوم النقل (${sub.service_name})`
        : sub.service_name;

    rows.push({
      key: `srv-${sub.subscription_id}`,
      label: sub.status === 'ملغي' ? `${label} (ملغي)` : label,
      due,
      paid,
      remaining: rem,
      statusNote: rem <= 0.01 && due > 0 ? 'مدفوع' : paid > 0.01 ? 'جزئي' : 'مستحق',
    });
  }

  // Separate line item for previous academic years debt
  if (balance.previousYearsDebt > 0.01) {
    rows.push({
      key: `prev-years-${student.id}`,
      label: 'رصيد متبقٍ من سنوات سابقة',
      due: balance.previousYearsDebt,
      paid: 0,
      remaining: balance.previousYearsDebt,
      statusNote: 'دين سابق',
    });
  }

  const totalDue = Number((balance.totalDue + servicesDueSum + balance.previousYearsDebt).toFixed(2));
  const totalPaid = Number((balance.totalPaid + servicesPaidSum).toFixed(2));
  const remaining = Math.max(0, Number((totalDue - totalPaid).toFixed(2)));

  let rawLatestMethod: string | null = latestInstPayment?.method ?? null;
  if (
    latestServicePayment &&
    (!latestInstPayment || latestServicePayment.paid_at > latestInstPayment.paid_at)
  ) {
    rawLatestMethod = latestServicePayment.method;
  }

  const year = new Date().getFullYear();
  let invoiceNumber = `INV-${year}-${String(student.id).padStart(4, '0')}`;
  if (latestInstPayment?.receipt_no) {
    invoiceNumber = latestInstPayment.receipt_no.startsWith('RCP-')
      ? latestInstPayment.receipt_no.replace(/^RCP-/, 'INV-')
      : latestInstPayment.receipt_no;
  }

  const schoolSettings = await getSchoolSettings();

  return {
    student: {
      ...student,
      paid_amount: balance.totalPaid,
      discount_amount: balance.totalDiscounts,
      remaining_amount: balance.remaining,
    },
    academicYearName,
    invoiceNumber,
    invoiceDate: formatDateSlash(),
    rows,
    totalDue,
    totalPaid,
    totalDiscounts: balance.totalDiscounts,
    previousYearsDebt: balance.previousYearsDebt,
    remaining,
    latestPaymentMethod: mapPaymentMethodToInvoiceOption(rawLatestMethod),
    schoolSettings,
  };
}
