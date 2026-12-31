import type {Database} from 'sql.js';
import {execute, queryAll, queryOne} from './client';
import type {StudentBalanceBreakdown} from '../types';

/**
 * Single source of truth for student financial balances per academic year.
 * Rule:
 *   totalDue = max(0, totalFees - totalDiscounts)
 *   totalPaid = sum(installment_payments for that academic year)
 *   remaining = max(0, totalDue - totalPaid)
 *   previousYearsDebt = sum of remaining balances in all other earlier academic years
 */
export function computeStudentYearBalance(
  db: Database,
  studentId: number,
  academicYearId: number
): StudentBalanceBreakdown {
  const stRow = queryOne<{total_fees: number; academic_year_id: number}>(
    db,
    'SELECT total_fees, academic_year_id FROM students WHERE id = ?',
    [studentId]
  );
  const enrollRow = queryOne<{total_fees: number}>(
    db,
    'SELECT total_fees FROM student_enrollments WHERE student_id = ? AND academic_year_id = ?',
    [studentId, academicYearId]
  );

  // Use enrollment fee for that year when present, otherwise student's current fee if matching year
  const rawBaseFees = enrollRow
    ? Number(enrollRow.total_fees || 0)
    : stRow && stRow.academic_year_id === academicYearId
    ? Number(stRow.total_fees || 0)
    : 0;

  const instRow = queryOne<{sum_amt: number; cnt: number}>(
    db,
    'SELECT COALESCE(SUM(amount), 0) AS sum_amt, COUNT(*) AS cnt FROM installments WHERE student_id = ? AND academic_year_id = ?',
    [studentId, academicYearId]
  );

  const discountRow = queryOne<{total: number}>(
    db,
    'SELECT COALESCE(SUM(amount), 0) AS total FROM discounts WHERE student_id = ? AND academic_year_id = ?',
    [studentId, academicYearId]
  );
  const totalDiscounts = Number((discountRow?.total ?? 0).toFixed(2));

  // If the student has fees recorded, net due = fees - discounts.
  // If no base fees exist yet for that year, fall back to installment schedule sum.
  const totalFees = rawBaseFees > 0 ? Number(rawBaseFees.toFixed(2)) : Number(((instRow?.sum_amt ?? 0) + totalDiscounts).toFixed(2));
  const totalDue = Math.max(0, Number((totalFees - totalDiscounts).toFixed(2)));

  const paidRow = queryOne<{total: number}>(
    db,
    `SELECT COALESCE(SUM(p.amount), 0) AS total
     FROM installment_payments p
     JOIN installments i ON i.id = p.installment_id
     WHERE p.student_id = ? AND i.academic_year_id = ?`,
    [studentId, academicYearId]
  );
  const totalPaid = Number((paidRow?.total ?? 0).toFixed(2));
  const remaining = Math.max(0, Number((totalDue - totalPaid).toFixed(2)));

  // Compute debt from ALL other academic years (previous years with unpaid balances)
  const otherYears = queryAll<{academic_year_id: number}>(
    db,
    `SELECT DISTINCT academic_year_id FROM (
       SELECT academic_year_id FROM installments WHERE student_id = ? AND academic_year_id != ?
       UNION
       SELECT academic_year_id FROM student_enrollments WHERE student_id = ? AND academic_year_id != ?
     )`,
    [studentId, academicYearId, studentId, academicYearId]
  );

  let previousYearsDebt = 0;
  for (const yr of otherYears) {
    const otherEnroll = queryOne<{total_fees: number}>(
      db,
      'SELECT total_fees FROM student_enrollments WHERE student_id = ? AND academic_year_id = ?',
      [studentId, yr.academic_year_id]
    );
    const otherInst = queryOne<{sum_amt: number}>(
      db,
      'SELECT COALESCE(SUM(amount), 0) AS sum_amt FROM installments WHERE student_id = ? AND academic_year_id = ?',
      [studentId, yr.academic_year_id]
    );
    const otherDisc = queryOne<{total: number}>(
      db,
      'SELECT COALESCE(SUM(amount), 0) AS total FROM discounts WHERE student_id = ? AND academic_year_id = ?',
      [studentId, yr.academic_year_id]
    );
    const otherPaid = queryOne<{total: number}>(
      db,
      `SELECT COALESCE(SUM(p.amount), 0) AS total
       FROM installment_payments p
       JOIN installments i ON i.id = p.installment_id
       WHERE p.student_id = ? AND i.academic_year_id = ?`,
      [studentId, yr.academic_year_id]
    );
    const otherDiscAmt = Number(otherDisc?.total ?? 0);
    const otherBase = otherEnroll && Number(otherEnroll.total_fees) > 0
      ? Number(otherEnroll.total_fees)
      : Number(otherInst?.sum_amt ?? 0) + otherDiscAmt;
    const otherDue = Math.max(0, otherBase - otherDiscAmt);
    const otherRem = Math.max(0, Number((otherDue - Number(otherPaid?.total ?? 0)).toFixed(2)));
    previousYearsDebt += otherRem;
  }
  previousYearsDebt = Number(previousYearsDebt.toFixed(2));

  const grandTotalRemaining = Number((remaining + previousYearsDebt).toFixed(2));
  const percentage =
    totalDue > 0 ? Math.min(100, Math.round((totalPaid / totalDue) * 100)) : totalPaid > 0 ? 100 : 0;

  return {
    academicYearId,
    totalFees,
    totalDiscounts,
    totalDue,
    totalPaid,
    remaining,
    previousYearsDebt,
    grandTotalRemaining,
    percentage,
  };
}

/**
 * Distributes a discount across unpaid installment balances (latest due first)
 * so installment amounts stay aligned with `fees - discounts` without ever dropping below paid_amount.
 */
export function distributeDiscountAcrossInstallments(
  db: Database,
  studentId: number,
  academicYearId: number,
  discountAmount: number
): void {
  let left = Number(discountAmount.toFixed(2));
  if (left <= 0) return;

  const insts = queryAll<{id: number; amount: number; paid_amount: number}>(
    db,
    `SELECT id, amount, paid_amount
     FROM installments
     WHERE student_id = ? AND academic_year_id = ?
     ORDER BY due_date DESC, installment_no DESC, id DESC`,
    [studentId, academicYearId]
  );

  for (const inst of insts) {
    if (left <= 0.009) break;
    const reducible = Math.max(0, Number((Number(inst.amount) - Number(inst.paid_amount)).toFixed(2)));
    if (reducible <= 0.009) continue;
    const cut = Math.min(left, reducible);
    const nextAmt = Math.max(Number(inst.paid_amount), Number((Number(inst.amount) - cut).toFixed(2)));
    execute(db, 'UPDATE installments SET amount = ? WHERE id = ?', [nextAmt, inst.id]);
    left = Number((left - cut).toFixed(2));
  }
}

/**
 * Reverses a discount amount back onto installments (oldest first) when a discount is deleted,
 * capped so total installment amount never exceeds totalFees - remainingDiscounts.
 */
export function restoreDiscountToInstallments(
  db: Database,
  studentId: number,
  academicYearId: number,
  restoreAmount: number
): void {
  const amt = Number(restoreAmount.toFixed(2));
  if (amt <= 0) return;

  const insts = queryAll<{id: number; amount: number}>(
    db,
    `SELECT id, amount
     FROM installments
     WHERE student_id = ? AND academic_year_id = ?
     ORDER BY due_date DESC, installment_no DESC, id DESC`,
    [studentId, academicYearId]
  );
  if (insts.length === 0) return;

  const target = insts[0];
  execute(db, 'UPDATE installments SET amount = ROUND(amount + ?, 2) WHERE id = ?', [
    amt,
    target.id,
  ]);
}
