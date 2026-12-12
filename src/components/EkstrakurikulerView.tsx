import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  Edit3,
  Eye,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  Loader2,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Save,
  ScrollText,
  Search,
  Stamp,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  EKSTRA_CATEGORIES,
  EKSTRA_DAYS,
  createDefaultEkstrakurikulerWorkspace,
} from '../data/ekstrakurikulerDefaults';
import {
  EkstraMeetingAttendee,
  EkstraPersonInCharge,
  EkstraScheduleEntry,
  EkstraSkAssignment,
  EkstraStudentAttendanceEntry,
  EkstraStudentAttendanceStatus,
  EkstraTeacherAttendanceEntry,
  EkstraTeacherAttendanceStatus,
  EkstrakurikulerWorkspace,
  SharedSchoolAssets,
  Student,
} from '../types';
import {
  EkstraWorkspaceSliceKey,
  fetchCloudEkstrakurikulerFromServer,
  isFirestoreQuotaError,
  saveCloudEkstrakurikulerSliceTx,
  subscribeCloudEkstrakurikuler,
  subscribeCloudSchoolAssets,
} from '../services/firestoreService';
import { buildOfficialKopHtml, printHtmlDocument } from '../utils/printUtils';
import { showConfirmDialog, showSuccessToast, showWarningToast } from '../utils/alerts';
import {
  DEFAULT_EKSTRA_PRINT_PREFS,
  EkstraInteractiveSignatureBlock,
  EkstraPreviewPage,
  EkstraPrintAssetPrefs,
  EkstraPrintStudioModal,
  EkstraSignatureSpec,
  buildEkstraSignatureBlockHtml,
  clampEkstraPrefNumber,
  formatEkstraNip as formatNip,
  loadEkstraPrintAssetPrefs,
  saveEkstraPrintAssetPrefs,
} from './EkstraPrintComponents';

type EkstraSubTab =
  | 'jadwal'
  | 'penanggungjawab'
  | 'absen_guru'
  | 'absen_siswa'
  | 'notulen'
  | 'absen_rapat'
  | 'sk_tugas';

const STORAGE_PREFIX = 'mi_rowosari_ekstrakurikuler_v1_';

const EKSTRA_SLICE_KEYS: EkstraWorkspaceSliceKey[] = [
  'penanggungjawab',
  'schedules',
  'teacherAttendance',
  'rosters',
  'studentAttendance',
  'minutes',
  'meetingMeta',
  'meetingAttendees',
  'skData',
];

const SLICE_LABELS: Record<EkstraWorkspaceSliceKey, string> = {
  penanggungjawab: 'Penanggungjawab',
  schedules: 'Jadwal',
  teacherAttendance: 'Daftar Hadir Guru',
  rosters: 'Peserta Ekstrakurikuler',
  studentAttendance: 'Daftar Hadir Siswa',
  minutes: 'Notulen Rapat',
  meetingMeta: 'Info Rapat',
  meetingAttendees: 'Daftar Hadir Rapat',
  skData: 'SK Pembagian Tugas',
};

function getSubTabDefaultSlices(tab: EkstraSubTab): EkstraWorkspaceSliceKey[] {
  switch (tab) {
    case 'jadwal':
      return ['schedules'];
    case 'penanggungjawab':
      return ['penanggungjawab'];
    case 'absen_guru':
      return ['teacherAttendance'];
    case 'absen_siswa':
      return ['studentAttendance', 'rosters'];
    case 'notulen':
      return ['minutes'];
    case 'absen_rapat':
      return ['meetingMeta', 'meetingAttendees'];
    case 'sk_tugas':
      return ['skData'];
  }
}

function areEkstraSliceEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (a === null || b === null || typeof a !== typeof b) return false;
  if (typeof a !== 'object') return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i += 1) {
      if (!areEkstraSliceEqual(a[i], b[i])) return false;
    }
    return true;
  }
  const objA = a as Record<string, unknown>;
  const objB = b as Record<string, unknown>;
  const keysA = Object.keys(objA).filter((k) => objA[k] !== undefined);
  const keysB = Object.keys(objB).filter((k) => objB[k] !== undefined);
  if (keysA.length !== keysB.length) return false;
  for (const key of keysA) {
    if (!Object.prototype.hasOwnProperty.call(objB, key)) return false;
    if (!areEkstraSliceEqual(objA[key], objB[key])) return false;
  }
  return true;
}

function readLocalEkstraMirror(
  key: string,
  expectedAcademicYear: string
): EkstrakurikulerWorkspace | null {
  try {
    const saved = localStorage.getItem(key);
    if (!saved) return null;
    const parsed = JSON.parse(saved) as EkstrakurikulerWorkspace;
    if (
      parsed &&
      parsed.skData &&
      parsed.minutes &&
      (!expectedAcademicYear || parsed.academicYear === expectedAcademicYear)
    ) {
      return parsed;
    }
  } catch {
    // ignore storage read errors
  }
  return null;
}

function writeLocalEkstraMirror(key: string, workspace: EkstrakurikulerWorkspace): void {
  try {
    localStorage.setItem(key, JSON.stringify(workspace));
  } catch {
    // ignore storage quota errors
  }
}

function escHtml(value: string | undefined | null): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const MONTHS_ID = [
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

const SHORT_MONTHS_ID = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

const PRINT_WEEKDAY_LABELS: Record<number, string> = {
  0: 'Minggu',
  1: 'Senin',
  2: 'Selasa',
  3: 'Rabu',
  4: 'Kamis',
  5: "Jum'at",
  6: 'Sabtu',
};

type PrintPeriodMode = 'bulan' | 'rentang';

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getMonthBounds(monthIso: string): { start: string; end: string } {
  const match = /^(\d{4})-(\d{2})$/.exec(monthIso);
  const now = new Date();
  const y = match ? Number(match[1]) : now.getFullYear();
  const m = match ? Number(match[2]) : now.getMonth() + 1;
  const daysInMonth = new Date(y, m, 0).getDate();
  const mm = String(m).padStart(2, '0');
  return {
    start: `${y}-${mm}-01`,
    end: `${y}-${mm}-${String(daysInMonth).padStart(2, '0')}`,
  };
}

function formatDateId(isoDate: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate;
  const [y, m, d] = isoDate.split('-').map(Number);
  const dayNames = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
  const dt = new Date(y, m - 1, d);
  return `${dayNames[dt.getDay()]}, ${d} ${MONTHS_ID[m - 1] || ''} ${y}`;
}

function formatFullDateNoDayId(isoDate: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate;
  const [y, m, d] = isoDate.split('-').map(Number);
  return `${d} ${MONTHS_ID[m - 1] || ''} ${y}`;
}

function formatShortDateId(isoDate: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate;
  const [y, m, d] = isoDate.split('-').map(Number);
  return `${d} ${SHORT_MONTHS_ID[m - 1] || ''} ${y}`;
}

function formatMonthYearId(monthIso: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(monthIso);
  if (!match) return monthIso;
  const y = Number(match[1]);
  const m = Number(match[2]);
  return `${MONTHS_ID[m - 1] || ''} ${y}`;
}

function parseWeekdaysFromDayText(text: string | undefined | null): number[] {
  const normalized = String(text ?? '')
    .toLowerCase()
    .replace(/['’`]/g, '');
  if (!normalized.trim()) return [];
  const tokenMap: Array<[string, number]> = [
    ['minggu', 0],
    ['ahad', 0],
    ['senin', 1],
    ['selasa', 2],
    ['rabu', 3],
    ['kamis', 4],
    ['jumat', 5],
    ['sabtu', 6],
  ];
  const found: number[] = [];
  tokenMap.forEach(([token, dayNum]) => {
    if (normalized.includes(token) && !found.includes(dayNum)) {
      found.push(dayNum);
    }
  });
  return found;
}

function normalizeEkskulKey(name: string | undefined | null): string {
  return String(name ?? '')
    .trim()
    .toLowerCase()
    .replace(/[’‘`´]/g, "'")
    .replace(/\s+/g, ' ');
}

function normalizeNameKey(name: string | undefined | null): string {
  return String(name ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function normalizeClassKey(cls: string | undefined | null): string {
  return String(cls ?? '')
    .trim()
    .toLowerCase()
    .replace(/\bkelas\b/gi, '')
    .replace(/\s+/g, '');
}

function isAllTargetClassValue(cls: string | undefined | null): boolean {
  const clean = String(cls ?? '').trim().toLowerCase();
  return !clean || clean === 'all_target' || clean.startsWith('semua kelas sasaran');
}

function extractGradeNumber(className: string | undefined | null): number | null {
  const m = /(\d+)/.exec(String(className ?? ''));
  return m ? Number(m[1]) : null;
}

function formatClassDisplayLabel(cls: string | undefined | null): string {
  const trimmed = String(cls ?? '').trim();
  if (!trimmed) return '-';
  return /^kelas\b/i.test(trimmed) ? trimmed : `Kelas ${trimmed}`;
}

function resolveEntryTeachingClass(
  rec: { teachingClass?: string; className?: string } | undefined | null,
  targetClassesText?: string
): { key: string; label: string; isAll: boolean; rawValue: string } {
  const explicit = String(rec?.teachingClass ?? '').trim();
  const legacy = String(rec?.className ?? '').trim();

  if (explicit) {
    if (isAllTargetClassValue(explicit)) {
      return {
        key: 'all_target',
        label: targetClassesText ? `Semua Kelas Sasaran (${targetClassesText})` : 'Semua Kelas Sasaran',
        isAll: true,
        rawValue: 'ALL_TARGET',
      };
    }
    const cleanKey = normalizeClassKey(explicit);
    return {
      key: cleanKey,
      label: formatClassDisplayLabel(explicit),
      isAll: false,
      rawValue: formatClassDisplayLabel(explicit),
    };
  }

  if (legacy) {
    if (isAllTargetClassValue(legacy)) {
      return {
        key: 'all_target',
        label: targetClassesText ? `Semua Kelas Sasaran (${targetClassesText})` : 'Semua Kelas Sasaran',
        isAll: true,
        rawValue: 'ALL_TARGET',
      };
    }
    const cleanKey = normalizeClassKey(legacy);
    return {
      key: cleanKey,
      label: formatClassDisplayLabel(legacy),
      isAll: false,
      rawValue: formatClassDisplayLabel(legacy),
    };
  }

  return {
    key: 'all_target',
    label: targetClassesText ? `Semua Kelas Sasaran (${targetClassesText})` : 'Semua Kelas Sasaran',
    isAll: true,
    rawValue: 'ALL_TARGET',
  };
}

function resolveTargetClassesForText(
  targetText: string | undefined | null,
  allClasses: string[]
): string[] {
  if (allClasses.length === 0) return [];
  const raw = String(targetText ?? '').trim();
  if (!raw) return allClasses;
  const normalized = raw.toLowerCase().replace(/[–—−]/g, '-');
  if (normalized.includes('semua') || normalized === 'all') {
    return allClasses;
  }

  const rangeMatch = /(\d+)\s*-\s*(\d+)/.exec(normalized);
  if (rangeMatch) {
    const minG = Math.min(Number(rangeMatch[1]), Number(rangeMatch[2]));
    const maxG = Math.max(Number(rangeMatch[1]), Number(rangeMatch[2]));
    const matched = allClasses.filter((cls) => {
      const g = extractGradeNumber(cls);
      return g !== null && g >= minG && g <= maxG;
    });
    if (matched.length > 0) return matched;
  }

  const tokenMatches = normalized.match(/\b\d+[a-z]?\b/g) || [];
  if (tokenMatches.length > 0) {
    const matched = allClasses.filter((cls) => {
      const clsKey = normalizeClassKey(cls);
      const g = extractGradeNumber(cls);
      return tokenMatches.some((tok) => {
        if (/[a-z]$/.test(tok)) {
          return clsKey === tok || cls.toLowerCase().includes(tok);
        }
        return g !== null && Number(tok) === g;
      });
    });
    if (matched.length > 0) return matched;
  }

  return allClasses;
}

interface PeriodAttendanceColumn {
  isoDate: string;
  dayNum: number;
  monthIndex: number;
  year: number;
  weekday: number;
  dayLabel: string;
  dateHeaderText: string;
}

interface PeriodAttendanceResult {
  valid: boolean;
  errorMessage?: string;
  periodLabel: string;
  signatureDateLabel: string;
  isCrossMonth: boolean;
  usesScheduledDays: boolean;
  columns: PeriodAttendanceColumn[];
}

function parseStrictIsoDate(iso: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const dt = new Date(year, month - 1, day);
  if (dt.getFullYear() !== year || dt.getMonth() !== month - 1 || dt.getDate() !== day) {
    return null;
  }
  return dt;
}

function buildPeriodAttendanceColumns(params: {
  mode: PrintPeriodMode;
  monthIso: string;
  startDateIso: string;
  endDateIso: string;
  scheduledWeekdays: number[];
}): PeriodAttendanceResult {
  const { mode, monthIso, startDateIso, endDateIso, scheduledWeekdays } = params;

  let startDate: Date;
  let endDate: Date;
  let periodLabel = '';
  let signatureDateLabel = '';
  let isCrossMonth = false;

  if (mode === 'bulan') {
    const match = /^(\d{4})-(\d{2})$/.exec(monthIso);
    const now = new Date();
    const year = match ? Number(match[1]) : now.getFullYear();
    const month = match ? Number(match[2]) : now.getMonth() + 1;
    const daysInMonth = new Date(year, month, 0).getDate();
    startDate = new Date(year, month - 1, 1);
    endDate = new Date(year, month - 1, daysInMonth);
    const monthYearText = `${MONTHS_ID[month - 1] || ''} ${year}`;
    periodLabel = `Bulan ${monthYearText}`;
    signatureDateLabel = monthYearText;
  } else {
    if (!startDateIso || !endDateIso) {
      return {
        valid: false,
        errorMessage: 'Tanggal mulai dan tanggal selesai wajib diisi.',
        periodLabel: 'Rentang Tanggal Belum Lengkap',
        signatureDateLabel: formatDateId(getTodayIso()),
        isCrossMonth: false,
        usesScheduledDays: scheduledWeekdays.length > 0,
        columns: [],
      };
    }
    const parsedStart = parseStrictIsoDate(startDateIso);
    const parsedEnd = parseStrictIsoDate(endDateIso);
    if (!parsedStart || !parsedEnd) {
      return {
        valid: false,
        errorMessage: 'Format tanggal mulai atau tanggal selesai tidak valid.',
        periodLabel: 'Rentang Tanggal Tidak Valid',
        signatureDateLabel: formatDateId(getTodayIso()),
        isCrossMonth: false,
        usesScheduledDays: scheduledWeekdays.length > 0,
        columns: [],
      };
    }
    if (startDateIso > endDateIso) {
      return {
        valid: false,
        errorMessage: 'Tanggal mulai tidak boleh lebih besar dari tanggal selesai.',
        periodLabel: 'Rentang Tanggal Tidak Valid',
        signatureDateLabel: formatDateId(getTodayIso()),
        isCrossMonth: false,
        usesScheduledDays: scheduledWeekdays.length > 0,
        columns: [],
      };
    }
    const spanDays =
      Math.round((parsedEnd.getTime() - parsedStart.getTime()) / (1000 * 60 * 60 * 24)) + 1;
    if (spanDays > 731) {
      return {
        valid: false,
        errorMessage: 'Rentang tanggal cetak maksimal 2 tahun (731 hari).',
        periodLabel: 'Rentang Tanggal Terlalu Panjang',
        signatureDateLabel: formatDateId(getTodayIso()),
        isCrossMonth: true,
        usesScheduledDays: scheduledWeekdays.length > 0,
        columns: [],
      };
    }
    startDate = parsedStart;
    endDate = parsedEnd;
    isCrossMonth = startDateIso.slice(0, 7) !== endDateIso.slice(0, 7);
    periodLabel =
      startDateIso === endDateIso
        ? `Tanggal ${formatFullDateNoDayId(startDateIso)}`
        : `Periode ${formatFullDateNoDayId(startDateIso)} – ${formatFullDateNoDayId(endDateIso)}`;
    signatureDateLabel =
      startDateIso === endDateIso
        ? formatFullDateNoDayId(startDateIso)
        : `${formatShortDateId(startDateIso)} – ${formatShortDateId(endDateIso)}`;
  }

  const totalRangeDays =
    Math.round((endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24)) + 1;
  const showYearInCol = isCrossMonth && totalRangeDays > 330;
  const usesScheduledDays = scheduledWeekdays.length > 0;
  const weekdaySet = new Set<number>(scheduledWeekdays);

  const columns: PeriodAttendanceColumn[] = [];
  const cursor = new Date(startDate.getTime());

  while (cursor.getTime() <= endDate.getTime()) {
    const weekday = cursor.getDay();
    if (!usesScheduledDays || weekdaySet.has(weekday)) {
      const year = cursor.getFullYear();
      const monthIndex = cursor.getMonth();
      const dayNum = cursor.getDate();
      const isoDate = `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(dayNum).padStart(
        2,
        '0'
      )}`;
      const dateHeaderText = isCrossMonth
        ? `${dayNum} ${SHORT_MONTHS_ID[monthIndex] || ''}${
            showYearInCol ? ` '${String(year).slice(-2)}` : ''
          }`
        : String(dayNum);
      columns.push({
        isoDate,
        dayNum,
        monthIndex,
        year,
        weekday,
        dayLabel: PRINT_WEEKDAY_LABELS[weekday] || '',
        dateHeaderText,
      });
    }
    cursor.setDate(cursor.getDate() + 1);
  }

  if (!usesScheduledDays && columns.length > 14) {
    columns.forEach((col) => {
      col.dayLabel = '';
    });
  }

  return {
    valid: true,
    periodLabel,
    signatureDateLabel,
    isCrossMonth,
    usesScheduledDays,
    columns,
  };
}

function chunkAttendanceColumns(
  columns: PeriodAttendanceColumn[],
  mode: PrintPeriodMode,
  usesScheduledDays: boolean,
  isCrossMonth: boolean
): PeriodAttendanceColumn[][] {
  if (columns.length === 0) return [[]];
  if (mode === 'bulan') {
    if (columns.length <= 15) return [columns];
    if (!usesScheduledDays && columns.length <= 31) return [columns];
  }
  const maxPerPage = isCrossMonth ? 9 : 10;
  if (columns.length <= maxPerPage) return [columns];
  const chunks: PeriodAttendanceColumn[][] = [];
  for (let i = 0; i < columns.length; i += maxPerPage) {
    chunks.push(columns.slice(i, i + maxPerPage));
  }
  return chunks;
}

function chunkRowsForPrintWithSignatureReserve<T>(
  items: T[],
  options: {
    singlePageMax: number;
    regularPageCap: number;
    lastPageCap: number;
    minLastPageRows: number;
  }
): Array<{ startIdx: number; items: T[] }> {
  const { singlePageMax, regularPageCap, lastPageCap, minLastPageRows } = options;
  const total = items.length;
  if (total === 0) return [{ startIdx: 0, items: [] }];
  if (total <= singlePageMax) return [{ startIdx: 0, items }];

  const chunks: Array<{ startIdx: number; items: T[] }> = [];
  let offset = 0;

  while (total - offset > regularPageCap + lastPageCap) {
    chunks.push({
      startIdx: offset,
      items: items.slice(offset, offset + regularPageCap),
    });
    offset += regularPageCap;
  }

  const remaining = total - offset;
  if (remaining <= lastPageCap) {
    chunks.push({
      startIdx: offset,
      items: items.slice(offset),
    });
    return chunks;
  }

  const minSecond = Math.min(lastPageCap, Math.max(1, minLastPageRows));
  const rawFirst = Math.min(regularPageCap, remaining - minSecond);
  const firstCount =
    remaining <= regularPageCap
      ? Math.max(
          1,
          remaining - Math.min(lastPageCap, Math.max(minSecond, Math.ceil(remaining * 0.25)))
        )
      : rawFirst;

  chunks.push({
    startIdx: offset,
    items: items.slice(offset, offset + firstCount),
  });
  chunks.push({
    startIdx: offset + firstCount,
    items: items.slice(offset + firstCount),
  });
  return chunks;
}

function buildPrintDocumentShell(
  title: string,
  bodyHtml: string,
  kopHtml: string,
  extraStyles = '',
  orientation: 'portrait' | 'landscape' = 'portrait'
): string {
  const pageRule =
    orientation === 'landscape'
      ? '@page { size: A4 landscape; margin: 5.5mm 8mm; }'
      : '@page { size: A4 portrait; margin: 11mm 13mm; }';

  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <title>${escHtml(title)}</title>
  <style>
    ${pageRule}
    @media print { .no-print { display: none !important; } }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 0;
      font-family: 'Times New Roman', Times, serif;
      color: #000000;
      font-size: 12px;
      line-height: 1.4;
      background: #ffffff;
    }
    .doc-title {
      text-align: center;
      font-weight: 700;
      font-size: 14px;
      text-transform: uppercase;
      letter-spacing: 0.3px;
      margin: 6px 0 4px 0;
    }
    .doc-subtitle {
      text-align: center;
      font-weight: 700;
      font-size: 12px;
      margin: 0 0 10px 0;
    }
    table.meta-table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 10px;
      font-size: 11.5px;
    }
    table.meta-table td {
      padding: 2px 4px;
      vertical-align: top;
    }
    table.data-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 11px;
      margin-top: 6px;
    }
    table.data-table th,
    table.data-table td {
      border: 1px solid #000000;
      padding: 4.5px 6px;
      vertical-align: top;
    }
    table.data-table th {
      background: #f1f5f9;
      font-weight: 700;
      text-align: center;
    }
    .page-break {
      page-break-before: always;
      break-before: page;
      padding-top: 2px;
    }
    ${extraStyles}
  </style>
</head>
<body>
  ${kopHtml}
  ${bodyHtml}
</body>
</html>`;
}

export const EkstrakurikulerView: React.FC = () => {
  const {
    teachers,
    accessibleStudents,
    accessibleClasses,
    settings,
    activeAcademicYear,
    currentUser,
  } = useApp();

  const yearSlug = useMemo(
    () => (activeAcademicYear || '2026/2027').replace(/[^a-zA-Z0-9_-]/g, '_'),
    [activeAcademicYear]
  );
  const storageKey = `${STORAGE_PREFIX}${yearSlug}`;

  const [workspace, setWorkspace] = useState<EkstrakurikulerWorkspace>(() =>
    createDefaultEkstrakurikulerWorkspace(activeAcademicYear, settings, teachers)
  );

  const [activeSubTab, setActiveSubTab] = useState<EkstraSubTab>('jadwal');
  const [schoolAssets, setSchoolAssets] = useState<SharedSchoolAssets | null>(null);
  const [printAssetPrefs, setPrintAssetPrefs] = useState<EkstraPrintAssetPrefs>(() =>
    loadEkstraPrintAssetPrefs()
  );
  const [printModalMode, setPrintModalMode] = useState<'preview' | 'assets' | null>(null);
  const [previewBlanko, setPreviewBlanko] = useState(false);

  const updatePrintAssetPrefs = (patch: Partial<EkstraPrintAssetPrefs>) => {
    setPrintAssetPrefs((prev) => {
      const next: EkstraPrintAssetPrefs = {
        ...prev,
        ...patch,
        stampX: clampEkstraPrefNumber(patch.stampX ?? prev.stampX, -120, 220, prev.stampX),
        stampY: clampEkstraPrefNumber(patch.stampY ?? prev.stampY, -60, 60, prev.stampY),
        stampSize: clampEkstraPrefNumber(patch.stampSize ?? prev.stampSize, 40, 170, prev.stampSize),
        headSignX: clampEkstraPrefNumber(
          patch.headSignX ?? prev.headSignX,
          -120,
          220,
          prev.headSignX
        ),
        headSignY: clampEkstraPrefNumber(patch.headSignY ?? prev.headSignY, -60, 60, prev.headSignY),
        headSignScale: clampEkstraPrefNumber(
          patch.headSignScale ?? prev.headSignScale,
          40,
          200,
          prev.headSignScale
        ),
        pembinaSignX: clampEkstraPrefNumber(
          patch.pembinaSignX ?? prev.pembinaSignX,
          -120,
          220,
          prev.pembinaSignX
        ),
        pembinaSignY: clampEkstraPrefNumber(
          patch.pembinaSignY ?? prev.pembinaSignY,
          -60,
          60,
          prev.pembinaSignY
        ),
        pembinaSignScale: clampEkstraPrefNumber(
          patch.pembinaSignScale ?? prev.pembinaSignScale,
          40,
          200,
          prev.pembinaSignScale
        ),
      };
      saveEkstraPrintAssetPrefs(next);
      return next;
    });
  };

  const handleResetPrintAssetPrefs = () => {
    setPrintAssetPrefs((prev) => {
      const next: EkstraPrintAssetPrefs = {
        ...DEFAULT_EKSTRA_PRINT_PREFS,
        pembinaSignUrl: prev.pembinaSignUrl,
        pembinaSignByName: prev.pembinaSignByName,
      };
      saveEkstraPrintAssetPrefs(next);
      return next;
    });
    showSuccessToast('Posisi & ukuran TTD serta stempel dikembalikan ke default.');
  };

  const [cloudLoadState, setCloudLoadState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [cloudNotice, setCloudNotice] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveStatus, setSaveStatus] = useState<'saved' | 'unsaved' | 'saving' | 'error'>('saved');
  const [dirtySlices, setDirtySlices] = useState<EkstraWorkspaceSliceKey[]>([]);
  const [conflictCloudDoc, setConflictCloudDoc] = useState<EkstrakurikulerWorkspace | null>(null);
  const [lastSavedAt, setLastSavedAt] = useState<number>(0);

  const workspaceRef = useRef<EkstrakurikulerWorkspace>(workspace);
  workspaceRef.current = workspace;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const teachersRef = useRef(teachers);
  teachersRef.current = teachers;
  const cloudLoadStateRef = useRef<'loading' | 'ready' | 'error'>(cloudLoadState);
  cloudLoadStateRef.current = cloudLoadState;
  const confirmedCloudDocRef = useRef<EkstrakurikulerWorkspace | null>(null);
  const dirtySlicesRef = useRef<Set<EkstraWorkspaceSliceKey>>(
    new Set<EkstraWorkspaceSliceKey>()
  );
  const ownCommittedVersionsRef = useRef<Set<number>>(new Set<number>());
  const loadRequestIdRef = useRef(0);
  const isSavingRef = useRef(false);
  const pendingRetrySaveRef = useRef<{
    slices: EkstraWorkspaceSliceKey[];
    nextPatch?: Partial<Pick<EkstrakurikulerWorkspace, EkstraWorkspaceSliceKey>>;
    successMessage?: string;
  } | null>(null);

  const setDirtySlicesList = useCallback((nextSet: Set<EkstraWorkspaceSliceKey>) => {
    dirtySlicesRef.current = nextSet;
    setDirtySlices(Array.from<EkstraWorkspaceSliceKey>(nextSet));
  }, []);

  // Filters & active editors
  const [searchQuery, setSearchQuery] = useState('');
  const [dayFilter, setDayFilter] = useState<string>('ALL');

  // Schedule modal
  const [isScheduleModalOpen, setIsScheduleModalOpen] = useState(false);
  const [editingSchedule, setEditingSchedule] = useState<EkstraScheduleEntry | null>(null);
  const [scheduleForm, setScheduleForm] = useState<Omit<EkstraScheduleEntry, 'id'>>({
    day: 'Senin',
    timeStart: '13.30',
    timeEnd: '15.00',
    ekskulName: '',
    coordinatorName: '',
    targetClasses: 'Kelas 1 – 6',
    location: 'Halaman Madrasah',
    notes: '',
  });

  // Penanggungjawab modal
  const [isPjModalOpen, setIsPjModalOpen] = useState(false);
  const [editingPj, setEditingPj] = useState<EkstraPersonInCharge | null>(null);
  const [pjForm, setPjForm] = useState<Omit<EkstraPersonInCharge, 'id'>>({
    ekskulName: '',
    subjectCategory: EKSTRA_CATEGORIES[0],
    coordinatorName: '',
    coordinatorNip: '',
    assistantNames: '',
    targetClasses: 'Kelas 1 – 6',
    scheduleDay: 'Jumat',
    room: 'Halaman Madrasah',
    duties: '',
    status: 'Aktif',
  });

  // Absen Guru state
  const [teacherAttDate, setTeacherAttDate] = useState<string>(getTodayIso);
  const [teacherPrintFormat, setTeacherPrintFormat] = useState<'pertemuan' | 'landscape'>(
    'pertemuan'
  );
  const [teacherPrintPeriodMode, setTeacherPrintPeriodMode] = useState<PrintPeriodMode>('bulan');
  const [teacherPrintMonth, setTeacherPrintMonth] = useState<string>(() => getTodayIso().slice(0, 7));
  const [teacherPrintStartDate, setTeacherPrintStartDate] = useState<string>(
    () => getMonthBounds(getTodayIso().slice(0, 7)).start
  );
  const [teacherPrintEndDate, setTeacherPrintEndDate] = useState<string>(
    () => getMonthBounds(getTodayIso().slice(0, 7)).end
  );
  const [teacherAttEkskul, setTeacherAttEkskul] = useState<string>('ALL');
  const [teacherAttClass, setTeacherAttClass] = useState<string>('ALL_TARGET');
  const [teacherAttTopic, setTeacherAttTopic] = useState<string>('');
  const [customTeacherId, setCustomTeacherId] = useState<string>('');

  // Absen Siswa state
  const [studentAttDate, setStudentAttDate] = useState<string>(getTodayIso);
  const [studentAttMonth, setStudentAttMonth] = useState<string>(() => getTodayIso().slice(0, 7));
  const [studentPrintPeriodMode, setStudentPrintPeriodMode] = useState<PrintPeriodMode>('bulan');
  const [studentPrintStartDate, setStudentPrintStartDate] = useState<string>(
    () => getMonthBounds(getTodayIso().slice(0, 7)).start
  );
  const [studentPrintEndDate, setStudentPrintEndDate] = useState<string>(
    () => getMonthBounds(getTodayIso().slice(0, 7)).end
  );
  const [studentPrintFormat, setStudentPrintFormat] = useState<'pertemuan' | 'bulanan_landscape'>(
    'pertemuan'
  );
  const [studentAttEkskul, setStudentAttEkskul] = useState<string>('');
  const [studentAttClass, setStudentAttClass] = useState<string>('ALL_TARGET');
  const [isRosterModalOpen, setIsRosterModalOpen] = useState(false);
  const [rosterClassFilter, setRosterClassFilter] = useState<string>('ALL');
  const [rosterSearch, setRosterSearch] = useState('');

  // Absen Rapat modal / quick add
  const [isAttendeeModalOpen, setIsAttendeeModalOpen] = useState(false);
  const [newAttendeeName, setNewAttendeeName] = useState('');
  const [newAttendeeNip, setNewAttendeeNip] = useState('');
  const [newAttendeeRole, setNewAttendeeRole] = useState('Dewan Guru');
  const [newAttendeeStatus, setNewAttendeeStatus] = useState<'Hadir' | 'Izin' | 'Sakit'>('Hadir');
  const [newAttendeeNotes, setNewAttendeeNotes] = useState('');

  // SK Assignment modal
  const [isSkAssignModalOpen, setIsSkAssignModalOpen] = useState(false);
  const [editingSkAssign, setEditingSkAssign] = useState<EkstraSkAssignment | null>(null);
  const [skAssignForm, setSkAssignForm] = useState<Omit<EkstraSkAssignment, 'id'>>({
    teacherName: '',
    nip: '',
    roleTitle: 'Pembina Ekstrakurikuler',
    activityOrSubject: '',
    scheduleNote: '',
    remarks: '',
  });
  const [showSkPreview, setShowSkPreview] = useState(false);

  const loadFromServer = useCallback(async () => {
    const reqId = ++loadRequestIdRef.current;
    setCloudLoadState('loading');
    cloudLoadStateRef.current = 'loading';
    setLoadError(null);
    setSaveError(null);
    setConflictCloudDoc(null);
    pendingRetrySaveRef.current = null;
    confirmedCloudDocRef.current = null;
    ownCommittedVersionsRef.current.clear();
    setDirtySlicesList(new Set());

    const result = await fetchCloudEkstrakurikulerFromServer(activeAcademicYear);
    if (reqId !== loadRequestIdRef.current) return;

    if (!result.ok) {
      const mirror = readLocalEkstraMirror(storageKey, activeAcademicYear);
      if (mirror) {
        workspaceRef.current = mirror;
        setWorkspace(mirror);
        setLastSavedAt(mirror.updatedAt || 0);
      }
      setCloudLoadState('error');
      cloudLoadStateRef.current = 'error';
      const errText = result.quotaExceeded
        ? 'Kuota harian Firestore habis saat memuat data Ekstrakurikuler. Cache lokal ditampilkan dalam mode baca-saja agar data cloud tidak tertimpa.'
        : result.offline
        ? 'Perangkat sedang offline atau server Firestore tidak terjangkau. Cache lokal ditampilkan dalam mode baca-saja; penyuntingan dinonaktifkan sementara.'
        : `Gagal memuat data Ekstrakurikuler dari server cloud (${result.errorMessage || 'kesalahan jaringan'}). Penyuntingan dinonaktifkan sementara agar cache lokal tidak menimpa data cloud.`;
      setLoadError(errText);
      setCloudNotice(null);
      setSaveStatus('error');
      return;
    }

    setCloudLoadState('ready');
    cloudLoadStateRef.current = 'ready';
    setLoadError(null);

    if (result.workspace) {
      confirmedCloudDocRef.current = result.workspace;
      workspaceRef.current = result.workspace;
      setWorkspace(result.workspace);
      writeLocalEkstraMirror(storageKey, result.workspace);
      setLastSavedAt(result.workspace.updatedAt || Date.now());
      setSaveStatus('saved');
      setCloudNotice(null);
    } else {
      confirmedCloudDocRef.current = null;
      const draft = createDefaultEkstrakurikulerWorkspace(
        activeAcademicYear,
        settingsRef.current,
        teachersRef.current
      );
      workspaceRef.current = draft;
      setWorkspace(draft);
      setLastSavedAt(0);
      setSaveStatus('saved');
      setCloudNotice(
        `Belum ada dokumen Ekstrakurikuler di server cloud untuk Tahun Ajaran ${activeAcademicYear}. Data bawaan ditampilkan sebagai draf awal dan baru akan dibuat di cloud setelah Anda menekan tombol Simpan.`
      );
    }
  }, [activeAcademicYear, storageKey, setDirtySlicesList]);

  // Ensure default studentAttEkskul prefers official Jadwal Pelajaran activities without duplicates
  useEffect(() => {
    const firstScheduled = workspace.schedules.find((s) => s.ekskulName.trim())?.ekskulName.trim();
    const firstPj = workspace.penanggungjawab.find((p) => p.ekskulName.trim())?.ekskulName.trim();
    if (!studentAttEkskul) {
      if (firstScheduled || firstPj) {
        setStudentAttEkskul(firstScheduled || firstPj || '');
      }
      return;
    }
    if (firstScheduled) {
      const currentKey = normalizeEkskulKey(studentAttEkskul);
      const exactSchedule = workspace.schedules.find(
        (s) => normalizeEkskulKey(s.ekskulName) === currentKey
      );
      if (exactSchedule && exactSchedule.ekskulName.trim() !== studentAttEkskul) {
        setStudentAttEkskul(exactSchedule.ekskulName.trim());
      }
    }
  }, [studentAttEkskul, workspace.schedules, workspace.penanggungjawab]);

  // Authoritative server-first load & live subscription (ignoring stale fromCache/hasPendingWrites)
  useEffect(() => {
    let active = true;

    const unsubAssets = subscribeCloudSchoolAssets((assets) => {
      if (active && assets) setSchoolAssets(assets);
    });

    void loadFromServer();

    const unsubWorkspace = subscribeCloudEkstrakurikuler(
      activeAcademicYear,
      (cloudDoc) => {
        if (!active) return;
        if (cloudLoadStateRef.current === 'loading') return;

        if (!cloudDoc) {
          if (cloudLoadStateRef.current === 'error' && dirtySlicesRef.current.size === 0) {
            confirmedCloudDocRef.current = null;
            setCloudLoadState('ready');
            cloudLoadStateRef.current = 'ready';
            setLoadError(null);
            setSaveStatus('saved');
          } else if (confirmedCloudDocRef.current !== null && dirtySlicesRef.current.size === 0) {
            confirmedCloudDocRef.current = null;
            setCloudNotice('Dokumen cloud belum ditemukan; menampilkan draf awal secara lokal.');
          }
          return;
        }

        if (ownCommittedVersionsRef.current.has(cloudDoc.updatedAt)) {
          ownCommittedVersionsRef.current.delete(cloudDoc.updatedAt);
          return;
        }

        if (cloudLoadStateRef.current === 'error') {
          if (dirtySlicesRef.current.size === 0) {
            confirmedCloudDocRef.current = cloudDoc;
            workspaceRef.current = cloudDoc;
            setWorkspace(cloudDoc);
            writeLocalEkstraMirror(storageKey, cloudDoc);
            setCloudLoadState('ready');
            cloudLoadStateRef.current = 'ready';
            setLoadError(null);
            setLastSavedAt(cloudDoc.updatedAt || Date.now());
            setSaveStatus('saved');
          }
          return;
        }

        const currentDirty = dirtySlicesRef.current;
        if (currentDirty.size === 0) {
          confirmedCloudDocRef.current = cloudDoc;
          workspaceRef.current = cloudDoc;
          setWorkspace(cloudDoc);
          writeLocalEkstraMirror(storageKey, cloudDoc);
          setLastSavedAt(cloudDoc.updatedAt || Date.now());
          setSaveStatus('saved');
          setSaveError(null);
          setConflictCloudDoc(null);
          setCloudNotice(null);
          return;
        }

        const baseline = confirmedCloudDocRef.current;
        const conflictedOnRemote: EkstraWorkspaceSliceKey[] = [];
        currentDirty.forEach((slice) => {
          if (!baseline || !areEkstraSliceEqual(cloudDoc[slice], baseline[slice])) {
            if (!areEkstraSliceEqual(cloudDoc[slice], workspaceRef.current[slice])) {
              conflictedOnRemote.push(slice);
            }
          }
        });

        if (conflictedOnRemote.length > 0) {
          setConflictCloudDoc(cloudDoc);
          setSaveError(
            `Data cloud diperbarui dari perangkat lain pada bagian: ${conflictedOnRemote
              .map((s) => SLICE_LABELS[s])
              .join(', ')}. Muat data terbaru cloud agar tidak menimpa perubahan tersebut.`
          );
          return;
        }

        // Only unrelated slices changed remotely: merge remote clean slices without touching local drafts
        confirmedCloudDocRef.current = cloudDoc;
        writeLocalEkstraMirror(storageKey, cloudDoc);
        setWorkspace((prev) => {
          const merged: EkstrakurikulerWorkspace = { ...cloudDoc };
          currentDirty.forEach((slice) => {
            (merged as unknown as Record<string, unknown>)[slice] = prev[slice];
          });
          workspaceRef.current = merged;
          return merged;
        });
      },
      (err) => {
        if (!active) return;
        if (isFirestoreQuotaError(err)) {
          setCloudNotice(
            'Kuota Firestore habis. Perubahan baru tidak dapat disimpan ke cloud hingga kuota pulih.'
          );
        }
      }
    );

    return () => {
      active = false;
      unsubAssets();
      unsubWorkspace();
    };
  }, [activeAcademicYear, storageKey, loadFromServer]);

  const updateWorkspace = (updater: (prev: EkstrakurikulerWorkspace) => EkstrakurikulerWorkspace) => {
    if (cloudLoadStateRef.current !== 'ready') {
      showWarningToast('Tunggu data server cloud selesai dimuat sebelum mengubah data.');
      return;
    }
    setWorkspace((prev) => {
      const candidate = updater(prev);
      if (candidate === prev) return prev;
      const changedSlices = EKSTRA_SLICE_KEYS.filter((k) => candidate[k] !== prev[k]);
      if (changedSlices.length === 0) return prev;

      const next: EkstrakurikulerWorkspace = {
        ...candidate,
        academicYear: activeAcademicYear || candidate.academicYear,
      };
      workspaceRef.current = next;

      const nextDirty = new Set(dirtySlicesRef.current);
      changedSlices.forEach((slice) => nextDirty.add(slice));
      setDirtySlicesList(nextDirty);
      setSaveStatus('unsaved');
      setSaveError(null);
      return next;
    });
  };

  const commitSlicesToCloud = async (params: {
    slices: EkstraWorkspaceSliceKey[];
    nextPatch?: Partial<Pick<EkstrakurikulerWorkspace, EkstraWorkspaceSliceKey>>;
    successMessage?: string;
  }): Promise<boolean> => {
    if (cloudLoadStateRef.current !== 'ready') {
      const msg =
        'Data cloud belum siap dimuat. Muat ulang dari cloud terlebih dahulu sebelum menyimpan.';
      setSaveError(msg);
      showWarningToast(msg);
      return false;
    }
    if (isSavingRef.current) {
      showWarningToast('Penyimpanan ke cloud sedang berlangsung, mohon tunggu...');
      return false;
    }

    const uniqueSlices = Array.from(new Set(params.slices));
    if (uniqueSlices.length === 0) {
      showSuccessToast('Tidak ada perubahan baru untuk disimpan.');
      return true;
    }

    const patch: Partial<Pick<EkstrakurikulerWorkspace, EkstraWorkspaceSliceKey>> = {};
    uniqueSlices.forEach((slice) => {
      if (params.nextPatch && slice in params.nextPatch) {
        (patch as Record<string, unknown>)[slice] = params.nextPatch[slice];
      } else {
        (patch as Record<string, unknown>)[slice] = workspaceRef.current[slice];
      }
    });

    pendingRetrySaveRef.current = {
      slices: uniqueSlices,
      nextPatch: params.nextPatch,
      successMessage: params.successMessage,
    };

    isSavingRef.current = true;
    setSaveStatus('saving');
    setSaveError(null);

    const baseDoc = confirmedCloudDocRef.current;
    const expectedUpdatedAt = baseDoc ? baseDoc.updatedAt || 0 : null;

    const res = await saveCloudEkstrakurikulerSliceTx({
      academicYear: activeAcademicYear || workspaceRef.current.academicYear,
      patch,
      baseWorkspace: baseDoc,
      expectedUpdatedAt,
      fallbackWorkspaceForCreate: {
        ...workspaceRef.current,
        academicYear: activeAcademicYear || workspaceRef.current.academicYear,
      },
    });

    isSavingRef.current = false;

    if (res.ok && res.workspace) {
      if (typeof res.committedUpdatedAt === 'number') {
        ownCommittedVersionsRef.current.add(res.committedUpdatedAt);
      }
      pendingRetrySaveRef.current = null;
      confirmedCloudDocRef.current = res.workspace;

      const remainingDirty = new Set<EkstraWorkspaceSliceKey>(
        Array.from(dirtySlicesRef.current) as EkstraWorkspaceSliceKey[]
      );
      uniqueSlices.forEach((slice) => remainingDirty.delete(slice));
      setDirtySlicesList(remainingDirty);

      setWorkspace((prev) => {
        const merged: EkstrakurikulerWorkspace = { ...res.workspace! };
        remainingDirty.forEach((slice) => {
          (merged as unknown as Record<string, unknown>)[slice] = prev[slice];
        });
        workspaceRef.current = merged;
        return merged;
      });

      writeLocalEkstraMirror(storageKey, res.workspace);
      setLastSavedAt(res.workspace.updatedAt || Date.now());
      setSaveStatus(remainingDirty.size > 0 ? 'unsaved' : 'saved');
      setSaveError(null);
      setConflictCloudDoc(null);
      setCloudNotice(null);
      showSuccessToast(
        params.successMessage || 'Data Ekstrakurikuler berhasil tersimpan permanen ke cloud.'
      );
      return true;
    }

    setSaveStatus('error');
    if (res.conflict) {
      if (res.workspace) {
        setConflictCloudDoc(res.workspace);
      }
      const conflictMsg =
        res.errorMessage ||
        'Konflik data: server cloud memiliki versi lebih baru pada bagian yang sama. Muat data terbaru cloud sebelum menyimpan.';
      setSaveError(conflictMsg);
      showWarningToast('Gagal menyimpan karena konflik data cloud. Muat data terbaru cloud.');
      return false;
    }

    const errMsg = res.quotaExceeded
      ? 'Kuota Firestore habis sehingga perubahan belum tersimpan ke server cloud. Draf Anda tetap aman di halaman ini — jangan muat ulang sebelum kuota pulih atau klik Coba Simpan Ulang.'
      : res.offline
      ? 'Koneksi ke server cloud terputus. Perubahan belum tersimpan ke server dan tetap tersimpan di draf halaman ini.'
      : `Gagal menyimpan ke server cloud (${res.errorMessage || 'kesalahan jaringan'}). Draf Anda tidak hilang — silakan klik Coba Simpan Ulang.`;

    setSaveError(errMsg);
    showWarningToast(
      res.quotaExceeded
        ? 'Kuota Firestore habis — gagal menyimpan ke cloud.'
        : 'Gagal menyimpan ke server cloud. Silakan coba lagi.'
    );
    return false;
  };

  const handleApplyCloudLatest = () => {
    if (conflictCloudDoc) {
      confirmedCloudDocRef.current = conflictCloudDoc;
      workspaceRef.current = conflictCloudDoc;
      setWorkspace(conflictCloudDoc);
      writeLocalEkstraMirror(storageKey, conflictCloudDoc);
      setDirtySlicesList(new Set());
      pendingRetrySaveRef.current = null;
      setConflictCloudDoc(null);
      setSaveError(null);
      setLastSavedAt(conflictCloudDoc.updatedAt || Date.now());
      setSaveStatus('saved');
      showSuccessToast('Data terbaru dari server cloud berhasil dimuat.');
      return;
    }
    void loadFromServer();
  };

  const handleRetrySave = async () => {
    const pending = pendingRetrySaveRef.current;
    if (pending) {
      await commitSlicesToCloud(pending);
      return;
    }
    const targetSlices: EkstraWorkspaceSliceKey[] =
      dirtySlicesRef.current.size > 0
        ? (Array.from(dirtySlicesRef.current) as EkstraWorkspaceSliceKey[])
        : getSubTabDefaultSlices(activeSubTab);
    await commitSlicesToCloud({ slices: targetSlices });
  };

  const saveWorkspaceNow = async (
    successMessage?: string,
    explicitSlices?: EkstraWorkspaceSliceKey[]
  ) => {
    const dirtyList = Array.from(dirtySlicesRef.current) as EkstraWorkspaceSliceKey[];
    const targetSlices: EkstraWorkspaceSliceKey[] =
      explicitSlices && explicitSlices.length > 0
        ? Array.from(new Set<EkstraWorkspaceSliceKey>([...explicitSlices, ...dirtyList]))
        : dirtyList.length > 0
        ? dirtyList
        : getSubTabDefaultSlices(activeSubTab);
    await commitSlicesToCloud({
      slices: targetSlices,
      successMessage,
    });
  };

  const formattedLastSaved = useMemo(() => {
    if (!lastSavedAt) return 'Belum tersimpan ke cloud';
    try {
      return new Intl.DateTimeFormat('id-ID', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }).format(new Date(lastSavedAt));
    } catch {
      return '-';
    }
  }, [lastSavedAt]);

  const headmasterName = settings?.headmaster || workspace.skData.headmasterName || 'Muhamad Mansyur, S.Pd';
  const headmasterNip = settings?.headmasterNip || workspace.skData.headmasterNip || '197605142005011003';

  const allRealClasses = useMemo(() => {
    const classOrderMap = new Map<string, number>();
    const names = new Set<string>();
    accessibleClasses.forEach((c) => {
      const n = c.name.trim();
      if (n) {
        names.add(n);
        classOrderMap.set(n, c.grade);
      }
    });
    accessibleStudents.forEach((s) => {
      const n = (s.className || '').trim();
      if (n) names.add(n);
    });
    return Array.from(names).sort((a, b) => {
      const ga = classOrderMap.get(a) ?? extractGradeNumber(a) ?? 99;
      const gb = classOrderMap.get(b) ?? extractGradeNumber(b) ?? 99;
      if (ga !== gb) return ga - gb;
      return a.localeCompare(b, 'id');
    });
  }, [accessibleClasses, accessibleStudents]);

  const studentCountByClass = useMemo(() => {
    const map = new Map<string, number>();
    accessibleStudents.forEach((s) => {
      const cls = (s.className || '').trim();
      if (cls) {
        map.set(cls, (map.get(cls) || 0) + 1);
      }
    });
    return map;
  }, [accessibleStudents]);

  const attendanceEkskulOptions = useMemo(() => {
    const options: Array<{ name: string; key: string; isLegacy: boolean; label: string }> = [];
    const seenKeys = new Set<string>();

    const sortedSchedules = [...workspace.schedules].sort(
      (a, b) =>
        EKSTRA_DAYS.indexOf(a.day) - EKSTRA_DAYS.indexOf(b.day) ||
        a.timeStart.localeCompare(b.timeStart)
    );
    sortedSchedules.forEach((s) => {
      const cleanName = s.ekskulName.trim();
      const key = normalizeEkskulKey(cleanName);
      if (!cleanName || !key || seenKeys.has(key)) return;
      seenKeys.add(key);
      options.push({ name: cleanName, key, isLegacy: false, label: cleanName });
    });

    const addLegacyIfSaved = (rawName: string | undefined | null) => {
      const cleanName = String(rawName ?? '').trim();
      const key = normalizeEkskulKey(cleanName);
      if (!cleanName || !key || seenKeys.has(key)) return;
      seenKeys.add(key);
      options.push({
        name: cleanName,
        key,
        isLegacy: true,
        label: `${cleanName} (kegiatan lama)`,
      });
    };

    Object.entries(workspace.rosters || {}).forEach(([ekskulName, ids]) => {
      if (Array.isArray(ids) && ids.length > 0) {
        addLegacyIfSaved(ekskulName);
      }
    });
    workspace.studentAttendance.forEach((r) => addLegacyIfSaved(r.ekskulName));
    workspace.teacherAttendance.forEach((r) => addLegacyIfSaved(r.ekskulName));

    if (options.length === 0) {
      workspace.penanggungjawab.forEach((p) => {
        const cleanName = p.ekskulName.trim();
        const key = normalizeEkskulKey(cleanName);
        if (!cleanName || !key || seenKeys.has(key)) return;
        seenKeys.add(key);
        options.push({ name: cleanName, key, isLegacy: false, label: cleanName });
      });
    }

    return options;
  }, [
    workspace.schedules,
    workspace.rosters,
    workspace.studentAttendance,
    workspace.teacherAttendance,
    workspace.penanggungjawab,
  ]);

  const activeEkskulNames = useMemo(
    () => attendanceEkskulOptions.map((o) => o.name),
    [attendanceEkskulOptions]
  );

  const resolveActivityMeta = useCallback(
    (ekskulName: string) => {
      const targetKey = normalizeEkskulKey(ekskulName);
      const scheduleMatches = workspace.schedules.filter(
        (s) => normalizeEkskulKey(s.ekskulName) === targetKey
      );
      const pj = workspace.penanggungjawab.find(
        (p) => normalizeEkskulKey(p.ekskulName) === targetKey
      );

      if (scheduleMatches.length > 0) {
        const canonicalName = scheduleMatches[0].ekskulName.trim();
        const coordinatorName =
          scheduleMatches.find((s) => s.coordinatorName.trim())?.coordinatorName.trim() ||
          pj?.coordinatorName?.trim() ||
          '';
        const matchedTeacher = teachers.find(
          (t) => normalizeNameKey(t.name) === normalizeNameKey(coordinatorName)
        );
        const matchedPjByCoordinator = workspace.penanggungjawab.find(
          (p) => normalizeNameKey(p.coordinatorName) === normalizeNameKey(coordinatorName)
        );
        const rawNip =
          matchedTeacher?.nip ||
          matchedPjByCoordinator?.coordinatorNip ||
          (normalizeNameKey(pj?.coordinatorName) === normalizeNameKey(coordinatorName)
            ? pj?.coordinatorNip
            : '') ||
          '';
        const coordinatorNip = formatNip(rawNip) !== '-' ? formatNip(rawNip) : '';

        const targetTexts = Array.from(
          new Set(scheduleMatches.map((s) => s.targetClasses.trim()).filter(Boolean))
        );
        const targetClassesText = targetTexts.join(', ') || 'Kelas 1 – 6';
        const targetClassSet = new Set<string>();
        scheduleMatches.forEach((s) => {
          resolveTargetClassesForText(s.targetClasses, allRealClasses).forEach((cls) =>
            targetClassSet.add(cls)
          );
        });
        const targetClassList = allRealClasses.filter((cls) => targetClassSet.has(cls));
        const scheduleTimeLabel = scheduleMatches
          .map((s) => (s.timeStart ? `${s.day} ${s.timeStart}–${s.timeEnd}` : s.day))
          .join(', ');

        return {
          isScheduled: true,
          canonicalName,
          coordinatorName,
          coordinatorNip,
          targetClassesText,
          targetClassList: targetClassList.length > 0 ? targetClassList : allRealClasses,
          scheduleTimeLabel,
          firstSchedule: scheduleMatches[0],
          scheduleMatches,
          location: scheduleMatches[0]?.location || pj?.room || 'Madrasah',
          pj,
        };
      }

      const coordinatorName = pj?.coordinatorName?.trim() || '';
      const matchedTeacher = teachers.find(
        (t) => normalizeNameKey(t.name) === normalizeNameKey(coordinatorName)
      );
      const rawNip = pj?.coordinatorNip || matchedTeacher?.nip || '';
      const coordinatorNip = formatNip(rawNip) !== '-' ? formatNip(rawNip) : '';
      const targetClassesText = pj?.targetClasses?.trim() || 'Semua Kelas';
      const targetClassList = resolveTargetClassesForText(targetClassesText, allRealClasses);

      return {
        isScheduled: false,
        canonicalName: ekskulName || pj?.ekskulName || '',
        coordinatorName,
        coordinatorNip,
        targetClassesText,
        targetClassList: targetClassList.length > 0 ? targetClassList : allRealClasses,
        scheduleTimeLabel: pj?.scheduleDay || '-',
        firstSchedule: undefined,
        scheduleMatches: [] as EkstraScheduleEntry[],
        location: pj?.room || 'Madrasah',
        pj,
      };
    },
    [workspace.schedules, workspace.penanggungjawab, teachers, allRealClasses]
  );

  // ========================
  // 1. JADWAL PELAJARAN CRUD
  // ========================
  const filteredSchedules = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...workspace.schedules]
      .filter((item) => {
        if (dayFilter !== 'ALL' && item.day !== dayFilter) return false;
        if (!q) return true;
        return (
          item.ekskulName.toLowerCase().includes(q) ||
          item.coordinatorName.toLowerCase().includes(q) ||
          item.location.toLowerCase().includes(q) ||
          item.targetClasses.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const dayDiff = EKSTRA_DAYS.indexOf(a.day) - EKSTRA_DAYS.indexOf(b.day);
        if (dayDiff !== 0) return dayDiff;
        return a.timeStart.localeCompare(b.timeStart);
      });
  }, [workspace.schedules, dayFilter, searchQuery]);

  const openScheduleModal = (item?: EkstraScheduleEntry) => {
    if (item) {
      setEditingSchedule(item);
      setScheduleForm({
        day: item.day,
        timeStart: item.timeStart,
        timeEnd: item.timeEnd,
        ekskulName: item.ekskulName,
        coordinatorName: item.coordinatorName,
        targetClasses: item.targetClasses,
        location: item.location,
        notes: item.notes || '',
      });
    } else {
      setEditingSchedule(null);
      setScheduleForm({
        day: 'Senin',
        timeStart: '13.30',
        timeEnd: '15.00',
        ekskulName: activeEkskulNames[0] || '',
        coordinatorName: teachers[0]?.name || '',
        targetClasses: 'Kelas 1 – 6',
        location: 'Halaman Madrasah',
        notes: '',
      });
    }
    setIsScheduleModalOpen(true);
  };

  const handleSaveSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!scheduleForm.ekskulName.trim() || !scheduleForm.coordinatorName.trim()) {
      showWarningToast('Nama kegiatan ekstra dan pembina wajib diisi.');
      return;
    }
    const currentSchedules = workspaceRef.current.schedules;
    const nextSchedules = editingSchedule
      ? currentSchedules.map((s) =>
          s.id === editingSchedule.id ? { ...scheduleForm, id: editingSchedule.id } : s
        )
      : [...currentSchedules, { ...scheduleForm, id: `sch-ekstra-${Date.now()}` }];

    const ok = await commitSlicesToCloud({
      slices: ['schedules'],
      nextPatch: { schedules: nextSchedules },
      successMessage: editingSchedule
        ? 'Jadwal ekstrakurikuler diperbarui dan tersimpan ke cloud.'
        : 'Jadwal ekstrakurikuler ditambahkan dan tersimpan ke cloud.',
    });
    if (ok) {
      setIsScheduleModalOpen(false);
    }
  };

  const handleDeleteSchedule = async (id: string) => {
    if (cloudLoadStateRef.current !== 'ready') {
      showWarningToast('Tunggu data server cloud selesai dimuat sebelum menghapus jadwal.');
      return;
    }
    const ok = await showConfirmDialog(
      'Hapus Jadwal?',
      'Entri jadwal ini akan dihapus permanen dari cloud.',
      'Hapus',
      'Batal'
    );
    if (!ok) return;
    const nextSchedules = workspaceRef.current.schedules.filter((s) => s.id !== id);
    await commitSlicesToCloud({
      slices: ['schedules'],
      nextPatch: { schedules: nextSchedules },
      successMessage: 'Jadwal berhasil dihapus dari cloud.',
    });
  };

  // ========================
  // 2. PENANGGUNGJAWAB CRUD
  // ========================
  const filteredPj = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return workspace.penanggungjawab;
    return workspace.penanggungjawab.filter(
      (p) =>
        p.ekskulName.toLowerCase().includes(q) ||
        p.coordinatorName.toLowerCase().includes(q) ||
        p.subjectCategory.toLowerCase().includes(q) ||
        p.targetClasses.toLowerCase().includes(q)
    );
  }, [workspace.penanggungjawab, searchQuery]);

  const openPjModal = (item?: EkstraPersonInCharge) => {
    if (item) {
      setEditingPj(item);
      setPjForm({
        ekskulName: item.ekskulName,
        subjectCategory: item.subjectCategory,
        coordinatorName: item.coordinatorName,
        coordinatorNip: item.coordinatorNip || '',
        assistantNames: item.assistantNames || '',
        targetClasses: item.targetClasses,
        scheduleDay: item.scheduleDay,
        room: item.room,
        duties: item.duties,
        status: item.status,
      });
    } else {
      setEditingPj(null);
      setPjForm({
        ekskulName: '',
        subjectCategory: EKSTRA_CATEGORIES[0],
        coordinatorName: teachers[0]?.name || '',
        coordinatorNip: teachers[0]?.nip || '',
        assistantNames: '',
        targetClasses: 'Kelas 1 – 6',
        scheduleDay: 'Jumat',
        room: 'Halaman Madrasah',
        duties: 'Menyusun program latihan, membina peserta didik, dan mengevaluasi kegiatan.',
        status: 'Aktif',
      });
    }
    setIsPjModalOpen(true);
  };

  const handleSavePj = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pjForm.ekskulName.trim() || !pjForm.coordinatorName.trim()) {
      showWarningToast('Nama mapel/kegiatan ekstra dan nama penanggungjawab wajib diisi.');
      return;
    }
    const currentPj = workspaceRef.current.penanggungjawab;
    const nextPj = editingPj
      ? currentPj.map((p) => (p.id === editingPj.id ? { ...pjForm, id: editingPj.id } : p))
      : [...currentPj, { ...pjForm, id: `pj-${Date.now()}` }];

    const ok = await commitSlicesToCloud({
      slices: ['penanggungjawab'],
      nextPatch: { penanggungjawab: nextPj },
      successMessage: editingPj
        ? 'Penanggungjawab diperbarui dan tersimpan ke cloud.'
        : 'Penanggungjawab berhasil ditambahkan dan tersimpan ke cloud.',
    });
    if (ok) {
      setIsPjModalOpen(false);
    }
  };

  const handleDeletePj = async (id: string) => {
    if (cloudLoadStateRef.current !== 'ready') {
      showWarningToast('Tunggu data server cloud selesai dimuat sebelum menghapus data.');
      return;
    }
    const ok = await showConfirmDialog(
      'Hapus Penanggungjawab?',
      'Data penanggungjawab kegiatan ini akan dihapus permanen dari cloud.',
      'Hapus',
      'Batal'
    );
    if (!ok) return;
    const nextPj = workspaceRef.current.penanggungjawab.filter((p) => p.id !== id);
    await commitSlicesToCloud({
      slices: ['penanggungjawab'],
      nextPatch: { penanggungjawab: nextPj },
      successMessage: 'Data penanggungjawab dihapus dari cloud.',
    });
  };

  const handleAppendMissingPjToSk = async () => {
    if (cloudLoadStateRef.current !== 'ready') {
      showWarningToast('Tunggu data server cloud selesai dimuat terlebih dahulu.');
      return;
    }
    const prev = workspaceRef.current;
    const existingActivities = new Set(
      prev.skData.assignments.map(
        (a) => `${a.teacherName.trim().toLowerCase()}::${a.activityOrSubject.trim().toLowerCase()}`
      )
    );
    const additions: EkstraSkAssignment[] = prev.penanggungjawab
      .filter((p) => p.status === 'Aktif')
      .filter((p) => {
        const actFull = `${p.ekskulName} (${p.subjectCategory})`.trim().toLowerCase();
        const key = `${p.coordinatorName.trim().toLowerCase()}::${actFull}`;
        return !existingActivities.has(key);
      })
      .map((p, idx) => ({
        id: `sk-add-${p.id}-${Date.now()}-${idx}`,
        teacherName: p.coordinatorName,
        nip: formatNip(p.coordinatorNip) === '-' ? '' : formatNip(p.coordinatorNip),
        roleTitle: 'Penanggungjawab / Pembina Ekstrakurikuler',
        activityOrSubject: `${p.ekskulName} (${p.subjectCategory})`,
        scheduleNote: `${p.scheduleDay} · ${p.targetClasses}`,
        remarks: p.assistantNames ? `Pendamping: ${p.assistantNames}` : p.room,
      }));
    if (additions.length === 0) {
      showSuccessToast('Seluruh pembina aktif sudah ada di dalam Lampiran SK.');
      return;
    }
    const nextSkData = {
      ...prev.skData,
      assignments: [...prev.skData.assignments, ...additions],
    };
    await commitSlicesToCloud({
      slices: ['skData'],
      nextPatch: { skData: nextSkData },
      successMessage: `${additions.length} pembina aktif baru ditambahkan dan tersimpan ke Lampiran SK di cloud.`,
    });
  };

  // ========================
  // 3. DAFTAR HADIR GURU EKSTRA (OTOMATIS PER KEGIATAN & KELAS)
  // ========================
  const teacherActivityMeta = useMemo(
    () => (teacherAttEkskul !== 'ALL' ? resolveActivityMeta(teacherAttEkskul) : null),
    [teacherAttEkskul, resolveActivityMeta]
  );

  const teacherAvailableClasses = useMemo(() => {
    if (teacherAttEkskul === 'ALL' || !teacherActivityMeta) {
      return allRealClasses;
    }
    return teacherActivityMeta.targetClassList;
  }, [teacherAttEkskul, teacherActivityMeta, allRealClasses]);

  useEffect(() => {
    if (
      teacherAttClass !== 'ALL_TARGET' &&
      teacherAvailableClasses.length > 0 &&
      !teacherAvailableClasses.includes(teacherAttClass)
    ) {
      setTeacherAttClass('ALL_TARGET');
    }
  }, [teacherAttClass, teacherAvailableClasses]);

  const teacherSelectedClassLabel = useMemo(() => {
    if (teacherAttClass === 'ALL_TARGET') {
      if (teacherAttEkskul !== 'ALL' && teacherActivityMeta) {
        return `Semua Kelas Sasaran (${teacherActivityMeta.targetClassesText})`;
      }
      return 'Semua Kelas Sasaran';
    }
    return formatClassDisplayLabel(teacherAttClass);
  }, [teacherAttClass, teacherAttEkskul, teacherActivityMeta]);

  interface TeacherSessionDisplayRow {
    entry: EkstraTeacherAttendanceEntry;
    isAutoPreview: boolean;
  }

  const teacherSessionRows = useMemo<TeacherSessionDisplayRow[]>(() => {
    const selectedEkskulKey = teacherAttEkskul === 'ALL' ? null : normalizeEkskulKey(teacherAttEkskul);
    const selectedClassKey =
      teacherAttClass === 'ALL_TARGET' ? null : normalizeClassKey(teacherAttClass);

    const savedMatching = workspace.teacherAttendance.filter((rec) => {
      if (rec.date !== teacherAttDate) return false;
      if (selectedEkskulKey && normalizeEkskulKey(rec.ekskulName) !== selectedEkskulKey) {
        return false;
      }
      if (selectedClassKey) {
        const teachingInfo = resolveEntryTeachingClass(rec);
        if (teachingInfo.isAll) {
          const meta = resolveActivityMeta(rec.ekskulName);
          return meta.targetClassList.some((c) => normalizeClassKey(c) === selectedClassKey);
        }
        return teachingInfo.key === selectedClassKey;
      }
      return true;
    });

    const rows: TeacherSessionDisplayRow[] = savedMatching.map((entry) => ({
      entry,
      isAutoPreview: false,
    }));

    const buildExpectedSlots = (): Array<{
      ekskulName: string;
      coordinatorName: string;
      coordinatorNip: string;
      classLabel: string;
      scheduleInfo: string;
      timeIn: string;
      timeOut: string;
      roleLabel: string;
    }> => {
      if (teacherAttEkskul !== 'ALL' && teacherActivityMeta) {
        if (!teacherActivityMeta.coordinatorName) return [];
        const classLabel =
          teacherAttClass === 'ALL_TARGET'
            ? `Semua Kelas Sasaran (${teacherActivityMeta.targetClassesText})`
            : formatClassDisplayLabel(teacherAttClass);
        return [
          {
            ekskulName: teacherActivityMeta.canonicalName,
            coordinatorName: teacherActivityMeta.coordinatorName,
            coordinatorNip: teacherActivityMeta.coordinatorNip,
            classLabel,
            scheduleInfo: teacherActivityMeta.scheduleTimeLabel,
            timeIn: teacherActivityMeta.firstSchedule?.timeStart || '13.30',
            timeOut: teacherActivityMeta.firstSchedule?.timeEnd || '15.00',
            roleLabel: `Pembina ${teacherActivityMeta.canonicalName}`,
          },
        ];
      }

      const seenSlot = new Set<string>();
      const slots: Array<{
        ekskulName: string;
        coordinatorName: string;
        coordinatorNip: string;
        classLabel: string;
        scheduleInfo: string;
        timeIn: string;
        timeOut: string;
        roleLabel: string;
      }> = [];

      const sortedSchedules = [...workspace.schedules].sort(
        (a, b) =>
          EKSTRA_DAYS.indexOf(a.day) - EKSTRA_DAYS.indexOf(b.day) ||
          a.timeStart.localeCompare(b.timeStart)
      );

      sortedSchedules.forEach((sched) => {
        const meta = resolveActivityMeta(sched.ekskulName);
        if (
          teacherAttClass !== 'ALL_TARGET' &&
          !meta.targetClassList.includes(teacherAttClass)
        ) {
          return;
        }
        const coordName = sched.coordinatorName.trim() || meta.coordinatorName;
        if (!coordName) return;
        const slotKey = `${normalizeEkskulKey(sched.ekskulName)}::${normalizeNameKey(coordName)}`;
        if (seenSlot.has(slotKey)) return;
        seenSlot.add(slotKey);

        const classLabel =
          teacherAttClass === 'ALL_TARGET'
            ? `Semua Kelas Sasaran (${meta.targetClassesText})`
            : formatClassDisplayLabel(teacherAttClass);

        slots.push({
          ekskulName: sched.ekskulName.trim(),
          coordinatorName: coordName,
          coordinatorNip: meta.coordinatorNip,
          classLabel,
          scheduleInfo: sched.timeStart
            ? `${sched.day} ${sched.timeStart}–${sched.timeEnd}`
            : sched.day,
          timeIn: sched.timeStart || '13.30',
          timeOut: sched.timeEnd || '15.00',
          roleLabel: `Pembina ${sched.ekskulName.trim()}`,
        });
      });

      return slots;
    };

    const expectedSlots = buildExpectedSlots();
    expectedSlots.forEach((slot, idx) => {
      const slotEkskulKey = normalizeEkskulKey(slot.ekskulName);
      const slotCoordKey = normalizeNameKey(slot.coordinatorName);

      const alreadySaved = savedMatching.some((rec) => {
        return (
          normalizeEkskulKey(rec.ekskulName) === slotEkskulKey &&
          normalizeNameKey(rec.teacherName) === slotCoordKey
        );
      });

      if (!alreadySaved) {
        const matchedTeacher = teachers.find(
          (t) => normalizeNameKey(t.name) === slotCoordKey
        );
        const initialTeachingClass =
          teacherAttClass === 'ALL_TARGET'
            ? 'ALL_TARGET'
            : formatClassDisplayLabel(teacherAttClass);
        const initialClassName =
          teacherAttClass === 'ALL_TARGET'
            ? slot.classLabel
            : formatClassDisplayLabel(teacherAttClass);

        rows.push({
          isAutoPreview: true,
          entry: {
            id: `auto-eta-${teacherAttDate}-${slotEkskulKey}-${normalizeClassKey(slot.classLabel)}-${idx}`,
            date: teacherAttDate,
            ekskulName: slot.ekskulName,
            className: initialClassName,
            teachingClass: initialTeachingClass,
            scheduleInfo: slot.scheduleInfo,
            teacherId: matchedTeacher?.id || `sched-pembina-${idx}`,
            teacherName: slot.coordinatorName,
            teacherNip: slot.coordinatorNip || matchedTeacher?.nip || '',
            roleLabel: slot.roleLabel,
            status: 'HADIR',
            timeIn: slot.timeIn,
            timeOut: slot.timeOut,
            topic: teacherAttTopic || `Latihan Rutin ${slot.ekskulName}`,
            notes: '',
          },
        });
      }
    });

    return rows;
  }, [
    workspace.teacherAttendance,
    workspace.schedules,
    teacherAttDate,
    teacherAttEkskul,
    teacherAttClass,
    teacherAttTopic,
    teacherActivityMeta,
    resolveActivityMeta,
    teachers,
  ]);

  const teacherSessionRecords = useMemo(
    () => teacherSessionRows.map((r) => r.entry),
    [teacherSessionRows]
  );

  interface TeacherLandscapeRow {
    teacherName: string;
    nip: string;
    roleLabel: string;
    ekskulName: string;
    classLabel: string;
    scheduleInfo: string;
    scheduledWeekdays: number[];
  }

  const teacherLandscapeRows = useMemo<TeacherLandscapeRow[]>(() => {
    const selectedClassKey =
      teacherAttClass === 'ALL_TARGET' ? null : normalizeClassKey(teacherAttClass);

    if (teacherAttEkskul === 'ALL') {
      const sortedSchedules = [...workspace.schedules].sort(
        (a, b) =>
          EKSTRA_DAYS.indexOf(a.day) - EKSTRA_DAYS.indexOf(b.day) ||
          a.timeStart.localeCompare(b.timeStart)
      );
      const grouped = new Map<string, TeacherLandscapeRow>();

      sortedSchedules.forEach((sched) => {
        const meta = resolveActivityMeta(sched.ekskulName);
        if (
          selectedClassKey &&
          !meta.targetClassList.some((cls) => normalizeClassKey(cls) === selectedClassKey)
        ) {
          return;
        }
        const coordName = sched.coordinatorName.trim() || meta.coordinatorName;
        if (!coordName) return;
        const key = `${normalizeEkskulKey(sched.ekskulName)}::${normalizeNameKey(coordName)}`;
        const weekdays = parseWeekdaysFromDayText(sched.day);
        const slotText = sched.timeStart
          ? `${sched.day} ${sched.timeStart}–${sched.timeEnd}`
          : sched.day;

        const existing = grouped.get(key);
        if (existing) {
          weekdays.forEach((d) => {
            if (!existing.scheduledWeekdays.includes(d)) existing.scheduledWeekdays.push(d);
          });
          if (slotText && !existing.scheduleInfo.includes(slotText)) {
            existing.scheduleInfo = existing.scheduleInfo
              ? `${existing.scheduleInfo}, ${slotText}`
              : slotText;
          }
          return;
        }

        const matchedTeacher = teachers.find(
          (t) => normalizeNameKey(t.name) === normalizeNameKey(coordName)
        );
        const classLabel =
          teacherAttClass === 'ALL_TARGET'
            ? sched.targetClasses.trim() || meta.targetClassesText
            : formatClassDisplayLabel(teacherAttClass);

        grouped.set(key, {
          teacherName: coordName,
          nip: meta.coordinatorNip || (matchedTeacher?.nip ? formatNip(matchedTeacher.nip) : ''),
          roleLabel: `Pembina ${sched.ekskulName.trim()}`,
          ekskulName: sched.ekskulName.trim(),
          classLabel,
          scheduleInfo: slotText,
          scheduledWeekdays: [...weekdays],
        });
      });

      return Array.from(grouped.values());
    }

    const rows: TeacherLandscapeRow[] = [];
    const seenKeys = new Set<string>();
    const meta = teacherActivityMeta || resolveActivityMeta(teacherAttEkskul);

    const activityWeekdays: number[] = [];
    meta.scheduleMatches.forEach((s) => {
      parseWeekdaysFromDayText(s.day).forEach((d) => {
        if (!activityWeekdays.includes(d)) activityWeekdays.push(d);
      });
    });
    if (activityWeekdays.length === 0 && meta.pj?.scheduleDay) {
      parseWeekdaysFromDayText(meta.pj.scheduleDay).forEach((d) => {
        if (!activityWeekdays.includes(d)) activityWeekdays.push(d);
      });
    }

    if (meta.coordinatorName) {
      const key = normalizeNameKey(meta.coordinatorName);
      seenKeys.add(key);
      rows.push({
        teacherName: meta.coordinatorName,
        nip: meta.coordinatorNip,
        roleLabel: `Pembina ${meta.canonicalName}`,
        ekskulName: meta.canonicalName,
        classLabel: teacherSelectedClassLabel,
        scheduleInfo: meta.scheduleTimeLabel,
        scheduledWeekdays: activityWeekdays,
      });
    }

    teacherSessionRows.forEach((row) => {
      const rec = row.entry;
      const key = normalizeNameKey(rec.teacherName);
      if (!key || seenKeys.has(key)) return;
      seenKeys.add(key);
      rows.push({
        teacherName: rec.teacherName,
        nip: rec.teacherNip ? formatNip(rec.teacherNip) : '',
        roleLabel: rec.roleLabel || `Pembina ${rec.ekskulName}`,
        ekskulName: rec.ekskulName,
        classLabel: rec.className || teacherSelectedClassLabel,
        scheduleInfo: rec.scheduleInfo || meta.scheduleTimeLabel,
        scheduledWeekdays: activityWeekdays,
      });
    });

    return rows;
  }, [
    teacherAttEkskul,
    teacherAttClass,
    workspace.schedules,
    resolveActivityMeta,
    teachers,
    teacherActivityMeta,
    teacherSelectedClassLabel,
    teacherSessionRows,
  ]);

  const teacherLandscapeWeekdays = useMemo(() => {
    const set = new Set<number>();
    teacherLandscapeRows.forEach((r) => {
      r.scheduledWeekdays.forEach((d) => set.add(d));
    });
    return Array.from(set);
  }, [teacherLandscapeRows]);

  const teacherPeriodPreviewInfo = useMemo(
    () =>
      buildPeriodAttendanceColumns({
        mode: teacherPrintPeriodMode,
        monthIso: teacherPrintMonth,
        startDateIso: teacherPrintStartDate,
        endDateIso: teacherPrintEndDate,
        scheduledWeekdays: teacherLandscapeWeekdays,
      }),
    [
      teacherPrintPeriodMode,
      teacherPrintMonth,
      teacherPrintStartDate,
      teacherPrintEndDate,
      teacherLandscapeWeekdays,
    ]
  );

  const buildMergedTeacherAttendanceList = (
    currentList: EkstraTeacherAttendanceEntry[],
    rowsToInclude: TeacherSessionDisplayRow[],
    overrideStatus?: EkstraTeacherAttendanceStatus
  ): EkstraTeacherAttendanceEntry[] => {
    const nextList = [...currentList];
    const additions: EkstraTeacherAttendanceEntry[] = [];

    rowsToInclude.forEach((row, idx) => {
      // 1. If row already exists in nextList by its explicit id:
      if (!row.isAutoPreview) {
        const existIdx = nextList.findIndex((r) => r.id === row.entry.id);
        if (existIdx >= 0) {
          nextList[existIdx] = {
            ...nextList[existIdx],
            ...row.entry,
            status: overrideStatus || row.entry.status,
          };
          return;
        }
      }

      // 2. Otherwise match by composite key (date + ekskul + teacher + teachingClass):
      const rowEkskulKey = normalizeEkskulKey(row.entry.ekskulName);
      const rowTeacherKey = normalizeNameKey(row.entry.teacherName);
      const rowTeachingInfo = resolveEntryTeachingClass(row.entry);

      const existingIdx = nextList.findIndex((rec) => {
        if (rec.date !== row.entry.date) return false;
        if (normalizeEkskulKey(rec.ekskulName) !== rowEkskulKey) return false;
        if (normalizeNameKey(rec.teacherName) !== rowTeacherKey) return false;
        const recTeachingInfo = resolveEntryTeachingClass(rec);
        if (rowTeachingInfo.isAll && recTeachingInfo.isAll) return true;
        return rowTeachingInfo.key === recTeachingInfo.key;
      });

      if (existingIdx >= 0) {
        if (overrideStatus) {
          nextList[existingIdx] = {
            ...nextList[existingIdx],
            ...row.entry,
            status: overrideStatus,
          };
        } else {
          nextList[existingIdx] = {
            ...nextList[existingIdx],
            ...row.entry,
          };
        }
      } else {
        additions.push({
          ...row.entry,
          id: `eta-${row.entry.date}-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
          status: overrideStatus || row.entry.status,
        });
      }
    });

    return [...additions, ...nextList];
  };

  const handleLoadPembinaForSession = () => {
    const autoRows = teacherSessionRows.filter((r) => r.isAutoPreview);
    if (autoRows.length === 0) {
      if (teacherSessionRows.length > 0) {
        showSuccessToast('Pembina kegiatan dan kelas terpilih sudah termuat di daftar hadir.');
      } else {
        showWarningToast('Tidak ada data pembina pada Jadwal Pelajaran untuk filter terpilih.');
      }
      return;
    }

    updateWorkspace((prev) => ({
      ...prev,
      teacherAttendance: buildMergedTeacherAttendanceList(prev.teacherAttendance, autoRows),
    }));
    showSuccessToast(
      `${autoRows.length} pembina otomatis dari Jadwal Pelajaran ditambahkan ke draf. Klik Simpan Presensi untuk menyimpan ke cloud.`
    );
  };

  const handleAddSingleTeacherAtt = () => {
    if (!customTeacherId) {
      showWarningToast('Pilih guru yang akan ditambahkan.');
      return;
    }
    const found = teachers.find((t) => t.id === customTeacherId);
    if (!found) return;
    const chosenEkskul =
      teacherAttEkskul !== 'ALL' ? teacherAttEkskul : activeEkskulNames[0] || 'Ekstrakurikuler';
    const meta = resolveActivityMeta(chosenEkskul);
    const isAll = teacherAttClass === 'ALL_TARGET';
    const chosenTeachingClass = isAll ? 'ALL_TARGET' : formatClassDisplayLabel(teacherAttClass);
    const chosenClass = isAll
      ? `Semua Kelas Sasaran (${meta.targetClassesText})`
      : formatClassDisplayLabel(teacherAttClass);

    const exists = workspaceRef.current.teacherAttendance.some(
      (rec) =>
        rec.date === teacherAttDate &&
        normalizeEkskulKey(rec.ekskulName) === normalizeEkskulKey(chosenEkskul) &&
        normalizeNameKey(rec.teacherName) === normalizeNameKey(found.name) &&
        resolveEntryTeachingClass(rec).key ===
          resolveEntryTeachingClass({ teachingClass: chosenTeachingClass }).key
    );
    if (exists) {
      showWarningToast(
        `${found.name} sudah tercatat untuk ${chosenClass} pada tanggal tersebut. Pilih kelas ajar lain atau klik tombol + Kelas Lain.`
      );
      return;
    }

    updateWorkspace((prev) => ({
      ...prev,
      teacherAttendance: [
        {
          id: `eta-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          date: teacherAttDate,
          ekskulName: chosenEkskul,
          className: chosenClass,
          teachingClass: chosenTeachingClass,
          scheduleInfo: meta.scheduleTimeLabel,
          teacherId: found.id,
          teacherName: found.name,
          teacherNip: found.nip || '',
          roleLabel: found.assignedClass
            ? `Wali Kelas ${found.assignedClass}`
            : `Pendamping ${chosenEkskul}`,
          status: 'HADIR',
          timeIn: meta.firstSchedule?.timeStart || '13.30',
          timeOut: meta.firstSchedule?.timeEnd || '15.00',
          topic: teacherAttTopic || `Pembinaan ${chosenEkskul}`,
          notes: '',
        },
        ...prev.teacherAttendance,
      ],
    }));
    setCustomTeacherId('');
    showSuccessToast(
      `${found.name} (${chosenClass}) ditambahkan ke draf. Klik Simpan Presensi untuk menyimpan ke cloud.`
    );
  };

  const handleDuplicateTeacherRowForOtherClass = (row: TeacherSessionDisplayRow) => {
    const rec = row.entry;
    const meta = resolveActivityMeta(rec.ekskulName);

    // Find which target classes this teacher already has for this date & activity
    const existingClassKeys = new Set(
      workspaceRef.current.teacherAttendance
        .filter(
          (r) =>
            r.date === teacherAttDate &&
            normalizeEkskulKey(r.ekskulName) === normalizeEkskulKey(rec.ekskulName) &&
            normalizeNameKey(r.teacherName) === normalizeNameKey(rec.teacherName)
        )
        .map((r) => resolveEntryTeachingClass(r).key)
    );

    // Also include current row's teaching class
    existingClassKeys.add(resolveEntryTeachingClass(rec).key);

    // Pick next unused target class from meta.targetClassList
    const nextTargetClass =
      meta.targetClassList.find((cls) => !existingClassKeys.has(normalizeClassKey(cls))) ||
      meta.targetClassList[0] ||
      allRealClasses[0] ||
      'Kelas 4A';

    const nextTeachingClass = formatClassDisplayLabel(nextTargetClass);
    const newEntry: EkstraTeacherAttendanceEntry = {
      ...rec,
      id: `eta-${teacherAttDate}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      teachingClass: nextTeachingClass,
      className: nextTeachingClass,
      status: 'HADIR',
      notes: '',
    };

    updateWorkspace((prev) => {
      if (row.isAutoPreview) {
        const materializedSource: EkstraTeacherAttendanceEntry = {
          ...rec,
          id: `eta-${teacherAttDate}-${Date.now()}-src-${Math.random().toString(36).slice(2, 6)}`,
          teachingClass:
            rec.teachingClass ||
            (teacherAttClass === 'ALL_TARGET'
              ? 'ALL_TARGET'
              : formatClassDisplayLabel(teacherAttClass)),
          className:
            rec.className ||
            (teacherAttClass === 'ALL_TARGET'
              ? `Semua Kelas Sasaran (${meta.targetClassesText})`
              : formatClassDisplayLabel(teacherAttClass)),
        };
        return {
          ...prev,
          teacherAttendance: [newEntry, materializedSource, ...prev.teacherAttendance],
        };
      }
      return {
        ...prev,
        teacherAttendance: [newEntry, ...prev.teacherAttendance],
      };
    });

    showSuccessToast(
      `Baris ${rec.teacherName} untuk ${nextTeachingClass} ditambahkan. Klik Simpan Presensi untuk menyimpan ke cloud.`
    );
  };

  const handleUpdateTeacherTeachingClass = (
    row: TeacherSessionDisplayRow,
    newClassVal: string
  ) => {
    const meta = resolveActivityMeta(row.entry.ekskulName);
    const isAll = isAllTargetClassValue(newClassVal);
    const teachingClass = isAll ? 'ALL_TARGET' : formatClassDisplayLabel(newClassVal);
    const className = isAll
      ? `Semua Kelas Sasaran (${meta.targetClassesText})`
      : formatClassDisplayLabel(newClassVal);

    handleUpdateTeacherAttRow(row, {
      teachingClass,
      className,
    });
  };

  const handleUpdateTeacherAttRow = (
    row: TeacherSessionDisplayRow,
    patch: Partial<EkstraTeacherAttendanceEntry>
  ) => {
    updateWorkspace((prev) => {
      if (!row.isAutoPreview) {
        return {
          ...prev,
          teacherAttendance: prev.teacherAttendance.map((r) =>
            r.id === row.entry.id ? { ...r, ...patch } : r
          ),
        };
      }

      // Materialize auto preview row into real entry
      const materialized: EkstraTeacherAttendanceEntry = {
        ...row.entry,
        ...patch,
        id: `eta-${row.entry.date}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      };
      return {
        ...prev,
        teacherAttendance: [materialized, ...prev.teacherAttendance],
      };
    });
  };

  const handleMarkAllTeacherAtt = (status: EkstraTeacherAttendanceStatus) => {
    if (teacherSessionRows.length === 0) return;
    updateWorkspace((prev) => ({
      ...prev,
      teacherAttendance: buildMergedTeacherAttendanceList(
        prev.teacherAttendance,
        teacherSessionRows,
        status
      ),
    }));
    showSuccessToast(
      `Semua pembina (${teacherSessionRows.length}) pada draf sesi ini ditandai ${status}. Klik Simpan Presensi untuk menyimpan ke cloud.`
    );
  };

  const handleSaveTeacherAttendance = async () => {
    const mergedList = buildMergedTeacherAttendanceList(
      workspaceRef.current.teacherAttendance,
      teacherSessionRows
    );
    await commitSlicesToCloud({
      slices: ['teacherAttendance'],
      nextPatch: { teacherAttendance: mergedList },
      successMessage: 'Daftar Hadir Guru Ekstrakurikuler berhasil tersimpan ke cloud.',
    });
  };

  const handleDeleteTeacherAtt = (id: string) => {
    updateWorkspace((prev) => ({
      ...prev,
      teacherAttendance: prev.teacherAttendance.filter((r) => r.id !== id),
    }));
  };

  // ========================
  // 4. DAFTAR HADIR SISWA EKSTRA (OTOMATIS PER KELAS + GABUNG PESERTA MANUAL)
  // ========================
  const studentActivityMeta = useMemo(
    () => resolveActivityMeta(studentAttEkskul),
    [studentAttEkskul, resolveActivityMeta]
  );

  const studentAvailableClasses = useMemo(
    () => studentActivityMeta.targetClassList,
    [studentActivityMeta]
  );

  useEffect(() => {
    if (
      studentAttClass !== 'ALL_TARGET' &&
      studentAvailableClasses.length > 0 &&
      !studentAvailableClasses.includes(studentAttClass)
    ) {
      setStudentAttClass('ALL_TARGET');
    }
  }, [studentAttClass, studentAvailableClasses]);

  const currentEkskulRosterIds = useMemo(() => {
    if (!studentAttEkskul) return [];
    const targetKey = normalizeEkskulKey(studentAttEkskul);
    const mergedIds = new Set<string>();
    Object.entries(workspace.rosters || {}).forEach(([ekskulKeyName, ids]) => {
      if (normalizeEkskulKey(ekskulKeyName) === targetKey && Array.isArray(ids)) {
        ids.forEach((id) => mergedIds.add(id));
      }
    });
    return Array.from(mergedIds);
  }, [workspace.rosters, studentAttEkskul]);

  const manualEnrolledStudents = useMemo(() => {
    if (currentEkskulRosterIds.length === 0) return [];
    const idSet = new Set(currentEkskulRosterIds);
    return accessibleStudents
      .filter((s) => idSet.has(s.id))
      .sort((a, b) => a.className.localeCompare(b.className) || a.name.localeCompare(b.name));
  }, [accessibleStudents, currentEkskulRosterIds]);

  const studentAttMapForSession = useMemo(() => {
    const map = new Map<string, EkstraStudentAttendanceEntry>();
    const targetKey = normalizeEkskulKey(studentAttEkskul);
    workspace.studentAttendance.forEach((rec) => {
      if (rec.date === studentAttDate && normalizeEkskulKey(rec.ekskulName) === targetKey) {
        map.set(rec.studentId, rec);
      }
    });
    return map;
  }, [workspace.studentAttendance, studentAttDate, studentAttEkskul]);

  const autoTargetStudentsCount = useMemo(() => {
    const targetSet = new Set(studentAvailableClasses);
    return accessibleStudents.filter((s) => targetSet.has(s.className)).length;
  }, [accessibleStudents, studentAvailableClasses]);

  const displayedStudentParticipants = useMemo<Student[]>(() => {
    if (!studentAttEkskul) return [];
    const targetClassSet =
      studentAttClass === 'ALL_TARGET'
        ? new Set(studentAvailableClasses)
        : new Set([studentAttClass]);

    const result: Student[] = [];
    const seenIds = new Set<string>();
    const seenNis = new Set<string>();

    const pushUnique = (st: Student) => {
      if (seenIds.has(st.id)) return;
      const cleanNis = (st.nis || '').trim();
      if (cleanNis && seenNis.has(cleanNis)) return;
      seenIds.add(st.id);
      if (cleanNis) seenNis.add(cleanNis);
      result.push(st);
    };

    // 1. Otomatis dari Data Siswa sesuai kelas sasaran jadwal
    accessibleStudents.forEach((st) => {
      if (targetClassSet.has(st.className)) {
        pushUnique(st);
      }
    });

    // 2. Gabungkan peserta manual yang sudah tersimpan di rosters (tanpa menghapus kelas di luar sasaran)
    manualEnrolledStudents.forEach((st) => {
      if (studentAttClass === 'ALL_TARGET' || st.className === studentAttClass) {
        pushUnique(st);
      }
    });

    // 3. Pertahankan catatan absensi yang sudah tersimpan pada tanggal ini bila ada siswa di luar master
    studentAttMapForSession.forEach((rec) => {
      if (studentAttClass === 'ALL_TARGET' || rec.className === studentAttClass) {
        pushUnique({
          id: rec.studentId,
          nis: rec.nis || '-',
          name: rec.studentName,
          className: rec.className,
          gender: 'L',
          rfidUid: '',
          status: 'aktif',
          createdAt: rec.date || '',
        });
      }
    });

    const classOrder = new Map<string, number>();
    allRealClasses.forEach((cls, idx) => classOrder.set(cls, idx));

    return result.sort((a, b) => {
      const ca = classOrder.get(a.className) ?? extractGradeNumber(a.className) ?? 99;
      const cb = classOrder.get(b.className) ?? extractGradeNumber(b.className) ?? 99;
      if (ca !== cb) return ca - cb;
      const clsCmp = a.className.localeCompare(b.className, 'id');
      if (clsCmp !== 0) return clsCmp;
      return a.name.localeCompare(b.name, 'id');
    });
  }, [
    studentAttEkskul,
    studentAttClass,
    studentAvailableClasses,
    accessibleStudents,
    manualEnrolledStudents,
    studentAttMapForSession,
    allRealClasses,
  ]);

  const studentSelectedClassHeaderLabel = useMemo(() => {
    if (studentAttClass === 'ALL_TARGET') {
      return `Semua Kelas Sasaran (${studentActivityMeta.targetClassesText})`;
    }
    return formatClassDisplayLabel(studentAttClass);
  }, [studentAttClass, studentActivityMeta]);

  const enrolledStudents = manualEnrolledStudents;

  const handleToggleRosterStudent = (studentId: string) => {
    if (!studentAttEkskul) return;
    updateWorkspace((prev) => {
      const existing = prev.rosters[studentAttEkskul] || [];
      const exists = existing.includes(studentId);
      const nextIds = exists
        ? existing.filter((id) => id !== studentId)
        : [...existing, studentId];
      return {
        ...prev,
        rosters: {
          ...prev.rosters,
          [studentAttEkskul]: nextIds,
        },
      };
    });
  };

  const handleAddClassToRoster = (className: string) => {
    if (!studentAttEkskul) return;
    const classStudentIds = accessibleStudents
      .filter((s) => className === 'ALL' || s.className === className)
      .map((s) => s.id);
    updateWorkspace((prev) => {
      const merged = new Set([...(prev.rosters[studentAttEkskul] || []), ...classStudentIds]);
      return {
        ...prev,
        rosters: {
          ...prev.rosters,
          [studentAttEkskul]: Array.from(merged),
        },
      };
    });
    showSuccessToast(
      className === 'ALL'
        ? 'Seluruh siswa ditambahkan ke draf peserta. Klik Simpan untuk menyimpan ke cloud.'
        : `Siswa ${className} ditambahkan ke draf peserta. Klik Simpan untuk menyimpan ke cloud.`
    );
  };

  const handleSetStudentStatus = (
    studentId: string,
    status: EkstraStudentAttendanceStatus,
    notes?: string
  ) => {
    const st =
      displayedStudentParticipants.find((s) => s.id === studentId) ||
      accessibleStudents.find((s) => s.id === studentId);
    if (!st || !studentAttEkskul) return;
    const targetEkskulKey = normalizeEkskulKey(studentAttEkskul);
    updateWorkspace((prev) => {
      const idx = prev.studentAttendance.findIndex(
        (r) =>
          r.date === studentAttDate &&
          normalizeEkskulKey(r.ekskulName) === targetEkskulKey &&
          r.studentId === studentId
      );
      if (idx >= 0) {
        const updated = [...prev.studentAttendance];
        updated[idx] = {
          ...updated[idx],
          status,
          notes: notes !== undefined ? notes : updated[idx].notes,
        };
        return { ...prev, studentAttendance: updated };
      }
      const created: EkstraStudentAttendanceEntry = {
        id: `esa-${studentAttDate}-${studentId}-${Date.now()}`,
        date: studentAttDate,
        ekskulName: studentAttEkskul,
        studentId: st.id,
        studentName: st.name,
        nis: st.nis,
        className: st.className,
        status,
        notes: notes || '',
      };
      return {
        ...prev,
        studentAttendance: [created, ...prev.studentAttendance],
      };
    });
  };

  const handleMarkAllStudents = (status: EkstraStudentAttendanceStatus) => {
    if (!studentAttEkskul || displayedStudentParticipants.length === 0) return;
    const targetEkskulKey = normalizeEkskulKey(studentAttEkskul);
    const displayedIds = new Set(displayedStudentParticipants.map((s) => s.id));
    updateWorkspace((prev) => {
      // Pertahankan catatan kelas lain pada tanggal & kegiatan yang sama agar tidak terhapus
      const remaining = prev.studentAttendance.filter(
        (r) =>
          !(
            r.date === studentAttDate &&
            normalizeEkskulKey(r.ekskulName) === targetEkskulKey &&
            displayedIds.has(r.studentId)
          )
      );
      const batch: EkstraStudentAttendanceEntry[] = displayedStudentParticipants.map((st, idx) => ({
        id: `esa-${studentAttDate}-${st.id}-${idx}`,
        date: studentAttDate,
        ekskulName: studentAttEkskul,
        studentId: st.id,
        studentName: st.name,
        nis: st.nis,
        className: st.className,
        status,
        notes: studentAttMapForSession.get(st.id)?.notes || '',
      }));
      return {
        ...prev,
        studentAttendance: [...batch, ...remaining],
      };
    });
    showSuccessToast(
      `Seluruh siswa pada tampilan ini (${displayedStudentParticipants.length}) ditandai ${status} di draf. Klik Simpan Absen Siswa untuk menyimpan ke cloud.`
    );
  };

  // ========================
  // 5. DAFTAR HADIR RAPAT PEMBENTUKAN
  // ========================
  const handleLoadAllTeachersToMeeting = () => {
    const active = teachers || [];
    if (active.length === 0) {
      showWarningToast('Belum ada data guru yang terdaftar.');
      return;
    }
    updateWorkspace((prev) => {
      const existingNames = new Set(
        prev.meetingAttendees.map((a) => a.name.trim().toLowerCase())
      );
      const additions: EkstraMeetingAttendee[] = active
        .filter((t) => !existingNames.has(t.name.trim().toLowerCase()))
        .map((t, idx) => ({
          id: `att-rapat-${t.id || idx}-${Date.now()}`,
          name: t.name,
          nip: t.nip || '',
          roleOrElement: t.assignedClass
            ? `Wali Kelas ${t.assignedClass}`
            : t.assignedSubject || 'Dewan Guru',
          status: 'Hadir',
          notes: '',
        }));
      return {
        ...prev,
        meetingAttendees: [...prev.meetingAttendees, ...additions],
      };
    });
    showSuccessToast('Daftar Dewan Guru dimuat ke draf absensi rapat. Klik Simpan Daftar Hadir untuk menyimpan ke cloud.');
  };

  const handleAddAttendee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAttendeeName.trim()) {
      showWarningToast('Nama peserta rapat wajib diisi.');
      return;
    }
    const nextAttendees: EkstraMeetingAttendee[] = [
      ...workspaceRef.current.meetingAttendees,
      {
        id: `att-rapat-${Date.now()}`,
        name: newAttendeeName.trim(),
        nip: newAttendeeNip.trim(),
        roleOrElement: newAttendeeRole.trim() || 'Dewan Guru',
        status: newAttendeeStatus,
        notes: newAttendeeNotes.trim(),
      },
    ];
    const ok = await commitSlicesToCloud({
      slices: ['meetingAttendees'],
      nextPatch: { meetingAttendees: nextAttendees },
      successMessage: 'Peserta rapat ditambahkan dan tersimpan ke cloud.',
    });
    if (ok) {
      setNewAttendeeName('');
      setNewAttendeeNip('');
      setNewAttendeeRole('Dewan Guru');
      setNewAttendeeNotes('');
      setIsAttendeeModalOpen(false);
    }
  };

  // ========================
  // 6. SK PEMBAGIAN TUGAS
  // ========================
  const openSkAssignModal = (item?: EkstraSkAssignment) => {
    if (item) {
      setEditingSkAssign(item);
      setSkAssignForm({
        teacherName: item.teacherName,
        nip: item.nip || '',
        roleTitle: item.roleTitle,
        activityOrSubject: item.activityOrSubject,
        scheduleNote: item.scheduleNote,
        remarks: item.remarks || '',
      });
    } else {
      setEditingSkAssign(null);
      setSkAssignForm({
        teacherName: teachers[0]?.name || '',
        nip: teachers[0]?.nip || '',
        roleTitle: 'Pembina Ekstrakurikuler',
        activityOrSubject: activeEkskulNames[0] || '',
        scheduleNote: 'Jumat · Kelas 1 – 6',
        remarks: '',
      });
    }
    setIsSkAssignModalOpen(true);
  };

  const handleSaveSkAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!skAssignForm.teacherName.trim() || !skAssignForm.activityOrSubject.trim()) {
      showWarningToast('Nama guru dan kegiatan ekstra wajib diisi.');
      return;
    }
    const prevSk = workspaceRef.current.skData;
    const nextList = editingSkAssign
      ? prevSk.assignments.map((a) =>
          a.id === editingSkAssign.id ? { ...skAssignForm, id: editingSkAssign.id } : a
        )
      : [...prevSk.assignments, { ...skAssignForm, id: `sk-assign-${Date.now()}` }];

    const ok = await commitSlicesToCloud({
      slices: ['skData'],
      nextPatch: { skData: { ...prevSk, assignments: nextList } },
      successMessage: 'Baris Lampiran SK berhasil disimpan ke cloud.',
    });
    if (ok) {
      setIsSkAssignModalOpen(false);
    }
  };

  // ========================
  // PRINT HANDLERS FOR ALL 7 SUB-MENUS
  // ========================
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const kopHtml = useMemo(() => buildOfficialKopHtml(origin, { compact: false }), [origin]);
  const compactKopHtml = useMemo(() => buildOfficialKopHtml(origin, { compact: true }), [origin]);
  const landscapeKopHtml = useMemo(
    () => buildOfficialKopHtml(origin, { compact: true, landscape: true }),
    [origin]
  );

  const buildDocumentSpec = (
    tab: EkstraSubTab,
    blanko = false,
    variantOverride?: 'pertemuan' | 'bulanan_landscape' | 'landscape'
  ): {
    title: string;
    orientation: 'portrait' | 'landscape';
    supportsBlanko: boolean;
    extraStyles?: string;
    wrapperKop: string;
    validationError?: string;
    pages: EkstraPreviewPage[];
  } => {
    if (tab === 'jadwal') {
      const sorted = [...workspace.schedules].sort(
        (a, b) =>
          EKSTRA_DAYS.indexOf(a.day) - EKSTRA_DAYS.indexOf(b.day) ||
          a.timeStart.localeCompare(b.timeStart)
      );
      const rows =
        sorted.length > 0
          ? sorted
              .map(
                (s, i) => `
          <tr>
            <td style="text-align:center;">${i + 1}</td>
            <td style="font-weight:700;">${escHtml(s.day)}</td>
            <td style="text-align:center;white-space:nowrap;">${escHtml(s.timeStart)} – ${escHtml(s.timeEnd)}</td>
            <td style="font-weight:700;">${escHtml(s.ekskulName)}</td>
            <td>${escHtml(s.coordinatorName)}</td>
            <td style="text-align:center;">${escHtml(s.targetClasses)}</td>
            <td>${escHtml(s.location)}</td>
            <td>${escHtml(s.notes || '-')}</td>
          </tr>`
              )
              .join('')
          : `<tr><td colspan="8" style="text-align:center;padding:16px;">Belum ada jadwal ekstrakurikuler yang dicatat.</td></tr>`;

      const bodyHtml = `
        <div class="doc-title">JADWAL PELAKSANAAN KEGIATAN EKSTRAKURIKULER</div>
        <div class="doc-subtitle">MI ISLAMIYAH ROWOSARI · TAHUN PELAJARAN ${escHtml(workspace.academicYear)}</div>
        <table class="data-table">
          <thead>
            <tr>
              <th style="width:32px;">No</th>
              <th style="width:70px;">Hari</th>
              <th style="width:92px;">Waktu</th>
              <th>Nama Kegiatan Ekstrakurikuler</th>
              <th>Pembina / Penanggungjawab</th>
              <th style="width:88px;">Sasaran</th>
              <th style="width:110px;">Tempat</th>
              <th>Keterangan</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      `;

      return {
        title: 'Jadwal Ekstrakurikuler',
        orientation: 'portrait',
        supportsBlanko: false,
        wrapperKop: kopHtml,
        pages: [
          {
            id: 'jadwal-page',
            kopHtml,
            bodyHtml,
            signatureSpec: {
              city: workspace.skData.city || 'Rowosari',
              dateLabel: workspace.skData.skDate || formatDateId(getTodayIso()),
              rightTitle: 'Kepala MI Islamiyah Rowosari',
              rightName: headmasterName,
              rightNip: headmasterNip,
            },
          },
        ],
      };
    }

    if (tab === 'penanggungjawab') {
      const rows = workspace.penanggungjawab
        .map(
          (p, i) => `
      <tr>
        <td style="text-align:center;">${i + 1}</td>
        <td style="font-weight:700;">${escHtml(p.ekskulName)}</td>
        <td>${escHtml(p.subjectCategory)}</td>
        <td style="font-weight:700;">${escHtml(p.coordinatorName)}${
            formatNip(p.coordinatorNip) !== '-'
              ? `<br/><span style="font-size:10px;font-weight:400;">NIP. ${escHtml(formatNip(p.coordinatorNip))}</span>`
              : ''
          }</td>
        <td>${escHtml(p.assistantNames || '-')}</td>
        <td style="text-align:center;">${escHtml(p.targetClasses)}</td>
        <td style="text-align:center;">${escHtml(p.scheduleDay)}</td>
        <td>${escHtml(p.duties)}</td>
      </tr>`
        )
        .join('');

      const bodyHtml = `
        <div class="doc-title">DAFTAR PENANGGUNGJAWAB MAPEL &amp; KEGIATAN EKSTRAKURIKULER</div>
        <div class="doc-subtitle">MI ISLAMIYAH ROWOSARI · TAHUN PELAJARAN ${escHtml(workspace.academicYear)}</div>
        <table class="data-table">
          <thead>
            <tr>
              <th style="width:30px;">No</th>
              <th>Bidang / Nama Ekstrakurikuler</th>
              <th style="width:100px;">Kategori</th>
              <th>Penanggungjawab Utama</th>
              <th style="width:105px;">Pendamping</th>
              <th style="width:78px;">Sasaran</th>
              <th style="width:72px;">Hari</th>
              <th>Uraian Tugas Pokok</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      `;

      return {
        title: 'Daftar Penanggungjawab Ekstrakurikuler',
        orientation: 'portrait',
        supportsBlanko: false,
        wrapperKop: kopHtml,
        pages: [
          {
            id: 'pj-page',
            kopHtml,
            bodyHtml,
            signatureSpec: {
              city: workspace.skData.city || 'Rowosari',
              dateLabel: workspace.skData.skDate || formatDateId(getTodayIso()),
              rightTitle: 'Kepala MI Islamiyah Rowosari',
              rightName: headmasterName,
              rightNip: headmasterNip,
            },
          },
        ],
      };
    }

    if (tab === 'absen_guru') {
      const effectiveTeacherVariant: 'pertemuan' | 'landscape' =
        variantOverride === 'landscape'
          ? 'landscape'
          : variantOverride === 'pertemuan'
          ? 'pertemuan'
          : teacherPrintFormat;

      if (effectiveTeacherVariant === 'landscape') {
        const periodCheck = buildPeriodAttendanceColumns({
          mode: teacherPrintPeriodMode,
          monthIso: teacherPrintMonth,
          startDateIso: teacherPrintStartDate,
          endDateIso: teacherPrintEndDate,
          scheduledWeekdays: teacherLandscapeWeekdays,
        });

        const isAllActivities = teacherAttEkskul === 'ALL';
        const fallbackRightName = !isAllActivities
          ? teacherActivityMeta?.coordinatorName ||
            currentUser?.name ||
            'Pembina Ekstrakurikuler'
          : currentUser?.name || 'Koordinator Ekstrakurikuler';
        const fallbackRightNip = !isAllActivities ? teacherActivityMeta?.coordinatorNip || '' : '';

        const fallbackSignatureSpec: EkstraSignatureSpec = {
          city: workspace.skData.city || 'Rowosari',
          dateLabel: periodCheck.signatureDateLabel,
          leftTitle: 'Mengetahui,',
          leftSubtitle: 'Kepala MI Islamiyah Rowosari',
          leftName: headmasterName,
          leftNip: headmasterNip,
          rightTitle: !isAllActivities ? 'Pembina Ekstrakurikuler' : 'Koordinator Ekstrakurikuler',
          rightName: fallbackRightName,
          rightNip: fallbackRightNip,
          headmasterOnLeft: true,
          compact: true,
        };

        const landscapeExtraCss = `
          body { font-size: 10.5px; line-height: 1.22; }
          .doc-title { font-size: 12.5px; line-height: 1.2; margin: 2px 0 1px 0; }
          .doc-subtitle { font-size: 10.5px; line-height: 1.2; margin: 0 0 4px 0; }
          table.meta-table { margin-bottom: 4px; font-size: 10px; line-height: 1.2; }
          table.meta-table td { padding: 1px 4px; }
          table.ekstra-monthly-landscape-table {
            width: 100%;
            border-collapse: collapse;
            table-layout: fixed;
            font-size: 9.8px;
            line-height: 1.15;
            margin-top: 2px;
          }
          table.ekstra-monthly-landscape-table thead { display: table-header-group; }
          table.ekstra-monthly-landscape-table tr { page-break-inside: avoid; break-inside: avoid; }
          table.ekstra-monthly-landscape-table th,
          table.ekstra-monthly-landscape-table td {
            border: 1px solid #000000;
            padding: 2.5px 4px;
            vertical-align: middle;
            word-wrap: break-word;
            overflow-wrap: break-word;
          }
          table.ekstra-monthly-landscape-table th {
            background: #f1f5f9;
            font-weight: 700;
            text-align: center;
          }
          table.ekstra-monthly-landscape-table.is-dense {
            font-size: 8.6px;
            line-height: 1.12;
          }
          table.ekstra-monthly-landscape-table.is-dense th,
          table.ekstra-monthly-landscape-table.is-dense td {
            padding: 2px 1.5px;
          }
          table.ekstra-monthly-landscape-table.is-compact-rows {
            font-size: 9px;
            line-height: 1.12;
          }
          table.ekstra-monthly-landscape-table.is-compact-rows th,
          table.ekstra-monthly-landscape-table.is-compact-rows td {
            padding: 1.5px 3.5px;
          }
          table.ekstra-monthly-landscape-table.is-dense.is-compact-rows {
            font-size: 8.3px;
            line-height: 1.1;
          }
          table.ekstra-monthly-landscape-table.is-dense.is-compact-rows th,
          table.ekstra-monthly-landscape-table.is-dense.is-compact-rows td {
            padding: 1.2px 1.5px;
          }
        `;

        if (!periodCheck.valid) {
          return {
            title: `Daftar Hadir Guru Ekstrakurikuler - ${teacherSelectedClassLabel}`,
            orientation: 'landscape',
            supportsBlanko: false,
            extraStyles: landscapeExtraCss,
            wrapperKop: '',
            validationError: periodCheck.errorMessage,
            pages: [
              {
                id: 'absen-guru-landscape-invalid',
                kopHtml: landscapeKopHtml,
                bodyHtml: `
                  <div class="doc-title">DAFTAR HADIR GURU / PEMBINA EKSTRAKURIKULER</div>
                  <div class="doc-subtitle">MI ISLAMIYAH ROWOSARI · TAHUN PELAJARAN ${escHtml(
                    workspace.academicYear
                  )}</div>
                  <div style="margin:18px 0;padding:14px 16px;border:1.5px solid #dc2626;background:#fef2f2;color:#991b1b;font-weight:700;border-radius:6px;text-align:center;">
                    ${escHtml(periodCheck.errorMessage)}
                  </div>
                `,
                signatureSpec: fallbackSignatureSpec,
              },
            ],
          };
        }

        interface TeacherClassGroup {
          classKey: string;
          classLabel: string;
          rows: TeacherLandscapeRow[];
        }

        const buildTeacherClassGroups = (): TeacherClassGroup[] => {
          const isDateInPeriod = (dateIso: string): boolean => {
            if (!dateIso) return false;
            if (teacherPrintPeriodMode === 'bulan') {
              return dateIso.startsWith(teacherPrintMonth);
            }
            const start = teacherPrintStartDate || '';
            const end = teacherPrintEndDate || '';
            if (start && dateIso < start) return false;
            if (end && dateIso > end) return false;
            return true;
          };

          // Period-scoped saved records from workspace.teacherAttendance
          const periodSavedTeacherRecords = workspace.teacherAttendance.filter((rec) => {
            if (!isDateInPeriod(rec.date)) return false;
            if (teacherAttEkskul !== 'ALL') {
              return normalizeEkskulKey(rec.ekskulName) === normalizeEkskulKey(teacherAttEkskul);
            }
            return true;
          });

          // Also incorporate current active session draft entries if the session date is within the print period
          const activeSessionRecordsInPeriod = isDateInPeriod(teacherAttDate)
            ? teacherSessionRows.map((r) => r.entry).filter((rec) => {
                if (teacherAttEkskul !== 'ALL') {
                  return normalizeEkskulKey(rec.ekskulName) === normalizeEkskulKey(teacherAttEkskul);
                }
                return true;
              })
            : [];

          const targetClassesSource =
            teacherAttClass !== 'ALL_TARGET'
              ? [teacherAttClass]
              : teacherAttEkskul === 'ALL'
              ? allRealClasses
              : teacherAvailableClasses;

          const groups: TeacherClassGroup[] = [];

          targetClassesSource.forEach((cls) => {
            const clsKey = normalizeClassKey(cls);
            const clsLabel = formatClassDisplayLabel(cls);

            if (isAllActivities) {
              const sortedSchedules = [...workspace.schedules].sort(
                (a, b) =>
                  EKSTRA_DAYS.indexOf(a.day) - EKSTRA_DAYS.indexOf(b.day) ||
                  a.timeStart.localeCompare(b.timeStart)
              );
              const grouped = new Map<string, TeacherLandscapeRow>();

              sortedSchedules.forEach((sched) => {
                const schedMeta = resolveActivityMeta(sched.ekskulName);
                if (!schedMeta.targetClassList.some((c) => normalizeClassKey(c) === clsKey)) {
                  return;
                }
                const schedEkskulKey = normalizeEkskulKey(sched.ekskulName);
                const weekdays = parseWeekdaysFromDayText(sched.day);
                const slotText = sched.timeStart
                  ? `${sched.day} ${sched.timeStart}–${sched.timeEnd}`
                  : sched.day;

                // Match saved/session records for this activity that apply to this class
                const matchingRecords = [
                  ...periodSavedTeacherRecords,
                  ...activeSessionRecordsInPeriod,
                ].filter((r) => {
                  if (normalizeEkskulKey(r.ekskulName) !== schedEkskulKey) return false;
                  const info = resolveEntryTeachingClass(r, schedMeta.targetClassesText);
                  return info.isAll || info.key === clsKey;
                });

                if (matchingRecords.length > 0) {
                  matchingRecords.forEach((rec) => {
                    const teacherName = rec.teacherName.trim();
                    if (!teacherName) return;
                    const key = `${schedEkskulKey}::${normalizeNameKey(teacherName)}`;
                    const info = resolveEntryTeachingClass(rec, schedMeta.targetClassesText);
                    const rowClassLabel = info.isAll
                      ? (schedMeta.targetClassesText
                          ? `Semua Kelas Sasaran (${schedMeta.targetClassesText})`
                          : 'Semua Kelas Sasaran')
                      : clsLabel;

                    const existing = grouped.get(key);
                    if (existing) {
                      weekdays.forEach((d) => {
                        if (!existing.scheduledWeekdays.includes(d)) existing.scheduledWeekdays.push(d);
                      });
                      if (slotText && !existing.scheduleInfo.includes(slotText)) {
                        existing.scheduleInfo = existing.scheduleInfo
                          ? `${existing.scheduleInfo}, ${slotText}`
                          : slotText;
                      }
                      return;
                    }

                    const matchedTeacher = teachers.find(
                      (t) => normalizeNameKey(t.name) === normalizeNameKey(teacherName)
                    );

                    grouped.set(key, {
                      teacherName,
                      nip:
                        (rec.teacherNip ? formatNip(rec.teacherNip) : '') ||
                        schedMeta.coordinatorNip ||
                        (matchedTeacher?.nip ? formatNip(matchedTeacher.nip) : ''),
                      roleLabel: rec.roleLabel || `Pembina ${sched.ekskulName.trim()}`,
                      ekskulName: sched.ekskulName.trim(),
                      classLabel: rowClassLabel,
                      scheduleInfo: rec.scheduleInfo || slotText,
                      scheduledWeekdays: [...weekdays],
                    });
                  });
                } else {
                  // Fallback to scheduled coordinator
                  const coordName = sched.coordinatorName.trim() || schedMeta.coordinatorName;
                  if (!coordName) return;
                  const key = `${schedEkskulKey}::${normalizeNameKey(coordName)}`;
                  const existing = grouped.get(key);
                  if (existing) {
                    weekdays.forEach((d) => {
                      if (!existing.scheduledWeekdays.includes(d)) existing.scheduledWeekdays.push(d);
                    });
                    if (slotText && !existing.scheduleInfo.includes(slotText)) {
                      existing.scheduleInfo = existing.scheduleInfo
                        ? `${existing.scheduleInfo}, ${slotText}`
                        : slotText;
                    }
                    return;
                  }

                  const matchedTeacher = teachers.find(
                    (t) => normalizeNameKey(t.name) === normalizeNameKey(coordName)
                  );

                  grouped.set(key, {
                    teacherName: coordName,
                    nip:
                      schedMeta.coordinatorNip ||
                      (matchedTeacher?.nip ? formatNip(matchedTeacher.nip) : ''),
                    roleLabel: `Pembina ${sched.ekskulName.trim()}`,
                    ekskulName: sched.ekskulName.trim(),
                    classLabel: clsLabel,
                    scheduleInfo: slotText,
                    scheduledWeekdays: [...weekdays],
                  });
                }
              });

              const groupRows = Array.from(grouped.values());
              if (groupRows.length > 0) {
                groups.push({ classKey: clsKey, classLabel: clsLabel, rows: groupRows });
              }
            } else {
              // Single activity
              const meta = teacherActivityMeta || resolveActivityMeta(teacherAttEkskul);
              const actEkskulKey = normalizeEkskulKey(teacherAttEkskul);
              const activityWeekdays: number[] = [];
              meta.scheduleMatches.forEach((s) => {
                parseWeekdaysFromDayText(s.day).forEach((d) => {
                  if (!activityWeekdays.includes(d)) activityWeekdays.push(d);
                });
              });
              if (activityWeekdays.length === 0 && meta.pj?.scheduleDay) {
                parseWeekdaysFromDayText(meta.pj.scheduleDay).forEach((d) => {
                  if (!activityWeekdays.includes(d)) activityWeekdays.push(d);
                });
              }

              const matchingRecords = [
                ...periodSavedTeacherRecords,
                ...activeSessionRecordsInPeriod,
              ].filter((r) => {
                if (normalizeEkskulKey(r.ekskulName) !== actEkskulKey) return false;
                const info = resolveEntryTeachingClass(r, meta.targetClassesText);
                return info.isAll || info.key === clsKey;
              });

              const grouped = new Map<string, TeacherLandscapeRow>();

              if (matchingRecords.length > 0) {
                matchingRecords.forEach((rec) => {
                  const teacherName = rec.teacherName.trim();
                  if (!teacherName) return;
                  const key = normalizeNameKey(teacherName);
                  const info = resolveEntryTeachingClass(rec, meta.targetClassesText);
                  const rowClassLabel = info.isAll
                    ? (meta.targetClassesText
                        ? `Semua Kelas Sasaran (${meta.targetClassesText})`
                        : 'Semua Kelas Sasaran')
                    : clsLabel;

                  if (grouped.has(key)) return;

                  const matchedTeacher = teachers.find(
                    (t) => normalizeNameKey(t.name) === normalizeNameKey(teacherName)
                  );

                  grouped.set(key, {
                    teacherName,
                    nip:
                      (rec.teacherNip ? formatNip(rec.teacherNip) : '') ||
                      (normalizeNameKey(teacherName) === normalizeNameKey(meta.coordinatorName)
                        ? meta.coordinatorNip
                        : '') ||
                      (matchedTeacher?.nip ? formatNip(matchedTeacher.nip) : ''),
                    roleLabel:
                      rec.roleLabel ||
                      (normalizeNameKey(teacherName) === normalizeNameKey(meta.coordinatorName)
                        ? `Pembina ${meta.canonicalName}`
                        : `Guru Pembina ${meta.canonicalName}`),
                    ekskulName: meta.canonicalName,
                    classLabel: rowClassLabel,
                    scheduleInfo: rec.scheduleInfo || meta.scheduleTimeLabel || 'Sesuai Jadwal',
                    scheduledWeekdays: activityWeekdays,
                  });
                });
              } else {
                // Fallback to scheduled coordinator
                if (meta.coordinatorName) {
                  const matchedTeacher = teachers.find(
                    (t) => normalizeNameKey(t.name) === normalizeNameKey(meta.coordinatorName)
                  );
                  grouped.set(normalizeNameKey(meta.coordinatorName), {
                    teacherName: meta.coordinatorName,
                    nip:
                      meta.coordinatorNip ||
                      (matchedTeacher?.nip ? formatNip(matchedTeacher.nip) : ''),
                    roleLabel: `Pembina ${meta.canonicalName}`,
                    ekskulName: meta.canonicalName,
                    classLabel: clsLabel,
                    scheduleInfo: meta.scheduleTimeLabel || 'Sesuai Jadwal',
                    scheduledWeekdays: activityWeekdays,
                  });
                }
              }

              const groupRows = Array.from(grouped.values());
              if (groupRows.length > 0) {
                groups.push({ classKey: clsKey, classLabel: clsLabel, rows: groupRows });
              }
            }
          });

          if (groups.length === 0) {
            return [
              {
                classKey: 'all',
                classLabel: teacherSelectedClassLabel,
                rows: teacherLandscapeRows,
              },
            ];
          }
          return groups;
        };

        const teacherClassGroups = buildTeacherClassGroups();
        const totalClassGroups = teacherClassGroups.length;
        const activityDisplayLabel = isAllActivities
          ? 'Semua Kegiatan Terjadwal'
          : teacherAttEkskul;
        const pages: EkstraPreviewPage[] = [];

        teacherClassGroups.forEach((group, groupIdx) => {
          const groupWeekdaysSet = new Set<number>();
          group.rows.forEach((r) => {
            r.scheduledWeekdays.forEach((d) => groupWeekdaysSet.add(d));
          });
          const groupWeekdays =
            groupWeekdaysSet.size > 0 ? Array.from(groupWeekdaysSet) : teacherLandscapeWeekdays;

          const groupPeriodRes = buildPeriodAttendanceColumns({
            mode: teacherPrintPeriodMode,
            monthIso: teacherPrintMonth,
            startDateIso: teacherPrintStartDate,
            endDateIso: teacherPrintEndDate,
            scheduledWeekdays: groupWeekdays,
          });

          const columnChunks = chunkAttendanceColumns(
            groupPeriodRes.columns,
            teacherPrintPeriodMode,
            groupPeriodRes.usesScheduledDays,
            groupPeriodRes.isCrossMonth
          );

          const hasAnyMultiSchedule = group.rows.length > 1;
          const rowChunks = chunkRowsForPrintWithSignatureReserve(group.rows, {
            singlePageMax: hasAnyMultiSchedule ? 11 : 12,
            regularPageCap: hasAnyMultiSchedule ? 13 : 14,
            lastPageCap: hasAnyMultiSchedule ? 9 : 10,
            minLastPageRows: 2,
          }).map((chunk) => ({ startIdx: chunk.startIdx, rows: chunk.items }));

          const singleGroupRow = group.rows.length === 1 ? group.rows[0] : null;
          const groupRightSignerName = !isAllActivities
            ? teacherActivityMeta?.coordinatorName ||
              singleGroupRow?.teacherName ||
              fallbackRightName
            : singleGroupRow
            ? singleGroupRow.teacherName
            : currentUser?.name || 'Koordinator Ekstrakurikuler';
          const groupRightSignerNip = !isAllActivities
            ? teacherActivityMeta?.coordinatorNip || singleGroupRow?.nip || ''
            : singleGroupRow
            ? singleGroupRow.nip
            : '';
          const groupRightRoleTitle =
            !isAllActivities || singleGroupRow
              ? 'Pembina Ekstrakurikuler'
              : 'Koordinator Ekstrakurikuler';

          const groupSignatureSpec: EkstraSignatureSpec = {
            city: workspace.skData.city || 'Rowosari',
            dateLabel: groupPeriodRes.signatureDateLabel,
            leftTitle: 'Mengetahui,',
            leftSubtitle: 'Kepala MI Islamiyah Rowosari',
            leftName: headmasterName,
            leftNip: headmasterNip,
            rightTitle: groupRightRoleTitle,
            rightName: groupRightSignerName,
            rightNip: groupRightSignerNip,
            headmasterOnLeft: true,
            compact: true,
          };

          const groupScheduleLabel = !isAllActivities
            ? teacherActivityMeta?.scheduleTimeLabel && teacherActivityMeta.scheduleTimeLabel !== '-'
              ? teacherActivityMeta.scheduleTimeLabel
              : 'Sesuai Jadwal'
            : singleGroupRow
            ? singleGroupRow.scheduleInfo || 'Sesuai Jadwal'
            : Array.from(new Set(group.rows.map((r) => r.scheduleInfo).filter(Boolean))).join(', ') ||
              'Sesuai Jadwal';

          const totalPagesInGroup = columnChunks.length * rowChunks.length;

          columnChunks.forEach((cols, dateChunkIdx) => {
            rowChunks.forEach((rowChunk, rowChunkIdx) => {
              const pageInGroupIdx = dateChunkIdx * rowChunks.length + rowChunkIdx;
              const isLastPageOfClass = pageInGroupIdx === totalPagesInGroup - 1;
              const isDenseColumns = !groupPeriodRes.usesScheduledDays || cols.length > 10;
              const isCompactTeacherRows =
                rowChunk.rows.length >= 9 ||
                (isLastPageOfClass && rowChunk.rows.length >= 8);
              const teacherRowHeightPx = isCompactTeacherRows ? 24 : 28;

              const headerDateCells =
                cols.length > 0
                  ? cols
                      .map((col) =>
                        col.dayLabel
                          ? `<th style="text-align:center;line-height:1.12;padding:2px 2px;white-space:nowrap;"><div>${escHtml(
                              col.dayLabel
                            )}</div><div>${escHtml(col.dateHeaderText)}</div></th>`
                          : `<th style="text-align:center;padding:2px 1px;white-space:nowrap;">${escHtml(
                              col.dateHeaderText
                            )}</th>`
                      )
                      .join('')
                  : '<th style="text-align:center;">Tanggal Pertemuan</th>';

              const rowsHtml =
                rowChunk.rows.length === 0
                  ? `<tr><td colspan="${
                      4 + Math.max(cols.length, 1)
                    }" style="text-align:center;padding:18px;">Belum ada pembina pada Jadwal Pelajaran untuk filter kegiatan dan kelas yang dipilih.</td></tr>`
                  : rowChunk.rows
                      .map((row, idx) => {
                        const rowNumber = rowChunk.startIdx + idx + 1;
                        const dateCells =
                          cols.length > 0
                            ? cols
                                .map((col) => {
                                  const isScheduledDay =
                                    row.scheduledWeekdays.length === 0 ||
                                    row.scheduledWeekdays.includes(col.weekday);
                                  if (!isScheduledDay) {
                                    return '<td style="text-align:center;color:#64748b;background:#f8fafc;">—</td>';
                                  }
                                  return '<td></td>';
                                })
                                .join('')
                            : `<td style="text-align:center;color:#64748b;">Tidak ada jadwal pertemuan pada periode ini</td>`;

                        return `
                          <tr style="height:${teacherRowHeightPx}px;">
                            <td style="text-align:center;">${rowNumber}</td>
                            <td style="padding-left:6px;padding-right:5px;">
                              <div style="font-weight:700;">${escHtml(row.teacherName)}</div>
                              <div style="font-size:8.5px;color:#334155;">${escHtml(row.roleLabel)}</div>
                            </td>
                            <td style="padding-left:6px;padding-right:5px;">
                              <div style="font-weight:700;">${escHtml(row.ekskulName)}</div>
                              <div style="font-size:8.5px;color:#334155;">${escHtml(row.classLabel)}${
                          hasAnyMultiSchedule && row.scheduleInfo
                            ? ` · ${escHtml(row.scheduleInfo)}`
                            : ''
                        }</div>
                            </td>
                            ${dateCells}
                            <td></td>
                          </tr>`;
                      })
                      .join('');

              const noWidth = isDenseColumns ? '24px' : '28px';
              const namaWidth = isDenseColumns ? '170px' : '210px';
              const kegWidth = isDenseColumns ? '145px' : '175px';
              const ketWidth = isDenseColumns ? '68px' : '96px';

              const pageInfoParts: string[] = [];
              if (totalClassGroups > 1) {
                pageInfoParts.push(`Lembar ${group.classLabel} (${groupIdx + 1}/${totalClassGroups})`);
              }
              if (totalPagesInGroup > 1) {
                pageInfoParts.push(
                  `Halaman ${pageInGroupIdx + 1} dari ${totalPagesInGroup}${
                    !isLastPageOfClass ? ' · Bersambung' : ''
                  }`
                );
              }
              const pageInfoBadge =
                pageInfoParts.length > 0
                  ? `<div style="text-align:right;font-size:8.5px;line-height:1.1;margin-top:2px;font-style:italic;">${escHtml(
                      pageInfoParts.join(' · ')
                    )}</div>`
                  : '';

              const offDayLegend = hasAnyMultiSchedule
                ? `<tr>
                    <td style="font-weight:700;">Keterangan Kolom</td>
                    <td>:</td>
                    <td colspan="4">Kotak kosong = hari jadwal aktif untuk ceklist/paraf; tanda (—) = di luar hari jadwal kegiatan tersebut.</td>
                  </tr>`
                : '';

              const bodyHtml = `
                <div class="doc-title">DAFTAR HADIR GURU / PEMBINA EKSTRAKURIKULER</div>
                <div class="doc-subtitle">MI ISLAMIYAH ROWOSARI · TAHUN PELAJARAN ${escHtml(
                  workspace.academicYear
                )}</div>
                <table class="meta-table">
                  <tr>
                    <td style="width:118px;font-weight:700;">Kegiatan Ekstra</td>
                    <td style="width:10px;">:</td>
                    <td style="width:42%;font-weight:700;">${escHtml(activityDisplayLabel)}</td>
                    <td style="width:108px;font-weight:700;">Periode Cetak</td>
                    <td style="width:10px;">:</td>
                    <td style="font-weight:700;">${escHtml(groupPeriodRes.periodLabel)}</td>
                  </tr>
                  <tr>
                    <td style="font-weight:700;">Kelas / Sasaran</td>
                    <td>:</td>
                    <td style="font-weight:700;">${escHtml(group.classLabel)}</td>
                    <td style="font-weight:700;">Jadwal Latihan</td>
                    <td>:</td>
                    <td>${escHtml(groupScheduleLabel)}</td>
                  </tr>
                  <tr>
                    <td style="font-weight:700;">Pembina</td>
                    <td>:</td>
                    <td colspan="4">${escHtml(
                      group.rows.length > 1
                        ? `${group.rows.length} Pembina Terjadwal (${group.rows
                            .map((r) => r.teacherName)
                            .join(', ')})`
                        : groupRightSignerName
                    )}</td>
                  </tr>
                  ${offDayLegend}
                </table>
                <table class="ekstra-monthly-landscape-table${isDenseColumns ? ' is-dense' : ''}${
                  isCompactTeacherRows ? ' is-compact-rows' : ''
                }">
                  <thead>
                    <tr>
                      <th style="width:${noWidth};">No</th>
                      <th style="width:${namaWidth};">Nama Guru / Pembina</th>
                      <th style="width:${kegWidth};">Kegiatan / Kelas Ajar</th>
                      ${headerDateCells}
                      <th style="width:${ketWidth};">Keterangan</th>
                    </tr>
                  </thead>
                  <tbody>${rowsHtml}</tbody>
                </table>
                ${pageInfoBadge}
              `;

              pages.push({
                id: `absen-guru-landscape-${group.classKey}-${pageInGroupIdx + 1}`,
                kopHtml: landscapeKopHtml,
                bodyHtml,
                signatureSpec: isLastPageOfClass
                  ? { ...groupSignatureSpec, tight: isCompactTeacherRows }
                  : undefined,
                pageLabel:
                  totalPagesInGroup > 1
                    ? `${group.classLabel} · Bag. ${pageInGroupIdx + 1}/${totalPagesInGroup}`
                    : group.classLabel,
              });
            });
          });
        });

        return {
          title: `Daftar Hadir Guru Ekstrakurikuler - ${activityDisplayLabel} - ${periodCheck.periodLabel}`,
          orientation: 'landscape',
          supportsBlanko: false,
          extraStyles: landscapeExtraCss,
          wrapperKop: '',
          pages,
        };
      }

      const activeRows = teacherSessionRecords;

      const rowsHtml = blanko
        ? activeRows.length > 0
          ? activeRows
              .map(
                (r, i) => `
          <tr>
            <td style="text-align:center;">${i + 1}</td>
            <td style="font-weight:700;">${escHtml(r.teacherName)}<br/><span style="font-size:9.5px;font-weight:400;">${escHtml(r.roleLabel)}</span></td>
            <td>${escHtml(r.ekskulName)}</td>
            <td style="text-align:center;">${escHtml(resolveEntryTeachingClass(r, teacherActivityMeta?.targetClassesText).label)}</td>
            <td style="text-align:center;">${escHtml(r.scheduleInfo || `${r.timeIn || ''}–${r.timeOut || ''}`)}</td>
            <td style="text-align:center;">H / I / S / A</td>
            <td style="height:28px;">${
                i % 2 === 0 ? `${i + 1}.` : `&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;${i + 1}.`
              }</td>
          </tr>`
              )
              .join('')
          : `<tr><td colspan="7" style="text-align:center;padding:16px;">Belum ada jadwal pembina untuk filter kegiatan &amp; kelas yang dipilih.</td></tr>`
        : activeRows.length > 0
        ? activeRows
            .map(
              (r, i) => `
          <tr>
            <td style="text-align:center;">${i + 1}</td>
            <td style="font-weight:700;">${escHtml(r.teacherName)}<br/><span style="font-size:9.5px;font-weight:400;">${escHtml(r.roleLabel)}</span></td>
            <td>${escHtml(r.ekskulName)}</td>
            <td style="text-align:center;">${escHtml(resolveEntryTeachingClass(r, teacherActivityMeta?.targetClassesText).label)}</td>
            <td style="text-align:center;">${escHtml(r.scheduleInfo || `${r.timeIn || ''}–${r.timeOut || ''}`)}</td>
            <td style="text-align:center;font-weight:700;">${escHtml(r.status)}</td>
            <td>${escHtml(r.notes || r.topic || '-')}</td>
          </tr>`
            )
            .join('')
        : `<tr><td colspan="7" style="text-align:center;padding:16px;">Belum ada catatan absensi guru pembina pada filter ini.</td></tr>`;

      const bodyHtml = `
        <div class="doc-title">DAFTAR HADIR GURU / PEMBINA EKSTRAKURIKULER</div>
        <div class="doc-subtitle">MI ISLAMIYAH ROWOSARI · TAHUN PELAJARAN ${escHtml(workspace.academicYear)}</div>
        <table class="meta-table">
          <tr>
            <td style="width:120px;font-weight:700;">Hari / Tanggal</td>
            <td style="width:12px;">:</td>
            <td>${escHtml(formatDateId(teacherAttDate))}</td>
            <td style="width:120px;font-weight:700;">Kegiatan Ekstra</td>
            <td style="width:12px;">:</td>
            <td>${escHtml(teacherAttEkskul === 'ALL' ? 'Semua Kegiatan Terjadwal' : teacherAttEkskul)}</td>
          </tr>
          <tr>
            <td style="font-weight:700;">Kelas / Sasaran</td>
            <td>:</td>
            <td>${escHtml(teacherSelectedClassLabel)}</td>
            <td style="font-weight:700;">Jumlah Pembina</td>
            <td>:</td>
            <td>${activeRows.length} Guru Pembina</td>
          </tr>
        </table>
        <table class="data-table">
          <thead>
            <tr>
              <th style="width:28px;">No</th>
              <th>Nama Guru / Jabatan</th>
              <th>Kegiatan Ekstrakurikuler</th>
              <th style="width:95px;">Kelas</th>
              <th style="width:98px;">Hari / Jam</th>
              <th style="width:74px;">Status</th>
              <th style="width:120px;">${blanko ? 'Paraf / TTD' : 'Paraf / Catatan'}</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      `;

      return {
        title: 'Daftar Hadir Guru Ekstrakurikuler',
        orientation: 'portrait',
        supportsBlanko: true,
        wrapperKop: kopHtml,
        pages: [
          {
            id: 'absen-guru-page',
            kopHtml,
            bodyHtml,
            signatureSpec: {
              city: workspace.skData.city || 'Rowosari',
              dateLabel: formatDateId(teacherAttDate),
              rightTitle: 'Kepala MI Islamiyah Rowosari',
              rightName: headmasterName,
              rightNip: headmasterNip,
            },
          },
        ],
      };
    }

    if (tab === 'absen_siswa') {
      const effectiveVariant: 'pertemuan' | 'bulanan_landscape' =
        variantOverride === 'bulanan_landscape'
          ? 'bulanan_landscape'
          : variantOverride === 'pertemuan'
          ? 'pertemuan'
          : studentPrintFormat;
      const meta = studentActivityMeta;
      const resolvedPembinaName =
        meta.coordinatorName || currentUser?.name || 'Pembina Ekstrakurikuler';
      const resolvedPembinaNip = meta.coordinatorNip;

      if (effectiveVariant === 'bulanan_landscape') {
        const scheduledWeekdays: number[] = [];
        meta.scheduleMatches.forEach((s) => {
          parseWeekdaysFromDayText(s.day).forEach((d) => {
            if (!scheduledWeekdays.includes(d)) scheduledWeekdays.push(d);
          });
        });
        if (scheduledWeekdays.length === 0 && meta.pj?.scheduleDay) {
          parseWeekdaysFromDayText(meta.pj.scheduleDay).forEach((d) => {
            if (!scheduledWeekdays.includes(d)) scheduledWeekdays.push(d);
          });
        }

        const periodRes = buildPeriodAttendanceColumns({
          mode: studentPrintPeriodMode,
          monthIso: studentAttMonth,
          startDateIso: studentPrintStartDate,
          endDateIso: studentPrintEndDate,
          scheduledWeekdays,
        });

        const signatureSpec: EkstraSignatureSpec = {
          city: workspace.skData.city || 'Rowosari',
          dateLabel: periodRes.signatureDateLabel,
          leftTitle: 'Mengetahui,',
          leftSubtitle: 'Kepala MI Islamiyah Rowosari',
          leftName: headmasterName,
          leftNip: headmasterNip,
          rightTitle: 'Pembina Ekstrakurikuler',
          rightName: resolvedPembinaName,
          rightNip: resolvedPembinaNip,
          headmasterOnLeft: true,
          compact: true,
        };

        const monthlyLandscapeExtraCss = `
          body { font-size: 10.5px; line-height: 1.22; }
          .doc-title { font-size: 12.5px; line-height: 1.2; margin: 2px 0 1px 0; }
          .doc-subtitle { font-size: 10.5px; line-height: 1.2; margin: 0 0 4px 0; }
          table.meta-table { margin-bottom: 4px; font-size: 10px; line-height: 1.2; }
          table.meta-table td { padding: 1px 4px; }
          table.ekstra-monthly-landscape-table {
            width: 100%;
            border-collapse: collapse;
            table-layout: fixed;
            font-size: 9.8px;
            line-height: 1.15;
            margin-top: 2px;
          }
          table.ekstra-monthly-landscape-table thead { display: table-header-group; }
          table.ekstra-monthly-landscape-table tr { page-break-inside: avoid; break-inside: avoid; }
          table.ekstra-monthly-landscape-table th,
          table.ekstra-monthly-landscape-table td {
            border: 1px solid #000000;
            padding: 2.5px 4px;
            vertical-align: middle;
            word-wrap: break-word;
            overflow-wrap: break-word;
          }
          table.ekstra-monthly-landscape-table th {
            background: #f1f5f9;
            font-weight: 700;
            text-align: center;
          }
          table.ekstra-monthly-landscape-table.is-dense {
            font-size: 8.6px;
            line-height: 1.12;
          }
          table.ekstra-monthly-landscape-table.is-dense th,
          table.ekstra-monthly-landscape-table.is-dense td {
            padding: 2px 1.5px;
          }
          table.ekstra-monthly-landscape-table.is-compact-rows {
            font-size: 9px;
            line-height: 1.12;
          }
          table.ekstra-monthly-landscape-table.is-compact-rows th,
          table.ekstra-monthly-landscape-table.is-compact-rows td {
            padding: 1.5px 3.5px;
          }
          table.ekstra-monthly-landscape-table.is-dense.is-compact-rows {
            font-size: 8.3px;
            line-height: 1.1;
          }
          table.ekstra-monthly-landscape-table.is-dense.is-compact-rows th,
          table.ekstra-monthly-landscape-table.is-dense.is-compact-rows td {
            padding: 1.2px 1.5px;
          }
          table.ekstra-monthly-landscape-table.is-compact-rows td.col-name-singleline {
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
          }
        `;

        if (!periodRes.valid) {
          return {
            title: `Daftar Hadir ${studentAttEkskul || 'Ekstrakurikuler'} - ${studentSelectedClassHeaderLabel}`,
            orientation: 'landscape',
            supportsBlanko: false,
            extraStyles: monthlyLandscapeExtraCss,
            wrapperKop: '',
            validationError: periodRes.errorMessage,
            pages: [
              {
                id: 'absen-siswa-landscape-invalid',
                kopHtml: landscapeKopHtml,
                bodyHtml: `
                  <div class="doc-title">DAFTAR HADIR PESERTA DIDIK KEGIATAN EKSTRAKURIKULER</div>
                  <div class="doc-subtitle">MI ISLAMIYAH ROWOSARI · TAHUN PELAJARAN ${escHtml(
                    workspace.academicYear
                  )}</div>
                  <div style="margin:18px 0;padding:14px 16px;border:1.5px solid #dc2626;background:#fef2f2;color:#991b1b;font-weight:700;border-radius:6px;text-align:center;">
                    ${escHtml(periodRes.errorMessage)}
                  </div>
                `,
                signatureSpec,
              },
            ],
          };
        }

        const columnChunks = chunkAttendanceColumns(
          periodRes.columns,
          studentPrintPeriodMode,
          periodRes.usesScheduledDays,
          periodRes.isCrossMonth
        );
        const scheduleDisplayLabel =
          meta.scheduleTimeLabel && meta.scheduleTimeLabel !== '-'
            ? meta.scheduleTimeLabel
            : 'Setiap Hari';

        interface StudentClassGroup {
          classKey: string;
          classLabel: string;
          students: Student[];
        }

        const buildStudentClassGroups = (): StudentClassGroup[] => {
          if (studentAttClass !== 'ALL_TARGET') {
            return [
              {
                classKey: normalizeClassKey(studentAttClass),
                classLabel: formatClassDisplayLabel(studentAttClass),
                students: displayedStudentParticipants,
              },
            ];
          }

          if (displayedStudentParticipants.length === 0) {
            return [
              {
                classKey: 'empty',
                classLabel: studentSelectedClassHeaderLabel,
                students: [],
              },
            ];
          }

          const bucketMap = new Map<string, StudentClassGroup>();
          displayedStudentParticipants.forEach((st) => {
            const clsKey = normalizeClassKey(st.className) || 'lainnya';
            const existing = bucketMap.get(clsKey);
            if (existing) {
              existing.students.push(st);
            } else {
              bucketMap.set(clsKey, {
                classKey: clsKey,
                classLabel: formatClassDisplayLabel(st.className),
                students: [st],
              });
            }
          });

          const classOrderMap = new Map<string, number>();
          allRealClasses.forEach((cls, idx) => {
            const k = normalizeClassKey(cls);
            if (!classOrderMap.has(k)) classOrderMap.set(k, idx);
          });

          return Array.from(bucketMap.values())
            .sort((a, b) => {
              const oa = classOrderMap.get(a.classKey) ?? extractGradeNumber(a.classLabel) ?? 99;
              const ob = classOrderMap.get(b.classKey) ?? extractGradeNumber(b.classLabel) ?? 99;
              if (oa !== ob) return oa - ob;
              return a.classLabel.localeCompare(b.classLabel, 'id');
            })
            .map((grp) => ({
              ...grp,
              students: [...grp.students].sort((a, b) => a.name.localeCompare(b.name, 'id')),
            }));
        };

        const studentClassGroups = buildStudentClassGroups();
        const totalClassGroups = studentClassGroups.length;
        const pages: EkstraPreviewPage[] = [];

        studentClassGroups.forEach((group, groupIdx) => {
          const rowChunks = chunkRowsForPrintWithSignatureReserve(group.students, {
            singlePageMax: 24,
            regularPageCap: 26,
            lastPageCap: 22,
            minLastPageRows: 4,
          }).map((chunk) => ({ startIdx: chunk.startIdx, students: chunk.items }));

          const totalPagesInClass = columnChunks.length * rowChunks.length;

          columnChunks.forEach((cols, dateChunkIdx) => {
            rowChunks.forEach((rowChunk, rowChunkIdx) => {
              const classPageIdx = dateChunkIdx * rowChunks.length + rowChunkIdx;
              const isLastPageOfClass = classPageIdx === totalPagesInClass - 1;
              const isDenseColumns = !periodRes.usesScheduledDays || cols.length > 12;
              const isCompactRows =
                rowChunk.students.length >= 19 ||
                (isLastPageOfClass && rowChunk.students.length >= 18);
              const useTightSignature = isLastPageOfClass && rowChunk.students.length >= 18;

              const headerDateCells =
                cols.length > 0
                  ? cols
                      .map((col) =>
                        col.dayLabel
                          ? `<th style="text-align:center;line-height:1.12;padding:2px 2px;white-space:nowrap;"><div>${escHtml(
                              col.dayLabel
                            )}</div><div>${escHtml(col.dateHeaderText)}</div></th>`
                          : `<th style="text-align:center;padding:2px 1px;white-space:nowrap;">${escHtml(
                              col.dateHeaderText
                            )}</th>`
                      )
                      .join('')
                  : '<th style="text-align:center;">Tanggal Pertemuan</th>';

              const emptyDateCells =
                cols.length > 0
                  ? cols.map(() => '<td></td>').join('')
                  : '<td style="text-align:center;color:#64748b;">Tidak ada jadwal pada rentang ini</td>';

              const rowHeightPx =
                rowChunk.students.length === 0
                  ? 18
                  : rowChunk.students.length >= 20
                  ? 16
                  : rowChunk.students.length >= 18
                  ? 17
                  : rowChunk.students.length >= 15
                  ? 19
                  : 21;

              const monthlyRowsHtml =
                cols.length === 0
                  ? `<tr><td colspan="5" style="text-align:center;padding:18px;font-weight:700;">Tidak ada jadwal pertemuan (${escHtml(
                      scheduleDisplayLabel
                    )}) pada ${escHtml(periodRes.periodLabel)}.</td></tr>`
                  : rowChunk.students.length > 0
                  ? rowChunk.students
                      .map(
                        (st, i) => `
                  <tr style="height:${rowHeightPx}px;">
                    <td style="text-align:center;">${rowChunk.startIdx + i + 1}</td>
                    <td class="${
                      isCompactRows ? 'col-name-singleline' : ''
                    }" style="font-weight:700;padding-left:6px;padding-right:5px;">${escHtml(
                          st.name
                        )}</td>
                    <td style="text-align:center;">${escHtml(st.className)}</td>
                    ${emptyDateCells}
                    <td></td>
                  </tr>`
                      )
                      .join('')
                  : Array.from({ length: 18 }, (_, i) => `
                  <tr style="height:${rowHeightPx}px;">
                    <td style="text-align:center;">${i + 1}</td>
                    <td></td>
                    <td></td>
                    ${emptyDateCells}
                    <td></td>
                  </tr>`).join('');

              const noWidth = isDenseColumns ? '22px' : '26px';
              const namaWidth = isDenseColumns
                ? cols.length > 20
                  ? '178px'
                  : '205px'
                : '268px';
              const kelasWidth = isDenseColumns ? '40px' : '54px';
              const ketWidth = isDenseColumns ? '56px' : '112px';

              const pageInfoParts: string[] = [];
              if (totalClassGroups > 1) {
                pageInfoParts.push(
                  `Lembar ${group.classLabel} (${groupIdx + 1}/${totalClassGroups})`
                );
              }
              if (totalPagesInClass > 1) {
                pageInfoParts.push(
                  `Halaman ${classPageIdx + 1} dari ${totalPagesInClass}${
                    !isLastPageOfClass ? ' · Bersambung' : ''
                  }`
                );
              }
              const pageInfoBadge =
                pageInfoParts.length > 0
                  ? `<div style="text-align:right;font-size:8.5px;line-height:1.1;margin-top:2px;font-style:italic;">${escHtml(
                      pageInfoParts.join(' · ')
                    )}</div>`
                  : '';

              const bodyHtml = `
                <div class="doc-title">DAFTAR HADIR PESERTA DIDIK KEGIATAN EKSTRAKURIKULER</div>
                <div class="doc-subtitle">MI ISLAMIYAH ROWOSARI · TAHUN PELAJARAN ${escHtml(
                  workspace.academicYear
                )}</div>
                <table class="meta-table">
                  <tr>
                    <td style="width:118px;font-weight:700;">Kegiatan Ekstra</td>
                    <td style="width:10px;">:</td>
                    <td style="width:42%;font-weight:700;">${escHtml(studentAttEkskul || '-')}</td>
                    <td style="width:108px;font-weight:700;">Periode Cetak</td>
                    <td style="width:10px;">:</td>
                    <td style="font-weight:700;">${escHtml(periodRes.periodLabel)}</td>
                  </tr>
                  <tr>
                    <td style="font-weight:700;">Kelas</td>
                    <td>:</td>
                    <td style="font-weight:700;">${escHtml(group.classLabel)} (${group.students.length} Siswa)</td>
                    <td style="font-weight:700;">Jadwal Latihan</td>
                    <td>:</td>
                    <td>${escHtml(scheduleDisplayLabel)}</td>
                  </tr>
                  <tr>
                    <td style="font-weight:700;">Pembina</td>
                    <td>:</td>
                    <td colspan="4">${escHtml(resolvedPembinaName)}</td>
                  </tr>
                </table>
                <table class="ekstra-monthly-landscape-table${isDenseColumns ? ' is-dense' : ''}${
                  isCompactRows ? ' is-compact-rows' : ''
                }">
                  <thead>
                    <tr>
                      <th style="width:${noWidth};">No</th>
                      <th style="width:${namaWidth};">Nama Peserta</th>
                      <th style="width:${kelasWidth};">Kelas</th>
                      ${headerDateCells}
                      <th style="width:${ketWidth};">Keterangan</th>
                    </tr>
                  </thead>
                  <tbody>${monthlyRowsHtml}</tbody>
                </table>
                ${pageInfoBadge}
              `;

              pages.push({
                id: `absen-siswa-bulanan-landscape-${group.classKey}-${classPageIdx + 1}`,
                kopHtml: landscapeKopHtml,
                bodyHtml,
                signatureSpec: isLastPageOfClass
                  ? { ...signatureSpec, tight: useTightSignature }
                  : undefined,
                pageLabel:
                  totalPagesInClass > 1
                    ? `${group.classLabel} (${group.students.length} Siswa) · Bag. ${classPageIdx + 1}/${totalPagesInClass}`
                    : `${group.classLabel} (${group.students.length} Siswa)`,
              });
            });
          });
        });

        return {
          title: `Daftar Hadir ${studentAttEkskul || 'Ekstrakurikuler'} - ${studentSelectedClassHeaderLabel} - ${periodRes.periodLabel}`,
          orientation: 'landscape',
          supportsBlanko: false,
          extraStyles: monthlyLandscapeExtraCss,
          wrapperKop: '',
          pages,
        };
      }

      const rowsSource = displayedStudentParticipants;
      const rowsHtml =
        rowsSource.length > 0
          ? rowsSource
              .map((st, i) => {
                const rec = studentAttMapForSession.get(st.id);
                return `
            <tr>
              <td style="text-align:center;">${i + 1}</td>
              <td style="text-align:center;">${escHtml(st.nis)}</td>
              <td style="font-weight:700;">${escHtml(st.name)}</td>
              <td style="text-align:center;">${escHtml(st.className)}</td>
              <td style="text-align:center;font-weight:700;">${
                  blanko ? 'H / I / S / A' : escHtml(rec?.status || '-')
                }</td>
              <td>${blanko ? '' : escHtml(rec?.notes || '')}</td>
            </tr>`;
              })
              .join('')
          : `<tr><td colspan="6" style="text-align:center;padding:16px;">Belum ada siswa yang sesuai untuk kegiatan dan kelas ini.</td></tr>`;

      const bodyHtml = `
        <div class="doc-title">DAFTAR HADIR PESERTA DIDIK KEGIATAN EKSTRAKURIKULER</div>
        <div class="doc-subtitle">MI ISLAMIYAH ROWOSARI · TAHUN PELAJARAN ${escHtml(workspace.academicYear)}</div>
        <table class="meta-table">
          <tr>
            <td style="width:130px;font-weight:700;">Kegiatan Ekstra</td>
            <td style="width:12px;">:</td>
            <td>${escHtml(studentAttEkskul || '-')}</td>
            <td style="width:120px;font-weight:700;">Hari / Tanggal</td>
            <td style="width:12px;">:</td>
            <td>${escHtml(formatDateId(studentAttDate))}</td>
          </tr>
          <tr>
            <td style="font-weight:700;">Kelas / Sasaran</td>
            <td>:</td>
            <td>${escHtml(studentSelectedClassHeaderLabel)} (${rowsSource.length} Siswa)</td>
            <td style="font-weight:700;">Jadwal</td>
            <td>:</td>
            <td>${escHtml(meta.scheduleTimeLabel || '-')}</td>
          </tr>
          <tr>
            <td style="font-weight:700;">Pembina</td>
            <td>:</td>
            <td>${escHtml(resolvedPembinaName)}</td>
            <td style="font-weight:700;">Tempat</td>
            <td>:</td>
            <td>${escHtml(meta.location)}</td>
          </tr>
        </table>
        <table class="data-table">
          <thead>
            <tr>
              <th style="width:32px;">No</th>
              <th style="width:76px;">NIS</th>
              <th>Nama Lengkap Siswa</th>
              <th style="width:78px;">Kelas</th>
              <th style="width:88px;">Kehadiran</th>
              <th style="width:120px;">Keterangan / Paraf</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      `;

      return {
        title: `Daftar Hadir Siswa Ekstrakurikuler - ${studentSelectedClassHeaderLabel}`,
        orientation: 'portrait',
        supportsBlanko: true,
        wrapperKop: kopHtml,
        pages: [
          {
            id: 'absen-siswa-page',
            kopHtml,
            bodyHtml,
            signatureSpec: {
              city: workspace.skData.city || 'Rowosari',
              dateLabel: formatDateId(studentAttDate),
              leftTitle: 'Mengetahui,',
              leftSubtitle: 'Kepala MI Islamiyah Rowosari',
              leftName: headmasterName,
              leftNip: headmasterNip,
              rightTitle: 'Pembina Ekstrakurikuler',
              rightName: resolvedPembinaName,
              rightNip: resolvedPembinaNip,
              headmasterOnLeft: true,
            },
          },
        ],
      };
    }

    if (tab === 'notulen') {
      const m = workspace.minutes;
      const agendasHtml = m.agendas
        .filter((a) => a.trim())
        .map((a) => `<li style="margin-bottom:4px;">${escHtml(a)}</li>`)
        .join('');
      const decisionsHtml = m.decisions
        .filter((d) => d.trim())
        .map((d) => `<li style="margin-bottom:4px;">${escHtml(d)}</li>`)
        .join('');

      const bodyHtml = `
        <div class="doc-title">NOTULEN RAPAT PEMBENTUKAN KEGIATAN EKSTRAKURIKULER</div>
        <div class="doc-subtitle">Nomor: ${escHtml(m.docNumber)}</div>
        <table class="meta-table">
          <tr><td style="width:165px;font-weight:700;">Nama Rapat</td><td style="width:12px;">:</td><td>${escHtml(m.title)}</td></tr>
          <tr><td style="font-weight:700;">Hari / Tanggal</td><td>:</td><td>${escHtml(m.dayDate)}</td></tr>
          <tr><td style="font-weight:700;">Waktu</td><td>:</td><td>${escHtml(m.timeRange)}</td></tr>
          <tr><td style="font-weight:700;">Tempat</td><td>:</td><td>${escHtml(m.location)}</td></tr>
          <tr><td style="font-weight:700;">Sifat Rapat</td><td>:</td><td>${escHtml(m.meetingNature)}</td></tr>
          <tr><td style="font-weight:700;">Pimpinan Rapat</td><td>:</td><td>${escHtml(m.leaderName)}</td></tr>
          <tr><td style="font-weight:700;">Notulis</td><td>:</td><td>${escHtml(m.notulisName)}</td></tr>
        </table>

        <div style="margin-top:10px;font-weight:700;text-transform:uppercase;font-size:11.5px;">I. Agenda Rapat</div>
        <ol style="margin:4px 0 10px 20px;padding:0;">${agendasHtml}</ol>

        <div style="margin-top:8px;font-weight:700;text-transform:uppercase;font-size:11.5px;">II. Jalannya Rapat &amp; Pembahasan</div>
        <p style="margin:4px 0 10px 0;text-align:justify;">${escHtml(m.discussionNotes)}</p>

        <div style="margin-top:8px;font-weight:700;text-transform:uppercase;font-size:11.5px;">III. Keputusan Rapat</div>
        <ol style="margin:4px 0 10px 20px;padding:0;">${decisionsHtml}</ol>

        <div style="margin-top:8px;font-weight:700;text-transform:uppercase;font-size:11.5px;">IV. Penutup</div>
        <p style="margin:4px 0 6px 0;text-align:justify;">${escHtml(m.closingNote)}</p>
      `;

      return {
        title: 'Notulen Rapat Pembentukan Ekstrakurikuler',
        orientation: 'portrait',
        supportsBlanko: false,
        wrapperKop: kopHtml,
        pages: [
          {
            id: 'notulen-page',
            kopHtml,
            bodyHtml,
            signatureSpec: {
              city: m.city || 'Rowosari',
              dateLabel: m.signDate || m.dayDate,
              leftTitle: 'Mengetahui,',
              leftSubtitle: 'Kepala MI Islamiyah Rowosari',
              leftName: headmasterName,
              leftNip: headmasterNip,
              rightTitle: 'Notulis Rapat',
              rightName: m.notulisName,
              headmasterOnLeft: true,
            },
          },
        ],
      };
    }

    if (tab === 'absen_rapat') {
      const meta = workspace.meetingMeta;
      const rowsHtml = workspace.meetingAttendees
        .map(
          (att, i) => `
        <tr>
          <td style="text-align:center;">${i + 1}</td>
          <td style="font-weight:700;">${escHtml(att.name)}</td>
          <td>${escHtml(formatNip(att.nip))}</td>
          <td>${escHtml(att.roleOrElement)}</td>
          <td style="text-align:center;">${blanko ? 'H / I / S' : escHtml(att.status)}</td>
          <td style="height:28px;font-size:10.5px;">${
            i % 2 === 0
              ? `${i + 1}. ................`
              : `&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;${i + 1}. ................`
          }</td>
        </tr>`
        )
        .join('');

      const bodyHtml = `
        <div class="doc-title">DAFTAR HADIR RAPAT PEMBENTUKAN KEGIATAN EKSTRAKURIKULER</div>
        <div class="doc-subtitle">MI ISLAMIYAH ROWOSARI · TAHUN PELAJARAN ${escHtml(workspace.academicYear)}</div>
        <table class="meta-table">
          <tr><td style="width:155px;font-weight:700;">Agenda Rapat</td><td style="width:12px;">:</td><td>${escHtml(meta.meetingTitle)}</td></tr>
          <tr><td style="font-weight:700;">Hari / Tanggal</td><td>:</td><td>${escHtml(meta.meetingDate)}</td></tr>
          <tr><td style="font-weight:700;">Waktu / Tempat</td><td>:</td><td>${escHtml(meta.meetingTime)} · ${escHtml(meta.meetingPlace)}</td></tr>
        </table>
        <table class="data-table">
          <thead>
            <tr>
              <th style="width:32px;">No</th>
              <th>Nama Lengkap</th>
              <th style="width:125px;">NIP / NUPTK</th>
              <th>Jabatan / Unsur</th>
              <th style="width:74px;">Ket.</th>
              <th style="width:145px;">Tanda Tangan</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      `;

      return {
        title: 'Daftar Hadir Rapat Pembentukan Ekstrakurikuler',
        orientation: 'portrait',
        supportsBlanko: true,
        wrapperKop: kopHtml,
        pages: [
          {
            id: 'absen-rapat-page',
            kopHtml,
            bodyHtml,
            signatureSpec: {
              city: workspace.minutes.city || 'Rowosari',
              dateLabel: workspace.minutes.signDate || meta.meetingDate,
              leftTitle: 'Notulis,',
              leftName: meta.notulisName,
              rightTitle: 'Kepala MI Islamiyah Rowosari',
              rightName: headmasterName,
              rightNip: headmasterNip,
              headmasterOnLeft: false,
            },
          },
        ],
      };
    }

    // Tab 7: SK Pembagian Tugas (2 halaman)
    const sk = workspace.skData;
    const renderClauseList = (items: string[]) =>
      items
        .filter((item) => item.trim())
        .map(
          (item, idx) => `
          <tr>
            <td style="width:20px;vertical-align:top;padding-bottom:2px;">${idx + 1}.</td>
            <td style="text-align:justify;vertical-align:top;padding-bottom:2px;">${escHtml(item)}</td>
          </tr>`
        )
        .join('');

    const diktumRows = sk.diktum
      .map(
        (d) => `
      <tr>
        <td style="width:98px;font-weight:700;vertical-align:top;padding-bottom:3px;">${escHtml(d.label)}</td>
        <td style="width:12px;vertical-align:top;">:</td>
        <td style="text-align:justify;vertical-align:top;padding-bottom:3px;">${escHtml(d.text)}</td>
      </tr>`
      )
      .join('');

    const assignRows = sk.assignments
      .map(
        (a, i) => `
      <tr>
        <td style="text-align:center;">${i + 1}</td>
        <td style="font-weight:700;">${escHtml(a.teacherName)}</td>
        <td style="text-align:center;">${escHtml(formatNip(a.nip))}</td>
        <td>${escHtml(a.roleTitle)}</td>
        <td style="font-weight:700;">${escHtml(a.activityOrSubject)}</td>
        <td>${escHtml(a.scheduleNote)}</td>
        <td>${escHtml(a.remarks || '-')}</td>
      </tr>`
      )
      .join('');

    const skPage1Body = `
      <div class="sk-page">
        <div class="doc-title" style="margin-top:4px;font-size:13px;">SURAT KEPUTUSAN</div>
        <div class="doc-title" style="font-size:11.8px;margin:0;">KEPALA MADRASAH IBTIDAIYAH ISLAMIYAH ROWOSARI</div>
        <div class="doc-subtitle" style="margin-bottom:4px;font-size:11px;">Nomor : ${escHtml(sk.skNumber)}</div>
        <div style="text-align:center;font-weight:700;font-size:10.8px;margin-bottom:1px;">TENTANG</div>
        <div style="text-align:center;font-weight:700;font-size:11.2px;text-transform:uppercase;margin:0 12px 6px 12px;">
          ${escHtml(sk.skTitle)}
        </div>
        <div style="text-align:center;font-weight:700;font-size:10.8px;margin-bottom:6px;">
          KEPALA MI ISLAMIYAH ROWOSARI
        </div>

        <table class="meta-table" style="font-size:10.6px;margin-bottom:4px;line-height:1.28;">
          <tr>
            <td style="width:98px;font-weight:700;">Menimbang</td>
            <td style="width:12px;">:</td>
            <td><table style="width:100%;border-collapse:collapse;">${renderClauseList(sk.menimbang)}</table></td>
          </tr>
          <tr>
            <td style="font-weight:700;">Mengingat</td>
            <td>:</td>
            <td><table style="width:100%;border-collapse:collapse;">${renderClauseList(sk.mengingat)}</table></td>
          </tr>
          <tr>
            <td style="font-weight:700;">Memperhatikan</td>
            <td>:</td>
            <td><table style="width:100%;border-collapse:collapse;">${renderClauseList(sk.memperhatikan)}</table></td>
          </tr>
        </table>

        <div style="text-align:center;font-weight:700;letter-spacing:1px;margin:6px 0 4px 0;font-size:11px;">MEMUTUSKAN</div>
        <table class="meta-table" style="font-size:10.6px;margin-bottom:2px;line-height:1.28;">
          <tr>
            <td style="width:98px;font-weight:700;">Menetapkan</td>
            <td style="width:12px;">:</td>
            <td style="font-weight:700;">KEPUTUSAN KEPALA MI ISLAMIYAH ROWOSARI TENTANG ${escHtml(sk.skTitle)}.</td>
          </tr>
          ${diktumRows}
        </table>
      </div>
    `;

    const skPage2Body = `
      <div class="sk-page">
        <table class="meta-table" style="font-size:10.8px;margin-top:4px;margin-bottom:6px;">
          <tr><td style="width:140px;font-weight:700;">LAMPIRAN SK NOMOR</td><td style="width:10px;">:</td><td>${escHtml(sk.skNumber)}</td></tr>
          <tr><td style="font-weight:700;">TANGGAL</td><td>:</td><td>${escHtml(sk.skDate)}</td></tr>
          <tr><td style="font-weight:700;">TENTANG</td><td>:</td><td style="font-weight:700;">${escHtml(sk.attachmentTitle)}</td></tr>
        </table>
        <table class="data-table sk-lampiran-table">
          <thead>
            <tr>
              <th style="width:28px;">No</th>
              <th>Nama Guru / Pembina</th>
              <th style="width:112px;">NIP / NUPTK</th>
              <th>Jabatan Tugas</th>
              <th>Kegiatan Ekstra / Bidang</th>
              <th style="width:108px;">Jadwal &amp; Sasaran</th>
              <th style="width:92px;">Keterangan</th>
            </tr>
          </thead>
          <tbody>${assignRows}</tbody>
        </table>
      </div>
    `;

    const skExtraCss = `
      @page { size: A4 portrait; margin: 9mm 13mm; }
      .sk-page { font-size: 10.6px; line-height: 1.3; page-break-inside: avoid; break-inside: avoid; }
      .sk-lampiran-table { font-size: 10.4px !important; }
      .sk-lampiran-table th, .sk-lampiran-table td { padding: 4px 5px !important; }
    `;

    return {
      title: 'SK Pembagian Tugas Ekstrakurikuler',
      orientation: 'portrait',
      supportsBlanko: false,
      extraStyles: skExtraCss,
      wrapperKop: '',
      pages: [
        {
          id: 'sk-page-1',
          kopHtml: compactKopHtml,
          bodyHtml: skPage1Body,
          signatureSpec: {
            rightTopNote: `Ditetapkan di ${sk.city || 'Rowosari'}`,
            city: `Pada tanggal ${sk.skDate}`,
            dateLabel: '',
            rightTitle: 'Kepala MI Islamiyah Rowosari',
            rightName: sk.headmasterName || headmasterName,
            rightNip: sk.headmasterNip || headmasterNip,
            compact: true,
          },
        },
        {
          id: 'sk-page-2',
          kopHtml: compactKopHtml,
          bodyHtml: skPage2Body,
          signatureSpec: {
            city: sk.city || 'Rowosari',
            dateLabel: sk.skDate,
            rightTitle: 'Kepala MI Islamiyah Rowosari',
            rightName: sk.headmasterName || headmasterName,
            rightNip: sk.headmasterNip || headmasterNip,
            compact: true,
          },
        },
      ],
    };
  };

  const printDocumentForTab = (
    tab: EkstraSubTab,
    blanko = false,
    variantOverride?: 'pertemuan' | 'bulanan_landscape' | 'landscape'
  ) => {
    const docSpec = buildDocumentSpec(tab, blanko, variantOverride);
    if (docSpec.validationError) {
      showWarningToast(docSpec.validationError);
      return;
    }
    const fullBodyHtml = docSpec.pages
      .map((page, idx) => {
        const signHtml = page.signatureSpec
          ? buildEkstraSignatureBlockHtml({
              spec: page.signatureSpec,
              prefs: printAssetPrefs,
              assets: schoolAssets,
            })
          : '';
        const pageContent = `${docSpec.wrapperKop ? '' : page.kopHtml}${page.bodyHtml}${signHtml}`;
        if (docSpec.pages.length > 1) {
          return `<div class="${idx > 0 ? 'page-break' : ''}">${pageContent}</div>`;
        }
        return pageContent;
      })
      .join('');

    printHtmlDocument(
      buildPrintDocumentShell(
        docSpec.title,
        fullBodyHtml,
        docSpec.wrapperKop,
        docSpec.extraStyles || '',
        docSpec.orientation
      )
    );
  };

  const handlePrintJadwal = () => printDocumentForTab('jadwal', false);
  const handlePrintPenanggungjawab = () => printDocumentForTab('penanggungjawab', false);
  const handlePrintTeacherAttendance = (blanko = false) =>
    printDocumentForTab('absen_guru', blanko, 'pertemuan');
  const handleOpenTeacherLandscapePreview = () => {
    if (teacherPrintPeriodMode === 'rentang') {
      const check = buildPeriodAttendanceColumns({
        mode: 'rentang',
        monthIso: teacherPrintMonth,
        startDateIso: teacherPrintStartDate,
        endDateIso: teacherPrintEndDate,
        scheduledWeekdays: teacherLandscapeWeekdays,
      });
      if (!check.valid && check.errorMessage) {
        showWarningToast(check.errorMessage);
        return;
      }
    }
    setTeacherPrintFormat('landscape');
    setPreviewBlanko(false);
    setPrintModalMode('preview');
  };
  const handlePrintStudentAttendance = (blanko = false) =>
    printDocumentForTab('absen_siswa', blanko, 'pertemuan');
  const handleOpenMonthlyLandscapePreview = () => {
    if (studentPrintPeriodMode === 'rentang') {
      const check = buildPeriodAttendanceColumns({
        mode: 'rentang',
        monthIso: studentAttMonth,
        startDateIso: studentPrintStartDate,
        endDateIso: studentPrintEndDate,
        scheduledWeekdays: [],
      });
      if (!check.valid && check.errorMessage) {
        showWarningToast(check.errorMessage);
        return;
      }
    }
    setStudentPrintFormat('bulanan_landscape');
    setPreviewBlanko(false);
    setPrintModalMode('preview');
  };
  const handlePrintNotulen = () => printDocumentForTab('notulen', false);
  const handlePrintMeetingAttendance = (blanko = false) =>
    printDocumentForTab('absen_rapat', blanko);
  const handlePrintSk = () => printDocumentForTab('sk_tugas', false);

  const handlePrintCurrentSubTab = () => {
    printDocumentForTab(activeSubTab, false);
  };

  const activeDocumentSpec = buildDocumentSpec(activeSubTab, previewBlanko);
  const activeSignatureSpec: EkstraSignatureSpec =
    activeDocumentSpec.pages.find((p) => p.signatureSpec)?.signatureSpec || {
      city: workspace.skData.city || 'Rowosari',
      dateLabel: formatDateId(getTodayIso()),
      rightTitle: 'Kepala MI Islamiyah Rowosari',
      rightName: headmasterName,
      rightNip: headmasterNip,
    };

  const subTabs: { id: EkstraSubTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'jadwal', label: 'Jadwal Pelajaran', icon: CalendarDays },
    { id: 'penanggungjawab', label: 'Penanggungjawab', icon: UserCheck },
    { id: 'absen_guru', label: 'Daftar Hadir Guru', icon: GraduationCap },
    { id: 'absen_siswa', label: 'Daftar Hadir Siswa', icon: Users },
    { id: 'notulen', label: 'Notulen Rapat', icon: FileText },
    { id: 'absen_rapat', label: 'Daftar Hadir Rapat', icon: ClipboardCheck },
    { id: 'sk_tugas', label: 'SK Pembagian Tugas', icon: ScrollText },
  ];

  // Summary counts for teacher & student attendance sessions
  const teacherSessionSummary = useMemo(() => {
    const c = { HADIR: 0, IZIN: 0, SAKIT: 0, ALPA: 0, TUGAS: 0 };
    teacherSessionRecords.forEach((r) => {
      c[r.status] = (c[r.status] || 0) + 1;
    });
    return c;
  }, [teacherSessionRecords]);

  const studentSessionSummary = useMemo(() => {
    const c = { HADIR: 0, IZIN: 0, SAKIT: 0, ALPA: 0, UNSET: 0 };
    displayedStudentParticipants.forEach((st) => {
      const stRec = studentAttMapForSession.get(st.id);
      if (stRec) {
        c[stRec.status] = (c[stRec.status] || 0) + 1;
      } else {
        c.UNSET += 1;
      }
    });
    return c;
  }, [displayedStudentParticipants, studentAttMapForSession]);

  const modalFilteredStudents = useMemo(() => {
    const q = rosterSearch.trim().toLowerCase();
    return accessibleStudents
      .filter((s) => {
        if (rosterClassFilter !== 'ALL' && s.className !== rosterClassFilter) return false;
        if (!q) return true;
        return s.name.toLowerCase().includes(q) || (s.nis || '').toLowerCase().includes(q);
      })
      .sort((a, b) => a.className.localeCompare(b.className) || a.name.localeCompare(b.name));
  }, [accessibleStudents, rosterClassFilter, rosterSearch]);

  const isCloudBlocked = cloudLoadState !== 'ready';
  const isSaving = saveStatus === 'saving';

  return (
    <div className="space-y-5 max-w-[1440px] mx-auto pb-8">
      {/* Header Surface */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col gap-3">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
              Manajemen Kegiatan Ekstrakurikuler
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 tabular-nums">
              <span>Tahun Ajaran {workspace.academicYear}</span>
              <span aria-hidden="true">·</span>
              <span>{workspace.penanggungjawab.filter((p) => p.status === 'Aktif').length} Ekstrakurikuler Aktif</span>
              <span aria-hidden="true">·</span>
              <span>{workspace.schedules.length} Slot Jadwal</span>
              <span aria-hidden="true">·</span>
              <span>{workspace.skData.assignments.length} Pembina dalam SK</span>
              <span aria-hidden="true">·</span>
              <span
                className={`inline-flex items-center gap-1 font-bold ${
                  cloudLoadState === 'loading' || isSaving
                    ? 'text-slate-600'
                    : cloudLoadState === 'error' || saveStatus === 'error'
                    ? 'text-rose-700'
                    : dirtySlices.length > 0 || saveStatus === 'unsaved'
                    ? 'text-amber-700'
                    : 'text-emerald-700'
                }`}
              >
                {cloudLoadState === 'loading' || isSaving ? (
                  <Loader2 className="w-3.5 h-3.5 shrink-0 animate-spin" />
                ) : cloudLoadState === 'error' || saveStatus === 'error' ? (
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>
                  {cloudLoadState === 'loading'
                    ? 'Memuat dari Cloud...'
                    : cloudLoadState === 'error'
                    ? 'Gagal Memuat Cloud (Baca-Saja)'
                    : isSaving
                    ? 'Menyimpan ke Cloud...'
                    : saveStatus === 'error'
                    ? 'Gagal Simpan ke Cloud'
                    : dirtySlices.length > 0 || saveStatus === 'unsaved'
                    ? `Draf Belum Disimpan (${dirtySlices.length} bagian)`
                    : lastSavedAt > 0
                    ? `Tersinkron Cloud (${formattedLastSaved})`
                    : 'Siap Disimpan ke Cloud'}
                </span>
              </span>
            </p>
            {cloudNotice && !loadError && !saveError && (
              <p className="text-xs text-amber-700 mt-1.5 font-medium">{cloudNotice}</p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => void loadFromServer()}
              disabled={cloudLoadState === 'loading' || isSaving}
              className="px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-700 text-xs font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              title="Muat ulang data terbaru langsung dari server cloud"
            >
              <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${cloudLoadState === 'loading' ? 'animate-spin' : ''}`} />
              <span>Muat Ulang Cloud</span>
            </button>

            <button
              type="button"
              onClick={() => setPrintModalMode('assets')}
              className={`px-3 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                printAssetPrefs.includeHeadSign ||
                printAssetPrefs.includeStamp ||
                printAssetPrefs.includePembinaSign
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100'
                  : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
              }`}
              title="Atur posisi, ukuran, dan gambar TTD Kepala, Stempel, & TTD Pembina"
            >
              <Stamp className="w-4 h-4 shrink-0" />
              <span>Atur TTD &amp; Stempel</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setPreviewBlanko(false);
                setPrintModalMode('preview');
              }}
              className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Eye className="w-4 h-4 shrink-0" />
              <span>Pratinjau Cetak</span>
            </button>

            <button
              type="button"
              onClick={() => void saveWorkspaceNow()}
              disabled={isCloudBlocked || isSaving}
              className="px-3.5 py-2 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 disabled:opacity-50 text-emerald-800 text-xs font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Save className="w-4 h-4 shrink-0" />
              <span>{isSaving ? 'Menyimpan...' : 'Simpan Data'}</span>
            </button>

            <button
              type="button"
              onClick={handlePrintCurrentSubTab}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
            >
              <Printer className="w-4 h-4 shrink-0" />
              <span>Cetak Dokumen</span>
            </button>
          </div>
        </div>

        {cloudLoadState === 'loading' && (
          <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-700 font-medium flex items-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-emerald-600 shrink-0" />
            <span>
              Memuat data Ekstrakurikuler Tahun Ajaran {activeAcademicYear} langsung dari server cloud. Tombol ubah dan simpan menunggu konfirmasi server...
            </span>
          </div>
        )}

        {loadError && (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <div className="font-extrabold">Gagal Memuat Data Cloud (Mode Baca-Saja)</div>
                <p className="text-rose-800 leading-relaxed">{loadError}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void loadFromServer()}
              className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold flex items-center gap-1.5 shrink-0 self-start sm:self-center cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Muat Ulang dari Cloud</span>
            </button>
          </div>
        )}

        {saveError && !loadError && (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <div className="font-extrabold">Penyimpanan ke Cloud Belum Terkonfirmasi</div>
                <p className="text-rose-800 leading-relaxed">{saveError}</p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {conflictCloudDoc ? (
                <button
                  type="button"
                  onClick={handleApplyCloudLatest}
                  className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Muat Data Terbaru Cloud</span>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={() => void handleRetrySave()}
                    className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>Coba Simpan Ulang</span>
                  </button>
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={() => void loadFromServer()}
                    className="px-3 py-2 rounded-xl border border-rose-200 bg-white hover:bg-rose-100 text-rose-800 font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Muat Ulang dari Cloud</span>
                  </button>
                </>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Sub-navigation 7 Module Tabs */}
      <div className="bg-white border border-slate-200 rounded-2xl p-2 overflow-x-auto">
        <div className="flex items-center gap-1.5 min-w-max">
          {subTabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeSubTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveSubTab(tab.id)}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* =========================== */}
      {/* TAB 1: JADWAL PELAJARAN     */}
      {/* =========================== */}
      {activeSubTab === 'jadwal' && (
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-extrabold text-slate-900">
                Jadwal Pelajaran &amp; Latihan Ekstrakurikuler
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Atur hari, waktu, pembina, kelas sasaran, dan lokasi latihan setiap kegiatan ekstrakurikuler.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0 self-start sm:self-auto">
              <button
                type="button"
                disabled={isCloudBlocked || isSaving}
                onClick={() =>
                  void saveWorkspaceNow(
                    'Jadwal Pelajaran Ekstrakurikuler berhasil tersimpan ke cloud.',
                    ['schedules']
                  )
                }
                className="px-3 py-2 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 disabled:opacity-50 text-emerald-800 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{isSaving ? 'Menyimpan...' : 'Simpan Jadwal'}</span>
              </button>
              <button
                type="button"
                disabled={isCloudBlocked || isSaving}
                onClick={() => openScheduleModal()}
                className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Tambah Jadwal</span>
              </button>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari kegiatan ekstra, pembina, atau lokasi..."
                className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-800 focus:bg-white focus:outline-hidden focus:border-emerald-600"
              />
            </div>
            <select
              value={dayFilter}
              onChange={(e) => setDayFilter(e.target.value)}
              className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 focus:outline-hidden focus:border-emerald-600 cursor-pointer"
            >
              <option value="ALL">Semua Hari (Senin – Sabtu)</option>
              {EKSTRA_DAYS.map((d) => (
                <option key={d} value={d}>
                  Hari {d}
                </option>
              ))}
            </select>
          </div>

          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
                  <th className="py-2.5 px-3 w-10 text-center">No</th>
                  <th className="py-2.5 px-3">Hari</th>
                  <th className="py-2.5 px-3">Waktu</th>
                  <th className="py-2.5 px-3">Kegiatan Ekstrakurikuler</th>
                  <th className="py-2.5 px-3">Pembina / Koordinator</th>
                  <th className="py-2.5 px-3">Sasaran</th>
                  <th className="py-2.5 px-3">Tempat</th>
                  <th className="py-2.5 px-3">Catatan</th>
                  <th className="py-2.5 px-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredSchedules.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-10 text-center text-slate-500 font-medium">
                      Belum ada jadwal untuk filter yang dipilih.
                    </td>
                  </tr>
                ) : (
                  filteredSchedules.map((item, idx) => (
                    <tr key={item.id} className="hover:bg-slate-50/80">
                      <td className="py-2.5 px-3 text-center tabular-nums text-slate-500 font-semibold">
                        {idx + 1}
                      </td>
                      <td className="py-2.5 px-3 font-bold text-slate-900 whitespace-nowrap">
                        {item.day}
                      </td>
                      <td className="py-2.5 px-3 tabular-nums whitespace-nowrap text-slate-700 font-semibold">
                        {item.timeStart} – {item.timeEnd}
                      </td>
                      <td className="py-2.5 px-3 font-bold text-emerald-800">
                        {item.ekskulName}
                      </td>
                      <td className="py-2.5 px-3 text-slate-800 font-medium">
                        {item.coordinatorName}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">
                        {item.targetClasses}
                      </td>
                      <td className="py-2.5 px-3 text-slate-700">{item.location}</td>
                      <td className="py-2.5 px-3 text-slate-500">{item.notes || '—'}</td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            disabled={isCloudBlocked || isSaving}
                            onClick={() => openScheduleModal(item)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 disabled:opacity-40 cursor-pointer"
                            title="Edit Jadwal"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={isCloudBlocked || isSaving}
                            onClick={() => void handleDeleteSchedule(item.id)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-rose-700 hover:bg-rose-50 disabled:opacity-40 cursor-pointer"
                            title="Hapus Jadwal"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* =========================== */}
      {/* TAB 2: PENANGGUNGJAWAB      */}
      {/* =========================== */}
      {activeSubTab === 'penanggungjawab' && (
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-extrabold text-slate-900">
                Penanggungjawab Setiap Mapel &amp; Kegiatan Ekstrakurikuler
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Menetapkan koordinator utama, pendamping, sasaran kelas, dan uraian tugas setiap kegiatan ekstra.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={isCloudBlocked || isSaving}
                onClick={() => void handleAppendMissingPjToSk()}
                className="px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-700 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ScrollText className="w-3.5 h-3.5" />
                <span>Tambahkan ke Lampiran SK</span>
              </button>
              <button
                type="button"
                disabled={isCloudBlocked || isSaving}
                onClick={() =>
                  void saveWorkspaceNow(
                    'Data Penanggungjawab Ekstrakurikuler berhasil tersimpan ke cloud.',
                    ['penanggungjawab']
                  )
                }
                className="px-3 py-2 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 disabled:opacity-50 text-emerald-800 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{isSaving ? 'Menyimpan...' : 'Simpan'}</span>
              </button>
              <button
                type="button"
                disabled={isCloudBlocked || isSaving}
                onClick={() => openPjModal()}
                className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Tambah Penanggungjawab</span>
              </button>
            </div>
          </div>

          <div className="relative max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari kegiatan ekstra, kategori, atau nama pembina..."
              className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-800 focus:bg-white focus:outline-hidden focus:border-emerald-600"
            />
          </div>

          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
                  <th className="py-2.5 px-3 w-10 text-center">No</th>
                  <th className="py-2.5 px-3">Mapel / Kegiatan Ekstra</th>
                  <th className="py-2.5 px-3">Penanggungjawab</th>
                  <th className="py-2.5 px-3">Pendamping</th>
                  <th className="py-2.5 px-3">Jadwal &amp; Sasaran</th>
                  <th className="py-2.5 px-3">Tugas Pokok</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredPj.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-slate-500 font-medium">
                      Tidak ada data penanggungjawab ditemukan.
                    </td>
                  </tr>
                ) : (
                  filteredPj.map((item, idx) => (
                    <tr key={item.id} className="hover:bg-slate-50/80">
                      <td className="py-2.5 px-3 text-center tabular-nums text-slate-500 font-semibold">
                        {idx + 1}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-bold text-slate-900">{item.ekskulName}</div>
                        <div className="text-[11px] text-slate-500">{item.subjectCategory} · {item.room}</div>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-bold text-emerald-800">{item.coordinatorName}</div>
                        <div className="text-[11px] text-slate-500 tabular-nums">
                          NIP. {formatNip(item.coordinatorNip)}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-slate-700">{item.assistantNames || '—'}</td>
                      <td className="py-2.5 px-3 text-slate-700">
                        <div className="font-semibold">{item.scheduleDay}</div>
                        <div className="text-[11px] text-slate-500">{item.targetClasses}</div>
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 max-w-xs">{item.duties}</td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span
                          className={`text-[11px] font-bold ${
                            item.status === 'Aktif' ? 'text-emerald-700' : 'text-slate-400'
                          }`}
                        >
                          {item.status}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            disabled={isCloudBlocked || isSaving}
                            onClick={() => openPjModal(item)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 disabled:opacity-40 cursor-pointer"
                            title="Edit Penanggungjawab"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={isCloudBlocked || isSaving}
                            onClick={() => void handleDeletePj(item.id)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-rose-700 hover:bg-rose-50 disabled:opacity-40 cursor-pointer"
                            title="Hapus"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* =========================== */}
      {/* TAB 3: DAFTAR HADIR GURU    */}
      {/* =========================== */}
      {activeSubTab === 'absen_guru' && (
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-extrabold text-slate-900">
                Daftar Hadir Guru / Pembina Ekstrakurikuler
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Pilih kegiatan dan kelas sasaran untuk memuat guru pembina otomatis sesuai Jadwal Pelajaran terbaru.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={isCloudBlocked || isSaving}
                onClick={handleLoadPembinaForSession}
                className="px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-700 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5 text-emerald-600" />
                <span>Muat Pembina ke Draf</span>
              </button>
              <button
                type="button"
                disabled={isCloudBlocked || isSaving}
                onClick={() => handleMarkAllTeacherAtt('HADIR')}
                className="px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-700 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                <span>Hadir Semua</span>
              </button>
              <button
                type="button"
                disabled={isCloudBlocked || isSaving}
                onClick={() => void handleSaveTeacherAttendance()}
                className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{isSaving ? 'Menyimpan...' : 'Simpan Presensi'}</span>
              </button>
              <button
                type="button"
                onClick={() => handlePrintTeacherAttendance(true)}
                className="px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Cetak Blanko</span>
              </button>
              <button
                type="button"
                onClick={handleOpenTeacherLandscapePreview}
                className="px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Cetak Landscape</span>
              </button>
            </div>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Kegiatan / Mapel Ekstra</label>
                <select
                  value={teacherAttEkskul}
                  onChange={(e) => setTeacherAttEkskul(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-800 cursor-pointer"
                >
                  <option value="ALL">Semua Kegiatan Terjadwal</option>
                  {attendanceEkskulOptions.map((opt) => (
                    <option key={opt.key} value={opt.name}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Pilih Kelas Sasaran</label>
                <select
                  value={teacherAttClass}
                  onChange={(e) => setTeacherAttClass(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-800 cursor-pointer"
                >
                  <option value="ALL_TARGET">
                    {teacherAttEkskul !== 'ALL' && teacherActivityMeta
                      ? `Semua Kelas Sasaran (${teacherActivityMeta.targetClassesText})`
                      : 'Semua Kelas Sasaran'}
                  </option>
                  {teacherAvailableClasses.map((cls) => (
                    <option key={cls} value={cls}>
                      {formatClassDisplayLabel(cls)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Tanggal Pertemuan (Harian)</label>
                <input
                  type="date"
                  value={teacherAttDate}
                  onChange={(e) => setTeacherAttDate(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-800 tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Topik / Materi Default</label>
                <input
                  type="text"
                  value={teacherAttTopic}
                  onChange={(e) => setTeacherAttTopic(e.target.value)}
                  placeholder="Contoh: Latihan Rutin & Evaluasi"
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-medium text-slate-800"
                />
              </div>
            </div>

            <div className="pt-2.5 border-t border-slate-200/80 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-bold text-slate-600">Periode Cetak Landscape:</span>
                <div className="inline-flex rounded-xl bg-white p-0.5 border border-slate-200">
                  <button
                    type="button"
                    onClick={() => setTeacherPrintPeriodMode('bulan')}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-colors ${
                      teacherPrintPeriodMode === 'bulan'
                        ? 'bg-emerald-600 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Per Bulan
                  </button>
                  <button
                    type="button"
                    onClick={() => setTeacherPrintPeriodMode('rentang')}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-colors ${
                      teacherPrintPeriodMode === 'rentang'
                        ? 'bg-emerald-600 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Rentang Tanggal
                  </button>
                </div>

                {teacherPrintPeriodMode === 'bulan' ? (
                  <input
                    type="month"
                    value={teacherPrintMonth}
                    onChange={(e) => {
                      if (e.target.value) setTeacherPrintMonth(e.target.value);
                    }}
                    className="px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-800 tabular-nums"
                  />
                ) : (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <input
                      type="date"
                      value={teacherPrintStartDate}
                      onChange={(e) => setTeacherPrintStartDate(e.target.value)}
                      className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-800 tabular-nums"
                    />
                    <span className="text-xs font-bold text-slate-500">s.d.</span>
                    <input
                      type="date"
                      value={teacherPrintEndDate}
                      onChange={(e) => setTeacherPrintEndDate(e.target.value)}
                      className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-800 tabular-nums"
                    />
                  </div>
                )}
              </div>

              {!teacherPeriodPreviewInfo.valid && teacherPeriodPreviewInfo.errorMessage ? (
                <div role="alert" className="text-xs font-bold text-rose-700 bg-rose-50 border border-rose-200 px-3 py-1.5 rounded-xl">
                  {teacherPeriodPreviewInfo.errorMessage}
                </div>
              ) : (
                <div className="text-[11px] font-semibold text-slate-600 tabular-nums">
                  Periode aktif: <span className="font-bold text-slate-900">{teacherPeriodPreviewInfo.periodLabel}</span> ·{' '}
                  <span className="text-emerald-700 font-bold">{teacherPeriodPreviewInfo.columns.length} tanggal pertemuan</span>
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-white border border-slate-200 rounded-xl px-3.5 py-2.5">
            <div className="text-xs text-slate-600 font-semibold flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums">
              <span className="text-slate-900 font-bold">{formatDateId(teacherAttDate)}</span>
              <span aria-hidden="true">·</span>
              <span className="text-slate-800 font-bold">{teacherSelectedClassLabel}</span>
              <span aria-hidden="true">·</span>
              <span className="text-emerald-700">Hadir: {teacherSessionSummary.HADIR}</span>
              <span className="text-sky-700">Izin: {teacherSessionSummary.IZIN}</span>
              <span className="text-amber-700">Sakit: {teacherSessionSummary.SAKIT}</span>
              <span className="text-indigo-700">Tugas: {teacherSessionSummary.TUGAS}</span>
              <span className="text-rose-700">Alpa: {teacherSessionSummary.ALPA}</span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <select
                value={customTeacherId}
                onChange={(e) => setCustomTeacherId(e.target.value)}
                className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-800 cursor-pointer max-w-[200px]"
              >
                <option value="">+ Tambah Guru Pendamping...</option>
                {teachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={!customTeacherId}
                onClick={handleAddSingleTeacherAtt}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-900 disabled:opacity-40 text-white text-xs font-bold shrink-0 cursor-pointer"
              >
                Tambah
              </button>
            </div>
          </div>

          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
                  <th className="py-2.5 px-3 w-10 text-center">No</th>
                  <th className="py-2.5 px-3">Nama Guru / Jabatan</th>
                  <th className="py-2.5 px-3 min-w-[190px]">Kegiatan &amp; Kelas Ajar</th>
                  <th className="py-2.5 px-3">Hari / Jam Jadwal</th>
                  <th className="py-2.5 px-3">Materi Pembinaan</th>
                  <th className="py-2.5 px-3 w-32">Status</th>
                  <th className="py-2.5 px-3">Paraf / Catatan</th>
                  <th className="py-2.5 px-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {teacherSessionRows.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-slate-500 font-medium">
                      Belum ada pembina pada Jadwal Pelajaran untuk kegiatan &amp; kelas ini. Tambahkan guru secara manual di atas atau atur di Jadwal Pelajaran.
                    </td>
                  </tr>
                ) : (
                  teacherSessionRows.map((row, idx) => {
                    const rec = row.entry;
                    return (
                      <tr key={rec.id} className="hover:bg-slate-50/80">
                        <td className="py-2 px-3 text-center tabular-nums text-slate-500 font-semibold">
                          {idx + 1}
                        </td>
                        <td className="py-2 px-3">
                          <div className="font-bold text-slate-900">{rec.teacherName}</div>
                          <div className="text-[11px] text-slate-500">{rec.roleLabel}</div>
                        </td>
                        <td className="py-2 px-3">
                          <div className="font-bold text-emerald-800 leading-tight">{rec.ekskulName}</div>
                          <div className="mt-1">
                            {(() => {
                              const rowMeta = resolveActivityMeta(rec.ekskulName);
                              const teachingInfo = resolveEntryTeachingClass(
                                rec,
                                rowMeta.targetClassesText
                              );
                              const availableClassOptions =
                                rowMeta.targetClassList.length > 0
                                  ? rowMeta.targetClassList
                                  : allRealClasses;
                              const currentSelectVal = teachingInfo.isAll
                                ? 'ALL_TARGET'
                                : teachingInfo.rawValue;

                              return (
                                <select
                                  value={currentSelectVal}
                                  onChange={(e) =>
                                    handleUpdateTeacherTeachingClass(row, e.target.value)
                                  }
                                  className="w-full max-w-[210px] px-2 py-1 bg-white border border-slate-200 rounded-md text-[11px] font-semibold text-slate-800 cursor-pointer shadow-xs focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500"
                                  title="Pilih kelas ajar untuk guru ini pada kegiatan dan tanggal ini"
                                >
                                  <option value="ALL_TARGET">
                                    Semua Kelas Sasaran {rowMeta.targetClassesText ? `(${rowMeta.targetClassesText})` : ''}
                                  </option>
                                  {availableClassOptions.map((cls) => {
                                    const displayLabel = formatClassDisplayLabel(cls);
                                    return (
                                      <option key={cls} value={displayLabel}>
                                        {displayLabel}
                                      </option>
                                    );
                                  })}
                                </select>
                              );
                            })()}
                          </div>
                        </td>
                        <td className="py-2 px-3 whitespace-nowrap">
                          <div className="text-[11px] font-bold text-slate-800">
                            {rec.scheduleInfo || 'Sesuai Jadwal'}
                          </div>
                          <div className="flex items-center gap-1 tabular-nums mt-1">
                            <input
                              type="text"
                              value={rec.timeIn || ''}
                              onChange={(e) =>
                                handleUpdateTeacherAttRow(row, { timeIn: e.target.value })
                              }
                              className="w-12 px-1 py-0.5 bg-slate-50 border border-slate-200 rounded text-[11px] text-center"
                            />
                            <span>–</span>
                            <input
                              type="text"
                              value={rec.timeOut || ''}
                              onChange={(e) =>
                                handleUpdateTeacherAttRow(row, { timeOut: e.target.value })
                              }
                              className="w-12 px-1 py-0.5 bg-slate-50 border border-slate-200 rounded text-[11px] text-center"
                            />
                          </div>
                        </td>
                        <td className="py-2 px-3">
                          <input
                            type="text"
                            value={rec.topic || ''}
                            onChange={(e) =>
                              handleUpdateTeacherAttRow(row, { topic: e.target.value })
                            }
                            placeholder="Materi pertemuan..."
                            className="w-full min-w-[150px] px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs"
                          />
                        </td>
                        <td className="py-2 px-3">
                          <select
                            value={rec.status}
                            onChange={(e) =>
                              handleUpdateTeacherAttRow(row, {
                                status: e.target.value as EkstraTeacherAttendanceStatus,
                              })
                            }
                            className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-bold text-slate-800 cursor-pointer"
                          >
                            <option value="HADIR">HADIR</option>
                            <option value="IZIN">IZIN</option>
                            <option value="SAKIT">SAKIT</option>
                            <option value="TUGAS">TUGAS</option>
                            <option value="ALPA">ALPA</option>
                          </select>
                        </td>
                        <td className="py-2 px-3">
                          <input
                            type="text"
                            value={rec.notes || ''}
                            onChange={(e) =>
                              handleUpdateTeacherAttRow(row, { notes: e.target.value })
                            }
                            placeholder="Paraf / catatan..."
                            className="w-full min-w-[120px] px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs"
                          />
                        </td>
                        <td className="py-2 px-3 text-right whitespace-nowrap">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleDuplicateTeacherRowForOtherClass(row)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 cursor-pointer transition-colors"
                              title="Tambah baris untuk guru ini di kelas ajar yang lain pada tanggal yang sama"
                            >
                              <Plus className="w-3 h-3" />
                              <span>Kelas Lain</span>
                            </button>
                            {row.isAutoPreview ? (
                              <span className="text-[10px] font-bold text-slate-500 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded-md">
                                Otomatis
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleDeleteTeacherAtt(rec.id)}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-700 hover:bg-rose-50 cursor-pointer transition-colors"
                                title="Hapus Baris Tersimpan"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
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
      )}

      {/* =========================== */}
      {/* TAB 4: DAFTAR HADIR SISWA   */}
      {/* =========================== */}
      {activeSubTab === 'absen_siswa' && (
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-extrabold text-slate-900">
                Daftar Hadir Siswa Kegiatan Ekstrakurikuler
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Siswa dimuat otomatis sesuai kelas sasaran dari Jadwal Pelajaran; pilih kegiatan dan kelas lalu catat kehadiran.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={isCloudBlocked || isSaving}
                onClick={() => setIsRosterModalOpen(true)}
                className="px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-700 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                title="Kelola peserta tambahan manual (di luar otomatis per kelas)"
              >
                <Users className="w-3.5 h-3.5" />
                <span>Peserta Tambahan ({enrolledStudents.length})</span>
              </button>
              <button
                type="button"
                disabled={isCloudBlocked || isSaving || displayedStudentParticipants.length === 0}
                onClick={() => handleMarkAllStudents('HADIR')}
                className="px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-700 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                <span>Hadir Semua</span>
              </button>
              <button
                type="button"
                disabled={isCloudBlocked || isSaving}
                onClick={() =>
                  void saveWorkspaceNow(
                    `Daftar Hadir Siswa ${studentAttEkskul || 'Ekstrakurikuler'} (${studentSelectedClassHeaderLabel}) berhasil tersimpan ke cloud.`,
                    ['studentAttendance']
                  )
                }
                className="px-3 py-2 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 disabled:opacity-50 text-emerald-800 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{isSaving ? 'Menyimpan...' : 'Simpan Absen Siswa'}</span>
              </button>
              <button
                type="button"
                onClick={() => handlePrintStudentAttendance(true)}
                className="px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Cetak Blanko</span>
              </button>
              <button
                type="button"
                onClick={handleOpenMonthlyLandscapePreview}
                className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Cetak Bulanan Landscape</span>
              </button>
            </div>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Pilih Kegiatan Ekstrakurikuler</label>
                <select
                  value={studentAttEkskul}
                  onChange={(e) => setStudentAttEkskul(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-800 cursor-pointer"
                >
                  {attendanceEkskulOptions.map((opt) => (
                    <option key={opt.key} value={opt.name}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Pilih Kelas Sasaran</label>
                <select
                  value={studentAttClass}
                  onChange={(e) => setStudentAttClass(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-800 cursor-pointer"
                >
                  <option value="ALL_TARGET">
                    Semua Kelas Sasaran ({studentActivityMeta.targetClassesText}) — {autoTargetStudentsCount} siswa
                  </option>
                  {studentAvailableClasses.map((cls) => (
                    <option key={cls} value={cls}>
                      {formatClassDisplayLabel(cls)} ({studentCountByClass.get(cls) || 0} siswa)
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Tanggal Latihan (Absen Harian)</label>
                <input
                  type="date"
                  value={studentAttDate}
                  onChange={(e) => setStudentAttDate(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-800 tabular-nums"
                />
              </div>
            </div>

            {(() => {
              const studentScheduledDays: number[] = [];
              studentActivityMeta.scheduleMatches.forEach((s) => {
                parseWeekdaysFromDayText(s.day).forEach((d) => {
                  if (!studentScheduledDays.includes(d)) studentScheduledDays.push(d);
                });
              });
              if (studentScheduledDays.length === 0 && studentActivityMeta.pj?.scheduleDay) {
                parseWeekdaysFromDayText(studentActivityMeta.pj.scheduleDay).forEach((d) => {
                  if (!studentScheduledDays.includes(d)) studentScheduledDays.push(d);
                });
              }
              const studentPeriodInfo = buildPeriodAttendanceColumns({
                mode: studentPrintPeriodMode,
                monthIso: studentAttMonth,
                startDateIso: studentPrintStartDate,
                endDateIso: studentPrintEndDate,
                scheduledWeekdays: studentScheduledDays,
              });
              return (
                <div className="pt-2.5 border-t border-slate-200/80 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] font-bold text-slate-600">Periode Cetak Landscape:</span>
                    <div className="inline-flex rounded-xl bg-white p-0.5 border border-slate-200">
                      <button
                        type="button"
                        onClick={() => setStudentPrintPeriodMode('bulan')}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-colors ${
                          studentPrintPeriodMode === 'bulan'
                            ? 'bg-emerald-600 text-white'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Per Bulan
                      </button>
                      <button
                        type="button"
                        onClick={() => setStudentPrintPeriodMode('rentang')}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-colors ${
                          studentPrintPeriodMode === 'rentang'
                            ? 'bg-emerald-600 text-white'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Rentang Tanggal
                      </button>
                    </div>

                    {studentPrintPeriodMode === 'bulan' ? (
                      <input
                        type="month"
                        value={studentAttMonth}
                        onChange={(e) => {
                          if (e.target.value) setStudentAttMonth(e.target.value);
                        }}
                        className="px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-800 tabular-nums"
                      />
                    ) : (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <input
                          type="date"
                          value={studentPrintStartDate}
                          onChange={(e) => setStudentPrintStartDate(e.target.value)}
                          className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-800 tabular-nums"
                        />
                        <span className="text-xs font-bold text-slate-500">s.d.</span>
                        <input
                          type="date"
                          value={studentPrintEndDate}
                          onChange={(e) => setStudentPrintEndDate(e.target.value)}
                          className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-800 tabular-nums"
                        />
                      </div>
                    )}
                  </div>

                  {!studentPeriodInfo.valid && studentPeriodInfo.errorMessage ? (
                    <div role="alert" className="text-xs font-bold text-rose-700 bg-rose-50 border border-rose-200 px-3 py-1.5 rounded-xl">
                      {studentPeriodInfo.errorMessage}
                    </div>
                  ) : (
                    <div className="text-[11px] font-semibold text-slate-600 tabular-nums">
                      Periode aktif: <span className="font-bold text-slate-900">{studentPeriodInfo.periodLabel}</span> ·{' '}
                      <span className="text-emerald-700 font-bold">{studentPeriodInfo.columns.length} tanggal pertemuan</span>
                    </div>
                  )}
                </div>
              );
            })()}
          </div>

          <div className="text-xs text-slate-600 font-semibold flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums">
            <span className="text-slate-900 font-bold">{studentAttEkskul}</span>
            <span aria-hidden="true">·</span>
            <span className="text-slate-800 font-bold">{studentSelectedClassHeaderLabel}</span>
            <span aria-hidden="true">·</span>
            <span className="px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800 font-bold">
              Jumlah Peserta: {displayedStudentParticipants.length} siswa
            </span>
            <span aria-hidden="true">·</span>
            <span>Pembina: {studentActivityMeta.coordinatorName || '-'}</span>
            <span aria-hidden="true">·</span>
            <span>{formatDateId(studentAttDate)}</span>
            <span aria-hidden="true">·</span>
            <span className="text-emerald-700">Hadir: {studentSessionSummary.HADIR}</span>
            <span className="text-sky-700">Izin: {studentSessionSummary.IZIN}</span>
            <span className="text-amber-700">Sakit: {studentSessionSummary.SAKIT}</span>
            <span className="text-rose-700">Alpa: {studentSessionSummary.ALPA}</span>
          </div>

          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
                  <th className="py-2.5 px-3 w-10 text-center">No</th>
                  <th className="py-2.5 px-3 w-24">NIS</th>
                  <th className="py-2.5 px-3">Nama Lengkap Siswa</th>
                  <th className="py-2.5 px-3 w-24">Kelas</th>
                  <th className="py-2.5 px-3 w-64">Status Kehadiran</th>
                  <th className="py-2.5 px-3">Catatan Pembina</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {displayedStudentParticipants.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 px-4 text-center text-slate-600 font-medium">
                      Belum ada data siswa untuk kelas sasaran yang dipilih.
                    </td>
                  </tr>
                ) : (
                  displayedStudentParticipants.map((st, idx) => {
                    const rec = studentAttMapForSession.get(st.id);
                    const curStatus = rec?.status;
                    return (
                      <tr key={st.id} className="hover:bg-slate-50/80">
                        <td className="py-2 px-3 text-center tabular-nums text-slate-500 font-semibold">
                          {idx + 1}
                        </td>
                        <td className="py-2 px-3 tabular-nums text-slate-600">{st.nis}</td>
                        <td className="py-2 px-3 font-bold text-slate-900">{st.name}</td>
                        <td className="py-2 px-3 font-semibold text-slate-700">{st.className}</td>
                        <td className="py-2 px-3">
                          <div className="inline-flex items-center gap-1">
                            {(['HADIR', 'IZIN', 'SAKIT', 'ALPA'] as EkstraStudentAttendanceStatus[]).map((code) => {
                              const isSelected = curStatus === code;
                              const activeStyle =
                                code === 'HADIR'
                                  ? 'bg-emerald-600 text-white border-emerald-600'
                                  : code === 'IZIN'
                                  ? 'bg-sky-600 text-white border-sky-600'
                                  : code === 'SAKIT'
                                  ? 'bg-amber-600 text-white border-amber-600'
                                  : 'bg-rose-600 text-white border-rose-600';
                              return (
                                <button
                                  key={code}
                                  type="button"
                                  onClick={() => handleSetStudentStatus(st.id, code)}
                                  className={`px-2 py-1 rounded-lg border text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                                    isSelected
                                      ? activeStyle
                                      : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100'
                                  }`}
                                >
                                  {code}
                                </button>
                              );
                            })}
                          </div>
                        </td>
                        <td className="py-2 px-3">
                          <input
                            type="text"
                            value={rec?.notes || ''}
                            onChange={(e) =>
                              handleSetStudentStatus(
                                st.id,
                                curStatus || 'HADIR',
                                e.target.value
                              )
                            }
                            placeholder="Catatan..."
                            className="w-full min-w-[140px] px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs"
                          />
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

      {/* =========================== */}
      {/* TAB 5: NOTULEN RAPAT        */}
      {/* =========================== */}
      {activeSubTab === 'notulen' && (
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-extrabold text-slate-900">
                Notulen Rapat Pembentukan Kegiatan Ekstrakurikuler
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Dokumentasikan agenda, jalannya musyawarah, serta keputusan rapat pembentukan ekstrakurikuler.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0 self-start sm:self-auto">
              <button
                type="button"
                disabled={isCloudBlocked || isSaving}
                onClick={() =>
                  void saveWorkspaceNow(
                    'Notulen Rapat Pembentukan Ekstrakurikuler berhasil tersimpan ke cloud.',
                    ['minutes']
                  )
                }
                className="px-3.5 py-2 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 disabled:opacity-50 text-emerald-800 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Save className="w-4 h-4" />
                <span>{isSaving ? 'Menyimpan...' : 'Simpan Notulen'}</span>
              </button>
              <button
                type="button"
                onClick={handlePrintNotulen}
                className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                <span>Cetak Notulen Resmi</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
            <div className="md:col-span-2">
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Judul / Nama Rapat</label>
              <input
                type="text"
                value={workspace.minutes.title}
                onChange={(e) =>
                  updateWorkspace((p) => ({
                    ...p,
                    minutes: { ...p.minutes, title: e.target.value },
                  }))
                }
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-900"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Nomor Dokumen Notulen</label>
              <input
                type="text"
                value={workspace.minutes.docNumber}
                onChange={(e) =>
                  updateWorkspace((p) => ({
                    ...p,
                    minutes: { ...p.minutes, docNumber: e.target.value },
                  }))
                }
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-900"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Hari / Tanggal Rapat</label>
              <input
                type="text"
                value={workspace.minutes.dayDate}
                onChange={(e) =>
                  updateWorkspace((p) => ({
                    ...p,
                    minutes: { ...p.minutes, dayDate: e.target.value },
                  }))
                }
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Waktu Pelaksanaan</label>
              <input
                type="text"
                value={workspace.minutes.timeRange}
                onChange={(e) =>
                  updateWorkspace((p) => ({
                    ...p,
                    minutes: { ...p.minutes, timeRange: e.target.value },
                  }))
                }
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Tempat / Ruangan</label>
              <input
                type="text"
                value={workspace.minutes.location}
                onChange={(e) =>
                  updateWorkspace((p) => ({
                    ...p,
                    minutes: { ...p.minutes, location: e.target.value },
                  }))
                }
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Pimpinan Rapat</label>
              <input
                type="text"
                value={workspace.minutes.leaderName}
                onChange={(e) =>
                  updateWorkspace((p) => ({
                    ...p,
                    minutes: { ...p.minutes, leaderName: e.target.value },
                  }))
                }
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Notulis</label>
              <input
                type="text"
                value={workspace.minutes.notulisName}
                onChange={(e) =>
                  updateWorkspace((p) => ({
                    ...p,
                    minutes: { ...p.minutes, notulisName: e.target.value },
                  }))
                }
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Tanggal Pengesahan Notulen</label>
              <input
                type="text"
                value={workspace.minutes.signDate}
                onChange={(e) =>
                  updateWorkspace((p) => ({
                    ...p,
                    minutes: { ...p.minutes, signDate: e.target.value },
                  }))
                }
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800"
              />
            </div>
          </div>

          {/* Agenda Rapat List */}
          <div className="space-y-2 border-t border-slate-100 pt-4">
            <div className="flex items-center justify-between">
              <label className="text-xs font-extrabold text-slate-800">I. Daftar Agenda Rapat</label>
              <button
                type="button"
                onClick={() =>
                  updateWorkspace((p) => ({
                    ...p,
                    minutes: { ...p.minutes, agendas: [...p.minutes.agendas, ''] },
                  }))
                }
                className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tambah Poin</span>
              </button>
            </div>
            <div className="space-y-2">
              {workspace.minutes.agendas.map((ag, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <span className="w-6 text-xs font-bold text-slate-500 tabular-nums text-right">
                    {idx + 1}.
                  </span>
                  <input
                    type="text"
                    value={ag}
                    onChange={(e) => {
                      const next = [...workspace.minutes.agendas];
                      next[idx] = e.target.value;
                      updateWorkspace((p) => ({
                        ...p,
                        minutes: { ...p.minutes, agendas: next },
                      }));
                    }}
                    className="flex-1 px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const next = workspace.minutes.agendas.filter((_, i) => i !== idx);
                      updateWorkspace((p) => ({
                        ...p,
                        minutes: { ...p.minutes, agendas: next },
                      }));
                    }}
                    className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Pembahasan */}
          <div className="space-y-1.5 border-t border-slate-100 pt-4">
            <label className="block text-xs font-extrabold text-slate-800">
              II. Jalannya Rapat &amp; Pembahasan
            </label>
            <textarea
              rows={4}
              value={workspace.minutes.discussionNotes}
              onChange={(e) =>
                updateWorkspace((p) => ({
                  ...p,
                  minutes: { ...p.minutes, discussionNotes: e.target.value },
                }))
              }
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 leading-relaxed"
            />
          </div>

          {/* Keputusan Rapat */}
          <div className="space-y-2 border-t border-slate-100 pt-4">
            <div className="flex items-center justify-between">
              <label className="text-xs font-extrabold text-slate-800">III. Keputusan Rapat</label>
              <button
                type="button"
                onClick={() =>
                  updateWorkspace((p) => ({
                    ...p,
                    minutes: { ...p.minutes, decisions: [...p.minutes.decisions, ''] },
                  }))
                }
                className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tambah Keputusan</span>
              </button>
            </div>
            <div className="space-y-2">
              {workspace.minutes.decisions.map((dec, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <span className="w-6 text-xs font-bold text-slate-500 tabular-nums text-right">
                    {idx + 1}.
                  </span>
                  <input
                    type="text"
                    value={dec}
                    onChange={(e) => {
                      const next = [...workspace.minutes.decisions];
                      next[idx] = e.target.value;
                      updateWorkspace((p) => ({
                        ...p,
                        minutes: { ...p.minutes, decisions: next },
                      }));
                    }}
                    className="flex-1 px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const next = workspace.minutes.decisions.filter((_, i) => i !== idx);
                      updateWorkspace((p) => ({
                        ...p,
                        minutes: { ...p.minutes, decisions: next },
                      }));
                    }}
                    className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-1.5 border-t border-slate-100 pt-4">
            <label className="block text-xs font-extrabold text-slate-800">IV. Penutup</label>
            <textarea
              rows={2}
              value={workspace.minutes.closingNote}
              onChange={(e) =>
                updateWorkspace((p) => ({
                  ...p,
                  minutes: { ...p.minutes, closingNote: e.target.value },
                }))
              }
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800"
            />
          </div>
        </div>
      )}

      {/* =========================== */}
      {/* TAB 6: DAFTAR HADIR RAPAT   */}
      {/* =========================== */}
      {activeSubTab === 'absen_rapat' && (
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-extrabold text-slate-900">
                Daftar Hadir Rapat Pembentukan Kegiatan Ekstrakurikuler
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Kelola peserta rapat dewan guru/komite dan cetak daftar hadir rapat resmi lengkap dengan kolom tanda tangan.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={isCloudBlocked || isSaving}
                onClick={handleLoadAllTeachersToMeeting}
                className="px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-700 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Users className="w-3.5 h-3.5" />
                <span>Muat Semua Dewan Guru</span>
              </button>
              <button
                type="button"
                disabled={isCloudBlocked || isSaving}
                onClick={() => setIsAttendeeModalOpen(true)}
                className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Tambah Peserta</span>
              </button>
              <button
                type="button"
                disabled={isCloudBlocked || isSaving}
                onClick={() =>
                  void saveWorkspaceNow(
                    'Daftar Hadir Rapat Pembentukan berhasil tersimpan ke cloud.',
                    ['meetingMeta', 'meetingAttendees']
                  )
                }
                className="px-3 py-2 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 disabled:opacity-50 text-emerald-800 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{isSaving ? 'Menyimpan...' : 'Simpan Daftar Hadir'}</span>
              </button>
              <button
                type="button"
                onClick={() => handlePrintMeetingAttendance(true)}
                className="px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Cetak Blanko TTD</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 bg-slate-50 border border-slate-200 rounded-xl p-3.5">
            <div className="lg:col-span-2">
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Agenda Rapat</label>
              <input
                type="text"
                value={workspace.meetingMeta.meetingTitle}
                onChange={(e) =>
                  updateWorkspace((p) => ({
                    ...p,
                    meetingMeta: { ...p.meetingMeta, meetingTitle: e.target.value },
                  }))
                }
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-800"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Hari / Tanggal</label>
              <input
                type="text"
                value={workspace.meetingMeta.meetingDate}
                onChange={(e) =>
                  updateWorkspace((p) => ({
                    ...p,
                    meetingMeta: { ...p.meetingMeta, meetingDate: e.target.value },
                  }))
                }
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-800"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Tempat Rapat</label>
              <input
                type="text"
                value={workspace.meetingMeta.meetingPlace}
                onChange={(e) =>
                  updateWorkspace((p) => ({
                    ...p,
                    meetingMeta: { ...p.meetingMeta, meetingPlace: e.target.value },
                  }))
                }
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-800"
              />
            </div>
          </div>

          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
                  <th className="py-2.5 px-3 w-10 text-center">No</th>
                  <th className="py-2.5 px-3">Nama Peserta</th>
                  <th className="py-2.5 px-3">NIP / NUPTK</th>
                  <th className="py-2.5 px-3">Jabatan / Unsur</th>
                  <th className="py-2.5 px-3 w-28">Kehadiran</th>
                  <th className="py-2.5 px-3">Catatan</th>
                  <th className="py-2.5 px-3 text-right">Hapus</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {workspace.meetingAttendees.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-500 font-medium">
                      Belum ada peserta rapat. Klik <strong>Muat Semua Dewan Guru</strong> untuk mengisi otomatis.
                    </td>
                  </tr>
                ) : (
                  workspace.meetingAttendees.map((att, idx) => (
                    <tr key={att.id} className="hover:bg-slate-50/80">
                      <td className="py-2 px-3 text-center tabular-nums text-slate-500 font-semibold">
                        {idx + 1}
                      </td>
                      <td className="py-2 px-3 font-bold text-slate-900">{att.name}</td>
                      <td className="py-2 px-3 tabular-nums text-slate-600">{formatNip(att.nip)}</td>
                      <td className="py-2 px-3">
                        <input
                          type="text"
                          value={att.roleOrElement}
                          onChange={(e) =>
                            updateWorkspace((p) => ({
                              ...p,
                              meetingAttendees: p.meetingAttendees.map((a) =>
                                a.id === att.id ? { ...a, roleOrElement: e.target.value } : a
                              ),
                            }))
                          }
                          className="w-full min-w-[150px] px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs"
                        />
                      </td>
                      <td className="py-2 px-3">
                        <select
                          value={att.status}
                          onChange={(e) =>
                            updateWorkspace((p) => ({
                              ...p,
                              meetingAttendees: p.meetingAttendees.map((a) =>
                                a.id === att.id
                                  ? { ...a, status: e.target.value as 'Hadir' | 'Izin' | 'Sakit' }
                                  : a
                              ),
                            }))
                          }
                          className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-bold text-slate-800 cursor-pointer"
                        >
                          <option value="Hadir">Hadir</option>
                          <option value="Izin">Izin</option>
                          <option value="Sakit">Sakit</option>
                        </select>
                      </td>
                      <td className="py-2 px-3">
                        <input
                          type="text"
                          value={att.notes || ''}
                          onChange={(e) =>
                            updateWorkspace((p) => ({
                              ...p,
                              meetingAttendees: p.meetingAttendees.map((a) =>
                                a.id === att.id ? { ...a, notes: e.target.value } : a
                              ),
                            }))
                          }
                          placeholder="Catatan..."
                          className="w-full min-w-[120px] px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs"
                        />
                      </td>
                      <td className="py-2 px-3 text-right">
                        <button
                          type="button"
                          onClick={() =>
                            updateWorkspace((p) => ({
                              ...p,
                              meetingAttendees: p.meetingAttendees.filter((a) => a.id !== att.id),
                            }))
                          }
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-700 hover:bg-rose-50 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* =========================== */}
      {/* TAB 7: SK PEMBAGIAN TUGAS   */}
      {/* =========================== */}
      {activeSubTab === 'sk_tugas' && (
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-extrabold text-slate-900">
                SK Pembagian Tugas Pembina &amp; Penanggungjawab Ekstrakurikuler
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Susun naskah Keputusan Kepala Madrasah beserta Lampiran daftar tugas pembina, lalu cetak 2 halaman siap tanda tangan.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowSkPreview((v) => !v)}
                className="px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
              >
                {showSkPreview ? 'Mode Editor SK' : 'Pratinjau Naskah SK'}
              </button>
              <button
                type="button"
                disabled={isCloudBlocked || isSaving}
                onClick={() => void handleAppendMissingPjToSk()}
                className="px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-700 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
              >
                Lengkapi dari Penanggungjawab
              </button>
              <button
                type="button"
                disabled={isCloudBlocked || isSaving}
                onClick={() =>
                  void saveWorkspaceNow(
                    'SK Pembagian Tugas & Lampiran berhasil tersimpan ke cloud.',
                    ['skData']
                  )
                }
                className="px-3 py-2 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 disabled:opacity-50 text-emerald-800 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{isSaving ? 'Menyimpan...' : 'Simpan SK'}</span>
              </button>
              <button
                type="button"
                onClick={handlePrintSk}
                className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                <span>Cetak SK &amp; Lampiran (2 Hal)</span>
              </button>
            </div>
          </div>

          {showSkPreview ? (
            <div className="space-y-4">
              <div className="print:hidden flex flex-wrap items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-xs">
                <span className="font-semibold text-slate-600">
                  Seret gambar TTD Kepala / Stempel langsung di pratinjau untuk mengatur posisi, atau buka pengaturan lengkap.
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleResetPrintAssetPrefs}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset Posisi TTD</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPrintModalMode('assets')}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Stamp className="w-3.5 h-3.5" />
                    <span>Slider &amp; Unggah TTD/Stempel</span>
                  </button>
                </div>
              </div>

              <div className="border border-slate-300 rounded-xl p-6 sm:p-8 bg-white max-w-4xl mx-auto font-serif text-slate-950 text-[12.5px] leading-relaxed space-y-4">
                <div className="text-center font-bold">
                  <div className="text-sm uppercase">SURAT KEPUTUSAN KEPALA MI ISLAMIYAH ROWOSARI</div>
                  <div className="text-xs">Nomor : {workspace.skData.skNumber}</div>
                  <div className="mt-2 text-xs">TENTANG</div>
                  <div className="text-xs uppercase mt-1">{workspace.skData.skTitle}</div>
                </div>
                <div className="space-y-2 text-xs">
                  <div>
                    <span className="font-bold">Menimbang:</span>
                    <ol className="list-decimal ml-6 mt-1 space-y-1">
                      {workspace.skData.menimbang.map((m, i) => (
                        <li key={i}>{m}</li>
                      ))}
                    </ol>
                  </div>
                  <div>
                    <span className="font-bold">Mengingat:</span>
                    <ol className="list-decimal ml-6 mt-1 space-y-1">
                      {workspace.skData.mengingat.map((m, i) => (
                        <li key={i}>{m}</li>
                      ))}
                    </ol>
                  </div>
                  <div>
                    <span className="font-bold">Memperhatikan:</span>
                    <ol className="list-decimal ml-6 mt-1 space-y-1">
                      {workspace.skData.memperhatikan.map((m, i) => (
                        <li key={i}>{m}</li>
                      ))}
                    </ol>
                  </div>
                </div>
                <div className="text-center font-bold tracking-widest text-xs pt-2">MEMUTUSKAN</div>
                <div className="space-y-1.5 text-xs">
                  <div className="grid grid-cols-[100px_1fr] gap-2">
                    <span className="font-bold">Menetapkan :</span>
                    <span className="font-bold">
                      KEPUTUSAN KEPALA MI ISLAMIYAH ROWOSARI TENTANG {workspace.skData.skTitle}.
                    </span>
                  </div>
                  {workspace.skData.diktum.map((d, i) => (
                    <div key={i} className="grid grid-cols-[100px_1fr] gap-2">
                      <span className="font-bold">{d.label} :</span>
                      <span>{d.text}</span>
                    </div>
                  ))}
                </div>

                <EkstraInteractiveSignatureBlock
                  spec={{
                    rightTopNote: `Ditetapkan di ${workspace.skData.city || 'Rowosari'}`,
                    city: `Pada tanggal ${workspace.skData.skDate}`,
                    dateLabel: '',
                    rightTitle: 'Kepala MI Islamiyah Rowosari',
                    rightName: workspace.skData.headmasterName || headmasterName,
                    rightNip: workspace.skData.headmasterNip || headmasterNip,
                    compact: true,
                  }}
                  prefs={printAssetPrefs}
                  assets={schoolAssets}
                  onUpdatePrefs={updatePrintAssetPrefs}
                  interactive={true}
                />

                <div className="pt-4 border-t border-slate-200">
                  <div className="font-bold text-xs mb-2">
                    Halaman 2 — Lampiran SK ({workspace.skData.assignments.length} Pembina / Penanggungjawab):
                  </div>
                  <table className="w-full border-collapse border border-slate-400 text-[11px]">
                    <thead>
                      <tr className="bg-slate-100">
                        <th className="border border-slate-400 p-1.5 text-center w-8">No</th>
                        <th className="border border-slate-400 p-1.5 text-left">Nama Guru</th>
                        <th className="border border-slate-400 p-1.5 text-center">NIP</th>
                        <th className="border border-slate-400 p-1.5 text-left">Jabatan</th>
                        <th className="border border-slate-400 p-1.5 text-left">Kegiatan Ekstra</th>
                        <th className="border border-slate-400 p-1.5 text-left">Jadwal</th>
                      </tr>
                    </thead>
                    <tbody>
                      {workspace.skData.assignments.map((a, idx) => (
                        <tr key={a.id}>
                          <td className="border border-slate-400 p-1.5 text-center tabular-nums">{idx + 1}</td>
                          <td className="border border-slate-400 p-1.5 font-bold">{a.teacherName}</td>
                          <td className="border border-slate-400 p-1.5 text-center tabular-nums">{formatNip(a.nip)}</td>
                          <td className="border border-slate-400 p-1.5">{a.roleTitle}</td>
                          <td className="border border-slate-400 p-1.5">{a.activityOrSubject}</td>
                          <td className="border border-slate-400 p-1.5">{a.scheduleNote}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>

                  <EkstraInteractiveSignatureBlock
                    spec={{
                      city: workspace.skData.city || 'Rowosari',
                      dateLabel: workspace.skData.skDate,
                      rightTitle: 'Kepala MI Islamiyah Rowosari',
                      rightName: workspace.skData.headmasterName || headmasterName,
                      rightNip: workspace.skData.headmasterNip || headmasterNip,
                      compact: true,
                    }}
                    prefs={printAssetPrefs}
                    assets={schoolAssets}
                    onUpdatePrefs={updatePrintAssetPrefs}
                    interactive={true}
                  />
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              {/* Header metadata */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Nomor SK</label>
                  <input
                    type="text"
                    value={workspace.skData.skNumber}
                    onChange={(e) =>
                      updateWorkspace((p) => ({
                        ...p,
                        skData: { ...p.skData, skNumber: e.target.value },
                      }))
                    }
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Kota Penetapan</label>
                  <input
                    type="text"
                    value={workspace.skData.city}
                    onChange={(e) =>
                      updateWorkspace((p) => ({
                        ...p,
                        skData: { ...p.skData, city: e.target.value },
                      }))
                    }
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Tanggal Penetapan SK</label>
                  <input
                    type="text"
                    value={workspace.skData.skDate}
                    onChange={(e) =>
                      updateWorkspace((p) => ({
                        ...p,
                        skData: { ...p.skData, skDate: e.target.value },
                      }))
                    }
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800"
                  />
                </div>
                <div className="md:col-span-3">
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Tentang (Judul SK)</label>
                  <input
                    type="text"
                    value={workspace.skData.skTitle}
                    onChange={(e) =>
                      updateWorkspace((p) => ({
                        ...p,
                        skData: { ...p.skData, skTitle: e.target.value },
                      }))
                    }
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Nama Kepala Madrasah</label>
                  <input
                    type="text"
                    value={workspace.skData.headmasterName}
                    onChange={(e) =>
                      updateWorkspace((p) => ({
                        ...p,
                        skData: { ...p.skData, headmasterName: e.target.value },
                      }))
                    }
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">NIP Kepala Madrasah</label>
                  <input
                    type="text"
                    value={workspace.skData.headmasterNip}
                    onChange={(e) =>
                      updateWorkspace((p) => ({
                        ...p,
                        skData: { ...p.skData, headmasterNip: e.target.value },
                      }))
                    }
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Judul Lampiran SK</label>
                  <input
                    type="text"
                    value={workspace.skData.attachmentTitle}
                    onChange={(e) =>
                      updateWorkspace((p) => ({
                        ...p,
                        skData: { ...p.skData, attachmentTitle: e.target.value },
                      }))
                    }
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800"
                  />
                </div>
              </div>

              {/* Konsideran Menimbang / Mengingat / Memperhatikan */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 border-t border-slate-100 pt-4">
                {(['menimbang', 'mengingat'] as const).map((field) => (
                  <div key={field} className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-extrabold text-slate-800 capitalize">
                        {field}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          updateWorkspace((p) => ({
                            ...p,
                            skData: {
                              ...p.skData,
                              [field]: [...p.skData[field], ''],
                            },
                          }))
                        }
                        className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold cursor-pointer"
                      >
                        + Tambah
                      </button>
                    </div>
                    <div className="space-y-2">
                      {workspace.skData[field].map((val, idx) => (
                        <div key={idx} className="flex gap-1.5 items-start">
                          <span className="text-xs font-bold text-slate-400 pt-2 w-5 text-right tabular-nums">
                            {idx + 1}.
                          </span>
                          <textarea
                            rows={2}
                            value={val}
                            onChange={(e) => {
                              const next = [...workspace.skData[field]];
                              next[idx] = e.target.value;
                              updateWorkspace((p) => ({
                                ...p,
                                skData: { ...p.skData, [field]: next },
                              }));
                            }}
                            className="flex-1 px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const next = workspace.skData[field].filter((_, i) => i !== idx);
                              updateWorkspace((p) => ({
                                ...p,
                                skData: { ...p.skData, [field]: next },
                              }));
                            }}
                            className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>

              {/* Diktum */}
              <div className="space-y-2 border-t border-slate-100 pt-4">
                <div className="text-xs font-extrabold text-slate-800">Diktum Keputusan</div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {workspace.skData.diktum.map((d, idx) => (
                    <div key={idx} className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-1.5">
                      <input
                        type="text"
                        value={d.label}
                        onChange={(e) => {
                          const next = [...workspace.skData.diktum];
                          next[idx] = { ...next[idx], label: e.target.value };
                          updateWorkspace((p) => ({
                            ...p,
                            skData: { ...p.skData, diktum: next },
                          }));
                        }}
                        className="w-36 px-2 py-1 bg-white border border-slate-200 rounded-lg text-xs font-extrabold text-slate-900"
                      />
                      <textarea
                        rows={2}
                        value={d.text}
                        onChange={(e) => {
                          const next = [...workspace.skData.diktum];
                          next[idx] = { ...next[idx], text: e.target.value };
                          updateWorkspace((p) => ({
                            ...p,
                            skData: { ...p.skData, diktum: next },
                          }));
                        }}
                        className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-800"
                      />
                    </div>
                  ))}
                </div>
              </div>

              {/* Lampiran SK Table */}
              <div className="space-y-3 border-t border-slate-100 pt-4">
                <div className="flex items-center justify-between">
                  <div className="text-xs font-extrabold text-slate-800">
                    Lampiran SK: Daftar Pembagian Tugas Pembina Ekstrakurikuler
                  </div>
                  <button
                    type="button"
                    onClick={() => openSkAssignModal()}
                    className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Tambah Baris SK</span>
                  </button>
                </div>

                <div className="overflow-x-auto border border-slate-200 rounded-xl">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
                        <th className="py-2.5 px-3 w-10 text-center">No</th>
                        <th className="py-2.5 px-3">Nama Guru / Pembina</th>
                        <th className="py-2.5 px-3">NIP</th>
                        <th className="py-2.5 px-3">Jabatan Tugas</th>
                        <th className="py-2.5 px-3">Kegiatan / Bidang Ekstra</th>
                        <th className="py-2.5 px-3">Jadwal &amp; Sasaran</th>
                        <th className="py-2.5 px-3 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {workspace.skData.assignments.map((a, idx) => (
                        <tr key={a.id} className="hover:bg-slate-50/80">
                          <td className="py-2 px-3 text-center tabular-nums text-slate-500 font-semibold">
                            {idx + 1}
                          </td>
                          <td className="py-2 px-3 font-bold text-slate-900">{a.teacherName}</td>
                          <td className="py-2 px-3 tabular-nums text-slate-600">{formatNip(a.nip)}</td>
                          <td className="py-2 px-3 text-slate-700">{a.roleTitle}</td>
                          <td className="py-2 px-3 font-semibold text-emerald-800">
                            {a.activityOrSubject}
                          </td>
                          <td className="py-2 px-3 text-slate-600">{a.scheduleNote}</td>
                          <td className="py-2 px-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => openSkAssignModal(a)}
                                className="p-1.5 rounded-lg text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 cursor-pointer"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  updateWorkspace((p) => ({
                                    ...p,
                                    skData: {
                                      ...p.skData,
                                      assignments: p.skData.assignments.filter((item) => item.id !== a.id),
                                    },
                                  }))
                                }
                                className="p-1.5 rounded-lg text-slate-500 hover:text-rose-700 hover:bg-rose-50 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* =========================== */}
      {/* MODALS                      */}
      {/* =========================== */}

      {/* Modal Schedule */}
      {isScheduleModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60"
          onClick={(e) => e.target === e.currentTarget && setIsScheduleModalOpen(false)}
        >
          <form
            onSubmit={handleSaveSchedule}
            className="bg-white rounded-2xl border border-slate-200 shadow-xl max-w-lg w-full p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-slate-900">
                {editingSchedule ? 'Edit Jadwal Ekstrakurikuler' : 'Tambah Jadwal Ekstrakurikuler'}
              </h3>
              <button
                type="button"
                onClick={() => setIsScheduleModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div>
                <label className="block font-bold text-slate-600 mb-1">Hari</label>
                <select
                  value={scheduleForm.day}
                  onChange={(e) =>
                    setScheduleForm((f) => ({ ...f, day: e.target.value as EkstraScheduleEntry['day'] }))
                  }
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                >
                  {EKSTRA_DAYS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">Jam Mulai</label>
                <input
                  type="text"
                  value={scheduleForm.timeStart}
                  onChange={(e) => setScheduleForm((f) => ({ ...f, timeStart: e.target.value }))}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold tabular-nums"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">Jam Selesai</label>
                <input
                  type="text"
                  value={scheduleForm.timeEnd}
                  onChange={(e) => setScheduleForm((f) => ({ ...f, timeEnd: e.target.value }))}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold tabular-nums"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block font-bold text-slate-600 mb-1">Nama Kegiatan Ekstrakurikuler</label>
                <input
                  type="text"
                  list="ekskul-names-list"
                  value={scheduleForm.ekskulName}
                  onChange={(e) => setScheduleForm((f) => ({ ...f, ekskulName: e.target.value }))}
                  placeholder="Contoh: Pramuka / Rebana / Tahfidz"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                />
                <datalist id="ekskul-names-list">
                  {activeEkskulNames.map((n) => (
                    <option key={n} value={n} />
                  ))}
                </datalist>
              </div>
              <div className="sm:col-span-2">
                <label className="block font-bold text-slate-600 mb-1">Pembina / Koordinator</label>
                <input
                  type="text"
                  list="teachers-names-list"
                  value={scheduleForm.coordinatorName}
                  onChange={(e) => setScheduleForm((f) => ({ ...f, coordinatorName: e.target.value }))}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold"
                />
                <datalist id="teachers-names-list">
                  {teachers.map((t) => (
                    <option key={t.id} value={t.name} />
                  ))}
                </datalist>
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">Sasaran Kelas</label>
                <input
                  type="text"
                  value={scheduleForm.targetClasses}
                  onChange={(e) => setScheduleForm((f) => ({ ...f, targetClasses: e.target.value }))}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">Lokasi / Tempat</label>
                <input
                  type="text"
                  value={scheduleForm.location}
                  onChange={(e) => setScheduleForm((f) => ({ ...f, location: e.target.value }))}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-bold text-slate-600 mb-1">Catatan</label>
                <input
                  type="text"
                  value={scheduleForm.notes || ''}
                  onChange={(e) => setScheduleForm((f) => ({ ...f, notes: e.target.value }))}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                />
              </div>
            </div>

            {saveError && (
              <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 font-medium">
                {saveError}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={isSaving}
                onClick={() => setIsScheduleModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isCloudBlocked || isSaving}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
              >
                {isSaving ? 'Menyimpan ke Cloud...' : 'Simpan Jadwal'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Penanggungjawab */}
      {isPjModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60"
          onClick={(e) => e.target === e.currentTarget && setIsPjModalOpen(false)}
        >
          <form
            onSubmit={handleSavePj}
            className="bg-white rounded-2xl border border-slate-200 shadow-xl max-w-lg w-full p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-slate-900">
                {editingPj ? 'Edit Penanggungjawab Ekstra' : 'Tambah Penanggungjawab Ekstra'}
              </h3>
              <button
                type="button"
                onClick={() => setIsPjModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-bold text-slate-600 mb-1">Nama Mapel / Ekstra</label>
                <input
                  type="text"
                  value={pjForm.ekskulName}
                  onChange={(e) => setPjForm((f) => ({ ...f, ekskulName: e.target.value }))}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">Bidang / Kategori</label>
                <select
                  value={pjForm.subjectCategory}
                  onChange={(e) => setPjForm((f) => ({ ...f, subjectCategory: e.target.value }))}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                >
                  {EKSTRA_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">Nama Penanggungjawab</label>
                <input
                  type="text"
                  list="teachers-names-list-pj"
                  value={pjForm.coordinatorName}
                  onChange={(e) => {
                    const val = e.target.value;
                    const found = teachers.find((t) => t.name === val);
                    setPjForm((f) => ({
                      ...f,
                      coordinatorName: val,
                      coordinatorNip: found?.nip || f.coordinatorNip,
                    }));
                  }}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold"
                />
                <datalist id="teachers-names-list-pj">
                  {teachers.map((t) => (
                    <option key={t.id} value={t.name} />
                  ))}
                </datalist>
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">NIP / NUPTK</label>
                <input
                  type="text"
                  value={pjForm.coordinatorNip || ''}
                  onChange={(e) => setPjForm((f) => ({ ...f, coordinatorNip: e.target.value }))}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl tabular-nums"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">Pembina Pendamping</label>
                <input
                  type="text"
                  value={pjForm.assistantNames || ''}
                  onChange={(e) => setPjForm((f) => ({ ...f, assistantNames: e.target.value }))}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">Hari Pelaksanaan</label>
                <input
                  type="text"
                  value={pjForm.scheduleDay}
                  onChange={(e) => setPjForm((f) => ({ ...f, scheduleDay: e.target.value }))}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">Sasaran Kelas</label>
                <input
                  type="text"
                  value={pjForm.targetClasses}
                  onChange={(e) => setPjForm((f) => ({ ...f, targetClasses: e.target.value }))}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">Ruang / Lokasi &amp; Status</label>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={pjForm.room}
                    onChange={(e) => setPjForm((f) => ({ ...f, room: e.target.value }))}
                    className="flex-1 min-w-0 px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                  />
                  <select
                    value={pjForm.status}
                    onChange={(e) =>
                      setPjForm((f) => ({ ...f, status: e.target.value as 'Aktif' | 'Nonaktif' }))
                    }
                    className="px-2 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                  >
                    <option value="Aktif">Aktif</option>
                    <option value="Nonaktif">Nonaktif</option>
                  </select>
                </div>
              </div>
              <div className="sm:col-span-2">
                <label className="block font-bold text-slate-600 mb-1">Uraian Tugas Pokok</label>
                <textarea
                  rows={2}
                  value={pjForm.duties}
                  onChange={(e) => setPjForm((f) => ({ ...f, duties: e.target.value }))}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                />
              </div>
            </div>

            {saveError && (
              <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 font-medium">
                {saveError}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={isSaving}
                onClick={() => setIsPjModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isCloudBlocked || isSaving}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
              >
                {isSaving ? 'Menyimpan ke Cloud...' : 'Simpan Data'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Kelola Peserta Siswa Ekskul */}
      {isRosterModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60"
          onClick={(e) => e.target === e.currentTarget && setIsRosterModalOpen(false)}
        >
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl max-w-2xl w-full p-5 space-y-4 max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between shrink-0">
              <div>
                <h3 className="text-base font-extrabold text-slate-900">
                  Kelola Peserta: {studentAttEkskul}
                </h3>
                <p className="text-xs text-slate-500">
                  Centang siswa yang mengikuti kegiatan ekstrakurikuler ini ({enrolledStudents.length} terpilih).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsRosterModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex flex-col sm:flex-row gap-2 shrink-0">
              <input
                type="text"
                value={rosterSearch}
                onChange={(e) => setRosterSearch(e.target.value)}
                placeholder="Cari nama siswa atau NIS..."
                className="flex-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs"
              />
              <select
                value={rosterClassFilter}
                onChange={(e) => setRosterClassFilter(e.target.value)}
                className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold"
              >
                <option value="ALL">Semua Kelas</option>
                {accessibleClasses.map((cls) => (
                  <option key={cls.id} value={cls.name}>
                    {cls.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => handleAddClassToRoster(rosterClassFilter)}
                className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold whitespace-nowrap cursor-pointer"
              >
                + Masukkan {rosterClassFilter === 'ALL' ? 'Semua' : rosterClassFilter}
              </button>
            </div>

            <div className="overflow-y-auto border border-slate-200 rounded-xl divide-y divide-slate-100 flex-1 min-h-0">
              {modalFilteredStudents.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500">
                  Tidak ada siswa ditemukan.
                </div>
              ) : (
                modalFilteredStudents.map((st) => {
                  const checked = currentEkskulRosterIds.includes(st.id);
                  return (
                    <label
                      key={st.id}
                      className="flex items-center justify-between px-3.5 py-2.5 hover:bg-slate-50 cursor-pointer text-xs"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => handleToggleRosterStudent(st.id)}
                          className="w-4 h-4 accent-emerald-600 cursor-pointer"
                        />
                        <div className="min-w-0">
                          <div className="font-bold text-slate-900 truncate">{st.name}</div>
                          <div className="text-[11px] text-slate-500 tabular-nums">
                            NIS {st.nis} · {st.className}
                          </div>
                        </div>
                      </div>
                      <span
                        className={`text-[11px] font-bold shrink-0 ${
                          checked ? 'text-emerald-700' : 'text-slate-400'
                        }`}
                      >
                        {checked ? 'Terdaftar' : 'Belum'}
                      </span>
                    </label>
                  );
                })
              )}
            </div>

            {saveError && (
              <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 font-medium shrink-0">
                {saveError}
              </div>
            )}

            <div className="flex items-center justify-between gap-2 shrink-0">
              <button
                type="button"
                disabled={enrolledStudents.length === 0 || isCloudBlocked || isSaving}
                onClick={async () => {
                  const ok = await showConfirmDialog(
                    `Kosongkan Peserta ${studentAttEkskul}?`,
                    `Seluruh ${enrolledStudents.length} siswa akan dikeluarkan dari daftar peserta ${studentAttEkskul}. Data master 153 siswa tetap aman.`,
                    'Ya, Kosongkan',
                    'Batal'
                  );
                  if (!ok) return;
                  const nextRosters = {
                    ...workspaceRef.current.rosters,
                    [studentAttEkskul]: [],
                  };
                  await commitSlicesToCloud({
                    slices: ['rosters'],
                    nextPatch: { rosters: nextRosters },
                    successMessage: `Daftar peserta ${studentAttEkskul} berhasil dikosongkan di cloud.`,
                  });
                }}
                className="px-3 py-2 rounded-xl border border-rose-200 text-rose-700 hover:bg-rose-50 disabled:opacity-40 text-xs font-bold cursor-pointer"
              >
                Kosongkan Daftar
              </button>
              <button
                type="button"
                disabled={isCloudBlocked || isSaving}
                onClick={async () => {
                  const ok = await commitSlicesToCloud({
                    slices: ['rosters'],
                    successMessage: `Daftar peserta ${studentAttEkskul} (${enrolledStudents.length} siswa) berhasil tersimpan ke cloud.`,
                  });
                  if (ok) {
                    setIsRosterModalOpen(false);
                  }
                }}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>
                  {isSaving
                    ? 'Menyimpan ke Cloud...'
                    : `Simpan Peserta (${enrolledStudents.length})`}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Tambah Peserta Rapat */}
      {isAttendeeModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60"
          onClick={(e) => e.target === e.currentTarget && setIsAttendeeModalOpen(false)}
        >
          <form
            onSubmit={handleAddAttendee}
            className="bg-white rounded-2xl border border-slate-200 shadow-xl max-w-md w-full p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-slate-900">Tambah Peserta Rapat</h3>
              <button
                type="button"
                onClick={() => setIsAttendeeModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-slate-600 mb-1">Nama Lengkap</label>
                <input
                  type="text"
                  value={newAttendeeName}
                  onChange={(e) => setNewAttendeeName(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">NIP / NUPTK (Opsional)</label>
                <input
                  type="text"
                  value={newAttendeeNip}
                  onChange={(e) => setNewAttendeeNip(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl tabular-nums"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-bold text-slate-600 mb-1">Jabatan / Unsur</label>
                  <input
                    type="text"
                    value={newAttendeeRole}
                    onChange={(e) => setNewAttendeeRole(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-600 mb-1">Status</label>
                  <select
                    value={newAttendeeStatus}
                    onChange={(e) =>
                      setNewAttendeeStatus(e.target.value as 'Hadir' | 'Izin' | 'Sakit')
                    }
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                  >
                    <option value="Hadir">Hadir</option>
                    <option value="Izin">Izin</option>
                    <option value="Sakit">Sakit</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">Catatan</label>
                <input
                  type="text"
                  value={newAttendeeNotes}
                  onChange={(e) => setNewAttendeeNotes(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                />
              </div>
            </div>

            {saveError && (
              <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 font-medium">
                {saveError}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={isSaving}
                onClick={() => setIsAttendeeModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 disabled:opacity-50 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isCloudBlocked || isSaving}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
              >
                {isSaving ? 'Menyimpan ke Cloud...' : 'Tambahkan & Simpan'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal SK Assignment */}
      {isSkAssignModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60"
          onClick={(e) => e.target === e.currentTarget && setIsSkAssignModalOpen(false)}
        >
          <form
            onSubmit={handleSaveSkAssign}
            className="bg-white rounded-2xl border border-slate-200 shadow-xl max-w-md w-full p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-slate-900">
                {editingSkAssign ? 'Edit Baris Lampiran SK' : 'Tambah Baris Lampiran SK'}
              </h3>
              <button
                type="button"
                onClick={() => setIsSkAssignModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-slate-600 mb-1">Nama Guru / Pembina</label>
                <input
                  type="text"
                  list="teachers-names-list-sk"
                  value={skAssignForm.teacherName}
                  onChange={(e) => {
                    const val = e.target.value;
                    const found = teachers.find((t) => t.name === val);
                    setSkAssignForm((f) => ({
                      ...f,
                      teacherName: val,
                      nip: found?.nip || f.nip,
                    }));
                  }}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                />
                <datalist id="teachers-names-list-sk">
                  {teachers.map((t) => (
                    <option key={t.id} value={t.name} />
                  ))}
                </datalist>
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">NIP / NUPTK</label>
                <input
                  type="text"
                  value={skAssignForm.nip || ''}
                  onChange={(e) => setSkAssignForm((f) => ({ ...f, nip: e.target.value }))}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl tabular-nums"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">Jabatan Tugas</label>
                <input
                  type="text"
                  value={skAssignForm.roleTitle}
                  onChange={(e) => setSkAssignForm((f) => ({ ...f, roleTitle: e.target.value }))}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">Kegiatan Ekstra / Bidang</label>
                <input
                  type="text"
                  value={skAssignForm.activityOrSubject}
                  onChange={(e) =>
                    setSkAssignForm((f) => ({ ...f, activityOrSubject: e.target.value }))
                  }
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">Jadwal &amp; Sasaran</label>
                <input
                  type="text"
                  value={skAssignForm.scheduleNote}
                  onChange={(e) => setSkAssignForm((f) => ({ ...f, scheduleNote: e.target.value }))}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">Keterangan</label>
                <input
                  type="text"
                  value={skAssignForm.remarks || ''}
                  onChange={(e) => setSkAssignForm((f) => ({ ...f, remarks: e.target.value }))}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                />
              </div>
            </div>

            {saveError && (
              <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 font-medium">
                {saveError}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={isSaving}
                onClick={() => setIsSkAssignModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 disabled:opacity-50 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isCloudBlocked || isSaving}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
              >
                {isSaving ? 'Menyimpan ke Cloud...' : 'Simpan Baris SK'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Pratinjau Cetak & Pengaturan TTD/Stempel */}
      {printModalMode && (
        <EkstraPrintStudioModal
          mode={printModalMode}
          onChangeMode={(m) => setPrintModalMode(m)}
          onClose={() => setPrintModalMode(null)}
          docTitle={activeDocumentSpec.title}
          orientation={activeDocumentSpec.orientation}
          headerExtra={
            activeSubTab === 'absen_guru' ? (
              <div className="space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-bold text-slate-600">Format Daftar Hadir:</span>
                    <div className="inline-flex rounded-xl bg-slate-100 p-0.5 border border-slate-200">
                      <button
                        type="button"
                        onClick={() => setTeacherPrintFormat('pertemuan')}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-colors ${
                          teacherPrintFormat === 'pertemuan'
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Format Pertemuan (Portrait)
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setPreviewBlanko(false);
                          setTeacherPrintFormat('landscape');
                        }}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-colors ${
                          teacherPrintFormat === 'landscape'
                            ? 'bg-emerald-600 text-white shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Daftar Hadir (A4 Landscape)
                      </button>
                    </div>
                  </div>

                  {teacherPrintFormat === 'landscape' && (
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={teacherAttEkskul}
                        onChange={(e) => setTeacherAttEkskul(e.target.value)}
                        className="px-2.5 py-1 bg-white border border-slate-200 rounded-lg text-[11px] font-bold text-slate-800 cursor-pointer"
                      >
                        <option value="ALL">Semua Kegiatan Terjadwal</option>
                        {attendanceEkskulOptions.map((opt) => (
                          <option key={opt.key} value={opt.name}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                      <select
                        value={teacherAttClass}
                        onChange={(e) => setTeacherAttClass(e.target.value)}
                        className="px-2.5 py-1 bg-white border border-slate-200 rounded-lg text-[11px] font-bold text-slate-800 cursor-pointer"
                      >
                        <option value="ALL_TARGET">
                          {teacherAttEkskul !== 'ALL' && teacherActivityMeta
                            ? `Semua Kelas Sasaran (${teacherActivityMeta.targetClassesText})`
                            : 'Semua Kelas Sasaran'}
                        </option>
                        {teacherAvailableClasses.map((cls) => (
                          <option key={cls} value={cls}>
                            {formatClassDisplayLabel(cls)}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>

                {teacherPrintFormat === 'landscape' && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-100">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-slate-600 text-[11px]">Periode:</span>
                      <div className="inline-flex rounded-xl bg-slate-100 p-0.5 border border-slate-200">
                        <button
                          type="button"
                          onClick={() => setTeacherPrintPeriodMode('bulan')}
                          className={`px-2 py-0.5 rounded-lg text-[11px] font-bold cursor-pointer ${
                            teacherPrintPeriodMode === 'bulan'
                              ? 'bg-emerald-600 text-white'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          Per Bulan
                        </button>
                        <button
                          type="button"
                          onClick={() => setTeacherPrintPeriodMode('rentang')}
                          className={`px-2 py-0.5 rounded-lg text-[11px] font-bold cursor-pointer ${
                            teacherPrintPeriodMode === 'rentang'
                              ? 'bg-emerald-600 text-white'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          Rentang Tanggal
                        </button>
                      </div>
                      {teacherPrintPeriodMode === 'bulan' ? (
                        <input
                          type="month"
                          value={teacherPrintMonth}
                          onChange={(e) => {
                            if (e.target.value) setTeacherPrintMonth(e.target.value);
                          }}
                          className="px-2.5 py-1 bg-white border border-slate-200 rounded-lg text-[11px] font-bold text-slate-800 tabular-nums"
                        />
                      ) : (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <input
                            type="date"
                            value={teacherPrintStartDate}
                            onChange={(e) => setTeacherPrintStartDate(e.target.value)}
                            className="px-2 py-1 bg-white border border-slate-200 rounded-lg text-[11px] font-bold text-slate-800 tabular-nums"
                          />
                          <span className="text-[11px] font-bold text-slate-500">s.d.</span>
                          <input
                            type="date"
                            value={teacherPrintEndDate}
                            onChange={(e) => setTeacherPrintEndDate(e.target.value)}
                            className="px-2 py-1 bg-white border border-slate-200 rounded-lg text-[11px] font-bold text-slate-800 tabular-nums"
                          />
                        </div>
                      )}
                    </div>
                    {activeDocumentSpec.validationError && (
                      <span className="text-[11px] font-bold text-rose-700">
                        {activeDocumentSpec.validationError}
                      </span>
                    )}
                  </div>
                )}
              </div>
            ) : activeSubTab === 'absen_siswa' ? (
              <div className="space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-bold text-slate-600">Format Daftar Hadir:</span>
                    <div className="inline-flex rounded-xl bg-slate-100 p-0.5 border border-slate-200">
                      <button
                        type="button"
                        onClick={() => setStudentPrintFormat('pertemuan')}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-colors ${
                          studentPrintFormat === 'pertemuan'
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Format Pertemuan (Portrait)
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setPreviewBlanko(false);
                          setStudentPrintFormat('bulanan_landscape');
                        }}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-colors ${
                          studentPrintFormat === 'bulanan_landscape'
                            ? 'bg-emerald-600 text-white shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Bulanan / Periode (A4 Landscape)
                      </button>
                    </div>
                  </div>

                  {studentPrintFormat === 'bulanan_landscape' && (
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={studentAttEkskul}
                        onChange={(e) => setStudentAttEkskul(e.target.value)}
                        className="px-2.5 py-1 bg-white border border-slate-200 rounded-lg text-[11px] font-bold text-slate-800 cursor-pointer"
                      >
                        {attendanceEkskulOptions.map((opt) => (
                          <option key={opt.key} value={opt.name}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                      <select
                        value={studentAttClass}
                        onChange={(e) => setStudentAttClass(e.target.value)}
                        className="px-2.5 py-1 bg-white border border-slate-200 rounded-lg text-[11px] font-bold text-slate-800 cursor-pointer"
                      >
                        <option value="ALL_TARGET">
                          Semua Kelas Sasaran ({studentActivityMeta.targetClassesText})
                        </option>
                        {studentAvailableClasses.map((cls) => (
                          <option key={cls} value={cls}>
                            {formatClassDisplayLabel(cls)}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>

                {studentPrintFormat === 'bulanan_landscape' && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-100">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-slate-600 text-[11px]">Periode:</span>
                      <div className="inline-flex rounded-xl bg-slate-100 p-0.5 border border-slate-200">
                        <button
                          type="button"
                          onClick={() => setStudentPrintPeriodMode('bulan')}
                          className={`px-2 py-0.5 rounded-lg text-[11px] font-bold cursor-pointer ${
                            studentPrintPeriodMode === 'bulan'
                              ? 'bg-emerald-600 text-white'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          Per Bulan
                        </button>
                        <button
                          type="button"
                          onClick={() => setStudentPrintPeriodMode('rentang')}
                          className={`px-2 py-0.5 rounded-lg text-[11px] font-bold cursor-pointer ${
                            studentPrintPeriodMode === 'rentang'
                              ? 'bg-emerald-600 text-white'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          Rentang Tanggal
                        </button>
                      </div>
                      {studentPrintPeriodMode === 'bulan' ? (
                        <input
                          type="month"
                          value={studentAttMonth}
                          onChange={(e) => {
                            if (e.target.value) setStudentAttMonth(e.target.value);
                          }}
                          className="px-2.5 py-1 bg-white border border-slate-200 rounded-lg text-[11px] font-bold text-slate-800 tabular-nums"
                        />
                      ) : (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <input
                            type="date"
                            value={studentPrintStartDate}
                            onChange={(e) => setStudentPrintStartDate(e.target.value)}
                            className="px-2 py-1 bg-white border border-slate-200 rounded-lg text-[11px] font-bold text-slate-800 tabular-nums"
                          />
                          <span className="text-[11px] font-bold text-slate-500">s.d.</span>
                          <input
                            type="date"
                            value={studentPrintEndDate}
                            onChange={(e) => setStudentPrintEndDate(e.target.value)}
                            className="px-2 py-1 bg-white border border-slate-200 rounded-lg text-[11px] font-bold text-slate-800 tabular-nums"
                          />
                        </div>
                      )}
                    </div>
                    {activeDocumentSpec.validationError && (
                      <span className="text-[11px] font-bold text-rose-700">
                        {activeDocumentSpec.validationError}
                      </span>
                    )}
                  </div>
                )}
              </div>
            ) : undefined
          }
          pages={activeDocumentSpec.pages}
          activeSignatureSpec={activeSignatureSpec}
          prefs={printAssetPrefs}
          onUpdatePrefs={updatePrintAssetPrefs}
          onResetPrefs={handleResetPrintAssetPrefs}
          assets={schoolAssets}
          onAssetsUpdated={(next) => setSchoolAssets(next)}
          onPrintNow={() => printDocumentForTab(activeSubTab, previewBlanko)}
          supportsBlanko={activeDocumentSpec.supportsBlanko}
          blankoMode={previewBlanko}
          onToggleBlanko={(v) => setPreviewBlanko(v)}
        />
      )}
    </div>
  );
};

