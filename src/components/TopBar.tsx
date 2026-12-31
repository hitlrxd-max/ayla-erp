import {Database, LogOut, Menu, RefreshCw, Search} from 'lucide-react';
import {PWAInstallButton} from './PWAInstallButton';

export function TopBar({
  title,
  subtitle,
  onOpenSearch,
  onRefresh,
  onOpenBackup,
  onOpenMobileMenu,
  onLogout,
  refreshing,
}: {
  title: string;
  subtitle: string;
  onOpenSearch: () => void;
  onRefresh: () => void;
  onOpenBackup: () => void;
  onOpenMobileMenu: () => void;
  onLogout: () => void;
  refreshing?: boolean;
}) {
  return (
    <header className="no-print sticky top-0 z-30 flex min-h-[72px] flex-wrap items-center justify-between gap-4 border-b border-[#EBDDF4] bg-[#FFFDFE]/95 px-4 py-3 backdrop-blur-sm lg:px-6">
      {/* Right zone: Title & Subtitle */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="فتح القائمة"
          className="rounded-lg border border-[#EBDDF4] bg-[#FFFDFE] p-2 text-[#4C0585] hover:bg-[#F3E7FA] lg:hidden cursor-pointer"
        >
          <Menu className="h-5 w-5" />
        </button>
        <div className="min-w-0">
          <h1 className="truncate text-lg font-extrabold text-[#4C0585] leading-tight">
            {title}
          </h1>
          <p className="truncate text-xs text-[#6E5A7F]">{subtitle}</p>
        </div>
      </div>

      {/* Left zone: Search + Utilities */}
      <div className="flex items-center gap-2.5 flex-wrap">
        <button
          type="button"
          onClick={onOpenSearch}
          className="hidden sm:inline-flex w-[220px] md:w-[250px] items-center justify-between rounded-xl border border-[#EBDDF4] bg-[#FBF7FE] px-3 py-2 text-xs text-[#6E5A7F] transition duration-150 hover:border-[#D5BBE6] hover:bg-[#FFFDFE] cursor-pointer whitespace-nowrap"
        >
          <span className="flex items-center gap-2 truncate">
            <Search className="h-3.5 w-3.5 shrink-0 text-[#4C0585]/70" />
            ابحث عن طالب... (Ctrl+K)
          </span>
        </button>

        <button
          type="button"
          onClick={onRefresh}
          title="تحديث البيانات"
          aria-label="تحديث البيانات"
          className="rounded-lg border border-[#EBDDF4] bg-[#FFFDFE] p-2 text-[#422859] transition duration-150 hover:border-[#D5BBE6] hover:bg-[#F3E7FA] hover:text-[#4C0585] cursor-pointer"
        >
          <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin text-[#4C0585]' : ''}`} />
        </button>

        <button
          type="button"
          onClick={onOpenBackup}
          title="قاعدة البيانات المحلية والنسخ الاحتياطي"
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#EBDDF4] bg-[#FFFDFE] px-3 py-2 text-xs font-semibold text-[#422859] transition duration-150 hover:border-[#D5BBE6] hover:bg-[#F3E7FA] hover:text-[#4C0585] whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Database className="h-3.5 w-3.5 text-[#4C0585]" />
          <span className="hidden md:inline">النسخ الاحتياطي</span>
        </button>

        <PWAInstallButton />

        <div className="hidden md:flex items-center gap-2 rounded-xl border border-[#EBDDF4] bg-[#FBF7FE] py-1 pl-3 pr-1">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#DBB5EE] text-xs font-extrabold text-[#4C0585]">
            م
          </div>
          <span className="text-xs font-semibold text-[#1F0D30] whitespace-nowrap">
            مدير النظام
          </span>
        </div>

        <button
          type="button"
          onClick={onLogout}
          title="خروج / قفل الجلسة"
          aria-label="خروج"
          className="rounded-lg border border-red-200 bg-red-50 p-2 text-red-600 transition duration-150 hover:bg-red-100 cursor-pointer"
        >
          <LogOut className="h-4 w-4" />
        </button>
      </div>
    </header>
  );
}
