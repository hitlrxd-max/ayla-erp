import React, {useEffect} from 'react';
import {AlertCircle, Check, X} from 'lucide-react';

export function Modal({
  open,
  title,
  subtitle,
  onClose,
  maxWidth = 'max-w-lg',
  children,
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  maxWidth?: string;
  children: React.ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#1F0D30]/35 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`flex max-h-[90vh] w-full ${maxWidth} flex-col rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] shadow-[0_24px_60px_-16px_rgba(76,5,133,0.22)]`}
        dir="rtl"
      >
        <div className="flex items-start justify-between border-b border-[#EBDDF4] px-6 py-4">
          <div>
            <h2 className="text-lg font-bold text-[#4C0585]">{title}</h2>
            {subtitle && <p className="mt-0.5 text-xs text-[#6E5A7F]">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="rounded-lg p-1.5 text-[#6E5A7F] transition duration-150 hover:bg-[#F6EEFB] hover:text-[#4C0585] cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="overflow-y-auto px-6 py-5">{children}</div>
      </div>
    </div>
  );
}

export function ConfirmModal({
  open,
  title,
  message,
  confirmLabel = 'تأكيد الحذف',
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Modal open={open} title={title} onClose={onCancel} maxWidth="max-w-md">
      <div className="flex items-start gap-3 text-sm text-[#422859]">
        <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
        <p className="leading-relaxed">{message}</p>
      </div>
      <div className="mt-6 flex items-center justify-end gap-3 border-t border-[#EBDDF4] pt-4">
        <button
          type="button"
          onClick={onCancel}
          className="rounded-lg border border-[#D5BBE6] bg-[#FFFDFE] px-4 py-2 text-sm font-semibold text-[#4C0585] transition duration-150 hover:bg-[#F3E7FA] cursor-pointer"
        >
          إلغاء
        </button>
        <button
          type="button"
          onClick={onConfirm}
          className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white transition duration-150 hover:bg-red-700 cursor-pointer"
        >
          {confirmLabel}
        </button>
      </div>
    </Modal>
  );
}

export function ToastBanner({
  toast,
  onDismiss,
}: {
  toast: {type: 'success' | 'error'; message: string} | null;
  onDismiss: () => void;
}) {
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(onDismiss, 3600);
    return () => clearTimeout(id);
  }, [toast, onDismiss]);

  if (!toast) return null;

  const isSuccess = toast.type === 'success';
  return (
    <div
      className={`no-print fixed bottom-5 right-5 z-50 flex max-w-md items-center gap-2.5 rounded-xl border px-4 py-3 text-sm font-semibold shadow-lg transition ${
        isSuccess
          ? 'border-[#DBB5EE]/40 bg-[#4C0585] text-[#FFFDFE]'
          : 'border-red-200 bg-red-50 text-red-900'
      }`}
      role="status"
    >
      {isSuccess ? (
        <Check className="h-4 w-4 shrink-0 text-[#DBB5EE]" />
      ) : (
        <AlertCircle className="h-4 w-4 shrink-0 text-red-600" />
      )}
      <span>{toast.message}</span>
      <button
        type="button"
        onClick={onDismiss}
        className="mr-2 rounded p-0.5 opacity-75 hover:opacity-100 cursor-pointer"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#D5BBE6] bg-[#FCF9FE] px-6 py-12 text-center">
      <p className="text-sm font-bold text-[#4C0585]">{title}</p>
      {description && <p className="mt-1 max-w-md text-xs text-[#6E5A7F]">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function PrintHeader({title, subtitle}: {title: string; subtitle?: string}) {
  return (
    <div className="print-only mb-5 border-b-2 border-[#4C0585] pb-3">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-extrabold text-[#4C0585]">آيلا | Ayla ERP</h1>
          <p className="text-xs text-[#6E5A7F]">نظام إدارة المدارس — تقرير مطبوع</p>
        </div>
        <div className="text-left">
          <p className="text-base font-bold text-[#1F0D30]">{title}</p>
          {subtitle && <p className="text-xs text-[#6E5A7F]">{subtitle}</p>}
        </div>
      </div>
    </div>
  );
}

export const inputClass =
  'w-full rounded-lg border border-[#D5BBE6] bg-[#FFFDFE] px-3 py-2 text-sm text-[#1F0D30] placeholder:text-[#9380A6] transition duration-150 focus:border-[#4C0585] focus:outline-none focus:ring-2 focus:ring-[#4C0585]/15';

export const labelClass = 'mb-1.5 block text-xs font-semibold text-[#422859]';

export const primaryBtnClass =
  'inline-flex items-center justify-center gap-2 rounded-lg bg-[#4C0585] px-4 py-2 text-sm font-semibold text-[#FFFDFE] shadow-sm shadow-[#4C0585]/15 transition duration-150 hover:bg-[#3B0468] active:bg-[#2E0352] disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer';

export const secondaryBtnClass =
  'inline-flex items-center justify-center gap-2 rounded-lg border border-[#D5BBE6] bg-[#FFFDFE] px-4 py-2 text-sm font-semibold text-[#4C0585] transition duration-150 hover:bg-[#F3E7FA] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer';

export const lavenderBtnClass =
  'inline-flex items-center justify-center gap-2 rounded-lg bg-[#DBB5EE] px-4 py-2 text-sm font-semibold text-[#4C0585] transition duration-150 hover:bg-[#CEA2E5] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer';
