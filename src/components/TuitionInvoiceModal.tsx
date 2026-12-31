import {useCallback, useEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {
  Check,
  GraduationCap,
  ImagePlus,
  MessageCircle,
  Printer,
  Settings,
  Trash2,
  X,
} from 'lucide-react';
import {
  DEFAULT_SCHOOL_LOGO_URL,
  DEFAULT_SCHOOL_SETTINGS,
  getStudentInvoiceData,
  saveSchoolSettings,
} from '../db/invoiceRepository';
import {createWhatsAppLog} from '../db/whatsappRepository';
import type {
  InvoicePaymentMethodOption,
  SchoolSettings,
  TuitionInvoiceData,
} from '../types';
import {formatCurrencyFixed} from '../utils/format';
import {buildWhatsAppUrl, launchWhatsAppLink} from '../utils/whatsapp';
import {inputClass, labelClass, primaryBtnClass, secondaryBtnClass} from './ui';

const PAYMENT_OPTIONS: readonly InvoicePaymentMethodOption[] = [
  'نقداً',
  'صك مصدق',
  'تحويل مصرفي',
] as const;

function formatAmountNumber(value: number): string {
  return Number(value || 0).toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
}

function getStatusBadgeClass(status: string): string {
  if (status === 'مدفوع') return 'text-emerald-700 font-bold';
  if (status === 'جزئي') return 'text-amber-700 font-bold';
  if (status === 'متأخر') return 'text-red-600 font-bold';
  return 'text-[#4C0585] font-semibold';
}

export function TuitionInvoiceModal({
  open,
  studentId,
  onClose,
  onNotify,
  onDataChanged,
}: {
  open: boolean;
  studentId: number | null;
  onClose: () => void;
  onNotify: (t: 'success' | 'error', m: string) => void;
  onDataChanged?: () => void;
}) {
  const [data, setData] = useState<TuitionInvoiceData | null>(null);
  const [loading, setLoading] = useState(false);

  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [invoiceDate, setInvoiceDate] = useState('');
  const [selectedMethod, setSelectedMethod] = useState<InvoicePaymentMethodOption | null>(null);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [schoolForm, setSchoolForm] = useState<SchoolSettings>({...DEFAULT_SCHOOL_SETTINGS});
  const [savingSettings, setSavingSettings] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const load = useCallback(async () => {
    if (!open || !studentId) return;
    setLoading(true);
    try {
      const result = await getStudentInvoiceData(studentId);
      setData(result);
      if (result) {
        setInvoiceNumber(result.invoiceNumber);
        setInvoiceDate(result.invoiceDate);
        setSelectedMethod(result.latestPaymentMethod);
        setSchoolForm({...result.schoolSettings});
      }
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'تعذر تحميل بيانات الفاتورة.');
    } finally {
      setLoading(false);
    }
  }, [open, studentId, onNotify]);

  useEffect(() => {
    void load();
  }, [load]);

  // Toggle isolated A4 print mode class on <body> while this modal is open
  useEffect(() => {
    if (!open) {
      document.body.classList.remove('printing-invoice');
      return;
    }
    document.body.classList.add('printing-invoice');
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.classList.remove('printing-invoice');
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  const handlePrint = () => {
    document.body.classList.add('printing-invoice');
    setTimeout(() => {
      window.print();
    }, 60);
  };

  const handleSendWhatsApp = async () => {
    if (!data) return;
    const rawPhone =
      data.student.guardian_phone?.trim() || data.student.student_phone?.trim() || '';
    if (!rawPhone) {
      onNotify('error', 'لا يوجد رقم هاتف مسجل لولي الأمر لإرسال الفاتورة عبر واتساب.');
      return;
    }
    const s = data.schoolSettings;
    const lines = [
      `السلام عليكم ولي أمر الطالب ${data.student.full_name}`,
      `مرفق ملخص فاتورة الرسوم الدراسية — ${s.school_name}`,
      `• رقم الفاتورة: ${invoiceNumber}`,
      `• التاريخ: ${invoiceDate}`,
      `• الرقم الأكاديمي: ${data.student.code}`,
      `• الصف / الشعبة: ${data.student.grade_name} / ${data.student.section_name}`,
      `• الإجمالي الكلي: ${formatCurrencyFixed(data.totalDue)}`,
      `• المجموع المدفوع: ${formatCurrencyFixed(data.totalPaid)}`,
      `• المتبقي المستحق: ${formatCurrencyFixed(data.remaining)}`,
    ];
    if (selectedMethod) {
      lines.push(`• طريقة الدفع: ${selectedMethod}`);
    }
    const message = lines.join('\n');
    const url = buildWhatsAppUrl(rawPhone, message, '+218');
    if (!url) {
      onNotify('error', 'رقم هاتف ولي الأمر غير صالح لفتح واتساب.');
      return;
    }
    launchWhatsAppLink(url);
    await createWhatsAppLog({
      section_id: data.student.section_id || null,
      recipient_label: `فاتورة رسوم: ${data.student.full_name}`,
      recipient_phone: rawPhone,
      message_body: message,
      status: 'أُرسلت',
      channel: 'wa.me',
    });
    onNotify('success', 'تم فتح واتساب وتوثيق ملخص الفاتورة في السجل.');
    onDataChanged?.();
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 1024 * 1024) {
      onNotify('error', 'الرجاء اختيار صورة شعار بحجم أقل من 1 ميجابايت.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setSchoolForm((prev) => ({...prev, logo_data_url: reader.result as string}));
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSaveSchoolSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const saved = await saveSchoolSettings({
        school_name: schoolForm.school_name,
        school_name_en: schoolForm.school_name_en,
        logo_data_url: schoolForm.logo_data_url,
        address: schoolForm.address,
        phone: schoolForm.phone,
        website: schoolForm.website,
        tagline: schoolForm.tagline,
      });
      setData((prev) => (prev ? {...prev, schoolSettings: saved} : prev));
      setSettingsOpen(false);
      onNotify('success', 'تم حفظ إعدادات وشعار المدرسة بنجاح.');
      onDataChanged?.();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'تعذر حفظ إعدادات المدرسة.');
    } finally {
      setSavingSettings(false);
    }
  };

  if (!open) return null;

  const sheetContent = data ? (
    <InvoiceSheet
      data={data}
      invoiceNumber={invoiceNumber}
      invoiceDate={invoiceDate}
      selectedMethod={selectedMethod}
      onSelectMethod={(m) => setSelectedMethod((prev) => (prev === m ? null : m))}
    />
  ) : null;

  return (
    <>
      {/* Interactive Preview Modal Overlay (hidden when printing) */}
      <div
        className="no-print print:hidden fixed inset-0 z-50 flex flex-col bg-[#1F0D30]/55 backdrop-blur-[2px]"
        role="dialog"
        aria-modal="true"
        aria-label="معاينة فاتورة الرسوم الدراسية"
        dir="rtl"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        {/* Top Toolbar */}
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EBDDF4] bg-[#FFFDFE] px-4 py-3 shadow-sm lg:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#4C0585] text-[#FFFDFE]">
              <Printer className="h-4.5 w-4.5" />
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-base font-extrabold text-[#4C0585]">
                معاينة فاتورة الرسوم الدراسية
              </h2>
              {data && (
                <p className="truncate text-xs text-[#6E5A7F]">
                  {data.student.full_name} •{' '}
                  <span dir="ltr" className="font-mono">
                    {data.student.code}
                  </span>
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Quick editable invoice number & date */}
            {data && (
              <div className="hidden items-center gap-2 rounded-lg border border-[#EBDDF4] bg-[#FCF9FE] px-2.5 py-1 xl:flex">
                <span className="text-[11px] font-semibold text-[#6E5A7F]">رقم:</span>
                <input
                  dir="ltr"
                  value={invoiceNumber}
                  onChange={(e) => setInvoiceNumber(e.target.value)}
                  className="w-28 rounded border border-transparent bg-transparent px-1 py-0.5 font-mono text-xs font-bold text-[#4C0585] focus:border-[#D5BBE6] focus:bg-[#FFFDFE] focus:outline-none"
                />
                <span className="text-[#D5BBE6]">|</span>
                <span className="text-[11px] font-semibold text-[#6E5A7F]">التاريخ:</span>
                <input
                  dir="ltr"
                  value={invoiceDate}
                  onChange={(e) => setInvoiceDate(e.target.value)}
                  className="w-24 rounded border border-transparent bg-transparent px-1 py-0.5 font-mono text-xs font-bold text-[#1F0D30] focus:border-[#D5BBE6] focus:bg-[#FFFDFE] focus:outline-none"
                />
              </div>
            )}

            <button
              type="button"
              onClick={() => setSettingsOpen((v) => !v)}
              className={secondaryBtnClass}
            >
              <Settings className="h-4 w-4" />
              إعدادات المدرسة
            </button>

            <button
              type="button"
              onClick={() => void handleSendWhatsApp()}
              disabled={!data}
              className={secondaryBtnClass}
            >
              <MessageCircle className="h-4 w-4 text-emerald-700" />
              إرسال عبر واتساب
            </button>

            <button
              type="button"
              onClick={handlePrint}
              disabled={!data}
              className={primaryBtnClass}
            >
              <Printer className="h-4 w-4" />
              طباعة الفاتورة
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#EBDDF4] bg-[#FFFDFE] text-[#6E5A7F] transition hover:bg-[#F3E7FA] hover:text-[#4C0585] cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </header>

        {/* Scrollable Workspace */}
        <div className="flex-1 overflow-y-auto p-4 lg:p-6">
          {/* Optional Collapsible School Branding Editor */}
          {settingsOpen && (
            <form
              onSubmit={handleSaveSchoolSettings}
              className="mx-auto mb-5 max-w-[210mm] rounded-2xl border border-[#DBB5EE] bg-[#FFFDFE] p-5 shadow-lg space-y-4"
            >
              <div className="flex items-center justify-between border-b border-[#EBDDF4] pb-3">
                <div>
                  <h3 className="text-sm font-bold text-[#4C0585]">إعدادات بيانات وشعار المدرسة</h3>
                  <p className="text-[11px] text-[#6E5A7F]">
                    تُحفظ محلياً في قاعدة البيانات وتظهر تلقائياً في رأس وتذييل الفواتير.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSettingsOpen(false)}
                  className="rounded-lg p-1 text-[#6E5A7F] hover:bg-[#F3E7FA] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-4">
                <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#D5BBE6] bg-[#FFFDFE]">
                  <img
                    src={schoolForm.logo_data_url || DEFAULT_SCHOOL_LOGO_URL}
                    alt="شعار المدرسة"
                    className="h-full w-full object-contain p-1"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/svg+xml"
                    className="hidden"
                    onChange={handleLogoUpload}
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className={secondaryBtnClass}
                  >
                    <ImagePlus className="h-4 w-4" />
                    رفع شعار مخصص
                  </button>
                  {schoolForm.logo_data_url &&
                    schoolForm.logo_data_url !== DEFAULT_SCHOOL_LOGO_URL && (
                      <button
                        type="button"
                        onClick={() =>
                          setSchoolForm((prev) => ({
                            ...prev,
                            logo_data_url: DEFAULT_SCHOOL_LOGO_URL,
                          }))
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-100 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        استعادة الشعار الرسمي
                      </button>
                    )}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <div>
                  <label className={labelClass}>اسم المدرسة (عربي)</label>
                  <input
                    className={inputClass}
                    value={schoolForm.school_name}
                    onChange={(e) => setSchoolForm({...schoolForm, school_name: e.target.value})}
                  />
                </div>
                <div>
                  <label className={labelClass}>اسم المدرسة (إنجليزي)</label>
                  <input
                    dir="ltr"
                    className={`${inputClass} text-left`}
                    value={schoolForm.school_name_en}
                    onChange={(e) =>
                      setSchoolForm({...schoolForm, school_name_en: e.target.value})
                    }
                  />
                </div>
                <div>
                  <label className={labelClass}>العنوان</label>
                  <input
                    className={inputClass}
                    value={schoolForm.address}
                    onChange={(e) => setSchoolForm({...schoolForm, address: e.target.value})}
                  />
                </div>
                <div>
                  <label className={labelClass}>الهاتف</label>
                  <input
                    dir="ltr"
                    className={`${inputClass} text-left tabular-nums`}
                    value={schoolForm.phone}
                    onChange={(e) => setSchoolForm({...schoolForm, phone: e.target.value})}
                  />
                </div>
                <div>
                  <label className={labelClass}>الموقع الإلكتروني</label>
                  <input
                    dir="ltr"
                    className={`${inputClass} text-left`}
                    value={schoolForm.website}
                    onChange={(e) => setSchoolForm({...schoolForm, website: e.target.value})}
                  />
                </div>
                <div>
                  <label className={labelClass}>الشعار اللفظي (التذييل)</label>
                  <input
                    className={inputClass}
                    value={schoolForm.tagline}
                    onChange={(e) => setSchoolForm({...schoolForm, tagline: e.target.value})}
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-[#EBDDF4] pt-3">
                <button
                  type="button"
                  onClick={() => setSettingsOpen(false)}
                  className={secondaryBtnClass}
                >
                  إلغاء
                </button>
                <button type="submit" disabled={savingSettings} className={primaryBtnClass}>
                  <Check className="h-4 w-4" />
                  حفظ الإعدادات
                </button>
              </div>
            </form>
          )}

          {/* Mobile/Tablet quick invoice meta editor */}
          {data && (
            <div className="mx-auto mb-4 flex max-w-[210mm] flex-wrap items-center gap-3 rounded-xl border border-[#EBDDF4] bg-[#FFFDFE] p-3 xl:hidden">
              <div className="flex flex-1 min-w-[160px] items-center gap-2">
                <span className="text-xs font-semibold text-[#6E5A7F] whitespace-nowrap">
                  رقم الفاتورة:
                </span>
                <input
                  dir="ltr"
                  value={invoiceNumber}
                  onChange={(e) => setInvoiceNumber(e.target.value)}
                  className={`${inputClass} py-1 font-mono text-xs text-left`}
                />
              </div>
              <div className="flex flex-1 min-w-[160px] items-center gap-2">
                <span className="text-xs font-semibold text-[#6E5A7F] whitespace-nowrap">
                  التاريخ:
                </span>
                <input
                  dir="ltr"
                  value={invoiceDate}
                  onChange={(e) => setInvoiceDate(e.target.value)}
                  className={`${inputClass} py-1 font-mono text-xs text-left`}
                />
              </div>
            </div>
          )}

          {/* Paper Preview */}
          <div className="mx-auto flex justify-center">
            {loading ? (
              <div className="flex h-96 w-full max-w-[210mm] items-center justify-center rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] text-sm font-semibold text-[#6E5A7F]">
                جاري تجهيز فاتورة الرسوم الدراسية...
              </div>
            ) : !data ? (
              <div className="flex h-64 w-full max-w-[210mm] items-center justify-center rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] text-sm font-semibold text-[#6E5A7F]">
                تعذر العثور على بيانات الطالب.
              </div>
            ) : (
              <div className="overflow-x-auto pb-4">
                <div className="w-[210mm] overflow-hidden rounded-xl border border-[#D5BBE6] shadow-[0_24px_60px_-18px_rgba(76,5,133,0.35)]">
                  {sheetContent}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Dedicated Single-Page A4 Print Portal */}
      {data &&
        createPortal(
          <div className="invoice-print-portal" dir="rtl">
            <InvoiceSheet
              data={data}
              invoiceNumber={invoiceNumber}
              invoiceDate={invoiceDate}
              selectedMethod={selectedMethod}
              printMode
            />
          </div>,
          document.body
        )}
    </>
  );
}

function InvoiceSheet({
  data,
  invoiceNumber,
  invoiceDate,
  selectedMethod,
  onSelectMethod,
  printMode = false,
}: {
  data: TuitionInvoiceData;
  invoiceNumber: string;
  invoiceDate: string;
  selectedMethod: InvoicePaymentMethodOption | null;
  onSelectMethod?: (method: InvoicePaymentMethodOption) => void;
  printMode?: boolean;
}) {
  const {student, academicYearName, rows, totalDue, totalPaid, totalDiscounts, remaining, schoolSettings} =
    data;

  // Preserve the balanced 5-row A4 rhythm visually without adding fake amounts
  const minDisplayRows = 5;
  const blankRowCount =
    rows.length === 0 ? 4 : Math.max(0, minDisplayRows - rows.length);

  const [logoError, setLogoError] = useState(false);
  const logoSrc = schoolSettings.logo_data_url?.trim() || DEFAULT_SCHOOL_LOGO_URL;

  useEffect(() => {
    setLogoError(false);
  }, [logoSrc]);

  return (
    <div
      className={`invoice-sheet-print flex min-h-[296mm] w-[210mm] flex-col bg-[#FFFDFE] text-[#1F0D30] ${
        printMode ? 'h-[296mm]' : ''
      }`}
      dir="rtl"
    >
      {/* Inner Sheet Body */}
      <div className="flex flex-1 flex-col px-[11mm] pt-[10mm] pb-[8mm]">
        {/* 1. Header & Branding */}
        <header className="flex flex-col items-center text-center">
          <div className="flex h-[78px] w-[78px] items-center justify-center overflow-hidden">
            {!logoError ? (
              <img
                src={logoSrc}
                alt={schoolSettings.school_name}
                onError={() => setLogoError(true)}
                className="h-full w-full object-contain"
              />
            ) : (
              <div className="flex h-[68px] w-[68px] items-center justify-center rounded-2xl border-2 border-[#DBB5EE] bg-[#F3E7FA] text-[#4C0585]">
                <GraduationCap className="h-9 w-9" />
              </div>
            )}
          </div>

          <h1 className="mt-2.5 text-[22px] font-extrabold leading-tight text-[#1F0D30]">
            {schoolSettings.school_name}
          </h1>
          <p
            dir="ltr"
            className="mt-0.5 text-[11px] font-semibold tracking-[0.14em] text-[#422859] uppercase"
          >
            {schoolSettings.school_name_en}
          </p>
          <h2 className="mt-2 text-[28px] font-extrabold leading-tight text-[#4C0585]">
            فاتورة رسوم دراسية
          </h2>
        </header>

        {/* 2. Dynamic Metadata Pill Strip */}
        <div className="relative mt-5 flex items-stretch overflow-hidden rounded-xl bg-[#F3E7FA]">
          <div className="w-[10px] shrink-0 bg-[#4C0585]" />
          <div className="grid flex-1 grid-cols-2 gap-x-8 gap-y-2.5 px-6 py-3.5 text-[13px]">
            {/* Right Top */}
            <div className="flex items-center gap-2">
              <span className="shrink-0 font-bold text-[#1F0D30]">رقم الفاتورة:</span>
              <span
                dir="ltr"
                className="flex-1 border-b border-dotted border-[#8E6AA8] pb-0.5 text-center font-mono text-[12.5px] font-bold tabular-nums text-[#4C0585]"
              >
                {invoiceNumber || '—'}
              </span>
            </div>

            {/* Left Top */}
            <div className="flex items-center gap-2">
              <span className="shrink-0 font-bold text-[#1F0D30]">التاريخ:</span>
              <span
                dir="ltr"
                className="flex-1 border-b border-dotted border-[#8E6AA8] pb-0.5 text-center font-mono text-[12.5px] font-semibold tabular-nums text-[#1F0D30]"
              >
                {invoiceDate || '—'}
              </span>
            </div>

            {/* Right Bottom */}
            <div className="flex items-center gap-2">
              <span className="shrink-0 font-bold text-[#1F0D30]">الرقم الأكاديمي:</span>
              <span
                dir="ltr"
                className="flex-1 border-b border-dotted border-[#8E6AA8] pb-0.5 text-center font-mono text-[12.5px] font-bold tabular-nums text-[#4C0585]"
              >
                {student.code || '—'}
              </span>
            </div>

            {/* Left Bottom */}
            <div className="flex items-center gap-2">
              <span className="shrink-0 font-bold text-[#1F0D30]">العام الدراسي:</span>
              <span
                dir="ltr"
                className="flex-1 border-b border-dotted border-[#8E6AA8] pb-0.5 text-center font-semibold tabular-nums text-[#1F0D30]"
              >
                {academicYearName || '—'}
              </span>
            </div>
          </div>
          <div className="w-[10px] shrink-0 bg-[#4C0585]" />
        </div>

        {/* 3. Student Info Card */}
        <section className="relative mt-6 rounded-2xl border border-[#4C0585]/60 bg-[#FFFDFE] px-5 pt-5 pb-4">
          <div className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full border border-[#DBB5EE] bg-[#EDE0F5] px-5 py-0.5 text-[11.5px] font-bold text-[#4C0585]">
            بيانات الطالب
          </div>
          <div className="flex items-baseline gap-6 text-[13.5px]">
            <div className="flex flex-[1.35] items-baseline gap-2 min-w-0">
              <span className="shrink-0 font-bold text-[#1F0D30]">اسم الطالب:</span>
              <span className="flex-1 truncate border-b border-dotted border-[#8E6AA8] pb-0.5 text-center font-extrabold text-[#1F0D30]">
                {student.full_name}
              </span>
            </div>
            <div className="flex flex-1 items-baseline gap-2 min-w-0">
              <span className="shrink-0 font-bold text-[#1F0D30]">الصف / الشعبة:</span>
              <span className="flex-1 truncate border-b border-dotted border-[#8E6AA8] pb-0.5 text-center font-bold text-[#422859]">
                {student.grade_name} / {student.section_name}
              </span>
            </div>
          </div>
        </section>

        {/* 4. Fee Schedule & Account Summary Card */}
        <section className="relative mt-6 flex flex-1 flex-col rounded-2xl border border-[#4C0585]/60 bg-[#FFFDFE] pt-6">
          <div className="text-center">
            <span className="inline-block rounded-full border border-[#DBB5EE] bg-[#EDE0F5] px-5 py-0.5 text-[11.5px] font-bold text-[#4C0585]">
              جدول الرسوم والمستحقات
            </span>
          </div>

          <div className="mt-3 flex flex-1 flex-col">
            <table className="invoice-table w-full border-collapse text-center text-[13px]">
              <thead>
                <tr className="border-y border-[#B997D0] bg-[#EBDDF4] text-[12.5px] font-bold text-[#4C0585]">
                  <th className="w-[27%] border-l border-[#D5BBE6] px-3 py-2.5">القسط / البند</th>
                  <th className="w-[18%] border-l border-[#D5BBE6] px-2 py-2.5">
                    المبلغ المستحق (د.ل)
                  </th>
                  <th className="w-[16%] border-l border-[#D5BBE6] px-2 py-2.5">المدفوع (د.ل)</th>
                  <th className="w-[16%] border-l border-[#D5BBE6] px-2 py-2.5">المتبقي (د.ل)</th>
                  <th className="w-[23%] px-3 py-2.5">الحالة / ملاحظات</th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 ? (
                  <tr className="h-11 border-b border-[#D5BBE6]">
                    <td
                      colSpan={5}
                      className="px-4 py-3 text-center text-[12px] font-medium text-[#6E5A7F]"
                    >
                      لا توجد أقساط أو بنود رسوم مسجلة لهذا الطالب بعد
                    </td>
                  </tr>
                ) : (
                  rows.map((row) => (
                    <tr key={row.key} className="h-11 border-b border-[#D5BBE6]">
                      <td className="border-l border-[#D5BBE6] px-3 py-2 font-bold text-[#1F0D30]">
                        {row.label}
                      </td>
                      <td className="border-l border-[#D5BBE6] px-2 py-2 font-semibold tabular-nums text-[#1F0D30]">
                        {formatAmountNumber(row.due)} د.ل
                      </td>
                      <td className="border-l border-[#D5BBE6] px-2 py-2 font-bold tabular-nums text-emerald-700">
                        {formatAmountNumber(row.paid)} د.ل
                      </td>
                      <td
                        className={`border-l border-[#D5BBE6] px-2 py-2 font-bold tabular-nums ${
                          row.remaining > 0.01 ? 'text-red-600' : 'text-[#6E5A7F]'
                        }`}
                      >
                        {formatAmountNumber(row.remaining)} د.ل
                      </td>
                      <td className={`px-3 py-2 text-[12px] ${getStatusBadgeClass(row.statusNote)}`}>
                        {row.statusNote}
                      </td>
                    </tr>
                  ))
                )}

                {/* Subtle blank rows to maintain official balanced A4 table height */}
                {Array.from({length: blankRowCount}).map((_, idx) => (
                  <tr key={`blank-${idx}`} className="h-11 border-b border-[#D5BBE6]">
                    <td className="border-l border-[#D5BBE6] px-3 py-2 text-[#B997D0]">&nbsp;</td>
                    <td className="border-l border-[#D5BBE6] px-2 py-2">&nbsp;</td>
                    <td className="border-l border-[#D5BBE6] px-2 py-2">&nbsp;</td>
                    <td className="border-l border-[#D5BBE6] px-2 py-2">&nbsp;</td>
                    <td className="px-3 py-2">&nbsp;</td>
                  </tr>
                ))}
              </tbody>
            </table>

            {/* Merged Bottom Summary Row inside Card */}
            <div className="mt-auto grid grid-cols-12 border-t border-[#B997D0] text-[13px]">
              {/* Right side: Account Totals (spans 5 columns) */}
              <div className="col-span-5 divide-y divide-[#EBDDF4] border-l border-[#D5BBE6] bg-[#FCF9FE]/60 rounded-br-2xl">
                <div className="flex items-center justify-between gap-2 px-4 py-2.5">
                  <span className="font-extrabold text-[#4C0585]">الإجمالي الكلي:</span>
                  <div className="flex items-baseline gap-1.5 tabular-nums">
                    <span className="min-w-[68px] border-b border-dotted border-[#8E6AA8] text-center font-extrabold text-[#4C0585]">
                      {formatAmountNumber(totalDue)}
                    </span>
                    <span className="text-[11.5px] font-bold text-[#4C0585]">د.ل</span>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 px-4 py-2.5">
                  <span className="font-extrabold text-emerald-700">المجموع المدفوع:</span>
                  <div className="flex items-baseline gap-1.5 tabular-nums">
                    <span className="min-w-[68px] border-b border-dotted border-[#8E6AA8] text-center font-extrabold text-emerald-700">
                      {formatAmountNumber(totalPaid)}
                    </span>
                    <span className="text-[11.5px] font-bold text-emerald-700">د.ل</span>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 px-4 py-2.5">
                  <span
                    className={`font-extrabold ${
                      remaining > 0.01 ? 'text-red-600' : 'text-emerald-700'
                    }`}
                  >
                    المتبقي المستحق:
                  </span>
                  <div className="flex items-baseline gap-1.5 tabular-nums">
                    <span
                      className={`min-w-[68px] border-b border-dotted border-[#8E6AA8] text-center font-extrabold ${
                        remaining > 0.01 ? 'text-red-600' : 'text-emerald-700'
                      }`}
                    >
                      {formatAmountNumber(remaining)}
                    </span>
                    <span
                      className={`text-[11.5px] font-bold ${
                        remaining > 0.01 ? 'text-red-600' : 'text-emerald-700'
                      }`}
                    >
                      د.ل
                    </span>
                  </div>
                </div>
              </div>

              {/* Left side: Payment Method Checkboxes (spans 7 columns) */}
              <div className="col-span-7 flex flex-col justify-between px-5 py-3.5 rounded-bl-2xl">
                <div className="flex flex-wrap items-center gap-4 pt-0.5">
                  <span className="font-extrabold text-[#4C0585]">طريقة الدفع:</span>
                  {PAYMENT_OPTIONS.map((option) => {
                    const checked = selectedMethod === option;
                    return (
                      <button
                        key={option}
                        type="button"
                        onClick={() => onSelectMethod?.(option)}
                        className={`inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-[#1F0D30] ${
                          printMode ? '' : 'cursor-pointer hover:text-[#4C0585]'
                        }`}
                      >
                        <span
                          className={`flex h-4 w-4 items-center justify-center rounded-full border-[1.5px] ${
                            checked
                              ? 'border-[#4C0585] bg-[#FFFDFE]'
                              : 'border-[#6E5A7F] bg-[#FFFDFE]'
                          }`}
                        >
                          {checked && <span className="h-2.5 w-2.5 rounded-full bg-[#4C0585]" />}
                        </span>
                        <span>{option}</span>
                      </button>
                    );
                  })}
                </div>

                {totalDiscounts > 0 && (
                  <div className="mt-2 rounded-lg border border-[#EBDDF4] bg-[#F3E7FA]/60 px-3 py-1.5 text-[11px] font-semibold text-[#4C0585]">
                    تشمل بيانات الطالب خصماً معتمداً بقيمة:{' '}
                    <span className="tabular-nums font-bold">
                      {formatCurrencyFixed(totalDiscounts)}
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* 5. Signature Block */}
        <section className="relative mt-6 rounded-2xl border border-[#4C0585]/60 bg-[#FFFDFE] px-6 pt-6 pb-5">
          <div className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full border border-[#DBB5EE] bg-[#EDE0F5] px-5 py-0.5 text-[11.5px] font-bold text-[#4C0585]">
            التوقيع والاعتماد
          </div>
          <div className="grid grid-cols-2 items-center gap-6 text-center text-[13px]">
            <div className="border-l border-[#EBDDF4] pl-6">
              <p className="font-bold text-[#1F0D30]">ختم وتوقيع الإدارة / الحسابات</p>
              <div className="mx-auto mt-9 w-48 border-b border-dotted border-[#6E5A7F]" />
            </div>
            <div className="pr-6">
              <p className="font-bold text-[#1F0D30]">توقيع المستلم / ولي الأمر</p>
              <div className="mx-auto mt-9 w-48 border-b border-dotted border-[#6E5A7F]" />
            </div>
          </div>
        </section>
      </div>

      {/* 6. Official Deep Purple Footer Bar */}
      <footer className="mt-auto bg-[#4C0585] px-6 py-3.5 text-center text-[#FFFDFE]">
        <p className="text-[11.5px] font-semibold leading-relaxed">
          {schoolSettings.school_name}
          <span className="mx-2 opacity-75">•</span>
          العنوان: {schoolSettings.address}
          <span className="mx-2 opacity-75">•</span>
          هاتف:{' '}
          <span dir="ltr" className="font-mono tabular-nums">
            {schoolSettings.phone}
          </span>
          <span className="mx-2 opacity-75">•</span>
          الموقع الإلكتروني:{' '}
          <span dir="ltr" className="font-mono">
            {schoolSettings.website}
          </span>
        </p>
        <p className="mt-0.5 text-[11px] font-medium text-[#EBDDF4]">
          {schoolSettings.tagline}
        </p>
      </footer>
    </div>
  );
}
