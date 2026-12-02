import React, { useMemo, useState } from 'react';
import {
  CalendarDays,
  Clock,
  Copy,
  Edit2,
  LayoutGrid,
  Plus,
  Printer,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import { ClassRoom, LessonDay, LessonScheduleEntry, SchoolSettings, Teacher } from '../types';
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
    { start: '09:20', end: '09:40' }, // Istirahat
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
  settings: SchoolSettings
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

  const pagesHtml = targetClasses
    .map((cls, pageIdx) => {
      const entries = getScheduleForClass(schedulesMap, cls, teachers);
      const homeroom =
        teachers.find((t) => t.id === cls.homeroomTeacherId) ||
        teachers.find((t) => t.assignedClass === cls.name);
      const waliName = homeroom ? homeroom.name : 'Belum Ditentukan';
      const waliNip = homeroom?.nip && homeroom.nip !== '-' ? homeroom.nip : '-';
      const yearLabel = cls.academicYear || settings.activeAcademicYear || '2026/2027';

      // Collect unique time slots across Monday–Saturday sorted chronologically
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

      // Re-number non-break rows cleanly if needed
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
              <div class="sign-space"></div>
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
          .sign-space { height: 46px; }
        </style>
      </head>
      <body>
        ${pagesHtml}
      </body>
    </html>
  `;

  printHtmlDocument(html);
}

interface ClassScheduleModalProps {
  cls: ClassRoom;
  allClasses: ClassRoom[];
  teachers: Teacher[];
  settings: SchoolSettings;
  schedulesMap: Record<string, LessonScheduleEntry[]>;
  onUpdateClassSchedule: (classRoom: ClassRoom, nextEntries: LessonScheduleEntry[]) => void;
  onClose: () => void;
}

export const ClassScheduleModal: React.FC<ClassScheduleModalProps> = ({
  cls,
  allClasses,
  teachers,
  settings,
  schedulesMap,
  onUpdateClassSchedule,
  onClose,
}) => {
  const [viewMode, setViewMode] = useState<'weekly' | 'edit_day'>('weekly');
  const [activeDay, setActiveDay] = useState<LessonDay>('Senin');
  const [copySourceId, setCopySourceId] = useState<string>('');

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

  // Weekly grid unique time slots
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

  const handleAddEntryForDay = (isBreak = false) => {
    const sorted = sortEntriesChronologically(entries.filter((e) => e.day === activeDay));
    const last = sorted[sorted.length - 1];
    const nextStart = last ? last.timeEnd : '07:00';
    const nextEnd = addMinutesToTimeStr(nextStart, isBreak ? 20 : 35);
    const maxPeriod = sorted.reduce((acc, cur) => Math.max(acc, cur.period || 0), 0);

    const newItem: LessonScheduleEntry = {
      id: `sch-${cls.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      day: activeDay,
      period: isBreak ? 0 : maxPeriod + 1,
      timeStart: nextStart,
      timeEnd: nextEnd,
      subject: isBreak ? 'Istirahat' : 'Mata Pelajaran Baru',
      teacherName: isBreak ? '' : homeroom?.name || '',
      isBreak,
    };

    onUpdateClassSchedule(cls, [...entries, newItem]);
    showSuccessToast(
      isBreak
        ? `Jam istirahat ditambahkan ke hari ${activeDay}.`
        : `Jam ke-${maxPeriod + 1} ditambahkan ke hari ${activeDay}.`
    );
  };

  const handleUpdateEntry = (
    entryId: string,
    patch: Partial<LessonScheduleEntry>
  ) => {
    const next = entries.map((e) => (e.id === entryId ? { ...e, ...patch } : e));
    onUpdateClassSchedule(cls, next);
  };

  const handleDeleteEntry = (entryId: string) => {
    const next = entries.filter((e) => e.id !== entryId);
    onUpdateClassSchedule(cls, next);
  };

  const handleCopyFromClass = () => {
    if (!copySourceId) {
      showWarningToast('Pilih rombel sumber terlebih dahulu.');
      return;
    }
    const srcCls = allClasses.find((c) => c.id === copySourceId);
    if (!srcCls) return;
    const srcEntries = getScheduleForClass(schedulesMap, srcCls, teachers);
    const cloned: LessonScheduleEntry[] = srcEntries.map((item, idx) => ({
      ...item,
      id: `sch-${cls.id}-copy-${Date.now()}-${idx}`,
      teacherName:
        item.isBreak
          ? ''
          : item.teacherName ===
              (teachers.find((t) => t.id === srcCls.homeroomTeacherId)?.name ||
                teachers.find((t) => t.assignedClass === srcCls.name)?.name)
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

  let weeklyJpNum = 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-950/75 backdrop-blur-xs animate-in fade-in"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white rounded-3xl shadow-2xl w-full max-w-6xl max-h-[92vh] flex flex-col overflow-hidden border border-slate-200">
        {/* Header */}
        <div className="bg-gradient-to-br from-emerald-800 via-emerald-900 to-slate-900 p-5 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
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

          <div className="flex flex-wrap items-center gap-2 self-start sm:self-center">
            <button
              type="button"
              onClick={() => printRombelSchedulesHtml([cls], schedulesMap, teachers, settings)}
              className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs uppercase tracking-wider flex items-center space-x-1.5 shadow-md cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>Cetak Jadwal</span>
            </button>
            <button
              type="button"
              onClick={handleResetToDefault}
              className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold text-xs flex items-center space-x-1.5 cursor-pointer"
              title="Reset ke template jadwal standar MI"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Template</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer"
              title="Tutup"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Mode Switcher & Copy Toolbar */}
        <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3 shrink-0">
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
              <span>Edit Jadwal per Hari</span>
            </button>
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
                  Klik pada salah satu hari atau tombol <strong>Edit Hari Ini</strong> untuk mengubah mata pelajaran, jam, maupun guru pengampu.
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
                              onClick={() => {
                                setActiveDay(day);
                                setViewMode('edit_day');
                              }}
                              className="p-1 rounded-md bg-emerald-700/80 hover:bg-emerald-600 text-emerald-100 cursor-pointer"
                              title={`Edit jadwal hari ${day}`}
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
                        <td colSpan={8} className="py-10 text-center text-slate-500 font-semibold">
                          Belum ada jadwal pelajaran. Buka tab <strong>Edit Jadwal per Hari</strong> untuk menambahkan.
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
                              {weeklyJpNum}
                            </td>
                            <td className="py-2.5 px-2 text-center font-mono font-bold text-slate-700 border-r border-slate-200 whitespace-nowrap">
                              {slot.timeStart} - {slot.timeEnd}
                            </td>
                            {LESSON_DAYS.map((day) => {
                              const cell = entries.find(
                                (e) =>
                                  e.day === day && `${e.timeStart}-${e.timeEnd}` === slot.key
                              );
                              if (!cell) {
                                return (
                                  <td
                                    key={day}
                                    onClick={() => {
                                      setActiveDay(day);
                                      setViewMode('edit_day');
                                    }}
                                    className="py-2.5 px-2.5 text-center text-slate-300 border-r border-slate-200 last:border-r-0 cursor-pointer hover:bg-emerald-50/40"
                                  >
                                    —
                                  </td>
                                );
                              }
                              if (cell.isBreak) {
                                return (
                                  <td
                                    key={day}
                                    onClick={() => {
                                      setActiveDay(day);
                                      setViewMode('edit_day');
                                    }}
                                    className="py-2 px-2 text-center bg-amber-50 font-black text-amber-800 text-[11px] border-r border-slate-200 last:border-r-0 cursor-pointer"
                                  >
                                    {cell.subject || 'Istirahat'}
                                  </td>
                                );
                              }
                              return (
                                <td
                                  key={day}
                                  onClick={() => {
                                    setActiveDay(day);
                                    setViewMode('edit_day');
                                  }}
                                  className="py-2 px-2.5 border-r border-slate-200 last:border-r-0 cursor-pointer hover:bg-emerald-50/60 transition-colors"
                                  title="Klik untuk mengedit jadwal hari ini"
                                >
                                  <div className="font-extrabold text-slate-900 leading-snug">
                                    {cell.subject}
                                  </div>
                                  {cell.teacherName && (
                                    <div className="text-[10.5px] text-slate-500 font-medium mt-0.5 truncate max-w-[150px]">
                                      {cell.teacherName}
                                    </div>
                                  )}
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
              {/* Day Tabs */}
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
                    onClick={() => handleAddEntryForDay(false)}
                    className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black flex items-center space-x-1.5 cursor-pointer shadow-xs"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Tambah Mapel</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAddEntryForDay(true)}
                    className="px-3 py-2 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 text-xs font-black flex items-center space-x-1 cursor-pointer"
                  >
                    <Clock className="w-3.5 h-3.5" />
                    <span>+ Jam Istirahat</span>
                  </button>
                </div>
              </div>

              {/* Datalists for fast subject & teacher selection */}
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
                <table className="w-full text-left border-collapse text-xs min-w-[700px]">
                  <thead>
                    <tr className="bg-slate-100 text-slate-600 uppercase text-[10px] font-black tracking-wider">
                      <th className="py-2.5 px-3 w-16 text-center">Jam Ke</th>
                      <th className="py-2.5 px-3 w-44">Waktu (Mulai - Selesai)</th>
                      <th className="py-2.5 px-3">Mata Pelajaran / Kegiatan</th>
                      <th className="py-2.5 px-3 w-56">Guru Pengampu</th>
                      <th className="py-2.5 px-3 w-24 text-center">Istirahat</th>
                      <th className="py-2.5 px-3 w-16 text-center">Hapus</th>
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
                            <button
                              type="button"
                              onClick={() => handleDeleteEntry(item.id)}
                              className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                              title="Hapus Baris"
                            >
                              <Trash2 className="w-4 h-4" />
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
        </div>
      </div>
    </div>
  );
};
