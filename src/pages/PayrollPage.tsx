import {useEffect, useState} from 'react';
import {Banknote, Check, Pencil, Plus, Printer, Trash2} from 'lucide-react';
import {
  deletePayrollPayment,
  getPayrollPayments,
  getStaff,
  getSuggestedPayrollAmount,
  getTeachers,
  savePayrollPayment,
} from '../db/repository';
import type {PaymentMethodType, PayrollPayment, StaffMember, Teacher} from '../types';
import {
  DISBURSEMENT_TYPES,
  formatCurrencyFixed,
  getCurrentMonthISO,
  getTodayISO,
  PAYMENT_METHODS,
} from '../utils/format';
import {
  ConfirmModal,
  EmptyState,
  inputClass,
  labelClass,
  Modal,
  primaryBtnClass,
  secondaryBtnClass,
} from '../components/ui';
import {
  PrintPreviewModal,
  ReportCardSection,
  ReportDataTable,
  ReportKpiGrid,
} from '../components/PrintableReportLayout';

export function PayrollPage({
  refreshKey,
  onNotify,
  onDataChanged,
}: {
  refreshKey: number;
  onNotify: (t: 'success' | 'error', m: string) => void;
  onDataChanged: () => void;
}) {
  const [payments, setPayments] = useState<PayrollPayment[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [filterType, setFilterType] = useState('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<PayrollPayment | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<PayrollPayment | null>(null);
  const [printOpen, setPrintOpen] = useState(false);
  const [printVoucher, setPrintVoucher] = useState<PayrollPayment | null>(null);
  const [suggestedNote, setSuggestedNote] = useState('');
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    person_type: 'teacher' as 'teacher' | 'staff',
    person_id: 0,
    person_name: '',
    disbursement_type: 'راتب شهري',
    payroll_month: getCurrentMonthISO(),
    payment_method: 'نقدي' as PaymentMethodType,
    paid_at: getTodayISO(),
    amount: 0,
    notes: '',
  });

  const load = async () => {
    const [p, t, s] = await Promise.all([
      getPayrollPayments(filterType),
      getTeachers(),
      getStaff(),
    ]);
    setPayments(p);
    setTeachers(t);
    setStaff(s);
  };

  useEffect(() => {
    void load();
  }, [refreshKey, filterType]);

  const totalDisbursed = payments.reduce((sum, p) => sum + p.amount, 0);

  const applySuggestion = async (
    personType: 'teacher' | 'staff',
    personId: number,
    month: string,
    updateAmount: boolean
  ) => {
    if (!personId) {
      setSuggestedNote('');
      return;
    }
    try {
      const suggestion = await getSuggestedPayrollAmount(personType, personId, month);
      setSuggestedNote(suggestion.note);
      if (updateAmount) {
        setForm((prev) => ({...prev, amount: suggestion.amount}));
      }
    } catch {
      setSuggestedNote('');
    }
  };

  const openCreate = () => {
    const first = teachers[0];
    const month = getCurrentMonthISO();
    setEditing(null);
    setSuggestedNote('');
    setForm({
      person_type: 'teacher',
      person_id: first?.id ?? 0,
      person_name: first?.full_name ?? '',
      disbursement_type: 'راتب شهري',
      payroll_month: month,
      payment_method: 'نقدي',
      paid_at: getTodayISO(),
      amount: first?.base_salary ?? 0,
      notes: '',
    });
    setModalOpen(true);
    if (first) {
      void applySuggestion('teacher', first.id, month, true);
    }
  };

  const openEdit = (p: PayrollPayment) => {
    setEditing(p);
    setSuggestedNote('');
    setForm({
      person_type: p.person_type,
      person_id: p.person_id,
      person_name: p.person_name,
      disbursement_type: p.disbursement_type,
      payroll_month: p.payroll_month,
      payment_method: (p.payment_method || 'نقدي') as PaymentMethodType,
      paid_at: p.paid_at,
      amount: p.amount,
      notes: p.notes,
    });
    setModalOpen(true);
    void applySuggestion(p.person_type, p.person_id, p.payroll_month, false);
  };

  const handlePersonChange = (personId: number, type: 'teacher' | 'staff') => {
    const list = type === 'teacher' ? teachers : staff;
    const found = list.find((item) => item.id === personId);
    setForm((prev) => ({
      ...prev,
      person_type: type,
      person_id: personId,
      person_name: found?.full_name ?? '',
    }));
    void applySuggestion(type, personId, form.payroll_month, form.disbursement_type === 'راتب شهري');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    if (!form.person_id) {
      onNotify('error', 'الرجاء اختيار معلم أو موظف مسجل.');
      return;
    }
    if (form.amount <= 0) {
      onNotify('error', 'الرجاء إدخال مبلغ صحيح أكبر من صفر.');
      return;
    }
    setSaving(true);
    try {
      await savePayrollPayment({id: editing?.id, ...form});
      setModalOpen(false);
      onNotify('success', editing ? 'تم تحديث قيد الراتب.' : 'تم صرف الراتب بنجاح.');
      onDataChanged();
      void load();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'الفترة مقفلة أو تعذر الحفظ.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] p-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            className="min-w-[200px] rounded-lg border border-[#D5BBE6] bg-[#FFFDFE] px-3 py-2 text-xs font-semibold"
            value={filterType}
            onChange={(e) => setFilterType(e.target.value)}
          >
            <option value="all">الكل (معلمون وموظفون)</option>
            <option value="teacher">المعلمون</option>
            <option value="staff">الموظفون</option>
          </select>
          <div className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-bold tabular-nums text-amber-900">
            <Banknote className="h-3.5 w-3.5" />
            إجمالي الرواتب المصروفة: {formatCurrencyFixed(totalDisbursed)}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button type="button" onClick={() => setPrintOpen(true)} className={secondaryBtnClass}>
            <Printer className="h-4 w-4" />
            طباعة
          </button>
          <button type="button" onClick={openCreate} className={primaryBtnClass}>
            <Plus className="h-4 w-4" />
            صرف راتب
          </button>
        </div>
      </div>

      <div className="rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] overflow-hidden">
        {payments.length === 0 ? (
          <div className="p-6">
            <EmptyState title="لا توجد رواتب مصروفة" />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-sm">
              <thead>
                <tr className="border-b border-[#EBDDF4] bg-[#F3E7FA] text-xs font-bold text-[#4C0585]">
                  <th className="px-4 py-3">الاسم</th>
                  <th className="px-4 py-3">الفئة</th>
                  <th className="px-4 py-3">النوع</th>
                  <th className="px-4 py-3">طريقة الدفع</th>
                  <th className="px-4 py-3">الشهر</th>
                  <th className="px-4 py-3">المبلغ</th>
                  <th className="px-4 py-3">تاريخ الصرف</th>
                  <th className="no-print px-4 py-3 text-center">إجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFE4F6]">
                {payments.map((p) => (
                  <tr key={p.id} className="hover:bg-[#F6EEFB]/75">
                    <td className="px-4 py-3 font-bold text-[#1F0D30]">{p.person_name}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-block rounded-md border px-2.5 py-0.5 text-xs font-bold ${
                          p.person_type === 'teacher'
                            ? 'border-[#4C0585]/30 bg-[#4C0585]/10 text-[#4C0585]'
                            : 'border-[#D5BBE6] bg-[#FBF7FE] text-[#422859]'
                        }`}
                      >
                        {p.person_type === 'teacher' ? 'معلم' : 'موظف'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-[#422859]">{p.disbursement_type}</td>
                    <td className="px-4 py-3 text-xs font-semibold text-[#6E5A7F]">
                      {p.payment_method || 'نقدي'}
                    </td>
                    <td className="px-4 py-3 tabular-nums text-[#6E5A7F]">
                      <span dir="ltr">{p.payroll_month}</span>
                    </td>
                    <td className="px-4 py-3 font-bold tabular-nums text-[#1F0D30]">
                      {formatCurrencyFixed(p.amount)}
                    </td>
                    <td className="px-4 py-3 tabular-nums text-[#6E5A7F]">
                      <span dir="ltr">{p.paid_at}</span>
                    </td>
                    <td className="no-print px-4 py-3">
                      <div className="flex items-center justify-center gap-1">
                        <button
                          type="button"
                          title="طباعة سند الصرف"
                          onClick={() => setPrintVoucher(p)}
                          className="rounded-lg p-1.5 text-[#6E5A7F] hover:bg-[#F3E7FA] hover:text-[#4C0585] cursor-pointer"
                        >
                          <Printer className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEdit(p)}
                          className="rounded-lg p-1.5 text-[#6E5A7F] hover:bg-[#F3E7FA] hover:text-[#4C0585] cursor-pointer"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(p)}
                          className="rounded-lg p-1.5 text-[#6E5A7F] hover:bg-red-50 hover:text-red-600 cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" />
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

      <Modal open={modalOpen} title={editing ? 'تعديل قيد راتب' : 'صرف راتب'} onClose={() => setModalOpen(false)}>
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className={labelClass}>الفئة *</label>
              <select
                className={inputClass}
                value={form.person_type}
                onChange={(e) => {
                  const nextType = e.target.value as 'teacher' | 'staff';
                  const list = nextType === 'teacher' ? teachers : staff;
                  if (list[0]) {
                    handlePersonChange(list[0].id, nextType);
                  } else {
                    setSuggestedNote('');
                    setForm((prev) => ({...prev, person_type: nextType, person_id: 0, person_name: '', amount: 0}));
                  }
                }}
              >
                <option value="teacher">معلم</option>
                <option value="staff">موظف</option>
              </select>
            </div>
            <div>
              <label className={labelClass}>المعلم / الموظف *</label>
              <select
                className={inputClass}
                value={form.person_id}
                onChange={(e) => handlePersonChange(Number(e.target.value), form.person_type)}
              >
                <option value={0}>-- اختر --</option>
                {(form.person_type === 'teacher' ? teachers : staff).map((person) => (
                  <option key={person.id} value={person.id}>
                    {person.full_name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>نوع الصرف *</label>
              <select
                className={inputClass}
                value={form.disbursement_type}
                onChange={(e) => setForm({...form, disbursement_type: e.target.value})}
              >
                {DISBURSEMENT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>طريقة الدفع *</label>
              <select
                className={inputClass}
                value={form.payment_method}
                onChange={(e) => setForm({...form, payment_method: e.target.value as PaymentMethodType})}
              >
                {PAYMENT_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>الشهر *</label>
              <div dir="ltr">
                <input
                  type="month"
                  required
                  className={`${inputClass} text-left tabular-nums`}
                  value={form.payroll_month}
                  onChange={(e) => {
                    const nextMonth = e.target.value;
                    setForm((prev) => ({...prev, payroll_month: nextMonth}));
                    if (form.person_id) {
                      void applySuggestion(
                        form.person_type,
                        form.person_id,
                        nextMonth,
                        !editing && form.disbursement_type === 'راتب شهري'
                      );
                    }
                  }}
                />
              </div>
            </div>
            <div>
              <label className={labelClass}>تاريخ الصرف *</label>
              <div dir="ltr">
                <input
                  type="date"
                  required
                  className={`${inputClass} text-left tabular-nums`}
                  value={form.paid_at}
                  onChange={(e) => setForm({...form, paid_at: e.target.value})}
                />
              </div>
            </div>
          </div>
          <div>
            <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-bold text-[#422859]">المبلغ (د.ل) *</label>
              {suggestedNote && (
                <span className="rounded-md bg-[#F3E7FA] px-2 py-0.5 text-[11px] font-bold text-[#4C0585]">
                  {suggestedNote}
                </span>
              )}
            </div>
            <input
              type="number"
              required
              min={0.01}
              step="any"
              className={`${inputClass} tabular-nums`}
              value={form.amount || ''}
              onChange={(e) => setForm({...form, amount: Number(e.target.value)})}
            />
          </div>
          <div>
            <label className={labelClass}>ملاحظات</label>
            <input
              className={inputClass}
              value={form.notes}
              onChange={(e) => setForm({...form, notes: e.target.value})}
            />
          </div>
          <div className="flex items-center justify-end gap-3 border-t border-[#EBDDF4] pt-4">
            <button type="button" onClick={() => setModalOpen(false)} className={secondaryBtnClass} disabled={saving}>
              إلغاء
            </button>
            <button type="submit" className={primaryBtnClass} disabled={saving}>
              <Check className="h-4 w-4" />
              {saving ? 'جاري الحفظ...' : 'حفظ'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="حذف قيد راتب"
        message={`هل أنت متأكد من حذف راتب "${deleteTarget?.person_name}"؟`}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          try {
            await deletePayrollPayment(deleteTarget.id);
            setDeleteTarget(null);
            onNotify('success', 'تم حذف قيد الراتب.');
            onDataChanged();
            void load();
          } catch (err) {
            onNotify('error', err instanceof Error ? err.message : 'الفترة مقفلة.');
            setDeleteTarget(null);
          }
        }}
      />
      <PrintPreviewModal
        open={printOpen}
        title="كشف الرواتب المصروفة"
        orientation="landscape"
        referenceCode={`PAY-${getTodayISO().replace(/-/g, '')}`}
        onClose={() => setPrintOpen(false)}
      >
        <ReportKpiGrid
          items={[
            {label: 'عدد القيود', value: String(payments.length), tone: 'purple'},
            {label: 'إجمالي المصروف', value: formatCurrencyFixed(totalDisbursed), tone: 'amber'},
          ]}
        />
        <ReportCardSection title="سجل الرواتب">
          <ReportDataTable
            headers={['الاسم', 'الفئة', 'النوع', 'طريقة الدفع', 'الشهر', 'المبلغ (د.ل)', 'تاريخ الصرف', 'ملاحظات']}
            rows={payments.map((p) => [
              p.person_name,
              p.person_type === 'teacher' ? 'معلم' : 'موظف',
              p.disbursement_type,
              p.payment_method || 'نقدي',
              p.payroll_month,
              formatCurrencyFixed(p.amount),
              p.paid_at,
              p.notes || '-',
            ])}
            ltrColumns={[4, 6]}
            centerColumns={[1, 3, 4, 6]}
          />
        </ReportCardSection>
      </PrintPreviewModal>

      <PrintPreviewModal
        open={Boolean(printVoucher)}
        title="سند صرف راتب"
        subtitle={printVoucher ? printVoucher.person_name : ''}
        periodLabel={printVoucher?.payroll_month}
        referenceCode={printVoucher ? `PAY-${String(printVoucher.id).padStart(4, '0')}` : undefined}
        signatureRightLabel="ختم وتوقيع الإدارة / الحسابات"
        signatureLeftLabel="توقيع المستلم"
        onClose={() => setPrintVoucher(null)}
      >
        {printVoucher && (
          <ReportCardSection title="تفاصيل سند الصرف" avoidBreak>
            <ReportDataTable
              headers={['البند', 'التفاصيل']}
              rows={[
                ['اسم المستفيد', printVoucher.person_name],
                ['الفئة', printVoucher.person_type === 'teacher' ? 'معلم' : 'موظف'],
                ['نوع الصرف', printVoucher.disbursement_type],
                ['طريقة الدفع', printVoucher.payment_method || 'نقدي'],
                ['الشهر', printVoucher.payroll_month],
                ['المبلغ المصروف', formatCurrencyFixed(printVoucher.amount)],
                ['تاريخ الصرف', printVoucher.paid_at],
                ['ملاحظات', printVoucher.notes || 'لا توجد ملاحظات'],
              ]}
            />
          </ReportCardSection>
        )}
      </PrintPreviewModal>
    </div>
  );
}
