import {useEffect, useState} from 'react';
import {
  AlertTriangle,
  ArrowUp,
  Banknote,
  Calendar,
  CreditCard,
  DollarSign,
  Receipt,
  TrendingUp,
  UserCheck,
  Users,
  Wallet,
} from 'lucide-react';
import {getDashboardStats} from '../db/repository';
import type {DashboardStats, RouteId} from '../types';
import {formatCurrencyFixed, formatNumber} from '../utils/format';

export function DashboardPage({
  refreshKey,
  onNavigate,
}: {
  refreshKey: number;
  onNavigate: (route: RouteId) => void;
}) {
  const [stats, setStats] = useState<DashboardStats | null>(null);

  useEffect(() => {
    void getDashboardStats().then(setStats);
  }, [refreshKey]);

  if (!stats) {
    return (
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {[1, 2, 3].map((i) => (
          <div key={i} className="h-32 animate-pulse rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE]" />
        ))}
      </div>
    );
  }

  const maxDayAmount = Math.max(100, ...stats.last7Days.map((d) => d.amount));

  return (
    <div className="space-y-5">
      {/* Primary KPI Row */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] p-5 shadow-[0_1px_3px_rgba(76,5,133,0.04)]">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#F3E7FA] text-[#4C0585]">
            <Calendar className="h-5 w-5" />
          </div>
          <div className="mt-4 text-3xl font-extrabold tabular-nums text-[#4C0585]">
            {formatCurrencyFixed(stats.totalCollected)}
          </div>
          <div className="mt-1 text-xs font-medium text-[#6E5A7F]">إجمالي المحصل</div>
        </div>

        <div className="rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] p-5 shadow-[0_1px_3px_rgba(76,5,133,0.04)]">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-red-50 text-red-600">
            <Wallet className="h-5 w-5" />
          </div>
          <div className="mt-4 text-3xl font-extrabold tabular-nums text-[#4C0585]">
            {formatCurrencyFixed(stats.totalRemaining)}
          </div>
          <div className="mt-1 text-xs font-medium text-[#6E5A7F]">المتبقي على الطلاب</div>
        </div>

        <div className="rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] p-5 shadow-[0_1px_3px_rgba(76,5,133,0.04)]">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#DBB5EE]/35 text-[#4C0585]">
            <Users className="h-5 w-5" />
          </div>
          <div className="mt-4 text-3xl font-extrabold tabular-nums text-[#4C0585]">
            {formatNumber(stats.studentsCount)}
          </div>
          <div className="mt-1 text-xs font-medium text-[#6E5A7F]">عدد الطلاب</div>
        </div>
      </div>

      {/* Attention Strip */}
      {(stats.overdueInstallmentsCount > 0 || (stats.studentsCount > 0 && !stats.todayAttendanceLogged)) && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300/80 bg-amber-50/70 px-5 py-3.5">
          <div className="flex items-center gap-2.5 text-sm font-bold text-amber-900">
            <AlertTriangle className="h-4.5 w-4.5 text-amber-600" />
            <span>يحتاج انتباهك</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {stats.overdueInstallmentsCount > 0 && (
              <button
                type="button"
                onClick={() => onNavigate('installments')}
                className="rounded-lg border border-amber-400 bg-[#FFFDFE] px-3.5 py-1.5 text-xs font-semibold text-amber-900 transition hover:bg-amber-100 cursor-pointer tabular-nums"
              >
                {stats.overdueInstallmentsCount} قسطاً متأخراً
              </button>
            )}
            {stats.studentsCount > 0 && !stats.todayAttendanceLogged && (
              <button
                type="button"
                onClick={() => onNavigate('attendance')}
                className="rounded-lg border border-amber-400 bg-[#FFFDFE] px-3.5 py-1.5 text-xs font-semibold text-amber-900 transition hover:bg-amber-100 cursor-pointer"
              >
                لم يُسجَّل حضور اليوم
              </button>
            )}
          </div>
        </div>
      )}

      {/* Secondary KPI Grid (2 rows x 4 cols) */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard icon={UserCheck} value={formatNumber(stats.teachersCount)} label="المعلمون" tone="neutral" />
        <StatCard icon={Wallet} value={formatCurrencyFixed(stats.totalFees)} label="إجمالي الرسوم" tone="neutral" />
        <StatCard icon={TrendingUp} value={formatNumber(stats.paidInstallmentsCount)} label="أقساط مدفوعة" tone="emerald" />
        <StatCard icon={Calendar} value={formatNumber(stats.unpaidInstallmentsCount)} label="أقساط غير مدفوعة" tone="amber" />

        <StatCard icon={ArrowUp} value={formatNumber(stats.overdueInstallmentsCount)} label="أقساط متأخرة" tone="red" />
        <StatCard icon={Receipt} value={formatCurrencyFixed(stats.totalExpenses)} label="إجمالي المصاريف" tone="red" />
        <StatCard icon={Banknote} value={formatCurrencyFixed(stats.totalPayroll)} label="إجمالي الرواتب المصروفة" tone="amber" />
        <StatCard
          icon={DollarSign}
          value={formatCurrencyFixed(stats.netFinancialPosition)}
          label="صافي الوضع المالي"
          tone={stats.netFinancialPosition >= 0 ? 'emerald' : 'red'}
        />
      </div>

      {/* Collection Rate by Grade */}
      <section className="rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] p-5 shadow-[0_1px_3px_rgba(76,5,133,0.04)]">
        <h2 className="mb-5 text-base font-bold text-[#4C0585]">نسبة السداد حسب الصف</h2>
        {stats.gradeCollections.length === 0 ? (
          <p className="py-6 text-center text-xs text-[#6E5A7F]">لا توجد بيانات بعد — أضف الصفوف والطلاب لمتابعة نسب السداد.</p>
        ) : (
          <div className="space-y-4">
            {stats.gradeCollections.map((g) => (
              <div key={g.grade_id}>
                <div className="mb-1.5 flex items-center justify-between text-xs">
                  <div className="font-bold text-[#1F0D30]">
                    {g.grade_name}{' '}
                    <span className="font-normal text-[#6E5A7F]">({g.students_count} طالب)</span>
                  </div>
                  <div className="tabular-nums text-[#6E5A7F]">
                    {formatCurrencyFixed(g.collected)} من {formatCurrencyFixed(g.total)}
                  </div>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#EFE4F6]">
                  <div
                    className="h-full rounded-full bg-[#4C0585] transition-all duration-300"
                    style={{width: `${Math.min(100, Math.max(0, g.percent))}%`}}
                  />
                </div>
                <div className="mt-1 text-[11px] font-bold tabular-nums text-[#4C0585]">{g.percent}%</div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Bottom Split: 7-Day Collection & Latest Payments + Right Column */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="space-y-5 lg:col-span-8">
          {/* 7-Day Bar Chart */}
          <section className="rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] p-5 shadow-[0_1px_3px_rgba(76,5,133,0.04)]">
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2 text-base font-bold text-[#4C0585]">
                <CreditCard className="h-4.5 w-4.5 text-[#4C0585]" />
                <h2>التحصيل خلال 7 أيام</h2>
              </div>
              <span className="text-xs font-semibold tabular-nums text-[#6E5A7F]">
                الإجمالي: {formatCurrencyFixed(stats.last7DaysTotal)}
              </span>
            </div>
            <div className="grid h-40 grid-cols-7 items-end gap-2 pt-4">
              {stats.last7Days.map((day) => {
                const heightPct = day.amount > 0 ? Math.max(12, (day.amount / maxDayAmount) * 100) : 6;
                return (
                  <div key={day.date} className="flex h-full flex-col items-center justify-end gap-2">
                    <div
                      title={`${day.date}: ${formatCurrencyFixed(day.amount)}`}
                      className={`w-full rounded-t-lg transition-all ${
                        day.amount > 0 ? 'bg-[#4C0585]' : 'bg-[#EFE4F6]'
                      }`}
                      style={{height: `${heightPct}%`}}
                    />
                    <span className={`text-[11px] font-medium ${day.amount > 0 ? 'text-[#1F0D30] font-bold' : 'text-[#6E5A7F]'}`}>
                      {day.day_label}
                    </span>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Recent Payments */}
          <section className="rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] p-5 shadow-[0_1px_3px_rgba(76,5,133,0.04)]">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-bold text-[#4C0585]">آخر الدفعات</h2>
              <button
                type="button"
                onClick={() => onNavigate('installments')}
                className="text-xs font-semibold text-[#4C0585] hover:underline cursor-pointer"
              >
                عرض جدول الأقساط
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-right text-sm">
                <thead>
                  <tr className="border-b border-[#EBDDF4] bg-[#F3E7FA] text-xs font-bold text-[#4C0585]">
                    <th className="rounded-r-lg px-3 py-2.5">الطالب</th>
                    <th className="px-3 py-2.5">القسط</th>
                    <th className="px-3 py-2.5">المبلغ</th>
                    <th className="rounded-l-lg px-3 py-2.5">التاريخ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFE4F6]">
                  {stats.recentPayments.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-8 text-center text-xs text-[#6E5A7F]">
                        لا توجد دفعات مسجلة بعد.
                      </td>
                    </tr>
                  ) : (
                    stats.recentPayments.map((p) => (
                      <tr key={p.id} className="transition hover:bg-[#F6EEFB]/75">
                        <td className="px-3 py-3 font-semibold text-[#1F0D30]">{p.student_name}</td>
                        <td className="px-3 py-3 text-[#6E5A7F]">{p.installment_label}</td>
                        <td className="px-3 py-3 font-bold tabular-nums text-emerald-700">
                          {formatCurrencyFixed(p.amount)}
                        </td>
                        <td className="px-3 py-3 tabular-nums text-[#6E5A7F]">{p.paid_at}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>

        {/* Side Column */}
        <div className="space-y-5 lg:col-span-4">
          <section className="rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] p-5 shadow-[0_1px_3px_rgba(76,5,133,0.04)]">
            <h2 className="mb-4 flex items-center gap-2 text-base font-bold text-[#4C0585]">
              <ArrowUp className="h-4 w-4 text-red-600" />
              أعلى الطلاب مديونية
            </h2>
            {stats.topDebtors.length === 0 ? (
              <p className="py-6 text-center text-xs text-[#6E5A7F]">لا توجد مديونيات مسجلة بعد.</p>
            ) : (
              <div className="divide-y divide-[#EFE4F6]">
                {stats.topDebtors.map((d) => (
                  <div key={d.student_id} className="flex items-center justify-between py-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#F3E7FA] text-xs font-bold text-[#4C0585]">
                        {d.full_name.trim().charAt(0)}
                      </div>
                      <div className="min-w-0">
                        <div className="truncate text-xs font-bold text-[#1F0D30]">{d.full_name}</div>
                        <div className="text-[11px] text-[#6E5A7F]">{d.grade_name}</div>
                      </div>
                    </div>
                    <span className="shrink-0 text-xs font-bold tabular-nums text-red-600">
                      {formatCurrencyFixed(d.remaining)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] p-5 shadow-[0_1px_3px_rgba(76,5,133,0.04)]">
            <h2 className="mb-2 text-base font-bold text-[#4C0585]">الحضور اليوم</h2>
            {stats.todayAttendanceLogged ? (
              <div className="flex items-center justify-between text-sm">
                <span className="text-emerald-700 font-bold tabular-nums">
                  حاضر: {stats.todayPresentCount}
                </span>
                <span className="text-red-600 font-bold tabular-nums">
                  غائب: {stats.todayAbsentCount}
                </span>
              </div>
            ) : (
              <p className="text-center text-xs text-[#6E5A7F] py-4">لم يُسجَّل حضور اليوم بعد</p>
            )}
          </section>

          <section className="rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] p-5 text-center shadow-[0_1px_3px_rgba(76,5,133,0.04)]">
            <h2 className="text-base font-bold text-[#4C0585]">متوسط الدرجات العام</h2>
            <div className="mt-3 text-4xl font-extrabold tabular-nums text-[#4C0585]">
              {stats.averageGrade}%
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

function StatCard({
  icon: Icon,
  value,
  label,
  tone,
}: {
  icon: typeof Users;
  value: string;
  label: string;
  tone: 'emerald' | 'red' | 'amber' | 'neutral';
}) {
  const toneClass =
    tone === 'emerald'
      ? 'bg-emerald-50 text-emerald-700'
      : tone === 'red'
      ? 'bg-red-50 text-red-600'
      : tone === 'amber'
      ? 'bg-amber-50 text-amber-700'
      : 'bg-[#F3E7FA] text-[#4C0585]';

  return (
    <div className="rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] p-5 shadow-[0_1px_3px_rgba(76,5,133,0.04)]">
      <div className={`flex h-9 w-9 items-center justify-center rounded-xl ${toneClass}`}>
        <Icon className="h-4.5 w-4.5" />
      </div>
      <div className="mt-3 text-2xl font-extrabold tabular-nums text-[#4C0585]">{value}</div>
      <div className="mt-1 text-xs font-medium text-[#6E5A7F]">{label}</div>
    </div>
  );
}
