import {useEffect, useState} from 'react';
import {Search, User} from 'lucide-react';
import {getStudents} from '../db/repository';
import type {RouteId, Student} from '../types';
import {formatCurrencyFixed} from '../utils/format';
import {Modal} from './ui';

export function QuickSearchModal({
  open,
  onClose,
  onNavigate,
}: {
  open: boolean;
  onClose: () => void;
  onNavigate: (route: RouteId, studentSearch?: string) => void;
}) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Student[]>([]);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    void getStudents().then((all) => setResults(all.slice(0, 8)));
  }, [open]);

  useEffect(() => {
    if (!open) return;
    void getStudents({search: query, includeArchived: true}).then((rows) =>
      setResults(rows.slice(0, 10))
    );
  }, [query, open]);

  return (
    <Modal open={open} title="بحث سريع عن طالب" onClose={onClose} maxWidth="max-w-lg">
      <div className="relative mb-4">
        <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6E5A7F]" />
        <input
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="اكتب اسم الطالب أو الرقم الوطني أو الرمز..."
          className="w-full rounded-xl border border-[#D5BBE6] bg-[#FBF7FE] py-2.5 pl-4 pr-10 text-sm text-[#1F0D30] placeholder:text-[#9380A6] focus:border-[#4C0585] focus:bg-[#FFFDFE] focus:outline-none focus:ring-2 focus:ring-[#4C0585]/15"
        />
      </div>

      <div className="space-y-1.5">
        {results.length === 0 ? (
          <p className="py-8 text-center text-sm text-[#6E5A7F]">لا توجد نتائج مطابقة.</p>
        ) : (
          results.map((st) => (
            <button
              key={st.id}
              type="button"
              onClick={() => {
                onNavigate('students', st.full_name);
                onClose();
              }}
              className="flex w-full items-center justify-between rounded-xl border border-[#EBDDF4] bg-[#FFFDFE] px-3.5 py-2.5 text-right transition duration-150 hover:border-[#D5BBE6] hover:bg-[#F6EEFB] cursor-pointer"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#F3E7FA] text-[#4C0585]">
                  <User className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <div className="truncate text-sm font-bold text-[#1F0D30]">{st.full_name}</div>
                  <div className="text-xs text-[#6E5A7F]">
                    {st.code} · {st.grade_name} / {st.section_name}
                  </div>
                </div>
              </div>
              <div className="text-left shrink-0 mr-3">
                <div className="text-xs font-bold tabular-nums text-red-600">
                  متبقٍ: {formatCurrencyFixed(st.remaining_amount)}
                </div>
                <div className="text-[11px] font-semibold tabular-nums text-emerald-700">
                  مدفوع: {formatCurrencyFixed(st.paid_amount)}
                </div>
              </div>
            </button>
          ))
        )}
      </div>
    </Modal>
  );
}
