import {useEffect, useState} from 'react';
import {Check, Pencil, Plus, Printer, Receipt, Trash2} from 'lucide-react';
import {deleteExpense, getExpenses, saveExpense} from '../db/repository';
import type {Expense, PaymentMethodType} from '../types';
import {EXPENSE_CATEGORIES, formatCurrencyFixed, getTodayISO, PAYMENT_METHODS} from '../utils/format';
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

export function ExpensesPage({
  refreshKey,
  onNotify,
  onDataChanged,
}: {
  refreshKey: number;
  onNotify: (t: 'success' | 'error', m: string) => void;
  onDataChanged: () => void;
}) {
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Expense | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Expense | null>(null);
  const [printOpen, setPrintOpen] = useState(false);
  const [printVoucher, setPrintVoucher] = useState<Expense | null>(null);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    category: 'إيجار',
    amount: 0,
    payment_method: 'نقدي' as PaymentMethodType,
    expense_date: getTodayISO(),
    description: '',
    notes: '',
  });

  const load = async () => setExpenses(await getExpenses(categoryFilter));

  useEffect(() => {
    void load();
  }, [refreshKey, categoryFilter]);

  const totalExpenses = expenses.reduce((sum, e) => sum + e.amount, 0);

  const openCreate = () => {
    setEditing(null);
    setForm({
      category: 'إيجار',
      amount: 0,
      payment_method: 'نقدي',
      expense_date: getTodayISO(),
      description: '',
      notes: '',
    });
    setModalOpen(true);
  };

  const openEdit = (ex: Expense) => {
    setEditing(ex);
    setForm({
      category: ex.category,
      amount: ex.amount,
      payment_method: (ex.payment_method || 'نقدي') as PaymentMethodType,
      expense_date: ex.expense_date,
      description: ex.description,
      notes: ex.notes,
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    if (form.amount <= 0) {
      onNotify('error', 'الرجاء إدخال مبلغ صحيح أكبر من صفر.');
      return;
    }
    setSaving(true);
    try {
      await saveExpense({id: editing?.id, ...form});
      setModalOpen(false);
      onNotify('success', editing ? 'تم تحديث المصروف.' : 'تم تسجيل المصروف بنجاح.');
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
            className="min-w-[170px] rounded-lg border border-[#D5BBE6] bg-[#FFFDFE] px-3 py-2 text-xs font-semibold"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
          >
            <option value="all">كل الفئات</option>
            {EXPENSE_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <div className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-bold tabular-nums text-red-700">
            <Receipt className="h-3.5 w-3.5" />
            إجمالي المصاريف: {formatCurrencyFixed(totalExpenses)}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button type="button" onClick={() => setPrintOpen(true)} className={secondaryBtnClass}>
            <Printer className="h-4 w-4" />
            طباعة
          </button>
          <button type="button" onClick={openCreate} className={primaryBtnClass}>
            <Plus className="h-4 w-4" />
            مصروف جديد
          </button>
        </div>
      </div>

      <div className="rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] overflow-hidden">
        {expenses.length === 0 ? (
          <div className="p-6">
            <EmptyState title="لا توجد مصاريف مسجلة" />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-sm">
              <thead>
                <tr className="border-b border-[#EBDDF4] bg-[#F3E7FA] text-xs font-bold text-[#4C0585]">
                  <th className="px-4 py-3">الفئة</th>
                  <th className="px-4 py-3">المبلغ</th>
                  <th className="px-4 py-3">طريقة الدفع</th>
                  <th className="px-4 py-3">التاريخ</th>
                  <th className="px-4 py-3">الوصف</th>
                  <th className="no-print px-4 py-3 text-center">إجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFE4F6]">
                {expenses.map((ex) => (
                  <tr key={ex.id} className="hover:bg-[#F6EEFB]/75">
                    <td className="px-4 py-3">
                      <span className="inline-block rounded-md border border-[#EBDDF4] bg-[#FBF7FE] px-2.5 py-0.5 text-xs font-bold text-[#1F0D30]">
                        {ex.category}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-bold tabular-nums text-red-600">
                      {formatCurrencyFixed(ex.amount)}
                    </td>
                    <td className="px-4 py-3 text-xs font-semibold text-[#6E5A7F]">
                      {ex.payment_method || 'نقدي'}
                    </td>
                    <td className="px-4 py-3 tabular-nums text-[#6E5A7F]">
                      <span dir="ltr">{ex.expense_date}</span>
                    </td>
                    <td className="px-4 py-3 text-[#422859]">{ex.description || ex.notes || '-'}</td>
                    <td className="no-print px-4 py-3">
                      <div className="flex items-center justify-center gap-1">
                        <button
                          type="button"
                          title="طباعة سند المصروف"
                          onClick={() => setPrintVoucher(ex)}
                          className="rounded-lg p-1.5 text-[#6E5A7F] hover:bg-[#F3E7FA] hover:text-[#4C0585] cursor-pointer"
                        >
                          <Printer className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEdit(ex)}
                          className="rounded-lg p-1.5 text-[#6E5A7F] hover:bg-[#F3E7FA] hover:text-[#4C0585] cursor-pointer"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(ex)}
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

      <Modal open={modalOpen} title={editing ? 'تعديل مصروف' : 'إضافة مصروف'} onClose={() => setModalOpen(false)}>
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className={labelClass}>الفئة *</label>
              <select
                className={inputClass}
                value={form.category}
                onChange={(e) => setForm({...form, category: e.target.value})}
              >
                {EXPENSE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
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
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className={labelClass}>المبلغ (د.ل) *</label>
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
              <label className={labelClass}>التاريخ *</label>
              <div dir="ltr">
                <input
                  type="date"
                  required
                  className={`${inputClass} text-left tabular-nums`}
                  value={form.expense_date}
                  onChange={(e) => setForm({...form, expense_date: e.target.value})}
                />
              </div>
            </div>
          </div>
          <div>
            <label className={labelClass}>الوصف</label>
            <input
              className={inputClass}
              value={form.description}
              onChange={(e) => setForm({...form, description: e.target.value})}
              placeholder="مثال: فاتورة كهرباء شهر يناير"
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
        title="حذف مصروف"
        message={`هل أنت متأكد من حذف مصروف "${deleteTarget?.category}" بقيمة ${formatCurrencyFixed(deleteTarget?.amount)}؟`}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          try {
            await deleteExpense(deleteTarget.id);
            setDeleteTarget(null);
            onNotify('success', 'تم حذف المصروف.');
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
        title="سجل المصاريف التشغيلية"
        referenceCode={`EXP-${getTodayISO().replace(/-/g, '')}`}
        onClose={() => setPrintOpen(false)}
      >
        <ReportKpiGrid
          items={[
            {label: 'عدد البنود', value: String(expenses.length), tone: 'purple'},
            {label: 'إجمالي المصاريف', value: formatCurrencyFixed(totalExpenses), tone: 'red'},
          ]}
        />
        <ReportCardSection title="تفاصيل المصاريف">
          <ReportDataTable
            headers={['الفئة', 'المبلغ (د.ل)', 'طريقة الدفع', 'التاريخ', 'الوصف / الملاحظات']}
            rows={expenses.map((ex) => [
              ex.category,
              formatCurrencyFixed(ex.amount),
              ex.payment_method || 'نقدي',
              ex.expense_date,
              ex.description || ex.notes || '-',
            ])}
            ltrColumns={[3]}
            centerColumns={[2, 3]}
          />
        </ReportCardSection>
      </PrintPreviewModal>

      <PrintPreviewModal
        open={Boolean(printVoucher)}
        title="سند مصروف"
        referenceCode={printVoucher ? `EXP-${String(printVoucher.id).padStart(4, '0')}` : undefined}
        signatureRightLabel="ختم وتوقيع الإدارة / الحسابات"
        signatureLeftLabel="توقيع المستلم"
        onClose={() => setPrintVoucher(null)}
      >
        {printVoucher && (
          <ReportCardSection title="تفاصيل سند المصروف" avoidBreak>
            <ReportDataTable
              headers={['البند', 'التفاصيل']}
              rows={[
                ['الفئة', printVoucher.category],
                ['المبلغ', formatCurrencyFixed(printVoucher.amount)],
                ['طريقة الدفع', printVoucher.payment_method || 'نقدي'],
                ['التاريخ', printVoucher.expense_date],
                ['الوصف', printVoucher.description || '-'],
                ['ملاحظات', printVoucher.notes || 'لا توجد ملاحظات'],
              ]}
            />
          </ReportCardSection>
        )}
      </PrintPreviewModal>
    </div>
  );
}
