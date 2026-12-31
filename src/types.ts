export type RouteId =
  | 'dashboard'
  | 'students'
  | 'attendance'
  | 'grades_exams'
  | 'promotion'
  | 'teachers'
  | 'subjects'
  | 'grades_sections'
  | 'timetable'
  | 'start_of_year'
  | 'academic_years'
  | 'fees'
  | 'installments'
  | 'expenses'
  | 'teacher_sessions'
  | 'financial_center'
  | 'services'
  | 'payroll'
  | 'whatsapp'
  | 'admin_attendance'
  | 'admin_employees'
  | 'admin_reports'
  | 'admin_users'
  | 'admin_audit';

export interface AcademicYear {
  id: number;
  name: string;
  start_date: string;
  end_date: string;
  status: 'مفتوحة' | 'مغلقة';
  is_current: number;
  created_by: string;
  created_at: string;
}

export interface Grade {
  id: number;
  name: string;
  description: string;
  sort_order: number;
  sections_count?: number;
  students_count?: number;
  annual_fee?: number;
}

export interface Section {
  id: number;
  grade_id: number;
  grade_name?: string;
  name: string;
  capacity: number | null;
  students_count?: number;
}

export interface Subject {
  id: number;
  name: string;
  code: string;
  hours_per_week: number;
  description: string;
}

export interface Teacher {
  id: number;
  code: string;
  full_name: string;
  national_id: string;
  id_number: string;
  phone: string;
  salary_type: 'راتب شهري ثابت' | 'حسب الحصة';
  base_salary: number;
  session_rate: number;
  specialization: string;
  annual_leave_balance: number;
  address: string;
  subject_ids: number[];
  subject_names?: string;
}

export interface StaffMember {
  id: number;
  uuid?: string;
  code: string;
  full_name: string;
  national_id?: string;
  role_title: string;
  phone: string;
  base_salary: number;
  annual_leave_balance?: number;
  address?: string;
  is_active?: number;
  created_by?: string;
  created_at?: string;
  updated_at?: string;
}

export interface Student {
  id: number;
  code: string;
  full_name: string;
  nationality: string;
  national_id: string;
  birth_date: string;
  grade_id: number;
  section_id: number;
  academic_year_id: number;
  grade_name?: string;
  section_name?: string;
  total_fees: number;
  guardian_name: string;
  guardian_phone: string;
  student_phone: string;
  gender: 'ذكر' | 'أنثى';
  academic_level: string;
  health_notes: string;
  documents_notes: string;
  documents_json?: string;
  address: string;
  is_archived: number;
  status: 'منتظم' | 'متخرج' | 'معيد';
  paid_amount?: number;
  discount_amount?: number;
  remaining_amount?: number;
  created_by: string;
  created_at: string;
}

export interface AttendanceRecord {
  id: number;
  student_id: number;
  student_name?: string;
  grade_id: number;
  grade_name?: string;
  section_name?: string;
  date: string;
  status: 'حاضر' | 'غائب' | 'متأخر' | 'بعذر';
  notes: string;
}

export interface Exam {
  id: number;
  name: string;
  term: 'الفصل الأول' | 'الفصل الثاني';
  weight_label: string;
  weight_percent: number;
  academic_year_id: number;
  academic_year_name?: string;
}

export interface GradeEntry {
  id: number;
  student_id: number;
  student_name?: string;
  subject_id: number;
  subject_name?: string;
  exam_id: number;
  exam_name?: string;
  score: number;
  academic_year_id: number;
}

export interface PeriodTiming {
  period_no: number;
  label: string;
  start_time: string;
  end_time: string;
}

export interface TimetableSlot {
  id: number;
  section_id: number;
  day_of_week: number; // 0=الأحد .. 4=الخميس
  period_no: number;   // 1..7
  subject_id: number | null;
  subject_name?: string;
  teacher_id: number | null;
  teacher_name?: string;
}

export interface Fee {
  id: number;
  grade_id: number;
  grade_name?: string;
  academic_year_id: number;
  academic_year_name?: string;
  amount: number;
  fee_type: string;
}

export interface Installment {
  id: number;
  student_id: number;
  student_name?: string;
  grade_id?: number;
  grade_name?: string;
  academic_year_id: number;
  installment_no: number;
  label: string;
  amount: number;
  paid_amount: number;
  remaining_amount: number;
  due_date: string;
  status: 'مدفوع' | 'جزئي' | 'غير مدفوع' | 'قادم' | 'متأخر';
}

export type PaymentMethodType = 'نقدي' | 'مصرفي' | 'صك' | 'بطاقة' | 'تحويل بنكي';

export interface InstallmentPayment {
  id: number;
  uuid?: string;
  receipt_no?: string;
  installment_id: number;
  student_id: number;
  student_name?: string;
  installment_label?: string;
  amount: number;
  method: PaymentMethodType;
  paid_at: string;
  notes: string;
  created_by: string;
  updated_at?: string;
}

export interface Expense {
  id: number;
  category: string;
  amount: number;
  payment_method: PaymentMethodType;
  expense_date: string;
  description: string;
  notes: string;
  created_by: string;
  approved_by: string | null;
}

export interface TeacherSession {
  id: number;
  teacher_id: number;
  teacher_name?: string;
  session_rate?: number;
  session_date: string;
  scheduled_count: number;
  actual_count: number;
  reason: string;
  status: 'محفوظ' | 'معدل';
  notes: string;
}

export interface TeacherSessionMonthlySummary {
  teacher_id: number;
  teacher_name: string;
  days_logged: number;
  total_sessions: number;
  session_rate: number;
  amount_due: number;
  notes: string;
}

export interface Discount {
  id: number;
  student_id: number;
  student_name?: string;
  grade_name?: string;
  academic_year_id: number;
  amount: number;
  reason: string;
  discount_date: string;
  created_by: string;
  approved_by: string | null;
}

export interface ServiceItem {
  id: number;
  name: string;
  service_type: string;
  billing_cycle: 'شهري' | 'فصلي' | 'سنوي';
  price: number;
  capacity: number | null;
  route_or_area: string;
  is_active: number;
  subscribers_count?: number;
  collected_amount?: number;
  remaining_amount?: number;
}

export interface ServiceSubscriber {
  id: number; // subscription_id
  service_id: number;
  student_id: number;
  student_name: string;
  grade_name: string;
  section_name: string;
  amount: number;
  pickup_point: string;
  notes: string;
  total_charged: number;
  total_paid: number;
  remaining: number;
  month_charge_id?: number | null;
  month_charged?: number;
  month_paid?: number;
  month_remaining?: number;
  status?: 'نشط' | 'ملغي';
}

export interface PayrollPayment {
  id: number;
  person_type: 'teacher' | 'staff';
  person_id: number;
  person_name: string;
  disbursement_type: string;
  payroll_month: string;
  amount: number;
  payment_method: PaymentMethodType;
  paid_at: string;
  notes: string;
  created_by: string;
  approved_by: string | null;
}

export interface CashLedgerEntry {
  ref: string;
  entry_type: string;
  description: string;
  method: string;
  inflow: number;
  outflow: number;
}

export interface CashCount {
  id: number;
  count_date: string;
  expected_amount: number;
  counted_amount: number;
  variance: number;
  notes: string;
  created_by: string;
}

export interface FinancialSettings {
  academic_year_id: number;
  opening_balance: number;
  locked_until_date: string;
}

export interface DashboardStats {
  totalCollected: number;
  totalRemaining: number;
  studentsCount: number;
  overdueInstallmentsCount: number;
  todayAttendanceLogged: boolean;
  teachersCount: number;
  totalFees: number;
  paidInstallmentsCount: number;
  unpaidInstallmentsCount: number;
  totalExpenses: number;
  totalPayroll: number;
  netFinancialPosition: number;
  totalServicesCollected?: number;
  totalServicesRemaining?: number;
  totalDiscounts?: number;
  totalPreviousDebt?: number;
  gradeCollections: Array<{
    grade_id: number;
    grade_name: string;
    students_count: number;
    collected: number;
    total: number;
    percent: number;
  }>;
  last7Days: Array<{
    day_label: string;
    date: string;
    amount: number;
  }>;
  last7DaysTotal: number;
  recentPayments: InstallmentPayment[];
  topDebtors: Array<{
    student_id: number;
    full_name: string;
    grade_name: string;
    remaining: number;
  }>;
  todayPresentCount: number;
  todayAbsentCount: number;
  averageGrade: number;
}

export interface WhatsAppSettings {
  id: number;
  uuid: string;
  connected_phone: string;
  manager_phone: string;
  school_signature: string;
  default_country_code: string;
  mode: 'manual' | 'connected';
  updated_at: string;
}

export interface WhatsAppGroupLink {
  id: number;
  uuid: string;
  section_id: number;
  group_name: string;
  invite_link: string;
  updated_at: string;
}

export interface WhatsAppSectionMapping {
  section_id: number;
  section_name: string;
  grade_id: number;
  grade_name: string;
  label: string;
  link_id: number | null;
  link_uuid: string | null;
  group_name: string;
  invite_link: string;
  updated_at: string | null;
}

export type WhatsAppTemplateCategory = 'مالي' | 'حضور' | 'إداري' | 'إعلان';
export type WhatsAppTemplateAudience = 'طالب' | 'مجموعة' | 'معلم';

export interface WhatsAppTemplate {
  id: number;
  uuid: string;
  name: string;
  category: WhatsAppTemplateCategory;
  audience: WhatsAppTemplateAudience;
  body: string;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface WhatsAppDraft {
  id: number;
  uuid: string;
  section_id: number | null;
  target_label: string;
  target_phone: string;
  target_link: string;
  message_body: string;
  scheduled_at: string;
  status: 'مسودة' | 'مُرسل';
  created_by: string;
  created_at: string;
  updated_at: string;
}

export type WhatsAppLogStatus = 'أُرسلت' | 'فشلت' | 'قيد الانتظار';

export interface WhatsAppLog {
  id: number;
  uuid: string;
  section_id: number | null;
  recipient_label: string;
  recipient_phone: string;
  message_body: string;
  status: WhatsAppLogStatus;
  failure_reason: string;
  sent_by: string;
  channel: 'wa.me' | 'copy' | 'group_link';
  created_at: string;
  updated_at: string;
}

export interface WhatsAppLessonDetail {
  id?: number;
  uuid?: string;
  section_id: number;
  detail_date: string;
  subject_name: string;
  lesson_note: string;
  homework_note: string;
  exam_note: string;
  memorization_note: string;
  updated_at?: string;
}

export interface DailyManagerSummary {
  date: string;
  collectedToday: number;
  expensesToday: number;
  payrollToday: number;
  absencesToday: number;
  presentToday: number;
  message: string;
}

export type StaffAttendanceStatus =
  | 'حاضر'
  | 'بإذن'
  | 'بدون إذن'
  | 'تأخير'
  | 'إجازة'
  | 'مهمة';

export interface StaffAttendanceRow {
  person_type: 'teacher' | 'staff';
  person_id: number;
  person_name: string;
  role_label: string;
  annual_leave_balance: number;
  attendance_date: string;
  status: StaffAttendanceStatus;
  delay_minutes: number;
  notes: string;
}

export interface StaffAttendanceMonthlySummary {
  person_type: 'teacher' | 'staff';
  person_id: number;
  person_name: string;
  role_label: string;
  present_count: number;
  excused_count: number;
  unexcused_count: number;
  late_count: number;
  leave_count: number;
  leave_balance: number;
  mission_count: number;
}

export type AppUserRole =
  | 'مدير النظام'
  | 'محاسب'
  | 'مسجل الطلاب'
  | 'موظف إداري';

export interface AppUser {
  id: number;
  uuid: string;
  username: string;
  full_name: string;
  role: AppUserRole;
  is_active: number;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface AuditLogEntry {
  id: number;
  entity_type: string;
  entity_id: string;
  action: string;
  summary: string;
  actor_id: string;
  actor_role: string;
  section_label: string;
  approved_by: string | null;
  created_at: string;
}

export interface StudentBalanceBreakdown {
  academicYearId: number;
  totalFees: number;
  totalDiscounts: number;
  totalDue: number;
  totalPaid: number;
  remaining: number;
  previousYearsDebt: number;
  grandTotalRemaining: number;
  percentage: number;
}

export interface StudentEnrollment {
  id: number;
  student_id: number;
  academic_year_id: number;
  academic_year_name?: string;
  grade_id: number;
  grade_name?: string;
  section_id: number;
  section_name?: string;
  total_fees: number;
  status: string;
  created_at: string;
}

export interface StudentProfileSummary {
  totalFees?: number;
  totalDue: number;
  totalPaid: number;
  totalDiscounts: number;
  remaining: number;
  previousYearsDebt?: number;
  grandTotalRemaining?: number;
  percentage: number;
}

export interface StudentProfileData {
  student: Student;
  academicYearName: string;
  installments: Installment[];
  previousInstallments?: Installment[];
  payments: InstallmentPayment[];
  discounts?: Discount[];
  enrollments?: StudentEnrollment[];
  grades: GradeEntry[];
  attendance: AttendanceRecord[];
  deliveredDocs: string[];
  missingDocs: string[];
  summary: StudentProfileSummary;
}

export interface SchoolSettings {
  id: number;
  uuid: string;
  school_name: string;
  school_name_en: string;
  logo_data_url: string;
  address: string;
  phone: string;
  website: string;
  tagline: string;
  updated_at: string;
}

export type InvoicePaymentMethodOption = 'نقداً' | 'صك مصدق' | 'تحويل مصرفي';

export interface InvoiceFeeRow {
  key: string;
  label: string;
  due: number;
  paid: number;
  remaining: number;
  statusNote: string;
  isDiscount?: boolean;
}

export interface TuitionInvoiceData {
  student: Student;
  academicYearName: string;
  invoiceNumber: string;
  invoiceDate: string;
  rows: InvoiceFeeRow[];
  totalDue: number;
  totalPaid: number;
  totalDiscounts: number;
  previousYearsDebt?: number;
  remaining: number;
  latestPaymentMethod: InvoicePaymentMethodOption | null;
  schoolSettings: SchoolSettings;
}



