import {useEffect, useRef, useState} from 'react';
import {Database, Download, FileJson, RefreshCw, Trash2, Upload} from 'lucide-react';
import {
  clearAllData,
  exportJSONSnapshot,
  exportSQLiteBinary,
  importSQLiteBinary,
} from '../db/client';
import {appendAuditEntry} from '../db/adminRepository';
import {activeSyncAdapter, type SyncStatus} from '../sync';
import {downloadBlob} from '../utils/format';
import {ConfirmModal, Modal, primaryBtnClass, secondaryBtnClass} from './ui';

export function BackupSyncModal({
  open,
  onClose,
  onDataChanged,
  onNotify,
}: {
  open: boolean;
  onClose: () => void;
  onDataChanged: () => void;
  onNotify: (type: 'success' | 'error', message: string) => void;
}) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [syncStatus, setSyncStatus] = useState<SyncStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    void activeSyncAdapter.getStatus().then(setSyncStatus);
  }, [open]);

  const handleExportSQLite = () => {
    try {
      const bytes = exportSQLiteBinary();
      const buffer = bytes.slice().buffer;
      downloadBlob(
        new Blob([buffer], {type: 'application/x-sqlite3'}),
        `ayla-erp-backup-${new Date().toISOString().slice(0, 10)}.sqlite`
      );
      void appendAuditEntry({
        entityType: 'backup',
        entityId: 'sqlite',
        action: 'EXPORT',
        summary: 'تصدير نسخة احتياطية كاملة (.sqlite)',
        sectionLabel: 'النسخ الاحتياطي',
      }).then(onDataChanged);
      onNotify('success', 'تم تصدير قاعدة بيانات SQLite بنجاح.');
    } catch (e) {
      onNotify('error', e instanceof Error ? e.message : 'تعذر التصدير.');
    }
  };

  const handleExportJSON = () => {
    try {
      const json = exportJSONSnapshot();
      downloadBlob(
        new Blob([json], {type: 'application/json;charset=utf-8'}),
        `ayla-erp-snapshot-${new Date().toISOString().slice(0, 10)}.json`
      );
      void appendAuditEntry({
        entityType: 'backup',
        entityId: 'json',
        action: 'EXPORT',
        summary: 'تصدير نسخة احتياطية كاملة (.json)',
        sectionLabel: 'النسخ الاحتياطي',
      }).then(onDataChanged);
      onNotify('success', 'تم تصدير نسخة JSON بنجاح.');
    } catch (e) {
      onNotify('error', e instanceof Error ? e.message : 'تعذر التصدير.');
    }
  };

  const handleImportSQLite = async (file: File) => {
    setBusy(true);
    try {
      const buf = await file.arrayBuffer();
      await importSQLiteBinary(new Uint8Array(buf));
      await appendAuditEntry({
        entityType: 'backup',
        entityId: file.name,
        action: 'RESTORE',
        summary: `استعادة قاعدة بيانات SQLite من الملف: ${file.name}`,
        sectionLabel: 'النسخ الاحتياطي',
      });
      onDataChanged();
      onNotify('success', 'تم استيراد قاعدة بيانات SQLite وتحديث البيانات.');
      onClose();
    } catch {
      onNotify('error', 'الملف غير صالح كقاعدة بيانات SQLite.');
    } finally {
      setBusy(false);
    }
  };

  const handleClearAll = async () => {
    setBusy(true);
    try {
      await clearAllData();
      setConfirmClearOpen(false);
      onDataChanged();
      onNotify('success', 'تم تفريغ قاعدة البيانات المحلية والبدء بقاعدة فارغة.');
      onClose();
    } finally {
      setBusy(false);
    }
  };

  const handleSyncTest = async () => {
    const res = await activeSyncAdapter.push();
    onNotify(res.success ? 'success' : 'error', res.message);
  };

  return (
    <>
      <Modal
        open={open}
        title="قاعدة البيانات المحلية والنسخ الاحتياطي"
        subtitle="SQLite (Local-First PWA) — مهيأة لمزامنة GitHub والخادم السحابي لاحقاً"
        onClose={onClose}
        maxWidth="max-w-xl"
      >
        <div className="space-y-5">
          {/* Storage & Sync Status */}
          <div className="rounded-xl border border-[#EBDDF4] bg-[#FBF7FE] p-4">
            <div className="flex items-center gap-2 text-sm font-bold text-[#4C0585]">
              <Database className="h-4 w-4 text-[#4C0585]" />
              <span>وضع التشغيل: {syncStatus?.mode === 'remote' ? 'مزامنة سحابية' : 'محلي أولاً (LocalOnlyAdapter)'}</span>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-[#6E5A7F]">
              تُحفظ جميع الجداول والسجلات المالية داخل قاعدة بيانات SQLite حقيقية في المتصفح (IndexedDB) وتعمل بشكل كامل دون إنترنت.
            </p>
          </div>

          {/* Export / Import */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <button type="button" onClick={handleExportSQLite} className={primaryBtnClass}>
              <Download className="h-4 w-4" />
              تصدير ملف .sqlite
            </button>
            <button type="button" onClick={handleExportJSON} className={secondaryBtnClass}>
              <FileJson className="h-4 w-4 text-[#4C0585]" />
              تصدير نسخة JSON
            </button>
          </div>

          <div className="rounded-xl border border-dashed border-[#D5BBE6] bg-[#FCF9FE] p-4">
            <p className="text-xs font-semibold text-[#4C0585]">استيراد قاعدة بيانات (.sqlite)</p>
            <p className="mt-1 text-xs text-[#6E5A7F]">
              سيتم استبدال البيانات المحلية الحالية بمحتوى الملف المختار.
            </p>
            <input
              ref={fileRef}
              type="file"
              accept=".sqlite,.db,.sqlite3"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleImportSQLite(file);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              disabled={busy}
              onClick={() => fileRef.current?.click()}
              className={`${secondaryBtnClass} mt-3`}
            >
              <Upload className="h-4 w-4 text-[#4C0585]" />
              اختيار ملف للاستعادة
            </button>
          </div>

          {/* Actions */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#EBDDF4] pt-4">
            <button type="button" onClick={handleSyncTest} className={secondaryBtnClass}>
              <RefreshCw className="h-4 w-4" />
              فحص محول المزامنة
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirmClearOpen(true)}
              className="inline-flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-700 transition hover:bg-red-100 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              تفريغ قاعدة البيانات
            </button>
          </div>
        </div>
      </Modal>

      <ConfirmModal
        open={confirmClearOpen}
        title="تأكيد تفريغ قاعدة البيانات"
        message="سيتم حذف جميع السجلات المحلية نهائياً والبدء بقاعدة بيانات فارغة (بدون أي بيانات تجريبية). يُنصح بتصدير نسخة احتياطية .sqlite أولاً."
        confirmLabel="تفريغ جميع البيانات"
        onConfirm={() => void handleClearAll()}
        onCancel={() => setConfirmClearOpen(false)}
      />
    </>
  );
}
