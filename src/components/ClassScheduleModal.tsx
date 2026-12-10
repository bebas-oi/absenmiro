import React, { useMemo, useState } from 'react';
import {
  CalendarDays,
  Check,
  Clock,
  Copy,
  Edit2,
  LayoutGrid,
  Plus,
  Printer,
  RotateCcw,
  Stamp,
  Trash2,
  X,
} from 'lucide-react';
import {
  ClassRoom,
  LessonDay,
  LessonScheduleEntry,
  SchoolSettings,
  SharedSchoolAssets,
  Teacher,
} from '../types';
import { showConfirmDialog, showSuccessToast, showWarningToast } from '../utils/alerts';
import { buildOfficialKopHtml, printHtmlDocument } from '../utils/printUtils';

export const LESSON_DAYS: LessonDay[] = [
  'Senin',
  'Selasa',
  'Rabu',
  'Kamis',
  'Jumat',
  'Sabtu',
];

export const SCHEDULES_STORAGE_KEY = 'mi_rowosari_rombel_schedules_v1';

const MI_SUBJECT_SUGGESTIONS = [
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
  'Upacara Bendera',
  'Istirahat',
  'Sholat Dhuha & Pembiasaan',
  'Ekstrakurikuler / Pramuka',
];

export function loadRombelSchedules(): Record<string, LessonScheduleEntry[]> {
  try {
    const raw = localStorage.getItem(SCHEDULES_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveRombelSchedules(map: Record<string, LessonScheduleEntry[]>): void {
  try {
    localStorage.setItem(SCHEDULES_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota errors
  }
}

function getGradeNumeric(cls: Pick<ClassRoom, 'name' | 'grade'>): number {
  const numFromGrade = Number(cls.grade);
  if (!Number.isNaN(numFromGrade) && numFromGrade > 0) return numFromGrade;
  const match = (cls.name || '').match(/\d+/);
  return match ? parseInt(match[0], 10) : 1;
}

export function createDefaultScheduleForClass(
  cls: ClassRoom,
  teachers: Teacher[]
): LessonScheduleEntry[] {
  const grade = getGradeNumeric(cls);
  const homeroom =
    teachers.find((t) => t.id === cls.homeroomTeacherId) ||
    teachers.find((t) => t.assignedClass === cls.name);
  const waliName = homeroom?.name || `Wali ${cls.name}`;
  const pjokTeacher =
    teachers.find((t) => (t.assignedSubject || '').toLowerCase().includes('pjok'))?.name ||
    waliName;
  const tikTeacher =
    teachers.find((t) => (t.assignedSubject || '').toLowerCase().includes('tik'))?.name ||
    waliName;

  const isUpper = grade >= 3;
  const hasTik = grade >= 4;

  const dayPlan: Record<LessonDay, Array<{ subject: string; teacher?: string; isBreak?: boolean }>> = {
    Senin: [
      { subject: 'Upacara Bendera', teacher: waliName },
      { subject: "Al-Qur'an Hadits", teacher: waliName },
      { subject: "Al-Qur'an Hadits", teacher: waliName },
      { subject: 'Bahasa Indonesia', teacher: waliName },
      { subject: 'Istirahat', isBreak: true },
      { subject: 'Matematika', teacher: waliName },
      { subject: 'Matematika', teacher: waliName },
    ],
    Selasa: [
      { subject: 'Akidah Akhlak', teacher: waliName },
      { subject: 'Akidah Akhlak', teacher: waliName },
      { subject: 'Pendidikan Pancasila', teacher: waliName },
      { subject: 'Pendidikan Pancasila', teacher: waliName },
      { subject: 'Istirahat', isBreak: true },
      { subject: 'PJOK', teacher: pjokTeacher },
      { subject: 'PJOK', teacher: pjokTeacher },
    ],
    Rabu: [
      { subject: 'Fikih', teacher: waliName },
      { subject: 'Fikih', teacher: waliName },
      { subject: 'Matematika', teacher: waliName },
      { subject: 'Bahasa Indonesia', teacher: waliName },
      { subject: 'Istirahat', isBreak: true },
      { subject: isUpper ? 'IPAS' : 'Seni Budaya & Prakarya', teacher: waliName },
      { subject: isUpper ? 'IPAS' : 'Seni Budaya & Prakarya', teacher: waliName },
    ],
    Kamis: [
      { subject: 'Bahasa Arab', teacher: waliName },
      { subject: 'Bahasa Arab', teacher: waliName },
      { subject: isUpper ? 'Sejarah Kebudayaan Islam (SKI)' : 'Bahasa Indonesia', teacher: waliName },
      { subject: isUpper ? 'Sejarah Kebudayaan Islam (SKI)' : 'Matematika', teacher: waliName },
      { subject: 'Istirahat', isBreak: true },
      { subject: hasTik ? 'TIK Komputer' : 'Bahasa Jawa', teacher: hasTik ? tikTeacher : waliName },
      { subject: hasTik ? 'TIK Komputer' : 'Bahasa Jawa', teacher: hasTik ? tikTeacher : waliName },
    ],
    Jumat: [
      { subject: 'Sholat Dhuha & Pembiasaan', teacher: waliName },
      { subject: "Tahfidz Juz 'Amma", teacher: waliName },
      { subject: 'Aswaja / Ke-NU-an', teacher: waliName },
      { subject: 'Bahasa Indonesia', teacher: waliName },
      { subject: 'Istirahat', isBreak: true },
      { subject: isUpper ? 'Bahasa Inggris' : 'Seni Budaya & Prakarya', teacher: waliName },
    ],
    Sabtu: [
      { subject: isUpper ? 'IPAS' : 'Pendidikan Pancasila', teacher: waliName },
      { subject: isUpper ? 'Bahasa Jawa' : 'Matematika', teacher: waliName },
      { subject: 'Seni Budaya & Prakarya', teacher: waliName },
      { subject: 'Seni Budaya & Prakarya', teacher: waliName },
      { subject: 'Istirahat', isBreak: true },
      { subject: 'Ekstrakurikuler / Pramuka', teacher: waliName },
    ],
  };

  const slotTimes = [
    { start: '07:00', end: '07:35' },
    { start: '07:35', end: '08:10' },
    { start: '08:10', end: '08:45' },
    { start: '08:45', end: '09:20' },
    { start: '09:20', end: '09:40' },
    { start: '09:40', end: '10:15' },
    { start: '10:15', end: '10:50' },
  ];

  const entries: LessonScheduleEntry[] = [];
  LESSON_DAYS.forEach((day) => {
    const items = dayPlan[day];
    let lessonPeriod = 0;
    items.forEach((item, idx) => {
      const slot = slotTimes[idx] || { start: '10:50', end: '11:25' };
      if (!item.isBreak) {
        lessonPeriod += 1;
      }
      entries.push({
        id: `sch-${cls.id}-${day}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
        day,
        period: item.isBreak ? 0 : lessonPeriod,
        timeStart: slot.start,
        timeEnd: slot.end,
        subject: item.subject,
        teacherName: item.isBreak ? '' : item.teacher || waliName,
        isBreak: Boolean(item.isBreak),
      });
    });
  });

  return entries;
}

export function getScheduleForClass(
  schedulesMap: Record<string, LessonScheduleEntry[]>,
  cls: ClassRoom,
  teachers: Teacher[]
): LessonScheduleEntry[] {
  const byId = schedulesMap[cls.id];
  if (Array.isArray(byId)) return byId;
  const byName = schedulesMap[cls.name];
  if (Array.isArray(byName)) return byName;
  return createDefaultScheduleForClass(cls, teachers);
}

function sortEntriesChronologically(entries: LessonScheduleEntry[]): LessonScheduleEntry[] {
  return [...entries].sort((a, b) => {
    const tCmp = (a.timeStart || '').localeCompare(b.timeStart || '');
    if (tCmp !== 0) return tCmp;
    return (a.period || 0) - (b.period || 0);
  });
}

function addMinutesToTimeStr(timeStr: string, addMinutes: number): string {
  const parts = (timeStr || '07:00').split(':');
  const h = parseInt(parts[0] || '7', 10) || 0;
  const m = parseInt(parts[1] || '0', 10) || 0;
  const total = h * 60 + m + addMinutes;
  const nextH = Math.floor(total / 60) % 24;
  const nextM = total % 60;
  return `${String(nextH).padStart(2, '0')}:${String(nextM).padStart(2, '0')}`;
}

const escapeHtml = (val: string | number | undefined | null): string => {
  if (val === undefined || val === null) return '';
  return String(val)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
};

export function printRombelSchedulesHtml(
  targetClasses: ClassRoom[],
  schedulesMap: Record<string, LessonScheduleEntry[]>,
  teachers: Teacher[],
  settings: SchoolSettings,
  options?: {
    sharedAssets?: SharedSchoolAssets | null;
    includeStampAndSign?: boolean;
  }
): void {
  if (targetClasses.length === 0) {
    showWarningToast('Tidak ada rombel kelas yang dapat dicetak jadwalnya.');
    return;
  }

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const todayFormatted = new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date());

  const showStampSign = options?.includeStampAndSign !== false;
  const stampUrl = showStampSign ? options?.sharedAssets?.customStampUrl : undefined;
  const signUrl = showStampSign ? options?.sharedAssets?.customSignatureUrl : undefined;

  const pagesHtml = targetClasses
    .map((cls, pageIdx) => {
      const entries = getScheduleForClass(schedulesMap, cls, teachers);
      const homeroom =
        teachers.find((t) => t.id === cls.homeroomTeacherId) ||
        teachers.find((t) => t.assignedClass === cls.name);
      const waliName = homeroom ? homeroom.name : 'Belum Ditentukan';
      const waliNip = homeroom?.nip && homeroom.nip !== '-' ? homeroom.nip : '-';
      const yearLabel = cls.academicYear || settings.activeAcademicYear || '2026/2027';

      const slotMap = new Map<
        string,
        { key: string; timeStart: string; timeEnd: string; isBreak: boolean; periodLabel: string }
      >();

      entries.forEach((e) => {
        const key = `${e.timeStart}-${e.timeEnd}`;
        if (!slotMap.has(key)) {
          slotMap.set(key, {
            key,
            timeStart: e.timeStart,
            timeEnd: e.timeEnd,
            isBreak: Boolean(e.isBreak),
            periodLabel: e.isBreak ? '-' : String(e.period || ''),
          });
        }
      });

      const slots = Array.from(slotMap.values()).sort((a, b) =>
        a.timeStart.localeCompare(b.timeStart)
      );

      let jpCounter = 0;
      const rowsHtml = slots
        .map((slot) => {
          const allMatchBreak = LESSON_DAYS.every((day) => {
            const match = entries.find(
              (e) => e.day === day && `${e.timeStart}-${e.timeEnd}` === slot.key
            );
            return !match || match.isBreak;
          });
          const hasAnyLesson = LESSON_DAYS.some((day) => {
            const match = entries.find(
              (e) => e.day === day && `${e.timeStart}-${e.timeEnd}` === slot.key && !e.isBreak
            );
            return Boolean(match);
          });

          const isPureBreak = slot.isBreak && allMatchBreak && !hasAnyLesson;
          if (!isPureBreak) {
            jpCounter += 1;
          }

          if (isPureBreak) {
            return `
              <tr class="break-row">
                <td style="text-align:center;font-weight:700;">-</td>
                <td style="text-align:center;font-family:monospace;font-weight:700;">${escapeHtml(slot.timeStart)} - ${escapeHtml(slot.timeEnd)}</td>
                <td colspan="6" style="text-align:center;font-weight:800;letter-spacing:1.5px;text-transform:uppercase;color:#92400e;">
                  ISTIRAHAT
                </td>
              </tr>
            `;
          }

          const dayCells = LESSON_DAYS.map((day) => {
            const cell = entries.find(
              (e) => e.day === day && `${e.timeStart}-${e.timeEnd}` === slot.key
            );
            if (!cell) {
              return `<td style="text-align:center;color:#94a3b8;">-</td>`;
            }
            if (cell.isBreak) {
              return `<td style="text-align:center;background:#fef3c7 !important;font-weight:800;color:#92400e;font-size:9.5px;">${escapeHtml(cell.subject || 'Istirahat')}</td>`;
            }
            return `
              <td>
                <div style="font-weight:800;color:#0f172a;line-height:1.25;">${escapeHtml(cell.subject)}</div>
                ${
                  cell.teacherName
                    ? `<div style="font-size:8.8px;color:#475569;margin-top:1px;line-height:1.15;">${escapeHtml(cell.teacherName)}</div>`
                    : ''
                }
              </td>
            `;
          }).join('');

          return `
            <tr>
              <td style="text-align:center;font-weight:800;">${jpCounter}</td>
              <td style="text-align:center;font-family:monospace;font-weight:700;white-space:nowrap;">${escapeHtml(slot.timeStart)} - ${escapeHtml(slot.timeEnd)}</td>
              ${dayCells}
            </tr>
          `;
        })
        .join('');

      const totalLessons = entries.filter((e) => !e.isBreak).length;
      const pageBreakClass =
        pageIdx < targetClasses.length - 1 ? 'schedule-page page-break' : 'schedule-page';

      return `
        <div class="${pageBreakClass}">
          ${buildOfficialKopHtml(origin, { compact: true })}

          <div class="doc-title">
            <h3>JADWAL PELAJARAN MADRASAH</h3>
            <p>ROMBEL ${escapeHtml(cls.name.toUpperCase())} &bull; TAHUN AJARAN ${escapeHtml(yearLabel)} &bull; SEMESTER ${escapeHtml((settings.activeSemester || 'Ganjil').toUpperCase())}</p>
          </div>

          <table class="meta-table">
            <tr>
              <td class="m-label">Kelas / Rombel</td>
              <td class="m-colon">:</td>
              <td class="m-val"><strong>${escapeHtml(cls.name)}</strong> (Tingkat ${escapeHtml(cls.grade)})</td>
              <td class="m-label">Wali Kelas</td>
              <td class="m-colon">:</td>
              <td class="m-val"><strong>${escapeHtml(waliName)}</strong></td>
              <td class="m-label">Total Beban</td>
              <td class="m-colon">:</td>
              <td class="m-val"><strong>${totalLessons} JP / Minggu</strong></td>
            </tr>
          </table>

          <table class="schedule-table">
            <thead>
              <tr>
                <th style="width:36px;">Jam</th>
                <th style="width:88px;">Waktu</th>
                <th>Senin</th>
                <th>Selasa</th>
                <th>Rabu</th>
                <th>Kamis</th>
                <th>Jumat</th>
                <th>Sabtu</th>
              </tr>
            </thead>
            <tbody>
              ${
                rowsHtml ||
                '<tr><td colspan="8" style="text-align:center;padding:18px;color:#64748b;">Belum ada jadwal pelajaran di rombel ini.</td></tr>'
              }
            </tbody>
          </table>

          <div class="signs">
            <div class="sign-box">
              <p style="margin:0;">Mengetahui,</p>
              <p style="margin:2px 0 0 0;font-weight:700;">Kepala Madrasah</p>
              <div class="sign-space" style="position:relative;">
                ${
                  stampUrl
                    ? `<img src="${escapeHtml(stampUrl)}" alt="Stempel" style="position:absolute;left:18px;top:-8px;width:62px;height:62px;object-fit:contain;opacity:0.88;pointer-events:none;" />`
                    : ''
                }
                ${
                  signUrl
                    ? `<img src="${escapeHtml(signUrl)}" alt="TTD Kepala Madrasah" style="position:relative;z-index:2;height:48px;max-width:140px;object-fit:contain;margin:0 auto;display:block;" />`
                    : ''
                }
              </div>
              <p style="margin:0;font-weight:800;text-decoration:underline;">${escapeHtml(settings.headmaster)}</p>
              <p style="margin:2px 0 0 0;font-size:10px;color:#334155;">NIP. ${escapeHtml(settings.headmasterNip || '-')}</p>
            </div>
            <div class="sign-box">
              <p style="margin:0;">Rowosari, ${escapeHtml(todayFormatted)}</p>
              <p style="margin:2px 0 0 0;font-weight:700;">Wali ${escapeHtml(cls.name)}</p>
              <div class="sign-space"></div>
              <p style="margin:0;font-weight:800;text-decoration:underline;">${escapeHtml(waliName)}</p>
              <p style="margin:2px 0 0 0;font-size:10px;color:#334155;">NIP. ${escapeHtml(waliNip)}</p>
            </div>
          </div>
        </div>
      `;
    })
    .join('');

  const html = `
    <!DOCTYPE html>
    <html lang="id">
      <head>
        <base href="${origin}/" />
        <meta charset="UTF-8" />
        <title>Jadwal Pelajaran Rombel - ${escapeHtml(settings.schoolName || 'MI Islamiyah Rowosari')}</title>
        <style>
          @page { size: A4 landscape; margin: 10mm 12mm; }
          *, *::before, *::after {
            box-sizing: border-box;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
            color-adjust: exact !important;
          }
          body {
            font-family: Arial, Helvetica, sans-serif;
            color: #0f172a;
            margin: 0;
            padding: 0;
            font-size: 10.5px;
            background: #ffffff;
          }
          .schedule-page { width: 100%; }
          .page-break {
            page-break-after: always;
            break-after: page;
            margin-bottom: 24px;
          }
          @media print { .page-break { margin-bottom: 0; } }
          .doc-title { text-align: center; margin: 8px 0 10px 0; }
          .doc-title h3 {
            margin: 0;
            font-size: 14px;
            font-weight: 800;
            text-decoration: underline;
            text-transform: uppercase;
          }
          .doc-title p {
            margin: 2px 0 0 0;
            font-size: 10.5px;
            font-weight: 700;
            color: #047857;
          }
          .meta-table {
            width: 100%;
            border-collapse: collapse;
            margin-bottom: 10px;
            background: #f8fafc;
            border: 1px solid #cbd5e1;
          }
          .meta-table td {
            padding: 4px 7px;
            font-size: 10.5px;
            border: 1px solid #e2e8f0;
          }
          .m-label { width: 92px; font-weight: 700; color: #334155; }
          .m-colon { width: 10px; text-align: center; font-weight: 700; }
          .m-val { color: #0f172a; }
          .schedule-table {
            width: 100%;
            border-collapse: collapse;
            margin-bottom: 14px;
            table-layout: fixed;
          }
          .schedule-table th {
            background: #065f46 !important;
            color: #ffffff !important;
            font-size: 10px;
            font-weight: 800;
            text-transform: uppercase;
            padding: 6px 5px;
            border: 1px solid #065f46;
            text-align: center;
          }
          .schedule-table td {
            padding: 5px 6px;
            border: 1px solid #94a3b8;
            font-size: 9.8px;
            vertical-align: middle;
          }
          .schedule-table tbody tr:nth-child(even) td {
            background: #f8fafc !important;
          }
          .schedule-table tbody tr.break-row td {
            background: #fef3c7 !important;
            padding: 4px 6px;
          }
          .signs {
            display: flex;
            justify-content: space-between;
            padding: 0 36px;
            margin-top: 14px;
            page-break-inside: avoid;
            font-size: 10.5px;
          }
          .sign-box { text-align: center; width: 230px; }
          .sign-space { height: 48px; }
        </style>
      </head>
      <body>
        ${pagesHtml}
      </body>
    </html>
  `;

  printHtmlDocument(html);
}

interface EntryDraftForm {
  editingId: string | null;
  day: LessonDay;
  period: number;
  timeStart: string;
  timeEnd: string;
  subject: string;
  teacherName: string;
  isBreak: boolean;
}

export interface RombelScheduleWorkspaceProps {
  cls: ClassRoom;
  allClasses: ClassRoom[];
  teachers: Teacher[];
  settings: SchoolSettings;
  schedulesMap: Record<string, LessonScheduleEntry[]>;
  sharedAssets?: SharedSchoolAssets | null;
  onUpdateClassSchedule: (classRoom: ClassRoom, nextEntries: LessonScheduleEntry[]) => void;
  onClose?: () => void;
  isModal?: boolean;
}

export const RombelScheduleWorkspace: React.FC<RombelScheduleWorkspaceProps> = ({
  cls,
  allClasses,
  teachers,
  settings,
  schedulesMap,
  sharedAssets,
  onUpdateClassSchedule,
  onClose,
  isModal = false,
}) => {
  const [viewMode, setViewMode] = useState<'weekly' | 'edit_day'>('weekly');
  const [activeDay, setActiveDay] = useState<LessonDay>('Senin');
  const [copySourceId, setCopySourceId] = useState<string>('');
  const [includeStampAndSign, setIncludeStampAndSign] = useState(true);
  const [entryFormModal, setEntryFormModal] = useState<EntryDraftForm | null>(null);

  const entries = useMemo(
    () => getScheduleForClass(schedulesMap, cls, teachers),
    [schedulesMap, cls, teachers]
  );

  const homeroom =
    teachers.find((t) => t.id === cls.homeroomTeacherId) ||
    teachers.find((t) => t.assignedClass === cls.name);

  const dayEntries = useMemo(
    () => sortEntriesChronologically(entries.filter((e) => e.day === activeDay)),
    [entries, activeDay]
  );

  const weeklySlots = useMemo(() => {
    const slotMap = new Map<string, { key: string; timeStart: string; timeEnd: string }>();
    entries.forEach((e) => {
      const key = `${e.timeStart}-${e.timeEnd}`;
      if (!slotMap.has(key)) {
        slotMap.set(key, { key, timeStart: e.timeStart, timeEnd: e.timeEnd });
      }
    });
    return Array.from(slotMap.values()).sort((a, b) => a.timeStart.localeCompare(b.timeStart));
  }, [entries]);

  const totalLessonsCount = useMemo(
    () => entries.filter((e) => !e.isBreak).length,
    [entries]
  );

  const otherClasses = useMemo(
    () => allClasses.filter((c) => c.id !== cls.id),
    [allClasses, cls.id]
  );

  const openAddEntryModal = (options?: {
    day?: LessonDay;
    timeStart?: string;
    timeEnd?: string;
    isBreak?: boolean;
    period?: number;
  }) => {
    const targetDay = options?.day || activeDay;
    const sorted = sortEntriesChronologically(entries.filter((e) => e.day === targetDay));
    const last = sorted[sorted.length - 1];
    const defaultStart = options?.timeStart || (last ? last.timeEnd : '07:00');
    const isBreak = Boolean(options?.isBreak);
    const defaultEnd =
      options?.timeEnd || addMinutesToTimeStr(defaultStart, isBreak ? 20 : 35);
    const maxPeriod = sorted.reduce((acc, cur) => Math.max(acc, cur.period || 0), 0);

    setEntryFormModal({
      editingId: null,
      day: targetDay,
      period: options?.period ?? (isBreak ? 0 : maxPeriod + 1),
      timeStart: defaultStart,
      timeEnd: defaultEnd,
      subject: isBreak ? 'Istirahat' : '',
      teacherName: isBreak ? '' : homeroom?.name || '',
      isBreak,
    });
  };

  const openEditEntryModal = (entry: LessonScheduleEntry) => {
    setEntryFormModal({
      editingId: entry.id,
      day: entry.day,
      period: entry.period || 1,
      timeStart: entry.timeStart,
      timeEnd: entry.timeEnd,
      subject: entry.subject,
      teacherName: entry.teacherName || '',
      isBreak: Boolean(entry.isBreak),
    });
  };

  const handleSaveEntryModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!entryFormModal) return;

    const cleanSubject = entryFormModal.isBreak
      ? entryFormModal.subject.trim() || 'Istirahat'
      : entryFormModal.subject.trim();

    if (!cleanSubject) {
      showWarningToast('Nama mata pelajaran atau kegiatan wajib diisi.');
      return;
    }
    if (!entryFormModal.timeStart || !entryFormModal.timeEnd) {
      showWarningToast('Jam mulai dan jam selesai wajib diisi.');
      return;
    }

    if (entryFormModal.editingId) {
      const next = entries.map((item) =>
        item.id === entryFormModal.editingId
          ? {
              ...item,
              day: entryFormModal.day,
              period: entryFormModal.isBreak ? 0 : Math.max(1, Number(entryFormModal.period) || 1),
              timeStart: entryFormModal.timeStart,
              timeEnd: entryFormModal.timeEnd,
              subject: cleanSubject,
              teacherName: entryFormModal.isBreak ? '' : entryFormModal.teacherName.trim(),
              isBreak: entryFormModal.isBreak,
            }
          : item
      );
      onUpdateClassSchedule(cls, next);
      showSuccessToast(`Jadwal ${cleanSubject} (${entryFormModal.day}) berhasil diperbarui.`);
    } else {
      const newItem: LessonScheduleEntry = {
        id: `sch-${cls.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        day: entryFormModal.day,
        period: entryFormModal.isBreak ? 0 : Math.max(1, Number(entryFormModal.period) || 1),
        timeStart: entryFormModal.timeStart,
        timeEnd: entryFormModal.timeEnd,
        subject: cleanSubject,
        teacherName: entryFormModal.isBreak ? '' : entryFormModal.teacherName.trim(),
        isBreak: entryFormModal.isBreak,
      };
      onUpdateClassSchedule(cls, [...entries, newItem]);
      showSuccessToast(`${cleanSubject} ditambahkan ke hari ${entryFormModal.day}.`);
    }

    setActiveDay(entryFormModal.day);
    setEntryFormModal(null);
  };

  const handleUpdateEntry = (entryId: string, patch: Partial<LessonScheduleEntry>) => {
    const next = entries.map((e) => (e.id === entryId ? { ...e, ...patch } : e));
    onUpdateClassSchedule(cls, next);
  };

  const handleDeleteEntry = async (entry: LessonScheduleEntry, askConfirm = false) => {
    if (askConfirm) {
      const ok = await showConfirmDialog(
        'Hapus Jadwal Ini?',
        `Hapus "${entry.subject}" pada hari ${entry.day} (${entry.timeStart} - ${entry.timeEnd}) dari ${cls.name}?`
      );
      if (!ok) return;
    }
    const next = entries.filter((e) => e.id !== entry.id);
    onUpdateClassSchedule(cls, next);
    showSuccessToast(`"${entry.subject}" (${entry.day}) dihapus dari jadwal.`);
  };

  const handleClearDay = async () => {
    if (dayEntries.length === 0) return;
    const ok = await showConfirmDialog(
      `Hapus Jadwal Hari ${activeDay}?`,
      `Seluruh ${dayEntries.length} baris jadwal hari ${activeDay} untuk ${cls.name} akan dihapus. Lanjutkan?`
    );
    if (!ok) return;
    const next = entries.filter((e) => e.day !== activeDay);
    onUpdateClassSchedule(cls, next);
    showSuccessToast(`Seluruh jadwal hari ${activeDay} (${cls.name}) telah dihapus.`);
  };

  const handleClearAllClassSchedule = async () => {
    if (entries.length === 0) return;
    const ok = await showConfirmDialog(
      `Kosongkan Semua Jadwal ${cls.name}?`,
      `Semua jadwal Senin sampai Sabtu pada rombel ${cls.name} akan dihapus bersih agar Anda dapat mengisi ulang dari awal. Lanjutkan?`
    );
    if (!ok) return;
    onUpdateClassSchedule(cls, []);
    showSuccessToast(`Semua jadwal rombel ${cls.name} telah dikosongkan.`);
  };

  const handleCopyFromClass = () => {
    if (!copySourceId) {
      showWarningToast('Pilih rombel sumber terlebih dahulu.');
      return;
    }
    const srcCls = allClasses.find((c) => c.id === copySourceId);
    if (!srcCls) return;
    const srcEntries = getScheduleForClass(schedulesMap, srcCls, teachers);
    const srcHomeroomName =
      teachers.find((t) => t.id === srcCls.homeroomTeacherId)?.name ||
      teachers.find((t) => t.assignedClass === srcCls.name)?.name;
    const cloned: LessonScheduleEntry[] = srcEntries.map((item, idx) => ({
      ...item,
      id: `sch-${cls.id}-copy-${Date.now()}-${idx}`,
      teacherName: item.isBreak
        ? ''
        : item.teacherName === srcHomeroomName
        ? homeroom?.name || item.teacherName
        : item.teacherName,
    }));
    onUpdateClassSchedule(cls, cloned);
    showSuccessToast(`Jadwal dari ${srcCls.name} berhasil disalin ke ${cls.name}.`);
  };

  const handleResetToDefault = async () => {
    const ok = await showConfirmDialog(
      'Reset Jadwal Pelajaran?',
      `Jadwal pelajaran ${cls.name} akan dikembalikan ke template standar MI Islamiyah Rowosari. Lanjutkan?`
    );
    if (!ok) return;
    const defaults = createDefaultScheduleForClass(cls, teachers);
    onUpdateClassSchedule(cls, defaults);
    showSuccessToast(`Jadwal ${cls.name} dikembalikan ke template standar.`);
  };

  const hasCloudStampOrSign = Boolean(
    sharedAssets?.customStampUrl || sharedAssets?.customSignatureUrl
  );

  let weeklyJpNum = 0;

  return (
    <div
      className={`bg-white flex flex-col overflow-hidden ${
        isModal
          ? 'rounded-3xl shadow-2xl w-full max-w-6xl max-h-[92vh] border border-slate-200'
          : 'rounded-3xl shadow-xs border border-slate-200'
      }`}
    >
      {/* Header */}
      <div className="bg-gradient-to-br from-emerald-800 via-emerald-900 to-slate-900 p-5 text-white flex flex-col lg:flex-row lg:items-center justify-between gap-3 shrink-0">
        <div>
          <div className="flex items-center space-x-2 text-[10px] font-black uppercase tracking-widest text-emerald-300">
            <CalendarDays className="w-3.5 h-3.5" />
            <span>
              Jadwal Pelajaran Rombel • TA {cls.academicYear || settings.activeAcademicYear}
            </span>
          </div>
          <h3 className="text-lg sm:text-xl font-black uppercase tracking-tight mt-0.5">
            Jadwal Pelajaran — {cls.name}
          </h3>
          <p className="text-xs text-emerald-100/80 font-medium mt-0.5">
            Wali Kelas: <strong className="text-white">{homeroom?.name || 'Belum Ditentukan'}</strong> • Total{' '}
            <strong className="text-white">{totalLessonsCount} JP / Minggu</strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start lg:self-center">
          <button
            type="button"
            onClick={() => openAddEntryModal({ day: activeDay, isBreak: false })}
            className="px-3.5 py-2 rounded-xl bg-white text-emerald-900 hover:bg-emerald-50 font-black text-xs uppercase tracking-wider flex items-center space-x-1.5 shadow-md cursor-pointer"
          >
            <Plus className="w-4 h-4 text-emerald-700" />
            <span>Tambah Mapel</span>
          </button>

          <button
            type="button"
            onClick={() =>
              printRombelSchedulesHtml([cls], schedulesMap, teachers, settings, {
                sharedAssets,
                includeStampAndSign,
              })
            }
            className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs uppercase tracking-wider flex items-center space-x-1.5 shadow-md cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            <span>Cetak Jadwal</span>
          </button>

          <button
            type="button"
            onClick={handleResetToDefault}
            className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold text-xs flex items-center space-x-1.5 cursor-pointer"
            title="Isi ulang dari template jadwal standar MI"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Template</span>
          </button>

          <button
            type="button"
            onClick={handleClearAllClassSchedule}
            disabled={entries.length === 0}
            className="px-3 py-2 rounded-xl bg-rose-500/20 hover:bg-rose-500/35 text-rose-100 border border-rose-400/30 font-bold text-xs flex items-center space-x-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            title="Hapus seluruh jadwal pelajaran di rombel ini"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Kosongkan</span>
          </button>

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer"
              title="Tutup"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>
      </div>

      {/* Mode Switcher, TTD/Stempel Toggle & Copy Toolbar */}
      <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex flex-col xl:flex-row xl:items-center justify-between gap-3 shrink-0">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5 bg-white p-1 rounded-2xl border border-slate-200 self-start">
            <button
              type="button"
              onClick={() => setViewMode('weekly')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-black flex items-center space-x-1.5 cursor-pointer transition-all ${
                viewMode === 'weekly'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>Tabel Mingguan (Senin – Sabtu)</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('edit_day')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-black flex items-center space-x-1.5 cursor-pointer transition-all ${
                viewMode === 'edit_day'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <Edit2 className="w-3.5 h-3.5" />
              <span>Edit Cepat per Hari</span>
            </button>
          </div>

          {hasCloudStampOrSign && (
            <label className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeStampAndSign}
                onChange={(e) => setIncludeStampAndSign(e.target.checked)}
                className="rounded accent-emerald-600"
              />
              <Stamp className="w-3.5 h-3.5 text-emerald-600" />
              <span>Sertakan TTD &amp; Stempel Cloud saat Cetak</span>
            </label>
          )}
        </div>

        {otherClasses.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-bold text-slate-500">Salin dari rombel:</span>
            <select
              value={copySourceId}
              onChange={(e) => setCopySourceId(e.target.value)}
              className="px-3 py-1.5 bg-white border border-slate-300 rounded-xl font-bold text-slate-800 cursor-pointer"
            >
              <option value="">-- Pilih Rombel --</option>
              {otherClasses.map((oc) => (
                <option key={oc.id} value={oc.id}>
                  {oc.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleCopyFromClass}
              className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-900 text-white font-black text-[11px] flex items-center space-x-1 cursor-pointer"
            >
              <Copy className="w-3 h-3" />
              <span>Salin</span>
            </button>
          </div>
        )}
      </div>

      {/* Body */}
      <div className="p-4 sm:p-6 overflow-y-auto flex-1 space-y-4">
        {viewMode === 'weekly' && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
              <span>
                Klik sel jadwal mana saja untuk <strong>Edit / Hapus</strong> langsung, atau klik tanda <strong>+</strong> pada kolom kosong untuk menambah mata pelajaran baru.
              </span>
            </div>

            <div className="border border-slate-200 rounded-2xl overflow-x-auto">
              <table className="w-full border-collapse text-xs min-w-[820px]">
                <thead>
                  <tr className="bg-emerald-800 text-white uppercase text-[10.5px] font-black tracking-wider">
                    <th className="py-3 px-2.5 text-center w-12 border-r border-emerald-700">
                      Jam
                    </th>
                    <th className="py-3 px-2.5 text-center w-28 border-r border-emerald-700">
                      Waktu
                    </th>
                    {LESSON_DAYS.map((day) => (
                      <th
                        key={day}
                        className="py-2.5 px-2.5 text-center border-r border-emerald-700 last:border-r-0"
                      >
                        <div className="flex items-center justify-center space-x-1.5">
                          <span>{day}</span>
                          <button
                            type="button"
                            onClick={() => openAddEntryModal({ day, isBreak: false })}
                            className="p-1 rounded-md bg-emerald-700/80 hover:bg-emerald-500 text-white cursor-pointer"
                            title={`Tambah mapel di hari ${day}`}
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setActiveDay(day);
                              setViewMode('edit_day');
                            }}
                            className="p-1 rounded-md bg-emerald-700/80 hover:bg-emerald-600 text-emerald-100 cursor-pointer"
                            title={`Edit daftar jadwal hari ${day}`}
                          >
                            <Edit2 className="w-3 h-3" />
                          </button>
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {weeklySlots.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-10 text-center text-slate-500 font-semibold space-y-3">
                        <div>Belum ada jadwal pelajaran di rombel {cls.name}.</div>
                        <div className="flex items-center justify-center gap-2">
                          <button
                            type="button"
                            onClick={() => openAddEntryModal({ day: 'Senin', isBreak: false })}
                            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs inline-flex items-center space-x-1.5 cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Tambah Jadwal Pertama</span>
                          </button>
                          <button
                            type="button"
                            onClick={handleResetToDefault}
                            className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-black text-xs inline-flex items-center space-x-1.5 cursor-pointer"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>Isi Template Standar MI</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    weeklySlots.map((slot) => {
                      const allMatchBreak = LESSON_DAYS.every((day) => {
                        const match = entries.find(
                          (e) => e.day === day && `${e.timeStart}-${e.timeEnd}` === slot.key
                        );
                        return !match || match.isBreak;
                      });
                      const hasAnyLesson = LESSON_DAYS.some((day) => {
                        const match = entries.find(
                          (e) =>
                            e.day === day &&
                            `${e.timeStart}-${e.timeEnd}` === slot.key &&
                            !e.isBreak
                        );
                        return Boolean(match);
                      });
                      const isPureBreak = allMatchBreak && !hasAnyLesson;
                      if (!isPureBreak) {
                        weeklyJpNum += 1;
                      }
                      const currentSlotJp = weeklyJpNum;

                      if (isPureBreak) {
                        return (
                          <tr key={slot.key} className="bg-amber-50/90">
                            <td className="py-2 px-2 text-center font-bold text-amber-800 border-r border-amber-200">
                              -
                            </td>
                            <td className="py-2 px-2 text-center font-mono font-bold text-amber-900 border-r border-amber-200 whitespace-nowrap">
                              {slot.timeStart} - {slot.timeEnd}
                            </td>
                            <td
                              colSpan={6}
                              className="py-2 px-3 text-center font-black uppercase tracking-widest text-amber-800 text-[11px]"
                            >
                              ISTIRAHAT
                            </td>
                          </tr>
                        );
                      }

                      return (
                        <tr key={slot.key} className="hover:bg-slate-50/90">
                          <td className="py-2.5 px-2 text-center font-black text-slate-700 border-r border-slate-200">
                            {currentSlotJp}
                          </td>
                          <td className="py-2.5 px-2 text-center font-mono font-bold text-slate-700 border-r border-slate-200 whitespace-nowrap">
                            {slot.timeStart} - {slot.timeEnd}
                          </td>
                          {LESSON_DAYS.map((day) => {
                            const cell = entries.find(
                              (e) => e.day === day && `${e.timeStart}-${e.timeEnd}` === slot.key
                            );
                            if (!cell) {
                              return (
                                <td
                                  key={day}
                                  onClick={() =>
                                    openAddEntryModal({
                                      day,
                                      timeStart: slot.timeStart,
                                      timeEnd: slot.timeEnd,
                                      period: currentSlotJp,
                                      isBreak: false,
                                    })
                                  }
                                  className="py-2.5 px-2.5 text-center text-slate-300 border-r border-slate-200 last:border-r-0 cursor-pointer hover:bg-emerald-50/60 hover:text-emerald-700 group transition-colors"
                                  title={`Tambah jadwal hari ${day} (${slot.timeStart} - ${slot.timeEnd})`}
                                >
                                  <span className="inline-flex items-center justify-center w-6 h-6 rounded-lg group-hover:bg-emerald-100">
                                    <Plus className="w-3.5 h-3.5 opacity-40 group-hover:opacity-100" />
                                  </span>
                                </td>
                              );
                            }
                            if (cell.isBreak) {
                              return (
                                <td
                                  key={day}
                                  onClick={() => openEditEntryModal(cell)}
                                  className="py-2 px-2 text-center bg-amber-50 font-black text-amber-800 text-[11px] border-r border-slate-200 last:border-r-0 cursor-pointer hover:bg-amber-100"
                                  title="Klik untuk edit atau hapus"
                                >
                                  {cell.subject || 'Istirahat'}
                                </td>
                              );
                            }
                            return (
                              <td
                                key={day}
                                onClick={() => openEditEntryModal(cell)}
                                className="py-2 px-2.5 border-r border-slate-200 last:border-r-0 cursor-pointer hover:bg-emerald-50/60 transition-colors group relative"
                                title="Klik untuk edit atau hapus jadwal ini"
                              >
                                <div className="flex items-start justify-between gap-1">
                                  <div className="min-w-0">
                                    <div className="font-extrabold text-slate-900 leading-snug">
                                      {cell.subject}
                                    </div>
                                    {cell.teacherName && (
                                      <div className="text-[10.5px] text-slate-500 font-medium mt-0.5 truncate max-w-[140px]">
                                        {cell.teacherName}
                                      </div>
                                    )}
                                  </div>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleDeleteEntry(cell, true);
                                    }}
                                    className="opacity-0 group-hover:opacity-100 p-1 rounded-md text-rose-500 hover:bg-rose-100 transition-opacity shrink-0 cursor-pointer"
                                    title="Hapus"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                  </button>
                                </div>
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {viewMode === 'edit_day' && (
          <div className="space-y-4">
            {/* Day Tabs & Action Buttons */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {LESSON_DAYS.map((day) => {
                  const count = entries.filter((e) => e.day === day && !e.isBreak).length;
                  const isAct = activeDay === day;
                  return (
                    <button
                      key={day}
                      type="button"
                      onClick={() => setActiveDay(day)}
                      className={`px-3.5 py-2 rounded-xl text-xs font-black transition-all cursor-pointer ${
                        isAct
                          ? 'bg-emerald-600 text-white shadow-sm'
                          : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                      }`}
                    >
                      {day} ({count} JP)
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => openAddEntryModal({ day: activeDay, isBreak: false })}
                  className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black flex items-center space-x-1.5 cursor-pointer shadow-xs"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Tambah Mapel</span>
                </button>
                <button
                  type="button"
                  onClick={() => openAddEntryModal({ day: activeDay, isBreak: true })}
                  className="px-3 py-2 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 text-xs font-black flex items-center space-x-1 cursor-pointer"
                >
                  <Clock className="w-3.5 h-3.5" />
                  <span>+ Jam Istirahat</span>
                </button>
                {dayEntries.length > 0 && (
                  <button
                    type="button"
                    onClick={handleClearDay}
                    className="px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-black flex items-center space-x-1 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Hapus Hari {activeDay}</span>
                  </button>
                )}
              </div>
            </div>

            <datalist id={`mi-subjects-${cls.id}`}>
              {MI_SUBJECT_SUGGESTIONS.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
            <datalist id={`mi-teachers-${cls.id}`}>
              {teachers.map((t) => (
                <option key={t.id} value={t.name} />
              ))}
            </datalist>

            {/* Editable Day Table */}
            <div className="border border-slate-200 rounded-2xl overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs min-w-[720px]">
                <thead>
                  <tr className="bg-slate-100 text-slate-600 uppercase text-[10px] font-black tracking-wider">
                    <th className="py-2.5 px-3 w-16 text-center">Jam Ke</th>
                    <th className="py-2.5 px-3 w-44">Waktu (Mulai - Selesai)</th>
                    <th className="py-2.5 px-3">Mata Pelajaran / Kegiatan</th>
                    <th className="py-2.5 px-3 w-56">Guru Pengampu</th>
                    <th className="py-2.5 px-3 w-24 text-center">Istirahat</th>
                    <th className="py-2.5 px-3 w-24 text-center">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {dayEntries.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-500 font-semibold">
                        Belum ada jadwal di hari {activeDay}. Klik <strong>+ Tambah Mapel</strong>.
                      </td>
                    </tr>
                  ) : (
                    dayEntries.map((item) => (
                      <tr
                        key={item.id}
                        className={item.isBreak ? 'bg-amber-50/70' : 'hover:bg-slate-50'}
                      >
                        <td className="py-2 px-3 text-center">
                          {item.isBreak ? (
                            <span className="text-[11px] font-black text-amber-800">-</span>
                          ) : (
                            <input
                              type="number"
                              min={1}
                              max={12}
                              value={item.period || 1}
                              onChange={(e) =>
                                handleUpdateEntry(item.id, {
                                  period: Math.max(1, Number(e.target.value) || 1),
                                })
                              }
                              className="w-12 px-2 py-1.5 text-center bg-white border border-slate-200 rounded-lg font-black text-slate-900"
                            />
                          )}
                        </td>
                        <td className="py-2 px-3">
                          <div className="flex items-center space-x-1">
                            <input
                              type="time"
                              value={item.timeStart}
                              onChange={(e) =>
                                handleUpdateEntry(item.id, { timeStart: e.target.value })
                              }
                              className="px-2 py-1.5 bg-white border border-slate-200 rounded-lg font-mono font-bold text-slate-900 text-[11px]"
                            />
                            <span className="text-slate-400 font-bold">-</span>
                            <input
                              type="time"
                              value={item.timeEnd}
                              onChange={(e) =>
                                handleUpdateEntry(item.id, { timeEnd: e.target.value })
                              }
                              className="px-2 py-1.5 bg-white border border-slate-200 rounded-lg font-mono font-bold text-slate-900 text-[11px]"
                            />
                          </div>
                        </td>
                        <td className="py-2 px-3">
                          <input
                            type="text"
                            list={`mi-subjects-${cls.id}`}
                            value={item.subject}
                            onChange={(e) =>
                              handleUpdateEntry(item.id, { subject: e.target.value })
                            }
                            placeholder="Nama Mata Pelajaran"
                            className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-lg font-bold text-slate-900 focus:outline-hidden focus:border-emerald-600"
                          />
                        </td>
                        <td className="py-2 px-3">
                          <input
                            type="text"
                            list={`mi-teachers-${cls.id}`}
                            disabled={Boolean(item.isBreak)}
                            value={item.isBreak ? '' : item.teacherName || ''}
                            onChange={(e) =>
                              handleUpdateEntry(item.id, { teacherName: e.target.value })
                            }
                            placeholder={item.isBreak ? '-' : 'Nama Guru Pengampu'}
                            className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-lg font-semibold text-slate-800 disabled:bg-amber-50/40 disabled:text-slate-400"
                          />
                        </td>
                        <td className="py-2 px-3 text-center">
                          <input
                            type="checkbox"
                            checked={Boolean(item.isBreak)}
                            onChange={(e) =>
                              handleUpdateEntry(item.id, {
                                isBreak: e.target.checked,
                                subject: e.target.checked
                                  ? 'Istirahat'
                                  : item.subject === 'Istirahat'
                                  ? 'Mata Pelajaran'
                                  : item.subject,
                                teacherName: e.target.checked ? '' : homeroom?.name || '',
                              })
                            }
                            className="w-4 h-4 rounded accent-amber-600 cursor-pointer"
                          />
                        </td>
                        <td className="py-2 px-3 text-center">
                          <div className="flex items-center justify-center space-x-1">
                            <button
                              type="button"
                              onClick={() => openEditEntryModal(item)}
                              className="p-1.5 rounded-lg text-emerald-700 hover:bg-emerald-50 cursor-pointer"
                              title="Edit via Form"
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteEntry(item, false)}
                              className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                              title="Hapus Baris"
                            >
                              <Trash2 className="w-4 h-4" />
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
      </div>

      {/* Add / Edit Single Schedule Entry Modal */}
      {entryFormModal && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget) setEntryFormModal(null);
          }}
        >
          <div className="bg-white rounded-3xl shadow-2xl max-w-md w-full overflow-hidden border border-slate-200">
            <div className="bg-gradient-to-r from-emerald-700 to-slate-900 p-4 sm:p-5 text-white flex items-center justify-between">
              <div>
                <div className="text-[10px] font-black uppercase tracking-widest text-emerald-300">
                  {cls.name} • {entryFormModal.editingId ? 'Edit Jadwal' : 'Tambah Jadwal Baru'}
                </div>
                <h4 className="text-base font-black uppercase tracking-tight">
                  {entryFormModal.editingId ? 'Ubah Mata Pelajaran' : 'Tambah Mata Pelajaran'}
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setEntryFormModal(null)}
                className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEntryModal} className="p-5 space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-black uppercase text-slate-600 mb-1">
                    Hari
                  </label>
                  <select
                    value={entryFormModal.day}
                    onChange={(e) =>
                      setEntryFormModal((prev) =>
                        prev ? { ...prev, day: e.target.value as LessonDay } : prev
                      )
                    }
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-900"
                  >
                    {LESSON_DAYS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-black uppercase text-slate-600 mb-1">
                    Jam Ke
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={12}
                    disabled={entryFormModal.isBreak}
                    value={entryFormModal.isBreak ? 0 : entryFormModal.period}
                    onChange={(e) =>
                      setEntryFormModal((prev) =>
                        prev
                          ? { ...prev, period: Math.max(1, Number(e.target.value) || 1) }
                          : prev
                      )
                    }
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-black text-slate-900 disabled:opacity-50"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-black uppercase text-slate-600 mb-1">
                    Waktu Mulai
                  </label>
                  <input
                    type="time"
                    value={entryFormModal.timeStart}
                    onChange={(e) =>
                      setEntryFormModal((prev) =>
                        prev ? { ...prev, timeStart: e.target.value } : prev
                      )
                    }
                    required
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-mono font-bold text-slate-900"
                  />
                </div>
                <div>
                  <label className="block font-black uppercase text-slate-600 mb-1">
                    Waktu Selesai
                  </label>
                  <input
                    type="time"
                    value={entryFormModal.timeEnd}
                    onChange={(e) =>
                      setEntryFormModal((prev) =>
                        prev ? { ...prev, timeEnd: e.target.value } : prev
                      )
                    }
                    required
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-mono font-bold text-slate-900"
                  />
                </div>
              </div>

              <label className="flex items-center space-x-2 p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 font-bold cursor-pointer">
                <input
                  type="checkbox"
                  checked={entryFormModal.isBreak}
                  onChange={(e) =>
                    setEntryFormModal((prev) =>
                      prev
                        ? {
                            ...prev,
                            isBreak: e.target.checked,
                            subject: e.target.checked
                              ? 'Istirahat'
                              : prev.subject === 'Istirahat'
                              ? ''
                              : prev.subject,
                            teacherName: e.target.checked ? '' : prev.teacherName || homeroom?.name || '',
                          }
                        : prev
                    )
                  }
                  className="rounded accent-amber-600"
                />
                <span>Tandai sebagai Jam Istirahat</span>
              </label>

              <div>
                <label className="block font-black uppercase text-slate-600 mb-1">
                  Mata Pelajaran / Kegiatan
                </label>
                <input
                  type="text"
                  list={`modal-subjects-${cls.id}`}
                  value={entryFormModal.subject}
                  onChange={(e) =>
                    setEntryFormModal((prev) =>
                      prev ? { ...prev, subject: e.target.value } : prev
                    )
                  }
                  placeholder="Contoh: Matematika, Fikih, Bahasa Arab..."
                  required
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-900 focus:bg-white focus:border-emerald-600 outline-hidden"
                />
                <datalist id={`modal-subjects-${cls.id}`}>
                  {MI_SUBJECT_SUGGESTIONS.map((s) => (
                    <option key={s} value={s} />
                  ))}
                </datalist>
              </div>

              {!entryFormModal.isBreak && (
                <div>
                  <label className="block font-black uppercase text-slate-600 mb-1">
                    Guru Pengampu
                  </label>
                  <input
                    type="text"
                    list={`modal-teachers-${cls.id}`}
                    value={entryFormModal.teacherName}
                    onChange={(e) =>
                      setEntryFormModal((prev) =>
                        prev ? { ...prev, teacherName: e.target.value } : prev
                      )
                    }
                    placeholder="Nama guru pengampu"
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-semibold text-slate-900 focus:bg-white focus:border-emerald-600 outline-hidden"
                  />
                  <datalist id={`modal-teachers-${cls.id}`}>
                    {teachers.map((t) => (
                      <option key={t.id} value={t.name} />
                    ))}
                  </datalist>
                </div>
              )}

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                {entryFormModal.editingId ? (
                  <button
                    type="button"
                    onClick={() => {
                      const target = entries.find((item) => item.id === entryFormModal.editingId);
                      setEntryFormModal(null);
                      if (target) handleDeleteEntry(target, true);
                    }}
                    className="px-3.5 py-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-black uppercase tracking-wider flex items-center space-x-1 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Hapus</span>
                  </button>
                ) : (
                  <div />
                )}

                <div className="flex items-center space-x-2">
                  <button
                    type="button"
                    onClick={() => setEntryFormModal(null)}
                    className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-600 font-black uppercase tracking-wider hover:bg-slate-50 cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black uppercase tracking-wider flex items-center space-x-1.5 shadow-md cursor-pointer"
                  >
                    <Check className="w-4 h-4" />
                    <span>Simpan</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

interface ClassScheduleModalProps {
  cls: ClassRoom;
  allClasses: ClassRoom[];
  teachers: Teacher[];
  settings: SchoolSettings;
  schedulesMap: Record<string, LessonScheduleEntry[]>;
  sharedAssets?: SharedSchoolAssets | null;
  onUpdateClassSchedule: (classRoom: ClassRoom, nextEntries: LessonScheduleEntry[]) => void;
  onClose: () => void;
}

export const ClassScheduleModal: React.FC<ClassScheduleModalProps> = ({
  cls,
  allClasses,
  teachers,
  settings,
  schedulesMap,
  sharedAssets,
  onUpdateClassSchedule,
  onClose,
}) => {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-950/75 backdrop-blur-xs animate-in fade-in"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <RombelScheduleWorkspace
        cls={cls}
        allClasses={allClasses}
        teachers={teachers}
        settings={settings}
        schedulesMap={schedulesMap}
        sharedAssets={sharedAssets}
        onUpdateClassSchedule={onUpdateClassSchedule}
        onClose={onClose}
        isModal
      />
    </div>
  );
};
