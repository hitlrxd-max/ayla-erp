import {useEffect, useState} from 'react';
import {Check, Pencil, Plus, Search, Trash2} from 'lucide-react';
import {deleteTeacher, getSubjects, getTeachers, saveTeacher} from '../db/repository';
import type {Subject, Teacher} from '../types';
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

export function TeachersPage({
  refreshKey,
  onNotify,
  onDataChanged,
}: {
  refreshKey: number;
  onNotify: (t: 'success' | 'error', m: string) => void;
  onDataChanged: () => void;
}) {
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Teacher | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Teacher | null>(null);

  const [form, setForm] = useState({
    full_name: '',
    national_id: '',
    id_number: '',
    phone: '',
    salary_type: 'راتب شهري ثابت' as Teacher['salary_type'],
    base_salary: 1000,
    session_rate: 25,
    specialization: '',
    annual_leave_balance: 30,
    address: '',
    subject_ids: [] as number[],
  });

  const load = async () => {
    const [tc, sub] = await Promise.all([getTeachers(), getSubjects()]);
    setTeachers(tc);
    setSubjects(sub);
  };

  useEffect(() => {
    void load();
  }, [refreshKey]);

  const filtered = teachers.filter((t) => {
    if (!search.trim()) return true;
    const q = search.trim();
    return t.full_name.includes(q) || t.national_id.includes(q) || t.code.includes(q);
  });

  const openCreate = () => {
    setEditing(null);
    setForm({
      full_name: '',
      national_id: '',
      id_number: '',
      phone: '',
      salary_type: 'راتب شهري ثابت',
      base_salary: 1000,
      session_rate: 25,
      specialization: '',
      annual_leave_balance: 30,
      address: '',
      subject_ids: [],
    });
    setModalOpen(true);
  };

  const openEdit = (t: Teacher) => {
    setEditing(t);
    setForm({
      full_name: t.full_name,
      national_id: t.national_id,
      id_number: t.id_number,
      phone: t.phone,
      salary_type: t.salary_type,
      base_salary: t.base_salary,
      session_rate: t.session_rate,
      specialization: t.specialization,
      annual_leave_balance: t.annual_leave_balance,
      address: t.address,
      subject_ids: t.subject_ids,
    });
    setModalOpen(true);
  };

  const toggleSubject = (id: number) => {
    setForm((prev) => ({
      ...prev,
      subject_ids: prev.subject_ids.includes(id)
        ? prev.subject_ids.filter((s) => s !== id)
        : [...prev.subject_ids, id],
    }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.full_name.trim()) return;
    await saveTeacher({id: editing?.id, code: editing?.code, ...form});
    setModalOpen(false);
    onNotify('success', editing ? 'تم تحديث بيانات المعلم.' : 'تمت إضافة المعلم بنجاح.');
    onDataChanged();
    void load();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] p-4">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6E5A7F]" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ابحث باسم المعلم أو الرقم الوطني..."
            className="w-full rounded-lg border border-[#D5BBE6] bg-[#FBF7FE] py-2 pl-3 pr-9 text-sm focus:border-[#4C0585] focus:bg-[#FFFDFE] focus:outline-none"
          />
        </div>
        <button type="button" onClick={openCreate} className={primaryBtnClass}>
          <Plus className="h-4 w-4" />
          معلم جديد
        </button>
      </div>

      <div className="rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-6">
            <EmptyState title="لا يوجد معلمون مطابقون" />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-sm">
              <thead>
                <tr className="border-b border-[#EBDDF4] bg-[#F3E7FA] text-xs font-bold text-[#4C0585]">
                  <th className="px-4 py-3">المعلم</th>
                  <th className="px-4 py-3">المواد</th>
                  <th className="px-4 py-3">الراتب</th>
                  <th className="px-4 py-3">الهاتف</th>
                  <th className="px-4 py-3 text-center">إجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFE4F6]">
                {filtered.map((t) => (
                  <tr key={t.id} className="hover:bg-[#F6EEFB]/75">
                    <td className="px-4 py-3">
                      <div className="font-bold text-[#1F0D30]">{t.full_name}</div>
                      <div className="text-[11px] tabular-nums text-[#6E5A7F]">{t.code}</div>
                    </td>
                    <td className="px-4 py-3 text-[#422859]">{t.subject_names || '-'}</td>
                    <td className="px-4 py-3 font-bold tabular-nums text-[#4C0585]">
                      {formatCurrencyFixed(t.base_salary)}
                    </td>
                    <td className="px-4 py-3 tabular-nums text-[#6E5A7F]" dir="ltr">
                      {t.phone || '-'}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEdit(t)}
                          className="rounded-lg p-1.5 text-[#6E5A7F] hover:bg-[#F3E7FA] hover:text-[#4C0585] cursor-pointer"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(t)}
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

      <Modal open={modalOpen} title={editing ? 'تعديل معلم' : 'إضافة معلم'} onClose={() => setModalOpen(false)} maxWidth="max-w-xl">
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className={labelClass}>الاسم الكامل *</label>
            <input
              required
              className={inputClass}
              value={form.full_name}
              onChange={(e) => setForm({...form, full_name: e.target.value})}
              placeholder="أدخل الاسم الكامل"
            />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className={labelClass}>الرقم الوطني (12 رقماً) *</label>
              <input
                className={`${inputClass} tabular-nums`}
                value={form.national_id}
                onChange={(e) => setForm({...form, national_id: e.target.value})}
              />
            </div>
            <div>
              <label className={labelClass}>رقم الهوية *</label>
              <input
                className={inputClass}
                value={form.id_number}
                onChange={(e) => setForm({...form, id_number: e.target.value})}
              />
            </div>
            <div>
              <label className={labelClass}>الهاتف (10 أرقام) *</label>
              <input
                className={`${inputClass} tabular-nums`}
                value={form.phone}
                onChange={(e) => setForm({...form, phone: e.target.value})}
                placeholder="أدخل رقم الهاتف"
              />
            </div>
            <div>
              <label className={labelClass}>نوع الراتب *</label>
              <select
                className={inputClass}
                value={form.salary_type}
                onChange={(e) => setForm({...form, salary_type: e.target.value as Teacher['salary_type']})}
              >
                <option value="راتب شهري ثابت">راتب شهري ثابت</option>
                <option value="حسب الحصة">حسب الحصة</option>
              </select>
            </div>
            <div>
              <label className={labelClass}>الراتب الشهري (د.ل) *</label>
              <input
                type="number"
                min={0}
                className={`${inputClass} tabular-nums`}
                value={form.base_salary}
                onChange={(e) => setForm({...form, base_salary: Number(e.target.value)})}
              />
            </div>
            <div>
              <label className={labelClass}>سعر الحصة (د.ل)</label>
              <input
                type="number"
                min={0}
                className={`${inputClass} tabular-nums`}
                value={form.session_rate}
                onChange={(e) => setForm({...form, session_rate: Number(e.target.value)})}
              />
            </div>
            <div>
              <label className={labelClass}>التخصص *</label>
              <input
                className={inputClass}
                value={form.specialization}
                onChange={(e) => setForm({...form, specialization: e.target.value})}
              />
            </div>
            <div>
              <label className={labelClass}>رصيد الإجازات السنوي (اختياري)</label>
              <input
                type="number"
                min={0}
                className={`${inputClass} tabular-nums`}
                value={form.annual_leave_balance}
                onChange={(e) => setForm({...form, annual_leave_balance: Number(e.target.value)})}
              />
            </div>
          </div>
          <div>
            <label className={labelClass}>العنوان</label>
            <input
              className={inputClass}
              value={form.address}
              onChange={(e) => setForm({...form, address: e.target.value})}
            />
          </div>
          <div>
            <label className={labelClass}>المواد التي يدرّسها</label>
            <div className="grid grid-cols-2 gap-2">
              {subjects.map((sub) => {
                const checked = form.subject_ids.includes(sub.id);
                return (
                  <label
                    key={sub.id}
                    className={`flex items-center justify-between rounded-lg border px-3 py-2 text-xs font-semibold transition cursor-pointer ${
                      checked
                        ? 'border-[#4C0585] bg-[#4C0585]/10 text-[#1F0D30]'
                        : 'border-[#EBDDF4] bg-[#FFFDFE] text-[#6E5A7F] hover:bg-[#FBF7FE]'
                    }`}
                  >
                    <span>{sub.name}</span>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleSubject(sub.id)}
                      className="h-4 w-4 accent-[#4C0585]"
                    />
                  </label>
                );
              })}
            </div>
          </div>
          <div className="flex items-center justify-end gap-3 border-t border-[#EBDDF4] pt-4">
            <button type="button" onClick={() => setModalOpen(false)} className={secondaryBtnClass}>
              إلغاء
            </button>
            <button type="submit" className={primaryBtnClass}>
              <Check className="h-4 w-4" />
              حفظ
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="حذف معلم"
        message={`هل أنت متأكد من حذف المعلم "${deleteTarget?.full_name}"؟`}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          try {
            await deleteTeacher(deleteTarget.id);
            setDeleteTarget(null);
            onNotify('success', 'تم حذف المعلم.');
            onDataChanged();
            void load();
          } catch (err) {
            setDeleteTarget(null);
            onNotify('error', err instanceof Error ? err.message : 'لا يمكن حذف المعلم.');
          }
        }}
      />
    </div>
  );
}
