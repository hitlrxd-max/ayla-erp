import {useRef, useState} from 'react';
import {Download, FileSpreadsheet, Printer, RotateCcw} from 'lucide-react';
import {exportJSONSnapshot, exportSQLiteBinary, importSQLiteBinary} from '../../db/client';
import {
  appendAuditEntry,
  buildReportTable,
  type ReportKey,
  type ReportTableResult,
} from '../../db/adminRepository';
import {exportRowsToCSV} from '../../utils/admin';
import {downloadBlob, getTodayISO} from '../../utils/format';
import {ConfirmModal, lavenderBtnClass, primaryBtnClass, secondaryBtnClass} from '../../components/ui';
import {
  PrintPreviewModal,
  ReportCardSection,
  ReportDataTable,
  ReportKpiGrid,
} from '../../components/PrintableReportLayout';

interface ReportCardConfig {
  key: ReportKey;
  title: string;
  description: string;
  hasDateFilter: boolean;
  canExportCsv: boolean;
}

const REPORT_CARDS: ReportCardConfig[] = [
  {
    key: 'students',
    title: 'تقرير الطلاب',
    description: 'بيانات الطلاب والصفوف',
    hasDateFilter: false,
    canExportCsv: true,
  },
  {
    key: 'teachers',
    title: 'تقرير المعلمين',
    description: 'بيانات المعلمين والرواتب',
    hasDateFilter: false,
    canExportCsv: true,
  },
  {
    key: 'installments',
    title: 'تقرير الأقساط',
    description: 'المبالغ والاستحقاقات (حسب تاريخ الاستحقاق)',
    hasDateFilter: true,
    canExportCsv: true,
  },
  {
    key: 'payments',
    title: 'تقرير الدفعات',
    description: 'سجل التحصيل (حسب تاريخ الدفع)',
    hasDateFilter: true,
    canExportCsv: true,
  },
  {
    key: 'attendance',
    title: 'تقرير الحضور',
    description: 'سجل الحضور والغياب (حسب التاريخ)',
    hasDateFilter: true,
    canExportCsv: true,
  },
  {
    key: 'grades',
    title: 'تقرير الدرجات',
    description: 'نتائج الطلاب',
    hasDateFilter: false,
    canExportCsv: true,
  },
  {
    key: 'expenses',
    title: 'تقرير المصاريف',
    description: 'مصاريف المدرسة (حسب التاريخ)',
    hasDateFilter: true,
    canExportCsv: true,
  },
  {
    key: 'payroll',
    title: 'تقرير الرواتب',
    description: 'رواتب المعلمين والموظفين (حسب تاريخ الصرف)',
    hasDateFilter: true,
    canExportCsv: true,
  },
];

export function ReportsPage({
  onNotify,
  onDataChanged,
}: {
  onNotify: (t: 'success' | 'error', m: string) => void;
  onDataChanged: () => void;
}) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [dateFilters, setDateFilters] = useState<
    Record<string, {from: string; to: string}>
  >({});
  const [pendingRestoreFile, setPendingRestoreFile] = useState<File | null>(null);
  const [restoreConfirmOpen, setRestoreConfirmOpen] = useState(false);
  const [printPreview, setPrintPreview] = useState<{
    data: ReportTableResult;
    key: ReportKey;
    periodLabel: string;
    orientation: 'portrait' | 'landscape';
  } | null>(null);
  const [exportChoiceOpen, setExportChoiceOpen] = useState(false);

  const getRange = (key: ReportKey) => dateFilters[key] ?? {from: '', to: ''};

  const setRange = (key: ReportKey, patch: Partial<{from: string; to: string}>) => {
    setDateFilters((prev) => ({
      ...prev,
      [key]: {...(prev[key] ?? {from: '', to: ''}), ...patch},
    }));
  };

  const handleExportSQLite = async () => {
    try {
      const bytes = exportSQLiteBinary();
      const buffer = bytes.slice().buffer;
      downloadBlob(
        new Blob([buffer], {type: 'application/x-sqlite3'}),
        `ayla-erp-backup-${getTodayISO()}.sqlite`
      );
      await appendAuditEntry({
        entityType: 'backup',
        entityId: getTodayISO(),
        action: 'EXPORT',
        summary: 'تصدير نسخة احتياطية كاملة (.sqlite)',
        sectionLabel: 'النسخ الاحتياطي',
      });
      onDataChanged();
      onNotify('success', 'تم تصدير النسخة الاحتياطية الكاملة (.sqlite).');
      setExportChoiceOpen(false);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'تعذر تصدير النسخة الاحتياطية.');
    }
  };

  const handleExportJSON = async () => {
    try {
      const json = exportJSONSnapshot();
      downloadBlob(
        new Blob([json], {type: 'application/json;charset=utf-8'}),
        `ayla-erp-snapshot-${getTodayISO()}.json`
      );
      await appendAuditEntry({
        entityType: 'backup',
        entityId: getTodayISO(),
        action: 'EXPORT',
        summary: 'تصدير نسخة احتياطية كاملة (.json)',
        sectionLabel: 'النسخ الاحتياطي',
      });
      onDataChanged();
      onNotify('success', 'تم تصدير نسخة JSON بنجاح.');
      setExportChoiceOpen(false);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'تعذر تصدير نسخة JSON.');
    }
  };

  const handlePickRestore = (file: File) => {
    const ext = file.name.toLowerCase();
    if (!ext.endsWith('.sqlite') && !ext.endsWith('.db') && !ext.endsWith('.sqlite3')) {
      onNotify('error', 'الرجاء اختيار ملف قاعدة بيانات SQLite صالح (.sqlite / .db).');
      return;
    }
    setPendingRestoreFile(file);
    setRestoreConfirmOpen(true);
  };

  const handleConfirmRestore = async () => {
    if (!pendingRestoreFile) return;
    try {
      const buf = await pendingRestoreFile.arrayBuffer();
      const bytes = new Uint8Array(buf);
      // Validate SQLite file magic header ("SQLite format 3\0")
      const magic = new TextDecoder().decode(bytes.slice(0, 15));
      if (magic !== 'SQLite format 3') {
        onNotify('error', 'محتوى الملف غير صالح كقاعدة بيانات SQLite.');
        setRestoreConfirmOpen(false);
        setPendingRestoreFile(null);
        return;
      }
      await importSQLiteBinary(bytes);
      await appendAuditEntry({
        entityType: 'backup',
        entityId: pendingRestoreFile.name,
        action: 'RESTORE',
        summary: `استعادة نسخة احتياطية من الملف: ${pendingRestoreFile.name}`,
        sectionLabel: 'النسخ الاحتياطي',
      });
      setRestoreConfirmOpen(false);
      setPendingRestoreFile(null);
      onDataChanged();
      onNotify('success', 'تمت استعادة النسخة الاحتياطية وتحديث البيانات بنجاح.');
    } catch {
      onNotify('error', 'تعذر قراءة ملف النسخة الاحتياطية.');
      setRestoreConfirmOpen(false);
      setPendingRestoreFile(null);
    }
  };

  const handleExportCsv = async (card: ReportCardConfig) => {
    const range = getRange(card.key);
    const data = await buildReportTable(card.key, range.from, range.to);
    exportRowsToCSV(`ayla-${card.key}-${getTodayISO()}.csv`, data.headers, data.rows);
    await appendAuditEntry({
      entityType: 'reports',
      entityId: card.key,
      action: 'EXPORT',
      summary: `تصدير ${card.title} بصيغة CSV (${data.rows.length} صف)`,
      sectionLabel: 'التقارير',
    });
    onDataChanged();
    onNotify('success', `تم تصدير ${card.title} (${data.rows.length} سجل).`);
  };

  const handlePrintReport = async (card: ReportCardConfig) => {
    const range = getRange(card.key);
    const data = await buildReportTable(card.key, range.from, range.to);
    const periodLabel = card.hasDateFilter && (range.from || range.to)
      ? `${range.from || 'البداية'} إلى ${range.to || 'اليوم'}`
      : 'كامل الفترة';
    const orientation: 'portrait' | 'landscape' =
      data.headers.length >= 6 ? 'landscape' : 'portrait';
    setPrintPreview({data, key: card.key, periodLabel, orientation});
    await appendAuditEntry({
      entityType: 'reports',
      entityId: card.key,
      action: 'PRINT',
      summary: `معاينة طباعة ${card.title} (${data.rows.length} صف)`,
      sectionLabel: 'التقارير',
    });
    onDataChanged();
  };

  return (
    <div className="space-y-5">
      {/* Unified A4 Print Preview Modal */}
      <PrintPreviewModal
        open={Boolean(printPreview)}
        title={printPreview?.data.title ?? ''}
        orientation={printPreview?.orientation ?? 'portrait'}
        periodLabel={printPreview?.periodLabel}
        referenceCode={
          printPreview ? `RPT-${printPreview.key.toUpperCase()}-${getTodayISO().replace(/-/g, '')}` : undefined
        }
        onClose={() => setPrintPreview(null)}
        signatureRightLabel="ختم وتوقيع الإدارة / الحسابات"
        signatureLeftLabel="توقيع معدّ التقرير"
      >
        {printPreview && (
          <>
            <ReportKpiGrid
              items={[
                {label: 'عدد السجلات', value: String(printPreview.data.rows.length), tone: 'purple'},
                {label: 'الفترة الزمنية', value: printPreview.periodLabel, tone: 'purple'},
              ]}
            />
            <ReportCardSection title="تفاصيل التقرير">
              <ReportDataTable
                compact={printPreview.data.headers.length >= 6}
                headers={printPreview.data.headers}
                rows={printPreview.data.rows}
                emptyText="لا توجد بيانات مطابقة لهذا التقرير"
              />
            </ReportCardSection>
          </>
        )}
      </PrintPreviewModal>

      {/* 3-Column Reports Grid */}
      <div className="no-print grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {/* Card 1: Full Backup & Restore */}
        <article className="flex flex-col justify-between rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] p-5 shadow-[0_1px_3px_rgba(76,5,133,0.04)]">
          <div>
            <h2 className="text-base font-bold text-[#1F0D30]">نسخة احتياطية كاملة</h2>
            <p className="mt-1 text-xs leading-relaxed text-[#6E5A7F]">
              تنزيل ملف بيانات النظام، قابل للاستعادة كاملة عند الحاجة
            </p>

            {exportChoiceOpen && (
              <div className="mt-3 flex flex-wrap gap-2 rounded-xl border border-[#EBDDF4] bg-[#FBF7FE] p-2.5">
                <button
                  type="button"
                  onClick={() => void handleExportSQLite()}
                  className="rounded-lg bg-[#4C0585] px-3 py-1.5 text-xs font-semibold text-[#FFFDFE] hover:bg-[#3B0468] cursor-pointer"
                >
                  ملف .sqlite
                </button>
                <button
                  type="button"
                  onClick={() => void handleExportJSON()}
                  className="rounded-lg border border-[#D5BBE6] bg-[#FFFDFE] px-3 py-1.5 text-xs font-semibold text-[#4C0585] hover:bg-[#F3E7FA] cursor-pointer"
                >
                  ملف .json
                </button>
              </div>
            )}
          </div>

          <input
            ref={fileRef}
            type="file"
            accept=".sqlite,.db,.sqlite3"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handlePickRestore(file);
              e.target.value = '';
            }}
          />

          <div className="mt-5 flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setExportChoiceOpen((v) => !v)}
              className={primaryBtnClass}
            >
              <Download className="h-4 w-4" />
              تصدير
            </button>
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className={lavenderBtnClass}
            >
              <RotateCcw className="h-4 w-4" />
              استعادة
            </button>
          </div>
        </article>

        {/* 8 Report Cards */}
        {REPORT_CARDS.map((card) => {
          const range = getRange(card.key);
          return (
            <article
              key={card.key}
              className="flex flex-col justify-between rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] p-5 shadow-[0_1px_3px_rgba(76,5,133,0.04)]"
            >
              <div className="space-y-3">
                <div>
                  <h2 className="text-base font-bold text-[#1F0D30]">{card.title}</h2>
                  <p className="mt-1 text-xs text-[#6E5A7F]">{card.description}</p>
                </div>

                {card.hasDateFilter && (
                  <div className="rounded-xl border border-[#EBDDF4] bg-[#F6EEFB]/70 p-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold text-[#422859]">
                        تحديد فترة (اختياري)
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const today = getTodayISO();
                          setRange(card.key, {from: today, to: today});
                        }}
                        className="rounded-md bg-[#FFFDFE] border border-[#D5BBE6] px-2.5 py-0.5 text-[11px] font-bold text-[#4C0585] hover:bg-[#DBB5EE]/40 cursor-pointer"
                      >
                        اليوم
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <span className="mb-1 block text-[11px] text-[#6E5A7F]">من</span>
                        <div dir="ltr">
                          <input
                            type="date"
                            value={range.from}
                            onChange={(e) => setRange(card.key, {from: e.target.value})}
                            className="w-full rounded-lg border border-[#D5BBE6] bg-[#FFFDFE] px-2 py-1.5 text-left text-[11px] tabular-nums text-[#1F0D30] focus:border-[#4C0585] focus:outline-none"
                          />
                        </div>
                      </div>
                      <div>
                        <span className="mb-1 block text-[11px] text-[#6E5A7F]">إلى</span>
                        <div dir="ltr">
                          <input
                            type="date"
                            value={range.to}
                            onChange={(e) => setRange(card.key, {to: e.target.value})}
                            className="w-full rounded-lg border border-[#D5BBE6] bg-[#FFFDFE] px-2 py-1.5 text-left text-[11px] tabular-nums text-[#1F0D30] focus:border-[#4C0585] focus:outline-none"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div className="mt-5 flex flex-wrap items-center gap-2.5">
                {card.canExportCsv && (
                  <button
                    type="button"
                    onClick={() => void handleExportCsv(card)}
                    className={primaryBtnClass}
                  >
                    <FileSpreadsheet className="h-4 w-4" />
                    تصدير CSV
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handlePrintReport(card)}
                  className={secondaryBtnClass}
                >
                  <Printer className="h-4 w-4" />
                  طباعة
                </button>
              </div>
            </article>
          );
        })}
      </div>

      <ConfirmModal
        open={restoreConfirmOpen}
        title="تأكيد استعادة النسخة الاحتياطية"
        message={`هل أنت متأكد من استبدال قاعدة البيانات المحلية الحالية بملف "${pendingRestoreFile?.name ?? ''}"؟ يُنصح بتصدير نسخة احتياطية أولاً.`}
        confirmLabel="استعادة النسخة"
        onCancel={() => {
          setRestoreConfirmOpen(false);
          setPendingRestoreFile(null);
        }}
        onConfirm={() => void handleConfirmRestore()}
      />
    </div>
  );
}
