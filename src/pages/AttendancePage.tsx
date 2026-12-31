import {useEffect, useState} from 'react';
import {Check, ClipboardCheck, Printer, Search, Trash2} from 'lucide-react';
import {
  deleteAttendance,
  getAttendance,
  getGrades,
  getStudents,
  saveBulkAttendance,
} from '../db/repository';
import type {AttendanceRecord, Grade, Student} from '../types';
import {formatLocalDateISO, getTodayISO} from '../utils/format';
import {
  EmptyState,
  inputClass,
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

export function AttendancePage({
  refreshKey,
  onNotify,
  onDataChanged,
}: {
  refreshKey: number;
  onNotify: (t: 'success' | 'error', m: string) => void;
  onDataChanged: () => void;
}) {
  const today = getTodayISO();
  const [grades, setGrades] = useState<Grade[]>([]);
  const [selectedGradeId, setSelectedGradeId] = useState<number>(0);
  const [selectedDate, setSelectedDate] = useState(today);
  const [filterGradeId, setFilterGradeId] = useState<number | ''>('');
  const [fromDate, setFromDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 14);
    return formatLocalDateISO(d);
  });
  const [toDate, setToDate] = useState(today);
  const [search, setSearch] = useState('');
  const [records, setRecords] = useState<AttendanceRecord[]>([]);

  const [bulkOpen, setBulkOpen] = useState(false);
  const [printOpen, setPrintOpen] = useState(false);
  const [bulkStudents, setBulkStudents] = useState<Student[]>([]);
  const [bulkStatus, setBulkStatus] = useState<Record<number, AttendanceRecord['status']>>({});
  const [bulkNotes, setBulkNotes] = useState<Record<number, string>>({});
  const [saving, setSaving] = useState(false);

  const load = async () => {
    const g = await getGrades();
    setGrades(g);
    if (g.length > 0 && !g.some((x) => x.id === selectedGradeId)) {
      setSelectedGradeId(g[0].id);
    }
    const activeGrade = filterGradeId ? Number(filterGradeId) : undefined;
    const rows = await getAttendance({
      gradeId: activeGrade,
      fromDate: fromDate || undefined,
      toDate: toDate || undefined,
      search,
    });
    setRecords(rows);
  };

  useEffect(() => {
    void load();
  }, [refreshKey, filterGradeId, fromDate, toDate, search]);

  const openBulkModal = async () => {
    if (!selectedGradeId) {
      onNotify('error', 'الرجاء إضافة صف دراسي أولاً من صفحة «الصفوف والشعب».');
      return;
    }
    try {
      const [st, existing] = await Promise.all([
        getStudents({gradeId: selectedGradeId}),
        getAttendance({
          gradeId: selectedGradeId,
          fromDate: selectedDate,
          toDate: selectedDate,
        }),
      ]);
      const existingByStudent = new Map(existing.map((r) => [r.student_id, r]));
      setBulkStudents(st);
      const initStatus: Record<number, AttendanceRecord['status']> = {};
      const initNotes: Record<number, string> = {};
      st.forEach((s) => {
        const saved = existingByStudent.get(s.id);
        initStatus[s.id] = saved ? saved.status : 'حاضر';
        initNotes[s.id] = saved ? saved.notes || '' : '';
      });
      setBulkStatus(initStatus);
      setBulkNotes(initNotes);
      setBulkOpen(true);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'تعذر تحميل بيانات الحضور.');
    }
  };

  const handleSaveBulk = async () => {
    if (saving) return;
    setSaving(true);
    try {
      await saveBulkAttendance(
        selectedGradeId,
        selectedDate,
        bulkStudents.map((s) => ({
          student_id: s.id,
          status: bulkStatus[s.id] ?? 'حاضر',
          notes: bulkNotes[s.id] ?? '',
        }))
      );
      setBulkOpen(false);
      onNotify('success', `تم حفظ حضور الصف ليوم ${selectedDate}.`);
      onDataChanged();
      void load();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'تعذر حفظ الحضور.');
    } finally {
      setSaving(false);
    }
  };

  const statusColor = (status: AttendanceRecord['status']) => {
    if (status === 'حاضر') return 'text-emerald-700 bg-emerald-50 border-emerald-200';
    if (status === 'غائب') return 'text-red-700 bg-red-50 border-red-200';
    if (status === 'متأخر') return 'text-amber-700 bg-amber-50 border-amber-200';
    return 'text-[#422859] bg-[#F3E7FA] border-[#D5BBE6]';
  };

  const presentCount = records.filter((r) => r.status === 'حاضر').length;
  const absentCount = records.filter((r) => r.status === 'غائب').length;
  const lateCount = records.filter((r) => r.status === 'متأخر').length;

  return (
    <div className="space-y-5">
      {/* Bulk Entry Card */}
      <section className="rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] p-5">
        <h2 className="mb-3 text-base font-bold text-[#1F0D30]">تسجيل حضور صف كامل</h2>
        <div className="flex flex-wrap items-center gap-3">
          <select
            className="min-w-[200px] flex-1 rounded-lg border border-[#D5BBE6] bg-[#FFFDFE] px-3 py-2 text-sm"
            value={selectedGradeId}
            onChange={(e) => setSelectedGradeId(Number(e.target.value))}
          >
            {grades.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
          <div dir="ltr">
            <input
              type="date"
              className="min-w-[180px] rounded-lg border border-[#D5BBE6] bg-[#FFFDFE] px-3 py-2 text-left text-sm tabular-nums"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
            />
          </div>
          <button type="button" onClick={openBulkModal} className={primaryBtnClass}>
            <ClipboardCheck className="h-4 w-4" />
            تحديد حضور الطلاب
          </button>
          <button type="button" onClick={() => setPrintOpen(true)} className={secondaryBtnClass}>
            <Printer className="h-4 w-4" />
            كشف اليوم / الشهر
          </button>
        </div>
      </section>

      {/* History Card */}
      <section className="rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] overflow-hidden">
        <div className="no-print flex flex-wrap items-center justify-between gap-3 border-b border-[#EBDDF4] p-4">
          <h2 className="text-base font-bold text-[#1F0D30]">سجل الحضور والغياب</h2>
          <div className="flex flex-wrap items-center gap-2">
            <select
              className="rounded-lg border border-[#D5BBE6] bg-[#FFFDFE] px-2.5 py-1.5 text-xs font-semibold"
              value={filterGradeId}
              onChange={(e) => setFilterGradeId(e.target.value ? Number(e.target.value) : '')}
            >
              <option value="">كل الصفوف</option>
              {grades.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
            <div dir="ltr">
              <input
                type="date"
                className="rounded-lg border border-[#D5BBE6] bg-[#FFFDFE] px-2.5 py-1.5 text-left text-xs tabular-nums"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
              />
            </div>
            <span className="text-xs text-[#6E5A7F]">إلى</span>
            <div dir="ltr">
              <input
                type="date"
                className="rounded-lg border border-[#D5BBE6] bg-[#FFFDFE] px-2.5 py-1.5 text-left text-xs tabular-nums"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
              />
            </div>
            <div className="relative">
              <Search className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6E5A7F]" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="بحث..."
                className="w-36 rounded-lg border border-[#D5BBE6] bg-[#FBF7FE] py-1.5 pl-2 pr-8 text-xs focus:border-[#4C0585] focus:bg-[#FFFDFE] focus:outline-none"
              />
            </div>
          </div>
        </div>

        {records.length === 0 ? (
          <div className="p-6">
            <EmptyState title="لا توجد سجلات حضور في هذه الفترة" description="اختر صفاً واضغط على «تحديد حضور الطلاب» لبدء التسجيل." />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-sm">
              <thead>
                <tr className="border-b border-[#EBDDF4] bg-[#F3E7FA] text-xs font-bold text-[#4C0585]">
                  <th className="px-4 py-3">الطالب</th>
                  <th className="px-4 py-3">الصف</th>
                  <th className="px-4 py-3">الشعبة</th>
                  <th className="px-4 py-3">التاريخ</th>
                  <th className="px-4 py-3">الحالة</th>
                  <th className="px-4 py-3">ملاحظات</th>
                  <th className="no-print px-4 py-3 text-center">إجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFE4F6]">
                {records.map((r) => (
                  <tr key={r.id} className="hover:bg-[#F6EEFB]/75">
                    <td className="px-4 py-3 font-bold text-[#1F0D30]">{r.student_name}</td>
                    <td className="px-4 py-3 text-[#422859]">{r.grade_name}</td>
                    <td className="px-4 py-3">{r.section_name}</td>
                    <td className="px-4 py-3 tabular-nums text-[#6E5A7F]">{r.date}</td>
                    <td className="px-4 py-3">
                      <span className={`inline-block rounded-md border px-2.5 py-0.5 text-xs font-bold ${statusColor(r.status)}`}>
                        {r.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-[#6E5A7F]">{r.notes || '-'}</td>
                    <td className="no-print px-4 py-3 text-center">
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteAttendance(r.id);
                          onNotify('success', 'تم حذف السجل.');
                          void load();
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

      <Modal open={bulkOpen} title="تسجيل حضور الطلاب" subtitle={`التاريخ: ${selectedDate}`} onClose={() => setBulkOpen(false)}>
        <div className="space-y-2.5">
          {bulkStudents.length === 0 ? (
            <EmptyState title="لا يوجد طلاب مسجلون في هذا الصف" />
          ) : (
            bulkStudents.map((st) => (
              <div
                key={st.id}
                className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-[#EBDDF4] px-3.5 py-2.5"
              >
                <span className="min-w-[140px] flex-1 text-sm font-bold text-[#1F0D30]">{st.full_name}</span>
                <input
                  type="text"
                  placeholder="ملاحظة..."
                  value={bulkNotes[st.id] ?? ''}
                  onChange={(e) =>
                    setBulkNotes((prev) => ({
                      ...prev,
                      [st.id]: e.target.value,
                    }))
                  }
                  className={`${inputClass} w-40 py-1.5 text-xs`}
                />
                <select
                  className={`${inputClass} w-28 py-1.5 text-xs font-semibold`}
                  value={bulkStatus[st.id] ?? 'حاضر'}
                  onChange={(e) =>
                    setBulkStatus((prev) => ({
                      ...prev,
                      [st.id]: e.target.value as AttendanceRecord['status'],
                    }))
                  }
                >
                  <option value="حاضر">حاضر</option>
                  <option value="غائب">غائب</option>
                  <option value="متأخر">متأخر</option>
                  <option value="بعذر">بعذر</option>
                </select>
              </div>
            ))
          )}
        </div>
        <div className="mt-5 flex items-center justify-end gap-3 border-t border-[#EBDDF4] pt-4">
          <button type="button" onClick={() => setBulkOpen(false)} className={secondaryBtnClass} disabled={saving}>
            إلغاء
          </button>
          <button
            type="button"
            onClick={handleSaveBulk}
            className={primaryBtnClass}
            disabled={saving || bulkStudents.length === 0}
          >
            <Check className="h-4 w-4" />
            {saving ? 'جاري الحفظ...' : 'حفظ الجميع'}
          </button>
        </div>
      </Modal>

      <PrintPreviewModal
        open={printOpen}
        title="كشف الحضور والغياب للطلاب"
        orientation="landscape"
        periodLabel={`${fromDate || 'البداية'} إلى ${toDate || 'اليوم'}`}
        referenceCode={`STU-ATT-${getTodayISO().replace(/-/g, '')}`}
        onClose={() => setPrintOpen(false)}
      >
        <ReportKpiGrid
          items={[
            {label: 'إجمالي السجلات', value: String(records.length), tone: 'purple'},
            {label: 'حاضر', value: String(presentCount), tone: 'emerald'},
            {label: 'غائب', value: String(absentCount), tone: absentCount > 0 ? 'red' : 'purple'},
            {label: 'متأخر', value: String(lateCount), tone: 'amber'},
          ]}
        />
        <ReportCardSection title="سجل الحضور والغياب">
          <ReportDataTable
            headers={['الطالب', 'الصف', 'الشعبة', 'التاريخ', 'الحالة', 'ملاحظات']}
            rows={records.map((r) => [
              r.student_name || '-',
              r.grade_name || '-',
              r.section_name || '-',
              r.date,
              r.status,
              r.notes || '-',
            ])}
            ltrColumns={[3]}
            centerColumns={[2, 3, 4]}
            emptyText="لا توجد سجلات حضور في هذه الفترة"
          />
        </ReportCardSection>
      </PrintPreviewModal>
    </div>
  );
}
