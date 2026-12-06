import { BerkasFileKind, BerkasFolder, MadrasahBerkas } from '../types';
import {
  deleteCloudBerkas,
  fetchCloudBerkasChunks,
  saveCloudBerkas,
} from '../services/firestoreService';

const DB_NAME = 'mi_rowosari_berkas_db';
const DB_VERSION = 1;
const BLOB_STORE = 'file_blobs';
export const BERKAS_META_STORAGE_KEY = 'mi_rowosari_berkas_meta_v1';
export const BERKAS_FOLDERS_STORAGE_KEY = 'mi_rowosari_berkas_folders_v1';

// Max binary size synced via chunked Firestore subcollection (4 MB raw ≈ 5.4 MB base64 ≈ 22 chunks)
export const MAX_CLOUD_FILE_BYTES = 4 * 1024 * 1024;
// Max local IndexedDB file size (50 MB)
export const MAX_LOCAL_FILE_BYTES = 50 * 1024 * 1024;
const CHUNK_CHAR_SIZE = 250000;

function openBerkasDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB tidak tersedia pada browser ini.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(BLOB_STORE)) {
        db.createObjectStore(BLOB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Gagal membuka IndexedDB.'));
  });
}

export async function putLocalBlob(fileId: string, blob: Blob): Promise<void> {
  const db = await openBerkasDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(BLOB_STORE, 'readwrite');
    tx.objectStore(BLOB_STORE).put(blob, fileId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Gagal menyimpan file lokal.'));
  });
}

export async function getLocalBlob(fileId: string): Promise<Blob | null> {
  try {
    const db = await openBerkasDb();
    return await new Promise<Blob | null>((resolve, reject) => {
      const tx = db.transaction(BLOB_STORE, 'readonly');
      const req = tx.objectStore(BLOB_STORE).get(fileId);
      req.onsuccess = () => resolve((req.result as Blob) || null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function deleteLocalBlob(fileId: string): Promise<void> {
  try {
    const db = await openBerkasDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(BLOB_STORE, 'readwrite');
      tx.objectStore(BLOB_STORE).delete(fileId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore cleanup errors
  }
}

export function loadCachedBerkasMeta(): MadrasahBerkas[] {
  try {
    const raw = localStorage.getItem(BERKAS_META_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCachedBerkasMeta(items: MadrasahBerkas[]): void {
  try {
    localStorage.setItem(BERKAS_META_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // ignore quota errors
  }
}

export function loadCachedBerkasFolders(): BerkasFolder[] {
  try {
    const raw = localStorage.getItem(BERKAS_FOLDERS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCachedBerkasFolders(folders: BerkasFolder[]): void {
  try {
    localStorage.setItem(BERKAS_FOLDERS_STORAGE_KEY, JSON.stringify(folders));
  } catch {
    // ignore quota errors
  }
}

export function detectFileKind(mimeType: string, fileName: string): BerkasFileKind {
  const mime = (mimeType || '').toLowerCase();
  const ext = (fileName.split('.').pop() || '').toLowerCase();
  if (
    mime.startsWith('image/') ||
    ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'svg'].includes(ext)
  ) {
    return 'image';
  }
  if (mime === 'application/pdf' || ext === 'pdf') {
    return 'pdf';
  }
  return 'document';
}

export function resolveMimeType(file: File): string {
  if (file.type) return file.type;
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  const map: Record<string, string> = {
    pdf: 'application/pdf',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    png: 'image/png',
    webp: 'image/webp',
    gif: 'image/gif',
    doc: 'application/msword',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    xls: 'application/vnd.ms-excel',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    ppt: 'application/vnd.ms-powerpoint',
    pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    csv: 'text/csv',
    txt: 'text/plain',
  };
  return map[ext] || 'application/octet-stream';
}

export function blobToBase64Chunks(blob: Blob): Promise<string[]> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      const base64 = commaIdx >= 0 ? result.slice(commaIdx + 1) : result;
      const chunks: string[] = [];
      for (let i = 0; i < base64.length; i += CHUNK_CHAR_SIZE) {
        chunks.push(base64.slice(i, i + CHUNK_CHAR_SIZE));
      }
      resolve(chunks);
    };
    reader.onerror = () => reject(reader.error || new Error('Gagal membaca file.'));
    reader.readAsDataURL(blob);
  });
}

export function base64ChunksToBlob(chunks: string[], mimeType: string): Blob {
  const base64 = chunks.join('');
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType || 'application/octet-stream' });
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error('Gagal mengonversi file.'));
    reader.readAsDataURL(blob);
  });
}

export async function getOrFetchBerkasBlob(berkas: MadrasahBerkas): Promise<Blob | null> {
  const local = await getLocalBlob(berkas.id);
  if (local) return local;

  if (berkas.hasCloudBlob) {
    const chunks = await fetchCloudBerkasChunks(berkas.id);
    if (chunks && chunks.length > 0) {
      const blob = base64ChunksToBlob(chunks, berkas.mimeType);
      await putLocalBlob(berkas.id, blob);
      return blob;
    }
  }
  return null;
}

export async function storeBerkasFile(
  meta: MadrasahBerkas,
  blob: Blob
): Promise<{ syncedToCloud: boolean; finalMeta: MadrasahBerkas }> {
  await putLocalBlob(meta.id, blob);

  let chunks: string[] = [];
  let syncedToCloud = false;
  if (blob.size <= MAX_CLOUD_FILE_BYTES) {
    chunks = await blobToBase64Chunks(blob);
  }

  const finalMeta: MadrasahBerkas = {
    ...meta,
    hasCloudBlob: chunks.length > 0,
    cloudChunkCount: chunks.length,
  };

  try {
    await saveCloudBerkas(finalMeta, chunks);
    syncedToCloud = chunks.length > 0;
  } catch (err) {
    console.warn('[BerkasStorage] Cloud upload fallback to local only:', err);
  }

  return { syncedToCloud, finalMeta };
}

export async function removeBerkasFile(berkas: MadrasahBerkas): Promise<void> {
  await deleteLocalBlob(berkas.id);
  try {
    await deleteCloudBerkas(berkas.id, berkas.cloudChunkCount || 0);
  } catch (err) {
    console.warn('[BerkasStorage] Cloud delete warning:', err);
  }
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
