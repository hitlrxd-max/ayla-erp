import {useEffect, useState} from 'react';
import {Check} from 'lucide-react';
import {
  getTeacherSessionsForDate,
  getTeacherSessionsMonthlySummary,
  saveTeacherSessionsForDate,
} from '../db/repository';
import type {TeacherSession, TeacherSessionMonthlySummary} from '../types';
import {formatCurrencyFixed, getCurrentMonthISO, getTodayISO, SESSION_REASONS} from '../utils/format';
import {inputClass, primaryBtnClass} from '../components/ui';

export function TeacherSessionsPage({
  refreshKey,
  onNotify,
  onDataChanged,
}: {
  refreshKey: number;
  onNotify: (t: 'success' | 'error', m: string) => void;
  onDataChanged: () => void;
}) {
  const [selectedDate, setSelectedDate] = useState(getTodayISO());
  const [selectedMonth, setSelectedMonth] = useState(getCurrentMonthISO());
  const [dailyRows, setDailyRows] = useState<TeacherSession[]>([]);
  const [monthlyRows, setMonthlyRows] = useState<TeacherSessionMonthlySummary[]>([]);

  const loadDaily = async () => setDailyRows(await getTeacherSessionsForDate(selectedDate));
  const loadMonthly = async () => setMonthlyRows(await getTeacherSessionsMonthlySummary(selectedMonth));

  useEffect(() => {
    void loadDaily();
  }, [refreshKey, selectedDate]);

  useEffect(() => {
    void loadMonthly();
  }, [refreshKey, selectedMonth]);

  const updateRow = (idx: number, patch: Partial<TeacherSession>) => {
    setDailyRows((prev) => {
      const next = [...prev];
      next[idx] = {...next[idx], ...patch, status: 'معدل'};
      return next;
    });
  };

  const handleSaveDaily = async () => {
    await saveTeacherSessionsForDate(
      selectedDate,
      dailyRows.map((r) => ({
        teacher_id: r.teacher_id,
        scheduled_count: r.scheduled_count,
        actual_count: r.actual_count,
        reason: r.reason,
        notes: r.notes,
      }))
    );
    onNotify('success', `تم حفظ حصص اليوم (${selectedDate}) بنجاح.`);
    onDataChanged();
    void loadDaily();
    void loadMonthly();
  };

  return (
    <div className="space-y-5">
      {/* Upper Card: Daily Sessions */}
      <section className="rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EBDDF4] p-4">
          <div>
            <h2 className="text-base font-bold text-[#1F0D30]">حصص اليوم</h2>
            <p className="text-xs text-[#6E5A7F]">
              عدّل عدد الحصص الفعلية عند وجود غياب أو إلغاء وحدد السبب، ثم اضغط حفظ حصص اليوم.
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <div dir="ltr">
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="rounded-lg border border-[#D5BBE6] bg-[#FFFDFE] px-3 py-2 text-left text-xs font-semibold tabular-nums"
              />
            </div>
            <button type="button" onClick={handleSaveDaily} className={primaryBtnClass}>
              <Check className="h-4 w-4" />
              حفظ حصص اليوم
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-right text-sm">
            <thead>
              <tr className="border-b border-[#EBDDF4] bg-[#F3E7FA] text-xs font-bold text-[#4C0585]">
                <th className="px-4 py-3">المعلم</th>
                <th className="px-4 py-3 text-center">المجدولة</th>
                <th className="px-4 py-3 text-center">الفعلية</th>
                <th className="px-4 py-3">السبب</th>
                <th className="px-4 py-3 text-center">الحالة</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFE4F6]">
              {dailyRows.map((r, idx) => {
                const modified = r.actual_count !== r.scheduled_count;
                return (
                  <tr key={r.teacher_id} className="hover:bg-[#F6EEFB]/75">
                    <td className="px-4 py-3 font-bold text-[#1F0D30]">{r.teacher_name}</td>
                    <td className="px-4 py-3 text-center tabular-nums font-semibold text-[#6E5A7F]">
                      {r.scheduled_count}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <input
                        type="number"
                        min={0}
                        max={12}
                        value={r.actual_count}
                        onChange={(e) => updateRow(idx, {actual_count: Number(e.target.value)})}
                        className={`w-20 rounded-lg border px-2 py-1.5 text-center font-bold tabular-nums focus:outline-none ${
                          modified
                            ? 'border-amber-500 bg-amber-50 text-amber-900 ring-2 ring-amber-200'
                            : 'border-[#D5BBE6] bg-[#FFFDFE] text-[#1F0D30] focus:border-[#4C0585]'
                        }`}
                      />
                    </td>
                    <td className="px-4 py-3">
                      <select
                        className={`${inputClass} py-1.5 text-xs`}
                        value={r.reason}
                        onChange={(e) => updateRow(idx, {reason: e.target.value})}
                      >
                        <option value="">-- لا يوجد --</option>
                        {SESSION_REASONS.filter(Boolean).map((reason) => (
                          <option key={reason} value={reason}>
                            {reason}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span
                        className={`inline-block rounded-md border px-2.5 py-0.5 text-xs font-bold ${
                          r.status === 'محفوظ'
                            ? 'border-[#4C0585]/30 bg-[#4C0585]/10 text-[#4C0585]'
                            : 'border-amber-300 bg-amber-50 text-amber-800'
                        }`}
                      >
                        {r.status}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Lower Card: Monthly Summary */}
      <section className="rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EBDDF4] p-4">
          <h2 className="text-base font-bold text-[#1F0D30]">ملخص الشهر</h2>
          <div dir="ltr">
            <input
              type="month"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="rounded-lg border border-[#D5BBE6] bg-[#FFFDFE] px-3 py-2 text-left text-xs font-semibold tabular-nums"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-right text-sm">
            <thead>
              <tr className="border-b border-[#EBDDF4] bg-[#F3E7FA] text-xs font-bold text-[#4C0585]">
                <th className="px-4 py-3">المعلم</th>
                <th className="px-4 py-3 text-center">أيام مسجلة</th>
                <th className="px-4 py-3 text-center">إجمالي الحصص</th>
                <th className="px-4 py-3">سعر الحصة</th>
                <th className="px-4 py-3">المستحق</th>
                <th className="px-4 py-3">ملاحظات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFE4F6]">
              {monthlyRows.map((m) => (
                <tr key={m.teacher_id} className="hover:bg-[#F6EEFB]/75">
                  <td className="px-4 py-3 font-bold text-[#1F0D30]">{m.teacher_name}</td>
                  <td className="px-4 py-3 text-center tabular-nums">{m.days_logged}</td>
                  <td className="px-4 py-3 text-center tabular-nums font-bold">{m.total_sessions}</td>
                  <td className="px-4 py-3 tabular-nums text-[#6E5A7F]">
                    {formatCurrencyFixed(m.session_rate)}
                  </td>
                  <td className="px-4 py-3 font-bold tabular-nums text-[#4C0585]">
                    {formatCurrencyFixed(m.amount_due)}
                  </td>
                  <td className="px-4 py-3 text-xs text-[#6E5A7F]">{m.notes || '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
