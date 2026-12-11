import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  Edit3,
  Eye,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  Plus,
  Printer,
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
} from '../types';
import {
  isFirestoreQuotaError,
  saveCloudEkstrakurikulerWithStatus,
  subscribeCloudEkstrakurikuler,
  subscribeCloudSchoolAssets,
} from '../services/firestoreService';
import { buildOfficialKopHtml, printHtmlDocument } from '../utils/printUtils';
import { showConfirmDialog, showSuccessToast, showWarningToast } from '../utils/alerts';
import {
  DEFAULT_EKSTRA_PRINT_PREFS,
  EkstraInteractiveSignatureBlock,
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

function escHtml(value: string | undefined | null): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatDateId(isoDate: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate;
  const [y, m, d] = isoDate.split('-').map(Number);
  const months = [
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
  const dayNames = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
  const dt = new Date(y, m - 1, d);
  return `${dayNames[dt.getDay()]}, ${d} ${months[m - 1] || ''} ${y}`;
}

function buildPrintDocumentShell(
  title: string,
  bodyHtml: string,
  kopHtml: string,
  extraStyles = ''
): string {
  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <title>${escHtml(title)}</title>
  <style>
    @page { size: A4 portrait; margin: 11mm 13mm; }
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

  const [workspace, setWorkspace] = useState<EkstrakurikulerWorkspace>(() => {
    try {
      const saved = localStorage.getItem(`${STORAGE_PREFIX}${yearSlug}`);
      if (saved) {
        const parsed = JSON.parse(saved) as EkstrakurikulerWorkspace;
        if (parsed && parsed.skData && parsed.minutes) {
          return parsed;
        }
      }
    } catch {
      // ignore storage errors
    }
    return createDefaultEkstrakurikulerWorkspace(activeAcademicYear, settings, teachers);
  });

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

  const [cloudNotice, setCloudNotice] = useState<string | null>(null);
  const [saveStatus, setSaveStatus] = useState<'saved' | 'saving' | 'local_only'>('saved');
  const [lastSavedAt, setLastSavedAt] = useState<number>(() => workspace.updatedAt || Date.now());
  const workspaceRef = useRef<EkstrakurikulerWorkspace>(workspace);
  workspaceRef.current = workspace;
  const saveTimerRef = useRef<number | null>(null);
  const skipCloudSaveRef = useRef(false);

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
  const [teacherAttEkskul, setTeacherAttEkskul] = useState<string>('ALL');
  const [teacherAttTopic, setTeacherAttTopic] = useState<string>('');
  const [customTeacherId, setCustomTeacherId] = useState<string>('');

  // Absen Siswa state
  const [studentAttDate, setStudentAttDate] = useState<string>(getTodayIso);
  const [studentAttEkskul, setStudentAttEkskul] = useState<string>('');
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

  // Load workspace when academic year switches
  useEffect(() => {
    skipCloudSaveRef.current = true;
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) {
        const parsed = JSON.parse(saved) as EkstrakurikulerWorkspace;
        if (parsed && parsed.skData && parsed.minutes) {
          setWorkspace(parsed);
          return;
        }
      }
    } catch {
      // ignore
    }
    setWorkspace(createDefaultEkstrakurikulerWorkspace(activeAcademicYear, settings, teachers));
  }, [storageKey, activeAcademicYear]);

  // Ensure default studentAttEkskul is selected
  useEffect(() => {
    if (!studentAttEkskul && workspace.penanggungjawab.length > 0) {
      setStudentAttEkskul(workspace.penanggungjawab[0].ekskulName);
    }
  }, [studentAttEkskul, workspace.penanggungjawab]);

  // Subscribe to cloud workspace + shared stamp/signature assets
  useEffect(() => {
    const unsubAssets = subscribeCloudSchoolAssets((assets) => {
      if (assets) setSchoolAssets(assets);
    });

    const unsubWorkspace = subscribeCloudEkstrakurikuler(
      activeAcademicYear,
      (cloudDoc) => {
        if (!cloudDoc) return;
        setCloudNotice(null);
        setWorkspace((prev) => {
          if ((cloudDoc.updatedAt || 0) > (prev.updatedAt || 0)) {
            skipCloudSaveRef.current = true;
            try {
              localStorage.setItem(storageKey, JSON.stringify(cloudDoc));
            } catch {
              // ignore
            }
            return cloudDoc;
          }
          return prev;
        });
      },
      (err) => {
        if (isFirestoreQuotaError(err)) {
          setSaveStatus('local_only');
          setCloudNotice('Kuota harian Firestore tercapai. Data Ekstrakurikuler tersimpan aman di perangkat ini dan tidak terhapus.');
        }
      }
    );

    return () => {
      unsubAssets();
      unsubWorkspace();
    };
  }, [activeAcademicYear, storageKey]);

  const updateWorkspace = (updater: (prev: EkstrakurikulerWorkspace) => EkstrakurikulerWorkspace) => {
    setWorkspace((prev) => {
      const now = Date.now();
      const next = { ...updater(prev), updatedAt: now };
      workspaceRef.current = next;
      setLastSavedAt(now);
      setSaveStatus('saving');
      try {
        localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {
        // ignore quota errors
      }
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
      }
      saveTimerRef.current = window.setTimeout(() => {
        if (skipCloudSaveRef.current) {
          skipCloudSaveRef.current = false;
          setSaveStatus('saved');
          return;
        }
        saveCloudEkstrakurikulerWithStatus(next).then((res) => {
          if (res.ok) {
            setSaveStatus('saved');
            setCloudNotice(null);
          } else if (res.quotaExceeded) {
            setSaveStatus('local_only');
            setCloudNotice('Kuota harian Firestore tercapai; perubahan tersimpan aman di perangkat lokal.');
          } else {
            setSaveStatus('local_only');
            setCloudNotice('Disimpan secara lokal (sinkronisasi cloud tertunda).');
          }
        });
      }, 650);
      return next;
    });
  };

  const saveWorkspaceNow = async (successMessage?: string) => {
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    skipCloudSaveRef.current = false;
    const now = Date.now();
    const next: EkstrakurikulerWorkspace = {
      ...workspaceRef.current,
      academicYear: activeAcademicYear || workspaceRef.current.academicYear,
      updatedAt: now,
    };
    workspaceRef.current = next;
    setWorkspace(next);
    setLastSavedAt(now);
    setSaveStatus('saving');
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      // ignore storage quota errors
    }
    const res = await saveCloudEkstrakurikulerWithStatus(next);
    if (res.ok) {
      setSaveStatus('saved');
      setCloudNotice(null);
      showSuccessToast(successMessage || 'Seluruh data Ekstrakurikuler tersimpan permanen.');
    } else {
      setSaveStatus('local_only');
      const notice = res.quotaExceeded
        ? 'Kuota harian Firestore tercapai. Data tersimpan aman di cache perangkat lokal dan tidak hilang saat reload.'
        : 'Tersimpan aman di perangkat lokal (sinkronisasi cloud tertunda).';
      setCloudNotice(notice);
      showWarningToast('Tersimpan aman di perangkat lokal; sinkronisasi cloud tertunda.');
    }
  };

  const formattedLastSaved = useMemo(() => {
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

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    };
  }, []);

  const headmasterName = settings?.headmaster || workspace.skData.headmasterName || 'Muhamad Mansyur, S.Pd';
  const headmasterNip = settings?.headmasterNip || workspace.skData.headmasterNip || '197605142005011003';
  const activeEkskulNames = useMemo(() => {
    const names = new Set<string>();
    workspace.penanggungjawab.forEach((p) => {
      if (p.ekskulName.trim()) names.add(p.ekskulName.trim());
    });
    workspace.schedules.forEach((s) => {
      if (s.ekskulName.trim()) names.add(s.ekskulName.trim());
    });
    return Array.from(names);
  }, [workspace.penanggungjawab, workspace.schedules]);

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

  const handleSaveSchedule = (e: React.FormEvent) => {
    e.preventDefault();
    if (!scheduleForm.ekskulName.trim() || !scheduleForm.coordinatorName.trim()) {
      showWarningToast('Nama kegiatan ekstra dan pembina wajib diisi.');
      return;
    }
    updateWorkspace((prev) => {
      if (editingSchedule) {
        return {
          ...prev,
          schedules: prev.schedules.map((s) =>
            s.id === editingSchedule.id ? { ...scheduleForm, id: editingSchedule.id } : s
          ),
        };
      }
      const next: EkstraScheduleEntry = {
        ...scheduleForm,
        id: `sch-ekstra-${Date.now()}`,
      };
      return { ...prev, schedules: [...prev.schedules, next] };
    });
    setIsScheduleModalOpen(false);
    showSuccessToast(editingSchedule ? 'Jadwal ekstrakurikuler diperbarui.' : 'Jadwal ekstrakurikuler ditambahkan.');
  };

  const handleDeleteSchedule = async (id: string) => {
    const ok = await showConfirmDialog('Hapus Jadwal?', 'Entri jadwal ini akan dihapus dari daftar.', 'Hapus', 'Batal');
    if (!ok) return;
    updateWorkspace((prev) => ({
      ...prev,
      schedules: prev.schedules.filter((s) => s.id !== id),
    }));
    showSuccessToast('Jadwal berhasil dihapus.');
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

  const handleSavePj = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pjForm.ekskulName.trim() || !pjForm.coordinatorName.trim()) {
      showWarningToast('Nama mapel/kegiatan ekstra dan nama penanggungjawab wajib diisi.');
      return;
    }
    updateWorkspace((prev) => {
      if (editingPj) {
        return {
          ...prev,
          penanggungjawab: prev.penanggungjawab.map((p) =>
            p.id === editingPj.id ? { ...pjForm, id: editingPj.id } : p
          ),
        };
      }
      return {
        ...prev,
        penanggungjawab: [...prev.penanggungjawab, { ...pjForm, id: `pj-${Date.now()}` }],
      };
    });
    setIsPjModalOpen(false);
    showSuccessToast(editingPj ? 'Penanggungjawab diperbarui.' : 'Penanggungjawab berhasil ditambahkan.');
  };

  const handleDeletePj = async (id: string) => {
    const ok = await showConfirmDialog('Hapus Penanggungjawab?', 'Data penanggungjawab kegiatan ini akan dihapus.', 'Hapus', 'Batal');
    if (!ok) return;
    updateWorkspace((prev) => ({
      ...prev,
      penanggungjawab: prev.penanggungjawab.filter((p) => p.id !== id),
    }));
    showSuccessToast('Data penanggungjawab dihapus.');
  };

  const handleAppendMissingPjToSk = () => {
    let addedCount = 0;
    updateWorkspace((prev) => {
      const existingActivities = new Set(
        prev.skData.assignments.map((a) => `${a.teacherName.trim().toLowerCase()}::${a.activityOrSubject.trim().toLowerCase()}`)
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
      addedCount = additions.length;
      if (addedCount === 0) return prev;
      return {
        ...prev,
        skData: {
          ...prev.skData,
          assignments: [...prev.skData.assignments, ...additions],
        },
      };
    });
    if (addedCount > 0) {
      showSuccessToast(`${addedCount} pembina aktif baru ditambahkan ke Lampiran SK tanpa menimpa data lama.`);
    } else {
      showSuccessToast('Seluruh pembina aktif sudah ada di dalam Lampiran SK.');
    }
  };

  // ========================
  // 3. DAFTAR HADIR GURU EKSTRA
  // ========================
  const teacherSessionRecords = useMemo(() => {
    return workspace.teacherAttendance.filter((rec) => {
      if (rec.date !== teacherAttDate) return false;
      if (teacherAttEkskul !== 'ALL' && rec.ekskulName !== teacherAttEkskul) return false;
      return true;
    });
  }, [workspace.teacherAttendance, teacherAttDate, teacherAttEkskul]);

  const handleLoadPembinaForSession = () => {
    const sourcePj = workspace.penanggungjawab.filter((p) => {
      if (p.status !== 'Aktif') return false;
      if (teacherAttEkskul !== 'ALL' && p.ekskulName !== teacherAttEkskul) return false;
      return true;
    });

    if (sourcePj.length === 0) {
      showWarningToast('Tidak ada data pembina/penanggungjawab aktif untuk filter terpilih.');
      return;
    }

    updateWorkspace((prev) => {
      const existingKeys = new Set(
        prev.teacherAttendance
          .filter((r) => r.date === teacherAttDate)
          .map((r) => `${r.ekskulName}::${r.teacherName}`)
      );
      const additions: EkstraTeacherAttendanceEntry[] = [];
      sourcePj.forEach((pj, idx) => {
        const key = `${pj.ekskulName}::${pj.coordinatorName}`;
        if (!existingKeys.has(key)) {
          const matchedTeacher = teachers.find(
            (t) => t.name.toLowerCase() === pj.coordinatorName.toLowerCase()
          );
          additions.push({
            id: `eta-${teacherAttDate}-${Date.now()}-${idx}`,
            date: teacherAttDate,
            ekskulName: pj.ekskulName,
            teacherId: matchedTeacher?.id || `custom-${idx}`,
            teacherName: pj.coordinatorName,
            teacherNip: pj.coordinatorNip || matchedTeacher?.nip || '',
            roleLabel: `Pembina ${pj.subjectCategory}`,
            status: 'HADIR',
            timeIn: '13.30',
            timeOut: '15.00',
            topic: teacherAttTopic || `Latihan Rutin ${pj.ekskulName}`,
            notes: '',
          });
        }
      });
      if (additions.length === 0) {
        return prev;
      }
      return {
        ...prev,
        teacherAttendance: [...additions, ...prev.teacherAttendance],
      };
    });
    showSuccessToast('Daftar pembina ekstra dimuat ke sesi absen.');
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
    updateWorkspace((prev) => ({
      ...prev,
      teacherAttendance: [
        {
          id: `eta-${Date.now()}`,
          date: teacherAttDate,
          ekskulName: chosenEkskul,
          teacherId: found.id,
          teacherName: found.name,
          teacherNip: found.nip || '',
          roleLabel: found.assignedClass ? `Wali Kelas ${found.assignedClass}` : 'Guru Pembina',
          status: 'HADIR',
          timeIn: '13.30',
          timeOut: '15.00',
          topic: teacherAttTopic || `Pembinaan ${chosenEkskul}`,
          notes: '',
        },
        ...prev.teacherAttendance,
      ],
    }));
    setCustomTeacherId('');
    showSuccessToast(`${found.name} ditambahkan ke daftar hadir guru ekstra.`);
  };

  const handleUpdateTeacherAtt = (
    id: string,
    patch: Partial<EkstraTeacherAttendanceEntry>
  ) => {
    updateWorkspace((prev) => ({
      ...prev,
      teacherAttendance: prev.teacherAttendance.map((r) =>
        r.id === id ? { ...r, ...patch } : r
      ),
    }));
  };

  const handleMarkAllTeacherAtt = (status: EkstraTeacherAttendanceStatus) => {
    if (teacherSessionRecords.length === 0) return;
    const targetIds = new Set(teacherSessionRecords.map((r) => r.id));
    updateWorkspace((prev) => ({
      ...prev,
      teacherAttendance: prev.teacherAttendance.map((r) =>
        targetIds.has(r.id) ? { ...r, status } : r
      ),
    }));
    showSuccessToast(`Semua pembina pada sesi ini ditandai ${status}.`);
  };

  const handleDeleteTeacherAtt = (id: string) => {
    updateWorkspace((prev) => ({
      ...prev,
      teacherAttendance: prev.teacherAttendance.filter((r) => r.id !== id),
    }));
  };

  // ========================
  // 4. DAFTAR HADIR SISWA EKSTRA
  // ========================
  const currentEkskulRosterIds = useMemo(() => {
    if (!studentAttEkskul) return [];
    return workspace.rosters[studentAttEkskul] || [];
  }, [workspace.rosters, studentAttEkskul]);

  const enrolledStudents = useMemo(() => {
    if (currentEkskulRosterIds.length === 0) {
      return [];
    }
    const idSet = new Set(currentEkskulRosterIds);
    return accessibleStudents
      .filter((s) => idSet.has(s.id))
      .sort((a, b) => a.className.localeCompare(b.className) || a.name.localeCompare(b.name));
  }, [accessibleStudents, currentEkskulRosterIds]);

  const studentAttMapForSession = useMemo(() => {
    const map = new Map<string, EkstraStudentAttendanceEntry>();
    workspace.studentAttendance.forEach((rec) => {
      if (rec.date === studentAttDate && rec.ekskulName === studentAttEkskul) {
        map.set(rec.studentId, rec);
      }
    });
    return map;
  }, [workspace.studentAttendance, studentAttDate, studentAttEkskul]);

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
        ? 'Seluruh siswa ditambahkan ke daftar peserta.'
        : `Siswa ${className} ditambahkan ke daftar peserta.`
    );
  };

  const handleSetStudentStatus = (
    studentId: string,
    status: EkstraStudentAttendanceStatus,
    notes?: string
  ) => {
    const st = accessibleStudents.find((s) => s.id === studentId);
    if (!st || !studentAttEkskul) return;
    updateWorkspace((prev) => {
      const idx = prev.studentAttendance.findIndex(
        (r) =>
          r.date === studentAttDate &&
          r.ekskulName === studentAttEkskul &&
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
    if (!studentAttEkskul || enrolledStudents.length === 0) return;
    updateWorkspace((prev) => {
      const remaining = prev.studentAttendance.filter(
        (r) => !(r.date === studentAttDate && r.ekskulName === studentAttEkskul)
      );
      const batch: EkstraStudentAttendanceEntry[] = enrolledStudents.map((st, idx) => ({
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
    showSuccessToast(`Seluruh siswa (${enrolledStudents.length}) ditandai ${status}.`);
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
    showSuccessToast('Daftar Dewan Guru dimuat ke absensi rapat.');
  };

  const handleAddAttendee = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAttendeeName.trim()) {
      showWarningToast('Nama peserta rapat wajib diisi.');
      return;
    }
    updateWorkspace((prev) => ({
      ...prev,
      meetingAttendees: [
        ...prev.meetingAttendees,
        {
          id: `att-rapat-${Date.now()}`,
          name: newAttendeeName.trim(),
          nip: newAttendeeNip.trim(),
          roleOrElement: newAttendeeRole.trim() || 'Dewan Guru',
          status: newAttendeeStatus,
          notes: newAttendeeNotes.trim(),
        },
      ],
    }));
    setNewAttendeeName('');
    setNewAttendeeNip('');
    setNewAttendeeRole('Dewan Guru');
    setNewAttendeeNotes('');
    setIsAttendeeModalOpen(false);
    showSuccessToast('Peserta rapat ditambahkan.');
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

  const handleSaveSkAssign = (e: React.FormEvent) => {
    e.preventDefault();
    if (!skAssignForm.teacherName.trim() || !skAssignForm.activityOrSubject.trim()) {
      showWarningToast('Nama guru dan kegiatan ekstra wajib diisi.');
      return;
    }
    updateWorkspace((prev) => {
      const nextList = editingSkAssign
        ? prev.skData.assignments.map((a) =>
            a.id === editingSkAssign.id ? { ...skAssignForm, id: editingSkAssign.id } : a
          )
        : [...prev.skData.assignments, { ...skAssignForm, id: `sk-assign-${Date.now()}` }];
      return {
        ...prev,
        skData: { ...prev.skData, assignments: nextList },
      };
    });
    setIsSkAssignModalOpen(false);
    showSuccessToast('Baris Lampiran SK disimpan.');
  };

  // ========================
  // PRINT HANDLERS FOR ALL 7 SUB-MENUS
  // ========================
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const kopHtml = useMemo(() => buildOfficialKopHtml(origin, { compact: false }), [origin]);
  const compactKopHtml = useMemo(() => buildOfficialKopHtml(origin, { compact: true }), [origin]);

  const buildDocumentSpec = (
    tab: EkstraSubTab,
    blanko = false
  ): {
    title: string;
    supportsBlanko: boolean;
    extraStyles?: string;
    wrapperKop: string;
    pages: Array<{
      id: string;
      kopHtml: string;
      bodyHtml: string;
      signatureSpec: EkstraSignatureSpec;
    }>;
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
      const activeRows = blanko
        ? workspace.penanggungjawab.filter((p) => p.status === 'Aktif')
        : teacherSessionRecords;

      const rowsHtml = blanko
        ? activeRows
            .map(
              (p, i) => `
          <tr>
            <td style="text-align:center;">${i + 1}</td>
            <td style="font-weight:700;">${escHtml(p.coordinatorName)}</td>
            <td>${escHtml(p.ekskulName)}</td>
            <td></td>
            <td style="text-align:center;">H / I / S / A</td>
            <td style="height:28px;">${
                i % 2 === 0 ? `${i + 1}.` : `&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;${i + 1}.`
              }</td>
          </tr>`
            )
            .join('')
        : activeRows.length > 0
        ? (activeRows as EkstraTeacherAttendanceEntry[])
            .map(
              (r, i) => `
          <tr>
            <td style="text-align:center;">${i + 1}</td>
            <td style="font-weight:700;">${escHtml(r.teacherName)}</td>
            <td>${escHtml(r.ekskulName)}</td>
            <td>${escHtml(r.topic || '-')}</td>
            <td style="text-align:center;font-weight:700;">${escHtml(r.status)}</td>
            <td>${escHtml(r.notes || `${r.timeIn || ''}–${r.timeOut || ''}`)}</td>
          </tr>`
            )
            .join('')
        : `<tr><td colspan="6" style="text-align:center;padding:16px;">Belum ada catatan absensi guru pembina pada tanggal ini.</td></tr>`;

      const bodyHtml = `
        <div class="doc-title">DAFTAR HADIR GURU / PEMBINA EKSTRAKURIKULER</div>
        <div class="doc-subtitle">MI ISLAMIYAH ROWOSARI · TAHUN PELAJARAN ${escHtml(workspace.academicYear)}</div>
        <table class="meta-table">
          <tr>
            <td style="width:130px;font-weight:700;">Hari / Tanggal</td>
            <td style="width:12px;">:</td>
            <td>${escHtml(formatDateId(teacherAttDate))}</td>
            <td style="width:130px;font-weight:700;">Kegiatan Ekstra</td>
            <td style="width:12px;">:</td>
            <td>${escHtml(teacherAttEkskul === 'ALL' ? 'Semua Ekstrakurikuler' : teacherAttEkskul)}</td>
          </tr>
        </table>
        <table class="data-table">
          <thead>
            <tr>
              <th style="width:32px;">No</th>
              <th>Nama Guru / Pembina</th>
              <th>Kegiatan Ekstrakurikuler</th>
              <th>Materi / Topik Pembinaan</th>
              <th style="width:90px;">Status</th>
              <th style="width:120px;">${blanko ? 'Tanda Tangan' : 'Waktu / Catatan'}</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      `;

      return {
        title: 'Daftar Hadir Guru Ekstrakurikuler',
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
      const rowsSource = enrolledStudents;
      const pj = workspace.penanggungjawab.find((p) => p.ekskulName === studentAttEkskul);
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
          : `<tr><td colspan="6" style="text-align:center;padding:16px;">Belum ada siswa yang didaftarkan pada ekstrakurikuler ini.</td></tr>`;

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
            <td style="font-weight:700;">Pembina</td>
            <td>:</td>
            <td>${escHtml(pj?.coordinatorName || '-')}</td>
            <td style="font-weight:700;">Tempat</td>
            <td>:</td>
            <td>${escHtml(pj?.room || 'Madrasah')}</td>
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
        title: 'Daftar Hadir Siswa Ekstrakurikuler',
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
              rightName: pj?.coordinatorName || currentUser?.name || 'Pembina Ekstra',
              rightNip: formatNip(pj?.coordinatorNip) !== '-' ? formatNip(pj?.coordinatorNip) : '',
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

  const printDocumentForTab = (tab: EkstraSubTab, blanko = false) => {
    const docSpec = buildDocumentSpec(tab, blanko);
    const fullBodyHtml = docSpec.pages
      .map((page, idx) => {
        const signHtml = buildEkstraSignatureBlockHtml({
          spec: page.signatureSpec,
          prefs: printAssetPrefs,
          assets: schoolAssets,
        });
        const pageContent = `${docSpec.wrapperKop ? '' : page.kopHtml}${page.bodyHtml}${signHtml}`;
        if (docSpec.pages.length > 1) {
          return `<div class="${idx > 0 ? 'page-break' : ''}">${pageContent}</div>`;
        }
        return pageContent;
      })
      .join('');

    printHtmlDocument(
      buildPrintDocumentShell(docSpec.title, fullBodyHtml, docSpec.wrapperKop, docSpec.extraStyles || '')
    );
  };

  const handlePrintJadwal = () => printDocumentForTab('jadwal', false);
  const handlePrintPenanggungjawab = () => printDocumentForTab('penanggungjawab', false);
  const handlePrintTeacherAttendance = (blanko = false) =>
    printDocumentForTab('absen_guru', blanko);
  const handlePrintStudentAttendance = (blanko = false) =>
    printDocumentForTab('absen_siswa', blanko);
  const handlePrintNotulen = () => printDocumentForTab('notulen', false);
  const handlePrintMeetingAttendance = (blanko = false) =>
    printDocumentForTab('absen_rapat', blanko);
  const handlePrintSk = () => printDocumentForTab('sk_tugas', false);

  const handlePrintCurrentSubTab = () => {
    printDocumentForTab(activeSubTab, false);
  };

  const activeDocumentSpec = buildDocumentSpec(activeSubTab, previewBlanko);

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
    const c = { HADIR: 0, IZIN: 0, SAKIT: 0, ALPA: 0 };
    enrolledStudents.forEach((st) => {
      const stRec = studentAttMapForSession.get(st.id);
      if (stRec) c[stRec.status] = (c[stRec.status] || 0) + 1;
    });
    return c;
  }, [enrolledStudents, studentAttMapForSession]);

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

  return (
    <div className="space-y-5 max-w-[1440px] mx-auto pb-8">
      {/* Header Surface */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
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
                saveStatus === 'saving'
                  ? 'text-slate-600'
                  : saveStatus === 'local_only'
                  ? 'text-amber-700'
                  : 'text-emerald-700'
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>
                {saveStatus === 'saving'
                  ? 'Menyimpan...'
                  : saveStatus === 'local_only'
                  ? `Tersimpan Lokal (${formattedLastSaved})`
                  : `Tersimpan (${formattedLastSaved})`}
              </span>
            </span>
          </p>
          {cloudNotice && (
            <p className="text-xs text-amber-700 mt-1.5 font-medium">{cloudNotice}</p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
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
            onClick={() => saveWorkspaceNow()}
            className="px-3.5 py-2 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Save className="w-4 h-4 shrink-0" />
            <span>Simpan Data</span>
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
                onClick={() => saveWorkspaceNow('Jadwal Pelajaran Ekstrakurikuler berhasil disimpan.')}
                className="px-3 py-2 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Simpan Jadwal</span>
              </button>
              <button
                type="button"
                onClick={() => openScheduleModal()}
                className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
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
                            onClick={() => openScheduleModal(item)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 cursor-pointer"
                            title="Edit Jadwal"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteSchedule(item.id)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-rose-700 hover:bg-rose-50 cursor-pointer"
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
                onClick={handleAppendMissingPjToSk}
                className="px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ScrollText className="w-3.5 h-3.5" />
                <span>Tambahkan ke Lampiran SK</span>
              </button>
              <button
                type="button"
                onClick={() => saveWorkspaceNow('Data Penanggungjawab Ekstrakurikuler berhasil disimpan.')}
                className="px-3 py-2 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Simpan</span>
              </button>
              <button
                type="button"
                onClick={() => openPjModal()}
                className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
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
                            onClick={() => openPjModal(item)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 cursor-pointer"
                            title="Edit Penanggungjawab"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeletePj(item.id)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-rose-700 hover:bg-rose-50 cursor-pointer"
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
                Catat kehadiran pembina per pertemuan atau cetak blanko daftar hadir pembina.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleLoadPembinaForSession}
                className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Muat Pembina Ekstra</span>
              </button>
              <button
                type="button"
                onClick={() => handleMarkAllTeacherAtt('HADIR')}
                className="px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                <span>Hadir Semua</span>
              </button>
              <button
                type="button"
                onClick={() => saveWorkspaceNow('Daftar Hadir Guru Ekstrakurikuler berhasil disimpan.')}
                className="px-3 py-2 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Simpan Presensi</span>
              </button>
              <button
                type="button"
                onClick={() => handlePrintTeacherAttendance(true)}
                className="px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Cetak Blanko</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-3 bg-slate-50 border border-slate-200 rounded-xl p-3.5">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Tanggal Pertemuan</label>
              <input
                type="date"
                value={teacherAttDate}
                onChange={(e) => setTeacherAttDate(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-800 tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Filter Kegiatan Ekstra</label>
              <select
                value={teacherAttEkskul}
                onChange={(e) => setTeacherAttEkskul(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-800 cursor-pointer"
              >
                <option value="ALL">Semua Ekstrakurikuler</option>
                {activeEkskulNames.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Topik / Materi Default</label>
              <input
                type="text"
                value={teacherAttTopic}
                onChange={(e) => setTeacherAttTopic(e.target.value)}
                placeholder="Contoh: Latihan PBB & Tali Temali"
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-medium text-slate-800"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Tambah Guru Manual</label>
              <div className="flex gap-1.5">
                <select
                  value={customTeacherId}
                  onChange={(e) => setCustomTeacherId(e.target.value)}
                  className="flex-1 min-w-0 px-2.5 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 cursor-pointer"
                >
                  <option value="">-- Pilih Guru --</option>
                  {teachers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleAddSingleTeacherAtt}
                  className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold shrink-0 cursor-pointer"
                >
                  Tambah
                </button>
              </div>
            </div>
          </div>

          <div className="text-xs text-slate-600 font-semibold flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums">
            <span className="text-slate-900 font-bold">{formatDateId(teacherAttDate)}</span>
            <span aria-hidden="true">·</span>
            <span className="text-emerald-700">Hadir: {teacherSessionSummary.HADIR}</span>
            <span className="text-sky-700">Izin: {teacherSessionSummary.IZIN}</span>
            <span className="text-amber-700">Sakit: {teacherSessionSummary.SAKIT}</span>
            <span className="text-indigo-700">Tugas: {teacherSessionSummary.TUGAS}</span>
            <span className="text-rose-700">Alpa: {teacherSessionSummary.ALPA}</span>
          </div>

          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
                  <th className="py-2.5 px-3 w-10 text-center">No</th>
                  <th className="py-2.5 px-3">Nama Guru / Pembina</th>
                  <th className="py-2.5 px-3">Kegiatan Ekstra</th>
                  <th className="py-2.5 px-3">Materi Pembinaan</th>
                  <th className="py-2.5 px-3 w-36">Jam Hadir – Selesai</th>
                  <th className="py-2.5 px-3 w-32">Status</th>
                  <th className="py-2.5 px-3">Catatan</th>
                  <th className="py-2.5 px-3 text-right">Hapus</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {teacherSessionRecords.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-slate-500 font-medium">
                      Belum ada daftar hadir guru untuk tanggal ini. Klik <strong>Muat Pembina Ekstra</strong> untuk mengisi otomatis.
                    </td>
                  </tr>
                ) : (
                  teacherSessionRecords.map((rec, idx) => (
                    <tr key={rec.id} className="hover:bg-slate-50/80">
                      <td className="py-2 px-3 text-center tabular-nums text-slate-500 font-semibold">
                        {idx + 1}
                      </td>
                      <td className="py-2 px-3">
                        <div className="font-bold text-slate-900">{rec.teacherName}</div>
                        <div className="text-[11px] text-slate-500">{rec.roleLabel}</div>
                      </td>
                      <td className="py-2 px-3 font-semibold text-emerald-800">
                        {rec.ekskulName}
                      </td>
                      <td className="py-2 px-3">
                        <input
                          type="text"
                          value={rec.topic || ''}
                          onChange={(e) => handleUpdateTeacherAtt(rec.id, { topic: e.target.value })}
                          placeholder="Materi pertemuan..."
                          className="w-full min-w-[160px] px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs"
                        />
                      </td>
                      <td className="py-2 px-3 whitespace-nowrap">
                        <div className="flex items-center gap-1 tabular-nums">
                          <input
                            type="text"
                            value={rec.timeIn || ''}
                            onChange={(e) => handleUpdateTeacherAtt(rec.id, { timeIn: e.target.value })}
                            className="w-14 px-1.5 py-1 bg-slate-50 border border-slate-200 rounded-lg text-xs text-center"
                          />
                          <span>–</span>
                          <input
                            type="text"
                            value={rec.timeOut || ''}
                            onChange={(e) => handleUpdateTeacherAtt(rec.id, { timeOut: e.target.value })}
                            className="w-14 px-1.5 py-1 bg-slate-50 border border-slate-200 rounded-lg text-xs text-center"
                          />
                        </div>
                      </td>
                      <td className="py-2 px-3">
                        <select
                          value={rec.status}
                          onChange={(e) =>
                            handleUpdateTeacherAtt(rec.id, {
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
                          onChange={(e) => handleUpdateTeacherAtt(rec.id, { notes: e.target.value })}
                          placeholder="Keterangan..."
                          className="w-full min-w-[120px] px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs"
                        />
                      </td>
                      <td className="py-2 px-3 text-right">
                        <button
                          type="button"
                          onClick={() => handleDeleteTeacherAtt(rec.id)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-700 hover:bg-rose-50 cursor-pointer"
                          title="Hapus Baris"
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
                Kelola peserta terdaftar per cabang ekstrakurikuler dan catat kehadiran siswa setiap pertemuan.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setIsRosterModalOpen(true)}
                className="px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Users className="w-3.5 h-3.5" />
                <span>Kelola Peserta ({enrolledStudents.length})</span>
              </button>
              <button
                type="button"
                onClick={() => handleMarkAllStudents('HADIR')}
                className="px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                <span>Hadir Semua</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  saveWorkspaceNow(`Daftar Hadir Siswa ${studentAttEkskul || 'Ekstrakurikuler'} berhasil disimpan.`)
                }
                className="px-3 py-2 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Simpan Absen Siswa</span>
              </button>
              <button
                type="button"
                onClick={() => handlePrintStudentAttendance(true)}
                className="px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Cetak Blanko</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 border border-slate-200 rounded-xl p-3.5">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Pilih Kegiatan Ekstrakurikuler</label>
              <select
                value={studentAttEkskul}
                onChange={(e) => setStudentAttEkskul(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-800 cursor-pointer"
              >
                {activeEkskulNames.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Tanggal Latihan</label>
              <input
                type="date"
                value={studentAttDate}
                onChange={(e) => setStudentAttDate(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-800 tabular-nums"
              />
            </div>
          </div>

          <div className="text-xs text-slate-600 font-semibold flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums">
            <span className="text-slate-900 font-bold">{studentAttEkskul}</span>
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
                {enrolledStudents.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 px-4 text-center text-slate-600">
                      <div className="max-w-2xl mx-auto space-y-3">
                        <p className="font-semibold text-slate-800">
                          Belum ada peserta terdaftar pada ekstrakurikuler{' '}
                          <span className="text-emerald-700 font-bold">{studentAttEkskul}</span>.
                        </p>
                        <p className="text-xs text-slate-500">
                          Tambahkan peserta langsung dari {accessibleStudents.length} siswa aktif berdasarkan rombel/kelas atau pilih secara manual:
                        </p>
                        <div className="flex flex-wrap items-center justify-center gap-1.5 pt-1">
                          <button
                            type="button"
                            onClick={() => handleAddClassToRoster('ALL')}
                            className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                          >
                            + Semua Siswa ({accessibleStudents.length})
                          </button>
                          {accessibleClasses.map((cls) => {
                            const count = accessibleStudents.filter((s) => s.className === cls.name).length;
                            if (count === 0) return null;
                            return (
                              <button
                                key={cls.id}
                                type="button"
                                onClick={() => handleAddClassToRoster(cls.name)}
                                className="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-emerald-50 hover:border-emerald-200 text-slate-700 hover:text-emerald-800 text-xs font-bold cursor-pointer tabular-nums"
                              >
                                + {cls.name} ({count})
                              </button>
                            );
                          })}
                          <button
                            type="button"
                            onClick={() => setIsRosterModalOpen(true)}
                            className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
                          >
                            Pilih Manual
                          </button>
                        </div>
                      </div>
                    </td>
                  </tr>
                ) : (
                  enrolledStudents.map((st, idx) => {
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
                onClick={() => saveWorkspaceNow('Notulen Rapat Pembentukan Ekstrakurikuler berhasil disimpan.')}
                className="px-3.5 py-2 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Save className="w-4 h-4" />
                <span>Simpan Notulen</span>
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
                onClick={handleLoadAllTeachersToMeeting}
                className="px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Users className="w-3.5 h-3.5" />
                <span>Muat Semua Dewan Guru</span>
              </button>
              <button
                type="button"
                onClick={() => setIsAttendeeModalOpen(true)}
                className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Tambah Peserta</span>
              </button>
              <button
                type="button"
                onClick={() => saveWorkspaceNow('Daftar Hadir Rapat Pembentukan berhasil disimpan.')}
                className="px-3 py-2 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Simpan Daftar Hadir</span>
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
                onClick={handleAppendMissingPjToSk}
                className="px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
              >
                Lengkapi dari Penanggungjawab
              </button>
              <button
                type="button"
                onClick={() => saveWorkspaceNow('SK Pembagian Tugas & Lampiran berhasil disimpan.')}
                className="px-3 py-2 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Simpan SK</span>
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

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setIsScheduleModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
              >
                Simpan Jadwal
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

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setIsPjModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
              >
                Simpan Data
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

            <div className="flex items-center justify-between gap-2 shrink-0">
              <button
                type="button"
                disabled={enrolledStudents.length === 0}
                onClick={async () => {
                  const ok = await showConfirmDialog(
                    `Kosongkan Peserta ${studentAttEkskul}?`,
                    `Seluruh ${enrolledStudents.length} siswa akan dikeluarkan dari daftar peserta ${studentAttEkskul}. Data master 153 siswa tetap aman.`,
                    'Ya, Kosongkan',
                    'Batal'
                  );
                  if (!ok) return;
                  updateWorkspace((prev) => ({
                    ...prev,
                    rosters: {
                      ...prev.rosters,
                      [studentAttEkskul]: [],
                    },
                  }));
                  showSuccessToast(`Daftar peserta ${studentAttEkskul} dikosongkan.`);
                }}
                className="px-3 py-2 rounded-xl border border-rose-200 text-rose-700 hover:bg-rose-50 disabled:opacity-40 text-xs font-bold cursor-pointer"
              >
                Kosongkan Daftar
              </button>
              <button
                type="button"
                onClick={async () => {
                  setIsRosterModalOpen(false);
                  await saveWorkspaceNow(
                    `Daftar peserta ${studentAttEkskul} (${enrolledStudents.length} siswa) tersimpan.`
                  );
                }}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Simpan Peserta ({enrolledStudents.length})</span>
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

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setIsAttendeeModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
              >
                Tambahkan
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

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setIsSkAssignModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
              >
                Simpan Baris SK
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
          pages={activeDocumentSpec.pages}
          activeSignatureSpec={activeDocumentSpec.pages[0].signatureSpec}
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

