import {useEffect, useState} from 'react';
import {Check, Plus, Trash2} from 'lucide-react';
import {
  deleteExam,
  deleteGradeEntry,
  getCurrentAcademicYear,
  getExams,
  getGradeEntries,
  getGrades,
  getStudents,
  getSubjects,
  saveBulkGrades,
  saveExam,
} from '../db/repository';
import type {Exam, Grade, GradeEntry, Student, Subject} from '../types';
import {getGradeLabelFromScore} from '../utils/format';
import {
  EmptyState,
  inputClass,
  labelClass,
  Modal,
  primaryBtnClass,
  secondaryBtnClass,
} from '../components/ui';

export function GradesExamsPage({
  refreshKey,
  onNotify,
  onDataChanged,
}: {
  refreshKey: number;
  onNotify: (t: 'success' | 'error', m: string) => void;
  onDataChanged: () => void;
}) {
  const [grades, setGrades] = useState<Grade[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [exams, setExams] = useState<Exam[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [entries, setEntries] = useState<GradeEntry[]>([]);
  const [yearId, setYearId] = useState(0);

  const [gradeId, setGradeId] = useState<number>(0);
  const [subjectId, setSubjectId] = useState<number>(0);
  const [examId, setExamId] = useState<number>(0);
  const [scores, setScores] = useState<Record<number, string>>({});
  const [saving, setSaving] = useState(false);

  const [examModal, setExamModal] = useState(false);
  const [examForm, setExamForm] = useState({
    name: '',
    term: 'الفصل الأول' as 'الفصل الأول' | 'الفصل الثاني',
    weight_percent: 30,
  });

  const load = async () => {
    const [y, g, sub, ex, allEntries] = await Promise.all([
      getCurrentAcademicYear(),
      getGrades(),
      getSubjects(),
      getExams(),
      getGradeEntries(),
    ]);
    setYearId(y?.id ?? 0);
    setGrades(g);
    setSubjects(sub);
    setExams(ex);
    setEntries(allEntries);
    const activeG = gradeId && g.some((x) => x.id === gradeId) ? gradeId : (g[0]?.id ?? 0);
    const activeSub = subjectId && sub.some((x) => x.id === subjectId) ? subjectId : (sub[0]?.id ?? 0);
    const activeEx = examId && ex.some((x) => x.id === examId) ? examId : (ex[0]?.id ?? 0);
    if (activeG !== gradeId) setGradeId(activeG);
    if (activeSub !== subjectId) setSubjectId(activeSub);
    if (activeEx !== examId) setExamId(activeEx);
    const st = activeG ? await getStudents({gradeId: activeG}) : [];
    setStudents(st);

    const existingMap: Record<number, number> = {};
    for (const row of allEntries) {
      if (row.subject_id === activeSub && row.exam_id === activeEx) {
        existingMap[row.student_id] = row.score;
      }
    }
    const nextScores: Record<number, string> = {};
    st.forEach((s) => {
      nextScores[s.id] = existingMap[s.id] !== undefined ? String(existingMap[s.id]) : '';
    });
    setScores(nextScores);
  };

  useEffect(() => {
    void load();
  }, [refreshKey, gradeId, subjectId, examId]);

  const handleSaveClassGrades = async () => {
    if (saving) return;
    if (!subjectId || !examId || !yearId || students.length === 0) {
      onNotify('error', 'الرجاء التأكد من توفر السنة الدراسية والمادة والاختبار والطلاب أولاً.');
      return;
    }
    const payload = students.map((s) => {
      const raw = (scores[s.id] ?? '').trim();
      if (raw === '') return {student_id: s.id, score: null};
      const num = Number(raw);
      return {
        student_id: s.id,
        score: Number.isFinite(num) ? Math.min(100, Math.max(0, num)) : null,
      };
    });
    const enteredCount = payload.filter((p) => p.score !== null).length;
    if (enteredCount === 0) {
      onNotify('error', 'لم يتم إدخال أي درجة لحفظها (الدرجات الفارغة لا تُحفظ كصفر).');
      return;
    }
    setSaving(true);
    try {
      const savedCount = await saveBulkGrades(subjectId, examId, yearId, payload);
      onNotify('success', `تم حفظ ${savedCount} درجة بنجاح (تم تجاهل الخانات الفارغة).`);
      onDataChanged();
      void load();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'تعذر حفظ الدرجات.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddExam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || !examForm.name.trim()) return;
    if (!yearId) {
      onNotify('error', 'الرجاء إضافة سنة دراسية وتفعيلها أولاً.');
      return;
    }
    setSaving(true);
    try {
      await saveExam({
        name: examForm.name,
        term: examForm.term,
        weight_percent: examForm.weight_percent,
        weight_label:
          examForm.weight_percent >= 50
            ? `امتحان نهاية الفصل – ${examForm.weight_percent}%`
            : `أعمال الفصل – ${examForm.weight_percent}%`,
        academic_year_id: yearId,
      });
      setExamModal(false);
      setExamForm({name: '', term: 'الفصل الأول', weight_percent: 30});
      onNotify('success', 'تمت إضافة الاختبار.');
      onDataChanged();
      void load();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'تعذر إضافة الاختبار.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Bulk Entry */}
      <section className="rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] p-5">
        <div className="mb-4">
          <h2 className="text-base font-bold text-[#1F0D30]">إدخال درجات جماعي</h2>
          <p className="text-xs text-[#6E5A7F]">
            اختر الصف والمادة والاختبار، واكتب درجة كل طالب مباشرة. الخانات الفارغة لن تُحفظ كصفر.
          </p>
        </div>

        <div className="mb-4 grid grid-cols-1 gap-3 md:grid-cols-3">
          <select className={inputClass} value={gradeId} onChange={(e) => setGradeId(Number(e.target.value))}>
            {grades.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
          <select className={inputClass} value={subjectId} onChange={(e) => setSubjectId(Number(e.target.value))}>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <select className={inputClass} value={examId} onChange={(e) => setExamId(Number(e.target.value))}>
            {exams.map((ex) => (
              <option key={ex.id} value={ex.id}>
                {ex.name} ({ex.term})
              </option>
            ))}
          </select>
        </div>

        {students.length === 0 ? (
          <EmptyState title="لا يوجد طلاب في هذا الصف" />
        ) : (
          <div className="overflow-x-auto rounded-xl border border-[#EBDDF4]">
            <table className="w-full text-right text-sm">
              <thead>
                <tr className="border-b border-[#EBDDF4] bg-[#F3E7FA] text-xs font-bold text-[#4C0585]">
                  <th className="px-4 py-2.5">الطالب</th>
                  <th className="px-4 py-2.5">الشعبة</th>
                  <th className="px-4 py-2.5 text-center">الدرجة (من 100)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFE4F6]">
                {students.map((st) => (
                  <tr key={st.id}>
                    <td className="px-4 py-2.5 font-bold text-[#1F0D30]">{st.full_name}</td>
                    <td className="px-4 py-2.5 text-[#6E5A7F]">{st.section_name}</td>
                    <td className="px-4 py-2.5 text-center">
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step="any"
                        placeholder="—"
                        value={scores[st.id] ?? ''}
                        onChange={(e) =>
                          setScores((prev) => ({...prev, [st.id]: e.target.value}))
                        }
                        className="w-24 rounded-lg border border-[#D5BBE6] px-3 py-1.5 text-center font-bold tabular-nums focus:border-[#4C0585] focus:outline-none focus:ring-2 focus:ring-[#4C0585]/20"
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="mt-4 flex justify-end">
          <button type="button" onClick={handleSaveClassGrades} className={primaryBtnClass} disabled={saving}>
            <Check className="h-4 w-4" />
            {saving ? 'جاري الحفظ...' : 'حفظ درجات الصف'}
          </button>
        </div>
      </section>

      {/* Saved Grades Ledger */}
      <section className="rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] overflow-hidden">
        {entries.length === 0 ? (
          <div className="p-6">
            <EmptyState title="لا توجد درجات مسجلة بعد" description="اختر الصف والمادة والاختبار بالأعلى لحفظ الدرجات." />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-sm">
              <thead>
                <tr className="border-b border-[#EBDDF4] bg-[#F3E7FA] text-xs font-bold text-[#4C0585]">
                  <th className="px-4 py-3">الطالب</th>
                  <th className="px-4 py-3">المادة</th>
                  <th className="px-4 py-3">الاختبار</th>
                  <th className="px-4 py-3">الدرجة</th>
                  <th className="px-4 py-3">التقدير</th>
                  <th className="px-4 py-3 text-center">إجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFE4F6]">
                {entries.slice(0, 15).map((en) => (
                  <tr key={en.id} className="hover:bg-[#F6EEFB]/75">
                    <td className="px-4 py-3 font-bold text-[#1F0D30]">{en.student_name}</td>
                    <td className="px-4 py-3 text-[#422859]">{en.subject_name}</td>
                    <td className="px-4 py-3 text-[#6E5A7F]">{en.exam_name}</td>
                    <td className="px-4 py-3 font-extrabold tabular-nums text-[#4C0585]">{en.score}</td>
                    <td className="px-4 py-3 text-xs font-semibold text-[#422859]">
                      {getGradeLabelFromScore(en.score)}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await deleteGradeEntry(en.id);
                            onNotify('success', 'تم حذف الدرجة.');
                            void load();
                          } catch (err) {
                            onNotify('error', err instanceof Error ? err.message : 'تعذر حذف الدرجة.');
                          }
                        }}
                        className="rounded-lg p-1.5 text-[#6E5A7F] hover:bg-red-50 hover:text-red-600 cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Exams Management */}
      <section className="rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] overflow-hidden">
        <div className="flex items-center justify-between border-b border-[#EBDDF4] p-4">
          <h2 className="text-base font-bold text-[#1F0D30]">الاختبارات</h2>
          <button type="button" onClick={() => setExamModal(true)} className={primaryBtnClass}>
            <Plus className="h-4 w-4" />
            إضافة اختبار
          </button>
        </div>
        {exams.length === 0 ? (
          <div className="p-6">
            <EmptyState title="لا توجد اختبارات مضافة بعد" />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-sm">
              <thead>
                <tr className="border-b border-[#EBDDF4] bg-[#F3E7FA] text-xs font-bold text-[#4C0585]">
                  <th className="px-4 py-3">الاختبار</th>
                  <th className="px-4 py-3">النوع</th>
                  <th className="px-4 py-3">الوزن</th>
                  <th className="px-4 py-3">السنة</th>
                  <th className="px-4 py-3 text-center">حذف</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFE4F6]">
                {exams.map((ex) => (
                  <tr key={ex.id}>
                    <td className="px-4 py-3 font-bold text-[#1F0D30]">{ex.name}</td>
                    <td className="px-4 py-3 text-[#6E5A7F]">{ex.term}</td>
                    <td className="px-4 py-3 text-xs font-semibold text-[#4C0585]">{ex.weight_label}</td>
                    <td className="px-4 py-3 tabular-nums text-[#6E5A7F]">{ex.academic_year_name}</td>
                    <td className="px-4 py-3 text-center">
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await deleteExam(ex.id);
                            onNotify('success', 'تم حذف الاختبار.');
                            onDataChanged();
                            void load();
                          } catch (err) {
                            onNotify('error', err instanceof Error ? err.message : 'تعذر حذف الاختبار.');
                          }
                        }}
                        className="rounded-lg p-1.5 text-[#6E5A7F] hover:bg-red-50 hover:text-red-600 cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <Modal open={examModal} title="إضافة اختبار جديد" onClose={() => setExamModal(false)}>
        <form onSubmit={handleAddExam} className="space-y-4">
          <div>
            <label className={labelClass}>اسم الاختبار *</label>
            <input
              required
              className={inputClass}
              value={examForm.name}
              onChange={(e) => setExamForm({...examForm, name: e.target.value})}
              placeholder="مثال: اختبار شهر مارس"
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className={labelClass}>الفصل</label>
              <select
                className={inputClass}
                value={examForm.term}
                onChange={(e) =>
                  setExamForm({...examForm, term: e.target.value as 'الفصل الأول' | 'الفصل الثاني'})
                }
              >
                <option value="الفصل الأول">الفصل الأول</option>
                <option value="الفصل الثاني">الفصل الثاني</option>
              </select>
            </div>
            <div>
              <label className={labelClass}>الوزن (%)</label>
              <input
                type="number"
                min={5}
                max={100}
                className={`${inputClass} tabular-nums`}
                value={examForm.weight_percent}
                onChange={(e) => setExamForm({...examForm, weight_percent: Number(e.target.value)})}
              />
            </div>
          </div>
          <div className="flex items-center justify-end gap-3 border-t border-[#EBDDF4] pt-4">
            <button type="button" onClick={() => setExamModal(false)} className={secondaryBtnClass} disabled={saving}>
              إلغاء
            </button>
            <button type="submit" className={primaryBtnClass} disabled={saving}>
              {saving ? 'جاري الحفظ...' : 'حفظ'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
