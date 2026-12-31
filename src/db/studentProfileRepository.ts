import {execute, getDB, nextCounterValue, queryAll, queryOne, withTransaction} from './client';
import {appendAuditEntry, enqueueAdminSync} from './adminRepository';
import {computeStudentYearBalance} from './balanceHelper';
import {assertDateNotLocked} from './repository';
import type {
  AttendanceRecord,
  Discount,
  GradeEntry,
  Installment,
  InstallmentPayment,
  PaymentMethodType,
  Student,
  StudentEnrollment,
  StudentProfileData,
} from '../types';
import {getInstallmentLabel, getTodayISO} from '../utils/format';
import {generateUUID} from '../utils/whatsapp';

export const REQUIRED_STUDENT_DOCUMENTS = [
  'شهادة ميلاد',
  'صورة الرقم الوطني',
  'شهادة الصف السابق',
  'صور شخصية',
  'كشف صحي',
] as const;

export const STUDENT_PAYMENT_METHODS: readonly PaymentMethodType[] = [
  'نقدي',
  'مصرفي',
  'صك',
  'بطاقة',
] as const;

export function parseDeliveredDocs(jsonStr?: string): string[] {
  if (!jsonStr) return [];
  try {
    const parsed = JSON.parse(jsonStr);
    if (Array.isArray(parsed)) {
      return parsed.filter((x): x is string => typeof x === 'string');
    }
    return [];
  } catch {
    return [];
  }
}

export function computeInstallmentStatus(
  amount: number,
  paid: number,
  dueDate: string,
  overallFullyPaid = false
): Installment['status'] {
  const remaining = Math.max(0, Number((amount - paid).toFixed(2)));
  if (remaining <= 0.01 || overallFullyPaid) return 'مدفوع';
  if (paid > 0.01) return 'جزئي';
  if (dueDate && dueDate < getTodayISO()) return 'متأخر';
  return 'قادم';
}

function nowISO(): string {
  return new Date().toISOString();
}

/**
 * Generates a permanent, non-repeating receipt number using the SQLite `id_counters` table.
 * Deleting payments will never cause receipt numbers to be reused.
 */
function generateReceiptNumberSync(db: Parameters<typeof nextCounterValue>[0]): string {
  const year = new Date().getFullYear();
  const maxExisting =
    queryOne<{m: number}>(db, 'SELECT COALESCE(MAX(id), 0) AS m FROM installment_payments')?.m ?? 0;
  const seq = nextCounterValue(db, `receipt_${year}`, maxExisting + 1);
  return `RCP-${year}-${String(seq).padStart(4, '0')}`;
}

/**
 * Reconciles every installment's `paid_amount` strictly against actual rows in
 * `installment_payments` so paid balances and statuses never drift.
 */
export async function reconcileStudentInstallments(studentId: number): Promise<void> {
  const db = await getDB();
  reconcileStudentInstallmentsSync(db, studentId);
}

export function reconcileStudentInstallmentsSync(
  db: Parameters<typeof queryAll>[0],
  studentId: number
): void {
  const insts = queryAll<{id: number; amount: number; paid_amount: number}>(
    db,
    'SELECT id, amount, paid_amount FROM installments WHERE student_id = ?',
    [studentId]
  );
  for (const inst of insts) {
    const paidRow = queryOne<{total: number}>(
      db,
      'SELECT COALESCE(SUM(amount), 0) AS total FROM installment_payments WHERE installment_id = ?',
      [inst.id]
    );
    const actualPaid = Math.min(
      Number(inst.amount),
      Math.max(0, Number((paidRow?.total ?? 0).toFixed(2)))
    );
    if (Math.abs(actualPaid - Number(inst.paid_amount)) > 0.009) {
      execute(db, 'UPDATE installments SET paid_amount = ? WHERE id = ?', [actualPaid, inst.id]);
    }
  }
}

export async function getStudentProfileData(studentId: number): Promise<StudentProfileData | null> {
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

  const targetYearId = student.academic_year_id;
  const yearRow = queryOne<{name: string}>(
    db,
    'SELECT name FROM academic_years WHERE id = ?',
    [targetYearId]
  );

  // Separate current academic year installments from previous years
  const rawInstallments = queryAll<{
    id: number;
    student_id: number;
    academic_year_id: number;
    installment_no: number;
    label: string;
    amount: number;
    paid_amount: number;
    due_date: string;
  }>(
    db,
    `SELECT id, student_id, academic_year_id, installment_no, label, amount, paid_amount, due_date
     FROM installments
     WHERE student_id = ? AND academic_year_id = ?
     ORDER BY due_date ASC, installment_no ASC, id ASC`,
    [studentId, targetYearId]
  );

  const rawPrevInstallments = queryAll<{
    id: number;
    student_id: number;
    academic_year_id: number;
    installment_no: number;
    label: string;
    amount: number;
    paid_amount: number;
    due_date: string;
    year_name: string;
  }>(
    db,
    `SELECT i.id, i.student_id, i.academic_year_id, i.installment_no, i.label, i.amount, i.paid_amount, i.due_date,
            COALESCE(y.name, '') AS year_name
     FROM installments i
     LEFT JOIN academic_years y ON y.id = i.academic_year_id
     WHERE i.student_id = ? AND i.academic_year_id != ?
     ORDER BY i.academic_year_id DESC, i.due_date ASC, i.installment_no ASC`,
    [studentId, targetYearId]
  );

  const rawPayments = queryAll<{
    id: number;
    uuid: string;
    receipt_no: string;
    installment_id: number;
    student_id: number;
    installment_label: string;
    amount: number;
    method: PaymentMethodType;
    paid_at: string;
    notes: string;
    created_by: string;
    updated_at: string;
    academic_year_id: number;
  }>(
    db,
    `SELECT p.*, COALESCE(i.label, 'دفعة عامة') AS installment_label, COALESCE(i.academic_year_id, 0) AS academic_year_id
     FROM installment_payments p
     LEFT JOIN installments i ON i.id = p.installment_id
     WHERE p.student_id = ?
     ORDER BY p.paid_at DESC, p.id DESC`,
    [studentId]
  );

  const discounts = queryAll<Discount>(
    db,
    `SELECT * FROM discounts WHERE student_id = ? AND academic_year_id = ? ORDER BY discount_date DESC, id DESC`,
    [studentId, targetYearId]
  );

  const enrollments = queryAll<StudentEnrollment>(
    db,
    `SELECT e.*, COALESCE(y.name, '-') AS academic_year_name,
            COALESCE(g.name, '-') AS grade_name, COALESCE(sec.name, '-') AS section_name
     FROM student_enrollments e
     LEFT JOIN academic_years y ON y.id = e.academic_year_id
     LEFT JOIN grades g ON g.id = e.grade_id
     LEFT JOIN sections sec ON sec.id = e.section_id
     WHERE e.student_id = ?
     ORDER BY e.academic_year_id DESC`,
    [studentId]
  );

  // Unified balance calculation (single source of truth)
  const balance = computeStudentYearBalance(db, studentId, targetYearId);
  const overallFullyPaid = balance.totalDue > 0 && balance.remaining <= 0.01;

  const installments: Installment[] = rawInstallments.map((r) => {
    const amount = Number(r.amount || 0);
    const paid = Number(r.paid_amount || 0);
    const rem = Math.max(0, Number((amount - paid).toFixed(2)));
    return {
      id: r.id,
      student_id: r.student_id,
      academic_year_id: r.academic_year_id,
      installment_no: r.installment_no,
      label: r.label,
      amount,
      paid_amount: paid,
      remaining_amount: rem,
      due_date: r.due_date,
      status: computeInstallmentStatus(amount, paid, r.due_date, overallFullyPaid),
    };
  });

  const previousInstallments: Installment[] = rawPrevInstallments.map((r) => {
    const amount = Number(r.amount || 0);
    const paid = Number(r.paid_amount || 0);
    const rem = Math.max(0, Number((amount - paid).toFixed(2)));
    return {
      id: r.id,
      student_id: r.student_id,
      academic_year_id: r.academic_year_id,
      installment_no: r.installment_no,
      label: r.year_name ? `${r.label} (${r.year_name})` : r.label,
      amount,
      paid_amount: paid,
      remaining_amount: rem,
      due_date: r.due_date,
      status: computeInstallmentStatus(amount, paid, r.due_date, false),
    };
  });

  const payments: InstallmentPayment[] = rawPayments.map((p) => ({
    ...p,
    receipt_no: p.receipt_no || `RCP-${String(p.id).padStart(4, '0')}`,
    amount: Number(p.amount || 0),
  }));

  const grades = queryAll<GradeEntry>(
    db,
    `SELECT ge.*, COALESCE(sub.name, '-') AS subject_name, COALESCE(e.name, '-') AS exam_name
     FROM grades_entries ge
     LEFT JOIN subjects sub ON sub.id = ge.subject_id
     LEFT JOIN exams e ON e.id = ge.exam_id
     WHERE ge.student_id = ?
     ORDER BY ge.academic_year_id DESC, ge.id DESC`,
    [studentId]
  );

  const attendance = queryAll<AttendanceRecord>(
    db,
    `SELECT * FROM attendance
     WHERE student_id = ?
     ORDER BY date DESC, id DESC`,
    [studentId]
  );

  const deliveredDocs = parseDeliveredDocs(student.documents_json);
  const missingDocs = REQUIRED_STUDENT_DOCUMENTS.filter((doc) => !deliveredDocs.includes(doc));

  return {
    student: {
      ...student,
      paid_amount: balance.totalPaid,
      discount_amount: balance.totalDiscounts,
      remaining_amount: balance.remaining,
    },
    academicYearName: yearRow?.name || '-',
    installments,
    previousInstallments,
    payments,
    discounts,
    enrollments,
    grades,
    attendance,
    deliveredDocs,
    missingDocs: [...missingDocs],
    summary: {
      totalFees: balance.totalFees,
      totalDue: balance.totalDue,
      totalPaid: balance.totalPaid,
      totalDiscounts: balance.totalDiscounts,
      remaining: balance.remaining,
      previousYearsDebt: balance.previousYearsDebt,
      grandTotalRemaining: balance.grandTotalRemaining,
      percentage: balance.percentage,
    },
  };
}

export async function addStudentInstallment(input: {
  student_id: number;
  label: string;
  amount: number;
  due_date: string;
}): Promise<void> {
  await assertDateNotLocked(input.due_date);
  const amount = Number(input.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error('الرجاء إدخال قيمة قسط صحيحة أكبر من صفر.');
  }
  if (!input.due_date) {
    throw new Error('الرجاء تحديد تاريخ الاستحقاق.');
  }

  await withTransaction(async (db) => {
    const student = queryOne<{id: number; academic_year_id: number; full_name: string}>(
      db,
      'SELECT id, academic_year_id, full_name FROM students WHERE id = ?',
      [input.student_id]
    );
    if (!student) throw new Error('الطالب غير موجود.');

    const maxNo =
      queryOne<{m: number}>(
        db,
        'SELECT COALESCE(MAX(installment_no), 0) AS m FROM installments WHERE student_id = ? AND academic_year_id = ?',
        [student.id, student.academic_year_id]
      )?.m ?? 0;

    const nextNo = maxNo + 1;
    const label = input.label.trim() || getInstallmentLabel(nextNo);
    const uuid = generateUUID();
    const ts = nowISO();

    execute(
      db,
      `INSERT INTO installments (student_id, academic_year_id, installment_no, label, amount, paid_amount, due_date, created_by)
       VALUES (?, ?, ?, ?, ?, 0, ?, 'admin')`,
      [student.id, student.academic_year_id, nextNo, label, amount, input.due_date]
    );

    const created = queryOne<{id: number}>(db, 'SELECT last_insert_rowid() AS id');
    await enqueueAdminSync('installments', uuid, 'CREATE', {
      id: created?.id,
      student_id: student.id,
      label,
      amount,
      due_date: input.due_date,
      updated_at: ts,
    });
    await appendAuditEntry({
      entityType: 'installment',
      entityId: created?.id ?? student.id,
      action: 'CREATE',
      summary: `إضافة ${label} للطالب ${student.full_name} بمبلغ ${amount} د.ل`,
      sectionLabel: 'ملف الطالب',
    });
  });
}

/**
 * Single atomic payment path for ALL tuition collections (both Student Profile & Installments Page).
 * Uses `withTransaction` and permanent `id_counters` receipt numbers.
 */
export async function recordStudentPayment(input: {
  student_id: number;
  installment_id: number | 'general';
  amount: number;
  method: PaymentMethodType;
  paid_at: string;
  notes?: string;
}): Promise<string> {
  await assertDateNotLocked(input.paid_at);

  const payAmount = Number(Number(input.amount).toFixed(2));
  if (!Number.isFinite(payAmount) || payAmount <= 0) {
    throw new Error('الرجاء إدخال مبلغ صحيح أكبر من صفر.');
  }

  return withTransaction(async (db) => {
    reconcileStudentInstallmentsSync(db, input.student_id);

    const student = queryOne<Student>(db, 'SELECT * FROM students WHERE id = ?', [input.student_id]);
    if (!student) throw new Error('الطالب غير موجود.');

    const receiptNo = generateReceiptNumberSync(db);
    const ts = nowISO();
    const notes = (input.notes || '').trim();

    if (input.installment_id !== 'general') {
      const inst = queryOne<{
        id: number;
        student_id: number;
        amount: number;
        paid_amount: number;
      }>(db, 'SELECT id, student_id, amount, paid_amount FROM installments WHERE id = ?', [
        input.installment_id,
      ]);
      if (!inst || inst.student_id !== student.id) throw new Error('القسط المحدد غير موجود.');
      const instRem = Math.max(0, Number((Number(inst.amount) - Number(inst.paid_amount)).toFixed(2)));
      if (payAmount > instRem + 0.01) {
        throw new Error(`المبلغ يتجاوز الحد الأقصى المتبقي (${instRem} د.ل).`);
      }

      const uuid = generateUUID();
      execute(
        db,
        `INSERT INTO installment_payments (uuid, receipt_no, installment_id, student_id, amount, method, paid_at, notes, created_by, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'مدير النظام', ?)`,
        [uuid, receiptNo, inst.id, student.id, payAmount, input.method, input.paid_at, notes, ts]
      );
      await enqueueAdminSync('installment_payments', uuid, 'CREATE', {
        receipt_no: receiptNo,
        installment_id: inst.id,
        student_id: student.id,
        amount: payAmount,
        method: input.method,
        paid_at: input.paid_at,
        notes,
        updated_at: ts,
      });
    } else {
      const balance = computeStudentYearBalance(db, student.id, student.academic_year_id);
      if (payAmount > balance.remaining + 0.01) {
        throw new Error(`المبلغ يتجاوز الحد الأقصى المتبقي (${balance.remaining} د.ل).`);
      }

      const unpaidInsts = queryAll<{id: number; amount: number; paid_amount: number}>(
        db,
        `SELECT id, amount, paid_amount
         FROM installments
         WHERE student_id = ? AND academic_year_id = ? AND (amount - paid_amount) > 0.01
         ORDER BY due_date ASC, installment_no ASC, id ASC`,
        [student.id, student.academic_year_id]
      );

      if (unpaidInsts.length === 0) {
        const nextNo =
          (queryOne<{m: number}>(
            db,
            'SELECT COALESCE(MAX(installment_no), 0) AS m FROM installments WHERE student_id = ? AND academic_year_id = ?',
            [student.id, student.academic_year_id]
          )?.m ?? 0) + 1;
        execute(
          db,
          `INSERT INTO installments (student_id, academic_year_id, installment_no, label, amount, paid_amount, due_date, created_by)
           VALUES (?, ?, ?, 'دفعة عامة', ?, 0, ?, 'admin')`,
          [student.id, student.academic_year_id, nextNo, payAmount, input.paid_at]
        );
        const newInstId = queryOne<{id: number}>(db, 'SELECT last_insert_rowid() AS id')?.id ?? 0;
        const uuid = generateUUID();
        execute(
          db,
          `INSERT INTO installment_payments (uuid, receipt_no, installment_id, student_id, amount, method, paid_at, notes, created_by, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'مدير النظام', ?)`,
          [
            uuid,
            receiptNo,
            newInstId,
            student.id,
            payAmount,
            input.method,
            input.paid_at,
            notes || 'دفعة عامة',
            ts,
          ]
        );
        await enqueueAdminSync('installment_payments', uuid, 'CREATE', {
          receipt_no: receiptNo,
          installment_id: newInstId,
          student_id: student.id,
          amount: payAmount,
          method: input.method,
          paid_at: input.paid_at,
          notes: notes || 'دفعة عامة',
          updated_at: ts,
        });
      } else {
        let left = payAmount;
        for (const inst of unpaidInsts) {
          if (left <= 0.009) break;
          const instRem = Math.max(
            0,
            Number((Number(inst.amount) - Number(inst.paid_amount)).toFixed(2))
          );
          const allocRounded = Number(Math.min(left, instRem).toFixed(2));
          if (allocRounded <= 0.009) continue;
          const uuid = generateUUID();
          execute(
            db,
            `INSERT INTO installment_payments (uuid, receipt_no, installment_id, student_id, amount, method, paid_at, notes, created_by, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'مدير النظام', ?)`,
            [
              uuid,
              receiptNo,
              inst.id,
              student.id,
              allocRounded,
              input.method,
              input.paid_at,
              notes || 'دفعة عامة',
              ts,
            ]
          );
          await enqueueAdminSync('installment_payments', uuid, 'CREATE', {
            receipt_no: receiptNo,
            installment_id: inst.id,
            student_id: student.id,
            amount: allocRounded,
            method: input.method,
            paid_at: input.paid_at,
            notes: notes || 'دفعة عامة',
            updated_at: ts,
          });
          left = Number((left - allocRounded).toFixed(2));
        }
      }
    }

    reconcileStudentInstallmentsSync(db, student.id);
    await appendAuditEntry({
      entityType: 'installment_payment',
      entityId: receiptNo,
      action: 'COLLECT',
      summary: `تحصيل دفعة ${payAmount} د.ل (${input.method}) للطالب ${student.full_name} — إيصال ${receiptNo}`,
      sectionLabel: 'الدفعات',
    });
    return receiptNo;
  });
}

export async function updateStudentPayment(input: {
  id: number;
  amount: number;
  method: PaymentMethodType;
  paid_at: string;
  notes: string;
}): Promise<void> {
  await assertDateNotLocked(input.paid_at);

  await withTransaction(async (db) => {
    const payment = queryOne<{
      id: number;
      uuid: string;
      receipt_no: string;
      installment_id: number;
      student_id: number;
      amount: number;
      paid_at: string;
    }>(db, 'SELECT * FROM installment_payments WHERE id = ?', [input.id]);
    if (!payment) throw new Error('الدفعة غير موجودة.');
    await assertDateNotLocked(payment.paid_at);

    const inst = queryOne<{amount: number}>(db, 'SELECT amount FROM installments WHERE id = ?', [
      payment.installment_id,
    ]);
    const otherPaid =
      queryOne<{total: number}>(
        db,
        'SELECT COALESCE(SUM(amount), 0) AS total FROM installment_payments WHERE installment_id = ? AND id != ?',
        [payment.installment_id, payment.id]
      )?.total ?? 0;

    const maxAllowed = Math.max(0, Number(((inst?.amount ?? 0) - otherPaid).toFixed(2)));
    const nextAmount = Number(Number(input.amount).toFixed(2));
    if (!Number.isFinite(nextAmount) || nextAmount <= 0 || nextAmount > maxAllowed + 0.01) {
      throw new Error(`المبلغ يجب أن يكون بين 0.01 و ${maxAllowed} د.ل.`);
    }

    const ts = nowISO();
    const uuid = payment.uuid || generateUUID();
    execute(
      db,
      `UPDATE installment_payments
       SET uuid = ?, amount = ?, method = ?, paid_at = ?, notes = ?, updated_at = ?
       WHERE id = ?`,
      [uuid, nextAmount, input.method, input.paid_at, input.notes.trim(), ts, input.id]
    );

    reconcileStudentInstallmentsSync(db, payment.student_id);
    await enqueueAdminSync('installment_payments', uuid, 'UPDATE', {
      id: input.id,
      amount: nextAmount,
      method: input.method,
      paid_at: input.paid_at,
      notes: input.notes.trim(),
      updated_at: ts,
    });
    await appendAuditEntry({
      entityType: 'installment_payment',
      entityId: payment.receipt_no || String(payment.id),
      action: 'UPDATE',
      summary: `تعديل الدفعة ${payment.receipt_no || payment.id} إلى ${nextAmount} د.ل`,
      sectionLabel: 'الدفعات',
    });
  });
}

export async function deleteStudentPayment(id: number): Promise<void> {
  await withTransaction(async (db) => {
    const payment = queryOne<{
      id: number;
      uuid: string;
      receipt_no: string;
      student_id: number;
      amount: number;
      paid_at: string;
    }>(db, 'SELECT * FROM installment_payments WHERE id = ?', [id]);
    if (!payment) return;
    await assertDateNotLocked(payment.paid_at);

    execute(db, 'DELETE FROM installment_payments WHERE id = ?', [id]);
    reconcileStudentInstallmentsSync(db, payment.student_id);
    await enqueueAdminSync('installment_payments', payment.uuid || String(id), 'DELETE', {
      id,
      receipt_no: payment.receipt_no,
      updated_at: nowISO(),
    });
    await appendAuditEntry({
      entityType: 'installment_payment',
      entityId: payment.receipt_no || String(id),
      action: 'DELETE',
      summary: `إلغاء / استرجاع الدفعة ${payment.receipt_no || id} بمبلغ ${payment.amount} د.ل`,
      sectionLabel: 'الدفعات',
    });
  });
}

export async function updateStudentDocuments(
  studentId: number,
  deliveredDocs: string[]
): Promise<void> {
  const db = await getDB();
  const clean = deliveredDocs.filter((d) =>
    (REQUIRED_STUDENT_DOCUMENTS as readonly string[]).includes(d)
  );
  const json = JSON.stringify(clean);
  const ts = nowISO();
  execute(db, 'UPDATE students SET documents_json = ?, updated_at = ? WHERE id = ?', [
    json,
    ts,
    studentId,
  ]);
  await enqueueAdminSync('students', String(studentId), 'UPDATE', {
    id: studentId,
    documents_json: json,
    updated_at: ts,
  });
  await appendAuditEntry({
    entityType: 'student',
    entityId: studentId,
    action: 'UPDATE',
    summary: `تحديث المستندات المستلمة (${clean.length}/${REQUIRED_STUDENT_DOCUMENTS.length})`,
    sectionLabel: 'ملف الطالب',
  });
}
