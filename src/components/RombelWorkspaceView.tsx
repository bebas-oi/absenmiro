import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  BookOpenCheck,
  Building,
  Calendar,
  CalendarCheck,
  CalendarDays,
  Check,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  Cloud,
  Copy,
  Edit2,
  ExternalLink,
  Eye,
  FileText,
  FolderOpen,
  GitFork,
  Layers,
  Link2,
  Loader2,
  NotebookPen,
  Package,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  Trash2,
  Upload,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  AttendanceStatus,
  ClassOrganizationStructure,
  ClassOrgSection,
  ClassRoom,
  LessonDay,
  LessonScheduleEntry,
  PiketDayAssignment,
  RombelBoardRecord,
  RombelScheduleRecord,
  RombelWorkspaceItem,
  RombelWorkspaceItemType,
  SharedSchoolAssets,
} from '../types';
import {
  batchSaveCloudRombelItems,
  batchSaveCloudRombelSchedules,
  deleteCloudRombelItem,
  saveCloudRombelBoard,
  saveCloudRombelItem,
  saveCloudRombelSchedule,
  subscribeCloudRombelBoard,
  subscribeCloudRombelItems,
  subscribeCloudRombelSchedules,
  subscribeCloudSchoolAssets,
} from '../services/firestoreService';
import { generateDistinctRandomAttendanceTimes } from '../utils/attendanceTimeUtils';
import {
  LESSON_DAYS,
  RombelScheduleWorkspace,
  loadRombelSchedules,
  saveRombelSchedules,
} from './ClassScheduleModal';
import { showConfirmDialog, showSuccessToast, showWarningToast } from '../utils/alerts';
import { extractCpFilePayload } from '../utils/cpDocumentParser';
import { buildOfficialKopHtml, printHtmlDocument } from '../utils/printUtils';

type RombelSectionTab =
  | 'overview'
  | 'jadwal'
  | 'piket'
  | 'struktur'
  | 'absensi'
  | 'cp'
  | 'modul'
  | 'jurnal'
  | 'lainnya';

const MI_SUBJECT_OPTIONS = [
  "Al-Qur'an Hadits",
  'Akidah Akhlak',
  'Fikih',
  'Sejarah Kebudayaan Islam (SKI)',
  'Bahasa Arab',
  'Pendidikan Pancasila',
  'Bahasa Indonesia',
  'Matematika',
  'IPAS (Ilmu Pengetahuan Alam & Sosial)',
  'PJOK',
  'Seni Budaya & Prakarya',
  'Bahasa Inggris',
  'Bahasa Jawa',
  'Aswaja / Ke-NU-an',
  'TIK Komputer',
  "Tahfidz Juz 'Amma",
  'Tematik / Pembiasaan Kelas',
];

const ATTENDANCE_STATUS_META: Record<
  AttendanceStatus,
  { short: string; label: string; activeClass: string; badgeClass: string }
> = {
  HADIR: {
    short: 'H',
    label: 'Hadir',
    activeClass: 'bg-emerald-600 text-white border-emerald-600',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  TERLAMBAT: {
    short: 'T',
    label: 'Terlambat',
    activeClass: 'bg-amber-500 text-white border-amber-500',
    badgeClass: 'bg-amber-50 text-amber-700 border-amber-200',
  },
  SAKIT: {
    short: 'S',
    label: 'Sakit',
    activeClass: 'bg-sky-600 text-white border-sky-600',
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
  },
  IZIN: {
    short: 'I',
    label: 'Izin',
    activeClass: 'bg-indigo-600 text-white border-indigo-600',
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  },
  ALPA: {
    short: 'A',
    label: 'Alpa',
    activeClass: 'bg-rose-600 text-white border-rose-600',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
  },
};

const ORDERED_STATUSES: AttendanceStatus[] = ['HADIR', 'TERLAMBAT', 'SAKIT', 'IZIN', 'ALPA'];

function escapeHtml(text: string | undefined | null): string {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatNl2Br(text: string | undefined | null): string {
  const safe = escapeHtml(text).trim();
  return safe ? safe.replace(/\n/g, '<br/>') : '-';
}

function getFaseFromGrade(cls: ClassRoom): string {
  const match = String(cls.name || cls.grade || '').match(/\d+/);
  const num = match ? parseInt(match[0], 10) : Number(cls.grade) || 1;
  if (num <= 2) return 'Fase A';
  if (num <= 4) return 'Fase B';
  return 'Fase C';
}

function getTodayIso(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatIndonesianDate(isoDate: string): string {
  if (!isoDate) return '-';
  const parsed = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

function isSafeExternalUrl(url: string | undefined): boolean {
  if (!url) return false;
  return /^https?:\/\//i.test(url.trim());
}

function loadLocalRombelItems(classId: string): RombelWorkspaceItem[] {
  if (!classId) return [];
  try {
    const raw = localStorage.getItem(`mi_rowosari_rombel_items_v1_${classId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveLocalRombelItems(classId: string, items: RombelWorkspaceItem[]): void {
  if (!classId) return;
  try {
    localStorage.setItem(`mi_rowosari_rombel_items_v1_${classId}`, JSON.stringify(items));
  } catch {
    // ignore quota errors
  }
}

const DEFAULT_PIKET_TASKS =
  'Menyapu lantai, merapikan meja & kursi, membersihkan papan tulis, membuang sampah';

const DEFAULT_ORG_SECTION_ROLES = [
  'Seksi Kebersihan & Keindahan',
  'Seksi Keagamaan & Ibadah',
  'Seksi Keamanan & Ketertiban',
  'Seksi Perlengkapan Kelas',
  'Seksi Kesehatan (UKS)',
];

function createDefaultPiketDays(): PiketDayAssignment[] {
  return LESSON_DAYS.map((day) => ({
    day,
    students: [],
    tasks: DEFAULT_PIKET_TASKS,
  }));
}

function createDefaultOrgSections(): ClassOrgSection[] {
  return DEFAULT_ORG_SECTION_ROLES.map((role, idx) => ({
    id: `sec-default-${idx + 1}`,
    role,
    members: [],
  }));
}

function createDefaultOrgStructure(waliName: string): ClassOrganizationStructure {
  return {
    waliKelas: waliName,
    ketua: '',
    wakilKetua: '',
    sekretaris1: '',
    sekretaris2: '',
    bendahara1: '',
    bendahara2: '',
    motto: 'Belajar Ikhlas, Berakhlak Mulia, dan Berprestasi',
    sections: createDefaultOrgSections(),
  };
}

function createEmptyRombelBoard(
  classId: string,
  className: string,
  academicYear: string,
  waliName: string
): RombelBoardRecord {
  return {
    id: classId,
    classId,
    className,
    academicYear,
    piketDays: createDefaultPiketDays(),
    structure: createDefaultOrgStructure(waliName),
    updatedAt: Date.now(),
  };
}

function normalizeRombelBoard(
  raw: Partial<RombelBoardRecord> | null | undefined,
  cls: ClassRoom,
  waliName: string,
  academicYear: string
): RombelBoardRecord {
  const base = createEmptyRombelBoard(cls.id, cls.name, academicYear, waliName);
  if (!raw) return base;

  const rawPiketMap = new Map<LessonDay, PiketDayAssignment>();
  if (Array.isArray(raw.piketDays)) {
    raw.piketDays.forEach((pd) => {
      if (pd && pd.day) {
        rawPiketMap.set(pd.day, {
          day: pd.day,
          students: Array.isArray(pd.students) ? pd.students.map((s) => String(s)) : [],
          tasks: typeof pd.tasks === 'string' ? pd.tasks : DEFAULT_PIKET_TASKS,
        });
      }
    });
  }

  const piketDays: PiketDayAssignment[] = LESSON_DAYS.map((day) => {
    const found = rawPiketMap.get(day);
    return found || { day, students: [], tasks: DEFAULT_PIKET_TASKS };
  });

  const rawStruct = raw.structure;
  const sections: ClassOrgSection[] =
    rawStruct && Array.isArray(rawStruct.sections) && rawStruct.sections.length > 0
      ? rawStruct.sections.map((sec, idx) => ({
          id: String(sec?.id || `sec-${idx + 1}`),
          role: String(sec?.role || `Seksi ${idx + 1}`),
          members: Array.isArray(sec?.members) ? sec.members.map((m) => String(m)) : [],
        }))
      : base.structure.sections;

  return {
    id: cls.id,
    classId: cls.id,
    className: cls.name,
    academicYear: raw.academicYear || academicYear,
    piketDays,
    structure: {
      waliKelas:
        typeof rawStruct?.waliKelas === 'string' && rawStruct.waliKelas.trim()
          ? rawStruct.waliKelas
          : waliName,
      ketua: String(rawStruct?.ketua || ''),
      wakilKetua: String(rawStruct?.wakilKetua || ''),
      sekretaris1: String(rawStruct?.sekretaris1 || ''),
      sekretaris2: String(rawStruct?.sekretaris2 || ''),
      bendahara1: String(rawStruct?.bendahara1 || ''),
      bendahara2: String(rawStruct?.bendahara2 || ''),
      motto:
        typeof rawStruct?.motto === 'string'
          ? rawStruct.motto
          : base.structure.motto,
      sections,
    },
    updatedAt: typeof raw.updatedAt === 'number' && raw.updatedAt > 0 ? raw.updatedAt : Date.now(),
  };
}

function loadLocalRombelBoard(classId: string): Partial<RombelBoardRecord> | null {
  if (!classId) return null;
  try {
    const raw = localStorage.getItem(`mi_rowosari_rombel_board_v1_${classId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Partial<RombelBoardRecord>) : null;
  } catch {
    return null;
  }
}

function saveLocalRombelBoard(classId: string, board: RombelBoardRecord): void {
  if (!classId) return;
  try {
    localStorage.setItem(`mi_rowosari_rombel_board_v1_${classId}`, JSON.stringify(board));
  } catch {
    // ignore quota errors
  }
}

interface PendingScheduleSaveEntry {
  timer: ReturnType<typeof setTimeout>;
  record: RombelScheduleRecord;
}

interface PendingBoardSaveEntry {
  timer: ReturnType<typeof setTimeout>;
  record: RombelBoardRecord;
}

interface GeneratedYearMaterialDraft {
  tempId: string;
  selected: boolean;
  semester: 'Ganjil' | 'Genap';
  subject: string;
  cpCode: string;
  pertemuanKe: string;
  title: string;
  materiPokok: string;
  alokasiWaktu: string;
  tujuanPembelajaran: string;
  pemahamanBermakna: string;
  profilP5: string;
  kegiatanPendahuluan: string;
  kegiatanInti: string;
  kegiatanPenutup: string;
  asesmen: string;
  mediaSumber: string;
}

interface ExtractedCpDraft {
  tempId: string;
  selected: boolean;
  subject: string;
  code: string;
  elemen: string;
  title: string;
  semester: 'Ganjil' | 'Genap';
  alokasiWaktu: string;
  cpDescription: string;
  tujuanPembelajaran: string;
}

function buildSignatureBlockHtml(params: {
  city?: string;
  headmaster: string;
  headmasterNip?: string;
  waliName: string;
  waliNip?: string;
  roleLabel: string;
  sharedAssets?: SharedSchoolAssets | null;
}): string {
  const todayStr = new Date().toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  const stampUrl = params.sharedAssets?.customStampUrl || '';
  const signUrl = params.sharedAssets?.customSignatureUrl || '';

  return `
    <div class="signs">
      <div class="sign-box">
        <p style="margin:0;">Mengetahui,</p>
        <p style="margin:2px 0 0 0;font-weight:700;">Kepala Madrasah</p>
        <div class="sign-space" style="position:relative;">
          ${
            stampUrl
              ? `<img src="${escapeHtml(stampUrl)}" alt="Stempel" style="position:absolute;left:16px;top:-6px;width:62px;height:62px;object-fit:contain;opacity:0.88;pointer-events:none;" />`
              : ''
          }
          ${
            signUrl
              ? `<img src="${escapeHtml(signUrl)}" alt="TTD Kepala Madrasah" style="position:relative;z-index:2;height:48px;max-width:140px;object-fit:contain;margin:0 auto;display:block;" />`
              : ''
          }
        </div>
        <p style="margin:0;font-weight:800;text-decoration:underline;">${escapeHtml(params.headmaster)}</p>
        <p style="margin:2px 0 0 0;font-size:10px;color:#334155;">NIP. ${escapeHtml(params.headmasterNip || '-')}</p>
      </div>
      <div class="sign-box">
        <p style="margin:0;">${escapeHtml(params.city || 'Rowosari')}, ${escapeHtml(todayStr)}</p>
        <p style="margin:2px 0 0 0;font-weight:700;">${escapeHtml(params.roleLabel)}</p>
        <div class="sign-space"></div>
        <p style="margin:0;font-weight:800;text-decoration:underline;">${escapeHtml(params.waliName)}</p>
        <p style="margin:2px 0 0 0;font-size:10px;color:#334155;">NIP. ${escapeHtml(params.waliNip || '-')}</p>
      </div>
    </div>
  `;
}

function wrapPrintHtml(params: {
  title: string;
  orientation: 'portrait' | 'landscape';
  bodyHtml: string;
}): string {
  const origin = window.location.origin;
  return `
    <!DOCTYPE html>
    <html lang="id">
      <head>
        <base href="${origin}/" />
        <meta charset="UTF-8" />
        <title>${escapeHtml(params.title)}</title>
        <style>
          @page { size: A4 ${params.orientation}; margin: 11mm 13mm; }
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
            font-size: 10.5px;
            line-height: 1.4;
            background: #ffffff;
          }
          .doc-title { text-align: center; margin: 8px 0 12px 0; }
          .doc-title h3 {
            margin: 0;
            font-size: 13.5px;
            font-weight: 800;
            text-transform: uppercase;
            text-decoration: underline;
          }
          .doc-title p {
            margin: 3px 0 0 0;
            font-size: 10.5px;
            font-weight: 700;
            color: #047857;
          }
          .meta-table {
            width: 100%;
            border-collapse: collapse;
            margin-bottom: 12px;
            background: #f8fafc;
            border: 1px solid #cbd5e1;
          }
          .meta-table td {
            padding: 4px 8px;
            border: 1px solid #e2e8f0;
            font-size: 10px;
          }
          .data-table {
            width: 100%;
            border-collapse: collapse;
            margin-bottom: 14px;
          }
          .data-table th {
            background: #065f46 !important;
            color: #ffffff !important;
            font-size: 9.8px;
            font-weight: 800;
            text-transform: uppercase;
            padding: 6px 6px;
            border: 1px solid #065f46;
            text-align: left;
          }
          .data-table td {
            padding: 5px 6px;
            border: 1px solid #94a3b8;
            font-size: 9.8px;
            vertical-align: top;
          }
          .data-table tbody tr:nth-child(even) td {
            background: #f8fafc !important;
          }
          .modul-section {
            margin-bottom: 10px;
            border: 1px solid #cbd5e1;
            border-radius: 4px;
            overflow: hidden;
            page-break-inside: avoid;
          }
          .modul-section-title {
            background: #ecfdf5 !important;
            color: #065f46;
            font-weight: 800;
            font-size: 10px;
            text-transform: uppercase;
            padding: 5px 8px;
            border-bottom: 1px solid #cbd5e1;
          }
          .modul-section-body {
            padding: 7px 9px;
            font-size: 10px;
          }
          .page-break { page-break-after: always; break-after: page; }
          .signs {
            display: flex;
            justify-content: space-between;
            padding: 0 32px;
            margin-top: 16px;
            page-break-inside: avoid;
            font-size: 10.5px;
          }
          .sign-box { text-align: center; width: 220px; }
          .sign-space { height: 50px; }
        </style>
      </head>
      <body>${params.bodyHtml}</body>
    </html>
  `;
}

export const RombelWorkspaceView: React.FC = () => {
  const {
    classes,
    accessibleClasses,
    accessibleStudents,
    attendance,
    teachers,
    settings,
    currentUser,
    isGuru,
    upsertAttendanceForDate,
    batchUpsertAttendanceForDate,
    setActiveTab,
  } = useApp();

  const sortedClasses = useMemo(() => {
    return [...accessibleClasses].sort((a, b) =>
      a.name.localeCompare(b.name, 'id', { numeric: true })
    );
  }, [accessibleClasses]);

  const [selectedClassId, setSelectedClassId] = useState<string>(
    () => sortedClasses[0]?.id || ''
  );

  useEffect(() => {
    if (sortedClasses.length === 0) {
      if (selectedClassId) setSelectedClassId('');
      return;
    }
    if (!sortedClasses.some((c) => c.id === selectedClassId)) {
      setSelectedClassId(sortedClasses[0].id);
    }
  }, [sortedClasses, selectedClassId]);

  const selectedClass = useMemo(
    () => sortedClasses.find((c) => c.id === selectedClassId) || sortedClasses[0] || null,
    [sortedClasses, selectedClassId]
  );

  const [activeSection, setActiveSection] = useState<RombelSectionTab>('overview');
  const [items, setItems] = useState<RombelWorkspaceItem[]>(() =>
    loadLocalRombelItems(selectedClass?.id || '')
  );
  const [isLoadingItems, setIsLoadingItems] = useState(false);
  const [sharedAssets, setSharedAssets] = useState<SharedSchoolAssets | null>(null);

  // Embedded Lesson Schedule state (synced via Firestore rombel_schedules + localStorage)
  const [schedulesMap, setSchedulesMap] = useState<Record<string, LessonScheduleEntry[]>>(() =>
    loadRombelSchedules()
  );
  const [scheduleCloudSynced, setScheduleCloudSynced] = useState(false);
  const schedulesMapRef = useRef<Record<string, LessonScheduleEntry[]>>(schedulesMap);
  schedulesMapRef.current = schedulesMap;
  const classesRef = useRef<ClassRoom[]>(classes);
  classesRef.current = classes;
  const hasSyncedInitialSchedulesRef = useRef(false);
  const pendingScheduleSavesRef = useRef<Record<string, PendingScheduleSaveEntry>>({});

  // Piket & Struktur Organisasi board state (synced via Firestore rombel_boards + localStorage)
  const [board, setBoard] = useState<RombelBoardRecord>(() => {
    if (!selectedClass) {
      return createEmptyRombelBoard('', 'Kelas', settings.activeAcademicYear || '2026/2027', '');
    }
    const localRaw = loadLocalRombelBoard(selectedClass.id);
    return normalizeRombelBoard(
      localRaw,
      selectedClass,
      '',
      selectedClass.academicYear || settings.activeAcademicYear || '2026/2027'
    );
  });
  const [boardCloudSynced, setBoardCloudSynced] = useState(false);
  const [isSavingBoard, setIsSavingBoard] = useState(false);
  const pendingBoardSaveRef = useRef<PendingBoardSaveEntry | null>(null);
  const [piketInputByDay, setPiketInputByDay] = useState<Record<string, string>>({});
  const [sectionMemberDraft, setSectionMemberDraft] = useState<Record<string, string>>({});
  const [newSectionRole, setNewSectionRole] = useState('');

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [subjectFilter, setSubjectFilter] = useState<string>('all');
  const [semesterFilter, setSemesterFilter] = useState<'all' | 'Ganjil' | 'Genap'>('all');
  const [extraTypeFilter, setExtraTypeFilter] = useState<
    'all' | 'bimbingan' | 'inventaris' | 'tautan'
  >('all');
  const [jurnalMonthFilter, setJurnalMonthFilter] = useState<string>(() =>
    getTodayIso().slice(0, 7)
  );

  // Attendance tab state
  const [attendanceDate, setAttendanceDate] = useState<string>(() => getTodayIso());
  const [attendanceStatusFilter, setAttendanceStatusFilter] = useState<string>('all');
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});

  // Item CRUD Modal State
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<RombelWorkspaceItem | null>(null);
  const [previewModul, setPreviewModul] = useState<RombelWorkspaceItem | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const [formState, setFormState] = useState<Partial<RombelWorkspaceItem>>({
    itemType: 'cp',
    semester: settings.activeSemester === 'Genap' ? 'Genap' : 'Ganjil',
  });

  // 1-Year Material Generator from CP state
  const [isYearGenOpen, setIsYearGenOpen] = useState(false);
  const [yearGenSubject, setYearGenSubject] = useState<string>('all');
  const [yearGenSelectedCpIds, setYearGenSelectedCpIds] = useState<string[]>([]);
  const [yearGenMode, setYearGenMode] = useState<'compact' | 'standard'>('compact');
  const [isGeneratingYearPlan, setIsGeneratingYearPlan] = useState(false);
  const [yearGenError, setYearGenError] = useState<string>('');
  const [yearGenSummary, setYearGenSummary] = useState<string>('');
  const [generatedMaterials, setGeneratedMaterials] = useState<GeneratedYearMaterialDraft[]>([]);
  const [isSavingGeneratedBatch, setIsSavingGeneratedBatch] = useState(false);
  const [yearGenExpandedId, setYearGenExpandedId] = useState<string | null>(null);

  // Upload CP File (Word/PDF/Excel/Image/Text) Modal state
  const [isCpUploadOpen, setIsCpUploadOpen] = useState(false);
  const [cpUploadMode, setCpUploadMode] = useState<'file' | 'paste'>('file');
  const [cpUploadDefaultSubject, setCpUploadDefaultSubject] = useState<string>('');
  const [cpUploadFileName, setCpUploadFileName] = useState<string>('');
  const [cpUploadMethodLabel, setCpUploadMethodLabel] = useState<string>('');
  const [cpUploadPastedText, setCpUploadPastedText] = useState<string>('');
  const [isParsingCpFile, setIsParsingCpFile] = useState(false);
  const [cpUploadError, setCpUploadError] = useState<string>('');
  const [cpUploadSummary, setCpUploadSummary] = useState<string>('');
  const [extractedCps, setExtractedCps] = useState<ExtractedCpDraft[]>([]);
  const [isSavingUploadedCps, setIsSavingUploadedCps] = useState(false);
  const [cpUploadExpandedId, setCpUploadExpandedId] = useState<string | null>(null);

  // Load local items immediately & subscribe Firestore items for selectedClass
  useEffect(() => {
    if (!selectedClass?.id) {
      setItems([]);
      return;
    }
    const localCached = loadLocalRombelItems(selectedClass.id);
    setItems(localCached);
    setIsLoadingItems(localCached.length === 0);

    const unsub = subscribeCloudRombelItems(
      selectedClass.id,
      (cloudItems) => {
        setItems(cloudItems);
        saveLocalRombelItems(selectedClass.id, cloudItems);
        setIsLoadingItems(false);
      },
      () => {
        setIsLoadingItems(false);
      }
    );

    return () => unsub();
  }, [selectedClass?.id]);

  // Subscribe shared cloud assets (TTD & Stempel)
  useEffect(() => {
    const unsub = subscribeCloudSchoolAssets((assets) => {
      setSharedAssets(assets);
    });
    return () => unsub();
  }, []);

  // Subscribe Cloud Schedules (rombel_schedules)
  useEffect(() => {
    const unsubSchedules = subscribeCloudRombelSchedules((cloudRecords) => {
      setScheduleCloudSynced(true);

      if (!hasSyncedInitialSchedulesRef.current) {
        hasSyncedInitialSchedulesRef.current = true;
        if (cloudRecords.length === 0) {
          const localKeys = Object.keys(schedulesMapRef.current);
          if (localKeys.length > 0) {
            const seenIds = new Set<string>();
            const batchPayload: RombelScheduleRecord[] = [];
            localKeys.forEach((key) => {
              const entries = schedulesMapRef.current[key] || [];
              const matchedCls = classesRef.current.find(
                (c) => c.id === key || c.name === key
              );
              const docId = matchedCls?.id || key;
              if (seenIds.has(docId)) return;
              seenIds.add(docId);
              batchPayload.push({
                id: docId,
                classId: docId,
                className: matchedCls?.name || key,
                entries,
                updatedAt: Date.now(),
              });
            });
            if (batchPayload.length > 0) {
              batchSaveCloudRombelSchedules(batchPayload).catch(() => {});
            }
          }
          return;
        }
      }

      if (cloudRecords.length > 0) {
        setSchedulesMap((prev) => {
          const next = { ...prev };
          cloudRecords.forEach((rec) => {
            if (Array.isArray(rec.entries)) {
              next[rec.classId] = rec.entries;
              if (rec.className) {
                next[rec.className] = rec.entries;
              }
            }
          });
          saveRombelSchedules(next);
          return next;
        });
      }
    });

    return () => {
      unsubSchedules();
      const pendingKeys = Object.keys(pendingScheduleSavesRef.current);
      pendingKeys.forEach((key) => {
        const pending = pendingScheduleSavesRef.current[key];
        if (pending) {
          clearTimeout(pending.timer);
          saveCloudRombelSchedule(pending.record).catch(() => {});
          delete pendingScheduleSavesRef.current[key];
        }
      });
    };
  }, []);

  const homeroomTeacher = useMemo(() => {
    if (!selectedClass) return undefined;
    return (
      teachers.find((t) => t.id === selectedClass.homeroomTeacherId) ||
      teachers.find((t) => t.assignedClass === selectedClass.name)
    );
  }, [selectedClass, teachers]);

  const classStudents = useMemo(() => {
    if (!selectedClass) return [];
    return accessibleStudents
      .filter((s) => s.className === selectedClass.name)
      .sort((a, b) => a.name.localeCompare(b.name, 'id'));
  }, [accessibleStudents, selectedClass]);

  const waliDisplayName =
    homeroomTeacher?.name || currentUser?.name || (selectedClass ? `Wali ${selectedClass.name}` : '');
  const activeAcademicYearStr =
    selectedClass?.academicYear || settings.activeAcademicYear || '2026/2027';

  // Flush helper for pending board save
  const flushPendingBoardSave = () => {
    const pending = pendingBoardSaveRef.current;
    if (pending) {
      clearTimeout(pending.timer);
      pendingBoardSaveRef.current = null;
      saveCloudRombelBoard(pending.record).catch(() => {});
    }
  };

  // Subscribe Cloud Board (rombel_boards: piket + struktur organisasi) for selectedClass
  useEffect(() => {
    if (!selectedClass?.id) return;
    flushPendingBoardSave();
    setBoardCloudSynced(false);

    const localRaw = loadLocalRombelBoard(selectedClass.id);
    setBoard(
      normalizeRombelBoard(localRaw, selectedClass, waliDisplayName, activeAcademicYearStr)
    );

    const unsub = subscribeCloudRombelBoard(
      selectedClass.id,
      (cloudBoard) => {
        setBoardCloudSynced(true);
        if (pendingBoardSaveRef.current?.record.classId === selectedClass.id) {
          return;
        }
        if (cloudBoard) {
          const normalized = normalizeRombelBoard(
            cloudBoard,
            selectedClass,
            waliDisplayName,
            activeAcademicYearStr
          );
          setBoard(normalized);
          saveLocalRombelBoard(selectedClass.id, normalized);
        } else {
          const currentLocal = loadLocalRombelBoard(selectedClass.id);
          const normalized = normalizeRombelBoard(
            currentLocal,
            selectedClass,
            waliDisplayName,
            activeAcademicYearStr
          );
          setBoard(normalized);
        }
      },
      () => {
        setBoardCloudSynced(false);
      }
    );

    return () => {
      unsub();
      flushPendingBoardSave();
    };
  }, [selectedClass?.id, waliDisplayName, activeAcademicYearStr]);

  const handleUpdateClassSchedule = (
    classRoom: ClassRoom,
    nextEntries: LessonScheduleEntry[]
  ) => {
    setSchedulesMap((prev) => {
      const updated: Record<string, LessonScheduleEntry[]> = {
        ...prev,
        [classRoom.id]: nextEntries,
      };
      if (classRoom.name) {
        updated[classRoom.name] = nextEntries;
      }
      saveRombelSchedules(updated);
      return updated;
    });

    const record: RombelScheduleRecord = {
      id: classRoom.id,
      classId: classRoom.id,
      className: classRoom.name,
      entries: nextEntries,
      updatedAt: Date.now(),
    };

    const existing = pendingScheduleSavesRef.current[classRoom.id];
    if (existing) {
      clearTimeout(existing.timer);
    }

    const timer = setTimeout(() => {
      delete pendingScheduleSavesRef.current[classRoom.id];
      saveCloudRombelSchedule(record).catch((err) =>
        console.warn('[Schedules] Cloud save warning:', err)
      );
    }, 500);

    pendingScheduleSavesRef.current[classRoom.id] = { timer, record };
  };

  const updateBoard = (
    updater: (prev: RombelBoardRecord) => RombelBoardRecord,
    immediate = false
  ) => {
    if (!selectedClass) return;
    setBoard((prev) => {
      const updated = updater(prev);
      const nextBoard: RombelBoardRecord = {
        ...updated,
        id: selectedClass.id,
        classId: selectedClass.id,
        className: selectedClass.name,
        academicYear: activeAcademicYearStr,
        updatedAt: Date.now(),
      };
      saveLocalRombelBoard(selectedClass.id, nextBoard);

      if (pendingBoardSaveRef.current) {
        clearTimeout(pendingBoardSaveRef.current.timer);
        pendingBoardSaveRef.current = null;
      }

      if (immediate) {
        setIsSavingBoard(true);
        saveCloudRombelBoard(nextBoard)
          .catch((err) => console.warn('[RombelBoard] Cloud save warning:', err))
          .finally(() => setIsSavingBoard(false));
      } else {
        const timer = setTimeout(() => {
          pendingBoardSaveRef.current = null;
          saveCloudRombelBoard(nextBoard).catch((err) =>
            console.warn('[RombelBoard] Cloud save warning:', err)
          );
        }, 600);
        pendingBoardSaveRef.current = { timer, record: nextBoard };
      }

      return nextBoard;
    });
  };

  const handleSaveBoardNow = async () => {
    if (!selectedClass) return;
    if (pendingBoardSaveRef.current) {
      clearTimeout(pendingBoardSaveRef.current.timer);
      pendingBoardSaveRef.current = null;
    }
    const payload: RombelBoardRecord = {
      ...board,
      id: selectedClass.id,
      classId: selectedClass.id,
      className: selectedClass.name,
      academicYear: activeAcademicYearStr,
      updatedAt: Date.now(),
    };
    saveLocalRombelBoard(selectedClass.id, payload);
    setIsSavingBoard(true);
    try {
      await saveCloudRombelBoard(payload);
      showSuccessToast(`Data rombel ${selectedClass.name} berhasil disimpan ke Cloud.`);
    } catch {
      showWarningToast('Tersimpan lokal, gagal menyinkronkan ke Cloud.');
    } finally {
      setIsSavingBoard(false);
    }
  };

  // Piket Handlers
  const handleAddStudentToPiket = (day: LessonDay, rawName: string) => {
    const cleanName = rawName.trim();
    if (!cleanName) return;
    updateBoard((prev) => {
      const piketDays = prev.piketDays.map((pd) => {
        if (pd.day !== day) return pd;
        const exists = pd.students.some(
          (s) => s.toLowerCase() === cleanName.toLowerCase()
        );
        if (exists) return pd;
        return { ...pd, students: [...pd.students, cleanName] };
      });
      return { ...prev, piketDays };
    });
    setPiketInputByDay((prev) => ({ ...prev, [day]: '' }));
  };

  const handleRemoveStudentFromPiket = (day: LessonDay, indexToRemove: number) => {
    updateBoard((prev) => ({
      ...prev,
      piketDays: prev.piketDays.map((pd) =>
        pd.day === day
          ? { ...pd, students: pd.students.filter((_, idx) => idx !== indexToRemove) }
          : pd
      ),
    }));
  };

  const handleUpdatePiketTasks = (day: LessonDay, tasks: string) => {
    updateBoard((prev) => ({
      ...prev,
      piketDays: prev.piketDays.map((pd) => (pd.day === day ? { ...pd, tasks } : pd)),
    }));
  };

  const handleAutoDistributePiket = () => {
    if (classStudents.length === 0) {
      showWarningToast('Belum ada daftar siswa di rombel ini untuk dibagi piket.');
      return;
    }
    const buckets: Record<LessonDay, string[]> = {
      Senin: [],
      Selasa: [],
      Rabu: [],
      Kamis: [],
      Jumat: [],
      Sabtu: [],
    };
    classStudents.forEach((student, idx) => {
      const targetDay = LESSON_DAYS[idx % LESSON_DAYS.length];
      buckets[targetDay].push(student.name);
    });
    updateBoard(
      (prev) => ({
        ...prev,
        piketDays: prev.piketDays.map((pd) => ({
          ...pd,
          students: buckets[pd.day] || [],
        })),
      }),
      true
    );
    showSuccessToast(
      `${classStudents.length} siswa dibagi merata ke jadwal piket Senin–Sabtu.`
    );
  };

  const handleClearPiket = async () => {
    const ok = await showConfirmDialog(
      'Kosongkan Jadwal Piket?',
      `Semua nama petugas piket kelas ${selectedClass?.name || ''} akan dikosongkan.`,
      'Ya, Kosongkan'
    );
    if (!ok) return;
    updateBoard(
      (prev) => ({
        ...prev,
        piketDays: prev.piketDays.map((pd) => ({ ...pd, students: [] })),
      }),
      true
    );
    showSuccessToast('Jadwal piket dikosongkan.');
  };

  const handlePrintPiket = () => {
    if (!selectedClass) return;
    const idn = getPrintIdentity();
    const origin = window.location.origin;

    const cardsHtml = board.piketDays
      .map((pd) => {
        const listHtml =
          pd.students.length > 0
            ? pd.students
                .map(
                  (name, i) =>
                    `<li style="margin:2px 0;font-weight:700;color:#0f172a;">${i + 1}. ${escapeHtml(
                      name
                    )}</li>`
                )
                .join('')
            : `<li style="color:#94a3b8;font-style:italic;">Belum ada petugas piket</li>`;
        return `
          <div style="border:1px solid #065f46;border-radius:6px;overflow:hidden;background:#ffffff;break-inside:avoid;">
            <div style="background:#065f46;color:#ffffff;padding:6px 10px;font-weight:800;font-size:11px;text-transform:uppercase;display:flex;justify-content:space-between;">
              <span>${escapeHtml(pd.day)}</span>
              <span>${pd.students.length} Siswa</span>
            </div>
            <div style="padding:8px 10px;">
              <ol style="margin:0 0 6px 0;padding-left:0;list-style:none;font-size:10px;line-height:1.45;">
                ${listHtml}
              </ol>
              ${
                pd.tasks
                  ? `<div style="border-top:1px dashed #cbd5e1;padding-top:4px;font-size:9px;color:#475569;"><strong>Tugas:</strong> ${escapeHtml(
                      pd.tasks
                    )}</div>`
                  : ''
              }
            </div>
          </div>
        `;
      })
      .join('');

    const bodyHtml = `
      ${buildOfficialKopHtml(origin, { compact: true })}
      <div class="doc-title">
        <h3>JADWAL PIKET KEBERSIHAN KELAS</h3>
        <p>ROMBEL ${escapeHtml(selectedClass.name.toUpperCase())} &bull; TA ${escapeHtml(
      idn.year
    )} &bull; SEMESTER ${escapeHtml(idn.semester.toUpperCase())}</p>
      </div>
      <table class="meta-table">
        <tr>
          <td><strong>Rombel</strong> : ${escapeHtml(selectedClass.name)}</td>
          <td><strong>Wali Kelas</strong> : ${escapeHtml(idn.waliName)}</td>
          <td><strong>Jumlah Siswa</strong> : ${classStudents.length} Siswa</td>
        </tr>
      </table>
      <div style="display:grid;grid-template-columns:repeat(2,1fr);gap:10px;margin-bottom:12px;">
        ${cardsHtml}
      </div>
      <div style="background:#ecfdf5;border:1px solid #a7f3d0;border-radius:6px;padding:7px 10px;font-size:9.5px;color:#065f46;margin-bottom:10px;">
        <strong>Catatan Petugas Piket:</strong> Petugas hadir 15 menit sebelum jam pertama dimulai dan memastikan kelas rapi sebelum pulang.
      </div>
      ${buildSignatureBlockHtml({
        headmaster: idn.headmaster,
        headmasterNip: idn.headmasterNip,
        waliName: idn.waliName,
        waliNip: idn.waliNip,
        roleLabel: `Wali ${selectedClass.name}`,
        sharedAssets,
      })}
    `;

    printHtmlDocument(
      wrapPrintHtml({
        title: `Jadwal Piket - ${selectedClass.name}`,
        orientation: 'portrait',
        bodyHtml,
      })
    );
  };

  // Struktur Organisasi Handlers
  const handleUpdateOrgField = (
    field: keyof Omit<ClassOrganizationStructure, 'sections'>,
    value: string
  ) => {
    updateBoard((prev) => ({
      ...prev,
      structure: {
        ...prev.structure,
        [field]: value,
      },
    }));
  };

  const handleAddOrgSection = () => {
    const cleanRole = newSectionRole.trim();
    if (!cleanRole) {
      showWarningToast('Masukkan nama bidang/seksi terlebih dahulu.');
      return;
    }
    const nextSec: ClassOrgSection = {
      id: `sec-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      role: cleanRole,
      members: [],
    };
    updateBoard((prev) => ({
      ...prev,
      structure: {
        ...prev.structure,
        sections: [...prev.structure.sections, nextSec],
      },
    }));
    setNewSectionRole('');
  };

  const handleRemoveOrgSection = (secId: string) => {
    updateBoard((prev) => ({
      ...prev,
      structure: {
        ...prev.structure,
        sections: prev.structure.sections.filter((s) => s.id !== secId),
      },
    }));
  };

  const handleUpdateOrgSectionRole = (secId: string, role: string) => {
    updateBoard((prev) => ({
      ...prev,
      structure: {
        ...prev.structure,
        sections: prev.structure.sections.map((s) => (s.id === secId ? { ...s, role } : s)),
      },
    }));
  };

  const handleAddMemberToSection = (secId: string, rawName: string) => {
    const cleanName = rawName.trim();
    if (!cleanName) return;
    updateBoard((prev) => ({
      ...prev,
      structure: {
        ...prev.structure,
        sections: prev.structure.sections.map((s) => {
          if (s.id !== secId) return s;
          if (s.members.some((m) => m.toLowerCase() === cleanName.toLowerCase())) return s;
          return { ...s, members: [...s.members, cleanName] };
        }),
      },
    }));
    setSectionMemberDraft((prev) => ({ ...prev, [secId]: '' }));
  };

  const handleRemoveMemberFromSection = (secId: string, idxToRemove: number) => {
    updateBoard((prev) => ({
      ...prev,
      structure: {
        ...prev.structure,
        sections: prev.structure.sections.map((s) =>
          s.id === secId
            ? { ...s, members: s.members.filter((_, idx) => idx !== idxToRemove) }
            : s
        ),
      },
    }));
  };

  const handleApplyDefaultSections = async () => {
    const ok = await showConfirmDialog(
      'Isi Template Seksi Bawaan?',
      'Daftar seksi akan diisi dengan 5 seksi standar kelas (Kebersihan, Keagamaan, Keamanan, Perlengkapan, Kesehatan).',
      'Gunakan Template'
    );
    if (!ok) return;
    updateBoard(
      (prev) => ({
        ...prev,
        structure: {
          ...prev.structure,
          sections: createDefaultOrgSections(),
        },
      }),
      true
    );
    showSuccessToast('Template seksi kelas diterapkan.');
  };

  const handlePrintStruktur = () => {
    if (!selectedClass) return;
    const idn = getPrintIdentity();
    const origin = window.location.origin;
    const st = board.structure;

    const orgCard = (role: string, name: string, accentBg = '#ecfdf5', accentBorder = '#065f46') => `
      <div style="border:1.5px solid ${accentBorder};border-radius:6px;background:${accentBg};padding:6px 10px;min-width:165px;text-align:center;">
        <div style="font-size:8.5px;font-weight:800;text-transform:uppercase;color:#065f46;letter-spacing:0.4px;">${escapeHtml(
          role
        )}</div>
        <div style="font-size:10.5px;font-weight:800;color:#0f172a;margin-top:2px;">${escapeHtml(
          name || '........................'
        )}</div>
      </div>
    `;

    const sectionsHtml = st.sections
      .map((sec) => {
        const membersHtml =
          sec.members.length > 0
            ? sec.members
                .map((m, idx) => `<li style="margin:1px 0;">${idx + 1}. ${escapeHtml(m)}</li>`)
                .join('')
            : `<li style="color:#94a3b8;font-style:italic;">Belum diisi</li>`;
        return `
          <div style="border:1px solid #94a3b8;border-radius:6px;background:#ffffff;overflow:hidden;">
            <div style="background:#065f46;color:#ffffff;padding:4px 8px;font-size:9px;font-weight:800;text-transform:uppercase;text-align:center;">
              ${escapeHtml(sec.role)}
            </div>
            <ol style="margin:0;padding:5px 8px;list-style:none;font-size:9.5px;font-weight:700;color:#0f172a;">
              ${membersHtml}
            </ol>
          </div>
        `;
      })
      .join('');

    const bodyHtml = `
      ${buildOfficialKopHtml(origin, { compact: true })}
      <div class="doc-title">
        <h3>STRUKTUR ORGANISASI KELAS</h3>
        <p>ROMBEL ${escapeHtml(selectedClass.name.toUpperCase())} &bull; TA ${escapeHtml(
      idn.year
    )} &bull; SEMESTER ${escapeHtml(idn.semester.toUpperCase())}</p>
      </div>

      <div style="display:flex;flex-direction:column;align-items:center;gap:8px;margin-bottom:10px;">
        <div style="display:flex;gap:14px;justify-content:center;flex-wrap:wrap;">
          ${orgCard('Penanggung Jawab / Kepala Madrasah', idn.headmaster, '#f1f5f9', '#334155')}
          ${orgCard('Pembina / Wali Kelas', st.waliKelas || idn.waliName, '#ecfdf5', '#065f46')}
        </div>
        <div style="width:2px;height:10px;background:#64748b;"></div>
        <div style="display:flex;gap:18px;justify-content:center;flex-wrap:wrap;">
          ${orgCard('Ketua Kelas', st.ketua, '#d1fae5', '#065f46')}
          ${orgCard('Wakil Ketua Kelas', st.wakilKetua, '#ecfdf5', '#059669')}
        </div>
        <div style="width:2px;height:10px;background:#64748b;"></div>
        <div style="display:grid;grid-template-columns:repeat(4,minmax(140px,1fr));gap:8px;width:100%;">
          ${orgCard('Sekretaris I', st.sekretaris1, '#ffffff', '#64748b')}
          ${orgCard('Sekretaris II', st.sekretaris2, '#ffffff', '#64748b')}
          ${orgCard('Bendahara I', st.bendahara1, '#ffffff', '#64748b')}
          ${orgCard('Bendahara II', st.bendahara2, '#ffffff', '#64748b')}
        </div>
      </div>

      <div style="display:grid;grid-template-columns:repeat(${Math.min(
        Math.max(st.sections.length, 3),
        5
      )},1fr);gap:8px;margin-bottom:10px;">
        ${sectionsHtml}
      </div>

      ${
        st.motto
          ? `<div style="text-align:center;background:#fefce8;border:1px solid #fde047;border-radius:6px;padding:5px 10px;font-size:10px;font-weight:700;color:#713f12;margin-bottom:8px;">Motto Kelas: &ldquo;${escapeHtml(
              st.motto
            )}&rdquo;</div>`
          : ''
      }
    `;

    printHtmlDocument(
      wrapPrintHtml({
        title: `Struktur Organisasi Kelas - ${selectedClass.name}`,
        orientation: 'landscape',
        bodyHtml,
      })
    );
  };

  const todayIso = getTodayIso();

  const attendanceByStudentForDate = useMemo(() => {
    const map = new Map<string, (typeof attendance)[number]>();
    attendance.forEach((rec) => {
      if (rec.date === attendanceDate) {
        map.set(rec.studentId, rec);
      }
    });
    return map;
  }, [attendance, attendanceDate]);

  const todayAttendanceMap = useMemo(() => {
    const map = new Map<string, (typeof attendance)[number]>();
    attendance.forEach((rec) => {
      if (rec.date === todayIso) {
        map.set(rec.studentId, rec);
      }
    });
    return map;
  }, [attendance, todayIso]);

  const todayStats = useMemo(() => {
    let hadir = 0;
    let terlambat = 0;
    let izinSakit = 0;
    let alpa = 0;
    let belum = 0;

    classStudents.forEach((s) => {
      const rec = todayAttendanceMap.get(s.id);
      if (!rec) {
        belum += 1;
      } else if (rec.status === 'HADIR') {
        hadir += 1;
      } else if (rec.status === 'TERLAMBAT') {
        terlambat += 1;
      } else if (rec.status === 'IZIN' || rec.status === 'SAKIT') {
        izinSakit += 1;
      } else if (rec.status === 'ALPA') {
        alpa += 1;
      }
    });

    return { hadir, terlambat, izinSakit, alpa, belum };
  }, [classStudents, todayAttendanceMap]);

  // Item groups
  const cpItems = useMemo(() => items.filter((i) => i.itemType === 'cp'), [items]);
  const modulItems = useMemo(() => items.filter((i) => i.itemType === 'modul_ajar'), [items]);
  const jurnalItems = useMemo(() => items.filter((i) => i.itemType === 'jurnal'), [items]);
  const extraItems = useMemo(
    () =>
      items.filter(
        (i) =>
          i.itemType === 'bimbingan' ||
          i.itemType === 'inventaris' ||
          i.itemType === 'tautan'
      ),
    [items]
  );

  const availableSubjects = useMemo(() => {
    const set = new Set<string>();
    items.forEach((i) => {
      if (i.subject && i.subject.trim()) set.add(i.subject.trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'id'));
  }, [items]);

  const cpSubjects = useMemo(() => {
    const set = new Set<string>();
    cpItems.forEach((cp) => {
      if (cp.subject && cp.subject.trim()) set.add(cp.subject.trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'id'));
  }, [cpItems]);

  const openYearGeneratorModal = (preselectedSubject?: string) => {
    const targetSub =
      preselectedSubject && preselectedSubject !== 'all' ? preselectedSubject : 'all';
    const matchingCps = cpItems.filter(
      (cp) => targetSub === 'all' || (cp.subject || '') === targetSub
    );
    setYearGenSubject(targetSub);
    setYearGenSelectedCpIds(matchingCps.map((c) => c.id));
    setYearGenError('');
    setYearGenSummary('');
    setGeneratedMaterials([]);
    setYearGenExpandedId(null);
    setIsYearGenOpen(true);
  };

  const handleYearGenSubjectChange = (nextSub: string) => {
    setYearGenSubject(nextSub);
    const matchingCps = cpItems.filter(
      (cp) => nextSub === 'all' || (cp.subject || '') === nextSub
    );
    setYearGenSelectedCpIds(matchingCps.map((c) => c.id));
  };

  const handleToggleCpForYearGen = (cpId: string) => {
    setYearGenSelectedCpIds((prev) =>
      prev.includes(cpId) ? prev.filter((id) => id !== cpId) : [...prev, cpId]
    );
  };

  const handleRunYearGenerator = async () => {
    if (!selectedClass) return;
    const chosenCps = cpItems.filter((cp) => yearGenSelectedCpIds.includes(cp.id));
    if (chosenCps.length === 0) {
      setYearGenError('Pilih minimal 1 Capaian Pembelajaran (CP) yang ingin diturunkan.');
      return;
    }

    setIsGeneratingYearPlan(true);
    setYearGenError('');

    try {
      const response = await fetch('/api/rombel/generate-year-materials', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          className: selectedClass.name,
          fase: getFaseFromGrade(selectedClass),
          academicYear: activeAcademicYearStr,
          schoolName: settings.schoolName || 'MI Islamiyah Rowosari',
          unitsPerSemester: yearGenMode,
          cps: chosenCps.map((cp) => ({
            id: cp.id,
            subject: cp.subject || 'Umum',
            code: cp.code || '',
            title: cp.title,
            elemen: cp.elemen || '',
            cpDescription: cp.cpDescription || '',
            tujuanPembelajaran: cp.tujuanPembelajaran || '',
            semester: cp.semester,
            alokasiWaktu: cp.alokasiWaktu || '',
          })),
        }),
      });

      const data = (await response.json().catch(() => ({}))) as {
        error?: string;
        summary?: string;
        materials?: Array<Omit<GeneratedYearMaterialDraft, 'tempId' | 'selected'>>;
      };

      if (!response.ok) {
        throw new Error(data.error || `Gagal menghasilkan materi (HTTP ${response.status}).`);
      }

      const list = Array.isArray(data.materials) ? data.materials : [];
      if (list.length === 0) {
        throw new Error('Tidak ada unit materi yang dihasilkan. Pastikan deskripsi CP cukup jelas.');
      }

      const drafts: GeneratedYearMaterialDraft[] = list.map((m, idx) => ({
        tempId: `gen-${Date.now()}-${idx}`,
        selected: true,
        semester: m.semester === 'Genap' ? 'Genap' : 'Ganjil',
        subject: m.subject || chosenCps[0]?.subject || 'Umum',
        cpCode: m.cpCode || '',
        pertemuanKe: m.pertemuanKe || `Unit ${idx + 1}`,
        title: m.title || `Materi ${idx + 1}`,
        materiPokok: m.materiPokok || '',
        alokasiWaktu: m.alokasiWaktu || '2 x 35 Menit',
        tujuanPembelajaran: m.tujuanPembelajaran || '',
        pemahamanBermakna: m.pemahamanBermakna || '',
        profilP5: m.profilP5 || '',
        kegiatanPendahuluan: m.kegiatanPendahuluan || '',
        kegiatanInti: m.kegiatanInti || '',
        kegiatanPenutup: m.kegiatanPenutup || '',
        asesmen: m.asesmen || '',
        mediaSumber: m.mediaSumber || '',
      }));

      setYearGenSummary(data.summary || '');
      setGeneratedMaterials(drafts);
      setYearGenExpandedId(drafts[0]?.tempId || null);
      showSuccessToast(`Berhasil menyusun ${drafts.length} unit materi untuk 1 tahun pelajaran.`);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Gagal menghubungi server generator.';
      setYearGenError(msg);
    } finally {
      setIsGeneratingYearPlan(false);
    }
  };

  const handleSaveGeneratedMaterials = async () => {
    if (!selectedClass) return;
    const selectedDrafts = generatedMaterials.filter((m) => m.selected);
    if (selectedDrafts.length === 0) {
      showWarningToast('Pilih minimal 1 materi hasil generate untuk disimpan.');
      return;
    }

    const now = Date.now();
    const author =
      homeroomTeacher?.name || currentUser?.name || `Wali ${selectedClass.name}`;
    const faseLabel = getFaseFromGrade(selectedClass);

    const newItems: RombelWorkspaceItem[] = selectedDrafts.map((draft, idx) => ({
      id: `ri-gen-${selectedClass.id}-${now}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      classId: selectedClass.id,
      className: selectedClass.name,
      academicYear: activeAcademicYearStr,
      semester: draft.semester,
      itemType: 'modul_ajar',
      title: draft.title,
      subject: draft.subject,
      fase: faseLabel,
      code: draft.cpCode || undefined,
      materiPokok: draft.materiPokok,
      tujuanPembelajaran: draft.tujuanPembelajaran,
      alokasiWaktu: draft.alokasiWaktu,
      pertemuanKe: draft.pertemuanKe,
      profilP5: draft.profilP5,
      pemahamanBermakna: draft.pemahamanBermakna,
      kegiatanPendahuluan: draft.kegiatanPendahuluan,
      kegiatanInti: draft.kegiatanInti,
      kegiatanPenutup: draft.kegiatanPenutup,
      asesmen: draft.asesmen,
      mediaSumber: draft.mediaSumber,
      createdBy: author,
      createdAt: now + idx,
      updatedAt: now + idx,
    }));

    setIsSavingGeneratedBatch(true);
    try {
      const merged = [...newItems, ...items];
      setItems(merged);
      saveLocalRombelItems(selectedClass.id, merged);
      await batchSaveCloudRombelItems(newItems);
      setIsYearGenOpen(false);
      setActiveSection('modul');
      setSemesterFilter('all');
      showSuccessToast(
        `${newItems.length} materi & modul ajar 1 tahun berhasil disimpan ke Rombel ${selectedClass.name}.`
      );
    } catch {
      showWarningToast(
        'Materi tersimpan di perangkat ini, namun sinkronisasi Cloud perlu dicoba ulang.'
      );
    } finally {
      setIsSavingGeneratedBatch(false);
    }
  };

  // Upload & Parse CP File Handlers
  const openCpUploadModal = () => {
    setCpUploadMode('file');
    setCpUploadDefaultSubject(subjectFilter !== 'all' ? subjectFilter : '');
    setCpUploadFileName('');
    setCpUploadMethodLabel('');
    setCpUploadPastedText('');
    setCpUploadError('');
    setCpUploadSummary('');
    setExtractedCps([]);
    setCpUploadExpandedId(null);
    setIsCpUploadOpen(true);
  };

  const requestCpParsingFromServer = async (params: {
    fileName: string;
    extractedText?: string;
    inlineFileBase64?: string;
    inlineMimeType?: string;
  }) => {
    if (!selectedClass) return;
    setIsParsingCpFile(true);
    setCpUploadError('');
    try {
      const response = await fetch('/api/rombel/parse-cp-file', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          className: selectedClass.name,
          fase: getFaseFromGrade(selectedClass),
          fileName: params.fileName,
          defaultSubject: cpUploadDefaultSubject.trim(),
          extractedText: params.extractedText,
          inlineFileBase64: params.inlineFileBase64,
          inlineMimeType: params.inlineMimeType,
        }),
      });

      const data = (await response.json().catch(() => ({}))) as {
        error?: string;
        summary?: string;
        cps?: Array<Omit<ExtractedCpDraft, 'tempId' | 'selected'>>;
      };

      if (!response.ok) {
        throw new Error(data.error || `Gagal membaca dokumen CP (HTTP ${response.status}).`);
      }

      const list = Array.isArray(data.cps) ? data.cps : [];
      if (list.length === 0) {
        throw new Error(
          'Tidak ditemukan butir CP/TP di dokumen ini. Coba periksa isi file atau pilih file lain.'
        );
      }

      const drafts: ExtractedCpDraft[] = list.map((cp, idx) => ({
        tempId: `upcp-${Date.now()}-${idx}`,
        selected: true,
        subject: cp.subject || cpUploadDefaultSubject || 'Umum',
        code: cp.code || '',
        elemen: cp.elemen || '',
        title: cp.title || `CP / TP ${idx + 1}`,
        semester: cp.semester === 'Genap' ? 'Genap' : 'Ganjil',
        alokasiWaktu: cp.alokasiWaktu || '2 x 35 Menit',
        cpDescription: cp.cpDescription || '',
        tujuanPembelajaran: cp.tujuanPembelajaran || '',
      }));

      setCpUploadSummary(data.summary || '');
      setExtractedCps(drafts);
      setCpUploadExpandedId(drafts[0]?.tempId || null);
      showSuccessToast(`Berhasil mengekstrak ${drafts.length} butir CP / TP dari dokumen.`);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Gagal mengekstrak isi dokumen CP.';
      setCpUploadError(msg);
    } finally {
      setIsParsingCpFile(false);
    }
  };

  const handleProcessCpUploadFile = async (file: File | null) => {
    if (!file) return;
    setCpUploadFileName(file.name);
    setCpUploadMethodLabel('');
    setCpUploadError('');
    setExtractedCps([]);

    try {
      const extracted = await extractCpFilePayload(file);
      setCpUploadMethodLabel(extracted.methodLabel);
      await requestCpParsingFromServer({
        fileName: file.name,
        extractedText: extracted.extractedText,
        inlineFileBase64: extracted.inlineFileBase64,
        inlineMimeType: extracted.inlineMimeType,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'File tidak dapat dibaca.';
      setCpUploadError(msg);
    }
  };

  const handleProcessCpPastedText = async () => {
    const clean = cpUploadPastedText.trim();
    if (clean.length < 15) {
      setCpUploadError('Tempel isi teks CP / TP terlebih dahulu (minimal 15 karakter).');
      return;
    }
    setCpUploadFileName('Teks Tempelan Guru');
    setCpUploadMethodLabel('Teks Langsung');
    await requestCpParsingFromServer({
      fileName: 'Teks Tempelan Guru',
      extractedText: clean.slice(0, 60000),
    });
  };

  const handleSaveUploadedCps = async (andGenerateYear: boolean) => {
    if (!selectedClass) return;
    const chosen = extractedCps.filter((c) => c.selected);
    if (chosen.length === 0) {
      showWarningToast('Pilih minimal 1 CP hasil ekstraksi untuk disimpan.');
      return;
    }

    const now = Date.now();
    const author =
      homeroomTeacher?.name || currentUser?.name || `Wali ${selectedClass.name}`;
    const faseLabel = getFaseFromGrade(selectedClass);

    const newCpItems: RombelWorkspaceItem[] = chosen.map((cp, idx) => ({
      id: `ri-cp-${selectedClass.id}-${now}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      classId: selectedClass.id,
      className: selectedClass.name,
      academicYear: activeAcademicYearStr,
      semester: cp.semester,
      itemType: 'cp',
      title: cp.title,
      subject: cp.subject,
      fase: faseLabel,
      code: cp.code || undefined,
      elemen: cp.elemen || undefined,
      cpDescription: cp.cpDescription,
      tujuanPembelajaran: cp.tujuanPembelajaran,
      alokasiWaktu: cp.alokasiWaktu,
      createdBy: author,
      createdAt: now + idx,
      updatedAt: now + idx,
    }));

    setIsSavingUploadedCps(true);
    try {
      const merged = [...newCpItems, ...items];
      setItems(merged);
      saveLocalRombelItems(selectedClass.id, merged);
      await batchSaveCloudRombelItems(newCpItems);
      setIsCpUploadOpen(false);
      setActiveSection('cp');
      showSuccessToast(
        `${newCpItems.length} butir CP / TP berhasil disimpan ke Rombel ${selectedClass.name}.`
      );

      if (andGenerateYear) {
        setYearGenSubject('all');
        setYearGenSelectedCpIds(newCpItems.map((c) => c.id));
        setYearGenError('');
        setYearGenSummary('');
        setGeneratedMaterials([]);
        setYearGenExpandedId(null);
        setIsYearGenOpen(true);
      }
    } catch {
      showWarningToast('CP tersimpan lokal, namun sinkronisasi Cloud perlu dicoba ulang.');
    } finally {
      setIsSavingUploadedCps(false);
    }
  };

  const filteredCpItems = useMemo(() => {
    return cpItems.filter((item) => {
      if (semesterFilter !== 'all' && item.semester !== semesterFilter) return false;
      if (subjectFilter !== 'all' && (item.subject || '') !== subjectFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          item.title.toLowerCase().includes(q) ||
          (item.subject || '').toLowerCase().includes(q) ||
          (item.code || '').toLowerCase().includes(q) ||
          (item.tujuanPembelajaran || '').toLowerCase().includes(q) ||
          (item.cpDescription || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [cpItems, semesterFilter, subjectFilter, searchQuery]);

  const filteredModulItems = useMemo(() => {
    return modulItems.filter((item) => {
      if (semesterFilter !== 'all' && item.semester !== semesterFilter) return false;
      if (subjectFilter !== 'all' && (item.subject || '') !== subjectFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          item.title.toLowerCase().includes(q) ||
          (item.subject || '').toLowerCase().includes(q) ||
          (item.materiPokok || '').toLowerCase().includes(q) ||
          (item.tujuanPembelajaran || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [modulItems, semesterFilter, subjectFilter, searchQuery]);

  const filteredJurnalItems = useMemo(() => {
    return jurnalItems
      .filter((item) => {
        if (semesterFilter !== 'all' && item.semester !== semesterFilter) return false;
        if (subjectFilter !== 'all' && (item.subject || '') !== subjectFilter) return false;
        if (jurnalMonthFilter && item.date && !item.date.startsWith(jurnalMonthFilter)) {
          return false;
        }
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase();
          return (
            item.title.toLowerCase().includes(q) ||
            (item.subject || '').toLowerCase().includes(q) ||
            (item.materiPokok || '').toLowerCase().includes(q) ||
            (item.description || '').toLowerCase().includes(q)
          );
        }
        return true;
      })
      .sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.updatedAt - a.updatedAt);
  }, [jurnalItems, semesterFilter, subjectFilter, jurnalMonthFilter, searchQuery]);

  const filteredExtraItems = useMemo(() => {
    return extraItems.filter((item) => {
      if (extraTypeFilter !== 'all' && item.itemType !== extraTypeFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          item.title.toLowerCase().includes(q) ||
          (item.studentName || '').toLowerCase().includes(q) ||
          (item.category || '').toLowerCase().includes(q) ||
          (item.description || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [extraItems, extraTypeFilter, searchQuery]);

  const filteredAttendanceStudents = useMemo(() => {
    return classStudents.filter((student) => {
      const rec = attendanceByStudentForDate.get(student.id);
      if (attendanceStatusFilter === 'UNMARKED' && rec) return false;
      if (
        attendanceStatusFilter !== 'all' &&
        attendanceStatusFilter !== 'UNMARKED' &&
        rec?.status !== attendanceStatusFilter
      ) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          student.name.toLowerCase().includes(q) ||
          student.nis.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [classStudents, attendanceByStudentForDate, attendanceStatusFilter, searchQuery]);

  // Compute attendance counts for a given date (used to prefill Jurnal Mengajar)
  const getDateAttendanceCounts = (isoDate: string) => {
    let hadir = 0;
    let tidakHadir = 0;
    const dateRecs = new Map<string, AttendanceStatus>();
    attendance.forEach((a) => {
      if (a.date === isoDate) dateRecs.set(a.studentId, a.status);
    });
    classStudents.forEach((s) => {
      const st = dateRecs.get(s.id);
      if (st === 'HADIR' || st === 'TERLAMBAT') hadir += 1;
      else if (st === 'SAKIT' || st === 'IZIN' || st === 'ALPA') tidakHadir += 1;
    });
    if (hadir === 0 && tidakHadir === 0) {
      hadir = classStudents.length;
    }
    return { hadir, tidakHadir };
  };

  // Open Add Modal per item type
  const openCreateModal = (
    itemType: RombelWorkspaceItemType,
    prefill?: Partial<RombelWorkspaceItem>
  ) => {
    if (!selectedClass) return;
    const defaultSem = settings.activeSemester === 'Genap' ? 'Genap' : 'Ganjil';
    const counts = getDateAttendanceCounts(todayIso);

    setEditingItem(null);
    setFormState({
      itemType,
      semester: defaultSem,
      fase: getFaseFromGrade(selectedClass),
      subject: MI_SUBJECT_OPTIONS[0],
      date: todayIso,
      jamKe: '1 - 2',
      alokasiWaktu: '2 x 35 Menit',
      pertemuanKe: '1',
      statusPelaksanaan: 'Terlaksana',
      hadirCount: counts.hadir,
      tidakHadirCount: counts.tidakHadir,
      quantity: 1,
      condition: 'Baik',
      category:
        itemType === 'bimbingan'
          ? 'Bimbingan Belajar'
          : itemType === 'inventaris'
          ? 'Perlengkapan Kelas'
          : itemType === 'tautan'
          ? 'Perangkat Kelas'
          : undefined,
      ...prefill,
    });
    setIsFormOpen(true);
  };

  const openEditModal = (item: RombelWorkspaceItem) => {
    setEditingItem(item);
    setFormState({ ...item });
    setIsFormOpen(true);
  };

  const handleDuplicateItem = async (item: RombelWorkspaceItem) => {
    if (!selectedClass) return;
    const now = Date.now();
    const copyId = `ri-${selectedClass.id}-${now}-${Math.random().toString(36).slice(2, 6)}`;
    const duplicated: RombelWorkspaceItem = {
      ...item,
      id: copyId,
      title: `${item.title} (Salinan)`,
      createdBy: currentUser?.name || homeroomTeacher?.name || 'Guru Kelas',
      createdAt: now,
      updatedAt: now,
    };

    const next = [duplicated, ...items];
    setItems(next);
    saveLocalRombelItems(selectedClass.id, next);
    try {
      await saveCloudRombelItem(duplicated);
      showSuccessToast(`"${item.title}" berhasil diduplikasi.`);
    } catch {
      showWarningToast('Duplikasi tersimpan lokal; sinkronisasi cloud tertunda.');
    }
  };

  const handleSaveForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedClass) return;

    const cleanTitle = (formState.title || '').trim();
    if (!cleanTitle) {
      showWarningToast('Judul / nama entri wajib diisi.');
      return;
    }

    setIsSaving(true);
    const now = Date.now();
    const itemType: RombelWorkspaceItemType = formState.itemType || 'cp';
    const docId =
      editingItem?.id ||
      `ri-${selectedClass.id}-${now}-${Math.random().toString(36).slice(2, 6)}`;

    const record: RombelWorkspaceItem = {
      id: docId,
      classId: selectedClass.id,
      className: selectedClass.name,
      academicYear:
        editingItem?.academicYear ||
        selectedClass.academicYear ||
        settings.activeAcademicYear ||
        '2026/2027',
      semester: formState.semester === 'Genap' ? 'Genap' : 'Ganjil',
      itemType,
      title: cleanTitle,
      subject: formState.subject?.trim() || undefined,
      fase: formState.fase?.trim() || undefined,
      code: formState.code?.trim() || undefined,
      elemen: formState.elemen?.trim() || undefined,
      cpDescription: formState.cpDescription?.trim() || undefined,
      tujuanPembelajaran: formState.tujuanPembelajaran?.trim() || undefined,
      materiPokok: formState.materiPokok?.trim() || undefined,
      alokasiWaktu: formState.alokasiWaktu?.trim() || undefined,
      pertemuanKe: formState.pertemuanKe?.trim() || undefined,
      profilP5: formState.profilP5?.trim() || undefined,
      pemahamanBermakna: formState.pemahamanBermakna?.trim() || undefined,
      kegiatanPendahuluan: formState.kegiatanPendahuluan?.trim() || undefined,
      kegiatanInti: formState.kegiatanInti?.trim() || undefined,
      kegiatanPenutup: formState.kegiatanPenutup?.trim() || undefined,
      asesmen: formState.asesmen?.trim() || undefined,
      mediaSumber: formState.mediaSumber?.trim() || undefined,
      date: formState.date?.trim() || undefined,
      jamKe: formState.jamKe?.trim() || undefined,
      hadirCount:
        typeof formState.hadirCount === 'number' ? formState.hadirCount : undefined,
      tidakHadirCount:
        typeof formState.tidakHadirCount === 'number'
          ? formState.tidakHadirCount
          : undefined,
      refleksi: formState.refleksi?.trim() || undefined,
      statusPelaksanaan: formState.statusPelaksanaan?.trim() || undefined,
      studentName: formState.studentName?.trim() || undefined,
      category: formState.category?.trim() || undefined,
      description: formState.description?.trim() || undefined,
      followUp: formState.followUp?.trim() || undefined,
      quantity:
        typeof formState.quantity === 'number' ? formState.quantity : undefined,
      condition: formState.condition?.trim() || undefined,
      resourceUrl: formState.resourceUrl?.trim() || undefined,
      createdBy:
        editingItem?.createdBy ||
        currentUser?.name ||
        homeroomTeacher?.name ||
        'Guru Kelas',
      createdAt: editingItem?.createdAt || now,
      updatedAt: now,
    };

    const nextItems = editingItem
      ? items.map((item) => (item.id === editingItem.id ? record : item))
      : [record, ...items];

    setItems(nextItems);
    saveLocalRombelItems(selectedClass.id, nextItems);

    try {
      await saveCloudRombelItem(record);
      showSuccessToast(
        editingItem ? `"${cleanTitle}" berhasil diperbarui.` : `"${cleanTitle}" berhasil disimpan ke Cloud.`
      );
      setIsFormOpen(false);
      setEditingItem(null);
    } catch {
      showWarningToast('Data tersimpan di perangkat; sinkronisasi cloud tertunda.');
      setIsFormOpen(false);
      setEditingItem(null);
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteItem = async (item: RombelWorkspaceItem) => {
    if (!selectedClass) return;
    const ok = await showConfirmDialog(
      'Hapus Data Rombel?',
      `Hapus "${item.title}" dari Ruang Rombel ${selectedClass.name}?`
    );
    if (!ok) return;

    const next = items.filter((i) => i.id !== item.id);
    setItems(next);
    saveLocalRombelItems(selectedClass.id, next);

    try {
      await deleteCloudRombelItem(item.id);
      showSuccessToast(`"${item.title}" telah dihapus.`);
    } catch {
      showWarningToast('Terhapus lokal; sinkronisasi hapus cloud tertunda.');
    }
  };

  // Attendance Actions inside Ruang Rombel
  const handleMarkAllPresent = async () => {
    if (!selectedClass || classStudents.length === 0) return;
    const unmarked = classStudents.filter((s) => !attendanceByStudentForDate.has(s.id));
    if (unmarked.length === 0) {
      showWarningToast(`Semua siswa ${selectedClass.name} pada tanggal ${attendanceDate} sudah terabsen.`);
      return;
    }
    const ok = await showConfirmDialog(
      `Tandai ${unmarked.length} Siswa Hadir?`,
      `Siswa ${selectedClass.name} yang belum tercatat pada ${formatIndonesianDate(
        attendanceDate
      )} akan otomatis ditandai HADIR.`
    );
    if (!ok) return;

    const randomTimes = generateDistinctRandomAttendanceTimes(unmarked.length, {
      date: attendanceDate,
      status: 'HADIR',
      settings,
    });

    const saved = await batchUpsertAttendanceForDate(
      unmarked.map((student, idx) => ({
        studentId: student.id,
        date: attendanceDate,
        status: 'HADIR' as const,
        timeIn: randomTimes[idx].timeIn,
        timeOut: randomTimes[idx].timeOut,
        notes: 'Absen kelas oleh Wali Kelas',
      })),
      true
    );
    showSuccessToast(`${saved.length} siswa ${selectedClass.name} ditandai HADIR (${attendanceDate}).`);
  };

  const handleSetStudentStatus = (studentId: string, status: AttendanceStatus) => {
    const draftNote = noteDrafts[studentId];
    upsertAttendanceForDate(
      {
        studentId,
        date: attendanceDate,
        status,
        notes: draftNote !== undefined ? draftNote : undefined,
      },
      false
    );
  };

  const handleSaveStudentNote = (studentId: string) => {
    const existing = attendanceByStudentForDate.get(studentId);
    const noteText = noteDrafts[studentId];
    if (noteText === undefined) return;
    upsertAttendanceForDate(
      {
        studentId,
        date: attendanceDate,
        status: existing?.status || 'HADIR',
        notes: noteText,
      },
      false
    );
  };

  // Print Handlers
  const getPrintIdentity = () => {
    const waliName = homeroomTeacher?.name || currentUser?.name || `Wali ${selectedClass?.name || ''}`;
    const waliNip = homeroomTeacher?.nip || '-';
    return {
      waliName,
      waliNip,
      headmaster: settings.headmaster || 'Kepala Madrasah',
      headmasterNip: settings.headmasterNip || '-',
      year: selectedClass?.academicYear || settings.activeAcademicYear || '2026/2027',
      semester: settings.activeSemester || 'Ganjil',
    };
  };

  const handlePrintClassRoster = () => {
    if (!selectedClass) return;
    const idn = getPrintIdentity();
    const origin = window.location.origin;

    const rowsHtml = classStudents
      .map((s, idx) => {
        const rec = todayAttendanceMap.get(s.id);
        return `
          <tr>
            <td style="text-align:center;width:32px;">${idx + 1}</td>
            <td style="font-family:monospace;">${escapeHtml(s.nis)}</td>
            <td style="font-weight:700;">${escapeHtml(s.name)}</td>
            <td style="text-align:center;width:44px;">${s.gender === 'L' ? 'L' : 'P'}</td>
            <td>${escapeHtml(s.parentName || '-')}</td>
            <td>${escapeHtml(s.parentPhone || '-')}</td>
            <td style="text-align:center;">${escapeHtml(rec?.status || 'Belum Absen')}</td>
          </tr>
        `;
      })
      .join('');

    const bodyHtml = `
      ${buildOfficialKopHtml(origin, { compact: true })}
      <div class="doc-title">
        <h3>DAFTAR SISWA ROMBEL ${escapeHtml(selectedClass.name.toUpperCase())}</h3>
        <p>TAHUN AJARAN ${escapeHtml(idn.year)} &bull; SEMESTER ${escapeHtml(idn.semester.toUpperCase())}</p>
      </div>
      <table class="meta-table">
        <tr>
          <td><strong>Rombel</strong> : ${escapeHtml(selectedClass.name)}</td>
          <td><strong>Wali Kelas</strong> : ${escapeHtml(idn.waliName)}</td>
          <td><strong>Jumlah Siswa</strong> : ${classStudents.length} Anak</td>
        </tr>
      </table>
      <table class="data-table">
        <thead>
          <tr>
            <th style="width:32px;text-align:center;">No</th>
            <th style="width:88px;">NIS</th>
            <th>Nama Lengkap Siswa</th>
            <th style="width:44px;text-align:center;">L/P</th>
            <th>Nama Orang Tua / Wali</th>
            <th style="width:105px;">No. HP</th>
            <th style="width:90px;text-align:center;">Status Hari Ini</th>
          </tr>
        </thead>
        <tbody>${rowsHtml || '<tr><td colspan="7" style="text-align:center;padding:16px;">Belum ada siswa terdaftar.</td></tr>'}</tbody>
      </table>
      ${buildSignatureBlockHtml({
        headmaster: idn.headmaster,
        headmasterNip: idn.headmasterNip,
        waliName: idn.waliName,
        waliNip: idn.waliNip,
        roleLabel: `Wali ${selectedClass.name}`,
        sharedAssets,
      })}
    `;

    printHtmlDocument(
      wrapPrintHtml({
        title: `Daftar Siswa ${selectedClass.name}`,
        orientation: 'portrait',
        bodyHtml,
      })
    );
  };

  const handlePrintDailyAttendance = () => {
    if (!selectedClass) return;
    const idn = getPrintIdentity();
    const origin = window.location.origin;

    const rowsHtml = classStudents
      .map((s, idx) => {
        const rec = attendanceByStudentForDate.get(s.id);
        return `
          <tr>
            <td style="text-align:center;width:32px;">${idx + 1}</td>
            <td style="font-family:monospace;">${escapeHtml(s.nis)}</td>
            <td style="font-weight:700;">${escapeHtml(s.name)}</td>
            <td style="text-align:center;width:38px;">${s.gender === 'L' ? 'L' : 'P'}</td>
            <td style="text-align:center;font-weight:700;">${escapeHtml(rec?.status || '-')}</td>
            <td style="text-align:center;font-family:monospace;">${escapeHtml(rec?.timeIn || '-')}</td>
            <td>${escapeHtml(rec?.notes || '')}</td>
          </tr>
        `;
      })
      .join('');

    const bodyHtml = `
      ${buildOfficialKopHtml(origin, { compact: true })}
      <div class="doc-title">
        <h3>DAFTAR HADIR HARIAN SISWA — ${escapeHtml(selectedClass.name.toUpperCase())}</h3>
        <p>${escapeHtml(formatIndonesianDate(attendanceDate).toUpperCase())} &bull; TA ${escapeHtml(idn.year)}</p>
      </div>
      <table class="meta-table">
        <tr>
          <td><strong>Kelas / Rombel</strong> : ${escapeHtml(selectedClass.name)}</td>
          <td><strong>Wali Kelas</strong> : ${escapeHtml(idn.waliName)}</td>
          <td><strong>Total Siswa</strong> : ${classStudents.length} Anak</td>
        </tr>
      </table>
      <table class="data-table">
        <thead>
          <tr>
            <th style="width:32px;text-align:center;">No</th>
            <th style="width:88px;">NIS</th>
            <th>Nama Lengkap Siswa</th>
            <th style="width:38px;text-align:center;">L/P</th>
            <th style="width:85px;text-align:center;">Status</th>
            <th style="width:76px;text-align:center;">Jam Masuk</th>
            <th>Keterangan</th>
          </tr>
        </thead>
        <tbody>${rowsHtml || '<tr><td colspan="7" style="text-align:center;padding:16px;">Belum ada siswa di rombel ini.</td></tr>'}</tbody>
      </table>
      ${buildSignatureBlockHtml({
        headmaster: idn.headmaster,
        headmasterNip: idn.headmasterNip,
        waliName: idn.waliName,
        waliNip: idn.waliNip,
        roleLabel: `Wali ${selectedClass.name}`,
        sharedAssets,
      })}
    `;

    printHtmlDocument(
      wrapPrintHtml({
        title: `Absensi Harian ${selectedClass.name} - ${attendanceDate}`,
        orientation: 'portrait',
        bodyHtml,
      })
    );
  };

  const handlePrintCpList = () => {
    if (!selectedClass) return;
    const idn = getPrintIdentity();
    const origin = window.location.origin;

    const rowsHtml = filteredCpItems
      .map(
        (cp, idx) => `
          <tr>
            <td style="text-align:center;width:28px;">${idx + 1}</td>
            <td style="font-weight:700;">${escapeHtml(cp.subject || '-')}<br/><span style="font-size:9px;color:#475569;">${escapeHtml(cp.fase || '')} · Sem ${escapeHtml(cp.semester)}</span></td>
            <td style="font-family:monospace;width:78px;">${escapeHtml(cp.code || '-')}<br/><span style="font-size:9px;color:#047857;">${escapeHtml(cp.alokasiWaktu || '')}</span></td>
            <td><strong>${escapeHtml(cp.elemen || cp.title)}</strong><div style="margin-top:2px;">${formatNl2Br(cp.cpDescription)}</div></td>
            <td><strong>${escapeHtml(cp.title)}</strong><div style="margin-top:2px;">${formatNl2Br(cp.tujuanPembelajaran)}</div></td>
          </tr>
        `
      )
      .join('');

    const bodyHtml = `
      ${buildOfficialKopHtml(origin, { compact: true })}
      <div class="doc-title">
        <h3>CAPAIAN PEMBELAJARAN (CP) &amp; TUJUAN PEMBELAJARAN (TP)</h3>
        <p>ROMBEL ${escapeHtml(selectedClass.name.toUpperCase())} &bull; TA ${escapeHtml(idn.year)}</p>
      </div>
      <table class="meta-table">
        <tr>
          <td><strong>Kelas / Rombel</strong> : ${escapeHtml(selectedClass.name)}</td>
          <td><strong>Wali / Guru Kelas</strong> : ${escapeHtml(idn.waliName)}</td>
          <td><strong>Jumlah TP</strong> : ${filteredCpItems.length} Entri</td>
        </tr>
      </table>
      <table class="data-table">
        <thead>
          <tr>
            <th style="width:28px;text-align:center;">No</th>
            <th style="width:120px;">Mapel &amp; Fase</th>
            <th style="width:78px;">Kode / JP</th>
            <th>Elemen &amp; Capaian Pembelajaran (CP)</th>
            <th>Tujuan Pembelajaran (TP)</th>
          </tr>
        </thead>
        <tbody>${rowsHtml || '<tr><td colspan="5" style="text-align:center;padding:18px;">Belum ada data CP / TP.</td></tr>'}</tbody>
      </table>
      ${buildSignatureBlockHtml({
        headmaster: idn.headmaster,
        headmasterNip: idn.headmasterNip,
        waliName: idn.waliName,
        waliNip: idn.waliNip,
        roleLabel: `Guru ${selectedClass.name}`,
        sharedAssets,
      })}
    `;

    printHtmlDocument(
      wrapPrintHtml({
        title: `CP dan TP - ${selectedClass.name}`,
        orientation: 'landscape',
        bodyHtml,
      })
    );
  };

  const handlePrintYearProgram = (
    customSource?: Array<{
      semester: 'Ganjil' | 'Genap';
      subject?: string;
      code?: string;
      cpCode?: string;
      pertemuanKe?: string;
      title: string;
      materiPokok?: string;
      tujuanPembelajaran?: string;
      alokasiWaktu?: string;
    }>
  ) => {
    if (!selectedClass) return;
    const sourceList = customSource && customSource.length > 0 ? customSource : modulItems;
    if (sourceList.length === 0) {
      showWarningToast('Belum ada data materi untuk dicetak.');
      return;
    }

    const idn = getPrintIdentity();
    const origin = window.location.origin;

    const sortedList = [...sourceList].sort((a, b) => {
      if (a.semester !== b.semester) return a.semester === 'Ganjil' ? -1 : 1;
      const subCmp = (a.subject || '').localeCompare(b.subject || '', 'id');
      if (subCmp !== 0) return subCmp;
      return (a.pertemuanKe || '').localeCompare(b.pertemuanKe || '', 'id', { numeric: true });
    });

    const rowsHtml = sortedList
      .map(
        (m, idx) => `
          <tr>
            <td style="text-align:center;width:28px;">${idx + 1}</td>
            <td style="text-align:center;width:62px;font-weight:800;color:${
              m.semester === 'Ganjil' ? '#065f46' : '#1e40af'
            };">${escapeHtml(m.semester)}</td>
            <td style="width:120px;font-weight:700;">${escapeHtml(m.subject || '-')}</td>
            <td style="width:82px;text-align:center;">${escapeHtml(
              m.pertemuanKe || '-'
            )}<br/><span style="font-size:9px;color:#475569;">${escapeHtml(
          m.alokasiWaktu || ''
        )}</span></td>
            <td><strong>${escapeHtml(m.title)}</strong>${
          m.materiPokok
            ? `<div style="margin-top:2px;color:#334155;">${formatNl2Br(m.materiPokok)}</div>`
            : ''
        }</td>
            <td>${formatNl2Br(m.tujuanPembelajaran)}</td>
          </tr>
        `
      )
      .join('');

    const ganjilTotal = sortedList.filter((x) => x.semester === 'Ganjil').length;
    const genapTotal = sortedList.filter((x) => x.semester === 'Genap').length;

    const bodyHtml = `
      ${buildOfficialKopHtml(origin, { compact: true })}
      <div class="doc-title">
        <h3>PROGRAM TAHUNAN &amp; SEBARAN MATERI PEMBELAJARAN (1 TAHUN)</h3>
        <p>ROMBEL ${escapeHtml(selectedClass.name.toUpperCase())} (${escapeHtml(
      getFaseFromGrade(selectedClass)
    )}) &bull; TA ${escapeHtml(idn.year)}</p>
      </div>
      <table class="meta-table">
        <tr>
          <td><strong>Kelas / Rombel</strong> : ${escapeHtml(selectedClass.name)}</td>
          <td><strong>Wali / Guru Kelas</strong> : ${escapeHtml(idn.waliName)}</td>
          <td><strong>Sebaran Unit</strong> : ${ganjilTotal} Ganjil &middot; ${genapTotal} Genap (Total ${
      sortedList.length
    })</td>
        </tr>
      </table>
      <table class="data-table">
        <thead>
          <tr>
            <th style="width:28px;text-align:center;">No</th>
            <th style="width:62px;text-align:center;">Semester</th>
            <th style="width:120px;">Mata Pelajaran</th>
            <th style="width:82px;text-align:center;">Unit / Alokasi</th>
            <th>Judul Bab &amp; Materi Pokok</th>
            <th>Tujuan Pembelajaran (Berbasis CP)</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
      ${buildSignatureBlockHtml({
        headmaster: idn.headmaster,
        headmasterNip: idn.headmasterNip,
        waliName: idn.waliName,
        waliNip: idn.waliNip,
        roleLabel: `Guru ${selectedClass.name}`,
        sharedAssets,
      })}
    `;

    printHtmlDocument(
      wrapPrintHtml({
        title: `Program Tahunan Materi - ${selectedClass.name}`,
        orientation: 'landscape',
        bodyHtml,
      })
    );
  };

  const handlePrintModuls = (targetModuls: RombelWorkspaceItem[]) => {
    if (!selectedClass || targetModuls.length === 0) {
      showWarningToast('Belum ada Modul Ajar untuk dicetak.');
      return;
    }
    const idn = getPrintIdentity();
    const origin = window.location.origin;

    const pagesHtml = targetModuls
      .map((m, idx) => {
        const breakClass = idx < targetModuls.length - 1 ? 'page-break' : '';
        return `
          <div class="${breakClass}">
            ${buildOfficialKopHtml(origin, { compact: true })}
            <div class="doc-title">
              <h3>MODUL AJAR KURIKULUM MERDEKA</h3>
              <p>${escapeHtml((m.subject || 'MATA PELAJARAN').toUpperCase())} &bull; ROMBEL ${escapeHtml(selectedClass.name.toUpperCase())} &bull; SEMESTER ${escapeHtml(m.semester.toUpperCase())} TA ${escapeHtml(m.academicYear)}</p>
            </div>
            <table class="meta-table">
              <tr>
                <td><strong>Judul / Topik</strong> : ${escapeHtml(m.title)}</td>
                <td><strong>Fase / Kelas</strong> : ${escapeHtml(m.fase || getFaseFromGrade(selectedClass))} / ${escapeHtml(selectedClass.name)}</td>
              </tr>
              <tr>
                <td><strong>Mata Pelajaran</strong> : ${escapeHtml(m.subject || '-')}</td>
                <td><strong>Alokasi Waktu</strong> : ${escapeHtml(m.alokasiWaktu || '-')} (Pertemuan ${escapeHtml(m.pertemuanKe || '1')})</td>
              </tr>
              <tr>
                <td><strong>Materi Pokok</strong> : ${escapeHtml(m.materiPokok || '-')}</td>
                <td><strong>Penyusun</strong> : ${escapeHtml(m.createdBy || idn.waliName)}</td>
              </tr>
            </table>
            <div class="modul-section">
              <div class="modul-section-title">A. Tujuan Pembelajaran &amp; Profil Pelajar</div>
              <div class="modul-section-body">
                <div><strong>Tujuan Pembelajaran:</strong><br/>${formatNl2Br(m.tujuanPembelajaran)}</div>
                ${m.profilP5 ? `<div style="margin-top:6px;"><strong>Profil Pelajar Pancasila &amp; PPRA:</strong><br/>${formatNl2Br(m.profilP5)}</div>` : ''}
                ${m.pemahamanBermakna ? `<div style="margin-top:6px;"><strong>Pemahaman Bermakna:</strong><br/>${formatNl2Br(m.pemahamanBermakna)}</div>` : ''}
              </div>
            </div>
            <div class="modul-section">
              <div class="modul-section-title">B. Langkah-Langkah Kegiatan Pembelajaran</div>
              <div class="modul-section-body">
                <div><strong>1. Pendahuluan:</strong><br/>${formatNl2Br(m.kegiatanPendahuluan)}</div>
                <div style="margin-top:6px;"><strong>2. Kegiatan Inti:</strong><br/>${formatNl2Br(m.kegiatanInti)}</div>
                <div style="margin-top:6px;"><strong>3. Penutup:</strong><br/>${formatNl2Br(m.kegiatanPenutup)}</div>
              </div>
            </div>
            <div class="modul-section">
              <div class="modul-section-title">C. Asesmen &amp; Media Sumber Belajar</div>
              <div class="modul-section-body">
                <div><strong>Asesmen / Penilaian:</strong><br/>${formatNl2Br(m.asesmen)}</div>
                <div style="margin-top:6px;"><strong>Media &amp; Sumber Belajar:</strong><br/>${formatNl2Br(m.mediaSumber)}</div>
              </div>
            </div>
            ${buildSignatureBlockHtml({
              headmaster: idn.headmaster,
              headmasterNip: idn.headmasterNip,
              waliName: m.createdBy || idn.waliName,
              waliNip: idn.waliNip,
              roleLabel: `Guru ${selectedClass.name}`,
              sharedAssets,
            })}
          </div>
        `;
      })
      .join('');

    printHtmlDocument(
      wrapPrintHtml({
        title: `Modul Ajar - ${selectedClass.name}`,
        orientation: 'portrait',
        bodyHtml: pagesHtml,
      })
    );
  };

  const handlePrintJurnal = () => {
    if (!selectedClass) return;
    const idn = getPrintIdentity();
    const origin = window.location.origin;

    const rowsHtml = filteredJurnalItems
      .map(
        (j, idx) => `
          <tr>
            <td style="text-align:center;width:28px;">${idx + 1}</td>
            <td style="width:92px;"><strong>${escapeHtml(j.date || '-')}</strong><br/><span style="font-size:9px;color:#475569;">Jam ${escapeHtml(j.jamKe || '-')}</span></td>
            <td style="width:110px;font-weight:700;">${escapeHtml(j.subject || '-')}</td>
            <td><strong>${escapeHtml(j.title)}</strong>${j.materiPokok ? `<br/><span style="color:#334155;">Materi: ${escapeHtml(j.materiPokok)}</span>` : ''}${j.description ? `<br/><span style="color:#475569;">${formatNl2Br(j.description)}</span>` : ''}</td>
            <td style="width:78px;text-align:center;">H: ${j.hadirCount ?? '-'}<br/>TH: ${j.tidakHadirCount ?? '-'}</td>
            <td><strong>${escapeHtml(j.statusPelaksanaan || 'Terlaksana')}</strong>${j.refleksi ? `<br/><span style="color:#475569;">${formatNl2Br(j.refleksi)}</span>` : ''}</td>
          </tr>
        `
      )
      .join('');

    const bodyHtml = `
      ${buildOfficialKopHtml(origin, { compact: true })}
      <div class="doc-title">
        <h3>JURNAL HARIAN MENGAJAR GURU KELAS</h3>
        <p>ROMBEL ${escapeHtml(selectedClass.name.toUpperCase())} &bull; TA ${escapeHtml(idn.year)} &bull; SEMESTER ${escapeHtml(idn.semester.toUpperCase())}</p>
      </div>
      <table class="meta-table">
        <tr>
          <td><strong>Kelas / Rombel</strong> : ${escapeHtml(selectedClass.name)}</td>
          <td><strong>Wali / Guru Kelas</strong> : ${escapeHtml(idn.waliName)}</td>
          <td><strong>Periode</strong> : ${escapeHtml(jurnalMonthFilter || 'Semua Bulan')} (${filteredJurnalItems.length} Pertemuan)</td>
        </tr>
      </table>
      <table class="data-table">
        <thead>
          <tr>
            <th style="width:28px;text-align:center;">No</th>
            <th style="width:92px;">Tanggal / Jam</th>
            <th style="width:110px;">Mata Pelajaran</th>
            <th>Topik, Materi &amp; Kegiatan Pembelajaran</th>
            <th style="width:78px;text-align:center;">Kehadiran</th>
            <th>Status &amp; Refleksi</th>
          </tr>
        </thead>
        <tbody>${rowsHtml || '<tr><td colspan="6" style="text-align:center;padding:18px;">Belum ada entri jurnal mengajar.</td></tr>'}</tbody>
      </table>
      ${buildSignatureBlockHtml({
        headmaster: idn.headmaster,
        headmasterNip: idn.headmasterNip,
        waliName: idn.waliName,
        waliNip: idn.waliNip,
        roleLabel: `Guru ${selectedClass.name}`,
        sharedAssets,
      })}
    `;

    printHtmlDocument(
      wrapPrintHtml({
        title: `Jurnal Mengajar - ${selectedClass.name}`,
        orientation: 'landscape',
        bodyHtml,
      })
    );
  };

  const handlePrintExtras = () => {
    if (!selectedClass) return;
    const idn = getPrintIdentity();
    const origin = window.location.origin;

    const rowsHtml = filteredExtraItems
      .map((ex, idx) => {
        const typeLabel =
          ex.itemType === 'bimbingan'
            ? 'Bimbingan Siswa'
            : ex.itemType === 'inventaris'
            ? 'Inventaris Kelas'
            : 'Dokumen / Tautan';
        const detailText =
          ex.itemType === 'inventaris'
            ? `Jumlah: ${ex.quantity ?? 1} · Kondisi: ${ex.condition || 'Baik'}`
            : ex.itemType === 'bimbingan'
            ? `Siswa: ${ex.studentName || '-'} · Tanggal: ${ex.date || '-'}`
            : ex.resourceUrl || '-';

        return `
          <tr>
            <td style="text-align:center;width:28px;">${idx + 1}</td>
            <td style="width:105px;font-weight:700;">${escapeHtml(typeLabel)}<br/><span style="font-size:9px;color:#475569;">${escapeHtml(ex.category || '')}</span></td>
            <td><strong>${escapeHtml(ex.title)}</strong><br/><span style="font-size:9.5px;color:#047857;">${escapeHtml(detailText)}</span></td>
            <td>${formatNl2Br(ex.description)}${ex.followUp ? `<br/><strong>Tindak Lanjut:</strong> ${formatNl2Br(ex.followUp)}` : ''}</td>
          </tr>
        `;
      })
      .join('');

    const bodyHtml = `
      ${buildOfficialKopHtml(origin, { compact: true })}
      <div class="doc-title">
        <h3>ADMINISTRASI, BIMBINGAN &amp; INVENTARIS ROMBEL</h3>
        <p>ROMBEL ${escapeHtml(selectedClass.name.toUpperCase())} &bull; TA ${escapeHtml(idn.year)}</p>
      </div>
      <table class="data-table">
        <thead>
          <tr>
            <th style="width:28px;text-align:center;">No</th>
            <th style="width:105px;">Jenis / Kategori</th>
            <th style="width:210px;">Judul &amp; Rincian</th>
            <th>Keterangan &amp; Tindak Lanjut</th>
          </tr>
        </thead>
        <tbody>${rowsHtml || '<tr><td colspan="4" style="text-align:center;padding:18px;">Belum ada catatan administrasi kelas.</td></tr>'}</tbody>
      </table>
      ${buildSignatureBlockHtml({
        headmaster: idn.headmaster,
        headmasterNip: idn.headmasterNip,
        waliName: idn.waliName,
        waliNip: idn.waliNip,
        roleLabel: `Wali ${selectedClass.name}`,
        sharedAssets,
      })}
    `;

    printHtmlDocument(
      wrapPrintHtml({
        title: `Administrasi Kelas - ${selectedClass.name}`,
        orientation: 'portrait',
        bodyHtml,
      })
    );
  };

  if (!selectedClass) {
    return (
      <div className="max-w-5xl mx-auto bg-white rounded-3xl border border-slate-200 p-10 text-center space-y-3">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center">
          <Layers className="w-7 h-7" />
        </div>
        <h2 className="text-lg font-black text-slate-900">
          Belum Ada Rombel Kelas yang Ditugaskan
        </h2>
        <p className="text-sm text-slate-600 max-w-md mx-auto">
          {isGuru
            ? 'Akun Anda belum terhubung dengan rombel kelas tertentu. Hubungi Admin Madrasah untuk menetapkan kelas binaan Anda.'
            : 'Tambahkan data rombel terlebih dahulu pada menu Data Siswa & Kelas.'}
        </p>
      </div>
    );
  }

  const totalPiketAssigned = useMemo(
    () => board.piketDays.reduce((acc, pd) => acc + pd.students.length, 0),
    [board.piketDays]
  );

  const sectionTabs: Array<{
    id: RombelSectionTab;
    label: string;
    count?: number;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'overview', label: 'Ringkasan & Siswa', count: classStudents.length, icon: Users },
    { id: 'jadwal', label: 'Jadwal Pelajaran', icon: CalendarDays },
    { id: 'piket', label: 'Jadwal Piket', count: totalPiketAssigned, icon: ClipboardList },
    { id: 'struktur', label: 'Struktur Kelas', icon: GitFork },
    { id: 'absensi', label: 'Absensi Kelas', icon: UserCheck },
    { id: 'cp', label: 'CP & Tujuan (TP)', count: cpItems.length, icon: BookOpenCheck },
    { id: 'modul', label: 'Modul Ajar', count: modulItems.length, icon: BookOpen },
    { id: 'jurnal', label: 'Jurnal Mengajar', count: jurnalItems.length, icon: NotebookPen },
    { id: 'lainnya', label: 'Bimbingan & Inventaris', count: extraItems.length, icon: Package },
  ];

  return (
    <div className="max-w-7xl mx-auto space-y-5">
      {/* Top Rombel Workspace Header */}
      <div className="bg-white rounded-3xl border border-slate-200 p-5 sm:p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-emerald-700">
              <span>Ruang Guru Kelas</span>
              <span aria-hidden="true">·</span>
              <span>TA {selectedClass.academicYear || settings.activeAcademicYear}</span>
              <span aria-hidden="true">·</span>
              <span>Semester {settings.activeSemester}</span>
              <span aria-hidden="true">·</span>
              <span>{getFaseFromGrade(selectedClass)}</span>
            </div>
            <h1 className="text-2xl font-black text-slate-900 tracking-tight">
              Rombel {selectedClass.name}
            </h1>
            <p className="text-xs sm:text-sm text-slate-600">
              Wali Kelas:{' '}
              <strong className="text-slate-900">
                {homeroomTeacher?.name || 'Belum Ditentukan'}
              </strong>{' '}
              <span aria-hidden="true">·</span>{' '}
              <span className="tabular-nums font-semibold text-slate-700">
                {classStudents.length} Siswa Aktif
              </span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setActiveSection('jadwal')}
              className={`px-4 py-2.5 rounded-xl border font-bold text-xs flex items-center space-x-2 whitespace-nowrap shrink-0 cursor-pointer ${
                activeSection === 'jadwal'
                  ? 'bg-emerald-700 text-white border-emerald-700'
                  : 'bg-slate-100 hover:bg-slate-200 text-slate-800 border-slate-200'
              }`}
            >
              <CalendarDays
                className={`w-4 h-4 ${
                  activeSection === 'jadwal' ? 'text-white' : 'text-emerald-700'
                }`}
              />
              <span>Jadwal Pelajaran</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('tahfidz')}
              className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 font-bold text-xs flex items-center space-x-2 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <BookOpen className="w-4 h-4 text-emerald-700" />
              <span>Raport Tahfidz</span>
            </button>
          </div>
        </div>

        {/* Rombel Switcher (when multiple classes accessible, e.g. Admin or multi-class teacher) */}
        {sortedClasses.length > 1 && (
          <div className="pt-4 border-t border-slate-100">
            <div className="text-xs font-bold text-slate-500 mb-2 flex items-center space-x-1.5">
              <Building className="w-3.5 h-3.5 text-emerald-600" />
              <span>Pilih Rombel ({sortedClasses.length} Kelas)</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {sortedClasses.map((cls) => {
                const isSelected = cls.id === selectedClass.id;
                return (
                  <button
                    key={cls.id}
                    type="button"
                    onClick={() => {
                      setSelectedClassId(cls.id);
                      setSearchQuery('');
                      setSubjectFilter('all');
                    }}
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isSelected
                        ? 'bg-emerald-700 text-white border-emerald-700'
                        : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                    }`}
                  >
                    {cls.name}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Workspace Section Tabs */}
        <div className="pt-4 border-t border-slate-100 overflow-x-auto">
          <div className="flex items-center gap-1.5 p-1 bg-slate-100 rounded-xl w-max min-w-full sm:min-w-0">
            {sectionTabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeSection === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setActiveSection(tab.id);
                    setSearchQuery('');
                  }}
                  className={`px-3.5 py-2 rounded-lg text-xs font-bold flex items-center space-x-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive
                      ? 'bg-white text-emerald-800 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{tab.label}</span>
                  {typeof tab.count === 'number' && (
                    <span
                      className={`text-[11px] font-mono tabular-nums ${
                        isActive ? 'text-emerald-700' : 'text-slate-400'
                      }`}
                    >
                      ({tab.count})
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* SECTION 1: RINGKASAN & SISWA */}
      {activeSection === 'overview' && (
        <div className="space-y-5">
          {/* Quick KPI Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <div className="text-xs font-semibold text-slate-500">Total Siswa</div>
              <div className="text-2xl font-black text-slate-900 tabular-nums mt-1">
                {classStudents.length}
              </div>
              <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
                L: {classStudents.filter((s) => s.gender === 'L').length} · P:{' '}
                {classStudents.filter((s) => s.gender === 'P').length}
              </div>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <div className="text-xs font-semibold text-slate-500">Hadir Hari Ini</div>
              <div className="text-2xl font-black text-emerald-700 tabular-nums mt-1">
                {todayStats.hadir + todayStats.terlambat}
              </div>
              <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
                Terlambat: {todayStats.terlambat}
              </div>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <div className="text-xs font-semibold text-slate-500">Izin / Sakit / Alpa</div>
              <div className="text-2xl font-black text-amber-700 tabular-nums mt-1">
                {todayStats.izinSakit + todayStats.alpa}
              </div>
              <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
                Belum absen: {todayStats.belum}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setActiveSection('cp')}
              className="bg-white hover:bg-slate-50 rounded-2xl border border-slate-200 p-4 text-left transition-colors cursor-pointer"
            >
              <div className="text-xs font-semibold text-slate-500">CP &amp; Tujuan (TP)</div>
              <div className="text-2xl font-black text-slate-900 tabular-nums mt-1">
                {cpItems.length}
              </div>
              <div className="text-[11px] text-emerald-700 font-semibold mt-1">Kelola CP / TP</div>
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('modul')}
              className="bg-white hover:bg-slate-50 rounded-2xl border border-slate-200 p-4 text-left transition-colors cursor-pointer"
            >
              <div className="text-xs font-semibold text-slate-500">Modul Ajar</div>
              <div className="text-2xl font-black text-slate-900 tabular-nums mt-1">
                {modulItems.length}
              </div>
              <div className="text-[11px] text-emerald-700 font-semibold mt-1">Kelola Modul</div>
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('jurnal')}
              className="bg-white hover:bg-slate-50 rounded-2xl border border-slate-200 p-4 text-left transition-colors cursor-pointer"
            >
              <div className="text-xs font-semibold text-slate-500">Jurnal Mengajar</div>
              <div className="text-2xl font-black text-slate-900 tabular-nums mt-1">
                {jurnalItems.length}
              </div>
              <div className="text-[11px] text-emerald-700 font-semibold mt-1">Isi Jurnal</div>
            </button>
          </div>

          {/* Student List in Rombel */}
          <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden">
            <div className="p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-black text-slate-900">
                  Daftar Siswa Rombel {selectedClass.name}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Pantau daftar siswa, kontak wali murid, dan status kehadiran hari ini.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cari nama / NIS..."
                    className="pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800 focus:bg-white focus:border-emerald-600 outline-hidden"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setActiveSection('absensi')}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center space-x-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <UserCheck className="w-4 h-4" />
                  <span>Buka Absensi Kelas</span>
                </button>
                <button
                  type="button"
                  onClick={handlePrintClassRoster}
                  className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-950 text-white font-bold text-xs flex items-center space-x-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Printer className="w-4 h-4 text-emerald-400" />
                  <span>Cetak Daftar Siswa</span>
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                    <th className="py-3 px-4 w-12 text-center">No</th>
                    <th className="py-3 px-4 w-28">NIS</th>
                    <th className="py-3 px-4">Nama Siswa</th>
                    <th className="py-3 px-4 w-16 text-center">L/P</th>
                    <th className="py-3 px-4">Orang Tua / HP</th>
                    <th className="py-3 px-4 w-36 text-center">Presensi Hari Ini</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {classStudents
                    .filter((s) => {
                      if (!searchQuery.trim()) return true;
                      const q = searchQuery.toLowerCase();
                      return (
                        s.name.toLowerCase().includes(q) || s.nis.toLowerCase().includes(q)
                      );
                    })
                    .map((student, idx) => {
                      const rec = todayAttendanceMap.get(student.id);
                      const statusMeta = rec ? ATTENDANCE_STATUS_META[rec.status] : null;
                      return (
                        <tr key={student.id} className="hover:bg-slate-50/70">
                          <td className="py-2.5 px-4 text-center font-mono tabular-nums text-slate-500">
                            {idx + 1}
                          </td>
                          <td className="py-2.5 px-4 font-mono tabular-nums font-semibold text-slate-700">
                            {student.nis}
                          </td>
                          <td className="py-2.5 px-4 font-bold text-slate-900">{student.name}</td>
                          <td className="py-2.5 px-4 text-center font-semibold text-slate-600">
                            {student.gender}
                          </td>
                          <td className="py-2.5 px-4 text-slate-600">
                            {student.parentName || '-'}
                            {student.parentPhone ? ` · ${student.parentPhone}` : ''}
                          </td>
                          <td className="py-2.5 px-4 text-center">
                            {statusMeta ? (
                              <span
                                className={`inline-block px-2.5 py-1 rounded-md border text-[11px] font-bold ${statusMeta.badgeClass}`}
                              >
                                {statusMeta.label}
                              </span>
                            ) : (
                              <span className="text-slate-400 font-medium">Belum Absen</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  {classStudents.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-slate-500">
                        Belum ada data siswa pada rombel {selectedClass.name}.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* SECTION 2: ABSENSI HARIAN KELAS */}
      {activeSection === 'absensi' && (
        <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden">
          <div className="p-5 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-black text-slate-900">
                Absensi Harian Rombel {selectedClass.name}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Klik status kehadiran siswa; perubahan otomatis tersinkron ke Laporan Kehadiran
                Madrasah.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center space-x-2 px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200">
                <Calendar className="w-4 h-4 text-emerald-700" />
                <input
                  type="date"
                  value={attendanceDate}
                  onChange={(e) => setAttendanceDate(e.target.value)}
                  className="bg-transparent text-xs font-bold text-slate-800 outline-hidden font-mono tabular-nums"
                />
              </div>

              <select
                value={attendanceStatusFilter}
                onChange={(e) => setAttendanceStatusFilter(e.target.value)}
                className="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-700"
              >
                <option value="all">Semua Status</option>
                <option value="HADIR">Hadir</option>
                <option value="TERLAMBAT">Terlambat</option>
                <option value="SAKIT">Sakit</option>
                <option value="IZIN">Izin</option>
                <option value="ALPA">Alpa</option>
                <option value="UNMARKED">Belum Absen</option>
              </select>

              <button
                type="button"
                onClick={handleMarkAllPresent}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center space-x-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Tandai Semua Hadir</span>
              </button>

              <button
                type="button"
                onClick={handlePrintDailyAttendance}
                className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-950 text-white font-bold text-xs flex items-center space-x-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Printer className="w-4 h-4 text-emerald-400" />
                <span>Cetak Daftar Hadir</span>
              </button>
            </div>
          </div>

          <div className="p-4 border-b border-slate-100 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[200px] max-w-xs">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari siswa..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-800 outline-hidden focus:border-emerald-600"
              />
            </div>
            <div className="text-xs font-semibold text-slate-600 tabular-nums">
              Tanggal: <strong className="text-slate-900">{formatIndonesianDate(attendanceDate)}</strong>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                  <th className="py-3 px-4 w-12 text-center">No</th>
                  <th className="py-3 px-4">Nama Siswa &amp; NIS</th>
                  <th className="py-3 px-4">Pilih Status Kehadiran</th>
                  <th className="py-3 px-4 w-64">Catatan / Keterangan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredAttendanceStudents.map((student, idx) => {
                  const rec = attendanceByStudentForDate.get(student.id);
                  const currentNote =
                    noteDrafts[student.id] !== undefined
                      ? noteDrafts[student.id]
                      : rec?.notes || '';

                  return (
                    <tr key={student.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4 text-center font-mono tabular-nums text-slate-500">
                        {idx + 1}
                      </td>
                      <td className="py-2.5 px-4">
                        <div className="font-bold text-slate-900">{student.name}</div>
                        <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                          NIS {student.nis} · {student.gender === 'L' ? 'Laki-laki' : 'Perempuan'}
                          {rec?.timeIn ? ` · Masuk ${rec.timeIn}` : ''}
                        </div>
                      </td>
                      <td className="py-2.5 px-4">
                        <div className="flex flex-wrap gap-1.5">
                          {ORDERED_STATUSES.map((st) => {
                            const meta = ATTENDANCE_STATUS_META[st];
                            const isActive = rec?.status === st;
                            return (
                              <button
                                key={st}
                                type="button"
                                onClick={() => handleSetStudentStatus(student.id, st)}
                                title={meta.label}
                                className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                                  isActive
                                    ? meta.activeClass
                                    : 'bg-white hover:bg-slate-100 text-slate-600 border-slate-200'
                                }`}
                              >
                                {meta.label}
                              </button>
                            );
                          })}
                        </div>
                      </td>
                      <td className="py-2.5 px-4">
                        <div className="flex items-center space-x-1.5">
                          <input
                            type="text"
                            value={currentNote}
                            onChange={(e) =>
                              setNoteDrafts((prev) => ({
                                ...prev,
                                [student.id]: e.target.value,
                              }))
                            }
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleSaveStudentNote(student.id);
                              }
                            }}
                            placeholder="Catatan izin/sakit..."
                            className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 focus:bg-white focus:border-emerald-600 outline-hidden text-xs"
                          />
                          {noteDrafts[student.id] !== undefined && (
                            <button
                              type="button"
                              onClick={() => handleSaveStudentNote(student.id)}
                              className="p-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
                              title="Simpan Catatan"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {filteredAttendanceStudents.length === 0 && (
                  <tr>
                    <td colSpan={4} className="py-10 text-center text-slate-500">
                      Tidak ada siswa yang sesuai dengan filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SECTION 3: CAPAIAN PEMBELAJARAN (CP & TP) */}
      {activeSection === 'cp' && (
        <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden">
          <div className="p-5 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-black text-slate-900">
                Capaian Pembelajaran (CP) &amp; Tujuan Pembelajaran (TP)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Susun pemetaan CP, Elemen, dan Tujuan Pembelajaran per mata pelajaran untuk Rombel{' '}
                {selectedClass.name}.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={openCpUploadModal}
                className="px-4 py-2.5 rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-900 border border-sky-200 font-bold text-xs flex items-center space-x-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Upload className="w-4 h-4 text-sky-700" />
                <span>Upload File CP (Word/PDF)</span>
              </button>
              <button
                type="button"
                onClick={() => openYearGeneratorModal(subjectFilter)}
                className="px-4 py-2.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 font-bold text-xs flex items-center space-x-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Sparkles className="w-4 h-4 text-amber-600" />
                <span>Generate Materi 1 Tahun</span>
              </button>
              <button
                type="button"
                onClick={() => openCreateModal('cp')}
                className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center space-x-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Tambah CP / TP</span>
              </button>
              <button
                type="button"
                onClick={handlePrintCpList}
                className="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-950 text-white font-bold text-xs flex items-center space-x-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Printer className="w-4 h-4 text-emerald-400" />
                <span>Cetak CP &amp; TP</span>
              </button>
            </div>
          </div>

          <div className="p-4 border-b border-slate-100 bg-slate-50/70 flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[200px] max-w-xs">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari kode TP, mapel, materi..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-800 outline-hidden focus:border-emerald-600"
              />
            </div>
            <select
              value={subjectFilter}
              onChange={(e) => setSubjectFilter(e.target.value)}
              className="px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-700"
            >
              <option value="all">Semua Mata Pelajaran</option>
              {availableSubjects.map((sub) => (
                <option key={sub} value={sub}>
                  {sub}
                </option>
              ))}
            </select>
            <select
              value={semesterFilter}
              onChange={(e) => setSemesterFilter(e.target.value as 'all' | 'Ganjil' | 'Genap')}
              className="px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-700"
            >
              <option value="all">Semua Semester</option>
              <option value="Ganjil">Semester Ganjil</option>
              <option value="Genap">Semester Genap</option>
            </select>
          </div>

          <div className="divide-y divide-slate-100">
            {isLoadingItems ? (
              <div className="p-10 text-center text-xs text-slate-500">Memuat data CP &amp; TP...</div>
            ) : filteredCpItems.length === 0 ? (
              <div className="p-10 text-center space-y-3">
                <p className="text-sm font-bold text-slate-700">
                  Belum ada Capaian Pembelajaran (CP) / TP pada Rombel {selectedClass.name}.
                </p>
                <p className="text-xs text-slate-500">
                  Unggah langsung file CP berbentuk Word (.docx), PDF, Excel, atau tambah satu per satu.
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={openCpUploadModal}
                    className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold text-xs inline-flex items-center space-x-1.5 cursor-pointer"
                  >
                    <Upload className="w-4 h-4" />
                    <span>Upload File CP (Word / PDF)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openCreateModal('cp')}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs inline-flex items-center space-x-1.5 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Tambah CP Manual</span>
                  </button>
                </div>
              </div>
            ) : (
              filteredCpItems.map((cp) => (
                <div key={cp.id} className="p-5 hover:bg-slate-50/60 transition-colors">
                  <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                    <div className="space-y-2 flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 font-semibold">
                        <span className="text-emerald-700 font-bold">{cp.subject || 'Umum'}</span>
                        {cp.code && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums text-slate-700">{cp.code}</span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span>{cp.fase || getFaseFromGrade(selectedClass)}</span>
                        <span aria-hidden="true">·</span>
                        <span>Semester {cp.semester}</span>
                        {cp.alokasiWaktu && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{cp.alokasiWaktu}</span>
                          </>
                        )}
                      </div>
                      <h3 className="text-base font-black text-slate-900">{cp.title}</h3>
                      {cp.elemen && (
                        <div className="text-xs font-semibold text-slate-600">
                          Elemen: {cp.elemen}
                        </div>
                      )}
                      {cp.cpDescription && (
                        <div className="text-xs text-slate-700 whitespace-pre-line">
                          <strong className="text-slate-900">Capaian Pembelajaran: </strong>
                          {cp.cpDescription}
                        </div>
                      )}
                      {cp.tujuanPembelajaran && (
                        <div className="text-xs text-slate-700 whitespace-pre-line">
                          <strong className="text-slate-900">Tujuan Pembelajaran: </strong>
                          {cp.tujuanPembelajaran}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setActiveSection('modul');
                          openCreateModal('modul_ajar', {
                            subject: cp.subject,
                            semester: cp.semester,
                            fase: cp.fase,
                            title: `Modul Ajar - ${cp.title}`,
                            materiPokok: cp.elemen || cp.title,
                            tujuanPembelajaran: cp.tujuanPembelajaran || cp.cpDescription,
                            alokasiWaktu: cp.alokasiWaktu || '2 x 35 Menit',
                          });
                        }}
                        className="px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-bold flex items-center space-x-1 whitespace-nowrap shrink-0 cursor-pointer"
                        title="Buat Modul Ajar berdasarkan CP/TP ini"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>Buat Modul</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditModal(cp)}
                        className="p-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                        title="Edit"
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteItem(cp)}
                        className="p-2 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 cursor-pointer"
                        title="Hapus"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* SECTION 4: MODUL AJAR */}
      {activeSection === 'modul' && (
        <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden">
          <div className="p-5 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-black text-slate-900">
                Modul Ajar &amp; Perangkat Pembelajaran — {selectedClass.name}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Buat manual, generate otomatis 1 tahun dari CP, edit, dan cetak Modul Ajar atau
                Program Tahunan ukuran A4.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => openYearGeneratorModal(subjectFilter)}
                className="px-4 py-2.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 font-bold text-xs flex items-center space-x-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Sparkles className="w-4 h-4 text-amber-600" />
                <span>Generate Materi 1 Tahun dari CP</span>
              </button>
              <button
                type="button"
                onClick={() => openCreateModal('modul_ajar')}
                className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center space-x-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Buat Modul Ajar</span>
              </button>
              <button
                type="button"
                onClick={() => handlePrintYearProgram(filteredModulItems)}
                className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 font-bold text-xs flex items-center space-x-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <FileText className="w-4 h-4 text-emerald-700" />
                <span>Cetak Sebaran 1 Tahun</span>
              </button>
              <button
                type="button"
                onClick={() => handlePrintModuls(filteredModulItems)}
                className="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-950 text-white font-bold text-xs flex items-center space-x-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Printer className="w-4 h-4 text-emerald-400" />
                <span>Cetak Modul ({filteredModulItems.length})</span>
              </button>
            </div>
          </div>

          <div className="p-4 border-b border-slate-100 bg-slate-50/70 flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[200px] max-w-xs">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari judul modul, materi..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-800 outline-hidden focus:border-emerald-600"
              />
            </div>
            <select
              value={subjectFilter}
              onChange={(e) => setSubjectFilter(e.target.value)}
              className="px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-700"
            >
              <option value="all">Semua Mata Pelajaran</option>
              {availableSubjects.map((sub) => (
                <option key={sub} value={sub}>
                  {sub}
                </option>
              ))}
            </select>
            <select
              value={semesterFilter}
              onChange={(e) => setSemesterFilter(e.target.value as 'all' | 'Ganjil' | 'Genap')}
              className="px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-700"
            >
              <option value="all">Semua Semester</option>
              <option value="Ganjil">Semester Ganjil</option>
              <option value="Genap">Semester Genap</option>
            </select>
          </div>

          <div className="divide-y divide-slate-100">
            {isLoadingItems ? (
              <div className="p-10 text-center text-xs text-slate-500">Memuat Modul Ajar...</div>
            ) : filteredModulItems.length === 0 ? (
              <div className="p-10 text-center space-y-3">
                <p className="text-sm font-bold text-slate-700">
                  Belum ada Modul Ajar pada Rombel {selectedClass.name}.
                </p>
                <p className="text-xs text-slate-500">
                  Buat Modul Ajar baru atau turunkan langsung dari daftar CP &amp; TP.
                </p>
                <button
                  type="button"
                  onClick={() => openCreateModal('modul_ajar')}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs inline-flex items-center space-x-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Buat Modul Ajar Pertama</span>
                </button>
              </div>
            ) : (
              filteredModulItems.map((m) => (
                <div key={m.id} className="p-5 hover:bg-slate-50/60 transition-colors">
                  <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                    <div className="space-y-1.5 flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 font-semibold">
                        <span className="text-emerald-700 font-bold">{m.subject || 'Umum'}</span>
                        <span aria-hidden="true">·</span>
                        <span>Semester {m.semester}</span>
                        <span aria-hidden="true">·</span>
                        <span>Pertemuan {m.pertemuanKe || '1'}</span>
                        <span aria-hidden="true">·</span>
                        <span>{m.alokasiWaktu || '2 x 35 Menit'}</span>
                      </div>
                      <h3 className="text-base font-black text-slate-900">{m.title}</h3>
                      {m.materiPokok && (
                        <p className="text-xs text-slate-600">
                          <strong className="text-slate-800">Materi Pokok:</strong> {m.materiPokok}
                        </p>
                      )}
                      {m.tujuanPembelajaran && (
                        <p className="text-xs text-slate-600 line-clamp-2">
                          <strong className="text-slate-800">Tujuan:</strong> {m.tujuanPembelajaran}
                        </p>
                      )}
                      {isSafeExternalUrl(m.resourceUrl) && (
                        <a
                          href={m.resourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center space-x-1 text-xs font-bold text-indigo-700 hover:underline pt-1"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>Buka Lampiran / File Drive</span>
                        </a>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setPreviewModul(m)}
                        className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold flex items-center space-x-1 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Pratinjau</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handlePrintModuls([m])}
                        className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-950 text-white text-xs font-bold flex items-center space-x-1 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Cetak</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDuplicateItem(m)}
                        className="p-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                        title="Duplikasi Modul"
                      >
                        <Copy className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditModal(m)}
                        className="p-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                        title="Edit Modul"
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteItem(m)}
                        className="p-2 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 cursor-pointer"
                        title="Hapus Modul"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* SECTION 5: JURNAL MENGAJAR */}
      {activeSection === 'jurnal' && (
        <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden">
          <div className="p-5 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-black text-slate-900">
                Jurnal Mengajar Harian — {selectedClass.name}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Catat materi yang diajarkan, jam ke-, jumlah kehadiran siswa, dan refleksi pembelajaran
                setiap hari.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => openCreateModal('jurnal')}
                className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center space-x-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Isi Jurnal Mengajar</span>
              </button>
              <button
                type="button"
                onClick={handlePrintJurnal}
                className="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-950 text-white font-bold text-xs flex items-center space-x-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Printer className="w-4 h-4 text-emerald-400" />
                <span>Cetak Jurnal (A4)</span>
              </button>
            </div>
          </div>

          <div className="p-4 border-b border-slate-100 bg-slate-50/70 flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[200px] max-w-xs">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari materi atau mapel..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-800 outline-hidden focus:border-emerald-600"
              />
            </div>
            <div className="flex items-center space-x-2 px-3 py-1.5 rounded-xl bg-white border border-slate-200">
              <span className="text-[11px] font-bold text-slate-500">Bulan:</span>
              <input
                type="month"
                value={jurnalMonthFilter}
                onChange={(e) => setJurnalMonthFilter(e.target.value)}
                className="text-xs font-bold text-slate-800 outline-hidden font-mono"
              />
              {jurnalMonthFilter && (
                <button
                  type="button"
                  onClick={() => setJurnalMonthFilter('')}
                  className="text-[11px] font-bold text-emerald-700 hover:underline cursor-pointer"
                >
                  Semua
                </button>
              )}
            </div>
            <select
              value={subjectFilter}
              onChange={(e) => setSubjectFilter(e.target.value)}
              className="px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-700"
            >
              <option value="all">Semua Mata Pelajaran</option>
              {availableSubjects.map((sub) => (
                <option key={sub} value={sub}>
                  {sub}
                </option>
              ))}
            </select>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                  <th className="py-3 px-4 w-36">Tanggal &amp; Jam</th>
                  <th className="py-3 px-4 w-44">Mata Pelajaran</th>
                  <th className="py-3 px-4">Topik &amp; Kegiatan Pembelajaran</th>
                  <th className="py-3 px-4 w-28 text-center">Kehadiran</th>
                  <th className="py-3 px-4 w-36">Status</th>
                  <th className="py-3 px-4 w-28 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredJurnalItems.map((j) => (
                  <tr key={j.id} className="hover:bg-slate-50/70 align-top">
                    <td className="py-3 px-4 font-mono tabular-nums">
                      <div className="font-bold text-slate-900">{j.date || '-'}</div>
                      <div className="text-[11px] text-slate-500">Jam {j.jamKe || '-'}</div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-bold text-emerald-800">{j.subject || '-'}</div>
                      <div className="text-[11px] text-slate-500">Sem {j.semester}</div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-bold text-slate-900">{j.title}</div>
                      {j.materiPokok && (
                        <div className="text-slate-600 mt-0.5">Materi: {j.materiPokok}</div>
                      )}
                      {j.description && (
                        <div className="text-slate-500 mt-0.5 line-clamp-2">{j.description}</div>
                      )}
                      {j.refleksi && (
                        <div className="text-indigo-700 mt-1 text-[11px]">
                          Refleksi: {j.refleksi}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-center font-mono tabular-nums">
                      <div className="font-bold text-emerald-700">H: {j.hadirCount ?? '-'}</div>
                      <div className="text-[11px] text-rose-600">
                        TH: {j.tidakHadirCount ?? 0}
                      </div>
                    </td>
                    <td className="py-3 px-4 font-semibold text-slate-700">
                      {j.statusPelaksanaan || 'Terlaksana'}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center space-x-1">
                        <button
                          type="button"
                          onClick={() => openEditModal(j)}
                          className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                          title="Edit Jurnal"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteItem(j)}
                          className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 cursor-pointer"
                          title="Hapus Jurnal"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {filteredJurnalItems.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-slate-500">
                      Belum ada catatan jurnal mengajar untuk filter ini.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SECTION 6: BIMBINGAN SISWA, INVENTARIS & TAUTAN LAINNYA */}
      {activeSection === 'lainnya' && (
        <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden">
          <div className="p-5 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-black text-slate-900">
                Bimbingan Siswa, Inventaris &amp; Dokumen Kelas — {selectedClass.name}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Kelola catatan kejadian/bimbingan siswa, inventaris ruang kelas, kesepakatan kelas,
                serta tautan perangkat ajar.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => openCreateModal('bimbingan')}
                className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center space-x-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Catatan Siswa</span>
              </button>
              <button
                type="button"
                onClick={() => openCreateModal('inventaris')}
                className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs flex items-center space-x-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Inventaris Kelas</span>
              </button>
              <button
                type="button"
                onClick={() => openCreateModal('tautan')}
                className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 font-bold text-xs flex items-center space-x-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Link2 className="w-3.5 h-3.5 text-emerald-700" />
                <span>Tautan / Dokumen</span>
              </button>
              <button
                type="button"
                onClick={handlePrintExtras}
                className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-950 text-white font-bold text-xs flex items-center space-x-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5 text-emerald-400" />
                <span>Cetak</span>
              </button>
            </div>
          </div>

          <div className="p-4 border-b border-slate-100 bg-slate-50/70 flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[200px] max-w-xs">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari catatan, nama barang, siswa..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-800 outline-hidden focus:border-emerald-600"
              />
            </div>
            <div className="flex items-center gap-1 p-1 bg-white border border-slate-200 rounded-xl">
              {(
                [
                  { id: 'all', label: 'Semua' },
                  { id: 'bimbingan', label: 'Bimbingan Siswa' },
                  { id: 'inventaris', label: 'Inventaris Kelas' },
                  { id: 'tautan', label: 'Dokumen & Tautan' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setExtraTypeFilter(f.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    extraTypeFilter === f.id
                      ? 'bg-emerald-700 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <div className="divide-y divide-slate-100">
            {filteredExtraItems.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <p className="text-sm font-bold text-slate-700">
                  Belum ada catatan bimbingan, inventaris, atau dokumen tambahan.
                </p>
                <p className="text-xs text-slate-500">
                  Gunakan tombol di atas untuk mencatat perkembangan siswa atau inventaris kelas.
                </p>
              </div>
            ) : (
              filteredExtraItems.map((ex) => {
                const kindLabel =
                  ex.itemType === 'bimbingan'
                    ? 'Bimbingan Siswa'
                    : ex.itemType === 'inventaris'
                    ? 'Inventaris Kelas'
                    : 'Dokumen / Tautan';
                return (
                  <div key={ex.id} className="p-5 hover:bg-slate-50/60 transition-colors">
                    <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                      <div className="space-y-1.5 flex-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 font-semibold">
                          <span className="text-emerald-700 font-bold">{kindLabel}</span>
                          {ex.category && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{ex.category}</span>
                            </>
                          )}
                          {ex.itemType === 'bimbingan' && ex.studentName && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-slate-800 font-bold">{ex.studentName}</span>
                            </>
                          )}
                          {ex.itemType === 'bimbingan' && ex.date && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono tabular-nums">{ex.date}</span>
                            </>
                          )}
                          {ex.itemType === 'inventaris' && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono tabular-nums font-bold text-slate-800">
                                {ex.quantity ?? 1} Unit
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>Kondisi: {ex.condition || 'Baik'}</span>
                            </>
                          )}
                        </div>
                        <h3 className="text-base font-black text-slate-900">{ex.title}</h3>
                        {ex.description && (
                          <p className="text-xs text-slate-600 whitespace-pre-line">{ex.description}</p>
                        )}
                        {ex.followUp && (
                          <p className="text-xs text-indigo-700">
                            <strong>Tindak Lanjut:</strong> {ex.followUp}
                          </p>
                        )}
                        {isSafeExternalUrl(ex.resourceUrl) && (
                          <a
                            href={ex.resourceUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center space-x-1 text-xs font-bold text-indigo-700 hover:underline pt-0.5"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            <span>{ex.resourceUrl}</span>
                          </a>
                        )}
                      </div>

                      <div className="flex items-center space-x-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEditModal(ex)}
                          className="p-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                          title="Edit"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteItem(ex)}
                          className="p-2 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 cursor-pointer"
                          title="Hapus"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* SECTION: JADWAL PELAJARAN ROMBEL (TERINTEGRASI LANGSUNG) */}
      {activeSection === 'jadwal' && (
        <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden">
          <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center space-x-2 text-slate-700 font-semibold">
              <CalendarCheck className="w-4 h-4 text-emerald-700" />
              <span>
                Jadwal Pelajaran Rombel <strong className="text-slate-900">{selectedClass.name}</strong>
              </span>
            </div>
            <div className="flex items-center space-x-1.5 text-[11px] font-bold text-emerald-700">
              <Cloud className="w-3.5 h-3.5" />
              <span>
                {scheduleCloudSynced ? 'Sinkronisasi Cloud Aktif' : 'Menyambungkan ke Cloud...'}
              </span>
            </div>
          </div>
          <RombelScheduleWorkspace
            key={selectedClass.id}
            cls={selectedClass}
            allClasses={sortedClasses}
            teachers={teachers}
            settings={settings}
            schedulesMap={schedulesMap}
            sharedAssets={sharedAssets}
            onUpdateClassSchedule={handleUpdateClassSchedule}
            isModal={false}
          />
        </div>
      )}

      {/* SECTION: JADWAL PIKET KELAS */}
      {activeSection === 'piket' && (
        <div className="space-y-4">
          {/* Datalist for quick student lookup */}
          <datalist id="rombel-piket-students">
            {classStudents.map((s) => (
              <option key={s.id} value={s.name} />
            ))}
          </datalist>

          <div className="bg-white rounded-3xl border border-slate-200 p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-black text-slate-900">
                  Jadwal Piket Kebersihan Rombel {selectedClass.name}
                </h2>
                <span className="text-[11px] font-bold text-emerald-700 inline-flex items-center space-x-1">
                  <Cloud className="w-3.5 h-3.5" />
                  <span>{boardCloudSynced ? 'Cloud Sync' : 'Lokal'}</span>
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Atur pembagian petugas piket hari Senin–Sabtu, tugas harian, atau bagi otomatis dari {classStudents.length} siswa aktif.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleAutoDistributePiket}
                className="px-3.5 py-2.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 font-bold text-xs flex items-center space-x-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Sparkles className="w-4 h-4" />
                <span>Bagi Otomatis Merata</span>
              </button>
              <button
                type="button"
                onClick={handleClearPiket}
                className="px-3.5 py-2.5 rounded-xl bg-slate-100 hover:bg-rose-50 text-slate-700 hover:text-rose-700 border border-slate-200 font-bold text-xs flex items-center space-x-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Kosongkan</span>
              </button>
              <button
                type="button"
                onClick={handleSaveBoardNow}
                disabled={isSavingBoard}
                className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-bold text-xs flex items-center space-x-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Save className="w-4 h-4" />
                <span>{isSavingBoard ? 'Menyimpan...' : 'Simpan Piket'}</span>
              </button>
              <button
                type="button"
                onClick={handlePrintPiket}
                className="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-950 text-white font-bold text-xs flex items-center space-x-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Printer className="w-4 h-4 text-emerald-400" />
                <span>Cetak Jadwal Piket</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {board.piketDays.map((pd) => {
              const draftVal = piketInputByDay[pd.day] || '';
              return (
                <div
                  key={pd.day}
                  className="bg-white rounded-3xl border border-slate-200 overflow-hidden flex flex-col"
                >
                  <div className="px-4 py-3 bg-emerald-800 text-white flex items-center justify-between">
                    <span className="font-black text-sm">{pd.day}</span>
                    <span className="text-[11px] font-mono tabular-nums text-emerald-100">
                      {pd.students.length} Petugas
                    </span>
                  </div>

                  <div className="p-4 space-y-3 flex-1 flex flex-col">
                    {/* Quick pick from class students */}
                    <div className="flex gap-2">
                      <select
                        value=""
                        onChange={(e) => {
                          if (e.target.value) {
                            handleAddStudentToPiket(pd.day, e.target.value);
                          }
                        }}
                        className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-800 focus:bg-white focus:border-emerald-600 outline-hidden"
                      >
                        <option value="">+ Pilih Siswa Rombel...</option>
                        {classStudents
                          .filter(
                            (s) =>
                              !pd.students.some(
                                (assigned) => assigned.toLowerCase() === s.name.toLowerCase()
                              )
                          )
                          .map((s) => (
                            <option key={s.id} value={s.name}>
                              {s.name}
                            </option>
                          ))}
                      </select>
                    </div>

                    {/* Or manual input */}
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        list="rombel-piket-students"
                        value={draftVal}
                        onChange={(e) =>
                          setPiketInputByDay((prev) => ({ ...prev, [pd.day]: e.target.value }))
                        }
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAddStudentToPiket(pd.day, draftVal);
                          }
                        }}
                        placeholder="Atau ketik nama siswa..."
                        className="flex-1 min-w-0 px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-800 focus:bg-white focus:border-emerald-600 outline-hidden"
                      />
                      <button
                        type="button"
                        onClick={() => handleAddStudentToPiket(pd.day, draftVal)}
                        className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center space-x-1 shrink-0 cursor-pointer"
                      >
                        <UserPlus className="w-3.5 h-3.5" />
                        <span>Tambah</span>
                      </button>
                    </div>

                    {/* Assigned Students List */}
                    <div className="flex-1 space-y-1.5">
                      {pd.students.length === 0 ? (
                        <div className="py-5 text-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-2xl">
                          Belum ada petugas piket hari {pd.day}.
                        </div>
                      ) : (
                        pd.students.map((studentName, idx) => (
                          <div
                            key={`${pd.day}-${studentName}-${idx}`}
                            className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs"
                          >
                            <span className="font-bold text-slate-800 truncate">
                              <span className="font-mono tabular-nums text-emerald-700 mr-1.5">
                                {idx + 1}.
                              </span>
                              {studentName}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleRemoveStudentFromPiket(pd.day, idx)}
                              className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer shrink-0"
                              title="Hapus dari daftar piket"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))
                      )}
                    </div>

                    {/* Daily piket tasks */}
                    <div className="pt-2 border-t border-slate-100">
                      <label className="block text-[11px] font-bold text-slate-500 mb-1">
                        Uraian Tugas Piket
                      </label>
                      <textarea
                        rows={2}
                        value={pd.tasks}
                        onChange={(e) => handleUpdatePiketTasks(pd.day, e.target.value)}
                        placeholder="Contoh: Menyapu lantai, merapikan meja..."
                        className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700 focus:bg-white focus:border-emerald-600 outline-hidden"
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* SECTION: STRUKTUR ORGANISASI KELAS */}
      {activeSection === 'struktur' && (
        <div className="space-y-5">
          {/* Datalist for student name autocomplete */}
          <datalist id="rombel-org-students">
            {classStudents.map((s) => (
              <option key={s.id} value={s.name} />
            ))}
          </datalist>

          {/* Header Actions */}
          <div className="bg-white rounded-3xl border border-slate-200 p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-black text-slate-900">
                  Struktur Organisasi Kelas {selectedClass.name}
                </h2>
                <span className="text-[11px] font-bold text-emerald-700 inline-flex items-center space-x-1">
                  <Cloud className="w-3.5 h-3.5" />
                  <span>{boardCloudSynced ? 'Cloud Sync' : 'Lokal'}</span>
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Susun pengurus inti kelas dan seksi-seksi bidang kelas, lihat pratinjau bagan, dan cetak A4 Landscape.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleApplyDefaultSections}
                className="px-3.5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 font-bold text-xs flex items-center space-x-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Template Seksi</span>
              </button>
              <button
                type="button"
                onClick={handleSaveBoardNow}
                disabled={isSavingBoard}
                className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-bold text-xs flex items-center space-x-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Save className="w-4 h-4" />
                <span>{isSavingBoard ? 'Menyimpan...' : 'Simpan Struktur'}</span>
              </button>
              <button
                type="button"
                onClick={handlePrintStruktur}
                className="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-950 text-white font-bold text-xs flex items-center space-x-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Printer className="w-4 h-4 text-emerald-400" />
                <span>Cetak Bagan Struktur</span>
              </button>
            </div>
          </div>

          {/* Visual Org Chart Preview */}
          <div className="bg-white rounded-3xl border border-slate-200 p-5 sm:p-6 space-y-5">
            <div className="text-center space-y-1">
              <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                Pratinjau Bagan Organisasi
              </div>
              <h3 className="text-lg font-black text-slate-900">
                Pengurus Rombel {selectedClass.name} · TA {activeAcademicYearStr}
              </h3>
            </div>

            <div className="flex flex-col items-center gap-3">
              {/* Top: Kepala & Wali */}
              <div className="flex flex-wrap justify-center gap-3">
                <div className="min-w-[200px] px-4 py-2.5 rounded-2xl border border-slate-300 bg-slate-50 text-center">
                  <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                    Kepala Madrasah
                  </div>
                  <div className="text-xs font-black text-slate-900 mt-0.5">
                    {settings.headmaster || 'Kepala Madrasah'}
                  </div>
                </div>
                <div className="min-w-[200px] px-4 py-2.5 rounded-2xl border border-emerald-600 bg-emerald-50 text-center">
                  <div className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-700">
                    Pembina / Wali Kelas
                  </div>
                  <div className="text-xs font-black text-slate-900 mt-0.5">
                    {board.structure.waliKelas || waliDisplayName}
                  </div>
                </div>
              </div>

              <div className="w-px h-4 bg-slate-300" />

              {/* Ketua & Wakil */}
              <div className="flex flex-wrap justify-center gap-3">
                <div className="min-w-[190px] px-4 py-2.5 rounded-2xl border-2 border-emerald-700 bg-emerald-700 text-white text-center">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-100">
                    Ketua Kelas
                  </div>
                  <div className="text-sm font-black mt-0.5">
                    {board.structure.ketua || 'Belum Ditentukan'}
                  </div>
                </div>
                <div className="min-w-[190px] px-4 py-2.5 rounded-2xl border border-emerald-600 bg-white text-center">
                  <div className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-700">
                    Wakil Ketua Kelas
                  </div>
                  <div className="text-sm font-black text-slate-900 mt-0.5">
                    {board.structure.wakilKetua || 'Belum Ditentukan'}
                  </div>
                </div>
              </div>

              <div className="w-px h-4 bg-slate-300" />

              {/* Sekretaris & Bendahara */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 w-full">
                {[
                  { label: 'Sekretaris I', val: board.structure.sekretaris1 },
                  { label: 'Sekretaris II', val: board.structure.sekretaris2 },
                  { label: 'Bendahara I', val: board.structure.bendahara1 },
                  { label: 'Bendahara II', val: board.structure.bendahara2 },
                ].map((pos) => (
                  <div
                    key={pos.label}
                    className="px-3.5 py-2.5 rounded-2xl border border-slate-200 bg-slate-50 text-center"
                  >
                    <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                      {pos.label}
                    </div>
                    <div className="text-xs font-black text-slate-900 mt-0.5 truncate">
                      {pos.val || '-'}
                    </div>
                  </div>
                ))}
              </div>

              {/* Seksi-Seksi */}
              {board.structure.sections.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 w-full pt-2">
                  {board.structure.sections.map((sec) => (
                    <div
                      key={sec.id}
                      className="rounded-2xl border border-slate-200 overflow-hidden bg-white"
                    >
                      <div className="px-3 py-2 bg-emerald-800 text-white text-[11px] font-black text-center">
                        {sec.role}
                      </div>
                      <div className="p-3 text-xs space-y-1">
                        {sec.members.length === 0 ? (
                          <div className="text-slate-400 text-center italic">Belum ada anggota</div>
                        ) : (
                          sec.members.map((m, i) => (
                            <div key={`${sec.id}-${m}-${i}`} className="font-bold text-slate-800">
                              <span className="font-mono text-emerald-700 mr-1">{i + 1}.</span>
                              {m}
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {board.structure.motto && (
                <div className="w-full px-4 py-2.5 rounded-2xl bg-amber-50 border border-amber-200 text-center text-xs font-bold text-amber-900">
                  Motto Kelas: &ldquo;{board.structure.motto}&rdquo;
                </div>
              )}
            </div>
          </div>

          {/* Editor Forms */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Pengurus Inti */}
            <div className="lg:col-span-5 bg-white rounded-3xl border border-slate-200 p-5 space-y-4">
              <h3 className="text-sm font-black text-slate-900">Pengurus Inti &amp; Motto Kelas</h3>
              <div className="space-y-3 text-xs">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Pembina / Wali Kelas
                  </label>
                  <input
                    type="text"
                    value={board.structure.waliKelas}
                    onChange={(e) => handleUpdateOrgField('waliKelas', e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 font-semibold text-slate-900 focus:bg-white focus:border-emerald-600 outline-hidden"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Ketua Kelas</label>
                    <input
                      type="text"
                      list="rombel-org-students"
                      value={board.structure.ketua}
                      onChange={(e) => handleUpdateOrgField('ketua', e.target.value)}
                      placeholder="Pilih / ketik nama siswa"
                      className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 font-semibold text-slate-900 focus:bg-white focus:border-emerald-600 outline-hidden"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Wakil Ketua</label>
                    <input
                      type="text"
                      list="rombel-org-students"
                      value={board.structure.wakilKetua}
                      onChange={(e) => handleUpdateOrgField('wakilKetua', e.target.value)}
                      placeholder="Pilih / ketik nama siswa"
                      className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 font-semibold text-slate-900 focus:bg-white focus:border-emerald-600 outline-hidden"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Sekretaris I</label>
                    <input
                      type="text"
                      list="rombel-org-students"
                      value={board.structure.sekretaris1}
                      onChange={(e) => handleUpdateOrgField('sekretaris1', e.target.value)}
                      placeholder="Pilih / ketik nama siswa"
                      className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 font-semibold text-slate-900 focus:bg-white focus:border-emerald-600 outline-hidden"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Sekretaris II</label>
                    <input
                      type="text"
                      list="rombel-org-students"
                      value={board.structure.sekretaris2}
                      onChange={(e) => handleUpdateOrgField('sekretaris2', e.target.value)}
                      placeholder="Pilih / ketik nama siswa"
                      className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 font-semibold text-slate-900 focus:bg-white focus:border-emerald-600 outline-hidden"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Bendahara I</label>
                    <input
                      type="text"
                      list="rombel-org-students"
                      value={board.structure.bendahara1}
                      onChange={(e) => handleUpdateOrgField('bendahara1', e.target.value)}
                      placeholder="Pilih / ketik nama siswa"
                      className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 font-semibold text-slate-900 focus:bg-white focus:border-emerald-600 outline-hidden"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Bendahara II</label>
                    <input
                      type="text"
                      list="rombel-org-students"
                      value={board.structure.bendahara2}
                      onChange={(e) => handleUpdateOrgField('bendahara2', e.target.value)}
                      placeholder="Pilih / ketik nama siswa"
                      className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 font-semibold text-slate-900 focus:bg-white focus:border-emerald-600 outline-hidden"
                    />
                  </div>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Motto Kelas</label>
                  <input
                    type="text"
                    value={board.structure.motto || ''}
                    onChange={(e) => handleUpdateOrgField('motto', e.target.value)}
                    placeholder="Motto atau semboyan kelas..."
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 font-semibold text-slate-900 focus:bg-white focus:border-emerald-600 outline-hidden"
                  />
                </div>
              </div>
            </div>

            {/* Seksi-Seksi Kelas */}
            <div className="lg:col-span-7 bg-white rounded-3xl border border-slate-200 p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <h3 className="text-sm font-black text-slate-900">
                  Seksi Bidang Kelas ({board.structure.sections.length})
                </h3>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newSectionRole}
                    onChange={(e) => setNewSectionRole(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddOrgSection();
                      }
                    }}
                    placeholder="Tambah seksi baru (mis: Seksi Humas)"
                    className="px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-800 focus:bg-white focus:border-emerald-600 outline-hidden"
                  />
                  <button
                    type="button"
                    onClick={handleAddOrgSection}
                    className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center space-x-1 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Tambah Seksi</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {board.structure.sections.map((sec) => {
                  const memberDraft = sectionMemberDraft[sec.id] || '';
                  return (
                    <div
                      key={sec.id}
                      className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <input
                          type="text"
                          value={sec.role}
                          onChange={(e) => handleUpdateOrgSectionRole(sec.id, e.target.value)}
                          className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-black text-slate-900 focus:border-emerald-600 outline-hidden"
                        />
                        <button
                          type="button"
                          onClick={() => handleRemoveOrgSection(sec.id)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer shrink-0"
                          title="Hapus seksi"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="flex gap-1.5">
                        <select
                          value=""
                          onChange={(e) => {
                            if (e.target.value) {
                              handleAddMemberToSection(sec.id, e.target.value);
                            }
                          }}
                          className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-slate-700 outline-hidden"
                        >
                          <option value="">+ Pilih Anggota dari Siswa...</option>
                          {classStudents
                            .filter(
                              (s) =>
                                !sec.members.some(
                                  (m) => m.toLowerCase() === s.name.toLowerCase()
                                )
                            )
                            .map((s) => (
                              <option key={s.id} value={s.name}>
                                {s.name}
                              </option>
                            ))}
                        </select>
                      </div>

                      <div className="flex gap-1.5">
                        <input
                          type="text"
                          list="rombel-org-students"
                          value={memberDraft}
                          onChange={(e) =>
                            setSectionMemberDraft((prev) => ({
                              ...prev,
                              [sec.id]: e.target.value,
                            }))
                          }
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleAddMemberToSection(sec.id, memberDraft);
                            }
                          }}
                          placeholder="Ketik nama anggota..."
                          className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-slate-800 outline-hidden"
                        />
                        <button
                          type="button"
                          onClick={() => handleAddMemberToSection(sec.id, memberDraft)}
                          className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-900 text-white font-bold text-xs cursor-pointer shrink-0"
                        >
                          +
                        </button>
                      </div>

                      <div className="space-y-1">
                        {sec.members.length === 0 ? (
                          <div className="text-[11px] text-slate-400 italic py-1">
                            Belum ada anggota seksi.
                          </div>
                        ) : (
                          sec.members.map((memberName, mIdx) => (
                            <div
                              key={`${sec.id}-${memberName}-${mIdx}`}
                              className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-xs"
                            >
                              <span className="font-semibold text-slate-800 truncate">
                                {mIdx + 1}. {memberName}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleRemoveMemberFromSection(sec.id, mIdx)}
                                className="text-slate-400 hover:text-rose-600 cursor-pointer shrink-0"
                                title="Hapus anggota"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: TAMBAH / EDIT ITEM ROMBEL */}
      {isFormOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsFormOpen(false);
          }}
        >
          <div className="bg-white rounded-3xl shadow-2xl max-w-2xl w-full max-h-[92vh] overflow-hidden border border-slate-200 flex flex-col">
            <div className="p-5 bg-slate-900 text-white flex items-center justify-between shrink-0">
              <div>
                <div className="text-[11px] font-bold text-emerald-400">
                  Rombel {selectedClass.name}
                </div>
                <h3 className="text-base font-black">
                  {editingItem ? 'Edit Data' : 'Tambah Baru'} —{' '}
                  {formState.itemType === 'cp'
                    ? 'Capaian Pembelajaran (CP / TP)'
                    : formState.itemType === 'modul_ajar'
                    ? 'Modul Ajar'
                    : formState.itemType === 'jurnal'
                    ? 'Jurnal Mengajar'
                    : formState.itemType === 'bimbingan'
                    ? 'Catatan & Bimbingan Siswa'
                    : formState.itemType === 'inventaris'
                    ? 'Inventaris Kelas'
                    : 'Dokumen / Tautan Kelas'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsFormOpen(false)}
                className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveForm} className="p-5 space-y-4 overflow-y-auto text-xs">
              {/* Judul Utama */}
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  {formState.itemType === 'inventaris'
                    ? 'Nama Barang / Inventaris'
                    : formState.itemType === 'cp'
                    ? 'Judul / Ringkasan Tujuan Pembelajaran (TP)'
                    : formState.itemType === 'modul_ajar'
                    ? 'Judul Modul Ajar / Topik Pembelajaran'
                    : formState.itemType === 'jurnal'
                    ? 'Topik / Judul Pertemuan'
                    : 'Judul Catatan / Dokumen'}{' '}
                  <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={formState.title || ''}
                  onChange={(e) => setFormState((prev) => ({ ...prev, title: e.target.value }))}
                  placeholder="Isi judul yang jelas..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-emerald-600 outline-hidden font-bold text-slate-900"
                />
              </div>

              {/* Fields for CP / Modul Ajar / Jurnal */}
              {(formState.itemType === 'cp' ||
                formState.itemType === 'modul_ajar' ||
                formState.itemType === 'jurnal') && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Mata Pelajaran</label>
                    <input
                      type="text"
                      list="rombel-subject-list"
                      value={formState.subject || ''}
                      onChange={(e) =>
                        setFormState((prev) => ({ ...prev, subject: e.target.value }))
                      }
                      className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 font-semibold text-slate-900"
                    />
                    <datalist id="rombel-subject-list">
                      {MI_SUBJECT_OPTIONS.map((s) => (
                        <option key={s} value={s} />
                      ))}
                    </datalist>
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Semester</label>
                    <select
                      value={formState.semester || 'Ganjil'}
                      onChange={(e) =>
                        setFormState((prev) => ({
                          ...prev,
                          semester: e.target.value === 'Genap' ? 'Genap' : 'Ganjil',
                        }))
                      }
                      className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 font-bold text-slate-900"
                    >
                      <option value="Ganjil">Ganjil</option>
                      <option value="Genap">Genap</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      {formState.itemType === 'jurnal' ? 'Tanggal Mengajar' : 'Fase'}
                    </label>
                    {formState.itemType === 'jurnal' ? (
                      <input
                        type="date"
                        value={formState.date || todayIso}
                        onChange={(e) => {
                          const newDate = e.target.value;
                          const counts = getDateAttendanceCounts(newDate);
                          setFormState((prev) => ({
                            ...prev,
                            date: newDate,
                            hadirCount: counts.hadir,
                            tidakHadirCount: counts.tidakHadir,
                          }));
                        }}
                        className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 font-mono font-bold text-slate-900"
                      />
                    ) : (
                      <input
                        type="text"
                        value={formState.fase || getFaseFromGrade(selectedClass)}
                        onChange={(e) =>
                          setFormState((prev) => ({ ...prev, fase: e.target.value }))
                        }
                        className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 font-semibold text-slate-900"
                      />
                    )}
                  </div>
                </div>
              )}

              {/* CP-Specific Fields */}
              {formState.itemType === 'cp' && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Kode TP</label>
                      <input
                        type="text"
                        value={formState.code || ''}
                        onChange={(e) => setFormState((prev) => ({ ...prev, code: e.target.value }))}
                        placeholder="Contoh: TP-1.1"
                        className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 font-mono font-bold"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Elemen</label>
                      <input
                        type="text"
                        value={formState.elemen || ''}
                        onChange={(e) =>
                          setFormState((prev) => ({ ...prev, elemen: e.target.value }))
                        }
                        placeholder="Bilangan / Al-Qur'an / Menyimak..."
                        className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 font-semibold"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Alokasi Waktu</label>
                      <input
                        type="text"
                        value={formState.alokasiWaktu || ''}
                        onChange={(e) =>
                          setFormState((prev) => ({ ...prev, alokasiWaktu: e.target.value }))
                        }
                        placeholder="Contoh: 6 JP"
                        className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 font-semibold"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      Deskripsi Capaian Pembelajaran (CP)
                    </label>
                    <textarea
                      rows={3}
                      value={formState.cpDescription || ''}
                      onChange={(e) =>
                        setFormState((prev) => ({ ...prev, cpDescription: e.target.value }))
                      }
                      placeholder="Peserta didik mampu..."
                      className="w-full px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-emerald-600 outline-hidden"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      Uraian Tujuan Pembelajaran (TP)
                    </label>
                    <textarea
                      rows={3}
                      value={formState.tujuanPembelajaran || ''}
                      onChange={(e) =>
                        setFormState((prev) => ({ ...prev, tujuanPembelajaran: e.target.value }))
                      }
                      placeholder="1. Siswa dapat menjelaskan...&#10;2. Siswa mampu mempraktikkan..."
                      className="w-full px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-emerald-600 outline-hidden"
                    />
                  </div>
                </>
              )}

              {/* Modul Ajar Fields */}
              {formState.itemType === 'modul_ajar' && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Materi Pokok</label>
                      <input
                        type="text"
                        value={formState.materiPokok || ''}
                        onChange={(e) =>
                          setFormState((prev) => ({ ...prev, materiPokok: e.target.value }))
                        }
                        className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 font-semibold"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Alokasi Waktu</label>
                      <input
                        type="text"
                        value={formState.alokasiWaktu || ''}
                        onChange={(e) =>
                          setFormState((prev) => ({ ...prev, alokasiWaktu: e.target.value }))
                        }
                        placeholder="2 x 35 Menit"
                        className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 font-semibold"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Pertemuan Ke-</label>
                      <input
                        type="text"
                        value={formState.pertemuanKe || ''}
                        onChange={(e) =>
                          setFormState((prev) => ({ ...prev, pertemuanKe: e.target.value }))
                        }
                        placeholder="1"
                        className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 font-mono font-bold"
                      />
                    </div>
                  </div>

                  {cpItems.length > 0 && (
                    <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <span className="font-bold text-emerald-900">
                        Ambil Tujuan Pembelajaran dari daftar CP/TP:
                      </span>
                      <select
                        defaultValue=""
                        onChange={(e) => {
                          const found = cpItems.find((c) => c.id === e.target.value);
                          if (found) {
                            setFormState((prev) => ({
                              ...prev,
                              tujuanPembelajaran:
                                found.tujuanPembelajaran || found.cpDescription || found.title,
                              subject: found.subject || prev.subject,
                            }));
                          }
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-white border border-emerald-300 text-xs font-bold text-slate-800 max-w-xs"
                      >
                        <option value="">-- Pilih TP tersimpan --</option>
                        {cpItems.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.subject}: {c.title}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      Tujuan Pembelajaran
                    </label>
                    <textarea
                      rows={2}
                      value={formState.tujuanPembelajaran || ''}
                      onChange={(e) =>
                        setFormState((prev) => ({ ...prev, tujuanPembelajaran: e.target.value }))
                      }
                      className="w-full px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        Profil Pelajar Pancasila &amp; PPRA
                      </label>
                      <input
                        type="text"
                        value={formState.profilP5 || ''}
                        onChange={(e) =>
                          setFormState((prev) => ({ ...prev, profilP5: e.target.value }))
                        }
                        placeholder="Beriman, Mandiri, Gotong Royong..."
                        className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        Pemahaman Bermakna
                      </label>
                      <input
                        type="text"
                        value={formState.pemahamanBermakna || ''}
                        onChange={(e) =>
                          setFormState((prev) => ({ ...prev, pemahamanBermakna: e.target.value }))
                        }
                        className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      1. Kegiatan Pendahuluan
                    </label>
                    <textarea
                      rows={2}
                      value={formState.kegiatanPendahuluan || ''}
                      onChange={(e) =>
                        setFormState((prev) => ({ ...prev, kegiatanPendahuluan: e.target.value }))
                      }
                      placeholder="Salam, doa bersama, absensi, apersepsi..."
                      className="w-full px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">2. Kegiatan Inti</label>
                    <textarea
                      rows={4}
                      value={formState.kegiatanInti || ''}
                      onChange={(e) =>
                        setFormState((prev) => ({ ...prev, kegiatanInti: e.target.value }))
                      }
                      placeholder="Langkah eksplorasi, diskusi, latihan, dan presentasi..."
                      className="w-full px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      3. Kegiatan Penutup
                    </label>
                    <textarea
                      rows={2}
                      value={formState.kegiatanPenutup || ''}
                      onChange={(e) =>
                        setFormState((prev) => ({ ...prev, kegiatanPenutup: e.target.value }))
                      }
                      placeholder="Refleksi, kesimpulan, doa penutup..."
                      className="w-full px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        Asesmen / Penilaian
                      </label>
                      <textarea
                        rows={2}
                        value={formState.asesmen || ''}
                        onChange={(e) =>
                          setFormState((prev) => ({ ...prev, asesmen: e.target.value }))
                        }
                        placeholder="Diagnostik, Formatif, Sumatif / Rubrik..."
                        className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        Media &amp; Sumber Belajar
                      </label>
                      <textarea
                        rows={2}
                        value={formState.mediaSumber || ''}
                        onChange={(e) =>
                          setFormState((prev) => ({ ...prev, mediaSumber: e.target.value }))
                        }
                        placeholder="Buku Paket Kemenag, LKPD, Papan Tulis..."
                        className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      Tautan Lampiran / Google Drive (Opsional)
                    </label>
                    <input
                      type="url"
                      value={formState.resourceUrl || ''}
                      onChange={(e) =>
                        setFormState((prev) => ({ ...prev, resourceUrl: e.target.value }))
                      }
                      placeholder="https://drive.google.com/..."
                      className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200"
                    />
                  </div>
                </>
              )}

              {/* Jurnal Fields */}
              {formState.itemType === 'jurnal' && (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Jam Ke-</label>
                      <input
                        type="text"
                        value={formState.jamKe || ''}
                        onChange={(e) =>
                          setFormState((prev) => ({ ...prev, jamKe: e.target.value }))
                        }
                        placeholder="1 - 2"
                        className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 font-mono font-bold"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Siswa Hadir</label>
                      <input
                        type="number"
                        min={0}
                        max={200}
                        value={formState.hadirCount ?? 0}
                        onChange={(e) =>
                          setFormState((prev) => ({
                            ...prev,
                            hadirCount: Number(e.target.value) || 0,
                          }))
                        }
                        className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 font-mono font-bold"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Tidak Hadir</label>
                      <input
                        type="number"
                        min={0}
                        max={200}
                        value={formState.tidakHadirCount ?? 0}
                        onChange={(e) =>
                          setFormState((prev) => ({
                            ...prev,
                            tidakHadirCount: Number(e.target.value) || 0,
                          }))
                        }
                        className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 font-mono font-bold"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Status</label>
                      <select
                        value={formState.statusPelaksanaan || 'Terlaksana'}
                        onChange={(e) =>
                          setFormState((prev) => ({ ...prev, statusPelaksanaan: e.target.value }))
                        }
                        className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 font-bold"
                      >
                        <option value="Terlaksana">Terlaksana</option>
                        <option value="Penilaian / Ulangan">Penilaian / Ulangan</option>
                        <option value="Tugas Mandiri">Tugas Mandiri</option>
                        <option value="Remedial / Pengayaan">Remedial / Pengayaan</option>
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Materi Pokok</label>
                    <input
                      type="text"
                      value={formState.materiPokok || ''}
                      onChange={(e) =>
                        setFormState((prev) => ({ ...prev, materiPokok: e.target.value }))
                      }
                      className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      Ringkasan Kegiatan Pembelajaran
                    </label>
                    <textarea
                      rows={3}
                      value={formState.description || ''}
                      onChange={(e) =>
                        setFormState((prev) => ({ ...prev, description: e.target.value }))
                      }
                      className="w-full px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      Refleksi / Kendala / Tindak Lanjut
                    </label>
                    <textarea
                      rows={2}
                      value={formState.refleksi || ''}
                      onChange={(e) =>
                        setFormState((prev) => ({ ...prev, refleksi: e.target.value }))
                      }
                      className="w-full px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200"
                    />
                  </div>
                </>
              )}

              {/* Bimbingan Siswa Fields */}
              {formState.itemType === 'bimbingan' && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Tanggal</label>
                      <input
                        type="date"
                        value={formState.date || todayIso}
                        onChange={(e) =>
                          setFormState((prev) => ({ ...prev, date: e.target.value }))
                        }
                        className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 font-mono font-bold"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Nama Siswa</label>
                      <input
                        type="text"
                        list="rombel-student-names"
                        value={formState.studentName || ''}
                        onChange={(e) =>
                          setFormState((prev) => ({ ...prev, studentName: e.target.value }))
                        }
                        placeholder="Pilih atau ketik nama siswa..."
                        className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 font-semibold"
                      />
                      <datalist id="rombel-student-names">
                        {classStudents.map((s) => (
                          <option key={s.id} value={s.name} />
                        ))}
                      </datalist>
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Kategori</label>
                      <select
                        value={formState.category || 'Bimbingan Belajar'}
                        onChange={(e) =>
                          setFormState((prev) => ({ ...prev, category: e.target.value }))
                        }
                        className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 font-bold"
                      >
                        <option value="Bimbingan Belajar">Bimbingan Belajar</option>
                        <option value="Prestasi / Apresiasi">Prestasi / Apresiasi</option>
                        <option value="Kedisiplinan">Kedisiplinan</option>
                        <option value="Konseling / Ortu">Konseling / Komunikasi Ortu</option>
                        <option value="Kesehatan / Izin">Kesehatan / Izin Khusus</option>
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      Uraian Kejadian / Bimbingan
                    </label>
                    <textarea
                      rows={3}
                      value={formState.description || ''}
                      onChange={(e) =>
                        setFormState((prev) => ({ ...prev, description: e.target.value }))
                      }
                      className="w-full px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Tindak Lanjut</label>
                    <textarea
                      rows={2}
                      value={formState.followUp || ''}
                      onChange={(e) =>
                        setFormState((prev) => ({ ...prev, followUp: e.target.value }))
                      }
                      className="w-full px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200"
                    />
                  </div>
                </>
              )}

              {/* Inventaris Kelas Fields */}
              {formState.itemType === 'inventaris' && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Kategori Barang</label>
                      <select
                        value={formState.category || 'Perlengkapan Kelas'}
                        onChange={(e) =>
                          setFormState((prev) => ({ ...prev, category: e.target.value }))
                        }
                        className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 font-bold"
                      >
                        <option value="Perlengkapan Kelas">Perlengkapan Kelas</option>
                        <option value="Mebel (Meja / Kursi)">Mebel (Meja / Kursi)</option>
                        <option value="Elektronik">Elektronik</option>
                        <option value="Alat Peraga">Alat Peraga</option>
                        <option value="Kebersihan">Alat Kebersihan</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Jumlah</label>
                      <input
                        type="number"
                        min={0}
                        max={10000}
                        value={formState.quantity ?? 1}
                        onChange={(e) =>
                          setFormState((prev) => ({
                            ...prev,
                            quantity: Number(e.target.value) || 0,
                          }))
                        }
                        className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 font-mono font-bold"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Kondisi</label>
                      <select
                        value={formState.condition || 'Baik'}
                        onChange={(e) =>
                          setFormState((prev) => ({ ...prev, condition: e.target.value }))
                        }
                        className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 font-bold"
                      >
                        <option value="Baik">Baik</option>
                        <option value="Rusak Ringan">Rusak Ringan</option>
                        <option value="Rusak Berat">Rusak Berat</option>
                        <option value="Perlu Penggantian">Perlu Penggantian</option>
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Keterangan</label>
                    <textarea
                      rows={3}
                      value={formState.description || ''}
                      onChange={(e) =>
                        setFormState((prev) => ({ ...prev, description: e.target.value }))
                      }
                      className="w-full px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200"
                    />
                  </div>
                </>
              )}

              {/* Tautan / Dokumen Fields */}
              {formState.itemType === 'tautan' && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Kategori</label>
                      <input
                        type="text"
                        value={formState.category || ''}
                        onChange={(e) =>
                          setFormState((prev) => ({ ...prev, category: e.target.value }))
                        }
                        placeholder="Kesepakatan Kelas / Piket / Drive..."
                        className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        URL / Link (Opsional)
                      </label>
                      <input
                        type="url"
                        value={formState.resourceUrl || ''}
                        onChange={(e) =>
                          setFormState((prev) => ({ ...prev, resourceUrl: e.target.value }))
                        }
                        placeholder="https://drive.google.com/..."
                        className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      Isi Dokumen / Catatan Kelas
                    </label>
                    <textarea
                      rows={4}
                      value={formState.description || ''}
                      onChange={(e) =>
                        setFormState((prev) => ({ ...prev, description: e.target.value }))
                      }
                      placeholder="Tuliskan poin kesepakatan kelas, daftar piket, atau keterangan dokumen..."
                      className="w-full px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200"
                    />
                  </div>
                </>
              )}

              <div className="flex items-center justify-end space-x-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsFormOpen(false)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-700 font-bold hover:bg-slate-50 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold flex items-center space-x-1.5 cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  <span>{isSaving ? 'Menyimpan...' : 'Simpan Data'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: PREVIEW MODUL AJAR */}
      {previewModul && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPreviewModul(null);
          }}
        >
          <div className="bg-white rounded-3xl shadow-2xl max-w-3xl w-full max-h-[92vh] overflow-hidden border border-slate-200 flex flex-col">
            <div className="p-5 bg-slate-900 text-white flex items-center justify-between shrink-0">
              <div>
                <div className="text-xs font-semibold text-emerald-400">
                  {previewModul.subject} · Semester {previewModul.semester} · Rombel{' '}
                  {selectedClass.name}
                </div>
                <h3 className="text-lg font-black mt-0.5">{previewModul.title}</h3>
              </div>
              <div className="flex items-center space-x-2">
                <button
                  type="button"
                  onClick={() => handlePrintModuls([previewModul])}
                  className="px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs flex items-center space-x-1.5 cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  <span>Cetak A4</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewModul(null)}
                  className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-6 overflow-y-auto space-y-5 text-xs text-slate-700 leading-relaxed">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pb-4 border-b border-slate-100">
                <div>
                  <div className="text-slate-400 font-semibold">Fase</div>
                  <div className="font-bold text-slate-900">{previewModul.fase || '-'}</div>
                </div>
                <div>
                  <div className="text-slate-400 font-semibold">Pertemuan Ke</div>
                  <div className="font-bold text-slate-900 tabular-nums">
                    {previewModul.pertemuanKe || '1'}
                  </div>
                </div>
                <div>
                  <div className="text-slate-400 font-semibold">Alokasi Waktu</div>
                  <div className="font-bold text-slate-900">{previewModul.alokasiWaktu || '-'}</div>
                </div>
                <div>
                  <div className="text-slate-400 font-semibold">Penyusun</div>
                  <div className="font-bold text-slate-900">{previewModul.createdBy}</div>
                </div>
              </div>

              {previewModul.materiPokok && (
                <div>
                  <h4 className="font-black text-slate-900 mb-1">Materi Pokok</h4>
                  <p>{previewModul.materiPokok}</p>
                </div>
              )}

              <div>
                <h4 className="font-black text-slate-900 mb-1">Tujuan Pembelajaran</h4>
                <p className="whitespace-pre-line">{previewModul.tujuanPembelajaran || '-'}</p>
              </div>

              {previewModul.profilP5 && (
                <div>
                  <h4 className="font-black text-slate-900 mb-1">
                    Profil Pelajar Pancasila &amp; PPRA
                  </h4>
                  <p className="whitespace-pre-line">{previewModul.profilP5}</p>
                </div>
              )}

              {previewModul.pemahamanBermakna && (
                <div>
                  <h4 className="font-black text-slate-900 mb-1">Pemahaman Bermakna</h4>
                  <p className="whitespace-pre-line">{previewModul.pemahamanBermakna}</p>
                </div>
              )}

              <div className="space-y-3 pt-2 border-t border-slate-100">
                <h4 className="font-black text-slate-900">Langkah Pembelajaran</h4>
                <div>
                  <div className="font-bold text-emerald-800">1. Pendahuluan</div>
                  <p className="whitespace-pre-line mt-0.5">
                    {previewModul.kegiatanPendahuluan || '-'}
                  </p>
                </div>
                <div>
                  <div className="font-bold text-emerald-800">2. Kegiatan Inti</div>
                  <p className="whitespace-pre-line mt-0.5">{previewModul.kegiatanInti || '-'}</p>
                </div>
                <div>
                  <div className="font-bold text-emerald-800">3. Penutup</div>
                  <p className="whitespace-pre-line mt-0.5">{previewModul.kegiatanPenutup || '-'}</p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
                <div>
                  <h4 className="font-black text-slate-900 mb-1">Asesmen / Penilaian</h4>
                  <p className="whitespace-pre-line">{previewModul.asesmen || '-'}</p>
                </div>
                <div>
                  <h4 className="font-black text-slate-900 mb-1">Media &amp; Sumber Belajar</h4>
                  <p className="whitespace-pre-line">{previewModul.mediaSumber || '-'}</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: GENERATE MATERI 1 TAHUN OTOMATIS DARI CP */}
      {isYearGenOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget && !isGeneratingYearPlan && !isSavingGeneratedBatch) {
              setIsYearGenOpen(false);
            }
          }}
        >
          <div className="bg-white rounded-3xl shadow-2xl max-w-4xl w-full max-h-[92vh] overflow-hidden border border-slate-200 flex flex-col">
            <div className="p-5 bg-slate-900 text-white flex items-center justify-between shrink-0">
              <div>
                <div className="text-[11px] font-bold text-amber-300">
                  Rombel {selectedClass.name} · {getFaseFromGrade(selectedClass)} · TA{' '}
                  {activeAcademicYearStr}
                </div>
                <h3 className="text-base font-black mt-0.5">
                  Generate Materi Pembelajaran 1 Tahun dari CP (Semester Ganjil &amp; Genap)
                </h3>
              </div>
              <button
                type="button"
                disabled={isGeneratingYearPlan || isSavingGeneratedBatch}
                onClick={() => setIsYearGenOpen(false)}
                className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer disabled:opacity-50"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-5 text-xs">
              {cpItems.length === 0 ? (
                <div className="p-8 text-center rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                  <p className="text-sm font-black text-slate-900">
                    Belum Ada Capaian Pembelajaran (CP) di Rombel {selectedClass.name}
                  </p>
                  <p className="text-xs text-slate-600 max-w-md mx-auto">
                    Tambahkan atau unggah file CP (Word/PDF/Excel) terlebih dahulu pada tab{' '}
                    <strong>CP &amp; Tujuan (TP)</strong> agar generator otomatis dapat menurunkan
                    materi selama 1 tahun ajaran.
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setIsYearGenOpen(false);
                        openCpUploadModal();
                      }}
                      className="px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold text-xs inline-flex items-center space-x-1.5 cursor-pointer"
                    >
                      <Upload className="w-4 h-4" />
                      <span>Upload File CP (Word/PDF)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsYearGenOpen(false);
                        setActiveSection('cp');
                        openCreateModal('cp');
                      }}
                      className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs inline-flex items-center space-x-1.5 cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Tambah CP Manual</span>
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  {/* Step 1: Configuration & CP selection */}
                  <div className="bg-slate-50 rounded-2xl border border-slate-200 p-4 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <h4 className="font-black text-slate-900 text-sm">
                          1. Pilih CP Sumber ({yearGenSelectedCpIds.length} dari {cpItems.length} CP dipilih)
                        </h4>
                        <p className="text-[11px] text-slate-500">
                          Materi Semester Ganjil dan Genap akan diturunkan persis dari CP yang dicentang.
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          value={yearGenSubject}
                          onChange={(e) => handleYearGenSubjectChange(e.target.value)}
                          className="px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-800"
                        >
                          <option value="all">Semua Mata Pelajaran ({cpItems.length} CP)</option>
                          {cpSubjects.map((sub) => (
                            <option key={sub} value={sub}>
                              {sub}
                            </option>
                          ))}
                        </select>
                        <select
                          value={yearGenMode}
                          onChange={(e) =>
                            setYearGenMode(e.target.value as 'compact' | 'standard')
                          }
                          className="px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-800"
                        >
                          <option value="compact">Ringkas (2–3 Bab / Semester)</option>
                          <option value="standard">Lengkap (4–5 Bab / Semester)</option>
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto pr-1">
                      {cpItems
                        .filter(
                          (cp) => yearGenSubject === 'all' || (cp.subject || '') === yearGenSubject
                        )
                        .map((cp) => {
                          const checked = yearGenSelectedCpIds.includes(cp.id);
                          return (
                            <label
                              key={cp.id}
                              className={`flex items-start gap-2.5 p-2.5 rounded-xl border cursor-pointer transition-colors ${
                                checked
                                  ? 'bg-emerald-50 border-emerald-300'
                                  : 'bg-white border-slate-200 hover:bg-slate-50'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => handleToggleCpForYearGen(cp.id)}
                                className="mt-0.5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-600"
                              />
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5 text-[11px] font-bold text-emerald-700">
                                  <span>{cp.subject || 'Umum'}</span>
                                  {cp.code && (
                                    <span className="font-mono text-slate-500">· {cp.code}</span>
                                  )}
                                  <span className="text-slate-400">· Sem {cp.semester}</span>
                                </div>
                                <div className="font-bold text-slate-900 truncate">{cp.title}</div>
                              </div>
                            </label>
                          );
                        })}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200">
                      <button
                        type="button"
                        onClick={() => {
                          const visible = cpItems.filter(
                            (cp) =>
                              yearGenSubject === 'all' || (cp.subject || '') === yearGenSubject
                          );
                          const allSelected = visible.every((c) =>
                            yearGenSelectedCpIds.includes(c.id)
                          );
                          setYearGenSelectedCpIds(allSelected ? [] : visible.map((c) => c.id));
                        }}
                        className="text-xs font-bold text-emerald-700 hover:underline cursor-pointer"
                      >
                        Pilih / Batal Pilih Semua
                      </button>

                      <button
                        type="button"
                        disabled={isGeneratingYearPlan || yearGenSelectedCpIds.length === 0}
                        onClick={handleRunYearGenerator}
                        className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold text-xs flex items-center space-x-2 cursor-pointer"
                      >
                        {isGeneratingYearPlan ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Sparkles className="w-4 h-4" />
                        )}
                        <span>
                          {isGeneratingYearPlan
                            ? 'Menyusun Materi 1 Tahun...'
                            : generatedMaterials.length > 0
                            ? 'Generate Ulang Materi 1 Tahun'
                            : 'Mulai Generate Materi 1 Tahun'}
                        </span>
                      </button>
                    </div>
                  </div>

                  {yearGenError && (
                    <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 font-semibold">
                      {yearGenError}
                    </div>
                  )}

                  {/* Step 2: Generated Preview */}
                  {generatedMaterials.length > 0 && (
                    <div className="space-y-3">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                          <h4 className="font-black text-slate-900 text-sm">
                            2. Hasil Sebaran Materi 1 Tahun (
                            {generatedMaterials.filter((m) => m.selected).length} dipilih)
                          </h4>
                          {yearGenSummary && (
                            <p className="text-xs text-slate-600 mt-0.5">{yearGenSummary}</p>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            handlePrintYearProgram(generatedMaterials.filter((m) => m.selected))
                          }
                          className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 font-bold text-xs flex items-center space-x-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Printer className="w-3.5 h-3.5 text-emerald-700" />
                          <span>Cetak Sebaran 1 Tahun</span>
                        </button>
                      </div>

                      <div className="space-y-2">
                        {generatedMaterials.map((item) => {
                          const isExpanded = yearGenExpandedId === item.tempId;
                          return (
                            <div
                              key={item.tempId}
                              className={`rounded-2xl border transition-colors ${
                                item.selected
                                  ? 'border-emerald-300 bg-white'
                                  : 'border-slate-200 bg-slate-50 opacity-70'
                              }`}
                            >
                              <div className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                <div className="flex items-start gap-2.5 flex-1 min-w-0">
                                  <input
                                    type="checkbox"
                                    checked={item.selected}
                                    onChange={() =>
                                      setGeneratedMaterials((prev) =>
                                        prev.map((m) =>
                                          m.tempId === item.tempId
                                            ? { ...m, selected: !m.selected }
                                            : m
                                        )
                                      )
                                    }
                                    className="mt-1 rounded border-slate-300 text-emerald-600"
                                  />
                                  <div className="min-w-0 flex-1 space-y-1">
                                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setGeneratedMaterials((prev) =>
                                            prev.map((m) =>
                                              m.tempId === item.tempId
                                                ? {
                                                    ...m,
                                                    semester:
                                                      m.semester === 'Ganjil' ? 'Genap' : 'Ganjil',
                                                  }
                                                : m
                                            )
                                          )
                                        }
                                        title="Klik untuk tukar Semester Ganjil / Genap"
                                        className={`px-2 py-0.5 rounded-md border cursor-pointer ${
                                          item.semester === 'Ganjil'
                                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                            : 'bg-sky-50 text-sky-800 border-sky-200'
                                        }`}
                                      >
                                        Semester {item.semester}
                                      </button>
                                      <span className="text-emerald-700">{item.subject}</span>
                                      <span className="text-slate-400">·</span>
                                      <span className="text-slate-600">{item.pertemuanKe}</span>
                                      <span className="text-slate-400">·</span>
                                      <span className="text-slate-500">{item.alokasiWaktu}</span>
                                    </div>
                                    <div className="font-black text-slate-900 text-sm">
                                      {item.title}
                                    </div>
                                    {item.materiPokok && (
                                      <div className="text-xs text-slate-600">
                                        {item.materiPokok}
                                      </div>
                                    )}
                                  </div>
                                </div>

                                <button
                                  type="button"
                                  onClick={() =>
                                    setYearGenExpandedId(isExpanded ? null : item.tempId)
                                  }
                                  className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs shrink-0 cursor-pointer"
                                >
                                  {isExpanded ? 'Tutup Rincian' : 'Lihat Rincian'}
                                </button>
                              </div>

                              {isExpanded && (
                                <div className="px-4 pb-4 pt-2 border-t border-slate-100 space-y-2 text-xs text-slate-700">
                                  <div>
                                    <strong className="text-slate-900">Tujuan Pembelajaran:</strong>{' '}
                                    {item.tujuanPembelajaran || '-'}
                                  </div>
                                  {item.profilP5 && (
                                    <div>
                                      <strong className="text-slate-900">Profil P5RA:</strong>{' '}
                                      {item.profilP5}
                                    </div>
                                  )}
                                  <div>
                                    <strong className="text-slate-900">Pendahuluan:</strong>{' '}
                                    {item.kegiatanPendahuluan || '-'}
                                  </div>
                                  <div>
                                    <strong className="text-slate-900">Kegiatan Inti:</strong>{' '}
                                    {item.kegiatanInti || '-'}
                                  </div>
                                  <div>
                                    <strong className="text-slate-900">Penutup:</strong>{' '}
                                    {item.kegiatanPenutup || '-'}
                                  </div>
                                  <div>
                                    <strong className="text-slate-900">Asesmen:</strong>{' '}
                                    {item.asesmen || '-'}
                                  </div>
                                  {item.mediaSumber && (
                                    <div>
                                      <strong className="text-slate-900">Media &amp; Sumber:</strong>{' '}
                                      {item.mediaSumber}
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>

            <div className="p-4 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="text-[11px] text-slate-500 font-medium">
                Materi yang disimpan akan masuk ke tab <strong>Modul Ajar</strong> (Ganjil &amp;
                Genap) dan tersinkron ke Cloud.
              </div>
              <div className="flex items-center space-x-2">
                <button
                  type="button"
                  disabled={isGeneratingYearPlan || isSavingGeneratedBatch}
                  onClick={() => setIsYearGenOpen(false)}
                  className="px-4 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 font-bold text-xs cursor-pointer disabled:opacity-50"
                >
                  Tutup
                </button>
                {generatedMaterials.length > 0 && (
                  <button
                    type="button"
                    disabled={
                      isSavingGeneratedBatch ||
                      generatedMaterials.filter((m) => m.selected).length === 0
                    }
                    onClick={handleSaveGeneratedMaterials}
                    className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold text-xs flex items-center space-x-1.5 cursor-pointer"
                  >
                    {isSavingGeneratedBatch ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Save className="w-4 h-4" />
                    )}
                    <span>
                      {isSavingGeneratedBatch
                        ? 'Menyimpan...'
                        : `Simpan ${
                            generatedMaterials.filter((m) => m.selected).length
                          } Materi ke Kelas`}
                    </span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: UPLOAD & EKSTRAK FILE CP (WORD / PDF / EXCEL / GAMBAR / TEKS) */}
      {isCpUploadOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget && !isParsingCpFile && !isSavingUploadedCps) {
              setIsCpUploadOpen(false);
            }
          }}
        >
          <div className="bg-white rounded-3xl shadow-2xl max-w-4xl w-full max-h-[92vh] overflow-hidden border border-slate-200 flex flex-col">
            <div className="p-5 bg-slate-900 text-white flex items-center justify-between shrink-0">
              <div>
                <div className="text-[11px] font-bold text-sky-300">
                  Rombel {selectedClass.name} · {getFaseFromGrade(selectedClass)} · Impor Dokumen CP
                </div>
                <h3 className="text-base font-black mt-0.5">
                  Upload &amp; Ekstrak File CP (Word, PDF, Excel, Gambar, atau Teks)
                </h3>
              </div>
              <button
                type="button"
                disabled={isParsingCpFile || isSavingUploadedCps}
                onClick={() => setIsCpUploadOpen(false)}
                className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer disabled:opacity-50"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-5 text-xs">
              <div className="bg-slate-50 rounded-2xl border border-slate-200 p-4 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="inline-flex p-1 rounded-xl bg-slate-200/80">
                    <button
                      type="button"
                      onClick={() => setCpUploadMode('file')}
                      className={`px-3.5 py-1.5 rounded-lg font-bold text-xs cursor-pointer transition-colors ${
                        cpUploadMode === 'file'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Unggah File (Word / PDF / Excel / Foto)
                    </button>
                    <button
                      type="button"
                      onClick={() => setCpUploadMode('paste')}
                      className={`px-3.5 py-1.5 rounded-lg font-bold text-xs cursor-pointer transition-colors ${
                        cpUploadMode === 'paste'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Tempel Teks CP
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <label className="font-bold text-slate-600 whitespace-nowrap">
                      Mapel Default (opsional):
                    </label>
                    <input
                      type="text"
                      list="rombel-upload-cp-subjects"
                      value={cpUploadDefaultSubject}
                      onChange={(e) => setCpUploadDefaultSubject(e.target.value)}
                      placeholder="Otomatis dari dokumen"
                      className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-800 w-48"
                    />
                    <datalist id="rombel-upload-cp-subjects">
                      {MI_SUBJECT_OPTIONS.map((sub) => (
                        <option key={sub} value={sub} />
                      ))}
                    </datalist>
                  </div>
                </div>

                {cpUploadMode === 'file' ? (
                  <label className="block border-2 border-dashed border-sky-300 hover:border-sky-500 bg-white rounded-2xl p-6 text-center cursor-pointer transition-colors">
                    <input
                      type="file"
                      className="hidden"
                      disabled={isParsingCpFile}
                      accept=".docx,.doc,.pdf,.xlsx,.xls,.csv,.txt,.rtf,.png,.jpg,.jpeg,.webp"
                      onChange={(e) => {
                        const file = e.target.files?.[0] || null;
                        e.target.value = '';
                        if (file) void handleProcessCpUploadFile(file);
                      }}
                    />
                    <div className="w-12 h-12 mx-auto rounded-2xl bg-sky-50 text-sky-700 flex items-center justify-center mb-2">
                      {isParsingCpFile ? (
                        <Loader2 className="w-6 h-6 animate-spin" />
                      ) : (
                        <Upload className="w-6 h-6" />
                      )}
                    </div>
                    <div className="text-sm font-black text-slate-900">
                      {isParsingCpFile
                        ? `Sedang membaca & menyusun CP dari "${cpUploadFileName}"...`
                        : cpUploadFileName
                        ? `File terpilih: ${cpUploadFileName} (Klik untuk ganti file)`
                        : 'Klik untuk pilih file CP dari komputer / HP'}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-1">
                      Mendukung <strong>Word (.docx)</strong>, <strong>PDF</strong> (teks maupun
                      hasil scan), <strong>Excel (.xlsx / .csv)</strong>, <strong>RTF / TXT</strong>,
                      dan <strong>Foto Dokumen (.jpg / .png)</strong>.
                    </div>
                    {cpUploadMethodLabel && !isParsingCpFile && (
                      <div className="inline-block mt-2 px-3 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-[11px] font-bold text-emerald-800">
                        Metode pembacaan: {cpUploadMethodLabel}
                      </div>
                    )}
                  </label>
                ) : (
                  <div className="space-y-2.5">
                    <textarea
                      rows={6}
                      value={cpUploadPastedText}
                      onChange={(e) => setCpUploadPastedText(e.target.value)}
                      placeholder="Salin dan tempel isi tabel/paragraf Capaian Pembelajaran (CP) atau Tujuan Pembelajaran (TP) dari Word/PDF di sini..."
                      className="w-full p-3.5 rounded-2xl bg-white border border-slate-200 text-xs text-slate-800 focus:border-sky-600 outline-hidden"
                    />
                    <div className="flex justify-end">
                      <button
                        type="button"
                        disabled={isParsingCpFile || cpUploadPastedText.trim().length < 15}
                        onClick={handleProcessCpPastedText}
                        className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white font-bold text-xs flex items-center space-x-1.5 cursor-pointer"
                      >
                        {isParsingCpFile ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Sparkles className="w-4 h-4" />
                        )}
                        <span>
                          {isParsingCpFile ? 'Mengekstrak CP...' : 'Ekstrak CP Otomatis'}
                        </span>
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {cpUploadError && (
                <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 font-semibold">
                  {cpUploadError}
                </div>
              )}

              {extractedCps.length > 0 && (
                <div className="space-y-3">
                  <div>
                    <h4 className="font-black text-slate-900 text-sm">
                      Hasil Ekstraksi Dokumen ({extractedCps.filter((c) => c.selected).length} dari{' '}
                      {extractedCps.length} CP dipilih)
                    </h4>
                    {cpUploadSummary && (
                      <p className="text-xs text-slate-600 mt-0.5">{cpUploadSummary}</p>
                    )}
                  </div>

                  <div className="space-y-2">
                    {extractedCps.map((cp) => {
                      const isExpanded = cpUploadExpandedId === cp.tempId;
                      return (
                        <div
                          key={cp.tempId}
                          className={`rounded-2xl border transition-colors ${
                            cp.selected
                              ? 'border-sky-300 bg-white'
                              : 'border-slate-200 bg-slate-50 opacity-70'
                          }`}
                        >
                          <div className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div className="flex items-start gap-2.5 flex-1 min-w-0">
                              <input
                                type="checkbox"
                                checked={cp.selected}
                                onChange={() =>
                                  setExtractedCps((prev) =>
                                    prev.map((item) =>
                                      item.tempId === cp.tempId
                                        ? { ...item, selected: !item.selected }
                                        : item
                                    )
                                  )
                                }
                                className="mt-1 rounded border-slate-300 text-sky-600"
                              />
                              <div className="min-w-0 flex-1 space-y-1">
                                <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExtractedCps((prev) =>
                                        prev.map((item) =>
                                          item.tempId === cp.tempId
                                            ? {
                                                ...item,
                                                semester:
                                                  item.semester === 'Ganjil' ? 'Genap' : 'Ganjil',
                                              }
                                            : item
                                        )
                                      )
                                    }
                                    title="Klik untuk ubah Semester Ganjil / Genap"
                                    className={`px-2 py-0.5 rounded-md border cursor-pointer ${
                                      cp.semester === 'Ganjil'
                                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                        : 'bg-sky-50 text-sky-800 border-sky-200'
                                    }`}
                                  >
                                    Semester {cp.semester}
                                  </button>
                                  <span className="text-emerald-700">{cp.subject}</span>
                                  {cp.code && (
                                    <span className="font-mono text-slate-500">· {cp.code}</span>
                                  )}
                                  {cp.elemen && (
                                    <span className="text-slate-500">· {cp.elemen}</span>
                                  )}
                                </div>
                                <div className="font-black text-slate-900 text-sm">{cp.title}</div>
                                {cp.cpDescription && (
                                  <div className="text-xs text-slate-600 line-clamp-2">
                                    {cp.cpDescription}
                                  </div>
                                )}
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={() =>
                                setCpUploadExpandedId(isExpanded ? null : cp.tempId)
                              }
                              className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs shrink-0 cursor-pointer"
                            >
                              {isExpanded ? 'Tutup Edit' : 'Edit Rincian'}
                            </button>
                          </div>

                          {isExpanded && (
                            <div className="px-4 pb-4 pt-2 border-t border-slate-100 space-y-2.5 text-xs">
                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                <div>
                                  <label className="block font-bold text-slate-600 mb-1">
                                    Mata Pelajaran
                                  </label>
                                  <input
                                    type="text"
                                    value={cp.subject}
                                    onChange={(e) =>
                                      setExtractedCps((prev) =>
                                        prev.map((item) =>
                                          item.tempId === cp.tempId
                                            ? { ...item, subject: e.target.value }
                                            : item
                                        )
                                      )
                                    }
                                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 font-semibold"
                                  />
                                </div>
                                <div>
                                  <label className="block font-bold text-slate-600 mb-1">
                                    Judul CP / TP
                                  </label>
                                  <input
                                    type="text"
                                    value={cp.title}
                                    onChange={(e) =>
                                      setExtractedCps((prev) =>
                                        prev.map((item) =>
                                          item.tempId === cp.tempId
                                            ? { ...item, title: e.target.value }
                                            : item
                                        )
                                      )
                                    }
                                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 font-semibold"
                                  />
                                </div>
                                <div>
                                  <label className="block font-bold text-slate-600 mb-1">
                                    Elemen / Kode
                                  </label>
                                  <input
                                    type="text"
                                    value={cp.elemen}
                                    onChange={(e) =>
                                      setExtractedCps((prev) =>
                                        prev.map((item) =>
                                          item.tempId === cp.tempId
                                            ? { ...item, elemen: e.target.value }
                                            : item
                                        )
                                      )
                                    }
                                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 font-semibold"
                                  />
                                </div>
                              </div>
                              <div>
                                <label className="block font-bold text-slate-600 mb-1">
                                  Deskripsi Capaian Pembelajaran (CP)
                                </label>
                                <textarea
                                  rows={2}
                                  value={cp.cpDescription}
                                  onChange={(e) =>
                                    setExtractedCps((prev) =>
                                      prev.map((item) =>
                                        item.tempId === cp.tempId
                                          ? { ...item, cpDescription: e.target.value }
                                          : item
                                      )
                                    )
                                  }
                                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200"
                                />
                              </div>
                              <div>
                                <label className="block font-bold text-slate-600 mb-1">
                                  Tujuan Pembelajaran (TP)
                                </label>
                                <textarea
                                  rows={2}
                                  value={cp.tujuanPembelajaran}
                                  onChange={(e) =>
                                    setExtractedCps((prev) =>
                                      prev.map((item) =>
                                        item.tempId === cp.tempId
                                          ? { ...item, tujuanPembelajaran: e.target.value }
                                          : item
                                      )
                                    )
                                  }
                                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200"
                                />
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <div className="p-4 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="text-[11px] text-slate-500 font-medium">
                Setelah disimpan, Anda dapat langsung menurunkan materi 1 tahun dari CP ini.
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={isParsingCpFile || isSavingUploadedCps}
                  onClick={() => setIsCpUploadOpen(false)}
                  className="px-4 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 font-bold text-xs cursor-pointer disabled:opacity-50"
                >
                  Tutup
                </button>
                {extractedCps.length > 0 && (
                  <>
                    <button
                      type="button"
                      disabled={
                        isSavingUploadedCps ||
                        extractedCps.filter((c) => c.selected).length === 0
                      }
                      onClick={() => void handleSaveUploadedCps(false)}
                      className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold text-xs flex items-center space-x-1.5 cursor-pointer"
                    >
                      {isSavingUploadedCps ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Save className="w-4 h-4" />
                      )}
                      <span>
                        Simpan {extractedCps.filter((c) => c.selected).length} CP
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={
                        isSavingUploadedCps ||
                        extractedCps.filter((c) => c.selected).length === 0
                      }
                      onClick={() => void handleSaveUploadedCps(true)}
                      className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-slate-950 font-black text-xs flex items-center space-x-1.5 cursor-pointer"
                    >
                      <Sparkles className="w-4 h-4" />
                      <span>Simpan &amp; Generate Materi 1 Tahun</span>
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
