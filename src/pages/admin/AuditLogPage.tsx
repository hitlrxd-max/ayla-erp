import {useEffect, useState} from 'react';
import {getAuditLogActors, getDetailedAuditLogs} from '../../db/adminRepository';
import type {AuditLogEntry} from '../../types';
import {formatAuditTime} from '../../utils/admin';

export function AuditLogPage({refreshKey}: {refreshKey: number}) {
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [actors, setActors] = useState<string[]>([]);
  const [selectedActor, setSelectedActor] = useState('all');

  useEffect(() => {
    void getAuditLogActors().then(setActors);
    void getDetailedAuditLogs(selectedActor).then(setLogs);
  }, [refreshKey, selectedActor]);

  return (
    <div className="space-y-4">
      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] px-5 py-3.5 shadow-[0_1px_3px_rgba(76,5,133,0.04)]">
        <select
          value={selectedActor}
          onChange={(e) => setSelectedActor(e.target.value)}
          aria-label="تصفية حسب المستخدم"
          className="min-w-[210px] rounded-xl border border-[#D5BBE6] bg-[#FFFDFE] px-3.5 py-2 text-xs font-semibold text-[#1F0D30] focus:border-[#4C0585] focus:outline-none focus:ring-2 focus:ring-[#4C0585]/15"
        >
          <option value="all">كل المستخدمين</option>
          {actors.map((actor) => (
            <option key={actor} value={actor}>
              {actor}
            </option>
          ))}
        </select>

        <span className="text-xs font-semibold text-[#6E5A7F] tabular-nums">
          {logs.length} عملية مسجلة
        </span>
      </div>

      {/* Audit Log Table */}
      <section className="rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] overflow-hidden shadow-[0_1px_3px_rgba(76,5,133,0.04)]">
        <div className="overflow-x-auto">
          <table className="w-full text-right text-sm">
            <thead>
              <tr className="border-b border-[#EBDDF4] bg-[#F3E7FA] text-xs font-bold text-[#4C0585]">
                <th className="px-5 py-3">الوقت</th>
                <th className="px-5 py-3">المستخدم</th>
                <th className="px-5 py-3">الدور</th>
                <th className="px-5 py-3">العملية</th>
                <th className="px-5 py-3">القسم</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFE4F6]">
              {logs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-5 py-12 text-center text-sm text-[#6E5A7F]">
                    لا توجد عمليات مسجلة
                  </td>
                </tr>
              ) : (
                logs.map((log) => (
                  <tr key={log.id} className="transition hover:bg-[#F6EEFB]/60">
                    <td
                      className="px-5 py-3 text-xs tabular-nums text-[#6E5A7F] whitespace-nowrap"
                      dir="ltr"
                    >
                      {formatAuditTime(log.created_at)}
                    </td>
                    <td className="px-5 py-3 font-bold text-[#1F0D30] whitespace-nowrap">
                      {log.actor_id}
                    </td>
                    <td className="px-5 py-3 text-xs text-[#6E5A7F] whitespace-nowrap">
                      {log.actor_role}
                    </td>
                    <td className="px-5 py-3 text-xs text-[#422859]">
                      <span className="ml-2 inline-flex rounded-md border border-[#DBB5EE] bg-[#F3E7FA] px-1.5 py-0.5 text-[10px] font-bold text-[#4C0585]">
                        {log.action}
                      </span>
                      {log.summary}
                    </td>
                    <td className="px-5 py-3 text-xs font-semibold text-[#4C0585] whitespace-nowrap">
                      {log.section_label}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
