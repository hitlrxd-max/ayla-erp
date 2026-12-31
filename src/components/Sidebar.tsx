import {useState} from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  GraduationCap,
  LayoutGrid,
  ListChecks,
  MessageCircle,
  Settings,
  Users,
  Wallet,
} from 'lucide-react';
import type {RouteId} from '../types';

interface NavGroup {
  id: string;
  label: string;
  icon: typeof LayoutGrid;
  items?: Array<{id: RouteId; label: string}>;
  route?: RouteId;
  deferred?: boolean;
}

const NAV_GROUPS: NavGroup[] = [
  {id: 'dashboard', label: 'لوحة التحكم', icon: LayoutGrid, route: 'dashboard'},
  {
    id: 'students_group',
    label: 'الطلاب',
    icon: Users,
    items: [
      {id: 'students', label: 'الطلاب'},
      {id: 'attendance', label: 'الحضور'},
      {id: 'grades_exams', label: 'الدرجات'},
      {id: 'promotion', label: 'نقل الطلاب'},
    ],
  },
  {
    id: 'academic_group',
    label: 'الإعداد الدراسي',
    icon: ListChecks,
    items: [
      {id: 'teachers', label: 'المعلمون'},
      {id: 'subjects', label: 'المواد'},
      {id: 'grades_sections', label: 'الصفوف والشعب'},
      {id: 'timetable', label: 'الجدول الدراسي'},
      {id: 'start_of_year', label: 'بداية السنة'},
      {id: 'academic_years', label: 'السنوات'},
    ],
  },
  {
    id: 'finance_group',
    label: 'المالية',
    icon: Wallet,
    items: [
      {id: 'fees', label: 'الرسوم'},
      {id: 'installments', label: 'الأقساط'},
      {id: 'expenses', label: 'المصاريف'},
      {id: 'teacher_sessions', label: 'حصص المعلمين'},
      {id: 'financial_center', label: 'المركز المالي'},
      {id: 'services', label: 'الخدمات والاشتراكات'},
      {id: 'payroll', label: 'الرواتب'},
    ],
  },
  {id: 'whatsapp', label: 'واتساب', icon: MessageCircle, route: 'whatsapp'},
  {
    id: 'admin_group',
    label: 'الإدارة',
    icon: Settings,
    items: [
      {id: 'admin_attendance', label: 'حضور الموظفين'},
      {id: 'admin_employees', label: 'الموظفون'},
      {id: 'admin_reports', label: 'التقارير'},
      {id: 'admin_users', label: 'المستخدمون'},
      {id: 'admin_audit', label: 'سجل العمليات'},
    ],
  },
];

export function Sidebar({
  activeRoute,
  onNavigate,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
}: {
  activeRoute: RouteId;
  onNavigate: (route: RouteId) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({
    students_group: true,
    academic_group: true,
    finance_group: true,
    admin_group: true,
  });

  const toggleGroup = (id: string) => {
    setExpanded((prev) => ({...prev, [id]: !prev[id]}));
  };

  const handleSelect = (route: RouteId) => {
    onNavigate(route);
    onCloseMobile();
  };

  const content = (
    <div className="flex h-full flex-col border-l border-[#EBDDF4] bg-[#FFFDFE] text-[#1F0D30]">
      {/* Brand Lockup */}
      <div className="flex h-[72px] items-center justify-between border-b border-[#EBDDF4] px-4">
        <div className="flex items-center gap-3 overflow-hidden">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#4C0585] text-[#FFFDFE] shadow-sm shadow-[#4C0585]/20">
            <GraduationCap className="h-5 w-5" />
          </div>
          {!collapsed && (
            <div className="min-w-0">
              <div className="text-lg font-extrabold leading-tight tracking-tight text-[#4C0585] whitespace-nowrap">
                آيلا
              </div>
              <div className="text-[11px] font-medium text-[#6E5A7F] whitespace-nowrap">
                Ayla ERP
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4" aria-label="القائمة الرئيسية">
        {NAV_GROUPS.map((group) => {
          const Icon = group.icon;
          if (!group.items) {
            const isActive = activeRoute === group.route;
            return (
              <button
                key={group.id}
                type="button"
                onClick={() => group.route && handleSelect(group.route)}
                title={collapsed ? group.label : undefined}
                className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition duration-150 cursor-pointer ${
                  isActive
                    ? 'bg-[#4C0585] text-[#FFFDFE] shadow-sm shadow-[#4C0585]/20'
                    : 'text-[#422859] hover:bg-[#F3E7FA] hover:text-[#4C0585]'
                } ${collapsed ? 'justify-center px-2' : ''}`}
              >
                <Icon className="h-4.5 w-4.5 shrink-0" />
                {!collapsed && (
                  <>
                    <span className="truncate whitespace-nowrap">{group.label}</span>
                    {group.deferred && (
                      <span
                        className={`mr-auto text-[10px] font-normal whitespace-nowrap ${
                          isActive ? 'text-[#DBB5EE]' : 'text-[#9380A6]'
                        }`}
                      >
                        لاحقاً
                      </span>
                    )}
                  </>
                )}
              </button>
            );
          }

          const hasActiveChild = group.items.some((item) => item.id === activeRoute);
          const isOpen = expanded[group.id] || hasActiveChild;

          return (
            <div key={group.id} className="pt-1">
              <button
                type="button"
                onClick={() => {
                  if (collapsed) {
                    onToggleCollapse();
                    setExpanded((prev) => ({...prev, [group.id]: true}));
                  } else {
                    toggleGroup(group.id);
                  }
                }}
                title={collapsed ? group.label : undefined}
                className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition duration-150 cursor-pointer ${
                  hasActiveChild && collapsed
                    ? 'bg-[#4C0585] text-[#FFFDFE] shadow-sm shadow-[#4C0585]/20'
                    : hasActiveChild
                    ? 'bg-[#F6EEFB] text-[#4C0585] hover:bg-[#EFE0F8]'
                    : 'text-[#422859] hover:bg-[#F3E7FA] hover:text-[#4C0585]'
                } ${collapsed ? 'justify-center px-2' : ''}`}
              >
                <Icon className="h-4.5 w-4.5 shrink-0" />
                {!collapsed && (
                  <>
                    <span className="truncate whitespace-nowrap">{group.label}</span>
                    <span className="mr-auto">
                      {isOpen ? (
                        <ChevronDown className="h-4 w-4 opacity-70" />
                      ) : (
                        <ChevronLeft className="h-4 w-4 opacity-70" />
                      )}
                    </span>
                  </>
                )}
              </button>

              {!collapsed && isOpen && (
                <div className="mt-1 mr-4 space-y-0.5 border-r border-[#EBDDF4] pr-3">
                  {group.items.map((item) => {
                    const isActive = activeRoute === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleSelect(item.id)}
                        className={`flex w-full items-center rounded-lg px-3 py-2 text-[13px] font-medium transition duration-150 cursor-pointer whitespace-nowrap ${
                          isActive
                            ? 'bg-[#4C0585] text-[#FFFDFE] font-semibold shadow-sm shadow-[#4C0585]/15'
                            : 'text-[#5B4470] hover:bg-[#F6EEFB] hover:text-[#4C0585]'
                        }`}
                      >
                        {item.label}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </nav>

      {/* Collapse Toggle */}
      <div className="border-t border-[#EBDDF4] p-3">
        <button
          type="button"
          onClick={onToggleCollapse}
          className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-[#6E5A7F] transition duration-150 hover:bg-[#F3E7FA] hover:text-[#4C0585] cursor-pointer ${
            collapsed ? 'justify-center px-2' : ''
          }`}
        >
          {collapsed ? <ChevronLeft className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
          {!collapsed && <span className="whitespace-nowrap">طي القائمة</span>}
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop right sidebar */}
      <aside
        className={`no-print hidden shrink-0 lg:block sticky top-0 h-screen transition-all duration-200 ${
          collapsed ? 'w-[76px]' : 'w-[258px]'
        }`}
      >
        {content}
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="no-print fixed inset-0 z-50 flex lg:hidden">
          <div className="w-[268px] max-w-[82vw] h-full shadow-2xl shadow-[#4C0585]/20">{content}</div>
          <button
            type="button"
            aria-label="إغلاق القائمة"
            onClick={onCloseMobile}
            className="flex-1 bg-[#1F0D30]/35 backdrop-blur-[1px]"
          />
        </div>
      )}
    </>
  );
}
