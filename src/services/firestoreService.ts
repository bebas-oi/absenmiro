import {
  collection,
  doc,
  getDocs,
  getDoc,
  getDocFromServer,
  setDoc,
  deleteDoc,
  onSnapshot,
  runTransaction,
  writeBatch,
  query,
  orderBy,
  limit,
  where,
  Unsubscribe,
} from 'firebase/firestore';
import { db, auth } from '../lib/firebase';
import {
  AttendanceRecord,
  BerkasFolder,
  ClassRoom,
  EdmDocument,
  EkstrakurikulerWorkspace,
  ExamInstrumentConfig,
  ExamMetaConfig,
  ExamScheduleItem,
  ExamType,
  GradeKatrolSheet,
  LetterAgendaConfig,
  LetterAgendaEntry,
  MadrasahBerkas,
  NotaDocument,
  PkkmDocument,
  RombelBoardRecord,
  RombelScheduleRecord,
  RombelWorkspaceItem,
  SchoolAchievement,
  SchoolLetter,
  SchoolSettings,
  SharedSchoolAssets,
  StrukReceipt,
  Student,
  TahfidzConfig,
  TahfidzStudentRecord,
  Teacher,
  TeacherAttendanceRecord,
  TeacherHolidayEntry,
} from '../types';
import { UserAccount } from '../data/initialData';

// Collection references
const SETTINGS_COLLECTION = 'settings';
const CLASSES_COLLECTION = 'classes';
const TEACHERS_COLLECTION = 'teachers';
const USERS_COLLECTION = 'users';
const STUDENTS_COLLECTION = 'students';
const ATTENDANCE_COLLECTION = 'attendance';
const EXAM_SCHEDULES_COLLECTION = 'exam_schedules';
const EXAM_CONFIGS_COLLECTION = 'exam_configs';
const EXAM_INSTRUMENTS_COLLECTION = 'exam_instruments';
const GRADE_KATROL_COLLECTION = 'grade_katrol';
const MADRASAH_FILES_COLLECTION = 'madrasah_files';
const MADRASAH_FOLDERS_COLLECTION = 'madrasah_folders';
const TAHFIDZ_RECORDS_COLLECTION = 'tahfidz_records';
const TAHFIDZ_CONFIGS_COLLECTION = 'tahfidz_configs';
const SCHOOL_ASSETS_COLLECTION = 'school_assets';
const SCHOOL_LETTERS_COLLECTION = 'school_letters';
const STRUK_RECEIPTS_COLLECTION = 'struk_receipts';
const NOTA_DOCUMENTS_COLLECTION = 'nota_documents';
const ACHIEVEMENTS_COLLECTION = 'achievements';
const EDM_DOCUMENTS_COLLECTION = 'edm_documents';
const PKKM_DOCUMENTS_COLLECTION = 'pkkm_documents';
const ROMBEL_SCHEDULES_COLLECTION = 'rombel_schedules';
const ROMBEL_ITEMS_COLLECTION = 'rombel_items';
const ROMBEL_BOARDS_COLLECTION = 'rombel_boards';
const TEACHER_ATTENDANCE_COLLECTION = 'teacher_attendance';
const EKSTRA_WORKSPACES_COLLECTION = 'ekstrakurikuler_workspaces';
const LETTER_AGENDA_COLLECTION = 'letter_agenda';
const LETTER_AGENDA_CONFIGS_COLLECTION = 'letter_agenda_configs';

function sanitizeFirestoreDocId(rawId: string, fallback = 'doc'): string {
  const cleaned = (rawId || fallback).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  return cleaned || fallback;
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function isFirestoreQuotaError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error ?? '');
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code ?? '')
      : '';
  const lower = `${code} ${msg}`.toLowerCase();
  return (
    lower.includes('resource-exhausted') ||
    lower.includes('quota limit exceeded') ||
    lower.includes('quota exceeded') ||
    lower.includes('free daily')
  );
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const rawMessage = error instanceof Error ? error.message : String(error);
  const errInfo: FirestoreErrorInfo = {
    error: rawMessage,
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  if (isFirestoreQuotaError(error)) {
    console.warn(`[Firestore Quota Notice] ${operationType} (${path}): ${rawMessage}`);
    throw new Error(JSON.stringify(errInfo));
  }
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testFirestoreConnection(): Promise<void> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    console.warn('[Firestore] Browser offline, menggunakan mode lokal sementara.');
    return;
  }
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      await new Promise((resolve) => setTimeout(resolve, 1200));
      try {
        await getDocFromServer(doc(db, 'test', 'connection'));
      } catch (retryError) {
        if (
          retryError instanceof Error &&
          retryError.message.includes('the client is offline') &&
          (typeof navigator === 'undefined' || navigator.onLine !== false)
        ) {
          console.error('Please check your Firebase configuration.');
        }
      }
    }
  }
}

// Recursively remove undefined fields so Firestore setDoc / writeBatch.set never fails
function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefined(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const clean: Record<string, unknown> = {};
    Object.entries(value as Record<string, unknown>).forEach(([k, v]) => {
      if (v !== undefined) {
        clean[k] = stripUndefined(v);
      }
    });
    return clean as T;
  }
  return value;
}

// ==========================================
// SETTINGS
// ==========================================
export async function fetchCloudSettings(): Promise<SchoolSettings | null> {
  try {
    const docRef = doc(db, SETTINGS_COLLECTION, 'general');
    const snap = await getDoc(docRef);
    if (snap.exists()) {
      return snap.data() as SchoolSettings;
    }
    return null;
  } catch (err) {
    console.warn('[Firestore] Failed to fetch settings:', err);
    return null;
  }
}

export function subscribeCloudSettings(
  callback: (settings: SchoolSettings) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const docRef = doc(db, SETTINGS_COLLECTION, 'general');
  return onSnapshot(
    docRef,
    (snap) => {
      if (snap.exists()) {
        callback(snap.data() as SchoolSettings);
      }
    },
    (err) => {
      console.warn('[Firestore] Settings subscription notice:', err);
      onError?.(err);
    }
  );
}

export async function saveCloudSettings(settings: SchoolSettings): Promise<void> {
  try {
    const docRef = doc(db, SETTINGS_COLLECTION, 'general');
    await setDoc(docRef, stripUndefined(settings), { merge: true });
  } catch (err) {
    console.error('[Firestore] Error saving settings:', err);
  }
}

// ==========================================
// CLASSES
// ==========================================
export function subscribeCloudClasses(
  callback: (classes: ClassRoom[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const colRef = query(collection(db, CLASSES_COLLECTION), limit(100));
  return onSnapshot(
    colRef,
    (snapshot) => {
      if (snapshot.metadata.fromCache && snapshot.empty) return;
      const items: ClassRoom[] = [];
      snapshot.forEach((d) => {
        items.push({ id: d.id, ...(d.data() as Omit<ClassRoom, 'id'>) });
      });
      callback(items);
    },
    (err) => {
      console.warn('[Firestore] Classes subscription notice:', err);
      onError?.(err);
    }
  );
}

export async function saveCloudClass(cls: ClassRoom): Promise<void> {
  try {
    const docRef = doc(db, CLASSES_COLLECTION, cls.id);
    await setDoc(docRef, stripUndefined(cls), { merge: true });
  } catch (err) {
    console.error('[Firestore] Error saving class:', err);
  }
}

export async function deleteCloudClass(id: string): Promise<void> {
  try {
    const docRef = doc(db, CLASSES_COLLECTION, id);
    await deleteDoc(docRef);
  } catch (err) {
    console.error('[Firestore] Error deleting class:', err);
  }
}

// ==========================================
// TEACHERS
// ==========================================
export function subscribeCloudTeachers(
  callback: (teachers: Teacher[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const colRef = query(collection(db, TEACHERS_COLLECTION), limit(150));
  return onSnapshot(
    colRef,
    (snapshot) => {
      if (snapshot.metadata.fromCache && snapshot.empty) return;
      const items: Teacher[] = [];
      snapshot.forEach((d) => {
        items.push({ id: d.id, ...(d.data() as Omit<Teacher, 'id'>) });
      });
      callback(items);
    },
    (err) => {
      console.warn('[Firestore] Teachers subscription notice:', err);
      onError?.(err);
    }
  );
}

export async function saveCloudTeacher(teacher: Teacher): Promise<void> {
  try {
    const docRef = doc(db, TEACHERS_COLLECTION, teacher.id);
    await setDoc(docRef, stripUndefined(teacher), { merge: true });
  } catch (err) {
    console.error('[Firestore] Error saving teacher:', err);
  }
}

export async function deleteCloudTeacher(id: string): Promise<void> {
  try {
    const docRef = doc(db, TEACHERS_COLLECTION, id);
    await deleteDoc(docRef);
  } catch (err) {
    console.error('[Firestore] Error deleting teacher:', err);
  }
}

// ==========================================
// USERS (RBAC)
// ==========================================
export function subscribeCloudUsers(
  callback: (users: UserAccount[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const colRef = query(collection(db, USERS_COLLECTION), limit(150));
  return onSnapshot(
    colRef,
    (snapshot) => {
      if (snapshot.metadata.fromCache && snapshot.empty) return;
      const items: UserAccount[] = [];
      snapshot.forEach((d) => {
        items.push({ id: d.id, ...(d.data() as Omit<UserAccount, 'id'>) });
      });
      callback(items);
    },
    (err) => {
      console.warn('[Firestore] Users subscription notice:', err);
      onError?.(err);
    }
  );
}

export async function saveCloudUser(user: UserAccount): Promise<void> {
  try {
    const docRef = doc(db, USERS_COLLECTION, user.id);
    await setDoc(docRef, stripUndefined(user), { merge: true });
  } catch (err) {
    console.error('[Firestore] Error saving user:', err);
  }
}

export async function deleteCloudUser(id: string): Promise<void> {
  try {
    const docRef = doc(db, USERS_COLLECTION, id);
    await deleteDoc(docRef);
  } catch (err) {
    console.error('[Firestore] Error deleting user:', err);
  }
}

// ==========================================
// STUDENTS
// ==========================================
export function subscribeCloudStudents(
  callback: (students: Student[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const colRef = query(collection(db, STUDENTS_COLLECTION), limit(1000));
  return onSnapshot(
    colRef,
    (snapshot) => {
      if (snapshot.metadata.fromCache && snapshot.empty) return;
      const items: Student[] = [];
      snapshot.forEach((d) => {
        items.push({ id: d.id, ...(d.data() as Omit<Student, 'id'>) });
      });
      callback(items);
    },
    (err) => {
      console.warn('[Firestore] Students subscription notice:', err);
      onError?.(err);
    }
  );
}

export async function saveCloudStudent(student: Student): Promise<void> {
  try {
    const docRef = doc(db, STUDENTS_COLLECTION, student.id);
    await setDoc(docRef, stripUndefined(student), { merge: true });
  } catch (err) {
    console.error('[Firestore] Error saving student:', err);
  }
}

export async function batchSaveCloudStudents(students: Student[]): Promise<void> {
  try {
    const batch = writeBatch(db);
    students.forEach((student) => {
      const docRef = doc(db, STUDENTS_COLLECTION, student.id);
      batch.set(docRef, stripUndefined(student), { merge: true });
    });
    await batch.commit();
  } catch (err) {
    console.error('[Firestore] Error batch saving students:', err);
  }
}

export async function deleteCloudStudent(id: string): Promise<void> {
  try {
    const docRef = doc(db, STUDENTS_COLLECTION, id);
    await deleteDoc(docRef);
  } catch (err) {
    console.error('[Firestore] Error deleting student:', err);
  }
}

// ==========================================
// ATTENDANCE
// ==========================================
export function subscribeCloudAttendance(
  callback: (records: AttendanceRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = query(collection(db, ATTENDANCE_COLLECTION), orderBy('timestamp', 'desc'), limit(500));
  return onSnapshot(
    q,
    (snapshot) => {
      if (snapshot.metadata.fromCache && snapshot.empty) return;
      const items: AttendanceRecord[] = [];
      snapshot.forEach((d) => {
        items.push({ id: d.id, ...(d.data() as Omit<AttendanceRecord, 'id'>) });
      });
      callback(items);
    },
    (err) => {
      console.warn('[Firestore] Attendance subscription notice:', err);
      onError?.(err);
    }
  );
}

export async function fetchCloudAttendanceByRange(
  startDate: string,
  endDate: string
): Promise<AttendanceRecord[]> {
  const cleanStart = (startDate || '').trim();
  const cleanEnd = (endDate || '').trim();
  if (!cleanStart || !cleanEnd) return [];

  try {
      const items: AttendanceRecord[] = [];
const seenIds = new Set<string>();
const startMs = Date.parse(cleanStart + 'T00:00:00Z');
const endMs = Date.parse(cleanEnd + 'T00:00:00Z');
const chunkMs = 7 * 24 * 60 * 60 * 1000;
for (let cur = startMs; cur <= endMs; cur += chunkMs) {
const chunkStart = new Date(cur).toISOString().slice(0, 10);
const chunkEnd = new Date(Math.min(cur + chunkMs - 86400000, endMs)).toISOString().slice(0, 10);
let lastError: unknown = null;
let loaded = false;
for (let attempt = 0; attempt < 3 && !loaded; attempt++) {
try {
const q = query(collection(db, ATTENDANCE_COLLECTION), where('date', '>=', chunkStart), where('date', '<=', chunkEnd));
const snap = await getDocs(q);
snap.forEach((d) => {
if (!seenIds.has(d.id)) {
seenIds.add(d.id);
items.push({ id: d.id, ...(d.data() as Omit<AttendanceRecord, 'id'>) });
}
});
loaded = true;
} catch (chunkError) {
lastError = chunkError;
if (attempt < 2) await new Promise((resolve) => setTimeout(resolve, 800 * (attempt + 1)));
}
}
if (!loaded) throw lastError;
    }
    items.sort((a, b) => {
      if (a.date !== b.date) return b.date.localeCompare(a.date);
      return (a.studentName || '').localeCompare(b.studentName || '', 'id', {
        sensitivity: 'base',
      });
    });
    return items;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, ATTENDANCE_COLLECTION);
  }
}

export async function saveCloudAttendance(record: AttendanceRecord): Promise<void> {
  try {
    const docRef = doc(db, ATTENDANCE_COLLECTION, record.id);
    await setDoc(docRef, stripUndefined(record));
  } catch (err) {
    console.error('[Firestore] Error saving attendance record:', err);
  }
}

export async function batchSaveCloudAttendance(records: AttendanceRecord[]): Promise<void> {
  if (!Array.isArray(records) || records.length === 0) return;
  const CHUNK_SIZE = 450;
  try {
    for (let i = 0; i < records.length; i += CHUNK_SIZE) {
      const chunk = records.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      chunk.forEach((rec) => {
        const docRef = doc(db, ATTENDANCE_COLLECTION, rec.id);
        batch.set(docRef, stripUndefined(rec));
      });
      await batch.commit();
    }
  } catch (err) {
    console.error('[Firestore] Error batch saving attendance records:', err);
  }
}

export async function deleteCloudAttendance(id: string): Promise<void> {
  try {
    const docRef = doc(db, ATTENDANCE_COLLECTION, id);
    await deleteDoc(docRef);
  } catch (err) {
    console.error('[Firestore] Error deleting attendance record:', err);
  }
}

export async function batchDeleteCloudAttendance(ids: string[]): Promise<void> {
  if (!Array.isArray(ids) || ids.length === 0) return;
  const CHUNK_SIZE = 450;
  try {
    for (let i = 0; i < ids.length; i += CHUNK_SIZE) {
      const chunk = ids.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      chunk.forEach((id) => {
        batch.delete(doc(db, ATTENDANCE_COLLECTION, id));
      });
      await batch.commit();
    }
  } catch (err) {
    console.error('[Firestore] Error batch deleting attendance records:', err);
  }
}

// ==========================================
// EXAM SCHEDULES & CONFIGS (ASAS / ASAT)
// ==========================================
export function subscribeCloudExamSchedules(
  callback: (items: ExamScheduleItem[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const colRef = query(collection(db, EXAM_SCHEDULES_COLLECTION), limit(300));
  return onSnapshot(
    colRef,
    (snapshot) => {
      if (snapshot.metadata.fromCache && snapshot.empty) return;
      const items: ExamScheduleItem[] = [];
      snapshot.forEach((d) => {
        items.push({ id: d.id, ...(d.data() as Omit<ExamScheduleItem, 'id'>) });
      });
      callback(items);
    },
    (err) => {
      console.warn('[Firestore] Exam schedules subscription notice:', err);
      onError?.(err);
    }
  );
}

export async function saveCloudExamSchedule(item: ExamScheduleItem): Promise<void> {
  try {
    const docRef = doc(db, EXAM_SCHEDULES_COLLECTION, item.id);
    await setDoc(docRef, stripUndefined(item), { merge: true });
  } catch (err) {
    console.error('[Firestore] Error saving exam schedule:', err);
  }
}

export async function batchSaveCloudExamSchedules(items: ExamScheduleItem[]): Promise<void> {
  try {
    const batch = writeBatch(db);
    items.forEach((item) => {
      batch.set(doc(db, EXAM_SCHEDULES_COLLECTION, item.id), stripUndefined(item), { merge: true });
    });
    await batch.commit();
  } catch (err) {
    console.error('[Firestore] Error batch saving exam schedules:', err);
  }
}

export async function deleteCloudExamSchedule(id: string): Promise<void> {
  try {
    const docRef = doc(db, EXAM_SCHEDULES_COLLECTION, id);
    await deleteDoc(docRef);
  } catch (err) {
    console.error('[Firestore] Error deleting exam schedule:', err);
  }
}

export async function fetchCloudExamConfigs(): Promise<Partial<Record<ExamType, ExamMetaConfig>> | null> {
  try {
    const snap = await getDocs(collection(db, EXAM_CONFIGS_COLLECTION));
    if (snap.empty) return null;
    const result: Partial<Record<ExamType, ExamMetaConfig>> = {};
    snap.forEach((d) => {
      const data = d.data() as ExamMetaConfig;
      if (data.examType) {
        result[data.examType] = data;
      }
    });
    return result;
  } catch (err) {
    console.warn('[Firestore] Failed to fetch exam configs:', err);
    return null;
  }
}

export async function saveCloudExamConfig(examType: ExamType, config: ExamMetaConfig): Promise<void> {
  try {
    const docRef = doc(db, EXAM_CONFIGS_COLLECTION, examType);
    await setDoc(docRef, stripUndefined(config), { merge: true });
  } catch (err) {
    console.error('[Firestore] Error saving exam config:', err);
  }
}

export async function fetchCloudExamInstruments(): Promise<Partial<Record<ExamType, ExamInstrumentConfig>> | null> {
  try {
    const snap = await getDocs(collection(db, EXAM_INSTRUMENTS_COLLECTION));
    if (snap.empty) return null;
    const result: Partial<Record<ExamType, ExamInstrumentConfig>> = {};
    snap.forEach((d) => {
      const data = d.data() as ExamInstrumentConfig;
      if (data.examType) {
        result[data.examType] = data;
      }
    });
    return result;
  } catch (err) {
    console.warn('[Firestore] Failed to fetch exam instruments:', err);
    return null;
  }
}

export function subscribeCloudExamConfigs(
  callback: (configs: Partial<Record<ExamType, ExamMetaConfig>>) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    query(collection(db, EXAM_CONFIGS_COLLECTION), limit(20)),
    (snap) => {
      if (snap.metadata.fromCache && snap.empty) return;
      const result: Partial<Record<ExamType, ExamMetaConfig>> = {};
      snap.forEach((d) => {
        const data = d.data() as ExamMetaConfig;
        if (data.examType) {
          result[data.examType] = data;
        }
      });
      callback(result);
    },
    (err) => {
      console.warn('[Firestore] Exam configs subscription notice:', err);
      onError?.(err);
    }
  );
}

export function subscribeCloudExamInstruments(
  callback: (instruments: Partial<Record<ExamType, ExamInstrumentConfig>>) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    query(collection(db, EXAM_INSTRUMENTS_COLLECTION), limit(20)),
    (snap) => {
      if (snap.metadata.fromCache && snap.empty) return;
      const result: Partial<Record<ExamType, ExamInstrumentConfig>> = {};
      snap.forEach((d) => {
        const data = d.data() as ExamInstrumentConfig;
        if (data.examType) {
          result[data.examType] = data;
        }
      });
      callback(result);
    },
    (err) => {
      console.warn('[Firestore] Exam instruments subscription notice:', err);
      onError?.(err);
    }
  );
}

export async function saveCloudExamInstrument(
  examType: ExamType,
  instrument: ExamInstrumentConfig
): Promise<void> {
  try {
    const docRef = doc(db, EXAM_INSTRUMENTS_COLLECTION, examType);
    await setDoc(docRef, stripUndefined(instrument), { merge: true });
  } catch (err) {
    console.error('[Firestore] Error saving exam instrument:', err);
  }
}

// ==========================================
// GRADE KATROL (KATROL NILAI)
// ==========================================
function normalizeGradeKatrolSheet(
  docId: string,
  raw: Record<string, unknown>
): GradeKatrolSheet {
  return {
    ...(raw as unknown as GradeKatrolSheet),
    id: typeof raw.id === 'string' && raw.id ? raw.id : docId,
    className: typeof raw.className === 'string' ? raw.className : '',
    subject: typeof raw.subject === 'string' ? raw.subject : '',
    assessmentType:
      typeof raw.assessmentType === 'string' && raw.assessmentType
        ? raw.assessmentType
        : 'Nilai SAS',
    topicLabel: typeof raw.topicLabel === 'string' ? raw.topicLabel : '',
    semester: typeof raw.semester === 'string' && raw.semester ? raw.semester : 'Ganjil',
    academicYear:
      typeof raw.academicYear === 'string' && raw.academicYear ? raw.academicYear : '2026/2027',
    kkm: typeof raw.kkm === 'number' && !Number.isNaN(raw.kkm) ? raw.kkm : 75,
    method: (raw.method as GradeKatrolSheet['method']) || 'linear',
    targetMin: typeof raw.targetMin === 'number' ? raw.targetMin : 75,
    targetMax: typeof raw.targetMax === 'number' ? raw.targetMax : 96,
    addPoints: typeof raw.addPoints === 'number' ? raw.addPoints : 0,
    boostPercent: typeof raw.boostPercent === 'number' ? raw.boostPercent : 0,
    roundDigits:
      raw.roundDigits === 1 || raw.roundDigits === 2 ? raw.roundDigits : 0,
    neverLowerThanRaw:
      typeof raw.neverLowerThanRaw === 'boolean' ? raw.neverLowerThanRaw : true,
    teacherName: typeof raw.teacherName === 'string' ? raw.teacherName : '-',
    teacherNip: typeof raw.teacherNip === 'string' ? raw.teacherNip : '',
    printDate: typeof raw.printDate === 'string' ? raw.printDate : '',
    entries: Array.isArray(raw.entries) ? raw.entries : [],
    updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : 0,
  };
}

export function subscribeCloudGradeKatrol(
  callback: (sheets: GradeKatrolSheet[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const colRef = query(collection(db, GRADE_KATROL_COLLECTION), limit(250));
  return onSnapshot(
    colRef,
    (snapshot) => {
      if (snapshot.metadata.fromCache && snapshot.empty) return;
      const items: GradeKatrolSheet[] = [];
      snapshot.forEach((d) => {
        const raw = (d.data() || {}) as Record<string, unknown>;
        items.push(normalizeGradeKatrolSheet(d.id, raw));
      });
      items.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
      callback(items);
    },
    (err) => {
      if (isFirestoreQuotaError(err)) {
        console.warn('[Firestore] GradeKatrol subscription quota notice:', err.message);
      } else {
        console.warn('[Firestore] GradeKatrol subscription notice:', err.message);
      }
      onError?.(err);
    }
  );
}

export async function saveCloudGradeKatrol(sheet: GradeKatrolSheet): Promise<void> {
  const safeId = sanitizeFirestoreDocId(sheet.id, `katrol_${Date.now()}`);
  const path = `${GRADE_KATROL_COLLECTION}/${safeId}`;
  const normalized: GradeKatrolSheet = {
    ...sheet,
    id: safeId,
    className: String(sheet.className || ''),
    subject: String(sheet.subject || ''),
    kkm: typeof sheet.kkm === 'number' && !Number.isNaN(sheet.kkm) ? sheet.kkm : 75,
    entries: Array.isArray(sheet.entries) ? sheet.entries : [],
    updatedAt: sheet.updatedAt || Date.now(),
  };
  try {
    const docRef = doc(db, GRADE_KATROL_COLLECTION, safeId);
    await setDoc(docRef, stripUndefined(normalized));
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteCloudGradeKatrol(id: string): Promise<void> {
  const safeId = sanitizeFirestoreDocId(id, 'katrol');
  const path = `${GRADE_KATROL_COLLECTION}/${safeId}`;
  try {
    const docRef = doc(db, GRADE_KATROL_COLLECTION, safeId);
    await deleteDoc(docRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ==========================================
// MADRASAH FILES (BERKAS ARSIP)
// ==========================================
export function subscribeCloudBerkas(
  callback: (files: MadrasahBerkas[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = query(
    collection(db, MADRASAH_FILES_COLLECTION),
    orderBy('uploadedAt', 'desc'),
    limit(250)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      if (snapshot.metadata.fromCache && snapshot.empty) return;
      const items: MadrasahBerkas[] = [];
      snapshot.forEach((d) => {
        items.push({ ...(d.data() as MadrasahBerkas), id: d.id });
      });
      callback(items);
    },
    (err) => {
      console.warn('[Firestore] MadrasahBerkas subscription notice:', err.message);
      onError?.(err);
    }
  );
}

function sanitizeMadrasahBerkas(
  berkas: MadrasahBerkas,
  chunkCountOverride?: number
): MadrasahBerkas {
  const chunkCount =
    typeof chunkCountOverride === 'number' ? chunkCountOverride : berkas.cloudChunkCount;
  const hasBlob =
    typeof chunkCountOverride === 'number' ? chunkCountOverride > 0 : berkas.hasCloudBlob;
  const cleanFolderId =
    typeof berkas.folderId === 'string' && berkas.folderId.trim() !== ''
      ? berkas.folderId.trim().slice(0, 128)
      : undefined;

  return {
    id: berkas.id,
    title: berkas.title.slice(0, 200),
    category: berkas.category,
    ...(cleanFolderId ? { folderId: cleanFolderId } : {}),
    academicYear: berkas.academicYear.slice(0, 32),
    fileName: berkas.fileName.slice(0, 260),
    mimeType: berkas.mimeType.slice(0, 160),
    fileKind: berkas.fileKind,
    fileSize: berkas.fileSize,
    ...(berkas.notes ? { notes: berkas.notes.slice(0, 1000) } : {}),
    uploadedBy: berkas.uploadedBy.slice(0, 120),
    uploadedAt: berkas.uploadedAt,
    updatedAt: berkas.updatedAt,
    ...(typeof hasBlob === 'boolean' ? { hasCloudBlob: hasBlob } : {}),
    ...(typeof chunkCount === 'number' ? { cloudChunkCount: chunkCount } : {}),
  };
}

export async function saveCloudBerkas(
  berkas: MadrasahBerkas,
  base64Chunks: string[]
): Promise<void> {
  const path = `${MADRASAH_FILES_COLLECTION}/${berkas.id}`;
  try {
    const sanitized = sanitizeMadrasahBerkas(berkas, base64Chunks.length);

    const batch = writeBatch(db);
    const parentRef = doc(db, MADRASAH_FILES_COLLECTION, sanitized.id);
    batch.set(parentRef, stripUndefined(sanitized));

    base64Chunks.forEach((chunkData, idx) => {
      const chunkId = `chunk-${String(idx).padStart(4, '0')}`;
      const chunkRef = doc(db, MADRASAH_FILES_COLLECTION, sanitized.id, 'chunks', chunkId);
      batch.set(chunkRef, { index: idx, data: chunkData });
    });

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function updateCloudBerkasMeta(berkas: MadrasahBerkas): Promise<void> {
  const path = `${MADRASAH_FILES_COLLECTION}/${berkas.id}`;
  try {
    const sanitized = sanitizeMadrasahBerkas(berkas);
    const docRef = doc(db, MADRASAH_FILES_COLLECTION, sanitized.id);
    await setDoc(docRef, stripUndefined(sanitized));
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function batchUpdateCloudBerkasFolder(berkasList: MadrasahBerkas[]): Promise<void> {
  if (berkasList.length === 0) return;
  const path = MADRASAH_FILES_COLLECTION;
  try {
    const chunkSize = 400;
    for (let i = 0; i < berkasList.length; i += chunkSize) {
      const slice = berkasList.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      slice.forEach((berkas) => {
        const sanitized = sanitizeMadrasahBerkas(berkas);
        batch.set(doc(db, MADRASAH_FILES_COLLECTION, sanitized.id), stripUndefined(sanitized));
      });
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function fetchCloudBerkasChunks(fileId: string): Promise<string[] | null> {
  const path = `${MADRASAH_FILES_COLLECTION}/${fileId}/chunks`;
  try {
    const q = query(
      collection(db, MADRASAH_FILES_COLLECTION, fileId, 'chunks'),
      orderBy('index', 'asc'),
      limit(60)
    );
    const snap = await getDocs(q);
    if (snap.empty) return null;
    const chunks: string[] = [];
    snap.forEach((d) => {
      const data = d.data() as { index: number; data: string };
      if (typeof data.data === 'string') {
        chunks.push(data.data);
      }
    });
    return chunks.length > 0 ? chunks : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function deleteCloudBerkas(fileId: string, chunkCount = 0): Promise<void> {
  const path = `${MADRASAH_FILES_COLLECTION}/${fileId}`;
  try {
    const batch = writeBatch(db);
    if (chunkCount > 0) {
      for (let idx = 0; idx < chunkCount; idx += 1) {
        const chunkId = `chunk-${String(idx).padStart(4, '0')}`;
        batch.delete(doc(db, MADRASAH_FILES_COLLECTION, fileId, 'chunks', chunkId));
      }
    } else {
      const existingChunks = await getDocs(
        query(collection(db, MADRASAH_FILES_COLLECTION, fileId, 'chunks'), limit(60))
      );
      existingChunks.forEach((d) => batch.delete(d.ref));
    }
    batch.delete(doc(db, MADRASAH_FILES_COLLECTION, fileId));
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ==========================================
// MADRASAH FOLDERS (KELOMPOK BERKAS)
// ==========================================
function sanitizeBerkasFolder(folder: BerkasFolder): BerkasFolder {
  const cleanParent =
    typeof folder.parentId === 'string' &&
    folder.parentId.trim() !== '' &&
    folder.parentId.trim() !== folder.id
      ? folder.parentId.trim().slice(0, 128)
      : undefined;
  const cleanDesc =
    typeof folder.description === 'string' && folder.description.trim() !== ''
      ? folder.description.trim().slice(0, 300)
      : undefined;

  return {
    id: folder.id.slice(0, 128),
    name: folder.name.trim().slice(0, 120),
    ...(cleanParent ? { parentId: cleanParent } : {}),
    color: folder.color || 'emerald',
    ...(cleanDesc ? { description: cleanDesc } : {}),
    createdBy: (folder.createdBy || 'Admin').slice(0, 120),
    createdAt: folder.createdAt || Date.now(),
    updatedAt: folder.updatedAt || Date.now(),
  };
}

export function subscribeCloudBerkasFolders(
  callback: (folders: BerkasFolder[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = query(
    collection(db, MADRASAH_FOLDERS_COLLECTION),
    orderBy('createdAt', 'asc'),
    limit(200)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      if (snapshot.metadata.fromCache && snapshot.empty) return;
      const items: BerkasFolder[] = [];
      snapshot.forEach((d) => {
        items.push({ ...(d.data() as BerkasFolder), id: d.id });
      });
      callback(items);
    },
    (err) => {
      console.warn('[Firestore] BerkasFolders subscription notice:', err.message);
      onError?.(err);
    }
  );
}

export async function saveCloudBerkasFolder(folder: BerkasFolder): Promise<void> {
  const path = `${MADRASAH_FOLDERS_COLLECTION}/${folder.id}`;
  try {
    const sanitized = sanitizeBerkasFolder(folder);
    await setDoc(doc(db, MADRASAH_FOLDERS_COLLECTION, sanitized.id), stripUndefined(sanitized));
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function batchSaveCloudBerkasFolders(folders: BerkasFolder[]): Promise<void> {
  if (folders.length === 0) return;
  const path = MADRASAH_FOLDERS_COLLECTION;
  try {
    const batch = writeBatch(db);
    folders.forEach((folder) => {
      const sanitized = sanitizeBerkasFolder(folder);
      batch.set(doc(db, MADRASAH_FOLDERS_COLLECTION, sanitized.id), stripUndefined(sanitized));
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteCloudBerkasFolder(folderId: string): Promise<void> {
  const path = `${MADRASAH_FOLDERS_COLLECTION}/${folderId}`;
  try {
    await deleteDoc(doc(db, MADRASAH_FOLDERS_COLLECTION, folderId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ==========================================
// RAPORT TAHFIDZ AL-QUR'AN
// ==========================================
export function subscribeCloudTahfidzRecords(
  callback: (records: TahfidzStudentRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = query(collection(db, TAHFIDZ_RECORDS_COLLECTION), limit(500));
  return onSnapshot(
    q,
    (snapshot) => {
      if (snapshot.metadata.fromCache && snapshot.empty) return;
      const items: TahfidzStudentRecord[] = [];
      snapshot.forEach((d) => {
        items.push({ ...(d.data() as TahfidzStudentRecord), id: d.id });
      });
      callback(items);
    },
    (err) => {
      console.warn('[Firestore] TahfidzRecords subscription notice:', err.message);
      onError?.(err);
    }
  );
}

export async function saveCloudTahfidzRecord(record: TahfidzStudentRecord): Promise<void> {
  const path = `${TAHFIDZ_RECORDS_COLLECTION}/${record.id}`;
  try {
    await setDoc(doc(db, TAHFIDZ_RECORDS_COLLECTION, record.id), stripUndefined(record));
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function batchSaveCloudTahfidzRecords(
  records: TahfidzStudentRecord[]
): Promise<void> {
  if (records.length === 0) return;
  const path = TAHFIDZ_RECORDS_COLLECTION;
  try {
    const chunkSize = 400;
    for (let i = 0; i < records.length; i += chunkSize) {
      const slice = records.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      slice.forEach((rec) => {
        batch.set(doc(db, TAHFIDZ_RECORDS_COLLECTION, rec.id), stripUndefined(rec));
      });
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteCloudTahfidzRecord(recordId: string): Promise<void> {
  const path = `${TAHFIDZ_RECORDS_COLLECTION}/${recordId}`;
  try {
    await deleteDoc(doc(db, TAHFIDZ_RECORDS_COLLECTION, recordId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export function subscribeCloudTahfidzConfig(
  callback: (config: TahfidzConfig | null) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const docRef = doc(db, TAHFIDZ_CONFIGS_COLLECTION, 'default');
  return onSnapshot(
    docRef,
    (snap) => {
      if (snap.metadata.fromCache && !snap.exists()) return;
      if (snap.exists()) {
        callback({ ...(snap.data() as TahfidzConfig), id: snap.id });
      } else {
        callback(null);
      }
    },
    (err) => {
      console.warn('[Firestore] TahfidzConfig subscription notice:', err.message);
      onError?.(err);
    }
  );
}

export async function saveCloudTahfidzConfig(config: TahfidzConfig): Promise<void> {
  const safeId = sanitizeFirestoreDocId(config.id || 'default', 'default');
  const path = `${TAHFIDZ_CONFIGS_COLLECTION}/${safeId}`;
  try {
    await setDoc(
      doc(db, TAHFIDZ_CONFIGS_COLLECTION, safeId),
      stripUndefined({ ...config, id: safeId })
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

// ==========================================
// SHARED SCHOOL ASSETS (TTD & STEMPEL)
// ==========================================
export function subscribeCloudSchoolAssets(
  callback: (assets: SharedSchoolAssets | null) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const docRef = doc(db, SCHOOL_ASSETS_COLLECTION, 'default');
  return onSnapshot(
    docRef,
    (snap) => {
      if (snap.metadata.fromCache && !snap.exists()) return;
      if (snap.exists()) {
        callback({ ...(snap.data() as SharedSchoolAssets), id: snap.id });
      } else {
        callback(null);
      }
    },
    (err) => {
      console.warn('[Firestore] SchoolAssets subscription notice:', err.message);
      onError?.(err);
    }
  );
}

export async function saveCloudSchoolAssets(
  patch: Partial<Omit<SharedSchoolAssets, 'id'>>
): Promise<void> {
  const path = `${SCHOOL_ASSETS_COLLECTION}/default`;
  try {
    const docRef = doc(db, SCHOOL_ASSETS_COLLECTION, 'default');
    const existing = await getDoc(docRef);
    const prev = existing.exists() ? (existing.data() as SharedSchoolAssets) : { id: 'default', updatedAt: 0 };
    const next: SharedSchoolAssets = {
      ...prev,
      ...patch,
      id: 'default',
      updatedAt: patch.updatedAt || Date.now(),
    };
    if (patch.customStampUrl === undefined && 'customStampUrl' in patch) {
      delete next.customStampUrl;
    }
    if (patch.customSignatureUrl === undefined && 'customSignatureUrl' in patch) {
      delete next.customSignatureUrl;
    }
    if (patch.customGuruSignatureUrl === undefined && 'customGuruSignatureUrl' in patch) {
      delete next.customGuruSignatureUrl;
    }
    if (patch.customTuSignatureUrl === undefined && 'customTuSignatureUrl' in patch) {
      delete next.customTuSignatureUrl;
    }
    await setDoc(docRef, stripUndefined(next));
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

// ==========================================
// OFFICIAL LETTERS (PERSURATAN)
// ==========================================
export function subscribeCloudLetters(
  callback: (letters: SchoolLetter[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = query(collection(db, SCHOOL_LETTERS_COLLECTION), limit(250));
  return onSnapshot(
    q,
    (snap) => {
      const items: SchoolLetter[] = [];
      snap.forEach((d) => {
        items.push({ ...(d.data() as SchoolLetter), id: d.id });
      });
      items.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
      callback(items);
    },
    (err) => {
      console.warn('[Firestore] Letters subscription notice:', err.message);
      onError?.(err);
    }
  );
}

export async function saveCloudLetter(letter: SchoolLetter): Promise<void> {
  const safeId = sanitizeFirestoreDocId(letter.id, `letter-${Date.now()}`);
  const path = `${SCHOOL_LETTERS_COLLECTION}/${safeId}`;
  try {
    await setDoc(
      doc(db, SCHOOL_LETTERS_COLLECTION, safeId),
      stripUndefined({ ...letter, id: safeId })
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function batchSaveCloudLetters(letters: SchoolLetter[]): Promise<void> {
  if (letters.length === 0) return;
  try {
    const batch = writeBatch(db);
    letters.forEach((letter) => {
      const safeId = sanitizeFirestoreDocId(letter.id, `letter-${Date.now()}`);
      batch.set(
        doc(db, SCHOOL_LETTERS_COLLECTION, safeId),
        stripUndefined({ ...letter, id: safeId })
      );
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, SCHOOL_LETTERS_COLLECTION);
  }
}

export async function deleteCloudLetter(letterId: string): Promise<void> {
  const safeId = sanitizeFirestoreDocId(letterId);
  const path = `${SCHOOL_LETTERS_COLLECTION}/${safeId}`;
  try {
    await deleteDoc(doc(db, SCHOOL_LETTERS_COLLECTION, safeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ==========================================
// BUKU AGENDA SURAT MASUK & KELUAR
// ==========================================
export function subscribeCloudLetterAgenda(
  callback: (entries: LetterAgendaEntry[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = query(collection(db, LETTER_AGENDA_COLLECTION), limit(500));
  return onSnapshot(
    q,
    (snap) => {
      const items: LetterAgendaEntry[] = [];
      snap.forEach((d) => {
        items.push({ ...(d.data() as LetterAgendaEntry), id: d.id });
      });
      items.sort((a, b) => (a.agendaDate || '').localeCompare(b.agendaDate || '') || (a.agendaNumber || '').localeCompare(b.agendaNumber || '', undefined, { numeric: true }));
      callback(items);
    },
    (err) => {
      console.warn('[Firestore] LetterAgenda subscription notice:', err.message);
      onError?.(err);
    }
  );
}

export async function saveCloudLetterAgenda(entry: LetterAgendaEntry): Promise<void> {
  const safeId = sanitizeFirestoreDocId(entry.id, `agenda-${Date.now()}`);
  const path = `${LETTER_AGENDA_COLLECTION}/${safeId}`;
  try {
    await setDoc(
      doc(db, LETTER_AGENDA_COLLECTION, safeId),
      stripUndefined({ ...entry, id: safeId })
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteCloudLetterAgenda(agendaId: string): Promise<void> {
  const safeId = sanitizeFirestoreDocId(agendaId);
  const path = `${LETTER_AGENDA_COLLECTION}/${safeId}`;
  try {
    await deleteDoc(doc(db, LETTER_AGENDA_COLLECTION, safeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export function subscribeCloudLetterAgendaConfig(
  callback: (config: LetterAgendaConfig | null) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const docRef = doc(db, LETTER_AGENDA_CONFIGS_COLLECTION, 'default');
  return onSnapshot(
    docRef,
    (snap) => {
      if (snap.metadata.fromCache && !snap.exists()) return;
      if (snap.exists()) {
        callback({ ...(snap.data() as LetterAgendaConfig), id: snap.id });
      } else {
        callback(null);
      }
    },
    (err) => {
      console.warn('[Firestore] LetterAgendaConfig subscription notice:', err.message);
      onError?.(err);
    }
  );
}

export async function saveCloudLetterAgendaConfig(config: LetterAgendaConfig): Promise<void> {
  const safeId = sanitizeFirestoreDocId(config.id || 'default', 'default');
  const path = `${LETTER_AGENDA_CONFIGS_COLLECTION}/${safeId}`;
  try {
    await setDoc(
      doc(db, LETTER_AGENDA_CONFIGS_COLLECTION, safeId),
      stripUndefined({ ...config, id: safeId })
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export const ARCHIVED_KELUAR_2026_ENTRIES: LetterAgendaEntry[] = [
  {
    id: 'keluar_arsip_2026_07',
    direction: 'keluar',
    academicYear: '2026/2027',
    agendaNumber: '001',
    agendaDate: '2026-01-05',
    letterDate: '2026-01-05',
    letterNumber: '07/LPM-NU.75/I/2026',
    senderOrRecipient: 'Bapak/Ibu Wali Murid\nMI Islamiyah Rowosari',
    subject: 'Daring karena acara HAB Kemenag ke-80',
    disposition: 'Pemberitahuan',
    notesParaf: '',
    updatedAt: 1767571200000,
  },
  {
    id: 'keluar_arsip_2026_27',
    direction: 'keluar',
    academicYear: '2026/2027',
    agendaNumber: '002',
    agendaDate: '2026-05-28',
    letterDate: '2026-05-28',
    letterNumber: '27/LPM-NU.75/V/2026',
    senderOrRecipient: 'Bapak/Ibu Guru\nMI Islamiyah Rowosari',
    subject: 'Rapat Kelulusan Siswa TA 2025/2026',
    disposition: '-',
    notesParaf: '',
    updatedAt: 1779926400000,
  },
  {
    id: 'keluar_arsip_2026_32',
    direction: 'keluar',
    academicYear: '2026/2027',
    agendaNumber: '003',
    agendaDate: '2026-06-08',
    letterDate: '2026-06-08',
    letterNumber: '32/LPM-NU.75/VI/2026',
    senderOrRecipient: 'Bapak/Ibu Wali Murid\nKelas 1-5\nMI Islamiyah Rowosari',
    subject: 'Pengambilan Raport',
    disposition: '-',
    notesParaf: '',
    updatedAt: 1780876800000,
  },
  {
    id: 'keluar_arsip_2026_33',
    direction: 'keluar',
    academicYear: '2026/2027',
    agendaNumber: '004',
    agendaDate: '2026-07-08',
    letterDate: '2026-07-08',
    letterNumber: '33/LPM-NU.75/VII/2026',
    senderOrRecipient: 'Bapak/Ibu Guru\nMI Islamiyah Rowosari',
    subject: 'Pembagian Tugas Guru MI',
    disposition: '',
    notesParaf: '',
    updatedAt: 1783468800000,
  },
  {
    id: 'keluar_arsip_2026_34',
    direction: 'keluar',
    academicYear: '2026/2027',
    agendaNumber: '005',
    agendaDate: '2026-10-15',
    letterDate: '2026-10-15',
    letterNumber: '34/LPM-NU.75/X/2026',
    senderOrRecipient: 'Bapak/Ibu Guru\nMI Islamiyah Rowosari',
    subject: 'Rapat Guru',
    disposition: '',
    notesParaf: '',
    updatedAt: 1792022400000,
  },
  {
    id: 'keluar_arsip_2026_47',
    direction: 'keluar',
    academicYear: '2026/2027',
    agendaNumber: '006',
    agendaDate: '2026-10-21',
    letterDate: '2026-10-21',
    letterNumber: '47/LPM-NU.75/X/2026',
    senderOrRecipient: 'Bapak/Ibu Wali Murid\nMI Islamiyah Rowosari',
    subject: 'Daring karena acara HSN 2026',
    disposition: 'Pemberitahuan',
    notesParaf: '',
    updatedAt: 1792540800000,
  },
];

export async function seedArchivedKeluarAgenda2026Once(): Promise<boolean> {
  const sentinelRef = doc(db, LETTER_AGENDA_CONFIGS_COLLECTION, 'seed_keluar_2026');
  try {
    const sentinelSnap = await getDoc(sentinelRef);
    if (sentinelSnap.exists()) {
      return false;
    }

    const existingSnap = await getDocs(query(collection(db, LETTER_AGENDA_COLLECTION), limit(500)));
    const existingIds = new Set<string>();
    const existingNumbers = new Set<string>();
    let sample048Doc: LetterAgendaEntry | null = null;

    existingSnap.forEach((d) => {
      const data = { ...(d.data() as LetterAgendaEntry), id: d.id };
      existingIds.add(d.id);
      if (data.direction === 'keluar' && data.letterNumber) {
        existingNumbers.add(data.letterNumber.trim().toLowerCase());
      }
      if (d.id === 'keluar_letter-sample-048' || data.sourceLetterId === 'letter-sample-048') {
        sample048Doc = data;
      }
    });

    const batch = writeBatch(db);
    const now = Date.now();
    let insertedCount = 0;

    for (const entry of ARCHIVED_KELUAR_2026_ENTRIES) {
      const normNum = entry.letterNumber.trim().toLowerCase();
      if (!existingIds.has(entry.id) && !existingNumbers.has(normNum)) {
        batch.set(
          doc(db, LETTER_AGENDA_COLLECTION, entry.id),
          stripUndefined({ ...entry, updatedAt: now })
        );
        insertedCount += 1;
      }
    }

    if (
      sample048Doc &&
      ['001', '002', '003', '004', '005', '006'].includes(
        String((sample048Doc as LetterAgendaEntry).agendaNumber || '').trim()
      )
    ) {
      const docToUpdate = sample048Doc as LetterAgendaEntry;
      batch.set(
        doc(db, LETTER_AGENDA_COLLECTION, docToUpdate.id),
        stripUndefined({ ...docToUpdate, agendaNumber: '007', updatedAt: now })
      );
    }

    batch.set(sentinelRef, {
      id: 'seed_keluar_2026',
      pengelolaArsip: 'Petugas Administrasi',
      tuName: 'Ali Mas’ud, S.Pd.',
      headName: 'Muhamad Mansyur, S.Pd.',
      updatedAt: now,
    });

    await batch.commit();
    return insertedCount > 0;
  } catch (err) {
    console.warn('[Firestore] seedArchivedKeluarAgenda2026Once notice:', err);
    return false;
  }
}

// ==========================================
// DIGITAL RECEIPTS & INVOICES (STRUK & NOTA)
// ==========================================
export function subscribeCloudStruks(
  callback: (items: StrukReceipt[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = query(collection(db, STRUK_RECEIPTS_COLLECTION), limit(300));
  return onSnapshot(
    q,
    (snap) => {
      const items: StrukReceipt[] = [];
      snap.forEach((d) => items.push({ ...(d.data() as StrukReceipt), id: d.id }));
      items.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
      callback(items);
    },
    (err) => {
      console.warn('[Firestore] Struks subscription notice:', err.message);
      onError?.(err);
    }
  );
}

export async function saveCloudStruk(struk: StrukReceipt): Promise<void> {
  const safeId = sanitizeFirestoreDocId(struk.id, `struk-${Date.now()}`);
  const path = `${STRUK_RECEIPTS_COLLECTION}/${safeId}`;
  try {
    await setDoc(
      doc(db, STRUK_RECEIPTS_COLLECTION, safeId),
      stripUndefined({ ...struk, id: safeId })
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function batchSaveCloudStruks(items: StrukReceipt[]): Promise<void> {
  if (items.length === 0) return;
  try {
    const batch = writeBatch(db);
    items.forEach((item) => {
      const safeId = sanitizeFirestoreDocId(item.id, `struk-${Date.now()}`);
      batch.set(
        doc(db, STRUK_RECEIPTS_COLLECTION, safeId),
        stripUndefined({ ...item, id: safeId })
      );
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, STRUK_RECEIPTS_COLLECTION);
  }
}

export async function deleteCloudStruk(id: string): Promise<void> {
  const safeId = sanitizeFirestoreDocId(id);
  const path = `${STRUK_RECEIPTS_COLLECTION}/${safeId}`;
  try {
    await deleteDoc(doc(db, STRUK_RECEIPTS_COLLECTION, safeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export function subscribeCloudNotas(
  callback: (items: NotaDocument[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = query(collection(db, NOTA_DOCUMENTS_COLLECTION), limit(300));
  return onSnapshot(
    q,
    (snap) => {
      const items: NotaDocument[] = [];
      snap.forEach((d) => items.push({ ...(d.data() as NotaDocument), id: d.id }));
      items.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
      callback(items);
    },
    (err) => {
      console.warn('[Firestore] Notas subscription notice:', err.message);
      onError?.(err);
    }
  );
}

export async function saveCloudNota(nota: NotaDocument): Promise<void> {
  const safeId = sanitizeFirestoreDocId(nota.id, `nota-${Date.now()}`);
  const path = `${NOTA_DOCUMENTS_COLLECTION}/${safeId}`;
  try {
    await setDoc(
      doc(db, NOTA_DOCUMENTS_COLLECTION, safeId),
      stripUndefined({ ...nota, id: safeId })
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function batchSaveCloudNotas(items: NotaDocument[]): Promise<void> {
  if (items.length === 0) return;
  try {
    const batch = writeBatch(db);
    items.forEach((item) => {
      const safeId = sanitizeFirestoreDocId(item.id, `nota-${Date.now()}`);
      batch.set(
        doc(db, NOTA_DOCUMENTS_COLLECTION, safeId),
        stripUndefined({ ...item, id: safeId })
      );
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, NOTA_DOCUMENTS_COLLECTION);
  }
}

export async function deleteCloudNota(id: string): Promise<void> {
  const safeId = sanitizeFirestoreDocId(id);
  const path = `${NOTA_DOCUMENTS_COLLECTION}/${safeId}`;
  try {
    await deleteDoc(doc(db, NOTA_DOCUMENTS_COLLECTION, safeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ==========================================
// ACHIEVEMENTS (PRESTASI MADRASAH)
// ==========================================
export function subscribeCloudAchievements(
  callback: (items: SchoolAchievement[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = query(collection(db, ACHIEVEMENTS_COLLECTION), limit(300));
  return onSnapshot(
    q,
    (snap) => {
      if (snap.metadata.fromCache && snap.empty) return;
      const items: SchoolAchievement[] = [];
      snap.forEach((d) => items.push({ ...(d.data() as SchoolAchievement), id: d.id }));
      callback(items);
    },
    (err) => {
      console.warn('[Firestore] Achievements subscription notice:', err.message);
      onError?.(err);
    }
  );
}

export async function saveCloudAchievement(item: SchoolAchievement): Promise<void> {
  const safeId = sanitizeFirestoreDocId(item.id, `ach-${Date.now()}`);
  const path = `${ACHIEVEMENTS_COLLECTION}/${safeId}`;
  try {
    await setDoc(
      doc(db, ACHIEVEMENTS_COLLECTION, safeId),
      stripUndefined({ ...item, id: safeId })
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function batchSaveCloudAchievements(items: SchoolAchievement[]): Promise<void> {
  if (items.length === 0) return;
  try {
    const batch = writeBatch(db);
    items.forEach((item) => {
      const safeId = sanitizeFirestoreDocId(item.id, `ach-${Date.now()}`);
      batch.set(
        doc(db, ACHIEVEMENTS_COLLECTION, safeId),
        stripUndefined({ ...item, id: safeId })
      );
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, ACHIEVEMENTS_COLLECTION);
  }
}

export async function deleteCloudAchievement(id: string): Promise<void> {
  const safeId = sanitizeFirestoreDocId(id);
  const path = `${ACHIEVEMENTS_COLLECTION}/${safeId}`;
  try {
    await deleteDoc(doc(db, ACHIEVEMENTS_COLLECTION, safeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ==========================================
// EDM & PKKM DOCUMENTS
// ==========================================
export function subscribeCloudEdmDocuments(
  callback: (docsMap: Record<string, EdmDocument>) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = query(collection(db, EDM_DOCUMENTS_COLLECTION), limit(50));
  return onSnapshot(
    q,
    (snap) => {
      if (snap.metadata.fromCache && snap.empty) return;
      const map: Record<string, EdmDocument> = {};
      snap.forEach((d) => {
        const data = { ...(d.data() as EdmDocument), id: d.id };
        if (data.academicYear) {
          map[data.academicYear] = data;
        }
      });
      callback(map);
    },
    (err) => {
      console.warn('[Firestore] EDM subscription notice:', err.message);
      onError?.(err);
    }
  );
}

export async function saveCloudEdmDocument(edmDoc: EdmDocument): Promise<void> {
  const safeId = sanitizeFirestoreDocId(
    edmDoc.id || `edm-${edmDoc.academicYear}`,
    `edm-${Date.now()}`
  );
  const path = `${EDM_DOCUMENTS_COLLECTION}/${safeId}`;
  try {
    await setDoc(
      doc(db, EDM_DOCUMENTS_COLLECTION, safeId),
      stripUndefined({ ...edmDoc, id: safeId })
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export function subscribeCloudPkkmDocuments(
  callback: (docsMap: Record<string, PkkmDocument>) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = query(collection(db, PKKM_DOCUMENTS_COLLECTION), limit(50));
  return onSnapshot(
    q,
    (snap) => {
      if (snap.metadata.fromCache && snap.empty) return;
      const map: Record<string, PkkmDocument> = {};
      snap.forEach((d) => {
        const data = { ...(d.data() as PkkmDocument), id: d.id };
        if (data.academicYear) {
          map[data.academicYear] = data;
        }
      });
      callback(map);
    },
    (err) => {
      console.warn('[Firestore] PKKM subscription notice:', err.message);
      onError?.(err);
    }
  );
}

export async function saveCloudPkkmDocument(pkkmDoc: PkkmDocument): Promise<void> {
  const safeId = sanitizeFirestoreDocId(
    pkkmDoc.id || `pkkm-${pkkmDoc.academicYear}`,
    `pkkm-${Date.now()}`
  );
  const path = `${PKKM_DOCUMENTS_COLLECTION}/${safeId}`;
  try {
    await setDoc(
      doc(db, PKKM_DOCUMENTS_COLLECTION, safeId),
      stripUndefined({ ...pkkmDoc, id: safeId })
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

// ==========================================
// ROMBEL LESSON SCHEDULES
// ==========================================
export function subscribeCloudRombelSchedules(
  callback: (records: RombelScheduleRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = query(collection(db, ROMBEL_SCHEDULES_COLLECTION), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      if (snap.metadata.fromCache && snap.empty) return;
      const items: RombelScheduleRecord[] = [];
      snap.forEach((d) => items.push({ ...(d.data() as RombelScheduleRecord), id: d.id }));
      callback(items);
    },
    (err) => {
      console.warn('[Firestore] RombelSchedules subscription notice:', err.message);
      onError?.(err);
    }
  );
}

export async function saveCloudRombelSchedule(record: RombelScheduleRecord): Promise<void> {
  const safeId = sanitizeFirestoreDocId(record.classId || record.id, `sch-${Date.now()}`);
  const path = `${ROMBEL_SCHEDULES_COLLECTION}/${safeId}`;
  try {
    await setDoc(
      doc(db, ROMBEL_SCHEDULES_COLLECTION, safeId),
      stripUndefined({ ...record, id: safeId })
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function batchSaveCloudRombelSchedules(
  records: RombelScheduleRecord[]
): Promise<void> {
  if (records.length === 0) return;
  try {
    const batch = writeBatch(db);
    records.forEach((record) => {
      const safeId = sanitizeFirestoreDocId(record.classId || record.id, `sch-${Date.now()}`);
      batch.set(
        doc(db, ROMBEL_SCHEDULES_COLLECTION, safeId),
        stripUndefined({ ...record, id: safeId })
      );
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, ROMBEL_SCHEDULES_COLLECTION);
  }
}

// ==========================================
// PER-ROMBEL WORKSPACE ITEMS (CP, MODUL AJAR, JURNAL, BIMBINGAN, INVENTARIS)
// ==========================================
function clipOptStr(val: string | undefined, maxLen: number): string | undefined {
  if (val === undefined) return undefined;
  return val.slice(0, maxLen);
}

function clampOptNum(val: number | undefined, minVal: number, maxVal: number): number | undefined {
  if (val === undefined || typeof val !== 'number' || Number.isNaN(val)) return undefined;
  return Math.max(minVal, Math.min(maxVal, val));
}

function sanitizeRombelItemForCloud(item: RombelWorkspaceItem): RombelWorkspaceItem {
  const safeId = sanitizeFirestoreDocId(item.id, `ri-${Date.now()}`);
  const now = Date.now();
  const payload: RombelWorkspaceItem = {
    id: safeId,
    classId: (item.classId || 'cls').slice(0, 128),
    className: (item.className || 'Kelas').slice(0, 64),
    academicYear: (item.academicYear || '2026/2027').slice(0, 32),
    semester: item.semester === 'Genap' ? 'Genap' : 'Ganjil',
    itemType: item.itemType,
    title: (item.title || 'Dokumen Rombel').trim().slice(0, 240) || 'Dokumen Rombel',
    subject: clipOptStr(item.subject, 120),
    fase: clipOptStr(item.fase, 32),
    code: clipOptStr(item.code, 64),
    elemen: clipOptStr(item.elemen, 200),
    cpDescription: clipOptStr(item.cpDescription, 4000),
    tujuanPembelajaran: clipOptStr(item.tujuanPembelajaran, 4000),
    materiPokok: clipOptStr(item.materiPokok, 1000),
    alokasiWaktu: clipOptStr(item.alokasiWaktu, 64),
    pertemuanKe: clipOptStr(item.pertemuanKe, 32),
    profilP5: clipOptStr(item.profilP5, 1000),
    pemahamanBermakna: clipOptStr(item.pemahamanBermakna, 2000),
    kegiatanPendahuluan: clipOptStr(item.kegiatanPendahuluan, 4000),
    kegiatanInti: clipOptStr(item.kegiatanInti, 8000),
    kegiatanPenutup: clipOptStr(item.kegiatanPenutup, 4000),
    asesmen: clipOptStr(item.asesmen, 4000),
    mediaSumber: clipOptStr(item.mediaSumber, 2000),
    date: clipOptStr(item.date, 32),
    jamKe: clipOptStr(item.jamKe, 32),
    hadirCount: clampOptNum(item.hadirCount, 0, 200),
    tidakHadirCount: clampOptNum(item.tidakHadirCount, 0, 200),
    refleksi: clipOptStr(item.refleksi, 3000),
    statusPelaksanaan: clipOptStr(item.statusPelaksanaan, 64),
    studentName: clipOptStr(item.studentName, 160),
    category: clipOptStr(item.category, 80),
    description: clipOptStr(item.description, 4000),
    followUp: clipOptStr(item.followUp, 2000),
    quantity: clampOptNum(item.quantity, 0, 10000),
    condition: clipOptStr(item.condition, 64),
    resourceUrl: clipOptStr(item.resourceUrl, 1000),
    createdBy: (item.createdBy || 'Guru Kelas').slice(0, 120),
    createdAt: item.createdAt > 0 ? item.createdAt : now,
    updatedAt: item.updatedAt > 0 ? item.updatedAt : now,
  };
  return stripUndefined(payload);
}

export function subscribeCloudRombelItems(
  classId: string,
  callback: (items: RombelWorkspaceItem[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  if (!classId) {
    callback([]);
    return () => {};
  }
  const q = query(
    collection(db, ROMBEL_ITEMS_COLLECTION),
    where('classId', '==', classId),
    limit(300)
  );
  return onSnapshot(
    q,
    (snap) => {
      if (snap.metadata.fromCache && snap.empty) return;
      const items: RombelWorkspaceItem[] = [];
      snap.forEach((d) => items.push({ ...(d.data() as RombelWorkspaceItem), id: d.id }));
      items.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
      callback(items);
    },
    (err) => {
      console.warn('[Firestore] RombelItems subscription notice:', err.message);
      onError?.(err);
    }
  );
}

export async function saveCloudRombelItem(item: RombelWorkspaceItem): Promise<void> {
  const sanitized = sanitizeRombelItemForCloud(item);
  const path = `${ROMBEL_ITEMS_COLLECTION}/${sanitized.id}`;
  try {
    await setDoc(doc(db, ROMBEL_ITEMS_COLLECTION, sanitized.id), sanitized);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function batchSaveCloudRombelItems(items: RombelWorkspaceItem[]): Promise<void> {
  if (!items || items.length === 0) return;
  const path = `${ROMBEL_ITEMS_COLLECTION}/batch`;
  try {
    for (let i = 0; i < items.length; i += 25) {
      const chunk = items.slice(i, i + 25);
      const batch = writeBatch(db);
      chunk.forEach((item) => {
        const sanitized = sanitizeRombelItemForCloud(item);
        batch.set(doc(db, ROMBEL_ITEMS_COLLECTION, sanitized.id), sanitized);
      });
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteCloudRombelItem(itemId: string): Promise<void> {
  const safeId = sanitizeFirestoreDocId(itemId, 'invalid');
  const path = `${ROMBEL_ITEMS_COLLECTION}/${safeId}`;
  try {
    await deleteDoc(doc(db, ROMBEL_ITEMS_COLLECTION, safeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ==========================================
// PER-ROMBEL BOARDS (JADWAL PIKET & STRUKTUR ORGANISASI KELAS)
// ==========================================
function sanitizeRombelBoardForCloud(board: RombelBoardRecord): RombelBoardRecord {
  const safeId = sanitizeFirestoreDocId(board.classId || board.id, `board-${Date.now()}`);
  const now = Date.now();
  const payload: RombelBoardRecord = {
    id: safeId,
    classId: (board.classId || safeId).slice(0, 128),
    className: (board.className || 'Kelas').slice(0, 64),
    academicYear: (board.academicYear || '2026/2027').slice(0, 32),
    piketDays: (board.piketDays || []).slice(0, 7).map((pd) => ({
      day: pd.day,
      students: (pd.students || []).slice(0, 30).map((s) => String(s).slice(0, 120)),
      tasks: String(pd.tasks || '').slice(0, 300),
    })),
    structure: {
      waliKelas: (board.structure?.waliKelas || '').slice(0, 120),
      ketua: (board.structure?.ketua || '').slice(0, 120),
      wakilKetua: (board.structure?.wakilKetua || '').slice(0, 120),
      sekretaris1: (board.structure?.sekretaris1 || '').slice(0, 120),
      sekretaris2: (board.structure?.sekretaris2 || '').slice(0, 120),
      bendahara1: (board.structure?.bendahara1 || '').slice(0, 120),
      bendahara2: (board.structure?.bendahara2 || '').slice(0, 120),
      motto: clipOptStr(board.structure?.motto, 240),
      sections: (board.structure?.sections || []).slice(0, 20).map((sec) => ({
        id: String(sec.id || `sec-${Date.now()}`).slice(0, 64),
        role: String(sec.role || 'Seksi').slice(0, 100),
        members: (sec.members || []).slice(0, 15).map((m) => String(m).slice(0, 120)),
      })),
    },
    updatedAt: board.updatedAt > 0 ? board.updatedAt : now,
  };
  return stripUndefined(payload);
}

export function subscribeCloudRombelBoard(
  classId: string,
  callback: (board: RombelBoardRecord | null) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  if (!classId) {
    callback(null);
    return () => {};
  }
  const safeId = sanitizeFirestoreDocId(classId, 'board');
  const docRef = doc(db, ROMBEL_BOARDS_COLLECTION, safeId);
  return onSnapshot(
    docRef,
    (snap) => {
      if (snap.metadata.fromCache && !snap.exists()) return;
      if (snap.exists()) {
        callback({ ...(snap.data() as RombelBoardRecord), id: snap.id });
      } else {
        callback(null);
      }
    },
    (err) => {
      console.warn('[Firestore] RombelBoard subscription notice:', err.message);
      onError?.(err);
    }
  );
}

export async function saveCloudRombelBoard(board: RombelBoardRecord): Promise<void> {
  const sanitized = sanitizeRombelBoardForCloud(board);
  const path = `${ROMBEL_BOARDS_COLLECTION}/${sanitized.id}`;
  try {
    await setDoc(doc(db, ROMBEL_BOARDS_COLLECTION, sanitized.id), sanitized);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

// ==========================================
// TEACHER MANUAL ATTENDANCE
// ==========================================
function sanitizeTeacherAttendanceForCloud(
  record: TeacherAttendanceRecord
): TeacherAttendanceRecord {
  const safeTeacherId = sanitizeFirestoreDocId(record.teacherId, 'guru');
  const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(record.date || '')
    ? record.date
    : new Date().toISOString().slice(0, 10);
  const safeId = sanitizeFirestoreDocId(
    record.id || `ta_${safeTeacherId}_${safeDate}`,
    `ta_${safeTeacherId}_${safeDate}`
  );
  const now = Date.now();
  const allowedStatuses = new Set([
    'HADIR',
    'TERLAMBAT',
    'IZIN',
    'SAKIT',
    'ALPA',
    'DINAS',
  ]);
  const safeStatus = allowedStatuses.has(record.status) ? record.status : 'HADIR';

  const payload: TeacherAttendanceRecord = {
    id: safeId,
    teacherId: String(record.teacherId || safeTeacherId).slice(0, 128),
    teacherName: (record.teacherName || 'Guru Madrasah').trim().slice(0, 160) || 'Guru Madrasah',
    teacherNip: clipOptStr(record.teacherNip, 64),
    teacherRole: clipOptStr(record.teacherRole, 120),
    date: safeDate.slice(0, 32),
    timeIn: clipOptStr(record.timeIn, 16),
    timeOut: clipOptStr(record.timeOut, 16),
    status: safeStatus,
    notes: clipOptStr(record.notes, 500),
    updatedBy: clipOptStr(record.updatedBy, 120),
    updatedAt: record.updatedAt > 0 ? record.updatedAt : now,
  };
  return stripUndefined(payload);
}

export function subscribeCloudTeacherAttendance(
  callback: (records: TeacherAttendanceRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = query(
    collection(db, TEACHER_ATTENDANCE_COLLECTION),
    orderBy('date', 'desc'),
    limit(1500)
  );
  return onSnapshot(
    q,
    (snap) => {
      if (snap.metadata.fromCache && snap.empty) return;
      const items: TeacherAttendanceRecord[] = [];
      snap.forEach((d) => items.push({ ...(d.data() as TeacherAttendanceRecord), id: d.id }));
      items.sort((a, b) => {
        if (a.date !== b.date) return b.date.localeCompare(a.date);
        return (a.teacherName || '').localeCompare(b.teacherName || '', 'id', {
          sensitivity: 'base',
        });
      });
      callback(items);
    },
    (err) => {
      console.warn('[Firestore] TeacherAttendance subscription notice:', err.message);
      onError?.(err);
    }
  );
}

export function subscribeCloudTodayTeacherAttendance(
  date: string,
  callback: (records: TeacherAttendanceRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const cleanDate = /^\d{4}-\d{2}-\d{2}$/.test((date || '').trim())
    ? date.trim()
    : new Date().toISOString().slice(0, 10);
  const q = query(
    collection(db, TEACHER_ATTENDANCE_COLLECTION),
    where('date', '==', cleanDate),
    limit(100)
  );
  return onSnapshot(
    q,
    (snap) => {
      if (snap.metadata.fromCache && snap.empty) return;
      const items: TeacherAttendanceRecord[] = [];
      snap.forEach((d) => items.push({ ...(d.data() as TeacherAttendanceRecord), id: d.id }));
      callback(items);
    },
    (err) => {
      console.warn('[Firestore] Today TeacherAttendance subscription notice:', err.message);
      onError?.(err);
    }
  );
}

export async function fetchCloudTeacherAttendanceRecord(
  recordId: string
): Promise<TeacherAttendanceRecord | null> {
  const safeId = sanitizeFirestoreDocId(recordId, '');
  if (!safeId) return null;
  try {
    const snap = await getDoc(doc(db, TEACHER_ATTENDANCE_COLLECTION, safeId));
    if (snap.exists()) {
      return { ...(snap.data() as TeacherAttendanceRecord), id: snap.id };
    }
    return null;
  } catch {
    return null;
  }
}

export async function fetchCloudTeacherAttendanceByRange(
  startDate: string,
  endDate: string
): Promise<TeacherAttendanceRecord[]> {
  const cleanStart = (startDate || '').trim();
  const cleanEnd = (endDate || '').trim();
  if (!cleanStart || !cleanEnd) return [];

  try {
    const q = query(
      collection(db, TEACHER_ATTENDANCE_COLLECTION),
      where('date', '>=', cleanStart),
      where('date', '<=', cleanEnd)
    );
    const snap = await getDocs(q);
    const items: TeacherAttendanceRecord[] = [];
    snap.forEach((d) => {
      items.push({ ...(d.data() as TeacherAttendanceRecord), id: d.id });
    });
    items.sort((a, b) => {
      if (a.date !== b.date) return b.date.localeCompare(a.date);
      return (a.teacherName || '').localeCompare(b.teacherName || '', 'id', {
        sensitivity: 'base',
      });
    });
    return items;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, TEACHER_ATTENDANCE_COLLECTION);
  }
}

export async function saveCloudTeacherAttendance(
  record: TeacherAttendanceRecord
): Promise<void> {
  const sanitized = sanitizeTeacherAttendanceForCloud(record);
  const path = `${TEACHER_ATTENDANCE_COLLECTION}/${sanitized.id}`;
  try {
    await setDoc(doc(db, TEACHER_ATTENDANCE_COLLECTION, sanitized.id), sanitized);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function batchSaveCloudTeacherAttendance(
  records: TeacherAttendanceRecord[]
): Promise<void> {
  if (!records || records.length === 0) return;
  const path = `${TEACHER_ATTENDANCE_COLLECTION}/batch`;
  try {
    for (let i = 0; i < records.length; i += 25) {
      const chunk = records.slice(i, i + 25);
      const batch = writeBatch(db);
      chunk.forEach((rec) => {
        const sanitized = sanitizeTeacherAttendanceForCloud(rec);
        batch.set(doc(db, TEACHER_ATTENDANCE_COLLECTION, sanitized.id), sanitized);
      });
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteCloudTeacherAttendance(recordId: string): Promise<void> {
  const safeId = sanitizeFirestoreDocId(recordId, 'invalid');
  const path = `${TEACHER_ATTENDANCE_COLLECTION}/${safeId}`;
  try {
    await deleteDoc(doc(db, TEACHER_ATTENDANCE_COLLECTION, safeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function batchDeleteCloudTeacherAttendance(recordIds: string[]): Promise<void> {
  const uniqueIds = Array.from(
    new Set(
      (recordIds || [])
        .map((id) => sanitizeFirestoreDocId(id, ''))
        .filter((id) => id.length > 0)
    )
  );
  if (uniqueIds.length === 0) return;
  const path = `${TEACHER_ATTENDANCE_COLLECTION}/batch_delete`;
  try {
    for (let i = 0; i < uniqueIds.length; i += 25) {
      const chunk = uniqueIds.slice(i, i + 25);
      const batch = writeBatch(db);
      chunk.forEach((safeId) => {
        batch.delete(doc(db, TEACHER_ATTENDANCE_COLLECTION, safeId));
      });
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export function subscribeCloudTeacherHolidays(
  callback: (entries: TeacherHolidayEntry[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const docRef = doc(db, SETTINGS_COLLECTION, 'teacher_holidays');
  return onSnapshot(
    docRef,
    (snap) => {
      if (snap.metadata.fromCache && !snap.exists()) return;
      if (snap.exists()) {
        const data = snap.data() as { entries?: TeacherHolidayEntry[] };
        callback(Array.isArray(data.entries) ? data.entries : []);
      } else {
        callback([]);
      }
    },
    (err) => {
      console.warn('[Firestore] TeacherHolidays subscription notice:', err.message);
      onError?.(err);
    }
  );
}

export async function saveCloudTeacherHolidays(
  entries: TeacherHolidayEntry[]
): Promise<void> {
  const path = `${SETTINGS_COLLECTION}/teacher_holidays`;
  try {
    const clean = entries
      .filter((item) => /^\d{4}-\d{2}-\d{2}$/.test(item.date) && (item.label || '').trim().length > 0)
      .map((item) => ({
        date: item.date,
        label: item.label.trim().slice(0, 160),
        category: item.category || 'libur_madrasah',
      }))
      .sort((a, b) => a.date.localeCompare(b.date));
    await setDoc(doc(db, SETTINGS_COLLECTION, 'teacher_holidays'), {
      entries: clean,
      updatedAt: Date.now(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

// ==========================================
// EKSTRAKURIKULER WORKSPACE (PER TAHUN AJARAN)
// ==========================================
export type EkstraWorkspaceSliceKey =
  | 'penanggungjawab'
  | 'schedules'
  | 'teacherAttendance'
  | 'rosters'
  | 'studentAttendance'
  | 'minutes'
  | 'meetingMeta'
  | 'meetingAttendees'
  | 'skData';

export interface EkstraSnapshotMeta {
  fromCache: boolean;
  hasPendingWrites: boolean;
}

export interface FetchEkstraServerResult {
  ok: boolean;
  workspace?: EkstrakurikulerWorkspace | null;
  quotaExceeded?: boolean;
  offline?: boolean;
  errorMessage?: string;
}

export interface SaveEkstraTxResult {
  ok: boolean;
  workspace?: EkstrakurikulerWorkspace;
  committedUpdatedAt?: number;
  conflict?: boolean;
  conflictedSlices?: EkstraWorkspaceSliceKey[];
  quotaExceeded?: boolean;
  offline?: boolean;
  errorMessage?: string;
}

export function getEkstraWorkspaceDocId(academicYear: string): string {
  return sanitizeFirestoreDocId(`ekstra_${academicYear || '2026_2027'}`, 'ekstra_default');
}

function isOfflineOrNetworkError(error: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  const msg = error instanceof Error ? error.message : String(error ?? '');
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code ?? '')
      : '';
  const lower = `${code} ${msg}`.toLowerCase();
  return (
    lower.includes('unavailable') ||
    lower.includes('offline') ||
    lower.includes('network') ||
    lower.includes('failed to get document because the client is offline')
  );
}

function sanitizeEkstraWorkspacePayload(
  workspace: EkstrakurikulerWorkspace,
  safeId: string
): EkstrakurikulerWorkspace {
  return stripUndefined({
    id: safeId,
    academicYear: (workspace.academicYear || '2026/2027').slice(0, 32),
    penanggungjawab: Array.isArray(workspace.penanggungjawab)
      ? workspace.penanggungjawab.slice(0, 100)
      : [],
    schedules: Array.isArray(workspace.schedules) ? workspace.schedules.slice(0, 150) : [],
    teacherAttendance: Array.isArray(workspace.teacherAttendance)
      ? workspace.teacherAttendance.slice(0, 600)
      : [],
    rosters:
      workspace.rosters && typeof workspace.rosters === 'object' && !Array.isArray(workspace.rosters)
        ? workspace.rosters
        : {},
    studentAttendance: Array.isArray(workspace.studentAttendance)
      ? workspace.studentAttendance.slice(0, 2000)
      : [],
    minutes: workspace.minutes,
    meetingMeta: workspace.meetingMeta,
    meetingAttendees: Array.isArray(workspace.meetingAttendees)
      ? workspace.meetingAttendees.slice(0, 150)
      : [],
    skData: workspace.skData,
    updatedAt:
      typeof workspace.updatedAt === 'number' && Number.isFinite(workspace.updatedAt) && workspace.updatedAt > 0
        ? workspace.updatedAt
        : Date.now(),
  });
}

function areEkstraValuesEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (a === null || b === null || typeof a !== typeof b) return false;
  if (typeof a !== 'object') return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i += 1) {
      if (!areEkstraValuesEqual(a[i], b[i])) return false;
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
    if (!areEkstraValuesEqual(objA[key], objB[key])) return false;
  }
  return true;
}

export async function fetchCloudEkstrakurikulerFromServer(
  academicYear: string
): Promise<FetchEkstraServerResult> {
  const safeId = getEkstraWorkspaceDocId(academicYear);
  const docRef = doc(db, EKSTRA_WORKSPACES_COLLECTION, safeId);
  try {
    const snap = await getDocFromServer(docRef);
    if (snap.exists()) {
      const data = sanitizeEkstraWorkspacePayload(
        { ...(snap.data() as EkstrakurikulerWorkspace), id: snap.id },
        snap.id
      );
      return { ok: true, workspace: data };
    }
    return { ok: true, workspace: null };
  } catch (err) {
    const quotaExceeded = isFirestoreQuotaError(err);
    const offline = isOfflineOrNetworkError(err);
    const errorMessage = err instanceof Error ? err.message : String(err ?? 'Gagal memuat data cloud.');
    console.warn('[Firestore] Ekstrakurikuler server fetch notice:', errorMessage);
    return { ok: false, quotaExceeded, offline, errorMessage };
  }
}

export function subscribeCloudEkstrakurikuler(
  academicYear: string,
  callback: (workspace: EkstrakurikulerWorkspace | null, meta: EkstraSnapshotMeta) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const safeId = getEkstraWorkspaceDocId(academicYear);
  const docRef = doc(db, EKSTRA_WORKSPACES_COLLECTION, safeId);
  return onSnapshot(
    docRef,
    { includeMetadataChanges: true },
    (snap) => {
      const meta: EkstraSnapshotMeta = {
        fromCache: snap.metadata.fromCache,
        hasPendingWrites: snap.metadata.hasPendingWrites,
      };
      // Only propagate authoritative server-confirmed snapshots
      if (meta.fromCache || meta.hasPendingWrites) return;
      if (snap.exists()) {
        const data = sanitizeEkstraWorkspacePayload(
          { ...(snap.data() as EkstrakurikulerWorkspace), id: snap.id },
          snap.id
        );
        callback(data, meta);
      } else {
        callback(null, meta);
      }
    },
    (err) => {
      console.warn('[Firestore] Ekstrakurikuler subscription notice:', err.message);
      onError?.(err);
    }
  );
}

export async function saveCloudEkstrakurikulerSliceTx(params: {
  academicYear: string;
  patch: Partial<Pick<EkstrakurikulerWorkspace, EkstraWorkspaceSliceKey>>;
  baseWorkspace: EkstrakurikulerWorkspace | null;
  expectedUpdatedAt: number | null;
  fallbackWorkspaceForCreate: EkstrakurikulerWorkspace;
}): Promise<SaveEkstraTxResult> {
  const { academicYear, patch, baseWorkspace, expectedUpdatedAt, fallbackWorkspaceForCreate } = params;
  const safeId = getEkstraWorkspaceDocId(academicYear);
  const docRef = doc(db, EKSTRA_WORKSPACES_COLLECTION, safeId);
  const patchKeys = Object.keys(patch) as EkstraWorkspaceSliceKey[];

  if (patchKeys.length === 0) {
    return {
      ok: false,
      errorMessage: 'Tidak ada perubahan untuk disimpan ke cloud.',
    };
  }

  try {
    const txOutcome = await runTransaction(db, async (tx): Promise<SaveEkstraTxResult> => {
      const snap = await tx.get(docRef);

      if (!snap.exists()) {
        if (expectedUpdatedAt !== null) {
          return {
            ok: false,
            conflict: true,
            conflictedSlices: patchKeys,
            errorMessage:
              'Data cloud telah berubah atau tidak lagi tersedia sejak halaman dibuka. Muat ulang dari cloud terlebih dahulu.',
          };
        }

        const initialUpdatedAt = Math.max(Date.now(), 1);
        const createdPayload = sanitizeEkstraWorkspacePayload(
          {
            ...fallbackWorkspaceForCreate,
            ...patch,
            id: safeId,
            academicYear: academicYear || fallbackWorkspaceForCreate.academicYear,
            updatedAt: initialUpdatedAt,
          },
          safeId
        );
        tx.set(docRef, createdPayload);
        return {
          ok: true,
          workspace: createdPayload,
          committedUpdatedAt: createdPayload.updatedAt,
        };
      }

      const cloudDoc = sanitizeEkstraWorkspacePayload(
        { ...(snap.data() as EkstrakurikulerWorkspace), id: snap.id },
        snap.id
      );

      const serverVersion = cloudDoc.updatedAt || 0;
      const versionChanged = expectedUpdatedAt === null || serverVersion !== expectedUpdatedAt;

      if (versionChanged) {
        if (!baseWorkspace || expectedUpdatedAt === null) {
          return {
            ok: false,
            conflict: true,
            workspace: cloudDoc,
            conflictedSlices: patchKeys,
            errorMessage:
              'Data Ekstrakurikuler sudah tersedia di server cloud. Muat data terbaru dari cloud sebelum menyimpan agar data yang sudah ada tidak tertimpa.',
          };
        }

        const conflictedSlices: EkstraWorkspaceSliceKey[] = [];
        for (const key of patchKeys) {
          const changedOnServer = !areEkstraValuesEqual(cloudDoc[key], baseWorkspace[key]);
          const differsFromOutgoing = !areEkstraValuesEqual(cloudDoc[key], patch[key]);
          if (changedOnServer && differsFromOutgoing) {
            conflictedSlices.push(key);
          }
        }

        if (conflictedSlices.length > 0) {
          return {
            ok: false,
            conflict: true,
            workspace: cloudDoc,
            conflictedSlices,
            errorMessage:
              'Terdeteksi pembaruan bersamaan di perangkat lain pada bagian yang sama. Muat data terbaru dari cloud agar tidak menimpa perubahan tersebut.',
          };
        }
      }

      const nextUpdatedAt = Math.max(Date.now(), serverVersion + 1);
      const mergedPayload = sanitizeEkstraWorkspacePayload(
        {
          ...cloudDoc,
          ...patch,
          id: safeId,
          academicYear: academicYear || cloudDoc.academicYear,
          updatedAt: nextUpdatedAt,
        },
        safeId
      );

      tx.set(docRef, mergedPayload);
      return {
        ok: true,
        workspace: mergedPayload,
        committedUpdatedAt: nextUpdatedAt,
      };
    });

    return txOutcome;
  } catch (err) {
    const quotaExceeded = isFirestoreQuotaError(err);
    const offline = isOfflineOrNetworkError(err);
    const errorMessage = err instanceof Error ? err.message : String(err ?? 'Gagal menyimpan ke cloud.');
    console.warn('[Firestore] Ekstrakurikuler transactional save failed:', errorMessage);
    return { ok: false, quotaExceeded, offline, errorMessage };
  }
}

export async function saveCloudEkstrakurikulerWithStatus(
  workspace: EkstrakurikulerWorkspace
): Promise<{ ok: boolean; quotaExceeded: boolean }> {
  const safeId = getEkstraWorkspaceDocId(workspace.academicYear);
  const payload = sanitizeEkstraWorkspacePayload(workspace, safeId);
  try {
    await setDoc(doc(db, EKSTRA_WORKSPACES_COLLECTION, safeId), payload);
    return { ok: true, quotaExceeded: false };
  } catch (err) {
    const quotaExceeded = isFirestoreQuotaError(err);
    console.warn('[Firestore] Ekstrakurikuler save deferred to local storage:', err);
    return { ok: false, quotaExceeded };
  }
}

export async function saveCloudEkstrakurikuler(
  workspace: EkstrakurikulerWorkspace
): Promise<boolean> {
  const res = await saveCloudEkstrakurikulerWithStatus(workspace);
  return res.ok;
}

// ==========================================
// SEED & INITIAL SYNC
// ==========================================
export async function seedInitialFirestoreData(data: {
  settings: SchoolSettings;
  classes: ClassRoom[];
  teachers: Teacher[];
  users: UserAccount[];
  students: Student[];
  attendance: AttendanceRecord[];
}): Promise<boolean> {
  try {
    try {
      const studentsSnap = await getDocs(query(collection(db, STUDENTS_COLLECTION), limit(1)));
      if (!studentsSnap.empty) {
        return false;
      }
    } catch (checkErr) {
      if (isFirestoreQuotaError(checkErr)) {
        console.warn('[Firestore] Quota reached during seed check; using local storage mode.');
        return false;
      }
      throw checkErr;
    }

    console.log('[Firestore] Seeding initial data to Cloud Firestore...');

    try {
      await setDoc(doc(db, SETTINGS_COLLECTION, 'general'), stripUndefined(data.settings));

      const classBatch = writeBatch(db);
      data.classes.forEach((cls) => {
        classBatch.set(doc(db, CLASSES_COLLECTION, cls.id), stripUndefined(cls));
      });
      await classBatch.commit();

      const teacherBatch = writeBatch(db);
      data.teachers.forEach((t) => {
        teacherBatch.set(doc(db, TEACHERS_COLLECTION, t.id), stripUndefined(t));
      });
      await teacherBatch.commit();

      const userBatch = writeBatch(db);
      data.users.forEach((u) => {
        userBatch.set(doc(db, USERS_COLLECTION, u.id), stripUndefined(u));
      });
      await userBatch.commit();

      const studentBatch = writeBatch(db);
      data.students.forEach((s) => {
        studentBatch.set(doc(db, STUDENTS_COLLECTION, s.id), stripUndefined(s));
      });
      await studentBatch.commit();

      if (data.attendance.length > 0) {
        const attBatch = writeBatch(db);
        data.attendance.forEach((a) => {
          attBatch.set(doc(db, ATTENDANCE_COLLECTION, a.id), stripUndefined(a));
        });
        await attBatch.commit();
      }
    } catch (writeErr) {
      if (isFirestoreQuotaError(writeErr)) {
        console.warn('[Firestore] Quota limit exceeded during seed writes; operating in local storage fallback mode.');
        return false;
      }
      throw writeErr;
    }

    console.log('[Firestore] Initial seeding completed successfully.');
    return true;
  } catch (err) {
    if (isFirestoreQuotaError(err)) {
      console.warn('[Firestore] Seed notice: Quota limit reached.');
      return false;
    }
    console.error('[Firestore] Error seeding initial data:', err);
    return false;
  }
}
