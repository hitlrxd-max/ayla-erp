import {useEffect, useState} from 'react';
import {Check, Pencil, Plus, Trash2} from 'lucide-react';
import {
  deleteGrade,
  deleteSection,
  getGrades,
  getSections,
  saveGrade,
  saveSection,
} from '../db/repository';
import type {Grade, Section} from '../types';
import {formatCurrencyFixed} from '../utils/format';
import {
  EmptyState,
  inputClass,
  labelClass,
  Modal,
  primaryBtnClass,
  secondaryBtnClass,
} from '../components/ui';

export function GradesSectionsPage({
  refreshKey,
  onNotify,
  onDataChanged,
}: {
  refreshKey: number;
  onNotify: (t: 'success' | 'error', m: string) => void;
  onDataChanged: () => void;
}) {
  const [grades, setGrades] = useState<Grade[]>([]);
  const [sections, setSections] = useState<Section[]>([]);

  const [gradeModal, setGradeModal] = useState(false);
  const [editingGrade, setEditingGrade] = useState<Grade | null>(null);
  const [gradeForm, setGradeForm] = useState({name: '', description: ''});

  const [sectionModal, setSectionModal] = useState(false);
  const [editingSection, setEditingSection] = useState<Section | null>(null);
  const [sectionForm, setSectionForm] = useState({name: '', capacity: 30, grade_id: 0});

  const load = async () => {
    const [g, s] = await Promise.all([getGrades(), getSections()]);
    setGrades(g);
    setSections(s);
  };

  useEffect(() => {
    void load();
  }, [refreshKey]);

  const handleSaveGrade = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!gradeForm.name.trim()) return;
    await saveGrade({id: editingGrade?.id, ...gradeForm});
    setGradeModal(false);
    onNotify('success', editingGrade ? 'تم تحديث الصف.' : 'تمت إضافة الصف.');
    onDataChanged();
    void load();
  };

  const handleSaveSection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sectionForm.name.trim() || !sectionForm.grade_id) {
      onNotify('error', 'الرجاء إضافة صف دراسي أولاً واختياره.');
      return;
    }
    await saveSection({
      id: editingSection?.id,
      grade_id: Number(sectionForm.grade_id),
      name: sectionForm.name,
      capacity: sectionForm.capacity ? Number(sectionForm.capacity) : null,
    });
    setSectionModal(false);
    onNotify('success', editingSection ? 'تم تحديث الشعبة.' : 'تمت إضافة الشعبة.');
    onDataChanged();
    void load();
  };

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
      {/* Grades Card */}
      <section className="rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] overflow-hidden">
        <div className="flex items-center justify-between border-b border-[#EBDDF4] p-4">
          <h2 className="text-base font-bold text-[#1F0D30]">الصفوف</h2>
          <button
            type="button"
            onClick={() => {
              setEditingGrade(null);
              setGradeForm({name: '', description: ''});
              setGradeModal(true);
            }}
            className={primaryBtnClass}
          >
            <Plus className="h-4 w-4" />
            إضافة صف
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-right text-sm">
            <thead>
              <tr className="border-b border-[#EBDDF4] bg-[#F3E7FA] text-xs font-bold text-[#4C0585]">
                <th className="px-4 py-3">الصف</th>
                <th className="px-3 py-3">الشعب</th>
                <th className="px-3 py-3">الطلاب</th>
                <th className="px-3 py-3">رسوم السنة</th>
                <th className="px-3 py-3 text-center">إجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFE4F6]">
              {grades.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-6">
                    <EmptyState title="لا توجد بيانات بعد" description="اضغط على «إضافة صف» لإضافة أول صف دراسي." />
                  </td>
                </tr>
              ) : (
              grades.map((g) => (
                <tr key={g.id} className="hover:bg-[#F6EEFB]/75">
                  <td className="px-4 py-3 font-bold text-[#1F0D30]">{g.name}</td>
                  <td className="px-3 py-3 tabular-nums">{g.sections_count ?? 0}</td>
                  <td className="px-3 py-3 tabular-nums font-semibold">{g.students_count ?? 0}</td>
                  <td className="px-3 py-3 tabular-nums font-bold text-[#4C0585]">
                    {formatCurrencyFixed(g.annual_fee)}
                  </td>
                  <td className="px-3 py-3">
                    <div className="flex items-center justify-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingGrade(g);
                          setGradeForm({name: g.name, description: g.description});
                          setGradeModal(true);
                        }}
                        className="rounded-lg p-1.5 text-[#6E5A7F] hover:bg-[#F3E7FA] hover:text-[#4C0585] cursor-pointer"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await deleteGrade(g.id);
                            onNotify('success', 'تم حذف الصف.');
                            onDataChanged();
                            void load();
                          } catch (err) {
                            onNotify('error', err instanceof Error ? err.message : 'لا يمكن الحذف.');
                          }
                        }}
                        className="rounded-lg p-1.5 text-[#6E5A7F] hover:bg-red-50 hover:text-red-600 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Sections Card */}
      <section className="rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] overflow-hidden">
        <div className="flex items-center justify-between border-b border-[#EBDDF4] p-4">
          <h2 className="text-base font-bold text-[#1F0D30]">الشعب</h2>
          <button
            type="button"
            onClick={() => {
              if (grades.length === 0) {
                onNotify('error', 'أضف صفاً دراسياً أولاً قبل إضافة شعبة.');
                return;
              }
              setEditingSection(null);
              setSectionForm({name: '', capacity: 30, grade_id: grades[0].id});
              setSectionModal(true);
            }}
            className={primaryBtnClass}
          >
            <Plus className="h-4 w-4" />
            إضافة شعبة
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-right text-sm">
            <thead>
              <tr className="border-b border-[#EBDDF4] bg-[#F3E7FA] text-xs font-bold text-[#4C0585]">
                <th className="px-4 py-3">الشعبة</th>
                <th className="px-3 py-3">الصف</th>
                <th className="px-3 py-3">عدد الطلاب</th>
                <th className="px-3 py-3">السعة</th>
                <th className="px-3 py-3 text-center">إجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFE4F6]">
              {sections.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-6">
                    <EmptyState title="لا توجد بيانات بعد" description="أضف صفاً ثم اضغط على «إضافة شعبة» لتنظيم الشعب." />
                  </td>
                </tr>
              ) : (
              sections.map((s) => (
                <tr key={s.id} className="hover:bg-[#F6EEFB]/75">
                  <td className="px-4 py-3 font-bold text-[#1F0D30]">{s.name}</td>
                  <td className="px-3 py-3 text-[#6E5A7F]">{s.grade_name}</td>
                  <td className="px-3 py-3 tabular-nums font-semibold">{s.students_count ?? 0}</td>
                  <td className="px-3 py-3 tabular-nums text-[#6E5A7F]">{s.capacity ?? '-'}</td>
                  <td className="px-3 py-3">
                    <div className="flex items-center justify-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingSection(s);
                          setSectionForm({name: s.name, capacity: s.capacity ?? 30, grade_id: s.grade_id});
                          setSectionModal(true);
                        }}
                        className="rounded-lg p-1.5 text-[#6E5A7F] hover:bg-[#F3E7FA] hover:text-[#4C0585] cursor-pointer"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await deleteSection(s.id);
                            onNotify('success', 'تم حذف الشعبة.');
                            onDataChanged();
                            void load();
                          } catch (err) {
                            onNotify('error', err instanceof Error ? err.message : 'لا يمكن الحذف.');
                          }
                        }}
                        className="rounded-lg p-1.5 text-[#6E5A7F] hover:bg-red-50 hover:text-red-600 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <Modal open={gradeModal} title={editingGrade ? 'تعديل صف' : 'إضافة صف جديد'} onClose={() => setGradeModal(false)}>
        <form onSubmit={handleSaveGrade} className="space-y-4">
          <div>
            <label className={labelClass}>اسم الصف *</label>
            <input
              required
              className={inputClass}
              value={gradeForm.name}
              onChange={(e) => setGradeForm({...gradeForm, name: e.target.value})}
              placeholder="مثال: الخامس الأساسي"
            />
          </div>
          <div>
            <label className={labelClass}>الوصف</label>
            <textarea
              rows={3}
              className={inputClass}
              value={gradeForm.description}
              onChange={(e) => setGradeForm({...gradeForm, description: e.target.value})}
            />
          </div>
          <div className="flex items-center justify-end gap-3 border-t border-[#EBDDF4] pt-4">
            <button type="button" onClick={() => setGradeModal(false)} className={secondaryBtnClass}>
              إلغاء
            </button>
            <button type="submit" className={primaryBtnClass}>
              <Check className="h-4 w-4" />
              حفظ
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={sectionModal} title={editingSection ? 'تعديل شعبة' : 'إضافة شعبة'} onClose={() => setSectionModal(false)}>
        <form onSubmit={handleSaveSection} className="space-y-4">
          <div>
            <label className={labelClass}>اسم الشعبة *</label>
            <input
              required
              className={inputClass}
              value={sectionForm.name}
              onChange={(e) => setSectionForm({...sectionForm, name: e.target.value})}
              placeholder="مثال: ج"
            />
          </div>
          <div>
            <label className={labelClass}>السعة (عدد الطلاب، اختياري)</label>
            <input
              type="number"
              min={1}
              className={`${inputClass} tabular-nums`}
              value={sectionForm.capacity}
              onChange={(e) => setSectionForm({...sectionForm, capacity: Number(e.target.value)})}
            />
          </div>
          <div>
            <label className={labelClass}>الصف *</label>
            <select
              className={inputClass}
              value={sectionForm.grade_id}
              onChange={(e) => setSectionForm({...sectionForm, grade_id: Number(e.target.value)})}
            >
              {grades.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-center justify-end gap-3 border-t border-[#EBDDF4] pt-4">
            <button type="button" onClick={() => setSectionModal(false)} className={secondaryBtnClass}>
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
