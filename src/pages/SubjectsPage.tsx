import {useEffect, useState} from 'react';
import {Check, Pencil, Plus, Search, Trash2} from 'lucide-react';
import {deleteSubject, getSubjects, saveSubject} from '../db/repository';
import type {Subject} from '../types';
import {
  ConfirmModal,
  EmptyState,
  inputClass,
  labelClass,
  Modal,
  primaryBtnClass,
  secondaryBtnClass,
} from '../components/ui';

export function SubjectsPage({
  refreshKey,
  onNotify,
  onDataChanged,
}: {
  refreshKey: number;
  onNotify: (t: 'success' | 'error', m: string) => void;
  onDataChanged: () => void;
}) {
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Subject | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Subject | null>(null);
  const [form, setForm] = useState({name: '', code: '', hours_per_week: 2, description: ''});

  const load = async () => setSubjects(await getSubjects());

  useEffect(() => {
    void load();
  }, [refreshKey]);

  const filtered = subjects.filter(
    (s) => !search.trim() || s.name.includes(search.trim()) || s.code.toLowerCase().includes(search.trim().toLowerCase())
  );

  const openCreate = () => {
    setEditing(null);
    setForm({name: '', code: '', hours_per_week: 2, description: ''});
    setModalOpen(true);
  };

  const openEdit = (s: Subject) => {
    setEditing(s);
    setForm({name: s.name, code: s.code, hours_per_week: s.hours_per_week, description: s.description});
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    await saveSubject({id: editing?.id, ...form});
    setModalOpen(false);
    onNotify('success', editing ? 'تم تحديث المادة.' : 'تمت إضافة المادة بنجاح.');
    onDataChanged();
    void load();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] p-4">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6E5A7F]" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ابحث في المواد..."
            className="w-full rounded-lg border border-[#D5BBE6] bg-[#FBF7FE] py-2 pl-3 pr-9 text-sm focus:border-[#4C0585] focus:bg-[#FFFDFE] focus:outline-none"
          />
        </div>
        <button type="button" onClick={openCreate} className={primaryBtnClass}>
          <Plus className="h-4 w-4" />
          مادة جديدة
        </button>
      </div>

      <div className="rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-6">
            <EmptyState title="لا توجد مواد دراسية" />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-sm">
              <thead>
                <tr className="border-b border-[#EBDDF4] bg-[#F3E7FA] text-xs font-bold text-[#4C0585]">
                  <th className="px-4 py-3">المادة</th>
                  <th className="px-4 py-3">الرمز</th>
                  <th className="px-4 py-3">الساعات</th>
                  <th className="px-4 py-3 text-center">إجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFE4F6]">
                {filtered.map((s) => (
                  <tr key={s.id} className="hover:bg-[#F6EEFB]/75">
                    <td className="px-4 py-3 font-bold text-[#1F0D30]">{s.name}</td>
                    <td className="px-4 py-3 tabular-nums text-[#6E5A7F]">{s.code || '-'}</td>
                    <td className="px-4 py-3 tabular-nums font-semibold">{s.hours_per_week}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEdit(s)}
                          className="rounded-lg p-1.5 text-[#6E5A7F] hover:bg-[#F3E7FA] hover:text-[#4C0585] cursor-pointer"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(s)}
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

      <Modal open={modalOpen} title={editing ? 'تعديل مادة' : 'إضافة مادة'} onClose={() => setModalOpen(false)}>
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className={labelClass}>اسم المادة *</label>
            <input
              required
              className={inputClass}
              value={form.name}
              onChange={(e) => setForm({...form, name: e.target.value})}
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className={labelClass}>الرمز</label>
              <input
                className={inputClass}
                value={form.code}
                onChange={(e) => setForm({...form, code: e.target.value})}
                placeholder="MATH"
              />
            </div>
            <div>
              <label className={labelClass}>عدد الساعات</label>
              <input
                type="number"
                min={1}
                className={`${inputClass} tabular-nums`}
                value={form.hours_per_week}
                onChange={(e) => setForm({...form, hours_per_week: Number(e.target.value)})}
              />
            </div>
          </div>
          <div>
            <label className={labelClass}>الوصف</label>
            <textarea
              rows={3}
              className={inputClass}
              value={form.description}
              onChange={(e) => setForm({...form, description: e.target.value})}
            />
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
        title="حذف مادة دراسية"
        message={`هل أنت متأكد من حذف مادة "${deleteTarget?.name}"؟`}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          try {
            await deleteSubject(deleteTarget.id);
            setDeleteTarget(null);
            onNotify('success', 'تم حذف المادة.');
            onDataChanged();
            void load();
          } catch (err) {
            setDeleteTarget(null);
            onNotify('error', err instanceof Error ? err.message : 'لا يمكن حذف المادة.');
          }
        }}
      />
    </div>
  );
}
