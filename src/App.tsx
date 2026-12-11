import React, { Suspense, lazy } from 'react';
import { AlertTriangle, RefreshCw, X } from 'lucide-react';
import { AppProvider, useApp } from './context/AppContext';
import { LandingPage } from './components/LandingPage';
import { AdminLoginModal } from './components/AdminLoginModal';
import { Header } from './components/Header';
import { Sidebar } from './components/Sidebar';
import { ErrorBoundary } from './components/ErrorBoundary';

const KioskScanner = lazy(() =>
  import('./components/KioskScanner').then((m) => ({ default: m.KioskScanner }))
);
const DashboardView = lazy(() =>
  import('./components/DashboardView').then((m) => ({ default: m.DashboardView }))
);
const StudentsClassesView = lazy(() =>
  import('./components/StudentsClassesView').then((m) => ({ default: m.StudentsClassesView }))
);
const TeachersView = lazy(() =>
  import('./components/TeachersView').then((m) => ({ default: m.TeachersView }))
);
const UserManagementView = lazy(() =>
  import('./components/UserManagementView').then((m) => ({ default: m.UserManagementView }))
);
const AttendanceReportsView = lazy(() =>
  import('./components/AttendanceReportsView').then((m) => ({ default: m.AttendanceReportsView }))
);
const StudentCardPrintView = lazy(() =>
  import('./components/StudentCardPrintView').then((m) => ({ default: m.StudentCardPrintView }))
);
const AsasAsatView = lazy(() =>
  import('./components/AsasAsatView').then((m) => ({ default: m.AsasAsatView }))
);
const KatrolNilaiView = lazy(() =>
  import('./components/KatrolNilaiView').then((m) => ({ default: m.KatrolNilaiView }))
);
const SettingsScheduleView = lazy(() =>
  import('./components/SettingsScheduleView').then((m) => ({ default: m.SettingsScheduleView }))
);
const AchievementsView = lazy(() =>
  import('./components/AchievementsView').then((m) => ({ default: m.AchievementsView }))
);
const EdmView = lazy(() =>
  import('./components/EdmView').then((m) => ({ default: m.EdmView }))
);
const PkkmView = lazy(() =>
  import('./components/PkkmView').then((m) => ({ default: m.PkkmView }))
);
const ReceiptsView = lazy(() =>
  import('./components/ReceiptsView').then((m) => ({ default: m.ReceiptsView }))
);
const LettersView = lazy(() =>
  import('./components/LettersView').then((m) => ({ default: m.LettersView }))
);
const SchoolProfileView = lazy(() =>
  import('./components/SchoolProfileView').then((m) => ({ default: m.SchoolProfileView }))
);
const BerkasView = lazy(() =>
  import('./components/BerkasView').then((m) => ({ default: m.BerkasView }))
);
const TahfidzReportView = lazy(() =>
  import('./components/TahfidzReportView').then((m) => ({ default: m.TahfidzReportView }))
);
const LessonSchedulesView = lazy(() =>
  import('./components/LessonSchedulesView').then((m) => ({ default: m.LessonSchedulesView }))
);
const RombelWorkspaceView = lazy(() =>
  import('./components/RombelWorkspaceView').then((m) => ({ default: m.RombelWorkspaceView }))
);
const EkstrakurikulerView = lazy(() =>
  import('./components/EkstrakurikulerView').then((m) => ({ default: m.EkstrakurikulerView }))
);

const ViewLoadingFallback: React.FC = () => (
  <div className="flex items-center justify-center h-64 w-full">
    <div className="flex flex-col items-center space-y-2 text-slate-500">
      <div className="w-8 h-8 border-3 border-emerald-600/25 border-t-emerald-600 rounded-full animate-spin" />
      <span className="text-xs font-bold tracking-wide uppercase">Memuat Halaman...</span>
    </div>
  </div>
);

const MainLayout: React.FC = () => {
  const {
    viewMode,
    isAdminLoggedIn,
    isGuru,
    activeTab,
    firestoreQuotaError,
    dismissFirestoreQuotaError,
    retryFirestoreSync,
    isSyncing,
  } = useApp();

  // If user is in Landing mode OR not authenticated, show Landing Page
  if (viewMode === 'landing' || !isAdminLoggedIn) {
    return (
      <>
        <LandingPage />
        <AdminLoginModal />
      </>
    );
  }

  // Admin / Guru Dashboard Mode (Authenticated Fullscreen)
  return (
    <div className="h-screen h-[100dvh] w-full bg-slate-100 flex flex-col overflow-hidden font-['Plus_Jakarta_Sans',sans-serif]">
      {/* Top Minimalist Header */}
      <Header />

      {firestoreQuotaError && (
        <div
          role="alert"
          className="bg-amber-50 border-b border-amber-200 px-4 sm:px-6 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-amber-950 shrink-0"
        >
          <div className="flex items-start sm:items-center gap-2.5 text-xs font-semibold min-w-0">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5 sm:mt-0" />
            <span>
              <strong>Kuota Firestore Habis:</strong> {firestoreQuotaError}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
            <button
              type="button"
              onClick={() => retryFirestoreSync()}
              disabled={isSyncing}
              className="px-3 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
              <span>Coba Lagi</span>
            </button>
            <button
              type="button"
              onClick={dismissFirestoreQuotaError}
              className="p-1 rounded-lg text-amber-700 hover:bg-amber-200/60 cursor-pointer"
              aria-label="Tutup peringatan"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Main Full-Width Flex Area: Sidebar + Active View */}
      <div className="flex-1 flex w-full overflow-hidden min-h-0">
        {/* Navigation Sidebar */}
        <Sidebar />

        {/* Dynamic Content View with independent internal scroll */}
        <main className="flex-1 p-4 sm:p-6 lg:p-7 min-w-0 min-h-0 overflow-y-auto">
          <ErrorBoundary>
            <Suspense fallback={<ViewLoadingFallback />}>
              {activeTab === 'dashboard' && <DashboardView />}
              {activeTab === 'profile' && <SchoolProfileView />}
              {activeTab === 'students' && <StudentsClassesView />}
              {activeTab === 'rombel' && <RombelWorkspaceView />}
              {activeTab === 'schedules' && <LessonSchedulesView />}
              {activeTab === 'ekstrakurikuler' && <EkstrakurikulerView />}
              {activeTab === 'teachers' && <TeachersView />}
              {activeTab === 'users' && !isGuru && <UserManagementView />}
              {activeTab === 'users' && isGuru && <DashboardView />}
              {activeTab === 'reports' && <AttendanceReportsView />}
              {activeTab === 'cards' && <StudentCardPrintView />}
              {activeTab === 'exam' && <AsasAsatView />}
              {activeTab === 'katrol' && <KatrolNilaiView />}
              {activeTab === 'tahfidz' && <TahfidzReportView />}
              {activeTab === 'achievements' && <AchievementsView />}
              {activeTab === 'edm' && <EdmView />}
              {activeTab === 'pkkm' && <PkkmView />}
              {activeTab === 'receipts' && <ReceiptsView />}
              {activeTab === 'letters' && <LettersView />}
              {activeTab === 'files' && <BerkasView />}
              {activeTab === 'settings' && !isGuru && <SettingsScheduleView />}
              {activeTab === 'settings' && isGuru && <DashboardView />}
              {activeTab === 'kiosk' && <KioskScanner />}
            </Suspense>
          </ErrorBoundary>
        </main>
      </div>

      <AdminLoginModal />
    </div>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <AppProvider>
        <MainLayout />
      </AppProvider>
    </ErrorBoundary>
  );
}
