import React, {useEffect, useState} from 'react';
import {createPortal} from 'react-dom';
import {GraduationCap, Printer, X} from 'lucide-react';
import {
  DEFAULT_SCHOOL_LOGO_URL,
  DEFAULT_SCHOOL_SETTINGS,
  getSchoolSettings,
} from '../db/invoiceRepository';
import {getCurrentAcademicYear} from '../db/repository';
import type {SchoolSettings} from '../types';
import {primaryBtnClass, secondaryBtnClass} from './ui';

export interface ReportMetaField {
  label: string;
  value: string;
  ltr?: boolean;
}

export interface PrintableReportLayoutProps {
  title: string;
  subtitle?: string;
  orientation?: 'portrait' | 'landscape';
  schoolSettings?: SchoolSettings;
  metaFields?: ReportMetaField[];
  showSignatures?: boolean;
  signatureRightLabel?: string;
  signatureLeftLabel?: string;
  printMode?: boolean;
  children: React.ReactNode;
}

export function PrintableReportLayout({
  title,
  subtitle,
  orientation = 'portrait',
  schoolSettings = DEFAULT_SCHOOL_SETTINGS,
  metaFields = [],
  showSignatures = true,
  signatureRightLabel = 'ختم وتوقيع الإدارة / الحسابات',
  signatureLeftLabel = 'توقيع المستلم / المعني بالأمر',
  printMode = false,
  children,
}: PrintableReportLayoutProps) {
  const isLandscape = orientation === 'landscape';
  const widthClass = isLandscape ? 'w-[297mm]' : 'w-[210mm]';
  const minHeightClass = printMode
    ? ''
    : isLandscape
    ? 'min-h-[205mm]'
    : 'min-h-[290mm]';

  const [logoError, setLogoError] = useState(false);
  const logoSrc = schoolSettings.logo_data_url?.trim() || DEFAULT_SCHOOL_LOGO_URL;

  useEffect(() => {
    setLogoError(false);
  }, [logoSrc]);

  return (
    <div
      className={`report-sheet-print ${
        isLandscape ? 'report-sheet-landscape' : 'report-sheet-portrait'
      } flex ${widthClass} ${minHeightClass} flex-col bg-[#FFFDFE] text-[#1F0D30]`}
      dir="rtl"
    >
      {/* Sheet Body */}
      <div className="flex flex-1 flex-col px-7 pt-6 pb-5">
        {/* 1. Centered Official School Header */}
        <header className="flex flex-col items-center text-center">
          <div className="flex h-[74px] w-[74px] items-center justify-center overflow-hidden">
            {!logoError ? (
              <img
                src={logoSrc}
                alt={schoolSettings.school_name}
                onError={() => setLogoError(true)}
                className="h-full w-full object-contain"
              />
            ) : (
              <div className="flex h-[64px] w-[64px] items-center justify-center rounded-2xl border-2 border-[#DBB5EE] bg-[#F3E7FA] text-[#4C0585]">
                <GraduationCap className="h-8 w-8" />
              </div>
            )}
          </div>

          <h1 className="mt-2 text-[20px] font-extrabold leading-tight text-[#1F0D30]">
            {schoolSettings.school_name}
          </h1>
          <p
            dir="ltr"
            className="mt-0.5 text-[10.5px] font-semibold tracking-[0.14em] text-[#422859] uppercase"
          >
            {schoolSettings.school_name_en}
          </p>
          <h2 className="mt-1.5 text-[22px] font-extrabold leading-tight text-[#4C0585]">
            {title}
          </h2>
          {subtitle && (
            <p className="mt-0.5 text-[11.5px] font-medium text-[#6E5A7F]">{subtitle}</p>
          )}
        </header>

        {/* 2. Dynamic Soft Lavender Metadata Strip with Deep Purple side accents */}
        {metaFields.length > 0 && (
          <div className="report-avoid-break relative mt-4 flex items-stretch overflow-hidden rounded-xl bg-[#F3E7FA]">
            <div className="w-[9px] shrink-0 bg-[#4C0585]" />
            <div
              className={`grid flex-1 gap-x-6 gap-y-2 px-5 py-3 text-[12px] ${
                isLandscape
                  ? 'grid-cols-4'
                  : metaFields.length <= 2
                  ? 'grid-cols-2'
                  : 'grid-cols-2'
              }`}
            >
              {metaFields.map((field) => (
                <div key={field.label} className="flex items-center gap-2 min-w-0">
                  <span className="shrink-0 font-bold text-[#1F0D30]">{field.label}:</span>
                  <span
                    dir={field.ltr ? 'ltr' : undefined}
                    className={`flex-1 truncate border-b border-dotted border-[#8E6AA8] pb-0.5 text-center font-bold text-[#4C0585] ${
                      field.ltr ? 'font-mono tabular-nums text-[11.5px]' : ''
                    }`}
                  >
                    {field.value || '—'}
                  </span>
                </div>
              ))}
            </div>
            <div className="w-[9px] shrink-0 bg-[#4C0585]" />
          </div>
        )}

        {/* 3. Main Report Content Area */}
        <div className="mt-5 flex-1 space-y-4">{children}</div>

        {/* 4. Optional Signature Block */}
        {showSignatures && (
          <section className="report-avoid-break relative mt-6 rounded-2xl border border-[#4C0585]/60 bg-[#FFFDFE] px-6 pt-5 pb-4">
            <div className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full border border-[#DBB5EE] bg-[#EDE0F5] px-5 py-0.5 text-[11px] font-bold text-[#4C0585]">
              التوقيع والاعتماد
            </div>
            <div className="grid grid-cols-2 items-center gap-6 text-center text-[12px]">
              <div className="border-l border-[#EBDDF4] pl-6">
                <p className="font-bold text-[#1F0D30]">{signatureRightLabel}</p>
                <div className="mx-auto mt-8 w-48 border-b border-dotted border-[#6E5A7F]" />
              </div>
              <div className="pr-6">
                <p className="font-bold text-[#1F0D30]">{signatureLeftLabel}</p>
                <div className="mx-auto mt-8 w-48 border-b border-dotted border-[#6E5A7F]" />
              </div>
            </div>
          </section>
        )}
      </div>

      {/* 5. Official Solid Deep Purple Footer Bar */}
      <footer className="report-avoid-break mt-auto bg-[#4C0585] px-6 py-3 text-center text-[#FFFDFE]">
        <p className="text-[11px] font-semibold leading-relaxed">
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
        <p className="mt-0.5 text-[10.5px] font-medium text-[#EBDDF4]">
          {schoolSettings.tagline}
        </p>
      </footer>
    </div>
  );
}

/**
 * Reusable bordered card section matching the A4 invoice floating-pill card aesthetic.
 */
export function ReportCardSection({
  title,
  children,
  avoidBreak = false,
}: {
  title?: string;
  children: React.ReactNode;
  avoidBreak?: boolean;
}) {
  return (
    <section
      className={`relative rounded-2xl border border-[#4C0585]/55 bg-[#FFFDFE] px-4 pb-3.5 ${
        title ? 'pt-5' : 'pt-3.5'
      } ${avoidBreak ? 'report-avoid-break' : ''}`}
    >
      {title && (
        <div className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full border border-[#DBB5EE] bg-[#EDE0F5] px-4 py-0.5 text-[11px] font-bold text-[#4C0585] whitespace-nowrap">
          {title}
        </div>
      )}
      {children}
    </section>
  );
}

/**
 * Reusable KPI strip inside printable reports.
 */
export function ReportKpiGrid({
  items,
}: {
  items: Array<{label: string; value: string; tone?: 'purple' | 'emerald' | 'red' | 'amber'}>;
}) {
  const toneClass = (tone?: 'purple' | 'emerald' | 'red' | 'amber') => {
    if (tone === 'emerald') return 'text-emerald-700';
    if (tone === 'red') return 'text-red-600';
    if (tone === 'amber') return 'text-amber-700';
    return 'text-[#4C0585]';
  };
  const cols =
    items.length <= 2
      ? 'grid-cols-2'
      : items.length === 3
      ? 'grid-cols-3'
      : 'grid-cols-4';
  return (
    <div className={`report-avoid-break grid ${cols} gap-2.5`}>
      {items.map((item) => (
        <div
          key={item.label}
          className="rounded-xl border border-[#DBB5EE] bg-[#FCF9FE] px-3 py-2 text-center"
        >
          <div className="text-[10px] font-semibold text-[#6E5A7F]">{item.label}</div>
          <div className={`mt-0.5 text-[13.5px] font-extrabold tabular-nums ${toneClass(item.tone)}`}>
            {item.value}
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * Unified bordered RTL report table with repeating <thead> across pages.
 */
export function ReportDataTable({
  headers,
  rows,
  emptyText = 'لا توجد بيانات مطابقة لهذا التقرير',
  ltrColumns = [],
  centerColumns = [],
  compact = false,
}: {
  headers: string[];
  rows: Array<Array<string | number>>;
  emptyText?: string;
  ltrColumns?: number[];
  centerColumns?: number[];
  compact?: boolean;
}) {
  return (
    <div className="overflow-hidden rounded-xl border border-[#D5BBE6]">
      <table className={`report-table w-full border-collapse text-right ${compact ? 'text-[10.5px]' : 'text-[11.5px]'}`}>
        <thead>
          <tr className="border-b border-[#B997D0] bg-[#EBDDF4] font-bold text-[#4C0585]">
            {headers.map((h, idx) => (
              <th
                key={`${h}-${idx}`}
                className={`border-l border-[#D5BBE6] last:border-l-0 px-2.5 py-2 ${
                  centerColumns.includes(idx) ? 'text-center' : 'text-right'
                }`}
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td
                colSpan={headers.length}
                className="px-4 py-6 text-center text-[#6E5A7F]"
              >
                {emptyText}
              </td>
            </tr>
          ) : (
            rows.map((row, ri) => (
              <tr
                key={ri}
                className={`border-b border-[#EBDDF4] last:border-b-0 ${
                  ri % 2 === 1 ? 'bg-[#FCF9FE]/60' : 'bg-[#FFFDFE]'
                }`}
              >
                {row.map((cell, ci) => {
                  const isLtr = ltrColumns.includes(ci);
                  const isCenter = centerColumns.includes(ci);
                  return (
                    <td
                      key={ci}
                      dir={isLtr ? 'ltr' : undefined}
                      className={`border-l border-[#EFE4F6] last:border-l-0 px-2.5 py-1.5 tabular-nums ${
                        isCenter ? 'text-center' : isLtr ? 'text-right font-mono' : 'text-right'
                      }`}
                    >
                      {cell}
                    </td>
                  );
                })}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Reusable modal wrapper providing live A4 preview + isolated print portal
 * with exact `طباعة` and `إغلاق` buttons.
 */
export function PrintPreviewModal({
  open,
  title,
  subtitle,
  orientation = 'portrait',
  periodLabel,
  referenceCode,
  metaFields,
  showSignatures = true,
  signatureRightLabel,
  signatureLeftLabel,
  extraActions,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  orientation?: 'portrait' | 'landscape';
  periodLabel?: string;
  referenceCode?: string;
  metaFields?: ReportMetaField[];
  showSignatures?: boolean;
  signatureRightLabel?: string;
  signatureLeftLabel?: string;
  extraActions?: React.ReactNode;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const [schoolSettings, setSchoolSettings] = useState<SchoolSettings>(DEFAULT_SCHOOL_SETTINGS);
  const [academicYearName, setAcademicYearName] = useState<string>('—');

  useEffect(() => {
    if (!open) return;
    let active = true;
    void Promise.all([getSchoolSettings(), getCurrentAcademicYear()]).then(([settings, year]) => {
      if (!active) return;
      setSchoolSettings(settings);
      setAcademicYearName(year?.name || '—');
    });
    return () => {
      active = false;
    };
  }, [open]);

  useEffect(() => {
    if (!open) {
      document.body.classList.remove('printing-report', 'printing-report-landscape');
      return;
    }
    document.body.classList.add('printing-report');
    if (orientation === 'landscape') {
      document.body.classList.add('printing-report-landscape');
    } else {
      document.body.classList.remove('printing-report-landscape');
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.classList.remove('printing-report', 'printing-report-landscape');
      window.removeEventListener('keydown', onKey);
    };
  }, [open, orientation, onClose]);

  if (!open) return null;

  const todayFormatted = (() => {
    const d = new Date();
    return `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(
      d.getDate()
    ).padStart(2, '0')}`;
  })();

  const resolvedMeta: ReportMetaField[] =
    metaFields ??
    [
      {label: 'تاريخ الطباعة', value: todayFormatted, ltr: true},
      {label: 'العام الدراسي', value: academicYearName, ltr: true},
      ...(periodLabel ? [{label: 'الفترة / الشهر', value: periodLabel, ltr: false}] : []),
      ...(referenceCode ? [{label: 'رقم المرجع', value: referenceCode, ltr: true}] : []),
    ];

  const handlePrint = () => {
    document.body.classList.add('printing-report');
    if (orientation === 'landscape') {
      document.body.classList.add('printing-report-landscape');
    } else {
      document.body.classList.remove('printing-report-landscape');
    }
    setTimeout(() => {
      window.print();
    }, 60);
  };

  return (
    <>
      <div
        className="no-print print:hidden fixed inset-0 z-50 flex flex-col bg-[#1F0D30]/55 backdrop-blur-[2px]"
        role="dialog"
        aria-modal="true"
        aria-label={title}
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
              <h2 className="truncate text-base font-extrabold text-[#4C0585]">{title}</h2>
              <p className="truncate text-xs text-[#6E5A7F]">
                معاينة طباعة A4 {orientation === 'landscape' ? 'أفقي (Landscape)' : 'عمودي (Portrait)'}
                {subtitle ? ` • ${subtitle}` : ''}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {extraActions}
            <button type="button" onClick={handlePrint} className={primaryBtnClass}>
              <Printer className="h-4 w-4" />
              طباعة
            </button>
            <button type="button" onClick={onClose} className={secondaryBtnClass}>
              <X className="h-4 w-4" />
              إغلاق
            </button>
          </div>
        </header>

        {/* Scrollable Sheet Preview */}
        <div className="flex-1 overflow-auto p-4 lg:p-6">
          <div className="mx-auto flex w-fit justify-center overflow-hidden rounded-xl border border-[#D5BBE6] shadow-[0_24px_60px_-18px_rgba(76,5,133,0.35)]">
            <PrintableReportLayout
              title={title}
              subtitle={subtitle}
              orientation={orientation}
              schoolSettings={schoolSettings}
              metaFields={resolvedMeta}
              showSignatures={showSignatures}
              signatureRightLabel={signatureRightLabel}
              signatureLeftLabel={signatureLeftLabel}
            >
              {children}
            </PrintableReportLayout>
          </div>
        </div>
      </div>

      {/* Dedicated Isolated Print Portal */}
      {createPortal(
        <div className="report-print-portal" dir="rtl">
          <PrintableReportLayout
            title={title}
            subtitle={subtitle}
            orientation={orientation}
            schoolSettings={schoolSettings}
            metaFields={resolvedMeta}
            showSignatures={showSignatures}
            signatureRightLabel={signatureRightLabel}
            signatureLeftLabel={signatureLeftLabel}
            printMode
          >
            {children}
          </PrintableReportLayout>
        </div>,
        document.body
      )}
    </>
  );
}
