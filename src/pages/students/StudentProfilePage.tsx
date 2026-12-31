import {useCallback, useEffect, useState} from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  Check,
  ChevronDown,
  DollarSign,
  FileText,
  GraduationCap,
  MessageCircle,
  Pencil,
  Plus,
  Printer,
  Receipt,
  Trash2,
  User,
  Wallet,
} from 'lucide-react';
import {
  addStudentInstallment,
  deleteStudentPayment,
  getStudentProfileData,
  REQUIRED_STUDENT_DOCUMENTS,
  STUDENT_PAYMENT_METHODS,
  updateStudentDocuments,
  updateStudentPayment,
} from '../../db/studentProfileRepository';
import {createWhatsAppLog} from '../../db/whatsappRepository';
import type {
  Installment,
  InstallmentPayment,
  PaymentMethodType,
  StudentProfileData,
} from '../../types';
import {
  formatCurrencyFixed,
  getGradeLabelFromScore,
  getTodayISO,
} from '../../utils/format';
import {buildWhatsAppUrl, launchWhatsAppLink} from '../../utils/whatsapp';
import {
  ConfirmModal,
  inputClass,
  labelClass,
  lavenderBtnClass,
  Modal,
  primaryBtnClass,
  secondaryBtnClass,
} from '../../components/ui';
import {
  PrintPreviewModal,
  ReportCardSection,
  ReportDataTable,
  ReportKpiGrid,
} from '../../components/PrintableReportLayout';
import {RecordPaymentModal} from './RecordPaymentModal';
import {TuitionInvoiceModal} from '../../components/TuitionInvoiceModal';

export function StudentProfilePage({
  studentId,
  refreshKey,
  onBack,
  onNotify,
  onDataChanged,
}: {
  studentId: number;
  refreshKey: number;
  onBack: () => void;
  onNotify: (t: 'success' | 'error', m: string) => void;
  onDataChanged: () => void;
}) {
  const [data, setData] = useState<StudentProfileData | null>(null);
  const [loading, setLoading] = useState(true);

  const [payModalOpen, setPayModalOpen] = useState(false);
  const [payInstallmentId, setPayInstallmentId] = useState<number | 'general'>('general');

  const [addInstOpen, setAddInstOpen] = useState(false);
  const [instForm, setInstForm] = useState({label: '', amount: '', due_date: getTodayISO()});

  const [editPayTarget, setEditPayTarget] = useState<InstallmentPayment | null>(null);
  const [editPayForm, setEditPayForm] = useState({
    amount: '',
    method: 'نقدي' as PaymentMethodType,
    paid_at: getTodayISO(),
    notes: '',
  });

  const [deletePayTarget, setDeletePayTarget] = useState<InstallmentPayment | null>(null);
  const [docsModalOpen, setDocsModalOpen] = useState(false);
  const [docsSelection, setDocsSelection] = useState<string[]>([]);

  const [fullPrintOpen, setFullPrintOpen] = useState(false);
  const [receiptTarget, setReceiptTarget] = useState<InstallmentPayment | null>(null);
  const [invoiceOpen, setInvoiceOpen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const profile = await getStudentProfileData(studentId);
      setData(profile);
    } finally {
      setLoading(false);
    }
  }, [studentId]);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  const refreshAll = () => {
    void load();
    onDataChanged();
  };

  const handleSendWhatsApp = async () => {
    if (!data) return;
    const rawPhone = data.student.guardian_phone?.trim() || data.student.student_phone?.trim() || '';
    if (!rawPhone) {
      onNotify('error', 'لا يوجد رقم هاتف مسجل لولي الأمر لإرسال رسالة واتساب.');
      return;
    }
    const msgLines = [
      `السلام عليكم ولي أمر الطالب ${data.student.full_name}`,
      `نود تذكيركم ببيان الرسوم الدراسية (${data.student.grade_name} - ${data.student.section_name}):`,
      `• إجمالي الرسوم: ${formatCurrencyFixed(data.summary.totalDue)}`,
      `• المدفوع: ${formatCurrencyFixed(data.summary.totalPaid)}`,
      `• المتبقي: ${formatCurrencyFixed(data.summary.remaining)}`,
    ];
    const msg = msgLines.join('\n');
    const url = buildWhatsAppUrl(rawPhone, msg, '+218');
    if (!url) {
      onNotify('error', 'رقم هاتف ولي الأمر غير صالح لفتح واتساب.');
      return;
    }
    launchWhatsAppLink(url);
    await createWhatsAppLog({
      section_id: data.student.section_id || null,
      recipient_label: `ولي أمر: ${data.student.full_name}`,
      recipient_phone: rawPhone,
      message_body: msg,
      status: 'أُرسلت',
      channel: 'wa.me',
    });
    onNotify('success', 'تم فتح واتساب وتوثيق الرسالة في سجل واتساب.');
    onDataChanged();
  };

  const handleAddInstallment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data) return;
    try {
      await addStudentInstallment({
        student_id: data.student.id,
        label: instForm.label,
        amount: Number(instForm.amount),
        due_date: instForm.due_date,
      });
      setAddInstOpen(false);
      setInstForm({label: '', amount: '', due_date: getTodayISO()});
      onNotify('success', 'تمت إضافة القسط بنجاح.');
      refreshAll();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'تعذر إضافة القسط.');
    }
  };

  const handleUpdatePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editPayTarget) return;
    try {
      await updateStudentPayment({
        id: editPayTarget.id,
        amount: Number(editPayForm.amount),
        method: editPayForm.method,
        paid_at: editPayForm.paid_at,
        notes: editPayForm.notes,
      });
      setEditPayTarget(null);
      onNotify('success', 'تم تعديل الدفعة وتحديث حالة الأقساط.');
      refreshAll();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'تعذر تعديل الدفعة.');
    }
  };

  const handleSaveDocs = async () => {
    if (!data) return;
    await updateStudentDocuments(data.student.id, docsSelection);
    setDocsModalOpen(false);
    onNotify('success', 'تم تحديث قائمة المستندات المستلمة.');
    refreshAll();
  };

  const renderInstallmentStatus = (status: Installment['status']) => {
    if (status === 'مدفوع') {
      return (
        <span className="inline-flex rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 whitespace-nowrap">
          مدفوع
        </span>
      );
    }
    if (status === 'جزئي') {
      return (
        <span className="inline-flex rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-800 whitespace-nowrap">
          جزئي
        </span>
      );
    }
    if (status === 'متأخر') {
      return (
        <span className="inline-flex rounded-full border border-red-200 bg-red-50 px-2.5 py-0.5 text-[11px] font-bold text-red-600 whitespace-nowrap">
          متأخر
        </span>
      );
    }
    return (
      <span className="inline-flex rounded-full border border-[#DBB5EE] bg-[#F3E7FA] px-2.5 py-0.5 text-[11px] font-bold text-[#4C0585] whitespace-nowrap">
        قادم
      </span>
    );
  };

  if (loading && !data) {
    return (
      <div className="rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] p-12 text-center text-sm text-[#6E5A7F]">
        جاري تحميل ملف الطالب...
      </div>
    );
  }

  if (!data) {
    return (
      <div className="space-y-4">
        <button type="button" onClick={onBack} className={secondaryBtnClass}>
          <ArrowRight className="h-4 w-4" />
          رجوع للقائمة
        </button>
        <div className="rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] p-12 text-center text-sm text-[#6E5A7F]">
          لم يتم العثور على سجل الطالب المطلوب.
        </div>
      </div>
    );
  }

  const {
    student,
    installments,
    previousInstallments = [],
    payments,
    discounts = [],
    enrollments = [],
    grades,
    attendance,
    missingDocs,
    deliveredDocs,
    summary,
  } = data;
  const monogram = student.full_name?.trim().charAt(0) || 'ط';

  return (
    <div className="space-y-4">
      {/* Main Screen UI */}
      <div className="space-y-4">

        {/* Top Back Button */}
        <div className="no-print flex items-center">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-[#422859] transition hover:text-[#4C0585] cursor-pointer"
          >
            <ArrowRight className="h-4 w-4" />
            رجوع للقائمة
          </button>
        </div>

        {/* Profile Header Card */}
        <section className="overflow-hidden rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] shadow-[0_1px_3px_rgba(76,5,133,0.04)]">
          {/* Deep Purple Top Accent Band */}
          <div className="h-3 w-full bg-[#4C0585]" />

          <div className="p-5 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              {/* Student Monogram & Meta */}
              <div className="flex items-center gap-4 min-w-0">
                <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-[#4C0585] text-2xl font-extrabold text-[#FFFDFE] shadow-sm shadow-[#4C0585]/20">
                  {monogram}
                </div>
                <div className="min-w-0">
                  <h2 className="truncate text-xl font-extrabold text-[#1F0D30]">
                    {student.full_name}
                  </h2>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#6E5A7F]">
                    <span dir="ltr" className="font-mono font-bold text-[#4C0585]">
                      {student.code}
                    </span>
                    <span>•</span>
                    <span>
                      {student.grade_name} - {student.section_name}
                    </span>
                  </div>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="no-print flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setInvoiceOpen(true)}
                  className={secondaryBtnClass}
                >
                  <FileText className="h-4 w-4" />
                  فاتورة الرسوم
                </button>
                <button
                  type="button"
                  onClick={() => setFullPrintOpen(true)}
                  className={secondaryBtnClass}
                >
                  <Printer className="h-4 w-4" />
                  طباعة الملف الكامل
                </button>
                <button
                  type="button"
                  onClick={() => void handleSendWhatsApp()}
                  className={secondaryBtnClass}
                >
                  <MessageCircle className="h-4 w-4 text-emerald-700" />
                  إرسال واتساب
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setInstForm({label: '', amount: '', due_date: getTodayISO()});
                    setAddInstOpen(true);
                  }}
                  className={lavenderBtnClass}
                >
                  <Plus className="h-4 w-4" />
                  إضافة قسط
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPayInstallmentId('general');
                    setPayModalOpen(true);
                  }}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-800 whitespace-nowrap cursor-pointer"
                >
                  <DollarSign className="h-4 w-4" />
                  تسجيل دفعة
                </button>
              </div>
            </div>

            {/* Dynamic Payment Progress Bar */}
            <div className="rounded-xl border border-[#EBDDF4] bg-[#FCF9FE] p-4 space-y-2">
              <div className="flex items-center justify-between text-xs font-bold">
                <span className="text-[#422859]">نسبة السداد</span>
                <span className="tabular-nums text-[#4C0585]">{summary.percentage}%</span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#EBDDF4]">
                <div
                  className="h-full rounded-full bg-[#4C0585] transition-all duration-300"
                  style={{width: `${summary.percentage}%`}}
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold tabular-nums pt-0.5">
                <span className="text-emerald-700">
                  المدفوع (السنة الحالية): {formatCurrencyFixed(summary.totalPaid)}
                </span>
                <span className="text-[#6E5A7F]">
                  المطلوب بعد الخصومات: {formatCurrencyFixed(summary.totalDue)}
                </span>
                {summary.totalDiscounts > 0 && (
                  <span className="text-[#4C0585]">
                    الخصومات: {formatCurrencyFixed(summary.totalDiscounts)}
                  </span>
                )}
                <span className="text-red-600">
                  المتبقي (السنة الحالية): {formatCurrencyFixed(summary.remaining)}
                </span>
              </div>
              {(summary.previousYearsDebt ?? 0) > 0 && (
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50/80 px-3 py-2 text-xs font-bold text-red-700 tabular-nums">
                  <span>ديون متبقية من سنوات سابقة: {formatCurrencyFixed(summary.previousYearsDebt)}</span>
                  <span>
                    إجمالي المتبقي الكلي: {formatCurrencyFixed(summary.grandTotalRemaining ?? summary.remaining + (summary.previousYearsDebt ?? 0))}
                  </span>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Missing Documents Alert Banner (Hidden automatically when all 5 complete) */}
        {missingDocs.length > 0 && (
          <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50/75 px-5 py-3.5 text-xs text-amber-900">
            <div className="flex items-center gap-2.5 font-semibold">
              <AlertTriangle className="h-4.5 w-4.5 shrink-0 text-amber-600" />
              <span>
                مستندات ناقصة: لم يُسلَّم بعد:{' '}
                <strong className="font-bold">{missingDocs.join('، ')}</strong>
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setDocsSelection([...deliveredDocs]);
                setDocsModalOpen(true);
              }}
              className="rounded-lg border border-amber-400 bg-[#FFFDFE] px-3 py-1 text-[11px] font-bold text-amber-900 transition hover:bg-amber-100 whitespace-nowrap cursor-pointer"
            >
              تحديث المستندات
            </button>
          </div>
        )}

        {/* Personal Info 3-Column Grid */}
        <section className="rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] p-5 shadow-[0_1px_3px_rgba(76,5,133,0.04)] space-y-4">
          <div className="flex items-center gap-2 text-base font-bold text-[#1F0D30]">
            <User className="h-4.5 w-4.5 text-[#4C0585]" />
            <span>البيانات الشخصية</span>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <InfoTile label="الرقم الوطني" value={student.national_id || '-'} ltr />
            <InfoTile label="الجنسية" value={student.nationality || '-'} />
            <InfoTile label="تاريخ الميلاد" value={student.birth_date || '-'} ltr />
            <InfoTile label="ولي الأمر" value={student.guardian_name || '-'} />
            <InfoTile label="هاتف ولي الأمر" value={student.guardian_phone || '-'} ltr />
            <InfoTile label="السكن" value={student.address || '-'} />
            <InfoTile label="الهاتف" value={student.student_phone || '-'} ltr />
            <InfoTile label="المستوى الدراسي" value={student.academic_level || '-'} />
            <InfoTile
              label="سلّم الملف"
              value={
                missingDocs.length === 0
                  ? 'مكتمل'
                  : deliveredDocs.length > 0
                  ? `${deliveredDocs.length}/${REQUIRED_STUDENT_DOCUMENTS.length}`
                  : student.documents_notes || '-'
              }
            />
          </div>
        </section>

        {/* 2x2 Financial & Academic Tables */}
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          {/* Table 1: Installments */}
          <section className="overflow-hidden rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] shadow-[0_1px_3px_rgba(76,5,133,0.04)]">
            <div className="flex items-center gap-2 border-b border-[#EBDDF4] px-5 py-3.5 font-bold text-[#1F0D30]">
              <Wallet className="h-4.5 w-4.5 text-[#4C0585]" />
              <span>تفاصيل الأقساط</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead>
                  <tr className="border-b border-[#EBDDF4] bg-[#F3E7FA] font-bold text-[#4C0585]">
                    <th className="px-4 py-2.5">القسط</th>
                    <th className="px-3 py-2.5">المبلغ</th>
                    <th className="px-3 py-2.5">المدفوع</th>
                    <th className="px-3 py-2.5">الاستحقاق</th>
                    <th className="px-3 py-2.5">الحالة</th>
                    <th className="no-print px-3 py-2.5 text-center">إجراء</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFE4F6]">
                  {installments.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center text-[#6E5A7F]">
                        لا توجد أقساط مسجلة لهذا الطالب
                      </td>
                    </tr>
                  ) : (
                    installments.map((inst) => (
                      <tr key={inst.id} className="hover:bg-[#F6EEFB]/60">
                        <td className="px-4 py-2.5 font-bold text-[#1F0D30]">{inst.label}</td>
                        <td className="px-3 py-2.5 tabular-nums">{formatCurrencyFixed(inst.amount)}</td>
                        <td className="px-3 py-2.5 font-bold tabular-nums text-emerald-700">
                          {formatCurrencyFixed(inst.paid_amount)}
                        </td>
                        <td className="px-3 py-2.5 tabular-nums text-[#6E5A7F]" dir="ltr">
                          {inst.due_date}
                        </td>
                        <td className="px-3 py-2.5">{renderInstallmentStatus(inst.status)}</td>
                        <td className="no-print px-3 py-2.5 text-center">
                          {inst.remaining_amount > 0.01 ? (
                            <button
                              type="button"
                              title="تحصيل هذا القسط"
                              onClick={() => {
                                setPayInstallmentId(inst.id);
                                setPayModalOpen(true);
                              }}
                              className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 cursor-pointer"
                            >
                              <DollarSign className="h-3.5 w-3.5" />
                            </button>
                          ) : (
                            <span className="text-emerald-700">✓</span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {/* Table 2: Payments */}
          <section className="overflow-hidden rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] shadow-[0_1px_3px_rgba(76,5,133,0.04)]">
            <div className="flex items-center gap-2 border-b border-[#EBDDF4] px-5 py-3.5 font-bold text-[#1F0D30]">
              <Receipt className="h-4.5 w-4.5 text-[#4C0585]" />
              <span>سجل الدفعات</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead>
                  <tr className="border-b border-[#EBDDF4] bg-[#F3E7FA] font-bold text-[#4C0585]">
                    <th className="px-4 py-2.5">الإيصال</th>
                    <th className="px-3 py-2.5">المبلغ</th>
                    <th className="px-3 py-2.5">التاريخ</th>
                    <th className="no-print px-3 py-2.5 text-center">إجراءات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFE4F6]">
                  {payments.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-4 py-10 text-center text-[#6E5A7F]">
                        لا توجد دفعات مسجلة
                      </td>
                    </tr>
                  ) : (
                    payments.map((p) => (
                      <tr key={p.id} className="hover:bg-[#F6EEFB]/60">
                        <td className="px-4 py-2.5">
                          <div dir="ltr" className="font-mono font-bold text-[#4C0585]">
                            {p.receipt_no}
                          </div>
                          <div className="text-[10px] text-[#6E5A7F]">{p.method}</div>
                        </td>
                        <td className="px-3 py-2.5 font-bold tabular-nums text-emerald-700">
                          {formatCurrencyFixed(p.amount)}
                        </td>
                        <td className="px-3 py-2.5 tabular-nums text-[#6E5A7F]" dir="ltr">
                          {p.paid_at}
                        </td>
                        <td className="no-print px-3 py-2.5">
                          <div className="flex items-center justify-center gap-1">
                            <button
                              type="button"
                              title="تعديل"
                              onClick={() => {
                                setEditPayTarget(p);
                                setEditPayForm({
                                  amount: String(p.amount),
                                  method: p.method,
                                  paid_at: p.paid_at,
                                  notes: p.notes || '',
                                });
                              }}
                              className="rounded-lg p-1 text-[#6E5A7F] hover:bg-[#F3E7FA] hover:text-[#4C0585] cursor-pointer"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              title="طباعة الإيصال"
                              onClick={() => setReceiptTarget(p)}
                              className="rounded-lg p-1 text-[#6E5A7F] hover:bg-[#F3E7FA] hover:text-[#4C0585] cursor-pointer"
                            >
                              <Printer className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              title="إلغاء / استرجاع"
                              onClick={() => setDeletePayTarget(p)}
                              className="rounded-lg p-1 text-[#6E5A7F] hover:bg-red-50 hover:text-red-600 cursor-pointer"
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

          {/* Table 3: Grades */}
          <section className="overflow-hidden rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] shadow-[0_1px_3px_rgba(76,5,133,0.04)]">
            <div className="flex items-center gap-2 border-b border-[#EBDDF4] px-5 py-3.5 font-bold text-[#1F0D30]">
              <GraduationCap className="h-4.5 w-4.5 text-[#4C0585]" />
              <span>الدرجات</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead>
                  <tr className="border-b border-[#EBDDF4] bg-[#F3E7FA] font-bold text-[#4C0585]">
                    <th className="px-4 py-2.5">المادة</th>
                    <th className="px-3 py-2.5">الاختبار</th>
                    <th className="px-3 py-2.5">الدرجة</th>
                    <th className="px-3 py-2.5">التقدير</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFE4F6]">
                  {grades.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-4 py-10 text-center text-[#6E5A7F]">
                        لا توجد درجات مرصودة
                      </td>
                    </tr>
                  ) : (
                    grades.map((g) => (
                      <tr key={g.id} className="hover:bg-[#F6EEFB]/60">
                        <td className="px-4 py-2.5 font-bold text-[#1F0D30]">{g.subject_name}</td>
                        <td className="px-3 py-2.5 text-[#6E5A7F]">{g.exam_name}</td>
                        <td className="px-3 py-2.5 font-extrabold tabular-nums text-[#4C0585]">
                          {g.score}
                        </td>
                        <td className="px-3 py-2.5 text-[#422859]">
                          {getGradeLabelFromScore(g.score)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {/* Table 4: Attendance */}
          <section className="overflow-hidden rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] shadow-[0_1px_3px_rgba(76,5,133,0.04)]">
            <div className="flex items-center gap-2 border-b border-[#EBDDF4] px-5 py-3.5 font-bold text-[#1F0D30]">
              <Calendar className="h-4.5 w-4.5 text-[#4C0585]" />
              <span>الحضور</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead>
                  <tr className="border-b border-[#EBDDF4] bg-[#F3E7FA] font-bold text-[#4C0585]">
                    <th className="px-4 py-2.5">التاريخ</th>
                    <th className="px-3 py-2.5">الحالة</th>
                    <th className="px-3 py-2.5">ملاحظات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFE4F6]">
                  {attendance.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="px-4 py-10 text-center text-[#6E5A7F]">
                        لا توجد سجلات حضور
                      </td>
                    </tr>
                  ) : (
                    attendance.map((a) => (
                      <tr key={a.id} className="hover:bg-[#F6EEFB]/60">
                        <td className="px-4 py-2.5 tabular-nums text-[#6E5A7F]" dir="ltr">
                          {a.date}
                        </td>
                        <td className="px-3 py-2.5">
                          <span
                            className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-bold ${
                              a.status === 'حاضر'
                                ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                : a.status === 'غائب'
                                ? 'border-red-200 bg-red-50 text-red-600'
                                : 'border-amber-300 bg-amber-50 text-amber-800'
                            }`}
                          >
                            {a.status}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-[#422859]">{a.notes || '-'}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>

        {/* Previous Years Debt / Discounts / Enrollment History */}
        {(previousInstallments.length > 0 || discounts.length > 0 || enrollments.length > 0) && (
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
            {previousInstallments.length > 0 && (
              <section className="overflow-hidden rounded-2xl border border-red-200 bg-[#FFFDFE] shadow-[0_1px_3px_rgba(76,5,133,0.04)]">
                <div className="flex items-center gap-2 border-b border-red-200 bg-red-50/60 px-5 py-3 text-sm font-bold text-red-700">
                  <AlertTriangle className="h-4 w-4" />
                  <span>متبقي سنوات سابقة</span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-right text-xs">
                    <tbody className="divide-y divide-[#EFE4F6]">
                      {previousInstallments.map((inst) => (
                        <tr key={inst.id}>
                          <td className="px-4 py-2.5 font-bold text-[#1F0D30]">{inst.label}</td>
                          <td className="px-3 py-2.5 tabular-nums text-[#6E5A7F]" dir="ltr">{inst.due_date}</td>
                          <td className="px-3 py-2.5 font-bold tabular-nums text-red-600">
                            {formatCurrencyFixed(inst.remaining_amount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            {discounts.length > 0 && (
              <section className="overflow-hidden rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] shadow-[0_1px_3px_rgba(76,5,133,0.04)]">
                <div className="flex items-center gap-2 border-b border-[#EBDDF4] bg-[#FBF7FE] px-5 py-3 text-sm font-bold text-[#4C0585]">
                  <Receipt className="h-4 w-4" />
                  <span>الخصومات الممنوحة</span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-right text-xs">
                    <tbody className="divide-y divide-[#EFE4F6]">
                      {discounts.map((d) => (
                        <tr key={d.id}>
                          <td className="px-4 py-2.5 font-bold text-[#1F0D30]">{d.reason}</td>
                          <td className="px-3 py-2.5 tabular-nums text-[#6E5A7F]" dir="ltr">{d.discount_date}</td>
                          <td className="px-3 py-2.5 font-bold tabular-nums text-[#4C0585]">
                            {formatCurrencyFixed(d.amount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            {enrollments.length > 0 && (
              <section className="overflow-hidden rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] shadow-[0_1px_3px_rgba(76,5,133,0.04)]">
                <div className="flex items-center gap-2 border-b border-[#EBDDF4] bg-[#FBF7FE] px-5 py-3 text-sm font-bold text-[#4C0585]">
                  <GraduationCap className="h-4 w-4" />
                  <span>سجل القيد بالسنوات</span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-right text-xs">
                    <tbody className="divide-y divide-[#EFE4F6]">
                      {enrollments.map((en) => (
                        <tr key={en.id}>
                          <td className="px-4 py-2.5 font-bold text-[#1F0D30]">{en.academic_year_name || '-'}</td>
                          <td className="px-3 py-2.5 text-[#422859]">
                            {en.grade_name} / {en.section_name}
                          </td>
                          <td className="px-3 py-2.5 text-[11px] font-bold text-[#6E5A7F]">{en.status}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}
          </div>
        )}
      </div>

      {/* Record Payment Modal */}
      <RecordPaymentModal
        open={payModalOpen}
        studentId={student.id}
        installments={installments}
        overallRemaining={summary.remaining}
        initialInstallmentId={payInstallmentId}
        onClose={() => setPayModalOpen(false)}
        onSaved={() => refreshAll()}
        onNotify={onNotify}
      />

      {/* Tuition Fee Invoice A4 Modal */}
      <TuitionInvoiceModal
        open={invoiceOpen}
        studentId={student.id}
        onClose={() => setInvoiceOpen(false)}
        onNotify={onNotify}
        onDataChanged={refreshAll}
      />

      {/* Full Student Profile Print Preview Modal */}
      <PrintPreviewModal
        open={fullPrintOpen}
        title="ملف الطالب الكامل"
        subtitle={`${student.full_name} — ${student.grade_name} / ${student.section_name}`}
        referenceCode={student.code}
        onClose={() => setFullPrintOpen(false)}
        signatureRightLabel="ختم وتوقيع الإدارة / التسجيل"
        signatureLeftLabel="توقيع ولي الأمر"
      >
        <ReportKpiGrid
          items={[
            {label: 'إجمالي الرسوم', value: formatCurrencyFixed(summary.totalDue), tone: 'purple'},
            {label: 'المجموع المدفوع', value: formatCurrencyFixed(summary.totalPaid), tone: 'emerald'},
            {
              label: 'المتبقي المستحق',
              value: formatCurrencyFixed(summary.remaining),
              tone: summary.remaining > 0.01 ? 'red' : 'emerald',
            },
            {label: 'نسبة السداد', value: `${summary.percentage}%`, tone: 'purple'},
          ]}
        />

        <ReportCardSection title="البيانات الشخصية" avoidBreak>
          <div className="grid grid-cols-3 gap-2.5 text-[11px]">
            <PrintInfoItem label="اسم الطالب" value={student.full_name} />
            <PrintInfoItem label="الصف / الشعبة" value={`${student.grade_name} / ${student.section_name}`} />
            <PrintInfoItem label="الرقم الأكاديمي" value={student.code} ltr />
            <PrintInfoItem label="الرقم الوطني" value={student.national_id || '-'} ltr />
            <PrintInfoItem label="الجنسية" value={student.nationality || '-'} />
            <PrintInfoItem label="تاريخ الميلاد" value={student.birth_date || '-'} ltr />
            <PrintInfoItem label="ولي الأمر" value={student.guardian_name || '-'} />
            <PrintInfoItem label="هاتف ولي الأمر" value={student.guardian_phone || '-'} ltr />
            <PrintInfoItem label="السكن" value={student.address || '-'} />
            <PrintInfoItem label="الهاتف" value={student.student_phone || '-'} ltr />
            <PrintInfoItem label="المستوى الدراسي" value={student.academic_level || '-'} />
            <PrintInfoItem
              label="حالة الملف"
              value={
                missingDocs.length === 0
                  ? 'مكتمل (5/5)'
                  : `ناقص (${deliveredDocs.length}/${REQUIRED_STUDENT_DOCUMENTS.length})`
              }
            />
          </div>
        </ReportCardSection>

        <ReportCardSection title="تفاصيل الأقساط">
          <ReportDataTable
            compact
            headers={['القسط', 'المبلغ (د.ل)', 'المدفوع (د.ل)', 'المتبقي (د.ل)', 'الاستحقاق', 'الحالة']}
            rows={installments.map((inst) => [
              inst.label,
              formatCurrencyFixed(inst.amount),
              formatCurrencyFixed(inst.paid_amount),
              formatCurrencyFixed(inst.remaining_amount),
              inst.due_date,
              inst.status,
            ])}
            ltrColumns={[4]}
            centerColumns={[4, 5]}
            emptyText="لا توجد أقساط مسجلة لهذا الطالب"
          />
        </ReportCardSection>

        <ReportCardSection title="سجل الدفعات">
          <ReportDataTable
            compact
            headers={['رقم الإيصال', 'البند / القسط', 'المبلغ (د.ل)', 'طريقة الدفع', 'التاريخ']}
            rows={payments.map((p) => [
              p.receipt_no || '-',
              p.installment_label || 'دفعة عامة',
              formatCurrencyFixed(p.amount),
              p.method,
              p.paid_at,
            ])}
            ltrColumns={[0, 4]}
            centerColumns={[3, 4]}
            emptyText="لا توجد دفعات مسجلة"
          />
        </ReportCardSection>

        <div className="grid grid-cols-2 gap-4">
          <ReportCardSection title="الدرجات">
            <ReportDataTable
              compact
              headers={['المادة', 'الاختبار', 'الدرجة', 'التقدير']}
              rows={grades.map((g) => [
                g.subject_name || '-',
                g.exam_name || '-',
                g.score,
                getGradeLabelFromScore(g.score),
              ])}
              centerColumns={[2, 3]}
              emptyText="لا توجد درجات مرصودة"
            />
          </ReportCardSection>

          <ReportCardSection title="الحضور">
            <ReportDataTable
              compact
              headers={['التاريخ', 'الحالة', 'ملاحظات']}
              rows={attendance.map((a) => [a.date, a.status, a.notes || '-'])}
              ltrColumns={[0]}
              centerColumns={[0, 1]}
              emptyText="لا توجد سجلات حضور"
            />
          </ReportCardSection>
        </div>
      </PrintPreviewModal>

      {/* Single Payment Receipt Print Preview Modal */}
      <PrintPreviewModal
        open={Boolean(receiptTarget)}
        title="إيصال قبض مالي"
        subtitle={receiptTarget ? `تحصيل من حساب الطالب: ${student.full_name}` : ''}
        referenceCode={receiptTarget?.receipt_no || ''}
        metaFields={
          receiptTarget
            ? [
                {label: 'رقم الإيصال', value: receiptTarget.receipt_no || '-', ltr: true},
                {label: 'تاريخ الدفع', value: receiptTarget.paid_at, ltr: true},
                {label: 'الرقم الأكاديمي', value: student.code, ltr: true},
                {label: 'العام الدراسي', value: data.academicYearName, ltr: true},
              ]
            : undefined
        }
        signatureRightLabel="ختم وتوقيع الخزينة / الحسابات"
        signatureLeftLabel="توقيع الدافع / ولي الأمر"
        onClose={() => setReceiptTarget(null)}
      >
        {receiptTarget && (
          <div className="space-y-4">
            <ReportKpiGrid
              items={[
                {label: 'المبلغ المحصّل', value: formatCurrencyFixed(receiptTarget.amount), tone: 'emerald'},
                {label: 'طريقة الدفع', value: receiptTarget.method, tone: 'purple'},
                {
                  label: 'الرصيد المتبقي بعد الدفعة',
                  value: formatCurrencyFixed(summary.remaining),
                  tone: summary.remaining > 0.01 ? 'red' : 'emerald',
                },
              ]}
            />

            <ReportCardSection title="تفاصيل إيصال التحصيل" avoidBreak>
              <div className="grid grid-cols-2 gap-3 text-[12.5px]">
                <PrintInfoItem label="اسم الطالب" value={student.full_name} />
                <PrintInfoItem label="الصف / الشعبة" value={`${student.grade_name} / ${student.section_name}`} />
                <PrintInfoItem label="البند / القسط" value={receiptTarget.installment_label || 'دفعة عامة'} />
                <PrintInfoItem label="المبلغ المدفوع" value={formatCurrencyFixed(receiptTarget.amount)} />
                <PrintInfoItem label="طريقة الدفع" value={receiptTarget.method} />
                <PrintInfoItem label="تاريخ التحصيل" value={receiptTarget.paid_at} ltr />
                <PrintInfoItem label="اسم ولي الأمر" value={student.guardian_name || '-'} />
                <PrintInfoItem label="الموظف المحصّل" value={receiptTarget.created_by || 'مدير النظام'} />
                <div className="col-span-2">
                  <PrintInfoItem label="ملاحظات" value={receiptTarget.notes || 'لا توجد ملاحظات'} />
                </div>
              </div>
            </ReportCardSection>
          </div>
        )}
      </PrintPreviewModal>

      {/* Add Installment Modal */}
      <Modal
        open={addInstOpen}
        title="إضافة قسط جديد"
        subtitle={student.full_name}
        onClose={() => setAddInstOpen(false)}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleAddInstallment} className="space-y-4">
          <div>
            <label className={labelClass}>اسم القسط (اختياري)</label>
            <input
              className={inputClass}
              value={instForm.label}
              onChange={(e) => setInstForm({...instForm, label: e.target.value})}
              placeholder="مثال: القسط الأول"
            />
          </div>
          <div>
            <label className={labelClass}>المبلغ (د.ل) *</label>
            <input
              type="number"
              required
              min={1}
              step="any"
              dir="ltr"
              className={`${inputClass} text-left tabular-nums`}
              value={instForm.amount}
              onChange={(e) => setInstForm({...instForm, amount: e.target.value})}
              placeholder="0"
            />
          </div>
          <div>
            <label className={labelClass}>تاريخ الاستحقاق *</label>
            <div dir="ltr">
              <input
                type="date"
                required
                className={`${inputClass} text-left tabular-nums`}
                value={instForm.due_date}
                onChange={(e) => setInstForm({...instForm, due_date: e.target.value})}
              />
            </div>
          </div>
          <div className="flex items-center justify-end gap-2.5 border-t border-[#EBDDF4] pt-4">
            <button type="button" onClick={() => setAddInstOpen(false)} className={secondaryBtnClass}>
              إلغاء
            </button>
            <button type="submit" className={primaryBtnClass}>
              <Check className="h-4 w-4" />
              حفظ القسط
            </button>
          </div>
        </form>
      </Modal>

      {/* Edit Payment Modal */}
      <Modal
        open={Boolean(editPayTarget)}
        title={`تعديل الدفعة ${editPayTarget?.receipt_no ?? ''}`}
        onClose={() => setEditPayTarget(null)}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleUpdatePayment} className="space-y-4">
          <div>
            <label className={labelClass}>المبلغ (د.ل) *</label>
            <input
              type="number"
              required
              step="any"
              min="0.01"
              dir="ltr"
              className={`${inputClass} text-left tabular-nums`}
              value={editPayForm.amount}
              onChange={(e) => setEditPayForm({...editPayForm, amount: e.target.value})}
            />
          </div>
          <div>
            <label className={labelClass}>طريقة الدفع</label>
            <div className="relative">
              <select
                className={`${inputClass} appearance-none pr-3.5 pl-9`}
                value={editPayForm.method}
                onChange={(e) =>
                  setEditPayForm({...editPayForm, method: e.target.value as PaymentMethodType})
                }
              >
                {STUDENT_PAYMENT_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6E5A7F]" />
            </div>
          </div>
          <div>
            <label className={labelClass}>التاريخ *</label>
            <div dir="ltr">
              <input
                type="date"
                required
                className={`${inputClass} text-left tabular-nums`}
                value={editPayForm.paid_at}
                onChange={(e) => setEditPayForm({...editPayForm, paid_at: e.target.value})}
              />
            </div>
          </div>
          <div>
            <label className={labelClass}>ملاحظات</label>
            <input
              className={inputClass}
              value={editPayForm.notes}
              onChange={(e) => setEditPayForm({...editPayForm, notes: e.target.value})}
            />
          </div>
          <div className="flex items-center justify-end gap-2.5 border-t border-[#EBDDF4] pt-4">
            <button type="button" onClick={() => setEditPayTarget(null)} className={secondaryBtnClass}>
              إلغاء
            </button>
            <button type="submit" className={primaryBtnClass}>
              <Check className="h-4 w-4" />
              حفظ التعديل
            </button>
          </div>
        </form>
      </Modal>

      {/* Required Documents Modal */}
      <Modal
        open={docsModalOpen}
        title="المستندات المطلوبة"
        subtitle="حدد المستندات التي سلّمها ولي الأمر لتحديث حالة الملف"
        onClose={() => setDocsModalOpen(false)}
        maxWidth="max-w-md"
      >
        <div className="space-y-3">
          {REQUIRED_STUDENT_DOCUMENTS.map((doc) => {
            const checked = docsSelection.includes(doc);
            return (
              <label
                key={doc}
                className={`flex items-center justify-between rounded-xl border px-4 py-3 text-sm font-semibold transition cursor-pointer ${
                  checked
                    ? 'border-[#4C0585]/40 bg-[#F3E7FA] text-[#4C0585]'
                    : 'border-[#EBDDF4] bg-[#FFFDFE] text-[#422859] hover:bg-[#FCF9FE]'
                }`}
              >
                <span>{doc}</span>
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() =>
                    setDocsSelection((prev) =>
                      prev.includes(doc) ? prev.filter((x) => x !== doc) : [...prev, doc]
                    )
                  }
                  className="h-4 w-4 accent-[#4C0585]"
                />
              </label>
            );
          })}
          <div className="flex items-center justify-end gap-2.5 border-t border-[#EBDDF4] pt-4">
            <button type="button" onClick={() => setDocsModalOpen(false)} className={secondaryBtnClass}>
              إلغاء
            </button>
            <button type="button" onClick={() => void handleSaveDocs()} className={primaryBtnClass}>
              <Check className="h-4 w-4" />
              حفظ المستندات
            </button>
          </div>
        </div>
      </Modal>

      {/* Confirm Delete/Reverse Payment */}
      <ConfirmModal
        open={Boolean(deletePayTarget)}
        title="إلغاء / استرجاع الدفعة"
        message={`هل أنت متأكد من إلغاء الإيصال "${deletePayTarget?.receipt_no}" بمبلغ ${formatCurrencyFixed(deletePayTarget?.amount)}؟ سيتم تحديث رصيد وحالة الأقساط تلقائياً.`}
        confirmLabel="تأكيد الإلغاء"
        onCancel={() => setDeletePayTarget(null)}
        onConfirm={async () => {
          if (!deletePayTarget) return;
          try {
            await deleteStudentPayment(deletePayTarget.id);
            setDeletePayTarget(null);
            onNotify('success', 'تم إلغاء الدفعة وإعادة احتساب الأقساط.');
            refreshAll();
          } catch (err) {
            onNotify('error', err instanceof Error ? err.message : 'تعذر إلغاء الدفعة.');
            setDeletePayTarget(null);
          }
        }}
      />
    </div>
  );
}

function PrintInfoItem({label, value, ltr}: {label: string; value: string; ltr?: boolean}) {
  return (
    <div className="rounded-lg border border-[#EFE4F6] bg-[#FCF9FE] px-3 py-2">
      <div className="text-[10px] font-semibold text-[#6E5A7F]">{label}</div>
      <div
        dir={ltr ? 'ltr' : undefined}
        className={`mt-0.5 font-bold text-[#1F0D30] ${ltr ? 'font-mono tabular-nums text-right' : ''}`}
      >
        {value}
      </div>
    </div>
  );
}

function InfoTile({label, value, ltr}: {label: string; value: string; ltr?: boolean}) {
  return (
    <div className="rounded-xl border border-[#EFE4F6] bg-[#FCF9FE] px-4 py-3">
      <div className="text-[11px] font-medium text-[#6E5A7F]">{label}</div>
      <div
        className={`mt-1 text-sm font-bold text-[#1F0D30] ${ltr ? 'tabular-nums text-right' : ''}`}
        dir={ltr ? 'ltr' : undefined}
      >
        {value}
      </div>
    </div>
  );
}
