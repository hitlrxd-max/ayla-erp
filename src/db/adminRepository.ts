import {execute, getDB, nextCounterValue, queryAll, queryOne, withTransaction} from './client';
import type {
  AppUser,
  AppUserRole,
  AuditLogEntry,
  StaffAttendanceMonthlySummary,
  StaffAttendanceRow,
  StaffAttendanceStatus,
  StaffMember,
} from '../types';
import {generateUUID} from '../utils/whatsapp';
import {hashPassword, resolveSectionLabel} from '../utils/admin';

function nowISO(): string {
  return new Date().toISOString();
}

export async function enqueueAdminSync(
  tableName: string,
  recordId: string | number,
  operation: 'CREATE' | 'UPDATE' | 'DELETE',
  payload: Record<string, unknown>
): Promise<void> {
  const db = await getDB();
  const ts = nowISO();
  const serialized = JSON.stringify(payload);
  execute(
    db,
    `INSERT INTO sync_queue (
       uuid, entity_type, entity_uuid, operation, payload_json,
       table_name, record_id, payload, synced, created_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
    [
      generateUUID(),
      tableName,
      String(recordId),
      operation,
      serialized,
      tableName,
      String(recordId),
      serialized,
      ts,
      ts,
    ]
  );
}

export async function appendAuditEntry(input: {
  entityType: string;
  entityId: string | number;
  action: string;
  summary: string;
  actorId?: string;
  actorRole?: string;
  sectionLabel?: string;
}): Promise<void> {
  const db = await getDB();
  execute(
    db,
    `INSERT INTO audit_logs (entity_type, entity_id, action, summary, actor_id, actor_role, section_label)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      input.entityType,
      String(input.entityId),
      input.action,
      input.summary,
      input.actorId || 'مدير النظام',
      input.actorRole || 'مدير النظام',
      resolveSectionLabel(input.entityType, input.sectionLabel),
    ]
  );
}

// ---------------------------------------------------------------------------
// Employees (uses single `staff` table so Payroll stays connected)
// ---------------------------------------------------------------------------

export async function getEmployees(search = ''): Promise<StaffMember[]> {
  const db = await getDB();
  const term = search.trim();
  if (term) {
    const like = `%${term}%`;
    return queryAll<StaffMember>(
      db,
      `SELECT * FROM staff
       WHERE full_name LIKE ? OR national_id LIKE ? OR role_title LIKE ? OR code LIKE ?
       ORDER BY id DESC`,
      [like, like, like, like]
    );
  }
  return queryAll<StaffMember>(db, 'SELECT * FROM staff ORDER BY id DESC');
}

export async function saveEmployee(input: {
  id?: number;
  full_name: string;
  national_id: string;
  role_title: string;
  phone: string;
  base_salary: number;
  annual_leave_balance: number;
  address: string;
}): Promise<StaffMember> {
  const db = await getDB();
  const ts = nowISO();
  const fullName = input.full_name.trim();
  const nationalId = input.national_id.trim();
  const roleTitle = input.role_title.trim();
  const phone = input.phone.trim();
  const baseSalary = Number(input.base_salary || 0);
  const leaveBalance = Number.isFinite(input.annual_leave_balance)
    ? Math.max(0, Math.floor(input.annual_leave_balance))
    : 30;
  const address = input.address.trim();

  if (input.id) {
    const existing = queryOne<StaffMember>(db, 'SELECT * FROM staff WHERE id = ?', [input.id]);
    const uuid = existing?.uuid || generateUUID();
    execute(
      db,
      `UPDATE staff
       SET uuid = ?, full_name = ?, national_id = ?, role_title = ?, phone = ?,
           base_salary = ?, annual_leave_balance = ?, address = ?, updated_at = ?
       WHERE id = ?`,
      [uuid, fullName, nationalId, roleTitle, phone, baseSalary, leaveBalance, address, ts, input.id]
    );
    await enqueueAdminSync('staff', uuid, 'UPDATE', {
      id: input.id,
      full_name: fullName,
      national_id: nationalId,
      role_title: roleTitle,
      phone,
      base_salary: baseSalary,
      annual_leave_balance: leaveBalance,
      address,
      updated_at: ts,
    });
    await appendAuditEntry({
      entityType: 'staff',
      entityId: input.id,
      action: 'UPDATE',
      summary: `تعديل بيانات الموظف: ${fullName}`,
      sectionLabel: 'الموظفون',
    });
    return queryOne<StaffMember>(db, 'SELECT * FROM staff WHERE id = ?', [input.id])!;
  }

  return withTransaction(async (tdb) => {
    const maxId = queryOne<{m: number}>(tdb, 'SELECT COALESCE(MAX(id), 0) AS m FROM staff')?.m ?? 0;
    const seq = nextCounterValue(tdb, 'staff_code', maxId + 1);
    const code = `EMP-${String(seq).padStart(3, '0')}`;
    const uuid = generateUUID();
    execute(
      tdb,
      `INSERT INTO staff (
         uuid, code, full_name, national_id, role_title, phone,
         base_salary, annual_leave_balance, address, is_active, created_by, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'admin', ?)`,
      [uuid, code, fullName, nationalId, roleTitle, phone, baseSalary, leaveBalance, address, ts]
    );
    const created = queryOne<StaffMember>(tdb, 'SELECT * FROM staff WHERE uuid = ?', [uuid])!;
    await enqueueAdminSync('staff', uuid, 'CREATE', {
      id: created.id,
      code,
      full_name: fullName,
      national_id: nationalId,
      role_title: roleTitle,
      phone,
      base_salary: baseSalary,
      annual_leave_balance: leaveBalance,
      address,
      updated_at: ts,
    });
    await appendAuditEntry({
      entityType: 'staff',
      entityId: created.id,
      action: 'CREATE',
      summary: `إضافة موظف جديد: ${fullName}`,
      sectionLabel: 'الموظفون',
    });
    return created;
  });
}

export async function deleteEmployee(id: number): Promise<void> {
  const db = await getDB();
  const existing = queryOne<StaffMember>(db, 'SELECT * FROM staff WHERE id = ?', [id]);
  if (!existing) return;
  const payrollCount =
    queryOne<{c: number}>(
      db,
      "SELECT COUNT(*) AS c FROM payroll_payments WHERE person_type = 'staff' AND person_id = ?",
      [id]
    )?.c ?? 0;
  if (payrollCount > 0) {
    throw new Error(
      `لا يمكن حذف الموظف "${existing.full_name}" لوجود ${payrollCount} حركة صرف رواتب مرتبطة به.`
    );
  }
  await withTransaction(async (tdb) => {
    execute(tdb, 'DELETE FROM staff WHERE id = ?', [id]);
    execute(tdb, "DELETE FROM staff_attendance WHERE person_type = 'staff' AND person_id = ?", [id]);
    await enqueueAdminSync('staff', existing.uuid || String(id), 'DELETE', {
      id,
      updated_at: nowISO(),
    });
    await appendAuditEntry({
      entityType: 'staff',
      entityId: id,
      action: 'DELETE',
      summary: `حذف الموظف: ${existing.full_name}`,
      sectionLabel: 'الموظفون',
    });
  });
}

// ---------------------------------------------------------------------------
// Staff Attendance (loads active staff + non-per-session teachers)
// ---------------------------------------------------------------------------

export async function getStaffAttendanceRosterForDate(
  date: string
): Promise<StaffAttendanceRow[]> {
  const db = await getDB();

  const staffRows = queryAll<{
    id: number;
    full_name: string;
    role_title: string;
    annual_leave_balance: number;
  }>(
    db,
    `SELECT id, full_name, role_title, COALESCE(annual_leave_balance, 30) AS annual_leave_balance
     FROM staff
     WHERE COALESCE(is_active, 1) = 1
     ORDER BY full_name ASC`
  );

  const teacherRows = queryAll<{
    id: number;
    full_name: string;
    specialization: string;
    annual_leave_balance: number;
  }>(
    db,
    `SELECT id, full_name, specialization, COALESCE(annual_leave_balance, 30) AS annual_leave_balance
     FROM teachers
     WHERE salary_type != 'حسب الحصة'
     ORDER BY full_name ASC`
  );

  const existingLogs = queryAll<{
    person_type: 'teacher' | 'staff';
    person_id: number;
    status: StaffAttendanceStatus;
    delay_minutes: number;
    notes: string;
  }>(
    db,
    `SELECT person_type, person_id, status, delay_minutes, notes
     FROM staff_attendance
     WHERE attendance_date = ?`,
    [date]
  );

  const logMap = new Map<string, (typeof existingLogs)[number]>();
  for (const l of existingLogs) {
    logMap.set(`${l.person_type}:${l.person_id}`, l);
  }

  const roster: StaffAttendanceRow[] = [];

  for (const t of teacherRows) {
    const logged = logMap.get(`teacher:${t.id}`);
    roster.push({
      person_type: 'teacher',
      person_id: t.id,
      person_name: t.full_name,
      role_label: t.specialization ? `معلم (${t.specialization})` : 'معلم',
      annual_leave_balance: Number(t.annual_leave_balance ?? 30),
      attendance_date: date,
      status: logged?.status ?? 'حاضر',
      delay_minutes: Number(logged?.delay_minutes ?? 0),
      notes: logged?.notes ?? '',
    });
  }

  for (const s of staffRows) {
    const logged = logMap.get(`staff:${s.id}`);
    roster.push({
      person_type: 'staff',
      person_id: s.id,
      person_name: s.full_name,
      role_label: s.role_title || 'موظف',
      annual_leave_balance: Number(s.annual_leave_balance ?? 30),
      attendance_date: date,
      status: logged?.status ?? 'حاضر',
      delay_minutes: Number(logged?.delay_minutes ?? 0),
      notes: logged?.notes ?? '',
    });
  }

  return roster;
}

export async function saveStaffAttendanceForDate(
  date: string,
  rows: StaffAttendanceRow[]
): Promise<void> {
  const db = await getDB();
  const ts = nowISO();
  for (const r of rows) {
    const existing = queryOne<{id: number; uuid: string}>(
      db,
      `SELECT id, uuid FROM staff_attendance
       WHERE person_type = ? AND person_id = ? AND attendance_date = ?`,
      [r.person_type, r.person_id, date]
    );
    const uuid = existing?.uuid || generateUUID();
    const delay = r.status === 'تأخير' ? Math.max(0, Number(r.delay_minutes || 0)) : 0;
    const notes = (r.notes || '').trim();

    execute(
      db,
      `INSERT INTO staff_attendance (
         uuid, person_type, person_id, person_name, role_label,
         attendance_date, status, delay_minutes, notes, created_by, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'admin', ?)
       ON CONFLICT(person_type, person_id, attendance_date) DO UPDATE SET
         person_name = excluded.person_name,
         role_label = excluded.role_label,
         status = excluded.status,
         delay_minutes = excluded.delay_minutes,
         notes = excluded.notes,
         updated_at = excluded.updated_at`,
      [uuid, r.person_type, r.person_id, r.person_name, r.role_label, date, r.status, delay, notes, ts]
    );

    await enqueueAdminSync('staff_attendance', uuid, existing ? 'UPDATE' : 'CREATE', {
      person_type: r.person_type,
      person_id: r.person_id,
      attendance_date: date,
      status: r.status,
      delay_minutes: delay,
      notes,
      updated_at: ts,
    });
  }

  await appendAuditEntry({
    entityType: 'staff_attendance',
    entityId: date,
    action: 'SAVE',
    summary: `حفظ حضور الموظفين ليوم ${date} (${rows.length} سجل)`,
    sectionLabel: 'حضور الموظفين',
  });
}

export async function getStaffAttendanceMonthlySummary(
  monthISO: string
): Promise<StaffAttendanceMonthlySummary[]> {
  const db = await getDB();
  const rows = queryAll<{
    person_type: 'teacher' | 'staff';
    person_id: number;
    person_name: string;
    role_label: string;
    present_count: number;
    excused_count: number;
    unexcused_count: number;
    late_count: number;
    leave_count: number;
    mission_count: number;
  }>(
    db,
    `SELECT
       person_type,
       person_id,
       person_name,
       role_label,
       SUM(CASE WHEN status = 'حاضر' THEN 1 ELSE 0 END) AS present_count,
       SUM(CASE WHEN status = 'بإذن' THEN 1 ELSE 0 END) AS excused_count,
       SUM(CASE WHEN status = 'بدون إذن' THEN 1 ELSE 0 END) AS unexcused_count,
       SUM(CASE WHEN status = 'تأخير' THEN 1 ELSE 0 END) AS late_count,
       SUM(CASE WHEN status = 'إجازة' THEN 1 ELSE 0 END) AS leave_count,
       SUM(CASE WHEN status = 'مهمة' THEN 1 ELSE 0 END) AS mission_count
     FROM staff_attendance
     WHERE substr(attendance_date, 1, 7) = ?
     GROUP BY person_type, person_id
     ORDER BY person_name ASC`,
    [monthISO]
  );

  const staffBalances = queryAll<{id: number; annual_leave_balance: number}>(
    db,
    'SELECT id, COALESCE(annual_leave_balance, 30) AS annual_leave_balance FROM staff'
  );
  const teacherBalances = queryAll<{id: number; annual_leave_balance: number}>(
    db,
    'SELECT id, COALESCE(annual_leave_balance, 30) AS annual_leave_balance FROM teachers'
  );
  const staffUsedLeaves = queryAll<{person_type: string; person_id: number; used: number}>(
    db,
    `SELECT person_type, person_id, COUNT(*) AS used
     FROM staff_attendance
     WHERE status = 'إجازة'
     GROUP BY person_type, person_id`
  );

  const balMap = new Map<string, number>();
  staffBalances.forEach((s) => balMap.set(`staff:${s.id}`, Number(s.annual_leave_balance)));
  teacherBalances.forEach((t) => balMap.set(`teacher:${t.id}`, Number(t.annual_leave_balance)));

  const usedMap = new Map<string, number>();
  staffUsedLeaves.forEach((u) => usedMap.set(`${u.person_type}:${u.person_id}`, Number(u.used)));

  return rows.map((r) => {
    const key = `${r.person_type}:${r.person_id}`;
    const totalBal = balMap.get(key) ?? 30;
    const used = usedMap.get(key) ?? 0;
    return {
      ...r,
      present_count: Number(r.present_count),
      excused_count: Number(r.excused_count),
      unexcused_count: Number(r.unexcused_count),
      late_count: Number(r.late_count),
      leave_count: Number(r.leave_count),
      mission_count: Number(r.mission_count),
      leave_balance: Math.max(0, totalBal - used),
    };
  });
}

// ---------------------------------------------------------------------------
// App Users & Roles (Zero pre-seeded accounts)
// ---------------------------------------------------------------------------

export async function getAppUsers(): Promise<AppUser[]> {
  const db = await getDB();
  return queryAll<AppUser>(
    db,
    `SELECT id, uuid, username, full_name, role, is_active, created_by, created_at, updated_at
     FROM app_users
     ORDER BY id ASC`
  );
}

export async function saveAppUser(input: {
  id?: number;
  username: string;
  full_name: string;
  role: AppUserRole;
  password?: string;
  is_active: boolean;
}): Promise<AppUser> {
  const db = await getDB();
  const ts = nowISO();
  const username = input.username.trim().toLowerCase();
  const fullName = input.full_name.trim();
  const isActive = input.is_active ? 1 : 0;

  if (input.id) {
    const existing = queryOne<AppUser>(
      db,
      'SELECT id, uuid, username, full_name, role, is_active, created_by, created_at, updated_at FROM app_users WHERE id = ?',
      [input.id]
    );
    const uuid = existing?.uuid || generateUUID();
    if (input.password && input.password.trim()) {
      const {hash, salt} = await hashPassword(input.password);
      execute(
        db,
        `UPDATE app_users
         SET username = ?, full_name = ?, role = ?, is_active = ?,
             password_hash = ?, password_salt = ?, updated_at = ?
         WHERE id = ?`,
        [username, fullName, input.role, isActive, hash, salt, ts, input.id]
      );
    } else {
      execute(
        db,
        `UPDATE app_users
         SET username = ?, full_name = ?, role = ?, is_active = ?, updated_at = ?
         WHERE id = ?`,
        [username, fullName, input.role, isActive, ts, input.id]
      );
    }
    await enqueueAdminSync('app_users', uuid, 'UPDATE', {
      username,
      full_name: fullName,
      role: input.role,
      is_active: isActive,
      updated_at: ts,
    });
    await appendAuditEntry({
      entityType: 'app_users',
      entityId: input.id,
      action: 'UPDATE',
      summary: `تعديل المستخدم: ${fullName} (${username})`,
      sectionLabel: 'المستخدمون',
    });
    return queryOne<AppUser>(
      db,
      'SELECT id, uuid, username, full_name, role, is_active, created_by, created_at, updated_at FROM app_users WHERE id = ?',
      [input.id]
    )!;
  }

  const {hash, salt} = await hashPassword(input.password || '');
  const uuid = generateUUID();
  execute(
    db,
    `INSERT INTO app_users (uuid, username, full_name, role, password_hash, password_salt, is_active, created_by, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'admin', ?, ?)`,
    [uuid, username, fullName, input.role, hash, salt, isActive, ts, ts]
  );
  const created = queryOne<AppUser>(
    db,
    'SELECT id, uuid, username, full_name, role, is_active, created_by, created_at, updated_at FROM app_users WHERE uuid = ?',
    [uuid]
  )!;
  await enqueueAdminSync('app_users', uuid, 'CREATE', {
    username,
    full_name: fullName,
    role: input.role,
    is_active: isActive,
    updated_at: ts,
  });
  await appendAuditEntry({
    entityType: 'app_users',
    entityId: created.id,
    action: 'CREATE',
    summary: `إنشاء مستخدم جديد: ${fullName} (${input.role})`,
    sectionLabel: 'المستخدمون',
  });
  return created;
}

export async function toggleAppUserActive(id: number, active: boolean): Promise<void> {
  const db = await getDB();
  const existing = queryOne<AppUser>(
    db,
    'SELECT id, uuid, username, full_name, role, is_active, created_by, created_at, updated_at FROM app_users WHERE id = ?',
    [id]
  );
  if (!existing) return;
  const ts = nowISO();
  execute(db, 'UPDATE app_users SET is_active = ?, updated_at = ? WHERE id = ?', [
    active ? 1 : 0,
    ts,
    id,
  ]);
  await enqueueAdminSync('app_users', existing.uuid, 'UPDATE', {
    is_active: active ? 1 : 0,
    updated_at: ts,
  });
  await appendAuditEntry({
    entityType: 'app_users',
    entityId: id,
    action: 'UPDATE',
    summary: `${active ? 'تفعيل' : 'تعطيل'} حساب المستخدم: ${existing.full_name}`,
    sectionLabel: 'المستخدمون',
  });
}

export async function deleteAppUser(id: number): Promise<void> {
  const db = await getDB();
  const existing = queryOne<AppUser>(
    db,
    'SELECT id, uuid, username, full_name, role, is_active, created_by, created_at, updated_at FROM app_users WHERE id = ?',
    [id]
  );
  if (!existing) return;
  execute(db, 'DELETE FROM app_users WHERE id = ?', [id]);
  await enqueueAdminSync('app_users', existing.uuid, 'DELETE', {
    id,
    updated_at: nowISO(),
  });
  await appendAuditEntry({
    entityType: 'app_users',
    entityId: id,
    action: 'DELETE',
    summary: `حذف المستخدم: ${existing.full_name} (${existing.username})`,
    sectionLabel: 'المستخدمون',
  });
}

// ---------------------------------------------------------------------------
// Audit Log
// ---------------------------------------------------------------------------

export async function getDetailedAuditLogs(actorFilter = 'all'): Promise<AuditLogEntry[]> {
  const db = await getDB();
  const rows =
    actorFilter && actorFilter !== 'all'
      ? queryAll<AuditLogEntry>(
          db,
          'SELECT * FROM audit_logs WHERE actor_id = ? ORDER BY id DESC LIMIT 300',
          [actorFilter]
        )
      : queryAll<AuditLogEntry>(db, 'SELECT * FROM audit_logs ORDER BY id DESC LIMIT 300');

  return rows.map((r) => ({
    ...r,
    actor_role: r.actor_role || 'مدير النظام',
    section_label: resolveSectionLabel(r.entity_type, r.section_label),
  }));
}

export async function getAuditLogActors(): Promise<string[]> {
  const db = await getDB();
  const rows = queryAll<{actor_id: string}>(
    db,
    'SELECT DISTINCT actor_id FROM audit_logs WHERE actor_id != "" ORDER BY actor_id ASC'
  );
  return rows.map((r) => r.actor_id);
}

// ---------------------------------------------------------------------------
// Reports Data Generator (All 8 reports with real DB rows & date filters)
// ---------------------------------------------------------------------------

export type ReportKey =
  | 'students'
  | 'teachers'
  | 'installments'
  | 'payments'
  | 'attendance'
  | 'grades'
  | 'expenses'
  | 'payroll';

export interface ReportTableResult {
  title: string;
  headers: string[];
  rows: Array<Array<string | number>>;
}

export async function buildReportTable(
  key: ReportKey,
  fromDate = '',
  toDate = ''
): Promise<ReportTableResult> {
  const db = await getDB();

  if (key === 'students') {
    const rows = queryAll<{
      code: string;
      full_name: string;
      grade_name: string;
      section_name: string;
      guardian_name: string;
      guardian_phone: string;
      total_fees: number;
      status: string;
    }>(
      db,
      `SELECT s.code, s.full_name, COALESCE(g.name, '-') AS grade_name,
              COALESCE(sec.name, '-') AS section_name, s.guardian_name,
              s.guardian_phone, s.total_fees, s.status
       FROM students s
       LEFT JOIN grades g ON g.id = s.grade_id
       LEFT JOIN sections sec ON sec.id = s.section_id
       WHERE s.is_archived = 0
       ORDER BY g.sort_order ASC, s.full_name ASC`
    );
    return {
      title: 'تقرير الطلاب',
      headers: ['الرمز', 'الاسم', 'الصف', 'الشعبة', 'ولي الأمر', 'الهاتف', 'الرسوم', 'الحالة'],
      rows: rows.map((r) => [
        r.code,
        r.full_name,
        r.grade_name,
        r.section_name,
        r.guardian_name || '-',
        r.guardian_phone || '-',
        Number(r.total_fees || 0),
        r.status,
      ]),
    };
  }

  if (key === 'teachers') {
    const rows = queryAll<{
      code: string;
      full_name: string;
      specialization: string;
      salary_type: string;
      base_salary: number;
      session_rate: number;
      phone: string;
    }>(db, 'SELECT code, full_name, specialization, salary_type, base_salary, session_rate, phone FROM teachers ORDER BY full_name ASC');
    return {
      title: 'تقرير المعلمين',
      headers: ['الرمز', 'الاسم', 'التخصص', 'نوع الراتب', 'الراتب الأساسي', 'أجر الحصة', 'الهاتف'],
      rows: rows.map((r) => [
        r.code,
        r.full_name,
        r.specialization || '-',
        r.salary_type,
        Number(r.base_salary || 0),
        Number(r.session_rate || 0),
        r.phone || '-',
      ]),
    };
  }

  if (key === 'installments') {
    const params: string[] = [];
    const where: string[] = [];
    if (fromDate) {
      where.push('i.due_date >= ?');
      params.push(fromDate);
    }
    if (toDate) {
      where.push('i.due_date <= ?');
      params.push(toDate);
    }
    const rows = queryAll<{
      student_name: string;
      label: string;
      amount: number;
      paid_amount: number;
      due_date: string;
    }>(
      db,
      `SELECT COALESCE(s.full_name, '-') AS student_name, i.label, i.amount, i.paid_amount, i.due_date
       FROM installments i
       LEFT JOIN students s ON s.id = i.student_id
       ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
       ORDER BY i.due_date ASC`,
      params
    );
    return {
      title: 'تقرير الأقساط',
      headers: ['الطالب', 'القسط', 'القيمة', 'المدفوع', 'المتبقي', 'تاريخ الاستحقاق'],
      rows: rows.map((r) => [
        r.student_name,
        r.label,
        Number(r.amount || 0),
        Number(r.paid_amount || 0),
        Math.max(0, Number(r.amount || 0) - Number(r.paid_amount || 0)),
        r.due_date,
      ]),
    };
  }

  if (key === 'payments') {
    const params: string[] = [];
    const where: string[] = [];
    if (fromDate) {
      where.push('p.paid_at >= ?');
      params.push(fromDate);
    }
    if (toDate) {
      where.push('p.paid_at <= ?');
      params.push(toDate);
    }
    const rows = queryAll<{
      paid_at: string;
      student_name: string;
      amount: number;
      method: string;
      notes: string;
    }>(
      db,
      `SELECT p.paid_at, COALESCE(s.full_name, '-') AS student_name, p.amount, p.method, p.notes
       FROM installment_payments p
       LEFT JOIN students s ON s.id = p.student_id
       ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
       ORDER BY p.paid_at DESC, p.id DESC`,
      params
    );
    return {
      title: 'تقرير الدفعات',
      headers: ['التاريخ', 'الطالب', 'المبلغ', 'طريقة الدفع', 'ملاحظات'],
      rows: rows.map((r) => [r.paid_at, r.student_name, Number(r.amount || 0), r.method, r.notes || '-']),
    };
  }

  if (key === 'attendance') {
    const params: string[] = [];
    const where: string[] = [];
    if (fromDate) {
      where.push('a.date >= ?');
      params.push(fromDate);
    }
    if (toDate) {
      where.push('a.date <= ?');
      params.push(toDate);
    }
    const rows = queryAll<{
      date: string;
      student_name: string;
      grade_name: string;
      status: string;
      notes: string;
    }>(
      db,
      `SELECT a.date, COALESCE(s.full_name, '-') AS student_name, COALESCE(g.name, '-') AS grade_name, a.status, a.notes
       FROM attendance a
       LEFT JOIN students s ON s.id = a.student_id
       LEFT JOIN grades g ON g.id = a.grade_id
       ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
       ORDER BY a.date DESC, s.full_name ASC`,
      params
    );
    return {
      title: 'تقرير الحضور',
      headers: ['التاريخ', 'الطالب', 'الصف', 'الحالة', 'ملاحظات'],
      rows: rows.map((r) => [r.date, r.student_name, r.grade_name, r.status, r.notes || '-']),
    };
  }

  if (key === 'grades') {
    const rows = queryAll<{
      student_name: string;
      subject_name: string;
      exam_name: string;
      score: number;
    }>(
      db,
      `SELECT COALESCE(s.full_name, '-') AS student_name,
              COALESCE(sub.name, '-') AS subject_name,
              COALESCE(e.name, '-') AS exam_name,
              ge.score
       FROM grades_entries ge
       LEFT JOIN students s ON s.id = ge.student_id
       LEFT JOIN subjects sub ON sub.id = ge.subject_id
       LEFT JOIN exams e ON e.id = ge.exam_id
       ORDER BY s.full_name ASC, sub.name ASC`
    );
    return {
      title: 'تقرير الدرجات',
      headers: ['الطالب', 'المادة', 'الاختبار', 'الدرجة'],
      rows: rows.map((r) => [r.student_name, r.subject_name, r.exam_name, Number(r.score || 0)]),
    };
  }

  if (key === 'expenses') {
    const params: string[] = [];
    const where: string[] = [];
    if (fromDate) {
      where.push('expense_date >= ?');
      params.push(fromDate);
    }
    if (toDate) {
      where.push('expense_date <= ?');
      params.push(toDate);
    }
    const rows = queryAll<{
      expense_date: string;
      category: string;
      description: string;
      amount: number;
      notes: string;
    }>(
      db,
      `SELECT expense_date, category, description, amount, notes
       FROM expenses
       ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
       ORDER BY expense_date DESC, id DESC`,
      params
    );
    return {
      title: 'تقرير المصاريف',
      headers: ['التاريخ', 'التصنيف', 'الوصف', 'المبلغ', 'ملاحظات'],
      rows: rows.map((r) => [
        r.expense_date,
        r.category,
        r.description || '-',
        Number(r.amount || 0),
        r.notes || '-',
      ]),
    };
  }

  // payroll
  const params: string[] = [];
  const where: string[] = [];
  if (fromDate) {
    where.push('paid_at >= ?');
    params.push(fromDate);
  }
  if (toDate) {
    where.push('paid_at <= ?');
    params.push(toDate);
  }
  const rows = queryAll<{
    paid_at: string;
    person_name: string;
    person_type: string;
    disbursement_type: string;
    payroll_month: string;
    amount: number;
    notes: string;
  }>(
    db,
    `SELECT paid_at, person_name, person_type, disbursement_type, payroll_month, amount, notes
     FROM payroll_payments
     ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
     ORDER BY paid_at DESC, id DESC`,
    params
  );
  return {
    title: 'تقرير الرواتب',
    headers: ['تاريخ الصرف', 'الاسم', 'الفئة', 'نوع الصرف', 'الشهر', 'المبلغ', 'ملاحظات'],
    rows: rows.map((r) => [
      r.paid_at,
      r.person_name,
      r.person_type === 'teacher' ? 'معلم' : 'موظف',
      r.disbursement_type,
      r.payroll_month,
      Number(r.amount || 0),
      r.notes || '-',
    ]),
  };
}
