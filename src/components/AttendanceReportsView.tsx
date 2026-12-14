import React, { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import {
  FileSpreadsheet,
  Printer,
  Calendar,
  Download,
  Search,
  Trash2,
  CheckSquare,
  Square,
  Pencil,
  Plus,
  X,
  Save,
  Grid3X3,
  List,
  Loader2,
  Users,
  ChevronDown,
  Check,
  RotateCcw,
  Shuffle,
  GraduationCap,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { AttendanceRecord, AttendanceStatus } from '../types';
import { fetchCloudAttendanceByRange, isFirestoreQuotaError } from '../services/firestoreService';
import { fetchSupabaseAttendanceByRange } from '../services/supabaseService';
import {
  generateDistinctRandomAttendanceTimes,
  getScheduledTimeOutBase,
} from '../utils/attendanceTimeUtils';
import { exportAttendanceToExcel, printFormalReport, formatDateDMY } from '../utils/exportUtils';
import { showConfirmDialog, showSuccessToast, showWarningToast } from '../utils/alerts';
import { TeacherAttendanceTab } from './TeacherAttendanceTab';

type PeriodType = 'harian' | 'mingguan' | 'bulanan' | 'tahunan' | 'periodik';
type ReportViewMode = 'list' | 'matrix';

interface EditModalState {
  mode: 'edit_record' | 'add_manual' | 'edit_cell';
  recordId?: string;
  studentId: string;
  date: string;
  status: AttendanceStatus;
  timeIn: string;
  timeOut: string;
  notes: string;
}

interface BatchDraftItem {
  status: AttendanceStatus | '';
  timeIn: string;
  timeOut: string;
  notes: string;
  dirty: boolean;
  markedForDelete?: boolean;
}

interface BulkEditModalState {
  status: AttendanceStatus;
  randomizeTimes: boolean;
  updateTimeIn: boolean;
  timeIn: string;
  updateTimeOut: boolean;
  timeOut: string;
  updateNotes: boolean;
  notes: string;
}

const STATUS_OPTIONS: {
  value: AttendanceStatus;
  label: string;
  short: string;
  badgeClass: string;
  cellClass: string;
  cardActiveClass: string;
}[] = [
  {
    value: 'HADIR',
    label: 'Hadir',
    short: 'H',
    badgeClass: 'bg-emerald-100 text-emerald-900 border-emerald-300',
    cellClass: 'bg-emerald-100 text-emerald-900 border-emerald-300 hover:bg-emerald-200',
    cardActiveClass: 'border-emerald-600 bg-emerald-50 text-emerald-900',
  },
  {
    value: 'TERLAMBAT',
    label: 'Terlambat',
    short: 'T',
    badgeClass: 'bg-amber-100 text-amber-900 border-amber-300',
    cellClass: 'bg-amber-100 text-amber-900 border-amber-300 hover:bg-amber-200',
    cardActiveClass: 'border-amber-600 bg-amber-50 text-amber-900',
  },
  {
    value: 'IZIN',
    label: 'Izin',
    short: 'I',
    badgeClass: 'bg-blue-100 text-blue-900 border-blue-300',
    cellClass: 'bg-blue-100 text-blue-900 border-blue-300 hover:bg-blue-200',
    cardActiveClass: 'border-blue-600 bg-blue-50 text-blue-900',
  },
  {
    value: 'SAKIT',
    label: 'Sakit',
    short: 'S',
    badgeClass: 'bg-purple-100 text-purple-900 border-purple-300',
    cellClass: 'bg-purple-100 text-purple-900 border-purple-300 hover:bg-purple-200',
    cardActiveClass: 'border-purple-600 bg-purple-50 text-purple-900',
  },
  {
    value: 'ALPA',
    label: 'Alpa',
    short: 'A',
    badgeClass: 'bg-rose-100 text-rose-900 border-rose-300',
    cellClass: 'bg-rose-100 text-rose-900 border-rose-300 hover:bg-rose-200',
    cardActiveClass: 'border-rose-600 bg-rose-50 text-rose-900',
  },
];

const getStatusMeta = (status: AttendanceStatus) =>
  STATUS_OPTIONS.find((o) => o.value === status) || STATUS_OPTIONS[0];

const MONTH_NAMES_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

const isLegacyMockStudentAttendance = (rec: AttendanceRecord): boolean =>
  /^att-(?:[1-9]|1[01])$/.test(rec?.id || '') && /^s-1(?:0[1-9]|1[0-5])$/.test(rec?.studentId || '');

function getMonthDateBounds(ym: string): { startDate: string; endDate: string } | null {
  if (!/^\d{4}-\d{2}$/.test(ym)) return null;
  const [yearNum, monthNum] = ym.split('-').map(Number);
  if (!yearNum || monthNum < 1 || monthNum > 12) return null;
  const lastDay = new Date(yearNum, monthNum, 0).getDate();
  const mm = String(monthNum).padStart(2, '0');
  const dd = String(lastDay).padStart(2, '0');
  return {
    startDate: `${yearNum}-${mm}-01`,
    endDate: `${yearNum}-${mm}-${dd}`,
  };
}

function formatMonthIndonesian(ym: string): string {
  if (!/^\d{4}-\d{2}$/.test(ym)) return ym;
  const [y, m] = ym.split('-').map(Number);
  return `${MONTH_NAMES_ID[(m - 1) % 12] || m} ${y}`;
}

function mergeStudentAttendanceRecords(
  prev: AttendanceRecord[],
  incoming: AttendanceRecord[]
): AttendanceRecord[] {
  const map = new Map<string, AttendanceRecord>();
  prev.forEach((r) => {
    if (r?.id && !isLegacyMockStudentAttendance(r)) map.set(r.id, r);
  });
  incoming.forEach((r) => {
    if (!r?.id || isLegacyMockStudentAttendance(r)) return;
    const existing = map.get(r.id);
    if (!existing || (r.timestamp || 0) >= (existing.timestamp || 0)) {
      map.set(r.id, r);
    }
  });
  return Array.from(map.values()).sort((a, b) => {
    if (a.date !== b.date) return b.date.localeCompare(a.date);
    return (a.studentName || '').localeCompare(b.studentName || '', 'id', {
      sensitivity: 'base',
    });
  });
}

const MatrixTtdPanel: React.FC = () => {
  const [open, setOpen] = React.useState(false);
  const [cfg, setCfg] = React.useState<any>(() => { try { return JSON.parse(localStorage.getItem('mi_matrix_ttd_v1') || '{}'); } catch { return {}; } });
  const save = (next: any) => { setCfg(next); try { localStorage.setItem('mi_matrix_ttd_v1', JSON.stringify(next)); } catch {} };
  const upd = (k: string, v: any) => save({ ...cfg, [k]: v });
  const onFile = (k: string, f: File | null) => { if (!f) return; const r = new FileReader(); r.onload = () => upd(k + 'Img', String(r.result || '')); r.readAsDataURL(f); };
  const section = (k: string, label: string) => (<div key={k} className="border rounded-2xl p-3 space-y-2"><div className="flex items-center justify-between"><b className="text-sm">{label}</b><label className="text-xs font-bold"><input type="checkbox" checked={cfg[k + 'On'] !== false} onChange={e => upd(k + 'On', e.target.checked)} /> Tampil</label></div>{cfg[k + 'Img'] ? <img src={cfg[k + 'Img']} alt={label} className="h-16 object-contain mx-auto" /> : <p className="text-xs text-slate-500">Belum ada gambar. Unggah PNG transparan.</p>}<input type="file" accept="image/png,image/*" className="text-xs w-full" onChange={e => onFile(k, e.target.files?.[0] || null)} /><label className="block text-xs font-bold">Ukuran {cfg[k + 'Size'] || 64}px<input type="range" min={24} max={140} value={cfg[k + 'Size'] || 64} onChange={e => upd(k + 'Size', Number(e.target.value))} className="w-full" /></label><label className="block text-xs font-bold">Geser kiri-kanan {cfg[k + 'X'] || 0}px<input type="range" min={-120} max={120} value={cfg[k + 'X'] || 0} onChange={e => upd(k + 'X', Number(e.target.value))} className="w-full" /></label><label className="block text-xs font-bold">Geser atas-bawah {cfg[k + 'Y'] || 0}px<input type="range" min={-60} max={60} value={cfg[k + 'Y'] || 0} onChange={e => upd(k + 'Y', Number(e.target.value))} className="w-full" /></label></div>);
  return (<><button type="button" onClick={() => setOpen(true)} className="px-4 py-2.5 rounded-2xl bg-white border border-slate-300 font-black uppercase text-xs">ATUR TTD &amp; STEMPEL</button>{open && (<div className="fixed inset-0 z-50 bg-black/50 flex items-start justify-center overflow-auto p-4"><div className="bg-white rounded-3xl max-w-3xl w-full p-5 space-y-4"><div className="flex items-center justify-between"><h3 className="font-black text-lg">Atur TTD &amp; Stempel</h3><button type="button" onClick={() => setOpen(false)} className="font-black px-3 py-1 rounded-xl bg-slate-100">Tutup</button></div><p className="text-xs text-slate-600">Pengaturan tersimpan di browser ini dan dipakai pada blok tanda tangan cetak matriks per bulan. Kepala Madrasah: Muhamad Mansyur, S.Pd.</p><label className="flex gap-2 text-sm font-bold"><input type="checkbox" checked={!!cfg.blanko} onChange={e => upd('blanko', e.target.checked)} /> Mode Blanko (sembunyikan semua gambar TTD/stempel)</label><div className="grid md:grid-cols-3 gap-3">{section('head', 'TTD Kepala Madrasah')}{section('stamp', 'Stempel Madrasah')}{section('wali', 'TTD Wali Kelas / Guru')}</div><button type="button" onClick={() => save({})} className="px-4 py-2 rounded-2xl bg-red-50 text-red-700 font-black text-xs uppercase">Reset Default</button></div></div>)}</>);
};
export const AttendanceReportsView: React.FC = () => {
  const {
    settings,
    currentDateString,
    currentUser,
    isGuru,
    accessibleAttendance,
    accessibleStudents,
    accessibleClasses,
    updateAttendanceRecord,
    upsertAttendanceForDate,
    batchUpsertAttendanceForDate,
    batchUpdateAttendanceStatus,
    batchUpdateAttendanceRecords,
    deleteAttendanceRecord,
    batchDeleteAttendanceRecords,
  } = useApp();

  const [reportAudience, setReportAudience] = useState<'siswa' | 'guru'>('siswa');
  const [periodType, setPeriodType] = useState<PeriodType>('harian');
  const [reportViewMode, setReportViewMode] = useState<ReportViewMode>('list');
  const [selectedDate, setSelectedDate] = useState<string>(currentDateString);
  const [selectedMonth, setSelectedMonth] = useState<string>(
    `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`
  );
  const [selectedYear, setSelectedYear] = useState<string>(String(new Date().getFullYear()));
  const [startDate, setStartDate] = useState<string>(currentDateString);
  const [endDate, setEndDate] = useState<string>(currentDateString);

  // Multi-class filter ([] = Semua Kelas)
  const [selectedClasses, setSelectedClasses] = useState<string[]>(() =>
    isGuru && accessibleClasses.length === 1 ? [accessibleClasses[0].name] : []
  );
  const [isClassDropdownOpen, setIsClassDropdownOpen] = useState(false);
  const classDropdownRef = useRef<HTMLDivElement | null>(null);

  const [selectedStudentFilter, setSelectedStudentFilter] = useState<string>('all');
  const [selectedStatus, setSelectedStatus] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Multi-selection checkboxes
  const [selectedRecordIds, setSelectedRecordIds] = useState<string[]>([]);

  // Edit / Manual Input modal
  const [editModal, setEditModal] = useState<EditModalState | null>(null);

  // Bulk Edit Detail modal (for checked report rows)
  const [bulkEditModal, setBulkEditModal] = useState<BulkEditModalState | null>(null);
  const [isSavingBulkEdit, setIsSavingBulkEdit] = useState(false);

  // Batch 1-Class / Multi-Class Attendance Modal for any chosen date
  const [isBatchModalOpen, setIsBatchModalOpen] = useState(false);
  const [batchDate, setBatchDate] = useState<string>(currentDateString);
  const [batchClasses, setBatchClasses] = useState<string[]>([]);
  const [batchSearch, setBatchSearch] = useState<string>('');
  const [batchFilterMode, setBatchFilterMode] = useState<'all' | 'unmarked' | 'recorded' | 'dirty'>('all');
  const [batchSelectedStudentIds, setBatchSelectedStudentIds] = useState<string[]>([]);
  const [batchQuickTimeIn, setBatchQuickTimeIn] = useState<string>(
    `${settings.timeInStandard || '07:00'}:00`
  );
  const [batchQuickTimeOut, setBatchQuickTimeOut] = useState<string>(
    `${getScheduledTimeOutBase(currentDateString, settings)}:00`
  );
  const [batchQuickNotes, setBatchQuickNotes] = useState<string>('');
  const [batchDrafts, setBatchDrafts] = useState<Record<string, BatchDraftItem>>({});
  const [isSavingBatch, setIsSavingBatch] = useState(false);

  // On-demand range-fetched cloud attendance records & deduplicated cache
  const [rangeRecords, setRangeRecords] = useState<AttendanceRecord[]>([]);
  const [deletedRecordIds, setDeletedRecordIds] = useState<Set<string>>(() => new Set());
  const [loadingPeriodRange, setLoadingPeriodRange] = useState<string | null>(null);
  const [quotaNotice, setQuotaNotice] = useState<string | null>(null);

  const isMountedRef = useRef(true);
  const fetchedYearsRef = useRef<Set<string>>(new Set());
  const fetchedMonthsRef = useRef<Set<string>>(new Set());
  const fetchedCustomRangesRef = useRef<Set<string>>(new Set());
  const inFlightRangeRequestsRef = useRef<Map<string, Promise<void>>>(new Map());

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  // Keep restricted guru locked to single assigned class
  useEffect(() => {
    if (isGuru && accessibleClasses.length === 1) {
      setSelectedClasses([accessibleClasses[0].name]);
    }
  }, [isGuru, accessibleClasses]);

  // Close multi-class dropdown on outside click or Escape
  useEffect(() => {
    if (!isClassDropdownOpen) return;
    const handleOutsideClick = (event: MouseEvent) => {
      if (
        classDropdownRef.current &&
        !classDropdownRef.current.contains(event.target as Node)
      ) {
        setIsClassDropdownOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsClassDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isClassDropdownOpen]);

  const loadCloudRange = useCallback(
    async (opts: {
      kind: 'month' | 'year' | 'custom';
      key: string;
      startDate: string;
      endDate: string;
      label: string;
    }) => {
      const { kind, key, startDate: rangeStart, endDate: rangeEnd, label } = opts;

      if (kind === 'year' && fetchedYearsRef.current.has(key)) return;
      if (
        kind === 'month' &&
        (fetchedMonthsRef.current.has(key) || fetchedYearsRef.current.has(key.slice(0, 4)))
      ) {
        return;
      }
      if (
        kind === 'custom' &&
        (fetchedCustomRangesRef.current.has(key) ||
          (rangeStart.slice(0, 4) === rangeEnd.slice(0, 4) &&
            fetchedYearsRef.current.has(rangeStart.slice(0, 4))) ||
          (rangeStart.slice(0, 7) === rangeEnd.slice(0, 7) &&
            fetchedMonthsRef.current.has(rangeStart.slice(0, 7))))
      ) {
        return;
      }

      const requestId = `${kind}:${key}`;
      const existingInFlight = inFlightRangeRequestsRef.current.get(requestId);
      if (existingInFlight) {
        await existingInFlight;
        return;
      }

      const task = (async () => {
        if (isMountedRef.current) {
          setLoadingPeriodRange(label);
        }
        try {
          const supabaseItems = await fetchSupabaseAttendanceByRange(rangeStart, rangeEnd).catch(() => null);
const fetchedItems = supabaseItems && supabaseItems.length > 0 ? supabaseItems : await fetchCloudAttendanceByRange(rangeStart, rangeEnd);
          if (kind === 'year') {
            fetchedYearsRef.current.add(key);
          } else if (kind === 'month') {
            fetchedMonthsRef.current.add(key);
          } else {
            fetchedCustomRangesRef.current.add(key);
          }

          if (!isMountedRef.current) return;
          setQuotaNotice(null);
          if (fetchedItems.length > 0) {
            setRangeRecords((prev) => mergeStudentAttendanceRecords(prev, fetchedItems));
          }
        } catch (err) {
          if (!isMountedRef.current) return;
          if (isFirestoreQuotaError(err)) {
            setQuotaNotice(
              `Kuota baca Firestore harian tercapai saat memuat ${label}. Data kehadiran siswa yang sudah tersimpan tetap ditampilkan dan tidak terhapus. (${err instanceof Error ? err.message.slice(0, 220) : String(err).slice(0, 220)})`
            );
          } else {
            setQuotaNotice(
              `Gagal memuat data kehadiran cloud untuk ${label}. Data kehadiran yang sudah tersimpan tetap ditampilkan dan tidak terhapus. (${err instanceof Error ? err.message.slice(0, 220) : String(err).slice(0, 220)})`
            );
          }
        } finally {
          inFlightRangeRequestsRef.current.delete(requestId);
          if (isMountedRef.current) {
            setLoadingPeriodRange((curr) => (curr === label ? null : curr));
          }
        }
      })();

      inFlightRangeRequestsRef.current.set(requestId, task);
      await task;
    },
    []
  );

  // Fetch student attendance on demand for Bulanan, Tahunan, and Rentang Tanggal
  // (Harian & Mingguan remain lightweight using subscribeCloudAttendance limit 500)
  useEffect(() => {
    if (periodType === 'bulanan') {
      const bounds = getMonthDateBounds(selectedMonth);
      if (bounds) {
        void loadCloudRange({
          kind: 'month',
          key: selectedMonth,
          startDate: bounds.startDate,
          endDate: bounds.endDate,
          label: `Bulan ${formatMonthIndonesian(selectedMonth)}`,
        });
      }
    } else if (periodType === 'tahunan') {
      if (/^\d{4}$/.test(selectedYear)) {
        void loadCloudRange({
          kind: 'year',
          key: selectedYear,
          startDate: `${selectedYear}-01-01`,
          endDate: `${selectedYear}-12-31`,
          label: `Tahun ${selectedYear}`,
        });
      }
    } else if (periodType === 'periodik') {
      if (
        /^\d{4}-\d{2}-\d{2}$/.test(startDate) &&
        /^\d{4}-\d{2}-\d{2}$/.test(endDate) &&
        startDate <= endDate
      ) {
        void loadCloudRange({
          kind: 'custom',
          key: `${startDate}_${endDate}`,
          startDate,
          endDate,
          label: `Periode ${formatDateDMY(startDate)} s.d. ${formatDateDMY(endDate)}`,
        });
      }
    }
  }, [periodType, selectedMonth, selectedYear, startDate, endDate, loadCloudRange]);

  // Load cloud records when batch class modal opens or batchDate changes
  useEffect(() => {
    if (!isBatchModalOpen || !/^\d{4}-\d{2}-\d{2}$/.test(batchDate)) return;
    void loadCloudRange({
      kind: 'custom',
      key: `${batchDate}_${batchDate}`,
      startDate: batchDate,
      endDate: batchDate,
      label: `Tanggal ${formatDateDMY(batchDate)}`,
    });
  }, [isBatchModalOpen, batchDate, loadCloudRange]);

  const allowedClassNameSet = useMemo(
    () => new Set(accessibleClasses.map((c) => (c.name || '').toLowerCase())),
    [accessibleClasses]
  );

  const matchesSelectedClasses = useCallback(
    (className?: string) =>
      selectedClasses.length === 0 || selectedClasses.includes(className || ''),
    [selectedClasses]
  );

  const activeCountByClass = useMemo(() => {
    const map = new Map<string, number>();
    accessibleStudents.forEach((s) => {
      if (s.status === 'aktif') {
        map.set(s.className, (map.get(s.className) || 0) + 1);
      }
    });
    return map;
  }, [accessibleStudents]);

  const classFilterLabel = useMemo(() => {
    if (selectedClasses.length === 0) return 'Semua Kelas';
    if (selectedClasses.length === 1) return selectedClasses[0];
    if (selectedClasses.length === accessibleClasses.length && accessibleClasses.length > 1) {
      return `Semua Kelas (${selectedClasses.length})`;
    }
    if (selectedClasses.length <= 2) return selectedClasses.join(', ');
    return `${selectedClasses.length} Kelas Dipilih`;
  }, [selectedClasses, accessibleClasses.length]);

  const toggleSelectedClass = (clsName: string) => {
    if (isGuru && accessibleClasses.length <= 1) return;
    setSelectedClasses((prev) => {
      const next = prev.includes(clsName)
        ? prev.filter((c) => c !== clsName)
        : [...prev, clsName];
      if (selectedStudentFilter !== 'all') {
        const currentStudent = accessibleStudents.find((s) => s.id === selectedStudentFilter);
        if (currentStudent && next.length > 0 && !next.includes(currentStudent.className)) {
          setSelectedStudentFilter('all');
        }
      }
      return next;
    });
  };

  const mergedAttendance = useMemo(() => {
    const scopedRangeRecords = rangeRecords.filter((r) => {
      if (!r?.id || deletedRecordIds.has(r.id) || isLegacyMockStudentAttendance(r)) return false;
      if (isGuru && allowedClassNameSet.size > 0) {
        return allowedClassNameSet.has((r.className || '').toLowerCase());
      }
      return true;
    });
    return mergeStudentAttendanceRecords(scopedRangeRecords, accessibleAttendance);
  }, [rangeRecords, deletedRecordIds, isGuru, allowedClassNameSet, accessibleAttendance]);

  // Filter logic based on Period, Class (1/Many/All), Student By Name, Status, and Search Query
  const filteredRecords = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return mergedAttendance
      .filter((rec) => {
        // 1. Period filter
        let matchPeriod = true;

        if (periodType === 'harian') {
          matchPeriod = rec.date === selectedDate;
        } else if (periodType === 'mingguan') {
          const target = new Date(selectedDate);
          const recDate = new Date(rec.date);
          const diffDays = (target.getTime() - recDate.getTime()) / (1000 * 3600 * 24);
          matchPeriod = diffDays >= 0 && diffDays < 7;
        } else if (periodType === 'bulanan') {
          matchPeriod = rec.date.startsWith(selectedMonth);
        } else if (periodType === 'tahunan') {
          matchPeriod = rec.date.startsWith(selectedYear);
        } else if (periodType === 'periodik') {
          matchPeriod = rec.date >= startDate && rec.date <= endDate;
        }

        // 2. Class filter (multi-class support)
        const matchClass = matchesSelectedClasses(rec.className);

        // 3. Student By Name filter
        const matchStudent =
          selectedStudentFilter === 'all' || rec.studentId === selectedStudentFilter;

        // 4. Status filter
        const matchStatus = selectedStatus === 'all' || rec.status === selectedStatus;

        // 5. Text search
        const matchQuery =
          !q ||
          rec.studentName.toLowerCase().includes(q) ||
          rec.nis.toLowerCase().includes(q) ||
          rec.className.toLowerCase().includes(q) ||
          (rec.notes && rec.notes.toLowerCase().includes(q));

        return matchPeriod && matchClass && matchStudent && matchStatus && matchQuery;
      })
      .sort((a, b) => {
        if (a.date !== b.date) return b.date.localeCompare(a.date);
        return a.studentName.localeCompare(b.studentName, 'id', { sensitivity: 'base' });
      });
  }, [
    mergedAttendance,
    periodType,
    selectedDate,
    selectedMonth,
    selectedYear,
    startDate,
    endDate,
    matchesSelectedClasses,
    selectedStudentFilter,
    selectedStatus,
    searchQuery,
  ]);

  // Monthly Matrix Data (active students x days in selectedMonth)
  const monthlyMatrixInfo = useMemo(() => {
    const [yrStr, moStr] = selectedMonth.split('-');
    const yearNum = Number(yrStr) || new Date().getFullYear();
    const monthNum = Number(moStr) || new Date().getMonth() + 1;
    const daysInMonth = new Date(yearNum, monthNum, 0).getDate();
    const days = Array.from({ length: daysInMonth }, (_, i) => {
      const dayNum = i + 1;
      const dateStr = `${yearNum}-${String(monthNum).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
      const dObj = new Date(yearNum, monthNum - 1, dayNum);
      const isSunday = dObj.getDay() === 0;
      return { dayNum, dateStr, isSunday };
    });

    const q = searchQuery.toLowerCase().trim();
    const studentsList = [...accessibleStudents]
      .filter((s) => s.status === 'aktif')
      .filter((s) => matchesSelectedClasses(s.className))
      .filter((s) => selectedStudentFilter === 'all' || s.id === selectedStudentFilter)
      .filter(
        (s) =>
          !q ||
          s.name.toLowerCase().includes(q) ||
          s.nis.toLowerCase().includes(q) ||
          s.className.toLowerCase().includes(q)
      )
      .sort((a, b) => a.name.localeCompare(b.name, 'id', { sensitivity: 'base' }));

    const recordMap = new Map<string, AttendanceRecord>();
    mergedAttendance
      .filter((r) => r.date.startsWith(selectedMonth))
      .forEach((r) => {
        const key = `${r.studentId}__${r.date}`;
        if (!recordMap.has(key)) {
          recordMap.set(key, r);
        }
      });

    return { days, studentsList, recordMap, yearNum, monthNum };
  }, [
    selectedMonth,
    accessibleStudents,
    mergedAttendance,
    matchesSelectedClasses,
    selectedStudentFilter,
    searchQuery,
  ]);

  // Active students list for dropdown in Add Manual Modal
  const selectableStudentsForModal = useMemo(() => {
    return [...accessibleStudents]
      .filter((s) => s.status === 'aktif')
      .filter((s) => matchesSelectedClasses(s.className))
      .sort((a, b) => a.name.localeCompare(b.name, 'id', { sensitivity: 'base' }));
  }, [accessibleStudents, matchesSelectedClasses]);

  // Batch Modal derived data
  const batchExistingByStudentId = useMemo(() => {
    const map = new Map<string, AttendanceRecord>();
    if (!batchDate) return map;
    mergedAttendance.forEach((rec) => {
      if (rec.date === batchDate && !map.has(rec.studentId)) {
        map.set(rec.studentId, rec);
      }
    });
    return map;
  }, [mergedAttendance, batchDate]);

  const batchClassStudents = useMemo(() => {
    const selectedSet = new Set(batchClasses);
    return [...accessibleStudents]
      .filter((s) => s.status === 'aktif' && selectedSet.has(s.className))
      .sort((a, b) => {
        const clsCmp = a.className.localeCompare(b.className, 'id', { numeric: true });
        if (clsCmp !== 0) return clsCmp;
        return a.name.localeCompare(b.name, 'id', { sensitivity: 'base' });
      });
  }, [accessibleStudents, batchClasses]);

  const batchFilteredStudents = useMemo(() => {
    const q = batchSearch.toLowerCase().trim();
    return batchClassStudents.filter((s) => {
      const existing = batchExistingByStudentId.get(s.id);
      const draft = batchDrafts[s.id];
      const effectiveStatus = draft?.markedForDelete
        ? ''
        : draft
        ? draft.status
        : existing?.status || '';

      if (batchFilterMode === 'unmarked' && effectiveStatus !== '') return false;
      if (batchFilterMode === 'recorded' && effectiveStatus === '') return false;
      if (batchFilterMode === 'dirty' && !draft?.dirty) return false;

      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.nis.toLowerCase().includes(q) ||
        s.className.toLowerCase().includes(q)
      );
    });
  }, [batchClassStudents, batchExistingByStudentId, batchDrafts, batchFilterMode, batchSearch]);

  const batchStats = useMemo(() => {
    let dirtyCount = 0;
    let recordedCount = 0;
    let unmarkedCount = 0;
    let deleteCount = 0;

    batchClassStudents.forEach((s) => {
      const existing = batchExistingByStudentId.get(s.id);
      const draft = batchDrafts[s.id];
      if (draft?.dirty) {
        dirtyCount++;
        if (draft.markedForDelete && existing) deleteCount++;
      }
      const effectiveStatus = draft?.markedForDelete
        ? ''
        : draft
        ? draft.status
        : existing?.status || '';
      if (effectiveStatus) recordedCount++;
      else unmarkedCount++;
    });

    return {
      total: batchClassStudents.length,
      dirtyCount,
      recordedCount,
      unmarkedCount,
      deleteCount,
    };
  }, [batchClassStudents, batchExistingByStudentId, batchDrafts]);

  const batchStatsByClass = useMemo(() => {
    const map = new Map<string, { total: number; filled: number }>();
    accessibleClasses.forEach((c) => map.set(c.name, { total: 0, filled: 0 }));
    accessibleStudents.forEach((s) => {
      if (s.status !== 'aktif') return;
      const entry = map.get(s.className) || { total: 0, filled: 0 };
      entry.total += 1;
      const existing = batchExistingByStudentId.get(s.id);
      const draft = batchDrafts[s.id];
      const effectiveStatus = draft?.markedForDelete
        ? ''
        : draft
        ? draft.status
        : existing?.status || '';
      if (effectiveStatus) {
        entry.filled += 1;
      }
      map.set(s.className, entry);
    });
    return map;
  }, [accessibleClasses, accessibleStudents, batchExistingByStudentId, batchDrafts]);

  // Handle Multi-select
  const handleSelectAll = () => {
    setSelectedRecordIds(filteredRecords.map((r) => r.id));
  };

  const handleDeselectAll = () => {
    setSelectedRecordIds([]);
  };

  const handleToggleRecord = (id: string) => {
    setSelectedRecordIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  // Selected records vs all filtered records
  const targetRecordsToExport =
    selectedRecordIds.length > 0
      ? filteredRecords.filter((r) => selectedRecordIds.includes(r.id))
      : filteredRecords;

  // Statistics
  const totalRecords = filteredRecords.length;
  const totalHadir = filteredRecords.filter((r) => r.status === 'HADIR').length;
  const totalTerlambat = filteredRecords.filter((r) => r.status === 'TERLAMBAT').length;
  const totalIzin = filteredRecords.filter((r) => r.status === 'IZIN').length;
  const totalSakit = filteredRecords.filter((r) => r.status === 'SAKIT').length;
  const totalAlpa = filteredRecords.filter((r) => r.status === 'ALPA').length;

  // Export handlers
  const getPeriodRange = () => {
    const fmt = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    if (periodType === 'harian') return { startDate: selectedDate, endDate: selectedDate };
    if (periodType === 'mingguan') {
      const end = new Date(selectedDate + 'T00:00:00');
      const start = new Date(end);
      start.setDate(end.getDate() - 6);
      return { startDate: fmt(start), endDate: selectedDate };
    }
    if (periodType === 'bulanan') {
      const [y, m] = selectedMonth.split('-').map(Number);
      const lastDay = new Date(y, m, 0).getDate();
      return { startDate: `${selectedMonth}-01`, endDate: `${selectedMonth}-${String(lastDay).padStart(2, '0')}` };
    }
    if (periodType === 'tahunan') return { startDate: `${selectedYear}-01-01`, endDate: `${selectedYear}-12-31` };
    return { startDate, endDate };
  };

  const getHomeroomTeacherName = (): string | undefined => {
    if (selectedClasses.length !== 1) return undefined;
    const className = selectedClasses[0];
    try {
      const room = Array.isArray(accessibleClasses) ? accessibleClasses.find((c: any) => c?.name === className) : undefined;
      const byId = room?.homeroomTeacherId && Array.isArray(teachers) ? teachers.find((t: any) => t?.id === room.homeroomTeacherId)?.name : undefined;
      if (byId) return byId;
      const byAssigned = Array.isArray(teachers) ? teachers.find((t: any) => t?.assignedClass === className)?.name : undefined;
      if (byAssigned) return byAssigned;
    } catch {
      // Abaikan; gunakan nama wali kelas bawaan di bawah.
    }
    const fallback: Record<string, string> = {
      'Kelas 1': 'Tri Susi Aririmba, S.Pd',
      'Kelas 2': 'Eva Ayu Lestari, S.Pd',
      'Kelas 3': 'Arifatul Maulidiyah, S.Ag',
      'Kelas 4A': 'Lutfiyah, S.Pd.I',
      'Kelas 4B': 'Risqi Kamaliyah, S.Pd',
      'Kelas 5A': 'Khabibah, S.Pd.I',
      'Kelas 5B': 'Muhamad Khumaidi, M.Pd',
      'Kelas 6': "Ali Mas'ud, S.Pd",
    };
    return fallback[className];
  };

  const handleExportExcel = () => {
    if (targetRecordsToExport.length === 0) {
      showWarningToast('Tidak ada data presensi yang sesuai untuk diekspor.');
      return;
    }

    const filterInfo = {
      period: periodType,
      classFilter: selectedClasses.length === 0 ? 'Semua Kelas' : selectedClasses.join(', '),
      homeroomTeacherName: getHomeroomTeacherName(),
      studentName:
        selectedStudentFilter !== 'all'
          ? accessibleStudents.find((s) => s.id === selectedStudentFilter)?.name
          : undefined,
      startDate: getPeriodRange().startDate,
      endDate: getPeriodRange().endDate,
    };

    exportAttendanceToExcel(
      targetRecordsToExport,
      periodType,
      settings,
      accessibleStudents,
      filterInfo
    );
    showSuccessToast(
      `File Excel berhasil diunduh (${targetRecordsToExport.length} data presensi)!`
    );
  };

  const handlePrintPdf = () => {
    if (targetRecordsToExport.length === 0) {
      showWarningToast('Tidak ada data presensi yang sesuai untuk dicetak.');
      return;
    }

    const filterInfo = {
      period: periodType,
      classFilter: selectedClasses.length === 0 ? 'Semua Kelas' : selectedClasses.join(', '),
      homeroomTeacherName: getHomeroomTeacherName(),
      studentName:
        selectedStudentFilter !== 'all'
          ? accessibleStudents.find((s) => s.id === selectedStudentFilter)?.name
          : undefined,
      startDate: getPeriodRange().startDate,
      endDate: getPeriodRange().endDate,
    };

    printFormalReport(targetRecordsToExport, periodType, settings, filterInfo);
  };

  const handleDelete = async (record: AttendanceRecord) => {
    const confirmed = await showConfirmDialog(
      'Hapus Log Presensi?',
      `Hapus catatan presensi untuk ${record.studentName} pada tanggal ${formatDateDMY(record.date)}?`
    );
    if (confirmed) {
      deleteAttendanceRecord(record.id);
      setDeletedRecordIds((prev) => {
        const next = new Set(prev);
        next.add(record.id);
        return next;
      });
      setRangeRecords((prev) => prev.filter((r) => r.id !== record.id));
      setSelectedRecordIds((prev) => prev.filter((id) => id !== record.id));
    }
  };

  // Inline quick status change from table row
  const handleInlineStatusChange = (rec: AttendanceRecord, newStatus: AttendanceStatus) => {
    if (rec.status === newStatus) return;
    const isPresent = newStatus === 'HADIR' || newStatus === 'TERLAMBAT';
    const defaultTimeIn =
      newStatus === 'TERLAMBAT'
        ? `${settings.timeInLate || '07:15'}:00`
        : `${settings.timeInStandard || '07:00'}:00`;

    const updatedRec: AttendanceRecord = {
      ...rec,
      status: newStatus,
      method: 'MANUAL',
      timeIn: isPresent ? rec.timeIn || defaultTimeIn : undefined,
      timeOut: isPresent ? rec.timeOut : undefined,
      notes:
        rec.notes && !rec.notes.startsWith('Diperbarui manual')
          ? `${rec.notes} • Diubah ke ${newStatus}`
          : `Diperbarui manual (${newStatus})`,
    };

    const ok = updateAttendanceRecord(updatedRec);
    if (ok) {
      setRangeRecords((prev) => prev.map((r) => (r.id === updatedRec.id ? updatedRec : r)));
    }
  };

  // Bulk status update for checked rows
  const handleBulkStatusUpdate = async (newStatus: AttendanceStatus) => {
    if (selectedRecordIds.length === 0) return;
    const confirmed = await showConfirmDialog(
      `Ubah ${selectedRecordIds.length} Data ke ${newStatus}?`,
      newStatus === 'HADIR' || newStatus === 'TERLAMBAT'
        ? `Semua baris presensi yang dipilih akan diperbarui menjadi ${newStatus} dengan jam masuk dan jam pulang acak berbeda tiap siswa.`
        : `Semua baris presensi yang dipilih akan diperbarui menjadi status ${newStatus}.`
    );
    if (!confirmed) return;

    const idSet = new Set(selectedRecordIds);
    const targetRecords = mergedAttendance.filter((r) => idSet.has(r.id));
    if (targetRecords.length === 0) return;

    const isPresentStatus = newStatus === 'HADIR' || newStatus === 'TERLAMBAT';
    let updatedList: AttendanceRecord[];

    if (isPresentStatus) {
      // Group by date so Friday vs weekday pulang schedules match each record's date
      const indicesByDate = new Map<string, number[]>();
      targetRecords.forEach((rec, idx) => {
        const list = indicesByDate.get(rec.date) || [];
        list.push(idx);
        indicesByDate.set(rec.date, list);
      });

      const generatedTimes = new Array<{ timeIn: string; timeOut: string }>(targetRecords.length);
      indicesByDate.forEach((indices, dateStr) => {
        const timesForDate = generateDistinctRandomAttendanceTimes(indices.length, {
          date: dateStr,
          status: newStatus,
          settings,
        });
        indices.forEach((targetIdx, pos) => {
          generatedTimes[targetIdx] = timesForDate[pos];
        });
      });

      updatedList = targetRecords.map((rec, idx) => ({
        ...rec,
        status: newStatus,
        method: 'MANUAL',
        timeIn: generatedTimes[idx].timeIn,
        timeOut: generatedTimes[idx].timeOut,
        notes: `Diperbarui massal (${newStatus})`,
      }));
    } else {
      updatedList = targetRecords.map((rec) => ({
        ...rec,
        status: newStatus,
        method: 'MANUAL',
        timeIn: undefined,
        timeOut: undefined,
        notes: `Diperbarui massal (${newStatus})`,
      }));
    }

    const saved = await batchUpdateAttendanceRecords(updatedList);
    if (saved.length > 0) {
      const savedMap = new Map(saved.map((r) => [r.id, r]));
      setRangeRecords((prev) => prev.map((r) => savedMap.get(r.id) ?? r));
    }
    setSelectedRecordIds([]);
  };

  // Bulk Edit Detail Modal & Bulk Delete for checked rows
  const openBulkEditModal = () => {
    if (selectedRecordIds.length === 0) return;
    setBulkEditModal({
      status: 'HADIR',
      randomizeTimes: true,
      updateTimeIn: false,
      timeIn: `${settings.timeInStandard || '07:00'}:00`,
      updateTimeOut: false,
      timeOut: `${getScheduledTimeOutBase(selectedDate, settings)}:00`,
      updateNotes: false,
      notes: '',
    });
  };

  const handleSaveBulkEditModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bulkEditModal || selectedRecordIds.length === 0) return;

    const idSet = new Set(selectedRecordIds);
    const targetRecords = mergedAttendance.filter((r) => idSet.has(r.id));
    if (targetRecords.length === 0) {
      setBulkEditModal(null);
      return;
    }

    const isPresent = bulkEditModal.status === 'HADIR' || bulkEditModal.status === 'TERLAMBAT';
    const defaultTimeIn =
      bulkEditModal.status === 'TERLAMBAT'
        ? `${settings.timeInLate || '07:15'}:00`
        : `${settings.timeInStandard || '07:00'}:00`;

    let generatedTimes: Array<{ timeIn: string; timeOut: string }> = [];
    if (isPresent && bulkEditModal.randomizeTimes) {
      const indicesByDate = new Map<string, number[]>();
      targetRecords.forEach((rec, idx) => {
        const list = indicesByDate.get(rec.date) || [];
        list.push(idx);
        indicesByDate.set(rec.date, list);
      });
      generatedTimes = new Array(targetRecords.length);
      indicesByDate.forEach((indices, dateStr) => {
        const timesForDate = generateDistinctRandomAttendanceTimes(indices.length, {
          date: dateStr,
          status: bulkEditModal.status as 'HADIR' | 'TERLAMBAT',
          settings,
        });
        indices.forEach((targetIdx, pos) => {
          generatedTimes[targetIdx] = timesForDate[pos];
        });
      });
    }

    const updatedList: AttendanceRecord[] = targetRecords.map((rec, idx) => ({
      ...rec,
      status: bulkEditModal.status,
      method: 'MANUAL',
      timeIn: isPresent
        ? bulkEditModal.randomizeTimes
          ? generatedTimes[idx].timeIn
          : bulkEditModal.updateTimeIn
          ? bulkEditModal.timeIn.trim() || defaultTimeIn
          : rec.timeIn || defaultTimeIn
        : undefined,
      timeOut: isPresent
        ? bulkEditModal.randomizeTimes
          ? generatedTimes[idx].timeOut
          : bulkEditModal.updateTimeOut
          ? bulkEditModal.timeOut.trim() || undefined
          : rec.timeOut
        : undefined,
      notes: bulkEditModal.updateNotes
        ? bulkEditModal.notes.trim() || `Diedit massal (${bulkEditModal.status})`
        : rec.notes || `Diedit massal (${bulkEditModal.status})`,
    }));

    setIsSavingBulkEdit(true);
    try {
      const saved = await batchUpdateAttendanceRecords(updatedList);
      if (saved.length > 0) {
        const savedMap = new Map(saved.map((r) => [r.id, r]));
        setRangeRecords((prev) => prev.map((r) => savedMap.get(r.id) ?? r));
      }
      setBulkEditModal(null);
      setSelectedRecordIds([]);
    } finally {
      setIsSavingBulkEdit(false);
    }
  };

  const handleBulkDeleteSelected = async () => {
    if (selectedRecordIds.length === 0) return;
    const confirmed = await showConfirmDialog(
      `Hapus ${selectedRecordIds.length} Log Presensi Terpilih?`,
      `Sebanyak ${selectedRecordIds.length} catatan presensi yang dicentang akan dihapus permanen.`
    );
    if (!confirmed) return;

    const idsToDelete = [...selectedRecordIds];
    await batchDeleteAttendanceRecords(idsToDelete);
    const deletedSet = new Set(idsToDelete);
    setDeletedRecordIds((prev) => {
      const next = new Set(prev);
      idsToDelete.forEach((id) => next.add(id));
      return next;
    });
    setRangeRecords((prev) => prev.filter((r) => !deletedSet.has(r.id)));
    setSelectedRecordIds([]);
  };

  // Batch 1-Class / Multi-Class Attendance Modal Handlers
  const openBatchClassModal = () => {
    const defaultDate =
      periodType === 'bulanan'
        ? currentDateString.startsWith(selectedMonth)
          ? currentDateString
          : `${selectedMonth}-01`
        : periodType === 'periodik'
        ? currentDateString >= startDate && currentDateString <= endDate
          ? currentDateString
          : startDate
        : selectedDate;

    const initialBatchClasses =
      selectedClasses.length > 0
        ? [...selectedClasses]
        : accessibleClasses[0]
        ? [accessibleClasses[0].name]
        : [];

    setBatchDate(defaultDate);
    setBatchClasses(initialBatchClasses);
    setBatchSearch('');
    setBatchFilterMode('all');
    setBatchSelectedStudentIds([]);
    setBatchQuickTimeIn(`${settings.timeInStandard || '07:00'}:00`);
    setBatchQuickTimeOut(`${getScheduledTimeOutBase(defaultDate, settings)}:00`);
    setBatchQuickNotes('');
    setBatchDrafts({});
    setIsBatchModalOpen(true);
  };

  const toggleBatchClass = (clsName: string) => {
    if (isGuru && accessibleClasses.length <= 1) return;
    setBatchClasses((prev) =>
      prev.includes(clsName) ? prev.filter((c) => c !== clsName) : [...prev, clsName]
    );
  };

  const updateBatchStudentDraft = (
    studentId: string,
    updater: (current: BatchDraftItem) => BatchDraftItem
  ) => {
    setBatchDrafts((prev) => {
      const existing = batchExistingByStudentId.get(studentId);
      const base: BatchDraftItem = prev[studentId] || {
        status: existing?.status || '',
        timeIn: existing?.timeIn || '',
        timeOut: existing?.timeOut || '',
        notes: existing?.notes || '',
        dirty: false,
        markedForDelete: false,
      };
      return {
        ...prev,
        [studentId]: updater(base),
      };
    });
  };

  const handleBatchRowStatusClick = (studentId: string, newStatus: AttendanceStatus) => {
    const isPresent = newStatus === 'HADIR' || newStatus === 'TERLAMBAT';
    const defaultTimeIn =
      newStatus === 'TERLAMBAT'
        ? `${settings.timeInLate || '07:15'}:00`
        : batchQuickTimeIn.trim() || `${settings.timeInStandard || '07:00'}:00`;

    updateBatchStudentDraft(studentId, (curr) => ({
      ...curr,
      status: newStatus,
      timeIn: isPresent ? curr.timeIn || defaultTimeIn : '',
      timeOut: isPresent ? curr.timeOut : '',
      markedForDelete: false,
      dirty: true,
    }));
  };

  const applyBatchQuickStatus = (newStatus: AttendanceStatus, onlyUnmarked = false) => {
    const selectedSet = new Set(batchSelectedStudentIds);
    const targets =
      selectedSet.size > 0
        ? batchFilteredStudents.filter((s) => selectedSet.has(s.id))
        : batchFilteredStudents;

    if (targets.length === 0) {
      showWarningToast('Tidak ada siswa yang sesuai pada daftar kelas ini.');
      return;
    }

    const isPresent = newStatus === 'HADIR' || newStatus === 'TERLAMBAT';
    const quickNote = batchQuickNotes.trim();

    const affectedStudents = targets.filter((st) => {
      if (!onlyUnmarked) return true;
      const existing = batchExistingByStudentId.get(st.id);
      const draft = batchDrafts[st.id];
      const currentEffectiveStatus = draft?.markedForDelete
        ? ''
        : draft
        ? draft.status
        : existing?.status || '';
      return currentEffectiveStatus === '';
    });

    if (affectedStudents.length === 0) {
      showWarningToast('Semua siswa pada daftar ini sudah memiliki status kehadiran.');
      return;
    }

    const randomTimes = isPresent
      ? generateDistinctRandomAttendanceTimes(affectedStudents.length, {
          date: batchDate,
          status: newStatus as 'HADIR' | 'TERLAMBAT',
          settings,
          customTimeInAnchor: batchQuickTimeIn,
          customTimeOutAnchor: batchQuickTimeOut,
        })
      : [];

    setBatchDrafts((prev) => {
      const next = { ...prev };
      affectedStudents.forEach((st, idx) => {
        const existing = batchExistingByStudentId.get(st.id);
        const curr: BatchDraftItem = next[st.id] || {
          status: existing?.status || '',
          timeIn: existing?.timeIn || '',
          timeOut: existing?.timeOut || '',
          notes: existing?.notes || '',
          dirty: false,
          markedForDelete: false,
        };

        next[st.id] = {
          status: newStatus,
          timeIn: isPresent ? randomTimes[idx].timeIn : '',
          timeOut: isPresent ? randomTimes[idx].timeOut : '',
          notes: quickNote || curr.notes,
          markedForDelete: false,
          dirty: true,
        };
      });
      return next;
    });
  };

  const handleRerandomizeBatchPresentTimes = () => {
    const presentStudents = batchFilteredStudents.filter((st) => {
      const existing = batchExistingByStudentId.get(st.id);
      const draft = batchDrafts[st.id];
      const effectiveStatus = draft?.markedForDelete
        ? ''
        : draft
        ? draft.status
        : existing?.status || '';
      return effectiveStatus === 'HADIR' || effectiveStatus === 'TERLAMBAT';
    });

    if (presentStudents.length === 0) {
      showWarningToast('Belum ada siswa berstatus Hadir / Terlambat pada daftar ini.');
      return;
    }

    const hadirStudents: typeof presentStudents = [];
    const terlambatStudents: typeof presentStudents = [];
    presentStudents.forEach((st) => {
      const existing = batchExistingByStudentId.get(st.id);
      const draft = batchDrafts[st.id];
      const stStatus = draft ? draft.status : existing?.status;
      if (stStatus === 'TERLAMBAT') terlambatStudents.push(st);
      else hadirStudents.push(st);
    });

    const hadirTimes = generateDistinctRandomAttendanceTimes(hadirStudents.length, {
      date: batchDate,
      status: 'HADIR',
      settings,
      customTimeInAnchor: batchQuickTimeIn,
      customTimeOutAnchor: batchQuickTimeOut,
    });
    const terlambatTimes = generateDistinctRandomAttendanceTimes(terlambatStudents.length, {
      date: batchDate,
      status: 'TERLAMBAT',
      settings,
      customTimeInAnchor: batchQuickTimeIn,
      customTimeOutAnchor: batchQuickTimeOut,
    });

    setBatchDrafts((prev) => {
      const next = { ...prev };
      hadirStudents.forEach((st, idx) => {
        const existing = batchExistingByStudentId.get(st.id);
        const curr = next[st.id] || {
          status: existing?.status || 'HADIR',
          timeIn: existing?.timeIn || '',
          timeOut: existing?.timeOut || '',
          notes: existing?.notes || '',
          dirty: false,
          markedForDelete: false,
        };
        next[st.id] = {
          ...curr,
          status: 'HADIR',
          timeIn: hadirTimes[idx].timeIn,
          timeOut: hadirTimes[idx].timeOut,
          markedForDelete: false,
          dirty: true,
        };
      });
      terlambatStudents.forEach((st, idx) => {
        const existing = batchExistingByStudentId.get(st.id);
        const curr = next[st.id] || {
          status: existing?.status || 'TERLAMBAT',
          timeIn: existing?.timeIn || '',
          timeOut: existing?.timeOut || '',
          notes: existing?.notes || '',
          dirty: false,
          markedForDelete: false,
        };
        next[st.id] = {
          ...curr,
          status: 'TERLAMBAT',
          timeIn: terlambatTimes[idx].timeIn,
          timeOut: terlambatTimes[idx].timeOut,
          markedForDelete: false,
          dirty: true,
        };
      });
      return next;
    });
  };

  const handleSaveBatchClass = async () => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(batchDate)) {
      showWarningToast('Pilih tanggal absensi yang valid.');
      return;
    }
    if (batchClasses.length === 0) {
      showWarningToast('Pilih minimal 1 kelas terlebih dahulu.');
      return;
    }

    const entriesToSave: Array<{
      studentId: string;
      date: string;
      status: AttendanceStatus;
      timeIn?: string;
      timeOut?: string;
      notes?: string;
      existingRecord?: AttendanceRecord;
    }> = [];
    const deleteIds: string[] = [];
    let missingStatusCount = 0;

    batchClassStudents.forEach((student) => {
      const draft = batchDrafts[student.id];
      if (!draft || !draft.dirty) return;
      const existing = batchExistingByStudentId.get(student.id);

      if (draft.markedForDelete) {
        if (existing?.id) deleteIds.push(existing.id);
        return;
      }

      if (!draft.status) {
        missingStatusCount++;
        return;
      }

      const isPresent = draft.status === 'HADIR' || draft.status === 'TERLAMBAT';
      entriesToSave.push({
        studentId: student.id,
        date: batchDate,
        status: draft.status,
        timeIn: isPresent ? draft.timeIn.trim() : undefined,
        timeOut: isPresent ? draft.timeOut.trim() : undefined,
        notes: draft.notes.trim(),
        existingRecord: existing,
      });
    });

    if (missingStatusCount > 0) {
      showWarningToast(
        `Ada ${missingStatusCount} baris siswa yang diubah tetapi belum dipilih status kehadirannya (H/T/I/S/A).`
      );
      return;
    }

    if (entriesToSave.length === 0 && deleteIds.length === 0) {
      showWarningToast('Belum ada perubahan presensi yang siap disimpan.');
      return;
    }

    setIsSavingBatch(true);
    try {
      let savedCount = 0;
      let deletedCount = 0;

      if (entriesToSave.length > 0) {
        const savedRecords = await batchUpsertAttendanceForDate(entriesToSave, true);
        savedCount = savedRecords.length;
        if (savedRecords.length > 0) {
          const savedIds = new Set(savedRecords.map((r) => r.id));
          setDeletedRecordIds((prev) => {
            const next = new Set(prev);
            savedIds.forEach((id) => next.delete(id));
            return next;
          });
          setRangeRecords((prev) => mergeStudentAttendanceRecords(prev, savedRecords));
        }
      }

      if (deleteIds.length > 0) {
        deletedCount = await batchDeleteAttendanceRecords(deleteIds, true);
        const delSet = new Set(deleteIds);
        setDeletedRecordIds((prev) => {
          const next = new Set(prev);
          deleteIds.forEach((id) => next.add(id));
          return next;
        });
        setRangeRecords((prev) => prev.filter((r) => !delSet.has(r.id)));
        setSelectedRecordIds((prev) => prev.filter((id) => !delSet.has(id)));
      }

      if (periodType === 'harian' && selectedDate !== batchDate) {
        setSelectedDate(batchDate);
      } else if (periodType === 'bulanan' && !batchDate.startsWith(selectedMonth)) {
        setSelectedMonth(batchDate.slice(0, 7));
      }

      const parts: string[] = [];
      if (savedCount > 0) parts.push(`${savedCount} presensi disimpan`);
      if (deletedCount > 0) parts.push(`${deletedCount} log dihapus`);
      showSuccessToast(`Absen kelas tanggal ${batchDate}: ${parts.join(', ')}.`);
      setIsBatchModalOpen(false);
    } finally {
      setIsSavingBatch(false);
    }
  };

  // Open Edit Modal from existing record row
  const openEditRecordModal = (rec: AttendanceRecord) => {
    setEditModal({
      mode: 'edit_record',
      recordId: rec.id,
      studentId: rec.studentId,
      date: rec.date,
      status: rec.status,
      timeIn: rec.timeIn || '',
      timeOut: rec.timeOut || '',
      notes: rec.notes || '',
    });
  };

  // Open Add / Upsert Manual Modal
  const openAddManualModal = () => {
    const defaultDate =
      periodType === 'bulanan'
        ? currentDateString.startsWith(selectedMonth)
          ? currentDateString
          : `${selectedMonth}-01`
        : periodType === 'periodik'
        ? startDate
        : selectedDate;
    const defaultStudentId =
      selectedStudentFilter !== 'all'
        ? selectedStudentFilter
        : selectableStudentsForModal[0]?.id || '';

    setEditModal({
      mode: 'add_manual',
      studentId: defaultStudentId,
      date: defaultDate,
      status: 'HADIR',
      timeIn: `${settings.timeInStandard || '07:00'}:00`,
      timeOut: '',
      notes: '',
    });
  };

  // Open Cell Edit Modal from 1-Month Matrix
  const openMatrixCellModal = (studentId: string, dateStr: string, existing?: AttendanceRecord) => {
    if (existing) {
      setEditModal({
        mode: 'edit_cell',
        recordId: existing.id,
        studentId,
        date: dateStr,
        status: existing.status,
        timeIn: existing.timeIn || '',
        timeOut: existing.timeOut || '',
        notes: existing.notes || '',
      });
    } else {
      setEditModal({
        mode: 'edit_cell',
        studentId,
        date: dateStr,
        status: 'HADIR',
        timeIn: `${settings.timeInStandard || '07:00'}:00`,
        timeOut: '',
        notes: '',
      });
    }
  };

  const handleSaveEditModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editModal) return;

    if (!editModal.studentId) {
      showWarningToast('Pilih siswa terlebih dahulu.');
      return;
    }
    if (!editModal.date) {
      showWarningToast('Tanggal wajib diisi.');
      return;
    }

    const isPresent = editModal.status === 'HADIR' || editModal.status === 'TERLAMBAT';

    const existing = editModal.recordId
      ? mergedAttendance.find((r) => r.id === editModal.recordId)
      : mergedAttendance.find(
          (r) => r.studentId === editModal.studentId && r.date === editModal.date
        );

    if (existing) {
      const defaultTimeIn =
        editModal.status === 'TERLAMBAT'
          ? `${settings.timeInLate || '07:15'}:00`
          : `${settings.timeInStandard || '07:00'}:00`;

      const updatedRec: AttendanceRecord = {
        ...existing,
        date: editModal.date,
        status: editModal.status,
        method: 'MANUAL',
        timeIn: isPresent ? editModal.timeIn.trim() || defaultTimeIn : undefined,
        timeOut: isPresent ? editModal.timeOut.trim() || undefined : undefined,
        notes: editModal.notes.trim() || `Diperbarui manual (${editModal.status})`,
      };

      const ok = updateAttendanceRecord(updatedRec);
      if (ok) {
        setRangeRecords((prev) => prev.map((r) => (r.id === updatedRec.id ? updatedRec : r)));
        setEditModal(null);
      }
      return;
    }

    const ok = upsertAttendanceForDate({
      studentId: editModal.studentId,
      date: editModal.date,
      status: editModal.status,
      timeIn: isPresent ? editModal.timeIn.trim() : undefined,
      timeOut: isPresent ? editModal.timeOut.trim() : undefined,
      notes: editModal.notes.trim(),
    });
    if (ok) setEditModal(null);
  };

  const handleDeleteFromModal = async () => {
    if (!editModal?.recordId) return;
    const targetId = editModal.recordId;
    const student = accessibleStudents.find((s) => s.id === editModal.studentId);
    const confirmed = await showConfirmDialog(
      'Kosongkan / Hapus Log Tanggal Ini?',
      `Hapus catatan presensi ${student?.name || 'siswa'} pada tanggal ${editModal.date}?`
    );
    if (confirmed) {
      deleteAttendanceRecord(targetId);
      setDeletedRecordIds((prev) => {
        const next = new Set(prev);
        next.add(targetId);
        return next;
      });
      setRangeRecords((prev) => prev.filter((r) => r.id !== targetId));
      setSelectedRecordIds((prev) => prev.filter((id) => id !== targetId));
      setEditModal(null);
    }
  };

  const modalStudent = editModal
    ? accessibleStudents.find((s) => s.id === editModal.studentId)
    : undefined;

  return (
    <div className="space-y-6 w-full">
      {/* Audience Switcher: Absensi Siswa vs Absensi & Edit Guru */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 bg-white border border-slate-200 rounded-2xl shadow-xs">
          <button
            type="button"
            onClick={() => setReportAudience('siswa')}
            className={`px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              reportAudience === 'siswa'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
            }`}
          >
            <Users className="w-4 h-4" />
            <span>Absensi &amp; Edit Siswa</span>
          </button>
          <button
            type="button"
            onClick={() => setReportAudience('guru')}
            className={`px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              reportAudience === 'guru'
                ? 'bg-teal-600 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
            }`}
          >
            <GraduationCap className="w-4 h-4" />
            <span>Absensi &amp; Edit Guru</span>
          </button>
        </div>
      </div>

      {reportAudience === 'guru' ? (
        <TeacherAttendanceTab />
      ) : (
        <>
          {/* Header Bar with Action Buttons */}
          <div className="bg-white rounded-3xl border border-slate-200 p-5 sm:p-6 shadow-xs flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2 text-xs font-black uppercase tracking-wider text-emerald-700">
            <FileSpreadsheet className="w-4 h-4" />
            <span>Laporan Akademik & Kehadiran</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight uppercase mt-1">
            {isGuru
              ? `Laporan Presensi ${currentUser?.assignedSubject ? `${currentUser.assignedSubject} (${accessibleClasses.length} Kelas)` : currentUser?.assignedClass || ''}`
              : 'Laporan & Rekapitulasi Presensi'}
          </h2>
          <p className="text-xs text-slate-500 font-medium mt-0.5">
            Ubah status Hadir/Terlambat/Izin/Sakit/Alpa secara manual, unduh Excel, atau cetak dokumen resmi Madrasah
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={openBatchClassModal}
            className="px-4 py-2.5 rounded-2xl bg-teal-600 hover:bg-teal-700 text-white font-black uppercase tracking-wider text-xs shadow-md shadow-teal-700/20 transition-all flex items-center space-x-2 cursor-pointer active:scale-98"
          >
            <Users className="w-4 h-4" />
            <span>ABSEN / EDIT KELAS</span>
          </button>

          <button
            type="button"
            onClick={openAddManualModal}
            className="px-4 py-2.5 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white font-black uppercase tracking-wider text-xs shadow-md shadow-indigo-700/20 transition-all flex items-center space-x-2 cursor-pointer active:scale-98"
          >
            <Plus className="w-4 h-4" />
            <span>INPUT / KOREKSI MANUAL</span>
          </button>

          <button
            type="button"
            onClick={handleExportExcel}
            className="px-4 py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-black uppercase tracking-wider text-xs shadow-md shadow-emerald-700/20 transition-all flex items-center space-x-2 cursor-pointer active:scale-98"
          >
            <Download className="w-4 h-4" />
            <span>
              UNDUH EXCEL {selectedRecordIds.length > 0 ? `(${selectedRecordIds.length})` : ''}
            </span>
          </button>

          <button
            type="button"
            onClick={handlePrintPdf}
            className="px-4 py-2.5 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white font-black uppercase tracking-wider text-xs shadow-md shadow-slate-900/20 transition-all flex items-center space-x-2 cursor-pointer active:scale-98"
          >
            <Printer className="w-4 h-4" />
            <span>
              CETAK LAPORAN {selectedRecordIds.length > 0 ? `(${selectedRecordIds.length})` : ''}
            </span>
          </button>
        </div>
      </div>

      <div className="flex justify-end"><MatrixTtdPanel /></div>{/* Period Selector Tabs */}
      <div className="bg-white rounded-3xl border border-slate-200 p-2 shadow-xs flex flex-wrap items-center gap-1.5">
        {(
          [
            { id: 'harian', label: 'Harian' },
            { id: 'mingguan', label: 'Mingguan (7 Hari)' },
            { id: 'bulanan', label: 'Bulanan (1 Bulan)' },
            { id: 'tahunan', label: 'Tahunan' },
            { id: 'periodik', label: 'Rentang Tanggal' },
          ] as const
        ).map((tab) => (
          <button
            type="button"
            key={tab.id}
            onClick={() => setPeriodType(tab.id)}
            className={`flex-1 min-w-[120px] py-2.5 px-3 rounded-2xl text-xs font-black uppercase tracking-wider transition-all cursor-pointer text-center ${
              periodType === tab.id
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {loadingPeriodRange && (
        <div
          role="status"
          className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-bold text-emerald-900 flex items-center gap-2"
        >
          <Loader2 className="w-4 h-4 animate-spin text-emerald-600 shrink-0" />
          <span>Memuat data kehadiran siswa {loadingPeriodRange} dari cloud...</span>
        </div>
      )}

      {quotaNotice && (
        <div
          role="alert"
          className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-medium text-amber-900 flex items-center justify-between gap-3"
        >
          <span>{quotaNotice}</span>
          <button
            type="button"
            onClick={() => setQuotaNotice(null)}
            className="text-amber-800 hover:text-amber-950 font-bold shrink-0 cursor-pointer"
          >
            Tutup
          </button>
        </div>
      )}

      {/* Filter Control Bar */}
      <div className="bg-white rounded-3xl border border-slate-200 p-4 sm:p-5 shadow-xs grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        {/* Date / Month / Range Input based on Period */}
        {periodType === 'harian' && (
          <div className="space-y-1">
            <label className="text-[11px] font-black uppercase tracking-wider text-slate-500">
              Pilih Tanggal
            </label>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs sm:text-sm font-bold text-slate-800 focus:bg-white focus:outline-hidden focus:border-emerald-600"
            />
          </div>
        )}

        {periodType === 'mingguan' && (
          <div className="space-y-1">
            <label className="text-[11px] font-black uppercase tracking-wider text-slate-500">
              Sampai Tanggal
            </label>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs sm:text-sm font-bold text-slate-800 focus:bg-white focus:outline-hidden focus:border-emerald-600"
            />
          </div>
        )}

        {periodType === 'bulanan' && (
          <div className="space-y-1">
            <label className="text-[11px] font-black uppercase tracking-wider text-slate-500">
              Pilih Bulan
            </label>
            <input
              type="month"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs sm:text-sm font-bold text-slate-800 focus:bg-white focus:outline-hidden focus:border-emerald-600"
            />
          </div>
        )}

        {periodType === 'tahunan' && (
          <div className="space-y-1">
            <label className="text-[11px] font-black uppercase tracking-wider text-slate-500">
              Pilih Tahun
            </label>
            <select
              value={selectedYear}
              onChange={(e) => setSelectedYear(e.target.value)}
              className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs sm:text-sm font-bold text-slate-800 focus:bg-white focus:outline-hidden focus:border-emerald-600"
            >
              {[2025, 2026, 2027, 2028].map((yr) => (
                <option key={yr} value={yr}>
                  Tahun {yr}
                </option>
              ))}
            </select>
          </div>
        )}

        {periodType === 'periodik' && (
          <>
            <div className="space-y-1">
              <label className="text-[11px] font-black uppercase tracking-wider text-slate-500">
                Dari Tanggal
              </label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs sm:text-sm font-bold text-slate-800 focus:bg-white focus:outline-hidden focus:border-emerald-600"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-black uppercase tracking-wider text-slate-500">
                Sampai Tanggal
              </label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs sm:text-sm font-bold text-slate-800 focus:bg-white focus:outline-hidden focus:border-emerald-600"
              />
            </div>
          </>
        )}

        {/* Filter Kelas (Multi-Class Popover: 1 / Banyak / Semua Kelas) */}
        <div className="space-y-1 relative" ref={classDropdownRef}>
          <label className="text-[11px] font-black uppercase tracking-wider text-slate-500">
            Rombel Kelas (1 / Banyak)
          </label>
          <button
            type="button"
            disabled={isGuru && accessibleClasses.length <= 1}
            onClick={() => setIsClassDropdownOpen((prev) => !prev)}
            className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs sm:text-sm font-bold text-slate-800 hover:bg-white focus:bg-white focus:outline-hidden focus:border-emerald-600 disabled:bg-slate-100 disabled:cursor-not-allowed flex items-center justify-between gap-2 cursor-pointer text-left"
          >
            <span className="truncate">{classFilterLabel}</span>
            <ChevronDown
              className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${
                isClassDropdownOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          {isClassDropdownOpen && !(isGuru && accessibleClasses.length <= 1) && (
            <div className="absolute left-0 top-full mt-1.5 w-64 sm:w-72 bg-white border border-slate-200 rounded-2xl shadow-xl z-40 p-2.5 space-y-2">
              <div className="flex items-center justify-between gap-1.5 pb-2 border-b border-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedClasses([]);
                    setSelectedStudentFilter('all');
                  }}
                  className={`flex-1 px-2.5 py-1.5 rounded-xl text-[11px] font-black uppercase cursor-pointer transition-colors ${
                    selectedClasses.length === 0
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  Semua Kelas
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedClasses(accessibleClasses.map((c) => c.name));
                    setSelectedStudentFilter('all');
                  }}
                  className="px-2.5 py-1.5 rounded-xl text-[11px] font-black uppercase bg-slate-100 text-slate-700 hover:bg-slate-200 cursor-pointer"
                >
                  Pilih Semua
                </button>
              </div>
              <div className="max-h-56 overflow-y-auto space-y-1 pr-0.5">
                {accessibleClasses.map((cls) => {
                  const checked = selectedClasses.includes(cls.name);
                  const count = activeCountByClass.get(cls.name) || 0;
                  return (
                    <button
                      type="button"
                      key={cls.id}
                      onClick={() => toggleSelectedClass(cls.name)}
                      className={`w-full px-2.5 py-2 rounded-xl text-xs font-bold flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                        checked
                          ? 'bg-emerald-50 text-emerald-900 border border-emerald-200'
                          : 'hover:bg-slate-50 text-slate-700 border border-transparent'
                      }`}
                    >
                      <span className="flex items-center gap-2 truncate">
                        <span
                          className={`w-4 h-4 rounded-md border flex items-center justify-center shrink-0 ${
                            checked
                              ? 'bg-emerald-600 border-emerald-600 text-white'
                              : 'border-slate-300 bg-white'
                          }`}
                        >
                          {checked && <Check className="w-3 h-3" />}
                        </span>
                        <span className="truncate">{cls.name}</span>
                      </span>
                      <span className="text-[10px] font-bold text-slate-400 shrink-0">
                        {count} siswa
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Filter Laporan Per Siswa / By Name */}
        <div className="space-y-1">
          <label className="text-[11px] font-black uppercase tracking-wider text-slate-500">
            Laporan Per Siswa (By Name)
          </label>
          <select
            value={selectedStudentFilter}
            onChange={(e) => setSelectedStudentFilter(e.target.value)}
            className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs sm:text-sm font-bold text-slate-800 focus:bg-white focus:outline-hidden focus:border-emerald-600"
          >
            <option value="all">Semua Siswa</option>
            {accessibleStudents
              .filter((s) => matchesSelectedClasses(s.className))
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.nis})
                </option>
              ))}
          </select>
        </div>

        {/* Filter Status Presensi */}
        <div className="space-y-1">
          <label className="text-[11px] font-black uppercase tracking-wider text-slate-500">
            Status Kehadiran
          </label>
          <select
            value={selectedStatus}
            onChange={(e) => setSelectedStatus(e.target.value)}
            className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs sm:text-sm font-bold text-slate-800 focus:bg-white focus:outline-hidden focus:border-emerald-600"
          >
            <option value="all">Semua Status</option>
            <option value="HADIR">Hadir</option>
            <option value="TERLAMBAT">Terlambat</option>
            <option value="IZIN">Izin</option>
            <option value="SAKIT">Sakit</option>
            <option value="ALPA">Alpa</option>
          </select>
        </div>

        {/* Cari Siswa / Catatan */}
        <div className="space-y-1">
          <label className="text-[11px] font-black uppercase tracking-wider text-slate-500">
            Cari Siswa / NIS
          </label>
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
            <input
              type="text"
              placeholder="Nama / NIS..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs sm:text-sm font-bold text-slate-800 focus:bg-white focus:outline-hidden focus:border-emerald-600"
            />
          </div>
        </div>
      </div>

      {/* Summary Stat Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="p-4 bg-white rounded-3xl border border-slate-200 shadow-xs text-center">
          <div className="text-[10px] font-black uppercase text-slate-400">Total Log</div>
          <div className="text-2xl font-black text-slate-900 mt-1">{totalRecords}</div>
        </div>
        <div className="p-4 bg-emerald-50 rounded-3xl border border-emerald-200 shadow-xs text-center">
          <div className="text-[10px] font-black uppercase text-emerald-700">Hadir</div>
          <div className="text-2xl font-black text-emerald-800 mt-1">{totalHadir}</div>
        </div>
        <div className="p-4 bg-amber-50 rounded-3xl border border-amber-200 shadow-xs text-center">
          <div className="text-[10px] font-black uppercase text-amber-700">Terlambat</div>
          <div className="text-2xl font-black text-amber-800 mt-1">{totalTerlambat}</div>
        </div>
        <div className="p-4 bg-blue-50 rounded-3xl border border-blue-200 shadow-xs text-center">
          <div className="text-[10px] font-black uppercase text-blue-700">Izin</div>
          <div className="text-2xl font-black text-blue-800 mt-1">{totalIzin}</div>
        </div>
        <div className="p-4 bg-purple-50 rounded-3xl border border-purple-200 shadow-xs text-center">
          <div className="text-[10px] font-black uppercase text-purple-700">Sakit</div>
          <div className="text-2xl font-black text-purple-800 mt-1">{totalSakit}</div>
        </div>
        <div className="p-4 bg-rose-50 rounded-3xl border border-rose-200 shadow-xs text-center">
          <div className="text-[10px] font-black uppercase text-rose-700">Alpa</div>
          <div className="text-2xl font-black text-rose-800 mt-1">{totalAlpa}</div>
        </div>
      </div>

      {/* Mode Switcher for Bulanan (Daftar Log vs Matriks Edit 1 Bulan) */}
      {periodType === 'bulanan' && (
        <div className="bg-white rounded-3xl border border-slate-200 p-3 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center space-x-2">
            <button
              type="button"
              onClick={() => setReportViewMode('list')}
              className={`px-4 py-2 rounded-2xl text-xs font-black uppercase tracking-wider flex items-center space-x-2 transition-all cursor-pointer ${
                reportViewMode === 'list'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              <List className="w-4 h-4" />
              <span>Daftar Log (Edit Baris / Massal)</span>
            </button>
            <button
              type="button"
              onClick={() => setReportViewMode('matrix')}
              className={`px-4 py-2 rounded-2xl text-xs font-black uppercase tracking-wider flex items-center space-x-2 transition-all cursor-pointer ${
                reportViewMode === 'matrix'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              <Grid3X3 className="w-4 h-4" />
              <span>Matriks Edit 1 Bulan (Siswa × Tanggal)</span>
            </button>
          </div>
          <div className="text-[11px] font-semibold text-slate-500">
            {reportViewMode === 'matrix'
              ? 'Klik kotak tanggal mana saja pada siswa untuk mengubah atau mengisi Hadir / Terlambat / Izin / Sakit / Alpa.'
              : 'Ubah status langsung lewat dropdown Status atau klik ikon Pensil untuk edit lengkap.'}
          </div>
        </div>
      )}

      {/* Multi-Select Action Bar & Bulk Edit (for List View) */}
      {!(periodType === 'bulanan' && reportViewMode === 'matrix') && (
        <div className="bg-slate-900 text-white rounded-2xl px-4 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3 shadow-md">
          <div className="flex flex-wrap items-center gap-3 text-xs font-bold">
            <span className="bg-emerald-600 text-white px-2.5 py-1 rounded-xl font-black">
              {selectedRecordIds.length} Data Terpilih
            </span>
            <span className="text-slate-300">
              {selectedRecordIds.length > 0
                ? 'Ubah status massal data terpilih atau cetak/ekspor data terpilih:'
                : 'Centang baris untuk ubah status massal, atau edit langsung tiap baris di tabel.'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            {selectedRecordIds.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 mr-2 pr-2 border-r border-slate-700">
                <span className="text-[10px] font-black uppercase text-slate-400 mr-1">
                  Ubah Massal:
                </span>
                {STATUS_OPTIONS.map((opt) => (
                  <button
                    type="button"
                    key={opt.value}
                    onClick={() => handleBulkStatusUpdate(opt.value)}
                    className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-emerald-600 text-white font-black uppercase text-[10px] tracking-wider transition-colors cursor-pointer border border-slate-700"
                  >
                    {opt.label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={openBulkEditModal}
                  className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-black uppercase text-[10px] tracking-wider transition-colors cursor-pointer inline-flex items-center gap-1"
                >
                  <Pencil className="w-3 h-3" />
                  <span>Edit Detail Massal</span>
                </button>
                <button
                  type="button"
                  onClick={handleBulkDeleteSelected}
                  className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-black uppercase text-[10px] tracking-wider transition-colors cursor-pointer inline-flex items-center gap-1"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Hapus Terpilih</span>
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={handleSelectAll}
              className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold uppercase tracking-wider cursor-pointer transition-colors"
            >
              PILIH SEMUA
            </button>
            <button
              type="button"
              onClick={handleDeselectAll}
              className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold uppercase tracking-wider cursor-pointer transition-colors"
            >
              BATALKAN SEMUA
            </button>
          </div>
        </div>
      )}

      {/* VIEW 1: 1-MONTH EDITABLE MATRIX */}
      {periodType === 'bulanan' && reportViewMode === 'matrix' ? (
        <div className="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="font-black uppercase text-slate-700">
              Matriks Kehadiran Bulan {selectedMonth} ({monthlyMatrixInfo.studentsList.length} Siswa)
            </div>
            <div className="flex flex-wrap items-center gap-2 font-bold">
              {STATUS_OPTIONS.map((opt) => (
                <span
                  key={opt.value}
                  className={`px-2 py-0.5 rounded-md border text-[10px] ${opt.badgeClass}`}
                >
                  {opt.short} = {opt.label}
                </span>
              ))}
              <span className="px-2 py-0.5 rounded-md border border-slate-200 bg-white text-slate-400 text-[10px]">
                - = Kosong
              </span>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-[11px] border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 font-black uppercase text-slate-600">
                  <th className="py-2.5 px-2.5 w-9 text-center sticky left-0 bg-slate-50 z-10 border-r border-slate-200">
                    No
                  </th>
                  <th className="py-2.5 px-3 min-w-[170px] sticky left-9 bg-slate-50 z-10 border-r border-slate-200">
                    Nama Siswa
                  </th>
                  <th className="py-2.5 px-2 w-20 text-center border-r border-slate-200">Kelas</th>
                  {monthlyMatrixInfo.days.map((d) => (
                    <th
                      key={d.dateStr}
                      className={`py-2 px-1 text-center min-w-[28px] border-r border-slate-100 ${
                        d.isSunday ? 'bg-rose-50 text-rose-700' : ''
                      }`}
                      title={d.dateStr}
                    >
                      {d.dayNum}
                    </th>
                  ))}
                  <th className="py-2 px-1.5 text-center bg-emerald-50 text-emerald-800 border-l border-slate-200 w-8">
                    H
                  </th>
                  <th className="py-2 px-1.5 text-center bg-amber-50 text-amber-800 w-8">T</th>
                  <th className="py-2 px-1.5 text-center bg-blue-50 text-blue-800 w-8">I</th>
                  <th className="py-2 px-1.5 text-center bg-purple-50 text-purple-800 w-8">S</th>
                  <th className="py-2 px-1.5 text-center bg-rose-50 text-rose-800 w-8">A</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {monthlyMatrixInfo.studentsList.length === 0 ? (
                  <tr>
                    <td
                      colSpan={8 + monthlyMatrixInfo.days.length}
                      className="py-10 text-center text-slate-400 font-semibold"
                    >
                      Tidak ada siswa aktif pada filter ini.
                    </td>
                  </tr>
                ) : (
                  monthlyMatrixInfo.studentsList.map((st, idx) => {
                    let cH = 0;
                    let cT = 0;
                    let cI = 0;
                    let cS = 0;
                    let cA = 0;

                    monthlyMatrixInfo.days.forEach((d) => {
                      const rec = monthlyMatrixInfo.recordMap.get(`${st.id}__${d.dateStr}`);
                      if (!rec) return;
                      if (rec.status === 'HADIR') cH++;
                      else if (rec.status === 'TERLAMBAT') cT++;
                      else if (rec.status === 'IZIN') cI++;
                      else if (rec.status === 'SAKIT') cS++;
                      else if (rec.status === 'ALPA') cA++;
                    });

                    return (
                      <tr key={st.id} className="hover:bg-slate-50/70">
                        <td className="py-2 px-2.5 text-center font-bold text-slate-500 sticky left-0 bg-white z-10 border-r border-slate-200">
                          {idx + 1}
                        </td>
                        <td className="py-2 px-3 font-bold text-slate-900 uppercase sticky left-9 bg-white z-10 border-r border-slate-200 truncate max-w-[190px]">
                          {st.name}
                        </td>
                        <td className="py-2 px-2 text-center border-r border-slate-200">
                          <span className="text-[10px] font-black text-emerald-800 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded-full">
                            {st.className}
                          </span>
                        </td>
                        {monthlyMatrixInfo.days.map((d) => {
                          const rec = monthlyMatrixInfo.recordMap.get(`${st.id}__${d.dateStr}`);
                          const meta = rec ? getStatusMeta(rec.status) : null;
                          const matchesStatusFilter =
                            selectedStatus === 'all' || (rec && rec.status === selectedStatus);

                          return (
                            <td
                              key={d.dateStr}
                              className={`p-0.5 text-center border-r border-slate-100 ${
                                d.isSunday ? 'bg-rose-50/40' : ''
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => openMatrixCellModal(st.id, d.dateStr, rec)}
                                title={
                                  rec
                                    ? `${st.name} (${d.dateStr}): ${rec.status}${rec.notes ? ` - ${rec.notes}` : ''} — Klik untuk ubah`
                                    : `${st.name} (${d.dateStr}): Belum ada data — Klik untuk isi manual`
                                }
                                className={`w-6 h-6 rounded-md text-[10px] font-black border transition-all cursor-pointer inline-flex items-center justify-center ${
                                  meta && matchesStatusFilter
                                    ? meta.cellClass
                                    : 'border-slate-200 bg-white text-slate-300 hover:border-emerald-500 hover:text-emerald-700 hover:bg-emerald-50'
                                }`}
                              >
                                {meta && matchesStatusFilter ? meta.short : '-'}
                              </button>
                            </td>
                          );
                        })}
                        <td className="py-2 px-1.5 text-center font-black text-emerald-800 bg-emerald-50/60 border-l border-slate-200">
                          {cH}
                        </td>
                        <td className="py-2 px-1.5 text-center font-black text-amber-800 bg-amber-50/60">
                          {cT}
                        </td>
                        <td className="py-2 px-1.5 text-center font-black text-blue-800 bg-blue-50/60">
                          {cI}
                        </td>
                        <td className="py-2 px-1.5 text-center font-black text-purple-800 bg-purple-50/60">
                          {cS}
                        </td>
                        <td className="py-2 px-1.5 text-center font-black text-rose-800 bg-rose-50/60">
                          {cA}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* VIEW 2: LOG TABLE WITH INLINE STATUS EDIT + EDIT MODAL */
        <div className="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50/90 border-b border-slate-200 text-[11px] font-black uppercase tracking-wider text-slate-600">
                  <th className="py-3.5 px-4 w-12 text-center">
                    <button
                      type="button"
                      onClick={
                        selectedRecordIds.length === filteredRecords.length && filteredRecords.length > 0
                          ? handleDeselectAll
                          : handleSelectAll
                      }
                      className="text-slate-600 hover:text-emerald-700 cursor-pointer"
                    >
                      {selectedRecordIds.length === filteredRecords.length && filteredRecords.length > 0 ? (
                        <CheckSquare className="w-4 h-4 text-emerald-600 mx-auto" />
                      ) : (
                        <Square className="w-4 h-4 text-slate-400 mx-auto" />
                      )}
                    </button>
                  </th>
                  <th className="py-3.5 px-4 w-28">TANGGAL</th>
                  <th className="py-3.5 px-4 w-24">NIS</th>
                  <th className="py-3.5 px-4 min-w-[160px]">NAMA SISWA</th>
                  <th className="py-3.5 px-4 w-24">KELAS</th>
                  <th className="py-3.5 px-4 w-24">MASUK</th>
                  <th className="py-3.5 px-4 w-24">PULANG</th>
                  <th className="py-3.5 px-4 w-36 text-center">STATUS (UBAH)</th>
                  <th className="py-3.5 px-4 min-w-[140px]">KETERANGAN</th>
                  <th className="py-3.5 px-4 w-24 text-center">AKSI</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-medium">
                {filteredRecords.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="py-12 text-center text-slate-400">
                      <Calendar className="w-10 h-10 mx-auto mb-2 text-slate-300 stroke-1" />
                      <p className="text-sm font-semibold text-slate-600">
                        Tidak ada catatan presensi pada periode / filter ini.
                      </p>
                      <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                        <button
                          type="button"
                          onClick={openBatchClassModal}
                          className="inline-flex items-center space-x-1.5 px-4 py-2 rounded-xl bg-teal-50 hover:bg-teal-100 text-teal-700 font-black uppercase text-[11px] cursor-pointer"
                        >
                          <Users className="w-3.5 h-3.5" />
                          <span>Absen 1 / Banyak Kelas Sekaligus</span>
                        </button>
                        <button
                          type="button"
                          onClick={openAddManualModal}
                          className="inline-flex items-center space-x-1.5 px-4 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-black uppercase text-[11px] cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Tambah / Input Per Siswa</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ) : (
                  filteredRecords.map((rec) => {
                    const isSelected = selectedRecordIds.includes(rec.id);
                    const statusMeta = getStatusMeta(rec.status);

                    return (
                      <tr
                        key={rec.id}
                        className={`hover:bg-slate-50/80 transition-colors ${
                          isSelected ? 'bg-emerald-50/40' : ''
                        }`}
                      >
                        <td className="py-3 px-4 text-center">
                          <button
                            type="button"
                            onClick={() => handleToggleRecord(rec.id)}
                            className="text-slate-600 hover:text-emerald-700 cursor-pointer"
                          >
                            {isSelected ? (
                              <CheckSquare className="w-4 h-4 text-emerald-600 mx-auto" />
                            ) : (
                              <Square className="w-4 h-4 text-slate-300 mx-auto" />
                            )}
                          </button>
                        </td>
                        <td className="py-3 px-4 font-mono font-bold text-slate-700">{formatDateDMY(rec.date)}</td>
                        <td className="py-3 px-4 font-mono text-slate-600">{rec.nis}</td>
                        <td className="py-3 px-4 font-bold text-slate-900 uppercase">
                          {rec.studentName}
                        </td>
                        <td className="py-3 px-4">
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-black uppercase bg-emerald-50 text-emerald-800 border border-emerald-200">
                            {rec.className}
                          </span>
                        </td>
                        <td className="py-3 px-4 font-mono font-bold text-slate-800">
                          {rec.timeIn ? `${rec.timeIn}` : '-'}
                        </td>
                        <td className="py-3 px-4 font-mono font-bold text-slate-800">
                          {rec.timeOut ? `${rec.timeOut}` : '-'}
                        </td>
                        <td className="py-3 px-4 text-center">
                          <select
                            value={rec.status}
                            onChange={(e) =>
                              handleInlineStatusChange(rec, e.target.value as AttendanceStatus)
                            }
                            title="Klik untuk ubah status kehadiran secara langsung"
                            className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider border cursor-pointer outline-hidden ${statusMeta.badgeClass}`}
                          >
                            {STATUS_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.value}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-3 px-4 text-slate-500 text-[11px] truncate max-w-[200px]">
                          {rec.notes || '-'}
                        </td>
                        <td className="py-3 px-4 text-center">
                          <div className="inline-flex items-center space-x-1">
                            <button
                              type="button"
                              onClick={() => openEditRecordModal(rec)}
                              className="p-1.5 rounded-lg text-slate-500 hover:text-indigo-700 hover:bg-indigo-50 transition-colors cursor-pointer"
                              title="Edit Lengkap (Tanggal, Jam, Status, Keterangan)"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDelete(rec)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-700 hover:bg-rose-50 transition-colors cursor-pointer"
                              title="Hapus Log"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* MODAL ABSEN / EDIT 1 ATAU BANYAK KELAS SEKALIGUS PADA TANGGAL TERTENTU (FULLSCREEN COMPACT) */}
      {isBatchModalOpen && (
        <div className="fixed inset-0 z-50 bg-white flex flex-col w-screen h-screen overflow-hidden">
          {/* Header (Compact) */}
          <div className="bg-slate-900 text-white px-4 sm:px-5 py-2 flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md bg-teal-500/20 text-teal-300 shrink-0">
                Absen Kelas
              </span>
              <h3 className="text-xs sm:text-sm font-black uppercase tracking-tight truncate">
                Absen 1 / Banyak Kelas pada Hari Tertentu
              </h3>
            </div>
            <button
              type="button"
              disabled={isSavingBatch}
              onClick={() => setIsBatchModalOpen(false)}
              className="px-2.5 py-1 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer disabled:opacity-50 inline-flex items-center gap-1 text-[11px] font-black uppercase shrink-0"
            >
              <X className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Tutup</span>
            </button>
          </div>

          {/* Two-Column Body: Left Compact Class Menu + Right Spacious Student Editing Area */}
          <div className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden">
            {/* LEFT SIDEBAR: Tanggal & Daftar Kelas Menurun (Compact) */}
            <aside className="w-full md:w-52 lg:w-56 shrink-0 border-b md:border-b-0 md:border-r border-slate-200 bg-slate-50 flex flex-col overflow-hidden max-h-48 md:max-h-none">
              {/* Tanggal Absensi */}
              <div className="p-2.5 border-b border-slate-200 space-y-1 shrink-0 bg-white/80">
                <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500">
                  Tanggal Absensi
                </label>
                <input
                  type="date"
                  value={batchDate}
                  onChange={(e) => {
                    const nextDate = e.target.value;
                    setBatchDate(nextDate);
                    setBatchQuickTimeOut(`${getScheduledTimeOutBase(nextDate, settings)}:00`);
                    setBatchDrafts({});
                    setBatchSelectedStudentIds([]);
                  }}
                  className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-bold text-slate-900 focus:border-teal-600 outline-hidden"
                />
              </div>

              {/* Header Daftar Kelas */}
              <div className="px-2.5 pt-2 pb-1.5 flex items-center justify-between gap-1 shrink-0">
                <span className="text-[10px] font-black uppercase tracking-wider text-slate-500">
                  Kelas ({batchClasses.length}/{accessibleClasses.length})
                </span>
                {!(isGuru && accessibleClasses.length <= 1) && (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setBatchClasses(accessibleClasses.map((c) => c.name))}
                      className="px-1.5 py-0.5 rounded-md bg-white border border-slate-200 hover:bg-slate-100 text-[9px] font-black uppercase text-slate-700 cursor-pointer"
                    >
                      Semua
                    </button>
                    <button
                      type="button"
                      onClick={() => setBatchClasses([])}
                      className="px-1.5 py-0.5 rounded-md bg-white border border-slate-200 hover:bg-slate-100 text-[9px] font-black uppercase text-slate-500 cursor-pointer"
                    >
                      Reset
                    </button>
                  </div>
                )}
              </div>

              {/* Menu Kelas Kebawah */}
              <div className="flex-1 min-h-0 overflow-y-auto px-2 pb-2 space-y-1">
                {accessibleClasses.map((cls) => {
                  const active = batchClasses.includes(cls.name);
                  const clsStat = batchStatsByClass.get(cls.name) || {
                    total: activeCountByClass.get(cls.name) || 0,
                    filled: 0,
                  };
                  return (
                    <button
                      type="button"
                      key={cls.id}
                      disabled={isGuru && accessibleClasses.length <= 1}
                      onClick={() => toggleBatchClass(cls.name)}
                      className={`w-full px-2.5 py-1.5 rounded-xl text-[11px] font-bold transition-all flex items-center justify-between gap-1.5 cursor-pointer disabled:cursor-not-allowed text-left ${
                        active
                          ? 'bg-teal-600 text-white shadow-xs'
                          : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <span
                          className={`w-3.5 h-3.5 rounded border flex items-center justify-center shrink-0 ${
                            active
                              ? 'bg-white border-white text-teal-700'
                              : 'border-slate-300 bg-slate-50'
                          }`}
                        >
                          {active && <Check className="w-2.5 h-2.5" />}
                        </span>
                        <span className="truncate">{cls.name}</span>
                      </span>
                      <span
                        title={`${clsStat.filled} terisi dari ${clsStat.total} siswa aktif`}
                        className={`text-[9px] px-1.5 py-0.5 rounded font-bold shrink-0 ${
                          active
                            ? 'bg-teal-700 text-teal-50'
                            : clsStat.filled === clsStat.total && clsStat.total > 0
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        {clsStat.filled}/{clsStat.total}
                      </span>
                    </button>
                  );
                })}
              </div>
            </aside>

            {/* RIGHT MAIN AREA: Compact Toolbar + Spacious Dense Student Table */}
            <div className="flex-1 min-w-0 min-h-0 flex flex-col bg-white overflow-hidden">
              {/* Top Toolbar (Ultra Compact) */}
              <div className="px-3 py-2 border-b border-slate-200 bg-white space-y-1.5 shrink-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  {/* Cari Siswa */}
                  <div className="relative flex-1 min-w-[180px] max-w-xs">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
                    <input
                      type="text"
                      placeholder="Cari Nama / NIS / Kelas..."
                      value={batchSearch}
                      onChange={(e) => setBatchSearch(e.target.value)}
                      className="w-full pl-8 pr-2.5 py-1 bg-slate-50 border border-slate-200 rounded-lg text-[11px] font-medium text-slate-900 focus:bg-white focus:border-teal-600 outline-hidden"
                    />
                  </div>

                  {/* Filter Tampilan */}
                  <div className="flex items-center gap-1 flex-wrap">
                    {(
                      [
                        { id: 'all', label: `Semua (${batchStats.total})` },
                        { id: 'unmarked', label: `Kosong (${batchStats.unmarkedCount})` },
                        { id: 'recorded', label: `Terisi (${batchStats.recordedCount})` },
                        { id: 'dirty', label: `Diubah (${batchStats.dirtyCount})` },
                      ] as const
                    ).map((tab) => (
                      <button
                        type="button"
                        key={tab.id}
                        onClick={() => setBatchFilterMode(tab.id)}
                        className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase cursor-pointer transition-colors ${
                          batchFilterMode === tab.id
                            ? 'bg-slate-900 text-white'
                            : 'bg-slate-50 border border-slate-200 text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Quick Batch Fill Controls (Single Compact Strip) */}
                <div className="bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-1.5">
                  <div className="flex flex-wrap items-center gap-1">
                    <span className="text-[9px] font-black uppercase tracking-wider text-slate-500 mr-0.5">
                      {batchSelectedStudentIds.length > 0
                        ? `${batchSelectedStudentIds.length} Tercentang:`
                        : `Massal (${batchFilteredStudents.length}):`}
                    </span>
                    <button
                      type="button"
                      onClick={() => applyBatchQuickStatus('HADIR', true)}
                      className="px-2 py-1 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-[10px] font-black uppercase cursor-pointer"
                    >
                      Kosong → Hadir
                    </button>
                    {STATUS_OPTIONS.map((opt) => (
                      <button
                        type="button"
                        key={opt.value}
                        onClick={() => applyBatchQuickStatus(opt.value, false)}
                        className={`px-2 py-1 rounded-lg border text-[10px] font-black uppercase cursor-pointer transition-colors ${opt.cellClass}`}
                      >
                        {opt.label}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={handleRerandomizeBatchPresentTimes}
                      title="Acak ulang jam masuk & jam pulang siswa Hadir/Terlambat agar berbeda tiap siswa"
                      className="px-2 py-1 rounded-lg border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 text-[10px] font-black uppercase cursor-pointer inline-flex items-center gap-1"
                    >
                      <Shuffle className="w-3 h-3" />
                      <span>Acak Jam</span>
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <div className="flex items-center gap-1">
                      <span className="text-[9px] font-black uppercase text-slate-400">Masuk:</span>
                      <input
                        type="text"
                        value={batchQuickTimeIn}
                        onChange={(e) => setBatchQuickTimeIn(e.target.value)}
                        placeholder="07:00:00"
                        title="Acuan jam masuk (diacak otomatis berbeda tiap siswa saat Hadir Semua)"
                        className="w-[68px] px-1.5 py-0.5 rounded-lg bg-white border border-slate-200 text-[11px] font-mono font-bold text-slate-800"
                      />
                    </div>
                    <div className="flex items-center gap-1">
                      <span className="text-[9px] font-black uppercase text-slate-400">Pulang:</span>
                      <input
                        type="text"
                        value={batchQuickTimeOut}
                        onChange={(e) => setBatchQuickTimeOut(e.target.value)}
                        placeholder="13:30:00"
                        title="Acuan jam pulang (diacak otomatis berbeda tiap siswa saat Hadir Semua)"
                        className="w-[68px] px-1.5 py-0.5 rounded-lg bg-white border border-slate-200 text-[11px] font-mono font-bold text-slate-800"
                      />
                    </div>
                    <input
                      type="text"
                      value={batchQuickNotes}
                      onChange={(e) => setBatchQuickNotes(e.target.value)}
                      placeholder="Keterangan massal..."
                      className="w-32 px-2 py-0.5 rounded-lg bg-white border border-slate-200 text-[11px] font-medium text-slate-800"
                    />
                  </div>
                </div>
              </div>

              {/* Student List Table (High-Density Compact Rows) */}
              <div className="flex-1 min-h-0 overflow-auto">
              <table className="w-full text-left text-[11px] border-collapse">
                <thead className="sticky top-0 z-10 bg-slate-100 border-b border-slate-200 text-[10px] font-black uppercase tracking-wider text-slate-600">
                  <tr>
                    <th className="py-1.5 px-2 w-7 text-center">
                      <button
                        type="button"
                        onClick={() => {
                          const visibleIds = batchFilteredStudents.map((s) => s.id);
                          const allChecked =
                            visibleIds.length > 0 &&
                            visibleIds.every((id) => batchSelectedStudentIds.includes(id));
                          setBatchSelectedStudentIds(allChecked ? [] : visibleIds);
                        }}
                        className="text-slate-600 hover:text-teal-700 cursor-pointer"
                        title="Centang / Batal semua baris tampil"
                      >
                        {batchFilteredStudents.length > 0 &&
                        batchFilteredStudents.every((s) =>
                          batchSelectedStudentIds.includes(s.id)
                        ) ? (
                          <CheckSquare className="w-3.5 h-3.5 text-teal-600 mx-auto" />
                        ) : (
                          <Square className="w-3.5 h-3.5 text-slate-400 mx-auto" />
                        )}
                      </button>
                    </th>
                    <th className="py-1.5 px-1.5 w-8 text-center">No</th>
                    <th className="py-1.5 px-2 min-w-[175px]">Nama Siswa</th>
                    <th className="py-1.5 px-2 w-44">Status</th>
                    <th className="py-1.5 px-1.5 w-22">Masuk</th>
                    <th className="py-1.5 px-1.5 w-22">Pulang</th>
                    <th className="py-1.5 px-2 min-w-[140px]">Keterangan</th>
                    <th className="py-1.5 px-2 w-14 text-center">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {batchFilteredStudents.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-10 text-center text-slate-400 text-xs font-semibold">
                        {batchClasses.length === 0
                          ? 'Pilih minimal 1 kelas di sebelah kiri untuk mulai mengisi presensi.'
                          : 'Tidak ada siswa aktif yang cocok dengan filter ini.'}
                      </td>
                    </tr>
                  ) : (
                    batchFilteredStudents.map((st, idx) => {
                      const existing = batchExistingByStudentId.get(st.id);
                      const draft = batchDrafts[st.id];
                      const isMarkedForDelete = Boolean(draft?.markedForDelete);
                      const isDirty = Boolean(draft?.dirty);
                      const effectiveStatus = isMarkedForDelete
                        ? ''
                        : draft
                        ? draft.status
                        : existing?.status || '';
                      const effectiveTimeIn = isMarkedForDelete
                        ? ''
                        : draft
                        ? draft.timeIn
                        : existing?.timeIn || '';
                      const effectiveTimeOut = isMarkedForDelete
                        ? ''
                        : draft
                        ? draft.timeOut
                        : existing?.timeOut || '';
                      const effectiveNotes = isMarkedForDelete
                        ? ''
                        : draft
                        ? draft.notes
                        : existing?.notes || '';
                      const isPresent =
                        effectiveStatus === 'HADIR' || effectiveStatus === 'TERLAMBAT';
                      const isRowChecked = batchSelectedStudentIds.includes(st.id);

                      return (
                        <tr
                          key={st.id}
                          className={`transition-colors ${
                            isMarkedForDelete
                              ? 'bg-rose-50/70'
                              : isDirty
                              ? 'bg-amber-50/60'
                              : isRowChecked
                              ? 'bg-teal-50/40'
                              : 'hover:bg-slate-50'
                          }`}
                        >
                          <td className="py-1 px-2 text-center">
                            <button
                              type="button"
                              onClick={() =>
                                setBatchSelectedStudentIds((prev) =>
                                  prev.includes(st.id)
                                    ? prev.filter((id) => id !== st.id)
                                    : [...prev, st.id]
                                )
                              }
                              className="cursor-pointer"
                            >
                              {isRowChecked ? (
                                <CheckSquare className="w-3.5 h-3.5 text-teal-600 mx-auto" />
                              ) : (
                                <Square className="w-3.5 h-3.5 text-slate-300 mx-auto" />
                              )}
                            </button>
                          </td>
                          <td className="py-1 px-1.5 text-center text-[10px] font-bold text-slate-400">
                            {idx + 1}
                          </td>
                          <td className="py-1 px-2">
                            <div className="flex items-center justify-between gap-1.5">
                              <span className="text-[11px] font-bold text-slate-900 uppercase leading-tight truncate max-w-[200px]">
                                {st.name}
                              </span>
                              <span className="text-[9px] px-1 py-0 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 font-bold shrink-0">
                                {st.className}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 text-[9px] text-slate-400 leading-tight">
                              <span className="font-mono">{st.nis}</span>
                              <span>·</span>
                              {isMarkedForDelete ? (
                                <span className="text-rose-700 font-bold">Akan dihapus</span>
                              ) : existing ? (
                                <span className="text-slate-500 font-semibold">
                                  {existing.status} ({existing.method})
                                </span>
                              ) : (
                                <span className="text-amber-600 font-semibold">Belum absen</span>
                              )}
                            </div>
                          </td>
                          <td className="py-1 px-2">
                            <div className="flex items-center gap-0.5">
                              {STATUS_OPTIONS.map((opt) => {
                                const selected = effectiveStatus === opt.value;
                                return (
                                  <button
                                    type="button"
                                    key={opt.value}
                                    onClick={() => handleBatchRowStatusClick(st.id, opt.value)}
                                    title={opt.label}
                                    className={`px-1.5 py-0.5 rounded-md text-[10px] font-black uppercase border cursor-pointer transition-all ${
                                      selected
                                        ? `${opt.cardActiveClass} shadow-xs`
                                        : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-100'
                                    }`}
                                  >
                                    {opt.short}
                                  </button>
                                );
                              })}
                            </div>
                          </td>
                          <td className="py-1 px-1.5">
                            <input
                              type="text"
                              disabled={!isPresent || isMarkedForDelete}
                              placeholder={isPresent ? '07:00:00' : '-'}
                              value={isPresent ? effectiveTimeIn : ''}
                              onChange={(e) =>
                                updateBatchStudentDraft(st.id, (curr) => ({
                                  ...curr,
                                  timeIn: e.target.value,
                                  markedForDelete: false,
                                  dirty: true,
                                }))
                              }
                              className="w-20 px-1.5 py-0.5 rounded-md border border-slate-200 bg-white text-[10px] font-mono font-bold text-slate-800 disabled:bg-slate-100 disabled:text-slate-400"
                            />
                          </td>
                          <td className="py-1 px-1.5">
                            <input
                              type="text"
                              disabled={!isPresent || isMarkedForDelete}
                              placeholder={isPresent ? '-' : '-'}
                              value={isPresent ? effectiveTimeOut : ''}
                              onChange={(e) =>
                                updateBatchStudentDraft(st.id, (curr) => ({
                                  ...curr,
                                  timeOut: e.target.value,
                                  markedForDelete: false,
                                  dirty: true,
                                }))
                              }
                              className="w-20 px-1.5 py-0.5 rounded-md border border-slate-200 bg-white text-[10px] font-mono font-bold text-slate-800 disabled:bg-slate-100 disabled:text-slate-400"
                            />
                          </td>
                          <td className="py-1 px-2">
                            <input
                              type="text"
                              disabled={isMarkedForDelete}
                              placeholder="Catatan..."
                              value={effectiveNotes}
                              onChange={(e) =>
                                updateBatchStudentDraft(st.id, (curr) => ({
                                  ...curr,
                                  notes: e.target.value,
                                  markedForDelete: false,
                                  dirty: true,
                                }))
                              }
                              className="w-full px-2 py-0.5 rounded-md border border-slate-200 bg-white text-[10px] font-medium text-slate-800 disabled:bg-slate-100"
                            />
                          </td>
                          <td className="py-1 px-2 text-center">
                            <div className="inline-flex items-center gap-0.5">
                              {isDirty && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setBatchDrafts((prev) => {
                                      const next = { ...prev };
                                      delete next[st.id];
                                      return next;
                                    })
                                  }
                                  title="Kembalikan baris ke data tersimpan"
                                  className="p-1 rounded text-amber-700 hover:bg-amber-100 cursor-pointer"
                                >
                                  <RotateCcw className="w-3 h-3" />
                                </button>
                              )}
                              {existing && !isMarkedForDelete && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateBatchStudentDraft(st.id, (curr) => ({
                                      ...curr,
                                      markedForDelete: true,
                                      dirty: true,
                                    }))
                                  }
                                  title="Tandai untuk menghapus log tanggal ini"
                                  className="p-1 rounded text-slate-400 hover:text-rose-700 hover:bg-rose-50 cursor-pointer"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
              </div>
            </div>
          </div>

          {/* Footer (Compact) */}
          <div className="px-4 sm:px-5 py-2 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2 shrink-0">
            <div className="text-[11px] font-bold text-slate-600">
              {batchStats.dirtyCount > 0 ? (
                <span className="text-teal-800">
                  {batchStats.dirtyCount} siswa memiliki perubahan siap disimpan
                  {batchStats.deleteCount > 0 ? ` (${batchStats.deleteCount} dihapus)` : ''}.
                </span>
              ) : (
                <span>
                  Klik aksi cepat Hadir/Terlambat untuk otomatis mengacak jam masuk &amp; pulang tiap siswa.
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={isSavingBatch}
                onClick={() => setIsBatchModalOpen(false)}
                className="px-3.5 py-1.5 rounded-xl border border-slate-200 bg-white text-slate-700 font-black uppercase text-[11px] hover:bg-slate-100 cursor-pointer disabled:opacity-50"
              >
                Tutup
              </button>
              <button
                type="button"
                disabled={isSavingBatch || batchStats.dirtyCount === 0}
                onClick={handleSaveBatchClass}
                className="px-4 py-1.5 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:bg-slate-300 text-white font-black uppercase text-[11px] shadow-sm flex items-center space-x-1.5 cursor-pointer disabled:cursor-not-allowed"
              >
                {isSavingBatch ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                <span>
                  {isSavingBatch
                    ? 'Menyimpan...'
                    : `Simpan (${batchStats.dirtyCount})`}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL EDIT DETAIL MASSAL (FULLSCREEN - UNTUK BARIS TERCENTANG DI DAFTAR LOG) */}
      {bulkEditModal && (
        <div className="fixed inset-0 z-50 bg-slate-50 flex flex-col w-screen h-screen overflow-hidden">
          <div className="bg-slate-900 text-white px-6 sm:px-8 py-4 flex items-center justify-between shrink-0">
            <div>
              <div className="text-[10px] font-black uppercase tracking-widest text-indigo-400">
                Edit Laporan Kehadiran Manual (Massal)
              </div>
              <h3 className="text-base sm:text-xl font-black uppercase tracking-tight">
                Edit {selectedRecordIds.length} Data Presensi Terpilih
              </h3>
            </div>
            <button
              type="button"
              disabled={isSavingBulkEdit}
              onClick={() => setBulkEditModal(null)}
              className="px-3.5 py-2 rounded-xl text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer inline-flex items-center gap-1.5 text-xs font-black uppercase"
            >
              <X className="w-4 h-4" />
              <span className="hidden sm:inline">Tutup</span>
            </button>
          </div>

          <form
            onSubmit={handleSaveBulkEditModal}
            className="flex-1 min-h-0 flex flex-col overflow-hidden"
          >
            <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 lg:p-8">
              <div className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6">
                {/* Left Column: Bulk Edit Controls */}
                <div className="lg:col-span-5 bg-white rounded-3xl border border-slate-200 p-5 sm:p-6 shadow-xs space-y-5 h-fit">
                  <div>
                    <label className="block text-[11px] font-black uppercase tracking-wider text-slate-600 mb-2">
                      Status Kehadiran Baru
                    </label>
                    <div className="grid grid-cols-5 gap-2">
                      {STATUS_OPTIONS.map((opt) => (
                        <button
                          type="button"
                          key={opt.value}
                          onClick={() =>
                            setBulkEditModal({
                              ...bulkEditModal,
                              status: opt.value,
                              timeIn:
                                opt.value === 'TERLAMBAT'
                                  ? `${settings.timeInLate || '07:15'}:00`
                                  : `${settings.timeInStandard || '07:00'}:00`,
                            })
                          }
                          className={`py-2.5 px-2 rounded-2xl border-2 text-center transition-all cursor-pointer ${
                            bulkEditModal.status === opt.value
                              ? `${opt.cardActiveClass} font-black shadow-xs`
                              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 font-bold'
                          }`}
                        >
                          <div className="text-xs uppercase">{opt.label}</div>
                        </button>
                      ))}
                    </div>
                  </div>

                  {(bulkEditModal.status === 'HADIR' || bulkEditModal.status === 'TERLAMBAT') && (
                    <div className="space-y-3">
                      <label className="p-3.5 rounded-2xl bg-teal-50 border border-teal-200 flex items-start gap-2.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={bulkEditModal.randomizeTimes}
                          onChange={(e) =>
                            setBulkEditModal({
                              ...bulkEditModal,
                              randomizeTimes: e.target.checked,
                            })
                          }
                          className="mt-0.5 rounded border-teal-300 text-teal-600"
                        />
                        <div>
                          <div className="text-xs font-black text-teal-900">
                            Acak Jam Masuk &amp; Jam Pulang Otomatis (Berbeda Tiap Siswa)
                          </div>
                          <div className="text-[11px] text-teal-700 font-medium mt-0.5">
                            Setiap siswa akan mendapat jam kehadiran &amp; kepulangan acak realistis sesuai jadwal madrasah agar tidak sama semua.
                          </div>
                        </div>
                      </label>

                      {!bulkEditModal.randomizeTimes && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
                            <label className="flex items-center gap-2 text-xs font-black text-slate-700 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={bulkEditModal.updateTimeIn}
                                onChange={(e) =>
                                  setBulkEditModal({
                                    ...bulkEditModal,
                                    updateTimeIn: e.target.checked,
                                  })
                                }
                                className="rounded border-slate-300 text-emerald-600"
                              />
                              <span>Ubah Jam Masuk</span>
                            </label>
                            <input
                              type="text"
                              disabled={!bulkEditModal.updateTimeIn}
                              value={bulkEditModal.timeIn}
                              onChange={(e) =>
                                setBulkEditModal({ ...bulkEditModal, timeIn: e.target.value })
                              }
                              placeholder="07:00:00"
                              className="w-full px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-mono font-bold text-slate-900 disabled:bg-slate-100 disabled:text-slate-400"
                            />
                          </div>

                          <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
                            <label className="flex items-center gap-2 text-xs font-black text-slate-700 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={bulkEditModal.updateTimeOut}
                                onChange={(e) =>
                                  setBulkEditModal({
                                    ...bulkEditModal,
                                    updateTimeOut: e.target.checked,
                                  })
                                }
                                className="rounded border-slate-300 text-emerald-600"
                              />
                              <span>Ubah Jam Pulang</span>
                            </label>
                            <input
                              type="text"
                              disabled={!bulkEditModal.updateTimeOut}
                              value={bulkEditModal.timeOut}
                              onChange={(e) =>
                                setBulkEditModal({ ...bulkEditModal, timeOut: e.target.value })
                              }
                              placeholder="13:30:00"
                              className="w-full px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-mono font-bold text-slate-900 disabled:bg-slate-100 disabled:text-slate-400"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
                    <label className="flex items-center gap-2 text-xs font-black text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={bulkEditModal.updateNotes}
                        onChange={(e) =>
                          setBulkEditModal({ ...bulkEditModal, updateNotes: e.target.checked })
                        }
                        className="rounded border-slate-300 text-emerald-600"
                      />
                      <span>Ubah Keterangan / Alasan</span>
                    </label>
                    <input
                      type="text"
                      disabled={!bulkEditModal.updateNotes}
                      value={bulkEditModal.notes}
                      onChange={(e) =>
                        setBulkEditModal({ ...bulkEditModal, notes: e.target.value })
                      }
                      placeholder="Contoh: Kegiatan classmeeting, Lomba kabupaten, dll."
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-900 disabled:bg-slate-100 disabled:text-slate-400"
                    />
                  </div>
                </div>

                {/* Right Column: Selected Records Preview */}
                <div className="lg:col-span-7 bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden flex flex-col max-h-[68vh]">
                  <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                    <div className="text-xs font-black uppercase tracking-wider text-slate-700">
                      Daftar Siswa Terpilih ({selectedRecordIds.length} Data)
                    </div>
                  </div>
                  <div className="flex-1 overflow-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead className="sticky top-0 bg-slate-100 border-b border-slate-200 text-[10px] font-black uppercase text-slate-600">
                        <tr>
                          <th className="py-2.5 px-3 w-10 text-center">No</th>
                          <th className="py-2.5 px-3">Tanggal</th>
                          <th className="py-2.5 px-3">Nama Siswa</th>
                          <th className="py-2.5 px-3">Kelas</th>
                          <th className="py-2.5 px-3">Status Lama</th>
                          <th className="py-2.5 px-3">Jam Masuk / Pulang</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {mergedAttendance
                          .filter((r) => selectedRecordIds.includes(r.id))
                          .map((rec, i) => (
                            <tr key={rec.id} className="hover:bg-slate-50">
                              <td className="py-2 px-3 text-center text-slate-400 font-bold">
                                {i + 1}
                              </td>
                              <td className="py-2 px-3 font-mono font-bold text-slate-700">
                                {formatDateDMY(rec.date)}
                              </td>
                              <td className="py-2 px-3 font-black text-slate-900 uppercase">
                                {rec.studentName}
                              </td>
                              <td className="py-2 px-3">
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-50 text-emerald-800 border border-emerald-200">
                                  {rec.className}
                                </span>
                              </td>
                              <td className="py-2 px-3 font-bold text-slate-600">{rec.status}</td>
                              <td className="py-2 px-3 font-mono text-slate-600">
                                {rec.timeIn || '-'} / {rec.timeOut || '-'}
                              </td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </div>

            <div className="px-6 sm:px-8 py-4 border-t border-slate-200 bg-white flex items-center justify-end gap-3 shrink-0">
              <button
                type="button"
                disabled={isSavingBulkEdit}
                onClick={() => setBulkEditModal(null)}
                className="px-5 py-2.5 rounded-2xl border border-slate-200 text-slate-700 font-black uppercase text-xs hover:bg-slate-100 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isSavingBulkEdit}
                className="px-6 py-2.5 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white font-black uppercase text-xs shadow-md shadow-indigo-700/20 flex items-center space-x-1.5 cursor-pointer"
              >
                {isSavingBulkEdit ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Save className="w-4 h-4" />
                )}
                <span>{isSavingBulkEdit ? 'Menyimpan...' : 'Terapkan ke Semua Terpilih'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL EDIT / INPUT MANUAL PRESENSI (FULLSCREEN) */}
      {editModal && (
        <div className="fixed inset-0 z-50 bg-slate-50 flex flex-col w-screen h-screen overflow-hidden">
          <div className="bg-slate-900 text-white px-6 sm:px-8 py-4 flex items-center justify-between shrink-0">
            <div>
              <div className="text-[10px] font-black uppercase tracking-widest text-emerald-400">
                Koreksi &amp; Input Laporan Presensi
              </div>
              <h3 className="text-base sm:text-xl font-black uppercase tracking-tight">
                {editModal.mode === 'add_manual'
                  ? 'Input / Koreksi Absensi Manual'
                  : editModal.mode === 'edit_cell'
                  ? 'Edit Kehadiran Tanggal'
                  : 'Edit Log Presensi'}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setEditModal(null)}
              className="px-3.5 py-2 rounded-xl text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer inline-flex items-center gap-1.5 text-xs font-black uppercase"
            >
              <X className="w-4 h-4" />
              <span className="hidden sm:inline">Tutup</span>
            </button>
          </div>

          <form
            onSubmit={handleSaveEditModal}
            className="flex-1 min-h-0 flex flex-col overflow-hidden"
          >
            <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-8">
              <div className="max-w-5xl mx-auto bg-white rounded-3xl border border-slate-200 shadow-xs p-5 sm:p-8 space-y-6">
                {/* Student Picker or Read-only Student Info */}
                {editModal.mode === 'add_manual' ? (
                  <div>
                    <label className="block text-[11px] font-black uppercase tracking-wider text-slate-600 mb-1.5">
                      Pilih Siswa
                    </label>
                    <select
                      value={editModal.studentId}
                      onChange={(e) =>
                        setEditModal({ ...editModal, studentId: e.target.value })
                      }
                      className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-2xl text-sm font-bold text-slate-900 focus:bg-white focus:border-emerald-600 outline-hidden"
                    >
                      {selectableStudentsForModal.length === 0 ? (
                        <option value="">Tidak ada siswa aktif</option>
                      ) : (
                        selectableStudentsForModal.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name} — {s.className} (NIS: {s.nis})
                          </option>
                        ))
                      )}
                    </select>
                  </div>
                ) : (
                  <div className="p-4 sm:p-5 rounded-2xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="text-base sm:text-lg font-black uppercase text-slate-900">
                        {modalStudent?.name || 'Siswa'}
                      </div>
                      <div className="text-xs font-bold text-slate-500 mt-0.5">
                        {modalStudent?.className || '-'} • NIS {modalStudent?.nis || '-'}
                      </div>
                    </div>
                    <span className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 font-mono font-bold text-sm text-slate-700">
                      {editModal.date}
                    </span>
                  </div>
                )}

                {/* Tanggal, Jam Masuk, Jam Pulang */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-[11px] font-black uppercase tracking-wider text-slate-600 mb-1.5">
                      Tanggal
                    </label>
                    <input
                      type="date"
                      value={editModal.date}
                      disabled={editModal.mode === 'edit_cell'}
                      onChange={(e) => setEditModal({ ...editModal, date: e.target.value })}
                      className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-sm font-bold text-slate-900 disabled:bg-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-black uppercase tracking-wider text-slate-600 mb-1.5">
                      Jam Masuk
                    </label>
                    <input
                      type="text"
                      placeholder="07:00:00"
                      disabled={
                        editModal.status !== 'HADIR' && editModal.status !== 'TERLAMBAT'
                      }
                      value={
                        editModal.status === 'HADIR' || editModal.status === 'TERLAMBAT'
                          ? editModal.timeIn
                          : '-'
                      }
                      onChange={(e) => setEditModal({ ...editModal, timeIn: e.target.value })}
                      className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-sm font-mono font-bold text-slate-900 disabled:bg-slate-100 disabled:text-slate-400"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-black uppercase tracking-wider text-slate-600 mb-1.5">
                      Jam Pulang
                    </label>
                    <input
                      type="text"
                      placeholder="Opsional (mis. 13:30:00)"
                      disabled={
                        editModal.status !== 'HADIR' && editModal.status !== 'TERLAMBAT'
                      }
                      value={
                        editModal.status === 'HADIR' || editModal.status === 'TERLAMBAT'
                          ? editModal.timeOut
                          : '-'
                      }
                      onChange={(e) => setEditModal({ ...editModal, timeOut: e.target.value })}
                      className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-sm font-mono font-bold text-slate-900 disabled:bg-slate-100 disabled:text-slate-400"
                    />
                  </div>
                </div>

                {/* Status Kehadiran Selector */}
                <div>
                  <label className="block text-[11px] font-black uppercase tracking-wider text-slate-600 mb-2">
                    Status Kehadiran
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                    {STATUS_OPTIONS.map((opt) => (
                      <button
                        type="button"
                        key={opt.value}
                        onClick={() =>
                          setEditModal({
                            ...editModal,
                            status: opt.value,
                            timeIn:
                              opt.value === 'HADIR' || opt.value === 'TERLAMBAT'
                                ? editModal.timeIn ||
                                  (opt.value === 'TERLAMBAT'
                                    ? `${settings.timeInLate || '07:15'}:00`
                                    : `${settings.timeInStandard || '07:00'}:00`)
                                : '',
                          })
                        }
                        className={`py-3.5 px-3 rounded-2xl border-2 text-center transition-all cursor-pointer ${
                          editModal.status === opt.value
                            ? `${opt.cardActiveClass} font-black shadow-xs`
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 font-bold'
                        }`}
                      >
                        <div className="text-sm uppercase">{opt.label}</div>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Keterangan / Catatan */}
                <div>
                  <label className="block text-[11px] font-black uppercase tracking-wider text-slate-600 mb-1.5">
                    Keterangan / Alasan
                  </label>
                  <input
                    type="text"
                    placeholder="Contoh: Surat izin orang tua, Sakit demam, Lupa tap RFID..."
                    value={editModal.notes}
                    onChange={(e) => setEditModal({ ...editModal, notes: e.target.value })}
                    className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-2xl text-sm font-medium text-slate-900 focus:bg-white focus:border-emerald-600 outline-hidden"
                  />
                </div>
              </div>
            </div>

            <div className="px-6 sm:px-8 py-4 border-t border-slate-200 bg-white flex flex-wrap items-center justify-between gap-2 shrink-0">
              {editModal.recordId ? (
                <button
                  type="button"
                  onClick={handleDeleteFromModal}
                  className="px-4 py-2.5 rounded-2xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 font-black uppercase text-xs flex items-center space-x-1.5 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Hapus Log</span>
                </button>
              ) : (
                <span />
              )}

              <div className="flex items-center space-x-3">
                <button
                  type="button"
                  onClick={() => setEditModal(null)}
                  className="px-5 py-2.5 rounded-2xl border border-slate-200 text-slate-700 font-black uppercase text-xs hover:bg-slate-100 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-6 py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-black uppercase text-xs shadow-md shadow-emerald-700/20 flex items-center space-x-1.5 cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  <span>Simpan Perubahan</span>
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
        </>
      )}
    </div>
  );
};

