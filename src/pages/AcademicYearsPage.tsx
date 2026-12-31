import {useEffect, useState} from 'react';
import {Check, Pencil, Plus, Trash2} from 'lucide-react';
import {
  deleteAcademicYear,
  getAcademicYears,
  saveAcademicYear,
  setActiveAcademicYear,
} from '../db/repository';
import type {AcademicYear} from '../types';
import {
  EmptyState,
  inputClass,
  labelClass,
  Modal,
  primaryBtnClass,
  secondaryBtnClass,
} from '../components/ui';

export function AcademicYearsPage({
  refreshKey,
  onNotify,
  onDataChanged,
}: {
  refreshKey: number;
  onNotify: (t: 'success' | 'error', m: string) => void;
  onDataChanged: () => void;
}) {
  const [years, setYears] = useState<AcademicYear[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<AcademicYear | null>(null);
  const [form, setForm] = useState({
    name: '',
    start_date: '2026-09-01',
    end_date: '2027-06-30',
    status: 'مفتوحة' as 'مفتوحة' | 'مغلقة',
    is_current: false,
  });

  const load = async () => setYears(await getAcademicYears());

  useEffect(() => {
    void load();
  }, [refreshKey]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    try {
      await saveAcademicYear({
        id: editing?.id,
        name: form.name,
        start_date: form.start_date,
        end_date: form.end_date,
        status: form.status,
        is_current: form.is_current ? 1 : 0,
      });
      setModalOpen(false);
      onNotify('success', editing ? 'تم تحديث السنة الدراسية.' : 'تمت إضافة السنة الدراسية.');
      onDataChanged();
      void load();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'تعذر الحفظ.');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => {
            setEditing(null);
            setForm({
              name: '',
              start_date: '2026-09-01',
              end_date: '2027-06-30',
              status: 'مفتوحة',
              is_current: false,
            });
            setModalOpen(true);
          }}
          className={primaryBtnClass}
        >
          <Plus className="h-4 w-4" />
          إضافة سنة
        </button>
      </div>

      <div className="rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-right text-sm">
            <thead>
              <tr className="border-b border-[#EBDDF4] bg-[#F3E7FA] text-xs font-bold text-[#4C0585]">
                <th className="px-4 py-3">السنة</th>
                <th className="px-4 py-3">البداية</th>
                <th className="px-4 py-3">النهاية</th>
                <th className="px-4 py-3">الحالية</th>
                <th className="px-4 py-3">الحالة</th>
                <th className="px-4 py-3 text-center">إجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFE4F6]">
              {years.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-6">
                    <EmptyState
                      title="لا توجد سنوات دراسية بعد"
                      description="اضغط على «إضافة سنة» لإنشاء السنة الدراسية الأولى وتفعيلها."
                    />
                  </td>
                </tr>
              ) : (
              years.map((y) => (
                <tr key={y.id}>
                  <td className="px-4 py-3 font-bold tabular-nums text-[#1F0D30]">{y.name}</td>
                  <td className="px-4 py-3 tabular-nums text-[#6E5A7F]">{y.start_date}</td>
                  <td className="px-4 py-3 tabular-nums text-[#6E5A7F]">{y.end_date}</td>
                  <td className="px-4 py-3">
                    {y.is_current ? (
                      <span className="inline-block rounded-md border border-[#4C0585]/30 bg-[#4C0585]/10 px-2.5 py-0.5 text-xs font-bold text-[#4C0585]">
                        الحالية
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={async () => {
                          await setActiveAcademicYear(y.id);
                          onNotify('success', `تم تفعيل السنة ${y.name} كسنة حالية.`);
                          onDataChanged();
                          void load();
                        }}
                        className="text-xs font-semibold text-[#4C0585] hover:underline cursor-pointer"
                      >
                        تعيين كحالية
                      </button>
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs font-semibold text-[#422859]">{y.status}</td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setEditing(y);
                          setForm({
                            name: y.name,
                            start_date: y.start_date,
                            end_date: y.end_date,
                            status: y.status,
                            is_current: Boolean(y.is_current),
                          });
                          setModalOpen(true);
                        }}
                        className="rounded-lg p-1.5 text-[#6E5A7F] hover:bg-[#F3E7FA] hover:text-[#4C0585] cursor-pointer"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await deleteAcademicYear(y.id);
                            onNotify('success', 'تم حذف السنة الدراسية.');
                            void load();
                          } catch (err) {
                            onNotify('error', err instanceof Error ? err.message : 'لا يمكن الحذف.');
                          }
                        }}
                        className="rounded-lg p-1.5 text-[#6E5A7F] hover:bg-red-50 hover:text-red-600 cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Modal open={modalOpen} title={editing ? 'تعديل سنة دراسية' : 'إضافة سنة دراسية'} onClose={() => setModalOpen(false)}>
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className={labelClass}>اسم السنة *</label>
            <input
              required
              className={inputClass}
              value={form.name}
              onChange={(e) => setForm({...form, name: e.target.value})}
              placeholder="2026 / 2027"
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className={labelClass}>تاريخ البداية</label>
              <div dir="ltr">
                <input
                  type="date"
                  className={`${inputClass} text-left tabular-nums`}
                  value={form.start_date}
                  onChange={(e) => setForm({...form, start_date: e.target.value})}
                />
              </div>
            </div>
            <div>
              <label className={labelClass}>تاريخ النهاية</label>
              <div dir="ltr">
                <input
                  type="date"
                  className={`${inputClass} text-left tabular-nums`}
                  value={form.end_date}
                  onChange={(e) => setForm({...form, end_date: e.target.value})}
                />
              </div>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4 items-end">
            <div>
              <label className={labelClass}>الحالة</label>
              <select
                className={inputClass}
                value={form.status}
                onChange={(e) => setForm({...form, status: e.target.value as 'مفتوحة' | 'مغلقة'})}
              >
                <option value="مفتوحة">مفتوحة</option>
                <option value="مغلقة">مغلقة</option>
              </select>
            </div>
            <label className="flex items-center gap-2 pb-2 text-xs font-semibold text-[#1F0D30] cursor-pointer">
              <input
                type="checkbox"
                checked={form.is_current}
                onChange={(e) => setForm({...form, is_current: e.target.checked})}
                className="h-4 w-4 accent-[#4C0585]"
              />
              تعيينها كالسنة الحالية
            </label>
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
    </div>
  );
}
