import {useEffect, useState} from 'react';
import {ArrowUp} from 'lucide-react';
import {
  executePromotions,
  getAcademicYears,
  getGrades,
  getStudents,
  getStudentWeightedAverageForYear,
} from '../db/repository';
import type {AcademicYear, Grade, Student} from '../types';
import {formatCurrencyFixed} from '../utils/format';
import {EmptyState, inputClass, primaryBtnClass, secondaryBtnClass} from '../components/ui';

type Decision = '' | 'نقل' | 'إعادة' | 'تخرج';

export function PromotionPage({
  refreshKey,
  onNotify,
  onDataChanged,
}: {
  refreshKey: number;
  onNotify: (t: 'success' | 'error', m: string) => void;
  onDataChanged: () => void;
}) {
  const [grades, setGrades] = useState<Grade[]>([]);
  const [years, setYears] = useState<AcademicYear[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [avgMap, setAvgMap] = useState<Map<number, number>>(new Map());

  const [fromGradeId, setFromGradeId] = useState(0);
  const [toGradeId, setToGradeId] = useState(0);
  const [targetYearId, setTargetYearId] = useState(0);
  const [passMark, setPassMark] = useState(50);
  const [decisions, setDecisions] = useState<Record<number, Decision>>({});
  const [saving, setSaving] = useState(false);

  const load = async () => {
    const [g, y] = await Promise.all([
      getGrades(),
      getAcademicYears(),
    ]);
    setGrades(g);
    setYears(y);
    const activeFrom = fromGradeId && g.some((x) => x.id === fromGradeId) ? fromGradeId : (g[0]?.id ?? 0);
    if (activeFrom !== fromGradeId) setFromGradeId(activeFrom);
    if (!toGradeId || !g.some((x) => x.id === toGradeId)) {
      setToGradeId(g[1]?.id ?? g[0]?.id ?? 0);
    }
    const activeY = y.find((x) => x.is_current)?.id ?? y[0]?.id ?? 0;
    if (!targetYearId || !y.some((x) => x.id === targetYearId)) {
      setTargetYearId(activeY);
    }
    const st = activeFrom ? await getStudents({gradeId: activeFrom}) : [];
    setStudents(st);

    const m = new Map<number, number>();
    await Promise.all(
      st.map(async (student) => {
        const res = await getStudentWeightedAverageForYear(student.id, student.academic_year_id);
        if (res.entriesCount > 0) {
          m.set(student.id, res.average);
        }
      })
    );
    setAvgMap(m);
  };

  useEffect(() => {
    void load();
  }, [refreshKey, fromGradeId]);

  const applyAll = (d: Decision) => {
    const next: Record<number, Decision> = {};
    students.forEach((s) => (next[s.id] = d));
    setDecisions(next);
  };

  const countPromote = students.filter((s) => decisions[s.id] === 'نقل').length;
  const countRepeat = students.filter((s) => decisions[s.id] === 'إعادة').length;
  const countGrad = students.filter((s) => decisions[s.id] === 'تخرج').length;
  const countNone = students.length - countPromote - countRepeat - countGrad;

  const handleExecute = async () => {
    if (saving) return;
    const list = students
      .filter((s) => decisions[s.id])
      .map((s) => ({student_id: s.id, decision: decisions[s.id] as 'نقل' | 'إعادة' | 'تخرج'}));
    if (list.length === 0) {
      onNotify('error', 'الرجاء تحديد قرار لطالب واحد على الأقل.');
      return;
    }
    if (!toGradeId || !targetYearId) {
      onNotify('error', 'الرجاء تحديد الصف والسنة المستهدفين.');
      return;
    }
    setSaving(true);
    try {
      const result = await executePromotions(toGradeId, targetYearId, list);
      setDecisions({});
      onNotify(
        'success',
        `تم تنفيذ النقل بنجاح — منقول: ${result.promoted}، إعادة: ${result.retained}، تخرج: ${result.graduated}.`
      );
      onDataChanged();
      void load();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'تعذر تنفيذ قرارات النقل.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] p-5 space-y-4">
        <h2 className="text-base font-bold text-[#1F0D30]">إعداد النقل</h2>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
          <select className={inputClass} value={fromGradeId} onChange={(e) => setFromGradeId(Number(e.target.value))}>
            {grades.map((g) => (
              <option key={g.id} value={g.id}>
                من: {g.name}
              </option>
            ))}
          </select>
          <select className={inputClass} value={toGradeId} onChange={(e) => setToGradeId(Number(e.target.value))}>
            {grades.map((g) => (
              <option key={g.id} value={g.id}>
                إلى: {g.name}
              </option>
            ))}
          </select>
          <select className={inputClass} value={targetYearId} onChange={(e) => setTargetYearId(Number(e.target.value))}>
            {years.map((y) => (
              <option key={y.id} value={y.id}>
                السنة الجديدة: {y.name}
              </option>
            ))}
          </select>
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-[#6E5A7F] whitespace-nowrap">حد النجاح</span>
            <input
              type="number"
              className={`${inputClass} tabular-nums`}
              value={passMark}
              onChange={(e) => setPassMark(Number(e.target.value))}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-[#6E5A7F]">تطبيق على الكل:</span>
            <button type="button" onClick={() => applyAll('نقل')} className={secondaryBtnClass}>
              نقل
            </button>
            <button type="button" onClick={() => applyAll('إعادة')} className={secondaryBtnClass}>
              إعادة
            </button>
            <button type="button" onClick={() => applyAll('تخرج')} className={secondaryBtnClass}>
              تخرج
            </button>
          </div>
          <button type="button" onClick={handleExecute} className={primaryBtnClass} disabled={saving}>
            <ArrowUp className="h-4 w-4" />
            {saving ? 'جاري التنفيذ...' : 'تنفيذ القرارات'}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3 border-t border-[#EFE4F6] pt-3 text-xs font-bold tabular-nums">
          <span className="text-[#4C0585]">نقل: {countPromote}</span>
          <span className="text-[#D5BBE6]">·</span>
          <span className="text-amber-700">إعادة: {countRepeat}</span>
          <span className="text-[#D5BBE6]">·</span>
          <span className="text-[#1F0D30]">تخرج: {countGrad}</span>
          <span className="text-[#D5BBE6]">·</span>
          <span className="text-red-600">بلا قرار: {countNone}</span>
        </div>
      </section>

      <section className="rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] overflow-hidden">
        <div className="flex items-center justify-between border-b border-[#EBDDF4] p-4">
          <h2 className="text-base font-bold text-[#1F0D30]">طلاب الصف</h2>
          <span className="text-xs font-semibold tabular-nums text-[#6E5A7F]">{students.length} طالب</span>
        </div>

        {students.length === 0 ? (
          <div className="p-6">
            <EmptyState title="لا يوجد طلاب في الصف المحدد" />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-sm">
              <thead>
                <tr className="border-b border-[#EBDDF4] bg-[#F3E7FA] text-xs font-bold text-[#4C0585]">
                  <th className="px-4 py-3">الطالب</th>
                  <th className="px-4 py-3">الشعبة الحالية</th>
                  <th className="px-4 py-3">المتوسط</th>
                  <th className="px-4 py-3">المتبقي عليه</th>
                  <th className="px-4 py-3">القرار</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFE4F6]">
                {students.map((st) => {
                  const avg = avgMap.get(st.id);
                  return (
                    <tr key={st.id}>
                      <td className="px-4 py-3 font-bold text-[#1F0D30]">{st.full_name}</td>
                      <td className="px-4 py-3">{st.section_name}</td>
                      <td className="px-4 py-3 tabular-nums text-[#6E5A7F]">
                        {avg !== undefined ? (
                          <span className={avg >= passMark ? 'font-bold text-[#4C0585]' : 'font-bold text-red-600'}>
                            {avg}%
                          </span>
                        ) : (
                          'بلا درجات'
                        )}
                      </td>
                      <td className="px-4 py-3 tabular-nums text-red-600">
                        {formatCurrencyFixed(st.remaining_amount)}
                      </td>
                      <td className="px-4 py-3">
                        <select
                          className={`${inputClass} w-36 py-1.5 text-xs`}
                          value={decisions[st.id] ?? ''}
                          onChange={(e) =>
                            setDecisions((prev) => ({...prev, [st.id]: e.target.value as Decision}))
                          }
                        >
                          <option value="">- اختر -</option>
                          <option value="نقل">نقل</option>
                          <option value="إعادة">إعادة</option>
                          <option value="تخرج">تخرج</option>
                        </select>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
