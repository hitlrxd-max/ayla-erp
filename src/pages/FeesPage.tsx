import {useEffect, useState} from 'react';
import {Check, Pencil, Plus, Trash2} from 'lucide-react';
import {
  applyFeeToUnpaidStudents,
  deleteFee,
  getAcademicYears,
  getFees,
  getGrades,
  saveFee,
} from '../db/repository';
import type {AcademicYear, Fee, Grade} from '../types';
import {formatCurrencyFixed} from '../utils/format';
import {
  ConfirmModal,
  EmptyState,
  inputClass,
  labelClass,
  Modal,
  primaryBtnClass,
  secondaryBtnClass,
} from '../components/ui';

export function FeesPage({
  refreshKey,
  onNotify,
  onDataChanged,
}: {
  refreshKey: number;
  onNotify: (t: 'success' | 'error', m: string) => void;
  onDataChanged: () => void;
}) {
  const [fees, setFees] = useState<Fee[]>([]);
  const [grades, setGrades] = useState<Grade[]>([]);
  const [years, setYears] = useState<AcademicYear[]>([]);
  const [gradeFilter, setGradeFilter] = useState<number | ''>('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Fee | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Fee | null>(null);
  const [saving, setSaving] = useState(false);
  const [propagatePrompt, setPropagatePrompt] = useState<{
    gradeId: number;
    yearId: number;
    amount: number;
    count: number;
    gradeName: string;
  } | null>(null);

  const [form, setForm] = useState({
    grade_id: 0,
    academic_year_id: 0,
    amount: 0,
    fee_type: 'رسوم دراسية',
  });

  const load = async () => {
    const [g, y, f] = await Promise.all([
      getGrades(),
      getAcademicYears(),
      getFees({gradeId: gradeFilter ? Number(gradeFilter) : undefined}),
    ]);
    setGrades(g);
    setYears(y);
    setFees(f);
  };

  useEffect(() => {
    void load();
  }, [refreshKey, gradeFilter]);

  const openCreate = () => {
    setEditing(null);
    setForm({
      grade_id: grades[0]?.id ?? 0,
      academic_year_id: years.find((y) => y.is_current)?.id ?? years[0]?.id ?? 0,
      amount: 0,
      fee_type: 'رسوم دراسية',
    });
    setModalOpen(true);
  };

  const openEdit = (f: Fee) => {
    setEditing(f);
    setForm({
      grade_id: f.grade_id,
      academic_year_id: f.academic_year_id,
      amount: f.amount,
      fee_type: f.fee_type,
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    if (!form.grade_id || !form.academic_year_id) {
      onNotify('error', 'الرجاء إضافة الصفوف والسنة الدراسية أولاً.');
      return;
    }
    if (form.amount <= 0) {
      onNotify('error', 'الرجاء إدخال قيمة صحيحة أكبر من صفر.');
      return;
    }
    setSaving(true);
    try {
      const res = await saveFee({id: editing?.id, ...form});
      setModalOpen(false);
      onNotify('success', editing ? 'تم تحديث الرسوم.' : 'تمت إضافة الرسوم بنجاح.');
      onDataChanged();
      void load();
      if (res.unpaidStudentsCount > 0) {
        const gradeName = grades.find((g) => g.id === form.grade_id)?.name ?? 'الصف';
        setPropagatePrompt({
          gradeId: form.grade_id,
          yearId: form.academic_year_id,
          amount: form.amount,
          count: res.unpaidStudentsCount,
          gradeName,
        });
      }
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'تعذر حفظ الرسوم.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] p-4">
        <select
          value={gradeFilter}
          onChange={(e) => setGradeFilter(e.target.value ? Number(e.target.value) : '')}
          className="min-w-[180px] rounded-lg border border-[#D5BBE6] bg-[#FFFDFE] px-3 py-2 text-xs font-semibold text-[#422859] focus:border-[#4C0585] focus:outline-none"
        >
          <option value="">كل الصفوف</option>
          {grades.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </select>
        <button type="button" onClick={openCreate} className={primaryBtnClass}>
          <Plus className="h-4 w-4" />
          إضافة رسوم
        </button>
      </div>

      <div className="rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] overflow-hidden">
        {fees.length === 0 ? (
          <div className="p-6">
            <EmptyState title="لا توجد رسوم مسجلة" action={<button type="button" onClick={openCreate} className={primaryBtnClass}>إضافة رسوم</button>} />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-sm">
              <thead>
                <tr className="border-b border-[#EBDDF4] bg-[#F3E7FA] text-xs font-bold text-[#4C0585]">
                  <th className="px-4 py-3">الصف</th>
                  <th className="px-4 py-3">السنة</th>
                  <th className="px-4 py-3">القيمة</th>
                  <th className="px-4 py-3">النوع</th>
                  <th className="px-4 py-3 text-center">إجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFE4F6]">
                {fees.map((f) => (
                  <tr key={f.id} className="hover:bg-[#F6EEFB]/75">
                    <td className="px-4 py-3 font-bold text-[#1F0D30]">{f.grade_name}</td>
                    <td className="px-4 py-3 tabular-nums text-[#6E5A7F]">{f.academic_year_name}</td>
                    <td className="px-4 py-3 font-bold tabular-nums text-[#4C0585]">
                      {formatCurrencyFixed(f.amount)}
                    </td>
                    <td className="px-4 py-3 text-[#422859]">{f.fee_type}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEdit(f)}
                          className="rounded-lg p-1.5 text-[#6E5A7F] hover:bg-[#F3E7FA] hover:text-[#4C0585] cursor-pointer"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(f)}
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

      <Modal open={modalOpen} title={editing ? 'تعديل رسوم' : 'إضافة رسوم'} onClose={() => setModalOpen(false)}>
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className={labelClass}>الصف *</label>
              <select
                className={inputClass}
                value={form.grade_id}
                onChange={(e) => setForm({...form, grade_id: Number(e.target.value)})}
              >
                {grades.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>السنة *</label>
              <select
                className={inputClass}
                value={form.academic_year_id}
                onChange={(e) => setForm({...form, academic_year_id: Number(e.target.value)})}
              >
                {years.map((y) => (
                  <option key={y.id} value={y.id}>
                    {y.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>القيمة (د.ل) *</label>
              <input
                type="number"
                required
                min={1}
                step="any"
                className={`${inputClass} tabular-nums`}
                value={form.amount || ''}
                onChange={(e) => setForm({...form, amount: Number(e.target.value)})}
              />
            </div>
            <div>
              <label className={labelClass}>النوع</label>
              <input
                className={inputClass}
                value={form.fee_type}
                onChange={(e) => setForm({...form, fee_type: e.target.value})}
              />
            </div>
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
        title="حذف الرسوم"
        message={`هل أنت متأكد من حذف رسوم صف "${deleteTarget?.grade_name}"؟`}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          try {
            await deleteFee(deleteTarget.id);
            setDeleteTarget(null);
            onNotify('success', 'تم حذف الرسوم.');
            onDataChanged();
            void load();
          } catch (err) {
            setDeleteTarget(null);
            onNotify('error', err instanceof Error ? err.message : 'تعذر حذف الرسوم.');
          }
        }}
      />

      <ConfirmModal
        open={Boolean(propagatePrompt)}
        title="تطبيق الرسم الجديد على الطلاب غير المسددين"
        message={`يوجد ${propagatePrompt?.count ?? 0} طالب في صف "${propagatePrompt?.gradeName}" لم يسددوا أي دفعة في هذه السنة. هل تريد تحديث رسومهم إلى ${formatCurrencyFixed(propagatePrompt?.amount)}؟`}
        confirmLabel="نعم، طبّق التعديل"
        onCancel={() => setPropagatePrompt(null)}
        onConfirm={async () => {
          if (!propagatePrompt) return;
          try {
            const updated = await applyFeeToUnpaidStudents(
              propagatePrompt.gradeId,
              propagatePrompt.yearId,
              propagatePrompt.amount
            );
            setPropagatePrompt(null);
            onNotify('success', `تم تحديث الرسوم لـ ${updated} طالب غير مسدد.`);
            onDataChanged();
            void load();
          } catch (err) {
            setPropagatePrompt(null);
            onNotify('error', err instanceof Error ? err.message : 'تعذر تطبيق الرسم على الطلاب.');
          }
        }}
      />
    </div>
  );
}
