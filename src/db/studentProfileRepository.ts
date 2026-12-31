import {execute, getDB, queryAll, queryOne} from './client';
import {appendAuditEntry, enqueueAdminSync} from './adminRepository';
import {assertDateNotLocked} from './repository';
import type {
  AttendanceRecord,
  GradeEntry,
  Installment,
  InstallmentPayment,
  PaymentMethodType,
  Student,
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

async function generateReceiptNumber(): Promise<string> {
  const db = await getDB();
  const year = new Date().getFullYear();
  const row = queryOne<{m: number}>(
    db,
    'SELECT COALESCE(MAX(id), 0) AS m FROM installment_payments'
  );
  const next = (row?.m ?? 0) + 1;
  return `RCP-${year}-${String(next).padStart(4, '0')}`;
}

/**
 * Reconciles every installment's `paid_amount` strictly against actual rows in
 * `installment_payments` so paid balances and statuses never drift.
 */
export async function reconcileStudentInstallments(studentId: number): Promise<void> {
  const db = await getDB();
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
  await reconcileStudentInstallments(studentId);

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

  const yearRow = queryOne<{name: string}>(
    db,
    'SELECT name FROM academic_years WHERE id = ?',
    [student.academic_year_id]
  );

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
     WHERE student_id = ?
     ORDER BY due_date ASC, installment_no ASC, id ASC`,
    [studentId]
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
  }>(
    db,
    `SELECT p.*, COALESCE(i.label, 'دفعة عامة') AS installment_label
     FROM installment_payments p
     LEFT JOIN installments i ON i.id = p.installment_id
     WHERE p.student_id = ?
     ORDER BY p.paid_at DESC, p.id DESC`,
    [studentId]
  );

  const discountRow = queryOne<{total: number}>(
    db,
    'SELECT COALESCE(SUM(amount), 0) AS total FROM discounts WHERE student_id = ?',
    [studentId]
  );
  const totalDiscounts = Number((discountRow?.total ?? 0).toFixed(2));

  const instTotalSum = rawInstallments.reduce((acc, i) => acc + Number(i.amount || 0), 0);
  const baseFees = Math.max(0, Number(student.total_fees || 0) - totalDiscounts);
  const totalDue = rawInstallments.length > 0 ? Number(instTotalSum.toFixed(2)) : Number(baseFees.toFixed(2));
  const totalPaid = Number(
    rawPayments.reduce((acc, p) => acc + Number(p.amount || 0), 0).toFixed(2)
  );
  const remaining = Math.max(0, Number((totalDue - totalPaid).toFixed(2)));
  const percentage = totalDue > 0 ? Math.min(100, Math.round((totalPaid / totalDue) * 100)) : 0;
  const overallFullyPaid = totalDue > 0 && remaining <= 0.01;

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
     ORDER BY ge.id DESC`,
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
      paid_amount: totalPaid,
      discount_amount: totalDiscounts,
      remaining_amount: remaining,
    },
    academicYearName: yearRow?.name || '-',
    installments,
    payments,
    grades,
    attendance,
    deliveredDocs,
    missingDocs: [...missingDocs],
    summary: {
      totalDue,
      totalPaid,
      totalDiscounts,
      remaining,
      percentage,
    },
  };
}

export async function addStudentInstallment(input: {
  student_id: number;
  label: string;
  amount: number;
  due_date: string;
}): Promise<void> {
  const db = await getDB();
  const student = queryOne<{id: number; academic_year_id: number; full_name: string}>(
    db,
    'SELECT id, academic_year_id, full_name FROM students WHERE id = ?',
    [input.student_id]
  );
  if (!student) throw new Error('الطالب غير موجود.');
  const amount = Number(input.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error('الرجاء إدخال قيمة قسط صحيحة أكبر من صفر.');
  }
  if (!input.due_date) {
    throw new Error('الرجاء تحديد تاريخ الاستحقاق.');
  }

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
}

export async function recordStudentPayment(input: {
  student_id: number;
  installment_id: number | 'general';
  amount: number;
  method: PaymentMethodType;
  paid_at: string;
  notes?: string;
}): Promise<string> {
  await assertDateNotLocked(input.paid_at);
  const db = await getDB();
  await reconcileStudentInstallments(input.student_id);

  const profile = await getStudentProfileData(input.student_id);
  if (!profile) throw new Error('الطالب غير موجود.');

  const payAmount = Number(Number(input.amount).toFixed(2));
  if (!Number.isFinite(payAmount) || payAmount <= 0) {
    throw new Error('الرجاء إدخال مبلغ صحيح أكبر من صفر.');
  }

  const receiptNo = await generateReceiptNumber();
  const ts = nowISO();
  const notes = (input.notes || '').trim();

  if (input.installment_id !== 'general') {
    const inst = profile.installments.find((i) => i.id === input.installment_id);
    if (!inst) throw new Error('القسط المحدد غير موجود.');
    if (payAmount > inst.remaining_amount + 0.01) {
      throw new Error(`المبلغ يتجاوز الحد الأقصى المتبقي (${inst.remaining_amount} د.ل).`);
    }
    const uuid = generateUUID();
    execute(
      db,
      `INSERT INTO installment_payments (uuid, receipt_no, installment_id, student_id, amount, method, paid_at, notes, created_by, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'مدير النظام', ?)`,
      [uuid, receiptNo, inst.id, profile.student.id, payAmount, input.method, input.paid_at, notes, ts]
    );
    await enqueueAdminSync('installment_payments', uuid, 'CREATE', {
      receipt_no: receiptNo,
      installment_id: inst.id,
      student_id: profile.student.id,
      amount: payAmount,
      method: input.method,
      paid_at: input.paid_at,
      notes,
      updated_at: ts,
    });
  } else {
    // General payment: validate against overall remaining balance
    if (payAmount > profile.summary.remaining + 0.01) {
      throw new Error(`المبلغ يتجاوز الحد الأقصى المتبقي (${profile.summary.remaining} د.ل).`);
    }

    const unpaidInsts = profile.installments.filter((i) => i.remaining_amount > 0.01);
    if (unpaidInsts.length === 0) {
      // Student has no installment schedule yet: create a linked general installment row
      const nextNo =
        (queryOne<{m: number}>(
          db,
          'SELECT COALESCE(MAX(installment_no), 0) AS m FROM installments WHERE student_id = ? AND academic_year_id = ?',
          [profile.student.id, profile.student.academic_year_id]
        )?.m ?? 0) + 1;
      execute(
        db,
        `INSERT INTO installments (student_id, academic_year_id, installment_no, label, amount, paid_amount, due_date, created_by)
         VALUES (?, ?, ?, 'دفعة عامة', ?, 0, ?, 'admin')`,
        [profile.student.id, profile.student.academic_year_id, nextNo, payAmount, input.paid_at]
      );
      const newInstId = queryOne<{id: number}>(db, 'SELECT last_insert_rowid() AS id')?.id ?? 0;
      const uuid = generateUUID();
      execute(
        db,
        `INSERT INTO installment_payments (uuid, receipt_no, installment_id, student_id, amount, method, paid_at, notes, created_by, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'مدير النظام', ?)`,
        [uuid, receiptNo, newInstId, profile.student.id, payAmount, input.method, input.paid_at, notes || 'دفعة عامة', ts]
      );
      await enqueueAdminSync('installment_payments', uuid, 'CREATE', {
        receipt_no: receiptNo,
        installment_id: newInstId,
        student_id: profile.student.id,
        amount: payAmount,
        method: input.method,
        paid_at: input.paid_at,
        notes: notes || 'دفعة عامة',
        updated_at: ts,
      });
    } else {
      // Distribute across oldest unpaid/partial installments so every balance stays reconciled
      let left = payAmount;
      for (const inst of unpaidInsts) {
        if (left <= 0.009) break;
        const alloc = Math.min(left, inst.remaining_amount);
        const allocRounded = Number(alloc.toFixed(2));
        const uuid = generateUUID();
        execute(
          db,
          `INSERT INTO installment_payments (uuid, receipt_no, installment_id, student_id, amount, method, paid_at, notes, created_by, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'مدير النظام', ?)`,
          [uuid, receiptNo, inst.id, profile.student.id, allocRounded, input.method, input.paid_at, notes || 'دفعة عامة', ts]
        );
        await enqueueAdminSync('installment_payments', uuid, 'CREATE', {
          receipt_no: receiptNo,
          installment_id: inst.id,
          student_id: profile.student.id,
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

  await reconcileStudentInstallments(profile.student.id);
  await appendAuditEntry({
    entityType: 'installment_payment',
    entityId: receiptNo,
    action: 'COLLECT',
    summary: `تحصيل دفعة ${payAmount} د.ل (${input.method}) للطالب ${profile.student.full_name} — إيصال ${receiptNo}`,
    sectionLabel: 'الدفعات',
  });
  return receiptNo;
}

export async function updateStudentPayment(input: {
  id: number;
  amount: number;
  method: PaymentMethodType;
  paid_at: string;
  notes: string;
}): Promise<void> {
  await assertDateNotLocked(input.paid_at);
  const db = await getDB();
  const payment = queryOne<{
    id: number;
    uuid: string;
    receipt_no: string;
    installment_id: number;
    student_id: number;
    amount: number;
  }>(db, 'SELECT * FROM installment_payments WHERE id = ?', [input.id]);
  if (!payment) throw new Error('الدفعة غير موجودة.');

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
  if (nextAmount <= 0 || nextAmount > maxAllowed + 0.01) {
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

  await reconcileStudentInstallments(payment.student_id);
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
}

export async function deleteStudentPayment(id: number): Promise<void> {
  const db = await getDB();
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
  await reconcileStudentInstallments(payment.student_id);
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
  execute(
    db,
    'UPDATE students SET documents_json = ?, updated_at = ? WHERE id = ?',
    [json, ts, studentId]
  );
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
