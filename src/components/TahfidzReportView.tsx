import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Check,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Download,
  Edit3,
  FileText,
  Filter,
  PenTool,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Search,
  Settings2,
  SlidersHorizontal,
  Sparkles,
  Stamp,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import { useApp } from '../context/AppContext';
import {
  ClassRoom,
  Student,
  TahfidzConfig,
  TahfidzGrade,
  TahfidzStudentRecord,
  TahfidzSurahEntry,
} from '../types';
import {
  batchSaveCloudTahfidzRecords,
  isFirestoreQuotaError,
  saveCloudSchoolAssets,
  saveCloudTahfidzConfig,
  saveCloudTahfidzRecord,
  subscribeCloudSchoolAssets,
  subscribeCloudTahfidzConfig,
  subscribeCloudTahfidzRecords,
} from '../services/firestoreService';
import { compressStampOrSignatureFile } from '../utils/imageCompression';
import { buildOfficialKopHtml, printHtmlDocument } from '../utils/printUtils';
import { showConfirmDialog, showSuccessToast, showWarningToast } from '../utils/alerts';

const TAHFIDZ_CONFIG_STORAGE_KEY = 'mi_rowosari_tahfidz_config_v1';
const TAHFIDZ_RECORDS_STORAGE_KEY = 'mi_rowosari_tahfidz_records_v1';
const TAHFIDZ_A4_MIGRATED_KEY = 'mi_rowosari_tahfidz_a4_default_v1';
const TAHFIDZ_AL_MULK_MIGRATED_KEY = 'mi_rowosari_tahfidz_al_mulk_v1';
const MI_LOGO_PATH = '/assets/aistudio/Logo_MI_Rowosari_2_b88f498f.png';

const DEFAULT_STAMP_X = -26;
const DEFAULT_STAMP_Y = -12;
const DEFAULT_STAMP_SIZE = 92;
const DEFAULT_SIGN_X = 18;
const DEFAULT_SIGN_Y = 2;
const DEFAULT_SIGN_SCALE = 100;
const DEFAULT_GURU_SIGN_X = 4;
const DEFAULT_GURU_SIGN_Y = 2;
const DEFAULT_GURU_SIGN_SCALE = 100;

export const DEFAULT_TAHFIDZ_SURAH_LIST: string[] = [
  'AL - FATIHAH',
  'AN-NAS',
  'AL-FALAQ',
  'AL-IKHLAS',
  'AL-LAHAB',
  'AN-NASR',
  'AL-KAFIRUN',
  'AL-KAUTSAR',
  'AL-MAA’UN',
  'AL-QURAISY',
  'AL-FIIL',
  'AL-HUMAZAH',
  'AL-ASHR',
  'AL-TAKATSUR',
  'AL-QARI’AH',
  'AL-’ADIYAT',
  'AL-ZALZALAH',
  'AL-BAYYINAH',
  'AL-QADR',
  'AL-ALAQ',
  'AT-TIIN',
  'AL-INSYIRAH',
  'AD-DHUHA',
  'AL-LAIL',
  'ASY-SYAMS',
  'AL-BALAD',
  'AL-FAJR',
  'AL-GHASYIYAH',
  'AL-A’LA',
  'AT-THARIQ',
  'AL-BURUJ',
  'AL-INSYIQAQ',
  'AL-MUTHAFFIFIN',
  'AL-INFITHAR',
  'AT-TAKWIR',
  'ABASA',
  'AN-NAZI’AT',
  'AN-NABA’',
  'YAASIIN',
  'AL-WAQI’AH',
  'AL-MULK',
  'JUZ 1',
  'JUZ 2',
];

function ensureAlMulkAtRow41(surahList: string[]): { list: string[]; changed: boolean } {
  const hasAlMulk = surahList.some((s) =>
    s.replace(/[\s\-’']/g, '').toUpperCase().includes('ALMULK')
  );
  if (hasAlMulk) return { list: surahList, changed: false };
  const next = [...surahList];
  const juz1Idx = next.findIndex((s) => s.replace(/\s+/g, '').toUpperCase() === 'JUZ1');
  if (juz1Idx >= 0) {
    next.splice(juz1Idx, 0, 'AL-MULK');
  } else if (next.length >= 40) {
    next.splice(40, 0, 'AL-MULK');
  } else {
    next.push('AL-MULK');
  }
  return { list: next, changed: true };
}

const ROMAN_LEVEL_LABELS: Record<number, { roman: string; word: string }> = {
  1: { roman: 'I', word: 'Satu' },
  2: { roman: 'II', word: 'Dua' },
  3: { roman: 'III', word: 'Tiga' },
  4: { roman: 'IV', word: 'Empat' },
  5: { roman: 'V', word: 'Lima' },
  6: { roman: 'VI', word: 'Enam' },
  7: { roman: 'VII', word: 'Tujuh' },
  8: { roman: 'VIII', word: 'Delapan' },
  9: { roman: 'IX', word: 'Sembilan' },
};

const KETERANGAN_PRESETS = [
  '',
  'Hafal',
  'Hafal Lancar',
  'Lancar',
  'Proses Menghafal',
  'Kurang Lancar',
  'Belum Hafal',
];

const GRADE_OPTIONS: { value: TahfidzGrade; label: string }[] = [
  { value: '', label: 'Kosong (-)' },
  { value: 'SB', label: 'SB (Sangat Baik)' },
  { value: 'B', label: 'B (Baik)' },
  { value: 'C', label: 'C (Cukup)' },
  { value: 'K', label: 'K (Kurang)' },
];

const escapeHtml = (str: string | number | undefined | null): string => {
  if (str === undefined || str === null) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
};

function sanitizeRecordIdPart(val: string): string {
  return (val || 'item').replace(/[^a-zA-Z0-9_-]/g, '_');
}

function buildTahfidzRecordId(
  academicYear: string,
  semesterKey: 'GANJIL' | 'GENAP',
  studentId: string
): string {
  return `${sanitizeRecordIdPart(academicYear)}_${semesterKey}_${sanitizeRecordIdPart(studentId)}`;
}

function formatClassDisplay(
  className: string,
  classes: ClassRoom[],
  formatMode: 'roman' | 'rombel'
): string {
  if (formatMode === 'rombel') return className;
  const matched = classes.find((c) => c.name === className);
  const numMatch = (className || '').match(/\d+/);
  const levelNum = numMatch ? parseInt(numMatch[0], 10) : Number(matched?.grade) || 0;
  const romanInfo = ROMAN_LEVEL_LABELS[levelNum];
  if (!romanInfo) return className;

  // Preserve suffix if multi-parallel (e.g. 1B -> I (Satu) B or if 1A -> I (Satu))
  const suffixMatch = (className || '').replace(/^kelas\s*/i, '').match(/^\d+\s*([A-Za-z]+)$/);
  const suffix = suffixMatch ? suffixMatch[1].toUpperCase() : '';
  if (suffix && suffix !== 'A') {
    return `${romanInfo.roman} (${romanInfo.word}) ${suffix}`;
  }
  return `${romanInfo.roman} (${romanInfo.word})`;
}

function buildTahfidzStampSvgHtml(uid: string, size = 104): string {
  return `
    <svg width="${size}" height="${size}" viewBox="0 0 220 220" xmlns="http://www.w3.org/2000/svg" style="display:block;">
      <defs>
        <path id="${uid}-top" d="M 32,110 A 78,78 0 1,1 188,110" />
        <path id="${uid}-bot" d="M 27,112 A 83,83 0 0,0 193,112" />
      </defs>
      <circle cx="110" cy="110" r="98" fill="none" stroke="#1e3a8a" stroke-width="3.2" />
      <circle cx="110" cy="110" r="92" fill="none" stroke="#1e3a8a" stroke-width="1.3" />
      <circle cx="110" cy="110" r="64" fill="none" stroke="#1e3a8a" stroke-width="1.8" />
      <circle cx="110" cy="110" r="60" fill="none" stroke="#1e3a8a" stroke-width="0.9" />
      <text fill="#1e3a8a" font-family="'Century Gothic', Arial, sans-serif" font-size="13.5" font-weight="700" letter-spacing="0.8">
        <textPath href="#${uid}-top" startOffset="50%" text-anchor="middle">LEMBAGA PENDIDIKAN MA'ARIF NU</textPath>
      </text>
      <text fill="#1e3a8a" font-family="'Century Gothic', Arial, sans-serif" font-size="13" font-weight="700" letter-spacing="1.4">
        <textPath href="#${uid}-bot" startOffset="50%" text-anchor="middle">KABUPATEN BATANG</textPath>
      </text>
      <text x="33" y="114" fill="#1e3a8a" font-size="13" text-anchor="middle">★</text>
      <text x="187" y="114" fill="#1e3a8a" font-size="13" text-anchor="middle">★</text>
      <ellipse cx="110" cy="110" rx="22" ry="22" fill="none" stroke="#1e3a8a" stroke-width="1.2" opacity="0.65" />
      <path d="M 62,108 Q 110,80 158,108" fill="none" stroke="#1e3a8a" stroke-width="1.3" opacity="0.7" />
      <path d="M 62,113 Q 110,141 158,113" fill="none" stroke="#1e3a8a" stroke-width="1.3" opacity="0.7" />
      <rect x="44" y="99" width="132" height="22" fill="#ffffff" fill-opacity="0.78" stroke="#1e3a8a" stroke-width="1.6" />
      <text x="110" y="114" fill="#1e3a8a" font-family="'Century Gothic', Arial, sans-serif" font-size="10.2" font-weight="800" text-anchor="middle" letter-spacing="0.4">MI ISLAMIYAH ROWOSARI</text>
    </svg>
  `;
}

function buildTahfidzSignatureSvgHtml(scale = 100): string {
  const width = Math.round((120 * scale) / 100);
  const height = Math.round((50 * scale) / 100);
  return `
    <svg width="${width}" height="${height}" viewBox="0 0 220 95" xmlns="http://www.w3.org/2000/svg" style="display:block;">
      <path d="M 22,58 C 32,34 45,22 50,36 C 54,48 34,62 28,58 C 24,55 44,32 58,28 C 66,26 56,52 62,53 C 68,54 78,34 86,32 C 92,31 85,48 92,48 C 98,48 104,35 110,36 C 114,37 112,50 118,48 C 126,45 138,14 148,14 C 156,14 134,76 126,84 C 122,88 130,68 142,52 C 152,39 168,38 176,42 C 184,46 172,54 168,49 C 165,45 182,36 202,38" fill="none" stroke="#0f172a" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" />
      <path d="M 74,18 Q 84,12 94,18" fill="none" stroke="#0f172a" stroke-width="2.4" stroke-linecap="round" />
    </svg>
  `;
}

function getTahfidzRowMetrics(rowCount: number, isF4: boolean) {
  if (isF4) {
    if (rowCount > 60) return { rowPadding: '0.8px 5px', rowFontSize: '8px', rowLineHeight: '1.06' };
    if (rowCount > 52) return { rowPadding: '1.4px 5px', rowFontSize: '8.8px', rowLineHeight: '1.12' };
    if (rowCount > 45) return { rowPadding: '2.1px 6px', rowFontSize: '9.6px', rowLineHeight: '1.16' };
    return { rowPadding: '3.2px 6px', rowFontSize: '10.6px', rowLineHeight: '1.22' };
  }
  // A4 Portrait (210 x 297 mm) - fills full 1-page printable height without overflowing
  if (rowCount > 70) return { rowPadding: '0.3px 4px', rowFontSize: '6.6px', rowLineHeight: '1.0' };
  if (rowCount > 60) return { rowPadding: '0.5px 4px', rowFontSize: '7.2px', rowLineHeight: '1.03' };
  if (rowCount > 52) return { rowPadding: '0.9px 5px', rowFontSize: '8.2px', rowLineHeight: '1.08' };
  if (rowCount > 46) return { rowPadding: '1.4px 5px', rowFontSize: '9px', rowLineHeight: '1.14' };
  if (rowCount > 42) return { rowPadding: '2.2px 6px', rowFontSize: '9.8px', rowLineHeight: '1.18' };
  return { rowPadding: '2.6px 6px', rowFontSize: '10.2px', rowLineHeight: '1.2' };
}

function createDefaultConfig(activeAcademicYear: string): TahfidzConfig {
  return {
    id: 'default',
    academicYear: activeAcademicYear || '2025/2026',
    semesterKey: 'GENAP',
    defaultTeacherName: 'ANIS MUSTOFIYAH',
    classTeachers: {},
    printCity: 'Rowosari',
    printDate: '20 Juni 2026',
    paperSize: 'A4',
    classFormat: 'roman',
    showStampAndSign: true,
    showStamp: true,
    showSignature: true,
    showGuruSignature: true,
    stampOffsetX: DEFAULT_STAMP_X,
    stampOffsetY: DEFAULT_STAMP_Y,
    stampSize: DEFAULT_STAMP_SIZE,
    signatureOffsetX: DEFAULT_SIGN_X,
    signatureOffsetY: DEFAULT_SIGN_Y,
    signatureScale: DEFAULT_SIGN_SCALE,
    guruSignatureOffsetX: DEFAULT_GURU_SIGN_X,
    guruSignatureOffsetY: DEFAULT_GURU_SIGN_Y,
    guruSignatureScale: DEFAULT_GURU_SIGN_SCALE,
    showWatermark: true,
    surahList: [...DEFAULT_TAHFIDZ_SURAH_LIST],
    updatedAt: 0,
  };
}

export const TahfidzReportView: React.FC = () => {
  const {
    accessibleStudents,
    accessibleClasses,
    settings,
    activeAcademicYear,
    isGuru,
  } = useApp();

  const hadLocalSavedConfigRef = useRef(false);

  // Config State (Cloud + LocalStorage) - fresh devices start at updatedAt: 0 so Cloud always wins
  const [config, setConfig] = useState<TahfidzConfig>(() => {
    let migratedA4 = false;
    let migratedAlMulk = false;
    try {
      migratedA4 = localStorage.getItem(TAHFIDZ_A4_MIGRATED_KEY) === '1';
      migratedAlMulk = localStorage.getItem(TAHFIDZ_AL_MULK_MIGRATED_KEY) === '1';
    } catch {
      // ignore
    }
    try {
      const raw = localStorage.getItem(TAHFIDZ_CONFIG_STORAGE_KEY);
      if (raw) {
        let parsed = JSON.parse(raw) as TahfidzConfig;
        if (parsed && Array.isArray(parsed.surahList) && parsed.surahList.length > 0) {
          hadLocalSavedConfigRef.current = (parsed.updatedAt || 0) > 0;
          if (!migratedAlMulk) {
            try {
              localStorage.setItem(TAHFIDZ_AL_MULK_MIGRATED_KEY, '1');
            } catch {
              // ignore
            }
            const ensured = ensureAlMulkAtRow41(parsed.surahList);
            if (ensured.changed) {
              parsed = { ...parsed, surahList: ensured.list };
            }
          }
          if (!migratedA4) {
            try {
              localStorage.setItem(TAHFIDZ_A4_MIGRATED_KEY, '1');
            } catch {
              // ignore
            }
            if (parsed.paperSize !== 'A4') {
              return { ...parsed, paperSize: 'A4', updatedAt: parsed.updatedAt || 0 };
            }
          }
          return parsed;
        }
      }
    } catch {
      // ignore
    }
    try {
      localStorage.setItem(TAHFIDZ_A4_MIGRATED_KEY, '1');
      localStorage.setItem(TAHFIDZ_AL_MULK_MIGRATED_KEY, '1');
    } catch {
      // ignore
    }
    return createDefaultConfig(activeAcademicYear);
  });

  // Records State (Map recordId -> TahfidzStudentRecord)
  const [recordsMap, setRecordsMap] = useState<Record<string, TahfidzStudentRecord>>(() => {
    try {
      const raw = localStorage.getItem(TAHFIDZ_RECORDS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') return parsed;
      }
    } catch {
      // ignore
    }
    return {};
  });

  const configRef = useRef<TahfidzConfig>(config);
  configRef.current = config;
  const [cloudNotice, setCloudNotice] = useState<string | null>(null);

  // Sync Firestore in real time across devices (strictly read-only on subscribe; never auto-write/seed on mount)
  useEffect(() => {
    const handleSubError = (err: Error) => {
      if (isFirestoreQuotaError(err)) {
        setCloudNotice(
          'Kuota harian Firestore tercapai. Data Raport Tahfidz terakhir dari cache lokal tetap ditampilkan aman dan tidak terhapus.'
        );
      }
    };

    const unsubConfig = subscribeCloudTahfidzConfig((cloudConfig) => {
      setCloudNotice(null);
      if (!cloudConfig) return;

      let resolvedCloud = cloudConfig;
      if (Array.isArray(cloudConfig.surahList) && cloudConfig.surahList.length > 0) {
        const ensured = ensureAlMulkAtRow41(cloudConfig.surahList);
        if (ensured.changed) {
          resolvedCloud = {
            ...cloudConfig,
            surahList: ensured.list,
          };
        }
      }

      setConfig((prev) => {
        if ((resolvedCloud.updatedAt || 0) >= (prev.updatedAt || 0) || prev.updatedAt === 0) {
          return resolvedCloud;
        }
        return prev;
      });
    }, handleSubError);

    const unsubAssets = subscribeCloudSchoolAssets((assets) => {
      if (!assets) return;
      setConfig((prev) => {
        const assetsUpdated = assets.updatedAt || 0;
        const prevUpdated = prev.updatedAt || 0;
        const shouldFillStamp = !prev.customStampUrl && Boolean(assets.customStampUrl);
        const shouldFillSign = !prev.customSignatureUrl && Boolean(assets.customSignatureUrl);
        const shouldFillGuru = !prev.customGuruSignatureUrl && Boolean(assets.customGuruSignatureUrl);
        if (assetsUpdated > prevUpdated || shouldFillStamp || shouldFillSign || shouldFillGuru) {
          return {
            ...prev,
            customStampUrl: assets.customStampUrl ?? prev.customStampUrl,
            customSignatureUrl: assets.customSignatureUrl ?? prev.customSignatureUrl,
            customGuruSignatureUrl: assets.customGuruSignatureUrl ?? prev.customGuruSignatureUrl,
          };
        }
        return prev;
      });
    }, handleSubError);

    const unsubRecords = subscribeCloudTahfidzRecords((cloudRecords) => {
      setCloudNotice(null);
      if (Array.isArray(cloudRecords) && cloudRecords.length > 0) {
        setRecordsMap((prev) => {
          const next = { ...prev };
          cloudRecords.forEach((rec) => {
            const existing = next[rec.id];
            if (!existing || (rec.updatedAt || 0) >= (existing.updatedAt || 0)) {
              next[rec.id] = rec;
            }
          });
          return next;
        });
      }
    }, handleSubError);

    return () => {
      unsubConfig();
      unsubAssets();
      unsubRecords();
    };
  }, []);

  // Persist local cache whenever config or records change
  useEffect(() => {
    try {
      localStorage.setItem(TAHFIDZ_CONFIG_STORAGE_KEY, JSON.stringify(config));
    } catch {
      // ignore
    }
  }, [config]);

  useEffect(() => {
    try {
      localStorage.setItem(TAHFIDZ_RECORDS_STORAGE_KEY, JSON.stringify(recordsMap));
    } catch {
      // ignore
    }
  }, [recordsMap]);

  // View Filters & Selection
  const [selectedClassFilter, setSelectedClassFilter] = useState<string>(
    accessibleClasses.length === 1 ? accessibleClasses[0].name : accessibleClasses[0]?.name || 'all'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedStudentId, setSelectedStudentId] = useState<string>('');
  const [checkedStudentIds, setCheckedStudentIds] = useState<string[]>([]);
  const [rightTab, setRightTab] = useState<'preview' | 'input'>('preview');
  const [showSettingsDrawer, setShowSettingsDrawer] = useState(false);
  const [isTtdModalOpen, setIsTtdModalOpen] = useState(false);
  const [isSurahEditorOpen, setIsSurahEditorOpen] = useState(false);
  const [surahEditorText, setSurahEditorText] = useState('');
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const [isSavingRecord, setIsSavingRecord] = useState(false);

  // Bulk Fill Controls in Input Tab
  const [bulkFromNo, setBulkFromNo] = useState(1);
  const [bulkToNo, setBulkToNo] = useState(20);
  const [bulkKeterangan, setBulkKeterangan] = useState('Hafal');
  const [bulkGrade, setBulkGrade] = useState<TahfidzGrade>('SB');
  const [newRowSurahName, setNewRowSurahName] = useState('');
  const [unsavedStudentIds, setUnsavedStudentIds] = useState<Set<string>>(new Set());
  const [selectedRowIds, setSelectedRowIds] = useState<string[]>([]);
  const headerCheckboxRef = useRef<HTMLInputElement>(null);

  const configSaveTimerRef = useRef<number | null>(null);
  const stampInputRef = useRef<HTMLInputElement>(null);
  const signInputRef = useRef<HTMLInputElement>(null);
  const guruSignInputRef = useRef<HTMLInputElement>(null);

  const stampVisible = config.showStamp ?? config.showStampAndSign;
  const signVisible = config.showSignature ?? config.showStampAndSign;
  const guruSignVisible = config.showGuruSignature ?? true;
  const stampX = config.stampOffsetX ?? DEFAULT_STAMP_X;
  const stampY = config.stampOffsetY ?? DEFAULT_STAMP_Y;
  const stampSize = config.stampSize ?? DEFAULT_STAMP_SIZE;
  const signX = config.signatureOffsetX ?? DEFAULT_SIGN_X;
  const signY = config.signatureOffsetY ?? DEFAULT_SIGN_Y;
  const signScale = config.signatureScale ?? DEFAULT_SIGN_SCALE;
  const guruSignX = config.guruSignatureOffsetX ?? DEFAULT_GURU_SIGN_X;
  const guruSignY = config.guruSignatureOffsetY ?? DEFAULT_GURU_SIGN_Y;
  const guruSignScale = config.guruSignatureScale ?? DEFAULT_GURU_SIGN_SCALE;

  const persistConfig = (nextConfig: TahfidzConfig, showToast = false) => {
    setConfig(nextConfig);
    configRef.current = nextConfig;
    if (configSaveTimerRef.current) {
      window.clearTimeout(configSaveTimerRef.current);
    }
    configSaveTimerRef.current = window.setTimeout(() => {
      saveCloudTahfidzConfig(nextConfig).catch((err) => {
        console.warn('[Tahfidz] Cloud config save failed:', err);
        if (isFirestoreQuotaError(err)) {
          setCloudNotice(
            'Kuota harian Firestore tercapai. Pengaturan Raport Tahfidz tersimpan aman di perangkat ini.'
          );
          showWarningToast('Tersimpan lokal; sinkronisasi cloud tertunda karena kuota harian Firestore habis.');
        } else {
          showWarningToast('Tersimpan lokal; gagal menyinkronkan pengaturan ke Cloud.');
        }
      });
    }, 450);
    if (showToast) {
      showSuccessToast('Pengaturan Raport Tahfidz disimpan & disinkronkan.');
    }
  };

  const handleUploadStampOrSign = async (
    field: 'customStampUrl' | 'customSignatureUrl' | 'customGuruSignatureUrl',
    file?: File
  ) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      showWarningToast('Pilih file gambar (PNG, JPG, atau WEBP).');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      showWarningToast('Ukuran file gambar maksimal 8 MB.');
      return;
    }

    try {
      const dataUrl = await compressStampOrSignatureFile(file, {
        maxDim: 300,
        maxChars: 155000,
      });

      const current = configRef.current;
      const nextStampVisible = field === 'customStampUrl' ? true : (current.showStamp ?? current.showStampAndSign);
      const nextSignVisible = field === 'customSignatureUrl' ? true : (current.showSignature ?? current.showStampAndSign);
      const nextGuruSignVisible = field === 'customGuruSignatureUrl' ? true : (current.showGuruSignature ?? true);
      const now = Date.now();
      const nextConfig: TahfidzConfig = {
        ...current,
        [field]: dataUrl,
        showStamp: nextStampVisible,
        showSignature: nextSignVisible,
        showGuruSignature: nextGuruSignVisible,
        showStampAndSign: nextStampVisible || nextSignVisible,
        updatedAt: now,
      };

      if (configSaveTimerRef.current) {
        window.clearTimeout(configSaveTimerRef.current);
        configSaveTimerRef.current = null;
      }
      setConfig(nextConfig);
      configRef.current = nextConfig;

      await Promise.all([
        saveCloudTahfidzConfig(nextConfig),
        saveCloudSchoolAssets({
          [field]: dataUrl,
          updatedAt: now,
        }),
      ]);

      showSuccessToast(
        field === 'customStampUrl'
          ? 'Stempel Madrasah berhasil diupload & tersinkron di semua perangkat.'
          : field === 'customGuruSignatureUrl'
          ? 'TTD Guru Tahfidz berhasil diupload & tersinkron di semua perangkat.'
          : 'TTD Kepala Sekolah berhasil diupload & tersinkron di semua perangkat.'
      );
    } catch (err) {
      console.error('[Tahfidz] Upload/cloud save error:', err);
      showWarningToast(
        err instanceof Error && err.message.includes('Ukuran')
          ? err.message
          : 'Gagal menyimpan gambar ke Cloud Firestore. Pastikan koneksi internet aktif lalu coba lagi.'
      );
    }
  };

  const handleResetStampOrSignImage = async (
    field: 'customStampUrl' | 'customSignatureUrl' | 'customGuruSignatureUrl'
  ) => {
    const now = Date.now();
    const updated: TahfidzConfig = { ...configRef.current, updatedAt: now };
    delete updated[field];
    if (configSaveTimerRef.current) {
      window.clearTimeout(configSaveTimerRef.current);
      configSaveTimerRef.current = null;
    }
    setConfig(updated);
    configRef.current = updated;
    try {
      await Promise.all([
        saveCloudTahfidzConfig(updated),
        saveCloudSchoolAssets({
          [field]: undefined,
          updatedAt: now,
        }),
      ]);
      showSuccessToast(
        field === 'customStampUrl'
          ? 'Stempel dikembalikan ke desain default & disinkronkan ke semua perangkat.'
          : field === 'customGuruSignatureUrl'
          ? 'TTD Guru Tahfidz dihapus di semua perangkat.'
          : 'TTD Kepala dikembalikan ke desain default & disinkronkan ke semua perangkat.'
      );
    } catch {
      showWarningToast('Gagal menghapus gambar di Cloud Firestore. Periksa koneksi internet Anda.');
    }
  };

  const handleResetStampSignLayout = () => {
    persistConfig(
      {
        ...configRef.current,
        stampOffsetX: DEFAULT_STAMP_X,
        stampOffsetY: DEFAULT_STAMP_Y,
        stampSize: DEFAULT_STAMP_SIZE,
        signatureOffsetX: DEFAULT_SIGN_X,
        signatureOffsetY: DEFAULT_SIGN_Y,
        signatureScale: DEFAULT_SIGN_SCALE,
        guruSignatureOffsetX: DEFAULT_GURU_SIGN_X,
        guruSignatureOffsetY: DEFAULT_GURU_SIGN_Y,
        guruSignatureScale: DEFAULT_GURU_SIGN_SCALE,
        updatedAt: Date.now(),
      },
      false
    );
    showSuccessToast('Posisi dan ukuran stempel & TTD dikembalikan ke standar.');
  };

  // Sort students inside each class alphabetically to derive default 001, 002... No. Absen
  const absentNumberByStudentId = useMemo(() => {
    const map: Record<string, string> = {};
    const grouped = new Map<string, Student[]>();
    accessibleStudents.forEach((s) => {
      const list = grouped.get(s.className) || [];
      list.push(s);
      grouped.set(s.className, list);
    });
    grouped.forEach((list) => {
      const sorted = [...list].sort((a, b) => (a.name || '').localeCompare(b.name || '', 'id'));
      sorted.forEach((s, idx) => {
        map[s.id] = String(idx + 1).padStart(3, '0');
      });
    });
    return map;
  }, [accessibleStudents]);

  // Filtered students list (sorted by class order then A-Z)
  const sortedAccessibleStudents = useMemo(() => {
    const classOrder = accessibleClasses.map((c) => c.name);
    return [...accessibleStudents].sort((a, b) => {
      const idxA = classOrder.indexOf(a.className);
      const idxB = classOrder.indexOf(b.className);
      if (idxA !== -1 && idxB !== -1 && idxA !== idxB) return idxA - idxB;
      const clsCmp = (a.className || '').localeCompare(b.className || '', 'id', { numeric: true });
      if (clsCmp !== 0) return clsCmp;
      return (a.name || '').localeCompare(b.name || '', 'id');
    });
  }, [accessibleStudents, accessibleClasses]);

  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sortedAccessibleStudents.filter((s) => {
      const matchClass = selectedClassFilter === 'all' || s.className === selectedClassFilter;
      const absNo = absentNumberByStudentId[s.id] || '';
      const matchSearch =
        !q ||
        s.name.toLowerCase().includes(q) ||
        s.nis.toLowerCase().includes(q) ||
        absNo.includes(q);
      return matchClass && matchSearch;
    });
  }, [sortedAccessibleStudents, selectedClassFilter, searchQuery, absentNumberByStudentId]);

  // Auto-select first matching student when selection is invalid
  useEffect(() => {
    if (filteredStudents.length === 0) {
      setSelectedStudentId('');
      return;
    }
    if (!filteredStudents.some((s) => s.id === selectedStudentId)) {
      setSelectedStudentId(filteredStudents[0].id);
    }
  }, [filteredStudents, selectedStudentId]);

  const activeStudent = useMemo(
    () =>
      filteredStudents.find((s) => s.id === selectedStudentId) ||
      sortedAccessibleStudents.find((s) => s.id === selectedStudentId) ||
      null,
    [filteredStudents, sortedAccessibleStudents, selectedStudentId]
  );

  // Clear row selections when active student changes
  useEffect(() => {
    setSelectedRowIds([]);
  }, [selectedStudentId]);

  // Resolve entries for any student (either custom list for that student or merged with global config.surahList)
  const getStudentEntries = (student: Student): {
    recordId: string;
    absentNumber: string;
    items: TahfidzSurahEntry[];
    filledCount: number;
    extraCount: number;
    hasCustomSurahList: boolean;
  } => {
    const recordId = buildTahfidzRecordId(
      config.academicYear,
      config.semesterKey,
      student.id
    );
    const saved = recordsMap[recordId];
    const absentNumber =
      saved?.absentNumber?.trim() || absentNumberByStudentId[student.id] || '001';

    // A record has a custom surah list if explicitly flagged, or if saved.items differs from config.surahList
    const isExplicitlyCustom = saved?.hasCustomSurahList === true;
    const hasSavedItems = Array.isArray(saved?.items) && saved.items.length > 0;

    const isImplicitlyCustom =
      hasSavedItems &&
      (saved.items.length !== config.surahList.length ||
        saved.items.some(
          (it, idx) =>
            it.isCustom ||
            (it.surahName || '').trim().toUpperCase() !==
              (config.surahList[idx] || '').trim().toUpperCase()
        ));

    const isCustomized = isExplicitlyCustom || isImplicitlyCustom;

    let items: TahfidzSurahEntry[];

    if (isCustomized && hasSavedItems) {
      items = saved.items.map((it, idx) => ({
        no: idx + 1,
        surahName: it.surahName ?? '',
        keterangan: it.keterangan ?? '',
        grade: it.grade ?? '',
        isCustom: true,
        rowId:
          it.rowId ||
          `row-${student.id}-${idx + 1}-${sanitizeRecordIdPart(it.surahName || 'item')}`,
      }));
    } else {
      const savedItems = saved?.items || [];
      const usedSavedIndices = new Set<number>();
      const baseItems: TahfidzSurahEntry[] = config.surahList.map((surah, idx) => {
        const no = idx + 1;
        const targetUpper = surah.trim().toUpperCase();
        let matchIdx = savedItems.findIndex(
          (it, sIdx) =>
            !usedSavedIndices.has(sIdx) &&
            !it.isCustom &&
            (it.surahName || '').trim().toUpperCase() === targetUpper
        );
        if (matchIdx < 0) {
          matchIdx = savedItems.findIndex(
            (it, sIdx) =>
              !usedSavedIndices.has(sIdx) &&
              !it.isCustom &&
              it.no === no &&
              !config.surahList.some(
                (other, otherIdx) =>
                  otherIdx !== idx &&
                  other.trim().toUpperCase() === (it.surahName || '').trim().toUpperCase()
              )
          );
        }
        const existing = matchIdx >= 0 ? savedItems[matchIdx] : undefined;
        if (matchIdx >= 0) usedSavedIndices.add(matchIdx);
        return {
          no,
          surahName: surah,
          keterangan: existing?.keterangan || '',
          grade: existing?.grade || '',
          isCustom: false,
          rowId: existing?.rowId || `base-${idx + 1}-${sanitizeRecordIdPart(surah)}`,
        };
      });

      const baseCount = config.surahList.length;
      const extraItemsRaw = (saved?.items || []).filter(
        (it, sIdx) => !usedSavedIndices.has(sIdx) && (it.isCustom || it.no > baseCount)
      );
      const extraItems: TahfidzSurahEntry[] = extraItemsRaw.map((it, idx) => ({
        no: baseCount + idx + 1,
        surahName: it.surahName || '',
        keterangan: it.keterangan || '',
        grade: it.grade || '',
        isCustom: true,
        rowId:
          it.rowId ||
          `extra-${student.id}-${idx + 1}-${sanitizeRecordIdPart(it.surahName || 'extra')}`,
      }));

      items = [...baseItems, ...extraItems];
    }

    const filledCount = items.filter((it) => it.keterangan.trim() !== '' || it.grade !== '').length;
    return {
      recordId,
      absentNumber,
      items,
      filledCount,
      extraCount: isCustomized ? 0 : Math.max(0, items.length - config.surahList.length),
      hasCustomSurahList: isCustomized,
    };
  };

  const activeStudentData = useMemo(() => {
    if (!activeStudent) return null;
    return getStudentEntries(activeStudent);
  }, [activeStudent, recordsMap, config]);

  // Save/update a single student record in local state and mark as unsaved for cloud
  const updateStudentRecord = (
    student: Student,
    updater: (prev: {
      absentNumber: string;
      items: TahfidzSurahEntry[];
      hasCustomSurahList?: boolean;
    }) => {
      absentNumber: string;
      items: TahfidzSurahEntry[];
      hasCustomSurahList?: boolean;
    }
  ) => {
    const current = getStudentEntries(student);
    const next = updater({
      absentNumber: current.absentNumber,
      items: current.items,
      hasCustomSurahList: current.hasCustomSurahList,
    });
    const nextRec: TahfidzStudentRecord = {
      id: current.recordId,
      studentId: student.id,
      className: student.className,
      academicYear: config.academicYear,
      semesterKey: config.semesterKey,
      absentNumber: next.absentNumber,
      hasCustomSurahList: next.hasCustomSurahList,
      items: next.items,
      updatedAt: Date.now(),
    };
    setRecordsMap((prev) => ({
      ...prev,
      [nextRec.id]: nextRec,
    }));
    setUnsavedStudentIds((prev) => new Set(prev).add(student.id));
  };

  const handleSaveCurrentStudent = async () => {
    if (!activeStudent || !activeStudentData) return;
    setIsSavingRecord(true);
    try {
      const rec: TahfidzStudentRecord = {
        id: activeStudentData.recordId,
        studentId: activeStudent.id,
        className: activeStudent.className,
        academicYear: config.academicYear,
        semesterKey: config.semesterKey,
        absentNumber: activeStudentData.absentNumber,
        hasCustomSurahList: activeStudentData.hasCustomSurahList,
        items: activeStudentData.items,
        updatedAt: Date.now(),
      };
      await saveCloudTahfidzRecord(rec);
      setUnsavedStudentIds((prev) => {
        const next = new Set(prev);
        next.delete(activeStudent.id);
        return next;
      });
      setCloudNotice(null);
      showSuccessToast(
        `Nilai & daftar surah Raport Tahfidz ${activeStudent.name} (${activeStudentData.items.length} surah) berhasil disimpan ke cloud.`
      );
    } catch (err) {
      if (isFirestoreQuotaError(err)) {
        setCloudNotice(
          'Kuota harian Firestore tercapai. Nilai Tahfidz siswa tersimpan aman di cache perangkat ini.'
        );
      }
      showWarningToast('Tersimpan di perangkat lokal (sinkronisasi cloud tertunda).');
    } finally {
      setIsSavingRecord(false);
    }
  };

  const handleUpdateSurahName = (rowId: string, val: string) => {
    if (!activeStudent) return;
    updateStudentRecord(activeStudent, (prev) => ({
      ...prev,
      hasCustomSurahList: true,
      items: prev.items.map((it) =>
        it.rowId === rowId ? { ...it, surahName: val, isCustom: true } : it
      ),
    }));
  };

  const handleMoveRowUp = (index: number) => {
    if (!activeStudent || index <= 0) return;
    updateStudentRecord(activeStudent, (prev) => {
      const nextItems = [...prev.items];
      const temp = nextItems[index - 1];
      nextItems[index - 1] = nextItems[index];
      nextItems[index] = temp;
      const renumbered = nextItems.map((it, idx) => ({ ...it, no: idx + 1, isCustom: true }));
      return {
        ...prev,
        hasCustomSurahList: true,
        items: renumbered,
      };
    });
  };

  const handleMoveRowDown = (index: number) => {
    if (!activeStudent || !activeStudentData || index >= activeStudentData.items.length - 1) return;
    updateStudentRecord(activeStudent, (prev) => {
      const nextItems = [...prev.items];
      const temp = nextItems[index + 1];
      nextItems[index + 1] = nextItems[index];
      nextItems[index] = temp;
      const renumbered = nextItems.map((it, idx) => ({ ...it, no: idx + 1, isCustom: true }));
      return {
        ...prev,
        hasCustomSurahList: true,
        items: renumbered,
      };
    });
  };

  const handleInsertRowBelow = (index: number) => {
    if (!activeStudent || !activeStudentData) return;
    if (activeStudentData.items.length >= 80) {
      showWarningToast('Maksimal total 80 baris per siswa agar tetap pas dicetak 1 halaman.');
      return;
    }
    const newRowId = `row-${activeStudent.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    updateStudentRecord(activeStudent, (prev) => {
      const nextItems = [...prev.items];
      nextItems.splice(index + 1, 0, {
        no: index + 2,
        surahName: '',
        keterangan: '',
        grade: '',
        isCustom: true,
        rowId: newRowId,
      });
      const renumbered = nextItems.map((it, idx) => ({ ...it, no: idx + 1, isCustom: true }));
      return {
        ...prev,
        hasCustomSurahList: true,
        items: renumbered,
      };
    });
    showSuccessToast(
      `1 baris kosong disisipkan di bawah No. ${index + 1} untuk ${activeStudent.name}.`
    );
  };

  const handleDeleteSingleRow = async (rowId: string, surahName: string) => {
    if (!activeStudent) return;
    const nameLabel = surahName.trim() ? `"${surahName}"` : 'baris ini';
    const confirmed = await showConfirmDialog(
      'Hapus Baris Surah?',
      `Yakin ingin menghapus ${nameLabel} dari daftar hafalan ${activeStudent.name}? Perubahan ini khusus untuk siswa ini.`
    );
    if (!confirmed) return;

    updateStudentRecord(activeStudent, (prev) => {
      const remaining = prev.items.filter((it) => it.rowId !== rowId);
      const renumbered = remaining.map((it, idx) => ({
        ...it,
        no: idx + 1,
        isCustom: true,
      }));
      return {
        ...prev,
        hasCustomSurahList: true,
        items: renumbered,
      };
    });
    setSelectedRowIds((prev) => prev.filter((id) => id !== rowId));
    showSuccessToast(`Baris surah berhasil dihapus.`);
  };

  const handleDeleteSelectedRows = async () => {
    if (!activeStudent || !activeStudentData || selectedRowIds.length === 0) return;
    const count = selectedRowIds.length;
    const confirmed = await showConfirmDialog(
      `Hapus ${count} Baris Surah Terpilih?`,
      `Yakin ingin menghapus ${count} baris surah yang dicentang dari daftar hafalan ${activeStudent.name}? Nilai baris lain tidak akan terpengaruh.`
    );
    if (!confirmed) return;

    const toDeleteSet = new Set(selectedRowIds);
    updateStudentRecord(activeStudent, (prev) => {
      const remaining = prev.items.filter((it) => !toDeleteSet.has(it.rowId!));
      const renumbered = remaining.map((it, idx) => ({
        ...it,
        no: idx + 1,
        isCustom: true,
      }));
      return {
        ...prev,
        hasCustomSurahList: true,
        items: renumbered,
      };
    });
    setSelectedRowIds([]);
    showSuccessToast(
      `${count} baris surah berhasil dihapus untuk ${activeStudent.name}. Klik Simpan Data untuk menyimpan.`
    );
  };

  const handleResetStudentToDefaultSurahList = async () => {
    if (!activeStudent || !activeStudentData) return;
    const confirmed = await showConfirmDialog(
      `Kembalikan ke Daftar Bawaan untuk ${activeStudent.name}?`,
      `Daftar surah khusus ${activeStudent.name} akan dihapus dan dikembalikan ke ${config.surahList.length} surah daftar bawaan madrasah. Keterangan & nilai pada surah yang namanya sama akan tetap dipertahankan. Lanjutkan?`
    );
    if (!confirmed) return;

    const currentItems = activeStudentData.items;
    const gradeMap = new Map<string, { keterangan: string; grade: TahfidzGrade }>();
    currentItems.forEach((it) => {
      const k = it.surahName.trim().toUpperCase();
      if (k && !gradeMap.has(k)) {
        gradeMap.set(k, { keterangan: it.keterangan, grade: it.grade });
      }
    });

    const resetItems: TahfidzSurahEntry[] = config.surahList.map((surah, idx) => {
      const k = surah.trim().toUpperCase();
      const existing = gradeMap.get(k);
      return {
        no: idx + 1,
        surahName: surah,
        keterangan: existing?.keterangan || '',
        grade: existing?.grade || '',
        isCustom: false,
        rowId: `base-${idx + 1}-${sanitizeRecordIdPart(surah)}`,
      };
    });

    updateStudentRecord(activeStudent, (prev) => ({
      ...prev,
      hasCustomSurahList: false,
      items: resetItems,
    }));
    setSelectedRowIds([]);
    showSuccessToast(`Daftar surah untuk ${activeStudent.name} dikembalikan ke daftar bawaan.`);
  };

  const allRowIds = useMemo(
    () => activeStudentData?.items.map((it) => it.rowId!).filter(Boolean) || [],
    [activeStudentData]
  );
  const isAllRowsSelected =
    allRowIds.length > 0 && allRowIds.every((id) => selectedRowIds.includes(id));
  const isSomeRowsSelected = selectedRowIds.length > 0 && !isAllRowsSelected;

  useEffect(() => {
    if (headerCheckboxRef.current) {
      headerCheckboxRef.current.indeterminate = isSomeRowsSelected;
    }
  }, [isSomeRowsSelected]);

  const handleToggleSelectAllRows = () => {
    if (isAllRowsSelected) {
      setSelectedRowIds([]);
    } else {
      setSelectedRowIds([...allRowIds]);
    }
  };

  const handleToggleSelectRow = (rowId: string) => {
    setSelectedRowIds((prev) =>
      prev.includes(rowId) ? prev.filter((id) => id !== rowId) : [...prev, rowId]
    );
  };

  const handleApplyBulkRangeToStudent = () => {
    if (!activeStudent || !activeStudentData) return;
    const maxRow = activeStudentData.items.length;
    const from = Math.max(1, Math.min(bulkFromNo, maxRow));
    const to = Math.max(from, Math.min(bulkToNo, maxRow));
    updateStudentRecord(activeStudent, (prev) => ({
      ...prev,
      items: prev.items.map((item) =>
        item.no >= from && item.no <= to
          ? { ...item, keterangan: bulkKeterangan, grade: bulkGrade }
          : item
      ),
    }));
    showSuccessToast(`Surah No. ${from}–${to} untuk ${activeStudent.name} berhasil diisi.`);
  };

  const handleAddCustomRowsToStudent = (count: number, customTitle = '') => {
    if (!activeStudent) return;
    const current = getStudentEntries(activeStudent);
    if (current.items.length + count > 80) {
      showWarningToast('Maksimal total 80 baris per siswa agar tetap pas dicetak 1 halaman.');
      return;
    }
    const cleanTitle = customTitle.trim().toUpperCase();
    updateStudentRecord(activeStudent, (prev) => {
      const startNo = prev.items.length + 1;
      const added: TahfidzSurahEntry[] = Array.from({ length: count }, (_, idx) => ({
        no: startNo + idx,
        surahName: idx === 0 ? cleanTitle : '',
        keterangan: '',
        grade: '',
        isCustom: true,
        rowId: `row-${activeStudent.id}-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      }));
      return {
        ...prev,
        hasCustomSurahList: true,
        items: [...prev.items, ...added],
      };
    });
    if (customTitle.trim()) {
      setNewRowSurahName('');
    }
    showSuccessToast(
      `Ditambahkan ${count} baris tambahan untuk ${activeStudent.name} (tetap pas 1 halaman).`
    );
  };

  const handleRemoveCustomRowFromStudent = (targetNo: number) => {
    if (!activeStudent) return;
    updateStudentRecord(activeStudent, (prev) => {
      const remaining = prev.items.filter((it) => it.no !== targetNo);
      const renumbered = remaining.map((it, idx) => ({
        ...it,
        no: idx + 1,
        isCustom: true,
      }));
      return {
        ...prev,
        hasCustomSurahList: true,
        items: renumbered,
      };
    });
    showSuccessToast(`Baris No. ${targetNo} milik ${activeStudent.name} dihapus.`);
  };

  const handleApplyBulkRangeToClass = async () => {
    const targetClass =
      selectedClassFilter !== 'all'
        ? selectedClassFilter
        : activeStudent?.className || accessibleClasses[0]?.name;
    if (!targetClass) return;
    const classStudents = sortedAccessibleStudents.filter((s) => s.className === targetClass);
    if (classStudents.length === 0) return;

    const from = Math.max(1, Math.min(bulkFromNo, config.surahList.length));
    const to = Math.max(from, Math.min(bulkToNo, config.surahList.length));
    const confirmed = await showConfirmDialog(
      `Terapkan ke 1 Kelas (${targetClass})?`,
      `Surah No. ${from} s/d ${to} untuk seluruh ${classStudents.length} siswa di ${targetClass} akan diisi "${bulkKeterangan || 'Kosong'}" (${bulkGrade || '-'}). Lanjutkan?`
    );
    if (!confirmed) return;

    const updatedBatch: TahfidzStudentRecord[] = classStudents.map((st) => {
      const current = getStudentEntries(st);
      const nextItems = current.items.map((item) =>
        item.no >= from && item.no <= to
          ? { ...item, keterangan: bulkKeterangan, grade: bulkGrade }
          : item
      );
      return {
        id: current.recordId,
        studentId: st.id,
        className: st.className,
        academicYear: config.academicYear,
        semesterKey: config.semesterKey,
        absentNumber: current.absentNumber,
        items: nextItems,
        updatedAt: Date.now(),
      };
    });

    setRecordsMap((prev) => {
      const next = { ...prev };
      updatedBatch.forEach((rec) => {
        next[rec.id] = rec;
      });
      return next;
    });
    batchSaveCloudTahfidzRecords(updatedBatch).catch((err) => {
      console.warn('[Tahfidz] Batch cloud save warning:', err);
    });
    showSuccessToast(`Berhasil mengisi massal ${classStudents.length} siswa di ${targetClass}.`);
  };

  const handleClearCurrentStudent = async () => {
    if (!activeStudent) return;
    const confirmed = await showConfirmDialog(
      'Kosongkan Nilai Tahfidz Siswa?',
      `Semua isian keterangan dan penilaian milik ${activeStudent.name} akan dikosongkan (siap dicetak sebagai blangko kosong). Lanjutkan?`
    );
    if (!confirmed) return;
    updateStudentRecord(activeStudent, (prev) => ({
      ...prev,
      items: prev.items.map((item) => ({ ...item, keterangan: '', grade: '' })),
    }));
    showSuccessToast(`Data ${activeStudent.name} dikosongkan.`);
  };

  const getTahfidzTeacherForClass = (className: string): string => {
    return (
      (config.classTeachers?.[className] || '').trim() ||
      config.defaultTeacherName ||
      'ANIS MUSTOFIYAH'
    );
  };

  // Build Printable HTML matching A4 1-page or F4 format
  const buildTahfidzPagesHtml = (targetStudents: Student[]): string => {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const logoUrl = `${origin}${MI_LOGO_PATH}`;
    const schoolTitleUpper = (settings.schoolName || 'MI ISLAMIYAH ROWOSARI').toUpperCase();
    const headmasterName = (settings.headmaster || 'MUHAMAD MANSYUR, S.Pd').toUpperCase();
    const headmasterNip = settings.headmasterNip || '198106172007101001';
    const semesterDisplay =
      config.semesterKey === 'GANJIL' ? 'I (SATU)/GANJIL' : 'II (DUA)/GENAP';
    const isF4 = config.paperSize === 'F4';
    const pageCssSize = isF4 ? '215mm 330mm' : 'A4 portrait';
    const pageMarginCss = isF4 ? '7.5mm 10.5mm' : '5.5mm 9.5mm';
    const pageMaxHeightMm = isF4 ? '314mm' : '284mm';

    const pagesMarkup = targetStudents
      .map((student, pageIdx) => {
        const { absentNumber, items } = getStudentEntries(student);
        const classDisplay = formatClassDisplay(
          student.className,
          accessibleClasses,
          config.classFormat
        );
        const guruTahfidz = getTahfidzTeacherForClass(student.className).toUpperCase();
        const stampUid = `tahfidz-stamp-${pageIdx}`;
        const metrics = getTahfidzRowMetrics(items.length, isF4);

        const rowsHtml = items
          .map(
            (item) => `
              <tr>
                <td class="col-no">${item.no}</td>
                <td class="col-surah">${escapeHtml(item.surahName) || '&nbsp;'}</td>
                <td class="col-ket">${escapeHtml(item.keterangan) || '&nbsp;'}</td>
                <td class="col-nilai">${escapeHtml(item.grade) || '&nbsp;'}</td>
              </tr>
            `
          )
          .join('');

        return `
          <div class="tahfidz-page ${pageIdx < targetStudents.length - 1 ? 'page-break' : ''}" style="--row-pad:${metrics.rowPadding};--row-fs:${metrics.rowFontSize};--row-lh:${metrics.rowLineHeight};">
            <div class="page-main">
              ${buildOfficialKopHtml(origin, { compact: true })}

              <div class="report-title">
                LAPORAN PROGRAM TAHFIDZ AL-QUR’AN ${escapeHtml(schoolTitleUpper)} T.A ${escapeHtml(
          config.academicYear
        )}
              </div>

              <table class="meta-grid">
                <tr>
                  <td class="meta-lbl">Nama</td>
                  <td class="meta-sep">:</td>
                  <td class="meta-val-left">${escapeHtml(student.name.toUpperCase())}</td>
                  <td class="meta-lbl-right">No. Absen</td>
                  <td class="meta-sep">:</td>
                  <td class="meta-val-right">${escapeHtml(absentNumber)}</td>
                </tr>
                <tr>
                  <td class="meta-lbl">Kelas</td>
                  <td class="meta-sep">:</td>
                  <td class="meta-val-left">${escapeHtml(classDisplay)}</td>
                  <td class="meta-lbl-right">Semester</td>
                  <td class="meta-sep">:</td>
                  <td class="meta-val-right">${escapeHtml(semesterDisplay)}</td>
                </tr>
              </table>

              <div class="table-wrap">
                ${
                  config.showWatermark
                    ? `<img class="watermark-logo" src="${logoUrl}" alt="Watermark Logo" />`
                    : ''
                }
                <table class="surah-table">
                  <thead>
                    <tr>
                      <th style="width:36px;">NO</th>
                      <th style="width:36%;">NAMA SURAH</th>
                      <th style="width:30%;">KETERANGAN HAFALAN</th>
                      <th>PENILAIAN (SB/B/C/K)</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${rowsHtml}
                  </tbody>
                </table>
              </div>
            </div>

            <div class="footer-grid">
              <div class="footer-left">
                <div>Mengetahui,</div>
                <div>Kepala ${escapeHtml(settings.schoolName || 'MI Islamiyah Rowosari')}</div>
                <div class="sign-box-kepala">
                  ${
                    stampVisible
                      ? config.customStampUrl
                        ? `<img class="stamp-layer custom-stamp-img" src="${escapeHtml(
                            config.customStampUrl
                          )}" alt="Stempel Madrasah" />`
                        : `<div class="stamp-layer">${buildTahfidzStampSvgHtml(
                            stampUid,
                            stampSize
                          )}</div>`
                      : ''
                  }
                  ${
                    signVisible
                      ? config.customSignatureUrl
                        ? `<img class="sign-layer custom-sign-img" src="${escapeHtml(
                            config.customSignatureUrl
                          )}" alt="TTD Kepala" />`
                        : `<div class="sign-layer">${buildTahfidzSignatureSvgHtml(signScale)}</div>`
                      : ''
                  }
                </div>
                <div class="signer-name">${escapeHtml(headmasterName)}</div>
                <div class="signer-nip">NIP : ${escapeHtml(headmasterNip)}</div>
              </div>

              <div class="footer-mid">
                <div class="ket-title">Keterangan :</div>
                <table class="ket-table">
                  <tr><td>- SB</td><td>: Sangat Baik</td></tr>
                  <tr><td>- B</td><td>: Baik</td></tr>
                  <tr><td>- C</td><td>: Cukup</td></tr>
                  <tr><td>- K</td><td>: Kurang</td></tr>
                </table>
              </div>

              <div class="footer-right">
                <div>${escapeHtml(config.printCity || 'Rowosari')}, ${escapeHtml(
          config.printDate || '20 Juni 2026'
        )}</div>
                <div>Guru Tahfidz</div>
                <div class="sign-box-guru">
                  ${
                    guruSignVisible && config.customGuruSignatureUrl
                      ? `<img class="guru-sign-layer custom-guru-sign-img" src="${escapeHtml(
                          config.customGuruSignatureUrl
                        )}" alt="TTD Guru Tahfidz" />`
                      : ''
                  }
                </div>
                <div class="signer-name">${escapeHtml(guruTahfidz)}</div>
              </div>
            </div>
          </div>
        `;
      })
      .join('');

    return `
      <!DOCTYPE html>
      <html lang="id">
      <head>
        <base href="${origin}/" />
        <meta charset="UTF-8" />
        <title>Raport Tahfidz - ${escapeHtml(schoolTitleUpper)}</title>
        <style>
          @page { size: ${pageCssSize}; margin: ${pageMarginCss}; }
          *, *::before, *::after {
            box-sizing: border-box;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
            color-adjust: exact !important;
          }
          body {
            font-family: 'Times New Roman', Times, serif;
            color: #000000;
            background: #ffffff;
            margin: 0;
            padding: 0;
          }
          .tahfidz-page {
            width: 100%;
            height: ${pageMaxHeightMm};
            max-height: ${pageMaxHeightMm};
            overflow: hidden;
            display: flex;
            flex-direction: column;
            justify-content: space-between;
            background: #ffffff;
            padding: 1px 2px 10px 2px;
            page-break-inside: avoid;
            break-inside: avoid;
          }
          .page-main {
            width: 100%;
            flex: 1 1 auto;
            display: flex;
            flex-direction: column;
            min-height: 0;
          }
          .page-break {
            page-break-after: always;
            break-after: page;
            margin-bottom: 18px;
          }
          @media print {
            .page-break { margin-bottom: 0; }
          }
          .report-title {
            text-align: center;
            font-weight: 800;
            font-size: 12px;
            letter-spacing: 0.3px;
            text-transform: uppercase;
            margin: 1px 0 5px 0;
            flex-shrink: 0;
          }
          .meta-grid {
            width: 100%;
            border-collapse: collapse;
            font-size: 10.5px;
            margin-bottom: 4px;
            font-weight: 700;
            flex-shrink: 0;
          }
          .meta-grid td {
            padding: 0.5px 2px;
            vertical-align: top;
          }
          .meta-lbl { width: 56px; }
          .meta-sep { width: 10px; text-align: center; }
          .meta-val-left { width: 46%; }
          .meta-lbl-right { width: 76px; }
          .meta-val-right { width: auto; }
          .table-wrap {
            position: relative;
            width: 100%;
            margin-top: 2px;
            flex: 1 1 auto;
            display: flex;
            flex-direction: column;
            min-height: 0;
          }
          .watermark-logo {
            position: absolute;
            top: 50%;
            left: 50%;
            transform: translate(-50%, -50%);
            width: 265px;
            height: 265px;
            object-fit: contain;
            opacity: 0.16;
            pointer-events: none;
            z-index: 0;
          }
          .surah-table {
            position: relative;
            z-index: 1;
            width: 100%;
            height: 100%;
            border-collapse: collapse;
            background: transparent;
          }
          .surah-table thead tr {
            height: 24px;
          }
          .surah-table th {
            border: 1.5px solid #000000;
            padding: 3.5px 5px;
            font-size: 9.5px;
            font-weight: 800;
            text-align: center;
            text-transform: uppercase;
            background: transparent;
          }
          .surah-table td {
            border: 1px solid #000000;
            padding: var(--row-pad, 2px 5px);
            font-size: var(--row-fs, 9.8px);
            line-height: var(--row-lh, 1.18);
            background: transparent;
          }
          .col-no {
            text-align: center;
            font-weight: 600;
          }
          .col-surah {
            text-align: left;
            font-weight: 700;
            text-transform: uppercase;
          }
          .col-ket {
            text-align: center;
            font-weight: 600;
          }
          .col-nilai {
            text-align: center;
            font-weight: 800;
          }
          .footer-grid {
            display: flex;
            justify-content: space-between;
            align-items: flex-start;
            margin-top: 8px;
            padding: 0 8px;
            font-size: 11px;
            line-height: 1.3;
            flex-shrink: 0;
            page-break-inside: avoid;
          }
          .footer-left {
            width: 36%;
            position: relative;
          }
          .footer-mid {
            width: 28%;
            padding-left: 12px;
          }
          .footer-right {
            width: 30%;
            padding-left: 14px;
          }
          .sign-box-kepala {
            position: relative;
            height: 52px;
          }
          .stamp-layer {
            position: absolute;
            left: ${stampX}px;
            top: ${stampY}px;
            opacity: 0.88;
            transform: rotate(-6deg);
            mix-blend-mode: multiply;
            pointer-events: none;
            z-index: 1;
          }
          .custom-stamp-img {
            width: ${stampSize}px;
            height: ${stampSize}px;
            object-fit: contain;
          }
          .sign-layer {
            position: absolute;
            left: ${signX}px;
            top: ${signY}px;
            mix-blend-mode: multiply;
            pointer-events: none;
            z-index: 2;
          }
          .custom-sign-img {
            height: ${Math.round((48 * signScale) / 100)}px;
            max-width: ${Math.round((130 * signScale) / 100)}px;
            object-fit: contain;
          }
          .sign-box-guru {
            position: relative;
            height: 52px;
          }
          .guru-sign-layer {
            position: absolute;
            left: ${guruSignX}px;
            top: ${guruSignY}px;
            mix-blend-mode: multiply;
            pointer-events: none;
            z-index: 2;
          }
          .custom-guru-sign-img {
            height: ${Math.round((48 * guruSignScale) / 100)}px;
            max-width: ${Math.round((130 * guruSignScale) / 100)}px;
            object-fit: contain;
          }
          .signer-name {
            font-weight: 800;
            font-size: 11px;
            text-decoration: underline;
            text-transform: uppercase;
            position: relative;
            z-index: 3;
          }
          .signer-nip {
            font-weight: 700;
            font-size: 11px;
          }
          .ket-title {
            font-weight: 700;
            font-size: 11px;
            margin-bottom: 2px;
          }
          .ket-table {
            border-collapse: collapse;
            font-size: 11px;
          }
          .ket-table td {
            font-size: 11px;
            padding: 0.5px 4px 0.5px 0;
          }
        </style>
      </head>
      <body>
        ${pagesMarkup}
      </body>
      </html>
    `;
  };

  // Resolve target class for "Cetak 1 Kelas"
  const resolvedClassForBatch =
    selectedClassFilter !== 'all'
      ? selectedClassFilter
      : activeStudent?.className || accessibleClasses[0]?.name || '';

  const classBatchStudents = useMemo(
    () => sortedAccessibleStudents.filter((s) => s.className === resolvedClassForBatch),
    [sortedAccessibleStudents, resolvedClassForBatch]
  );

  // Print Handlers
  const handlePrintSingle = () => {
    if (!activeStudent) {
      showWarningToast('Pilih siswa terlebih dahulu untuk mencetak satuan.');
      return;
    }
    printHtmlDocument(buildTahfidzPagesHtml([activeStudent]));
  };

  const handlePrintClass = async () => {
    if (!resolvedClassForBatch || classBatchStudents.length === 0) {
      showWarningToast('Tidak ada siswa di kelas yang dipilih untuk dicetak.');
      return;
    }
    if (classBatchStudents.length > 35) {
      const ok = await showConfirmDialog(
        `Cetak 1 Kelas (${resolvedClassForBatch})?`,
        `Sebanyak ${classBatchStudents.length} lembar Raport Tahfidz untuk ${resolvedClassForBatch} akan dicetak sekaligus.`
      );
      if (!ok) return;
    }
    printHtmlDocument(buildTahfidzPagesHtml(classBatchStudents));
  };

  const handlePrintAllStudents = async () => {
    if (sortedAccessibleStudents.length === 0) {
      showWarningToast('Belum ada data siswa yang dapat dicetak.');
      return;
    }
    const ok = await showConfirmDialog(
      `Cetak Raport Tahfidz Semua Siswa (${sortedAccessibleStudents.length} Siswa)?`,
      `Seluruh ${sortedAccessibleStudents.length} siswa dari ${accessibleClasses.length} rombel akan dicetak berurutan per kelas (1 halaman per siswa). Lanjutkan?`
    );
    if (!ok) return;
    printHtmlDocument(buildTahfidzPagesHtml(sortedAccessibleStudents));
  };

  const handlePrintCheckedStudents = () => {
    const selected = sortedAccessibleStudents.filter((s) => checkedStudentIds.includes(s.id));
    if (selected.length === 0) {
      showWarningToast('Centang minimal 1 siswa terlebih dahulu.');
      return;
    }
    printHtmlDocument(buildTahfidzPagesHtml(selected));
  };

  const handleDownloadPdf = async (scope: 'single' | 'class' | 'all') => {
    let targets: Student[] = [];
    let label = 'Satuan';
    if (scope === 'single') {
      if (!activeStudent) {
        showWarningToast('Pilih siswa terlebih dahulu.');
        return;
      }
      targets = [activeStudent];
      label = activeStudent.name.replace(/[^a-zA-Z0-9]+/g, '_');
    } else if (scope === 'class') {
      if (classBatchStudents.length === 0) {
        showWarningToast('Tidak ada siswa di kelas ini.');
        return;
      }
      if (classBatchStudents.length > 30) {
        const ok = await showConfirmDialog(
          `Unduh PDF ${resolvedClassForBatch}?`,
          `Proses rendering PDF untuk ${classBatchStudents.length} siswa membutuhkan beberapa detik. Lanjutkan?`
        );
        if (!ok) return;
      }
      targets = classBatchStudents;
      label = resolvedClassForBatch.replace(/[^a-zA-Z0-9]+/g, '_');
    } else {
      if (sortedAccessibleStudents.length === 0) return;
      const ok = await showConfirmDialog(
        `Unduh PDF Semua Siswa (${sortedAccessibleStudents.length} Halaman)?`,
        `Membuat file PDF berisi ${sortedAccessibleStudents.length} halaman raport membutuhkan waktu beberapa saat. Untuk cetakan massal tercepat, Anda juga bisa memakai tombol "Cetak Semua Siswa" lalu pilih Save as PDF. Tetap unduh langsung?`
      );
      if (!ok) return;
      targets = sortedAccessibleStudents;
      label = 'Semua_Siswa';
    }

    const isF4 = config.paperSize === 'F4';
    setIsGeneratingPdf(true);
    const iframe = document.createElement('iframe');
    iframe.setAttribute('aria-hidden', 'true');
    iframe.style.cssText = `position:fixed;left:-10000px;top:0;width:${isF4 ? 760 : 736}px;height:1400px;border:0;`;
    document.body.appendChild(iframe);

    try {
      const html = buildTahfidzPagesHtml(targets);
      const doc = iframe.contentDocument || iframe.contentWindow?.document;
      if (!doc) throw new Error('Iframe PDF tidak tersedia.');
      doc.open();
      doc.write(html);
      doc.close();

      await Promise.all(
        Array.from(doc.images).map((img) =>
          img.complete
            ? Promise.resolve()
            : new Promise<void>((res) => {
                img.onload = () => res();
                img.onerror = () => res();
              })
        )
      );
      await new Promise((r) => setTimeout(r, 150));

      const pages = Array.from(doc.querySelectorAll<HTMLElement>('.tahfidz-page'));
      const pdfFormat: [number, number] = isF4 ? [215, 330] : [210, 297];
      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: pdfFormat,
        compress: true,
      });

      const marginX = isF4 ? 9 : 8;
      const marginY = isF4 ? 7 : 5.5;
      const contentW = pdfFormat[0] - marginX * 2;
      const maxH = pdfFormat[1] - marginY * 2;

      for (let i = 0; i < pages.length; i++) {
        const canvas = await html2canvas(pages[i], {
          scale: 2,
          backgroundColor: '#ffffff',
          useCORS: true,
          logging: false,
        });
        if (i > 0) pdf.addPage(pdfFormat, 'portrait');
        const rawH = (canvas.height * contentW) / canvas.width;
        const drawH = Math.min(rawH, maxH);
        const drawW = rawH > maxH ? (contentW * maxH) / rawH : contentW;
        const xOffset = marginX + (contentW - drawW) / 2;
        pdf.addImage(
          canvas.toDataURL('image/jpeg', 0.92),
          'JPEG',
          xOffset,
          marginY,
          drawW,
          drawH
        );
      }

      const fileName = `Raport_Tahfidz_${label}_${config.academicYear.replace('/', '-')}.pdf`;
      pdf.save(fileName);
      showSuccessToast(`PDF Raport Tahfidz (${pages.length} halaman) berhasil diunduh.`);
    } catch (err) {
      console.error('[Tahfidz PDF] Error:', err);
      showWarningToast('Gagal membuat PDF langsung. Gunakan tombol Cetak lalu pilih Save as PDF.');
    } finally {
      iframe.remove();
      setIsGeneratingPdf(false);
    }
  };

  const handleOpenSurahEditor = () => {
    setSurahEditorText(config.surahList.join('\n'));
    setIsSurahEditorOpen(true);
  };

  const handleSaveSurahList = () => {
    const lines = surahEditorText
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) {
      showWarningToast('Daftar surah tidak boleh kosong.');
      return;
    }
    if (lines.length > 80) {
      showWarningToast('Maksimal 80 baris surah/juz.');
      return;
    }
    persistConfig({ ...config, surahList: lines, updatedAt: Date.now() }, true);
    setIsSurahEditorOpen(false);
  };

  const handleResetSurahList = () => {
    setSurahEditorText(DEFAULT_TAHFIDZ_SURAH_LIST.join('\n'));
  };

  const toggleCheckStudent = (id: string) => {
    setCheckedStudentIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleToggleSelectAllFiltered = () => {
    const filteredIds = filteredStudents.map((s) => s.id);
    const allSelected =
      filteredIds.length > 0 && filteredIds.every((id) => checkedStudentIds.includes(id));
    if (allSelected) {
      setCheckedStudentIds((prev) => prev.filter((id) => !filteredIds.includes(id)));
    } else {
      setCheckedStudentIds((prev) => Array.from(new Set([...prev, ...filteredIds])));
    }
  };

  const origin = typeof window !== 'undefined' ? window.location.origin : '';

  return (
    <div className="space-y-5 w-full">
      {/* Top Header & Primary Print Actions */}
      <div className="bg-white rounded-3xl border border-slate-200 p-5 sm:p-6 shadow-xs flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2 text-xs font-black uppercase tracking-wider text-emerald-700">
            <BookOpen className="w-4 h-4" />
            <span>Program Tahfidz Al-Qur’an</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-black text-slate-900 uppercase tracking-tight mt-1">
            Cetak Raport Tahfidz Siswa
          </h2>
          <p className="text-xs text-slate-500 font-medium mt-0.5">
            Cetak satuan per siswa, 1 kelas sekaligus, atau seluruh siswa sesuai format resmi Ma’arif NU MI Islamiyah Rowosari.
          </p>
        </div>

        {/* Batch Print Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handlePrintSingle}
            disabled={!activeStudent}
            className="px-3.5 py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs uppercase tracking-wider shadow-md shadow-emerald-700/20 flex items-center space-x-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition-all"
            title="Cetak Raport Tahfidz untuk 1 siswa yang sedang dipilih"
          >
            <Printer className="w-4 h-4" />
            <span>Cetak Satuan</span>
          </button>

          <button
            type="button"
            onClick={handlePrintClass}
            disabled={classBatchStudents.length === 0}
            className="px-3.5 py-2.5 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white font-black text-xs uppercase tracking-wider shadow-md flex items-center space-x-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition-all"
            title={`Cetak Raport Tahfidz seluruh siswa di ${resolvedClassForBatch}`}
          >
            <Users className="w-4 h-4 text-emerald-400" />
            <span>
              Cetak 1 Kelas ({resolvedClassForBatch || '-'} • {classBatchStudents.length})
            </span>
          </button>

          <button
            type="button"
            onClick={handlePrintAllStudents}
            disabled={sortedAccessibleStudents.length === 0}
            className="px-3.5 py-2.5 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white font-black text-xs uppercase tracking-wider shadow-md flex items-center space-x-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition-all"
            title="Cetak Raport Tahfidz untuk seluruh siswa di semua kelas"
          >
            <Printer className="w-4 h-4" />
            <span>Cetak Semua Siswa ({sortedAccessibleStudents.length})</span>
          </button>

          {checkedStudentIds.length > 0 && (
            <button
              type="button"
              onClick={handlePrintCheckedStudents}
              className="px-3.5 py-2.5 rounded-2xl bg-amber-500 hover:bg-amber-600 text-white font-black text-xs uppercase tracking-wider shadow-md flex items-center space-x-1.5 cursor-pointer transition-all"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Cetak Tercentang ({checkedStudentIds.length})</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setIsTtdModalOpen(true)}
            className={`px-3.5 py-2.5 rounded-2xl border font-black text-xs uppercase tracking-wider flex items-center space-x-1.5 cursor-pointer transition-colors ${
              config.customSignatureUrl || config.customStampUrl || config.customGuruSignatureUrl
                ? 'bg-teal-50 hover:bg-teal-100 text-teal-800 border-teal-300'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200'
            }`}
            title="Upload TTD Kepala Sekolah, Stempel Madrasah & TTD Guru Tahfidz"
          >
            <Stamp className="w-4 h-4" />
            <span>TTD &amp; Stempel</span>
          </button>

          <button
            type="button"
            onClick={() => setShowSettingsDrawer((v) => !v)}
            className={`px-3.5 py-2.5 rounded-2xl border font-black text-xs uppercase tracking-wider flex items-center space-x-1.5 cursor-pointer transition-colors ${
              showSettingsDrawer
                ? 'bg-emerald-50 text-emerald-800 border-emerald-400'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200'
            }`}
          >
            <Settings2 className="w-4 h-4" />
            <span>Pengaturan &amp; Surah</span>
          </button>
        </div>
      </div>

      {cloudNotice && (
        <div
          role="alert"
          className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-900 flex items-center justify-between gap-3"
        >
          <span>{cloudNotice}</span>
          <button
            type="button"
            onClick={() => setCloudNotice(null)}
            className="text-amber-800 hover:text-amber-950 font-bold shrink-0 cursor-pointer"
          >
            Tutup
          </button>
        </div>
      )}

      {/* Collapsible Configuration Panel */}
      {showSettingsDrawer && (
        <div className="bg-white rounded-3xl border border-emerald-200 p-5 shadow-xs space-y-4 animate-in fade-in">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-sm font-black uppercase tracking-wider text-slate-900">
                Pengaturan Format Raport, Guru Tahfidz &amp; Daftar Surah
              </h3>
              <p className="text-xs text-slate-500 font-medium">
                Perubahan otomatis tersimpan ke database dan langsung terlihat pada pratinjau cetak.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleOpenSurahEditor}
                className="px-3 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 font-black text-xs uppercase tracking-wider flex items-center space-x-1.5 cursor-pointer"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Ubah Daftar Surah ({config.surahList.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setShowSettingsDrawer(false)}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs font-bold text-slate-700">
            <div>
              <label className="block uppercase tracking-wider text-[11px] mb-1">
                Tahun Ajaran di Judul
              </label>
              <input
                type="text"
                value={config.academicYear}
                onChange={(e) =>
                  persistConfig({ ...config, academicYear: e.target.value, updatedAt: Date.now() })
                }
                placeholder="2025/2026"
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-900"
              />
            </div>

            <div>
              <label className="block uppercase tracking-wider text-[11px] mb-1">Semester</label>
              <select
                value={config.semesterKey}
                onChange={(e) =>
                  persistConfig({
                    ...config,
                    semesterKey: e.target.value as 'GANJIL' | 'GENAP',
                    updatedAt: Date.now(),
                  })
                }
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-900 cursor-pointer"
              >
                <option value="GANJIL">I (SATU)/GANJIL</option>
                <option value="GENAP">II (DUA)/GENAP</option>
              </select>
            </div>

            <div>
              <label className="block uppercase tracking-wider text-[11px] mb-1">
                Kota &amp; Tanggal TTD
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                <input
                  type="text"
                  value={config.printCity}
                  onChange={(e) =>
                    persistConfig({ ...config, printCity: e.target.value, updatedAt: Date.now() })
                  }
                  placeholder="Rowosari"
                  className="w-full px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-900"
                />
                <input
                  type="text"
                  value={config.printDate}
                  onChange={(e) =>
                    persistConfig({ ...config, printDate: e.target.value, updatedAt: Date.now() })
                  }
                  placeholder="20 Juni 2026"
                  className="w-full px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-900"
                />
              </div>
            </div>

            <div>
              <label className="block uppercase tracking-wider text-[11px] mb-1">
                Guru Tahfidz Default
              </label>
              <input
                type="text"
                value={config.defaultTeacherName}
                onChange={(e) =>
                  persistConfig({
                    ...config,
                    defaultTeacherName: e.target.value,
                    updatedAt: Date.now(),
                  })
                }
                placeholder="ANIS MUSTOFIYAH"
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-900"
              />
            </div>

            <div>
              <label className="block uppercase tracking-wider text-[11px] mb-1">
                Guru Tahfidz Khusus {resolvedClassForBatch || 'Kelas Ini'}
              </label>
              <input
                type="text"
                value={config.classTeachers?.[resolvedClassForBatch] || ''}
                onChange={(e) =>
                  persistConfig({
                    ...config,
                    classTeachers: {
                      ...(config.classTeachers || {}),
                      [resolvedClassForBatch]: e.target.value,
                    },
                    updatedAt: Date.now(),
                  })
                }
                placeholder={`Ikuti Default (${config.defaultTeacherName})`}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-900"
              />
            </div>

            <div>
              <label className="block uppercase tracking-wider text-[11px] mb-1">
                Format Nama Kelas
              </label>
              <select
                value={config.classFormat}
                onChange={(e) =>
                  persistConfig({
                    ...config,
                    classFormat: e.target.value as 'roman' | 'rombel',
                    updatedAt: Date.now(),
                  })
                }
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-900 cursor-pointer"
              >
                <option value="roman">Romawi (Contoh: I (Satu))</option>
                <option value="rombel">Nama Rombel (Contoh: Kelas 1A)</option>
              </select>
            </div>

            <div>
              <label className="block uppercase tracking-wider text-[11px] mb-1">
                Ukuran Kertas Cetak
              </label>
              <select
                value={config.paperSize}
                onChange={(e) =>
                  persistConfig({
                    ...config,
                    paperSize: e.target.value as 'F4' | 'A4',
                    updatedAt: Date.now(),
                  })
                }
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-900 cursor-pointer"
              >
                <option value="F4">F4 / Folio (215 × 330 mm)</option>
                <option value="A4">A4 Portrait (210 × 297 mm)</option>
              </select>
            </div>

            <div className="flex flex-col justify-end space-y-2 pb-0.5">
              <label className="flex items-center space-x-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={stampVisible}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    persistConfig({
                      ...config,
                      showStamp: checked,
                      showStampAndSign: checked || signVisible,
                      updatedAt: Date.now(),
                    });
                  }}
                  className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                />
                <span>Tampilkan Stempel Madrasah</span>
              </label>
              <label className="flex items-center space-x-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={signVisible}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    persistConfig({
                      ...config,
                      showSignature: checked,
                      showStampAndSign: stampVisible || checked,
                      updatedAt: Date.now(),
                    });
                  }}
                  className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                />
                <span>Tampilkan TTD Kepala Sekolah</span>
              </label>
              <label className="flex items-center space-x-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={guruSignVisible}
                  onChange={(e) =>
                    persistConfig({
                      ...config,
                      showGuruSignature: e.target.checked,
                      updatedAt: Date.now(),
                    })
                  }
                  className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                />
                <span>Tampilkan TTD Guru Tahfidz</span>
              </label>
              <label className="flex items-center space-x-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.showWatermark}
                  onChange={(e) =>
                    persistConfig({
                      ...config,
                      showWatermark: e.target.checked,
                      updatedAt: Date.now(),
                    })
                  }
                  className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                />
                <span>Watermark Logo di Tengah Tabel</span>
              </label>
            </div>
          </div>

          {/* Quick Upload Bar for TTD Kepala, Stempel & TTD Guru Tahfidz */}
          <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center space-x-2.5">
              <div className="p-2 rounded-xl bg-teal-50 text-teal-700 border border-teal-200">
                <PenTool className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xs font-black text-slate-900 uppercase">
                  TTD Kepala, Stempel &amp; TTD Guru Tahfidz
                </div>
                <div className="text-[11px] text-slate-500 font-medium">
                  {config.customSignatureUrl ? 'TTD Kepala Custom' : 'TTD Kepala Default'} •{' '}
                  {config.customStampUrl ? 'Stempel Custom' : 'Stempel Default'} •{' '}
                  {config.customGuruSignatureUrl ? 'TTD Guru Tahfidz Terpasang' : 'TTD Guru Kosong'}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setIsTtdModalOpen(true)}
              className="px-3.5 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-black text-xs uppercase tracking-wider flex items-center space-x-1.5 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Upload &amp; Atur TTD / Stempel</span>
            </button>
          </div>
        </div>
      )}

      {/* Main Split Workspace: Left Student List & Right Preview / Input */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT COLUMN: Class Filter + Student Selector */}
        <div className="lg:col-span-4 bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden flex flex-col">
          <div className="p-4 border-b border-slate-100 space-y-3 bg-slate-50/70">
            <div className="flex items-center justify-between">
              <span className="text-xs font-black uppercase tracking-wider text-slate-700 flex items-center space-x-1.5">
                <Filter className="w-3.5 h-3.5 text-emerald-600" />
                <span>Pilih Kelas &amp; Siswa</span>
              </span>
              <span className="text-[11px] font-bold text-slate-500">
                {filteredStudents.length} Siswa
              </span>
            </div>

            <select
              value={selectedClassFilter}
              disabled={isGuru && accessibleClasses.length <= 1}
              onChange={(e) => setSelectedClassFilter(e.target.value)}
              className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-2xl text-xs font-black text-slate-900 focus:outline-hidden focus:border-emerald-600 cursor-pointer disabled:bg-slate-100"
            >
              {(!isGuru || accessibleClasses.length > 1) && (
                <option value="all">Semua Kelas ({sortedAccessibleStudents.length} Siswa)</option>
              )}
              {accessibleClasses.map((cls) => {
                const count = sortedAccessibleStudents.filter((s) => s.className === cls.name).length;
                return (
                  <option key={cls.id} value={cls.name}>
                    {cls.name} ({count} Siswa)
                  </option>
                );
              })}
            </select>

            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari Nama, NIS, No. Absen..."
                className="w-full pl-9 pr-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-900 placeholder:text-slate-400 focus:outline-hidden focus:border-emerald-600"
              />
            </div>

            <div className="flex items-center justify-between text-[11px]">
              <button
                type="button"
                onClick={handleToggleSelectAllFiltered}
                className="font-black text-emerald-700 hover:underline uppercase cursor-pointer"
              >
                {filteredStudents.length > 0 &&
                filteredStudents.every((s) => checkedStudentIds.includes(s.id))
                  ? 'Batal Centang Kelas Ini'
                  : 'Centang Semua Ditampilkan'}
              </button>
              {checkedStudentIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => setCheckedStudentIds([])}
                  className="font-bold text-slate-400 hover:text-rose-600 cursor-pointer"
                >
                  Reset ({checkedStudentIds.length})
                </button>
              )}
            </div>
          </div>

          <div className="divide-y divide-slate-100 max-h-[620px] overflow-y-auto">
            {filteredStudents.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400 font-semibold">
                Tidak ada siswa yang sesuai filter.
              </div>
            ) : (
              filteredStudents.map((student) => {
                const isSelected = activeStudent?.id === student.id;
                const isChecked = checkedStudentIds.includes(student.id);
                const info = getStudentEntries(student);
                return (
                  <div
                    key={student.id}
                    onClick={() => setSelectedStudentId(student.id)}
                    className={`px-3.5 py-2.5 flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-emerald-50 border-l-4 border-l-emerald-600'
                        : 'hover:bg-slate-50 border-l-4 border-l-transparent'
                    }`}
                  >
                    <div className="flex items-center space-x-2.5 min-w-0">
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onClick={(e) => e.stopPropagation()}
                        onChange={() => toggleCheckStudent(student.id)}
                        className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer shrink-0"
                      />
                      <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-mono font-bold text-[10px] shrink-0">
                        {info.absentNumber}
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-black text-slate-900 uppercase truncate">
                          {student.name}
                        </div>
                        <div className="text-[10px] text-slate-500 font-medium flex items-center space-x-1.5">
                          <span>{student.className}</span>
                          <span>&bull;</span>
                          <span
                            className={
                              info.filledCount > 0 ? 'text-emerald-700 font-bold' : 'text-slate-400'
                            }
                          >
                            {info.filledCount > 0
                              ? `${info.filledCount}/${info.items.length} surah terisi`
                              : 'Blangko Kosong'}
                          </span>
                          {info.extraCount > 0 && (
                            <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 font-black text-[9px] border border-indigo-200">
                              +{info.extraCount} baris
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        printHtmlDocument(buildTahfidzPagesHtml([student]));
                      }}
                      title={`Cetak langsung ${student.name}`}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-emerald-700 hover:bg-emerald-100 cursor-pointer shrink-0"
                    >
                      <Printer className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* RIGHT COLUMN: Live Print Preview + Input Nilai */}
        <div className="lg:col-span-8 space-y-4">
          {/* Sub-Tabs & PDF Export Controls */}
          <div className="bg-white rounded-3xl border border-slate-200 p-3.5 shadow-xs flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center bg-slate-100 p-1 rounded-2xl border border-slate-200">
              <button
                type="button"
                onClick={() => setRightTab('preview')}
                className={`px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider cursor-pointer transition-all ${
                  rightTab === 'preview'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Pratinjau Raport
              </button>
              <button
                type="button"
                onClick={() => setRightTab('input')}
                className={`px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider cursor-pointer transition-all ${
                  rightTab === 'input'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Input Nilai &amp; Hafalan
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={isGeneratingPdf || !activeStudent}
                onClick={() => handleDownloadPdf('single')}
                className="px-3 py-2 rounded-xl bg-teal-50 hover:bg-teal-100 text-teal-800 border border-teal-300 font-black text-[11px] uppercase tracking-wider flex items-center space-x-1.5 cursor-pointer disabled:opacity-40"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{isGeneratingPdf ? 'Membuat PDF...' : 'PDF Satuan'}</span>
              </button>
              <button
                type="button"
                disabled={isGeneratingPdf || classBatchStudents.length === 0}
                onClick={() => handleDownloadPdf('class')}
                className="px-3 py-2 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-300 font-black text-[11px] uppercase tracking-wider flex items-center space-x-1.5 cursor-pointer disabled:opacity-40"
              >
                <Download className="w-3.5 h-3.5" />
                <span>PDF 1 Kelas</span>
              </button>
              <button
                type="button"
                disabled={isGeneratingPdf || sortedAccessibleStudents.length === 0}
                onClick={() => handleDownloadPdf('all')}
                className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 font-black text-[11px] uppercase tracking-wider flex items-center space-x-1.5 cursor-pointer disabled:opacity-40"
              >
                <Download className="w-3.5 h-3.5" />
                <span>PDF Semua</span>
              </button>
            </div>
          </div>

          {!activeStudent || !activeStudentData ? (
            <div className="bg-white rounded-3xl border border-slate-200 p-12 text-center text-sm font-bold text-slate-400">
              Pilih siswa di panel sebelah kiri untuk menampilkan atau mengisi Raport Tahfidz.
            </div>
          ) : rightTab === 'preview' ? (
            /* LIVE WYSIWYG RAPORT TAHFIDZ PREVIEW */
            <div className="space-y-3">
              {/* Bar Info Ukuran Kertas & Tambah Baris Khusus Anak Ini */}
              <div className="bg-white rounded-2xl border border-slate-200 px-4 py-2.5 shadow-xs flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 font-black uppercase text-[10px]">
                    {config.paperSize === 'A4' ? 'A4 Portrait • Pas 1 Halaman' : 'F4 / Folio • Pas 1 Halaman'}
                  </span>
                  <span className="font-bold text-slate-700">
                    {activeStudent.name} &bull; {activeStudentData.items.length} Baris
                    {activeStudentData.extraCount > 0
                      ? ` (+${activeStudentData.extraCount} baris tambahan)`
                      : ''}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleAddCustomRowsToStudent(1)}
                    className="px-2.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-[11px] uppercase flex items-center space-x-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>+1 Baris Anak Ini</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAddCustomRowsToStudent(3)}
                    className="px-2.5 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 font-black text-[11px] uppercase cursor-pointer"
                  >
                    +3 Baris
                  </button>
                  <button
                    type="button"
                    onClick={() => setRightTab('input')}
                    className="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-[11px] cursor-pointer"
                  >
                    Isi / Hapus Baris
                  </button>
                </div>
              </div>

              <div className="bg-slate-200/70 rounded-3xl border border-slate-300 p-3 sm:p-6 overflow-x-auto flex justify-center">
                <div
                  className="bg-white shadow-xl border border-slate-300 text-black w-full max-w-[740px] p-5 sm:p-6 flex flex-col justify-between"
                  style={{
                    fontFamily: "'Times New Roman', Times, serif",
                    minHeight: config.paperSize === 'F4' ? '1130px' : '1040px',
                  }}
                >
                  <div className="flex-1 flex flex-col min-h-0">
                  {/* Official Kop */}
                  <div
                    dangerouslySetInnerHTML={{
                      __html: buildOfficialKopHtml(origin, { compact: true }),
                    }}
                  />

                  {/* Title */}
                  <div className="text-center font-extrabold text-[12px] uppercase tracking-wide mt-1 mb-2">
                    LAPORAN PROGRAM TAHFIDZ AL-QUR’AN{' '}
                    {(settings.schoolName || 'MI ISLAMIYAH ROWOSARI').toUpperCase()} T.A{' '}
                    {config.academicYear}
                  </div>

                  {/* Student Meta */}
                  <table className="w-full text-[10.5px] font-bold mb-1 border-collapse">
                    <tbody>
                      <tr>
                        <td className="w-14 py-0.5">Nama</td>
                        <td className="w-3 text-center">:</td>
                        <td className="w-[46%] uppercase">{activeStudent.name}</td>
                        <td className="w-20 py-0.5">No. Absen</td>
                        <td className="w-3 text-center">:</td>
                        <td>{activeStudentData.absentNumber}</td>
                      </tr>
                      <tr>
                        <td className="py-0.5">Kelas</td>
                        <td className="text-center">:</td>
                        <td>
                          {formatClassDisplay(
                            activeStudent.className,
                            accessibleClasses,
                            config.classFormat
                          )}
                        </td>
                        <td className="py-0.5">Semester</td>
                        <td className="text-center">:</td>
                        <td>
                          {config.semesterKey === 'GANJIL'
                            ? 'I (SATU)/GANJIL'
                            : 'II (DUA)/GENAP'}
                        </td>
                      </tr>
                    </tbody>
                  </table>

                  {/* Table with Centered Watermark */}
                  <div className="relative w-full mt-1 flex-1 flex flex-col min-h-0">
                    {config.showWatermark && (
                      <img
                        src={MI_LOGO_PATH}
                        alt="Watermark MI Islamiyah Rowosari"
                        className="pointer-events-none select-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[265px] h-[265px] object-contain opacity-[0.16] z-0"
                      />
                    )}
                    <table className="relative z-10 w-full h-full flex-1 border-collapse bg-transparent">
                      <thead>
                        <tr className="h-6">
                          <th className="border-[1.5px] border-black py-1 px-1.5 text-[9.5px] font-extrabold text-center w-9">
                            NO
                          </th>
                          <th className="border-[1.5px] border-black py-1 px-2 text-[9.5px] font-extrabold text-center w-[36%]">
                            NAMA SURAH
                          </th>
                          <th className="border-[1.5px] border-black py-1 px-2 text-[9.5px] font-extrabold text-center w-[30%]">
                            KETERANGAN HAFALAN
                          </th>
                          <th className="border-[1.5px] border-black py-1 px-2 text-[9.5px] font-extrabold text-center">
                            PENILAIAN (SB/B/C/K)
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {activeStudentData.items.map((item) => {
                          const previewRowMetrics = getTahfidzRowMetrics(
                            activeStudentData.items.length,
                            config.paperSize === 'F4'
                          );
                          return (
                            <tr key={item.no}>
                              <td
                                style={{
                                  padding: previewRowMetrics.rowPadding,
                                  fontSize: previewRowMetrics.rowFontSize,
                                  lineHeight: previewRowMetrics.rowLineHeight,
                                }}
                                className="border border-black text-center font-semibold"
                              >
                                {item.no}
                              </td>
                              <td
                                style={{
                                  padding: previewRowMetrics.rowPadding,
                                  fontSize: previewRowMetrics.rowFontSize,
                                  lineHeight: previewRowMetrics.rowLineHeight,
                                }}
                                className="border border-black font-bold uppercase"
                              >
                                {item.surahName || '\u00A0'}
                              </td>
                              <td
                                style={{
                                  padding: previewRowMetrics.rowPadding,
                                  fontSize: previewRowMetrics.rowFontSize,
                                  lineHeight: previewRowMetrics.rowLineHeight,
                                }}
                                className="border border-black text-center font-semibold"
                              >
                                {item.keterangan || '\u00A0'}
                              </td>
                              <td
                                style={{
                                  padding: previewRowMetrics.rowPadding,
                                  fontSize: previewRowMetrics.rowFontSize,
                                  lineHeight: previewRowMetrics.rowLineHeight,
                                }}
                                className="border border-black text-center font-extrabold"
                              >
                                {item.grade || '\u00A0'}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                {/* 3-Column Footer Signatures & Keterangan */}
                <div className="flex flex-wrap sm:flex-nowrap justify-between items-start gap-4 mt-3 px-2 text-[11px] leading-snug">
                  <div className="w-full sm:w-[37%] relative">
                    <div>Mengetahui,</div>
                    <div>Kepala {settings.schoolName || 'MI Islamiyah Rowosari'}</div>
                    <div className="relative h-[52px]">
                      {stampVisible &&
                        (config.customStampUrl ? (
                          <img
                            src={config.customStampUrl}
                            alt="Stempel Madrasah"
                            style={{
                              left: `${stampX}px`,
                              top: `${stampY}px`,
                              width: `${stampSize}px`,
                              height: `${stampSize}px`,
                              mixBlendMode: 'multiply',
                            }}
                            className="pointer-events-none absolute opacity-[0.88] -rotate-6 object-contain z-[1]"
                          />
                        ) : (
                          <div
                            style={{
                              left: `${stampX}px`,
                              top: `${stampY}px`,
                              mixBlendMode: 'multiply',
                            }}
                            className="pointer-events-none absolute opacity-[0.88] -rotate-6 z-[1]"
                            dangerouslySetInnerHTML={{
                              __html: buildTahfidzStampSvgHtml('preview-stamp', stampSize),
                            }}
                          />
                        ))}
                      {signVisible &&
                        (config.customSignatureUrl ? (
                          <img
                            src={config.customSignatureUrl}
                            alt="TTD Kepala Sekolah"
                            style={{
                              left: `${signX}px`,
                              top: `${signY}px`,
                              height: `${Math.round((48 * signScale) / 100)}px`,
                              maxWidth: `${Math.round((130 * signScale) / 100)}px`,
                              mixBlendMode: 'multiply',
                            }}
                            className="pointer-events-none absolute object-contain z-[2]"
                          />
                        ) : (
                          <div
                            style={{
                              left: `${signX}px`,
                              top: `${signY}px`,
                              mixBlendMode: 'multiply',
                            }}
                            className="pointer-events-none absolute z-[2]"
                            dangerouslySetInnerHTML={{
                              __html: buildTahfidzSignatureSvgHtml(signScale),
                            }}
                          />
                        ))}
                    </div>
                    <div className="font-extrabold underline uppercase relative z-[3]">
                      {(settings.headmaster || 'MUHAMAD MANSYUR, S.Pd').toUpperCase()}
                    </div>
                    <div className="font-bold text-[11px]">
                      NIP : {settings.headmasterNip || '198106172007101001'}
                    </div>
                  </div>

                  <div className="w-full sm:w-[27%] sm:pl-2">
                    <div className="font-bold mb-0.5 text-[11px]">Keterangan :</div>
                    <table className="text-[11px] border-collapse">
                      <tbody>
                        <tr>
                          <td className="pr-1.5">- SB</td>
                          <td>: Sangat Baik</td>
                        </tr>
                        <tr>
                          <td className="pr-1.5">- B</td>
                          <td>: Baik</td>
                        </tr>
                        <tr>
                          <td className="pr-1.5">- C</td>
                          <td>: Cukup</td>
                        </tr>
                        <tr>
                          <td className="pr-1.5">- K</td>
                          <td>: Kurang</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>

                  <div className="w-full sm:w-[30%] sm:pl-3">
                    <div>
                      {config.printCity || 'Rowosari'}, {config.printDate || '20 Juni 2026'}
                    </div>
                    <div>Guru Tahfidz</div>
                    <div className="relative h-[52px]">
                      {guruSignVisible && config.customGuruSignatureUrl && (
                        <img
                          src={config.customGuruSignatureUrl}
                          alt="TTD Guru Tahfidz"
                          style={{
                            left: `${guruSignX}px`,
                            top: `${guruSignY}px`,
                            height: `${Math.round((48 * guruSignScale) / 100)}px`,
                            maxWidth: `${Math.round((130 * guruSignScale) / 100)}px`,
                            mixBlendMode: 'multiply',
                          }}
                          className="pointer-events-none absolute object-contain z-[2]"
                        />
                      )}
                    </div>
                    <div className="font-extrabold underline uppercase relative z-[3]">
                      {getTahfidzTeacherForClass(activeStudent.className).toUpperCase()}
                    </div>
                  </div>
                </div>
              </div>
              </div>
              </div>
            </div>
          ) : (
            /* INPUT NILAI & KETERANGAN HAFALAN TAB */
            <div className="bg-white rounded-3xl border border-slate-200 p-5 shadow-xs space-y-4">
              {/* Student Meta + Save Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
                <div>
                  <h3 className="text-base font-black text-slate-900 uppercase">
                    {activeStudent.name}
                  </h3>
                  <p className="text-xs text-slate-500 font-semibold">
                    {activeStudent.className} &bull; NIS: {activeStudent.nis}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center space-x-1.5 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs">
                    <span className="font-bold text-slate-500">No. Absen:</span>
                    <input
                      type="text"
                      value={activeStudentData.absentNumber}
                      onChange={(e) =>
                        updateStudentRecord(activeStudent, (prev) => ({
                          ...prev,
                          absentNumber: e.target.value,
                        }))
                      }
                      className="w-14 bg-white border border-slate-200 rounded-lg px-2 py-0.5 text-center font-mono font-black text-slate-900"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={handleClearCurrentStudent}
                    className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-rose-50 text-slate-600 hover:text-rose-700 border border-slate-200 font-bold text-xs flex items-center space-x-1 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Kosongkan</span>
                  </button>

                  <button
                    type="button"
                    disabled={isSavingRecord}
                    onClick={handleSaveCurrentStudent}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs uppercase tracking-wider shadow-xs flex items-center space-x-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{isSavingRecord ? 'Menyimpan...' : 'Simpan Data'}</span>
                  </button>
                </div>
              </div>

              {/* Bulk Range Quick Fill */}
              <div className="p-3.5 rounded-2xl bg-emerald-50/70 border border-emerald-200 space-y-2.5 text-xs">
                <div className="font-black uppercase tracking-wider text-emerald-800 flex items-center space-x-1.5">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Isi Cepat Rentang Surah</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 items-end">
                  <div>
                    <label className="block text-[10px] font-black text-slate-600 uppercase mb-1">
                      Dari No.
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={activeStudentData.items.length}
                      value={bulkFromNo}
                      onChange={(e) => setBulkFromNo(Number(e.target.value) || 1)}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-xl font-bold text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-black text-slate-600 uppercase mb-1">
                      Sampai No.
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={activeStudentData.items.length}
                      value={bulkToNo}
                      onChange={(e) => setBulkToNo(Number(e.target.value) || 1)}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-xl font-bold text-slate-900"
                    />
                  </div>
                  <div className="col-span-2">
                    <label className="block text-[10px] font-black text-slate-600 uppercase mb-1">
                      Keterangan Hafalan
                    </label>
                    <select
                      value={bulkKeterangan}
                      onChange={(e) => setBulkKeterangan(e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-xl font-bold text-slate-900 cursor-pointer"
                    >
                      {KETERANGAN_PRESETS.map((k) => (
                        <option key={k || 'empty'} value={k}>
                          {k || '-- Kosongkan --'}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-black text-slate-600 uppercase mb-1">
                      Penilaian
                    </label>
                    <select
                      value={bulkGrade}
                      onChange={(e) => setBulkGrade(e.target.value as TahfidzGrade)}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-xl font-bold text-slate-900 cursor-pointer"
                    >
                      {GRADE_OPTIONS.map((g) => (
                        <option key={g.value || 'empty'} value={g.value}>
                          {g.value || '-'}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex gap-1.5 col-span-2 sm:col-span-1">
                    <button
                      type="button"
                      onClick={handleApplyBulkRangeToStudent}
                      className="w-full py-1.5 px-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black uppercase text-[10px] cursor-pointer"
                      title="Terapkan rentang ke siswa ini"
                    >
                      Isi Siswa
                    </button>
                  </div>
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleApplyBulkRangeToClass}
                    className="text-[11px] font-black text-emerald-800 hover:underline cursor-pointer"
                  >
                    Terapkan rentang No. {bulkFromNo}–{bulkToNo} ke seluruh siswa {resolvedClassForBatch} →
                  </button>
                </div>
              </div>

              {/* Per-Student Extra Row Builder */}
              <div className="p-3.5 rounded-2xl bg-indigo-50/70 border border-indigo-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
                <div>
                  <div className="font-black uppercase tracking-wider text-indigo-900">
                    Tambah Baris Kolom Khusus: {activeStudent.name}
                  </div>
                  <div className="text-[11px] text-indigo-700 font-medium">
                    Baris tambahan hanya muncul di raport anak ini ({activeStudentData.items.length}/80 baris) dan otomatis menyesuaikan tinggi agar tetap pas 1 halaman A4.
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  <input
                    type="text"
                    value={newRowSurahName}
                    onChange={(e) => setNewRowSurahName(e.target.value)}
                    placeholder="Nama Surah/Juz (opsional)..."
                    className="px-2.5 py-1.5 bg-white border border-indigo-200 rounded-xl text-xs font-bold text-slate-900 placeholder:text-slate-400 w-44"
                  />
                  <button
                    type="button"
                    onClick={() => handleAddCustomRowsToStudent(1, newRowSurahName)}
                    className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-black uppercase text-[11px] flex items-center space-x-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>+1 Baris</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAddCustomRowsToStudent(3)}
                    className="px-2.5 py-1.5 rounded-xl bg-white hover:bg-indigo-100 text-indigo-700 border border-indigo-300 font-black uppercase text-[11px] cursor-pointer"
                  >
                    +3 Baris Kosong
                  </button>
                </div>
              </div>

              {/* Batch Delete & Reset Actions Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2.5 bg-slate-50 border border-slate-200 rounded-2xl px-4 py-2.5 text-xs">
                <div className="flex items-center gap-2">
                  {selectedRowIds.length > 0 ? (
                    <button
                      type="button"
                      onClick={handleDeleteSelectedRows}
                      className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-black text-xs uppercase tracking-wider flex items-center space-x-1.5 cursor-pointer shadow-xs"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Hapus Terpilih ({selectedRowIds.length})</span>
                    </button>
                  ) : (
                    <span className="font-bold text-slate-500 text-[11px]">
                      Centang beberapa baris pada tabel di bawah untuk menghapus sekaligus.
                    </span>
                  )}
                  {selectedRowIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectedRowIds([])}
                      className="text-slate-500 hover:text-slate-800 font-bold text-[11px] underline cursor-pointer"
                    >
                      Batalkan Pilihan
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-bold text-slate-600">
                    Daftar Surah: {activeStudentData.hasCustomSurahList ? 'Kustom Siswa Ini' : 'Bawaan Global'}
                  </span>
                  {activeStudentData.hasCustomSurahList && (
                    <button
                      type="button"
                      onClick={handleResetStudentToDefaultSurahList}
                      className="px-2.5 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300 font-bold text-[11px] flex items-center space-x-1 cursor-pointer"
                      title="Kembalikan daftar surah siswa ini ke daftar bawaan global"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Kembalikan ke Daftar Bawaan</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Editable Table of Surahs */}
              <div className="border border-slate-200 rounded-2xl overflow-hidden max-h-[520px] overflow-y-auto">
                <table className="w-full text-xs border-collapse">
                  <thead className="bg-slate-100 sticky top-0 z-10 border-b border-slate-200">
                    <tr className="text-[11px] font-black uppercase tracking-wider text-slate-700">
                      <th className="py-2.5 px-2.5 w-10 text-center">
                        <input
                          ref={headerCheckboxRef}
                          type="checkbox"
                          checked={isAllRowsSelected}
                          onChange={handleToggleSelectAllRows}
                          className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                          title="Pilih semua baris"
                        />
                      </th>
                      <th className="py-2.5 px-2 w-10 text-center">No</th>
                      <th className="py-2.5 px-3 text-left">Nama Surah / Juz (Bisa Diubah Per Siswa)</th>
                      <th className="py-2.5 px-3 text-left">Keterangan Hafalan</th>
                      <th className="py-2.5 px-3 text-center w-48">Penilaian (SB/B/C/K)</th>
                      <th className="py-2.5 px-3 text-center w-32">Aksi Baris</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {activeStudentData.items.map((item, index) => {
                      const isSelected = selectedRowIds.includes(item.rowId!);
                      return (
                        <tr
                          key={item.rowId || index}
                          className={
                            isSelected
                              ? 'bg-emerald-50/60 hover:bg-emerald-50/90'
                              : item.isCustom
                              ? 'bg-indigo-50/30 hover:bg-indigo-50/60'
                              : 'hover:bg-slate-50/70'
                          }
                        >
                          <td className="py-2 px-2.5 text-center">
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => handleToggleSelectRow(item.rowId!)}
                              className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                            />
                          </td>
                          <td className="py-2 px-2 text-center font-mono font-bold text-slate-500">
                            {item.no}
                          </td>
                          <td className="py-2 px-3 font-black text-slate-900 uppercase">
                            <div className="flex items-center gap-1.5">
                              <input
                                type="text"
                                value={item.surahName}
                                onChange={(e) => handleUpdateSurahName(item.rowId!, e.target.value)}
                                placeholder="Nama Surah / Juz..."
                                className="w-full px-2.5 py-1 bg-white border border-slate-300 rounded-lg text-xs font-black uppercase text-slate-900 focus:outline-hidden focus:border-emerald-600 shadow-xs"
                              />
                            </div>
                          </td>
                          <td className="py-1.5 px-3">
                            <input
                              type="text"
                              list="tahfidz-ket-suggestions"
                              value={item.keterangan}
                              onChange={(e) => {
                                const val = e.target.value;
                                updateStudentRecord(activeStudent, (prev) => ({
                                  ...prev,
                                  items: prev.items.map((it) =>
                                    it.rowId === item.rowId ? { ...it, keterangan: val } : it
                                  ),
                                }));
                              }}
                              placeholder="Kosong / ketik Hafal, Lancar..."
                              className="w-full px-2.5 py-1.5 bg-slate-50 focus:bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-900 focus:outline-hidden focus:border-emerald-500"
                            />
                          </td>
                          <td className="py-1.5 px-3">
                            <div className="flex items-center justify-center gap-1">
                              {(['SB', 'B', 'C', 'K'] as const).map((g) => {
                                const isGradeSelected = item.grade === g;
                                return (
                                  <button
                                    key={g}
                                    type="button"
                                    onClick={() => {
                                      const nextGrade: TahfidzGrade = isGradeSelected ? '' : g;
                                      updateStudentRecord(activeStudent, (prev) => ({
                                        ...prev,
                                        items: prev.items.map((it) =>
                                          it.rowId === item.rowId ? { ...it, grade: nextGrade } : it
                                        ),
                                      }));
                                    }}
                                    className={`px-2 py-1 rounded-lg font-black text-[11px] border cursor-pointer transition-colors ${
                                      isGradeSelected
                                        ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                                        : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-200'
                                    }`}
                                  >
                                    {g}
                                  </button>
                                );
                              })}
                            </div>
                          </td>
                          <td className="py-1.5 px-3 text-center">
                            <div className="flex items-center justify-center gap-0.5">
                              <button
                                type="button"
                                disabled={index === 0}
                                onClick={() => handleMoveRowUp(index)}
                                title="Pindah ke atas"
                                className="p-1 rounded bg-slate-100 hover:bg-slate-200 disabled:opacity-30 text-slate-700 cursor-pointer"
                              >
                                <ChevronUp className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={index === activeStudentData.items.length - 1}
                                onClick={() => handleMoveRowDown(index)}
                                title="Pindah ke bawah"
                                className="p-1 rounded bg-slate-100 hover:bg-slate-200 disabled:opacity-30 text-slate-700 cursor-pointer"
                              >
                                <ChevronDown className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleInsertRowBelow(index)}
                                title="Sisip 1 baris di bawah"
                                className="p-1 rounded bg-indigo-50 hover:bg-indigo-100 text-indigo-700 cursor-pointer"
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteSingleRow(item.rowId!, item.surahName)}
                                title="Hapus baris ini"
                                className="p-1 rounded bg-rose-50 hover:bg-rose-100 text-rose-600 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                <datalist id="tahfidz-ket-suggestions">
                  {KETERANGAN_PRESETS.filter(Boolean).map((k) => (
                    <option key={k} value={k} />
                  ))}
                </datalist>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Modal Upload & Atur Posisi TTD Kepala Sekolah, Stempel & TTD Guru Tahfidz */}
      {isTtdModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsTtdModalOpen(false);
          }}
        >
          <div className="bg-white rounded-3xl shadow-2xl max-w-5xl w-full max-h-[90vh] overflow-y-auto border border-slate-200">
            <div className="bg-gradient-to-br from-emerald-800 to-slate-900 p-5 text-white flex items-center justify-between sticky top-0 z-10">
              <div>
                <span className="text-[10px] font-black text-emerald-300 uppercase tracking-widest">
                  Otentikasi Raport Tahfidz
                </span>
                <h3 className="text-lg font-black uppercase tracking-tight">
                  Upload TTD Kepala, Stempel Madrasah &amp; TTD Guru Tahfidz
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsTtdModalOpen(false)}
                className="p-1.5 rounded-xl hover:bg-white/10 text-emerald-200 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-5 text-xs">
              <p className="text-slate-600 font-medium bg-emerald-50 border border-emerald-200 rounded-2xl p-3">
                Upload foto/scan <strong>Tanda Tangan Kepala Sekolah</strong>,{' '}
                <strong>Stempel Madrasah</strong>, dan{' '}
                <strong>Tanda Tangan Guru Tahfidz</strong> (PNG transparan atau JPG kertas putih). Latar putih otomatis menyatu transparan (multiply) agar persis seperti cap dan tanda tangan asli di raport.
              </p>

              {/* Hidden file inputs */}
              <input
                ref={signInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  handleUploadStampOrSign('customSignatureUrl', f);
                  e.target.value = '';
                }}
              />
              <input
                ref={stampInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  handleUploadStampOrSign('customStampUrl', f);
                  e.target.value = '';
                }}
              />
              <input
                ref={guruSignInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  handleUploadStampOrSign('customGuruSignatureUrl', f);
                  e.target.value = '';
                }}
              />

              {/* Live Mini Footer Preview (Kepala & Guru Tahfidz) */}
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 flex flex-col items-center">
                <div className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-3">
                  Pratinjau Langsung Area TTD Kepala &amp; Guru Tahfidz
                </div>
                <div
                  className="bg-white border border-slate-300 rounded-xl px-6 sm:px-8 py-5 text-black shadow-xs w-full max-w-[600px] flex flex-wrap sm:flex-nowrap justify-between items-start gap-6"
                  style={{ fontFamily: "'Times New Roman', Times, serif" }}
                >
                  <div className="text-[11px] leading-snug min-w-[200px]">
                    <div>Mengetahui,</div>
                    <div>Kepala {settings.schoolName || 'MI Islamiyah Rowosari'}</div>
                    <div className="relative h-[54px]">
                      {stampVisible &&
                        (config.customStampUrl ? (
                          <img
                            src={config.customStampUrl}
                            alt="Stempel Preview"
                            style={{
                              left: `${stampX}px`,
                              top: `${stampY}px`,
                              width: `${stampSize}px`,
                              height: `${stampSize}px`,
                              mixBlendMode: 'multiply',
                            }}
                            className="pointer-events-none absolute opacity-[0.88] -rotate-6 object-contain z-[1]"
                          />
                        ) : (
                          <div
                            style={{
                              left: `${stampX}px`,
                              top: `${stampY}px`,
                              mixBlendMode: 'multiply',
                            }}
                            className="pointer-events-none absolute opacity-[0.88] -rotate-6 z-[1]"
                            dangerouslySetInnerHTML={{
                              __html: buildTahfidzStampSvgHtml('modal-preview-stamp', stampSize),
                            }}
                          />
                        ))}
                      {signVisible &&
                        (config.customSignatureUrl ? (
                          <img
                            src={config.customSignatureUrl}
                            alt="TTD Kepala Preview"
                            style={{
                              left: `${signX}px`,
                              top: `${signY}px`,
                              height: `${Math.round((48 * signScale) / 100)}px`,
                              maxWidth: `${Math.round((130 * signScale) / 100)}px`,
                              mixBlendMode: 'multiply',
                            }}
                            className="pointer-events-none absolute object-contain z-[2]"
                          />
                        ) : (
                          <div
                            style={{
                              left: `${signX}px`,
                              top: `${signY}px`,
                              mixBlendMode: 'multiply',
                            }}
                            className="pointer-events-none absolute z-[2]"
                            dangerouslySetInnerHTML={{
                              __html: buildTahfidzSignatureSvgHtml(signScale),
                            }}
                          />
                        ))}
                    </div>
                    <div className="font-extrabold underline uppercase relative z-[3]">
                      {(settings.headmaster || 'MUHAMAD MANSYUR, S.Pd').toUpperCase()}
                    </div>
                    <div className="font-bold text-[11px]">
                      NIP : {settings.headmasterNip || '198106172007101001'}
                    </div>
                  </div>

                  <div className="text-[11px] leading-snug min-w-[180px]">
                    <div>
                      {config.printCity || 'Rowosari'}, {config.printDate || '20 Juni 2026'}
                    </div>
                    <div>Guru Tahfidz</div>
                    <div className="relative h-[54px]">
                      {guruSignVisible && config.customGuruSignatureUrl && (
                        <img
                          src={config.customGuruSignatureUrl}
                          alt="TTD Guru Tahfidz Preview"
                          style={{
                            left: `${guruSignX}px`,
                            top: `${guruSignY}px`,
                            height: `${Math.round((48 * guruSignScale) / 100)}px`,
                            maxWidth: `${Math.round((130 * guruSignScale) / 100)}px`,
                            mixBlendMode: 'multiply',
                          }}
                          className="pointer-events-none absolute object-contain z-[2]"
                        />
                      )}
                    </div>
                    <div className="font-extrabold underline uppercase relative z-[3]">
                      {(
                        (activeStudent
                          ? getTahfidzTeacherForClass(activeStudent.className)
                          : config.defaultTeacherName) || 'ANIS MUSTOFIYAH'
                      ).toUpperCase()}
                    </div>
                  </div>
                </div>
              </div>

              {/* Three Cards: Headmaster Signature, School Stamp, Guru Tahfidz Signature */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                {/* Headmaster Signature Card */}
                <div className="rounded-2xl border border-slate-200 p-4 space-y-3 bg-white">
                  <div className="flex items-center justify-between">
                    <div className="font-black text-slate-900 uppercase flex items-center space-x-1.5">
                      <PenTool className="w-4 h-4 text-emerald-600" />
                      <span>TTD Kepala Sekolah</span>
                    </div>
                    <label className="flex items-center space-x-1.5 font-bold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={signVisible}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          persistConfig({
                            ...config,
                            showSignature: checked,
                            showStampAndSign: stampVisible || checked,
                            updatedAt: Date.now(),
                          });
                        }}
                        className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                      />
                      <span>Tampilkan</span>
                    </label>
                  </div>

                  <div className="h-24 rounded-xl bg-slate-50 border border-dashed border-slate-300 flex items-center justify-center p-2 overflow-hidden">
                    {config.customSignatureUrl ? (
                      <img
                        src={config.customSignatureUrl}
                        alt="TTD Kepala Tersimpan"
                        className="max-h-20 max-w-full object-contain"
                        style={{ mixBlendMode: 'multiply' }}
                      />
                    ) : (
                      <div
                        className="opacity-70"
                        dangerouslySetInnerHTML={{ __html: buildTahfidzSignatureSvgHtml(95) }}
                      />
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => signInputRef.current?.click()}
                      className="flex-1 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black uppercase text-[11px] flex items-center justify-center space-x-1.5 cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>Upload TTD Kepala</span>
                    </button>
                    {config.customSignatureUrl && (
                      <button
                        type="button"
                        onClick={() => handleResetStampOrSignImage('customSignatureUrl')}
                        className="px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold text-[11px] cursor-pointer"
                        title="Hapus dan kembalikan ke default"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  {/* Position & Scale Sliders */}
                  <div className="space-y-2 pt-2 border-t border-slate-100 text-[11px]">
                    <div>
                      <div className="flex justify-between font-bold text-slate-600 mb-0.5">
                        <span>Geser Kiri / Kanan (X)</span>
                        <span>{signX} px</span>
                      </div>
                      <input
                        type="range"
                        min={-40}
                        max={90}
                        value={signX}
                        onChange={(e) =>
                          persistConfig({
                            ...config,
                            signatureOffsetX: Number(e.target.value),
                            updatedAt: Date.now(),
                          })
                        }
                        className="w-full accent-emerald-600 cursor-pointer"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between font-bold text-slate-600 mb-0.5">
                        <span>Geser Atas / Bawah (Y)</span>
                        <span>{signY} px</span>
                      </div>
                      <input
                        type="range"
                        min={-30}
                        max={30}
                        value={signY}
                        onChange={(e) =>
                          persistConfig({
                            ...config,
                            signatureOffsetY: Number(e.target.value),
                            updatedAt: Date.now(),
                          })
                        }
                        className="w-full accent-emerald-600 cursor-pointer"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between font-bold text-slate-600 mb-0.5">
                        <span>Ukuran TTD (%)</span>
                        <span>{signScale}%</span>
                      </div>
                      <input
                        type="range"
                        min={50}
                        max={170}
                        value={signScale}
                        onChange={(e) =>
                          persistConfig({
                            ...config,
                            signatureScale: Number(e.target.value),
                            updatedAt: Date.now(),
                          })
                        }
                        className="w-full accent-emerald-600 cursor-pointer"
                      />
                    </div>
                  </div>
                </div>

                {/* School Stamp Card */}
                <div className="rounded-2xl border border-slate-200 p-4 space-y-3 bg-white">
                  <div className="flex items-center justify-between">
                    <div className="font-black text-slate-900 uppercase flex items-center space-x-1.5">
                      <Stamp className="w-4 h-4 text-blue-700" />
                      <span>Stempel Madrasah</span>
                    </div>
                    <label className="flex items-center space-x-1.5 font-bold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={stampVisible}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          persistConfig({
                            ...config,
                            showStamp: checked,
                            showStampAndSign: checked || signVisible,
                            updatedAt: Date.now(),
                          });
                        }}
                        className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                      />
                      <span>Tampilkan</span>
                    </label>
                  </div>

                  <div className="h-24 rounded-xl bg-slate-50 border border-dashed border-slate-300 flex items-center justify-center p-2 overflow-hidden">
                    {config.customStampUrl ? (
                      <img
                        src={config.customStampUrl}
                        alt="Stempel Tersimpan"
                        className="max-h-20 max-w-full object-contain"
                        style={{ mixBlendMode: 'multiply' }}
                      />
                    ) : (
                      <div
                        className="opacity-75"
                        dangerouslySetInnerHTML={{
                          __html: buildTahfidzStampSvgHtml('modal-thumb-stamp', 78),
                        }}
                      />
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => stampInputRef.current?.click()}
                      className="flex-1 px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-black uppercase text-[11px] flex items-center justify-center space-x-1.5 cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>Upload Stempel</span>
                    </button>
                    {config.customStampUrl && (
                      <button
                        type="button"
                        onClick={() => handleResetStampOrSignImage('customStampUrl')}
                        className="px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold text-[11px] cursor-pointer"
                        title="Hapus dan kembalikan ke default"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  {/* Position & Size Sliders */}
                  <div className="space-y-2 pt-2 border-t border-slate-100 text-[11px]">
                    <div>
                      <div className="flex justify-between font-bold text-slate-600 mb-0.5">
                        <span>Geser Kiri / Kanan (X)</span>
                        <span>{stampX} px</span>
                      </div>
                      <input
                        type="range"
                        min={-65}
                        max={65}
                        value={stampX}
                        onChange={(e) =>
                          persistConfig({
                            ...config,
                            stampOffsetX: Number(e.target.value),
                            updatedAt: Date.now(),
                          })
                        }
                        className="w-full accent-blue-600 cursor-pointer"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between font-bold text-slate-600 mb-0.5">
                        <span>Geser Atas / Bawah (Y)</span>
                        <span>{stampY} px</span>
                      </div>
                      <input
                        type="range"
                        min={-45}
                        max={30}
                        value={stampY}
                        onChange={(e) =>
                          persistConfig({
                            ...config,
                            stampOffsetY: Number(e.target.value),
                            updatedAt: Date.now(),
                          })
                        }
                        className="w-full accent-blue-600 cursor-pointer"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between font-bold text-slate-600 mb-0.5">
                        <span>Ukuran Stempel (px)</span>
                        <span>{stampSize} px</span>
                      </div>
                      <input
                        type="range"
                        min={56}
                        max={140}
                        value={stampSize}
                        onChange={(e) =>
                          persistConfig({
                            ...config,
                            stampSize: Number(e.target.value),
                            updatedAt: Date.now(),
                          })
                        }
                        className="w-full accent-blue-600 cursor-pointer"
                      />
                    </div>
                  </div>
                </div>

                {/* Guru Tahfidz Signature Card */}
                <div className="rounded-2xl border border-slate-200 p-4 space-y-3 bg-white">
                  <div className="flex items-center justify-between">
                    <div className="font-black text-slate-900 uppercase flex items-center space-x-1.5">
                      <PenTool className="w-4 h-4 text-teal-600" />
                      <span>TTD Guru Tahfidz</span>
                    </div>
                    <label className="flex items-center space-x-1.5 font-bold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={guruSignVisible}
                        onChange={(e) =>
                          persistConfig({
                            ...config,
                            showGuruSignature: e.target.checked,
                            updatedAt: Date.now(),
                          })
                        }
                        className="rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                      />
                      <span>Tampilkan</span>
                    </label>
                  </div>

                  <div className="h-24 rounded-xl bg-slate-50 border border-dashed border-slate-300 flex items-center justify-center p-2 overflow-hidden">
                    {config.customGuruSignatureUrl ? (
                      <img
                        src={config.customGuruSignatureUrl}
                        alt="TTD Guru Tahfidz Tersimpan"
                        className="max-h-20 max-w-full object-contain"
                        style={{ mixBlendMode: 'multiply' }}
                      />
                    ) : (
                      <span className="text-[11px] font-semibold text-slate-400 text-center px-3">
                        Belum ada TTD Guru Tahfidz (area TTD kosong saat dicetak)
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => guruSignInputRef.current?.click()}
                      className="flex-1 px-3 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-black uppercase text-[11px] flex items-center justify-center space-x-1.5 cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>Upload TTD Guru</span>
                    </button>
                    {config.customGuruSignatureUrl && (
                      <button
                        type="button"
                        onClick={() => handleResetStampOrSignImage('customGuruSignatureUrl')}
                        className="px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold text-[11px] cursor-pointer"
                        title="Hapus TTD Guru Tahfidz"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  {/* Position & Scale Sliders */}
                  <div className="space-y-2 pt-2 border-t border-slate-100 text-[11px]">
                    <div>
                      <div className="flex justify-between font-bold text-slate-600 mb-0.5">
                        <span>Geser Kiri / Kanan (X)</span>
                        <span>{guruSignX} px</span>
                      </div>
                      <input
                        type="range"
                        min={-40}
                        max={90}
                        value={guruSignX}
                        onChange={(e) =>
                          persistConfig({
                            ...config,
                            guruSignatureOffsetX: Number(e.target.value),
                            updatedAt: Date.now(),
                          })
                        }
                        className="w-full accent-teal-600 cursor-pointer"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between font-bold text-slate-600 mb-0.5">
                        <span>Geser Atas / Bawah (Y)</span>
                        <span>{guruSignY} px</span>
                      </div>
                      <input
                        type="range"
                        min={-30}
                        max={30}
                        value={guruSignY}
                        onChange={(e) =>
                          persistConfig({
                            ...config,
                            guruSignatureOffsetY: Number(e.target.value),
                            updatedAt: Date.now(),
                          })
                        }
                        className="w-full accent-teal-600 cursor-pointer"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between font-bold text-slate-600 mb-0.5">
                        <span>Ukuran TTD (%)</span>
                        <span>{guruSignScale}%</span>
                      </div>
                      <input
                        type="range"
                        min={50}
                        max={170}
                        value={guruSignScale}
                        onChange={(e) =>
                          persistConfig({
                            ...config,
                            guruSignatureScale: Number(e.target.value),
                            updatedAt: Date.now(),
                          })
                        }
                        className="w-full accent-teal-600 cursor-pointer"
                      />
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={handleResetStampSignLayout}
                  className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs flex items-center space-x-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset Posisi &amp; Ukuran</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsTtdModalOpen(false)}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black uppercase text-xs cursor-pointer"
                >
                  Selesai
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Editor Daftar Surah / Juz */}
      {isSurahEditorOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsSurahEditorOpen(false);
          }}
        >
          <div className="bg-white rounded-3xl shadow-2xl max-w-lg w-full overflow-hidden border border-slate-200">
            <div className="bg-gradient-to-br from-emerald-700 to-slate-900 p-5 text-white flex items-center justify-between">
              <div>
                <span className="text-[10px] font-black text-emerald-300 uppercase tracking-widest">
                  Template Tabel Raport
                </span>
                <h3 className="text-lg font-black uppercase tracking-tight">
                  Ubah Daftar Surah &amp; Juz
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsSurahEditorOpen(false)}
                className="p-1.5 rounded-xl hover:bg-white/10 text-emerald-200 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-3 text-xs">
              <p className="text-slate-600 font-medium">
                Tulis satu nama surah atau juz per baris. Urutan baris otomatis menjadi nomor urut pada tabel Raport Tahfidz.
              </p>
              <textarea
                rows={14}
                value={surahEditorText}
                onChange={(e) => setSurahEditorText(e.target.value)}
                className="w-full p-3 bg-slate-50 border border-slate-200 rounded-2xl font-mono text-xs font-bold text-slate-900 focus:bg-white focus:outline-hidden focus:border-emerald-600"
              />
              <div className="flex items-center justify-between pt-1">
                <button
                  type="button"
                  onClick={handleResetSurahList}
                  className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs flex items-center space-x-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset Standar (42 Baris)</span>
                </button>
                <div className="flex items-center space-x-2">
                  <button
                    type="button"
                    onClick={() => setIsSurahEditorOpen(false)}
                    className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 font-bold text-xs cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveSurahList}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black uppercase text-xs cursor-pointer"
                  >
                    Simpan Daftar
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
