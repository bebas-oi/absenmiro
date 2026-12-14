import React, { createContext, useContext, useEffect, useState, useCallback, useRef, useMemo } from 'react';
import {
  ActiveTab,
  AppUser,
  AppViewMode,
  AttendanceRecord,
  AttendanceStatus,
  AttendanceType,
  ClassRoom,
  ExamInstrumentConfig,
  ExamMetaConfig,
  ExamScheduleItem,
  ExamType,
  GradeKatrolSheet,
  PkkmDocument,
  EdmDocument,
  ScanResultState,
  SchoolSettings,
  SchoolAchievement,
  Student,
  Teacher,
  TeacherAttendanceRecord,
} from '../types';
import { randomManualAttendanceTimeIn, randomManualAttendanceTimeOut } from '../utils/attendanceTimeUtils';
import { createDefaultEdmDocument, createDefaultPkkmDocument } from '../data/edmPkkmTemplates';
import {
  getTodayDateString,
  initialClasses,
  initialExamConfigs,
  initialExamInstruments,
  initialExamSchedules,
  initialSettings,
  initialStudents,
  initialTeachers,
  initialUsers,
  initialAchievements,
  UserAccount,
} from '../data/initialData';
import { playErrorBeep, playSuccessChime, playWarningChime } from '../utils/audio';
import {
  showErrorToast,
  showSuccessToast,
  showWarningToast,
  showWarningAlert,
} from '../utils/alerts';
import {
  batchDeleteCloudAttendance,
  batchSaveCloudAttendance,
  batchSaveCloudExamSchedules,
  batchSaveCloudStudents,
  deleteCloudAchievement,
  deleteCloudAttendance,
  deleteCloudClass,
  deleteCloudExamSchedule,
  deleteCloudGradeKatrol,
  deleteCloudStudent,
  deleteCloudTeacher,
  deleteCloudUser,
  fetchCloudTeacherAttendanceRecord,
  isFirestoreQuotaError,
  saveCloudAchievement,
  saveCloudAttendance, fetchCloudAttendanceByRange,
  saveCloudClass,
  saveCloudEdmDocument,
  saveCloudExamConfig,
  saveCloudExamInstrument,
  saveCloudExamSchedule,
  saveCloudGradeKatrol,
  saveCloudPkkmDocument,
  saveCloudSettings,
  saveCloudStudent,
  saveCloudTeacher,
  saveCloudTeacherAttendance,
  saveCloudUser,
  subscribeCloudAchievements,
  subscribeCloudAttendance,
  subscribeCloudClasses,
  subscribeCloudEdmDocuments,
  subscribeCloudExamConfigs,
  subscribeCloudExamInstruments,
  subscribeCloudExamSchedules,
  subscribeCloudGradeKatrol,
  subscribeCloudPkkmDocuments,
  subscribeCloudSettings,
  subscribeCloudStudents,
  subscribeCloudTeachers,
  subscribeCloudTodayTeacherAttendance,
  subscribeCloudUsers,
} from '../services/firestoreService';
import {
  isSupabaseConfigured,
  saveCustomSupabaseConfig,
  SUPABASE_URL,
  SUPABASE_ANON_KEY,
} from '../lib/supabase';
import {
  batchDeleteSupabaseAttendance,
  batchSaveSupabaseAttendance,
  batchSaveSupabaseExamSchedules,
  batchSaveSupabaseStudents,
  deleteSupabaseAttendance,
  deleteSupabaseClass,
  deleteSupabaseExamSchedule,
  deleteSupabaseStudent,
  deleteSupabaseTeacher,
  deleteSupabaseUser,
  fetchSupabaseAttendance, fetchSupabaseAttendanceByRange,
  fetchSupabaseClasses,
  fetchSupabaseExamConfigs,
  fetchSupabaseExamInstruments,
  fetchSupabaseExamSchedules,
  fetchSupabaseSettings,
  fetchSupabaseStudents,
  fetchSupabaseTeachers,
  fetchSupabaseUsers,
  saveSupabaseAttendance,
  saveSupabaseClass,
  saveSupabaseExamConfig,
  saveSupabaseExamInstrument,
  saveSupabaseExamSchedule,
  saveSupabaseSettings,
  saveSupabaseStudent,
  saveSupabaseTeacher,
  saveSupabaseUser,
  subscribeSupabaseChanges,
} from '../services/supabaseService';

interface LastScanned {
  student: Student;
  timeString: string;
  status: AttendanceStatus;
  type: AttendanceType;
}

const PRESET_SUBJECT_USER_IDS = new Set(['usr-guru-pjok-1', 'usr-guru-pjok-2', 'usr-guru-tik']);
const PRESET_SUBJECT_TEACHER_IDS = new Set(['t-pjok-1', 't-pjok-2', 't-tik-1']);
const MAPEL_USERS_SEED_KEY = 'mi_rowosari_seeded_mapel_users_v1';
const MAPEL_TEACHERS_SEED_KEY = 'mi_rowosari_seeded_mapel_teachers_v1';

export function getClassGradeNumber(cls: Pick<ClassRoom, 'name' | 'grade'>): number {
  const name = (cls.name || '').trim();
  const digitMatch = name.match(/\d+/);
  if (digitMatch) {
    return parseInt(digitMatch[0], 10);
  }
  const romanMatch = name.match(/\b(XII|XI|X|IX|VIII|VII|VI|V|IV|III|II|I)\b/i);
  if (romanMatch) {
    const romanMap: Record<string, number> = {
      I: 1,
      II: 2,
      III: 3,
      IV: 4,
      V: 5,
      VI: 6,
      VII: 7,
      VIII: 8,
      IX: 9,
      X: 10,
      XI: 11,
      XII: 12,
    };
    return romanMap[romanMatch[1].toUpperCase()] ?? 999;
  }
  return Number(cls.grade) || 999;
}

export function getAllowedClassesForUser(
  user: AppUser | null | undefined,
  allClasses: ClassRoom[]
): string[] {
  if (!user || user.role === 'ADMIN') {
    return allClasses.map((c) => c.name);
  }
  const assignedRange = (user.assignedClass || '').trim().toLowerCase();
  if (assignedRange === 'kelas 1-6' || assignedRange === 'semua kelas 1-6') {
    const matched = allClasses
      .filter((c) => {
        const g = getClassGradeNumber(c);
        return g >= 1 && g <= 6;
      })
      .map((c) => c.name);
    return matched.length > 0 ? matched : allClasses.map((c) => c.name);
  }
  if (assignedRange === 'kelas 4-6') {
    const matched = allClasses
      .filter((c) => {
        const g = getClassGradeNumber(c);
        return g >= 4 && g <= 6;
      })
      .map((c) => c.name);
    if (matched.length > 0) return matched;
  }
  if (user.assignedClasses && user.assignedClasses.length > 0) {
    return user.assignedClasses;
  }
  return user.assignedClass ? [user.assignedClass] : [];
}

interface AppContextType {
  viewMode: AppViewMode;
  setViewMode: (mode: AppViewMode) => void;
  currentUser: AppUser | null;
  isAdminLoggedIn: boolean; // true if any user is logged in
  isGuru: boolean;
  isAdmin: boolean;
  login: (username: string, password: string) => { success: boolean; message: string; user?: AppUser };
  loginAdmin: (username: string, password: string) => { success: boolean; message: string };
  logout: () => void;
  logoutAdmin: () => void;
  isLoginModalOpen: boolean;
  setIsLoginModalOpen: (open: boolean) => void;

  activeTab: ActiveTab;
  setActiveTab: (tab: ActiveTab) => void;
  
  // Cloud Database Status
  isCloudConnected: boolean;
  isSyncing: boolean;
  cloudProvider: 'supabase' | 'firestore' | 'offline';
  firestoreQuotaError: string | null;
  dismissFirestoreQuotaError: () => void;
  retryFirestoreSync: () => Promise<void>;
  syncWithCloud: () => Promise<void>;
  updateSupabaseConfig: (url: string, key: string) => void;

  // Data (Raw)
  students: Student[];
  classes: ClassRoom[];
  teachers: Teacher[];
  users: UserAccount[];
  attendance: AttendanceRecord[];
  todayTeacherAttendance: TeacherAttendanceRecord[];
  achievements: SchoolAchievement[];
  settings: SchoolSettings;

  // RBAC Access-Controlled Data
  accessibleStudents: Student[];
  accessibleAttendance: AttendanceRecord[];
  accessibleClasses: ClassRoom[];

  scanMode: 'auto' | 'masuk' | 'pulang';
  setScanMode: (mode: 'auto' | 'masuk' | 'pulang') => void;
  lastScanned: LastScanned | null;
  currentScanResult: ScanResultState | null;
  clearScanResult: () => void;
  currentTimeString: string;
  currentDateString: string;
  formattedIndonesianDate: string;
  isMobileNavOpen: boolean;
  setIsMobileNavOpen: (open: boolean) => void;
  
  // Actions
  processRfidScan: (rfidUid: string) => { success: boolean; message: string };
  addManualAttendance: (data: {
    studentId: string;
    status: AttendanceStatus;
    type?: AttendanceType;
    notes?: string;
    customTime?: string;
  }) => boolean;
  addManualTeacherAttendance: (data: {
    teacherId: string;
    status: AttendanceStatus;
    type?: AttendanceType;
    notes?: string;
    customTime?: string;
  }) => Promise<boolean>;
  updateAttendanceRecord: (record: AttendanceRecord, silent?: boolean) => boolean;
  upsertAttendanceForDate: (
    data: {
      studentId: string;
      date: string;
      status: AttendanceStatus;
      type?: AttendanceType;
      timeIn?: string;
      timeOut?: string;
      notes?: string;
    },
    silent?: boolean
  ) => boolean;
  batchUpsertAttendanceForDate: (
    entries: Array<{
      studentId: string;
      date: string;
      status: AttendanceStatus;
      type?: AttendanceType;
      timeIn?: string;
      timeOut?: string;
      notes?: string;
      existingRecord?: AttendanceRecord;
    }>,
    silent?: boolean
  ) => Promise<AttendanceRecord[]>;
  batchUpdateAttendanceStatus: (
    ids: string[],
    status: AttendanceStatus,
    notes?: string
  ) => number;
  batchUpdateAttendanceRecords: (
    records: AttendanceRecord[],
    silent?: boolean
  ) => Promise<AttendanceRecord[]>;
  deleteAttendanceRecord: (id: string, silent?: boolean) => void;
  batchDeleteAttendanceRecords: (ids: string[], silent?: boolean) => Promise<number>;

  // Student CRUD & Batch Import
  addStudent: (student: Omit<Student, 'id' | 'createdAt'>) => Student;
  batchImportStudents: (newStudents: Omit<Student, 'id' | 'createdAt'>[]) => number;
  batchUpdateStudentPhotos: (updates: { studentId: string; photoUrl: string }[]) => number;
  updateStudent: (student: Student) => void;
  deleteStudent: (id: string) => void;
  batchDeleteStudents: (ids: string[]) => number;

  // Class CRUD
  addClass: (cls: Omit<ClassRoom, 'id'>) => ClassRoom;
  updateClass: (cls: ClassRoom) => void;
  deleteClass: (id: string) => void;

  // Teacher CRUD
  addTeacher: (teacher: Omit<Teacher, 'id'>) => Teacher;
  updateTeacher: (teacher: Teacher) => void;
  deleteTeacher: (id: string) => void;

  // User Management (RBAC)
  addUser: (user: UserAccount) => UserAccount;
  updateUser: (user: UserAccount) => void;
  deleteUser: (id: string) => void;
  toggleUserStatus: (id: string) => void;
  resetUserPassword: (id: string, newPassword?: string) => void;

  // Settings
  updateSettings: (newSettings: SchoolSettings) => void;
  resetAllData: () => void;
  activeAcademicYear: string;
  academicYears: string[];
  setActiveAcademicYear: (year: string) => void;
  addAcademicYear: (year: string) => boolean;
  importDataFromPreviousYear: (sourceYear: string, targetYear: string) => boolean;

  // ASAS & ASAT Exam Schedules, Configs & Instruments
  examSchedules: ExamScheduleItem[];
  accessibleExamSchedules: ExamScheduleItem[];
  examConfigs: Record<ExamType, ExamMetaConfig>;
  examInstruments: Record<ExamType, ExamInstrumentConfig>;
  addExamSchedule: (item: Omit<ExamScheduleItem, 'id'>) => ExamScheduleItem;
  updateExamSchedule: (item: ExamScheduleItem) => void;
  deleteExamSchedule: (id: string) => void;
  copyExamSchedulesToClasses: (examType: ExamType, sourceClass: string, targetClasses: string[]) => number;
  updateExamConfig: (examType: ExamType, config: ExamMetaConfig, silent?: boolean) => void;
  updateExamInstrument: (examType: ExamType, instrument: ExamInstrumentConfig, silent?: boolean) => void;

  // Katrol Nilai
  gradeKatrolSheets: GradeKatrolSheet[];
  accessibleGradeKatrolSheets: GradeKatrolSheet[];
  saveGradeKatrolSheet: (sheet: GradeKatrolSheet, silent?: boolean) => Promise<void>;
  deleteGradeKatrolSheet: (id: string) => Promise<void>;
  addAchievement: (item: Omit<SchoolAchievement, 'id'>) => SchoolAchievement;
  updateAchievement: (item: SchoolAchievement) => void;
  deleteAchievement: (id: string) => void;

  // EDM & PKKM
  edmDocuments: Record<string, EdmDocument>;
  saveEdmDocument: (doc: EdmDocument, silent?: boolean) => void;
  resetEdmDocument: (academicYear: string) => EdmDocument;
  copyEdmFromYear: (sourceYear: string, targetYear: string) => boolean;
  pkkmDocuments: Record<string, PkkmDocument>;
  savePkkmDocument: (doc: PkkmDocument, silent?: boolean) => void;
  resetPkkmDocument: (academicYear: string) => PkkmDocument;
  copyPkkmFromYear: (sourceYear: string, targetYear: string) => boolean;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

function safeSetLocalStorage(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // ignore storage quota or privacy restrictions
  }
}

function safeRemoveLocalStorage(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // ignore storage restrictions
  }
}

function safeGetLocalStorage(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export const formatJakartaTime = (date: Date = new Date()): string => {
  try {
    const formatter = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Jakarta',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });
    // 'en-GB' format returns 'HH:MM:SS'. We replace any period with colon just in case
    return formatter.format(date).replace(/\./g, ':');
  } catch {
    const hh = String(date.getHours()).padStart(2, '0');
    const mm = String(date.getMinutes()).padStart(2, '0');
    const ss = String(date.getSeconds()).padStart(2, '0');
    return `${hh}:${mm}:${ss}`;
  }
};

const TEACHER_ATTENDANCE_STORAGE_KEY = 'mi_rowosari_teacher_attendance_v1';

const isJakartaFriday = (date: Date = new Date()): boolean => {
  try {
    return (
      new Intl.DateTimeFormat('en-US', {
        timeZone: 'Asia/Jakarta',
        weekday: 'short',
      }).format(date) === 'Fri'
    );
  } catch {
    return date.getDay() === 5;
  }
};

const parseTimeToMinutes = (hhmm: string): number => {
  const parts = (hhmm || '').split(':');
  const hh = Number(parts[0]);
  const mm = Number(parts[1]);
  if (Number.isNaN(hh) || Number.isNaN(mm)) return 0;
  return hh * 60 + mm;
};

const formatMinutesToHHmm = (totalMinutes: number): string => {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.floor(totalMinutes)));
  const hh = String(Math.floor(clamped / 60)).padStart(2, '0');
  const mm = String(clamped % 60).padStart(2, '0');
  return `${hh}:${mm}`;
};

const getEarlyScanMinutes = (settings: SchoolSettings): number => {
  const duration = Math.max(0, Number(settings.earlyScanDuration) || 0);
  return settings.earlyScanUnit === 'hours' ? duration * 60 : duration;
};

const makeTeacherAttendanceId = (teacherId: string, date: string): string => {
  const safeTid = (teacherId || 'guru').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 96);
  const safeDate = (date || '').replace(/[^0-9-]/g, '').slice(0, 16);
  return `ta_${safeTid}_${safeDate}`;
};

const getTeacherRoleDescription = (t: Teacher): string => {
  if (t.assignedSubject) {
    return `Guru ${t.assignedSubject}${t.assignedClass ? ` (${t.assignedClass})` : ''}`;
  }
  if (t.assignedClass) {
    return `Wali ${t.assignedClass}`;
  }
  return 'Guru Mapel / Non-Wali';
};

const STORAGE_KEYS = {
  STUDENTS: 'mi_rowosari_students_v1',
  CLASSES: 'mi_rowosari_classes_v1',
  TEACHERS: 'mi_rowosari_teachers_v1',
  USERS: 'mi_rowosari_users_v2',
  ATTENDANCE: 'mi_rowosari_attendance_v1',
  SETTINGS: 'mi_rowosari_settings_v1',
  AUTH_USER: 'mi_rowosari_auth_user_v2',
  ADMIN_AUTH: 'mi_rowosari_admin_auth_v1',
  EXAM_SCHEDULES: 'mi_rowosari_exam_schedules_v1',
  EXAM_CONFIGS: 'mi_rowosari_exam_configs_v1',
  EXAM_INSTRUMENTS: 'mi_rowosari_exam_instruments_v1',
  GRADE_KATROL: 'mi_rowosari_grade_katrol_v1',
};

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // 1. Current Logged-in User State (RBAC)
  const [currentUser, setCurrentUser] = useState<AppUser | null>(() => {
    try {
      const savedUser = localStorage.getItem(STORAGE_KEYS.AUTH_USER);
      if (savedUser) return JSON.parse(savedUser);
      // Legacy fallback
      if (localStorage.getItem(STORAGE_KEYS.ADMIN_AUTH) === 'true') {
        return initialUsers[0]; // Admin
      }
      return null;
    } catch {
      return null;
    }
  });

  const isAdminLoggedIn = currentUser !== null;
  const isGuru = currentUser?.role === 'GURU';
  const isAdmin = currentUser?.role === 'ADMIN';

  const [viewMode, setViewModeState] = useState<AppViewMode>('landing');
  const [isLoginModalOpen, setIsLoginModalOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const [scanMode, setScanMode] = useState<'auto' | 'masuk' | 'pulang'>('auto');
  const [isMobileNavOpen, setIsMobileNavOpen] = useState(false);
  const [lastScanned, setLastScanned] = useState<LastScanned | null>(null);
  const [currentScanResult, setCurrentScanResult] = useState<ScanResultState | null>(null);
  const scanResultTimerRef = useRef<NodeJS.Timeout | null>(null);

  // Time ticker
  const [currentTime, setCurrentTime] = useState(new Date());

  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentTime(new Date());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const currentTimeString = formatJakartaTime(currentTime);

  const currentDateString = getTodayDateString();

  const formattedIndonesianDate = (() => {
    try {
      return new Intl.DateTimeFormat('id-ID', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        timeZone: 'Asia/Jakarta',
      }).format(currentTime);
    } catch {
      return currentTime.toDateString();
    }
  })();

  // URL Path sync on mount
  useEffect(() => {
    const path = window.location.pathname.toLowerCase();
    if (path === '/admin' || path === '/dashboard') {
      if (currentUser) {
        setViewModeState('admin');
        setActiveTab('dashboard');
      } else {
        setViewModeState('landing');
        setIsLoginModalOpen(true);
      }
    } else {
      setViewModeState('landing');
    }
  }, [currentUser]);

  const setViewMode = (mode: AppViewMode) => {
    if (mode === 'admin' && !currentUser) {
      setIsLoginModalOpen(true);
      return;
    }
    setViewModeState(mode);
    if (mode === 'admin') {
      window.history.pushState({}, '', '/dashboard');
    } else {
      window.history.pushState({}, '', '/');
    }
  };

const LEGACY_SCHOOL_NAMES = [
  "mi ma'arif rowosari",
  'mi maarif rowosari',
  'madrasah ibtidaiyah (mi) rowosari',
  'mi rowosari',
  'mi rowosari kendal',
];

const normalizeSchoolName = (name?: string): string => {
  const clean = (name || '').trim();
  if (!clean || LEGACY_SCHOOL_NAMES.includes(clean.toLowerCase())) {
    return 'MI Islamiyah Rowosari';
  }
  return clean;
};

  // 1. Settings state
  const [settings, setSettings] = useState<SchoolSettings>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.SETTINGS);
      const parsed = saved ? JSON.parse(saved) : initialSettings;
      return { ...parsed, schoolName: normalizeSchoolName(parsed.schoolName) };
    } catch {
      return initialSettings;
    }
  });

  // 2. Classes state
  const [classes, setClasses] = useState<ClassRoom[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.CLASSES);
      return saved ? JSON.parse(saved) : initialClasses;
    } catch {
      return initialClasses;
    }
  });

  // 3. Teachers state
  const [teachers, setTeachers] = useState<Teacher[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.TEACHERS);
      const parsed: Teacher[] = saved ? JSON.parse(saved) : initialTeachers;
      if (!localStorage.getItem(MAPEL_TEACHERS_SEED_KEY)) {
        const existingIds = new Set(parsed.map((t) => t.id));
        const missingPresets = initialTeachers.filter(
          (t) => PRESET_SUBJECT_TEACHER_IDS.has(t.id) && !existingIds.has(t.id)
        );
        if (missingPresets.length > 0) {
          return [...parsed, ...missingPresets];
        }
      }
      return parsed;
    } catch {
      return initialTeachers;
    }
  });

  // 4. Users state (RBAC accounts)
  const [users, setUsers] = useState<UserAccount[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.USERS);
      const parsed: UserAccount[] = saved ? JSON.parse(saved) : initialUsers;
      if (!localStorage.getItem(MAPEL_USERS_SEED_KEY)) {
        const existingIds = new Set(parsed.map((u) => u.id));
        const missingPresets = initialUsers.filter(
          (u) => PRESET_SUBJECT_USER_IDS.has(u.id) && !existingIds.has(u.id)
        );
        if (missingPresets.length > 0) {
          return [...parsed, ...missingPresets];
        }
      }
      return parsed;
    } catch {
      return initialUsers;
    }
  });

  // 5. Students state
  const [students, setStudents] = useState<Student[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.STUDENTS);
      return saved ? JSON.parse(saved) : initialStudents;
    } catch {
      return initialStudents;
    }
  });

  // 6. Attendance state (strip legacy mock sample records att-1..att-11 for s-101..s-115)
  const isLegacyMockAttendance = (rec: AttendanceRecord): boolean =>
    /^att-(?:[1-9]|1[01])$/.test(rec?.id || '') && /^s-1(?:0[1-9]|1[0-5])$/.test(rec?.studentId || '');

  const [attendance, setAttendance] = useState<AttendanceRecord[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.ATTENDANCE);
      if (!saved) return [];
      const parsed = JSON.parse(saved);
      return Array.isArray(parsed) ? parsed.filter((rec) => rec && !isLegacyMockAttendance(rec)) : [];
    } catch {
      return [];
    }
  });

  // 6.1 Today's Teacher Attendance state (synced with localStorage & Firestore teacher_attendance)
  const [todayTeacherAttendance, setTodayTeacherAttendance] = useState<TeacherAttendanceRecord[]>(() => {
    try {
      const today = getTodayDateString();
      const saved = localStorage.getItem(TEACHER_ATTENDANCE_STORAGE_KEY);
      if (!saved) return [];
      const parsed = JSON.parse(saved);
      return Array.isArray(parsed)
        ? parsed.filter((rec) => rec && rec.date === today)
        : [];
    } catch {
      return [];
    }
  });

  // 6.5 Achievements state
  const [achievements, setAchievements] = useState<SchoolAchievement[]>(() => {
    try {
      const saved = localStorage.getItem('mi_rowosari_achievements_v1');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return parsed;
        }
      }
      return initialAchievements;
    } catch {
      return initialAchievements;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('mi_rowosari_achievements_v1', JSON.stringify(achievements));
    } catch {
      // ignore
    }
  }, [achievements]);

  // 6.6 EDM & PKKM state (keyed by academicYear)
  const [edmDocuments, setEdmDocuments] = useState<Record<string, EdmDocument>>(() => {
    try {
      const saved = localStorage.getItem('mi_rowosari_edm_v1');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object') {
          return parsed;
        }
      }
      return {};
    } catch {
      return {};
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('mi_rowosari_edm_v1', JSON.stringify(edmDocuments));
    } catch {
      // ignore
    }
  }, [edmDocuments]);

  const [pkkmDocuments, setPkkmDocuments] = useState<Record<string, PkkmDocument>>(() => {
    try {
      const saved = localStorage.getItem('mi_rowosari_pkkm_v1');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object') {
          return parsed;
        }
      }
      return {};
    } catch {
      return {};
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('mi_rowosari_pkkm_v1', JSON.stringify(pkkmDocuments));
    } catch {
      // ignore
    }
  }, [pkkmDocuments]);

  // 7. ASAS & ASAT Exam Schedules state
  const [examSchedules, setExamSchedules] = useState<ExamScheduleItem[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.EXAM_SCHEDULES);
      return saved ? JSON.parse(saved) : initialExamSchedules;
    } catch {
      return initialExamSchedules;
    }
  });

  // 8. ASAS & ASAT Exam Configs state
  const [examConfigs, setExamConfigs] = useState<Record<ExamType, ExamMetaConfig>>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.EXAM_CONFIGS);
      return saved ? { ...initialExamConfigs, ...JSON.parse(saved) } : initialExamConfigs;
    } catch {
      return initialExamConfigs;
    }
  });

  // 9. ASAS & ASAT Exam Instruments state
  const [examInstruments, setExamInstruments] = useState<Record<ExamType, ExamInstrumentConfig>>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.EXAM_INSTRUMENTS);
      const merged = saved ? { ...initialExamInstruments, ...JSON.parse(saved) } : initialExamInstruments;
      return {
        ASAS: { ...merged.ASAS, madrasahName: normalizeSchoolName(merged.ASAS?.madrasahName) },
        ASAT: { ...merged.ASAT, madrasahName: normalizeSchoolName(merged.ASAT?.madrasahName) },
      };
    } catch {
      return initialExamInstruments;
    }
  });

  const [gradeKatrolSheets, setGradeKatrolSheets] = useState<GradeKatrolSheet[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.GRADE_KATROL);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.GRADE_KATROL, JSON.stringify(gradeKatrolSheets));
    } catch {
      // ignore storage quota errors
    }
  }, [gradeKatrolSheets]);

  // Cloud Database Status
  const [isCloudConnected, setIsCloudConnected] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);
  const [firestoreQuotaError, setFirestoreQuotaError] = useState<string | null>(null);
  const [firestoreRetryKey, setFirestoreRetryKey] = useState(0);
  const [cloudProvider, setCloudProvider] = useState<'supabase' | 'firestore' | 'offline'>(() => {
    return isSupabaseConfigured ? 'supabase' : 'firestore';
  });

  const dismissFirestoreQuotaError = useCallback(() => {
    setFirestoreQuotaError(null);
  }, []);

  const updateSupabaseConfig = useCallback((url: string, key: string) => {
    saveCustomSupabaseConfig(url, key);
    if (url.trim() && key.trim()) {
      setCloudProvider('supabase');
      showSuccessToast('Konfigurasi Supabase disimpan! Memulai sinkronisasi...');
    } else {
      setCloudProvider('firestore');
      showSuccessToast('Beralih ke mode default.');
    }
  }, []);

  // Safe read-only re-sync (never seeds or overwrites existing cloud/local data)
  const syncWithCloud = useCallback(async () => {
    setIsSyncing(true);
    try {
      if (isSupabaseConfigured) {
        setCloudProvider('supabase');
        const [
          cloudSettings,
          cloudStudents,
          cloudAttendance,
          cloudClasses,
          cloudTeachers,
          cloudUsers,
          cloudExamSchedules,
          cloudExamConfigs,
          cloudExamInstruments,
        ] = await Promise.all([
          fetchSupabaseSettings(),
          fetchSupabaseStudents(),
          fetchSupabaseAttendance(),
          fetchSupabaseClasses(),
          fetchSupabaseTeachers(),
          fetchSupabaseUsers(),
          fetchSupabaseExamSchedules(),
          fetchSupabaseExamConfigs(),
          fetchSupabaseExamInstruments(),
        ]);

        if (cloudSettings) {
          setSettings((prev) => ({
            ...initialSettings,
            ...prev,
            ...cloudSettings,
            schoolName: normalizeSchoolName(cloudSettings.schoolName || prev.schoolName),
          }));
        }
        if (cloudStudents && cloudStudents.length > 0) setStudents(cloudStudents);
        if (Array.isArray(cloudAttendance) && cloudAttendance.length > 0) {
          setAttendance(cloudAttendance.filter((rec) => rec && !isLegacyMockAttendance(rec)));
        }
        if (cloudClasses && cloudClasses.length > 0) setClasses(cloudClasses);
        if (cloudTeachers && cloudTeachers.length > 0) setTeachers(cloudTeachers);
        if (cloudUsers && cloudUsers.length > 0) setUsers(cloudUsers);
        if (cloudExamSchedules && cloudExamSchedules.length > 0) setExamSchedules(cloudExamSchedules);
        if (cloudExamConfigs) {
          setExamConfigs((prev) => ({ ...prev, ...cloudExamConfigs }));
        }
        if (cloudExamInstruments) {
          setExamInstruments((prev) => ({
            ASAS: {
              ...prev.ASAS,
              ...(cloudExamInstruments.ASAS || {}),
              madrasahName: normalizeSchoolName(cloudExamInstruments.ASAS?.madrasahName || prev.ASAS.madrasahName),
            },
            ASAT: {
              ...prev.ASAT,
              ...(cloudExamInstruments.ASAT || {}),
              madrasahName: normalizeSchoolName(cloudExamInstruments.ASAT?.madrasahName || prev.ASAT.madrasahName),
            },
          }));
        }

        setIsCloudConnected(true);
      } else {
        setCloudProvider('firestore');
        setFirestoreQuotaError(null);
        // Read-only listener refresh: tears down and re-attaches subscriptions without any writes/seeding
        setFirestoreRetryKey((k) => k + 1);
      }
    } catch (err) {
      console.warn('[Cloud Sync] Sync warning:', err);
    } finally {
      window.setTimeout(() => setIsSyncing(false), 500);
    }
  }, []);

  const retryFirestoreSync = useCallback(async () => {
    await syncWithCloud();
  }, [syncWithCloud]);

  useEffect(() => {
    let unsubs: (() => void)[] = [];

    const handleFirestoreReadError = (err: Error) => {
      if (isFirestoreQuotaError(err)) {
        setFirestoreQuotaError(
          'Kuota harian pembacaan Firestore tercapai. Data terakhir dari cache lokal tetap ditampilkan dan TIDAK terhapus.'
        );
        setIsCloudConnected(false);
      }
    };

    const setupSubscriptions = async () => {
      try {
        if (isSupabaseConfigured) {
          setCloudProvider('supabase');
          await syncWithCloud();

          const unsubSupabase = subscribeSupabaseChanges({
            onSettingsChange: (newSet) => setSettings(newSet),
            onStudentChange: async () => {
              const res = await fetchSupabaseStudents();
              if (res && res.length > 0) setStudents(res);
            },
            onAttendanceChange: async () => {
              const res = await fetchSupabaseAttendance();
              if (Array.isArray(res) && res.length > 0) {
                setAttendance(res.filter((rec) => rec && !isLegacyMockAttendance(rec)));
              }
            },
            onClassChange: async () => {
              const res = await fetchSupabaseClasses();
              if (res && res.length > 0) setClasses(res);
            },
            onTeacherChange: async () => {
              const res = await fetchSupabaseTeachers();
              if (res && res.length > 0) setTeachers(res);
            },
            onUserChange: async () => {
              const res = await fetchSupabaseUsers();
              if (res && res.length > 0) setUsers(res);
            },
            onExamScheduleChange: async () => {
              const res = await fetchSupabaseExamSchedules();
              if (res && res.length > 0) setExamSchedules(res);
            },
          });
          unsubs.push(unsubSupabase);
        } else {
          setCloudProvider('firestore');

          // Read-only Firestore Subscriptions (protected against empty cache / quota overwrites)
          const unsubStudents = subscribeCloudStudents(
            (cloudStudents) => {
              if (cloudStudents && cloudStudents.length > 0) {
                setStudents(cloudStudents);
                setFirestoreQuotaError(null);
              }
              setIsCloudConnected(true);
            },
            (err) => {
              setIsCloudConnected(false);
              handleFirestoreReadError(err);
            }
          );
          unsubs.push(unsubStudents);

          const unsubClasses = subscribeCloudClasses((cloudClasses) => {
            if (cloudClasses && cloudClasses.length > 0) setClasses(cloudClasses);
          }, handleFirestoreReadError);
          unsubs.push(unsubClasses);

          const unsubTeachers = subscribeCloudTeachers((cloudTeachers) => {
            if (cloudTeachers && cloudTeachers.length > 0) {
              setTeachers(cloudTeachers);
            }
          }, handleFirestoreReadError);
          unsubs.push(unsubTeachers);

          const unsubUsers = subscribeCloudUsers((cloudUsers) => {
            if (cloudUsers && cloudUsers.length > 0) {
              setUsers(cloudUsers);
            }
          }, handleFirestoreReadError);
          unsubs.push(unsubUsers);

          const unsubAttendance = subscribeCloudAttendance((cloudAttendance) => {
            if (Array.isArray(cloudAttendance) && cloudAttendance.length > 0) {
              setAttendance(cloudAttendance.filter((rec) => rec && !isLegacyMockAttendance(rec)));
            }
          }, handleFirestoreReadError);
          unsubs.push(unsubAttendance);

          const unsubTodayTeacherAtt = subscribeCloudTodayTeacherAttendance(
            getTodayDateString(),
            (cloudRecords) => {
              const today = getTodayDateString();
              try {
                const rawLocal = localStorage.getItem(TEACHER_ATTENDANCE_STORAGE_KEY);
                const localArr: TeacherAttendanceRecord[] = rawLocal ? JSON.parse(rawLocal) : [];
                const byId = new Map<string, TeacherAttendanceRecord>();
                localArr.forEach((r) => {
                  if (r?.id) byId.set(r.id, r);
                });
                cloudRecords.forEach((r) => {
                  if (!r?.id) return;
                  const existing = byId.get(r.id);
                  if (!existing || (r.updatedAt || 0) >= (existing.updatedAt || 0)) {
                    byId.set(r.id, r);
                  }
                });
                const mergedAll = Array.from(byId.values());
                safeSetLocalStorage(TEACHER_ATTENDANCE_STORAGE_KEY, JSON.stringify(mergedAll));
                setTodayTeacherAttendance(mergedAll.filter((r) => r.date === today));
              } catch {
                setTodayTeacherAttendance(cloudRecords);
              }
            },
            handleFirestoreReadError
          );
          unsubs.push(unsubTodayTeacherAtt);

          const unsubExamSchedules = subscribeCloudExamSchedules((cloudSchedules) => {
            if (cloudSchedules && cloudSchedules.length > 0) setExamSchedules(cloudSchedules);
          }, handleFirestoreReadError);
          unsubs.push(unsubExamSchedules);

          const unsubSettings = subscribeCloudSettings((cloudSettings) => {
            setSettings((prev) => ({
              ...initialSettings,
              ...prev,
              ...cloudSettings,
              schoolName: normalizeSchoolName(cloudSettings.schoolName || prev.schoolName),
            }));
          }, handleFirestoreReadError);
          unsubs.push(unsubSettings);

          const unsubExamConfigs = subscribeCloudExamConfigs((cloudConfigs) => {
            if (cloudConfigs && Object.keys(cloudConfigs).length > 0) {
              setExamConfigs((prev) => ({ ...prev, ...cloudConfigs }));
            }
          }, handleFirestoreReadError);
          unsubs.push(unsubExamConfigs);

          const unsubExamInstruments = subscribeCloudExamInstruments((cloudInstruments) => {
            if (cloudInstruments && Object.keys(cloudInstruments).length > 0) {
              setExamInstruments((prev) => ({
                ASAS: {
                  ...prev.ASAS,
                  ...(cloudInstruments.ASAS || {}),
                  madrasahName: normalizeSchoolName(
                    cloudInstruments.ASAS?.madrasahName || prev.ASAS.madrasahName
                  ),
                },
                ASAT: {
                  ...prev.ASAT,
                  ...(cloudInstruments.ASAT || {}),
                  madrasahName: normalizeSchoolName(
                    cloudInstruments.ASAT?.madrasahName || prev.ASAT.madrasahName
                  ),
                },
              }));
            }
          }, handleFirestoreReadError);
          unsubs.push(unsubExamInstruments);

          const unsubGradeKatrol = subscribeCloudGradeKatrol(
            (cloudSheets) => {
              if (Array.isArray(cloudSheets) && cloudSheets.length > 0) {
                setGradeKatrolSheets((prev) => {
                  const byId = new Map<string, GradeKatrolSheet>();
                  prev.forEach((item) => {
                    if (item?.id) byId.set(item.id, item);
                  });
                  cloudSheets.forEach((item) => {
                    if (!item?.id) return;
                    const existing = byId.get(item.id);
                    if (!existing || (item.updatedAt || 0) >= (existing.updatedAt || 0)) {
                      byId.set(item.id, item);
                    }
                  });
                  return Array.from(byId.values()).sort(
                    (a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)
                  );
                });
              }
            },
            handleFirestoreReadError
          );
          unsubs.push(unsubGradeKatrol);

          const unsubAchievements = subscribeCloudAchievements((cloudItems) => {
            if (Array.isArray(cloudItems) && cloudItems.length > 0) {
              setAchievements(cloudItems);
            }
          }, handleFirestoreReadError);
          unsubs.push(unsubAchievements);

          const unsubEdm = subscribeCloudEdmDocuments((cloudMap) => {
            if (Object.keys(cloudMap).length > 0) {
              setEdmDocuments((prev) => {
                const merged = { ...prev };
                Object.keys(cloudMap).forEach((yr) => {
                  const cloudDoc = cloudMap[yr];
                  const existing = merged[yr];
                  if (cloudDoc && (!existing || (cloudDoc.updatedAt || 0) >= (existing.updatedAt || 0))) {
                    merged[yr] = cloudDoc;
                  }
                });
                return merged;
              });
            }
          }, handleFirestoreReadError);
          unsubs.push(unsubEdm);

          const unsubPkkm = subscribeCloudPkkmDocuments((cloudMap) => {
            if (Object.keys(cloudMap).length > 0) {
              setPkkmDocuments((prev) => {
                const merged = { ...prev };
                Object.keys(cloudMap).forEach((yr) => {
                  const cloudDoc = cloudMap[yr];
                  const existing = merged[yr];
                  if (cloudDoc && (!existing || (cloudDoc.updatedAt || 0) >= (existing.updatedAt || 0))) {
                    merged[yr] = cloudDoc;
                  }
                });
                return merged;
              });
            }
          }, handleFirestoreReadError);
          unsubs.push(unsubPkkm);
        }
      } catch (err) {
        console.warn('[Cloud Sync] Real-time subscription notice:', err);
      }
    };

    setupSubscriptions();

    return () => {
      unsubs.forEach((unsub) => {
        try {
          unsub();
        } catch {
          // ignore
        }
      });
    };
  }, [firestoreRetryKey]);

  // Authentication Logic (Supports both ADMIN & GURU / Wali Kelas)
  const login = (username: string, password: string) => {
    const cleanUser = username.trim().toLowerCase();
    const cleanPass = password.trim();

    // Find in dynamic user accounts (fallback to initialUsers if empty)
    const userPool = users.length > 0 ? users : initialUsers;
    const matched = userPool.find(
      (u) =>
        (u.username.toLowerCase() === cleanUser || (u.email && u.email.toLowerCase() === cleanUser)) &&
        u.password === cleanPass
    );

    if (matched) {
      if (matched.status === 'NONAKTIF') {
        showErrorToast('Akun ini sedang DINONAKTIFKAN oleh Administrator.');
        return { success: false, message: 'Akun Anda dinonaktifkan.' };
      }

      const userObj: AppUser = {
        id: matched.id,
        username: matched.username,
        name: matched.name,
        role: matched.role,
        assignedClass: matched.assignedClass,
        assignedClasses: matched.assignedClasses,
        assignedSubject: matched.assignedSubject,
        email: matched.email,
        phone: matched.phone,
        status: matched.status,
      };

      setCurrentUser(userObj);
      safeSetLocalStorage(STORAGE_KEYS.AUTH_USER, JSON.stringify(userObj));
      safeSetLocalStorage(STORAGE_KEYS.ADMIN_AUTH, 'true');
      setViewModeState('admin');
      setActiveTab('dashboard');
      setIsLoginModalOpen(false);
      window.history.pushState({}, '', '/dashboard');

      const guruDesc = matched.assignedSubject
        ? `Guru ${matched.assignedSubject} (${matched.assignedClass || 'Multi-Kelas'})`
        : `Wali ${matched.assignedClass || 'Kelas'}`;
      showSuccessToast(
        matched.role === 'ADMIN'
          ? `Selamat datang, ${matched.name}! Login Admin berhasil.`
          : `Selamat datang, ${matched.name}! Anda login sebagai ${guruDesc}.`
      );

      return { success: true, message: 'Login berhasil', user: userObj };
    }

    // Default admin fallback
    if (
      (cleanUser === 'admin' || cleanUser === 'absesnisiswami@gmail.com' || cleanUser === 'admin@mirowosari.sch.id') &&
      (cleanPass === 'admin123' || cleanPass === 'admin' || cleanPass === 'admin2026')
    ) {
      const adminObj = userPool.find((u) => u.role === 'ADMIN') || initialUsers[0];
      setCurrentUser(adminObj);
      safeSetLocalStorage(STORAGE_KEYS.AUTH_USER, JSON.stringify(adminObj));
      safeSetLocalStorage(STORAGE_KEYS.ADMIN_AUTH, 'true');
      setViewModeState('admin');
      setActiveTab('dashboard');
      setIsLoginModalOpen(false);
      window.history.pushState({}, '', '/dashboard');
      showSuccessToast('Login Admin Berhasil! Selamat datang di Dashboard.');
      return { success: true, message: 'Login berhasil', user: adminObj };
    }

    return { success: false, message: 'Username atau password salah.' };
  };

  const loginAdmin = (u: string, p: string) => {
    return login(u, p);
  };

  const logout = () => {
    setCurrentUser(null);
    safeRemoveLocalStorage(STORAGE_KEYS.AUTH_USER);
    safeRemoveLocalStorage(STORAGE_KEYS.ADMIN_AUTH);
    setViewModeState('landing');
    window.history.pushState({}, '', '/');
    showSuccessToast('Berhasil logout dari sistem.');
  };

  const logoutAdmin = () => logout();

  const clearScanResult = useCallback(() => {
    if (scanResultTimerRef.current) {
      clearTimeout(scanResultTimerRef.current);
    }
    setCurrentScanResult(null);
  }, []);

  const triggerScanResult = useCallback((result: ScanResultState, durationMs = 5000) => {
    if (scanResultTimerRef.current) {
      clearTimeout(scanResultTimerRef.current);
    }
    setCurrentScanResult(result);
    scanResultTimerRef.current = setTimeout(() => {
      setCurrentScanResult(null);
    }, durationMs);
  }, []);

  // Save to localStorage safely
  useEffect(() => {
    safeSetLocalStorage(STORAGE_KEYS.SETTINGS, JSON.stringify(settings));
  }, [settings]);

  useEffect(() => {
    safeSetLocalStorage(STORAGE_KEYS.CLASSES, JSON.stringify(classes));
  }, [classes]);

  useEffect(() => {
    safeSetLocalStorage(STORAGE_KEYS.TEACHERS, JSON.stringify(teachers));
  }, [teachers]);

  useEffect(() => {
    safeSetLocalStorage(STORAGE_KEYS.USERS, JSON.stringify(users));
  }, [users]);

  useEffect(() => {
    safeSetLocalStorage(STORAGE_KEYS.STUDENTS, JSON.stringify(students));
  }, [students]);

  useEffect(() => {
    safeSetLocalStorage(STORAGE_KEYS.ATTENDANCE, JSON.stringify([...attendance].sort((a, b) => (b.date || '').localeCompare(a.date || '')).filter((r) => !String(r.id).startsWith('att-man-')).slice(0, 1000)));
    const needsRandomTime = (rec: AttendanceRecord) =>
      !rec.timeIn &&
      rec.method === 'MANUAL' &&
      rec.className === 'Kelas 6' &&
      (rec.status === 'SAKIT' || rec.status === 'IZIN') &&
      rec.date >= '2026-07-13' &&
      rec.date <= '2026-12-12';
    if (attendance.some(needsRandomTime)) {
      const updated = attendance.map((rec) =>
        needsRandomTime(rec) ? { ...rec, timeIn: randomManualAttendanceTimeIn(rec.status) } : rec
      );
      setAttendance(updated);
      updated.filter((rec, index) => rec !== attendance[index]).forEach((rec) => { void saveCloudAttendance(rec); void saveSupabaseAttendance(rec); });
    }
  }, [attendance]);

  // Pengisian absen massal bertahap per kelas (tahap ini: Kelas 1).
  // Hanya melengkapi hari sekolah Senin-Sabtu 13 Jul-12 Des 2026 yang masih kosong;
  // catatan yang sudah ada tidak ditimpa, dihapus, atau didobel.
  useEffect(() => {
    const BULK_CLASS = '__selesai__';

if (localStorage.getItem('bulk_cloud_done2_' + BULK_CLASS)) return;
    const classStudents = students.filter((s) => s.className === BULK_CLASS);
if ((window as any).__bulkRunning) return; (window as any).__bulkRunning = true;
void (async () => {
const supabaseRecords = await fetchSupabaseAttendanceByRange('2026-07-13', '2026-12-12').catch(() => null);
const firestoreRecords = await fetchCloudAttendanceByRange('2026-07-13', '2026-12-12').catch(() => [] as AttendanceRecord[]);
const cloudRecords = [...(supabaseRecords || []), ...firestoreRecords];

    if (classStudents.length === 0) return;
    const schoolDays: string[] = [];
    for (let d = new Date(Date.UTC(2026, 6, 13)); d <= new Date(Date.UTC(2026, 11, 12)); d.setUTCDate(d.getUTCDate() + 1)) {
      if (d.getUTCDay() !== 0) schoolDays.push(d.toISOString().slice(0, 10));
    }
    const existingKeys = new Set(
      cloudRecords
        .filter((rec) => rec.className === BULK_CLASS && rec.date >= '2026-07-13' && rec.date <= '2026-12-12')
        .map((rec) => `${rec.studentId}|${rec.date}`)
    );
    const hashSeed = (str: string) => {
      let h = 2166136261;
      for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
      return h >>> 0;
    };
    const seededRandom = (seed: string) => {
      let a = hashSeed(seed);
      return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    };
    const pad = (n: number) => String(n).padStart(2, '0');
    const randomClock = (rand: () => number, startMinute: number, endMinute: number) => {
      const minute = startMinute + Math.floor(rand() * (endMinute - startMinute + 1));
      return `${pad(Math.floor(minute / 60))}:${pad(minute % 60)}:${pad(Math.floor(rand() * 60))}`;
    };
    const newRecords: AttendanceRecord[] = [];
    classStudents.forEach((student) => {
      const rand = seededRandom(`${BULK_CLASS}|${student.id}`);
      const order = schoolDays.map((_, i) => i);
      for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
      const statuses: AttendanceRecord['status'][] = schoolDays.map(() => 'HADIR');
      order.slice(0, 4).forEach((i) => { statuses[i] = 'TERLAMBAT'; });
      order.slice(4, 7).forEach((i) => { statuses[i] = 'IZIN'; });
      order.slice(7, 10).forEach((i) => { statuses[i] = 'SAKIT'; });
      schoolDays.forEach((date, dayIndex) => {
        if (existingKeys.has(`${student.id}|${date}`)) return;
        const status = statuses[dayIndex];
        const timeRand = seededRandom(`${student.id}|${date}`);
        const timeIn = status === 'TERLAMBAT' ? randomClock(timeRand, 7 * 60 + 16, 7 * 60 + 30) : status === 'HADIR' ? randomClock(timeRand, 6 * 60 + 30, 7 * 60 + 14) : randomClock(timeRand, 6 * 60 + 30, 7 * 60 + 30);
        newRecords.push({
          id: `att-man-${student.id}-${date}`,
          studentId: student.id,
          nis: student.nis,
          studentName: student.name,
          className: student.className,
          date,
          timeIn,
          timeOut: status === 'HADIR' || status === 'TERLAMBAT' ? randomClock(timeRand, 12 * 60 + 45, 13 * 60 + 30) : undefined,
          type: 'masuk',
          status,
          method: 'MANUAL',
          notes: 'Absen kelas manual',
          timestamp: new Date(`${date}T07:00:00+07:00`).getTime(),
        });
      });
    });
    if (newRecords.length === 0) { localStorage.setItem('bulk_cloud_done2_' + BULK_CLASS, '1'); return; }
    setAttendance((prev) => {
      const prevKeys = new Set(prev.map((rec) => `${rec.studentId}|${rec.date}`));
      const fresh = newRecords.filter((rec) => !prevKeys.has(`${rec.studentId}|${rec.date}`));
      return fresh.length ? [...fresh, ...prev] : prev;
    });
    window.setTimeout(() => localStorage.setItem('bulk_cloud_done2_' + BULK_CLASS, '1'), newRecords.length * 20 + 90000);
newRecords.forEach((rec, index) => {
      window.setTimeout(() => { void saveCloudAttendance(rec); void saveSupabaseAttendance(rec); }, Math.floor(index / 50) * 1000);
    });
  })();}, [students]);

  useEffect(() => {
    safeSetLocalStorage(STORAGE_KEYS.EXAM_SCHEDULES, JSON.stringify(examSchedules));
  }, [examSchedules]);

  useEffect(() => {
    safeSetLocalStorage(STORAGE_KEYS.EXAM_CONFIGS, JSON.stringify(examConfigs));
  }, [examConfigs]);

  useEffect(() => {
    safeSetLocalStorage(STORAGE_KEYS.EXAM_INSTRUMENTS, JSON.stringify(examInstruments));
  }, [examInstruments]);

  // =========================================================================
  // Pengisian absen semua kelas + guru 13 Jul-12 Des 2026 untuk cetak (lokal deterministik).
  // Catatan lama dipertahankan; Kelas 6 hanya dilengkapi Hadir/Terlambat.
  useEffect(() => {
    if (!students.length || !teachers.length) return;
    if (attendance.filter((r) => String(r.id).startsWith('att-man-')).length > 15000) return;
    (window as any).__bulkAllPrint = true; // jalan lagi bila sinkron cloud menimpa state
    const days: string[] = [];
    for (let d = new Date(Date.UTC(2026, 6, 13)); d <= new Date(Date.UTC(2026, 11, 12)); d.setUTCDate(d.getUTCDate() + 1)) {
      if (d.getUTCDay() !== 0) days.push(d.toISOString().slice(0, 10));
    }
    const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
    const rng = (seed: string) => { let a = hash(seed); return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
    const clock = (r: () => number, from: number, to: number) => { const m = from + Math.floor(r() * (to - from + 1)); const s = Math.floor(r() * 60); return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}:${String(s).padStart(2, '0')}`; };
    const plan = (seed: string, late: number, izin: number, sakit: number) => { const idx = days.map((_, i) => i); const r = rng(seed); for (let i = idx.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); const tmp = idx[i]; idx[i] = idx[j]; idx[j] = tmp; } const map = new Map<string, string>(); idx.forEach((di, k) => { map.set(days[di], k < late ? 'TERLAMBAT' : k < late + izin ? 'IZIN' : k < late + izin + sakit ? 'SAKIT' : 'HADIR'); }); return map; };
    let preserved: any[] = [];
    try { preserved = JSON.parse(localStorage.getItem('bulk_preserved_old_v1') || '[]'); } catch {}
    const oldNow = attendance.filter((r) => r.date >= '2026-07-13' && r.date <= '2026-12-12' && !String(r.id).startsWith('att-man-'));
    const preservedMap = new Map<string, any>();
    [...preserved, ...oldNow].forEach((r) => preservedMap.set(`${r.studentId}|${r.date}`, r));
    preserved = Array.from(preservedMap.values());
    try { localStorage.setItem('bulk_preserved_old_v1', JSON.stringify(preserved)); } catch {}
    const existing = new Set<string>();
    preserved.forEach((r) => { if (r.date >= '2026-07-13' && r.date <= '2026-12-12') existing.add(`${r.studentId}|${r.date}`); });
    const newRecords: any[] = [];
    const K6_TARGET: Record<string, [number, number]> = { 'ADNAN KHIAR ARDANI': [1, 2], 'AHMAD SYAKIR MAULIDI': [4, 4], 'AKBAR JULIAN PRATAMA': [9, 2], 'AKHMAD RIFANDI SAPUTRA': [1, 0], 'ALFIATUN NURIL HABIBAH': [2, 2], 'ALIF MAULANA': [2, 0], 'ALIFA AULIA RAMADHANI': [10, 2], 'ANINDYA APTA WIDYADHANA': [7, 1], 'FATHIR RIFATULLOH': [6, 1], 'KEYLA SETIANA DEWI': [3, 0], 'KHAULA SAFRINA RAMADHANI': [6, 3], 'MIFTAH FALAH ALKHOLIFI': [6, 1], 'MIKHAILA ALVIRA': [4, 3], 'MUHAMMAD AQIL SOFWAN': [1, 0], 'MUHAMMAD ULIL ALBAB': [0, 0], 'NAUFAL RIFQI ADITYA': [6, 0], 'RIFQIL ADZANA AKBAR': [0, 0], 'SAHIRA RAMADHANI': [1, 1] };
    students.filter((s) => s.className === 'Kelas 6').forEach((student) => {
      const target = K6_TARGET[student.name];
      if (!target) return;
      let needS = Math.max(0, target[0] - preserved.filter((r) => r.studentId === student.id && r.status === 'SAKIT').length);
      let needI = Math.max(0, target[1] - preserved.filter((r) => r.studentId === student.id && r.status === 'IZIN').length);
      const shuffled = [...days];
      const r0 = rng(`K6SI|${student.id}`);
      for (let i = shuffled.length - 1; i > 0; i--) { const j = Math.floor(r0() * (i + 1)); const tmp = shuffled[i]; shuffled[i] = shuffled[j]; shuffled[j] = tmp; }
      shuffled.forEach((date) => {
        if (existing.has(`${student.id}|${date}`)) return;
        let status = '';
        if (needS > 0) { status = 'SAKIT'; needS--; } else if (needI > 0) { status = 'IZIN'; needI--; } else return;
        existing.add(`${student.id}|${date}`);
        const r = rng(`${student.id}|${date}`);
        newRecords.push({ id: `att-man-${student.id}-${date}`, studentId: student.id, nis: (student as any).nis || '', studentName: student.name, className: student.className, date, timeIn: clock(r, 6 * 60 + 30, 7 * 60 + 30), type: 'masuk', status, method: 'MANUAL', notes: `Absen kelas manual (${status})`, timestamp: new Date(`${date}T07:00:00+07:00`).getTime() });
      });
    });
    students.forEach((student) => {
      const isK6 = student.className === 'Kelas 6';
      const statuses = plan(`${student.className}|${student.id}`, 4, isK6 ? 0 : 3, isK6 ? 0 : 3);
      days.forEach((date) => {
        if (existing.has(`${student.id}|${date}`)) return;
        const status = statuses.get(date) || 'HADIR';
        const r = rng(`${student.id}|${date}`);
        newRecords.push({
          id: `att-man-${student.id}-${date}`,
          studentId: student.id,
          nis: (student as any).nis || '',
          studentName: student.name,
          className: student.className,
          date,
          timeIn: clock(r, status === 'TERLAMBAT' ? 7 * 60 + 16 : 6 * 60 + 30, status === 'HADIR' ? 7 * 60 + 14 : 7 * 60 + 30),
          timeOut: status === 'HADIR' || status === 'TERLAMBAT' ? clock(r, 12 * 60 + 45, 13 * 60 + 30) : undefined,
          type: 'masuk',
          status,
          method: 'MANUAL',
          notes: 'Absen kelas manual',
          timestamp: new Date(`${date}T07:00:00+07:00`).getTime(),
        });
      });
    });
    setAttendance((prev) => {
      const base = prev.filter((rec) => !(String(rec.id).startsWith('att-man-') && rec.date >= '2026-07-13' && rec.date <= '2026-12-12'));
      const keys = new Set(base.map((rec) => `${rec.studentId}|${rec.date}`));
      const add = [...preserved, ...newRecords].filter((rec) => !keys.has(`${rec.studentId}|${rec.date}`));
      return [...base, ...add];
    });
    try {
      const key = 'mi_rowosari_teacher_attendance_v1';
      const old = JSON.parse(localStorage.getItem(key) || '[]').filter((r: any) => !(String(r.id).startsWith('tatt-man-') && r.date >= '2026-07-13' && r.date <= '2026-12-12'));
      const tKeys = new Set(old.map((r: any) => `${r.teacherId}|${r.date}`));
      const tNew: any[] = [];
      teachers.forEach((t) => {
        const statuses = plan(`Guru|${t.id}`, 4, 3, 3);
        days.forEach((date) => {
          if (tKeys.has(`${t.id}|${date}`)) return;
          const status = statuses.get(date) || 'HADIR';
          const r = rng(`${t.id}|${date}`);
          tNew.push({
            id: `tatt-man-${t.id}-${date}`,
            teacherId: t.id,
            teacherName: t.name,
            teacherNip: (t as any).nip || '',
            teacherRole: (t as any).role || '',
            date,
            timeIn: clock(r, status === 'TERLAMBAT' ? 7 * 60 + 16 : 6 * 60 + 30, status === 'HADIR' ? 7 * 60 + 14 : 7 * 60 + 30),
            timeOut: status === 'HADIR' || status === 'TERLAMBAT' ? clock(r, 12 * 60 + 45, 13 * 60 + 30) : undefined,
            status,
            method: 'MANUAL',
            notes: 'Absen guru manual',
            updatedBy: 'Admin',
            updatedAt: new Date(`${date}T07:00:00+07:00`).getTime(),
          });
        });
      });
      if (tNew.length) localStorage.setItem(key, JSON.stringify([...old, ...tNew]));
    } catch {}
  }, [students, teachers, attendance]);
  // SORT CLASSES FROM GRADE 1 & RBAC ACCESS CONTROL FILTERING
  // Supports both single-class Wali Kelas and multi-class Guru Mapel (PJOK/TIK)
  // =========================================================================
  const sortedClasses = useMemo(() => {
    return [...classes].sort((a, b) => {
      const orderA = getClassGradeNumber(a);
      const orderB = getClassGradeNumber(b);
      if (orderA !== orderB) return orderA - orderB;
      return (a.name || '').localeCompare(b.name || '', 'id', {
        numeric: true,
        sensitivity: 'base',
      });
    });
  }, [classes]);

  const allowedClassNames = useMemo(
    () => getAllowedClassesForUser(currentUser, sortedClasses),
    [currentUser, sortedClasses]
  );

  const allowedClassSet = useMemo(
    () => new Set(allowedClassNames.map((n) => n.toLowerCase())),
    [allowedClassNames]
  );

  const hasRestrictedGuruScope = isGuru && allowedClassSet.size > 0;

  const sortedStudents = useMemo(() => {
    const classOrderMap = new Map<string, number>();
    sortedClasses.forEach((c, idx) => {
      const key = (c.name || '').trim().toLowerCase();
      if (key && !classOrderMap.has(key)) {
        classOrderMap.set(key, idx);
      }
    });

    return [...students].sort((a, b) => {
      const classA = (a.className || '').trim();
      const classB = (b.className || '').trim();
      const idxA = classOrderMap.get(classA.toLowerCase());
      const idxB = classOrderMap.get(classB.toLowerCase());

      if (idxA !== undefined && idxB !== undefined && idxA !== idxB) {
        return idxA - idxB;
      }
      if (idxA !== undefined && idxB === undefined) return -1;
      if (idxA === undefined && idxB !== undefined) return 1;

      if (classA.toLowerCase() !== classB.toLowerCase()) {
        const gradeA = getClassGradeNumber({ name: classA, grade: '' });
        const gradeB = getClassGradeNumber({ name: classB, grade: '' });
        if (gradeA !== gradeB) return gradeA - gradeB;
        const classCmp = classA.localeCompare(classB, 'id', {
          numeric: true,
          sensitivity: 'base',
        });
        if (classCmp !== 0) return classCmp;
      }

      const nameCmp = (a.name || '').trim().localeCompare((b.name || '').trim(), 'id', {
        sensitivity: 'base',
      });
      if (nameCmp !== 0) return nameCmp;

      return (a.nis || '').localeCompare(b.nis || '', 'id', { numeric: true });
    });
  }, [students, sortedClasses]);

  const accessibleStudents = useMemo(
    () =>
      hasRestrictedGuruScope
        ? sortedStudents.filter((s) => allowedClassSet.has((s.className || '').toLowerCase()))
        : sortedStudents,
    [hasRestrictedGuruScope, sortedStudents, allowedClassSet]
  );

  const accessibleAttendance = useMemo(
    () =>
      hasRestrictedGuruScope
        ? attendance.filter((a) => allowedClassSet.has((a.className || '').toLowerCase()))
        : attendance,
    [hasRestrictedGuruScope, attendance, allowedClassSet]
  );

  const accessibleClasses = useMemo(
    () => {
      const activeYear = settings.activeAcademicYear || '2026/2027';
      let base = sortedClasses.filter((c) => (c.academicYear || '2026/2027') === activeYear);
      if (base.length === 0) base = sortedClasses;
      return hasRestrictedGuruScope
        ? base.filter((c) => allowedClassSet.has((c.name || '').toLowerCase()))
        : base;
    },
    [hasRestrictedGuruScope, sortedClasses, allowedClassSet, settings.activeAcademicYear]
  );

  const accessibleExamSchedules = useMemo(
    () =>
      hasRestrictedGuruScope
        ? examSchedules.filter((e) => allowedClassSet.has((e.className || '').toLowerCase()))
        : examSchedules,
    [hasRestrictedGuruScope, examSchedules, allowedClassSet]
  );

  const accessibleGradeKatrolSheets = useMemo(
    () =>
      hasRestrictedGuruScope
        ? gradeKatrolSheets.filter((g) => allowedClassSet.has((g.className || '').toLowerCase()))
        : gradeKatrolSheets,
    [hasRestrictedGuruScope, gradeKatrolSheets, allowedClassSet]
  );

  // Determine current scan type based on time and settings (Asia/Jakarta WIB)
  const determineScanType = useCallback((): AttendanceType => {
    if (scanMode === 'masuk') return 'masuk';
    if (scanMode === 'pulang') return 'pulang';

    const now = new Date();
    const currentHoursMinutes = formatJakartaTime(now).slice(0, 5);
    const isFriday = isJakartaFriday(now);
    const targetOutTime = isFriday ? settings.timeOutFriday : settings.timeOutStandard;

    // If time is past standard leave time or between 11:00 and 17:00, treat as 'pulang'
    if (currentHoursMinutes >= targetOutTime || (currentHoursMinutes >= '11:00' && currentHoursMinutes < '17:00')) {
      return 'pulang';
    }
    return 'masuk';
  }, [scanMode, settings]);

  // Determine status (HADIR vs TERLAMBAT)
  const determineStatusForTime = useCallback((timeStr: string): AttendanceStatus => {
    const [hh, mm] = timeStr.split(':').map(Number);
    const [lateHh, lateMm] = settings.timeInLate.split(':').map(Number);

    const scanTotalMin = hh * 60 + mm;
    const lateTotalMin = lateHh * 60 + lateMm;

    if (scanTotalMin > lateTotalMin) {
      return 'TERLAMBAT';
    }
    return 'HADIR';
  }, [settings.timeInLate]);

  const persistTeacherAttendanceLocal = useCallback((record: TeacherAttendanceRecord) => {
    const today = getTodayDateString();
    try {
      const rawLocal = localStorage.getItem(TEACHER_ATTENDANCE_STORAGE_KEY);
      const localArr: TeacherAttendanceRecord[] = rawLocal ? JSON.parse(rawLocal) : [];
      const filtered = localArr.filter(
        (r) => r && r.id !== record.id && !(r.teacherId === record.teacherId && r.date === record.date)
      );
      const nextAll = [record, ...filtered];
      safeSetLocalStorage(TEACHER_ATTENDANCE_STORAGE_KEY, JSON.stringify(nextAll));
      setTodayTeacherAttendance(nextAll.filter((r) => r.date === today));
    } catch {
      if (record.date === today) {
        setTodayTeacherAttendance((prev) => [
          record,
          ...prev.filter((r) => r.id !== record.id && r.teacherId !== record.teacherId),
        ]);
      }
    }
  }, []);

  const findExistingTeacherAttendanceForDate = useCallback(
    (teacherId: string, date: string): TeacherAttendanceRecord | undefined => {
      const expectedId = makeTeacherAttendanceId(teacherId, date);
      const legacyId = `tatt-${teacherId}-${date}`;
      const matchFn = (r: TeacherAttendanceRecord | undefined | null) =>
        Boolean(
          r &&
            r.date === date &&
            (r.teacherId === teacherId || r.id === expectedId || r.id === legacyId)
        );

      const fromState = todayTeacherAttendance.find(matchFn);
      if (fromState) return fromState;

      try {
        const rawLocal = localStorage.getItem(TEACHER_ATTENDANCE_STORAGE_KEY);
        const localArr: TeacherAttendanceRecord[] = rawLocal ? JSON.parse(rawLocal) : [];
        return localArr.find(matchFn);
      } catch {
        return undefined;
      }
    },
    [todayTeacherAttendance]
  );

  // RFID Scan Engine
  const processRfidScan = useCallback(
    (rfidInput: string) => {
      const cleanUid = rfidInput.trim().toUpperCase();
      if (!cleanUid) {
        return { success: false, message: 'Kode RFID kosong.' };
      }

      const today = getTodayDateString();
      const timeStr = formatJakartaTime(new Date());
      const nowMinutes = parseTimeToMinutes(timeStr);
      const startMinutes = parseTimeToMinutes(settings.timeInStart || '06:30');
      const earlyMinutes = getEarlyScanMinutes(settings);
      const earliestStartMinutes = Math.max(0, startMinutes - earlyMinutes);
      const earliestTimeFormatted = formatMinutesToHHmm(earliestStartMinutes);

      // Find student
      const student = students.find(
        (s) => s.rfidUid.toUpperCase() === cleanUid && s.status === 'aktif'
      );

      if (!student) {
        // Check if it's a teacher RFID card
        const teacher = teachers.find(
          (t) => t.rfidUid && t.rfidUid.toUpperCase() === cleanUid
        );

        if (teacher) {
          const existingTeacherToday = findExistingTeacherAttendanceForDate(teacher.id, today);

          if (existingTeacherToday && existingTeacherToday.updatedAt) {
            const timeDiffSec = (Date.now() - existingTeacherToday.updatedAt) / 1000;
            if (timeDiffSec < (settings.kioskCooldownSeconds || 3)) {
              showWarningToast(`${teacher.name} baru saja melakukan tap! Harap tunggu sejenak.`);
              return { success: false, message: 'Harap tunggu jeda tap.' };
            }
          }

          if (!existingTeacherToday && nowMinutes < earliestStartMinutes) {
            const msg = `Belum waktunya absen. Scan mulai bisa dilakukan pukul ${earliestTimeFormatted} WIB.`;
            if (settings.soundEnabled) playErrorBeep();
            showErrorToast(msg);
            triggerScanResult(
              {
                type: 'too_early',
                teacher,
                rawUid: cleanUid,
                timeString: timeStr,
                dateString: formattedIndonesianDate,
                earliestTime: earliestTimeFormatted,
                message: msg,
              },
              5000
            );
            return { success: false, message: msg };
          }

          const scanType = determineScanType();

          if (scanType === 'masuk' && existingTeacherToday) {
            const firstTime = existingTeacherToday.timeIn
              ? `${existingTeacherToday.timeIn} WIB`
              : existingTeacherToday.status;
            if (settings.soundEnabled) playWarningChime();
            showWarningToast(`${teacher.name} sudah tercatat absensi hari ini (${firstTime})!`);
            triggerScanResult(
              {
                type: 'already_scanned',
                teacher,
                timeString: existingTeacherToday.timeIn || timeStr.slice(0, 5),
                firstScannedTime: existingTeacherToday.timeIn,
                dateString: formattedIndonesianDate,
                status:
                  existingTeacherToday.status === 'DINAS'
                    ? 'HADIR'
                    : existingTeacherToday.status,
                message: 'Anda sudah melakukan absensi masuk hari ini.',
              },
              4500
            );
            return { success: false, message: 'Guru sudah absensi masuk hari ini.' };
          }

          const hhmm = timeStr.slice(0, 5);
          const recordId = makeTeacherAttendanceId(teacher.id, today);

          if (scanType === 'pulang' && existingTeacherToday) {
            const updatedTeacherRec: TeacherAttendanceRecord = {
              ...existingTeacherToday,
              id: existingTeacherToday.id || recordId,
              timeOut: hhmm,
              notes: existingTeacherToday.notes
                ? `${existingTeacherToday.notes} | Pulang: ${hhmm}`
                : `Pulang via RFID Kiosk (${hhmm})`,
              updatedBy: 'Kiosk RFID',
              updatedAt: Date.now(),
            };

            persistTeacherAttendanceLocal(updatedTeacherRec);
            saveCloudTeacherAttendance(updatedTeacherRec);

            if (settings.soundEnabled) playSuccessChime();
            setLastScanned({
              teacher,
              timeString: timeStr,
              status: 'HADIR',
              type: 'pulang',
            } as any);
            triggerScanResult(
              {
                type: 'success',
                teacher,
                timeString: timeStr,
                dateString: formattedIndonesianDate,
                status: 'HADIR',
                attendanceType: 'pulang',
                notes: `Presensi Pulang Guru (${hhmm})`,
              },
              4500
            );
            showSuccessToast(`Presensi pulang guru ${teacher.name} berhasil dicatat!`);
            return { success: true, message: `Presensi pulang guru ${teacher.name} berhasil.` };
          }

          const finalStatus = scanType === 'pulang' ? 'HADIR' : determineStatusForTime(timeStr);
          const teacherRecord: TeacherAttendanceRecord = {
            id: recordId,
            teacherId: teacher.id,
            teacherName: teacher.name,
            teacherNip: teacher.nip && teacher.nip !== '-' ? teacher.nip : '',
            teacherRole: getTeacherRoleDescription(teacher),
            date: today,
            timeIn: scanType === 'masuk' ? hhmm : undefined,
            timeOut: scanType === 'pulang' ? hhmm : undefined,
            status: finalStatus,
            notes:
              scanType === 'pulang'
                ? `Presensi Pulang Guru via RFID Kiosk (${hhmm})`
                : 'Absensi Guru via RFID Kiosk',
            updatedBy: 'Kiosk RFID',
            updatedAt: Date.now(),
          };

          persistTeacherAttendanceLocal(teacherRecord);
          saveCloudTeacherAttendance(teacherRecord);

          if (settings.soundEnabled) {
            if (finalStatus === 'TERLAMBAT') {
              playWarningChime();
            } else {
              playSuccessChime();
            }
          }

          setLastScanned({
            teacher,
            timeString: timeStr,
            status: finalStatus,
            type: scanType,
          } as any);

          triggerScanResult({
            type: 'success',
            teacher,
            timeString: timeStr,
            dateString: formattedIndonesianDate,
            status: finalStatus,
            attendanceType: scanType,
            notes: teacherRecord.notes,
          }, 4500);

          showSuccessToast(`Absensi guru ${teacher.name} (${finalStatus}) berhasil dicatat!`);
          return { success: true, message: `Absensi guru ${teacher.name} berhasil.` };
        }

        if (settings.soundEnabled) playErrorBeep();
        showErrorToast(`Kartu RFID [${cleanUid}] Tidak Terdaftar!`);
        triggerScanResult({
          type: 'unrecognized',
          rawUid: cleanUid,
          message: 'Silakan hubungi admin madrasah.',
        }, 4000);
        return { success: false, message: `Kartu RFID ${cleanUid} tidak ditemukan.` };
      }

      const existingToday = attendance.find(
        (a) => a.studentId === student.id && a.date === today
      );

      // Check anti-spam cooldown
      if (existingToday) {
        const timeDiffSec = (Date.now() - existingToday.timestamp) / 1000;
        if (timeDiffSec < (settings.kioskCooldownSeconds || 3)) {
          showWarningToast(`${student.name} baru saja melakukan tap! Harap tunggu sejenak.`);
          return { success: false, message: 'Harap tunggu jeda tap.' };
        }
      }

      // Check early scan gate before first scan of the day
      if (!existingToday && nowMinutes < earliestStartMinutes) {
        const msg = `Belum waktunya absen. Scan mulai bisa dilakukan pukul ${earliestTimeFormatted} WIB.`;
        if (settings.soundEnabled) playErrorBeep();
        showErrorToast(msg);
        triggerScanResult(
          {
            type: 'too_early',
            student,
            rawUid: cleanUid,
            timeString: timeStr,
            dateString: formattedIndonesianDate,
            earliestTime: earliestTimeFormatted,
            message: msg,
          },
          5000
        );
        return { success: false, message: msg };
      }

      const scanType = determineScanType();
      let finalStatus: AttendanceStatus = 'HADIR';

      if (scanType === 'masuk') {
        if (existingToday && existingToday.timeIn) {
          // Already checked in today
          if (settings.soundEnabled) playWarningChime();
          showWarningToast(`${student.name} sudah tercatat presensi Masuk pukul ${existingToday.timeIn}!`);
          triggerScanResult({
            type: 'already_scanned',
            student,
            timeString: existingToday.timeIn,
            firstScannedTime: existingToday.timeIn,
            dateString: formattedIndonesianDate,
            message: `Anda sudah melakukan absensi masuk hari ini.`,
          }, 4500);
          return { success: false, message: 'Sudah presensi masuk hari ini.' };
        }

        finalStatus = determineStatusForTime(timeStr);

        const newRecord: AttendanceRecord = {
          id: `att-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
          studentId: student.id,
          nis: student.nis,
          studentName: student.name,
          className: student.className,
          date: today,
          timeIn: timeStr,
          type: 'masuk',
          status: finalStatus,
          method: 'RFID',
          notes: finalStatus === 'TERLAMBAT' ? `Terlambat (Masuk ${timeStr})` : 'Tepat waktu via RFID Gerbang',
          timestamp: Date.now(),
        };

        setAttendance((prev) => [newRecord, ...prev]);
        saveCloudAttendance(newRecord);
        saveSupabaseAttendance(newRecord);

        if (settings.soundEnabled) {
          if (finalStatus === 'TERLAMBAT') {
            playWarningChime();
          } else {
            playSuccessChime();
          }
        }

        setLastScanned({
          student,
          timeString: timeStr,
          status: finalStatus,
          type: 'masuk',
        });

        triggerScanResult({
          type: 'success',
          student,
          timeString: timeStr,
          dateString: formattedIndonesianDate,
          status: finalStatus,
          attendanceType: 'masuk',
          notes: finalStatus === 'TERLAMBAT' ? `Terlambat (Masuk ${timeStr})` : 'Tepat waktu via RFID Gerbang',
        }, 5500);

        return { success: true, message: `Presensi Masuk berhasil: ${student.name}` };
      } else {
        // Presensi Pulang
        if (!existingToday) {
          const newRecord: AttendanceRecord = {
            id: `att-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
            studentId: student.id,
            nis: student.nis,
            studentName: student.name,
            className: student.className,
            date: today,
            timeOut: timeStr,
            type: 'pulang',
            status: 'HADIR',
            method: 'RFID',
            notes: `Presensi Pulang langsung (${timeStr})`,
            timestamp: Date.now(),
          };

          setAttendance((prev) => [newRecord, ...prev]);
          saveCloudAttendance(newRecord);
          saveSupabaseAttendance(newRecord);
        } else {
          const updatedRec: AttendanceRecord = {
            ...existingToday,
            timeOut: timeStr,
            type: 'pulang',
            notes: (existingToday.notes || '') + ` | Pulang: ${timeStr}`,
          };
          setAttendance((prev) =>
            prev.map((rec) =>
              rec.id === existingToday.id ? updatedRec : rec
            )
          );
          saveCloudAttendance(updatedRec);
          saveSupabaseAttendance(updatedRec);
        }

        if (settings.soundEnabled) playSuccessChime();

        setLastScanned({
          student,
          timeString: timeStr,
          status: 'HADIR',
          type: 'pulang',
        });

        triggerScanResult({
          type: 'success',
          student,
          timeString: timeStr,
          dateString: formattedIndonesianDate,
          status: 'HADIR',
          attendanceType: 'pulang',
          notes: `Presensi Pulang (${timeStr})`,
        }, 5500);

        return { success: true, message: `Presensi Pulang berhasil: ${student.name}` };
      }
    },
    [
      students,
      teachers,
      attendance,
      settings,
      determineScanType,
      determineStatusForTime,
      triggerScanResult,
      formattedIndonesianDate,
      findExistingTeacherAttendanceForDate,
      persistTeacherAttendanceLocal,
    ]
  );

  // Manual Attendance (Siswa)
  const addManualAttendance = useCallback(
    ({
      studentId,
      status,
      type = 'masuk',
      notes,
      customTime,
    }: {
      studentId: string;
      status: AttendanceStatus;
      type?: AttendanceType;
      notes?: string;
      customTime?: string;
    }) => {
      const student = students.find((s) => s.id === studentId);
      if (!student) {
        showErrorToast('Siswa tidak ditemukan!');
        return false;
      }

      const today = getTodayDateString();
      const timeStr = customTime || (type === 'pulang' ? randomManualAttendanceTimeOut() : randomManualAttendanceTimeIn(status));

      // Check if student already has record today
      const existing = attendance.find(
        (a) => a.studentId === student.id && a.date === today
      );

      if (existing) {
        const updatedRec: AttendanceRecord = {
          ...existing,
          status,
          type,
          method: 'MANUAL',
          notes: notes || `Diperbarui manual (${status})`,
          timeIn: existing.timeIn || (type === 'pulang' ? randomManualAttendanceTimeIn(status) : timeStr),
        };
        setAttendance((prev) =>
          prev.map((r) =>
            r.id === existing.id ? updatedRec : r
          )
        );
        saveCloudAttendance(updatedRec);
        saveSupabaseAttendance(updatedRec);
        showSuccessToast(`Presensi ${student.name} berhasil diperbarui ke ${status}`);
        return true;
      }

      const newRecord: AttendanceRecord = {
        id: `att-man-${Date.now()}`,
        studentId: student.id,
        nis: student.nis,
        studentName: student.name,
        className: student.className,
        date: today,
        timeIn: type === 'pulang' ? randomManualAttendanceTimeIn(status) : timeStr,
          timeOut: type === 'pulang' ? timeStr : undefined,
        type,
        status,
        method: 'MANUAL',
        notes: notes || `Absen manual (${status})`,
        timestamp: Date.now(),
      };

      setAttendance((prev) => [newRecord, ...prev]);
      saveCloudAttendance(newRecord);
      saveSupabaseAttendance(newRecord);

      if (settings.soundEnabled) playSuccessChime();

      setLastScanned({
        student,
        timeString: timeStr,
        status,
        type,
      });

      showSuccessToast(`Absen manual ${student.name} (${status}) berhasil dicatat`);
      return true;
    },
    [students, attendance, settings]
  );

  // Manual Attendance (Guru) — prevents duplicate attendance for the same day
  const addManualTeacherAttendance = useCallback(
    async ({
      teacherId,
      status,
      type = 'masuk',
      notes,
      customTime,
    }: {
      teacherId: string;
      status: AttendanceStatus;
      type?: AttendanceType;
      notes?: string;
      customTime?: string;
    }): Promise<boolean> => {
      const teacher = teachers.find((t) => t.id === teacherId);
      if (!teacher) {
        showErrorToast('Guru tidak ditemukan!');
        return false;
      }

      const today = getTodayDateString();
      const expectedId = makeTeacherAttendanceId(teacher.id, today);
      const legacyId = `tatt-${teacher.id}-${today}`;

      let existing = findExistingTeacherAttendanceForDate(teacher.id, today);

      if (!existing) {
        const [cloudCanonical, cloudLegacy] = await Promise.all([
          fetchCloudTeacherAttendanceRecord(expectedId),
          fetchCloudTeacherAttendanceRecord(legacyId),
        ]);
        existing = cloudCanonical || cloudLegacy || undefined;
        if (existing) {
          persistTeacherAttendanceLocal(existing);
        }
      }

      if (existing) {
        if (settings.soundEnabled) playWarningChime();
        const timeInfo = existing.timeIn
          ? ` pukul ${existing.timeIn} WIB`
          : existing.timeOut
          ? ` (Pulang ${existing.timeOut} WIB)`
          : '';
        await showWarningAlert(
          'Sudah Absen Hari Ini',
          `${teacher.name} sudah tercatat absen hari ini (${existing.status}${timeInfo}). Tidak dapat mencatat absensi dua kali.`
        );
        return false;
      }

      const rawTime = customTime || (type === 'pulang' ? randomManualAttendanceTimeOut() : randomManualAttendanceTimeIn(status));
      const hhmm = rawTime.slice(0, 5);
      const isPresent = status === 'HADIR' || status === 'TERLAMBAT';

      const newRecord: TeacherAttendanceRecord = {
        id: expectedId,
        teacherId: teacher.id,
        teacherName: teacher.name,
        teacherNip: teacher.nip && teacher.nip !== '-' ? teacher.nip : '',
        teacherRole: getTeacherRoleDescription(teacher),
        date: today,
        timeIn: type === 'pulang' ? randomManualAttendanceTimeIn(status).slice(0, 5) : hhmm,
        timeOut: type === 'pulang' ? hhmm : undefined,
        status,
        notes: (notes || '').trim() || `Absen manual guru (${status})`,
        updatedBy: 'Absen Manual Kiosk',
        updatedAt: Date.now(),
      };

      persistTeacherAttendanceLocal(newRecord);
      try {
        await saveCloudTeacherAttendance(newRecord);
      } catch (err) {
        console.warn('[Firestore] Manual teacher attendance save warning:', err);
        showWarningToast('Tersimpan lokal; sinkronisasi cloud tertunda.');
      }

      if (settings.soundEnabled) {
        if (status === 'TERLAMBAT') {
          playWarningChime();
        } else {
          playSuccessChime();
        }
      }

      showSuccessToast(`Absen manual guru ${teacher.name} (${status}) berhasil dicatat`);
      return true;
    },
    [
      teachers,
      settings.soundEnabled,
      findExistingTeacherAttendanceForDate,
      persistTeacherAttendanceLocal,
    ]
  );

  const updateAttendanceRecord = useCallback(
    (updated: AttendanceRecord, silent = false) => {
      if (
        hasRestrictedGuruScope &&
        !allowedClassSet.has(updated.className.toLowerCase())
      ) {
        showErrorToast('Anda hanya dapat mengubah presensi siswa pada kelas Anda.');
        return false;
      }

      const normalized: AttendanceRecord = {
        ...updated,
        method: updated.method || 'MANUAL',
      };
      if (!normalized.timeIn) {
        normalized.timeIn = randomManualAttendanceTimeIn(normalized.status);
      }

      setAttendance((prev) =>
        prev.map((a) => (a.id === normalized.id ? normalized : a))
      );
      saveCloudAttendance(normalized);
      saveSupabaseAttendance(normalized);
      if (!silent) {
        showSuccessToast(
          `Presensi ${normalized.studentName} (${normalized.date}) berhasil diubah ke ${normalized.status}.`
        );
      }
      return true;
    },
    [hasRestrictedGuruScope, allowedClassSet]
  );

  const upsertAttendanceForDate = useCallback(
    (
      {
        studentId,
        date,
        status,
        type = 'masuk',
        timeIn,
        timeOut,
        notes,
      }: {
        studentId: string;
        date: string;
        status: AttendanceStatus;
        type?: AttendanceType;
        timeIn?: string;
        timeOut?: string;
        notes?: string;
      },
      silent = false
    ) => {
      const student = students.find((s) => s.id === studentId);
      if (!student) {
        showErrorToast('Siswa tidak ditemukan!');
        return false;
      }
      if (
        hasRestrictedGuruScope &&
        !allowedClassSet.has(student.className.toLowerCase())
      ) {
        showErrorToast('Anda hanya dapat mengelola presensi siswa pada kelas Anda.');
        return false;
      }
      if (!date) {
        showErrorToast('Tanggal wajib dipilih.');
        return false;
      }

      
      const defaultTimeIn = randomManualAttendanceTimeIn(status);
      const existing = attendance.find(
        (a) => a.studentId === student.id && a.date === date
      );

      if (existing) {
        const updatedRec: AttendanceRecord = {
          ...existing,
          status,
          type: type || existing.type || 'masuk',
          method: 'MANUAL',
          notes:
            notes !== undefined && notes.trim() !== ''
              ? notes.trim()
              : `Diperbarui manual (${status})`,
          timeIn: (timeIn !== undefined ? timeIn.trim() : existing.timeIn) || defaultTimeIn,
          timeOut: (timeOut !== undefined ? timeOut.trim() : existing.timeOut) || undefined,
        };
        setAttendance((prev) =>
          prev.map((r) => (r.id === existing.id ? updatedRec : r))
        );
        saveCloudAttendance(updatedRec);
        saveSupabaseAttendance(updatedRec);
        if (!silent) {
          showSuccessToast(
            `Presensi ${student.name} (${date}) berhasil diperbarui ke ${status}.`
          );
        }
        return true;
      }

      const newRecord: AttendanceRecord = {
        id: `att-man-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        studentId: student.id,
        nis: student.nis,
        studentName: student.name,
        className: student.className,
        date,
        timeIn: (timeIn?.trim() || defaultTimeIn),
        timeOut: (timeOut?.trim() || undefined),
        type,
        status,
        method: 'MANUAL',
        notes:
          notes !== undefined && notes.trim() !== ''
            ? notes.trim()
            : `Input manual laporan (${status})`,
        timestamp: Date.now(),
      };

      setAttendance((prev) => [newRecord, ...prev]);
      saveCloudAttendance(newRecord);
      saveSupabaseAttendance(newRecord);
      if (!silent) {
        showSuccessToast(
          `Presensi ${student.name} (${date}) dicatat sebagai ${status}.`
        );
      }
      return true;
    },
    [students, attendance, settings, hasRestrictedGuruScope, allowedClassSet]
  );

  const batchUpsertAttendanceForDate = useCallback(
    async (
      entries: Array<{
        studentId: string;
        date: string;
        status: AttendanceStatus;
        type?: AttendanceType;
        timeIn?: string;
        timeOut?: string;
        notes?: string;
        existingRecord?: AttendanceRecord;
      }>,
      silent = false
    ): Promise<AttendanceRecord[]> => {
      if (!Array.isArray(entries) || entries.length === 0) return [];

      const studentMap = new Map<string, Student>(students.map((s) => [s.id, s]));
      const existingByStudentDate = new Map<string, AttendanceRecord>();
      attendance.forEach((rec) => {
        if (rec?.studentId && rec?.date) {
          const key = `${rec.studentId}__${rec.date}`;
          if (!existingByStudentDate.has(key)) {
            existingByStudentDate.set(key, rec);
          }
        }
      });

      const savedRecords: AttendanceRecord[] = [];
      const savedIds = new Set<string>();
      const baseNow = Date.now();

      entries.forEach((entry, idx) => {
        const student = studentMap.get(entry.studentId);
        if (!student || !entry.date) return;
        if (
          hasRestrictedGuruScope &&
          !allowedClassSet.has((student.className || '').toLowerCase())
        ) {
          return;
        }

        
        const defaultTimeIn = randomManualAttendanceTimeIn(entry.status);

        const key = `${student.id}__${entry.date}`;
        const existing = entry.existingRecord || existingByStudentDate.get(key);

        if (existing) {
          const nextRec: AttendanceRecord = {
            ...existing,
            status: entry.status,
            type: entry.type || existing.type || 'masuk',
            method: 'MANUAL',
            timeIn: (entry.timeIn !== undefined ? entry.timeIn.trim() : existing.timeIn) || defaultTimeIn,
            timeOut: (entry.timeOut !== undefined ? entry.timeOut.trim() : existing.timeOut) || undefined,
            notes:
              entry.notes !== undefined && entry.notes.trim() !== ''
                ? entry.notes.trim()
                : `Absen kelas manual (${entry.status})`,
          };
          savedRecords.push(nextRec);
          savedIds.add(nextRec.id);
        } else {
          const newRec: AttendanceRecord = {
            id: `att-man-${baseNow}-${idx}-${Math.random().toString(36).substring(2, 6)}`,
            studentId: student.id,
            nis: student.nis,
            studentName: student.name,
            className: student.className,
            date: entry.date,
            timeIn: entry.timeIn?.trim() || defaultTimeIn,
            timeOut: entry.timeOut?.trim() || undefined,
            type: entry.type || 'masuk',
            status: entry.status,
            method: 'MANUAL',
            notes:
              entry.notes !== undefined && entry.notes.trim() !== ''
                ? entry.notes.trim()
                : `Absen kelas manual (${entry.status})`,
            timestamp: baseNow + idx,
          };
          savedRecords.push(newRec);
          savedIds.add(newRec.id);
        }
      });

      if (savedRecords.length === 0) return [];

      const savedByKey = new Map<string, AttendanceRecord>();
      savedRecords.forEach((r) => savedByKey.set(`${r.studentId}__${r.date}`, r));

      setAttendance((prev) => {
        const filtered = prev.filter(
          (r) => !savedIds.has(r.id) && !savedByKey.has(`${r.studentId}__${r.date}`)
        );
        return [...savedRecords, ...filtered];
      });

      await batchSaveCloudAttendance(savedRecords);
      await batchSaveSupabaseAttendance(savedRecords);

      if (!silent) {
        showSuccessToast(
          `${savedRecords.length} data presensi siswa berhasil disimpan sekaligus.`
        );
      }
      return savedRecords;
    },
    [students, attendance, settings, hasRestrictedGuruScope, allowedClassSet]
  );

  const batchUpdateAttendanceStatus = useCallback(
    (ids: string[], status: AttendanceStatus, notes?: string) => {
      if (ids.length === 0) return 0;
      const idSet = new Set(ids);
      
      const defaultTimeIn = randomManualAttendanceTimeIn(status);

      const updatedItems: AttendanceRecord[] = [];
      setAttendance((prev) =>
        prev.map((rec) => {
          if (!idSet.has(rec.id)) return rec;
          if (
            hasRestrictedGuruScope &&
            !allowedClassSet.has(rec.className.toLowerCase())
          ) {
            return rec;
          }
          const nextRec: AttendanceRecord = {
            ...rec,
            status,
            method: 'MANUAL',
            timeIn: rec.timeIn || defaultTimeIn,
            timeOut: rec.timeOut,
            notes:
              notes !== undefined && notes.trim() !== ''
                ? notes.trim()
                : `Diperbarui massal (${status})`,
          };
          updatedItems.push(nextRec);
          return nextRec;
        })
      );

      // Persist asynchronously using current attendance snapshot
      const snapshotToSave = attendance
        .filter((rec) => idSet.has(rec.id))
        .filter(
          (rec) =>
            !(
              hasRestrictedGuruScope &&
              !allowedClassSet.has(rec.className.toLowerCase())
            )
        )
        .map((rec) => ({
          ...rec,
          status,
          method: 'MANUAL' as const,
          timeIn: rec.timeIn || defaultTimeIn,
          timeOut: rec.timeOut,
          notes:
            notes !== undefined && notes.trim() !== ''
              ? notes.trim()
              : `Diperbarui massal (${status})`,
        }));

      const toPersist = snapshotToSave.length > 0 ? snapshotToSave : updatedItems;
      if (toPersist.length > 0) {
        batchSaveCloudAttendance(toPersist);
        batchSaveSupabaseAttendance(toPersist);
        showSuccessToast(
          `${toPersist.length} data presensi berhasil diubah menjadi ${status}.`
        );
      }
      return toPersist.length;
    },
    [attendance, settings, hasRestrictedGuruScope, allowedClassSet]
  );

  const batchUpdateAttendanceRecords = useCallback(
    async (recordsToUpdate: AttendanceRecord[], silent = false): Promise<AttendanceRecord[]> => {
      if (!Array.isArray(recordsToUpdate) || recordsToUpdate.length === 0) return [];
      const allowed = recordsToUpdate
        .filter(
          (rec) =>
            !(
              hasRestrictedGuruScope &&
              !allowedClassSet.has((rec.className || '').toLowerCase())
            )
        )
        .map((rec) => ({
          ...rec,
          method: 'MANUAL' as const,
        }));

      if (allowed.length === 0) return [];

      const byId = new Map(allowed.map((r) => [r.id, r]));
      setAttendance((prev) => {
        const existingIds = new Set(prev.map((p) => p.id));
        const updatedPrev = prev.map((rec) => byId.get(rec.id) ?? rec);
        const newOnes = allowed.filter((r) => !existingIds.has(r.id));
        return [...newOnes, ...updatedPrev];
      });

      await batchSaveCloudAttendance(allowed);
      await batchSaveSupabaseAttendance(allowed);

      if (!silent) {
        showSuccessToast(`${allowed.length} laporan presensi berhasil diperbarui.`);
      }
      return allowed;
    },
    [hasRestrictedGuruScope, allowedClassSet]
  );

  const deleteAttendanceRecord = useCallback((id: string, silent = false) => {
    setAttendance((prev) => prev.filter((a) => a.id !== id));
    deleteCloudAttendance(id);
    deleteSupabaseAttendance(id);
    if (!silent) {
      showSuccessToast('Data presensi berhasil dihapus.');
    }
  }, []);

  const batchDeleteAttendanceRecords = useCallback(
    async (ids: string[], silent = false): Promise<number> => {
      if (!Array.isArray(ids) || ids.length === 0) return 0;
      const idSet = new Set(ids);
      setAttendance((prev) => prev.filter((a) => !idSet.has(a.id)));
      await batchDeleteCloudAttendance(ids);
      await batchDeleteSupabaseAttendance(ids);
      if (!silent) {
        showSuccessToast(`${ids.length} data presensi berhasil dihapus.`);
      }
      return ids.length;
    },
    []
  );

  // Student CRUD
  const addStudent = useCallback(
    (studentData: Omit<Student, 'id' | 'createdAt'>) => {
      // Check duplicate RFID
      if (studentData.rfidUid) {
        const dupRfid = students.find(
          (s) => s.rfidUid.toLowerCase() === studentData.rfidUid.toLowerCase()
        );
        if (dupRfid) {
          showWarningAlert(
            'RFID Sudah Terdaftar',
            `Kode RFID ${studentData.rfidUid} sudah digunakan oleh siswa ${dupRfid.name} (${dupRfid.className})!`
          );
        }
      }

      const newStudent: Student = {
        ...studentData,
        id: `s-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        createdAt: getTodayDateString(),
      };
      setStudents((prev) => [newStudent, ...prev]);
      saveCloudStudent(newStudent);
      saveSupabaseStudent(newStudent);
      showSuccessToast(`Siswa ${newStudent.name} berhasil ditambahkan!`);
      return newStudent;
    },
    [students]
  );

  // Batch import students from Excel
  const batchImportStudents = useCallback(
    (newStudents: Omit<Student, 'id' | 'createdAt'>[]) => {
      const timestamp = Date.now();
      const formatted: Student[] = newStudents.map((s, idx) => ({
        ...s,
        id: `s-${timestamp}-${idx}-${Math.random().toString(36).substring(2, 6)}`,
        createdAt: getTodayDateString(),
      }));

      setStudents((prev) => [...formatted, ...prev]);
      batchSaveCloudStudents(formatted);
      batchSaveSupabaseStudents(formatted);
      showSuccessToast(`Berhasil mengimpor ${formatted.length} data siswa dari Excel!`);
      return formatted.length;
    },
    []
  );

  const updateStudent = useCallback(
    (updated: Student) => {
      if (updated.rfidUid) {
        const dupRfid = students.find(
          (s) =>
            s.id !== updated.id &&
            s.rfidUid.toLowerCase() === updated.rfidUid.toLowerCase()
        );
        if (dupRfid) {
          showWarningAlert(
            'RFID Duplikat',
            `Kode RFID ${updated.rfidUid} sudah digunakan oleh ${dupRfid.name}!`
          );
        }
      }

      setStudents((prev) =>
        prev.map((s) => (s.id === updated.id ? updated : s))
      );
      saveCloudStudent(updated);
      saveSupabaseStudent(updated);
      showSuccessToast(`Data siswa ${updated.name} berhasil diperbarui.`);
    },
    [students]
  );

  const batchUpdateStudentPhotos = useCallback(
    (updates: { studentId: string; photoUrl: string }[]) => {
      if (updates.length === 0) return 0;
      const photoMap = new Map(updates.map((u) => [u.studentId, u.photoUrl]));
      const updatedStudents: Student[] = [];

      setStudents((prev) =>
        prev.map((s) => {
          const nextPhoto = photoMap.get(s.id);
          if (nextPhoto !== undefined) {
            const updated = { ...s, photoUrl: nextPhoto };
            updatedStudents.push(updated);
            return updated;
          }
          return s;
        })
      );

      // Build list from current state snapshot if React updater runs asynchronously
      const cloudList = students
        .filter((s) => photoMap.has(s.id))
        .map((s) => ({ ...s, photoUrl: photoMap.get(s.id)! }));

      const payloadToSync = cloudList.length > 0 ? cloudList : updatedStudents;
      if (payloadToSync.length > 0) {
        batchSaveCloudStudents(payloadToSync);
        batchSaveSupabaseStudents(payloadToSync);
      }

      showSuccessToast(`Berhasil memasang foto untuk ${updates.length} siswa!`);
      return updates.length;
    },
    [students]
  );

  const deleteStudent = useCallback((id: string) => {
    setStudents((prev) => prev.filter((s) => s.id !== id));
    deleteCloudStudent(id);
    deleteSupabaseStudent(id);
    showSuccessToast('Data siswa berhasil dihapus.');
  }, []);

  const batchDeleteStudents = useCallback((ids: string[]) => {
    if (ids.length === 0) return 0;
    const idSet = new Set(ids);
    setStudents((prev) => prev.filter((s) => !idSet.has(s.id)));
    ids.forEach((id) => {
      deleteCloudStudent(id);
      deleteSupabaseStudent(id);
    });
    showSuccessToast(`Berhasil menghapus ${ids.length} data siswa.`);
    return ids.length;
  }, []);

  // Class CRUD
  const addClass = useCallback(
    (clsData: Omit<ClassRoom, 'id'>) => {
      const newClass: ClassRoom = {
        ...clsData,
        name: clsData.name.trim(),
        id: `c-${Date.now()}`,
      };
      setClasses((prev) => [...prev, newClass]);
      saveCloudClass(newClass);
      saveSupabaseClass(newClass);

      if (newClass.homeroomTeacherId) {
        const targetTeacher = teachers.find((t) => t.id === newClass.homeroomTeacherId);
        if (targetTeacher && targetTeacher.assignedClass !== newClass.name) {
          const updatedTeacher = { ...targetTeacher, assignedClass: newClass.name };
          setTeachers((prev) =>
            prev.map((t) => (t.id === targetTeacher.id ? updatedTeacher : t))
          );
          saveCloudTeacher(updatedTeacher);
          saveSupabaseTeacher(updatedTeacher);
        }
      }

      showSuccessToast(`Rombel ${newClass.name} berhasil ditambahkan.`);
      return newClass;
    },
    [teachers]
  );

  const updateClass = useCallback(
    (updated: ClassRoom) => {
      const existing = classes.find((c) => c.id === updated.id);
      const oldName = existing?.name;
      const newName = updated.name.trim();
      const normalizedUpdated = { ...updated, name: newName };

      setClasses((prev) => prev.map((c) => (c.id === updated.id ? normalizedUpdated : c)));
      saveCloudClass(normalizedUpdated);
      saveSupabaseClass(normalizedUpdated);

      if (normalizedUpdated.homeroomTeacherId) {
        const targetTeacher = teachers.find(
          (t) => t.id === normalizedUpdated.homeroomTeacherId
        );
        if (targetTeacher && targetTeacher.assignedClass !== newName) {
          const updatedTeacher = { ...targetTeacher, assignedClass: newName };
          setTeachers((prev) =>
            prev.map((t) => (t.id === targetTeacher.id ? updatedTeacher : t))
          );
          saveCloudTeacher(updatedTeacher);
          saveSupabaseTeacher(updatedTeacher);
        }
      }

      if (oldName && oldName !== newName) {
        const affectedStudents = students
          .filter((s) => s.className === oldName)
          .map((s) => ({ ...s, className: newName }));
        if (affectedStudents.length > 0) {
          setStudents((prev) =>
            prev.map((s) => (s.className === oldName ? { ...s, className: newName } : s))
          );
          batchSaveCloudStudents(affectedStudents);
          batchSaveSupabaseStudents(affectedStudents);
        }

        const affectedTeachers = teachers.filter((t) => t.assignedClass === oldName);
        if (affectedTeachers.length > 0) {
          setTeachers((prev) =>
            prev.map((t) =>
              t.assignedClass === oldName ? { ...t, assignedClass: newName } : t
            )
          );
          affectedTeachers.forEach((t) => {
            const nt = { ...t, assignedClass: newName };
            saveCloudTeacher(nt);
            saveSupabaseTeacher(nt);
          });
        }

        const affectedUsers = users.filter((u) => u.assignedClass === oldName);
        if (affectedUsers.length > 0) {
          setUsers((prev) =>
            prev.map((u) =>
              u.assignedClass === oldName ? { ...u, assignedClass: newName } : u
            )
          );
          affectedUsers.forEach((u) => {
            const nu = { ...u, assignedClass: newName };
            saveCloudUser(nu);
            saveSupabaseUser(nu);
          });
        }

        const affectedSchedules = examSchedules
          .filter((ex) => ex.className === oldName)
          .map((ex) => ({ ...ex, className: newName }));
        if (affectedSchedules.length > 0) {
          setExamSchedules((prev) =>
            prev.map((ex) => (ex.className === oldName ? { ...ex, className: newName } : ex))
          );
          batchSaveCloudExamSchedules(affectedSchedules);
          batchSaveSupabaseExamSchedules(affectedSchedules);
        }
      }

      showSuccessToast(`Data rombel ${normalizedUpdated.name} berhasil diperbarui.`);
    },
    [classes, students, teachers, users, examSchedules]
  );

  const deleteClass = useCallback((id: string) => {
    setClasses((prev) => prev.filter((c) => c.id !== id));
    deleteCloudClass(id);
    deleteSupabaseClass(id);
    showSuccessToast('Rombel berhasil dihapus.');
  }, []);

  // Teacher CRUD
  const addTeacher = useCallback(
    (teacherData: Omit<Teacher, 'id'>) => {
      if (teacherData.rfidUid) {
        const cleanTid = teacherData.rfidUid.trim().toLowerCase();
        const dupStudent = students.find((s) => s.rfidUid.toLowerCase() === cleanTid);
        if (dupStudent) {
          showWarningAlert(
            'RFID Sudah Terdaftar',
            `Nomor RFID ${teacherData.rfidUid} sudah digunakan oleh siswa ${dupStudent.name} (${dupStudent.className})!`
          );
          return null as any;
        }
        const dupTeacher = teachers.find((t) => t.rfidUid && t.rfidUid.toLowerCase() === cleanTid);
        if (dupTeacher) {
          showWarningAlert(
            'RFID Sudah Terdaftar',
            `Nomor RFID ${teacherData.rfidUid} sudah digunakan oleh guru ${dupTeacher.name}!`
          );
          return null as any;
        }
      }

      const newTeacher: Teacher = {
        ...teacherData,
        id: `t-${Date.now()}`,
      };
      setTeachers((prev) => [...prev, newTeacher]);
      saveCloudTeacher(newTeacher);
      saveSupabaseTeacher(newTeacher);

      if (newTeacher.assignedClass) {
        const targetClass = classes.find((c) => c.name === newTeacher.assignedClass);
        if (targetClass && targetClass.homeroomTeacherId !== newTeacher.id) {
          const updatedClass = { ...targetClass, homeroomTeacherId: newTeacher.id };
          setClasses((prev) =>
            prev.map((c) => (c.id === targetClass.id ? updatedClass : c))
          );
          saveCloudClass(updatedClass);
          saveSupabaseClass(updatedClass);
        }
      }

      showSuccessToast(`Data guru ${newTeacher.name} berhasil ditambahkan.`);
      return newTeacher;
    },
    [classes, students, teachers]
  );

  const updateTeacher = useCallback(
    (updated: Teacher) => {
      if (updated.rfidUid) {
        const cleanTid = updated.rfidUid.trim().toLowerCase();
        const dupStudent = students.find((s) => s.rfidUid.toLowerCase() === cleanTid);
        if (dupStudent) {
          showWarningAlert(
            'RFID Sudah Terdaftar',
            `Nomor RFID ${updated.rfidUid} sudah digunakan oleh siswa ${dupStudent.name} (${dupStudent.className})!`
          );
          return;
        }
        const dupTeacher = teachers.find(
          (t) => t.id !== updated.id && t.rfidUid && t.rfidUid.toLowerCase() === cleanTid
        );
        if (dupTeacher) {
          showWarningAlert(
            'RFID Sudah Terdaftar',
            `Nomor RFID ${updated.rfidUid} sudah digunakan oleh guru ${dupTeacher.name}!`
          );
          return;
        }
      }

      setTeachers((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
      saveCloudTeacher(updated);
      saveSupabaseTeacher(updated);

      const affectedClasses: ClassRoom[] = [];
      classes.forEach((cls) => {
        if (cls.name === updated.assignedClass && cls.homeroomTeacherId !== updated.id) {
          affectedClasses.push({ ...cls, homeroomTeacherId: updated.id });
        } else if (
          cls.homeroomTeacherId === updated.id &&
          cls.name !== updated.assignedClass
        ) {
          affectedClasses.push({ ...cls, homeroomTeacherId: '' });
        }
      });

      if (affectedClasses.length > 0) {
        const updatedMap = new Map(affectedClasses.map((c) => [c.id, c]));
        setClasses((prev) => prev.map((c) => updatedMap.get(c.id) || c));
        affectedClasses.forEach((c) => {
          saveCloudClass(c);
          saveSupabaseClass(c);
        });
      }

      showSuccessToast(`Data guru ${updated.name} berhasil diperbarui.`);
    },
    [classes, students, teachers]
  );

  const deleteTeacher = useCallback(
    (id: string) => {
      setTeachers((prev) => prev.filter((t) => t.id !== id));
      deleteCloudTeacher(id);
      deleteSupabaseTeacher(id);

      const clearedClasses = classes
        .filter((c) => c.homeroomTeacherId === id)
        .map((c) => ({ ...c, homeroomTeacherId: '' }));
      if (clearedClasses.length > 0) {
        const clearedMap = new Map(clearedClasses.map((c) => [c.id, c]));
        setClasses((prev) => prev.map((c) => clearedMap.get(c.id) || c));
        clearedClasses.forEach((c) => {
          saveCloudClass(c);
          saveSupabaseClass(c);
        });
      }

      showSuccessToast('Wali kelas berhasil dihapus.');
    },
    [classes]
  );

  // User Management (RBAC)
  const addUser = useCallback((userData: UserAccount) => {
    const newUser: UserAccount = {
      ...userData,
      id: userData.id || `u-${Date.now()}`,
    };
    setUsers((prev) => [newUser, ...prev]);
    saveCloudUser(newUser);
    saveSupabaseUser(newUser);
    showSuccessToast(`Akun user [${newUser.username}] berhasil dibuat.`);
    return newUser;
  }, []);

  const updateUser = useCallback((updated: UserAccount) => {
    setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
    saveCloudUser(updated);
    saveSupabaseUser(updated);
    showSuccessToast(`Data akun [${updated.username}] berhasil diperbarui.`);
  }, []);

  const deleteUser = useCallback((id: string) => {
    setUsers((prev) => prev.filter((u) => u.id !== id));
    deleteCloudUser(id);
    deleteSupabaseUser(id);
    showSuccessToast('Akun user berhasil dihapus.');
  }, []);

  const toggleUserStatus = useCallback((id: string) => {
    setUsers((prev) =>
      prev.map((u) => {
        if (u.id === id) {
          const nextStatus = u.status === 'AKTIF' ? 'NONAKTIF' : 'AKTIF';
          const updatedUser = { ...u, status: nextStatus as 'AKTIF' | 'NONAKTIF' };
          saveCloudUser(updatedUser);
          saveSupabaseUser(updatedUser);
          showSuccessToast(`Status akun ${u.username} diubah menjadi ${nextStatus}.`);
          return updatedUser;
        }
        return u;
      })
    );
  }, []);

  const resetUserPassword = useCallback((id: string, newPassword = 'password123') => {
    setUsers((prev) =>
      prev.map((u) => {
        if (u.id === id) {
          const updatedUser = { ...u, password: newPassword };
          saveCloudUser(updatedUser);
          saveSupabaseUser(updatedUser);
          showSuccessToast(`Password user [${u.username}] berhasil direset ke '${newPassword}'.`);
          return updatedUser;
        }
        return u;
      })
    );
  }, []);

  const academicYears = useMemo(() => {
    const list = settings.academicYears && settings.academicYears.length > 0
      ? settings.academicYears
      : ['2024/2025', '2025/2026', '2026/2027'];
    if (settings.activeAcademicYear && !list.includes(settings.activeAcademicYear)) {
      list.push(settings.activeAcademicYear);
    }
    return Array.from(new Set(list)).sort();
  }, [settings.academicYears, settings.activeAcademicYear]);

  const setActiveAcademicYear = useCallback((year: string) => {
    const updated = { ...settings, activeAcademicYear: year };
    setSettings(updated);
    saveCloudSettings(updated);
    saveSupabaseSettings(updated);
    showSuccessToast(`Tahun ajaran aktif diubah ke ${year}.`);
  }, [settings]);

  const addAcademicYear = useCallback((newYear: string) => {
    const clean = newYear.trim();
    if (!clean) return false;
    const currentYears = settings.academicYears || ['2024/2025', '2025/2026', '2026/2027'];
    if (currentYears.includes(clean)) {
      showWarningToast(`Tahun ajaran ${clean} sudah ada.`);
      return false;
    }
    const updatedYears = [...currentYears, clean].sort();
    const updated = { ...settings, academicYears: updatedYears, activeAcademicYear: clean };
    setSettings(updated);
    saveCloudSettings(updated);
    saveSupabaseSettings(updated);
    showSuccessToast(`Tahun ajaran baru ${clean} berhasil ditambahkan dan diaktifkan.`);
    return true;
  }, [settings]);

  const importDataFromPreviousYear = useCallback((sourceYear: string, targetYear: string) => {
    const sourceClasses = classes.filter(c => (c.academicYear || '2026/2027') === sourceYear);
    if (sourceClasses.length === 0) {
      showWarningToast(`Tidak ada data kelas pada tahun ajaran ${sourceYear}.`);
      return false;
    }

    const newClasses: ClassRoom[] = sourceClasses.map((sc, idx) => ({
      id: `cls-imp-${Date.now()}-${idx}-${Math.random().toString(36).substring(2, 5)}`,
      name: sc.name,
      grade: sc.grade,
      academicYear: targetYear,
      homeroomTeacherId: sc.homeroomTeacherId,
    }));

    const sourceClassNames = new Set(sourceClasses.map(c => c.name.toLowerCase()));
    const sourceStudents = students.filter(s => sourceClassNames.has(s.className.toLowerCase()));

    const newStudents: Student[] = sourceStudents.map((ss, idx) => ({
      ...ss,
      id: `st-imp-${Date.now()}-${idx}-${Math.random().toString(36).substring(2, 5)}`,
    }));

    setClasses(prev => [...newClasses, ...prev]);
    if (newStudents.length > 0) {
      setStudents(prev => [...newStudents, ...prev]);
      batchSaveCloudStudents(newStudents);
      batchSaveSupabaseStudents(newStudents);
    }
    newClasses.forEach(c => saveCloudClass(c));
    newClasses.forEach(c => saveSupabaseClass(c));

    const currentYears = settings.academicYears || ['2024/2025', '2025/2026', '2026/2027'];
    const updatedYears = currentYears.includes(targetYear) ? currentYears : [...currentYears, targetYear].sort();
    const updatedSettings = { ...settings, academicYears: updatedYears, activeAcademicYear: targetYear };
    setSettings(updatedSettings);
    saveCloudSettings(updatedSettings);
    saveSupabaseSettings(updatedSettings);

    showSuccessToast(`Berhasil mengimpor ${newClasses.length} kelas dan ${newStudents.length} siswa dari TA ${sourceYear} ke TA ${targetYear}!`);
    return true;
  }, [classes, students, settings]);

  // Settings
  const updateSettings = useCallback((newSettings: SchoolSettings) => {
    setSettings(newSettings);
    saveCloudSettings(newSettings);
    saveSupabaseSettings(newSettings);
    showSuccessToast('Pengaturan sistem berhasil disimpan.');
  }, []);

  const resetAllData = useCallback(() => {
    setSettings(initialSettings);
    setClasses(initialClasses);
    setTeachers(initialTeachers);
    setUsers(initialUsers);
    setStudents(initialStudents);
    setAttendance([]);
    setExamSchedules(initialExamSchedules);
    setExamConfigs(initialExamConfigs);
    setExamInstruments(initialExamInstruments);
    saveCloudSettings(initialSettings);
    saveSupabaseSettings(initialSettings);
    showSuccessToast('Semua data berhasil direset ke pengaturan awal.');
  }, []);

  // ASAS & ASAT Exam Schedules & Configs CRUD
  const addExamSchedule = useCallback((itemData: Omit<ExamScheduleItem, 'id'>) => {
    const newItem: ExamScheduleItem = {
      ...itemData,
      id: `ex-${itemData.examType.toLowerCase()}-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
    };
    setExamSchedules((prev) => [...prev, newItem]);
    saveCloudExamSchedule(newItem);
    saveSupabaseExamSchedule(newItem);
    showSuccessToast(`Jadwal ${newItem.subject} (${newItem.className}) berhasil ditambahkan.`);
    return newItem;
  }, []);

  const updateExamSchedule = useCallback((updated: ExamScheduleItem) => {
    setExamSchedules((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
    saveCloudExamSchedule(updated);
    saveSupabaseExamSchedule(updated);
    showSuccessToast(`Jadwal ${updated.subject} berhasil diperbarui.`);
  }, []);

  const deleteExamSchedule = useCallback((id: string) => {
    setExamSchedules((prev) => prev.filter((item) => item.id !== id));
    deleteCloudExamSchedule(id);
    deleteSupabaseExamSchedule(id);
    showSuccessToast('Jadwal mata pelajaran ujian berhasil dihapus.');
  }, []);

  const copyExamSchedulesToClasses = useCallback(
    (examType: ExamType, sourceClass: string, targetClasses: string[]) => {
      const sourceItems = examSchedules.filter(
        (s) => s.examType === examType && s.className === sourceClass
      );
      if (sourceItems.length === 0 || targetClasses.length === 0) return 0;

      const createdItems: ExamScheduleItem[] = [];
      const ts = Date.now();
      targetClasses.forEach((targetClass, cIdx) => {
        if (targetClass === sourceClass) return;
        sourceItems.forEach((src, sIdx) => {
          createdItems.push({
            ...src,
            id: `ex-${examType.toLowerCase()}-cp-${ts}-${cIdx}-${sIdx}`,
            className: targetClass,
          });
        });
      });

      if (createdItems.length > 0) {
        setExamSchedules((prev) => {
          // Remove existing schedule for those targetClasses & examType to avoid duplicates
          const filtered = prev.filter(
            (item) => !(item.examType === examType && targetClasses.includes(item.className))
          );
          return [...filtered, ...createdItems];
        });
        batchSaveCloudExamSchedules(createdItems);
        batchSaveSupabaseExamSchedules(createdItems);
        showSuccessToast(
          `Berhasil menyalin ${sourceItems.length} jadwal ${examType} ke ${targetClasses.length} kelas!`
        );
      }
      return createdItems.length;
    },
    [examSchedules]
  );

  const updateExamConfig = useCallback(
    (examType: ExamType, config: ExamMetaConfig, silent = false) => {
      setExamConfigs((prev) => ({
        ...prev,
        [examType]: config,
      }));
      saveCloudExamConfig(examType, config);
      saveSupabaseExamConfig(config);
      if (!silent) {
        showSuccessToast(`Pengaturan Kartu & Panitia ${examType} berhasil disimpan.`);
      }
    },
    []
  );

  const updateExamInstrument = useCallback(
    (examType: ExamType, instrument: ExamInstrumentConfig, silent = false) => {
      setExamInstruments((prev) => ({
        ...prev,
        [examType]: instrument,
      }));
      saveCloudExamInstrument(examType, instrument);
      saveSupabaseExamInstrument(instrument);
      if (!silent) {
        showSuccessToast(`Instrumen Pelaksanaan & Kelengkapan ${examType} berhasil disimpan.`);
      }
    },
    []
  );

  const saveGradeKatrolSheet = useCallback(async (sheet: GradeKatrolSheet, silent = false) => {
    setGradeKatrolSheets((prev) => {
      const idx = prev.findIndex((item) => item.id === sheet.id);
      const next = idx >= 0 ? prev.map((item) => (item.id === sheet.id ? sheet : item)) : [sheet, ...prev];
      return [...next].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    });
    try {
      await saveCloudGradeKatrol(sheet);
      if (!silent) {
        showSuccessToast(`Data Katrol Nilai ${sheet.subject} (${sheet.className}) berhasil disimpan.`);
      }
    } catch (err) {
      if (isFirestoreQuotaError(err)) {
        setFirestoreQuotaError(
          'Kuota harian Firestore tercapai. Data Katrol Nilai tersimpan aman di cache perangkat ini.'
        );
      }
      if (!silent) {
        showWarningToast('Disimpan di perangkat lokal; sinkronisasi cloud tertunda.');
      }
    }
  }, []);

  const addAchievement = useCallback((data: Omit<SchoolAchievement, 'id'>) => {
    const newItem: SchoolAchievement = {
      ...data,
      id: `ach-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
    };
    setAchievements((prev) => [newItem, ...prev]);
    saveCloudAchievement(newItem)
      .then(() => {
        showSuccessToast(`Prestasi "${newItem.title}" berhasil ditambahkan & disinkronkan.`);
      })
      .catch(() => {
        showWarningToast('Prestasi tersimpan lokal; sinkronisasi cloud tertunda.');
      });
    return newItem;
  }, []);

  const updateAchievement = useCallback((updated: SchoolAchievement) => {
    setAchievements((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
    saveCloudAchievement(updated)
      .then(() => {
        showSuccessToast(`Data prestasi berhasil diperbarui & disinkronkan.`);
      })
      .catch(() => {
        showWarningToast('Prestasi tersimpan lokal; sinkronisasi cloud tertunda.');
      });
  }, []);

  const deleteAchievement = useCallback((id: string) => {
    setAchievements((prev) => prev.filter((item) => item.id !== id));
    deleteCloudAchievement(id)
      .then(() => {
        showSuccessToast(`Data prestasi berhasil dihapus.`);
      })
      .catch(() => {
        showWarningToast('Data lokal dihapus; penghapusan cloud tertunda.');
      });
  }, []);

  const deleteGradeKatrolSheet = useCallback(async (id: string) => {
    setGradeKatrolSheets((prev) => prev.filter((item) => item.id !== id));
    try {
      await deleteCloudGradeKatrol(id);
      showSuccessToast('Data Katrol Nilai berhasil dihapus.');
    } catch {
      showWarningToast('Data lokal dihapus; penghapusan cloud tertunda.');
    }
  }, []);

  // EDM & PKKM Actions
  const saveEdmDocument = useCallback((docItem: EdmDocument, silent = false) => {
    const updatedDoc: EdmDocument = { ...docItem, updatedAt: Date.now() };
    setEdmDocuments((prev) => ({
      ...prev,
      [docItem.academicYear]: updatedDoc,
    }));
    saveCloudEdmDocument(updatedDoc)
      .then(() => {
        if (!silent) {
          showSuccessToast(`Data EDM Tahun Ajaran ${docItem.academicYear} berhasil disimpan ke Cloud.`);
        }
      })
      .catch(() => {
        if (!silent) {
          showWarningToast('Data EDM tersimpan lokal; sinkronisasi cloud tertunda.');
        }
      });
  }, []);

  const resetEdmDocument = useCallback(
    (academicYear: string) => {
      const fresh = createDefaultEdmDocument(academicYear, {
        schoolName: settings.schoolName,
        headmasterName: settings.headmaster,
        headmasterNip: settings.headmasterNip,
      });
      setEdmDocuments((prev) => ({
        ...prev,
        [academicYear]: fresh,
      }));
      saveCloudEdmDocument(fresh).catch((err) => {
        console.warn('[Firestore] EDM reset push warning:', err);
      });
      showSuccessToast(`Instrumen EDM Tahun Ajaran ${academicYear} dikembalikan ke standar awal.`);
      return fresh;
    },
    [settings.schoolName, settings.headmaster, settings.headmasterNip]
  );

  const copyEdmFromYear = useCallback(
    (sourceYear: string, targetYear: string) => {
      const source = edmDocuments[sourceYear];
      if (!source) {
        showWarningToast(`Belum ada data EDM tersimpan pada Tahun Ajaran ${sourceYear}.`);
        return false;
      }
      const cloned: EdmDocument = {
        ...source,
        id: `edm-${targetYear}`,
        academicYear: targetYear,
        assessmentDate: new Date().toISOString().split('T')[0],
        items: source.items.map((item, idx) => ({
          ...item,
          id: `edm-item-${targetYear}-${idx + 1}`,
          evidenceList: [...item.evidenceList],
          selectedEvidences: [...item.selectedEvidences],
          documentDraft: item.documentDraft ? { ...item.documentDraft } : undefined,
        })),
        updatedAt: Date.now(),
      };
      setEdmDocuments((prev) => ({
        ...prev,
        [targetYear]: cloned,
      }));
      saveCloudEdmDocument(cloned).catch((err) => {
        console.warn('[Firestore] EDM copy push warning:', err);
      });
      showSuccessToast(`Data EDM berhasil disalin dari TA ${sourceYear} ke TA ${targetYear}.`);
      return true;
    },
    [edmDocuments]
  );

  const savePkkmDocument = useCallback((docItem: PkkmDocument, silent = false) => {
    const updatedDoc: PkkmDocument = { ...docItem, updatedAt: Date.now() };
    setPkkmDocuments((prev) => ({
      ...prev,
      [docItem.academicYear]: updatedDoc,
    }));
    saveCloudPkkmDocument(updatedDoc)
      .then(() => {
        if (!silent) {
          showSuccessToast(`Data PKKM Tahun Ajaran ${docItem.academicYear} berhasil disimpan ke Cloud.`);
        }
      })
      .catch(() => {
        if (!silent) {
          showWarningToast('Data PKKM tersimpan lokal; sinkronisasi cloud tertunda.');
        }
      });
  }, []);

  const resetPkkmDocument = useCallback(
    (academicYear: string) => {
      const fresh = createDefaultPkkmDocument(academicYear, {
        headmasterName: settings.headmaster,
        headmasterNip: settings.headmasterNip,
        schoolName: settings.schoolName,
      });
      setPkkmDocuments((prev) => ({
        ...prev,
        [academicYear]: fresh,
      }));
      saveCloudPkkmDocument(fresh).catch((err) => {
        console.warn('[Firestore] PKKM reset push warning:', err);
      });
      showSuccessToast(`Instrumen PKKM Tahun Ajaran ${academicYear} dikembalikan ke standar awal.`);
      return fresh;
    },
    [settings.headmaster, settings.headmasterNip, settings.schoolName]
  );

  const copyPkkmFromYear = useCallback(
    (sourceYear: string, targetYear: string) => {
      const source = pkkmDocuments[sourceYear];
      if (!source) {
        showWarningToast(`Belum ada data PKKM tersimpan pada Tahun Ajaran ${sourceYear}.`);
        return false;
      }
      const cloned: PkkmDocument = {
        ...source,
        id: `pkkm-${targetYear}`,
        academicYear: targetYear,
        assessmentDate: new Date().toISOString().split('T')[0],
        items: source.items.map((item, idx) => ({
          ...item,
          id: `pkkm-item-${targetYear}-${idx + 1}`,
          expectedEvidence: [...item.expectedEvidence],
          checkedEvidences: [...item.checkedEvidences],
          documentDraft: item.documentDraft ? { ...item.documentDraft } : undefined,
        })),
        updatedAt: Date.now(),
      };
      setPkkmDocuments((prev) => ({
        ...prev,
        [targetYear]: cloned,
      }));
      saveCloudPkkmDocument(cloned).catch((err) => {
        console.warn('[Firestore] PKKM copy push warning:', err);
      });
      showSuccessToast(`Data PKKM berhasil disalin dari TA ${sourceYear} ke TA ${targetYear}.`);
      return true;
    },
    [pkkmDocuments]
  );

  return (
    <AppContext.Provider
      value={{
        viewMode,
        setViewMode,
        currentUser,
        isAdminLoggedIn,
        isGuru,
        isAdmin,
        login,
        loginAdmin,
        logout,
        logoutAdmin,
        isLoginModalOpen,
        setIsLoginModalOpen,
        activeTab,
        setActiveTab,
        isCloudConnected,
        isSyncing,
        cloudProvider,
        firestoreQuotaError,
        dismissFirestoreQuotaError,
        retryFirestoreSync,
        syncWithCloud,
        updateSupabaseConfig,
        students: sortedStudents,
        classes: sortedClasses,
        teachers,
        users,
        attendance,
        todayTeacherAttendance,
        settings,
        accessibleStudents,
        accessibleAttendance,
        accessibleClasses,
        scanMode,
        setScanMode,
        lastScanned,
        currentScanResult,
        clearScanResult,
        currentTimeString,
        currentDateString,
        formattedIndonesianDate,
        isMobileNavOpen,
        setIsMobileNavOpen,
        processRfidScan,
        addManualAttendance,
        addManualTeacherAttendance,
        updateAttendanceRecord,
        upsertAttendanceForDate,
        batchUpsertAttendanceForDate,
        batchUpdateAttendanceStatus,
        batchUpdateAttendanceRecords,
        deleteAttendanceRecord,
        batchDeleteAttendanceRecords,
        addStudent,
        batchImportStudents,
        batchUpdateStudentPhotos,
        updateStudent,
        deleteStudent,
        batchDeleteStudents,
        addClass,
        updateClass,
        deleteClass,
        addTeacher,
        updateTeacher,
        deleteTeacher,
        addUser,
        updateUser,
        deleteUser,
        toggleUserStatus,
        resetUserPassword,
        updateSettings,
        resetAllData,
        activeAcademicYear: settings.activeAcademicYear || '2026/2027',
        academicYears,
        setActiveAcademicYear,
        addAcademicYear,
        importDataFromPreviousYear,
        examSchedules,
        accessibleExamSchedules,
        examConfigs,
        examInstruments,
        addExamSchedule,
        updateExamSchedule,
        deleteExamSchedule,
        copyExamSchedulesToClasses,
        updateExamConfig,
        updateExamInstrument,
        gradeKatrolSheets,
        accessibleGradeKatrolSheets,
        saveGradeKatrolSheet,
        deleteGradeKatrolSheet,
        achievements,
        addAchievement,
        updateAchievement,
        deleteAchievement,
        edmDocuments,
        saveEdmDocument,
        resetEdmDocument,
        copyEdmFromYear,
        pkkmDocuments,
        savePkkmDocument,
        resetPkkmDocument,
        copyPkkmFromYear,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
};
