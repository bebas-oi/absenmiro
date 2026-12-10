import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Building,
  CalendarDays,
  Cloud,
  Printer,
  Stamp,
  Users,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  ClassRoom,
  LessonScheduleEntry,
  RombelScheduleRecord,
  SharedSchoolAssets,
} from '../types';
import {
  batchSaveCloudRombelSchedules,
  saveCloudRombelSchedule,
  subscribeCloudRombelSchedules,
  subscribeCloudSchoolAssets,
} from '../services/firestoreService';
import {
  RombelScheduleWorkspace,
  getScheduleForClass,
  loadRombelSchedules,
  printRombelSchedulesHtml,
  saveRombelSchedules,
} from './ClassScheduleModal';
import { showWarningToast } from '../utils/alerts';

interface PendingSaveEntry {
  timer: ReturnType<typeof setTimeout>;
  record: RombelScheduleRecord;
}

export const LessonSchedulesView: React.FC = () => {
  const {
    classes,
    accessibleClasses,
    teachers,
    settings,
    isGuru,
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

  const [schedulesMap, setSchedulesMap] = useState<Record<string, LessonScheduleEntry[]>>(() =>
    loadRombelSchedules()
  );
  const [sharedAssets, setSharedAssets] = useState<SharedSchoolAssets | null>(null);
  const [cloudSynced, setCloudSynced] = useState(false);

  const schedulesMapRef = useRef<Record<string, LessonScheduleEntry[]>>(schedulesMap);
  schedulesMapRef.current = schedulesMap;
  const classesRef = useRef<ClassRoom[]>(classes);
  classesRef.current = classes;
  const hasSyncedInitialSchedulesRef = useRef(false);
  const pendingSavesRef = useRef<Record<string, PendingSaveEntry>>({});

  useEffect(() => {
    if (sortedClasses.length === 0) {
      if (selectedClassId) setSelectedClassId('');
      return;
    }
    const stillExists = sortedClasses.some((c) => c.id === selectedClassId);
    if (!stillExists) {
      setSelectedClassId(sortedClasses[0].id);
    }
  }, [sortedClasses, selectedClassId]);

  useEffect(() => {
    const unsubSchedules = subscribeCloudRombelSchedules((cloudRecords) => {
      setCloudSynced(true);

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

    const unsubAssets = subscribeCloudSchoolAssets((assets) => {
      setSharedAssets(assets);
    });

    return () => {
      unsubSchedules();
      unsubAssets();
      const pendingKeys = Object.keys(pendingSavesRef.current);
      pendingKeys.forEach((key) => {
        const pending = pendingSavesRef.current[key];
        if (pending) {
          clearTimeout(pending.timer);
          saveCloudRombelSchedule(pending.record).catch(() => {});
          delete pendingSavesRef.current[key];
        }
      });
    };
  }, []);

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

    const existing = pendingSavesRef.current[classRoom.id];
    if (existing) {
      clearTimeout(existing.timer);
    }

    const timer = setTimeout(() => {
      delete pendingSavesRef.current[classRoom.id];
      saveCloudRombelSchedule(record).catch((err) =>
        console.warn('[Schedules] Cloud save warning:', err)
      );
    }, 500);

    pendingSavesRef.current[classRoom.id] = { timer, record };
  };

  const selectedClass = useMemo(
    () => sortedClasses.find((c) => c.id === selectedClassId) || sortedClasses[0] || null,
    [sortedClasses, selectedClassId]
  );

  const handlePrintAll = () => {
    if (sortedClasses.length === 0) {
      showWarningToast('Belum ada rombel kelas yang dapat dicetak.');
      return;
    }
    printRombelSchedulesHtml(sortedClasses, schedulesMap, teachers, settings, {
      sharedAssets,
      includeStampAndSign: true,
    });
  };

  const hasCloudAssets = Boolean(
    sharedAssets?.customStampUrl || sharedAssets?.customSignatureUrl
  );

  return (
    <div className="space-y-5 max-w-7xl mx-auto">
      {/* Top Banner */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-xs p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-black uppercase tracking-widest text-emerald-700">
              <CalendarDays className="w-4 h-4" />
              <span>
                Jadwal Pelajaran Madrasah • TA {settings.activeAcademicYear} • Semester{' '}
                {settings.activeSemester}
              </span>
              {cloudSynced && (
                <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px]">
                  <Cloud className="w-3 h-3" />
                  <span>Sinkron Cloud</span>
                </span>
              )}
              {hasCloudAssets && (
                <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px]">
                  <Stamp className="w-3 h-3" />
                  <span>TTD &amp; Stempel Siap Cetak</span>
                </span>
              )}
            </div>
            <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
              Jadwal Pelajaran Per Rombel
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 max-w-2xl">
              Tambah, ubah, hapus, salin antar rombel, dan cetak jadwal pelajaran Senin–Sabtu
              ukuran A4 Landscape lengkap dengan KOP Madrasah, TTD Kepala Sekolah, dan Stempel.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {!isGuru && (
              <button
                type="button"
                onClick={() => setActiveTab('students')}
                className="px-4 py-2.5 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 font-black text-xs uppercase tracking-wider flex items-center space-x-1.5 cursor-pointer"
              >
                <Users className="w-4 h-4 text-slate-500" />
                <span>Kelola Rombel</span>
              </button>
            )}

            <button
              type="button"
              onClick={handlePrintAll}
              disabled={sortedClasses.length === 0}
              className="px-4 py-2.5 rounded-2xl bg-slate-900 hover:bg-slate-950 disabled:opacity-50 text-white font-black text-xs uppercase tracking-wider shadow-md flex items-center space-x-2 cursor-pointer"
            >
              <Printer className="w-4 h-4 text-emerald-400" />
              <span>
                {sortedClasses.length > 1
                  ? `Cetak Semua Rombel (${sortedClasses.length})`
                  : 'Cetak Jadwal Rombel'}
              </span>
            </button>
          </div>
        </div>

        {/* Rombel Selector Grid */}
        {sortedClasses.length > 0 && (
          <div className="mt-5 pt-4 border-t border-slate-100">
            <div className="flex items-center justify-between mb-2.5">
              <span className="text-[11px] font-black uppercase tracking-wider text-slate-500 flex items-center space-x-1.5">
                <Building className="w-3.5 h-3.5 text-emerald-600" />
                <span>Pilih Rombel Kelas ({sortedClasses.length} Rombel)</span>
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5">
              {sortedClasses.map((cls) => {
                const isSelected = selectedClass?.id === cls.id;
                const homeroom =
                  teachers.find((t) => t.id === cls.homeroomTeacherId) ||
                  teachers.find((t) => t.assignedClass === cls.name);
                const jpCount = getScheduleForClass(schedulesMap, cls, teachers).filter(
                  (entry) => !entry.isBreak
                ).length;

                return (
                  <button
                    key={cls.id}
                    type="button"
                    onClick={() => setSelectedClassId(cls.id)}
                    className={`text-left p-3 rounded-2xl border transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-emerald-700 border-emerald-700 text-white shadow-md shadow-emerald-700/20'
                        : 'bg-slate-50 hover:bg-emerald-50/70 border-slate-200 hover:border-emerald-300 text-slate-800'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-black text-sm truncate">{cls.name}</span>
                      <span
                        className={`text-[10px] font-black px-1.5 py-0.5 rounded-md shrink-0 ${
                          isSelected
                            ? 'bg-emerald-900/60 text-emerald-100'
                            : 'bg-white text-emerald-700 border border-emerald-200'
                        }`}
                      >
                        {jpCount} JP
                      </span>
                    </div>
                    <p
                      className={`text-[11px] truncate mt-1 ${
                        isSelected ? 'text-emerald-100/90' : 'text-slate-500'
                      }`}
                    >
                      {homeroom?.name || 'Wali belum diatur'}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Main Workspace */}
      {selectedClass ? (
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
      ) : (
        <div className="bg-white rounded-3xl border border-slate-200 p-10 text-center space-y-3">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center">
            <CalendarDays className="w-7 h-7" />
          </div>
          <h3 className="text-base font-black text-slate-800">
            Belum Ada Rombel Kelas Tersedia
          </h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            {isGuru
              ? 'Akun Anda belum terhubung ke rombel kelas tertentu. Hubungi Admin Madrasah untuk menetapkan kelas binaan Anda.'
              : 'Tambahkan rombel kelas terlebih dahulu pada menu Data Siswa & Kelas untuk mulai menyusun jadwal pelajaran.'}
          </p>
        </div>
      )}
    </div>
  );
};
