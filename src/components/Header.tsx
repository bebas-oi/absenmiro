import React, { useEffect, useRef, useState } from 'react';
import {
  Menu,
  School,
  ShieldCheck,
  GraduationCap,
  User,
  Cloud,
  RefreshCw,
  ChevronDown,
  Scan,
  ArrowUpRight,
  LogOut,
  AlertTriangle,
} from 'lucide-react';
import { useApp } from '../context/AppContext';

export const Header: React.FC = () => {
  const {
    currentUser,
    isGuru,
    isMobileNavOpen,
    setIsMobileNavOpen,
    isCloudConnected,
    isSyncing,
    cloudProvider,
    firestoreQuotaError,
    retryFirestoreSync,
    setViewMode,
    logout,
  } = useApp();

  const [isAccountMenuOpen, setIsAccountMenuOpen] = useState(false);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const accountMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isAccountMenuOpen) return;

    const handleClickOutside = (event: MouseEvent) => {
      if (accountMenuRef.current && !accountMenuRef.current.contains(event.target as Node)) {
        setIsAccountMenuOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsAccountMenuOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isAccountMenuOpen]);

  const handleGoToKiosk = () => {
    setIsAccountMenuOpen(false);
    setIsMobileNavOpen(false);
    setViewMode('landing');
  };

  const handleRequestLogout = () => {
    setIsAccountMenuOpen(false);
    setShowLogoutConfirm(true);
  };

  const handleConfirmLogout = () => {
    setShowLogoutConfirm(false);
    setIsMobileNavOpen(false);
    logout();
  };

  const guruSubtitle = currentUser?.assignedSubject
    ? `Guru ${currentUser.assignedSubject}`
    : currentUser?.assignedClass
      ? `Wali ${currentUser.assignedClass}`
      : 'Guru';

  return (
    <>
      <header className="bg-white border-b border-slate-200 shrink-0 z-30 shadow-xs h-15 sm:h-16 w-full flex items-center">
        <div className="w-full px-4 sm:px-6 flex items-center justify-between">
          {/* Sebelah Kiri: Logo + Identitas Madrasah + Role Badge */}
          <div className="flex items-center space-x-3">
            <button
              onClick={() => setIsMobileNavOpen(!isMobileNavOpen)}
              className="lg:hidden p-2 rounded-xl text-slate-700 hover:bg-slate-100 focus:outline-hidden cursor-pointer"
              aria-label="Buka Menu"
            >
              <Menu className="w-5 h-5" />
            </button>

            <div className="flex items-center space-x-3">
              <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-2xl bg-emerald-600 flex items-center justify-center text-white shadow-md shadow-emerald-700/20 shrink-0">
                <School className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center space-x-2">
                  <h1 className="font-black text-sm sm:text-base text-slate-900 tracking-tight leading-none uppercase">
                    MI ISLAMIYAH ROWOSARI
                  </h1>
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider ${
                      isGuru
                        ? 'bg-blue-50 text-blue-800 border border-blue-200'
                        : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                    }`}
                  >
                    {isGuru ? (
                      <>
                        <GraduationCap className="w-3 h-3 mr-1 text-blue-600" />
                        Wali {currentUser?.assignedClass || 'Kelas'}
                      </>
                    ) : (
                      <>
                        <ShieldCheck className="w-3 h-3 mr-1 text-emerald-600" />
                        Admin Panel
                      </>
                    )}
                  </span>
                </div>
                <p className="text-[10px] sm:text-[11px] text-slate-500 font-bold uppercase tracking-wider mt-0.5">
                  Sistem Presensi Siswa RFID
                </p>
              </div>
            </div>
          </div>

          {/* Sebelah Kanan: Status Cloud DB + Dropdown Profil User (Kembali ke Kiosk & Logout) */}
          <div className="flex items-center space-x-2 sm:space-x-3">
            {/* Cloud Status Badge (Read-only refresh) */}
            <button
              type="button"
              onClick={() => retryFirestoreSync()}
              title="Klik untuk memuat ulang data dari cloud tanpa menimpa data lokal"
              className={`hidden sm:inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-xl border text-[11px] font-black transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                firestoreQuotaError || !isCloudConnected
                  ? 'border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-800'
                  : 'border-emerald-200 bg-emerald-50/80 hover:bg-emerald-100 text-emerald-800'
              }`}
            >
              <Cloud
                className={`w-3.5 h-3.5 ${
                  firestoreQuotaError || !isCloudConnected ? 'text-amber-600' : 'text-emerald-600'
                }`}
              />
              <span>
                {firestoreQuotaError
                  ? 'Cache Lokal'
                  : cloudProvider === 'supabase'
                  ? 'Supabase Sync'
                  : 'Cloud Sync'}
              </span>
              <RefreshCw
                className={`w-3 h-3 ${
                  firestoreQuotaError || !isCloudConnected ? 'text-amber-600' : 'text-emerald-600'
                } ${isSyncing ? 'animate-spin' : ''}`}
              />
            </button>

            <div className="relative" ref={accountMenuRef}>
              <button
                type="button"
                onClick={() => setIsAccountMenuOpen((prev) => !prev)}
                aria-expanded={isAccountMenuOpen}
                aria-haspopup="menu"
                title="Menu Akun: Kembali ke Kiosk & Logout"
                className="flex items-center space-x-2 bg-slate-50 hover:bg-slate-100 border border-slate-200 hover:border-slate-300 px-3 py-1.5 rounded-2xl transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <div className="w-7 h-7 rounded-xl bg-emerald-600 text-white flex items-center justify-center text-xs font-black shrink-0">
                  {isGuru ? (
                    <GraduationCap className="w-3.5 h-3.5" />
                  ) : (
                    <User className="w-3.5 h-3.5" />
                  )}
                </div>
                <div className="text-left">
                  <div className="text-xs font-black text-slate-900 leading-tight truncate max-w-[140px] sm:max-w-[200px]">
                    {isGuru ? currentUser?.name || 'Guru' : 'Admin'}
                  </div>
                  {isGuru && (
                    <div className="text-[10px] font-bold text-emerald-700 uppercase tracking-wider">
                      {guruSubtitle}
                    </div>
                  )}
                </div>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-slate-400 transition-transform shrink-0 ${
                    isAccountMenuOpen ? 'rotate-180 text-slate-700' : ''
                  }`}
                />
              </button>

              {isAccountMenuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 mt-2 w-60 bg-white rounded-2xl shadow-xl border border-slate-200 py-1.5 z-50 animate-in fade-in zoom-in-95 duration-150"
                >
                  <div className="px-3.5 py-2 border-b border-slate-100">
                    <div className="text-xs font-black text-slate-900 truncate">
                      {isGuru ? currentUser?.name || 'Guru' : 'Admin'}
                    </div>
                    <div className="text-[10px] font-semibold text-slate-500 truncate">
                      {isGuru ? guruSubtitle : 'MI Islamiyah Rowosari'}
                    </div>
                  </div>

                  <div className="p-1.5 space-y-1">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={handleGoToKiosk}
                      className="w-full flex items-center justify-between px-2.5 py-2 rounded-xl hover:bg-emerald-50 text-slate-700 hover:text-emerald-800 text-left transition-colors cursor-pointer group"
                    >
                      <div className="flex items-center space-x-2.5 min-w-0">
                        <div className="p-1.5 rounded-lg bg-emerald-100 text-emerald-700 shrink-0">
                          <Scan className="w-3.5 h-3.5" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-black uppercase tracking-wide leading-tight">
                            Kembali ke Kiosk
                          </div>
                          <div className="text-[10px] text-slate-500 font-medium leading-tight">
                            Halaman Scan Publik
                          </div>
                        </div>
                      </div>
                      <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-emerald-600 shrink-0" />
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={handleRequestLogout}
                      className="w-full flex items-center justify-between px-2.5 py-2 rounded-xl hover:bg-rose-50 text-slate-700 hover:text-rose-700 text-left transition-colors cursor-pointer group"
                    >
                      <div className="flex items-center space-x-2.5 min-w-0">
                        <div className="p-1.5 rounded-lg bg-rose-100 text-rose-600 shrink-0">
                          <LogOut className="w-3.5 h-3.5" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-black uppercase tracking-wide leading-tight">
                            Logout
                          </div>
                          <div className="text-[10px] text-slate-500 font-medium leading-tight">
                            Keluar dari Akun
                          </div>
                        </div>
                      </div>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Modal Konfirmasi Logout */}
      {showLogoutConfirm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs animate-in fade-in duration-150"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowLogoutConfirm(false);
          }}
        >
          <div className="bg-white rounded-3xl shadow-2xl max-w-sm w-full p-6 text-center space-y-4 border border-slate-200 animate-in zoom-in-95 duration-150">
            <div className="w-14 h-14 rounded-full bg-rose-100 border-2 border-rose-400 flex items-center justify-center text-rose-600 mx-auto">
              <AlertTriangle className="w-7 h-7" />
            </div>

            <div>
              <h4 className="text-base sm:text-lg font-black text-slate-900 uppercase tracking-tight">
                Konfirmasi Logout
              </h4>
              <p className="text-xs sm:text-sm text-slate-600 font-medium mt-1">
                Apakah Anda yakin ingin keluar dari akun {isGuru ? 'Wali Kelas' : 'Admin'}?
              </p>
            </div>

            <div className="flex items-center justify-center space-x-3 pt-2">
              <button
                type="button"
                onClick={() => setShowLogoutConfirm(false)}
                className="flex-1 px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700 font-black uppercase tracking-wider text-xs hover:bg-slate-100 transition-colors cursor-pointer"
              >
                BATAL
              </button>
              <button
                type="button"
                onClick={handleConfirmLogout}
                className="flex-1 px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-black uppercase tracking-wider text-xs shadow-md shadow-rose-700/20 active:scale-98 transition-all cursor-pointer"
              >
                LOGOUT
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
