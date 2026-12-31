import {useEffect, useState} from 'react';
import {Clock, Database, MessageCircle, ShieldCheck} from 'lucide-react';
import {getAuditLogs, getWhatsappOutboxCount} from '../db/repository';

export function DeferredModulePage({module}: {module: 'whatsapp' | 'admin'}) {
  const [auditLogs, setAuditLogs] = useState<
    Array<{id: number; entity_type: string; action: string; summary: string; actor_id: string; created_at: string}>
  >([]);
  const [outboxCount, setOutboxCount] = useState(0);

  useEffect(() => {
    if (module === 'admin') {
      void getAuditLogs(15).then(setAuditLogs);
    } else {
      void getWhatsappOutboxCount().then(setOutboxCount);
    }
  }, [module]);

  const isWhatsapp = module === 'whatsapp';

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] p-8 text-center shadow-[0_1px_3px_rgba(76,5,133,0.04)]">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-[#DBB5EE] bg-[#F3E7FA] text-[#4C0585]">
          {isWhatsapp ? <MessageCircle className="h-7 w-7" /> : <ShieldCheck className="h-7 w-7" />}
        </div>
        <h2 className="mt-4 text-xl font-extrabold text-[#4C0585]">
          {isWhatsapp ? 'وحدة واتساب — قيد التجهيز لاحقاً' : 'وحدة الإدارة والصلاحيات — قيد التجهيز لاحقاً'}
        </h2>
        <p className="mx-auto mt-2 max-w-lg text-sm leading-relaxed text-[#6E5A7F]">
          {isWhatsapp
            ? 'تم تأجيل الربط الفعلي مع واتساب في هذه المرحلة. تم حجز جدول whatsapp_outbox في قاعدة البيانات المحلية SQLite لربط الإشعارات وتذكيرات الأقساط لاحقاً.'
            : 'تم تأجيل لوحة الصلاحيات والمستخدمين المتقدمة في هذه المرحلة. جميع الجداول تحتوي فعلياً على حقول التدقيق (created_by, approved_by) وجداول audit_logs وadmin_approvals جاهزة.'}
        </p>

        <div className="mt-5 inline-flex items-center gap-2 rounded-lg border border-[#EBDDF4] bg-[#FBF7FE] px-4 py-2 text-xs font-semibold text-[#422859]">
          <Clock className="h-3.5 w-3.5 text-[#4C0585]" />
          <span>
            {isWhatsapp
              ? `عدد الرسائل المحجوزة في الجدول الاحتياطي: ${outboxCount}`
              : `عدد أحداث التدقيق المسجلة محلياً: ${auditLogs.length}`}
          </span>
        </div>
      </section>

      {!isWhatsapp && auditLogs.length > 0 && (
        <section className="rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] overflow-hidden">
          <div className="flex items-center gap-2 border-b border-[#EBDDF4] px-5 py-3.5 font-bold text-[#1F0D30]">
            <Database className="h-4 w-4 text-[#4C0585]" />
            <span>سجل التدقيق المحجوز (audit_logs)</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead>
                <tr className="border-b border-[#EBDDF4] bg-[#F3E7FA] font-bold text-[#4C0585]">
                  <th className="px-4 py-2.5">الكيان</th>
                  <th className="px-4 py-2.5">الإجراء</th>
                  <th className="px-4 py-2.5">التفاصيل</th>
                  <th className="px-4 py-2.5">المنفذ</th>
                  <th className="px-4 py-2.5">الوقت</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFE4F6]">
                {auditLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="px-4 py-2.5 font-semibold">{log.entity_type}</td>
                    <td className="px-4 py-2.5 font-bold text-[#4C0585]">{log.action}</td>
                    <td className="px-4 py-2.5">{log.summary}</td>
                    <td className="px-4 py-2.5 text-[#6E5A7F]">{log.actor_id}</td>
                    <td className="px-4 py-2.5 tabular-nums text-[#6E5A7F]" dir="ltr">
                      {log.created_at}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
