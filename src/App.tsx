import {useEffect, useState} from 'react';
import {GraduationCap} from 'lucide-react';
import {BackupSyncModal} from './components/BackupSyncModal';
import {OfflineIndicator} from './components/OfflineIndicator';
import {QuickSearchModal} from './components/QuickSearchModal';
import {Sidebar} from './components/Sidebar';
import {TopBar} from './components/TopBar';
import {ToastBanner} from './components/ui';
import {getDB} from './db/client';
import {AcademicYearsPage} from './pages/AcademicYearsPage';
import {AttendancePage} from './pages/AttendancePage';
import {DashboardPage} from './pages/DashboardPage';
import {AuditLogPage} from './pages/admin/AuditLogPage';
import {EmployeesPage} from './pages/admin/EmployeesPage';
import {ReportsPage} from './pages/admin/ReportsPage';
import {StaffAttendancePage} from './pages/admin/StaffAttendancePage';
import {UsersPage} from './pages/admin/UsersPage';
import {ExpensesPage} from './pages/ExpensesPage';
import {FeesPage} from './pages/FeesPage';
import {FinancialCenterPage} from './pages/FinancialCenterPage';
import {GradesExamsPage} from './pages/GradesExamsPage';
import {GradesSectionsPage} from './pages/GradesSectionsPage';
import {InstallmentsPage} from './pages/InstallmentsPage';
import {PayrollPage} from './pages/PayrollPage';
import {PromotionPage} from './pages/PromotionPage';
import {ServicesPage} from './pages/ServicesPage';
import {StartOfYearPage} from './pages/StartOfYearPage';
import {StudentsPage} from './pages/StudentsPage';
import {StudentProfilePage} from './pages/students/StudentProfilePage';
import {SubjectsPage} from './pages/SubjectsPage';
import {TeachersPage} from './pages/TeachersPage';
import {TeacherSessionsPage} from './pages/TeacherSessionsPage';
import {TimetablePage} from './pages/TimetablePage';
import {WhatsAppPage} from './pages/WhatsAppPage';
import type {RouteId} from './types';

const ROUTE_META: Record<RouteId, {title: string; subtitle: string}> = {
  dashboard: {title: 'لوحة التحكم', subtitle: 'نظرة مالية وإدارية شاملة'},
  students: {title: 'الطلاب', subtitle: 'إضافة ومتابعة وأرشفة الطلاب'},
  attendance: {title: 'الحضور', subtitle: 'تسجيل ومتابعة الحضور والغياب'},
  grades_exams: {title: 'الدرجات', subtitle: 'إدخال ومراجعة النتائج والاختبارات'},
  promotion: {title: 'نقل الطلاب', subtitle: 'ترحيل الناجحين إلى الصف القادم'},
  teachers: {title: 'المعلمون', subtitle: 'بيانات المعلمين والمواد والرواتب'},
  subjects: {title: 'المواد', subtitle: 'إدارة المواد الدراسية'},
  grades_sections: {title: 'الصفوف والشعب', subtitle: 'تنظيم الهيكل الدراسي'},
  timetable: {title: 'الجدول الدراسي', subtitle: 'توليد وتعديل جداول الحصص'},
  start_of_year: {title: 'بداية السنة', subtitle: 'خطوات فتح سنة دراسية جديدة'},
  academic_years: {title: 'السنوات', subtitle: 'إدارة السنوات الدراسية'},
  fees: {title: 'الرسوم', subtitle: 'رسوم الصفوف والسنوات'},
  installments: {title: 'الأقساط', subtitle: 'جدولة الأقساط والتحصيل'},
  expenses: {title: 'المصاريف', subtitle: 'تسجيل ومراجعة مصاريف المدرسة'},
  teacher_sessions: {title: 'حصص المعلمين', subtitle: 'متابعة الحصص اليومية وملخص الشهر'},
  financial_center: {title: 'المركز المالي', subtitle: 'التقارير، دفتر الصندوق، الخصومات، والإقفال'},
  services: {title: 'الخدمات والاشتراكات', subtitle: 'الحافلات والمقصف واشتراكات الطلاب'},
  payroll: {title: 'الرواتب', subtitle: 'صرف ومتابعة رواتب المعلمين والموظفين'},
  whatsapp: {title: 'واتساب', subtitle: 'ربط المجموعات والإعلانات اليومية'},
  admin_attendance: {title: 'حضور الموظفين', subtitle: 'حضور وغياب المعلمين والموظفين'},
  admin_employees: {title: 'الموظفون', subtitle: 'الإداريون والعمال والحراس'},
  admin_reports: {title: 'التقارير', subtitle: 'تصدير وطباعة'},
  admin_users: {title: 'المستخدمون', subtitle: 'إدارة المستخدمين والصلاحيات'},
  admin_audit: {title: 'سجل العمليات', subtitle: 'مراجعة كل ما فعله كل مستخدم'},
};

export default function App() {
  const [dbReady, setDbReady] = useState(false);
  const [dbError, setDbError] = useState<string | null>(null);
  const [route, setRoute] = useState<RouteId>('dashboard');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [backupOpen, setBackupOpen] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [studentSearchSeed, setStudentSearchSeed] = useState('');
  const [selectedStudentId, setSelectedStudentId] = useState<number | null>(null);
  const [lockedScreen, setLockedScreen] = useState(false);
  const [toast, setToast] = useState<{type: 'success' | 'error'; message: string} | null>(null);

  useEffect(() => {
    getDB()
      .then(() => setDbReady(true))
      .catch((err) => {
        console.error(err);
        setDbError(err instanceof Error ? err.message : 'تعذر تشغيل قاعدة البيانات المحلية SQLite.');
      });
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const notify = (type: 'success' | 'error', message: string) => {
    setToast({type, message});
  };

  const triggerRefresh = () => {
    setRefreshing(true);
    setRefreshKey((k) => k + 1);
    setTimeout(() => setRefreshing(false), 450);
  };

  const navigate = (nextRoute: RouteId, studentSearch?: string) => {
    if (studentSearch !== undefined) setStudentSearchSeed(studentSearch);
    else if (nextRoute !== 'students') setStudentSearchSeed('');
    setSelectedStudentId(null);
    setRoute(nextRoute);
  };

  if (dbError) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#FBF7FE] p-6" dir="rtl">
        <div className="max-w-md rounded-2xl border border-red-200 bg-[#FFFDFE] p-6 text-center shadow-sm">
          <h1 className="text-lg font-bold text-red-700">خطأ في تهيئة قاعدة البيانات</h1>
          <p className="mt-2 text-sm text-[#6E5A7F]">{dbError}</p>
        </div>
      </div>
    );
  }

  if (!dbReady) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#FBF7FE] text-[#1F0D30]" dir="rtl">
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#4C0585] text-[#FFFDFE] shadow-md shadow-[#4C0585]/20">
          <GraduationCap className="h-7 w-7" />
        </div>
        <h1 className="mt-4 text-xl font-extrabold tracking-tight text-[#4C0585]">آيلا | Ayla ERP</h1>
        <p className="mt-1.5 text-xs font-medium text-[#6E5A7F]">جاري تهيئة قاعدة البيانات المحلية SQLite...</p>
      </div>
    );
  }

  if (lockedScreen) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#FBF7FE] p-6 text-[#1F0D30]" dir="rtl">
        <div className="w-full max-w-sm rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] p-8 text-center shadow-[0_20px_50px_-20px_rgba(76,5,133,0.16)]">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[#4C0585] shadow-sm shadow-[#4C0585]/20">
            <GraduationCap className="h-6 w-6 text-[#FFFDFE]" />
          </div>
          <h1 className="mt-4 text-xl font-extrabold text-[#4C0585]">آيلا | Ayla ERP</h1>
          <p className="mt-1.5 text-xs text-[#6E5A7F]">تم قفل الجلسة المحلية بأمان</p>
          <button
            type="button"
            onClick={() => setLockedScreen(false)}
            className="mt-6 w-full rounded-xl bg-[#4C0585] py-2.5 text-sm font-bold text-[#FFFDFE] transition duration-150 hover:bg-[#3B0468] cursor-pointer"
          >
            الدخول مجدداً
          </button>
        </div>
      </div>
    );
  }

  const meta =
    route === 'students' && selectedStudentId !== null
      ? {title: 'ملف الطالب', subtitle: 'البيانات الشخصية والأقساط والدفعات والدرجات والحضور'}
      : ROUTE_META[route];

  return (
    <div className="flex min-h-screen bg-[#FBF7FE] text-[#1F0D30]" dir="rtl">
      <Sidebar
        activeRoute={route}
        onNavigate={(r) => navigate(r)}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar
          title={meta.title}
          subtitle={meta.subtitle}
          onOpenSearch={() => setSearchOpen(true)}
          onRefresh={triggerRefresh}
          onOpenBackup={() => setBackupOpen(true)}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onLogout={() => setLockedScreen(true)}
          refreshing={refreshing}
        />

        <main className="print-expand flex-1 p-4 lg:p-6">
          {route === 'dashboard' && <DashboardPage refreshKey={refreshKey} onNavigate={navigate} />}
          {route === 'students' && selectedStudentId === null && (
            <StudentsPage
              refreshKey={refreshKey}
              initialSearch={studentSearchSeed}
              onOpenProfile={(id) => setSelectedStudentId(id)}
              onNotify={notify}
              onDataChanged={() => setRefreshKey((k) => k + 1)}
            />
          )}
          {route === 'students' && selectedStudentId !== null && (
            <StudentProfilePage
              studentId={selectedStudentId}
              refreshKey={refreshKey}
              onBack={() => setSelectedStudentId(null)}
              onNotify={notify}
              onDataChanged={() => setRefreshKey((k) => k + 1)}
            />
          )}
          {route === 'attendance' && (
            <AttendancePage
              refreshKey={refreshKey}
              onNotify={notify}
              onDataChanged={() => setRefreshKey((k) => k + 1)}
            />
          )}
          {route === 'grades_exams' && (
            <GradesExamsPage
              refreshKey={refreshKey}
              onNotify={notify}
              onDataChanged={() => setRefreshKey((k) => k + 1)}
            />
          )}
          {route === 'promotion' && (
            <PromotionPage
              refreshKey={refreshKey}
              onNotify={notify}
              onDataChanged={() => setRefreshKey((k) => k + 1)}
            />
          )}
          {route === 'teachers' && (
            <TeachersPage
              refreshKey={refreshKey}
              onNotify={notify}
              onDataChanged={() => setRefreshKey((k) => k + 1)}
            />
          )}
          {route === 'subjects' && (
            <SubjectsPage
              refreshKey={refreshKey}
              onNotify={notify}
              onDataChanged={() => setRefreshKey((k) => k + 1)}
            />
          )}
          {route === 'grades_sections' && (
            <GradesSectionsPage
              refreshKey={refreshKey}
              onNotify={notify}
              onDataChanged={() => setRefreshKey((k) => k + 1)}
            />
          )}
          {route === 'timetable' && <TimetablePage refreshKey={refreshKey} onNotify={notify} />}
          {route === 'start_of_year' && (
            <StartOfYearPage
              refreshKey={refreshKey}
              onNavigate={navigate}
              onNotify={notify}
              onDataChanged={() => setRefreshKey((k) => k + 1)}
            />
          )}
          {route === 'academic_years' && (
            <AcademicYearsPage
              refreshKey={refreshKey}
              onNotify={notify}
              onDataChanged={() => setRefreshKey((k) => k + 1)}
            />
          )}
          {route === 'fees' && (
            <FeesPage
              refreshKey={refreshKey}
              onNotify={notify}
              onDataChanged={() => setRefreshKey((k) => k + 1)}
            />
          )}
          {route === 'installments' && (
            <InstallmentsPage
              refreshKey={refreshKey}
              onNotify={notify}
              onDataChanged={() => setRefreshKey((k) => k + 1)}
            />
          )}
          {route === 'expenses' && (
            <ExpensesPage
              refreshKey={refreshKey}
              onNotify={notify}
              onDataChanged={() => setRefreshKey((k) => k + 1)}
            />
          )}
          {route === 'teacher_sessions' && (
            <TeacherSessionsPage
              refreshKey={refreshKey}
              onNotify={notify}
              onDataChanged={() => setRefreshKey((k) => k + 1)}
            />
          )}
          {route === 'financial_center' && (
            <FinancialCenterPage
              refreshKey={refreshKey}
              onNotify={notify}
              onDataChanged={() => setRefreshKey((k) => k + 1)}
            />
          )}
          {route === 'services' && (
            <ServicesPage
              refreshKey={refreshKey}
              onNotify={notify}
              onDataChanged={() => setRefreshKey((k) => k + 1)}
            />
          )}
          {route === 'payroll' && (
            <PayrollPage
              refreshKey={refreshKey}
              onNotify={notify}
              onDataChanged={() => setRefreshKey((k) => k + 1)}
            />
          )}
          {route === 'whatsapp' && (
            <WhatsAppPage
              refreshKey={refreshKey}
              onNotify={notify}
              onDataChanged={() => setRefreshKey((k) => k + 1)}
            />
          )}
          {route === 'admin_attendance' && (
            <StaffAttendancePage
              refreshKey={refreshKey}
              onNotify={notify}
              onDataChanged={() => setRefreshKey((k) => k + 1)}
            />
          )}
          {route === 'admin_employees' && (
            <EmployeesPage
              refreshKey={refreshKey}
              onNotify={notify}
              onDataChanged={() => setRefreshKey((k) => k + 1)}
            />
          )}
          {route === 'admin_reports' && (
            <ReportsPage
              onNotify={notify}
              onDataChanged={() => setRefreshKey((k) => k + 1)}
            />
          )}
          {route === 'admin_users' && (
            <UsersPage
              refreshKey={refreshKey}
              onNotify={notify}
              onDataChanged={() => setRefreshKey((k) => k + 1)}
            />
          )}
          {route === 'admin_audit' && <AuditLogPage refreshKey={refreshKey} />}
        </main>
      </div>

      <QuickSearchModal open={searchOpen} onClose={() => setSearchOpen(false)} onNavigate={navigate} />
      <BackupSyncModal
        open={backupOpen}
        onClose={() => setBackupOpen(false)}
        onDataChanged={() => setRefreshKey((k) => k + 1)}
        onNotify={notify}
      />
      <ToastBanner toast={toast} onDismiss={() => setToast(null)} />
      <OfflineIndicator />
    </div>
  );
}
