import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  Calendar,
  CheckCircle2,
  Cloud,
  Download,
  Edit2,
  Info,
  Loader2,
  Move,
  PenTool,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Search,
  Stamp,
  Trash2,
  Upload,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  SharedSchoolAssets,
  Teacher,
  TeacherAttendanceRecord,
  TeacherAttendanceStatus,
  TeacherHolidayEntry,
} from '../types';
import {
  batchSaveCloudTeacherAttendance,
  deleteCloudTeacherAttendance,
  fetchCloudTeacherAttendanceByRange,
  isFirestoreQuotaError,
  saveCloudSchoolAssets,
  saveCloudTeacherAttendance,
  saveCloudTeacherHolidays,
  subscribeCloudSchoolAssets,
  subscribeCloudTeacherAttendance,
  subscribeCloudTeacherHolidays,
} from '../services/firestoreService';
import { compressStampOrSignatureFile } from '../utils/imageCompression';
import { buildOfficialKopHtml, printHtmlDocument } from '../utils/printUtils';
import { showConfirmDialog, showSuccessToast, showWarningToast } from '../utils/alerts';

type TeacherPeriodMode = 'harian' | 'bulanan' | 'tahunan' | 'periode';
type AnnualViewMode = 'rekap' | 'matriks_bulan' | 'log';

const LOCAL_STORAGE_KEY = 'mi_rowosari_teacher_attendance_v1';
const LOCAL_HOLIDAYS_KEY = 'mi_rowosari_teacher_holidays_v1';
const LOCAL_PRINT_ASSETS_PREFS_KEY = 'mi_rowosari_teacher_att_print_assets_v1';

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

const MONTH_SHORT_ID = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agt',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

const STATUS_META: Array<{
  value: TeacherAttendanceStatus;
  short: string;
  label: string;
  badgeClass: string;
  activeBtnClass: string;
  cellClass: string;
  printColor: string;
}> = [
  {
    value: 'HADIR',
    short: 'H',
    label: 'Hadir',
    badgeClass: 'bg-emerald-100 text-emerald-900 border-emerald-300',
    activeBtnClass: 'bg-emerald-600 text-white border-emerald-700',
    cellClass: 'bg-emerald-100 text-emerald-900 border-emerald-300 hover:bg-emerald-200',
    printColor: '#047857',
  },
  {
    value: 'TERLAMBAT',
    short: 'T',
    label: 'Terlambat',
    badgeClass: 'bg-amber-100 text-amber-900 border-amber-300',
    activeBtnClass: 'bg-amber-600 text-white border-amber-700',
    cellClass: 'bg-amber-100 text-amber-900 border-amber-300 hover:bg-amber-200',
    printColor: '#b45309',
  },
  {
    value: 'IZIN',
    short: 'I',
    label: 'Izin',
    badgeClass: 'bg-blue-100 text-blue-900 border-blue-300',
    activeBtnClass: 'bg-blue-600 text-white border-blue-700',
    cellClass: 'bg-blue-100 text-blue-900 border-blue-300 hover:bg-blue-200',
    printColor: '#1d4ed8',
  },
  {
    value: 'SAKIT',
    short: 'S',
    label: 'Sakit',
    badgeClass: 'bg-purple-100 text-purple-900 border-purple-300',
    activeBtnClass: 'bg-purple-600 text-white border-purple-700',
    cellClass: 'bg-purple-100 text-purple-900 border-purple-300 hover:bg-purple-200',
    printColor: '#7e22ce',
  },
  {
    value: 'ALPA',
    short: 'A',
    label: 'Alpa',
    badgeClass: 'bg-rose-100 text-rose-900 border-rose-300',
    activeBtnClass: 'bg-rose-600 text-white border-rose-700',
    cellClass: 'bg-rose-100 text-rose-900 border-rose-300 hover:bg-rose-200',
    printColor: '#b91c1c',
  },
  {
    value: 'DINAS',
    short: 'D',
    label: 'Dinas Luar',
    badgeClass: 'bg-cyan-100 text-cyan-900 border-cyan-300',
    activeBtnClass: 'bg-cyan-600 text-white border-cyan-700',
    cellClass: 'bg-cyan-100 text-cyan-900 border-cyan-300 hover:bg-cyan-200',
    printColor: '#0e7490',
  },
];

function getStatusMeta(status: TeacherAttendanceStatus) {
  return STATUS_META.find((m) => m.value === status) || STATUS_META[0];
}

function escapeHtml(val: string | number | undefined | null): string {
  if (val === undefined || val === null) return '';
  return String(val)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function makeTeacherAttendanceId(teacherId: string, date: string): string {
  const safeTid = (teacherId || 'guru').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 96);
  const safeDate = (date || '').replace(/[^0-9-]/g, '').slice(0, 16);
  return `ta_${safeTid}_${safeDate}`;
}

function getTeacherRoleLabel(t: Teacher): string {
  if (t.assignedSubject) {
    return `Guru ${t.assignedSubject}${t.assignedClass ? ` (${t.assignedClass})` : ''}`;
  }
  if (t.assignedClass) {
    return `Wali ${t.assignedClass}`;
  }
  return 'Guru Mapel / Non-Wali';
}

function formatDateIndonesian(isoDate: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate;
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return new Intl.DateTimeFormat('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(dt);
}

function formatMonthIndonesian(ym: string): string {
  if (!/^\d{4}-\d{2}$/.test(ym)) return ym;
  const [y, m] = ym.split('-').map(Number);
  return `${MONTH_NAMES_ID[(m - 1) % 12] || m} ${y}`;
}

function loadLocalRecords(): TeacherAttendanceRecord[] {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as TeacherAttendanceRecord[]) : [];
  } catch {
    return [];
  }
}

function saveLocalRecords(records: TeacherAttendanceRecord[]) {
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(records));
  } catch {
    // ignore storage quota errors
  }
}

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

function mergeTeacherAttendanceRecords(
  prev: TeacherAttendanceRecord[],
  incoming: TeacherAttendanceRecord[]
): TeacherAttendanceRecord[] {
  const map = new Map<string, TeacherAttendanceRecord>();
  prev.forEach((r) => {
    if (r?.id) map.set(r.id, r);
  });
  incoming.forEach((r) => {
    if (!r?.id) return;
    const existing = map.get(r.id);
    if (!existing || (r.updatedAt || 0) >= (existing.updatedAt || 0)) {
      map.set(r.id, r);
    }
  });
  return Array.from(map.values()).sort((a, b) => {
    if (a.date !== b.date) return b.date.localeCompare(a.date);
    return (a.teacherName || '').localeCompare(b.teacherName || '', 'id', {
      sensitivity: 'base',
    });
  });
}

function loadLocalHolidays(): TeacherHolidayEntry[] {
  try {
    const raw = localStorage.getItem(LOCAL_HOLIDAYS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as TeacherHolidayEntry[]) : [];
  } catch {
    return [];
  }
}

function saveLocalHolidays(entries: TeacherHolidayEntry[]) {
  try {
    localStorage.setItem(LOCAL_HOLIDAYS_KEY, JSON.stringify(entries));
  } catch {
    // ignore storage quota errors
  }
}

interface PrintAssetPrefs {
  includeSign: boolean;
  includeStamp: boolean;
  stampX: number;
  stampY: number;
  stampSize: number;
  signX: number;
  signY: number;
  signScale: number;
}

const DEFAULT_PRINT_ASSET_PREFS: PrintAssetPrefs = {
  includeSign: true,
  includeStamp: true,
  stampX: 26,
  stampY: 2,
  stampSize: 78,
  signX: 65,
  signY: 4,
  signScale: 100,
};

function clampNumber(val: unknown, min: number, max: number, fallback: number): number {
  const num = typeof val === 'number' && Number.isFinite(val) ? val : fallback;
  return Math.min(max, Math.max(min, Math.round(num)));
}

function loadPrintAssetPrefs(): PrintAssetPrefs {
  try {
    const raw = localStorage.getItem(LOCAL_PRINT_ASSETS_PREFS_KEY);
    if (!raw) return DEFAULT_PRINT_ASSET_PREFS;
    const parsed = JSON.parse(raw) as Partial<PrintAssetPrefs>;
    return {
      includeSign: parsed.includeSign !== false,
      includeStamp: parsed.includeStamp !== false,
      stampX: clampNumber(parsed.stampX, -140, 240, DEFAULT_PRINT_ASSET_PREFS.stampX),
      stampY: clampNumber(parsed.stampY, -80, 90, DEFAULT_PRINT_ASSET_PREFS.stampY),
      stampSize: clampNumber(parsed.stampSize, 40, 170, DEFAULT_PRINT_ASSET_PREFS.stampSize),
      signX: clampNumber(parsed.signX, -140, 240, DEFAULT_PRINT_ASSET_PREFS.signX),
      signY: clampNumber(parsed.signY, -80, 90, DEFAULT_PRINT_ASSET_PREFS.signY),
      signScale: clampNumber(parsed.signScale, 40, 200, DEFAULT_PRINT_ASSET_PREFS.signScale),
    };
  } catch {
    return DEFAULT_PRINT_ASSET_PREFS;
  }
}

function savePrintAssetPrefs(prefs: PrintAssetPrefs) {
  try {
    localStorage.setItem(LOCAL_PRINT_ASSETS_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage quota errors
  }
}

const NATIONAL_HOLIDAYS_2026: Record<
  string,
  { label: string; category: NonNullable<TeacherHolidayEntry['category']> }
> = {
  '2026-01-01': { label: 'Tahun Baru 2026 Masehi', category: 'hari_besar' },
  '2026-01-16': { label: 'Isra Mikraj Nabi Muhammad SAW', category: 'hari_besar' },
  '2026-02-17': { label: 'Tahun Baru Imlek 2577 Kongzili', category: 'hari_besar' },
  '2026-03-19': { label: 'Hari Suci Nyepi (Tahun Baru Saka 1948)', category: 'hari_besar' },
  '2026-03-20': { label: 'Cuti Bersama Hari Raya Idulfitri 1447 H', category: 'cuti_bersama' },
  '2026-03-21': { label: 'Hari Raya Idulfitri 1447 H (Hari ke-1)', category: 'hari_besar' },
  '2026-03-23': { label: 'Cuti Bersama Hari Raya Idulfitri 1447 H', category: 'cuti_bersama' },
  '2026-03-24': { label: 'Cuti Bersama Hari Raya Idulfitri 1447 H', category: 'cuti_bersama' },
  '2026-03-25': { label: 'Cuti Bersama Hari Raya Idulfitri 1447 H', category: 'cuti_bersama' },
  '2026-04-03': { label: 'Wafat Yesus Kristus', category: 'hari_besar' },
  '2026-05-01': { label: 'Hari Buruh Internasional', category: 'hari_besar' },
  '2026-05-14': { label: 'Kenaikan Yesus Kristus', category: 'hari_besar' },
  '2026-05-27': { label: 'Hari Raya Iduladha 1447 H', category: 'hari_besar' },
  '2026-06-01': { label: 'Hari Lahir Pancasila', category: 'hari_besar' },
  '2026-06-16': { label: 'Tahun Baru Islam 1448 H (1 Muharam)', category: 'hari_besar' },
  '2026-08-17': { label: 'Hari Kemerdekaan RI ke-81', category: 'hari_besar' },
  '2026-08-25': { label: 'Maulid Nabi Muhammad SAW 1448 H', category: 'hari_besar' },
  '2026-12-25': { label: 'Hari Raya Natal', category: 'hari_besar' },
};

const FIXED_ANNUAL_HOLIDAYS: Record<string, string> = {
  '01-01': 'Tahun Baru Masehi',
  '05-01': 'Hari Buruh Internasional',
  '06-01': 'Hari Lahir Pancasila',
  '08-17': 'Hari Kemerdekaan Republik Indonesia',
  '12-25': 'Hari Raya Natal',
};

interface NonAttendanceDayInfo {
  short: 'M' | 'L';
  kind: 'minggu' | 'hari_besar' | 'cuti_bersama' | 'libur_madrasah' | 'agenda_khusus';
  label: string;
  isCustom: boolean;
}

function getNonAttendanceDayInfo(
  isoDate: string,
  customHolidaysMap: Map<string, TeacherHolidayEntry>
): NonAttendanceDayInfo | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return null;
  const custom = customHolidaysMap.get(isoDate);
  if (custom) {
    return {
      short: 'L',
      kind: custom.category || 'libur_madrasah',
      label: custom.label,
      isCustom: true,
    };
  }
  const builtIn2026 = NATIONAL_HOLIDAYS_2026[isoDate];
  if (builtIn2026) {
    return {
      short: 'L',
      kind: builtIn2026.category,
      label: builtIn2026.label,
      isCustom: false,
    };
  }
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const isSunday = dt.getDay() === 0;
  const mmdd = isoDate.slice(5);
  const fixedLabel = FIXED_ANNUAL_HOLIDAYS[mmdd];
  if (fixedLabel) {
    return {
      short: 'L',
      kind: 'hari_besar',
      label: fixedLabel,
      isCustom: false,
    };
  }
  if (isSunday) {
    return {
      short: 'M',
      kind: 'minggu',
      label: 'Hari Minggu / Ahad (Libur Pekanan)',
      isCustom: false,
    };
  }
  return null;
}

function formatShortDateId(isoDate: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate;
  const [y, m, d] = isoDate.split('-').map(Number);
  return `${d} ${MONTH_NAMES_ID[(m - 1) % 12] || m} ${y}`;
}

interface DailyDraftRow {
  status?: TeacherAttendanceStatus;
  timeIn: string;
  timeOut: string;
  notes: string;
  dirty?: boolean;
}

interface ModalFormState {
  teacherId: string;
  date: string;
  status: TeacherAttendanceStatus;
  timeIn: string;
  timeOut: string;
  notes: string;
  existingRecordId?: string;
}

export const TeacherAttendanceTab: React.FC = () => {
  const { teachers, classes, settings, currentDateString, currentUser, isGuru } = useApp();

  const [records, setRecords] = useState<TeacherAttendanceRecord[]>(() => loadLocalRecords());
  const [cloudSynced, setCloudSynced] = useState(false);
  const [quotaNotice, setQuotaNotice] = useState<string | null>(null);
  const [loadingPeriodRange, setLoadingPeriodRange] = useState<string | null>(null);
  const [sharedAssets, setSharedAssets] = useState<SharedSchoolAssets | null>(null);
  const [isSavingBatch, setIsSavingBatch] = useState(false);

  // Deduplicated cache of cloud ranges already loaded in this session
  const isMountedRef = useRef(true);
  const fetchedYearsRef = useRef<Set<string>>(new Set());
  const fetchedMonthsRef = useRef<Set<string>>(new Set());
  const fetchedCustomRangesRef = useRef<Set<string>>(new Set());
  const inFlightRangeRequestsRef = useRef<Map<string, Promise<void>>>(new Map());

  // Mode & Date Filters
  const [periodMode, setPeriodMode] = useState<TeacherPeriodMode>('harian');
  const [annualViewMode, setAnnualViewMode] = useState<AnnualViewMode>('rekap');
  const [selectedDate, setSelectedDate] = useState<string>(currentDateString);
  const [selectedMonth, setSelectedMonth] = useState<string>(
    `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`
  );
  const [selectedYear, setSelectedYear] = useState<string>(String(new Date().getFullYear()));
  const [startDate, setStartDate] = useState<string>(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
  });
  const [endDate, setEndDate] = useState<string>(currentDateString);

  // Teacher Filter & Search
  const [selectedTeacherFilter, setSelectedTeacherFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Inline daily drafts keyed by teacherId for selectedDate
  const [dailyDrafts, setDailyDrafts] = useState<Record<string, DailyDraftRow>>({});

  // Manual Entry Modal
  const [modalForm, setModalForm] = useState<ModalFormState | null>(null);

  // Non-attendance day / Holiday Notes (Sundays, National Holidays, Custom School Holidays)
  const [customHolidays, setCustomHolidays] = useState<TeacherHolidayEntry[]>(() =>
    loadLocalHolidays()
  );
  const [holidayModalOpen, setHolidayModalOpen] = useState(false);
  const [holidayDraftDate, setHolidayDraftDate] = useState<string>(currentDateString);
  const [holidayDraftLabel, setHolidayDraftLabel] = useState<string>('');
  const [holidayDraftCategory, setHolidayDraftCategory] =
    useState<NonNullable<TeacherHolidayEntry['category']>>('libur_madrasah');

  // 1-Year Monthly-Detail Print Modal
  const [annualPrintModalOpen, setAnnualPrintModalOpen] = useState(false);
  const [annualPrintYear, setAnnualPrintYear] = useState<string>(String(new Date().getFullYear()));
  const [annualPrintMonths, setAnnualPrintMonths] = useState<boolean[]>(() =>
    Array.from({ length: 12 }, () => true)
  );
  const [annualPrintIncludeSummary, setAnnualPrintIncludeSummary] = useState<boolean>(true);

  // Print Teacher Selection (null = all teachers selected)
  const [selectedPrintTeacherIds, setSelectedPrintTeacherIds] = useState<string[] | null>(null);
  const [printTeachersModalOpen, setPrintTeachersModalOpen] = useState(false);

  // Print Signature & Stamp Options (position + size + visibility)
  const [printAssetPrefs, setPrintAssetPrefs] = useState<PrintAssetPrefs>(() => loadPrintAssetPrefs());
  const includePrintSign = printAssetPrefs.includeSign;
  const includePrintStamp = printAssetPrefs.includeStamp;
  const [stampSignModalOpen, setStampSignModalOpen] = useState(false);
  const [uploadingAssetField, setUploadingAssetField] = useState<'customSignatureUrl' | 'customStampUrl' | null>(null);
  const [draggingAsset, setDraggingAsset] = useState<{
    mode: 'move' | 'resize';
    target: 'stamp' | 'signature';
  } | null>(null);
  const assetDragRef = useRef<{
    mode: 'move' | 'resize';
    target: 'stamp' | 'signature';
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
    origSize: number;
  } | null>(null);

  const updatePrintAssetPrefs = (patch: Partial<PrintAssetPrefs>) => {
    setPrintAssetPrefs((prev) => {
      const next: PrintAssetPrefs = {
        ...prev,
        ...patch,
        stampX: clampNumber(patch.stampX ?? prev.stampX, -140, 240, prev.stampX),
        stampY: clampNumber(patch.stampY ?? prev.stampY, -80, 90, prev.stampY),
        stampSize: clampNumber(patch.stampSize ?? prev.stampSize, 40, 170, prev.stampSize),
        signX: clampNumber(patch.signX ?? prev.signX, -140, 240, prev.signX),
        signY: clampNumber(patch.signY ?? prev.signY, -80, 90, prev.signY),
        signScale: clampNumber(patch.signScale ?? prev.signScale, 40, 200, prev.signScale),
      };
      savePrintAssetPrefs(next);
      return next;
    });
  };

  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      const drag = assetDragRef.current;
      if (!drag) return;
      const dx = Math.round(e.clientX - drag.startClientX);
      const dy = Math.round(e.clientY - drag.startClientY);

      if (drag.mode === 'move') {
        if (drag.target === 'stamp') {
          updatePrintAssetPrefs({ stampX: drag.origX + dx, stampY: drag.origY + dy });
        } else {
          updatePrintAssetPrefs({ signX: drag.origX + dx, signY: drag.origY + dy });
        }
      } else {
        const delta = Math.round((dx + dy) / 2);
        if (drag.target === 'stamp') {
          updatePrintAssetPrefs({ stampSize: drag.origSize + delta });
        } else {
          updatePrintAssetPrefs({ signScale: drag.origSize + Math.round(delta * 0.8) });
        }
      }
    };

    const handlePointerUp = () => {
      if (!assetDragRef.current) return;
      assetDragRef.current = null;
      setDraggingAsset(null);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, []);

  const startAssetDrag = (
    e: React.PointerEvent,
    mode: 'move' | 'resize',
    target: 'stamp' | 'signature'
  ) => {
    e.preventDefault();
    e.stopPropagation();
    assetDragRef.current = {
      mode,
      target,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: target === 'stamp' ? printAssetPrefs.stampX : printAssetPrefs.signX,
      origY: target === 'stamp' ? printAssetPrefs.stampY : printAssetPrefs.signY,
      origSize: target === 'stamp' ? printAssetPrefs.stampSize : printAssetPrefs.signScale,
    };
    setDraggingAsset({ mode, target });
  };

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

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
            fetchedYearsRef.current.has(rangeStart.slice(0, 4))))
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
          const fetchedItems = await fetchCloudTeacherAttendanceByRange(rangeStart, rangeEnd);
          if (kind === 'year') {
            fetchedYearsRef.current.add(key);
          } else if (kind === 'month') {
            fetchedMonthsRef.current.add(key);
          } else {
            fetchedCustomRangesRef.current.add(key);
          }

          if (!isMountedRef.current) return;
          setCloudSynced(true);
          setQuotaNotice(null);
          if (fetchedItems.length > 0) {
            setRecords((prev) => {
              const merged = mergeTeacherAttendanceRecords(prev, fetchedItems);
              saveLocalRecords(merged);
              return merged;
            });
          }
        } catch (err) {
          if (!isMountedRef.current) return;
          setCloudSynced(false);
          if (isFirestoreQuotaError(err)) {
            setQuotaNotice(
              `Kuota baca/tulis Firestore harian tercapai saat memuat ${label}. Data absensi guru terakhir dari cache lokal tetap ditampilkan dan tidak terhapus.`
            );
          } else {
            setQuotaNotice(
              `Gagal memuat data cloud untuk ${label}. Data absensi guru dari cache lokal tetap ditampilkan dan tidak terhapus.`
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

  // Subscribe to Firestore teacher_attendance (lightweight limit 1500), shared assets, & custom holiday notes (read-only merge, never wipe local cache)
  useEffect(() => {
    const handleSubError = (err: Error) => {
      setCloudSynced(false);
      if (isFirestoreQuotaError(err)) {
        setQuotaNotice(
          'Kuota baca/tulis Firestore harian tercapai. Data absensi guru terakhir dari cache lokal tetap ditampilkan dan tidak terhapus.'
        );
      }
    };

    const unsubAtt = subscribeCloudTeacherAttendance(
      (cloudItems) => {
        setCloudSynced(true);
        setQuotaNotice(null);
        if (!Array.isArray(cloudItems) || cloudItems.length === 0) {
          return;
        }
        setRecords((prev) => {
          const merged = mergeTeacherAttendanceRecords(prev, cloudItems);
          saveLocalRecords(merged);
          return merged;
        });
      },
      handleSubError
    );
    const unsubAssets = subscribeCloudSchoolAssets((assets) => {
      if (assets) setSharedAssets(assets);
    }, handleSubError);
    const unsubHolidays = subscribeCloudTeacherHolidays((entries) => {
      if (Array.isArray(entries) && entries.length > 0) {
        setCustomHolidays(entries);
        saveLocalHolidays(entries);
      }
    }, handleSubError);
    return () => {
      unsubAtt();
      unsubAssets();
      unsubHolidays();
    };
  }, []);

  // On-demand range query for Bulanan, Tahunan, & Periode tabs (Harian remains lightweight)
  useEffect(() => {
    if (periodMode === 'bulanan') {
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
    } else if (periodMode === 'tahunan') {
      if (/^\d{4}$/.test(selectedYear)) {
        void loadCloudRange({
          kind: 'year',
          key: selectedYear,
          startDate: `${selectedYear}-01-01`,
          endDate: `${selectedYear}-12-31`,
          label: `Tahun ${selectedYear}`,
        });
      }
    } else if (periodMode === 'periode') {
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
          label: `Periode ${startDate} s.d. ${endDate}`,
        });
      }
    }
  }, [periodMode, selectedMonth, selectedYear, startDate, endDate, loadCloudRange]);

  // On-demand full-year query when Cetak 1 Tahun (Pilih Bulan) modal opens or year changes
  useEffect(() => {
    if (!annualPrintModalOpen || !/^\d{4}$/.test(annualPrintYear)) return;
    void loadCloudRange({
      kind: 'year',
      key: annualPrintYear,
      startDate: `${annualPrintYear}-01-01`,
      endDate: `${annualPrintYear}-12-31`,
      label: `Tahun ${annualPrintYear}`,
    });
  }, [annualPrintModalOpen, annualPrintYear, loadCloudRange]);

  // Sort teachers consistently with TeachersView
  const sortedTeachers = useMemo(() => {
    const getClassOrder = (t: Teacher): number => {
      if (t.assignedSubject) return 8000;
      const className = t.assignedClass || '';
      if (!className) return 9999;
      const idx = classes.findIndex((c) => c.name.toLowerCase() === className.toLowerCase());
      if (idx !== -1) return idx;
      const digitMatch = className.match(/\d+/);
      if (digitMatch) return 1000 + parseInt(digitMatch[0], 10);
      return 5000;
    };

    const q = searchQuery.toLowerCase().trim();
    return [...teachers]
      .filter((t) => selectedTeacherFilter === 'all' || t.id === selectedTeacherFilter)
      .filter(
        (t) =>
          !q ||
          t.name.toLowerCase().includes(q) ||
          (t.nip || '').toLowerCase().includes(q) ||
          (t.assignedClass || '').toLowerCase().includes(q) ||
          (t.assignedSubject || '').toLowerCase().includes(q)
      )
      .sort((a, b) => {
        const orderA = getClassOrder(a);
        const orderB = getClassOrder(b);
        if (orderA !== orderB) return orderA - orderB;
        return a.name.localeCompare(b.name, 'id', { sensitivity: 'base' });
      });
  }, [teachers, classes, selectedTeacherFilter, searchQuery]);

  // All sorted teachers (unfiltered by search) for modal dropdown
  const allSortedTeachers = useMemo(() => {
    return [...teachers].sort((a, b) =>
      a.name.localeCompare(b.name, 'id', { sensitivity: 'base' })
    );
  }, [teachers]);

  // Teachers selected for printing (defaults to all visible sortedTeachers when selectedPrintTeacherIds is null)
  const selectedPrintTeacherIdSet = useMemo(() => {
    if (selectedPrintTeacherIds === null) {
      return new Set(sortedTeachers.map((t) => t.id));
    }
    return new Set(selectedPrintTeacherIds);
  }, [selectedPrintTeacherIds, sortedTeachers]);

  const printTeachers = useMemo(() => {
    return sortedTeachers.filter((t) => selectedPrintTeacherIdSet.has(t.id));
  }, [sortedTeachers, selectedPrintTeacherIdSet]);

  const togglePrintTeacher = (teacherId: string) => {
    setSelectedPrintTeacherIds((prev) => {
      const baseIds = prev === null ? sortedTeachers.map((t) => t.id) : prev;
      if (baseIds.includes(teacherId)) {
        return baseIds.filter((id) => id !== teacherId);
      }
      return [...baseIds, teacherId];
    });
  };

  const selectAllPrintTeachers = () => {
    setSelectedPrintTeacherIds(null);
  };

  const clearAllPrintTeachers = () => {
    setSelectedPrintTeacherIds([]);
  };

  // Lookup map: `${teacherId}__${date}` -> TeacherAttendanceRecord
  const recordByTeacherDate = useMemo(() => {
    const map = new Map<string, TeacherAttendanceRecord>();
    records.forEach((rec) => {
      map.set(`${rec.teacherId}__${rec.date}`, rec);
    });
    return map;
  }, [records]);

  // Reset daily drafts whenever selectedDate or records change
  useEffect(() => {
    setDailyDrafts((prev) => {
      const next: Record<string, DailyDraftRow> = {};
      teachers.forEach((t) => {
        const saved = recordByTeacherDate.get(`${t.id}__${selectedDate}`);
        const prevDraft = prev[t.id];
        if (prevDraft?.dirty) {
          next[t.id] = prevDraft;
        } else if (saved) {
          next[t.id] = {
            status: saved.status,
            timeIn: saved.timeIn || '',
            timeOut: saved.timeOut || '',
            notes: saved.notes || '',
            dirty: false,
          };
        } else {
          next[t.id] = {
            status: undefined,
            timeIn: '',
            timeOut: '',
            notes: '',
            dirty: false,
          };
        }
      });
      return next;
    });
  }, [selectedDate, teachers, recordByTeacherDate]);

  // Clear dirty flags when changing date
  const handleChangeSelectedDate = (nextDate: string) => {
    setDailyDrafts({});
    setSelectedDate(nextDate);
  };

  // Records matching active period + teacher/search filter
  const filteredPeriodRecords = useMemo(() => {
    const visibleTeacherIds = new Set(sortedTeachers.map((t) => t.id));
    const q = searchQuery.toLowerCase().trim();

    return records
      .filter((rec) => {
        let matchPeriod = true;
        if (periodMode === 'harian') {
          matchPeriod = rec.date === selectedDate;
        } else if (periodMode === 'bulanan') {
          matchPeriod = rec.date.startsWith(selectedMonth);
        } else if (periodMode === 'tahunan') {
          matchPeriod = rec.date.startsWith(selectedYear);
        } else if (periodMode === 'periode') {
          matchPeriod = rec.date >= startDate && rec.date <= endDate;
        }

        const matchTeacher =
          selectedTeacherFilter === 'all' || rec.teacherId === selectedTeacherFilter;
        const matchSearch =
          !q ||
          visibleTeacherIds.has(rec.teacherId) ||
          rec.teacherName.toLowerCase().includes(q) ||
          (rec.notes || '').toLowerCase().includes(q);

        return matchPeriod && matchTeacher && matchSearch;
      })
      .sort((a, b) => {
        if (a.date !== b.date) return b.date.localeCompare(a.date);
        return a.teacherName.localeCompare(b.teacherName, 'id', { sensitivity: 'base' });
      });
  }, [
    records,
    sortedTeachers,
    periodMode,
    selectedDate,
    selectedMonth,
    selectedYear,
    startDate,
    endDate,
    selectedTeacherFilter,
    searchQuery,
  ]);

  const customHolidaysMap = useMemo(() => {
    const map = new Map<string, TeacherHolidayEntry>();
    customHolidays.forEach((entry) => {
      map.set(entry.date, entry);
    });
    return map;
  }, [customHolidays]);

  const selectedDateNonAttInfo = useMemo(
    () => getNonAttendanceDayInfo(selectedDate, customHolidaysMap),
    [selectedDate, customHolidaysMap]
  );

  // Monthly matrix info
  const monthlyMatrix = useMemo(() => {
    const [yStr, mStr] = selectedMonth.split('-');
    const yearNum = Number(yStr) || new Date().getFullYear();
    const monthNum = Number(mStr) || new Date().getMonth() + 1;
    const daysInMonth = new Date(yearNum, monthNum, 0).getDate();
    const days = Array.from({ length: daysInMonth }, (_, idx) => {
      const dayNum = idx + 1;
      const dateStr = `${yearNum}-${String(monthNum).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
      const isSunday = new Date(yearNum, monthNum - 1, dayNum).getDay() === 0;
      const nonAttInfo = getNonAttendanceDayInfo(dateStr, customHolidaysMap);
      return { dayNum, dateStr, isSunday, nonAttInfo };
    });

    const summaryByTeacher = new Map<
      string,
      { H: number; T: number; I: number; S: number; A: number; D: number; total: number }
    >();

    sortedTeachers.forEach((t) => {
      const counts = { H: 0, T: 0, I: 0, S: 0, A: 0, D: 0, total: 0 };
      days.forEach((d) => {
        const rec = recordByTeacherDate.get(`${t.id}__${d.dateStr}`);
        if (!rec) return;
        counts.total += 1;
        if (rec.status === 'HADIR') counts.H += 1;
        else if (rec.status === 'TERLAMBAT') counts.T += 1;
        else if (rec.status === 'IZIN') counts.I += 1;
        else if (rec.status === 'SAKIT') counts.S += 1;
        else if (rec.status === 'ALPA') counts.A += 1;
        else if (rec.status === 'DINAS') counts.D += 1;
      });
      summaryByTeacher.set(t.id, counts);
    });

    const sundayDays = days.filter((d) => d.isSunday);
    const holidayDays = days.filter((d) => d.nonAttInfo && d.nonAttInfo.kind !== 'minggu');

    return { days, summaryByTeacher, yearNum, monthNum, sundayDays, holidayDays };
  }, [selectedMonth, sortedTeachers, recordByTeacherDate, customHolidaysMap]);

  // Holidays within active Tahun / Periode range for summary & printing
  const periodHolidayNotes = useMemo(() => {
    const rangeStart =
      periodMode === 'tahunan' ? `${selectedYear}-01-01` : startDate;
    const rangeEnd =
      periodMode === 'tahunan' ? `${selectedYear}-12-31` : endDate;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(rangeStart) || !/^\d{4}-\d{2}-\d{2}$/.test(rangeEnd)) {
      return [];
    }
    const items: Array<{ date: string; label: string; isCustom: boolean }> = [];
    const startDt = new Date(rangeStart + 'T00:00:00');
    const endDt = new Date(rangeEnd + 'T00:00:00');
    if (Number.isNaN(startDt.getTime()) || Number.isNaN(endDt.getTime()) || startDt > endDt) {
      return items;
    }
    const cursor = new Date(startDt);
    let safety = 0;
    while (cursor <= endDt && safety < 800) {
      safety += 1;
      const iso = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}-${String(
        cursor.getDate()
      ).padStart(2, '0')}`;
      const info = getNonAttendanceDayInfo(iso, customHolidaysMap);
      if (info && info.kind !== 'minggu') {
        items.push({ date: iso, label: info.label, isCustom: info.isCustom });
      }
      cursor.setDate(cursor.getDate() + 1);
    }
    return items;
  }, [periodMode, selectedYear, startDate, endDate, customHolidaysMap]);

  // Per-teacher summary for active period (Tahunan / Periode / Harian)
  const periodSummaryRows = useMemo(() => {
    return sortedTeachers.map((t) => {
      const teacherLogs = filteredPeriodRecords.filter((r) => r.teacherId === t.id);
      const counts = {
        H: teacherLogs.filter((r) => r.status === 'HADIR').length,
        T: teacherLogs.filter((r) => r.status === 'TERLAMBAT').length,
        I: teacherLogs.filter((r) => r.status === 'IZIN').length,
        S: teacherLogs.filter((r) => r.status === 'SAKIT').length,
        A: teacherLogs.filter((r) => r.status === 'ALPA').length,
        D: teacherLogs.filter((r) => r.status === 'DINAS').length,
        total: teacherLogs.length,
      };
      const presentSum = counts.H + counts.T + counts.D;
      const pct = counts.total > 0 ? Math.round((presentSum / counts.total) * 100) : 0;

      // Monthly breakdown for Tahunan mode (0..11)
      const byMonth = Array.from({ length: 12 }, (_, moIdx) => {
        const prefix = `${selectedYear}-${String(moIdx + 1).padStart(2, '0')}`;
        const moLogs = teacherLogs.filter((r) => r.date.startsWith(prefix));
        const hadir = moLogs.filter(
          (r) => r.status === 'HADIR' || r.status === 'TERLAMBAT' || r.status === 'DINAS'
        ).length;
        return { hadir, total: moLogs.length };
      });

      return { teacher: t, counts, pct, byMonth };
    });
  }, [sortedTeachers, filteredPeriodRecords, selectedYear]);

  // Overall Summary KPI counts
  const overallStats = useMemo(() => {
    const hadir = filteredPeriodRecords.filter((r) => r.status === 'HADIR').length;
    const terlambat = filteredPeriodRecords.filter((r) => r.status === 'TERLAMBAT').length;
    const izin = filteredPeriodRecords.filter((r) => r.status === 'IZIN').length;
    const sakit = filteredPeriodRecords.filter((r) => r.status === 'SAKIT').length;
    const alpa = filteredPeriodRecords.filter((r) => r.status === 'ALPA').length;
    const dinas = filteredPeriodRecords.filter((r) => r.status === 'DINAS').length;
    return {
      total: filteredPeriodRecords.length,
      hadir,
      terlambat,
      izin,
      sakit,
      alpa,
      dinas,
    };
  }, [filteredPeriodRecords]);

  // Build record payload helper
  const buildRecordForTeacher = (
    teacher: Teacher,
    date: string,
    draft: {
      status: TeacherAttendanceStatus;
      timeIn?: string;
      timeOut?: string;
      notes?: string;
    }
  ): TeacherAttendanceRecord => {
    const id = makeTeacherAttendanceId(teacher.id, date);
    return {
      id,
      teacherId: teacher.id,
      teacherName: teacher.name,
      teacherNip: teacher.nip && teacher.nip !== '-' ? teacher.nip : '',
      teacherRole: getTeacherRoleLabel(teacher),
      date,
      timeIn: (draft.timeIn || '').trim(),
      timeOut: (draft.timeOut || '').trim(),
      status: draft.status,
      notes: (draft.notes || '').trim(),
      updatedBy: currentUser?.name || 'Admin',
      updatedAt: Date.now(),
    };
  };

  const applyLocalRecordUpsert = (incoming: TeacherAttendanceRecord[]) => {
    setRecords((prev) => {
      const map = new Map<string, TeacherAttendanceRecord>();
      prev.forEach((r) => map.set(r.id, r));
      incoming.forEach((r) => map.set(r.id, r));
      const merged = Array.from(map.values()).sort((a, b) => {
        if (a.date !== b.date) return b.date.localeCompare(a.date);
        return a.teacherName.localeCompare(b.teacherName, 'id', { sensitivity: 'base' });
      });
      saveLocalRecords(merged);
      return merged;
    });
  };

  const applyLocalRecordDelete = (recordId: string) => {
    setRecords((prev) => {
      const next = prev.filter((r) => r.id !== recordId);
      saveLocalRecords(next);
      return next;
    });
  };

  // Instant 1-click status change in Harian table
  const handleQuickStatusClick = async (teacher: Teacher, nextStatus: TeacherAttendanceStatus) => {
    if (isGuru) return;
    const current = dailyDrafts[teacher.id] || {
      timeIn: '',
      timeOut: '',
      notes: '',
    };
    const shouldPrefillTimes =
      nextStatus === 'HADIR' || nextStatus === 'TERLAMBAT' || nextStatus === 'DINAS';
    const nextTimeIn =
      current.timeIn || (shouldPrefillTimes ? (nextStatus === 'TERLAMBAT' ? '07:15' : '07:00') : '');
    const nextTimeOut = current.timeOut || (shouldPrefillTimes ? '13:30' : '');

    setDailyDrafts((prev) => ({
      ...prev,
      [teacher.id]: {
        status: nextStatus,
        timeIn: nextTimeIn,
        timeOut: nextTimeOut,
        notes: current.notes || '',
        dirty: false,
      },
    }));

    const payload = buildRecordForTeacher(teacher, selectedDate, {
      status: nextStatus,
      timeIn: nextTimeIn,
      timeOut: nextTimeOut,
      notes: current.notes || '',
    });
    applyLocalRecordUpsert([payload]);
    try {
      await saveCloudTeacherAttendance(payload);
    } catch {
      showWarningToast('Tersimpan lokal, gagal sinkron Cloud. Periksa koneksi.');
    }
  };

  // Update inline time/notes in Harian table
  const handleInlineFieldChange = (
    teacherId: string,
    field: 'timeIn' | 'timeOut' | 'notes',
    value: string
  ) => {
    setDailyDrafts((prev) => {
      const cur = prev[teacherId] || { status: undefined, timeIn: '', timeOut: '', notes: '' };
      return {
        ...prev,
        [teacherId]: {
          ...cur,
          [field]: value,
          dirty: true,
        },
      };
    });
  };

  // Save all edited rows in Harian table
  const handleSaveDailyEdits = async () => {
    if (isGuru) return;
    const toSave: TeacherAttendanceRecord[] = [];
    sortedTeachers.forEach((t) => {
      const d = dailyDrafts[t.id];
      if (!d) return;
      if (d.dirty && (d.status || d.timeIn || d.timeOut || d.notes.trim())) {
        toSave.push(
          buildRecordForTeacher(t, selectedDate, {
            status: d.status || 'HADIR',
            timeIn: d.timeIn,
            timeOut: d.timeOut,
            notes: d.notes,
          })
        );
      }
    });

    if (toSave.length === 0) {
      showWarningToast('Tidak ada perubahan baru pada tabel hari ini.');
      return;
    }

    setIsSavingBatch(true);
    applyLocalRecordUpsert(toSave);
    setDailyDrafts((prev) => {
      const next = { ...prev };
      toSave.forEach((item) => {
        if (next[item.teacherId]) {
          next[item.teacherId] = {
            status: item.status,
            timeIn: item.timeIn || '',
            timeOut: item.timeOut || '',
            notes: item.notes || '',
            dirty: false,
          };
        }
      });
      return next;
    });
    try {
      await batchSaveCloudTeacherAttendance(toSave);
      showSuccessToast(`${toSave.length} catatan absensi guru berhasil disimpan.`);
    } catch {
      showWarningToast('Disimpan lokal, sinkronisasi Cloud gagal.');
    } finally {
      setIsSavingBatch(false);
    }
  };

  // Mark all visible teachers as HADIR for selectedDate
  const handleMarkAllPresentToday = async () => {
    if (isGuru) return;
    if (sortedTeachers.length === 0) return;

    const confirmed = await showConfirmDialog(
      'Hadirkan Semua Guru?',
      `Isi status HADIR (07:00 - 13:30) untuk ${sortedTeachers.length} guru pada tanggal ${formatDateIndonesian(selectedDate)}? Guru yang sudah diisi manual sebelumnya akan ikut diperbarui jika belum berstatus khusus.`
    );
    if (!confirmed) return;

    const toSave: TeacherAttendanceRecord[] = sortedTeachers.map((t) => {
      const existing = recordByTeacherDate.get(`${t.id}__${selectedDate}`);
      const status = existing ? existing.status : 'HADIR';
      const timeIn = existing?.timeIn || '07:00';
      const timeOut = existing?.timeOut || '13:30';
      return buildRecordForTeacher(t, selectedDate, {
        status,
        timeIn,
        timeOut,
        notes: existing?.notes || '',
      });
    });

    setIsSavingBatch(true);
    applyLocalRecordUpsert(toSave);
    try {
      await batchSaveCloudTeacherAttendance(toSave);
      showSuccessToast(`Absensi ${toSave.length} guru pada ${selectedDate} tersimpan.`);
    } catch {
      showWarningToast('Tersimpan lokal, sinkronisasi Cloud gagal.');
    } finally {
      setIsSavingBatch(false);
    }
  };

  // Open manual modal (from button, monthly cell, or log row)
  const openManualModal = (teacher?: Teacher, targetDate?: string) => {
    if (isGuru) return;
    const defaultTeacher = teacher || sortedTeachers[0] || allSortedTeachers[0];
    if (!defaultTeacher) {
      showWarningToast('Belum ada data guru terdaftar.');
      return;
    }
    const useDate =
      targetDate || (periodMode === 'harian' ? selectedDate : currentDateString);
    const existing = recordByTeacherDate.get(`${defaultTeacher.id}__${useDate}`);
    setModalForm({
      teacherId: defaultTeacher.id,
      date: useDate,
      status: existing?.status || 'HADIR',
      timeIn: existing?.timeIn || '07:00',
      timeOut: existing?.timeOut || '13:30',
      notes: existing?.notes || '',
      existingRecordId: existing?.id,
    });
  };

  const handleSaveModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modalForm || isGuru) return;
    const teacher = teachers.find((t) => t.id === modalForm.teacherId);
    if (!teacher) {
      showWarningToast('Silakan pilih guru terlebih dahulu.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(modalForm.date)) {
      showWarningToast('Tanggal tidak valid.');
      return;
    }

    const payload = buildRecordForTeacher(teacher, modalForm.date, {
      status: modalForm.status,
      timeIn: modalForm.timeIn,
      timeOut: modalForm.timeOut,
      notes: modalForm.notes,
    });

    applyLocalRecordUpsert([payload]);
    setModalForm(null);
    try {
      await saveCloudTeacherAttendance(payload);
      showSuccessToast(`Absensi ${teacher.name} (${modalForm.date}) tersimpan.`);
    } catch {
      showWarningToast('Tersimpan lokal, gagal sinkron Cloud.');
    }
  };

  const handleDeleteRecord = async (record: TeacherAttendanceRecord) => {
    if (isGuru) return;
    const confirmed = await showConfirmDialog(
      'Hapus Catatan Absensi Guru?',
      `Hapus catatan absensi ${record.teacherName} pada tanggal ${record.date}?`
    );
    if (!confirmed) return;
    applyLocalRecordDelete(record.id);
    setDailyDrafts((prev) => {
      const next = { ...prev };
      delete next[record.teacherId];
      return next;
    });
    if (modalForm?.existingRecordId === record.id) {
      setModalForm(null);
    }
    try {
      await deleteCloudTeacherAttendance(record.id);
      showSuccessToast('Catatan absensi guru dihapus.');
    } catch {
      showWarningToast('Dihapus lokal, gagal hapus di Cloud.');
    }
  };

  // Manage custom non-attendance day / holiday notes
  const openHolidayModal = (targetDate?: string) => {
    if (isGuru) return;
    const useDate =
      targetDate ||
      (periodMode === 'harian'
        ? selectedDate
        : periodMode === 'bulanan'
          ? `${selectedMonth}-01`
          : currentDateString);
    const existingCustom = customHolidaysMap.get(useDate);
    const existingInfo = getNonAttendanceDayInfo(useDate, customHolidaysMap);
    setHolidayDraftDate(useDate);
    setHolidayDraftLabel(
      existingCustom?.label || (existingInfo && existingInfo.kind !== 'minggu' ? existingInfo.label : '')
    );
    setHolidayDraftCategory(existingCustom?.category || 'libur_madrasah');
    setHolidayModalOpen(true);
  };

  const handleSaveHoliday = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isGuru) return;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(holidayDraftDate)) {
      showWarningToast('Tanggal tidak valid.');
      return;
    }
    const cleanLabel = holidayDraftLabel.trim();
    if (!cleanLabel) {
      showWarningToast('Isikan keterangan hari libur atau alasan tidak ada absen.');
      return;
    }
    const nextEntry: TeacherHolidayEntry = {
      date: holidayDraftDate,
      label: cleanLabel.slice(0, 160),
      category: holidayDraftCategory,
    };
    const nextList = [
      ...customHolidays.filter((h) => h.date !== holidayDraftDate),
      nextEntry,
    ].sort((a, b) => a.date.localeCompare(b.date));

    setCustomHolidays(nextList);
    saveLocalHolidays(nextList);
    setHolidayDraftLabel('');
    try {
      await saveCloudTeacherHolidays(nextList);
      showSuccessToast(`Keterangan hari ${formatShortDateId(holidayDraftDate)} tersimpan.`);
    } catch {
      showWarningToast('Disimpan lokal, sinkronisasi Cloud gagal.');
    }
  };

  const handleDeleteHoliday = async (targetDate: string) => {
    if (isGuru) return;
    const nextList = customHolidays.filter((h) => h.date !== targetDate);
    setCustomHolidays(nextList);
    saveLocalHolidays(nextList);
    try {
      await saveCloudTeacherHolidays(nextList);
      showSuccessToast(`Keterangan khusus tanggal ${targetDate} dihapus.`);
    } catch {
      showWarningToast('Dihapus lokal, sinkronisasi Cloud gagal.');
    }
  };

  // Export Excel matching active mode
  const handleExportExcel = () => {
    const wb = XLSX.utils.book_new();

    if (periodMode === 'harian') {
      const rows = sortedTeachers.map((t, idx) => {
        const rec = recordByTeacherDate.get(`${t.id}__${selectedDate}`);
        return {
          No: idx + 1,
          Tanggal: selectedDate,
          'Nama Guru': t.name,
          'NIP / NUPTK': t.nip && t.nip !== '-' ? t.nip : '-',
          Jabatan: getTeacherRoleLabel(t),
          'Jam Masuk': rec?.timeIn || '-',
          'Jam Pulang': rec?.timeOut || '-',
          Status: rec?.status || 'BELUM DIISI',
          Keterangan: rec?.notes || '-',
        };
      });
      const ws = XLSX.utils.json_to_sheet(rows);
      XLSX.utils.book_append_sheet(wb, ws, 'Harian');
      XLSX.writeFile(wb, `Absensi_Guru_Harian_${selectedDate}.xlsx`);
      return;
    }

    if (periodMode === 'bulanan') {
      const rows = sortedTeachers.map((t, idx) => {
        const row: Record<string, string | number> = {
          No: idx + 1,
          'Nama Guru': t.name,
          'NIP / NUPTK': t.nip && t.nip !== '-' ? t.nip : '-',
          Jabatan: getTeacherRoleLabel(t),
        };
        monthlyMatrix.days.forEach((d) => {
          const rec = recordByTeacherDate.get(`${t.id}__${d.dateStr}`);
          row[String(d.dayNum)] = rec
            ? getStatusMeta(rec.status).short
            : d.nonAttInfo
              ? d.nonAttInfo.short
              : '-';
        });
        const sum = monthlyMatrix.summaryByTeacher.get(t.id) || {
          H: 0,
          T: 0,
          I: 0,
          S: 0,
          A: 0,
          D: 0,
          total: 0,
        };
        row['H'] = sum.H;
        row['T'] = sum.T;
        row['I'] = sum.I;
        row['S'] = sum.S;
        row['A'] = sum.A;
        row['D'] = sum.D;
        row['% Hadir'] =
          sum.total > 0 ? `${Math.round(((sum.H + sum.T + sum.D) / sum.total) * 100)}%` : '0%';
        return row;
      });
      const ws = XLSX.utils.json_to_sheet(rows);
      XLSX.utils.book_append_sheet(wb, ws, 'Matriks Bulanan');

      const holidaySheetRows: Array<Record<string, string | number>> = [
        ...monthlyMatrix.sundayDays.map((d) => ({
          Tanggal: d.dateStr,
          Kode: 'M',
          Keterangan: 'Hari Minggu / Ahad (Libur Pekanan)',
        })),
        ...monthlyMatrix.holidayDays.map((d) => ({
          Tanggal: d.dateStr,
          Kode: 'L',
          Keterangan: d.nonAttInfo?.label || 'Hari Libur',
        })),
      ].sort((a, b) => String(a.Tanggal).localeCompare(String(b.Tanggal)));
      if (holidaySheetRows.length > 0) {
        const wsHol = XLSX.utils.json_to_sheet(holidaySheetRows);
        XLSX.utils.book_append_sheet(wb, wsHol, 'Keterangan Libur');
      }

      XLSX.writeFile(wb, `Absensi_Guru_Bulanan_${selectedMonth}.xlsx`);
      return;
    }

    // Tahunan or Periode: sheet 1 = Rekap Per Guru, sheet 2 = Log Detail
    const summaryRows = periodSummaryRows.map((row, idx) => {
      const base: Record<string, string | number> = {
        No: idx + 1,
        'Nama Guru': row.teacher.name,
        'NIP / NUPTK': row.teacher.nip && row.teacher.nip !== '-' ? row.teacher.nip : '-',
        Jabatan: getTeacherRoleLabel(row.teacher),
      };
      if (periodMode === 'tahunan') {
        MONTH_SHORT_ID.forEach((mLabel, mIdx) => {
          const m = row.byMonth[mIdx];
          base[mLabel] = m.total > 0 ? `${m.hadir}/${m.total}` : '-';
        });
      }
      base['Hadir'] = row.counts.H;
      base['Terlambat'] = row.counts.T;
      base['Izin'] = row.counts.I;
      base['Sakit'] = row.counts.S;
      base['Alpa'] = row.counts.A;
      base['Dinas'] = row.counts.D;
      base['Total Tercatat'] = row.counts.total;
      base['% Hadir'] = `${row.pct}%`;
      return base;
    });

    const detailRows = filteredPeriodRecords.map((rec, idx) => ({
      No: idx + 1,
      Tanggal: rec.date,
      'Nama Guru': rec.teacherName,
      'NIP / NUPTK': rec.teacherNip || '-',
      Jabatan: rec.teacherRole || '-',
      'Jam Masuk': rec.timeIn || '-',
      'Jam Pulang': rec.timeOut || '-',
      Status: rec.status,
      Keterangan: rec.notes || '-',
    }));

    const wsSummary = XLSX.utils.json_to_sheet(summaryRows);
    const wsDetail = XLSX.utils.json_to_sheet(detailRows);
    XLSX.utils.book_append_sheet(wb, wsSummary, 'Rekapitulasi');
    XLSX.utils.book_append_sheet(wb, wsDetail, 'Rincian Harian');

    const suffix =
      periodMode === 'tahunan' ? `Tahunan_${selectedYear}` : `Periode_${startDate}_sd_${endDate}`;
    XLSX.writeFile(wb, `Absensi_Guru_${suffix}.xlsx`);
  };

  // Build reusable monthly matrix data for any YYYY-MM (used by UI and single/multi-month print)
  const buildMonthlyMatrixForYm = (ym: string, teacherList: Teacher[] = sortedTeachers) => {
    const [yStr, mStr] = ym.split('-');
    const yearNum = Number(yStr) || new Date().getFullYear();
    const monthNum = Number(mStr) || new Date().getMonth() + 1;
    const daysInMonth = new Date(yearNum, monthNum, 0).getDate();
    const days = Array.from({ length: daysInMonth }, (_, idx) => {
      const dayNum = idx + 1;
      const dateStr = `${yearNum}-${String(monthNum).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
      const isSunday = new Date(yearNum, monthNum - 1, dayNum).getDay() === 0;
      const nonAttInfo = getNonAttendanceDayInfo(dateStr, customHolidaysMap);
      return { dayNum, dateStr, isSunday, nonAttInfo };
    });

    const summaryByTeacher = new Map<
      string,
      { H: number; T: number; I: number; S: number; A: number; D: number; total: number }
    >();

    teacherList.forEach((t) => {
      const counts = { H: 0, T: 0, I: 0, S: 0, A: 0, D: 0, total: 0 };
      days.forEach((d) => {
        const rec = recordByTeacherDate.get(`${t.id}__${d.dateStr}`);
        if (!rec) return;
        counts.total += 1;
        if (rec.status === 'HADIR') counts.H += 1;
        else if (rec.status === 'TERLAMBAT') counts.T += 1;
        else if (rec.status === 'IZIN') counts.I += 1;
        else if (rec.status === 'SAKIT') counts.S += 1;
        else if (rec.status === 'ALPA') counts.A += 1;
        else if (rec.status === 'DINAS') counts.D += 1;
      });
      summaryByTeacher.set(t.id, counts);
    });

    const sundayDays = days.filter((d) => d.isSunday);
    const holidayDays = days.filter((d) => d.nonAttInfo && d.nonAttInfo.kind !== 'minggu');
    return { days, summaryByTeacher, yearNum, monthNum, sundayDays, holidayDays };
  };

  const handleTogglePrintSign = (checked: boolean) => {
    updatePrintAssetPrefs({ includeSign: checked });
  };

  const handleTogglePrintStamp = (checked: boolean) => {
    updatePrintAssetPrefs({ includeStamp: checked });
  };

  const handleResetPrintAssetLayout = () => {
    updatePrintAssetPrefs({
      stampX: DEFAULT_PRINT_ASSET_PREFS.stampX,
      stampY: DEFAULT_PRINT_ASSET_PREFS.stampY,
      stampSize: DEFAULT_PRINT_ASSET_PREFS.stampSize,
      signX: DEFAULT_PRINT_ASSET_PREFS.signX,
      signY: DEFAULT_PRINT_ASSET_PREFS.signY,
      signScale: DEFAULT_PRINT_ASSET_PREFS.signScale,
    });
    showSuccessToast('Posisi dan ukuran TTD & Stempel dikembalikan ke awal.');
  };

  const handleUploadSchoolAsset = async (
    field: 'customSignatureUrl' | 'customStampUrl',
    file: File | undefined
  ) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      showWarningToast('Pilih file gambar (PNG, JPG, atau WEBP).');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      showWarningToast('Ukuran gambar maksimal 8 MB.');
      return;
    }

    setUploadingAssetField(field);
    try {
      const compressedUrl = await compressStampOrSignatureFile(file, {
        maxDim: 340,
        maxChars: 165000,
      });
      const now = Date.now();
      await saveCloudSchoolAssets({ [field]: compressedUrl, updatedAt: now });
      setSharedAssets((prev) => ({
        ...(prev || { id: 'default', updatedAt: now }),
        [field]: compressedUrl,
        updatedAt: now,
      }));
      if (field === 'customSignatureUrl') {
        handleTogglePrintSign(true);
      } else {
        handleTogglePrintStamp(true);
      }
      showSuccessToast(
        field === 'customStampUrl'
          ? 'Stempel madrasah berhasil ditambahkan & tersinkron.'
          : 'TTD Kepala Madrasah berhasil ditambahkan & tersinkron.'
      );
    } catch (err) {
      console.error('[TeacherAttendance] Upload school asset error:', err);
      showWarningToast(
        err instanceof Error && err.message.includes('Ukuran')
          ? err.message
          : 'Gagal menyimpan gambar ke Cloud Firestore. Periksa koneksi internet Anda.'
      );
    } finally {
      setUploadingAssetField(null);
    }
  };

  const handleRemoveSchoolAsset = async (field: 'customSignatureUrl' | 'customStampUrl') => {
    const label = field === 'customStampUrl' ? 'Stempel Madrasah' : 'TTD Kepala Madrasah';
    const ok = await showConfirmDialog(
      `Hapus ${label}?`,
      `${label} akan dihapus dari penyimpanan bersama madrasah.`
    );
    if (!ok) return;

    try {
      const now = Date.now();
      await saveCloudSchoolAssets({ [field]: undefined, updatedAt: now });
      setSharedAssets((prev) => {
        if (!prev) return prev;
        const next = { ...prev, updatedAt: now };
        delete next[field];
        return next;
      });
      showSuccessToast(`${label} berhasil dihapus.`);
    } catch (err) {
      console.error('[TeacherAttendance] Remove school asset error:', err);
      showWarningToast(`Gagal menghapus ${label}.`);
    }
  };

  // Helper: single Kepala Madrasah signature block for all teacher attendance printouts
  const buildHeadmasterSignatureHtml = (todayFormatted: string) => {
    const stampUrl = includePrintStamp ? sharedAssets?.customStampUrl || '' : '';
    const signUrl = includePrintSign ? sharedAssets?.customSignatureUrl || '' : '';
    const signW = Math.round((190 * printAssetPrefs.signScale) / 100);
    const signH = Math.round((72 * printAssetPrefs.signScale) / 100);
    return `
      <div class="signs">
        <div class="sign-box">
          <p style="margin:0;position:relative;z-index:1;">${escapeHtml(settings.village || 'Rowosari')}, ${escapeHtml(todayFormatted)}</p>
          <p style="margin:2px 0 0 0;font-weight:700;position:relative;z-index:1;">Mengetahui, Kepala Madrasah</p>
          <div class="sign-space" style="position:relative;width:320px;height:84px;margin:4px auto;overflow:visible;">
            ${
              stampUrl
                ? `<img src="${escapeHtml(stampUrl)}" alt="Stempel Madrasah" style="position:absolute;left:${printAssetPrefs.stampX}px;top:${printAssetPrefs.stampY}px;width:${printAssetPrefs.stampSize}px;height:${printAssetPrefs.stampSize}px;object-fit:contain;opacity:0.88;mix-blend-mode:multiply;pointer-events:none;z-index:2;" />`
                : ''
            }
            ${
              signUrl
                ? `<img src="${escapeHtml(signUrl)}" alt="TTD Kepala Madrasah" style="position:absolute;left:${printAssetPrefs.signX}px;top:${printAssetPrefs.signY}px;width:${signW}px;height:${signH}px;object-fit:contain;pointer-events:none;z-index:3;" />`
                : ''
            }
          </div>
          <p style="margin:0;font-weight:800;text-decoration:underline;position:relative;z-index:1;">${escapeHtml(settings.headmaster)}</p>
          <p style="margin:2px 0 0 0;font-size:9.5px;color:#334155;position:relative;z-index:1;">NIP. ${escapeHtml(settings.headmasterNip || '-')}</p>
        </div>
      </div>
    `;
  };

  // Helper: monthly detail matrix HTML content for any YYYY-MM
  const buildMonthlyMatrixPrintBody = (
    matrix: ReturnType<typeof buildMonthlyMatrixForYm>,
    teacherList: Teacher[] = sortedTeachers
  ) => {
    const dayHeaders = matrix.days
      .map((d) => {
        const isHol = Boolean(d.nonAttInfo && d.nonAttInfo.kind !== 'minggu');
        const bgStyle = d.isSunday
          ? 'background:#991b1b;'
          : isHol
            ? 'background:#b45309;'
            : '';
        return `<th style="width:18px;padding:3px 1px;font-size:8px;${bgStyle}">${d.dayNum}</th>`;
      })
      .join('');

    const rowsHtml = teacherList
      .map((t, idx) => {
        const dayCells = matrix.days
          .map((d) => {
            const rec = recordByTeacherDate.get(`${t.id}__${d.dateStr}`);
            const meta = rec ? getStatusMeta(rec.status) : null;
            const isHol = Boolean(d.nonAttInfo && d.nonAttInfo.kind !== 'minggu');
            const bg =
              !rec && d.isSunday
                ? '#fef2f2'
                : !rec && isHol
                  ? '#fffbeb'
                  : '#ffffff';
            const textColor = meta
              ? meta.printColor
              : d.nonAttInfo
                ? d.nonAttInfo.kind === 'minggu'
                  ? '#b91c1c'
                  : '#b45309'
                : '#cbd5e1';
            const cellText = meta ? meta.short : d.nonAttInfo ? d.nonAttInfo.short : '-';
            return `<td style="text-align:center;padding:2px 1px;font-size:8px;font-weight:800;background:${bg};color:${textColor};">${cellText}</td>`;
          })
          .join('');

        const sum = matrix.summaryByTeacher.get(t.id) || {
          H: 0,
          T: 0,
          I: 0,
          S: 0,
          A: 0,
          D: 0,
          total: 0,
        };
        const pct =
          sum.total > 0 ? Math.round(((sum.H + sum.T + sum.D) / sum.total) * 100) : 0;

        return `
          <tr>
            <td style="text-align:center;font-size:8.5px;">${idx + 1}</td>
            <td style="font-size:8.5px;white-space:nowrap;">
              <strong>${escapeHtml(t.name)}</strong>
            </td>
            ${dayCells}
            <td style="text-align:center;font-weight:800;color:#047857;font-size:8.5px;">${sum.H}</td>
            <td style="text-align:center;font-weight:800;color:#b45309;font-size:8.5px;">${sum.T}</td>
            <td style="text-align:center;font-weight:800;color:#1d4ed8;font-size:8.5px;">${sum.I}</td>
            <td style="text-align:center;font-weight:800;color:#7e22ce;font-size:8.5px;">${sum.S}</td>
            <td style="text-align:center;font-weight:800;color:#b91c1c;font-size:8.5px;">${sum.A}</td>
            <td style="text-align:center;font-weight:800;color:#0e7490;font-size:8.5px;">${sum.D}</td>
            <td style="text-align:center;font-weight:800;font-size:8.5px;">${pct}%</td>
          </tr>
        `;
      })
      .join('');

    const sundayListText =
      matrix.sundayDays.length > 0
        ? `Tanggal ${matrix.sundayDays.map((d) => d.dayNum).join(', ')} — Hari Minggu / Ahad (Libur Pekanan)`
        : '';
    const holidayListHtml = matrix.holidayDays
      .map(
        (d) =>
          `<span style="display:inline-block;margin-right:12px;"><strong>Tgl ${d.dayNum}:</strong> ${escapeHtml(
            d.nonAttInfo?.label || 'Hari Libur'
          )}</span>`
      )
      .join('');

    return `
      <table>
        <thead>
          <tr>
            <th style="width:24px;">No</th>
            <th style="min-width:155px;text-align:left;">Nama Guru</th>
            ${dayHeaders}
            <th style="width:22px;">H</th>
            <th style="width:22px;">T</th>
            <th style="width:22px;">I</th>
            <th style="width:22px;">S</th>
            <th style="width:22px;">A</th>
            <th style="width:22px;">D</th>
            <th style="width:32px;">%</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
      <div style="font-size:8.5px;color:#334155;margin-top:-4px;margin-bottom:8px;border:1px solid #e2e8f0;background:#f8fafc;border-radius:4px;padding:6px 8px;line-height:1.5;">
        <div>
          <strong>Keterangan Kode:</strong> H = Hadir &bull; T = Terlambat &bull; I = Izin &bull; S = Sakit &bull; A = Alpa &bull; D = Dinas Luar &bull; <strong style="color:#b91c1c;">M = Hari Minggu</strong> &bull; <strong style="color:#b45309;">L = Hari Besar / Libur</strong>
        </div>
        ${
          sundayListText
            ? `<div style="margin-top:2px;"><strong style="color:#b91c1c;">Hari Minggu (M):</strong> ${escapeHtml(
                sundayListText
              )}</div>`
            : ''
        }
        ${
          holidayListHtml
            ? `<div style="margin-top:2px;"><strong style="color:#b45309;">Hari Besar / Libur (L):</strong> ${holidayListHtml}</div>`
            : ''
        }
      </div>
    `;
  };

  // Print Official A4 Report matching active mode (Harian / Bulanan / Tahunan / Periode)
  const handlePrintReport = () => {
    if (printTeachers.length === 0) {
      showWarningToast('Centang minimal 1 guru yang akan dicetak.');
      return;
    }

    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const todayFormatted = new Intl.DateTimeFormat('id-ID', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(new Date());

    const signatureBlock = buildHeadmasterSignatureHtml(todayFormatted);

    let orientation: 'portrait' | 'landscape' = 'portrait';
    let reportTitle = 'LAPORAN KEHADIRAN GURU';
    let periodSubtitle = '';
    let contentHtml = '';

    if (periodMode === 'harian') {
      orientation = 'portrait';
      reportTitle = 'DAFTAR HADIR HARIAN DEWAN GURU';
      periodSubtitle = `Hari / Tanggal: ${formatDateIndonesian(selectedDate)} · Tahun Ajaran ${settings.activeAcademicYear}`;

      const rowsHtml = printTeachers
        .map((t, idx) => {
          const rec = recordByTeacherDate.get(`${t.id}__${selectedDate}`);
          const meta = rec ? getStatusMeta(rec.status) : null;
          return `
            <tr>
              <td style="text-align:center;">${idx + 1}</td>
              <td>
                <div style="font-weight:700;">${escapeHtml(t.name)}</div>
                <div style="font-size:8.5px;color:#475569;font-family:monospace;">NIP/NUPTK: ${escapeHtml(
                  t.nip && t.nip !== '-' ? t.nip : '-'
                )}</div>
              </td>
              <td>${escapeHtml(getTeacherRoleLabel(t))}</td>
              <td style="text-align:center;font-family:monospace;">${escapeHtml(rec?.timeIn || '-')}</td>
              <td style="text-align:center;font-family:monospace;">${escapeHtml(rec?.timeOut || '-')}</td>
              <td style="text-align:center;font-weight:800;color:${meta ? meta.printColor : '#64748b'};">
                ${escapeHtml(meta ? meta.label.toUpperCase() : 'BELUM DIISI')}
              </td>
              <td>${escapeHtml(rec?.notes || '-')}</td>
            </tr>
          `;
        })
        .join('');

      const dailyH = printTeachers.filter(
        (t) => recordByTeacherDate.get(`${t.id}__${selectedDate}`)?.status === 'HADIR'
      ).length;
      const dailyT = printTeachers.filter(
        (t) => recordByTeacherDate.get(`${t.id}__${selectedDate}`)?.status === 'TERLAMBAT'
      ).length;
      const dailyI = printTeachers.filter(
        (t) => recordByTeacherDate.get(`${t.id}__${selectedDate}`)?.status === 'IZIN'
      ).length;
      const dailyS = printTeachers.filter(
        (t) => recordByTeacherDate.get(`${t.id}__${selectedDate}`)?.status === 'SAKIT'
      ).length;
      const dailyA = printTeachers.filter(
        (t) => recordByTeacherDate.get(`${t.id}__${selectedDate}`)?.status === 'ALPA'
      ).length;
      const dailyD = printTeachers.filter(
        (t) => recordByTeacherDate.get(`${t.id}__${selectedDate}`)?.status === 'DINAS'
      ).length;

      const dailyHolidayBanner = selectedDateNonAttInfo
        ? `<div style="background:${
            selectedDateNonAttInfo.kind === 'minggu' ? '#fef2f2' : '#fffbeb'
          };border:1px solid ${
            selectedDateNonAttInfo.kind === 'minggu' ? '#fecaca' : '#fde68a'
          };color:${
            selectedDateNonAttInfo.kind === 'minggu' ? '#991b1b' : '#92400e'
          };border-radius:6px;padding:6px 10px;margin-bottom:8px;font-size:9.5px;font-weight:700;">
            Keterangan Hari Tidak Ada Absen: ${escapeHtml(selectedDateNonAttInfo.label)}
          </div>`
        : '';

      contentHtml = `
        ${dailyHolidayBanner}
        <div class="kpi-strip">
          <div>Total Guru: <strong>${printTeachers.length}</strong></div>
          <div>Hadir: <strong style="color:#047857;">${dailyH}</strong></div>
          <div>Terlambat: <strong style="color:#b45309;">${dailyT}</strong></div>
          <div>Izin: <strong style="color:#1d4ed8;">${dailyI}</strong></div>
          <div>Sakit: <strong style="color:#7e22ce;">${dailyS}</strong></div>
          <div>Alpa: <strong style="color:#b91c1c;">${dailyA}</strong></div>
          <div>Dinas: <strong style="color:#0e7490;">${dailyD}</strong></div>
        </div>
        <table>
          <thead>
            <tr>
              <th style="width:28px;">No</th>
              <th>Nama Guru &amp; NIP/NUPTK</th>
              <th style="width:140px;">Jabatan / Tugas</th>
              <th style="width:62px;">Masuk</th>
              <th style="width:62px;">Pulang</th>
              <th style="width:88px;">Status</th>
              <th>Keterangan</th>
            </tr>
          </thead>
          <tbody>
            ${
              rowsHtml ||
              '<tr><td colspan="7" style="text-align:center;padding:12px;">Belum ada data guru.</td></tr>'
            }
          </tbody>
        </table>
      `;
    } else if (periodMode === 'bulanan') {
      orientation = 'landscape';
      reportTitle = 'REKAPITULASI DAFTAR HADIR GURU BULANAN';
      periodSubtitle = `Bulan: ${formatMonthIndonesian(selectedMonth)} · Tahun Ajaran ${settings.activeAcademicYear}`;
      const printMonthlyMatrix = buildMonthlyMatrixForYm(selectedMonth, printTeachers);
      contentHtml = buildMonthlyMatrixPrintBody(printMonthlyMatrix, printTeachers);
    } else if (periodMode === 'tahunan') {
      orientation = 'landscape';
      reportTitle = 'REKAPITULASI KEHADIRAN GURU TAHUNAN';
      periodSubtitle = `Tahun Kalender: ${selectedYear} · Tahun Ajaran ${settings.activeAcademicYear}`;

      const monthHeaders = MONTH_SHORT_ID.map(
        (m) => `<th style="width:34px;font-size:8.5px;">${m}</th>`
      ).join('');

      const printSummaryRows = periodSummaryRows.filter((row) =>
        selectedPrintTeacherIdSet.has(row.teacher.id)
      );

      const rowsHtml = printSummaryRows
        .map((row, idx) => {
          const monthCells = row.byMonth
            .map((m) => {
              const txt = m.total > 0 ? `${m.hadir}/${m.total}` : '-';
              return `<td style="text-align:center;font-family:monospace;font-size:8.5px;">${txt}</td>`;
            })
            .join('');
          return `
            <tr>
              <td style="text-align:center;">${idx + 1}</td>
              <td>
                <div style="font-weight:700;">${escapeHtml(row.teacher.name)}</div>
                <div style="font-size:8px;color:#475569;">${escapeHtml(getTeacherRoleLabel(row.teacher))}</div>
              </td>
              ${monthCells}
              <td style="text-align:center;font-weight:800;color:#047857;">${row.counts.H}</td>
              <td style="text-align:center;font-weight:800;color:#b45309;">${row.counts.T}</td>
              <td style="text-align:center;font-weight:800;color:#1d4ed8;">${row.counts.I}</td>
              <td style="text-align:center;font-weight:800;color:#7e22ce;">${row.counts.S}</td>
              <td style="text-align:center;font-weight:800;color:#b91c1c;">${row.counts.A}</td>
              <td style="text-align:center;font-weight:800;color:#0e7490;">${row.counts.D}</td>
              <td style="text-align:center;font-weight:800;">${row.pct}%</td>
            </tr>
          `;
        })
        .join('');

      const annualHolidaysHtml =
        periodHolidayNotes.length > 0
          ? `<div style="margin-top:4px;"><strong style="color:#b45309;">Hari Besar / Libur (${periodHolidayNotes.length} hari):</strong> ${periodHolidayNotes
              .map((h) => `${escapeHtml(formatShortDateId(h.date))} (${escapeHtml(h.label)})`)
              .join(' &bull; ')}</div>`
          : '';

      contentHtml = `
        <table>
          <thead>
            <tr>
              <th style="width:26px;">No</th>
              <th style="text-align:left;min-width:160px;">Nama Guru &amp; Jabatan</th>
              ${monthHeaders}
              <th style="width:28px;">H</th>
              <th style="width:28px;">T</th>
              <th style="width:28px;">I</th>
              <th style="width:28px;">S</th>
              <th style="width:28px;">A</th>
              <th style="width:28px;">D</th>
              <th style="width:38px;">%</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
        <div style="font-size:8.5px;color:#475569;margin-top:-4px;margin-bottom:8px;border:1px solid #e2e8f0;background:#f8fafc;border-radius:4px;padding:6px 8px;line-height:1.5;">
          <div>Format kolom bulanan: <strong>Jumlah Kehadiran (H+T+D) / Total Hari Tercatat</strong> (hari Minggu/Ahad &amp; hari libur dikecualikan dari hari efektif).</div>
          ${annualHolidaysHtml}
        </div>
      `;
    } else {
      orientation = 'portrait';
      reportTitle = 'LAPORAN KEHADIRAN GURU PER PERIODE';
      periodSubtitle = `Periode: ${formatDateIndonesian(startDate)} s/d ${formatDateIndonesian(endDate)}`;

      const printSummaryRows = periodSummaryRows.filter((row) =>
        selectedPrintTeacherIdSet.has(row.teacher.id)
      );
      const printPeriodRecords = filteredPeriodRecords.filter((rec) =>
        selectedPrintTeacherIdSet.has(rec.teacherId)
      );

      const summaryRowsHtml = printSummaryRows
        .map(
          (row, idx) => `
          <tr>
            <td style="text-align:center;">${idx + 1}</td>
            <td>
              <div style="font-weight:700;">${escapeHtml(row.teacher.name)}</div>
              <div style="font-size:8.5px;color:#475569;">${escapeHtml(getTeacherRoleLabel(row.teacher))}</div>
            </td>
            <td style="text-align:center;font-weight:800;color:#047857;">${row.counts.H}</td>
            <td style="text-align:center;font-weight:800;color:#b45309;">${row.counts.T}</td>
            <td style="text-align:center;font-weight:800;color:#1d4ed8;">${row.counts.I}</td>
            <td style="text-align:center;font-weight:800;color:#7e22ce;">${row.counts.S}</td>
            <td style="text-align:center;font-weight:800;color:#b91c1c;">${row.counts.A}</td>
            <td style="text-align:center;font-weight:800;color:#0e7490;">${row.counts.D}</td>
            <td style="text-align:center;font-weight:800;">${row.counts.total}</td>
            <td style="text-align:center;font-weight:800;">${row.pct}%</td>
          </tr>
        `
        )
        .join('');

      const detailLogsHtml = printPeriodRecords
        .slice(0, 120)
        .map((rec, idx) => {
          const meta = getStatusMeta(rec.status);
          return `
            <tr>
              <td style="text-align:center;">${idx + 1}</td>
              <td style="text-align:center;font-family:monospace;">${escapeHtml(rec.date)}</td>
              <td style="font-weight:700;">${escapeHtml(rec.teacherName)}</td>
              <td style="text-align:center;font-family:monospace;">${escapeHtml(rec.timeIn || '-')}</td>
              <td style="text-align:center;font-family:monospace;">${escapeHtml(rec.timeOut || '-')}</td>
              <td style="text-align:center;font-weight:800;color:${meta.printColor};">${escapeHtml(
                meta.label.toUpperCase()
              )}</td>
              <td>${escapeHtml(rec.notes || '-')}</td>
            </tr>
          `;
        })
        .join('');

      const periodHolidaysHtml =
        periodHolidayNotes.length > 0
          ? `<div style="font-size:8.5px;color:#475569;margin-bottom:8px;border:1px solid #e2e8f0;background:#f8fafc;border-radius:4px;padding:6px 8px;line-height:1.5;">
              <strong style="color:#b45309;">Keterangan Hari Libur / Hari Besar pada Periode Ini:</strong> ${periodHolidayNotes
                .map((h) => `${escapeHtml(formatShortDateId(h.date))} (${escapeHtml(h.label)})`)
                .join(' &bull; ')}
            </div>`
          : '';

      contentHtml = `
        <h4 style="margin:6px 0 4px 0;font-size:10.5px;text-transform:uppercase;">A. Rekapitulasi Per Guru</h4>
        <table>
          <thead>
            <tr>
              <th style="width:26px;">No</th>
              <th style="text-align:left;">Nama Guru &amp; Jabatan</th>
              <th style="width:32px;">H</th>
              <th style="width:32px;">T</th>
              <th style="width:32px;">I</th>
              <th style="width:32px;">S</th>
              <th style="width:32px;">A</th>
              <th style="width:32px;">D</th>
              <th style="width:42px;">Total</th>
              <th style="width:44px;">%</th>
            </tr>
          </thead>
          <tbody>${summaryRowsHtml}</tbody>
        </table>
        ${periodHolidaysHtml}

        <h4 style="margin:10px 0 4px 0;font-size:10.5px;text-transform:uppercase;">B. Rincian Log Kehadiran (${printPeriodRecords.length} Catatan)</h4>
        <table>
          <thead>
            <tr>
              <th style="width:26px;">No</th>
              <th style="width:74px;">Tanggal</th>
              <th style="text-align:left;">Nama Guru</th>
              <th style="width:52px;">Masuk</th>
              <th style="width:52px;">Pulang</th>
              <th style="width:80px;">Status</th>
              <th style="text-align:left;">Keterangan</th>
            </tr>
          </thead>
          <tbody>
            ${
              detailLogsHtml ||
              '<tr><td colspan="7" style="text-align:center;padding:10px;color:#64748b;">Belum ada catatan absensi pada rentang tanggal ini.</td></tr>'
            }
          </tbody>
        </table>
      `;
    }

    const html = `
      <!DOCTYPE html>
      <html lang="id">
        <head>
          <base href="${origin}/" />
          <meta charset="UTF-8" />
          <title>${escapeHtml(reportTitle)} - ${escapeHtml(settings.schoolName)}</title>
          <style>
            @page { size: A4 ${orientation}; margin: 10mm 1cm; }
            *, *::before, *::after {
              box-sizing: border-box;
              -webkit-print-color-adjust: exact !important;
              print-color-adjust: exact !important;
            }
            body {
              font-family: Arial, Helvetica, sans-serif;
              color: #0f172a;
              margin: 0;
              padding: 0;
              font-size: 9.8px;
              line-height: 1.35;
              background: #ffffff;
            }
            .doc-title { text-align: center; margin: 6px 0 10px 0; }
            .doc-title h3 {
              margin: 0;
              font-size: 13px;
              font-weight: 800;
              text-transform: uppercase;
              text-decoration: underline;
            }
            .doc-title p {
              margin: 3px 0 0 0;
              font-size: 9.8px;
              font-weight: 700;
              color: #047857;
            }
            .kpi-strip {
              display: grid;
              grid-template-columns: repeat(7, 1fr);
              gap: 6px;
              background: #f8fafc;
              border: 1px solid #cbd5e1;
              border-radius: 6px;
              padding: 6px 8px;
              margin-bottom: 10px;
              text-align: center;
              font-size: 9px;
            }
            .kpi-strip strong {
              display: block;
              font-size: 12px;
              margin-top: 1px;
            }
            table {
              width: 100%;
              border-collapse: collapse;
              margin-bottom: 12px;
            }
            th {
              background: #065f46;
              color: #ffffff;
              border: 1px solid #064e3b;
              padding: 5px 4px;
              font-size: 9px;
              font-weight: 800;
            }
            td {
              border: 1px solid #cbd5e1;
              padding: 4px 5px;
              vertical-align: middle;
            }
            tr:nth-child(even) td { background: #f8fafc; }
            .signs {
              display: flex;
              justify-content: flex-end;
              padding: 0 8px;
              margin-top: 16px;
              page-break-inside: avoid;
              font-size: 10px;
            }
            .sign-box { text-align: center; min-width: 300px; width: 320px; }
            .sign-space { height: 84px; width: 100%; margin: 4px 0; }
          </style>
        </head>
        <body>
          ${buildOfficialKopHtml(origin, { compact: orientation === 'landscape' })}
          <div class="doc-title">
            <h3>${escapeHtml(reportTitle)}</h3>
            <p>${escapeHtml(periodSubtitle)}</p>
          </div>
          ${contentHtml}
          ${signatureBlock}
        </body>
      </html>
    `;

    printHtmlDocument(html);
  };

  // Open 1-year monthly-detail print selector modal
  const openAnnualMonthlyPrintModal = () => {
    setAnnualPrintYear(selectedYear);
    setAnnualPrintModalOpen(true);
  };

  // Print 1 year with selected monthly breakdown sheets
  const handlePrintAnnualMonthlyDetails = () => {
    if (printTeachers.length === 0) {
      showWarningToast('Centang minimal 1 guru yang akan dicetak.');
      return;
    }

    const selectedIndices = annualPrintMonths
      .map((checked, idx) => (checked ? idx : -1))
      .filter((idx) => idx !== -1);

    if (selectedIndices.length === 0 && !annualPrintIncludeSummary) {
      showWarningToast('Centang minimal 1 bulan (atau Rekapitulasi Tahunan) untuk dicetak.');
      return;
    }

    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const todayFormatted = new Intl.DateTimeFormat('id-ID', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(new Date());

    const signatureBlock = buildHeadmasterSignatureHtml(todayFormatted);
    const pages: string[] = [];

    // Optional Cover/Summary Page: Rekapitulasi Tahunan for annualPrintYear
    if (annualPrintIncludeSummary) {
      const visibleIds = new Set(printTeachers.map((t) => t.id));
      const q = searchQuery.toLowerCase().trim();
      const yearRecords = records.filter((rec) => {
        const matchYear = rec.date.startsWith(annualPrintYear);
        const matchTeacher =
          selectedTeacherFilter === 'all' || rec.teacherId === selectedTeacherFilter;
        const matchSearch =
          !q ||
          visibleIds.has(rec.teacherId) ||
          rec.teacherName.toLowerCase().includes(q) ||
          (rec.notes || '').toLowerCase().includes(q);
        return matchYear && matchTeacher && matchSearch && visibleIds.has(rec.teacherId);
      });

      const yearSummaryRows = printTeachers.map((t) => {
        const tLogs = yearRecords.filter((r) => r.teacherId === t.id);
        const counts = {
          H: tLogs.filter((r) => r.status === 'HADIR').length,
          T: tLogs.filter((r) => r.status === 'TERLAMBAT').length,
          I: tLogs.filter((r) => r.status === 'IZIN').length,
          S: tLogs.filter((r) => r.status === 'SAKIT').length,
          A: tLogs.filter((r) => r.status === 'ALPA').length,
          D: tLogs.filter((r) => r.status === 'DINAS').length,
          total: tLogs.length,
        };
        const pct =
          counts.total > 0
            ? Math.round(((counts.H + counts.T + counts.D) / counts.total) * 100)
            : 0;
        const byMonth = Array.from({ length: 12 }, (_, moIdx) => {
          const prefix = `${annualPrintYear}-${String(moIdx + 1).padStart(2, '0')}`;
          const moLogs = tLogs.filter((r) => r.date.startsWith(prefix));
          const hadir = moLogs.filter(
            (r) => r.status === 'HADIR' || r.status === 'TERLAMBAT' || r.status === 'DINAS'
          ).length;
          return { hadir, total: moLogs.length };
        });
        return { teacher: t, counts, pct, byMonth };
      });

      const monthHeaders = MONTH_SHORT_ID.map(
        (m) => `<th style="width:34px;font-size:8.5px;">${m}</th>`
      ).join('');
      const rowsHtml = yearSummaryRows
        .map((row, idx) => {
          const monthCells = row.byMonth
            .map((m, mIdx) => {
              const txt = m.total > 0 ? `${m.hadir}/${m.total}` : '-';
              const highlight = annualPrintMonths[mIdx] ? '' : 'color:#94a3b8;';
              return `<td style="text-align:center;font-family:monospace;font-size:8.5px;${highlight}">${txt}</td>`;
            })
            .join('');
          return `
            <tr>
              <td style="text-align:center;">${idx + 1}</td>
              <td>
                <div style="font-weight:700;">${escapeHtml(row.teacher.name)}</div>
                <div style="font-size:8px;color:#475569;">${escapeHtml(getTeacherRoleLabel(row.teacher))}</div>
              </td>
              ${monthCells}
              <td style="text-align:center;font-weight:800;color:#047857;">${row.counts.H}</td>
              <td style="text-align:center;font-weight:800;color:#b45309;">${row.counts.T}</td>
              <td style="text-align:center;font-weight:800;color:#1d4ed8;">${row.counts.I}</td>
              <td style="text-align:center;font-weight:800;color:#7e22ce;">${row.counts.S}</td>
              <td style="text-align:center;font-weight:800;color:#b91c1c;">${row.counts.A}</td>
              <td style="text-align:center;font-weight:800;color:#0e7490;">${row.counts.D}</td>
              <td style="text-align:center;font-weight:800;">${row.pct}%</td>
            </tr>
          `;
        })
        .join('');

      const summaryPageBody = `
        <table>
          <thead>
            <tr>
              <th style="width:26px;">No</th>
              <th style="text-align:left;min-width:160px;">Nama Guru &amp; Jabatan</th>
              ${monthHeaders}
              <th style="width:28px;">H</th>
              <th style="width:28px;">T</th>
              <th style="width:28px;">I</th>
              <th style="width:28px;">S</th>
              <th style="width:28px;">A</th>
              <th style="width:28px;">D</th>
              <th style="width:38px;">%</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
        <div style="font-size:8.5px;color:#475569;margin-top:-4px;margin-bottom:8px;border:1px solid #e2e8f0;background:#f8fafc;border-radius:4px;padding:6px 8px;">
          Format kolom bulanan: <strong>Jumlah Kehadiran (H+T+D) / Total Hari Tercatat</strong>. Halaman berikutnya memuat rincian absensi harian untuk bulan terpilih (${selectedIndices
            .map((i) => MONTH_NAMES_ID[i])
            .join(', ')}).
        </div>
      `;

      pages.push(`
        <div class="print-page">
          ${buildOfficialKopHtml(origin, { compact: true })}
          <div class="doc-title">
            <h3>REKAPITULASI KEHADIRAN GURU TAHUNAN</h3>
            <p>Tahun Kalender: ${escapeHtml(annualPrintYear)} · Tahun Ajaran ${escapeHtml(
              settings.activeAcademicYear
            )}</p>
          </div>
          ${summaryPageBody}
          ${signatureBlock}
        </div>
      `);
    }

    // Add 1 landscape sheet per checked month
    selectedIndices.forEach((mIdx) => {
      const ym = `${annualPrintYear}-${String(mIdx + 1).padStart(2, '0')}`;
      const matrix = buildMonthlyMatrixForYm(ym, printTeachers);
      const bodyHtml = buildMonthlyMatrixPrintBody(matrix, printTeachers);
      pages.push(`
        <div class="print-page">
          ${buildOfficialKopHtml(origin, { compact: true })}
          <div class="doc-title">
            <h3>REKAPITULASI DAFTAR HADIR GURU BULANAN</h3>
            <p>Bulan: ${escapeHtml(formatMonthIndonesian(ym))} · Tahun Ajaran ${escapeHtml(
              settings.activeAcademicYear
            )}</p>
          </div>
          ${bodyHtml}
          ${signatureBlock}
        </div>
      `);
    });

    const html = `
      <!DOCTYPE html>
      <html lang="id">
        <head>
          <base href="${origin}/" />
          <meta charset="UTF-8" />
          <title>Absensi Guru Tahun ${escapeHtml(annualPrintYear)} (Rincian Bulanan) - ${escapeHtml(
            settings.schoolName
          )}</title>
          <style>
            @page { size: A4 landscape; margin: 10mm 1cm; }
            *, *::before, *::after {
              box-sizing: border-box;
              -webkit-print-color-adjust: exact !important;
              print-color-adjust: exact !important;
            }
            body {
              font-family: Arial, Helvetica, sans-serif;
              color: #0f172a;
              margin: 0;
              padding: 0;
              font-size: 9.8px;
              line-height: 1.35;
              background: #ffffff;
            }
            .print-page {
              page-break-after: always;
            }
            .print-page:last-child {
              page-break-after: auto;
            }
            .doc-title { text-align: center; margin: 6px 0 10px 0; }
            .doc-title h3 {
              margin: 0;
              font-size: 13px;
              font-weight: 800;
              text-transform: uppercase;
              text-decoration: underline;
            }
            .doc-title p {
              margin: 3px 0 0 0;
              font-size: 9.8px;
              font-weight: 700;
              color: #047857;
            }
            table {
              width: 100%;
              border-collapse: collapse;
              margin-bottom: 10px;
            }
            th {
              background: #065f46;
              color: #ffffff;
              border: 1px solid #064e3b;
              padding: 4px 3px;
              font-size: 8.8px;
              font-weight: 800;
            }
            td {
              border: 1px solid #cbd5e1;
              padding: 3.5px 4px;
              vertical-align: middle;
            }
            tr:nth-child(even) td { background: #f8fafc; }
            .signs {
              display: flex;
              justify-content: flex-end;
              padding: 0 8px;
              margin-top: 14px;
              page-break-inside: avoid;
              font-size: 10px;
            }
            .sign-box { text-align: center; min-width: 300px; width: 320px; }
            .sign-space { height: 82px; width: 100%; margin: 4px 0; }
          </style>
        </head>
        <body>
          ${pages.join('')}
        </body>
      </html>
    `;

    setAnnualPrintModalOpen(false);
    printHtmlDocument(html);
  };

  const dirtyCount = (Object.values(dailyDrafts) as DailyDraftRow[]).filter((d) => Boolean(d.dirty)).length;

  return (
    <div className="space-y-5">
      {/* Toolbar: Mode Switcher, Date Pickers, Search, Actions */}
      <div className="bg-white rounded-3xl border border-slate-200 p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-xl border border-slate-200">
              {(
                [
                  { id: 'harian', label: 'Harian' },
                  { id: 'bulanan', label: 'Bulanan' },
                  { id: 'tahunan', label: 'Tahunan' },
                  { id: 'periode', label: 'Periode' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setPeriodMode(tab.id)}
                  className={`px-3.5 py-2 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    periodMode === tab.id
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-500 ml-1">
              <Cloud className={`w-3.5 h-3.5 ${cloudSynced ? 'text-emerald-600' : 'text-amber-500'}`} />
              <span>{cloudSynced ? 'Cloud Sync' : 'Cache Lokal'}</span>
            </span>

            {loadingPeriodRange && (
              <span
                role="status"
                className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-lg ml-1"
              >
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                <span>Memuat {loadingPeriodRange}...</span>
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!isGuru && (
              <>
                <button
                  type="button"
                  onClick={() => openHolidayModal()}
                  className="px-3.5 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 font-bold text-xs flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Info className="w-4 h-4 text-amber-700" />
                  <span>Keterangan Hari Libur</span>
                </button>
                <button
                  type="button"
                  onClick={() => openManualModal()}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Input Absensi Manual</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={handleExportExcel}
              className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 font-bold text-xs flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-4 h-4 text-emerald-700" />
              <span>Export Excel</span>
            </button>

            <button
              type="button"
              onClick={() => setStampSignModalOpen(true)}
              className={`px-3.5 py-2 rounded-xl border font-bold text-xs flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                (includePrintSign && sharedAssets?.customSignatureUrl) ||
                (includePrintStamp && sharedAssets?.customStampUrl)
                  ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border-emerald-300'
                  : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-200'
              }`}
              title="Tambahkan atau atur TTD Kepala Madrasah dan Stempel saat cetak"
            >
              <Stamp className="w-4 h-4 text-emerald-700" />
              <span>TTD &amp; Stempel</span>
            </button>

            <button
              type="button"
              onClick={() => setPrintTeachersModalOpen(true)}
              className={`px-3.5 py-2 rounded-xl border font-bold text-xs flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                selectedPrintTeacherIds !== null && printTeachers.length < sortedTeachers.length
                  ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border-emerald-300'
                  : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-200'
              }`}
              title="Pilih guru siapa saja yang akan dicetak"
            >
              <Users className="w-4 h-4 text-emerald-700" />
              <span className="tabular-nums">
                Pilih Guru Cetak ({printTeachers.length}/{sortedTeachers.length})
              </span>
            </button>

            <button
              type="button"
              onClick={handlePrintReport}
              className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-950 text-white font-bold text-xs flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Printer className="w-4 h-4 text-emerald-400" />
              <span>Cetak {periodMode === 'harian' ? 'Harian' : periodMode === 'bulanan' ? 'Bulanan' : periodMode === 'tahunan' ? 'Tahunan' : 'Periode'}</span>
            </button>

            <button
              type="button"
              onClick={openAnnualMonthlyPrintModal}
              className="px-3.5 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-200 font-bold text-xs flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Printer className="w-4 h-4 text-emerald-700" />
              <span>Cetak 1 Tahun (Pilih Bulan)</span>
            </button>
          </div>
        </div>

        {quotaNotice && (
          <div
            role="alert"
            className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-900 flex items-center justify-between gap-3"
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

        {/* Date / Period & Teacher Filter Inputs */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-slate-100">
          {periodMode === 'harian' && (
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">
                Tanggal Absensi
              </label>
              <div className="relative">
                <Calendar className="w-4 h-4 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => handleChangeSelectedDate(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm font-mono font-bold bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:border-emerald-600 outline-hidden"
                />
              </div>
            </div>
          )}

          {periodMode === 'bulanan' && (
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">
                Pilih Bulan
              </label>
              <input
                type="month"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="w-full px-3.5 py-2 text-xs sm:text-sm font-mono font-bold bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:border-emerald-600 outline-hidden"
              />
            </div>
          )}

          {periodMode === 'tahunan' && (
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">
                Pilih Tahun
              </label>
              <select
                value={selectedYear}
                onChange={(e) => setSelectedYear(e.target.value)}
                className="w-full px-3.5 py-2 text-xs sm:text-sm font-mono font-bold bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:border-emerald-600 outline-hidden cursor-pointer"
              >
                {[2024, 2025, 2026, 2027, 2028, 2029, 2030].map((yr) => (
                  <option key={yr} value={String(yr)}>
                    Tahun {yr}
                  </option>
                ))}
              </select>
            </div>
          )}

          {periodMode === 'periode' && (
            <>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Dari Tanggal
                </label>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full px-3.5 py-2 text-xs sm:text-sm font-mono font-bold bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:border-emerald-600 outline-hidden"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Sampai Tanggal
                </label>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full px-3.5 py-2 text-xs sm:text-sm font-mono font-bold bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:border-emerald-600 outline-hidden"
                />
              </div>
            </>
          )}

          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">
              Filter Per Guru
            </label>
            <select
              value={selectedTeacherFilter}
              onChange={(e) => setSelectedTeacherFilter(e.target.value)}
              className="w-full px-3.5 py-2 text-xs sm:text-sm font-bold bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:border-emerald-600 outline-hidden cursor-pointer"
            >
              <option value="all">Semua Guru ({teachers.length})</option>
              {allSortedTeachers.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>

          <div className={periodMode === 'periode' ? '' : 'lg:col-span-2'}>
            <label className="block text-xs font-bold text-slate-600 mb-1">
              Cari Nama / NIP / Tugas
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
              <input
                type="text"
                placeholder="Ketik nama guru atau NIP..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm font-semibold bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:border-emerald-600 outline-hidden"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
        <div className="bg-white rounded-2xl border border-slate-200 p-3.5 text-center">
          <div className="text-[11px] font-bold text-slate-500">Total Catatan</div>
          <div className="text-xl font-black font-mono tabular-nums text-slate-900 mt-0.5">
            {overallStats.total}
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-emerald-200 p-3.5 text-center">
          <div className="text-[11px] font-bold text-emerald-700">Hadir (H)</div>
          <div className="text-xl font-black font-mono tabular-nums text-emerald-800 mt-0.5">
            {overallStats.hadir}
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-amber-200 p-3.5 text-center">
          <div className="text-[11px] font-bold text-amber-700">Terlambat (T)</div>
          <div className="text-xl font-black font-mono tabular-nums text-amber-800 mt-0.5">
            {overallStats.terlambat}
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-blue-200 p-3.5 text-center">
          <div className="text-[11px] font-bold text-blue-700">Izin (I)</div>
          <div className="text-xl font-black font-mono tabular-nums text-blue-800 mt-0.5">
            {overallStats.izin}
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-purple-200 p-3.5 text-center">
          <div className="text-[11px] font-bold text-purple-700">Sakit (S)</div>
          <div className="text-xl font-black font-mono tabular-nums text-purple-800 mt-0.5">
            {overallStats.sakit}
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-rose-200 p-3.5 text-center">
          <div className="text-[11px] font-bold text-rose-700">Alpa (A)</div>
          <div className="text-xl font-black font-mono tabular-nums text-rose-800 mt-0.5">
            {overallStats.alpa}
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-cyan-200 p-3.5 text-center col-span-2 sm:col-span-1">
          <div className="text-[11px] font-bold text-cyan-700">Dinas (D)</div>
          <div className="text-xl font-black font-mono tabular-nums text-cyan-800 mt-0.5">
            {overallStats.dinas}
          </div>
        </div>
      </div>

      {/* MODE 1: HARIAN (Interactive Manual Input Table) */}
      {periodMode === 'harian' && (
        <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm sm:text-base font-black text-slate-900">
                Pengisian Absensi Guru Harian
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {formatDateIndonesian(selectedDate)} · Klik tombol status untuk langsung menyimpan atau edit jam dan keterangan
              </p>
            </div>

            {!isGuru && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={isSavingBatch || sortedTeachers.length === 0}
                  onClick={handleMarkAllPresentToday}
                  className="px-3.5 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 font-bold text-xs flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Hadirkan Semua</span>
                </button>
                <button
                  type="button"
                  disabled={isSavingBatch || dirtyCount === 0}
                  onClick={handleSaveDailyEdits}
                  className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-950 disabled:opacity-40 text-white font-bold text-xs flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Save className="w-4 h-4 text-emerald-400" />
                  <span>
                    {isSavingBatch
                      ? 'Menyimpan...'
                      : dirtyCount > 0
                        ? `Simpan Jam/Catatan (${dirtyCount})`
                        : 'Tersimpan'}
                  </span>
                </button>
              </div>
            )}
          </div>

          {selectedDateNonAttInfo && (
            <div
              className={`px-4 sm:px-5 py-3 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs ${
                selectedDateNonAttInfo.kind === 'minggu'
                  ? 'bg-rose-50/70 text-rose-900'
                  : 'bg-amber-50/70 text-amber-950'
              }`}
            >
              <div className="flex items-center gap-2 font-bold">
                <Info className="w-4 h-4 shrink-0" />
                <span>
                  Keterangan Hari Tidak Ada Absen: {selectedDateNonAttInfo.label}
                </span>
              </div>
              {!isGuru && (
                <button
                  type="button"
                  onClick={() => openHolidayModal(selectedDate)}
                  className="text-xs font-extrabold underline hover:opacity-80 self-start sm:self-auto cursor-pointer whitespace-nowrap shrink-0"
                >
                  Ubah Keterangan Hari
                </button>
              )}
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-extrabold text-slate-600">
                  <th className="py-3 px-3 text-center w-10">No</th>
                  <th className="py-3 px-3 min-w-[200px]">Nama Guru &amp; Tugas</th>
                  <th className="py-3 px-3 min-w-[240px]">Status Kehadiran (1-Klik)</th>
                  <th className="py-3 px-3 w-28">Jam Masuk</th>
                  <th className="py-3 px-3 w-28">Jam Pulang</th>
                  <th className="py-3 px-3 min-w-[170px]">Keterangan</th>
                  {!isGuru && <th className="py-3 px-3 text-center w-16">Hapus</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {sortedTeachers.length === 0 ? (
                  <tr>
                    <td colSpan={isGuru ? 6 : 7} className="py-10 text-center text-slate-400 font-semibold">
                      Tidak ada data guru yang sesuai filter.
                    </td>
                  </tr>
                ) : (
                  sortedTeachers.map((t, idx) => {
                    const saved = recordByTeacherDate.get(`${t.id}__${selectedDate}`);
                    const draft = dailyDrafts[t.id] || {
                      status: saved?.status,
                      timeIn: saved?.timeIn || '',
                      timeOut: saved?.timeOut || '',
                      notes: saved?.notes || '',
                    };
                    const activeStatus = draft.status ?? saved?.status;

                    return (
                      <tr key={t.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-3 text-center font-mono tabular-nums font-bold text-slate-500">
                          {idx + 1}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-extrabold text-slate-900">{t.name}</div>
                          <div className="text-[11px] text-slate-500">
                            {getTeacherRoleLabel(t)} · NIP:{' '}
                            <span className="font-mono tabular-nums">
                              {t.nip && t.nip !== '-' ? t.nip : '-'}
                            </span>
                          </div>
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="flex flex-wrap items-center gap-1">
                            {STATUS_META.map((opt) => {
                              const isActive = activeStatus === opt.value;
                              return (
                                <button
                                  key={opt.value}
                                  type="button"
                                  disabled={isGuru}
                                  onClick={() => handleQuickStatusClick(t, opt.value)}
                                  title={opt.label}
                                  className={`px-2 py-1 rounded-lg border text-[11px] font-extrabold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed ${
                                    isActive
                                      ? opt.activeBtnClass
                                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                                  }`}
                                >
                                  {opt.short} · {opt.label}
                                </button>
                              );
                            })}
                          </div>
                        </td>
                        <td className="py-2.5 px-3">
                          <input
                            type="time"
                            disabled={isGuru}
                            value={draft.timeIn}
                            onChange={(e) => handleInlineFieldChange(t.id, 'timeIn', e.target.value)}
                            className="w-full px-2 py-1.5 rounded-lg border border-slate-200 bg-slate-50 font-mono tabular-nums text-xs font-bold text-slate-800 focus:bg-white focus:border-emerald-600 outline-hidden disabled:opacity-70"
                          />
                        </td>
                        <td className="py-2.5 px-3">
                          <input
                            type="time"
                            disabled={isGuru}
                            value={draft.timeOut}
                            onChange={(e) => handleInlineFieldChange(t.id, 'timeOut', e.target.value)}
                            className="w-full px-2 py-1.5 rounded-lg border border-slate-200 bg-slate-50 font-mono tabular-nums text-xs font-bold text-slate-800 focus:bg-white focus:border-emerald-600 outline-hidden disabled:opacity-70"
                          />
                        </td>
                        <td className="py-2.5 px-3">
                          <input
                            type="text"
                            disabled={isGuru}
                            placeholder="Catatan / alasan..."
                            value={draft.notes}
                            onChange={(e) => handleInlineFieldChange(t.id, 'notes', e.target.value)}
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-medium text-slate-800 focus:bg-white focus:border-emerald-600 outline-hidden disabled:opacity-70"
                          />
                        </td>
                        {!isGuru && (
                          <td className="py-2.5 px-3 text-center">
                            {saved ? (
                              <button
                                type="button"
                                onClick={() => handleDeleteRecord(saved)}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-700 hover:bg-rose-50 cursor-pointer"
                                title="Hapus catatan hari ini"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            ) : (
                              <span className="text-slate-300">-</span>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* MODE 2: BULANAN (Monthly Matrix with Click-to-Edit Cells) */}
      {periodMode === 'bulanan' && (
        <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-sm sm:text-base font-black text-slate-900">
                Matriks Absensi Guru Bulanan — {formatMonthIndonesian(selectedMonth)}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {!isGuru
                  ? 'Klik sel tanggal manapun untuk mengisi atau mengubah absensi guru secara manual'
                  : 'Rekap kehadiran harian seluruh guru dalam satu bulan'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold text-slate-600">
              <span>H: Hadir</span>
              <span>·</span>
              <span>T: Terlambat</span>
              <span>·</span>
              <span>I: Izin</span>
              <span>·</span>
              <span>S: Sakit</span>
              <span>·</span>
              <span>A: Alpa</span>
              <span>·</span>
              <span>D: Dinas</span>
              <span>·</span>
              <span className="text-rose-700">M: Minggu</span>
              <span>·</span>
              <span className="text-amber-800">L: Hari Besar / Libur</span>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-extrabold text-slate-700">
                  <th className="py-2.5 px-2.5 text-center sticky left-0 bg-slate-50 z-10 border-r border-slate-200 w-9">
                    No
                  </th>
                  <th className="py-2.5 px-3 sticky left-9 bg-slate-50 z-10 border-r border-slate-200 min-w-[180px]">
                    Nama Guru
                  </th>
                  {monthlyMatrix.days.map((d) => {
                    const isHoliday = Boolean(d.nonAttInfo && d.nonAttInfo.kind !== 'minggu');
                    const headerTone = d.isSunday
                      ? 'bg-rose-50 text-rose-700'
                      : isHoliday
                        ? 'bg-amber-50 text-amber-800'
                        : '';
                    return (
                      <th
                        key={d.dateStr}
                        onClick={() => {
                          if (!isGuru) openHolidayModal(d.dateStr);
                        }}
                        title={
                          d.nonAttInfo
                            ? `${formatShortDateId(d.dateStr)}: ${d.nonAttInfo.label}${
                                !isGuru ? ' (Klik untuk atur keterangan hari)' : ''
                              }`
                            : `${formatShortDateId(d.dateStr)}${
                                !isGuru ? ' (Klik untuk tambah keterangan libur/agenda)' : ''
                              }`
                        }
                        className={`py-2 px-1 text-center font-mono tabular-nums min-w-[28px] border-r border-slate-100 ${headerTone} ${
                          !isGuru ? 'cursor-pointer hover:bg-slate-100' : ''
                        }`}
                      >
                        <div>{d.dayNum}</div>
                        {isHoliday && (
                          <div className="text-[9px] leading-none font-black text-amber-700">L</div>
                        )}
                      </th>
                    );
                  })}
                  <th className="py-2 px-2 text-center bg-emerald-50 text-emerald-800 border-l border-slate-200">
                    H
                  </th>
                  <th className="py-2 px-2 text-center bg-amber-50 text-amber-800">T</th>
                  <th className="py-2 px-2 text-center bg-blue-50 text-blue-800">I</th>
                  <th className="py-2 px-2 text-center bg-purple-50 text-purple-800">S</th>
                  <th className="py-2 px-2 text-center bg-rose-50 text-rose-800">A</th>
                  <th className="py-2 px-2 text-center bg-cyan-50 text-cyan-800">D</th>
                  <th className="py-2 px-2 text-center bg-slate-100 text-slate-900">%</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {sortedTeachers.map((t, idx) => {
                  const sum = monthlyMatrix.summaryByTeacher.get(t.id) || {
                    H: 0,
                    T: 0,
                    I: 0,
                    S: 0,
                    A: 0,
                    D: 0,
                    total: 0,
                  };
                  const pct =
                    sum.total > 0 ? Math.round(((sum.H + sum.T + sum.D) / sum.total) * 100) : 0;

                  return (
                    <tr key={t.id} className="hover:bg-slate-50/70">
                      <td className="py-2 px-2.5 text-center font-mono tabular-nums font-bold text-slate-500 sticky left-0 bg-white z-10 border-r border-slate-200">
                        {idx + 1}
                      </td>
                      <td className="py-2 px-3 sticky left-9 bg-white z-10 border-r border-slate-200">
                        <div className="font-bold text-slate-900 truncate max-w-[190px]">
                          {t.name}
                        </div>
                        <div className="text-[10px] text-slate-500 truncate max-w-[190px]">
                          {getTeacherRoleLabel(t)}
                        </div>
                      </td>
                      {monthlyMatrix.days.map((d) => {
                        const rec = recordByTeacherDate.get(`${t.id}__${d.dateStr}`);
                        const meta = rec ? getStatusMeta(rec.status) : null;
                        const isHoliday = Boolean(d.nonAttInfo && d.nonAttInfo.kind !== 'minggu');
                        const cellBg =
                          !rec && d.isSunday
                            ? 'bg-rose-50/50'
                            : !rec && isHoliday
                              ? 'bg-amber-50/60'
                              : '';
                        const emptyBtnClass = d.nonAttInfo
                          ? d.nonAttInfo.kind === 'minggu'
                            ? 'bg-rose-50/90 text-rose-700 border-rose-200 hover:bg-rose-100'
                            : 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
                          : 'border-transparent text-slate-300 hover:bg-slate-100 hover:text-slate-600';
                        const cellLabel = meta
                          ? meta.short
                          : d.nonAttInfo
                            ? d.nonAttInfo.short
                            : '·';
                        const cellTitle = rec
                          ? `${t.name} (${d.dateStr}): ${meta?.label}${
                              rec.timeIn ? ` • ${rec.timeIn}` : ''
                            }`
                          : d.nonAttInfo
                            ? `${formatShortDateId(d.dateStr)} — ${d.nonAttInfo.label}`
                            : `Isi absensi ${t.name} (${d.dateStr})`;

                        return (
                          <td
                            key={d.dateStr}
                            className={`p-0.5 text-center border-r border-slate-100 ${cellBg}`}
                          >
                            <button
                              type="button"
                              disabled={isGuru}
                              onClick={() => openManualModal(t, d.dateStr)}
                              title={cellTitle}
                              className={`w-6 h-6 rounded-md text-[10px] font-black border transition-colors cursor-pointer disabled:cursor-default ${
                                meta ? meta.cellClass : emptyBtnClass
                              }`}
                            >
                              {cellLabel}
                            </button>
                          </td>
                        );
                      })}
                      <td className="py-2 px-2 text-center font-mono tabular-nums font-black text-emerald-800 border-l border-slate-200">
                        {sum.H}
                      </td>
                      <td className="py-2 px-2 text-center font-mono tabular-nums font-black text-amber-800">
                        {sum.T}
                      </td>
                      <td className="py-2 px-2 text-center font-mono tabular-nums font-black text-blue-800">
                        {sum.I}
                      </td>
                      <td className="py-2 px-2 text-center font-mono tabular-nums font-black text-purple-800">
                        {sum.S}
                      </td>
                      <td className="py-2 px-2 text-center font-mono tabular-nums font-black text-rose-800">
                        {sum.A}
                      </td>
                      <td className="py-2 px-2 text-center font-mono tabular-nums font-black text-cyan-800">
                        {sum.D}
                      </td>
                      <td className="py-2 px-2 text-center font-mono tabular-nums font-black text-slate-900">
                        {pct}%
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Keterangan Hari Tidak Ada Absen Bulan Ini */}
          <div className="p-4 sm:p-5 border-t border-slate-200 bg-slate-50/70 space-y-2.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <h4 className="text-xs font-extrabold text-slate-800 flex items-center gap-1.5">
                <Info className="w-4 h-4 text-slate-600" />
                <span>
                  Keterangan Hari Tidak Ada Absen — {formatMonthIndonesian(selectedMonth)}
                </span>
              </h4>
              {!isGuru && (
                <button
                  type="button"
                  onClick={() => openHolidayModal()}
                  className="text-xs font-bold text-emerald-700 hover:text-emerald-800 underline self-start sm:self-auto cursor-pointer whitespace-nowrap shrink-0"
                >
                  + Tambah / Ubah Keterangan Hari
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div className="bg-white rounded-2xl border border-slate-200 p-3.5">
                <div className="font-extrabold text-rose-800 mb-1">
                  M · Hari Minggu / Ahad ({monthlyMatrix.sundayDays.length} hari)
                </div>
                <p className="text-slate-600 leading-relaxed font-mono tabular-nums">
                  {monthlyMatrix.sundayDays.length > 0
                    ? `Tanggal ${monthlyMatrix.sundayDays.map((d) => d.dayNum).join(', ')} — Libur pekanan rutin setiap hari Ahad/Minggu.`
                    : 'Tidak ada hari Minggu.'}
                </p>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 p-3.5">
                <div className="font-extrabold text-amber-900 mb-1">
                  L · Hari Besar / Libur &amp; Agenda Khusus ({monthlyMatrix.holidayDays.length} hari)
                </div>
                {monthlyMatrix.holidayDays.length === 0 ? (
                  <p className="text-slate-500">
                    Tidak ada hari besar nasional atau libur khusus tercatat pada bulan ini.
                  </p>
                ) : (
                  <ul className="space-y-1 text-slate-700">
                    {monthlyMatrix.holidayDays.map((d) => (
                      <li key={d.dateStr} className="flex items-start justify-between gap-2">
                        <span>
                          <span className="font-mono font-bold text-slate-900">
                            Tgl {d.dayNum}:
                          </span>{' '}
                          {d.nonAttInfo?.label}
                        </span>
                        {!isGuru && d.nonAttInfo?.isCustom && (
                          <button
                            type="button"
                            onClick={() => handleDeleteHoliday(d.dateStr)}
                            className="text-[11px] font-bold text-rose-600 hover:underline shrink-0 cursor-pointer"
                          >
                            Hapus
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODE 3 & 4: TAHUNAN & PERIODE */}
      {(periodMode === 'tahunan' || periodMode === 'periode') && (
        <div className="space-y-5">
          <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm sm:text-base font-black text-slate-900">
                  {periodMode === 'tahunan'
                    ? `Rekapitulasi Kehadiran Guru Tahun ${selectedYear}`
                    : `Rekapitulasi Kehadiran Guru Periode ${startDate} s/d ${endDate}`}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Ringkasan statistik kehadiran setiap guru berdasarkan log absensi manual
                </p>
              </div>

              {periodMode === 'tahunan' && (
                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-xl border border-slate-200">
                    {(
                      [
                        { id: 'rekap', label: 'Rekapitulasi' },
                        { id: 'matriks_bulan', label: 'Per Bulan (Jan–Des)' },
                        { id: 'log', label: 'Rincian Log' },
                      ] as const
                    ).map((sub) => (
                      <button
                        key={sub.id}
                        type="button"
                        onClick={() => setAnnualViewMode(sub.id)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer ${
                          annualViewMode === sub.id
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {sub.label}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={openAnnualMonthlyPrintModal}
                    className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-950 text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Cetak Rincian Bulan</span>
                  </button>
                </div>
              )}
            </div>

            {/* Annual Monthly Grid */}
            {periodMode === 'tahunan' && annualViewMode === 'matriks_bulan' && (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-extrabold text-slate-600">
                      <th className="py-3 px-3 text-center w-10">No</th>
                      <th className="py-3 px-3 min-w-[180px]">Nama Guru</th>
                      {MONTH_SHORT_ID.map((m) => (
                        <th key={m} className="py-3 px-2 text-center">
                          {m}
                        </th>
                      ))}
                      <th className="py-3 px-3 text-center bg-slate-100">%</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {periodSummaryRows.map((row, idx) => (
                      <tr key={row.teacher.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-3 text-center font-mono tabular-nums font-bold text-slate-500">
                          {idx + 1}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-bold text-slate-900">{row.teacher.name}</div>
                          <div className="text-[11px] text-slate-500">
                            {getTeacherRoleLabel(row.teacher)}
                          </div>
                        </td>
                        {row.byMonth.map((m, mIdx) => (
                          <td
                            key={mIdx}
                            className="py-2.5 px-2 text-center font-mono tabular-nums text-[11px] font-bold text-slate-700"
                          >
                            {m.total > 0 ? `${m.hadir}/${m.total}` : <span className="text-slate-300">-</span>}
                          </td>
                        ))}
                        <td className="py-2.5 px-3 text-center font-mono tabular-nums font-black text-emerald-800 bg-slate-50">
                          {row.pct}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* Rekap Per Guru Table (Tahunan rekap & Periode) */}
            {(periodMode === 'periode' || (periodMode === 'tahunan' && annualViewMode === 'rekap')) && (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-extrabold text-slate-600">
                      <th className="py-3 px-3 text-center w-10">No</th>
                      <th className="py-3 px-3 min-w-[200px]">Nama Guru &amp; Jabatan</th>
                      <th className="py-3 px-3 text-center text-emerald-800">Hadir</th>
                      <th className="py-3 px-3 text-center text-amber-800">Terlambat</th>
                      <th className="py-3 px-3 text-center text-blue-800">Izin</th>
                      <th className="py-3 px-3 text-center text-purple-800">Sakit</th>
                      <th className="py-3 px-3 text-center text-rose-800">Alpa</th>
                      <th className="py-3 px-3 text-center text-cyan-800">Dinas</th>
                      <th className="py-3 px-3 text-center">Total Hari</th>
                      <th className="py-3 px-3 text-center">% Hadir</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {periodSummaryRows.map((row, idx) => (
                      <tr key={row.teacher.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-3 text-center font-mono tabular-nums font-bold text-slate-500">
                          {idx + 1}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-extrabold text-slate-900">{row.teacher.name}</div>
                          <div className="text-[11px] text-slate-500">
                            {getTeacherRoleLabel(row.teacher)} · NIP:{' '}
                            <span className="font-mono tabular-nums">
                              {row.teacher.nip && row.teacher.nip !== '-' ? row.teacher.nip : '-'}
                            </span>
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-center font-mono tabular-nums font-black text-emerald-800">
                          {row.counts.H}
                        </td>
                        <td className="py-2.5 px-3 text-center font-mono tabular-nums font-black text-amber-800">
                          {row.counts.T}
                        </td>
                        <td className="py-2.5 px-3 text-center font-mono tabular-nums font-black text-blue-800">
                          {row.counts.I}
                        </td>
                        <td className="py-2.5 px-3 text-center font-mono tabular-nums font-black text-purple-800">
                          {row.counts.S}
                        </td>
                        <td className="py-2.5 px-3 text-center font-mono tabular-nums font-black text-rose-800">
                          {row.counts.A}
                        </td>
                        <td className="py-2.5 px-3 text-center font-mono tabular-nums font-black text-cyan-800">
                          {row.counts.D}
                        </td>
                        <td className="py-2.5 px-3 text-center font-mono tabular-nums font-bold text-slate-700">
                          {row.counts.total}
                        </td>
                        <td className="py-2.5 px-3 text-center font-mono tabular-nums font-black text-slate-900">
                          {row.pct}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* Rincian Log (shown in Periode mode or Tahunan -> Rincian Log) */}
            {(periodMode === 'periode' || (periodMode === 'tahunan' && annualViewMode === 'log')) && (
              <div className="border-t border-slate-200">
                <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                  <span className="text-xs font-extrabold text-slate-700">
                    Rincian Catatan Kehadiran ({filteredPeriodRecords.length} Log)
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-50/70 border-b border-slate-200 text-[11px] font-extrabold text-slate-600">
                        <th className="py-2.5 px-3 text-center w-10">No</th>
                        <th className="py-2.5 px-3 w-28">Tanggal</th>
                        <th className="py-2.5 px-3 min-w-[180px]">Nama Guru</th>
                        <th className="py-2.5 px-3 text-center w-24">Masuk</th>
                        <th className="py-2.5 px-3 text-center w-24">Pulang</th>
                        <th className="py-2.5 px-3 text-center w-28">Status</th>
                        <th className="py-2.5 px-3 min-w-[160px]">Keterangan</th>
                        {!isGuru && <th className="py-2.5 px-3 text-center w-20">Aksi</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {filteredPeriodRecords.length === 0 ? (
                        <tr>
                          <td
                            colSpan={isGuru ? 7 : 8}
                            className="py-10 text-center text-slate-400 font-semibold"
                          >
                            Belum ada log absensi guru pada periode ini.
                          </td>
                        </tr>
                      ) : (
                        filteredPeriodRecords.slice(0, 200).map((rec, idx) => {
                          const meta = getStatusMeta(rec.status);
                          const teacherObj = teachers.find((t) => t.id === rec.teacherId);
                          return (
                            <tr key={rec.id} className="hover:bg-slate-50/70">
                              <td className="py-2.5 px-3 text-center font-mono tabular-nums font-bold text-slate-500">
                                {idx + 1}
                              </td>
                              <td className="py-2.5 px-3 font-mono tabular-nums font-bold text-slate-800">
                                {rec.date}
                              </td>
                              <td className="py-2.5 px-3">
                                <div className="font-bold text-slate-900">{rec.teacherName}</div>
                                <div className="text-[11px] text-slate-500">
                                  {rec.teacherRole || '-'}
                                </div>
                              </td>
                              <td className="py-2.5 px-3 text-center font-mono tabular-nums text-slate-700">
                                {rec.timeIn || '-'}
                              </td>
                              <td className="py-2.5 px-3 text-center font-mono tabular-nums text-slate-700">
                                {rec.timeOut || '-'}
                              </td>
                              <td className="py-2.5 px-3 text-center">
                                <span
                                  className={`inline-block px-2 py-0.5 rounded-md border text-[11px] font-extrabold ${meta.badgeClass}`}
                                >
                                  {meta.label}
                                </span>
                              </td>
                              <td className="py-2.5 px-3 text-slate-600">{rec.notes || '-'}</td>
                              {!isGuru && (
                                <td className="py-2.5 px-3 text-center">
                                  <div className="inline-flex items-center gap-1">
                                    {teacherObj && (
                                      <button
                                        type="button"
                                        onClick={() => openManualModal(teacherObj, rec.date)}
                                        className="p-1.5 rounded-lg text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 cursor-pointer"
                                        title="Edit"
                                      >
                                        <Edit2 className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteRecord(rec)}
                                      className="p-1.5 rounded-lg text-slate-500 hover:text-rose-700 hover:bg-rose-50 cursor-pointer"
                                      title="Hapus"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </td>
                              )}
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Keterangan Hari Libur / Tidak Ada Absen pada Tahun / Periode */}
            <div className="p-4 sm:p-5 border-t border-slate-200 bg-slate-50/70 space-y-2 text-xs">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <span className="font-extrabold text-slate-800 flex items-center gap-1.5">
                  <Info className="w-4 h-4 text-amber-700" />
                  <span>
                    Keterangan Hari Tidak Ada Absen (Hari Minggu rutin &amp; {periodHolidayNotes.length} Hari Besar / Libur)
                  </span>
                </span>
                {!isGuru && (
                  <button
                    type="button"
                    onClick={() => openHolidayModal()}
                    className="font-bold text-emerald-700 hover:underline self-start sm:self-auto cursor-pointer whitespace-nowrap shrink-0"
                  >
                    + Tambah / Ubah Keterangan Hari
                  </button>
                )}
              </div>
              {periodHolidayNotes.length > 0 && (
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-slate-700">
                  {periodHolidayNotes.map((h) => (
                    <span key={h.date}>
                      <span className="font-mono font-bold text-slate-900">
                        {formatShortDateId(h.date)}:
                      </span>{' '}
                      {h.label}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal: Input / Edit Absensi Guru Manual */}
      {modalForm && !isGuru && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs"
          onClick={() => setModalForm(null)}
        >
          <div
            className="bg-white rounded-3xl shadow-2xl max-w-lg w-full overflow-hidden border border-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-slate-900 text-white p-5 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <UserCheck className="w-5 h-5 text-emerald-400" />
                <h3 className="font-black text-sm uppercase tracking-wider">
                  Input Absensi Guru Manual
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setModalForm(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveModal} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Nama Guru *
                  </label>
                  <select
                    value={modalForm.teacherId}
                    onChange={(e) => {
                      const tid = e.target.value;
                      const existing = recordByTeacherDate.get(`${tid}__${modalForm.date}`);
                      setModalForm({
                        ...modalForm,
                        teacherId: tid,
                        status: existing?.status || modalForm.status,
                        timeIn: existing?.timeIn ?? modalForm.timeIn,
                        timeOut: existing?.timeOut ?? modalForm.timeOut,
                        notes: existing?.notes ?? modalForm.notes,
                        existingRecordId: existing?.id,
                      });
                    }}
                    className="w-full px-3 py-2 text-xs sm:text-sm font-bold border border-slate-200 rounded-xl bg-white focus:border-emerald-600 outline-hidden cursor-pointer"
                  >
                    {allSortedTeachers.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Tanggal *
                  </label>
                  <input
                    type="date"
                    required
                    value={modalForm.date}
                    onChange={(e) => {
                      const nextDate = e.target.value;
                      const existing = recordByTeacherDate.get(`${modalForm.teacherId}__${nextDate}`);
                      setModalForm({
                        ...modalForm,
                        date: nextDate,
                        status: existing?.status || modalForm.status,
                        timeIn: existing?.timeIn ?? modalForm.timeIn,
                        timeOut: existing?.timeOut ?? modalForm.timeOut,
                        notes: existing?.notes ?? modalForm.notes,
                        existingRecordId: existing?.id,
                      });
                    }}
                    className="w-full px-3 py-2 text-xs sm:text-sm font-mono font-bold border border-slate-200 rounded-xl bg-slate-50 focus:bg-white focus:border-emerald-600 outline-hidden"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Status Kehadiran *
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {STATUS_META.map((opt) => {
                    const isSelected = modalForm.status === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setModalForm({ ...modalForm, status: opt.value })}
                        className={`py-2 px-2.5 rounded-xl border text-xs font-extrabold transition-colors cursor-pointer ${
                          isSelected
                            ? opt.activeBtnClass
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {opt.short} · {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Jam Masuk
                  </label>
                  <input
                    type="time"
                    value={modalForm.timeIn}
                    onChange={(e) => setModalForm({ ...modalForm, timeIn: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono font-bold border border-slate-200 rounded-xl bg-slate-50 focus:bg-white focus:border-emerald-600 outline-hidden"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Jam Pulang
                  </label>
                  <input
                    type="time"
                    value={modalForm.timeOut}
                    onChange={(e) => setModalForm({ ...modalForm, timeOut: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono font-bold border border-slate-200 rounded-xl bg-slate-50 focus:bg-white focus:border-emerald-600 outline-hidden"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Keterangan / Catatan
                </label>
                <input
                  type="text"
                  placeholder="Contoh: Rapat KKM, Sakit demam, Izin urusan keluarga..."
                  value={modalForm.notes}
                  onChange={(e) => setModalForm({ ...modalForm, notes: e.target.value })}
                  className="w-full px-3 py-2 text-sm font-medium border border-slate-200 rounded-xl bg-slate-50 focus:bg-white focus:border-emerald-600 outline-hidden"
                />
              </div>

              <div className="pt-4 border-t border-slate-200 flex items-center justify-between gap-2">
                {modalForm.existingRecordId ? (
                  <button
                    type="button"
                    onClick={() => {
                      const target = records.find((r) => r.id === modalForm.existingRecordId);
                      if (target) handleDeleteRecord(target);
                    }}
                    className="px-3.5 py-2 rounded-xl border border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Hapus Log</span>
                  </button>
                ) : (
                  <span />
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setModalForm(null)}
                    className="px-4 py-2 rounded-xl border border-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                  >
                    Simpan Absensi
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Kelola Keterangan Hari Libur / Tidak Ada Absen */}
      {holidayModalOpen && !isGuru && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs"
          onClick={() => setHolidayModalOpen(false)}
        >
          <div
            className="bg-white rounded-3xl shadow-2xl max-w-lg w-full overflow-hidden border border-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-slate-900 text-white p-5 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Info className="w-5 h-5 text-amber-400" />
                <h3 className="font-black text-sm uppercase tracking-wider">
                  Keterangan Hari Libur &amp; Agenda Khusus
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setHolidayModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-5 max-h-[82vh] overflow-y-auto">
              <form onSubmit={handleSaveHoliday} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Tanggal *
                    </label>
                    <input
                      type="date"
                      required
                      value={holidayDraftDate}
                      onChange={(e) => {
                        const d = e.target.value;
                        setHolidayDraftDate(d);
                        const existing = customHolidaysMap.get(d);
                        if (existing) {
                          setHolidayDraftLabel(existing.label);
                          setHolidayDraftCategory(existing.category || 'libur_madrasah');
                        }
                      }}
                      className="w-full px-3 py-2 text-xs sm:text-sm font-mono font-bold border border-slate-200 rounded-xl bg-slate-50 focus:bg-white focus:border-emerald-600 outline-hidden"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Jenis Keterangan
                    </label>
                    <select
                      value={holidayDraftCategory}
                      onChange={(e) =>
                        setHolidayDraftCategory(
                          e.target.value as NonNullable<TeacherHolidayEntry['category']>
                        )
                      }
                      className="w-full px-3 py-2 text-xs sm:text-sm font-bold border border-slate-200 rounded-xl bg-white focus:border-emerald-600 outline-hidden cursor-pointer"
                    >
                      <option value="libur_madrasah">Libur Madrasah / Semester</option>
                      <option value="hari_besar">Hari Besar Nasional / Keagamaan</option>
                      <option value="cuti_bersama">Cuti Bersama</option>
                      <option value="agenda_khusus">Agenda Khusus / Rapat</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Keterangan Tidak Ada Absen *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Contoh: Libur Awal Ramadhan, Rapat Kerja Guru, Pembagian Raport..."
                    value={holidayDraftLabel}
                    onChange={(e) => setHolidayDraftLabel(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-medium border border-slate-200 rounded-xl bg-slate-50 focus:bg-white focus:border-emerald-600 outline-hidden"
                  />
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                  >
                    Simpan Keterangan
                  </button>
                </div>
              </form>

              <div className="pt-4 border-t border-slate-200 space-y-2">
                <h4 className="text-xs font-extrabold text-slate-800">
                  Daftar Keterangan Tambahan Madrasah ({customHolidays.length})
                </h4>
                {customHolidays.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Hari Minggu &amp; Hari Besar Nasional 2026 sudah otomatis ditandai. Tambahkan catatan di atas jika ada libur semester atau agenda khusus lainnya.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                    {customHolidays.map((item) => (
                      <div
                        key={item.date}
                        className="px-3 py-2 bg-white flex items-center justify-between gap-2 text-xs"
                      >
                        <div>
                          <span className="font-mono font-bold text-slate-900">
                            {item.date}
                          </span>
                          <span className="text-slate-400 mx-1.5">·</span>
                          <span className="font-semibold text-slate-700">{item.label}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteHoliday(item.date)}
                          className="p-1 text-slate-400 hover:text-rose-700 cursor-pointer"
                          title="Hapus"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Cetak 1 Tahun Rincian Bulanan (Centang Bulan) */}
      {annualPrintModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs"
          onClick={() => setAnnualPrintModalOpen(false)}
        >
          <div
            className="bg-white rounded-3xl shadow-2xl max-w-xl w-full overflow-hidden border border-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-slate-900 text-white p-5 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Printer className="w-5 h-5 text-emerald-400" />
                <h3 className="font-black text-sm uppercase tracking-wider">
                  Cetak 1 Tahun (Rincian Bulanan)
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setAnnualPrintModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4 max-h-[82vh] overflow-y-auto">
              {loadingPeriodRange && (
                <div
                  role="status"
                  className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-bold text-emerald-900 flex items-center gap-2"
                >
                  <Loader2 className="w-4 h-4 animate-spin text-emerald-600 shrink-0" />
                  <span>Memuat data absensi guru {loadingPeriodRange} dari cloud...</span>
                </div>
              )}

              {quotaNotice && (
                <div
                  role="alert"
                  className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-900"
                >
                  {quotaNotice}
                </div>
              )}

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Tahun Kalender
                  </label>
                  <select
                    value={annualPrintYear}
                    onChange={(e) => setAnnualPrintYear(e.target.value)}
                    className="px-3.5 py-2 text-xs sm:text-sm font-mono font-bold border border-slate-200 rounded-xl bg-slate-50 focus:bg-white focus:border-emerald-600 outline-hidden cursor-pointer"
                  >
                    {[2024, 2025, 2026, 2027, 2028, 2029, 2030].map((yr) => (
                      <option key={yr} value={String(yr)}>
                        Tahun {yr}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setAnnualPrintMonths(Array.from({ length: 12 }, () => true))}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-[11px] font-bold cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Pilih Semua
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setAnnualPrintMonths(Array.from({ length: 12 }, (_, idx) => idx < 11))
                    }
                    className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-[11px] font-bold cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Jan–Nov
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setAnnualPrintMonths(Array.from({ length: 12 }, (_, idx) => idx < 6))
                    }
                    className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-[11px] font-bold cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Jan–Jun
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setAnnualPrintMonths(Array.from({ length: 12 }, (_, idx) => idx >= 6))
                    }
                    className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-[11px] font-bold cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Jul–Des
                  </button>
                  <button
                    type="button"
                    onClick={() => setAnnualPrintMonths(Array.from({ length: 12 }, () => false))}
                    className="px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-bold cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Kosongkan
                  </button>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-extrabold text-slate-800">
                    Centang Bulan yang Akan Dicetak
                  </span>
                  <span className="text-xs font-mono tabular-nums font-bold text-emerald-700">
                    {annualPrintMonths.filter(Boolean).length} / 12 bulan dipilih
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {MONTH_NAMES_ID.map((mName, mIdx) => {
                    const prefix = `${annualPrintYear}-${String(mIdx + 1).padStart(2, '0')}`;
                    const monthLogCount = records.filter((r) => r.date.startsWith(prefix)).length;
                    const checked = annualPrintMonths[mIdx];
                    return (
                      <label
                        key={prefix}
                        className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl border text-xs cursor-pointer transition-colors ${
                          checked
                            ? 'bg-emerald-50/70 border-emerald-300 text-slate-900'
                            : 'bg-slate-50 border-slate-200 text-slate-500 hover:bg-slate-100'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            const isChecked = e.target.checked;
                            setAnnualPrintMonths((prev) =>
                              prev.map((val, i) => (i === mIdx ? isChecked : val))
                            );
                          }}
                          className="w-4 h-4 accent-emerald-600 rounded cursor-pointer shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="font-extrabold truncate">{mName}</div>
                          <div className="text-[10px] font-mono tabular-nums text-slate-500">
                            {monthLogCount > 0 ? `${monthLogCount} catatan` : 'Kosong'}
                          </div>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Teacher Multi-Select inside 1-Year Modal */}
              <div className="pt-2 border-t border-slate-100">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <div>
                    <span className="text-xs font-extrabold text-slate-800">
                      Centang Guru yang Akan Dicetak
                    </span>
                    <span className="ml-2 text-xs font-mono tabular-nums font-bold text-emerald-700">
                      {printTeachers.length} / {sortedTeachers.length} guru
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={selectAllPrintTeachers}
                      className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-[11px] font-bold cursor-pointer whitespace-nowrap shrink-0"
                    >
                      Pilih Semua
                    </button>
                    <button
                      type="button"
                      onClick={clearAllPrintTeachers}
                      className="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-bold cursor-pointer whitespace-nowrap shrink-0"
                    >
                      Kosongkan
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-44 overflow-y-auto pr-1">
                  {sortedTeachers.map((t) => {
                    const checked = selectedPrintTeacherIdSet.has(t.id);
                    return (
                      <label
                        key={t.id}
                        className={`flex items-center gap-2 px-2.5 py-2 rounded-xl border text-xs cursor-pointer transition-colors ${
                          checked
                            ? 'bg-emerald-50/70 border-emerald-300 text-slate-900'
                            : 'bg-slate-50 border-slate-200 text-slate-500 hover:bg-slate-100'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => togglePrintTeacher(t.id)}
                          className="w-4 h-4 accent-emerald-600 rounded cursor-pointer shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="font-bold truncate">{t.name}</div>
                          <div className="text-[10px] text-slate-500 truncate">
                            {getTeacherRoleLabel(t)}
                          </div>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>

              <label className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={annualPrintIncludeSummary}
                  onChange={(e) => setAnnualPrintIncludeSummary(e.target.checked)}
                  className="w-4 h-4 accent-emerald-600 rounded cursor-pointer shrink-0"
                />
                <span>Sertakan halaman Rekapitulasi Tahunan (Jan–Des) di halaman pertama</span>
              </label>

              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-slate-800">
                    Opsi TTD Kepala &amp; Stempel Madrasah
                  </span>
                  <button
                    type="button"
                    onClick={() => setStampSignModalOpen(true)}
                    className="text-[11px] font-bold text-emerald-700 hover:text-emerald-800 underline cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Unggah / Atur Gambar
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <label className="flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includePrintSign}
                      onChange={(e) => handleTogglePrintSign(e.target.checked)}
                      className="w-4 h-4 accent-emerald-600 rounded cursor-pointer shrink-0"
                    />
                    <span className="truncate">
                      TTD Kepala {sharedAssets?.customSignatureUrl ? '(Siap)' : '(Belum Diunggah)'}
                    </span>
                  </label>
                  <label className="flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includePrintStamp}
                      onChange={(e) => handleTogglePrintStamp(e.target.checked)}
                      className="w-4 h-4 accent-emerald-600 rounded cursor-pointer shrink-0"
                    />
                    <span className="truncate">
                      Stempel Madrasah {sharedAssets?.customStampUrl ? '(Siap)' : '(Belum Diunggah)'}
                    </span>
                  </label>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAnnualPrintModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={handlePrintAnnualMonthlyDetails}
                  disabled={Boolean(loadingPeriodRange)}
                  className="px-5 py-2 rounded-xl bg-slate-900 hover:bg-slate-950 disabled:opacity-60 disabled:cursor-wait text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                >
                  {loadingPeriodRange ? (
                    <Loader2 className="w-4 h-4 animate-spin text-emerald-400" />
                  ) : (
                    <Printer className="w-4 h-4 text-emerald-400" />
                  )}
                  <span className="tabular-nums">
                    {loadingPeriodRange
                      ? 'Memuat Data...'
                      : `Cetak (${annualPrintMonths.filter(Boolean).length} Bulan · ${printTeachers.length} Guru)`}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Pilih Guru yang Akan Dicetak */}
      {printTeachersModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs"
          onClick={() => setPrintTeachersModalOpen(false)}
        >
          <div
            className="bg-white rounded-3xl shadow-2xl max-w-xl w-full overflow-hidden border border-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-slate-900 text-white p-5 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Users className="w-5 h-5 text-emerald-400" />
                <h3 className="font-black text-sm uppercase tracking-wider">
                  Pilih Guru yang Akan Dicetak
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPrintTeachersModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4 max-h-[82vh] overflow-y-auto">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs text-slate-600">
                  Berlaku untuk cetak{' '}
                  <strong className="text-slate-900">
                    Harian, Bulanan, Tahunan, Periode
                  </strong>
                  , &amp; <strong className="text-slate-900">1 Tahun</strong>.
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={selectAllPrintTeachers}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-[11px] font-bold cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Pilih Semua
                  </button>
                  <button
                    type="button"
                    onClick={clearAllPrintTeachers}
                    className="px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-bold cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Kosongkan
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between text-xs font-bold text-slate-700">
                <span>Daftar Dewan Guru</span>
                <span className="font-mono tabular-nums text-emerald-700">
                  {printTeachers.length} / {sortedTeachers.length} guru dipilih
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[46vh] overflow-y-auto pr-1">
                {sortedTeachers.map((t, idx) => {
                  const checked = selectedPrintTeacherIdSet.has(t.id);
                  return (
                    <label
                      key={t.id}
                      className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl border text-xs cursor-pointer transition-colors ${
                        checked
                          ? 'bg-emerald-50/70 border-emerald-300 text-slate-900'
                          : 'bg-slate-50 border-slate-200 text-slate-500 hover:bg-slate-100'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => togglePrintTeacher(t.id)}
                        className="w-4 h-4 accent-emerald-600 rounded cursor-pointer shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="font-extrabold truncate">
                          {idx + 1}. {t.name}
                        </div>
                        <div className="text-[10px] text-slate-500 truncate">
                          {getTeacherRoleLabel(t)}
                        </div>
                      </div>
                    </label>
                  );
                })}
              </div>

              <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPrintTeachersModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-700 text-xs font-bold cursor-pointer whitespace-nowrap shrink-0"
                >
                  Simpan Pilihan
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (printTeachers.length === 0) {
                      showWarningToast('Centang minimal 1 guru yang akan dicetak.');
                      return;
                    }
                    setPrintTeachersModalOpen(false);
                    handlePrintReport();
                  }}
                  className="px-5 py-2 rounded-xl bg-slate-900 hover:bg-slate-950 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Printer className="w-4 h-4 text-emerald-400" />
                  <span>
                    Cetak {periodMode === 'harian' ? 'Harian' : periodMode === 'bulanan' ? 'Bulanan' : periodMode === 'tahunan' ? 'Tahunan' : 'Periode'} ({printTeachers.length} Guru)
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Pengaturan TTD Kepala & Stempel Madrasah */}
      {stampSignModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs"
          onClick={() => setStampSignModalOpen(false)}
        >
          <div
            className="bg-white rounded-3xl shadow-2xl max-w-2xl w-full overflow-hidden border border-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-slate-900 text-white p-5 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Stamp className="w-5 h-5 text-emerald-400" />
                <h3 className="font-black text-sm uppercase tracking-wider">
                  TTD Kepala &amp; Stempel Madrasah
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setStampSignModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-5 max-h-[82vh] overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* TTD Kepala Madrasah */}
                <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-extrabold text-slate-900">
                      <PenTool className="w-4 h-4 text-emerald-700" />
                      <span>TTD Kepala Madrasah</span>
                    </div>
                  </div>

                  <label className="flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includePrintSign}
                      onChange={(e) => handleTogglePrintSign(e.target.checked)}
                      className="w-4 h-4 accent-emerald-600 rounded cursor-pointer shrink-0"
                    />
                    <span>Tampilkan TTD saat cetak</span>
                  </label>

                  <div className="h-28 rounded-xl border border-dashed border-slate-300 bg-white flex items-center justify-center p-2 overflow-hidden">
                    {sharedAssets?.customSignatureUrl ? (
                      <img
                        src={sharedAssets.customSignatureUrl}
                        alt="Preview TTD Kepala Madrasah"
                        className="max-h-24 max-w-full object-contain"
                      />
                    ) : (
                      <span className="text-[11px] font-medium text-slate-400 text-center">
                        Belum ada gambar TTD Kepala Madrasah
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <label className="flex-1 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap">
                      <Upload className="w-3.5 h-3.5" />
                      <span>
                        {uploadingAssetField === 'customSignatureUrl'
                          ? 'Menyimpan...'
                          : sharedAssets?.customSignatureUrl
                            ? 'Ganti TTD'
                            : 'Unggah TTD'}
                      </span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        disabled={uploadingAssetField !== null}
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          handleUploadSchoolAsset('customSignatureUrl', file);
                        }}
                      />
                    </label>
                    {sharedAssets?.customSignatureUrl && (
                      <button
                        type="button"
                        onClick={() => handleRemoveSchoolAsset('customSignatureUrl')}
                        className="px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold text-xs cursor-pointer whitespace-nowrap shrink-0"
                        title="Hapus gambar TTD"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Stempel Madrasah */}
                <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-extrabold text-slate-900">
                      <Stamp className="w-4 h-4 text-emerald-700" />
                      <span>Stempel Madrasah</span>
                    </div>
                  </div>

                  <label className="flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includePrintStamp}
                      onChange={(e) => handleTogglePrintStamp(e.target.checked)}
                      className="w-4 h-4 accent-emerald-600 rounded cursor-pointer shrink-0"
                    />
                    <span>Tampilkan Stempel saat cetak</span>
                  </label>

                  <div className="h-28 rounded-xl border border-dashed border-slate-300 bg-white flex items-center justify-center p-2 overflow-hidden">
                    {sharedAssets?.customStampUrl ? (
                      <img
                        src={sharedAssets.customStampUrl}
                        alt="Preview Stempel Madrasah"
                        className="max-h-24 max-w-full object-contain"
                      />
                    ) : (
                      <span className="text-[11px] font-medium text-slate-400 text-center">
                        Belum ada gambar Stempel Madrasah
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <label className="flex-1 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap">
                      <Upload className="w-3.5 h-3.5" />
                      <span>
                        {uploadingAssetField === 'customStampUrl'
                          ? 'Menyimpan...'
                          : sharedAssets?.customStampUrl
                            ? 'Ganti Stempel'
                            : 'Unggah Stempel'}
                      </span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        disabled={uploadingAssetField !== null}
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          handleUploadSchoolAsset('customStampUrl', file);
                        }}
                      />
                    </label>
                    {sharedAssets?.customStampUrl && (
                      <button
                        type="button"
                        onClick={() => handleRemoveSchoolAsset('customStampUrl')}
                        className="px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold text-xs cursor-pointer whitespace-nowrap shrink-0"
                        title="Hapus gambar Stempel"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Interactive 1:1 Live Preview: Drag to Move & Drag Corner to Resize */}
              <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-extrabold text-slate-900 flex items-center gap-1.5">
                      <Move className="w-3.5 h-3.5 text-emerald-700" />
                      <span>Atur Posisi &amp; Ukuran (Pratinjau Langsung 1:1)</span>
                    </div>
                    <p className="text-[11px] text-slate-500">
                      Klik &amp; seret TTD atau Stempel untuk menggeser; tarik titik sudut kanan bawah untuk memperbesar/memperkecil.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleResetPrintAssetLayout}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-[11px] font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Reset Posisi &amp; Ukuran</span>
                  </button>
                </div>

                <div className="flex justify-center sm:justify-end overflow-x-auto py-3 px-2 bg-slate-50/70 rounded-xl border border-slate-200">
                  <div className="w-[320px] shrink-0 text-center text-xs text-slate-900 bg-white border border-slate-200 rounded-xl py-3 shadow-xs">
                    <p className="relative z-10 select-none">
                      {settings.village || 'Rowosari'}, Hari Ini
                    </p>
                    <p className="font-bold mt-0.5 relative z-10 select-none">
                      Mengetahui, Kepala Madrasah
                    </p>

                    <div className="relative w-[320px] h-[84px] my-1 mx-auto border border-dashed border-slate-300/80 bg-slate-50/30">
                      {includePrintStamp && sharedAssets?.customStampUrl && (
                        <div
                          onPointerDown={(e) => startAssetDrag(e, 'move', 'stamp')}
                          style={{
                            left: `${printAssetPrefs.stampX}px`,
                            top: `${printAssetPrefs.stampY}px`,
                            width: `${printAssetPrefs.stampSize}px`,
                            height: `${printAssetPrefs.stampSize}px`,
                          }}
                          title="Klik & geser posisi stempel"
                          className={`group absolute z-20 cursor-grab active:cursor-grabbing select-none touch-none rounded-md ${
                            draggingAsset?.target === 'stamp'
                              ? 'ring-2 ring-blue-500 ring-dashed bg-blue-50/15'
                              : 'hover:outline-1 hover:outline-dashed hover:outline-blue-500'
                          }`}
                        >
                          <img
                            src={sharedAssets.customStampUrl}
                            alt="Stempel"
                            draggable={false}
                            className="w-full h-full object-contain opacity-90 mix-blend-multiply pointer-events-none"
                          />
                          <button
                            type="button"
                            onPointerDown={(e) => startAssetDrag(e, 'resize', 'stamp')}
                            title="Tarik untuk memperbesar / memperkecil stempel"
                            aria-label="Ubah ukuran stempel"
                            className="absolute -bottom-1.5 -right-1.5 w-3.5 h-3.5 rounded-full bg-blue-600 border-2 border-white shadow cursor-nwse-resize opacity-85 group-hover:opacity-100"
                          />
                        </div>
                      )}

                      {includePrintSign && sharedAssets?.customSignatureUrl && (
                        <div
                          onPointerDown={(e) => startAssetDrag(e, 'move', 'signature')}
                          style={{
                            left: `${printAssetPrefs.signX}px`,
                            top: `${printAssetPrefs.signY}px`,
                            width: `${Math.round((190 * printAssetPrefs.signScale) / 100)}px`,
                            height: `${Math.round((72 * printAssetPrefs.signScale) / 100)}px`,
                          }}
                          title="Klik & geser posisi TTD Kepala Madrasah"
                          className={`group absolute z-30 cursor-grab active:cursor-grabbing select-none touch-none rounded-md ${
                            draggingAsset?.target === 'signature'
                              ? 'ring-2 ring-emerald-600 ring-dashed bg-emerald-50/15'
                              : 'hover:outline-1 hover:outline-dashed hover:outline-emerald-600'
                          }`}
                        >
                          <img
                            src={sharedAssets.customSignatureUrl}
                            alt="TTD Kepala"
                            draggable={false}
                            className="w-full h-full object-contain pointer-events-none"
                          />
                          <button
                            type="button"
                            onPointerDown={(e) => startAssetDrag(e, 'resize', 'signature')}
                            title="Tarik untuk memperbesar / memperkecil TTD Kepala"
                            aria-label="Ubah ukuran tanda tangan"
                            className="absolute -bottom-1.5 -right-1.5 w-3.5 h-3.5 rounded-full bg-emerald-600 border-2 border-white shadow cursor-nwse-resize opacity-85 group-hover:opacity-100"
                          />
                        </div>
                      )}
                    </div>

                    <p className="font-extrabold underline relative z-10 select-none">
                      {settings.headmaster}
                    </p>
                    <p className="text-[11px] text-slate-600 mt-0.5 relative z-10 select-none">
                      NIP. {settings.headmasterNip || '-'}
                    </p>
                  </div>
                </div>

                {/* Precision Sliders & +/- Adjustment Controls */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[11px]">
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2.5">
                    <div className="font-extrabold text-emerald-800 flex items-center justify-between">
                      <span>TTD Kepala Madrasah</span>
                      <span className="font-mono tabular-nums text-slate-600">
                        {printAssetPrefs.signScale}% · ({printAssetPrefs.signX}, {printAssetPrefs.signY})
                      </span>
                    </div>

                    <div>
                      <div className="flex items-center justify-between text-slate-600 mb-1">
                        <span>Ukuran TTD</span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              updatePrintAssetPrefs({ signScale: printAssetPrefs.signScale - 10 })
                            }
                            className="w-5 h-5 rounded bg-white border border-slate-300 font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                            title="Perkecil TTD"
                          >
                            -
                          </button>
                          <span className="font-mono tabular-nums font-bold w-10 text-center">
                            {printAssetPrefs.signScale}%
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              updatePrintAssetPrefs({ signScale: printAssetPrefs.signScale + 10 })
                            }
                            className="w-5 h-5 rounded bg-white border border-slate-300 font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                            title="Perbesar TTD"
                          >
                            +
                          </button>
                        </div>
                      </div>
                      <input
                        type="range"
                        min={40}
                        max={200}
                        step={2}
                        value={printAssetPrefs.signScale}
                        onChange={(e) =>
                          updatePrintAssetPrefs({ signScale: Number(e.target.value) })
                        }
                        className="w-full accent-emerald-600 cursor-pointer"
                      />
                    </div>

                    <div>
                      <div className="flex justify-between text-slate-600 mb-0.5">
                        <span>Geser Kiri / Kanan (X)</span>
                        <span className="font-mono tabular-nums font-bold">
                          {printAssetPrefs.signX}px
                        </span>
                      </div>
                      <input
                        type="range"
                        min={-140}
                        max={240}
                        value={printAssetPrefs.signX}
                        onChange={(e) => updatePrintAssetPrefs({ signX: Number(e.target.value) })}
                        className="w-full accent-emerald-600 cursor-pointer"
                      />
                    </div>

                    <div>
                      <div className="flex justify-between text-slate-600 mb-0.5">
                        <span>Geser Atas / Bawah (Y)</span>
                        <span className="font-mono tabular-nums font-bold">
                          {printAssetPrefs.signY}px
                        </span>
                      </div>
                      <input
                        type="range"
                        min={-80}
                        max={90}
                        value={printAssetPrefs.signY}
                        onChange={(e) => updatePrintAssetPrefs({ signY: Number(e.target.value) })}
                        className="w-full accent-emerald-600 cursor-pointer"
                      />
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2.5">
                    <div className="font-extrabold text-blue-800 flex items-center justify-between">
                      <span>Stempel Madrasah</span>
                      <span className="font-mono tabular-nums text-slate-600">
                        {printAssetPrefs.stampSize}px · ({printAssetPrefs.stampX}, {printAssetPrefs.stampY})
                      </span>
                    </div>

                    <div>
                      <div className="flex items-center justify-between text-slate-600 mb-1">
                        <span>Ukuran Stempel</span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              updatePrintAssetPrefs({ stampSize: printAssetPrefs.stampSize - 6 })
                            }
                            className="w-5 h-5 rounded bg-white border border-slate-300 font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                            title="Perkecil Stempel"
                          >
                            -
                          </button>
                          <span className="font-mono tabular-nums font-bold w-10 text-center">
                            {printAssetPrefs.stampSize}px
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              updatePrintAssetPrefs({ stampSize: printAssetPrefs.stampSize + 6 })
                            }
                            className="w-5 h-5 rounded bg-white border border-slate-300 font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                            title="Perbesar Stempel"
                          >
                            +
                          </button>
                        </div>
                      </div>
                      <input
                        type="range"
                        min={40}
                        max={170}
                        step={2}
                        value={printAssetPrefs.stampSize}
                        onChange={(e) =>
                          updatePrintAssetPrefs({ stampSize: Number(e.target.value) })
                        }
                        className="w-full accent-blue-700 cursor-pointer"
                      />
                    </div>

                    <div>
                      <div className="flex justify-between text-slate-600 mb-0.5">
                        <span>Geser Kiri / Kanan (X)</span>
                        <span className="font-mono tabular-nums font-bold">
                          {printAssetPrefs.stampX}px
                        </span>
                      </div>
                      <input
                        type="range"
                        min={-140}
                        max={240}
                        value={printAssetPrefs.stampX}
                        onChange={(e) => updatePrintAssetPrefs({ stampX: Number(e.target.value) })}
                        className="w-full accent-blue-700 cursor-pointer"
                      />
                    </div>

                    <div>
                      <div className="flex justify-between text-slate-600 mb-0.5">
                        <span>Geser Atas / Bawah (Y)</span>
                        <span className="font-mono tabular-nums font-bold">
                          {printAssetPrefs.stampY}px
                        </span>
                      </div>
                      <input
                        type="range"
                        min={-80}
                        max={90}
                        value={printAssetPrefs.stampY}
                        onChange={(e) => updatePrintAssetPrefs({ stampY: Number(e.target.value) })}
                        className="w-full accent-blue-700 cursor-pointer"
                      />
                    </div>
                  </div>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <p className="text-[11px] text-slate-500">
                  Margin cetak kanan &amp; kiri 1 cm · Pengaturan posisi &amp; ukuran otomatis tersimpan.
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setStampSignModalOpen(false)}
                    className="px-4 py-2 rounded-xl border border-slate-200 text-slate-700 text-xs font-bold cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Tutup
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setStampSignModalOpen(false);
                      handlePrintReport();
                    }}
                    className="px-5 py-2 rounded-xl bg-slate-900 hover:bg-slate-950 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Printer className="w-4 h-4 text-emerald-400" />
                    <span>
                      Cetak {periodMode === 'harian' ? 'Harian' : periodMode === 'bulanan' ? 'Bulanan' : periodMode === 'tahunan' ? 'Tahunan' : 'Periode'}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
