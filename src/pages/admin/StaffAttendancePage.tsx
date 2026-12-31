import {useEffect, useState} from 'react';
import {Printer, Save} from 'lucide-react';
import {
  getStaffAttendanceMonthlySummary,
  getStaffAttendanceRosterForDate,
  saveStaffAttendanceForDate,
} from '../../db/adminRepository';
import type {
  StaffAttendanceMonthlySummary,
  StaffAttendanceRow,
  StaffAttendanceStatus,
} from '../../types';
import {STAFF_ATTENDANCE_STATUSES} from '../../utils/admin';
import {getCurrentMonthISO, getTodayISO} from '../../utils/format';
import {
  inputClass,
  lavenderBtnClass,
  primaryBtnClass,
} from '../../components/ui';
import {
  PrintPreviewModal,
  ReportCardSection,
  ReportDataTable,
  ReportKpiGrid,
} from '../../components/PrintableReportLayout';

export function StaffAttendancePage({
  refreshKey,
  onNotify,
  onDataChanged,
}: {
  refreshKey: number;
  onNotify: (t: 'success' | 'error', m: string) => void;
  onDataChanged: () => void;
}) {
  const [date, setDate] = useState(getTodayISO());
  const [month, setMonth] = useState(getCurrentMonthISO());
  const [roster, setRoster] = useState<StaffAttendanceRow[]>([]);
  const [summary, setSummary] = useState<StaffAttendanceMonthlySummary[]>([]);
  const [saving, setSaving] = useState(false);
  const [printOpen, setPrintOpen] = useState(false);

  const loadRoster = async (d: string) => {
    const rows = await getStaffAttendanceRosterForDate(d);
    setRoster(rows);
  };

  const loadSummary = async (m: string) => {
    const rows = await getStaffAttendanceMonthlySummary(m);
    setSummary(rows);
  };

  useEffect(() => {
    void loadRoster(date);
  }, [date, refreshKey]);

  useEffect(() => {
    void loadSummary(month);
  }, [month, refreshKey]);

  const updateRow = (
    idx: number,
    patch: Partial<Pick<StaffAttendanceRow, 'status' | 'delay_minutes' | 'notes'>>
  ) => {
    setRoster((prev) => prev.map((row, i) => (i === idx ? {...row, ...patch} : row)));
  };

  const handleSave = async () => {
    if (roster.length === 0) {
      onNotify('error', 'لا يوجد معلمون أو موظفون لحفظ حضورهم.');
      return;
    }
    setSaving(true);
    try {
      await saveStaffAttendanceForDate(date, roster);
      onNotify('success', `تم حفظ حضور الموظفين ليوم ${date} بنجاح.`);
      await loadSummary(month);
      onDataChanged();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'تعذر حفظ سجل الحضور.');
    } finally {
      setSaving(false);
    }
  };

  const totalPresent = summary.reduce((s, r) => s + r.present_count, 0);
  const totalAbsent = summary.reduce((s, r) => s + r.excused_count + r.unexcused_count, 0);
  const totalLate = summary.reduce((s, r) => s + r.late_count, 0);
  const totalLeave = summary.reduce((s, r) => s + r.leave_count, 0);

  return (
    <div className="space-y-5">
      {/* Daily Attendance Card */}
      <section className="rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] overflow-hidden shadow-[0_1px_3px_rgba(76,5,133,0.04)]">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-base font-bold text-[#1F0D30]">حضور اليوم</h2>
            <div dir="ltr" className="w-[175px]">
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                aria-label="تاريخ الحضور"
                className={`${inputClass} py-1.5 text-left text-xs tabular-nums rounded-full`}
              />
            </div>
          </div>

          <button
            type="button"
            disabled={saving || roster.length === 0}
            onClick={() => void handleSave()}
            className={primaryBtnClass}
          >
            <Save className="h-4 w-4" />
            حفظ
          </button>
        </div>

        <p className="px-5 pb-3 text-xs text-[#6E5A7F]">
          الجميع &quot;حاضر&quot; افتراضياً — غيّر الاستثناءات فقط ثم احفظ. المعلمون بنظام الحصص تُسجّل حصصهم في صفحة حصص المعلمين.
        </p>

        <div className="overflow-x-auto border-t border-[#EBDDF4]">
          <table className="w-full text-right text-sm">
            <thead>
              <tr className="border-b border-[#EBDDF4] bg-[#F3E7FA] text-xs font-bold text-[#4C0585]">
                <th className="px-5 py-3">الاسم</th>
                <th className="px-5 py-3">الصفة</th>
                <th className="px-5 py-3">الحالة</th>
                <th className="px-5 py-3">دقائق التأخير</th>
                <th className="px-5 py-3">ملاحظة</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFE4F6]">
              {roster.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-5 py-12 text-center text-sm text-[#6E5A7F]">
                    لا يوجد معلمون أو موظفون
                  </td>
                </tr>
              ) : (
                roster.map((row, idx) => (
                  <tr
                    key={`${row.person_type}-${row.person_id}`}
                    className="transition hover:bg-[#F6EEFB]/60"
                  >
                    <td className="px-5 py-3 font-bold text-[#1F0D30] whitespace-nowrap">
                      {row.person_name}
                    </td>
                    <td className="px-5 py-3 text-xs text-[#6E5A7F] whitespace-nowrap">
                      {row.role_label}
                    </td>
                    <td className="px-5 py-3">
                      <select
                        value={row.status}
                        onChange={(e) => {
                          const nextStatus = e.target.value as StaffAttendanceStatus;
                          updateRow(idx, {
                            status: nextStatus,
                            delay_minutes: nextStatus === 'تأخير' ? row.delay_minutes : 0,
                          });
                        }}
                        className="min-w-[130px] rounded-lg border border-[#D5BBE6] bg-[#FFFDFE] px-2.5 py-1.5 text-xs font-semibold text-[#1F0D30] focus:border-[#4C0585] focus:outline-none focus:ring-2 focus:ring-[#4C0585]/15"
                      >
                        {STAFF_ATTENDANCE_STATUSES.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-5 py-3">
                      <input
                        type="number"
                        min={0}
                        max={600}
                        disabled={row.status !== 'تأخير'}
                        value={row.status === 'تأخير' ? row.delay_minutes : 0}
                        onChange={(e) =>
                          updateRow(idx, {delay_minutes: Math.max(0, Number(e.target.value || 0))})
                        }
                        className="w-24 rounded-lg border border-[#D5BBE6] bg-[#FFFDFE] px-2.5 py-1.5 text-center text-xs tabular-nums focus:border-[#4C0585] focus:outline-none disabled:bg-[#FBF7FE] disabled:text-[#9380A6]"
                      />
                    </td>
                    <td className="px-5 py-3">
                      <input
                        type="text"
                        value={row.notes}
                        onChange={(e) => updateRow(idx, {notes: e.target.value})}
                        placeholder="ملاحظة اختيارية..."
                        className="w-full min-w-[160px] rounded-lg border border-[#D5BBE6] bg-[#FFFDFE] px-2.5 py-1.5 text-xs focus:border-[#4C0585] focus:outline-none"
                      />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Monthly Summary Card */}
      <section className="rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] overflow-hidden shadow-[0_1px_3px_rgba(76,5,133,0.04)]">
        <div className="no-print flex flex-wrap items-center justify-between gap-3 px-5 py-4">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-base font-bold text-[#1F0D30]">ملخص الشهر</h2>
            <div dir="ltr" className="w-[185px]">
              <input
                type="month"
                value={month}
                onChange={(e) => setMonth(e.target.value)}
                aria-label="شهر الملخص"
                className={`${inputClass} py-1.5 text-left text-xs tabular-nums rounded-full`}
              />
            </div>
          </div>

          <button
            type="button"
            onClick={() => setPrintOpen(true)}
            className={lavenderBtnClass}
          >
            <Printer className="h-4 w-4" />
            طباعة الكشف
          </button>
        </div>

        <div className="overflow-x-auto border-t border-[#EBDDF4]">
          <table className="w-full text-right text-sm">
            <thead>
              <tr className="border-b border-[#EBDDF4] bg-[#F3E7FA] text-xs font-bold text-[#4C0585]">
                <th className="px-4 py-3">الاسم</th>
                <th className="px-4 py-3">الصفة</th>
                <th className="px-3 py-3 text-center">حاضر</th>
                <th className="px-3 py-3 text-center">بإذن</th>
                <th className="px-3 py-3 text-center">بدون إذن</th>
                <th className="px-3 py-3 text-center">تأخير</th>
                <th className="px-3 py-3 text-center">إجازة</th>
                <th className="px-3 py-3 text-center">رصيد الإجازات</th>
                <th className="px-3 py-3 text-center">مهمة</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFE4F6]">
              {summary.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-5 py-12 text-center text-sm text-[#6E5A7F]">
                    لا توجد سجلات لهذا الشهر
                  </td>
                </tr>
              ) : (
                summary.map((row) => (
                  <tr
                    key={`${row.person_type}-${row.person_id}`}
                    className="transition hover:bg-[#F6EEFB]/60"
                  >
                    <td className="px-4 py-3 font-bold text-[#1F0D30] whitespace-nowrap">
                      {row.person_name}
                    </td>
                    <td className="px-4 py-3 text-xs text-[#6E5A7F] whitespace-nowrap">
                      {row.role_label}
                    </td>
                    <td className="px-3 py-3 text-center font-bold tabular-nums text-emerald-700">
                      {row.present_count}
                    </td>
                    <td className="px-3 py-3 text-center font-semibold tabular-nums text-[#4C0585]">
                      {row.excused_count}
                    </td>
                    <td className="px-3 py-3 text-center font-bold tabular-nums text-red-600">
                      {row.unexcused_count}
                    </td>
                    <td className="px-3 py-3 text-center font-semibold tabular-nums text-amber-700">
                      {row.late_count}
                    </td>
                    <td className="px-3 py-3 text-center font-semibold tabular-nums text-[#422859]">
                      {row.leave_count}
                    </td>
                    <td className="px-3 py-3 text-center font-bold tabular-nums text-[#4C0585]">
                      {row.leave_balance}
                    </td>
                    <td className="px-3 py-3 text-center font-semibold tabular-nums text-[#422859]">
                      {row.mission_count}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Landscape A4 Monthly Attendance Print Preview */}
      <PrintPreviewModal
        open={printOpen}
        title="كشف حضور الموظفين الشهري"
        orientation="landscape"
        periodLabel={month}
        referenceCode={`ATT-${month}`}
        onClose={() => setPrintOpen(false)}
        signatureRightLabel="ختم وتوقيع الإدارة / الموارد البشرية"
        signatureLeftLabel="توقيع المدير العام"
      >
        <ReportKpiGrid
          items={[
            {label: 'إجمالي الموظفين والمعلمين', value: String(summary.length), tone: 'purple'},
            {label: 'إجمالي أيام الحضور', value: String(totalPresent), tone: 'emerald'},
            {label: 'الغياب (بإذن / بدون إذن)', value: String(totalAbsent), tone: totalAbsent > 0 ? 'red' : 'purple'},
            {label: 'التأخير / الإجازات', value: `${totalLate} / ${totalLeave}`, tone: 'amber'},
          ]}
        />
        <ReportCardSection title={`ملخص الحضور لشهر ${month}`}>
          <ReportDataTable
            headers={[
              'الاسم',
              'الصفة',
              'حاضر',
              'بإذن',
              'بدون إذن',
              'تأخير',
              'إجازة',
              'رصيد الإجازات',
              'مهمة',
            ]}
            rows={summary.map((r) => [
              r.person_name,
              r.role_label,
              r.present_count,
              r.excused_count,
              r.unexcused_count,
              r.late_count,
              r.leave_count,
              r.leave_balance,
              r.mission_count,
            ])}
            centerColumns={[2, 3, 4, 5, 6, 7, 8]}
            emptyText="لا توجد سجلات حضور لهذا الشهر"
          />
        </ReportCardSection>
      </PrintPreviewModal>
    </div>
  );
}
