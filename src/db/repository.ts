import {
  execute,
  getDB,
  nextCounterValue,
  queryAll,
  queryOne,
  withTransaction,
} from './client';
import {
  computeStudentYearBalance,
  distributeDiscountAcrossInstallments,
  restoreDiscountToInstallments,
} from './balanceHelper';
import {recordStudentPayment} from './studentProfileRepository';
import type {
  AcademicYear,
  AttendanceRecord,
  CashCount,
  CashLedgerEntry,
  DashboardStats,
  Discount,
  Exam,
  Expense,
  Fee,
  FinancialSettings,
  Grade,
  GradeEntry,
  Installment,
  InstallmentPayment,
  PaymentMethodType,
  PayrollPayment,
  PeriodTiming,
  Section,
  ServiceItem,
  ServiceSubscriber,
  StaffMember,
  Student,
  Subject,
  Teacher,
  TeacherSession,
  TeacherSessionMonthlySummary,
  TimetableSlot,
} from '../types';
import {
  addMonthsISO,
  formatLocalDateISO,
  getInstallmentLabel,
  getTodayISO,
  isCashPaymentMethod,
} from '../utils/format';
import {resolveSectionLabel} from '../utils/admin';

export async function logAudit(
  entityType: string,
  entityId: string | number,
  action: string,
  summary: string
): Promise<void> {
  const db = await getDB();
  execute(
    db,
    `INSERT INTO audit_logs (entity_type, entity_id, action, summary, actor_id, actor_role, section_label)
     VALUES (?, ?, ?, ?, 'مدير النظام', 'مدير النظام', ?)`,
    [entityType, String(entityId), action, summary, resolveSectionLabel(entityType)]
  );
}

// ---------------------------------------------------------------------------
// Academic Years
// ---------------------------------------------------------------------------

export async function getCurrentAcademicYear(): Promise<AcademicYear | null> {
  const db = await getDB();
  return (
    queryOne<AcademicYear>(db, 'SELECT * FROM academic_years WHERE is_current = 1 LIMIT 1') ||
    queryOne<AcademicYear>(db, 'SELECT * FROM academic_years ORDER BY id DESC LIMIT 1')
  );
}

export async function getAcademicYears(): Promise<AcademicYear[]> {
  const db = await getDB();
  return queryAll<AcademicYear>(db, 'SELECT * FROM academic_years ORDER BY is_current DESC, id DESC');
}

export async function saveAcademicYear(
  input: Omit<AcademicYear, 'id' | 'created_by' | 'created_at'> & {id?: number}
): Promise<void> {
  await withTransaction(async (db) => {
    if (input.is_current) {
      execute(db, 'UPDATE academic_years SET is_current = 0');
    }
    if (input.id) {
      execute(
        db,
        `UPDATE academic_years SET name = ?, start_date = ?, end_date = ?, status = ?, is_current = ?, updated_at = datetime('now')
         WHERE id = ?`,
        [
          input.name.trim(),
          input.start_date,
          input.end_date,
          input.status,
          input.is_current ? 1 : 0,
          input.id,
        ]
      );
      await logAudit('academic_year', input.id, 'UPDATE', `تحديث السنة الدراسية: ${input.name}`);
    } else {
      execute(
        db,
        `INSERT INTO academic_years (name, start_date, end_date, status, is_current, created_by)
         VALUES (?, ?, ?, ?, ?, 'admin')`,
        [input.name.trim(), input.start_date, input.end_date, input.status, input.is_current ? 1 : 0]
      );
      const created = queryOne<{id: number}>(db, 'SELECT last_insert_rowid() AS id');
      if (created?.id) {
        execute(
          db,
          `INSERT OR IGNORE INTO financial_settings (academic_year_id, opening_balance, locked_until_date)
           VALUES (?, 0, '')`,
          [created.id]
        );
        await logAudit('academic_year', created.id, 'CREATE', `إنشاء سنة دراسية جديدة: ${input.name}`);
      }
    }
  });
}

export async function setActiveAcademicYear(id: number): Promise<void> {
  await withTransaction(async (db) => {
    execute(db, 'UPDATE academic_years SET is_current = 0');
    execute(db, 'UPDATE academic_years SET is_current = 1 WHERE id = ?', [id]);
    await logAudit('academic_year', id, 'SET_ACTIVE', 'تعيين السنة الدراسية الحالية');
  });
}

export async function deleteAcademicYear(id: number): Promise<void> {
  const db = await getDB();
  const yr = queryOne<AcademicYear>(db, 'SELECT * FROM academic_years WHERE id = ?', [id]);
  if (!yr) return;
  if (yr.is_current) throw new Error('لا يمكن حذف السنة الدراسية الحالية.');

  const stCount =
    queryOne<{c: number}>(db, 'SELECT COUNT(*) AS c FROM students WHERE academic_year_id = ?', [id])
      ?.c ?? 0;
  const enrCount =
    queryOne<{c: number}>(
      db,
      'SELECT COUNT(*) AS c FROM student_enrollments WHERE academic_year_id = ?',
      [id]
    )?.c ?? 0;
  const instCount =
    queryOne<{c: number}>(db, 'SELECT COUNT(*) AS c FROM installments WHERE academic_year_id = ?', [
      id,
    ])?.c ?? 0;
  const feeCount =
    queryOne<{c: number}>(db, 'SELECT COUNT(*) AS c FROM fees WHERE academic_year_id = ?', [id])
      ?.c ?? 0;
  const examCount =
    queryOne<{c: number}>(db, 'SELECT COUNT(*) AS c FROM exams WHERE academic_year_id = ?', [id])
      ?.c ?? 0;

  if (stCount + enrCount + instCount + feeCount + examCount > 0) {
    throw new Error(
      `لا يمكن حذف السنة "${yr.name}" لوجود سجلات مرتبطة بها (طلاب، أقساط، رسوم أو اختبارات).`
    );
  }
  execute(db, 'DELETE FROM academic_years WHERE id = ?', [id]);
  await logAudit('academic_year', id, 'DELETE', `حذف السنة الدراسية: ${yr.name}`);
}

// ---------------------------------------------------------------------------
// Financial Settings & Global Period Lock (applies across ALL academic years!)
// ---------------------------------------------------------------------------

export async function getFinancialSettings(yearId?: number): Promise<FinancialSettings> {
  const db = await getDB();
  const targetYearId = yearId ?? (await getCurrentAcademicYear())?.id ?? 0;
  if (!targetYearId) {
    return {academic_year_id: 0, opening_balance: 0, locked_until_date: ''};
  }
  const row = queryOne<FinancialSettings>(
    db,
    'SELECT academic_year_id, opening_balance, locked_until_date FROM financial_settings WHERE academic_year_id = ?',
    [targetYearId]
  );
  const globalLock =
    queryOne<{max_lock: string}>(
      db,
      "SELECT COALESCE(MAX(NULLIF(locked_until_date, '')), '') AS max_lock FROM financial_settings"
    )?.max_lock ?? '';

  return {
    academic_year_id: targetYearId,
    opening_balance: Number(row?.opening_balance ?? 0),
    locked_until_date: row?.locked_until_date || globalLock,
  };
}

export async function getGlobalLockedUntilDate(): Promise<string> {
  const db = await getDB();
  return (
    queryOne<{max_lock: string}>(
      db,
      "SELECT COALESCE(MAX(NULLIF(locked_until_date, '')), '') AS max_lock FROM financial_settings"
    )?.max_lock ?? ''
  );
}

export async function saveFinancialSettings(
  input: Partial<FinancialSettings> & {academic_year_id: number}
): Promise<void> {
  await withTransaction(async (db) => {
    const row = queryOne<FinancialSettings>(
      db,
      'SELECT academic_year_id, opening_balance, locked_until_date FROM financial_settings WHERE academic_year_id = ?',
      [input.academic_year_id]
    );
    const opening =
      input.opening_balance !== undefined ? Number(input.opening_balance) : Number(row?.opening_balance ?? 0);
    const locked =
      input.locked_until_date !== undefined
        ? input.locked_until_date
        : row?.locked_until_date ?? '';

    execute(
      db,
      `INSERT INTO financial_settings (academic_year_id, opening_balance, locked_until_date, updated_by, updated_at)
       VALUES (?, ?, ?, 'admin', datetime('now'))
       ON CONFLICT(academic_year_id) DO UPDATE SET
         opening_balance = excluded.opening_balance,
         locked_until_date = excluded.locked_until_date,
         updated_by = 'admin',
         updated_at = datetime('now')`,
      [input.academic_year_id, opening, locked]
    );

    // When user explicitly updates locked_until_date, synchronize it globally across all years
    if (input.locked_until_date !== undefined) {
      execute(db, 'UPDATE financial_settings SET locked_until_date = ?', [input.locked_until_date]);
    }

    await logAudit(
      'financial_settings',
      input.academic_year_id,
      'UPDATE',
      `تحديث الإعدادات المالية (رصيد افتتاحي: ${opening} د.ل، إقفال حتى: ${locked || 'مفتوح'})`
    );
  });
}

export async function assertDateNotLocked(dateISO: string): Promise<void> {
  const lockedUntil = await getGlobalLockedUntilDate();
  if (lockedUntil && dateISO && dateISO <= lockedUntil) {
    throw new Error(
      `الفترة المالية مقفلة حتى تاريخ ${lockedUntil}. لا يمكن إضافة أو تعديل أو حذف هذا القيد.`
    );
  }
}

// ---------------------------------------------------------------------------
// Grades & Sections
// ---------------------------------------------------------------------------

export async function getGrades(): Promise<Grade[]> {
  const db = await getDB();
  const year = await getCurrentAcademicYear();
  const yearId = year?.id ?? 0;
  return queryAll<Grade>(
    db,
    `SELECT g.*,
      (SELECT COUNT(*) FROM sections s WHERE s.grade_id = g.id) AS sections_count,
      (SELECT COUNT(*) FROM students st WHERE st.grade_id = g.id AND st.is_archived = 0) AS students_count,
      COALESCE((SELECT f.amount FROM fees f WHERE f.grade_id = g.id AND f.academic_year_id = ? LIMIT 1), 0) AS annual_fee
     FROM grades g
     ORDER BY g.sort_order ASC, g.id ASC`,
    [yearId]
  );
}

export async function saveGrade(input: {id?: number; name: string; description: string}): Promise<void> {
  const db = await getDB();
  if (input.id) {
    execute(db, 'UPDATE grades SET name = ?, description = ? WHERE id = ?', [
      input.name.trim(),
      input.description.trim(),
      input.id,
    ]);
    await logAudit('grade', input.id, 'UPDATE', `تحديث الصف: ${input.name}`);
  } else {
    const maxOrder = queryOne<{m: number}>(db, 'SELECT COALESCE(MAX(sort_order), 0) AS m FROM grades')?.m ?? 0;
    execute(db, 'INSERT INTO grades (name, description, sort_order) VALUES (?, ?, ?)', [
      input.name.trim(),
      input.description.trim(),
      maxOrder + 1,
    ]);
    const id = queryOne<{id: number}>(db, 'SELECT last_insert_rowid() AS id')?.id ?? 0;
    await logAudit('grade', id, 'CREATE', `إضافة صف جديد: ${input.name}`);
  }
}

export async function deleteGrade(id: number): Promise<void> {
  const db = await getDB();
  const stCount = queryOne<{c: number}>(db, 'SELECT COUNT(*) AS c FROM students WHERE grade_id = ?', [id])?.c ?? 0;
  const enrCount =
    queryOne<{c: number}>(db, 'SELECT COUNT(*) AS c FROM student_enrollments WHERE grade_id = ?', [id])?.c ?? 0;
  const feeCount = queryOne<{c: number}>(db, 'SELECT COUNT(*) AS c FROM fees WHERE grade_id = ?', [id])?.c ?? 0;
  if (stCount + enrCount > 0) throw new Error('لا يمكن حذف صف مرتبط بطلاب مسجلين أو سجلات قيد.');
  if (feeCount > 0) throw new Error('لا يمكن حذف صف مرتبط برسوم دراسية مسجلة.');
  execute(db, 'DELETE FROM grades WHERE id = ?', [id]);
  await logAudit('grade', id, 'DELETE', `حذف الصف رقم ${id}`);
}

export async function getSections(gradeId?: number): Promise<Section[]> {
  const db = await getDB();
  const params: (number | string)[] = [];
  let where = '';
  if (gradeId) {
    where = 'WHERE s.grade_id = ?';
    params.push(gradeId);
  }
  return queryAll<Section>(
    db,
    `SELECT s.*, g.name AS grade_name,
      (SELECT COUNT(*) FROM students st WHERE st.section_id = s.id AND st.is_archived = 0) AS students_count
     FROM sections s
     JOIN grades g ON g.id = s.grade_id
     ${where}
     ORDER BY g.sort_order ASC, s.name ASC`,
    params
  );
}

export async function saveSection(input: {
  id?: number;
  grade_id: number;
  name: string;
  capacity: number | null;
}): Promise<void> {
  const db = await getDB();
  if (input.id) {
    execute(db, 'UPDATE sections SET grade_id = ?, name = ?, capacity = ? WHERE id = ?', [
      input.grade_id,
      input.name.trim(),
      input.capacity,
      input.id,
    ]);
    await logAudit('section', input.id, 'UPDATE', `تحديث الشعبة: ${input.name}`);
  } else {
    execute(db, 'INSERT INTO sections (grade_id, name, capacity) VALUES (?, ?, ?)', [
      input.grade_id,
      input.name.trim(),
      input.capacity,
    ]);
    const id = queryOne<{id: number}>(db, 'SELECT last_insert_rowid() AS id')?.id ?? 0;
    await logAudit('section', id, 'CREATE', `إضافة شعبة جديدة: ${input.name}`);
  }
}

export async function deleteSection(id: number): Promise<void> {
  const db = await getDB();
  const stCount = queryOne<{c: number}>(db, 'SELECT COUNT(*) AS c FROM students WHERE section_id = ?', [id])?.c ?? 0;
  const enrCount =
    queryOne<{c: number}>(db, 'SELECT COUNT(*) AS c FROM student_enrollments WHERE section_id = ?', [id])?.c ?? 0;
  const ttCount =
    queryOne<{c: number}>(db, 'SELECT COUNT(*) AS c FROM timetable_slots WHERE section_id = ?', [id])?.c ?? 0;
  if (stCount + enrCount > 0) throw new Error('لا يمكن حذف شعبة تحتوي على طلاب أو سجلات قيد.');
  if (ttCount > 0) throw new Error('لا يمكن حذف شعبة مرتبطة بحصص في الجدول الدراسي.');
  execute(db, 'DELETE FROM sections WHERE id = ?', [id]);
  await logAudit('section', id, 'DELETE', `حذف الشعبة رقم ${id}`);
}

// ---------------------------------------------------------------------------
// Subjects
// ---------------------------------------------------------------------------

export async function getSubjects(): Promise<Subject[]> {
  const db = await getDB();
  return queryAll<Subject>(db, 'SELECT * FROM subjects ORDER BY id ASC');
}

export async function saveSubject(input: Omit<Subject, 'id'> & {id?: number}): Promise<void> {
  const db = await getDB();
  if (input.id) {
    execute(
      db,
      'UPDATE subjects SET name = ?, code = ?, hours_per_week = ?, description = ? WHERE id = ?',
      [input.name.trim(), input.code.trim(), input.hours_per_week, input.description.trim(), input.id]
    );
    await logAudit('subject', input.id, 'UPDATE', `تحديث المادة: ${input.name}`);
  } else {
    execute(
      db,
      'INSERT INTO subjects (name, code, hours_per_week, description) VALUES (?, ?, ?, ?)',
      [input.name.trim(), input.code.trim(), input.hours_per_week, input.description.trim()]
    );
    const id = queryOne<{id: number}>(db, 'SELECT last_insert_rowid() AS id')?.id ?? 0;
    await logAudit('subject', id, 'CREATE', `إضافة مادة جديدة: ${input.name}`);
  }
}

export async function deleteSubject(id: number): Promise<void> {
  const db = await getDB();
  const gradeCnt =
    queryOne<{c: number}>(db, 'SELECT COUNT(*) AS c FROM grades_entries WHERE subject_id = ?', [id])?.c ?? 0;
  const ttCnt =
    queryOne<{c: number}>(db, 'SELECT COUNT(*) AS c FROM timetable_slots WHERE subject_id = ?', [id])?.c ?? 0;
  if (gradeCnt > 0 || ttCnt > 0) {
    throw new Error('لا يمكن حذف هذه المادة لوجود درجات أو حصص دراسية مرتبطة بها.');
  }
  const teachers = queryAll<{id: number; subject_ids_json: string}>(
    db,
    'SELECT id, subject_ids_json FROM teachers'
  );
  const assignedCount = teachers.filter((t) => {
    try {
      const ids = JSON.parse(t.subject_ids_json || '[]') as number[];
      return ids.includes(id);
    } catch {
      return false;
    }
  }).length;
  if (assignedCount > 0) {
    throw new Error('لا يمكن حذف المادة لأنها مسندة حالياً لمعلمين.');
  }
  execute(db, 'DELETE FROM subjects WHERE id = ?', [id]);
  await logAudit('subject', id, 'DELETE', `حذف المادة رقم ${id}`);
}

// ---------------------------------------------------------------------------
// Teachers & Staff
// ---------------------------------------------------------------------------

export async function getTeachers(): Promise<Teacher[]> {
  const db = await getDB();
  const subjects = await getSubjects();
  const subMap = new Map(subjects.map((s) => [s.id, s.name]));
  const rows = queryAll<Record<string, unknown>>(db, 'SELECT * FROM teachers ORDER BY id ASC');
  return rows.map((r) => {
    let ids: number[] = [];
    try {
      ids = JSON.parse(String(r.subject_ids_json || '[]')) as number[];
    } catch {
      ids = [];
    }
    return {
      id: Number(r.id),
      code: String(r.code),
      full_name: String(r.full_name),
      national_id: String(r.national_id || ''),
      id_number: String(r.id_number || ''),
      phone: String(r.phone || ''),
      salary_type: String(r.salary_type || 'راتب شهري ثابت') as Teacher['salary_type'],
      base_salary: Number(r.base_salary || 0),
      session_rate: Number(r.session_rate || 0),
      specialization: String(r.specialization || ''),
      annual_leave_balance: Number(r.annual_leave_balance || 0),
      address: String(r.address || ''),
      subject_ids: ids,
      subject_names: ids
        .map((id) => subMap.get(id))
        .filter(Boolean)
        .join('، '),
    };
  });
}

export async function saveTeacher(
  input: Omit<Teacher, 'id' | 'code' | 'subject_names'> & {id?: number; code?: string}
): Promise<void> {
  const json = JSON.stringify(input.subject_ids ?? []);
  await withTransaction(async (db) => {
    if (input.id) {
      execute(
        db,
        `UPDATE teachers SET full_name = ?, national_id = ?, id_number = ?, phone = ?, salary_type = ?,
          base_salary = ?, session_rate = ?, specialization = ?, annual_leave_balance = ?, address = ?, subject_ids_json = ?
         WHERE id = ?`,
        [
          input.full_name.trim(),
          input.national_id.trim(),
          input.id_number.trim(),
          input.phone.trim(),
          input.salary_type,
          input.base_salary,
          input.session_rate,
          input.specialization.trim(),
          input.annual_leave_balance,
          input.address.trim(),
          json,
          input.id,
        ]
      );
      await logAudit('teacher', input.id, 'UPDATE', `تحديث بيانات المعلم: ${input.full_name}`);
    } else {
      const maxId =
        queryOne<{m: number}>(db, 'SELECT COALESCE(MAX(id), 0) AS m FROM teachers')?.m ?? 0;
      const seq = nextCounterValue(db, 'teacher_code', 100 + maxId + 1);
      const code = input.code?.trim() || `T-${seq}`;
      execute(
        db,
        `INSERT INTO teachers (code, full_name, national_id, id_number, phone, salary_type, base_salary, session_rate, specialization, annual_leave_balance, address, subject_ids_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          code,
          input.full_name.trim(),
          input.national_id.trim(),
          input.id_number.trim(),
          input.phone.trim(),
          input.salary_type,
          input.base_salary,
          input.session_rate,
          input.specialization.trim(),
          input.annual_leave_balance,
          input.address.trim(),
          json,
        ]
      );
      const createdId = queryOne<{id: number}>(db, 'SELECT last_insert_rowid() AS id')?.id ?? 0;
      await logAudit('teacher', createdId || code, 'CREATE', `إضافة معلم جديد: ${input.full_name}`);
    }
  });
}

export async function deleteTeacher(id: number): Promise<void> {
  const db = await getDB();
  const tc = queryOne<{full_name: string}>(db, 'SELECT full_name FROM teachers WHERE id = ?', [id]);
  if (!tc) return;

  const ttCount =
    queryOne<{c: number}>(db, 'SELECT COUNT(*) AS c FROM timetable_slots WHERE teacher_id = ?', [id])
      ?.c ?? 0;
  const sessCount =
    queryOne<{c: number}>(db, 'SELECT COUNT(*) AS c FROM teacher_sessions WHERE teacher_id = ?', [
      id,
    ])?.c ?? 0;
  const payCount =
    queryOne<{c: number}>(
      db,
      "SELECT COUNT(*) AS c FROM payroll_payments WHERE person_type = 'teacher' AND person_id = ?",
      [id]
    )?.c ?? 0;

  if (ttCount + sessCount + payCount > 0) {
    throw new Error(
      `لا يمكن حذف المعلم "${tc.full_name}" لوجود سجلات مرتبطة به (حصص، جدول دراسي أو رواتب).`
    );
  }
  execute(db, 'DELETE FROM teachers WHERE id = ?', [id]);
  await logAudit('teacher', id, 'DELETE', `حذف المعلم: ${tc.full_name}`);
}

export async function getStaff(): Promise<StaffMember[]> {
  const db = await getDB();
  return queryAll<StaffMember>(db, 'SELECT * FROM staff ORDER BY id ASC');
}

// ---------------------------------------------------------------------------
// Students (Unified balance calculation per academic year)
// ---------------------------------------------------------------------------

export async function getStudents(filters?: {
  search?: string;
  gradeId?: number;
  yearId?: number;
  includeArchived?: boolean;
  onlyArchived?: boolean;
}): Promise<Student[]> {
  const db = await getDB();
  const year = await getCurrentAcademicYear();
  const targetYearId = filters?.yearId ?? year?.id ?? 0;

  const clauses: string[] = [];
  const params: (number | string)[] = [];

  if (filters?.onlyArchived) {
    clauses.push('st.is_archived = 1');
  } else if (!filters?.includeArchived) {
    clauses.push('st.is_archived = 0');
  }
  if (filters?.gradeId) {
    clauses.push('st.grade_id = ?');
    params.push(filters.gradeId);
  }
  if (filters?.yearId) {
    clauses.push(
      '(st.academic_year_id = ? OR EXISTS (SELECT 1 FROM student_enrollments e WHERE e.student_id = st.id AND e.academic_year_id = ?))'
    );
    params.push(filters.yearId, filters.yearId);
  }
  if (filters?.search?.trim()) {
    const q = `%${filters.search.trim()}%`;
    clauses.push('(st.full_name LIKE ? OR st.national_id LIKE ? OR st.code LIKE ?)');
    params.push(q, q, q);
  }

  const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = queryAll<Student>(
    db,
    `SELECT st.*, g.name AS grade_name, sec.name AS section_name
     FROM students st
     JOIN grades g ON g.id = st.grade_id
     JOIN sections sec ON sec.id = st.section_id
     ${where}
     ORDER BY st.full_name ASC`,
    params
  );

  // Unified balance per academic year using single source of truth
  return rows.map((st) => {
    const balYear = filters?.yearId ? targetYearId : st.academic_year_id;
    const bal = computeStudentYearBalance(db, st.id, balYear);
    return {
      ...st,
      total_fees: bal.totalFees,
      paid_amount: bal.totalPaid,
      discount_amount: bal.totalDiscounts,
      remaining_amount: bal.remaining,
    };
  });
}

export async function saveStudent(
  input: Omit<
    Student,
    | 'id'
    | 'code'
    | 'grade_name'
    | 'section_name'
    | 'paid_amount'
    | 'discount_amount'
    | 'remaining_amount'
    | 'created_by'
    | 'created_at'
  > & {id?: number; code?: string}
): Promise<void> {
  await withTransaction(async (db) => {
    if (input.id) {
      execute(
        db,
        `UPDATE students SET
          full_name = ?, nationality = ?, national_id = ?, birth_date = ?,
          grade_id = ?, section_id = ?, academic_year_id = ?, total_fees = ?,
          guardian_name = ?, guardian_phone = ?, student_phone = ?, gender = ?,
          academic_level = ?, health_notes = ?, documents_notes = ?, documents_json = ?, address = ?,
          updated_at = datetime('now')
         WHERE id = ?`,
        [
          input.full_name.trim(),
          input.nationality,
          input.national_id.trim(),
          input.birth_date,
          input.grade_id,
          input.section_id,
          input.academic_year_id,
          input.total_fees,
          input.guardian_name.trim(),
          input.guardian_phone.trim(),
          input.student_phone.trim(),
          input.gender,
          input.academic_level.trim(),
          input.health_notes.trim(),
          input.documents_notes.trim(),
          input.documents_json ?? '[]',
          input.address.trim(),
          input.id,
        ]
      );
      execute(
        db,
        `INSERT INTO student_enrollments (student_id, academic_year_id, grade_id, section_id, total_fees, status)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(student_id, academic_year_id) DO UPDATE SET
           grade_id = excluded.grade_id,
           section_id = excluded.section_id,
           total_fees = excluded.total_fees,
           status = excluded.status`,
        [
          input.id,
          input.academic_year_id,
          input.grade_id,
          input.section_id,
          input.total_fees,
          input.status || 'منتظم',
        ]
      );
      await logAudit('student', input.id, 'UPDATE', `تحديث بيانات الطالب: ${input.full_name}`);
    } else {
      const maxId =
        queryOne<{m: number}>(db, 'SELECT COALESCE(MAX(id), 0) AS m FROM students')?.m ?? 0;
      const seq = nextCounterValue(db, 'student_code', maxId + 1);
      const code = input.code?.trim() || `STU-${String(seq).padStart(3, '0')}`;
      execute(
        db,
        `INSERT INTO students (
          code, full_name, nationality, national_id, birth_date,
          grade_id, section_id, academic_year_id, total_fees,
          guardian_name, guardian_phone, student_phone, gender,
          academic_level, health_notes, documents_notes, documents_json, address,
          is_archived, status, created_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'منتظم', 'admin')`,
        [
          code,
          input.full_name.trim(),
          input.nationality,
          input.national_id.trim(),
          input.birth_date,
          input.grade_id,
          input.section_id,
          input.academic_year_id,
          input.total_fees,
          input.guardian_name.trim(),
          input.guardian_phone.trim(),
          input.student_phone.trim(),
          input.gender,
          input.academic_level.trim(),
          input.health_notes.trim(),
          input.documents_notes.trim(),
          input.documents_json ?? '[]',
          input.address.trim(),
        ]
      );
      const createdId = queryOne<{id: number}>(db, 'SELECT last_insert_rowid() AS id')?.id ?? 0;
      if (createdId) {
        execute(
          db,
          `INSERT OR IGNORE INTO student_enrollments (student_id, academic_year_id, grade_id, section_id, total_fees, status)
           VALUES (?, ?, ?, ?, ?, 'منتظم')`,
          [createdId, input.academic_year_id, input.grade_id, input.section_id, input.total_fees]
        );
      }
      await logAudit('student', code, 'CREATE', `تسجيل طالب جديد: ${input.full_name}`);
    }
  });
}

export async function toggleStudentArchive(id: number, archive: boolean): Promise<void> {
  const db = await getDB();
  const st = queryOne<{full_name: string}>(db, 'SELECT full_name FROM students WHERE id = ?', [id]);
  execute(db, "UPDATE students SET is_archived = ?, updated_at = datetime('now') WHERE id = ?", [
    archive ? 1 : 0,
    id,
  ]);
  await logAudit(
    'student',
    id,
    archive ? 'ARCHIVE' : 'RESTORE',
    `${archive ? 'أرشفة' : 'استرجاع'} الطالب: ${st?.full_name || id}`
  );
}

export async function deleteStudent(id: number): Promise<void> {
  const db = await getDB();
  const st = queryOne<{full_name: string}>(db, 'SELECT full_name FROM students WHERE id = ?', [id]);
  if (!st) return;

  const payCount =
    queryOne<{c: number}>(
      db,
      'SELECT COUNT(*) AS c FROM installment_payments WHERE student_id = ?',
      [id]
    )?.c ?? 0;
  const instCount =
    queryOne<{c: number}>(db, 'SELECT COUNT(*) AS c FROM installments WHERE student_id = ?', [id])
      ?.c ?? 0;
  const discCount =
    queryOne<{c: number}>(db, 'SELECT COUNT(*) AS c FROM discounts WHERE student_id = ?', [id])
      ?.c ?? 0;
  const svcCount =
    queryOne<{c: number}>(
      db,
      'SELECT COUNT(*) AS c FROM service_subscriptions WHERE student_id = ?',
      [id]
    )?.c ?? 0;

  if (payCount + instCount + discCount + svcCount > 0) {
    throw new Error(
      `لا يمكن حذف الطالب "${st.full_name}" لوجود حركات مالية مرتبطة به (أقساط، دفعات، خصومات أو اشتراكات). يمكنك أرشفته بدلاً من الحذف للحفاظ على سلامة السجلات المالية.`
    );
  }

  execute(db, 'DELETE FROM students WHERE id = ?', [id]);
  await logAudit('student', id, 'DELETE', `حذف الطالب: ${st.full_name}`);
}

// ---------------------------------------------------------------------------
// Attendance
// ---------------------------------------------------------------------------

export async function getAttendance(filters: {
  gradeId?: number;
  fromDate?: string;
  toDate?: string;
  search?: string;
}): Promise<AttendanceRecord[]> {
  const db = await getDB();
  const clauses: string[] = [];
  const params: (number | string)[] = [];
  if (filters.gradeId) {
    clauses.push('a.grade_id = ?');
    params.push(filters.gradeId);
  }
  if (filters.fromDate) {
    clauses.push('a.date >= ?');
    params.push(filters.fromDate);
  }
  if (filters.toDate) {
    clauses.push('a.date <= ?');
    params.push(filters.toDate);
  }
  if (filters.search?.trim()) {
    clauses.push('st.full_name LIKE ?');
    params.push(`%${filters.search.trim()}%`);
  }
  const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  return queryAll<AttendanceRecord>(
    db,
    `SELECT a.*, st.full_name AS student_name, g.name AS grade_name, sec.name AS section_name
     FROM attendance a
     JOIN students st ON st.id = a.student_id
     JOIN grades g ON g.id = a.grade_id
     JOIN sections sec ON sec.id = st.section_id
     ${where}
     ORDER BY a.date DESC, st.full_name ASC`,
    params
  );
}

export async function saveBulkAttendance(
  gradeId: number,
  date: string,
  records: Array<{student_id: number; status: AttendanceRecord['status']; notes?: string}>
): Promise<void> {
  await withTransaction(async (db) => {
    for (const r of records) {
      execute(
        db,
        `INSERT INTO attendance (student_id, grade_id, date, status, notes, created_by)
         VALUES (?, ?, ?, ?, ?, 'admin')
         ON CONFLICT(student_id, date) DO UPDATE SET status = excluded.status, notes = excluded.notes`,
        [r.student_id, gradeId, date, r.status, r.notes ?? '']
      );
    }
    await logAudit('attendance', `${gradeId}-${date}`, 'SAVE', `حفظ حضور ${records.length} طالب ليوم ${date}`);
  });
}

export async function deleteAttendance(id: number): Promise<void> {
  const db = await getDB();
  execute(db, 'DELETE FROM attendance WHERE id = ?', [id]);
  await logAudit('attendance', id, 'DELETE', `حذف سجل حضور رقم ${id}`);
}

// ---------------------------------------------------------------------------
// Exams & Grades
// ---------------------------------------------------------------------------

export async function getExams(): Promise<Exam[]> {
  const db = await getDB();
  return queryAll<Exam>(
    db,
    `SELECT e.*, y.name AS academic_year_name
     FROM exams e
     JOIN academic_years y ON y.id = e.academic_year_id
     ORDER BY e.id ASC`
  );
}

export async function saveExam(input: Omit<Exam, 'id' | 'academic_year_name'> & {id?: number}): Promise<void> {
  const db = await getDB();
  if (input.id) {
    execute(
      db,
      'UPDATE exams SET name = ?, term = ?, weight_label = ?, weight_percent = ?, academic_year_id = ? WHERE id = ?',
      [input.name.trim(), input.term, input.weight_label, input.weight_percent, input.academic_year_id, input.id]
    );
    await logAudit('exam', input.id, 'UPDATE', `تحديث الاختبار: ${input.name}`);
  } else {
    execute(
      db,
      'INSERT INTO exams (name, term, weight_label, weight_percent, academic_year_id) VALUES (?, ?, ?, ?, ?)',
      [input.name.trim(), input.term, input.weight_label, input.weight_percent, input.academic_year_id]
    );
    const id = queryOne<{id: number}>(db, 'SELECT last_insert_rowid() AS id')?.id ?? 0;
    await logAudit('exam', id, 'CREATE', `إضافة اختبار جديد: ${input.name}`);
  }
}

export async function deleteExam(id: number): Promise<void> {
  const db = await getDB();
  const gradeCnt =
    queryOne<{c: number}>(db, 'SELECT COUNT(*) AS c FROM grades_entries WHERE exam_id = ?', [id])?.c ?? 0;
  if (gradeCnt > 0) {
    throw new Error('لا يمكن حذف هذا الاختبار لوجود درجات مرصودة مرتبطة به.');
  }
  execute(db, 'DELETE FROM exams WHERE id = ?', [id]);
  await logAudit('exam', id, 'DELETE', `حذف الاختبار رقم ${id}`);
}

export async function getGradeEntries(filters?: {
  studentId?: number;
  subjectId?: number;
  examId?: number;
  yearId?: number;
}): Promise<GradeEntry[]> {
  const db = await getDB();
  const clauses: string[] = [];
  const params: (number | string)[] = [];
  if (filters?.studentId) {
    clauses.push('ge.student_id = ?');
    params.push(filters.studentId);
  }
  if (filters?.subjectId) {
    clauses.push('ge.subject_id = ?');
    params.push(filters.subjectId);
  }
  if (filters?.examId) {
    clauses.push('ge.exam_id = ?');
    params.push(filters.examId);
  }
  if (filters?.yearId) {
    clauses.push('ge.academic_year_id = ?');
    params.push(filters.yearId);
  }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  return queryAll<GradeEntry>(
    db,
    `SELECT ge.*, st.full_name AS student_name, sub.name AS subject_name, ex.name AS exam_name
     FROM grades_entries ge
     JOIN students st ON st.id = ge.student_id
     JOIN subjects sub ON sub.id = ge.subject_id
     JOIN exams ex ON ex.id = ge.exam_id
     ${where}
     ORDER BY ge.updated_at DESC, st.full_name ASC`,
    params
  );
}

export async function saveBulkGrades(
  subjectId: number,
  examId: number,
  yearId: number,
  scores: Array<{student_id: number; score: number | null}>
): Promise<number> {
  const validScores = scores.filter(
    (s): s is {student_id: number; score: number} =>
      s.score !== null && Number.isFinite(s.score)
  );
  if (validScores.length === 0) return 0;

  await withTransaction(async (db) => {
    for (const s of validScores) {
      const clamped = Math.max(0, Math.min(100, Number(s.score)));
      execute(
        db,
        `INSERT INTO grades_entries (student_id, subject_id, exam_id, score, academic_year_id, created_by, updated_at)
         VALUES (?, ?, ?, ?, ?, 'admin', datetime('now'))
         ON CONFLICT(student_id, subject_id, exam_id) DO UPDATE SET score = excluded.score, updated_at = datetime('now')`,
        [s.student_id, subjectId, examId, clamped, yearId]
      );
    }
    await logAudit(
      'grade_entry',
      `${subjectId}-${examId}`,
      'SAVE',
      `رصد ${validScores.length} درجة للاختبار رقم ${examId}`
    );
  });
  return validScores.length;
}

export async function deleteGradeEntry(id: number): Promise<void> {
  const db = await getDB();
  execute(db, 'DELETE FROM grades_entries WHERE id = ?', [id]);
  await logAudit('grade_entry', id, 'DELETE', `حذف درجة رقم ${id}`);
}

// ---------------------------------------------------------------------------
// Promotion (Weighted average per academic year, enrollment history, strict guards)
// ---------------------------------------------------------------------------

export async function getStudentWeightedAverageForYear(
  studentId: number,
  academicYearId: number
): Promise<{average: number; entriesCount: number}> {
  const db = await getDB();
  const rows = queryAll<{score: number; weight_percent: number}>(
    db,
    `SELECT ge.score, COALESCE(ex.weight_percent, 0) AS weight_percent
     FROM grades_entries ge
     JOIN exams ex ON ex.id = ge.exam_id
     WHERE ge.student_id = ? AND ge.academic_year_id = ?`,
    [studentId, academicYearId]
  );
  if (rows.length === 0) return {average: 0, entriesCount: 0};

  const totalWeight = rows.reduce((sum, r) => sum + (Number(r.weight_percent) > 0 ? Number(r.weight_percent) : 0), 0);
  if (totalWeight > 0) {
    const weightedSum = rows.reduce(
      (sum, r) => sum + Number(r.score) * (Number(r.weight_percent) > 0 ? Number(r.weight_percent) : 0),
      0
    );
    return {average: Number((weightedSum / totalWeight).toFixed(1)), entriesCount: rows.length};
  }
  const simpleSum = rows.reduce((sum, r) => sum + Number(r.score), 0);
  return {average: Number((simpleSum / rows.length).toFixed(1)), entriesCount: rows.length};
}

export async function executePromotions(
  targetGradeId: number,
  targetYearId: number,
  decisions: Array<{student_id: number; decision: 'نقل' | 'إعادة' | 'تخرج'}>
): Promise<{promoted: number; retained: number; graduated: number}> {
  if (decisions.length === 0) {
    throw new Error('لم يتم اختيار أي طلاب لتنفيذ النقل.');
  }

  return withTransaction(async (db) => {
    const needsPromote = decisions.some((d) => d.decision === 'نقل');
    const targetSection = queryOne<{id: number; name: string}>(
      db,
      'SELECT id, name FROM sections WHERE grade_id = ? ORDER BY name ASC LIMIT 1',
      [targetGradeId]
    );
    if (needsPromote && !targetSection) {
      throw new Error(
        'لا توجد شعبة مسجلة في الصف المستهدف! يرجى إضافة شعبة واحدة على الأقل في صفحة "الصفوف والشعب" قبل تنفيذ النقل.'
      );
    }

    const targetFee = queryOne<{amount: number}>(
      db,
      'SELECT amount FROM fees WHERE grade_id = ? AND academic_year_id = ? LIMIT 1',
      [targetGradeId, targetYearId]
    )?.amount;

    let promoted = 0;
    let retained = 0;
    let graduated = 0;

    for (const d of decisions) {
      const st = queryOne<Student>(db, 'SELECT * FROM students WHERE id = ?', [d.student_id]);
      if (!st) continue;

      // Always preserve student's current year enrollment history before changing year/grade
      execute(
        db,
        `INSERT INTO student_enrollments (student_id, academic_year_id, grade_id, section_id, total_fees, status)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(student_id, academic_year_id) DO NOTHING`,
        [st.id, st.academic_year_id, st.grade_id, st.section_id, st.total_fees, st.status]
      );

      if (d.decision === 'نقل' && targetSection) {
        const nextFee = targetFee !== undefined ? Number(targetFee) : Number(st.total_fees);
        execute(
          db,
          `UPDATE students SET grade_id = ?, section_id = ?, academic_year_id = ?, status = 'منتظم',
            total_fees = ?, updated_at = datetime('now')
           WHERE id = ?`,
          [targetGradeId, targetSection.id, targetYearId, nextFee, d.student_id]
        );
        execute(
          db,
          `INSERT INTO student_enrollments (student_id, academic_year_id, grade_id, section_id, total_fees, status)
           VALUES (?, ?, ?, ?, ?, 'منتظم')
           ON CONFLICT(student_id, academic_year_id) DO UPDATE SET
             grade_id = excluded.grade_id,
             section_id = excluded.section_id,
             total_fees = excluded.total_fees,
             status = 'منتظم'`,
          [d.student_id, targetYearId, targetGradeId, targetSection.id, nextFee]
        );
        promoted++;
      } else if (d.decision === 'إعادة') {
        const repeatFee = queryOne<{amount: number}>(
          db,
          'SELECT amount FROM fees WHERE grade_id = ? AND academic_year_id = ? LIMIT 1',
          [st.grade_id, targetYearId]
        )?.amount;
        const nextFee = repeatFee !== undefined ? Number(repeatFee) : Number(st.total_fees);
        execute(
          db,
          `UPDATE students SET academic_year_id = ?, status = 'معيد', total_fees = ?, updated_at = datetime('now') WHERE id = ?`,
          [targetYearId, nextFee, d.student_id]
        );
        execute(
          db,
          `INSERT INTO student_enrollments (student_id, academic_year_id, grade_id, section_id, total_fees, status)
           VALUES (?, ?, ?, ?, ?, 'معيد')
           ON CONFLICT(student_id, academic_year_id) DO UPDATE SET
             grade_id = excluded.grade_id,
             section_id = excluded.section_id,
             total_fees = excluded.total_fees,
             status = 'معيد'`,
          [d.student_id, targetYearId, st.grade_id, st.section_id, nextFee]
        );
        retained++;
      } else if (d.decision === 'تخرج') {
        execute(
          db,
          `UPDATE students SET status = 'متخرج', is_archived = 1, updated_at = datetime('now') WHERE id = ?`,
          [d.student_id]
        );
        execute(
          db,
          `UPDATE student_enrollments SET status = 'متخرج' WHERE student_id = ? AND academic_year_id = ?`,
          [d.student_id, st.academic_year_id]
        );
        graduated++;
      }
    }

    await logAudit(
      'promotion',
      targetYearId,
      'EXECUTE',
      `تنفيذ قرارات نقل: ${promoted} نقل، ${retained} إعادة، ${graduated} تخرج`
    );
    return {promoted, retained, graduated};
  });
}

// ---------------------------------------------------------------------------
// Timetable (ALL 7 periods, teacher conflict detection across sections, no blind fallback)
// ---------------------------------------------------------------------------

export async function getPeriodTimings(): Promise<PeriodTiming[]> {
  const db = await getDB();
  return queryAll<PeriodTiming>(db, 'SELECT * FROM period_timings ORDER BY period_no ASC');
}

export async function savePeriodTimings(timings: PeriodTiming[]): Promise<void> {
  await withTransaction(async (db) => {
    for (const t of timings) {
      execute(
        db,
        `INSERT INTO period_timings (period_no, label, start_time, end_time)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(period_no) DO UPDATE SET label = excluded.label, start_time = excluded.start_time, end_time = excluded.end_time`,
        [t.period_no, t.label, t.start_time, t.end_time]
      );
    }
    await logAudit('timetable', 'timings', 'UPDATE', 'تحديث توقيت الحصص الدراسية');
  });
}

export async function getTimetableSlots(sectionId: number): Promise<TimetableSlot[]> {
  const db = await getDB();
  return queryAll<TimetableSlot>(
    db,
    `SELECT ts.*, sub.name AS subject_name, tc.full_name AS teacher_name
     FROM timetable_slots ts
     LEFT JOIN subjects sub ON sub.id = ts.subject_id
     LEFT JOIN teachers tc ON tc.id = ts.teacher_id
     WHERE ts.section_id = ?
     ORDER BY ts.day_of_week ASC, ts.period_no ASC`,
    [sectionId]
  );
}

export async function saveTimetableSlot(
  sectionId: number,
  dayOfWeek: number,
  periodNo: number,
  subjectId: number | null,
  teacherId: number | null
): Promise<void> {
  const db = await getDB();
  if (!subjectId && !teacherId) {
    execute(
      db,
      'DELETE FROM timetable_slots WHERE section_id = ? AND day_of_week = ? AND period_no = ?',
      [sectionId, dayOfWeek, periodNo]
    );
    return;
  }
  if (teacherId) {
    const conflict = queryOne<{section_id: number; sec_name: string; grade_name: string}>(
      db,
      `SELECT ts.section_id, sec.name AS sec_name, g.name AS grade_name
       FROM timetable_slots ts
       JOIN sections sec ON sec.id = ts.section_id
       JOIN grades g ON g.id = sec.grade_id
       WHERE ts.teacher_id = ? AND ts.day_of_week = ? AND ts.period_no = ? AND ts.section_id != ?`,
      [teacherId, dayOfWeek, periodNo, sectionId]
    );
    if (conflict) {
      throw new Error(
        `المعلم لديه حصة متعارضة في نفس التوقيت بشعبة "${conflict.grade_name} / ${conflict.sec_name}".`
      );
    }
  }
  execute(
    db,
    `INSERT INTO timetable_slots (section_id, day_of_week, period_no, subject_id, teacher_id)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(section_id, day_of_week, period_no) DO UPDATE SET
       subject_id = excluded.subject_id,
       teacher_id = excluded.teacher_id`,
    [sectionId, dayOfWeek, periodNo, subjectId, teacherId]
  );
}

export async function autoGenerateTimetable(
  sectionId: number
): Promise<{assigned: number; unassignedTeacherSlots: number; conflictsAvoided: number}> {
  const subjects = await getSubjects();
  const teachers = await getTeachers();
  if (subjects.length === 0) {
    throw new Error('يرجى إضافة المواد الدراسية أولاً قبل التوليد التلقائي.');
  }

  return withTransaction(async (db) => {
    const pool: Array<{subject_id: number; teacher_id: number | null}> = [];
    for (const sub of subjects) {
      // ONLY assign a teacher who actually teaches this subject — never force teachers[0]!
      const matchingTeachers = teachers.filter((t) => t.subject_ids.includes(sub.id));
      const hours = Math.max(1, Number(sub.hours_per_week || 1));
      for (let i = 0; i < hours; i++) {
        const picked = matchingTeachers.length > 0 ? matchingTeachers[i % matchingTeachers.length] : null;
        pool.push({subject_id: sub.id, teacher_id: picked?.id ?? null});
      }
    }

    // Load occupied teachers from OTHER sections to avoid cross-section conflicts
    const otherSlots = queryAll<{day_of_week: number; period_no: number; teacher_id: number}>(
      db,
      'SELECT day_of_week, period_no, teacher_id FROM timetable_slots WHERE section_id != ? AND teacher_id IS NOT NULL',
      [sectionId]
    );
    const busySet = new Set(
      otherSlots.map((s) => `${s.day_of_week}-${s.period_no}-${s.teacher_id}`)
    );

    // Clear existing slots for this section inside the atomic transaction
    execute(db, 'DELETE FROM timetable_slots WHERE section_id = ?', [sectionId]);

    const periodsCount = 7;
    let idx = 0;
    let assigned = 0;
    let unassignedTeacherSlots = 0;
    let conflictsAvoided = 0;

    for (let day = 0; day < 5; day++) {
      for (let period = 1; period <= periodsCount; period++) {
        let chosen = pool[idx % pool.length];
        let teacherToUse: number | null = chosen.teacher_id;

        if (teacherToUse && busySet.has(`${day}-${period}-${teacherToUse}`)) {
          // Try to find another candidate in pool whose teacher is free at (day, period)
          let found = false;
          for (let offset = 1; offset < pool.length; offset++) {
            const alt = pool[(idx + offset) % pool.length];
            if (!alt.teacher_id || !busySet.has(`${day}-${period}-${alt.teacher_id}`)) {
              chosen = alt;
              teacherToUse = alt.teacher_id;
              conflictsAvoided++;
              found = true;
              break;
            }
          }
          if (!found) {
            teacherToUse = null;
            conflictsAvoided++;
          }
        }

        if (!teacherToUse) unassignedTeacherSlots++;

        execute(
          db,
          `INSERT INTO timetable_slots (section_id, day_of_week, period_no, subject_id, teacher_id)
           VALUES (?, ?, ?, ?, ?)`,
          [sectionId, day, period, chosen.subject_id, teacherToUse]
        );
        assigned++;
        idx++;
      }
    }

    await logAudit(
      'timetable',
      sectionId,
      'AUTO_GENERATE',
      `توليد جدول الشعبة تلقائياً (${assigned} حصة من 35، بدون معلم: ${unassignedTeacherSlots}، تعارضات تم تجنبها: ${conflictsAvoided})`
    );
    return {assigned, unassignedTeacherSlots, conflictsAvoided};
  });
}

// ---------------------------------------------------------------------------
// Fees & Propagation to unpaid students
// ---------------------------------------------------------------------------

export async function getFees(filters?: {gradeId?: number; yearId?: number}): Promise<Fee[]> {
  const db = await getDB();
  const clauses: string[] = [];
  const params: (number | string)[] = [];
  if (filters?.gradeId) {
    clauses.push('f.grade_id = ?');
    params.push(filters.gradeId);
  }
  if (filters?.yearId) {
    clauses.push('f.academic_year_id = ?');
    params.push(filters.yearId);
  }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  return queryAll<Fee>(
    db,
    `SELECT f.*, g.name AS grade_name, y.name AS academic_year_name
     FROM fees f
     JOIN grades g ON g.id = f.grade_id
     JOIN academic_years y ON y.id = f.academic_year_id
     ${where}
     ORDER BY y.id DESC, g.sort_order ASC`,
    params
  );
}

export async function countUnpaidStudentsForGradeYear(
  gradeId: number,
  yearId: number
): Promise<number> {
  const db = await getDB();
  const row = queryOne<{c: number}>(
    db,
    `SELECT COUNT(*) AS c FROM students st
     WHERE st.grade_id = ? AND st.academic_year_id = ? AND st.is_archived = 0
       AND COALESCE((
         SELECT SUM(p.amount) FROM installment_payments p
         JOIN installments i ON i.id = p.installment_id
         WHERE p.student_id = st.id AND i.academic_year_id = ?
       ), 0) <= 0.01`,
    [gradeId, yearId, yearId]
  );
  return row?.c ?? 0;
}

export async function saveFee(
  input: Omit<Fee, 'id' | 'grade_name' | 'academic_year_name'> & {id?: number}
): Promise<{feeId: number; unpaidStudentsCount: number}> {
  const amount = Number(input.amount);
  if (!Number.isFinite(amount) || amount < 0) {
    throw new Error('قيمة الرسم يجب أن تكون رقماً صحيحاً غير سالب.');
  }
  return withTransaction(async (db) => {
    let feeId = input.id ?? 0;
    if (input.id) {
      execute(
        db,
        'UPDATE fees SET grade_id = ?, academic_year_id = ?, amount = ?, fee_type = ? WHERE id = ?',
        [
          input.grade_id,
          input.academic_year_id,
          amount,
          input.fee_type.trim() || 'رسوم دراسية',
          input.id,
        ]
      );
      await logAudit('fee', input.id, 'UPDATE', `تعديل رسوم الصف بقيمة ${amount} د.ل`);
    } else {
      execute(
        db,
        `INSERT INTO fees (grade_id, academic_year_id, amount, fee_type)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(grade_id, academic_year_id, fee_type) DO UPDATE SET amount = excluded.amount`,
        [input.grade_id, input.academic_year_id, amount, input.fee_type.trim() || 'رسوم دراسية']
      );
      feeId = queryOne<{id: number}>(db, 'SELECT last_insert_rowid() AS id')?.id ?? 0;
      await logAudit('fee', feeId, 'CREATE', `حفظ رسوم صف بقيمة ${amount} د.ل`);
    }
    const unpaidStudentsCount = await countUnpaidStudentsForGradeYear(
      input.grade_id,
      input.academic_year_id
    );
    return {feeId, unpaidStudentsCount};
  });
}

export async function applyFeeToUnpaidStudents(
  gradeId: number,
  yearId: number,
  newAmount: number
): Promise<number> {
  return withTransaction(async (db) => {
    const unpaid = queryAll<{id: number}>(
      db,
      `SELECT st.id FROM students st
       WHERE st.grade_id = ? AND st.academic_year_id = ? AND st.is_archived = 0
         AND COALESCE((
           SELECT SUM(p.amount) FROM installment_payments p
           JOIN installments i ON i.id = p.installment_id
           WHERE p.student_id = st.id AND i.academic_year_id = ?
         ), 0) <= 0.01`,
      [gradeId, yearId, yearId]
    );
    for (const st of unpaid) {
      execute(
        db,
        "UPDATE students SET total_fees = ?, updated_at = datetime('now') WHERE id = ?",
        [newAmount, st.id]
      );
      execute(
        db,
        `UPDATE student_enrollments SET total_fees = ? WHERE student_id = ? AND academic_year_id = ?`,
        [newAmount, st.id, yearId]
      );
    }
    await logAudit(
      'fee',
      `${gradeId}-${yearId}`,
      'APPLY_UNPAID',
      `تطبيق رسم ${newAmount} د.ل على ${unpaid.length} طالب غير دافع`
    );
    return unpaid.length;
  });
}

export async function deleteFee(id: number): Promise<void> {
  const db = await getDB();
  const fee = queryOne<Fee>(db, 'SELECT * FROM fees WHERE id = ?', [id]);
  if (!fee) return;
  execute(db, 'DELETE FROM fees WHERE id = ?', [id]);
  await logAudit('fee', id, 'DELETE', `حذف رسم الصف (${fee.amount} د.ل)`);
}

export async function copyFeesToYear(
  fromYearId: number,
  toYearId: number,
  increasePercent: number
): Promise<number> {
  const sourceFees = await getFees({yearId: fromYearId});
  return withTransaction(async (db) => {
    let copied = 0;
    for (const f of sourceFees) {
      const existing = queryOne<{id: number}>(
        db,
        'SELECT id FROM fees WHERE grade_id = ? AND academic_year_id = ? AND fee_type = ?',
        [f.grade_id, toYearId, f.fee_type]
      );
      if (existing) continue;
      const newAmt = Math.round(f.amount * (1 + increasePercent / 100));
      execute(
        db,
        'INSERT INTO fees (grade_id, academic_year_id, amount, fee_type) VALUES (?, ?, ?, ?)',
        [f.grade_id, toYearId, newAmt, f.fee_type]
      );
      copied++;
    }
    await logAudit('fee', toYearId, 'COPY', `نسخ ${copied} رسوم من السنة ${fromYearId} إلى ${toYearId}`);
    return copied;
  });
}

// ---------------------------------------------------------------------------
// Installments (STRICT IDEMPOTENCY + discounts subtracted + scoped to year)
// ---------------------------------------------------------------------------

export async function getInstallments(filters?: {
  gradeId?: number;
  status?: string;
  yearId?: number;
}): Promise<Installment[]> {
  const db = await getDB();
  const yearId = filters?.yearId ?? (await getCurrentAcademicYear())?.id ?? 0;
  const today = getTodayISO();
  const clauses: string[] = ['i.academic_year_id = ?'];
  const params: (number | string)[] = [yearId];
  if (filters?.gradeId) {
    clauses.push('st.grade_id = ?');
    params.push(filters.gradeId);
  }
  const rows = queryAll<Record<string, unknown>>(
    db,
    `SELECT i.*, st.full_name AS student_name, st.grade_id, g.name AS grade_name
     FROM installments i
     JOIN students st ON st.id = i.student_id
     JOIN grades g ON g.id = st.grade_id
     WHERE ${clauses.join(' AND ')}
     ORDER BY st.full_name ASC, i.installment_no ASC`,
    params
  );

  const mapped: Installment[] = rows.map((r) => {
    const amount = Number(r.amount);
    const paid = Number(r.paid_amount);
    const remaining = Math.max(0, Number((amount - paid).toFixed(2)));
    const dueDate = String(r.due_date);
    let status: Installment['status'] = 'قادم';
    if (remaining <= 0.01) status = 'مدفوع';
    else if (paid > 0.01) status = 'جزئي';
    else if (dueDate < today) status = 'متأخر';
    return {
      id: Number(r.id),
      student_id: Number(r.student_id),
      student_name: String(r.student_name),
      grade_id: Number(r.grade_id),
      grade_name: String(r.grade_name),
      academic_year_id: Number(r.academic_year_id),
      installment_no: Number(r.installment_no),
      label: String(r.label),
      amount,
      paid_amount: paid,
      remaining_amount: remaining,
      due_date: dueDate,
      status,
    };
  });

  if (filters?.status && filters.status !== 'all') {
    return mapped.filter((m) => m.status === filters.status);
  }
  return mapped;
}

export async function generateInstallmentsIdempotent(params: {
  yearId: number;
  gradeId?: number;
  count: number;
  firstDueDate: string;
  intervalMonths: number;
}): Promise<{createdCount: number; skippedStudents: number}> {
  if (!params.yearId) throw new Error('الرجاء اختيار سنة دراسية.');
  if (params.count < 1 || params.count > 12) throw new Error('عدد الأقساط يجب أن يكون بين 1 و 12.');

  return withTransaction(async (db) => {
    // Strictly scope to students enrolled in THAT academic year
    const clauses: string[] = [
      'st.is_archived = 0',
      '(st.academic_year_id = ? OR EXISTS (SELECT 1 FROM student_enrollments e WHERE e.student_id = st.id AND e.academic_year_id = ?))',
    ];
    const sqlParams: (number | string)[] = [params.yearId, params.yearId];
    if (params.gradeId) {
      clauses.push('st.grade_id = ?');
      sqlParams.push(params.gradeId);
    }

    const students = queryAll<{id: number; total_fees: number}>(
      db,
      `SELECT st.id, st.total_fees FROM students st WHERE ${clauses.join(' AND ')}`,
      sqlParams
    );

    let createdCount = 0;
    let skippedStudents = 0;

    for (const st of students) {
      const existingCount =
        queryOne<{c: number}>(
          db,
          'SELECT COUNT(*) AS c FROM installments WHERE student_id = ? AND academic_year_id = ?',
          [st.id, params.yearId]
        )?.c ?? 0;

      if (existingCount > 0) {
        skippedStudents++;
        continue;
      }

      const discRow = queryOne<{total: number}>(
        db,
        'SELECT COALESCE(SUM(amount), 0) AS total FROM discounts WHERE student_id = ? AND academic_year_id = ?',
        [st.id, params.yearId]
      );
      const enrollRow = queryOne<{total_fees: number}>(
        db,
        'SELECT total_fees FROM student_enrollments WHERE student_id = ? AND academic_year_id = ?',
        [st.id, params.yearId]
      );
      const baseFee = enrollRow ? Number(enrollRow.total_fees) : Number(st.total_fees || 0);
      const netTotal = Math.max(0, Number((baseFee - Number(discRow?.total ?? 0)).toFixed(2)));
      if (netTotal <= 0) {
        skippedStudents++;
        continue;
      }

      const perInstallment = Math.round((netTotal / params.count) * 100) / 100;
      for (let no = 1; no <= params.count; no++) {
        const amount =
          no === params.count
            ? Number((netTotal - perInstallment * (params.count - 1)).toFixed(2))
            : perInstallment;
        const dueDate = addMonthsISO(params.firstDueDate, (no - 1) * params.intervalMonths);
        execute(
          db,
          `INSERT OR IGNORE INTO installments (student_id, academic_year_id, installment_no, label, amount, paid_amount, due_date, created_by)
           VALUES (?, ?, ?, ?, ?, 0, ?, 'admin')`,
          [st.id, params.yearId, no, getInstallmentLabel(no), amount, dueDate]
        );
        createdCount++;
      }
    }

    await logAudit(
      'installments',
      params.yearId,
      'GENERATE',
      `توليد ${createdCount} قسط للسنة ${params.yearId} بعد طرح الخصومات (تخطي ${skippedStudents} طالب)`
    );
    return {createdCount, skippedStudents};
  });
}

/** Unified payment path: delegates straight to recordStudentPayment so every payment gets a permanent receipt_no */
export async function recordInstallmentPayment(input: {
  installment_id: number;
  amount: number;
  method: InstallmentPayment['method'];
  paid_at: string;
  notes: string;
}): Promise<string> {
  const db = await getDB();
  const inst = queryOne<{id: number; student_id: number}>(
    db,
    'SELECT id, student_id FROM installments WHERE id = ?',
    [input.installment_id]
  );
  if (!inst) throw new Error('القسط غير موجود.');
  return recordStudentPayment({
    student_id: inst.student_id,
    installment_id: inst.id,
    amount: input.amount,
    method: input.method,
    paid_at: input.paid_at,
    notes: input.notes,
  });
}

// ---------------------------------------------------------------------------
// Expenses (with payment_method + audit logging)
// ---------------------------------------------------------------------------

export async function getExpenses(category?: string): Promise<Expense[]> {
  const db = await getDB();
  const rows =
    category && category !== 'all'
      ? queryAll<Expense>(
          db,
          'SELECT * FROM expenses WHERE category = ? ORDER BY expense_date DESC, id DESC',
          [category]
        )
      : queryAll<Expense>(db, 'SELECT * FROM expenses ORDER BY expense_date DESC, id DESC');
  return rows.map((r) => ({...r, payment_method: (r.payment_method || 'نقدي') as PaymentMethodType}));
}

export async function saveExpense(
  input: Omit<Expense, 'id' | 'created_by' | 'approved_by'> & {id?: number}
): Promise<void> {
  await assertDateNotLocked(input.expense_date);
  const amount = Number(input.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error('مبلغ المصروف يجب أن يكون أكبر من صفر.');
  }
  const method = input.payment_method || 'نقدي';
  await withTransaction(async (db) => {
    if (input.id) {
      const old = queryOne<Expense>(db, 'SELECT * FROM expenses WHERE id = ?', [input.id]);
      if (old) await assertDateNotLocked(old.expense_date);
      execute(
        db,
        'UPDATE expenses SET category = ?, amount = ?, payment_method = ?, expense_date = ?, description = ?, notes = ? WHERE id = ?',
        [
          input.category,
          amount,
          method,
          input.expense_date,
          input.description.trim(),
          input.notes.trim(),
          input.id,
        ]
      );
      await logAudit('expense', input.id, 'UPDATE', `تعديل مصروف (${input.category}) إلى ${amount} د.ل (${method})`);
    } else {
      execute(
        db,
        `INSERT INTO expenses (category, amount, payment_method, expense_date, description, notes, created_by)
         VALUES (?, ?, ?, ?, ?, ?, 'admin')`,
        [input.category, amount, method, input.expense_date, input.description.trim(), input.notes.trim()]
      );
      const id = queryOne<{id: number}>(db, 'SELECT last_insert_rowid() AS id')?.id ?? 0;
      await logAudit('expense', id, 'CREATE', `تسجيل مصروف (${input.category}) بقيمة ${amount} د.ل (${method})`);
    }
  });
}

export async function deleteExpense(id: number): Promise<void> {
  const db = await getDB();
  const old = queryOne<Expense>(db, 'SELECT * FROM expenses WHERE id = ?', [id]);
  if (!old) return;
  await assertDateNotLocked(old.expense_date);
  execute(db, 'DELETE FROM expenses WHERE id = ?', [id]);
  await logAudit('expense', id, 'DELETE', `حذف مصروف (${old.category}) بقيمة ${old.amount} د.ل`);
}

// ---------------------------------------------------------------------------
// Teacher Sessions (with period lock + transaction + audit)
// ---------------------------------------------------------------------------

export async function getTeacherSessionsForDate(date: string): Promise<TeacherSession[]> {
  const db = await getDB();
  const teachers = await getTeachers();
  const existing = queryAll<TeacherSession>(
    db,
    'SELECT * FROM teacher_sessions WHERE session_date = ?',
    [date]
  );
  const byTeacher = new Map(existing.map((r) => [r.teacher_id, r]));

  return teachers.map((tc) => {
    const rec = byTeacher.get(tc.id);
    if (rec) {
      return {...rec, teacher_name: tc.full_name, session_rate: tc.session_rate};
    }
    const d = new Date(`${date}T12:00:00`);
    const dayOfWeek = d.getDay();
    const scheduled =
      queryOne<{c: number}>(
        db,
        'SELECT COUNT(*) AS c FROM timetable_slots WHERE teacher_id = ? AND day_of_week = ?',
        [tc.id, dayOfWeek]
      )?.c ?? 0;
    return {
      id: 0,
      teacher_id: tc.id,
      teacher_name: tc.full_name,
      session_rate: tc.session_rate,
      session_date: date,
      scheduled_count: scheduled,
      actual_count: scheduled,
      reason: '',
      status: 'محفوظ',
      notes: '',
    };
  });
}

export async function saveTeacherSessionsForDate(
  date: string,
  entries: Array<{
    teacher_id: number;
    scheduled_count: number;
    actual_count: number;
    reason: string;
    notes: string;
  }>
): Promise<void> {
  await assertDateNotLocked(date);
  await withTransaction(async (db) => {
    for (const e of entries) {
      execute(
        db,
        `INSERT INTO teacher_sessions (teacher_id, session_date, scheduled_count, actual_count, reason, status, notes, created_by)
         VALUES (?, ?, ?, ?, ?, 'محفوظ', ?, 'admin')
         ON CONFLICT(teacher_id, session_date) DO UPDATE SET
           scheduled_count = excluded.scheduled_count,
           actual_count = excluded.actual_count,
           reason = excluded.reason,
           status = 'محفوظ',
           notes = excluded.notes`,
        [
          e.teacher_id,
          date,
          Math.max(0, Number(e.scheduled_count || 0)),
          Math.max(0, Number(e.actual_count || 0)),
          e.reason,
          e.notes ?? '',
        ]
      );
    }
    await logAudit('teacher_sessions', date, 'SAVE', `حفظ حصص المعلمين ليوم ${date} (${entries.length} معلم)`);
  });
}

export async function getTeacherSessionsMonthlySummary(
  month: string
): Promise<TeacherSessionMonthlySummary[]> {
  const db = await getDB();
  const teachers = await getTeachers();
  const rows = queryAll<{
    teacher_id: number;
    days_logged: number;
    total_sessions: number;
    reasons: string;
  }>(
    db,
    `SELECT teacher_id,
      COUNT(*) AS days_logged,
      COALESCE(SUM(actual_count), 0) AS total_sessions,
      GROUP_CONCAT(DISTINCT NULLIF(reason, '')) AS reasons
     FROM teacher_sessions
     WHERE substr(session_date, 1, 7) = ?
     GROUP BY teacher_id`,
    [month]
  );
  const byTeacher = new Map(rows.map((r) => [r.teacher_id, r]));
  return teachers.map((tc) => {
    const agg = byTeacher.get(tc.id);
    const totalSessions = Number(agg?.total_sessions ?? 0);
    return {
      teacher_id: tc.id,
      teacher_name: tc.full_name,
      days_logged: Number(agg?.days_logged ?? 0),
      total_sessions: totalSessions,
      session_rate: tc.session_rate,
      amount_due: totalSessions * tc.session_rate,
      notes: agg?.reasons ? String(agg.reasons).replace(/,/g, '، ') : '',
    };
  });
}

// ---------------------------------------------------------------------------
// Discounts (validated + distributed across unpaid installments)
// ---------------------------------------------------------------------------

export async function getDiscounts(): Promise<Discount[]> {
  const db = await getDB();
  const yearId = (await getCurrentAcademicYear())?.id ?? 0;
  return queryAll<Discount>(
    db,
    `SELECT d.*, st.full_name AS student_name, g.name AS grade_name
     FROM discounts d
     JOIN students st ON st.id = d.student_id
     JOIN grades g ON g.id = st.grade_id
     WHERE d.academic_year_id = ?
     ORDER BY d.discount_date DESC, d.id DESC`,
    [yearId]
  );
}

export async function saveDiscount(input: {
  student_id: number;
  amount: number;
  reason: string;
  discount_date: string;
}): Promise<void> {
  await assertDateNotLocked(input.discount_date);
  const amount = Number(Number(input.amount).toFixed(2));
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error('مبلغ الخصم يجب أن يكون أكبر من صفر.');
  }

  await withTransaction(async (db) => {
    const yearId = (await getCurrentAcademicYear())?.id ?? 0;
    if (!yearId) throw new Error('الرجاء إنشاء سنة دراسية وتفعيلها أولاً.');

    const bal = computeStudentYearBalance(db, input.student_id, yearId);
    if (amount > bal.remaining + 0.01) {
      throw new Error(`قيمة الخصم تتجاوز الرصيد المتبقي للطالب (${bal.remaining} د.ل).`);
    }

    execute(
      db,
      `INSERT INTO discounts (student_id, academic_year_id, amount, reason, discount_date, created_by)
       VALUES (?, ?, ?, ?, ?, 'admin')`,
      [input.student_id, yearId, amount, input.reason.trim(), input.discount_date]
    );
    const createdId = queryOne<{id: number}>(db, 'SELECT last_insert_rowid() AS id')?.id ?? 0;

    // Reduce unpaid installment balances immediately so invoices & schedules match `fees - discounts`
    distributeDiscountAcrossInstallments(db, input.student_id, yearId, amount);

    await logAudit(
      'discount',
      createdId || input.student_id,
      'CREATE',
      `منح خصم بقيمة ${amount} د.ل للطالب رقم ${input.student_id} — السبب: ${input.reason}`
    );
  });
}

export async function deleteDiscount(id: number): Promise<void> {
  await withTransaction(async (db) => {
    const old = queryOne<Discount>(db, 'SELECT * FROM discounts WHERE id = ?', [id]);
    if (!old) return;
    await assertDateNotLocked(old.discount_date);
    execute(db, 'DELETE FROM discounts WHERE id = ?', [id]);
    restoreDiscountToInstallments(db, old.student_id, old.academic_year_id, Number(old.amount));
    await logAudit('discount', id, 'DELETE', `حذف خصم بقيمة ${old.amount} د.ل للطالب رقم ${old.student_id}`);
  });
}

// ---------------------------------------------------------------------------
// Services & Subscriptions (capacity, is_active, billing_cycle, cancel)
// ---------------------------------------------------------------------------

export async function getServices(): Promise<ServiceItem[]> {
  const db = await getDB();
  return queryAll<ServiceItem>(
    db,
    `SELECT s.*,
      (SELECT COUNT(*) FROM service_subscriptions sub WHERE sub.service_id = s.id AND COALESCE(sub.status, 'نشط') = 'نشط') AS subscribers_count,
      COALESCE((
        SELECT SUM(sc.paid_amount)
        FROM service_charges sc
        JOIN service_subscriptions sub ON sub.id = sc.subscription_id
        WHERE sub.service_id = s.id
      ), 0) AS collected_amount,
      COALESCE((
        SELECT SUM(MAX(0, sc.amount - sc.paid_amount))
        FROM service_charges sc
        JOIN service_subscriptions sub ON sub.id = sc.subscription_id
        WHERE sub.service_id = s.id
      ), 0) AS remaining_amount
     FROM services s
     ORDER BY s.id ASC`
  );
}

export async function saveService(
  input: Omit<ServiceItem, 'id' | 'subscribers_count' | 'collected_amount' | 'remaining_amount'> & {
    id?: number;
  }
): Promise<void> {
  const price = Number(input.price);
  if (!Number.isFinite(price) || price < 0) {
    throw new Error('سعر الخدمة يجب أن يكون رقماً غير سالب.');
  }
  const db = await getDB();
  if (input.id) {
    execute(
      db,
      `UPDATE services SET name = ?, service_type = ?, billing_cycle = ?, price = ?, capacity = ?, route_or_area = ?, is_active = ?
       WHERE id = ?`,
      [
        input.name.trim(),
        input.service_type,
        input.billing_cycle,
        price,
        input.capacity,
        input.route_or_area.trim(),
        input.is_active ? 1 : 0,
        input.id,
      ]
    );
    await logAudit('service', input.id, 'UPDATE', `تحديث الخدمة: ${input.name}`);
  } else {
    execute(
      db,
      `INSERT INTO services (name, service_type, billing_cycle, price, capacity, route_or_area, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        input.name.trim(),
        input.service_type,
        input.billing_cycle,
        price,
        input.capacity,
        input.route_or_area.trim(),
        input.is_active ? 1 : 0,
      ]
    );
    const id = queryOne<{id: number}>(db, 'SELECT last_insert_rowid() AS id')?.id ?? 0;
    await logAudit('service', id, 'CREATE', `إضافة خدمة جديدة: ${input.name}`);
  }
}

export async function deleteService(id: number): Promise<void> {
  const db = await getDB();
  const srv = queryOne<{name: string}>(db, 'SELECT name FROM services WHERE id = ?', [id]);
  if (!srv) return;
  const subCnt =
    queryOne<{c: number}>(
      db,
      'SELECT COUNT(*) AS c FROM service_subscriptions WHERE service_id = ?',
      [id]
    )?.c ?? 0;
  if (subCnt > 0) {
    throw new Error(
      `لا يمكن حذف الخدمة "${srv.name}" لوجود اشتراكات مرتبطة بها. يمكنك تعطيلها (إيقاف التفعيل) بدلاً من الحذف.`
    );
  }
  execute(db, 'DELETE FROM services WHERE id = ?', [id]);
  await logAudit('service', id, 'DELETE', `حذف الخدمة: ${srv.name}`);
}

export async function getServiceSubscribers(
  serviceId: number,
  month: string
): Promise<ServiceSubscriber[]> {
  const db = await getDB();
  return queryAll<ServiceSubscriber>(
    db,
    `SELECT sub.id, sub.service_id, sub.student_id, st.full_name AS student_name,
      g.name AS grade_name, sec.name AS section_name, sub.amount, sub.pickup_point, sub.notes,
      COALESCE(sub.status, 'نشط') AS status,
      COALESCE((SELECT SUM(sc.amount) FROM service_charges sc WHERE sc.subscription_id = sub.id), 0) AS total_charged,
      COALESCE((SELECT SUM(sc.paid_amount) FROM service_charges sc WHERE sc.subscription_id = sub.id), 0) AS total_paid,
      COALESCE((SELECT SUM(MAX(0, sc.amount - sc.paid_amount)) FROM service_charges sc WHERE sc.subscription_id = sub.id), 0) AS remaining,
      (SELECT sc.id FROM service_charges sc WHERE sc.subscription_id = sub.id AND sc.billing_month = ? LIMIT 1) AS month_charge_id,
      COALESCE((SELECT sc.amount FROM service_charges sc WHERE sc.subscription_id = sub.id AND sc.billing_month = ? LIMIT 1), 0) AS month_charged,
      COALESCE((SELECT sc.paid_amount FROM service_charges sc WHERE sc.subscription_id = sub.id AND sc.billing_month = ? LIMIT 1), 0) AS month_paid,
      COALESCE((SELECT MAX(0, sc.amount - sc.paid_amount) FROM service_charges sc WHERE sc.subscription_id = sub.id AND sc.billing_month = ? LIMIT 1), 0) AS month_remaining
     FROM service_subscriptions sub
     JOIN students st ON st.id = sub.student_id
     JOIN grades g ON g.id = st.grade_id
     JOIN sections sec ON sec.id = st.section_id
     WHERE sub.service_id = ?
     ORDER BY COALESCE(sub.status, 'نشط') DESC, st.full_name ASC`,
    [month, month, month, month, serviceId]
  );
}

export async function addServiceSubscribers(
  serviceId: number,
  studentIds: number[],
  amount: number,
  pickupPoint: string
): Promise<void> {
  if (amount < 0) throw new Error('قيمة الاشتراك لا يمكن أن تكون سالبة.');
  await withTransaction(async (db) => {
    const srv = queryOne<{name: string; is_active: number; capacity: number | null}>(
      db,
      'SELECT name, is_active, capacity FROM services WHERE id = ?',
      [serviceId]
    );
    if (!srv) throw new Error('الخدمة غير موجودة.');
    if (!srv.is_active) {
      throw new Error(`الخدمة "${srv.name}" معطلة حالياً. لا يمكن إضافة مشتركين جدد.`);
    }

    const activeCount =
      queryOne<{c: number}>(
        db,
        "SELECT COUNT(*) AS c FROM service_subscriptions WHERE service_id = ? AND COALESCE(status, 'نشط') = 'نشط'",
        [serviceId]
      )?.c ?? 0;

    let added = 0;
    for (const sid of studentIds) {
      const existing = queryOne<{id: number; status: string}>(
        db,
        'SELECT id, status FROM service_subscriptions WHERE service_id = ? AND student_id = ?',
        [serviceId, sid]
      );
      if (existing && existing.status !== 'ملغي') continue;

      if (srv.capacity !== null && srv.capacity > 0 && activeCount + added >= srv.capacity) {
        throw new Error(
          `تجاوزت السعة القصوى للخدمة "${srv.name}" (${srv.capacity} مشترك).`
        );
      }

      if (existing && existing.status === 'ملغي') {
        execute(
          db,
          "UPDATE service_subscriptions SET status = 'نشط', amount = ?, pickup_point = ? WHERE id = ?",
          [amount, pickupPoint.trim(), existing.id]
        );
      } else {
        execute(
          db,
          `INSERT INTO service_subscriptions (service_id, student_id, amount, pickup_point, notes, status)
           VALUES (?, ?, ?, ?, '', 'نشط')`,
          [serviceId, sid, amount, pickupPoint.trim()]
        );
      }
      added++;
    }
    await logAudit('service_subscription', serviceId, 'CREATE', `إضافة ${added} مشترك إلى الخدمة: ${srv.name}`);
  });
}

export async function cancelServiceSubscription(subscriptionId: number): Promise<'deleted' | 'cancelled'> {
  return withTransaction(async (db) => {
    const sub = queryOne<{id: number; service_id: number; student_id: number}>(
      db,
      'SELECT id, service_id, student_id FROM service_subscriptions WHERE id = ?',
      [subscriptionId]
    );
    if (!sub) throw new Error('الاشتراك غير موجود.');

    const payCnt =
      queryOne<{c: number}>(
        db,
        'SELECT COUNT(*) AS c FROM service_payments WHERE subscription_id = ?',
        [subscriptionId]
      )?.c ?? 0;
    const chgCnt =
      queryOne<{c: number}>(
        db,
        'SELECT COUNT(*) AS c FROM service_charges WHERE subscription_id = ?',
        [subscriptionId]
      )?.c ?? 0;

    if (payCnt === 0 && chgCnt === 0) {
      execute(db, 'DELETE FROM service_subscriptions WHERE id = ?', [subscriptionId]);
      await logAudit('service_subscription', subscriptionId, 'DELETE', 'إلغاء وحذف اشتراك خدمة بدون حركات مالية');
      return 'deleted';
    }
    execute(db, "UPDATE service_subscriptions SET status = 'ملغي' WHERE id = ?", [subscriptionId]);
    await logAudit('service_subscription', subscriptionId, 'CANCEL', 'إلغاء اشتراك خدمة مع الاحتفاظ بالسجل المالي');
    return 'cancelled';
  });
}

export async function generateServiceChargesForMonth(
  serviceId: number,
  billingMonth: string
): Promise<number> {
  return withTransaction(async (db) => {
    const srv = queryOne<{name: string; is_active: number; billing_cycle: ServiceItem['billing_cycle']}>(
      db,
      'SELECT name, is_active, billing_cycle FROM services WHERE id = ?',
      [serviceId]
    );
    if (!srv) throw new Error('الخدمة غير موجودة.');
    if (!srv.is_active) {
      throw new Error(`الخدمة "${srv.name}" معطلة حالياً. لا يمكن توليد استحقاقات جديدة.`);
    }

    const subs = queryAll<{id: number; amount: number}>(
      db,
      "SELECT id, amount FROM service_subscriptions WHERE service_id = ? AND COALESCE(status, 'نشط') = 'نشط'",
      [serviceId]
    );
    const dueDate = `${billingMonth}-15`;
    const yearPrefix = billingMonth.slice(0, 4);
    const monthNum = Number(billingMonth.slice(5, 7));

    let created = 0;
    for (const sub of subs) {
      // Exact month duplicate check
      const existsMonth = queryOne<{id: number}>(
        db,
        'SELECT id FROM service_charges WHERE subscription_id = ? AND billing_month = ?',
        [sub.id, billingMonth]
      );
      if (existsMonth) continue;

      // Respect billing_cycle!
      if (srv.billing_cycle === 'سنوي') {
        const existsYear = queryOne<{id: number}>(
          db,
          'SELECT id FROM service_charges WHERE subscription_id = ? AND substr(billing_month, 1, 4) = ?',
          [sub.id, yearPrefix]
        );
        if (existsYear) continue;
      } else if (srv.billing_cycle === 'فصلي') {
        const quarterStart = Math.floor((monthNum - 1) / 3) * 3 + 1;
        const qMonths = [0, 1, 2].map(
          (i) => `${yearPrefix}-${String(quarterStart + i).padStart(2, '0')}`
        );
        const existsQuarter = queryOne<{id: number}>(
          db,
          `SELECT id FROM service_charges WHERE subscription_id = ? AND billing_month IN (?, ?, ?)`,
          [sub.id, qMonths[0], qMonths[1], qMonths[2]]
        );
        if (existsQuarter) continue;
      }

      execute(
        db,
        'INSERT INTO service_charges (subscription_id, billing_month, amount, paid_amount, due_date) VALUES (?, ?, ?, 0, ?)',
        [sub.id, billingMonth, sub.amount, dueDate]
      );
      created++;
    }
    await logAudit(
      'service_charge',
      `${serviceId}-${billingMonth}`,
      'GENERATE',
      `توليد ${created} استحقاق للخدمة "${srv.name}" (${srv.billing_cycle})`
    );
    return created;
  });
}

export async function collectServicePayment(input: {
  subscription_id: number;
  billing_month: string;
  amount: number;
  method: PaymentMethodType;
  paid_at: string;
  notes: string;
}): Promise<void> {
  await assertDateNotLocked(input.paid_at);
  const payAmount = Number(Number(input.amount).toFixed(2));
  if (!Number.isFinite(payAmount) || payAmount <= 0) {
    throw new Error('مبلغ الدفعة يجب أن يكون أكبر من صفر.');
  }

  await withTransaction(async (db) => {
    let charge = queryOne<{id: number; amount: number; paid_amount: number}>(
      db,
      'SELECT id, amount, paid_amount FROM service_charges WHERE subscription_id = ? AND billing_month = ?',
      [input.subscription_id, input.billing_month]
    );
    if (!charge) {
      const sub = queryOne<{amount: number}>(
        db,
        'SELECT amount FROM service_subscriptions WHERE id = ?',
        [input.subscription_id]
      );
      if (!sub) throw new Error('الاشتراك غير موجود.');
      const chargeAmt = Number(sub.amount || payAmount);
      execute(
        db,
        'INSERT INTO service_charges (subscription_id, billing_month, amount, paid_amount, due_date) VALUES (?, ?, ?, 0, ?)',
        [input.subscription_id, input.billing_month, chargeAmt, input.paid_at]
      );
      charge = queryOne<{id: number; amount: number; paid_amount: number}>(
        db,
        'SELECT id, amount, paid_amount FROM service_charges WHERE subscription_id = ? AND billing_month = ?',
        [input.subscription_id, input.billing_month]
      );
    }
    if (!charge) throw new Error('تعذر تسجيل الاستحقاق.');

    const remaining = Math.max(0, Number((Number(charge.amount) - Number(charge.paid_amount)).toFixed(2)));
    if (payAmount > remaining + 0.01) {
      throw new Error(`المبلغ يتجاوز المتبقي على هذا الاستحقاق (${remaining} د.ل).`);
    }

    execute(
      db,
      `INSERT INTO service_payments (charge_id, subscription_id, amount, method, paid_at, notes)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [charge.id, input.subscription_id, payAmount, input.method, input.paid_at, input.notes.trim()]
    );
    execute(
      db,
      'UPDATE service_charges SET paid_amount = MIN(amount, ROUND(paid_amount + ?, 2)) WHERE id = ?',
      [payAmount, charge.id]
    );
    await logAudit(
      'service_payment',
      input.subscription_id,
      'COLLECT',
      `تحصيل خدمة بمبلغ ${payAmount} د.ل (${input.method}) لشهر ${input.billing_month}`
    );
  });
}

// ---------------------------------------------------------------------------
// Payroll (duplicate monthly salary guard, per-session calculation, payment_method)
// ---------------------------------------------------------------------------

export async function getPayrollPayments(personType?: string): Promise<PayrollPayment[]> {
  const db = await getDB();
  const rows =
    personType && personType !== 'all'
      ? queryAll<PayrollPayment>(
          db,
          'SELECT * FROM payroll_payments WHERE person_type = ? ORDER BY paid_at DESC, id DESC',
          [personType]
        )
      : queryAll<PayrollPayment>(db, 'SELECT * FROM payroll_payments ORDER BY paid_at DESC, id DESC');
  return rows.map((r) => ({...r, payment_method: (r.payment_method || 'نقدي') as PaymentMethodType}));
}

export async function getSuggestedPayrollAmount(
  personType: 'teacher' | 'staff',
  personId: number,
  payrollMonth: string
): Promise<{amount: number; note: string}> {
  const db = await getDB();
  if (personType === 'staff') {
    const s = queryOne<{base_salary: number}>(db, 'SELECT base_salary FROM staff WHERE id = ?', [
      personId,
    ]);
    return {amount: Number(s?.base_salary ?? 0), note: 'راتب شهري ثابت'};
  }
  const tc = queryOne<{salary_type: string; base_salary: number; session_rate: number}>(
    db,
    'SELECT salary_type, base_salary, session_rate FROM teachers WHERE id = ?',
    [personId]
  );
  if (!tc) return {amount: 0, note: ''};
  if (tc.salary_type === 'حسب الحصة') {
    const sess = queryOne<{total: number}>(
      db,
      `SELECT COALESCE(SUM(actual_count), 0) AS total
       FROM teacher_sessions
       WHERE teacher_id = ? AND substr(session_date, 1, 7) = ?`,
      [personId, payrollMonth]
    );
    const count = Number(sess?.total ?? 0);
    const due = Number((count * Number(tc.session_rate || 0)).toFixed(2));
    return {
      amount: due,
      note: `${count} حصة فعلية × ${tc.session_rate} د.ل`,
    };
  }
  return {amount: Number(tc.base_salary ?? 0), note: 'راتب شهري ثابت'};
}

export async function savePayrollPayment(
  input: Omit<PayrollPayment, 'id' | 'created_by' | 'approved_by'> & {id?: number}
): Promise<void> {
  await assertDateNotLocked(input.paid_at);
  const amount = Number(input.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error('مبلغ الصرف يجب أن يكون أكبر من صفر.');
  }
  const method = input.payment_method || 'نقدي';

  await withTransaction(async (db) => {
    if (input.disbursement_type === 'راتب شهري') {
      const dup = queryOne<{id: number}>(
        db,
        `SELECT id FROM payroll_payments
         WHERE person_type = ? AND person_id = ? AND payroll_month = ? AND disbursement_type = 'راتب شهري'
           AND id != ?`,
        [input.person_type, input.person_id, input.payroll_month, input.id ?? -1]
      );
      if (dup) {
        throw new Error(
          `تم صرف راتب شهري مسبقاً لـ "${input.person_name}" عن شهر ${input.payroll_month}. لا يمكن تكرار صرف نفس الشهر (يمكنك تسجيل سلفة أو مكافأة).`
        );
      }
    }

    if (input.id) {
      const old = queryOne<PayrollPayment>(db, 'SELECT * FROM payroll_payments WHERE id = ?', [
        input.id,
      ]);
      if (old) await assertDateNotLocked(old.paid_at);
      execute(
        db,
        `UPDATE payroll_payments SET person_type = ?, person_id = ?, person_name = ?, disbursement_type = ?,
          payroll_month = ?, amount = ?, payment_method = ?, paid_at = ?, notes = ?
         WHERE id = ?`,
        [
          input.person_type,
          input.person_id,
          input.person_name,
          input.disbursement_type,
          input.payroll_month,
          amount,
          method,
          input.paid_at,
          input.notes.trim(),
          input.id,
        ]
      );
      await logAudit(
        'payroll',
        input.id,
        'UPDATE',
        `تعديل صرف (${input.disbursement_type}) لـ ${input.person_name} بمبلغ ${amount} د.ل (${method})`
      );
    } else {
      execute(
        db,
        `INSERT INTO payroll_payments (person_type, person_id, person_name, disbursement_type, payroll_month, amount, payment_method, paid_at, notes, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'admin')`,
        [
          input.person_type,
          input.person_id,
          input.person_name,
          input.disbursement_type,
          input.payroll_month,
          amount,
          method,
          input.paid_at,
          input.notes.trim(),
        ]
      );
      const id = queryOne<{id: number}>(db, 'SELECT last_insert_rowid() AS id')?.id ?? 0;
      await logAudit(
        'payroll',
        id,
        'CREATE',
        `صرف (${input.disbursement_type}) لـ ${input.person_name} بمبلغ ${amount} د.ل (${method}) — شهر ${input.payroll_month}`
      );
    }
  });
}

export async function deletePayrollPayment(id: number): Promise<void> {
  const db = await getDB();
  const old = queryOne<PayrollPayment>(db, 'SELECT * FROM payroll_payments WHERE id = ?', [id]);
  if (!old) return;
  await assertDateNotLocked(old.paid_at);
  execute(db, 'DELETE FROM payroll_payments WHERE id = ?', [id]);
  await logAudit(
    'payroll',
    id,
    'DELETE',
    `حذف حركة صرف (${old.disbursement_type}) لـ ${old.person_name} بمبلغ ${old.amount} د.ل`
  );
}

// ---------------------------------------------------------------------------
// Financial Center: Cash-Only Ledger, Opening Balance Carry-Forward & Counts
// ---------------------------------------------------------------------------

export async function getCashLedgerForDate(date: string): Promise<CashLedgerEntry[]> {
  const db = await getDB();
  const entries: CashLedgerEntry[] = [];

  const instPayments = queryAll<{
    id: number;
    receipt_no: string;
    student_name: string;
    label: string;
    method: string;
    amount: number;
  }>(
    db,
    `SELECT p.id, p.receipt_no, st.full_name AS student_name, i.label, p.method, p.amount
     FROM installment_payments p
     JOIN students st ON st.id = p.student_id
     JOIN installments i ON i.id = p.installment_id
     WHERE p.paid_at = ?`,
    [date]
  );
  for (const p of instPayments) {
    entries.push({
      ref: p.receipt_no || `PAY-${p.id}`,
      entry_type: 'تحصيل قسط',
      description: `${p.student_name} — ${p.label}`,
      method: p.method || 'نقدي',
      inflow: Number(p.amount),
      outflow: 0,
    });
  }

  const svcPayments = queryAll<{
    id: number;
    student_name: string;
    service_name: string;
    method: string;
    amount: number;
  }>(
    db,
    `SELECT sp.id, st.full_name AS student_name, s.name AS service_name, sp.method, sp.amount
     FROM service_payments sp
     JOIN service_subscriptions sub ON sub.id = sp.subscription_id
     JOIN students st ON st.id = sub.student_id
     JOIN services s ON s.id = sub.service_id
     WHERE sp.paid_at = ?`,
    [date]
  );
  for (const sp of svcPayments) {
    entries.push({
      ref: `SVC-${sp.id}`,
      entry_type: 'تحصيل خدمة',
      description: `${sp.student_name} — ${sp.service_name}`,
      method: sp.method || 'نقدي',
      inflow: Number(sp.amount),
      outflow: 0,
    });
  }

  const exps = queryAll<Expense>(db, 'SELECT * FROM expenses WHERE expense_date = ?', [date]);
  for (const e of exps) {
    entries.push({
      ref: `EXP-${e.id}`,
      entry_type: 'مصروف',
      description: `${e.category}${e.description ? ` — ${e.description}` : ''}`,
      method: e.payment_method || 'نقدي',
      inflow: 0,
      outflow: Number(e.amount),
    });
  }

  const pays = queryAll<PayrollPayment>(db, 'SELECT * FROM payroll_payments WHERE paid_at = ?', [date]);
  for (const py of pays) {
    entries.push({
      ref: `SAL-${py.id}`,
      entry_type: 'صرف راتب',
      description: `${py.person_name} — ${py.disbursement_type}`,
      method: py.payment_method || 'نقدي',
      inflow: 0,
      outflow: Number(py.amount),
    });
  }

  return entries;
}

export async function getCashSummaryForDate(date: string): Promise<{
  entries: CashLedgerEntry[];
  openingBalance: number;
  previousDaysNetCash: number;
  todayCashInflow: number;
  todayCashOutflow: number;
  expectedCash: number;
  nonCashInflow: number;
  nonCashOutflow: number;
}> {
  const db = await getDB();
  const year = await getCurrentAcademicYear();
  const settings = await getFinancialSettings(year?.id);
  const openingBalance = Number(settings.opening_balance ?? 0);

  const cashCond = (col: string) => `(${col} = 'نقدي' OR ${col} = 'نقداً' OR ${col} IS NULL OR ${col} = '')`;

  const prevInstCash = Number(
    queryOne<{s: number}>(
      db,
      `SELECT COALESCE(SUM(amount), 0) AS s FROM installment_payments WHERE paid_at < ? AND ${cashCond('method')}`,
      [date]
    )?.s ?? 0
  );
  const prevSvcCash = Number(
    queryOne<{s: number}>(
      db,
      `SELECT COALESCE(SUM(amount), 0) AS s FROM service_payments WHERE paid_at < ? AND ${cashCond('method')}`,
      [date]
    )?.s ?? 0
  );
  const prevExpCash = Number(
    queryOne<{s: number}>(
      db,
      `SELECT COALESCE(SUM(amount), 0) AS s FROM expenses WHERE expense_date < ? AND ${cashCond('payment_method')}`,
      [date]
    )?.s ?? 0
  );
  const prevPayCash = Number(
    queryOne<{s: number}>(
      db,
      `SELECT COALESCE(SUM(amount), 0) AS s FROM payroll_payments WHERE paid_at < ? AND ${cashCond('payment_method')}`,
      [date]
    )?.s ?? 0
  );

  const previousDaysNetCash = Number(
    (prevInstCash + prevSvcCash - prevExpCash - prevPayCash).toFixed(2)
  );

  const entries = await getCashLedgerForDate(date);
  let todayCashInflow = 0;
  let todayCashOutflow = 0;
  let nonCashInflow = 0;
  let nonCashOutflow = 0;

  for (const e of entries) {
    if (isCashPaymentMethod(e.method)) {
      todayCashInflow += e.inflow;
      todayCashOutflow += e.outflow;
    } else {
      nonCashInflow += e.inflow;
      nonCashOutflow += e.outflow;
    }
  }

  const expectedCash = Number(
    (openingBalance + previousDaysNetCash + todayCashInflow - todayCashOutflow).toFixed(2)
  );

  return {
    entries,
    openingBalance,
    previousDaysNetCash,
    todayCashInflow: Number(todayCashInflow.toFixed(2)),
    todayCashOutflow: Number(todayCashOutflow.toFixed(2)),
    expectedCash,
    nonCashInflow: Number(nonCashInflow.toFixed(2)),
    nonCashOutflow: Number(nonCashOutflow.toFixed(2)),
  };
}

export async function getCashCountForDate(date: string): Promise<CashCount | null> {
  const db = await getDB();
  return queryOne<CashCount>(db, 'SELECT * FROM cash_counts WHERE count_date = ?', [date]);
}

export async function saveCashCount(input: {
  count_date: string;
  expected_amount: number;
  counted_amount: number;
  notes: string;
}): Promise<void> {
  await assertDateNotLocked(input.count_date);
  const counted = Number(input.counted_amount);
  if (!Number.isFinite(counted) || counted < 0) {
    throw new Error('المبلغ المعدود يجب أن يكون رقماً غير سالب.');
  }
  const expected = Number(input.expected_amount);
  const variance = Number((counted - expected).toFixed(2));
  const db = await getDB();
  execute(
    db,
    `INSERT INTO cash_counts (count_date, expected_amount, counted_amount, variance, notes, created_by)
     VALUES (?, ?, ?, ?, ?, 'admin')
     ON CONFLICT(count_date) DO UPDATE SET
       expected_amount = excluded.expected_amount,
       counted_amount = excluded.counted_amount,
       variance = excluded.variance,
       notes = excluded.notes`,
    [input.count_date, expected, counted, variance, input.notes.trim()]
  );
  await logAudit(
    'cash_count',
    input.count_date,
    'SAVE',
    `جرد الصندوق ليوم ${input.count_date}: متوقع ${expected} د.ل، معدود ${counted} د.ل، فرق ${variance} د.ل`
  );
}

// ---------------------------------------------------------------------------
// Financial Center Comprehensive Report (services in monthly flow + scoped teacher dues)
// ---------------------------------------------------------------------------

export async function getFinancialReport(fromDate?: string, toDate?: string) {
  const db = await getDB();
  const year = await getCurrentAcademicYear();
  const yearId = year?.id ?? 0;
  const settings = await getFinancialSettings(yearId);
  const today = getTodayISO();

  const dateFilter = (col: string) => {
    const clauses: string[] = [];
    const params: string[] = [];
    if (fromDate) {
      clauses.push(`${col} >= ?`);
      params.push(fromDate);
    }
    if (toDate) {
      clauses.push(`${col} <= ?`);
      params.push(toDate);
    }
    return {sql: clauses.length ? `WHERE ${clauses.join(' AND ')}` : '', params};
  };

  const feeDF = dateFilter('paid_at');
  const svcDF = dateFilter('paid_at');
  const expDF = dateFilter('expense_date');
  const payDF = dateFilter('paid_at');
  const sessDF = dateFilter('ts.session_date');

  const feeInflow = Number(
    queryOne<{s: number}>(
      db,
      `SELECT COALESCE(SUM(amount), 0) AS s FROM installment_payments ${feeDF.sql}`,
      feeDF.params
    )?.s ?? 0
  );
  const svcInflow = Number(
    queryOne<{s: number}>(
      db,
      `SELECT COALESCE(SUM(amount), 0) AS s FROM service_payments ${svcDF.sql}`,
      svcDF.params
    )?.s ?? 0
  );
  const expensesOut = Number(
    queryOne<{s: number}>(
      db,
      `SELECT COALESCE(SUM(amount), 0) AS s FROM expenses ${expDF.sql}`,
      expDF.params
    )?.s ?? 0
  );
  const payrollOut = Number(
    queryOne<{s: number}>(
      db,
      `SELECT COALESCE(SUM(amount), 0) AS s FROM payroll_payments ${payDF.sql}`,
      payDF.params
    )?.s ?? 0
  );

  // Unified balance aggregation across active students in current academic year
  const activeStudents = queryAll<{id: number; full_name: string; grade_id: number; grade_name: string}>(
    db,
    `SELECT st.id, st.full_name, st.grade_id, g.name AS grade_name
     FROM students st
     JOIN grades g ON g.id = st.grade_id
     WHERE st.is_archived = 0 AND st.academic_year_id = ?`,
    [yearId]
  );

  let totalFeesYear = 0;
  let totalDiscountsYear = 0;
  let totalCollectedYear = 0;
  let remainingTuition = 0;
  const gradeAgg = new Map<number, {grade_name: string; collected: number; total: number}>();
  const debtorList: Array<{student_id: number; full_name: string; grade_name: string; remaining: number}> = [];

  for (const st of activeStudents) {
    const bal = computeStudentYearBalance(db, st.id, yearId);
    totalFeesYear += bal.totalFees;
    totalDiscountsYear += bal.totalDiscounts;
    totalCollectedYear += bal.totalPaid;
    remainingTuition += bal.remaining;

    const gEntry = gradeAgg.get(st.grade_id) ?? {grade_name: st.grade_name, collected: 0, total: 0};
    gEntry.total += bal.totalDue;
    gEntry.collected += bal.totalPaid;
    gradeAgg.set(st.grade_id, gEntry);

    if (bal.remaining > 0.01) {
      debtorList.push({
        student_id: st.id,
        full_name: st.full_name,
        grade_name: st.grade_name,
        remaining: bal.remaining,
      });
    }
  }

  const remainingServices = Number(
    queryOne<{s: number}>(
      db,
      'SELECT COALESCE(SUM(MAX(0, amount - paid_amount)), 0) AS s FROM service_charges'
    )?.s ?? 0
  );

  const unpaidInst = queryAll<{due_date: string; rem: number}>(
    db,
    `SELECT due_date, MAX(0, amount - paid_amount) AS rem
     FROM installments WHERE academic_year_id = ? AND (amount - paid_amount) > 0.01`,
    [yearId]
  );
  const aging = {current: 0, d1_30: 0, d31_60: 0, d61_plus: 0};
  const nowMs = new Date(`${today}T00:00:00`).getTime();
  for (const row of unpaidInst) {
    const dueMs = new Date(`${row.due_date}T00:00:00`).getTime();
    const diffDays = Math.floor((nowMs - dueMs) / (1000 * 60 * 60 * 24));
    if (diffDays <= 0) aging.current += row.rem;
    else if (diffDays <= 30) aging.d1_30 += row.rem;
    else if (diffDays <= 60) aging.d31_60 += row.rem;
    else aging.d61_plus += row.rem;
  }

  const studentsCount = activeStudents.length;
  const totalInflows = feeInflow + svcInflow;
  const totalOutflows = expensesOut + payrollOut;
  const netCashFlow = totalInflows - totalOutflows;
  const payrollSharePercent = totalInflows > 0 ? Math.round((payrollOut / totalInflows) * 100) : 0;
  const avgCollectedPerStudent = studentsCount > 0 ? Math.round(totalCollectedYear / studentsCount) : 0;

  // Monthly cash flow INCLUDES installment payments + service payments!
  const monthlyFee = queryAll<{month: string; inflow: number}>(
    db,
    `SELECT substr(paid_at, 1, 7) AS month, SUM(amount) AS inflow
     FROM installment_payments ${feeDF.sql}
     GROUP BY substr(paid_at, 1, 7)`,
    feeDF.params
  );
  const monthlySvc = queryAll<{month: string; inflow: number}>(
    db,
    `SELECT substr(paid_at, 1, 7) AS month, SUM(amount) AS inflow
     FROM service_payments ${svcDF.sql}
     GROUP BY substr(paid_at, 1, 7)`,
    svcDF.params
  );
  const monthlyExp = queryAll<{month: string; outflow: number}>(
    db,
    `SELECT substr(expense_date, 1, 7) AS month, SUM(amount) AS outflow
     FROM expenses ${expDF.sql}
     GROUP BY substr(expense_date, 1, 7)`,
    expDF.params
  );
  const monthlyPay = queryAll<{month: string; outflow: number}>(
    db,
    `SELECT substr(paid_at, 1, 7) AS month, SUM(amount) AS outflow
     FROM payroll_payments ${payDF.sql}
     GROUP BY substr(paid_at, 1, 7)`,
    payDF.params
  );

  const monthMap = new Map<string, {month: string; inflow: number; outflow: number}>();
  for (const r of monthlyFee) {
    const cur = monthMap.get(r.month) ?? {month: r.month, inflow: 0, outflow: 0};
    cur.inflow += r.inflow;
    monthMap.set(r.month, cur);
  }
  for (const r of monthlySvc) {
    const cur = monthMap.get(r.month) ?? {month: r.month, inflow: 0, outflow: 0};
    cur.inflow += r.inflow;
    monthMap.set(r.month, cur);
  }
  for (const r of monthlyExp) {
    const cur = monthMap.get(r.month) ?? {month: r.month, inflow: 0, outflow: 0};
    cur.outflow += r.outflow;
    monthMap.set(r.month, cur);
  }
  for (const r of monthlyPay) {
    const cur = monthMap.get(r.month) ?? {month: r.month, inflow: 0, outflow: 0};
    cur.outflow += r.outflow;
    monthMap.set(r.month, cur);
  }

  const byMethod = queryAll<{method: string; total: number}>(
    db,
    `SELECT method, SUM(amount) AS total FROM (
       SELECT method, amount FROM installment_payments ${feeDF.sql}
       UNION ALL
       SELECT method, amount FROM service_payments ${svcDF.sql}
     )
     GROUP BY method ORDER BY total DESC`,
    [...feeDF.params, ...svcDF.params]
  );

  const expensesByCategory = queryAll<{category: string; total: number}>(
    db,
    `SELECT category, SUM(amount) AS total FROM expenses ${expDF.sql} GROUP BY category ORDER BY total DESC`,
    expDF.params
  );

  // Scope teacherSessionDue to selected date range OR current academic year dates
  let teacherDueSql = `SELECT COALESCE(SUM(ts.actual_count * tc.session_rate), 0) AS s
                       FROM teacher_sessions ts
                       JOIN teachers tc ON tc.id = ts.teacher_id`;
  let teacherDueParams: string[] = [];
  if (sessDF.sql) {
    teacherDueSql += ` ${sessDF.sql}`;
    teacherDueParams = sessDF.params;
  } else if (year?.start_date && year?.end_date) {
    teacherDueSql += ' WHERE ts.session_date >= ? AND ts.session_date <= ?';
    teacherDueParams = [year.start_date, year.end_date];
  }
  const teacherSessionDue = Number(
    queryOne<{s: number}>(db, teacherDueSql, teacherDueParams)?.s ?? 0
  );

  const nextMonthExpected = Number(
    queryOne<{s: number}>(
      db,
      `SELECT COALESCE(SUM(MAX(0, amount - paid_amount)), 0) AS s
       FROM installments WHERE academic_year_id = ? AND due_date BETWEEN ? AND ?`,
      [yearId, today, addMonthsISO(today, 1)]
    )?.s ?? 0
  );

  return {
    settings,
    feeInflow,
    svcInflow,
    totalInflows,
    expensesOut,
    payrollOut,
    totalOutflows,
    netCashFlow,
    remainingTuition: Number(remainingTuition.toFixed(2)),
    remainingServices,
    totalReceivables: Number((remainingTuition + remainingServices).toFixed(2)),
    totalDiscountsYear: Number(totalDiscountsYear.toFixed(2)),
    totalFeesYear: Number(totalFeesYear.toFixed(2)),
    aging,
    studentsCount,
    payrollSharePercent,
    avgCollectedPerStudent,
    nextMonthExpected,
    teacherSessionDue,
    monthlyBreakdown: Array.from(monthMap.values()).sort((a, b) => a.month.localeCompare(b.month)),
    byGrade: Array.from(gradeAgg.values()),
    byMethod,
    expensesByCategory,
    topDebtors: debtorList.sort((a, b) => b.remaining - a.remaining).slice(0, 8),
  };
}

// ---------------------------------------------------------------------------
// Dashboard Stats (unified per-year balances, services, discounts, local dates)
// ---------------------------------------------------------------------------

export async function getDashboardStats(): Promise<DashboardStats> {
  const db = await getDB();
  const year = await getCurrentAcademicYear();
  const yearId = year?.id ?? 0;
  const today = getTodayISO();

  const activeStudents = queryAll<{id: number; full_name: string; grade_id: number; grade_name: string}>(
    db,
    `SELECT st.id, st.full_name, st.grade_id, g.name AS grade_name
     FROM students st
     JOIN grades g ON g.id = st.grade_id
     WHERE st.is_archived = 0 AND st.academic_year_id = ?`,
    [yearId]
  );

  let totalFees = 0;
  let totalDiscounts = 0;
  let totalCollectedTuition = 0;
  let totalRemaining = 0;
  let totalPreviousDebt = 0;

  const gradeMap = new Map<
    number,
    {grade_id: number; grade_name: string; students_count: number; collected: number; total: number}
  >();
  const debtorList: Array<{student_id: number; full_name: string; grade_name: string; remaining: number}> = [];

  for (const st of activeStudents) {
    const bal = computeStudentYearBalance(db, st.id, yearId);
    totalFees += bal.totalFees;
    totalDiscounts += bal.totalDiscounts;
    totalCollectedTuition += bal.totalPaid;
    totalRemaining += bal.remaining;
    totalPreviousDebt += bal.previousYearsDebt;

    const gRec = gradeMap.get(st.grade_id) ?? {
      grade_id: st.grade_id,
      grade_name: st.grade_name,
      students_count: 0,
      collected: 0,
      total: 0,
    };
    gRec.students_count++;
    gRec.total += bal.totalDue;
    gRec.collected += bal.totalPaid;
    gradeMap.set(st.grade_id, gRec);

    if (bal.remaining > 0.01) {
      debtorList.push({
        student_id: st.id,
        full_name: st.full_name,
        grade_name: st.grade_name,
        remaining: bal.remaining,
      });
    }
  }

  const totalServicesCollected = Number(
    queryOne<{s: number}>(db, 'SELECT COALESCE(SUM(amount), 0) AS s FROM service_payments')?.s ?? 0
  );
  const totalServicesRemaining = Number(
    queryOne<{s: number}>(
      db,
      'SELECT COALESCE(SUM(MAX(0, amount - paid_amount)), 0) AS s FROM service_charges'
    )?.s ?? 0
  );

  const totalCollected = Number((totalCollectedTuition + totalServicesCollected).toFixed(2));
  const studentsCount = activeStudents.length;
  const teachersCount = Number(
    queryOne<{c: number}>(db, 'SELECT COUNT(*) AS c FROM teachers')?.c ?? 0
  );

  const installments = await getInstallments({yearId});
  const overdueInstallmentsCount = installments.filter((i) => i.status === 'متأخر').length;
  const paidInstallmentsCount = installments.filter((i) => i.status === 'مدفوع').length;
  // Include ALL unpaid installments (upcoming, overdue, partial, unpaid)!
  const unpaidInstallmentsCount = installments.filter((i) => i.status !== 'مدفوع').length;

  const yearExpFilter =
    year?.start_date && year?.end_date ? 'WHERE expense_date >= ? AND expense_date <= ?' : '';
  const yearPayFilter =
    year?.start_date && year?.end_date ? 'WHERE paid_at >= ? AND paid_at <= ?' : '';
  const yrRange = year?.start_date && year?.end_date ? [year.start_date, year.end_date] : [];

  const totalExpenses = Number(
    queryOne<{s: number}>(db, `SELECT COALESCE(SUM(amount), 0) AS s FROM expenses ${yearExpFilter}`, yrRange)
      ?.s ?? 0
  );
  const totalPayroll = Number(
    queryOne<{s: number}>(
      db,
      `SELECT COALESCE(SUM(amount), 0) AS s FROM payroll_payments ${yearPayFilter}`,
      yrRange
    )?.s ?? 0
  );
  const netFinancialPosition = Number((totalCollected - totalExpenses - totalPayroll).toFixed(2));

  const todayAtt = queryAll<{status: string}>(db, 'SELECT status FROM attendance WHERE date = ?', [
    today,
  ]);
  const todayAttendanceLogged = todayAtt.length > 0;
  const todayPresentCount = todayAtt.filter((a) => a.status === 'حاضر' || a.status === 'متأخر').length;
  const todayAbsentCount = todayAtt.filter((a) => a.status === 'غائب').length;

  const allGrades = queryAll<{id: number; name: string}>(
    db,
    'SELECT id, name FROM grades ORDER BY sort_order ASC, id ASC'
  );
  const gradeCollections = allGrades.map((g) => {
    const rec = gradeMap.get(g.id) ?? {
      grade_id: g.id,
      grade_name: g.name,
      students_count: 0,
      collected: 0,
      total: 0,
    };
    return {
      ...rec,
      percent: rec.total > 0 ? Math.round((rec.collected / rec.total) * 100) : 0,
    };
  });

  // LOCAL calendar dates for the last 7 days (never UTC!)
  const dayNames = ['أحد', 'اثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت'];
  const last7Days: Array<{day_label: string; date: string; amount: number}> = [];
  let last7DaysTotal = 0;
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() - i);
    const iso = formatLocalDateISO(d);
    const instAmt = Number(
      queryOne<{s: number}>(
        db,
        'SELECT COALESCE(SUM(amount), 0) AS s FROM installment_payments WHERE paid_at = ?',
        [iso]
      )?.s ?? 0
    );
    const svcAmt = Number(
      queryOne<{s: number}>(
        db,
        'SELECT COALESCE(SUM(amount), 0) AS s FROM service_payments WHERE paid_at = ?',
        [iso]
      )?.s ?? 0
    );
    const amt = Number((instAmt + svcAmt).toFixed(2));
    last7DaysTotal += amt;
    last7Days.push({day_label: dayNames[d.getDay()], date: iso, amount: amt});
  }

  const recentPayments = queryAll<InstallmentPayment>(
    db,
    `SELECT p.*, st.full_name AS student_name, i.label AS installment_label
     FROM installment_payments p
     JOIN students st ON st.id = p.student_id
     JOIN installments i ON i.id = p.installment_id
     ORDER BY p.paid_at DESC, p.id DESC
     LIMIT 6`
  );

  const averageGrade = Number(
    queryOne<{avg_score: number}>(
      db,
      'SELECT COALESCE(AVG(score), 0) AS avg_score FROM grades_entries WHERE academic_year_id = ?',
      [yearId]
    )?.avg_score ?? 0
  );

  return {
    totalCollected,
    totalRemaining: Number(totalRemaining.toFixed(2)),
    totalDiscounts: Number(totalDiscounts.toFixed(2)),
    totalServicesCollected,
    totalServicesRemaining,
    totalPreviousDebt: Number(totalPreviousDebt.toFixed(2)),
    studentsCount,
    overdueInstallmentsCount,
    todayAttendanceLogged,
    teachersCount,
    totalFees: Number(totalFees.toFixed(2)),
    paidInstallmentsCount,
    unpaidInstallmentsCount,
    totalExpenses,
    totalPayroll,
    netFinancialPosition,
    gradeCollections,
    last7Days,
    last7DaysTotal: Number(last7DaysTotal.toFixed(2)),
    recentPayments,
    topDebtors: debtorList.sort((a, b) => b.remaining - a.remaining).slice(0, 5),
    todayPresentCount,
    todayAbsentCount,
    averageGrade: Number(averageGrade.toFixed(1)),
  };
}

export async function getAuditLogs(limit = 20): Promise<
  Array<{
    id: number;
    entity_type: string;
    action: string;
    summary: string;
    actor_id: string;
    created_at: string;
  }>
> {
  const db = await getDB();
  return queryAll(db, 'SELECT * FROM audit_logs ORDER BY id DESC LIMIT ?', [limit]);
}

export async function getWhatsappOutboxCount(): Promise<number> {
  const db = await getDB();
  return Number(queryOne<{c: number}>(db, 'SELECT COUNT(*) AS c FROM whatsapp_outbox')?.c ?? 0);
}
