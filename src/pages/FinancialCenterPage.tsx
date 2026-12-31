import {useEffect, useState} from 'react';
import {AlertTriangle, Check, Lock, Printer, Trash2} from 'lucide-react';
import {
  deleteDiscount,
  getAcademicYears,
  getCashCountForDate,
  getCashSummaryForDate,
  getDiscounts,
  getFinancialReport,
  getFinancialSettings,
  getStudents,
  saveCashCount,
  saveDiscount,
  saveFinancialSettings,
} from '../db/repository';
import type {AcademicYear, CashCount, CashLedgerEntry, Discount, Student} from '../types';
import {formatCurrencyFixed, getTodayISO} from '../utils/format';
import {
  EmptyState,
  inputClass,
  labelClass,
  primaryBtnClass,
  secondaryBtnClass,
} from '../components/ui';
import {
  PrintPreviewModal,
  ReportCardSection,
  ReportDataTable,
  ReportKpiGrid,
} from '../components/PrintableReportLayout';

type TabKey = 'report' | 'cash_ledger' | 'discounts' | 'settings';

export function FinancialCenterPage({
  refreshKey,
  onNotify,
  onDataChanged,
}: {
  refreshKey: number;
  onNotify: (t: 'success' | 'error', m: string) => void;
  onDataChanged: () => void;
}) {
  const [tab, setTab] = useState<TabKey>('report');

  const tabs: Array<{key: TabKey; label: string}> = [
    {key: 'report', label: 'التقرير المالي'},
    {key: 'cash_ledger', label: 'دفتر الصندوق'},
    {key: 'discounts', label: 'الخصومات'},
    {key: 'settings', label: 'الإعدادات المالية'},
  ];

  return (
    <div className="space-y-5">
      {/* Top Sub-Tabs */}
      <div className="no-print flex flex-wrap items-center gap-1 rounded-xl border border-[#EBDDF4] bg-[#FFFDFE] p-1.5 w-fit">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key)}
            className={`rounded-lg px-4 py-2 text-xs font-bold transition whitespace-nowrap cursor-pointer ${
              tab === t.key
                ? 'bg-[#4C0585] text-white'
                : 'text-[#6E5A7F] hover:bg-[#F3E7FA] hover:text-[#1F0D30]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'report' && <ReportTab refreshKey={refreshKey} onSwitchTab={setTab} />}
      {tab === 'cash_ledger' && (
        <CashLedgerTab refreshKey={refreshKey} onNotify={onNotify} onDataChanged={onDataChanged} />
      )}
      {tab === 'discounts' && (
        <DiscountsTab refreshKey={refreshKey} onNotify={onNotify} onDataChanged={onDataChanged} />
      )}
      {tab === 'settings' && (
        <SettingsTab refreshKey={refreshKey} onNotify={onNotify} onDataChanged={onDataChanged} />
      )}
    </div>
  );
}

function ReportTab({
  refreshKey,
  onSwitchTab,
}: {
  refreshKey: number;
  onSwitchTab: (t: TabKey) => void;
}) {
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [printOpen, setPrintOpen] = useState(false);
  const [report, setReport] = useState<Awaited<ReturnType<typeof getFinancialReport>> | null>(null);

  useEffect(() => {
    void getFinancialReport(fromDate || undefined, toDate || undefined).then(setReport);
  }, [refreshKey, fromDate, toDate]);

  if (!report) return <div className="h-40 animate-pulse rounded-2xl bg-[#FFFDFE] border border-[#EBDDF4]" />;

  return (
    <div className="space-y-5">
      {/* Filter Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] p-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="text-xs font-bold text-[#422859]">الفترة</span>
          <div dir="ltr">
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="rounded-lg border border-[#D5BBE6] bg-[#FFFDFE] px-3 py-1.5 text-left text-xs tabular-nums"
            />
          </div>
          <span className="text-xs text-[#6E5A7F]">إلى</span>
          <div dir="ltr">
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="rounded-lg border border-[#D5BBE6] bg-[#FFFDFE] px-3 py-1.5 text-left text-xs tabular-nums"
            />
          </div>
          <button
            type="button"
            onClick={() => {
              setFromDate('');
              setToDate('');
            }}
            className={secondaryBtnClass}
          >
            كل الفترة
          </button>
        </div>
        <button type="button" onClick={() => setPrintOpen(true)} className={primaryBtnClass}>
          <Printer className="h-4 w-4" />
          طباعة
        </button>
      </div>

      {report.settings.opening_balance === 0 && (
        <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-900">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-600" />
            <span>لم يُحدد الرصيد الافتتاحي للسنة الدراسية بعد (0 د.ل حالياً).</span>
          </div>
          <button
            type="button"
            onClick={() => onSwitchTab('settings')}
            className="rounded-lg border border-amber-400 bg-[#FFFDFE] px-3 py-1 text-xs font-bold hover:bg-amber-100 cursor-pointer"
          >
            تعديل الإعدادات المالية
          </button>
        </div>
      )}

      {/* Top Summaries */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Receivables (الذمم) */}
        <section className="rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] p-5 space-y-3">
          <h3 className="text-base font-bold text-[#1F0D30]">الذمم والمستحقات</h3>
          <div className="space-y-2 text-sm">
            <LineItem label="متبقي رسوم هذه السنة (بعد الخصومات)" value={report.remainingTuition} tone="red" />
            <LineItem label="متبقي الاشتراكات والخدمات" value={report.remainingServices} tone="red" />
            <div className="flex justify-between border-t border-[#EBDDF4] pt-2 font-extrabold text-[#1F0D30]">
              <span>إجمالي الذمم</span>
              <span className="tabular-nums text-red-600">{formatCurrencyFixed(report.totalReceivables)}</span>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2 pt-2 text-xs sm:grid-cols-4">
            <AgingBox label="حالي" value={report.aging.current} />
            <AgingBox label="1-30 يوم" value={report.aging.d1_30} />
            <AgingBox label="31-60 يوم" value={report.aging.d31_60} />
            <AgingBox label="+60 يوم" value={report.aging.d61_plus} />
          </div>
        </section>

        {/* Cash (النقد) */}
        <section className="rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] p-5 space-y-3">
          <h3 className="text-base font-bold text-[#1F0D30]">الحركة النقدية</h3>
          <div className="space-y-2 text-sm">
            <LineItem label="تحصيل الرسوم والأقساط" value={report.feeInflow} tone="emerald" />
            <LineItem label="تحصيل الخدمات والاشتراكات" value={report.svcInflow} tone="emerald" />
            <LineItem label="إجمالي الداخل" value={report.totalInflows} tone="emerald" bold />
            <LineItem label="المصاريف التشغيلية" value={report.expensesOut} tone="red" />
            <LineItem label="الرواتب المصروفة" value={report.payrollOut} tone="red" />
            <div className="flex justify-between border-t border-[#EBDDF4] pt-2 font-extrabold text-[#1F0D30]">
              <span>صافي التدفق النقدي</span>
              <span className={`tabular-nums ${report.netCashFlow >= 0 ? 'text-emerald-700' : 'text-red-600'}`}>
                {formatCurrencyFixed(report.netCashFlow)}
              </span>
            </div>
          </div>
        </section>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <MiniKpi label="متوقع تحصيله الشهر القادم" value={formatCurrencyFixed(report.nextMonthExpected)} />
        <MiniKpi label="نسبة الرواتب من الدخل" value={`${report.payrollSharePercent}%`} />
        <MiniKpi label="متوسط المحصل لكل طالب" value={formatCurrencyFixed(report.avgCollectedPerStudent)} />
        <MiniKpi label="التزامات حصص المعلمين" value={formatCurrencyFixed(report.teacherSessionDue)} />
      </div>

      {/* Breakdown Cards */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className="rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] p-5">
          <h3 className="mb-3 text-sm font-bold text-[#1F0D30]">الحركة شهراً بشهر</h3>
          {report.monthlyBreakdown.length === 0 ? (
            <p className="text-xs text-[#6E5A7F]">لا توجد حركات مسجلة.</p>
          ) : (
            <table className="w-full text-right text-xs">
              <thead>
                <tr className="border-b border-[#EBDDF4] bg-[#F3E7FA] font-bold text-[#4C0585]">
                  <th className="px-3 py-2">الشهر</th>
                  <th className="px-3 py-2">الداخل</th>
                  <th className="px-3 py-2">الخارج</th>
                  <th className="px-3 py-2">الصافي</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFE4F6]">
                {report.monthlyBreakdown.map((m) => (
                  <tr key={m.month} className="hover:bg-[#F6EEFB]/75">
                    <td className="px-3 py-2 tabular-nums font-semibold">{m.month}</td>
                    <td className="px-3 py-2 tabular-nums text-emerald-700 font-bold">{formatCurrencyFixed(m.inflow)}</td>
                    <td className="px-3 py-2 tabular-nums text-red-600">{formatCurrencyFixed(m.outflow)}</td>
                    <td className={`px-3 py-2 tabular-nums font-bold ${m.inflow - m.outflow >= 0 ? 'text-[#4C0585]' : 'text-red-600'}`}>{formatCurrencyFixed(m.inflow - m.outflow)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <section className="rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] p-5">
          <h3 className="mb-3 text-sm font-bold text-[#4C0585]">التحصيل حسب الصف</h3>
          {report.byGrade.length === 0 ? (
            <p className="text-xs text-[#6E5A7F]">لا توجد بيانات بعد.</p>
          ) : (
            <table className="w-full text-right text-xs">
              <thead>
                <tr className="border-b border-[#EBDDF4] bg-[#F3E7FA] font-bold text-[#4C0585]">
                  <th className="px-3 py-2">الصف</th>
                  <th className="px-3 py-2">المحصل</th>
                  <th className="px-3 py-2">المطلوب</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFE4F6]">
                {report.byGrade.map((g) => (
                  <tr key={g.grade_name} className="hover:bg-[#F6EEFB]/75">
                    <td className="px-3 py-2 font-semibold">{g.grade_name}</td>
                    <td className="px-3 py-2 tabular-nums font-bold text-emerald-700">{formatCurrencyFixed(g.collected)}</td>
                    <td className="px-3 py-2 tabular-nums text-[#6E5A7F]">{formatCurrencyFixed(g.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <section className="rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] p-5">
          <h3 className="mb-3 text-sm font-bold text-[#4C0585]">التحصيل حسب طريقة الدفع</h3>
          {report.byMethod.length === 0 ? (
            <p className="text-xs text-[#6E5A7F]">لا توجد بيانات بعد.</p>
          ) : (
            <div className="space-y-2 text-xs">
              {report.byMethod.map((m) => (
                <div key={m.method} className="flex justify-between rounded-lg bg-[#FBF7FE] px-3 py-2">
                  <span className="font-semibold">{m.method}</span>
                  <span className="font-bold tabular-nums text-emerald-700">{formatCurrencyFixed(m.total)}</span>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] p-5">
          <h3 className="mb-3 text-sm font-bold text-[#4C0585]">المصاريف حسب الفئة</h3>
          {report.expensesByCategory.length === 0 ? (
            <p className="text-xs text-[#6E5A7F]">لا توجد بيانات بعد.</p>
          ) : (
            <div className="space-y-2 text-xs">
              {report.expensesByCategory.map((e) => (
                <div key={e.category} className="flex justify-between rounded-lg bg-[#FBF7FE] px-3 py-2">
                  <span className="font-semibold">{e.category}</span>
                  <span className="font-bold tabular-nums text-red-600">{formatCurrencyFixed(e.total)}</span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Top Debtors */}
      <section className="rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] p-5">
        <h3 className="mb-3 text-sm font-bold text-[#4C0585]">أكبر المدينين</h3>
        {report.topDebtors.length === 0 ? (
          <p className="text-xs text-[#6E5A7F]">لا توجد مديونيات مسجلة بعد.</p>
        ) : (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {report.topDebtors.map((d) => (
              <div key={d.student_id} className="flex items-center justify-between rounded-xl border border-[#EBDDF4] px-3 py-2.5 text-xs">
                <div className="min-w-0">
                  <div className="truncate font-bold text-[#1F0D30]">{d.full_name}</div>
                  <div className="text-[#6E5A7F]">{d.grade_name}</div>
                </div>
                <span className="font-bold tabular-nums text-red-600 mr-2">{formatCurrencyFixed(d.remaining)}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      <PrintPreviewModal
        open={printOpen}
        title="التقرير المالي الشامل"
        periodLabel={fromDate || toDate ? `${fromDate || 'البداية'} إلى ${toDate || 'اليوم'}` : 'كل الفترة'}
        referenceCode={`FIN-${getTodayISO().replace(/-/g, '')}`}
        onClose={() => setPrintOpen(false)}
      >
        <ReportKpiGrid
          items={[
            {label: 'إجمالي الداخل', value: formatCurrencyFixed(report.totalInflows), tone: 'emerald'},
            {label: 'المصاريف التشغيلية', value: formatCurrencyFixed(report.expensesOut), tone: 'red'},
            {label: 'الرواتب المصروفة', value: formatCurrencyFixed(report.payrollOut), tone: 'amber'},
            {
              label: 'صافي التدفق النقدي',
              value: formatCurrencyFixed(report.netCashFlow),
              tone: report.netCashFlow >= 0 ? 'emerald' : 'red',
            },
          ]}
        />
        <ReportCardSection title="ملخص الذمم والمستحقات" avoidBreak>
          <ReportDataTable
            headers={['البند', 'المبلغ (د.ل)']}
            rows={[
              ['متبقي رسوم هذه السنة (بعد الخصومات)', formatCurrencyFixed(report.remainingTuition)],
              ['متبقي الاشتراكات والخدمات', formatCurrencyFixed(report.remainingServices)],
              ['إجمالي الذمم', formatCurrencyFixed(report.totalReceivables)],
              ['التزامات حصص المعلمين', formatCurrencyFixed(report.teacherSessionDue)],
            ]}
          />
        </ReportCardSection>
        <ReportCardSection title="الحركة شهراً بشهر">
          <ReportDataTable
            headers={['الشهر', 'الداخل (د.ل)', 'الخارج (د.ل)', 'الصافي (د.ل)']}
            rows={report.monthlyBreakdown.map((m) => [
              m.month,
              formatCurrencyFixed(m.inflow),
              formatCurrencyFixed(m.outflow),
              formatCurrencyFixed(m.inflow - m.outflow),
            ])}
            ltrColumns={[0]}
            centerColumns={[0]}
          />
        </ReportCardSection>
        <ReportCardSection title="التحصيل حسب الصف">
          <ReportDataTable
            headers={['الصف', 'المحصل (د.ل)', 'المطلوب (د.ل)']}
            rows={report.byGrade.map((g) => [
              g.grade_name,
              formatCurrencyFixed(g.collected),
              formatCurrencyFixed(g.total),
            ])}
          />
        </ReportCardSection>
      </PrintPreviewModal>
    </div>
  );
}

function CashLedgerTab({
  refreshKey,
  onNotify,
  onDataChanged,
}: {
  refreshKey: number;
  onNotify: (t: 'success' | 'error', m: string) => void;
  onDataChanged: () => void;
}) {
  const [date, setDate] = useState(getTodayISO());
  const [entries, setEntries] = useState<CashLedgerEntry[]>([]);
  const [summary, setSummary] = useState({
    openingBalance: 0,
    previousDaysNetCash: 0,
    todayCashInflow: 0,
    todayCashOutflow: 0,
    expectedCash: 0,
    nonCashInflow: 0,
    nonCashOutflow: 0,
  });
  const [existingCount, setExistingCount] = useState<CashCount | null>(null);
  const [countedInput, setCountedInput] = useState<string>('');
  const [notes, setNotes] = useState('');
  const [printOpen, setPrintOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const load = async () => {
    const [cashData, count] = await Promise.all([
      getCashSummaryForDate(date),
      getCashCountForDate(date),
    ]);
    setEntries(cashData.entries);
    setSummary({
      openingBalance: cashData.openingBalance,
      previousDaysNetCash: cashData.previousDaysNetCash,
      todayCashInflow: cashData.todayCashInflow,
      todayCashOutflow: cashData.todayCashOutflow,
      expectedCash: cashData.expectedCash,
      nonCashInflow: cashData.nonCashInflow,
      nonCashOutflow: cashData.nonCashOutflow,
    });
    setExistingCount(count);
    if (count) {
      setCountedInput(String(count.counted_amount));
      setNotes(count.notes);
    } else {
      // Never auto-fill counted amount with expected — must be physically counted by user!
      setCountedInput('');
      setNotes('');
    }
  };

  useEffect(() => {
    void load();
  }, [refreshKey, date]);

  const hasCountedValue = countedInput.trim() !== '' && Number.isFinite(Number(countedInput));
  const countedNumber = hasCountedValue ? Number(countedInput) : 0;
  const variance = hasCountedValue ? Number((countedNumber - summary.expectedCash).toFixed(2)) : null;

  const handleSaveCount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    if (!hasCountedValue || countedNumber < 0) {
      onNotify('error', 'الرجاء إدخال المبلغ المعدود فعلياً في الصندوق.');
      return;
    }
    setSaving(true);
    try {
      await saveCashCount({
        count_date: date,
        expected_amount: summary.expectedCash,
        counted_amount: countedNumber,
        notes,
      });
      onNotify('success', 'تم حفظ جرد الصندوق بنجاح.');
      onDataChanged();
      void load();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'الفترة مقفلة أو تعذر حفظ الجرد.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] p-4">
        <div className="flex items-center gap-2.5">
          <label className="text-xs font-bold text-[#422859]">اليوم</label>
          <div dir="ltr">
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="rounded-lg border border-[#D5BBE6] bg-[#FFFDFE] px-3 py-2 text-left text-xs font-semibold tabular-nums"
            />
          </div>
        </div>
        <button type="button" onClick={() => setPrintOpen(true)} className={secondaryBtnClass}>
          <Printer className="h-4 w-4" />
          طباعة الدفتر
        </button>
      </div>

      <section className="rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] overflow-hidden">
        {entries.length === 0 ? (
          <div className="p-6">
            <EmptyState title={`لا توجد حركات مالية بتاريخ ${date}`} description="جرب اختيار يوم آخر به تحصيلات أو مصاريف مسجلة." />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-sm">
              <thead>
                <tr className="border-b border-[#EBDDF4] bg-[#F3E7FA] text-xs font-bold text-[#4C0585]">
                  <th className="px-4 py-3">المرجع</th>
                  <th className="px-4 py-3">النوع</th>
                  <th className="px-4 py-3">البيان</th>
                  <th className="px-4 py-3">الطريقة</th>
                  <th className="px-4 py-3">داخل</th>
                  <th className="px-4 py-3">خارج</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFE4F6]">
                {entries.map((en) => (
                  <tr key={en.ref}>
                    <td className="px-4 py-3 tabular-nums text-xs text-[#6E5A7F]">
                      <span dir="ltr">{en.ref}</span>
                    </td>
                    <td className="px-4 py-3 font-semibold">{en.entry_type}</td>
                    <td className="px-4 py-3">{en.description}</td>
                    <td className="px-4 py-3 text-xs text-[#6E5A7F]">{en.method}</td>
                    <td className="px-4 py-3 font-bold tabular-nums text-emerald-700">
                      {en.inflow > 0 ? formatCurrencyFixed(en.inflow) : '-'}
                    </td>
                    <td className="px-4 py-3 font-bold tabular-nums text-red-600">
                      {en.outflow > 0 ? formatCurrencyFixed(en.outflow) : '-'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className="rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] p-5 space-y-2.5">
          <h3 className="text-base font-bold text-[#1F0D30]">ملخص الصندوق النقدي</h3>
          <div className="flex justify-between text-sm text-[#422859]">
            <span>الرصيد الافتتاحي للسنة</span>
            <span className="tabular-nums font-bold text-[#4C0585]">{formatCurrencyFixed(summary.openingBalance)}</span>
          </div>
          <div className="flex justify-between text-sm text-[#422859]">
            <span>صافي النقد المرحّل من أيام سابقة</span>
            <span className={`tabular-nums font-bold ${summary.previousDaysNetCash >= 0 ? 'text-emerald-700' : 'text-red-600'}`}>
              {formatCurrencyFixed(summary.previousDaysNetCash)}
            </span>
          </div>
          <LineItem label="الداخل النقدي اليوم" value={summary.todayCashInflow} tone="emerald" />
          <LineItem label="الخارج النقدي اليوم" value={summary.todayCashOutflow} tone="red" />
          <div className="flex justify-between border-t border-[#EBDDF4] pt-2 text-sm font-extrabold">
            <span>المفترض في الصندوق (نقدي فقط)</span>
            <span className="tabular-nums text-[#1F0D30]">{formatCurrencyFixed(summary.expectedCash)}</span>
          </div>
          {(summary.nonCashInflow > 0 || summary.nonCashOutflow > 0) && (
            <div className="mt-2 rounded-xl border border-[#EBDDF4] bg-[#FBF7FE] p-3 text-xs text-[#422859] space-y-1">
              <div className="font-bold text-[#4C0585]">حركات غير نقدية اليوم (مستثناة من رصيد الصندوق)</div>
              <div className="flex justify-between">
                <span>تحويلات / بطاقات / شيكات داخلة</span>
                <span className="tabular-nums font-bold text-emerald-700">{formatCurrencyFixed(summary.nonCashInflow)}</span>
              </div>
              <div className="flex justify-between">
                <span>مدفوعات غير نقدية خارجة</span>
                <span className="tabular-nums font-bold text-red-600">{formatCurrencyFixed(summary.nonCashOutflow)}</span>
              </div>
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-base font-bold text-[#1F0D30]">جرد الصندوق</h3>
            {existingCount && <span className="text-xs font-bold text-[#4C0585]">محفوظ</span>}
          </div>
          <form onSubmit={handleSaveCount} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={labelClass}>النقد المعدود فعلياً (د.ل) *</label>
                <input
                  type="number"
                  required
                  min={0}
                  step="any"
                  className={`${inputClass} tabular-nums`}
                  value={countedInput}
                  onChange={(e) => setCountedInput(e.target.value)}
                  placeholder="أدخل المبلغ بعد العد الفعلي"
                />
              </div>
              <div>
                <label className={labelClass}>الفرق (العجز / الزيادة)</label>
                <div
                  className={`rounded-lg border px-3 py-2 text-sm font-bold tabular-nums ${
                    variance === null
                      ? 'border-[#EBDDF4] bg-[#FBF7FE] text-[#6E5A7F]'
                      : variance === 0
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                        : 'border-amber-300 bg-amber-50 text-amber-900'
                  }`}
                >
                  {variance === null ? '-' : formatCurrencyFixed(variance)}
                </div>
              </div>
            </div>
            <div>
              <label className={labelClass}>ملاحظة</label>
              <input
                className={inputClass}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="ملاحظات الجرد اليومي..."
              />
            </div>
            <button type="submit" className={primaryBtnClass} disabled={saving}>
              <Check className="h-4 w-4" />
              {saving ? 'جاري الحفظ...' : 'حفظ الجرد'}
            </button>
          </form>
        </section>
      </div>

      <PrintPreviewModal
        open={printOpen}
        title="دفتر الصندوق اليومي"
        periodLabel={date}
        referenceCode={`CSH-${date.replace(/-/g, '')}`}
        onClose={() => setPrintOpen(false)}
      >
        <ReportKpiGrid
          items={[
            {label: 'الرصيد الافتتاحي + المرحّل', value: formatCurrencyFixed(summary.openingBalance + summary.previousDaysNetCash), tone: 'purple'},
            {label: 'الداخل النقدي', value: formatCurrencyFixed(summary.todayCashInflow), tone: 'emerald'},
            {label: 'الخارج النقدي', value: formatCurrencyFixed(summary.todayCashOutflow), tone: 'red'},
            {label: 'المفترض بالصندوق', value: formatCurrencyFixed(summary.expectedCash), tone: 'amber'},
          ]}
        />
        <ReportCardSection title={`حركات اليوم ${date}`}>
          <ReportDataTable
            headers={['المرجع', 'النوع', 'البيان', 'الطريقة', 'داخل (د.ل)', 'خارج (د.ل)']}
            rows={entries.map((en) => [
              en.ref,
              en.entry_type,
              en.description,
              en.method,
              en.inflow > 0 ? formatCurrencyFixed(en.inflow) : '-',
              en.outflow > 0 ? formatCurrencyFixed(en.outflow) : '-',
            ])}
            ltrColumns={[0]}
            centerColumns={[3]}
          />
        </ReportCardSection>
      </PrintPreviewModal>
    </div>
  );
}

function DiscountsTab({
  refreshKey,
  onNotify,
  onDataChanged,
}: {
  refreshKey: number;
  onNotify: (t: 'success' | 'error', m: string) => void;
  onDataChanged: () => void;
}) {
  const [students, setStudents] = useState<Student[]>([]);
  const [discounts, setDiscounts] = useState<Discount[]>([]);
  const [form, setForm] = useState({student_id: 0, amount: 0, reason: '', discount_date: getTodayISO()});
  const [saving, setSaving] = useState(false);

  const load = async () => {
    const [st, d] = await Promise.all([getStudents(), getDiscounts()]);
    setStudents(st);
    setDiscounts(d);
    if (st.length && !st.some((x) => x.id === form.student_id)) {
      setForm((prev) => ({...prev, student_id: st[0].id}));
    }
  };

  useEffect(() => {
    void load();
  }, [refreshKey]);

  const totalDiscounts = discounts.reduce((s, d) => s + d.amount, 0);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    if (!form.student_id || form.amount <= 0 || !form.reason.trim()) {
      onNotify('error', 'الرجاء اختيار الطالب وإدخال قيمة الخصم والسبب.');
      return;
    }
    setSaving(true);
    try {
      await saveDiscount(form);
      setForm((prev) => ({...prev, amount: 0, reason: ''}));
      onNotify('success', 'تم تسجيل الخصم وتوزيعه على الأقساط غير المدفوعة بنجاح.');
      onDataChanged();
      void load();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'الفترة مقفلة أو تعذر تسجيل الخصم.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] p-5">
        <h3 className="mb-1 text-base font-bold text-[#1F0D30]">منح خصم</h3>
        <p className="mb-4 text-xs text-[#6E5A7F]">
          تُسجَّل الخصومات كقيود تدقيق مستقلة وتُوزع تلقائياً على الأقساط غير المدفوعة للطالب.
        </p>
        <form onSubmit={handleSave} className="grid grid-cols-1 gap-3 md:grid-cols-4 items-end">
          <div>
            <label className={labelClass}>الطالب *</label>
            <select
              className={inputClass}
              value={form.student_id}
              onChange={(e) => setForm({...form, student_id: Number(e.target.value)})}
            >
              {students.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.full_name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelClass}>قيمة الخصم (د.ل) *</label>
            <input
              type="number"
              required
              min={0.01}
              step="any"
              className={`${inputClass} tabular-nums`}
              value={form.amount || ''}
              onChange={(e) => setForm({...form, amount: Number(e.target.value)})}
            />
          </div>
          <div>
            <label className={labelClass}>السبب *</label>
            <input
              required
              className={inputClass}
              value={form.reason}
              onChange={(e) => setForm({...form, reason: e.target.value})}
              placeholder="مثال: خصم إخوة / تفوق"
            />
          </div>
          <button type="submit" className={primaryBtnClass} disabled={saving}>
            {saving ? 'جاري التسجيل...' : 'تسجيل الخصم'}
          </button>
        </form>
      </section>

      <section className="rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] overflow-hidden">
        <div className="flex items-center justify-between border-b border-[#EBDDF4] px-5 py-3.5">
          <h3 className="text-base font-bold text-[#1F0D30]">الخصومات الممنوحة</h3>
          <span className="text-xs font-bold tabular-nums text-[#4C0585]">
            الإجمالي: {formatCurrencyFixed(totalDiscounts)}
          </span>
        </div>
        {discounts.length === 0 ? (
          <div className="p-6">
            <EmptyState title="لا توجد خصومات ممنوحة" />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-sm">
              <thead>
                <tr className="border-b border-[#EBDDF4] bg-[#F3E7FA] text-xs font-bold text-[#4C0585]">
                  <th className="px-4 py-3">الطالب</th>
                  <th className="px-4 py-3">الصف</th>
                  <th className="px-4 py-3">القيمة</th>
                  <th className="px-4 py-3">السبب</th>
                  <th className="px-4 py-3">التاريخ</th>
                  <th className="px-4 py-3 text-center">حذف</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFE4F6]">
                {discounts.map((d) => (
                  <tr key={d.id}>
                    <td className="px-4 py-3 font-bold text-[#1F0D30]">{d.student_name}</td>
                    <td className="px-4 py-3 text-[#6E5A7F]">{d.grade_name}</td>
                    <td className="px-4 py-3 font-bold tabular-nums text-[#4C0585]">
                      {formatCurrencyFixed(d.amount)}
                    </td>
                    <td className="px-4 py-3">{d.reason}</td>
                    <td className="px-4 py-3 tabular-nums text-[#6E5A7F]">
                      <span dir="ltr">{d.discount_date}</span>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await deleteDiscount(d.id);
                            onNotify('success', 'تم حذف الخصم وإعادة توزيعه على الأقساط.');
                            onDataChanged();
                            void load();
                          } catch (err) {
                            onNotify('error', err instanceof Error ? err.message : 'الفترة مقفلة.');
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
    </div>
  );
}

function SettingsTab({
  refreshKey,
  onNotify,
  onDataChanged,
}: {
  refreshKey: number;
  onNotify: (t: 'success' | 'error', m: string) => void;
  onDataChanged: () => void;
}) {
  const [years, setYears] = useState<AcademicYear[]>([]);
  const [selectedYearId, setSelectedYearId] = useState<number>(0);
  const [openingBalance, setOpeningBalance] = useState<number>(0);
  const [lockedUntil, setLockedUntil] = useState<string>('');
  const [savingOpening, setSavingOpening] = useState(false);
  const [savingLock, setSavingLock] = useState(false);

  const loadSettings = async (yId?: number) => {
    const yrs = await getAcademicYears();
    setYears(yrs);
    const active = yId ?? yrs.find((y) => y.is_current)?.id ?? yrs[0]?.id ?? 0;
    setSelectedYearId(active);
    const s = await getFinancialSettings(active || undefined);
    setOpeningBalance(s.opening_balance);
    setLockedUntil(s.locked_until_date);
  };

  useEffect(() => {
    void loadSettings();
  }, [refreshKey]);

  const handleSaveOpening = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingOpening) return;
    setSavingOpening(true);
    try {
      await saveFinancialSettings({academic_year_id: selectedYearId, opening_balance: openingBalance});
      onNotify('success', 'تم حفظ الرصيد الافتتاحي للسنة.');
      onDataChanged();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'تعذر حفظ الرصيد الافتتاحي.');
    } finally {
      setSavingOpening(false);
    }
  };

  const handleSaveLock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingLock) return;
    setSavingLock(true);
    try {
      await saveFinancialSettings({academic_year_id: selectedYearId, locked_until_date: lockedUntil});
      onNotify('success', lockedUntil ? `تم إقفال الفترة المالية حتى ${lockedUntil} (يشمل جميع السنوات).` : 'تم إلغاء قفل الفترة المالية.');
      onDataChanged();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'تعذر حفظ إعداد القفل.');
    } finally {
      setSavingLock(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
      <section className="rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] p-5">
        <h3 className="text-base font-bold text-[#1F0D30]">الرصيد الافتتاحي للسنة</h3>
        <p className="mt-1 mb-4 text-xs text-[#6E5A7F]">
          رصيد الصندوق والبنك عند بداية السنة الدراسية المحددة.
        </p>
        <form onSubmit={handleSaveOpening} className="space-y-4">
          <div>
            <label className={labelClass}>السنة الدراسية</label>
            <select
              className={inputClass}
              value={selectedYearId}
              onChange={(e) => void loadSettings(Number(e.target.value))}
            >
              {years.map((y) => (
                <option key={y.id} value={y.id}>
                  {y.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelClass}>الرصيد الافتتاحي (د.ل)</label>
            <input
              type="number"
              step="any"
              className={`${inputClass} tabular-nums`}
              value={openingBalance}
              onChange={(e) => setOpeningBalance(Number(e.target.value))}
            />
          </div>
          <button type="submit" className={primaryBtnClass} disabled={savingOpening}>
            <Check className="h-4 w-4" />
            {savingOpening ? 'جاري الحفظ...' : 'حفظ'}
          </button>
        </form>
      </section>

      <section className="rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] p-5">
        <div className="flex items-center gap-2">
          <Lock className="h-4.5 w-4.5 text-[#4C0585]" />
          <h3 className="text-base font-bold text-[#1F0D30]">إقفال الفترة</h3>
        </div>
        <p className="mt-1 mb-4 text-xs text-[#6E5A7F]">
          لن يُسمح بتعديل أو حذف أو تسجيل أي قيود مالية (تحصيل، مصاريف، رواتب، خصومات، جرد صندوق، حصص معلمين) في تاريخ يساوي أو يسبق تاريخ الإقفال عبر جميع السنوات.
        </p>
        <form onSubmit={handleSaveLock} className="space-y-4">
          <div>
            <label className={labelClass}>مقفل حتى تاريخ</label>
            <div dir="ltr">
              <input
                type="date"
                className={`${inputClass} text-left tabular-nums`}
                value={lockedUntil}
                onChange={(e) => setLockedUntil(e.target.value)}
              />
            </div>
          </div>
          <div className="rounded-lg bg-[#FBF7FE] px-3 py-2 text-xs font-semibold text-[#422859]">
            {lockedUntil ? `الفترة مقفلة حالياً حتى ${lockedUntil}` : 'الفترة مفتوحة — لا يوجد قفل نشط حالياً'}
          </div>
          <div className="flex items-center gap-2">
            <button type="submit" className={primaryBtnClass} disabled={savingLock}>
              {savingLock ? 'جاري الحفظ...' : 'حفظ الإقفال'}
            </button>
            {lockedUntil && (
              <button
                type="button"
                disabled={savingLock}
                onClick={async () => {
                  setSavingLock(true);
                  try {
                    setLockedUntil('');
                    await saveFinancialSettings({academic_year_id: selectedYearId, locked_until_date: ''});
                    onNotify('success', 'تم فتح الفترة المالية.');
                    onDataChanged();
                  } catch (err) {
                    onNotify('error', err instanceof Error ? err.message : 'تعذر إلغاء القفل.');
                  } finally {
                    setSavingLock(false);
                  }
                }}
                className={secondaryBtnClass}
              >
                إلغاء القفل
              </button>
            )}
          </div>
        </form>
      </section>
    </div>
  );
}

function LineItem({label, value, tone, bold}: {label: string; value: number; tone: 'emerald' | 'red'; bold?: boolean}) {
  return (
    <div className={`flex justify-between ${bold ? 'font-bold text-[#1F0D30]' : 'text-[#422859]'}`}>
      <span>{label}</span>
      <span className={`tabular-nums font-bold ${tone === 'emerald' ? 'text-emerald-700' : 'text-red-600'}`}>
        {formatCurrencyFixed(value)}
      </span>
    </div>
  );
}

function AgingBox({label, value}: {label: string; value: number}) {
  return (
    <div className="rounded-lg border border-[#EBDDF4] bg-[#FBF7FE] p-2.5 text-center">
      <div className="text-[11px] text-[#6E5A7F]">{label}</div>
      <div className="mt-0.5 font-bold tabular-nums text-[#4C0585]">{formatCurrencyFixed(value)}</div>
    </div>
  );
}

function MiniKpi({label, value}: {label: string; value: string}) {
  return (
    <div className="rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] p-4 shadow-[0_1px_3px_rgba(76,5,133,0.04)]">
      <div className="text-xs text-[#6E5A7F]">{label}</div>
      <div className="mt-1.5 text-2xl font-extrabold tabular-nums text-[#4C0585]">{value}</div>
    </div>
  );
}
