import {Copy, RotateCcw} from 'lucide-react';
import type {WhatsAppLog, WhatsAppSettings} from '../../types';
import {updateWhatsAppLogStatus} from '../../db/whatsappRepository';
import {
  buildWhatsAppUrl,
  copyTextToClipboard,
  formatLogTimestamp,
  launchWhatsAppLink,
} from '../../utils/whatsapp';
import {EmptyState} from '../../components/ui';

export function LogsTab({
  logs,
  statusFilter,
  onStatusFilterChange,
  settings,
  onChanged,
  onNotify,
}: {
  logs: WhatsAppLog[];
  statusFilter: string;
  onStatusFilterChange: (next: string) => void;
  settings: WhatsAppSettings;
  onChanged: () => void;
  onNotify: (t: 'success' | 'error', m: string) => void;
}) {
  const handleRetry = async (log: WhatsAppLog) => {
    const copied = await copyTextToClipboard(log.message_body);
    const waUrl = log.recipient_phone
      ? buildWhatsAppUrl(log.recipient_phone, log.message_body, settings.default_country_code)
      : null;

    if (waUrl) {
      launchWhatsAppLink(waUrl);
      await updateWhatsAppLogStatus(log.id, 'أُرسلت', '');
      onNotify('success', 'تمت إعادة فتح واتساب وتحديث الحالة إلى أُرسلت.');
      onChanged();
      return;
    }

    if (copied) {
      await updateWhatsAppLogStatus(log.id, 'أُرسلت', '');
      onNotify('success', 'تم نسخ الرسالة لإعادة الإرسال يدوياً.');
      onChanged();
      return;
    }

    onNotify('error', 'تعذر إعادة الإرسال لعدم وجود رقم هاتف صالح.');
  };

  const renderStatus = (log: WhatsAppLog) => {
    if (log.status === 'أُرسلت') {
      return (
        <span className="inline-flex rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-700 whitespace-nowrap">
          أُرسلت
        </span>
      );
    }
    if (log.status === 'فشلت') {
      return (
        <div className="space-y-1">
          <span className="inline-flex rounded-full border border-red-200 bg-red-50 px-2.5 py-0.5 text-xs font-bold text-red-600 whitespace-nowrap">
            فشلت
          </span>
          {log.failure_reason && (
            <div className="text-[11px] text-red-600 max-w-[190px] leading-snug">
              {log.failure_reason}
            </div>
          )}
        </div>
      );
    }
    return (
      <span className="inline-flex rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-xs font-bold text-amber-800 whitespace-nowrap">
        قيد الانتظار
      </span>
    );
  };

  return (
    <section className="rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] overflow-hidden shadow-[0_1px_3px_rgba(76,5,133,0.04)]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EBDDF4] px-5 py-4">
        <div>
          <h2 className="text-base font-bold text-[#4C0585]">سجل الرسائل</h2>
          <p className="mt-0.5 text-xs text-[#6E5A7F]">عرض جميع الرسائل التي تم تجهيزها أو إرسالها محلياً.</p>
        </div>

        <select
          value={statusFilter}
          onChange={(e) => onStatusFilterChange(e.target.value)}
          className="min-w-[160px] rounded-lg border border-[#D5BBE6] bg-[#FFFDFE] px-3 py-2 text-xs font-semibold text-[#422859] focus:border-[#4C0585] focus:outline-none focus:ring-2 focus:ring-[#4C0585]/15"
        >
          <option value="all">الكل</option>
          <option value="أُرسلت">أُرسلت</option>
          <option value="فشلت">فشلت</option>
          <option value="قيد الانتظار">قيد الانتظار</option>
        </select>
      </div>

      {logs.length === 0 ? (
        <div className="p-6">
          <EmptyState
            title="لا توجد رسائل مسجلة بعد"
            description="ستظهر هنا كل رسالة تُرسل أو تُنسخ عبر وحدة واتساب مع حالتها وتوقيتها."
          />
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-right text-sm">
            <thead>
              <tr className="border-b border-[#EBDDF4] bg-[#F3E7FA] text-xs font-bold text-[#4C0585]">
                <th className="px-4 py-3">الوقت</th>
                <th className="px-4 py-3">إلى</th>
                <th className="px-4 py-3">الحالة</th>
                <th className="px-4 py-3">الرسالة</th>
                <th className="px-4 py-3">بواسطة</th>
                <th className="px-4 py-3 text-center">إجراء</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFE4F6]">
              {logs.map((log) => (
                <tr key={log.id} className="align-top transition hover:bg-[#F6EEFB]/60">
                  <td className="px-4 py-3 text-xs tabular-nums text-[#6E5A7F] whitespace-nowrap" dir="ltr">
                    {formatLogTimestamp(log.created_at)}
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-bold text-[#1F0D30] whitespace-nowrap">{log.recipient_label}</div>
                    {log.recipient_phone && (
                      <div className="text-[11px] tabular-nums text-[#6E5A7F]" dir="ltr">
                        {log.recipient_phone}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3">{renderStatus(log)}</td>
                  <td className="px-4 py-3 max-w-xs">
                    <p className="line-clamp-2 whitespace-pre-wrap text-xs text-[#422859] leading-relaxed">
                      {log.message_body}
                    </p>
                  </td>
                  <td className="px-4 py-3 text-xs text-[#6E5A7F] whitespace-nowrap">{log.sent_by}</td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-center gap-1.5">
                      {log.status === 'فشلت' && (
                        <button
                          type="button"
                          onClick={() => void handleRetry(log)}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#4C0585] px-2.5 py-1.5 text-[11px] font-semibold text-[#FFFDFE] hover:bg-[#3B0468] whitespace-nowrap cursor-pointer"
                        >
                          <RotateCcw className="h-3 w-3" />
                          إعادة إرسال
                        </button>
                      )}
                      <button
                        type="button"
                        title="نسخ الرسالة"
                        onClick={async () => {
                          const ok = await copyTextToClipboard(log.message_body);
                          onNotify(ok ? 'success' : 'error', ok ? 'تم نسخ نص الرسالة.' : 'تعذر النسخ.');
                        }}
                        className="rounded-lg border border-[#EBDDF4] bg-[#FFFDFE] p-1.5 text-[#4C0585] hover:bg-[#F3E7FA] cursor-pointer"
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
