export const SCHEMA_VERSION = 6;

export const INITIAL_SCHEMA_SQL = `
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS schema_migrations (
  version INTEGER PRIMARY KEY,
  applied_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS academic_years (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'مفتوحة',
  is_current INTEGER NOT NULL DEFAULT 0,
  created_by TEXT NOT NULL DEFAULT 'admin',
  approved_by TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS grades (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_by TEXT NOT NULL DEFAULT 'admin',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sections (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  grade_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  capacity INTEGER,
  created_by TEXT NOT NULL DEFAULT 'admin',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(grade_id, name),
  FOREIGN KEY (grade_id) REFERENCES grades(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS subjects (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  code TEXT NOT NULL DEFAULT '',
  hours_per_week INTEGER NOT NULL DEFAULT 2,
  description TEXT NOT NULL DEFAULT '',
  created_by TEXT NOT NULL DEFAULT 'admin',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS teachers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  national_id TEXT NOT NULL DEFAULT '',
  id_number TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  salary_type TEXT NOT NULL DEFAULT 'راتب شهري ثابت',
  base_salary REAL NOT NULL DEFAULT 0,
  session_rate REAL NOT NULL DEFAULT 25,
  specialization TEXT NOT NULL DEFAULT '',
  annual_leave_balance INTEGER NOT NULL DEFAULT 30,
  address TEXT NOT NULL DEFAULT '',
  subject_ids_json TEXT NOT NULL DEFAULT '[]',
  created_by TEXT NOT NULL DEFAULT 'admin',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS staff (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  role_title TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  base_salary REAL NOT NULL DEFAULT 0,
  created_by TEXT NOT NULL DEFAULT 'admin',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS students (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  nationality TEXT NOT NULL DEFAULT 'ليبيا',
  national_id TEXT NOT NULL DEFAULT '',
  birth_date TEXT NOT NULL DEFAULT '',
  grade_id INTEGER NOT NULL,
  section_id INTEGER NOT NULL,
  academic_year_id INTEGER NOT NULL,
  total_fees REAL NOT NULL DEFAULT 0,
  guardian_name TEXT NOT NULL DEFAULT '',
  guardian_phone TEXT NOT NULL DEFAULT '',
  student_phone TEXT NOT NULL DEFAULT '',
  gender TEXT NOT NULL DEFAULT 'ذكر',
  academic_level TEXT NOT NULL DEFAULT '',
  health_notes TEXT NOT NULL DEFAULT '',
  documents_notes TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  is_archived INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'منتظم',
  created_by TEXT NOT NULL DEFAULT 'admin',
  approved_by TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (grade_id) REFERENCES grades(id),
  FOREIGN KEY (section_id) REFERENCES sections(id),
  FOREIGN KEY (academic_year_id) REFERENCES academic_years(id)
);

CREATE TABLE IF NOT EXISTS attendance (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id INTEGER NOT NULL,
  grade_id INTEGER NOT NULL,
  date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'حاضر',
  notes TEXT NOT NULL DEFAULT '',
  created_by TEXT NOT NULL DEFAULT 'admin',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(student_id, date),
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE,
  FOREIGN KEY (grade_id) REFERENCES grades(id)
);

CREATE TABLE IF NOT EXISTS exams (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  term TEXT NOT NULL DEFAULT 'الفصل الأول',
  weight_label TEXT NOT NULL DEFAULT 'أعمال الفصل – 30%',
  weight_percent REAL NOT NULL DEFAULT 30,
  academic_year_id INTEGER NOT NULL,
  created_by TEXT NOT NULL DEFAULT 'admin',
  FOREIGN KEY (academic_year_id) REFERENCES academic_years(id)
);

CREATE TABLE IF NOT EXISTS grades_entries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id INTEGER NOT NULL,
  subject_id INTEGER NOT NULL,
  exam_id INTEGER NOT NULL,
  score REAL NOT NULL DEFAULT 0,
  academic_year_id INTEGER NOT NULL,
  created_by TEXT NOT NULL DEFAULT 'admin',
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(student_id, subject_id, exam_id),
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE,
  FOREIGN KEY (subject_id) REFERENCES subjects(id) ON DELETE CASCADE,
  FOREIGN KEY (exam_id) REFERENCES exams(id) ON DELETE CASCADE,
  FOREIGN KEY (academic_year_id) REFERENCES academic_years(id)
);

CREATE TABLE IF NOT EXISTS period_timings (
  period_no INTEGER PRIMARY KEY,
  label TEXT NOT NULL,
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS timetable_slots (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  section_id INTEGER NOT NULL,
  day_of_week INTEGER NOT NULL,
  period_no INTEGER NOT NULL,
  subject_id INTEGER,
  teacher_id INTEGER,
  created_by TEXT NOT NULL DEFAULT 'admin',
  UNIQUE(section_id, day_of_week, period_no),
  FOREIGN KEY (section_id) REFERENCES sections(id) ON DELETE CASCADE,
  FOREIGN KEY (subject_id) REFERENCES subjects(id) ON DELETE SET NULL,
  FOREIGN KEY (teacher_id) REFERENCES teachers(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS fees (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  grade_id INTEGER NOT NULL,
  academic_year_id INTEGER NOT NULL,
  amount REAL NOT NULL,
  fee_type TEXT NOT NULL DEFAULT 'رسوم دراسية',
  created_by TEXT NOT NULL DEFAULT 'admin',
  approved_by TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(grade_id, academic_year_id, fee_type),
  FOREIGN KEY (grade_id) REFERENCES grades(id) ON DELETE CASCADE,
  FOREIGN KEY (academic_year_id) REFERENCES academic_years(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS installments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id INTEGER NOT NULL,
  academic_year_id INTEGER NOT NULL,
  installment_no INTEGER NOT NULL,
  label TEXT NOT NULL,
  amount REAL NOT NULL,
  paid_amount REAL NOT NULL DEFAULT 0,
  due_date TEXT NOT NULL,
  created_by TEXT NOT NULL DEFAULT 'admin',
  approved_by TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE,
  FOREIGN KEY (academic_year_id) REFERENCES academic_years(id) ON DELETE CASCADE
);

-- Strict idempotency index preventing duplicate installments
CREATE UNIQUE INDEX IF NOT EXISTS idx_installments_unique
  ON installments(student_id, academic_year_id, installment_no);

CREATE TABLE IF NOT EXISTS installment_payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  installment_id INTEGER NOT NULL,
  student_id INTEGER NOT NULL,
  amount REAL NOT NULL,
  method TEXT NOT NULL DEFAULT 'نقدي',
  paid_at TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  created_by TEXT NOT NULL DEFAULT 'admin',
  approved_by TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (installment_id) REFERENCES installments(id) ON DELETE CASCADE,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS expenses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  category TEXT NOT NULL,
  amount REAL NOT NULL,
  expense_date TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  created_by TEXT NOT NULL DEFAULT 'admin',
  approved_by TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS teacher_sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  teacher_id INTEGER NOT NULL,
  session_date TEXT NOT NULL,
  scheduled_count INTEGER NOT NULL DEFAULT 0,
  actual_count INTEGER NOT NULL DEFAULT 0,
  reason TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'محفوظ',
  notes TEXT NOT NULL DEFAULT '',
  created_by TEXT NOT NULL DEFAULT 'admin',
  approved_by TEXT,
  UNIQUE(teacher_id, session_date),
  FOREIGN KEY (teacher_id) REFERENCES teachers(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS discounts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id INTEGER NOT NULL,
  academic_year_id INTEGER NOT NULL,
  amount REAL NOT NULL,
  reason TEXT NOT NULL,
  discount_date TEXT NOT NULL,
  created_by TEXT NOT NULL DEFAULT 'admin',
  approved_by TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE,
  FOREIGN KEY (academic_year_id) REFERENCES academic_years(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS services (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  service_type TEXT NOT NULL DEFAULT 'حافلة / نقل',
  billing_cycle TEXT NOT NULL DEFAULT 'شهري',
  price REAL NOT NULL,
  capacity INTEGER,
  route_or_area TEXT NOT NULL DEFAULT '',
  is_active INTEGER NOT NULL DEFAULT 1,
  created_by TEXT NOT NULL DEFAULT 'admin',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS service_subscriptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  service_id INTEGER NOT NULL,
  student_id INTEGER NOT NULL,
  amount REAL NOT NULL,
  pickup_point TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  created_by TEXT NOT NULL DEFAULT 'admin',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(service_id, student_id),
  FOREIGN KEY (service_id) REFERENCES services(id) ON DELETE CASCADE,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS service_charges (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  subscription_id INTEGER NOT NULL,
  billing_month TEXT NOT NULL,
  amount REAL NOT NULL,
  paid_amount REAL NOT NULL DEFAULT 0,
  due_date TEXT NOT NULL,
  created_by TEXT NOT NULL DEFAULT 'admin',
  UNIQUE(subscription_id, billing_month),
  FOREIGN KEY (subscription_id) REFERENCES service_subscriptions(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS service_payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  charge_id INTEGER,
  subscription_id INTEGER NOT NULL,
  amount REAL NOT NULL,
  method TEXT NOT NULL DEFAULT 'نقدي',
  paid_at TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  created_by TEXT NOT NULL DEFAULT 'admin',
  FOREIGN KEY (charge_id) REFERENCES service_charges(id) ON DELETE SET NULL,
  FOREIGN KEY (subscription_id) REFERENCES service_subscriptions(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS payroll_payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  person_type TEXT NOT NULL,
  person_id INTEGER NOT NULL,
  person_name TEXT NOT NULL,
  disbursement_type TEXT NOT NULL DEFAULT 'راتب شهري',
  payroll_month TEXT NOT NULL,
  amount REAL NOT NULL,
  paid_at TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  created_by TEXT NOT NULL DEFAULT 'admin',
  approved_by TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS cash_counts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  count_date TEXT NOT NULL UNIQUE,
  expected_amount REAL NOT NULL DEFAULT 0,
  counted_amount REAL NOT NULL DEFAULT 0,
  variance REAL NOT NULL DEFAULT 0,
  notes TEXT NOT NULL DEFAULT '',
  created_by TEXT NOT NULL DEFAULT 'admin',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS financial_settings (
  academic_year_id INTEGER PRIMARY KEY,
  opening_balance REAL NOT NULL DEFAULT 0,
  locked_until_date TEXT NOT NULL DEFAULT '',
  updated_by TEXT NOT NULL DEFAULT 'admin',
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (academic_year_id) REFERENCES academic_years(id) ON DELETE CASCADE
);

-- Reserved schema hooks for deferred WhatsApp module
CREATE TABLE IF NOT EXISTS whatsapp_outbox (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  recipient_phone TEXT NOT NULL,
  template_key TEXT NOT NULL,
  payload_json TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'deferred',
  created_by TEXT NOT NULL DEFAULT 'admin',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Reserved schema hooks for deferred Administration & Audit module
CREATE TABLE IF NOT EXISTS audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  action TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  actor_id TEXT NOT NULL DEFAULT 'admin',
  approved_by TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS admin_approvals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  requested_by TEXT NOT NULL DEFAULT 'admin',
  approved_by TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Sync metadata reserved for future RemoteSyncAdapter
CREATE TABLE IF NOT EXISTS sync_metadata (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`;

export const WHATSAPP_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS whatsapp_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  uuid TEXT NOT NULL,
  connected_phone TEXT NOT NULL DEFAULT '',
  manager_phone TEXT NOT NULL DEFAULT '',
  school_signature TEXT NOT NULL DEFAULT '',
  default_country_code TEXT NOT NULL DEFAULT '+218',
  mode TEXT NOT NULL DEFAULT 'manual',
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS whatsapp_group_links (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  uuid TEXT NOT NULL UNIQUE,
  section_id INTEGER NOT NULL UNIQUE,
  group_name TEXT NOT NULL DEFAULT '',
  invite_link TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (section_id) REFERENCES sections(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS whatsapp_templates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  uuid TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'إعلان',
  audience TEXT NOT NULL DEFAULT 'مجموعة',
  body TEXT NOT NULL,
  created_by TEXT NOT NULL DEFAULT 'admin',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS whatsapp_drafts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  uuid TEXT NOT NULL UNIQUE,
  section_id INTEGER,
  target_label TEXT NOT NULL,
  target_phone TEXT NOT NULL DEFAULT '',
  target_link TEXT NOT NULL DEFAULT '',
  message_body TEXT NOT NULL,
  scheduled_at TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'مسودة',
  created_by TEXT NOT NULL DEFAULT 'admin',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (section_id) REFERENCES sections(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS whatsapp_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  uuid TEXT NOT NULL UNIQUE,
  section_id INTEGER,
  recipient_label TEXT NOT NULL,
  recipient_phone TEXT NOT NULL DEFAULT '',
  message_body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'أُرسلت',
  failure_reason TEXT NOT NULL DEFAULT '',
  sent_by TEXT NOT NULL DEFAULT 'مدير النظام',
  channel TEXT NOT NULL DEFAULT 'wa.me',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (section_id) REFERENCES sections(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS whatsapp_lesson_details (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  uuid TEXT NOT NULL UNIQUE,
  section_id INTEGER NOT NULL,
  detail_date TEXT NOT NULL,
  subject_name TEXT NOT NULL,
  lesson_note TEXT NOT NULL DEFAULT '',
  homework_note TEXT NOT NULL DEFAULT '',
  exam_note TEXT NOT NULL DEFAULT '',
  memorization_note TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(section_id, detail_date, subject_name),
  FOREIGN KEY (section_id) REFERENCES sections(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS sync_queue (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  uuid TEXT NOT NULL UNIQUE,
  entity_type TEXT NOT NULL,
  entity_uuid TEXT NOT NULL,
  operation TEXT NOT NULL,
  payload_json TEXT NOT NULL DEFAULT '{}',
  synced INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`;

export const ADMIN_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS staff_attendance (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  uuid TEXT NOT NULL UNIQUE,
  person_type TEXT NOT NULL,
  person_id INTEGER NOT NULL,
  person_name TEXT NOT NULL,
  role_label TEXT NOT NULL DEFAULT '',
  attendance_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'حاضر',
  delay_minutes INTEGER NOT NULL DEFAULT 0,
  notes TEXT NOT NULL DEFAULT '',
  created_by TEXT NOT NULL DEFAULT 'admin',
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(person_type, person_id, attendance_date)
);

CREATE TABLE IF NOT EXISTS app_users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  uuid TEXT NOT NULL UNIQUE,
  username TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'موظف إداري',
  password_hash TEXT NOT NULL DEFAULT '',
  password_salt TEXT NOT NULL DEFAULT '',
  is_active INTEGER NOT NULL DEFAULT 1,
  created_by TEXT NOT NULL DEFAULT 'admin',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`;

export const SCHOOL_SETTINGS_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS school_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  uuid TEXT NOT NULL DEFAULT '',
  school_name TEXT NOT NULL DEFAULT 'مدرسة ضياء المستقبل',
  school_name_en TEXT NOT NULL DEFAULT 'DHIAA AL-MUSTAQBAL SCHOOL',
  logo_data_url TEXT NOT NULL DEFAULT '/assets/aistudio/b4a3dfb5-c3d6-44f9-9c6f-c52cce606dc6_7c52fb42.jpg',
  address TEXT NOT NULL DEFAULT 'ليبيا - طرابلس',
  phone TEXT NOT NULL DEFAULT '0915463080',
  website TEXT NOT NULL DEFAULT 'www.dhiaa-al-mustaqbal.ly',
  tagline TEXT NOT NULL DEFAULT 'رؤية تعليمية نحو مستقبل مشرق',
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`;

export const INTEGRITY_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS id_counters (
  counter_key TEXT PRIMARY KEY,
  next_val INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS student_enrollments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id INTEGER NOT NULL,
  academic_year_id INTEGER NOT NULL,
  grade_id INTEGER NOT NULL,
  section_id INTEGER NOT NULL,
  total_fees REAL NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'منتظم',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(student_id, academic_year_id),
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE,
  FOREIGN KEY (academic_year_id) REFERENCES academic_years(id),
  FOREIGN KEY (grade_id) REFERENCES grades(id),
  FOREIGN KEY (section_id) REFERENCES sections(id)
);
`;




