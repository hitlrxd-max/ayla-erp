import {useEffect, useState} from 'react';
import {ArrowUp, Calendar} from 'lucide-react';
import {
  copyFeesToYear,
  generateInstallmentsIdempotent,
  getAcademicYears,
  getFees,
  getStudents,
  saveAcademicYear,
} from '../db/repository';
import type {AcademicYear, RouteId} from '../types';
import {formatCurrencyFixed, getTodayISO} from '../utils/format';
import {inputClass, labelClass, primaryBtnClass, secondaryBtnClass} from '../components/ui';

export function StartOfYearPage({
  refreshKey,
  onNavigate,
  onNotify,
  onDataChanged,
}: {
  refreshKey: number;
  onNavigate: (r: RouteId) => void;
  onNotify: (t: 'success' | 'error', m: string) => void;
  onDataChanged: () => void;
}) {
  const [years, setYears] = useState<AcademicYear[]>([]);
  const currentYear = years.find((y) => y.is_current) ?? years[0];

  const [newYearForm, setNewYearForm] = useState({
    name: '2026 / 2027',
    start_date: '2026-09-01',
    end_date: '2027-06-30',
  });
  const [copyFromYearId, setCopyFromYearId] = useState<number>(0);
  const [increasePct, setIncreasePct] = useState<number>(0);
  const [copyPreview, setCopyPreview] = useState<string>('');

  const [instCount, setInstCount] = useState<number>(3);
  const [firstDueDate, setFirstDueDate] = useState<string>(getTodayISO());
  const [intervalMonths, setIntervalMonths] = useState<number>(1);
  const [instPreview, setInstPreview] = useState<string>('');

  const load = async () => {
    const y = await getAcademicYears();
    setYears(y);
    if (y.length && !copyFromYearId) setCopyFromYearId(y[0].id);
  };

  useEffect(() => {
    void load();
  }, [refreshKey]);

  const handleCreateYear = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await saveAcademicYear({
        name: newYearForm.name,
        start_date: newYearForm.start_date,
        end_date: newYearForm.end_date,
        status: 'مفتوحة',
        is_current: 0,
      });
      onNotify('success', `تم إنشاء السنة الدراسية ${newYearForm.name} كسنة مفتوحة.`);
      onDataChanged();
      void load();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'تعذر إنشاء السنة.');
    }
  };

  const handleCopyPreview = async () => {
    if (!copyFromYearId) {
      setCopyPreview('لا توجد سنة مصدر محددة.');
      return;
    }
    const fees = await getFees({yearId: copyFromYearId});
    const sample = fees
      .map((f) => `${f.grade_name}: ${formatCurrencyFixed(Math.round(f.amount * (1 + increasePct / 100)))}`)
      .join(' · ');
    setCopyPreview(sample || 'لا توجد رسوم في السنة المصدر.');
  };

  const handleCopyFees = async () => {
    const targetYear = years.find((y) => !y.is_current) ?? currentYear;
    if (!copyFromYearId || !targetYear) {
      onNotify('error', 'الرجاء إضافة سنة دراسية أولاً.');
      return;
    }
    const count = await copyFeesToYear(copyFromYearId, targetYear.id, increasePct);
    onNotify('success', `تم نسخ ${count} سجل رسوم إلى السنة ${targetYear.name}.`);
    onDataChanged();
  };

  const handleInstPreview = async () => {
    const students = await getStudents();
    setInstPreview(`سيتم معالجة ${students.length} طالب منتظم بواقع ${instCount} أقساط دون تكرار الموجود مسبقاً.`);
  };

  const handleGenerateInstallments = async () => {
    const yearId = currentYear?.id ?? 0;
    if (!yearId) {
      onNotify('error', 'الرجاء إضافة سنة دراسية وتفعيلها أولاً.');
      return;
    }
    const res = await generateInstallmentsIdempotent({
      yearId,
      count: instCount,
      firstDueDate,
      intervalMonths,
    });
    onNotify('success', `تم إنشاء ${res.createdCount} قسط (تم تخطي ${res.skippedStudents} طالب لديهم أقساط مسبقة).`);
    onDataChanged();
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] px-5 py-3.5 text-sm text-[#422859]">
        الخطوات بالترتيب، وكل خطوة بضغطة منك. السنة الحالية الآن:{' '}
        <strong className="text-[#4C0585]">{currentYear?.name ?? '-'}</strong>
      </div>

      {/* Step 1 */}
      <StepCard number={1} title="إنشاء السنة الجديدة" description="تُنشأ مفتوحة وغير حالية — اجعلها الحالية من صفحة السنوات بعد أن تنتهي من النقل.">
        <form onSubmit={handleCreateYear} className="space-y-3">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <div>
              <label className={labelClass}>اسم السنة *</label>
              <input
                required
                className={inputClass}
                value={newYearForm.name}
                onChange={(e) => setNewYearForm({...newYearForm, name: e.target.value})}
              />
            </div>
            <div>
              <label className={labelClass}>تاريخ البداية</label>
              <div dir="ltr">
                <input
                  type="date"
                  className={`${inputClass} text-left tabular-nums`}
                  value={newYearForm.start_date}
                  onChange={(e) => setNewYearForm({...newYearForm, start_date: e.target.value})}
                />
              </div>
            </div>
            <div>
              <label className={labelClass}>تاريخ النهاية</label>
              <div dir="ltr">
                <input
                  type="date"
                  className={`${inputClass} text-left tabular-nums`}
                  value={newYearForm.end_date}
                  onChange={(e) => setNewYearForm({...newYearForm, end_date: e.target.value})}
                />
              </div>
            </div>
          </div>
          <button type="submit" className={primaryBtnClass}>
            إنشاء السنة
          </button>
        </form>
      </StepCard>

      {/* Step 2 */}
      <StepCard number={2} title="نسخ رسوم الصفوف" description="الرسوم مرتبطة بالصف والسنة معاً. الصف الذي له رسم في السنة الجديدة يُترك كما هو.">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <div>
            <label className={labelClass}>انسخ من سنة</label>
            <select
              className={inputClass}
              value={copyFromYearId}
              onChange={(e) => setCopyFromYearId(Number(e.target.value))}
            >
              {years.map((y) => (
                <option key={y.id} value={y.id}>
                  {y.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelClass}>نسبة الزيادة %</label>
            <input
              type="number"
              className={`${inputClass} tabular-nums`}
              value={increasePct}
              onChange={(e) => setIncreasePct(Number(e.target.value))}
            />
          </div>
        </div>
        {copyPreview && <p className="mt-2 rounded-lg bg-[#FBF7FE] px-3 py-2 text-xs text-[#422859]">{copyPreview}</p>}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button type="button" onClick={handleCopyPreview} className={secondaryBtnClass}>
            معاينة
          </button>
          <button type="button" onClick={handleCopyFees} className={primaryBtnClass}>
            نسخ الرسوم
          </button>
        </div>
      </StepCard>

      {/* Step 3 */}
      <StepCard number={3} title="نقل الطلاب وتخريج المتخرجين" description="قرار كل طالب على حدة: نقل، إعادة، أو تخرج — لذلك يتم من شاشة النقل.">
        <button type="button" onClick={() => onNavigate('promotion')} className={secondaryBtnClass}>
          <ArrowUp className="h-4 w-4 text-[#4C0585]" />
          فتح شاشة النقل
        </button>
      </StepCard>

      {/* Step 4 */}
      <StepCard number={4} title="توليد أقساط السنة" description="يُقسم إجمالي رسوم كل طالب على عدد الأقساط. الطالب الذي له أقساط في هذه السنة يُترك كما هو (دون تكرار).">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <div>
            <label className={labelClass}>عدد الأقساط</label>
            <select
              className={inputClass}
              value={instCount}
              onChange={(e) => setInstCount(Number(e.target.value))}
            >
              {[1, 2, 3, 4, 6, 9, 10, 12].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelClass}>استحقاق القسط الأول</label>
            <div dir="ltr">
              <input
                type="date"
                className={`${inputClass} text-left tabular-nums`}
                value={firstDueDate}
                onChange={(e) => setFirstDueDate(e.target.value)}
              />
            </div>
          </div>
          <div>
            <label className={labelClass}>كل (شهر)</label>
            <select
              className={inputClass}
              value={intervalMonths}
              onChange={(e) => setIntervalMonths(Number(e.target.value))}
            >
              {[1, 2, 3, 4].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </div>
        </div>
        {instPreview && <p className="mt-2 rounded-lg bg-[#FBF7FE] px-3 py-2 text-xs text-[#422859]">{instPreview}</p>}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button type="button" onClick={handleInstPreview} className={secondaryBtnClass}>
            معاينة
          </button>
          <button type="button" onClick={handleGenerateInstallments} className={primaryBtnClass}>
            توليد الأقساط
          </button>
        </div>
      </StepCard>

      {/* Step 5 */}
      <StepCard number={5} title="اجعلها السنة الحالية" description="آخر خطوة: من صفحة السنوات علّم السنة الجديدة كسنة حالية لتبدأ كل الشاشات في عرضها.">
        <button type="button" onClick={() => onNavigate('academic_years')} className={secondaryBtnClass}>
          <Calendar className="h-4 w-4 text-[#4C0585]" />
          فتح صفحة السنوات
        </button>
      </StepCard>
    </div>
  );
}

function StepCard({
  number,
  title,
  description,
  children,
}: {
  number: number;
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] p-5">
      <div className="flex items-start gap-3 mb-3">
        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#4C0585]/10 text-xs font-extrabold tabular-nums text-[#4C0585]">
          {number}
        </div>
        <div>
          <h2 className="text-base font-bold text-[#1F0D30]">{title}</h2>
          <p className="mt-0.5 text-xs text-[#6E5A7F]">{description}</p>
        </div>
      </div>
      <div className="pr-10">{children}</div>
    </section>
  );
}
