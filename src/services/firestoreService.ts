import {
  collection,
  doc,
  getDocs,
  getDoc,
  getDocFromServer,
  setDoc,
  deleteDoc,
  onSnapshot,
  writeBatch,
  query,
  orderBy,
  limit,
  Unsubscribe,
} from 'firebase/firestore';
import { db, auth } from '../lib/firebase';
import {
  AttendanceRecord,
  BerkasFolder,
  ClassRoom,
  ExamInstrumentConfig,
  ExamMetaConfig,
  ExamScheduleItem,
  ExamType,
  GradeKatrolSheet,
  MadrasahBerkas,
  SchoolSettings,
  Student,
  TahfidzConfig,
  TahfidzStudentRecord,
  Teacher,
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

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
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
  const colRef = collection(db, CLASSES_COLLECTION);
  return onSnapshot(
    colRef,
    (snapshot) => {
      const items: ClassRoom[] = [];
      snapshot.forEach((d) => {
        items.push({ id: d.id, ...(d.data() as Omit<ClassRoom, 'id'>) });
      });
      callback(items);
    },
    (err) => {
      console.warn('[Firestore] Classes subscription error:', err);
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
  const colRef = collection(db, TEACHERS_COLLECTION);
  return onSnapshot(
    colRef,
    (snapshot) => {
      const items: Teacher[] = [];
      snapshot.forEach((d) => {
        items.push({ id: d.id, ...(d.data() as Omit<Teacher, 'id'>) });
      });
      callback(items);
    },
    (err) => {
      console.warn('[Firestore] Teachers subscription error:', err);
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
  const colRef = collection(db, USERS_COLLECTION);
  return onSnapshot(
    colRef,
    (snapshot) => {
      const items: UserAccount[] = [];
      snapshot.forEach((d) => {
        items.push({ id: d.id, ...(d.data() as Omit<UserAccount, 'id'>) });
      });
      callback(items);
    },
    (err) => {
      console.warn('[Firestore] Users subscription error:', err);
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
  const colRef = collection(db, STUDENTS_COLLECTION);
  return onSnapshot(
    colRef,
    (snapshot) => {
      const items: Student[] = [];
      snapshot.forEach((d) => {
        items.push({ id: d.id, ...(d.data() as Omit<Student, 'id'>) });
      });
      callback(items);
    },
    (err) => {
      console.warn('[Firestore] Students subscription error:', err);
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
      const items: AttendanceRecord[] = [];
      snapshot.forEach((d) => {
        items.push({ id: d.id, ...(d.data() as Omit<AttendanceRecord, 'id'>) });
      });
      callback(items);
    },
    (err) => {
      console.warn('[Firestore] Attendance subscription error:', err);
      onError?.(err);
    }
  );
}

export async function saveCloudAttendance(record: AttendanceRecord): Promise<void> {
  try {
    const docRef = doc(db, ATTENDANCE_COLLECTION, record.id);
    await setDoc(docRef, stripUndefined(record));
  } catch (err) {
    console.error('[Firestore] Error saving attendance record:', err);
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

// ==========================================
// EXAM SCHEDULES & CONFIGS (ASAS / ASAT)
// ==========================================
export function subscribeCloudExamSchedules(
  callback: (items: ExamScheduleItem[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const colRef = collection(db, EXAM_SCHEDULES_COLLECTION);
  return onSnapshot(
    colRef,
    (snapshot) => {
      const items: ExamScheduleItem[] = [];
      snapshot.forEach((d) => {
        items.push({ id: d.id, ...(d.data() as Omit<ExamScheduleItem, 'id'>) });
      });
      callback(items);
    },
    (err) => {
      console.warn('[Firestore] Exam schedules subscription error:', err);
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
export function subscribeCloudGradeKatrol(
  callback: (sheets: GradeKatrolSheet[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const colRef = collection(db, GRADE_KATROL_COLLECTION);
  return onSnapshot(
    colRef,
    (snapshot) => {
      const items: GradeKatrolSheet[] = [];
      snapshot.forEach((d) => {
        items.push({ id: d.id, ...(d.data() as Omit<GradeKatrolSheet, 'id'>) });
      });
      items.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
      callback(items);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.GET, GRADE_KATROL_COLLECTION);
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : err);
      }
    }
  );
}

export async function saveCloudGradeKatrol(sheet: GradeKatrolSheet): Promise<void> {
  const path = `${GRADE_KATROL_COLLECTION}/${sheet.id}`;
  try {
    const docRef = doc(db, GRADE_KATROL_COLLECTION, sheet.id);
    await setDoc(docRef, stripUndefined(sheet));
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteCloudGradeKatrol(id: string): Promise<void> {
  const path = `${GRADE_KATROL_COLLECTION}/${id}`;
  try {
    const docRef = doc(db, GRADE_KATROL_COLLECTION, id);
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
  const path = `${TAHFIDZ_CONFIGS_COLLECTION}/${config.id}`;
  try {
    await setDoc(doc(db, TAHFIDZ_CONFIGS_COLLECTION, config.id), stripUndefined(config));
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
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
    // Check if students collection is empty
    const studentsSnap = await getDocs(query(collection(db, STUDENTS_COLLECTION), limit(1)));
    if (!studentsSnap.empty) {
      // Data already seeded
      return false;
    }

    console.log('[Firestore] Seeding initial data to Cloud Firestore...');

    // 1. Settings
    await setDoc(doc(db, SETTINGS_COLLECTION, 'general'), stripUndefined(data.settings));

    // 2. Classes
    const classBatch = writeBatch(db);
    data.classes.forEach((cls) => {
      classBatch.set(doc(db, CLASSES_COLLECTION, cls.id), stripUndefined(cls));
    });
    await classBatch.commit();

    // 3. Teachers
    const teacherBatch = writeBatch(db);
    data.teachers.forEach((t) => {
      teacherBatch.set(doc(db, TEACHERS_COLLECTION, t.id), stripUndefined(t));
    });
    await teacherBatch.commit();

    // 4. Users
    const userBatch = writeBatch(db);
    data.users.forEach((u) => {
      userBatch.set(doc(db, USERS_COLLECTION, u.id), stripUndefined(u));
    });
    await userBatch.commit();

    // 5. Students
    const studentBatch = writeBatch(db);
    data.students.forEach((s) => {
      studentBatch.set(doc(db, STUDENTS_COLLECTION, s.id), stripUndefined(s));
    });
    await studentBatch.commit();

    // 6. Attendance
    const attBatch = writeBatch(db);
    data.attendance.forEach((a) => {
      attBatch.set(doc(db, ATTENDANCE_COLLECTION, a.id), stripUndefined(a));
    });
    await attBatch.commit();

    console.log('[Firestore] Initial seeding completed successfully.');
    return true;
  } catch (err) {
    console.error('[Firestore] Error seeding initial data:', err);
    return false;
  }
}
