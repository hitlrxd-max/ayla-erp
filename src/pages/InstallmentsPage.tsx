import {useEffect, useState} from 'react';
import {Calendar, Check, DollarSign, FileText} from 'lucide-react';
import {
  generateInstallmentsIdempotent,
  getCurrentAcademicYear,
  getGrades,
  getInstallments,
  recordInstallmentPayment,
} from '../db/repository';
import type {Grade, Installment, InstallmentPayment} from '../types';
import {formatCurrencyFixed, getTodayISO, PAYMENT_METHODS} from '../utils/format';
import {
  EmptyState,
  inputClass,
  labelClass,
  Modal,
  primaryBtnClass,
  secondaryBtnClass,
} from '../components/ui';
import {TuitionInvoiceModal} from '../components/TuitionInvoiceModal';

export function InstallmentsPage({
  refreshKey,
  onNotify,
  onDataChanged,
}: {
  refreshKey: number;
  onNotify: (t: 'success' | 'error', m: string) => void;
  onDataChanged: () => void;
}) {
  const [grades, setGrades] = useState<Grade[]>([]);
  const [installments, setInstallments] = useState<Installment[]>([]);
  const [gradeFilter, setGradeFilter] = useState<number | ''>('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [yearId, setYearId] = useState<number>(0);

  const [genOpen, setGenOpen] = useState(false);
  const [genForm, setGenForm] = useState({
    grade_id: '' as number | '',
    count: 3,
    first_due_date: getTodayISO(),
    interval_months: 1,
  });

  const [payTarget, setPayTarget] = useState<Installment | null>(null);
  const [invoiceStudentId, setInvoiceStudentId] = useState<number | null>(null);
  const [payForm, setPayForm] = useState({
    amount: 0,
    method: 'نقدي' as InstallmentPayment['method'],
    paid_at: getTodayISO(),
    notes: '',
  });

  const load = async () => {
    const [y, g, inst] = await Promise.all([
      getCurrentAcademicYear(),
      getGrades(),
      getInstallments({
        gradeId: gradeFilter ? Number(gradeFilter) : undefined,
        status: statusFilter,
      }),
    ]);
    setYearId(y?.id ?? 0);
    setGrades(g);
    setInstallments(inst);
  };

  useEffect(() => {
    void load();
  }, [refreshKey, gradeFilter, statusFilter]);

  const totalCollected = installments.reduce((sum, i) => sum + i.paid_amount, 0);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!yearId) {
      onNotify('error', 'الرجاء إضافة سنة دراسية وتفعيلها أولاً.');
      return;
    }
    const res = await generateInstallmentsIdempotent({
      yearId,
      gradeId: genForm.grade_id ? Number(genForm.grade_id) : undefined,
      count: Number(genForm.count),
      firstDueDate: genForm.first_due_date,
      intervalMonths: Number(genForm.interval_months),
    });
    setGenOpen(false);
    onNotify(
      'success',
      `تم إنشاء ${res.createdCount} قسطاً (تم تخطي ${res.skippedStudents} طالب لديهم أقساط مسبقة دون تكرار).`
    );
    onDataChanged();
    void load();
  };

  const openPay = (inst: Installment) => {
    setPayTarget(inst);
    setPayForm({
      amount: inst.remaining_amount,
      method: 'نقدي',
      paid_at: getTodayISO(),
      notes: '',
    });
  };

  const handleCollect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payTarget) return;
    try {
      await recordInstallmentPayment({
        installment_id: payTarget.id,
        amount: payForm.amount,
        method: payForm.method,
        paid_at: payForm.paid_at,
        notes: payForm.notes,
      });
      setPayTarget(null);
      onNotify('success', `تم تحصيل ${formatCurrencyFixed(payForm.amount)} بنجاح.`);
      onDataChanged();
      void load();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'تعذر تسجيل الدفعة.');
    }
  };

  const statusBadge = (status: Installment['status']) => {
    if (status === 'مدفوع') return 'border-emerald-200 bg-emerald-50 text-emerald-700';
    if (status === 'متأخر') return 'border-red-200 bg-red-50 text-red-700';
    if (status === 'جزئي') return 'border-amber-200 bg-amber-50 text-amber-800';
    return 'border-[#D5BBE6] bg-[#FBF7FE] text-[#6E5A7F]';
  };

  return (
    <div className="space-y-4">
      {/* Control Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] p-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            className="rounded-lg border border-[#D5BBE6] bg-[#FFFDFE] px-3 py-2 text-xs font-semibold"
            value={gradeFilter}
            onChange={(e) => setGradeFilter(e.target.value ? Number(e.target.value) : '')}
          >
            <option value="">كل الصفوف</option>
            {grades.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>

          <select
            className="rounded-lg border border-[#D5BBE6] bg-[#FFFDFE] px-3 py-2 text-xs font-semibold"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="all">كل الحالات</option>
            <option value="متأخر">متأخر</option>
            <option value="غير مدفوع">غير مدفوع</option>
            <option value="جزئي">جزئي</option>
            <option value="مدفوع">مدفوع</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold tabular-nums text-emerald-700">
            <DollarSign className="h-3.5 w-3.5" />
            إجمالي المحصل: {formatCurrencyFixed(totalCollected)}
          </div>
          <button type="button" onClick={() => setGenOpen(true)} className={primaryBtnClass}>
            <Calendar className="h-4 w-4" />
            توليد أقساط السنة
          </button>
        </div>
      </div>

      {/* Table Card */}
      <div className="rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] overflow-hidden">
        <div className="flex items-center justify-between border-b border-[#EBDDF4] px-5 py-3.5">
          <div className="flex items-center gap-2 font-bold text-[#1F0D30]">
            <Calendar className="h-4.5 w-4.5 text-[#4C0585]" />
            <span>جدول الأقساط</span>
          </div>
          <span className="text-xs font-semibold tabular-nums text-[#6E5A7F]">
            {installments.length} قسط
          </span>
        </div>

        {installments.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title="لا توجد أقساط مطابقة"
              description="اضغط على «توليد أقساط السنة» لتقسيم رسوم الطلاب تلقائياً دون تكرار."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-sm">
              <thead>
                <tr className="border-b border-[#EBDDF4] bg-[#F3E7FA] text-xs font-bold text-[#4C0585]">
                  <th className="px-4 py-3">الطالب</th>
                  <th className="px-4 py-3">القسط</th>
                  <th className="px-4 py-3">المبلغ</th>
                  <th className="px-4 py-3">المدفوع</th>
                  <th className="px-4 py-3">المتبقي</th>
                  <th className="px-4 py-3">الاستحقاق</th>
                  <th className="px-4 py-3">الحالة</th>
                  <th className="px-4 py-3 text-center">تحصيل</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFE4F6]">
                {installments.map((inst) => (
                  <tr key={inst.id} className="hover:bg-[#F6EEFB]/75">
                    <td className="px-4 py-3 font-bold text-[#1F0D30]">{inst.student_name}</td>
                    <td className="px-4 py-3 text-[#6E5A7F]">{inst.label}</td>
                    <td className="px-4 py-3 font-semibold tabular-nums">{formatCurrencyFixed(inst.amount)}</td>
                    <td className="px-4 py-3 font-bold tabular-nums text-emerald-700">
                      {formatCurrencyFixed(inst.paid_amount)}
                    </td>
                    <td className="px-4 py-3 font-bold tabular-nums text-red-600">
                      {formatCurrencyFixed(inst.remaining_amount)}
                    </td>
                    <td className="px-4 py-3 tabular-nums text-[#6E5A7F]">{inst.due_date}</td>
                    <td className="px-4 py-3">
                      <span className={`inline-block rounded-md border px-2.5 py-0.5 text-xs font-bold ${statusBadge(inst.status)}`}>
                        {inst.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <div className="inline-flex items-center justify-center gap-1.5">
                        {inst.remaining_amount > 0.01 ? (
                          <button
                            type="button"
                            onClick={() => openPay(inst)}
                            title="تحصيل دفعة"
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#D5BBE6] bg-[#F3E7FA] text-[#4C0585] transition hover:bg-[#4C0585] hover:text-[#FFFDFE] cursor-pointer"
                          >
                            <DollarSign className="h-4 w-4" />
                          </button>
                        ) : (
                          <Check className="h-4 w-4 text-emerald-600" />
                        )}
                        <button
                          type="button"
                          onClick={() => setInvoiceStudentId(inst.student_id)}
                          title="فاتورة الرسوم"
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#EBDDF4] bg-[#FFFDFE] text-[#6E5A7F] transition hover:bg-[#F3E7FA] hover:text-[#4C0585] cursor-pointer"
                        >
                          <FileText className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Generate Installments Modal */}
      <Modal open={genOpen} title="توليد أقساط السنة" onClose={() => setGenOpen(false)} maxWidth="max-w-lg">
        <form onSubmit={handleGenerate} className="space-y-4">
          <p className="rounded-lg border border-[#EBDDF4] bg-[#FBF7FE] p-3 text-xs leading-relaxed text-[#422859]">
            يُقسم إجمالي رسوم كل طالب على عدد الأقساط. الطالب الذي له أقساط في هذه السنة يُترك كما هو، فتشغيلها مرتين لا يكرر شيئاً.
          </p>
          <div>
            <label className={labelClass}>الصف</label>
            <select
              className={inputClass}
              value={genForm.grade_id}
              onChange={(e) => setGenForm({...genForm, grade_id: e.target.value ? Number(e.target.value) : ''})}
            >
              <option value="">كل الصفوف</option>
              {grades.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className={labelClass}>عدد الأقساط</label>
              <select
                className={inputClass}
                value={genForm.count}
                onChange={(e) => setGenForm({...genForm, count: Number(e.target.value)})}
              >
                {[1, 2, 3, 4, 6, 9, 10, 12].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>استحقاق الأول</label>
              <div dir="ltr">
                <input
                  type="date"
                  required
                  className={`${inputClass} text-left tabular-nums`}
                  value={genForm.first_due_date}
                  onChange={(e) => setGenForm({...genForm, first_due_date: e.target.value})}
                />
              </div>
            </div>
            <div>
              <label className={labelClass}>كل (شهر)</label>
              <select
                className={inputClass}
                value={genForm.interval_months}
                onChange={(e) => setGenForm({...genForm, interval_months: Number(e.target.value)})}
              >
                {[1, 2, 3, 4].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="flex items-center justify-end gap-3 border-t border-[#EBDDF4] pt-4">
            <button type="button" onClick={() => setGenOpen(false)} className={secondaryBtnClass}>
              إلغاء
            </button>
            <button type="submit" className={primaryBtnClass}>
              إنشاء الأقساط
            </button>
          </div>
        </form>
      </Modal>

      {/* Collect Payment Modal */}
      <Modal
        open={Boolean(payTarget)}
        title="تحصيل دفعة قسط"
        subtitle={payTarget ? `${payTarget.student_name} — ${payTarget.label}` : ''}
        onClose={() => setPayTarget(null)}
        maxWidth="max-w-md"
      >
        {payTarget && (
          <form onSubmit={handleCollect} className="space-y-4">
            <div className="flex justify-between rounded-lg bg-[#FBF7FE] px-3 py-2 text-xs">
              <span className="text-[#6E5A7F]">المتبقي المستحق:</span>
              <span className="font-bold tabular-nums text-red-600">
                {formatCurrencyFixed(payTarget.remaining_amount)}
              </span>
            </div>
            <div>
              <label className={labelClass}>المبلغ المحصل (د.ل) *</label>
              <input
                type="number"
                required
                min={1}
                max={payTarget.remaining_amount}
                step="any"
                className={`${inputClass} tabular-nums`}
                value={payForm.amount}
                onChange={(e) => setPayForm({...payForm, amount: Number(e.target.value)})}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={labelClass}>طريقة الدفع</label>
                <select
                  className={inputClass}
                  value={payForm.method}
                  onChange={(e) => setPayForm({...payForm, method: e.target.value as InstallmentPayment['method']})}
                >
                  {PAYMENT_METHODS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelClass}>التاريخ</label>
                <div dir="ltr">
                  <input
                    type="date"
                    required
                    className={`${inputClass} text-left tabular-nums`}
                    value={payForm.paid_at}
                    onChange={(e) => setPayForm({...payForm, paid_at: e.target.value})}
                  />
                </div>
              </div>
            </div>
            <div>
              <label className={labelClass}>ملاحظات</label>
              <input
                className={inputClass}
                value={payForm.notes}
                onChange={(e) => setPayForm({...payForm, notes: e.target.value})}
                placeholder="رقم إيصال أو ملاحظة اختيارية"
              />
            </div>
            <div className="flex items-center justify-end gap-3 border-t border-[#EBDDF4] pt-4">
              <button type="button" onClick={() => setPayTarget(null)} className={secondaryBtnClass}>
                إلغاء
              </button>
              <button type="submit" className={primaryBtnClass}>
                <Check className="h-4 w-4" />
                تسجيل التحصيل
              </button>
            </div>
          </form>
        )}
      </Modal>
      <TuitionInvoiceModal
        open={invoiceStudentId !== null}
        studentId={invoiceStudentId}
        onClose={() => setInvoiceStudentId(null)}
        onNotify={onNotify}
        onDataChanged={() => {
          onDataChanged();
          void load();
        }}
      />
    </div>
  );
}
