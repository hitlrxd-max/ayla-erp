import {execute, getDB, queryAll, queryOne} from './client';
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
import {addMonthsISO, getInstallmentLabel, getTodayISO} from '../utils/format';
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
  const db = await getDB();
  if (input.is_current) {
    db.run('UPDATE academic_years SET is_current = 0');
  }
  if (input.id) {
    execute(
      db,
      `UPDATE academic_years SET name = ?, start_date = ?, end_date = ?, status = ?, is_current = ?, updated_at = datetime('now')
       WHERE id = ?`,
      [input.name.trim(), input.start_date, input.end_date, input.status, input.is_current ? 1 : 0, input.id]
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
}

export async function setActiveAcademicYear(id: number): Promise<void> {
  const db = await getDB();
  db.run('UPDATE academic_years SET is_current = 0');
  execute(db, 'UPDATE academic_years SET is_current = 1 WHERE id = ?', [id]);
  await logAudit('academic_year', id, 'SET_ACTIVE', 'تعيين السنة الدراسية الحالية');
}

export async function deleteAcademicYear(id: number): Promise<void> {
  const db = await getDB();
  const yr = queryOne<AcademicYear>(db, 'SELECT * FROM academic_years WHERE id = ?', [id]);
  if (yr?.is_current) throw new Error('لا يمكن حذف السنة الدراسية الحالية.');
  execute(db, 'DELETE FROM academic_years WHERE id = ?', [id]);
}

// Financial Settings & Period Lock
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
  return row ?? {academic_year_id: targetYearId, opening_balance: 0, locked_until_date: ''};
}

export async function saveFinancialSettings(input: Partial<FinancialSettings> & {academic_year_id: number}): Promise<void> {
  const db = await getDB();
  const existing = await getFinancialSettings(input.academic_year_id);
  const opening = input.opening_balance !== undefined ? input.opening_balance : existing.opening_balance;
  const locked = input.locked_until_date !== undefined ? input.locked_until_date : existing.locked_until_date;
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
  await logAudit('financial_settings', input.academic_year_id, 'UPDATE', `تحديث الإعدادات المالية للسنة`);
}

export async function assertDateNotLocked(dateISO: string): Promise<void> {
  const settings = await getFinancialSettings();
  if (settings.locked_until_date && dateISO && dateISO <= settings.locked_until_date) {
    throw new Error(`الفترة المالية مقفلة حتى تاريخ ${settings.locked_until_date}. لا يمكن تعديل أو حذف هذا القيد.`);
  }
}

// Grades & Sections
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
  } else {
    const maxOrder = queryOne<{m: number}>(db, 'SELECT COALESCE(MAX(sort_order), 0) AS m FROM grades')?.m ?? 0;
    execute(db, 'INSERT INTO grades (name, description, sort_order) VALUES (?, ?, ?)', [
      input.name.trim(),
      input.description.trim(),
      maxOrder + 1,
    ]);
  }
}

export async function deleteGrade(id: number): Promise<void> {
  const db = await getDB();
  const stCount = queryOne<{c: number}>(db, 'SELECT COUNT(*) AS c FROM students WHERE grade_id = ?', [id])?.c ?? 0;
  if (stCount > 0) throw new Error('لا يمكن حذف صف مرتبط بطلاب مسجلين.');
  execute(db, 'DELETE FROM grades WHERE id = ?', [id]);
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

export async function saveSection(input: {id?: number; grade_id: number; name: string; capacity: number | null}): Promise<void> {
  const db = await getDB();
  if (input.id) {
    execute(db, 'UPDATE sections SET grade_id = ?, name = ?, capacity = ? WHERE id = ?', [
      input.grade_id,
      input.name.trim(),
      input.capacity,
      input.id,
    ]);
  } else {
    execute(db, 'INSERT INTO sections (grade_id, name, capacity) VALUES (?, ?, ?)', [
      input.grade_id,
      input.name.trim(),
      input.capacity,
    ]);
  }
}

export async function deleteSection(id: number): Promise<void> {
  const db = await getDB();
  const stCount = queryOne<{c: number}>(db, 'SELECT COUNT(*) AS c FROM students WHERE section_id = ?', [id])?.c ?? 0;
  if (stCount > 0) throw new Error('لا يمكن حذف شعبة تحتوي على طلاب.');
  execute(db, 'DELETE FROM sections WHERE id = ?', [id]);
}

// Subjects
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
  } else {
    execute(
      db,
      'INSERT INTO subjects (name, code, hours_per_week, description) VALUES (?, ?, ?, ?)',
      [input.name.trim(), input.code.trim(), input.hours_per_week, input.description.trim()]
    );
  }
}

export async function deleteSubject(id: number): Promise<void> {
  const db = await getDB();
  execute(db, 'DELETE FROM subjects WHERE id = ?', [id]);
}

// Teachers & Staff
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
      subject_names: ids.map((id) => subMap.get(id)).filter(Boolean).join('، '),
    };
  });
}

export async function saveTeacher(input: Omit<Teacher, 'id' | 'code' | 'subject_names'> & {id?: number; code?: string}): Promise<void> {
  const db = await getDB();
  const json = JSON.stringify(input.subject_ids ?? []);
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
  } else {
    const maxId = queryOne<{m: number}>(db, 'SELECT COALESCE(MAX(id), 0) AS m FROM teachers')?.m ?? 0;
    const code = input.code?.trim() || `T-${100 + maxId + 1}`;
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
  }
}

export async function deleteTeacher(id: number): Promise<void> {
  const db = await getDB();
  execute(db, 'DELETE FROM teachers WHERE id = ?', [id]);
}

export async function getStaff(): Promise<StaffMember[]> {
  const db = await getDB();
  return queryAll<StaffMember>(db, 'SELECT * FROM staff ORDER BY id ASC');
}

// Students
export async function getStudents(filters?: {
  search?: string;
  gradeId?: number;
  includeArchived?: boolean;
  onlyArchived?: boolean;
}): Promise<Student[]> {
  const db = await getDB();
  const year = await getCurrentAcademicYear();
  const yearId = year?.id ?? 0;
  const clauses: string[] = [];
  const params: (number | string)[] = [yearId, yearId];

  if (filters?.onlyArchived) {
    clauses.push('st.is_archived = 1');
  } else if (!filters?.includeArchived) {
    clauses.push('st.is_archived = 0');
  }
  if (filters?.gradeId) {
    clauses.push('st.grade_id = ?');
    params.push(filters.gradeId);
  }
  if (filters?.search?.trim()) {
    const q = `%${filters.search.trim()}%`;
    clauses.push('(st.full_name LIKE ? OR st.national_id LIKE ? OR st.code LIKE ?)');
    params.push(q, q, q);
  }
  const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  return queryAll<Student>(
    db,
    `SELECT st.*, g.name AS grade_name, sec.name AS section_name,
      COALESCE((SELECT SUM(i.paid_amount) FROM installments i WHERE i.student_id = st.id AND i.academic_year_id = ?), 0) AS paid_amount,
      COALESCE((SELECT SUM(d.amount) FROM discounts d WHERE d.student_id = st.id AND d.academic_year_id = ?), 0) AS discount_amount,
      MAX(0, st.total_fees
        - COALESCE((SELECT SUM(i.paid_amount) FROM installments i WHERE i.student_id = st.id AND i.academic_year_id = st.academic_year_id), 0)
        - COALESCE((SELECT SUM(d.amount) FROM discounts d WHERE d.student_id = st.id AND d.academic_year_id = st.academic_year_id), 0)
      ) AS remaining_amount
     FROM students st
     JOIN grades g ON g.id = st.grade_id
     JOIN sections sec ON sec.id = st.section_id
     ${where}
     ORDER BY st.full_name ASC`,
    params
  );
}

export async function saveStudent(
  input: Omit<
    Student,
    'id' | 'code' | 'grade_name' | 'section_name' | 'paid_amount' | 'discount_amount' | 'remaining_amount' | 'created_by' | 'created_at'
  > & {id?: number; code?: string}
): Promise<void> {
  const db = await getDB();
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
    await logAudit('student', input.id, 'UPDATE', `تحديث بيانات الطالب: ${input.full_name}`);
  } else {
    const maxId = queryOne<{m: number}>(db, 'SELECT COALESCE(MAX(id), 0) AS m FROM students')?.m ?? 0;
    const code = input.code?.trim() || `STU-${String(maxId + 1).padStart(3, '0')}`;
    execute(
      db,
      `INSERT INTO students (
        code, full_name, nationality, national_id, birth_date,
        grade_id, section_id, academic_year_id, total_fees,
        guardian_name, guardian_phone, student_phone, gender,
        academic_level, health_notes, documents_notes, documents_json, address, is_archived, status, created_by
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
    await logAudit('student', code, 'CREATE', `تسجيل طالب جديد: ${input.full_name}`);
  }
}

export async function toggleStudentArchive(id: number, archive: boolean): Promise<void> {
  const db = await getDB();
  execute(db, 'UPDATE students SET is_archived = ? WHERE id = ?', [archive ? 1 : 0, id]);
}

export async function deleteStudent(id: number): Promise<void> {
  const db = await getDB();
  execute(db, 'DELETE FROM students WHERE id = ?', [id]);
}

// Attendance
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
  const db = await getDB();
  for (const r of records) {
    execute(
      db,
      `INSERT INTO attendance (student_id, grade_id, date, status, notes, created_by)
       VALUES (?, ?, ?, ?, ?, 'admin')
       ON CONFLICT(student_id, date) DO UPDATE SET status = excluded.status, notes = excluded.notes`,
      [r.student_id, gradeId, date, r.status, r.notes ?? '']
    );
  }
}

export async function deleteAttendance(id: number): Promise<void> {
  const db = await getDB();
  execute(db, 'DELETE FROM attendance WHERE id = ?', [id]);
}

// Exams & Grades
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
  } else {
    execute(
      db,
      'INSERT INTO exams (name, term, weight_label, weight_percent, academic_year_id) VALUES (?, ?, ?, ?, ?)',
      [input.name.trim(), input.term, input.weight_label, input.weight_percent, input.academic_year_id]
    );
  }
}

export async function deleteExam(id: number): Promise<void> {
  const db = await getDB();
  execute(db, 'DELETE FROM exams WHERE id = ?', [id]);
}

export async function getGradeEntries(filters?: {studentId?: number; subjectId?: number; examId?: number}): Promise<GradeEntry[]> {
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
  scores: Array<{student_id: number; score: number}>
): Promise<void> {
  const db = await getDB();
  for (const s of scores) {
    execute(
      db,
      `INSERT INTO grades_entries (student_id, subject_id, exam_id, score, academic_year_id, created_by, updated_at)
       VALUES (?, ?, ?, ?, ?, 'admin', datetime('now'))
       ON CONFLICT(student_id, subject_id, exam_id) DO UPDATE SET score = excluded.score, updated_at = datetime('now')`,
      [s.student_id, subjectId, examId, s.score, yearId]
    );
  }
}

export async function deleteGradeEntry(id: number): Promise<void> {
  const db = await getDB();
  execute(db, 'DELETE FROM grades_entries WHERE id = ?', [id]);
}

// Promotion
export async function executePromotions(
  targetGradeId: number,
  targetYearId: number,
  decisions: Array<{student_id: number; decision: 'نقل' | 'إعادة' | 'تخرج'}>
): Promise<void> {
  const db = await getDB();
  const targetSection = queryOne<{id: number}>(
    db,
    'SELECT id FROM sections WHERE grade_id = ? ORDER BY name ASC LIMIT 1',
    [targetGradeId]
  );
  const targetFee = queryOne<{amount: number}>(
    db,
    'SELECT amount FROM fees WHERE grade_id = ? AND academic_year_id = ? LIMIT 1',
    [targetGradeId, targetYearId]
  )?.amount;

  for (const d of decisions) {
    if (d.decision === 'نقل' && targetSection) {
      execute(
        db,
        `UPDATE students SET grade_id = ?, section_id = ?, academic_year_id = ?, status = 'منتظم',
          total_fees = COALESCE(?, total_fees), updated_at = datetime('now')
         WHERE id = ?`,
        [targetGradeId, targetSection.id, targetYearId, targetFee ?? null, d.student_id]
      );
    } else if (d.decision === 'إعادة') {
      execute(
        db,
        `UPDATE students SET academic_year_id = ?, status = 'معيد', updated_at = datetime('now') WHERE id = ?`,
        [targetYearId, d.student_id]
      );
    } else if (d.decision === 'تخرج') {
      execute(
        db,
        `UPDATE students SET status = 'متخرج', is_archived = 1, updated_at = datetime('now') WHERE id = ?`,
        [d.student_id]
      );
    }
  }
  await logAudit('promotion', targetYearId, 'EXECUTE', `تنفيذ قرارات نقل لـ ${decisions.length} طالب`);
}

// Timetable
export async function getPeriodTimings(): Promise<PeriodTiming[]> {
  const db = await getDB();
  return queryAll<PeriodTiming>(db, 'SELECT * FROM period_timings ORDER BY period_no ASC');
}

export async function savePeriodTimings(timings: PeriodTiming[]): Promise<void> {
  const db = await getDB();
  for (const t of timings) {
    execute(
      db,
      `INSERT INTO period_timings (period_no, label, start_time, end_time)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(period_no) DO UPDATE SET label = excluded.label, start_time = excluded.start_time, end_time = excluded.end_time`,
      [t.period_no, t.label, t.start_time, t.end_time]
    );
  }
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

export async function autoGenerateTimetable(sectionId: number): Promise<void> {
  const db = await getDB();
  const subjects = await getSubjects();
  const teachers = await getTeachers();
  if (subjects.length === 0) return;

  const pool: Array<{subject_id: number; teacher_id: number | null}> = [];
  for (const sub of subjects) {
    const teacher = teachers.find((t) => t.subject_ids.includes(sub.id)) ?? teachers[0] ?? null;
    for (let i = 0; i < Math.max(1, sub.hours_per_week); i++) {
      pool.push({subject_id: sub.id, teacher_id: teacher?.id ?? null});
    }
  }
  let idx = 0;
  for (let day = 0; day < 5; day++) {
    for (let period = 1; period <= 6; period++) {
      const slot = pool[idx % pool.length];
      await saveTimetableSlot(sectionId, day, period, slot.subject_id, slot.teacher_id);
      idx++;
    }
  }
}

// Fees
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

export async function saveFee(input: Omit<Fee, 'id' | 'grade_name' | 'academic_year_name'> & {id?: number}): Promise<void> {
  const db = await getDB();
  if (input.id) {
    execute(
      db,
      'UPDATE fees SET grade_id = ?, academic_year_id = ?, amount = ?, fee_type = ? WHERE id = ?',
      [input.grade_id, input.academic_year_id, input.amount, input.fee_type.trim() || 'رسوم دراسية', input.id]
    );
  } else {
    execute(
      db,
      `INSERT INTO fees (grade_id, academic_year_id, amount, fee_type)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(grade_id, academic_year_id, fee_type) DO UPDATE SET amount = excluded.amount`,
      [input.grade_id, input.academic_year_id, input.amount, input.fee_type.trim() || 'رسوم دراسية']
    );
  }
}

export async function deleteFee(id: number): Promise<void> {
  const db = await getDB();
  execute(db, 'DELETE FROM fees WHERE id = ?', [id]);
}

export async function copyFeesToYear(fromYearId: number, toYearId: number, increasePercent: number): Promise<number> {
  const db = await getDB();
  const sourceFees = await getFees({yearId: fromYearId});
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
  return copied;
}

// Installments (STRICT IDEMPOTENCY)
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
  const db = await getDB();
  const students = await getStudents({gradeId: params.gradeId});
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

    const total = Number(st.total_fees || 0);
    if (total <= 0) {
      skippedStudents++;
      continue;
    }
    const perInstallment = Math.round((total / params.count) * 100) / 100;
    for (let no = 1; no <= params.count; no++) {
      const amount = no === params.count ? Number((total - perInstallment * (params.count - 1)).toFixed(2)) : perInstallment;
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
  await logAudit('installments', params.yearId, 'GENERATE', `توليد ${createdCount} قسط (تخطي ${skippedStudents} طالب لديهم أقساط مسبقة)`);
  return {createdCount, skippedStudents};
}

export async function recordInstallmentPayment(input: {
  installment_id: number;
  amount: number;
  method: InstallmentPayment['method'];
  paid_at: string;
  notes: string;
}): Promise<void> {
  await assertDateNotLocked(input.paid_at);
  const db = await getDB();
  const inst = queryOne<{id: number; student_id: number; amount: number; paid_amount: number}>(
    db,
    'SELECT id, student_id, amount, paid_amount FROM installments WHERE id = ?',
    [input.installment_id]
  );
  if (!inst) throw new Error('القسط غير موجود.');
  const remaining = Math.max(0, inst.amount - inst.paid_amount);
  const payAmount = Number(input.amount);
  if (payAmount <= 0 || payAmount > remaining + 0.01) {
    throw new Error(`المبلغ يجب أن يكون بين 0.01 و ${remaining.toFixed(2)} د.ل`);
  }
  execute(
    db,
    `INSERT INTO installment_payments (installment_id, student_id, amount, method, paid_at, notes, created_by)
     VALUES (?, ?, ?, ?, ?, ?, 'admin')`,
    [inst.id, inst.student_id, payAmount, input.method, input.paid_at, input.notes.trim()]
  );
  execute(
    db,
    'UPDATE installments SET paid_amount = MIN(amount, ROUND(paid_amount + ?, 2)) WHERE id = ?',
    [payAmount, inst.id]
  );
  await logAudit('payment', inst.id, 'COLLECT', `تحصيل دفعة ${payAmount} د.ل (${input.method})`);
}

// Expenses
export async function getExpenses(category?: string): Promise<Expense[]> {
  const db = await getDB();
  if (category && category !== 'all') {
    return queryAll<Expense>(
      db,
      'SELECT * FROM expenses WHERE category = ? ORDER BY expense_date DESC, id DESC',
      [category]
    );
  }
  return queryAll<Expense>(db, 'SELECT * FROM expenses ORDER BY expense_date DESC, id DESC');
}

export async function saveExpense(input: Omit<Expense, 'id' | 'created_by' | 'approved_by'> & {id?: number}): Promise<void> {
  await assertDateNotLocked(input.expense_date);
  const db = await getDB();
  if (input.id) {
    const old = queryOne<Expense>(db, 'SELECT * FROM expenses WHERE id = ?', [input.id]);
    if (old) await assertDateNotLocked(old.expense_date);
    execute(
      db,
      'UPDATE expenses SET category = ?, amount = ?, expense_date = ?, description = ?, notes = ? WHERE id = ?',
      [input.category, input.amount, input.expense_date, input.description.trim(), input.notes.trim(), input.id]
    );
  } else {
    execute(
      db,
      `INSERT INTO expenses (category, amount, expense_date, description, notes, created_by)
       VALUES (?, ?, ?, ?, ?, 'admin')`,
      [input.category, input.amount, input.expense_date, input.description.trim(), input.notes.trim()]
    );
  }
}

export async function deleteExpense(id: number): Promise<void> {
  const db = await getDB();
  const old = queryOne<Expense>(db, 'SELECT * FROM expenses WHERE id = ?', [id]);
  if (old) await assertDateNotLocked(old.expense_date);
  execute(db, 'DELETE FROM expenses WHERE id = ?', [id]);
}

// Teacher Sessions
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
    // Count scheduled timetable slots for that day of week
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
  const db = await getDB();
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
      [e.teacher_id, date, e.scheduled_count, e.actual_count, e.reason, e.notes ?? '']
    );
  }
}

export async function getTeacherSessionsMonthlySummary(month: string): Promise<TeacherSessionMonthlySummary[]> {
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

// Discounts (auditable, never silently mutating base fees)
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

export async function saveDiscount(input: {student_id: number; amount: number; reason: string; discount_date: string}): Promise<void> {
  await assertDateNotLocked(input.discount_date);
  const db = await getDB();
  const yearId = (await getCurrentAcademicYear())?.id ?? 0;
  if (!yearId) throw new Error('الرجاء إنشاء سنة دراسية وتفعيلها أولاً.');
  execute(
    db,
    `INSERT INTO discounts (student_id, academic_year_id, amount, reason, discount_date, created_by)
     VALUES (?, ?, ?, ?, ?, 'admin')`,
    [input.student_id, yearId, input.amount, input.reason.trim(), input.discount_date]
  );
  await logAudit('discount', input.student_id, 'CREATE', `منح خصم بقيمة ${input.amount} د.ل — السبب: ${input.reason}`);
}

export async function deleteDiscount(id: number): Promise<void> {
  const db = await getDB();
  const old = queryOne<Discount>(db, 'SELECT * FROM discounts WHERE id = ?', [id]);
  if (old) await assertDateNotLocked(old.discount_date);
  execute(db, 'DELETE FROM discounts WHERE id = ?', [id]);
}

// Services & Subscriptions
export async function getServices(): Promise<ServiceItem[]> {
  const db = await getDB();
  return queryAll<ServiceItem>(
    db,
    `SELECT s.*,
      (SELECT COUNT(*) FROM service_subscriptions sub WHERE sub.service_id = s.id) AS subscribers_count,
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

export async function saveService(input: Omit<ServiceItem, 'id' | 'subscribers_count' | 'collected_amount' | 'remaining_amount'> & {id?: number}): Promise<void> {
  const db = await getDB();
  if (input.id) {
    execute(
      db,
      `UPDATE services SET name = ?, service_type = ?, billing_cycle = ?, price = ?, capacity = ?, route_or_area = ?, is_active = ?
       WHERE id = ?`,
      [input.name.trim(), input.service_type, input.billing_cycle, input.price, input.capacity, input.route_or_area.trim(), input.is_active ? 1 : 0, input.id]
    );
  } else {
    execute(
      db,
      `INSERT INTO services (name, service_type, billing_cycle, price, capacity, route_or_area, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [input.name.trim(), input.service_type, input.billing_cycle, input.price, input.capacity, input.route_or_area.trim(), input.is_active ? 1 : 0]
    );
  }
}

export async function getServiceSubscribers(serviceId: number, month: string): Promise<ServiceSubscriber[]> {
  const db = await getDB();
  return queryAll<ServiceSubscriber>(
    db,
    `SELECT sub.id, sub.service_id, sub.student_id, st.full_name AS student_name,
      g.name AS grade_name, sec.name AS section_name, sub.amount, sub.pickup_point, sub.notes,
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
     ORDER BY st.full_name ASC`,
    [month, month, month, month, serviceId]
  );
}

export async function addServiceSubscribers(
  serviceId: number,
  studentIds: number[],
  amount: number,
  pickupPoint: string
): Promise<void> {
  const db = await getDB();
  for (const sid of studentIds) {
    execute(
      db,
      `INSERT OR IGNORE INTO service_subscriptions (service_id, student_id, amount, pickup_point, notes)
       VALUES (?, ?, ?, ?, '')`,
      [serviceId, sid, amount, pickupPoint.trim()]
    );
  }
}

export async function generateServiceChargesForMonth(serviceId: number, billingMonth: string): Promise<number> {
  const db = await getDB();
  const subs = queryAll<{id: number; amount: number}>(
    db,
    'SELECT id, amount FROM service_subscriptions WHERE service_id = ?',
    [serviceId]
  );
  const dueDate = `${billingMonth}-15`;
  let created = 0;
  for (const sub of subs) {
    const exists = queryOne<{id: number}>(
      db,
      'SELECT id FROM service_charges WHERE subscription_id = ? AND billing_month = ?',
      [sub.id, billingMonth]
    );
    if (exists) continue;
    execute(
      db,
      'INSERT INTO service_charges (subscription_id, billing_month, amount, paid_amount, due_date) VALUES (?, ?, ?, 0, ?)',
      [sub.id, billingMonth, sub.amount, dueDate]
    );
    created++;
  }
  return created;
}

export async function collectServicePayment(input: {
  subscription_id: number;
  billing_month: string;
  amount: number;
  method: 'نقدي' | 'تحويل بنكي' | 'بطاقة';
  paid_at: string;
  notes: string;
}): Promise<void> {
  await assertDateNotLocked(input.paid_at);
  const db = await getDB();
  let charge = queryOne<{id: number; amount: number; paid_amount: number}>(
    db,
    'SELECT id, amount, paid_amount FROM service_charges WHERE subscription_id = ? AND billing_month = ?',
    [input.subscription_id, input.billing_month]
  );
  if (!charge) {
    const sub = queryOne<{amount: number}>(db, 'SELECT amount FROM service_subscriptions WHERE id = ?', [
      input.subscription_id,
    ]);
    execute(
      db,
      'INSERT INTO service_charges (subscription_id, billing_month, amount, paid_amount, due_date) VALUES (?, ?, ?, 0, ?)',
      [input.subscription_id, input.billing_month, sub?.amount ?? input.amount, input.paid_at]
    );
    charge = queryOne<{id: number; amount: number; paid_amount: number}>(
      db,
      'SELECT id, amount, paid_amount FROM service_charges WHERE subscription_id = ? AND billing_month = ?',
      [input.subscription_id, input.billing_month]
    );
  }
  if (!charge) throw new Error('تعذر تسجيل الاستحقاق.');
  execute(
    db,
    `INSERT INTO service_payments (charge_id, subscription_id, amount, method, paid_at, notes)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [charge.id, input.subscription_id, input.amount, input.method, input.paid_at, input.notes.trim()]
  );
  execute(
    db,
    'UPDATE service_charges SET paid_amount = MIN(amount, ROUND(paid_amount + ?, 2)) WHERE id = ?',
    [input.amount, charge.id]
  );
}

// Payroll
export async function getPayrollPayments(personType?: string): Promise<PayrollPayment[]> {
  const db = await getDB();
  if (personType && personType !== 'all') {
    return queryAll<PayrollPayment>(
      db,
      'SELECT * FROM payroll_payments WHERE person_type = ? ORDER BY paid_at DESC, id DESC',
      [personType]
    );
  }
  return queryAll<PayrollPayment>(db, 'SELECT * FROM payroll_payments ORDER BY paid_at DESC, id DESC');
}

export async function savePayrollPayment(input: Omit<PayrollPayment, 'id' | 'created_by' | 'approved_by'> & {id?: number}): Promise<void> {
  await assertDateNotLocked(input.paid_at);
  const db = await getDB();
  if (input.id) {
    const old = queryOne<PayrollPayment>(db, 'SELECT * FROM payroll_payments WHERE id = ?', [input.id]);
    if (old) await assertDateNotLocked(old.paid_at);
    execute(
      db,
      `UPDATE payroll_payments SET person_type = ?, person_id = ?, person_name = ?, disbursement_type = ?,
        payroll_month = ?, amount = ?, paid_at = ?, notes = ?
       WHERE id = ?`,
      [input.person_type, input.person_id, input.person_name, input.disbursement_type, input.payroll_month, input.amount, input.paid_at, input.notes.trim(), input.id]
    );
  } else {
    execute(
      db,
      `INSERT INTO payroll_payments (person_type, person_id, person_name, disbursement_type, payroll_month, amount, paid_at, notes, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'admin')`,
      [input.person_type, input.person_id, input.person_name, input.disbursement_type, input.payroll_month, input.amount, input.paid_at, input.notes.trim()]
    );
  }
}

export async function deletePayrollPayment(id: number): Promise<void> {
  const db = await getDB();
  const old = queryOne<PayrollPayment>(db, 'SELECT * FROM payroll_payments WHERE id = ?', [id]);
  if (old) await assertDateNotLocked(old.paid_at);
  execute(db, 'DELETE FROM payroll_payments WHERE id = ?', [id]);
}

// Financial Center: Cash Ledger & Counts
export async function getCashLedgerForDate(date: string): Promise<CashLedgerEntry[]> {
  const db = await getDB();
  const entries: CashLedgerEntry[] = [];

  const instPayments = queryAll<{id: number; student_name: string; label: string; method: string; amount: number}>(
    db,
    `SELECT p.id, st.full_name AS student_name, i.label, p.method, p.amount
     FROM installment_payments p
     JOIN students st ON st.id = p.student_id
     JOIN installments i ON i.id = p.installment_id
     WHERE p.paid_at = ?`,
    [date]
  );
  for (const p of instPayments) {
    entries.push({
      ref: `PAY-${p.id}`,
      entry_type: 'تحصيل قسط',
      description: `${p.student_name} — ${p.label}`,
      method: p.method,
      inflow: p.amount,
      outflow: 0,
    });
  }

  const svcPayments = queryAll<{id: number; student_name: string; service_name: string; method: string; amount: number}>(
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
      method: sp.method,
      inflow: sp.amount,
      outflow: 0,
    });
  }

  const exps = queryAll<Expense>(db, 'SELECT * FROM expenses WHERE expense_date = ?', [date]);
  for (const e of exps) {
    entries.push({
      ref: `EXP-${e.id}`,
      entry_type: 'مصروف',
      description: `${e.category}${e.description ? ` — ${e.description}` : ''}`,
      method: 'نقدي',
      inflow: 0,
      outflow: e.amount,
    });
  }

  const pays = queryAll<PayrollPayment>(db, 'SELECT * FROM payroll_payments WHERE paid_at = ?', [date]);
  for (const py of pays) {
    entries.push({
      ref: `SAL-${py.id}`,
      entry_type: 'صرف راتب',
      description: `${py.person_name} — ${py.disbursement_type}`,
      method: 'نقدي',
      inflow: 0,
      outflow: py.amount,
    });
  }

  return entries;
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
  const db = await getDB();
  const variance = Number((input.counted_amount - input.expected_amount).toFixed(2));
  execute(
    db,
    `INSERT INTO cash_counts (count_date, expected_amount, counted_amount, variance, notes, created_by)
     VALUES (?, ?, ?, ?, ?, 'admin')
     ON CONFLICT(count_date) DO UPDATE SET
       expected_amount = excluded.expected_amount,
       counted_amount = excluded.counted_amount,
       variance = excluded.variance,
       notes = excluded.notes`,
    [input.count_date, input.expected_amount, input.counted_amount, variance, input.notes.trim()]
  );
}

// Financial Center Comprehensive Report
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

  const feeInflow = Number(
    queryOne<{s: number}>(db, `SELECT COALESCE(SUM(amount), 0) AS s FROM installment_payments ${feeDF.sql}`, feeDF.params)?.s ?? 0
  );
  const svcInflow = Number(
    queryOne<{s: number}>(db, `SELECT COALESCE(SUM(amount), 0) AS s FROM service_payments ${svcDF.sql}`, svcDF.params)?.s ?? 0
  );
  const expensesOut = Number(
    queryOne<{s: number}>(db, `SELECT COALESCE(SUM(amount), 0) AS s FROM expenses ${expDF.sql}`, expDF.params)?.s ?? 0
  );
  const payrollOut = Number(
    queryOne<{s: number}>(db, `SELECT COALESCE(SUM(amount), 0) AS s FROM payroll_payments ${payDF.sql}`, payDF.params)?.s ?? 0
  );

  const totalFeesYear = Number(
    queryOne<{s: number}>(db, 'SELECT COALESCE(SUM(total_fees), 0) AS s FROM students WHERE is_archived = 0 AND academic_year_id = ?', [yearId])?.s ?? 0
  );
  const totalDiscountsYear = Number(
    queryOne<{s: number}>(db, 'SELECT COALESCE(SUM(amount), 0) AS s FROM discounts WHERE academic_year_id = ?', [yearId])?.s ?? 0
  );
  const totalCollectedYear = Number(
    queryOne<{s: number}>(db, 'SELECT COALESCE(SUM(paid_amount), 0) AS s FROM installments WHERE academic_year_id = ?', [yearId])?.s ?? 0
  );
  const remainingTuition = Math.max(0, totalFeesYear - totalDiscountsYear - totalCollectedYear);
  const remainingServices = Number(
    queryOne<{s: number}>(db, 'SELECT COALESCE(SUM(MAX(0, amount - paid_amount)), 0) AS s FROM service_charges')?.s ?? 0
  );

  // Aging buckets for overdue installments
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

  const studentsCount = Number(
    queryOne<{c: number}>(db, 'SELECT COUNT(*) AS c FROM students WHERE is_archived = 0')?.c ?? 0
  );
  const totalInflows = feeInflow + svcInflow;
  const totalOutflows = expensesOut + payrollOut;
  const netCashFlow = totalInflows - totalOutflows;
  const payrollSharePercent = totalInflows > 0 ? Math.round((payrollOut / totalInflows) * 100) : 0;
  const avgCollectedPerStudent = studentsCount > 0 ? Math.round(totalCollectedYear / studentsCount) : 0;

  const monthlyFlow = queryAll<{month: string; inflow: number}>(
    db,
    `SELECT substr(paid_at, 1, 7) AS month, SUM(amount) AS inflow
     FROM installment_payments
     GROUP BY substr(paid_at, 1, 7)
     ORDER BY month ASC`
  );
  const monthlyExp = queryAll<{month: string; outflow: number}>(
    db,
    `SELECT substr(expense_date, 1, 7) AS month, SUM(amount) AS outflow
     FROM expenses
     GROUP BY substr(expense_date, 1, 7)`
  );
  const monthlyPay = queryAll<{month: string; outflow: number}>(
    db,
    `SELECT substr(paid_at, 1, 7) AS month, SUM(amount) AS outflow
     FROM payroll_payments
     GROUP BY substr(paid_at, 1, 7)`
  );
  const monthMap = new Map<string, {month: string; inflow: number; outflow: number}>();
  for (const r of monthlyFlow) monthMap.set(r.month, {month: r.month, inflow: r.inflow, outflow: 0});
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

  const byGrade = queryAll<{grade_name: string; collected: number; total: number}>(
    db,
    `SELECT g.name AS grade_name,
      COALESCE(SUM(st.total_fees), 0) AS total,
      COALESCE((
        SELECT SUM(i.paid_amount)
        FROM installments i
        JOIN students s2 ON s2.id = i.student_id
        WHERE s2.grade_id = g.id AND i.academic_year_id = ?
      ), 0) AS collected
     FROM grades g
     LEFT JOIN students st ON st.grade_id = g.id AND st.is_archived = 0
     GROUP BY g.id
     ORDER BY g.sort_order ASC`,
    [yearId]
  );

  const byMethod = queryAll<{method: string; total: number}>(
    db,
    `SELECT method, SUM(amount) AS total FROM installment_payments ${feeDF.sql} GROUP BY method ORDER BY total DESC`,
    feeDF.params
  );

  const expensesByCategory = queryAll<{category: string; total: number}>(
    db,
    `SELECT category, SUM(amount) AS total FROM expenses ${expDF.sql} GROUP BY category ORDER BY total DESC`,
    expDF.params
  );

  const topDebtors = queryAll<{student_id: number; full_name: string; grade_name: string; remaining: number}>(
    db,
    `SELECT * FROM (
       SELECT st.id AS student_id, st.full_name, g.name AS grade_name,
         MAX(0, st.total_fees
           - COALESCE((SELECT SUM(i.paid_amount) FROM installments i WHERE i.student_id = st.id AND i.academic_year_id = ?), 0)
           - COALESCE((SELECT SUM(d.amount) FROM discounts d WHERE d.student_id = st.id AND d.academic_year_id = ?), 0)
         ) AS remaining
       FROM students st
       JOIN grades g ON g.id = st.grade_id
       WHERE st.is_archived = 0
     )
     WHERE remaining > 0.01
     ORDER BY remaining DESC
     LIMIT 8`,
    [yearId, yearId]
  );

  const teacherSessionDue = Number(
    queryOne<{s: number}>(
      db,
      `SELECT COALESCE(SUM(ts.actual_count * tc.session_rate), 0) AS s
       FROM teacher_sessions ts
       JOIN teachers tc ON tc.id = ts.teacher_id`
    )?.s ?? 0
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
    remainingTuition,
    remainingServices,
    totalReceivables: remainingTuition + remainingServices,
    totalDiscountsYear,
    aging,
    studentsCount,
    payrollSharePercent,
    avgCollectedPerStudent,
    nextMonthExpected,
    teacherSessionDue,
    monthlyBreakdown: Array.from(monthMap.values()).sort((a, b) => a.month.localeCompare(b.month)),
    byGrade,
    byMethod,
    expensesByCategory,
    topDebtors,
  };
}

// Dashboard Stats
export async function getDashboardStats(): Promise<DashboardStats> {
  const db = await getDB();
  const year = await getCurrentAcademicYear();
  const yearId = year?.id ?? 0;
  const today = getTodayISO();

  const totalFees = Number(
    queryOne<{s: number}>(db, 'SELECT COALESCE(SUM(total_fees), 0) AS s FROM students WHERE is_archived = 0')?.s ?? 0
  );
  const totalCollected = Number(
    queryOne<{s: number}>(db, 'SELECT COALESCE(SUM(paid_amount), 0) AS s FROM installments WHERE academic_year_id = ?', [yearId])?.s ?? 0
  );
  const totalRemaining = Math.max(0, totalFees - totalCollected);
  const studentsCount = Number(
    queryOne<{c: number}>(db, 'SELECT COUNT(*) AS c FROM students WHERE is_archived = 0')?.c ?? 0
  );
  const teachersCount = Number(queryOne<{c: number}>(db, 'SELECT COUNT(*) AS c FROM teachers')?.c ?? 0);

  const installments = await getInstallments({yearId});
  const overdueInstallmentsCount = installments.filter((i) => i.status === 'متأخر').length;
  const paidInstallmentsCount = installments.filter((i) => i.status === 'مدفوع').length;
  const unpaidInstallmentsCount = installments.filter((i) => i.status === 'غير مدفوع' || i.status === 'جزئي').length;

  const totalExpenses = Number(queryOne<{s: number}>(db, 'SELECT COALESCE(SUM(amount), 0) AS s FROM expenses')?.s ?? 0);
  const totalPayroll = Number(queryOne<{s: number}>(db, 'SELECT COALESCE(SUM(amount), 0) AS s FROM payroll_payments')?.s ?? 0);
  const netFinancialPosition = totalCollected - totalExpenses - totalPayroll;

  const todayAtt = queryAll<{status: string}>(db, 'SELECT status FROM attendance WHERE date = ?', [today]);
  const todayAttendanceLogged = todayAtt.length > 0;
  const todayPresentCount = todayAtt.filter((a) => a.status === 'حاضر' || a.status === 'متأخر').length;
  const todayAbsentCount = todayAtt.filter((a) => a.status === 'غائب').length;

  const gradeRows = queryAll<{grade_id: number; grade_name: string; students_count: number; total: number; collected: number}>(
    db,
    `SELECT g.id AS grade_id, g.name AS grade_name,
      COUNT(DISTINCT st.id) AS students_count,
      COALESCE(SUM(st.total_fees), 0) AS total,
      COALESCE((
        SELECT SUM(i.paid_amount)
        FROM installments i
        JOIN students s2 ON s2.id = i.student_id
        WHERE s2.grade_id = g.id AND i.academic_year_id = ?
      ), 0) AS collected
     FROM grades g
     LEFT JOIN students st ON st.grade_id = g.id AND st.is_archived = 0
     GROUP BY g.id
     ORDER BY g.sort_order ASC`,
    [yearId]
  );
  const gradeCollections = gradeRows.map((g) => ({
    ...g,
    percent: g.total > 0 ? Math.round((g.collected / g.total) * 100) : 0,
  }));

  const dayNames = ['أحد', 'اثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت'];
  const last7Days: Array<{day_label: string; date: string; amount: number}> = [];
  let last7DaysTotal = 0;
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const iso = d.toISOString().slice(0, 10);
    const amt = Number(
      queryOne<{s: number}>(db, 'SELECT COALESCE(SUM(amount), 0) AS s FROM installment_payments WHERE paid_at = ?', [iso])?.s ?? 0
    );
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

  const topDebtors = queryAll<{student_id: number; full_name: string; grade_name: string; remaining: number}>(
    db,
    `SELECT * FROM (
       SELECT st.id AS student_id, st.full_name, g.name AS grade_name,
         MAX(0, st.total_fees - COALESCE((SELECT SUM(i.paid_amount) FROM installments i WHERE i.student_id = st.id AND i.academic_year_id = ?), 0)) AS remaining
       FROM students st
       JOIN grades g ON g.id = st.grade_id
       WHERE st.is_archived = 0
     )
     WHERE remaining > 0.01
     ORDER BY remaining DESC
     LIMIT 5`,
    [yearId]
  );

  const averageGrade = Number(
    queryOne<{avg_score: number}>(db, 'SELECT COALESCE(AVG(score), 0) AS avg_score FROM grades_entries')?.avg_score ?? 0
  );

  return {
    totalCollected,
    totalRemaining,
    studentsCount,
    overdueInstallmentsCount,
    todayAttendanceLogged,
    teachersCount,
    totalFees,
    paidInstallmentsCount,
    unpaidInstallmentsCount,
    totalExpenses,
    totalPayroll,
    netFinancialPosition,
    gradeCollections,
    last7Days,
    last7DaysTotal,
    recentPayments,
    topDebtors,
    todayPresentCount,
    todayAbsentCount,
    averageGrade: Number(averageGrade.toFixed(1)),
  };
}

export async function getAuditLogs(limit = 20): Promise<
  Array<{id: number; entity_type: string; action: string; summary: string; actor_id: string; created_at: string}>
> {
  const db = await getDB();
  return queryAll(db, 'SELECT * FROM audit_logs ORDER BY id DESC LIMIT ?', [limit]);
}

export async function getWhatsappOutboxCount(): Promise<number> {
  const db = await getDB();
  return Number(queryOne<{c: number}>(db, 'SELECT COUNT(*) AS c FROM whatsapp_outbox')?.c ?? 0);
}
