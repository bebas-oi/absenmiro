import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import pdfWorkerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import {
  ArrowLeft,
  Check,
  ChevronRight,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  File as FileIcon,
  FileSpreadsheet,
  FileText,
  Folder,
  FolderInput,
  FolderOpen,
  FolderPlus,
  Grid,
  Image as ImageIcon,
  Layers,
  List,
  Loader2,
  Printer,
  RotateCw,
  Search,
  Trash2,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
import { useApp } from '../context/AppContext';
import {
  BerkasCategory,
  BerkasFileKind,
  BerkasFolder,
  BerkasFolderColor,
  MadrasahBerkas,
} from '../types';
import {
  batchSaveCloudBerkasFolders,
  batchUpdateCloudBerkasFolder,
  deleteCloudBerkasFolder,
  saveCloudBerkasFolder,
  subscribeCloudBerkas,
  subscribeCloudBerkasFolders,
  updateCloudBerkasMeta,
} from '../services/firestoreService';
import {
  MAX_CLOUD_FILE_BYTES,
  MAX_LOCAL_FILE_BYTES,
  blobToDataUrl,
  detectFileKind,
  formatBytes,
  getLocalBlob,
  getOrFetchBerkasBlob,
  loadCachedBerkasFolders,
  loadCachedBerkasMeta,
  removeBerkasFile,
  resolveMimeType,
  saveCachedBerkasFolders,
  saveCachedBerkasMeta,
  storeBerkasFile,
} from '../utils/berkasStorage';
import { buildOfficialKopHtml, printHtmlDocument } from '../utils/printUtils';
import {
  showConfirmDialog,
  showErrorToast,
  showInfoToast,
  showSuccessToast,
  showWarningToast,
} from '../utils/alerts';

const BERKAS_CATEGORY_OPTIONS: { value: BerkasCategory; label: string }[] = [
  { value: 'sk_legalitas', label: 'SK & Legalitas' },
  { value: 'akreditasi', label: 'Akreditasi' },
  { value: 'keuangan_bos', label: 'Keuangan & BOS' },
  { value: 'kurikulum_jadwal', label: 'Kurikulum & Jadwal' },
  { value: 'kesiswaan', label: 'Kesiswaan' },
  { value: 'sarpras_foto', label: 'Sarpras & Foto' },
  { value: 'surat_arsip', label: 'Arsip Surat' },
  { value: 'lainnya', label: 'Lainnya' },
];

const CATEGORY_LABEL_MAP: Record<BerkasCategory, string> = BERKAS_CATEGORY_OPTIONS.reduce(
  (acc, item) => {
    acc[item.value] = item.label;
    return acc;
  },
  {} as Record<BerkasCategory, string>
);

const FOLDER_COLOR_OPTIONS: {
  value: BerkasFolderColor;
  label: string;
  iconBoxClass: string;
  dotClass: string;
  badgeClass: string;
}[] = [
  {
    value: 'emerald',
    label: 'Hijau',
    iconBoxClass: 'bg-emerald-50 border-emerald-200 text-emerald-600',
    dotClass: 'bg-emerald-500',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  {
    value: 'blue',
    label: 'Biru',
    iconBoxClass: 'bg-blue-50 border-blue-200 text-blue-600',
    dotClass: 'bg-blue-500',
    badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
  },
  {
    value: 'amber',
    label: 'Kuning',
    iconBoxClass: 'bg-amber-50 border-amber-200 text-amber-600',
    dotClass: 'bg-amber-500',
    badgeClass: 'bg-amber-50 text-amber-700 border-amber-200',
  },
  {
    value: 'rose',
    label: 'Merah',
    iconBoxClass: 'bg-rose-50 border-rose-200 text-rose-600',
    dotClass: 'bg-rose-500',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
  },
  {
    value: 'violet',
    label: 'Ungu',
    iconBoxClass: 'bg-violet-50 border-violet-200 text-violet-600',
    dotClass: 'bg-violet-500',
    badgeClass: 'bg-violet-50 text-violet-700 border-violet-200',
  },
  {
    value: 'slate',
    label: 'Abu',
    iconBoxClass: 'bg-slate-100 border-slate-200 text-slate-600',
    dotClass: 'bg-slate-500',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
  },
];

const FOLDER_COLOR_MAP: Record<
  BerkasFolderColor,
  (typeof FOLDER_COLOR_OPTIONS)[number]
> = FOLDER_COLOR_OPTIONS.reduce(
  (acc, opt) => {
    acc[opt.value] = opt;
    return acc;
  },
  {} as Record<BerkasFolderColor, (typeof FOLDER_COLOR_OPTIONS)[number]>
);

const ACCEPT_FILE_ATTR =
  'image/*,application/pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.rtf,.odt,.ods,.odp';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function getFileExtension(fileName: string): string {
  const parts = fileName.split('.');
  return parts.length > 1 ? (parts.pop() || '').toLowerCase() : '';
}

function stripExtension(fileName: string): string {
  const idx = fileName.lastIndexOf('.');
  return idx > 0 ? fileName.slice(0, idx) : fileName;
}

function isSpreadsheetFile(berkas: MadrasahBerkas): boolean {
  const ext = getFileExtension(berkas.fileName);
  return ['xlsx', 'xls', 'csv', 'ods'].includes(ext);
}

function isPlainTextFile(berkas: MadrasahBerkas): boolean {
  const ext = getFileExtension(berkas.fileName);
  return (
    berkas.mimeType.startsWith('text/') ||
    ['txt', 'md', 'json', 'log', 'xml'].includes(ext)
  );
}

function formatDateTimeId(ts: number): string {
  if (!ts) return '-';
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(new Date(ts));
}

function getKindLabel(berkas: MadrasahBerkas): string {
  if (berkas.fileKind === 'image') return 'Gambar';
  if (berkas.fileKind === 'pdf') return 'PDF';
  const ext = getFileExtension(berkas.fileName).toUpperCase();
  return ext ? `Dokumen (${ext})` : 'Dokumen';
}

interface SheetPreviewData {
  name: string;
  rows: string[][];
  htmlTable: string;
}

interface PdfPageRender {
  pageNumber: number;
  dataUrl: string;
  width: number;
  height: number;
}

async function renderPdfBlobToImages(
  blob: Blob,
  scale = 1.6,
  mimeType: 'image/png' | 'image/jpeg' = 'image/png',
  maxPages = 50
): Promise<PdfPageRender[]> {
  const buffer = await blob.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
  const pdfDoc = await loadingTask.promise;
  try {
    const pageCount = Math.min(pdfDoc.numPages, maxPages);
    const pages: PdfPageRender[] = [];
    for (let pageNum = 1; pageNum <= pageCount; pageNum += 1) {
      const page = await pdfDoc.getPage(pageNum);
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.floor(viewport.width));
      canvas.height = Math.max(1, Math.floor(viewport.height));
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      await page.render({ canvas, viewport }).promise;
      pages.push({
        pageNumber: pageNum,
        dataUrl:
          mimeType === 'image/jpeg'
            ? canvas.toDataURL('image/jpeg', 0.92)
            : canvas.toDataURL('image/png'),
        width: canvas.width,
        height: canvas.height,
      });
    }
    return pages;
  } finally {
    await loadingTask.destroy();
  }
}

export const BerkasView: React.FC = () => {
  const { isGuru, currentUser, activeAcademicYear, academicYears } = useApp();
  const canManage = !isGuru;

  const [files, setFiles] = useState<MadrasahBerkas[]>(() =>
    loadCachedBerkasMeta().sort((a, b) => (b.uploadedAt || 0) - (a.uploadedAt || 0))
  );
  const [folders, setFolders] = useState<BerkasFolder[]>(() =>
    loadCachedBerkasFolders().sort((a, b) => a.name.localeCompare(b.name, 'id'))
  );
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null);
  const [browseScope, setBrowseScope] = useState<'folder' | 'all'>('folder');
  const [searchQuery, setSearchQuery] = useState('');
  const [kindFilter, setKindFilter] = useState<'all' | BerkasFileKind>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | BerkasCategory>('all');
  const [yearFilter, setYearFilter] = useState<string>('all');
  const [viewMode, setViewMode] = useState<'table' | 'grid'>('table');

  // Thumbnails cache (ObjectURLs for local/cloud-cached image files)
  const [thumbUrls, setThumbUrls] = useState<Record<string, string>>({});
  const thumbUrlsRef = useRef<Record<string, string>>({});

  // Upload modal & drag state
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [dragOverFolderId, setDragOverFolderId] = useState<string | null>(null);
  const [draggingFileId, setDraggingFileId] = useState<string | null>(null);
  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadCategory, setUploadCategory] = useState<BerkasCategory>('sk_legalitas');
  const [uploadFolderId, setUploadFolderId] = useState<string>('');
  const [uploadYear, setUploadYear] = useState<string>(activeAcademicYear || '2025/2026');
  const [uploadNotes, setUploadNotes] = useState('');
  const [isUploading, setIsUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Edit metadata modal
  const [editingItem, setEditingItem] = useState<MadrasahBerkas | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editCategory, setEditCategory] = useState<BerkasCategory>('sk_legalitas');
  const [editFolderId, setEditFolderId] = useState<string>('');
  const [editYear, setEditYear] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  // Folder create/edit modal
  const [isFolderModalOpen, setIsFolderModalOpen] = useState(false);
  const [editingFolder, setEditingFolder] = useState<BerkasFolder | null>(null);
  const [folderNameInput, setFolderNameInput] = useState('');
  const [folderParentInput, setFolderParentInput] = useState<string>('');
  const [folderColorInput, setFolderColorInput] = useState<BerkasFolderColor>('emerald');
  const [folderDescInput, setFolderDescInput] = useState('');
  const [isSavingFolder, setIsSavingFolder] = useState(false);

  // Multi-select & move to folder modal
  const [selectedFileIds, setSelectedFileIds] = useState<string[]>([]);
  const [moveTargets, setMoveTargets] = useState<MadrasahBerkas[]>([]);
  const [isMoveModalOpen, setIsMoveModalOpen] = useState(false);
  const [moveDestFolderId, setMoveDestFolderId] = useState<string>('');
  const [isMovingFiles, setIsMovingFiles] = useState(false);

  // Preview modal state
  const [previewItem, setPreviewItem] = useState<MadrasahBerkas | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewBlob, setPreviewBlob] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewText, setPreviewText] = useState<string | null>(null);
  const [previewSheets, setPreviewSheets] = useState<SheetPreviewData[] | null>(null);
  const [previewPdfPages, setPreviewPdfPages] = useState<PdfPageRender[] | null>(null);
  const [pdfPreviewFallback, setPdfPreviewFallback] = useState(false);
  const [activeSheetIdx, setActiveSheetIdx] = useState(0);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [imageZoom, setImageZoom] = useState(100);
  const [imageRotate, setImageRotate] = useState(0);

  // Busy indicator for per-item print/download/delete actions
  const [busyId, setBusyId] = useState<string | null>(null);

  // Sync Firestore subscription for files and folders
  useEffect(() => {
    const unsubFiles = subscribeCloudBerkas(
      (cloudFiles) => {
        const sorted = [...cloudFiles].sort(
          (a, b) => (b.uploadedAt || 0) - (a.uploadedAt || 0)
        );
        setFiles(sorted);
        saveCachedBerkasMeta(sorted);
        setIsLoading(false);
      },
      () => {
        setIsLoading(false);
      }
    );

    const unsubFolders = subscribeCloudBerkasFolders((cloudFolders) => {
      const sorted = [...cloudFolders].sort((a, b) => a.name.localeCompare(b.name, 'id'));
      setFolders(sorted);
      saveCachedBerkasFolders(sorted);
    });

    return () => {
      unsubFiles();
      unsubFolders();
    };
  }, []);

  // Keep upload year synced if user hasn't opened modal yet
  useEffect(() => {
    if (!isUploadModalOpen && activeAcademicYear) {
      setUploadYear(activeAcademicYear);
    }
  }, [activeAcademicYear, isUploadModalOpen]);

  // Manage local thumbnail ObjectURLs cleanly
  useEffect(() => {
    let cancelled = false;
    const loadThumbs = async () => {
      const imageItems = files.filter((f) => f.fileKind === 'image').slice(0, 40);
      const nextEntries: Record<string, string> = {};

      for (const item of imageItems) {
        if (thumbUrlsRef.current[item.id]) {
          nextEntries[item.id] = thumbUrlsRef.current[item.id];
          continue;
        }
        const localBlob = await getLocalBlob(item.id);
        if (cancelled) return;
        if (localBlob) {
          nextEntries[item.id] = URL.createObjectURL(localBlob);
        } else if (item.hasCloudBlob && viewMode === 'grid') {
          const fetched = await getOrFetchBerkasBlob(item);
          if (cancelled) return;
          if (fetched) {
            nextEntries[item.id] = URL.createObjectURL(fetched);
          }
        }
      }

      // Revoke stale URLs
      Object.keys(thumbUrlsRef.current).forEach((id) => {
        const url = thumbUrlsRef.current[id];
        if (!nextEntries[id] && url) {
          URL.revokeObjectURL(url);
        }
      });

      thumbUrlsRef.current = nextEntries;
      if (!cancelled) {
        setThumbUrls(nextEntries);
      }
    };

    loadThumbs();
    return () => {
      cancelled = true;
    };
  }, [files, viewMode]);

  useEffect(() => {
    return () => {
      Object.keys(thumbUrlsRef.current).forEach((id) => {
        const url = thumbUrlsRef.current[id];
        if (url) URL.revokeObjectURL(url);
      });
      thumbUrlsRef.current = {};
    };
  }, []);

  // Clean up preview ObjectURL when preview closes or changes
  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  const folderMap = useMemo(() => {
    const map = new Map<string, BerkasFolder>();
    folders.forEach((folder) => map.set(folder.id, folder));
    return map;
  }, [folders]);

  // If currentFolderId no longer exists (e.g. deleted remotely), return to root cleanly
  useEffect(() => {
    if (currentFolderId && folders.length > 0 && !folderMap.has(currentFolderId)) {
      setCurrentFolderId(null);
    }
  }, [currentFolderId, folders.length, folderMap]);

  // Prune stale file selections
  useEffect(() => {
    const validSet = new Set(files.map((f) => f.id));
    setSelectedFileIds((prev) => {
      const next = prev.filter((id) => validSet.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [files]);

  const currentFolder = useMemo(
    () => (currentFolderId ? folderMap.get(currentFolderId) || null : null),
    [currentFolderId, folderMap]
  );

  // Breadcrumb path from Root down to currentFolder
  const folderBreadcrumbs = useMemo(() => {
    const trail: BerkasFolder[] = [];
    const seen = new Set<string>();
    let cursorId = currentFolderId;
    while (cursorId && !seen.has(cursorId)) {
      seen.add(cursorId);
      const found = folderMap.get(cursorId);
      if (!found) break;
      trail.unshift(found);
      cursorId = found.parentId || null;
    }
    return trail;
  }, [currentFolderId, folderMap]);

  // Indented folder select options for dropdowns (handles arbitrary nesting safely)
  const folderOptions = useMemo(() => {
    const result: { id: string; label: string; depth: number; folder: BerkasFolder }[] = [];
    const visited = new Set<string>();

    const walk = (parentId: string | undefined, depth: number) => {
      const children = folders
        .filter((f) => (f.parentId || '') === (parentId || ''))
        .sort((a, b) => a.name.localeCompare(b.name, 'id'));
      children.forEach((child) => {
        if (visited.has(child.id)) return;
        visited.add(child.id);
        const prefix = depth > 0 ? `${'— '.repeat(depth)}` : '';
        result.push({
          id: child.id,
          label: `${prefix}${child.name}`,
          depth,
          folder: child,
        });
        walk(child.id, depth + 1);
      });
    };

    walk(undefined, 0);
    // Catch any orphaned folders if parent missing
    folders.forEach((f) => {
      if (!visited.has(f.id)) {
        result.push({ id: f.id, label: f.name, depth: 0, folder: f });
      }
    });
    return result;
  }, [folders]);

  const getFolderPathLabel = useCallback(
    (folderId?: string) => {
      if (!folderId) return 'Utama (Di Luar Folder)';
      const parts: string[] = [];
      const seen = new Set<string>();
      let cursor: string | undefined = folderId;
      while (cursor && !seen.has(cursor)) {
        seen.add(cursor);
        const f = folderMap.get(cursor);
        if (!f) break;
        parts.unshift(f.name);
        cursor = f.parentId;
      }
      return parts.length > 0 ? parts.join(' / ') : 'Utama (Di Luar Folder)';
    },
    [folderMap]
  );

  // Per-folder direct + recursive counts and byte sizes
  const folderStatsMap = useMemo(() => {
    const statsMap = new Map<
      string,
      { directFiles: number; totalFiles: number; subfolders: number; totalBytes: number }
    >();
    folders.forEach((f) => {
      statsMap.set(f.id, { directFiles: 0, totalFiles: 0, subfolders: 0, totalBytes: 0 });
    });

    folders.forEach((f) => {
      if (f.parentId && statsMap.has(f.parentId)) {
        statsMap.get(f.parentId)!.subfolders += 1;
      }
    });

    files.forEach((file) => {
      if (!file.folderId || !folderMap.has(file.folderId)) return;
      const direct = statsMap.get(file.folderId);
      if (direct) direct.directFiles += 1;

      const seen = new Set<string>();
      let cursor: string | undefined = file.folderId;
      while (cursor && !seen.has(cursor)) {
        seen.add(cursor);
        const st = statsMap.get(cursor);
        if (st) {
          st.totalFiles += 1;
          st.totalBytes += file.fileSize || 0;
        }
        cursor = folderMap.get(cursor)?.parentId;
      }
    });

    return statsMap;
  }, [files, folders, folderMap]);

  const availableYears = useMemo(() => {
    const set = new Set<string>(academicYears);
    files.forEach((f) => {
      if (f.academicYear) set.add(f.academicYear);
    });
    return Array.from(set);
  }, [academicYears, files]);

  const hasActiveFilter =
    searchQuery.trim() !== '' ||
    kindFilter !== 'all' ||
    categoryFilter !== 'all' ||
    yearFilter !== 'all';

  // Files in active scope (current folder when in folder mode and no global search, or all files when searching / browseScope==='all')
  const scopedFilesBase = useMemo(() => {
    if (browseScope === 'all' || hasActiveFilter) {
      return files;
    }
    if (currentFolderId) {
      return files.filter((f) => f.folderId === currentFolderId);
    }
    return files.filter((f) => !f.folderId || !folderMap.has(f.folderId));
  }, [files, browseScope, hasActiveFilter, currentFolderId, folderMap]);

  // Visible folders in current view
  const visibleFolders = useMemo(() => {
    if (browseScope === 'all' && !searchQuery.trim()) return [];
    const q = searchQuery.trim().toLowerCase();
    if (q) {
      return folders.filter(
        (f) =>
          f.name.toLowerCase().includes(q) ||
          (f.description || '').toLowerCase().includes(q)
      );
    }
    if (hasActiveFilter) return [];
    return folders
      .filter((f) => (f.parentId || '') === (currentFolderId || ''))
      .sort((a, b) => a.name.localeCompare(b.name, 'id'));
  }, [folders, browseScope, searchQuery, hasActiveFilter, currentFolderId]);

  const stats = useMemo(() => {
    let images = 0;
    let pdfs = 0;
    let documents = 0;
    let totalBytes = 0;
    files.forEach((f) => {
      totalBytes += f.fileSize || 0;
      if (f.fileKind === 'image') images += 1;
      else if (f.fileKind === 'pdf') pdfs += 1;
      else documents += 1;
    });
    return {
      total: files.length,
      foldersCount: folders.length,
      images,
      pdfs,
      documents,
      totalBytes,
    };
  }, [files, folders.length]);

  const filteredFiles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return scopedFilesBase.filter((item) => {
      if (kindFilter !== 'all' && item.fileKind !== kindFilter) return false;
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (yearFilter !== 'all' && item.academicYear !== yearFilter) return false;
      if (!q) return true;
      const folderName = item.folderId ? folderMap.get(item.folderId)?.name || '' : '';
      return (
        item.title.toLowerCase().includes(q) ||
        item.fileName.toLowerCase().includes(q) ||
        (item.notes || '').toLowerCase().includes(q) ||
        folderName.toLowerCase().includes(q) ||
        (CATEGORY_LABEL_MAP[item.category] || '').toLowerCase().includes(q)
      );
    });
  }, [scopedFilesBase, searchQuery, kindFilter, categoryFilter, yearFilter, folderMap]);

  const resetFilters = () => {
    setSearchQuery('');
    setKindFilter('all');
    setCategoryFilter('all');
    setYearFilter('all');
  };

  // Validate and stage files for upload
  const stageFilesForUpload = useCallback(
    (incomingList: FileList | File[]) => {
      if (!canManage) return;
      const incoming = Array.from(incomingList);
      if (incoming.length === 0) return;

      const valid: File[] = [];
      let rejectedCount = 0;
      incoming.forEach((file) => {
        if (file.size <= 0 || file.size > MAX_LOCAL_FILE_BYTES) {
          rejectedCount += 1;
        } else {
          valid.push(file);
        }
      });

      if (rejectedCount > 0) {
        showWarningToast(
          `${rejectedCount} file dilewati karena ukuran melebihi 50 MB atau kosong.`
        );
      }
      if (valid.length === 0) return;

      setPendingFiles(valid);
      setUploadTitle(valid.length === 1 ? stripExtension(valid[0].name) : '');
      setUploadFolderId(currentFolderId || '');
      setUploadYear(activeAcademicYear || '2025/2026');
      setUploadNotes('');
      setIsUploadModalOpen(true);
    },
    [activeAcademicYear, canManage, currentFolderId]
  );

  const handleDropOnZone = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingOver(false);
    setDragOverFolderId(null);
    setDraggingFileId(null);
    if (!canManage) return;
    // Ignore internal file drag-to-folder events
    if (e.dataTransfer?.types?.includes('application/x-berkas-id')) return;
    if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
      stageFilesForUpload(e.dataTransfer.files);
    }
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage || pendingFiles.length === 0 || isUploading) return;

    setIsUploading(true);
    const now = Date.now();
    const uploader = currentUser?.name || currentUser?.username || 'Admin';
    const createdItems: MadrasahBerkas[] = [];
    let cloudCount = 0;
    let localOnlyCount = 0;

    try {
      for (let i = 0; i < pendingFiles.length; i += 1) {
        const file = pendingFiles[i];
        const mime = resolveMimeType(file);
        const kind = detectFileKind(mime, file.name);
        const id = `berkas-${now + i}-${Math.random().toString(36).slice(2, 7)}`;

        let title = stripExtension(file.name);
        if (pendingFiles.length === 1 && uploadTitle.trim()) {
          title = uploadTitle.trim();
        } else if (pendingFiles.length > 1 && uploadTitle.trim()) {
          title = `${uploadTitle.trim()} - ${stripExtension(file.name)}`;
        }

        const meta: MadrasahBerkas = {
          id,
          title: title.slice(0, 200),
          category: uploadCategory,
          ...(uploadFolderId ? { folderId: uploadFolderId } : {}),
          academicYear: (uploadYear || activeAcademicYear || '2025/2026').trim(),
          fileName: file.name.slice(0, 260),
          mimeType: mime.slice(0, 160),
          fileKind: kind,
          fileSize: file.size,
          ...(uploadNotes.trim() ? { notes: uploadNotes.trim().slice(0, 1000) } : {}),
          uploadedBy: uploader,
          uploadedAt: now + i,
          updatedAt: now + i,
        };

        const { syncedToCloud, finalMeta } = await storeBerkasFile(meta, file);
        createdItems.push(finalMeta);
        if (syncedToCloud) cloudCount += 1;
        else localOnlyCount += 1;
      }

      setFiles((prev) => {
        const existingIds = new Set(createdItems.map((item) => item.id));
        const merged = [...createdItems, ...prev.filter((p) => !existingIds.has(p.id))].sort(
          (a, b) => (b.uploadedAt || 0) - (a.uploadedAt || 0)
        );
        saveCachedBerkasMeta(merged);
        return merged;
      });

      setIsUploadModalOpen(false);
      setPendingFiles([]);
      setUploadTitle('');
      setUploadNotes('');
      if (fileInputRef.current) fileInputRef.current.value = '';

      if (localOnlyCount > 0 && cloudCount === 0) {
        showSuccessToast(
          `${createdItems.length} berkas tersimpan di perangkat (ukuran > 4 MB disimpan lokal).`
        );
      } else if (localOnlyCount > 0) {
        showSuccessToast(
          `${cloudCount} berkas tersinkron cloud & ${localOnlyCount} berkas tersimpan lokal.`
        );
      } else {
        showSuccessToast(`${createdItems.length} berkas berhasil diunggah & disinkronkan.`);
      }
    } catch (err) {
      console.error('[BerkasView] Upload gagal:', err);
      showErrorToast('Gagal mengunggah berkas. Silakan coba lagi.');
    } finally {
      setIsUploading(false);
    }
  };

  // Load preview for modal
  const handleOpenPreview = async (item: MadrasahBerkas) => {
    setPreviewItem(item);
    setPreviewLoading(true);
    setPreviewBlob(null);
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }
    setPreviewUrl(null);
    setPreviewText(null);
    setPreviewSheets(null);
    setPreviewPdfPages(null);
    setPdfPreviewFallback(false);
    setActiveSheetIdx(0);
    setPreviewError(null);
    setImageZoom(100);
    setImageRotate(0);

    try {
      const blob = await getOrFetchBerkasBlob(item);
      if (!blob) {
        setPreviewError(
          item.hasCloudBlob
            ? 'File tidak dapat diunduh dari cloud. Periksa koneksi internet Anda.'
            : 'Berkas ini melebihi batas sinkronisasi cloud (4 MB) dan hanya tersimpan di perangkat tempat file pertama kali diunggah.'
        );
        return;
      }

      setPreviewBlob(blob);
      const objectUrl = URL.createObjectURL(blob);
      setPreviewUrl(objectUrl);

      if (item.fileKind === 'pdf') {
        try {
          const pages = await renderPdfBlobToImages(blob, 1.7, 'image/png');
          setPreviewPdfPages(pages);
        } catch (pdfErr) {
          console.warn('[BerkasView] PDF inline render fallback to new tab:', pdfErr);
          setPdfPreviewFallback(true);
        }
      } else if (isSpreadsheetFile(item)) {
        const buffer = await blob.arrayBuffer();
        const workbook = XLSX.read(buffer, { type: 'array' });
        const sheets: SheetPreviewData[] = workbook.SheetNames.map((name) => {
          const ws = workbook.Sheets[name];
          const rows = XLSX.utils.sheet_to_json<string[]>(ws, {
            header: 1,
            raw: false,
            defval: '',
          });
          const htmlTable = XLSX.utils.sheet_to_html(ws, { editable: false });
          return {
            name,
            rows: rows.slice(0, 300).map((r) => r.map((c) => String(c ?? ''))),
            htmlTable,
          };
        });
        setPreviewSheets(sheets);
      } else if (isPlainTextFile(item)) {
        const text = await blob.text();
        setPreviewText(text);
      }
    } catch (err) {
      console.error('[BerkasView] Preview error:', err);
      setPreviewError('Terjadi kendala saat membuka pratinjau file.');
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleClosePreview = () => {
    setPreviewItem(null);
    setPreviewBlob(null);
    setPreviewText(null);
    setPreviewSheets(null);
    setPreviewPdfPages(null);
    setPdfPreviewFallback(false);
    setPreviewError(null);
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
    }
  };

  // Download file
  const handleDownload = async (item: MadrasahBerkas, existingBlob?: Blob | null) => {
    setBusyId(item.id);
    try {
      const blob = existingBlob || (await getOrFetchBerkasBlob(item));
      if (!blob) {
        showWarningToast('File belum tersedia di perangkat ini.');
        return;
      }
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = item.fileName || `${item.title}.bin`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showSuccessToast(`Mengunduh "${item.fileName}"`);
    } catch (err) {
      console.error('[BerkasView] Download error:', err);
      showErrorToast('Gagal mengunduh file.');
    } finally {
      setBusyId(null);
    }
  };

  // Print file cleanly without window.open for PDF
  const printPdfBlobViaIframe = (blob: Blob, title: string) => {
    const existing = document.getElementById('mi-berkas-pdf-print-frame');
    if (existing) existing.remove();

    const pdfUrl = URL.createObjectURL(blob);
    const iframe = document.createElement('iframe');
    iframe.id = 'mi-berkas-pdf-print-frame';
    iframe.title = title;
    iframe.style.position = 'fixed';
    iframe.style.left = '-10000px';
    iframe.style.top = '0';
    iframe.style.width = '210mm';
    iframe.style.height = '297mm';
    iframe.style.border = '0';
    iframe.style.opacity = '0';
    iframe.style.pointerEvents = 'none';
    iframe.src = pdfUrl;

    let triggered = false;
    const triggerPrint = () => {
      if (triggered) return;
      triggered = true;
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } catch {
        showWarningToast('Browser memblokir cetak PDF otomatis. Gunakan Pratinjau -> Cetak atau Download PDF.');
      }
      setTimeout(() => {
        iframe.remove();
        URL.revokeObjectURL(pdfUrl);
      }, 60000);
    };

    iframe.onload = () => {
      setTimeout(triggerPrint, 450);
    };
    document.body.appendChild(iframe);
  };

  const handlePrint = async (item: MadrasahBerkas, existingBlob?: Blob | null) => {
    setBusyId(item.id);
    try {
      const blob = existingBlob || (await getOrFetchBerkasBlob(item));
      if (!blob) {
        showWarningToast('File belum tersedia di perangkat ini untuk dicetak.');
        return;
      }

      if (item.fileKind === 'image') {
        const dataUrl = await blobToDataUrl(blob);
        const html = `
          <!doctype html>
          <html lang="id">
          <head>
            <meta charset="utf-8" />
            <title>Cetak Berkas - ${escapeHtml(item.title)}</title>
            <style>
              @page { size: A4; margin: 10mm; }
              * { box-sizing: border-box; }
              body { margin: 0; font-family: 'Plus Jakarta Sans', Arial, sans-serif; color: #0f172a; background: #fff; }
              .sheet { width: 100%; min-height: 277mm; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; }
              img { max-width: 100%; max-height: 262mm; object-fit: contain; display: block; }
              .caption { font-size: 10px; color: #475569; text-align: center; }
            </style>
          </head>
          <body>
            <div class="sheet">
              <img src="${dataUrl}" alt="${escapeHtml(item.title)}" />
              <div class="caption">${escapeHtml(item.title)} (${escapeHtml(item.fileName)})</div>
            </div>
          </body>
          </html>
        `;
        printHtmlDocument(html);
        return;
      }

      if (item.fileKind === 'pdf') {
        try {
          const pdfPages = await renderPdfBlobToImages(blob, 2.0, 'image/jpeg');
          if (pdfPages.length > 0) {
            const pagesHtml = pdfPages
              .map(
                (p) => `
                  <div class="pdf-page">
                    <img src="${p.dataUrl}" alt="${escapeHtml(item.title)} - Halaman ${p.pageNumber}" />
                  </div>
                `
              )
              .join('');
            const html = `
              <!doctype html>
              <html lang="id">
              <head>
                <meta charset="utf-8" />
                <title>Cetak PDF - ${escapeHtml(item.title)}</title>
                <style>
                  @page { size: A4; margin: 0; }
                  * { box-sizing: border-box; }
                  body { margin: 0; background: #fff; }
                  .pdf-page {
                    width: 100%;
                    page-break-after: always;
                    break-after: page;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                  }
                  .pdf-page:last-child {
                    page-break-after: auto;
                    break-after: auto;
                  }
                  .pdf-page img {
                    width: 100%;
                    height: auto;
                    max-height: 297mm;
                    object-fit: contain;
                    display: block;
                  }
                </style>
              </head>
              <body>${pagesHtml}</body>
              </html>
            `;
            printHtmlDocument(html);
            return;
          }
        } catch (pdfPrintErr) {
          console.warn('[BerkasView] PDF canvas print fallback to iframe:', pdfPrintErr);
        }
        printPdfBlobViaIframe(blob, item.title);
        return;
      }

      if (isSpreadsheetFile(item)) {
        const buffer = await blob.arrayBuffer();
        const workbook = XLSX.read(buffer, { type: 'array' });
        const sheetName = workbook.SheetNames[0];
        const sheet = workbook.Sheets[sheetName];
        const tableHtml = sheet ? XLSX.utils.sheet_to_html(sheet) : '<p>Sheet kosong</p>';
        const html = `
          <!doctype html>
          <html lang="id">
          <head>
            <meta charset="utf-8" />
            <title>Cetak Dokumen - ${escapeHtml(item.title)}</title>
            <style>
              @page { size: A4 landscape; margin: 12mm; }
              body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; font-size: 11px; }
              h2 { margin: 0 0 4px 0; font-size: 14px; }
              .meta { margin-bottom: 10px; color: #475569; font-size: 10px; }
              table { width: 100%; border-collapse: collapse; font-size: 10px; }
              th, td { border: 1px solid #cbd5e1; padding: 4px 6px; text-align: left; }
            </style>
          </head>
          <body>
            ${buildOfficialKopHtml(window.location.origin, { compact: true })}
            <h2>${escapeHtml(item.title)}</h2>
            <div class="meta">File: ${escapeHtml(item.fileName)} · Kategori: ${escapeHtml(
              CATEGORY_LABEL_MAP[item.category]
            )} · TA: ${escapeHtml(item.academicYear)} · Sheet: ${escapeHtml(sheetName || '-')}</div>
            ${tableHtml}
          </body>
          </html>
        `;
        printHtmlDocument(html);
        return;
      }

      if (isPlainTextFile(item)) {
        const text = await blob.text();
        const html = `
          <!doctype html>
          <html lang="id">
          <head>
            <meta charset="utf-8" />
            <title>Cetak Dokumen - ${escapeHtml(item.title)}</title>
            <style>
              @page { size: A4; margin: 15mm; }
              body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; }
              h2 { margin: 0 0 4px 0; font-size: 15px; }
              .meta { margin-bottom: 12px; color: #475569; font-size: 11px; }
              pre { white-space: pre-wrap; word-break: break-word; font-family: 'Courier New', monospace; font-size: 11px; line-height: 1.5; background: #f8fafc; padding: 12px; border: 1px solid #e2e8f0; border-radius: 6px; }
            </style>
          </head>
          <body>
            ${buildOfficialKopHtml(window.location.origin, { compact: true })}
            <h2>${escapeHtml(item.title)}</h2>
            <div class="meta">${escapeHtml(item.fileName)} · ${escapeHtml(
              CATEGORY_LABEL_MAP[item.category]
            )} · TA ${escapeHtml(item.academicYear)}</div>
            <pre>${escapeHtml(text)}</pre>
          </body>
          </html>
        `;
        printHtmlDocument(html);
        return;
      }

      // Binary Office docs (DOC/DOCX/PPT/PPTX) -> print formal archive info slip + guide
      const slipHtml = `
        <!doctype html>
        <html lang="id">
        <head>
          <meta charset="utf-8" />
          <title>Lembar Arsip - ${escapeHtml(item.title)}</title>
          <style>
            @page { size: A4; margin: 15mm; }
            body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; font-size: 12px; }
            h2 { margin: 14px 0 8px 0; font-size: 16px; text-transform: uppercase; }
            table { width: 100%; border-collapse: collapse; margin-top: 8px; }
            td { border: 1px solid #cbd5e1; padding: 8px 10px; vertical-align: top; }
            td.label { width: 180px; font-weight: 700; background: #f8fafc; }
          </style>
        </head>
        <body>
          ${buildOfficialKopHtml(window.location.origin)}
          <h2>Lembar Informasi Arsip Berkas Madrasah</h2>
          <table>
            <tr><td class="label">Judul Berkas</td><td>${escapeHtml(item.title)}</td></tr>
            <tr><td class="label">Nama File Asli</td><td>${escapeHtml(item.fileName)}</td></tr>
            <tr><td class="label">Kategori</td><td>${escapeHtml(CATEGORY_LABEL_MAP[item.category])}</td></tr>
            <tr><td class="label">Tahun Ajaran</td><td>${escapeHtml(item.academicYear)}</td></tr>
            <tr><td class="label">Jenis &amp; Ukuran</td><td>${escapeHtml(getKindLabel(item))} (${escapeHtml(formatBytes(item.fileSize))})</td></tr>
            <tr><td class="label">Tanggal Unggah</td><td>${escapeHtml(formatDateTimeId(item.uploadedAt))} oleh ${escapeHtml(item.uploadedBy)}</td></tr>
            <tr><td class="label">Keterangan</td><td>${escapeHtml(item.notes || '-')}</td></tr>
          </table>
        </body>
        </html>
      `;
      printHtmlDocument(slipHtml);
      showInfoToast('Lembar informasi arsip dicetak. Unduh file untuk mencetak isi dokumen Word/PPT.');
    } catch (err) {
      console.error('[BerkasView] Print error:', err);
      showErrorToast('Gagal memproses cetak berkas.');
    } finally {
      setBusyId(null);
    }
  };

  // Edit metadata
  const openEditModal = (item: MadrasahBerkas) => {
    setEditingItem(item);
    setEditTitle(item.title);
    setEditCategory(item.category);
    setEditFolderId(item.folderId && folderMap.has(item.folderId) ? item.folderId : '');
    setEditYear(item.academicYear);
    setEditNotes(item.notes || '');
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage || !editingItem || !editTitle.trim() || isSavingEdit) return;
    setIsSavingEdit(true);
    const updated: MadrasahBerkas = {
      ...editingItem,
      title: editTitle.trim().slice(0, 200),
      category: editCategory,
      folderId: editFolderId || undefined,
      academicYear: (editYear || activeAcademicYear || '2025/2026').trim(),
      ...(editNotes.trim() ? { notes: editNotes.trim().slice(0, 1000) } : { notes: undefined }),
      updatedAt: Date.now(),
    };
    try {
      await updateCloudBerkasMeta(updated);
      setFiles((prev) => {
        const next = prev.map((f) => (f.id === updated.id ? updated : f));
        saveCachedBerkasMeta(next);
        return next;
      });
      if (previewItem?.id === updated.id) {
        setPreviewItem(updated);
      }
      setEditingItem(null);
      showSuccessToast('Informasi berkas berhasil diperbarui.');
    } catch (err) {
      console.error('[BerkasView] Edit metadata error:', err);
      showErrorToast('Gagal memperbarui informasi berkas.');
    } finally {
      setIsSavingEdit(false);
    }
  };

  // Delete file
  const handleDelete = async (item: MadrasahBerkas) => {
    if (!canManage) return;
    const ok = await showConfirmDialog(
      'Hapus Berkas?',
      `Berkas "${item.title}" (${item.fileName}) akan dihapus permanen dari arsip madrasah.`,
      'Ya, Hapus',
      'Batal'
    );
    if (!ok) return;

    setBusyId(item.id);
    try {
      await removeBerkasFile(item);
      setFiles((prev) => {
        const next = prev.filter((f) => f.id !== item.id);
        saveCachedBerkasMeta(next);
        return next;
      });
      setSelectedFileIds((prev) => prev.filter((id) => id !== item.id));
      if (previewItem?.id === item.id) {
        handleClosePreview();
      }
      showSuccessToast('Berkas berhasil dihapus.');
    } catch (err) {
      console.error('[BerkasView] Delete error:', err);
      showErrorToast('Gagal menghapus berkas.');
    } finally {
      setBusyId(null);
    }
  };

  // Folder CRUD helpers
  const getDescendantFolderIds = useCallback(
    (rootId: string): Set<string> => {
      const result = new Set<string>();
      const queue = [rootId];
      while (queue.length > 0) {
        const curr = queue.shift()!;
        if (result.has(curr)) continue;
        result.add(curr);
        folders.forEach((f) => {
          if (f.parentId === curr && !result.has(f.id)) {
            queue.push(f.id);
          }
        });
      }
      return result;
    },
    [folders]
  );

  const openCreateFolderModal = (presetParentId?: string) => {
    setEditingFolder(null);
    setFolderNameInput('');
    setFolderParentInput(
      typeof presetParentId === 'string' ? presetParentId : currentFolderId || ''
    );
    setFolderColorInput('emerald');
    setFolderDescInput('');
    setIsFolderModalOpen(true);
  };

  const openEditFolderModal = (folder: BerkasFolder) => {
    setEditingFolder(folder);
    setFolderNameInput(folder.name);
    setFolderParentInput(
      folder.parentId && folderMap.has(folder.parentId) ? folder.parentId : ''
    );
    setFolderColorInput(folder.color || 'emerald');
    setFolderDescInput(folder.description || '');
    setIsFolderModalOpen(true);
  };

  const handleSaveFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage || !folderNameInput.trim() || isSavingFolder) return;

    setIsSavingFolder(true);
    const now = Date.now();
    const creator = currentUser?.name || currentUser?.username || 'Admin';
    const nextParentId = folderParentInput.trim() || undefined;

    try {
      const folderToSave: BerkasFolder = editingFolder
        ? {
            ...editingFolder,
            name: folderNameInput.trim().slice(0, 120),
            parentId:
              nextParentId && nextParentId !== editingFolder.id ? nextParentId : undefined,
            color: folderColorInput,
            description: folderDescInput.trim()
              ? folderDescInput.trim().slice(0, 300)
              : undefined,
            updatedAt: now,
          }
        : {
            id: `folder-${now}-${Math.random().toString(36).slice(2, 7)}`,
            name: folderNameInput.trim().slice(0, 120),
            ...(nextParentId ? { parentId: nextParentId } : {}),
            color: folderColorInput,
            ...(folderDescInput.trim()
              ? { description: folderDescInput.trim().slice(0, 300) }
              : {}),
            createdBy: creator,
            createdAt: now,
            updatedAt: now,
          };

      await saveCloudBerkasFolder(folderToSave);
      setFolders((prev) => {
        const exists = prev.some((f) => f.id === folderToSave.id);
        const next = exists
          ? prev.map((f) => (f.id === folderToSave.id ? folderToSave : f))
          : [...prev, folderToSave];
        const sorted = next.sort((a, b) => a.name.localeCompare(b.name, 'id'));
        saveCachedBerkasFolders(sorted);
        return sorted;
      });

      // If upload or move modal is open, pre-select newly created folder
      if (!editingFolder) {
        if (isUploadModalOpen) setUploadFolderId(folderToSave.id);
        if (isMoveModalOpen) setMoveDestFolderId(folderToSave.id);
      }

      setIsFolderModalOpen(false);
      showSuccessToast(
        editingFolder
          ? `Folder "${folderToSave.name}" diperbarui.`
          : `Folder "${folderToSave.name}" berhasil dibuat.`
      );
    } catch (err) {
      console.error('[BerkasView] Save folder error:', err);
      showErrorToast('Gagal menyimpan folder. Silakan coba lagi.');
    } finally {
      setIsSavingFolder(false);
    }
  };

  const handleDeleteFolder = async (folder: BerkasFolder) => {
    if (!canManage) return;
    const directFiles = files.filter((f) => f.folderId === folder.id);
    const directSubfolders = folders.filter((f) => f.parentId === folder.id);
    const parentTarget = folder.parentId && folderMap.has(folder.parentId) ? folder.parentId : undefined;
    const parentLabel = parentTarget ? folderMap.get(parentTarget)?.name || 'Utama' : 'Utama';

    const ok = await showConfirmDialog(
      `Hapus Folder "${folder.name}"?`,
      directFiles.length > 0 || directSubfolders.length > 0
        ? `Folder ini berisi ${directFiles.length} berkas dan ${directSubfolders.length} subfolder. Seluruh isinya tidak dihapus dan akan dipindahkan ke "${parentLabel}".`
        : 'Folder kosong ini akan dihapus dari daftar arsip.',
      'Ya, Hapus Folder',
      'Batal'
    );
    if (!ok) return;

    setBusyId(folder.id);
    try {
      const now = Date.now();
      const updatedFiles = directFiles.map((f) => ({
        ...f,
        folderId: parentTarget,
        updatedAt: now,
      }));
      const updatedSubfolders = directSubfolders.map((sub) => ({
        ...sub,
        parentId: parentTarget,
        updatedAt: now,
      }));

      if (updatedFiles.length > 0) {
        await batchUpdateCloudBerkasFolder(updatedFiles);
      }
      if (updatedSubfolders.length > 0) {
        await batchSaveCloudBerkasFolders(updatedSubfolders);
      }
      await deleteCloudBerkasFolder(folder.id);

      if (updatedFiles.length > 0) {
        const updatedMap = new Map(updatedFiles.map((f) => [f.id, f]));
        setFiles((prev) => {
          const next = prev.map((f) => updatedMap.get(f.id) || f);
          saveCachedBerkasMeta(next);
          return next;
        });
      }

      setFolders((prev) => {
        const subMap = new Map(updatedSubfolders.map((s) => [s.id, s]));
        const next = prev
          .filter((f) => f.id !== folder.id)
          .map((f) => subMap.get(f.id) || f)
          .sort((a, b) => a.name.localeCompare(b.name, 'id'));
        saveCachedBerkasFolders(next);
        return next;
      });

      if (currentFolderId === folder.id) {
        setCurrentFolderId(parentTarget || null);
      }
      showSuccessToast(`Folder "${folder.name}" berhasil dihapus.`);
    } catch (err) {
      console.error('[BerkasView] Delete folder error:', err);
      showErrorToast('Gagal menghapus folder.');
    } finally {
      setBusyId(null);
    }
  };

  // Move single or multiple files to a target folder
  const executeMoveFilesToFolder = async (
    targetFiles: MadrasahBerkas[],
    destFolderId: string | undefined
  ) => {
    if (!canManage || targetFiles.length === 0) return;
    const now = Date.now();
    const updatedList = targetFiles.map((f) => ({
      ...f,
      folderId: destFolderId || undefined,
      updatedAt: now,
    }));

    await batchUpdateCloudBerkasFolder(updatedList);
    const updatedMap = new Map(updatedList.map((f) => [f.id, f]));
    setFiles((prev) => {
      const next = prev.map((f) => updatedMap.get(f.id) || f);
      saveCachedBerkasMeta(next);
      return next;
    });

    if (previewItem && updatedMap.has(previewItem.id)) {
      setPreviewItem(updatedMap.get(previewItem.id)!);
    }

    const destLabel = destFolderId
      ? folderMap.get(destFolderId)?.name || 'Folder'
      : 'Utama (Di Luar Folder)';
    showSuccessToast(
      updatedList.length === 1
        ? `Berkas "${updatedList[0].title}" dipindahkan ke ${destLabel}.`
        : `${updatedList.length} berkas dipindahkan ke ${destLabel}.`
    );
  };

  const openMoveFilesModal = (targets: MadrasahBerkas[]) => {
    if (targets.length === 0) return;
    setMoveTargets(targets);
    const commonFolder =
      targets.length === 1
        ? targets[0].folderId || ''
        : currentFolderId || '';
    setMoveDestFolderId(commonFolder);
    setIsMoveModalOpen(true);
  };

  const handleConfirmMoveFiles = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage || moveTargets.length === 0 || isMovingFiles) return;
    setIsMovingFiles(true);
    try {
      await executeMoveFilesToFolder(
        moveTargets,
        moveDestFolderId.trim() || undefined
      );
      setSelectedFileIds([]);
      setIsMoveModalOpen(false);
      setMoveTargets([]);
    } catch (err) {
      console.error('[BerkasView] Move files error:', err);
      showErrorToast('Gagal memindahkan berkas ke folder.');
    } finally {
      setIsMovingFiles(false);
    }
  };

  const handleDropFileOnFolder = async (
    e: React.DragEvent,
    destFolderId: string | undefined
  ) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOverFolderId(null);
    setIsDraggingOver(false);
    if (!canManage) return;

    const draggedId = e.dataTransfer.getData('application/x-berkas-id') || draggingFileId;
    setDraggingFileId(null);
    if (!draggedId) return;

    const targetFile = files.find((f) => f.id === draggedId);
    if (!targetFile) return;
    if ((targetFile.folderId || '') === (destFolderId || '')) return;

    try {
      await executeMoveFilesToFolder([targetFile], destFolderId);
    } catch (err) {
      console.error('[BerkasView] Drag move error:', err);
      showErrorToast('Gagal memindahkan berkas.');
    }
  };

  const toggleSelectFile = (fileId: string) => {
    setSelectedFileIds((prev) =>
      prev.includes(fileId) ? prev.filter((id) => id !== fileId) : [...prev, fileId]
    );
  };

  const allFilteredSelected =
    filteredFiles.length > 0 &&
    filteredFiles.every((f) => selectedFileIds.includes(f.id));

  const toggleSelectAllFiltered = () => {
    if (allFilteredSelected) {
      const filteredSet = new Set(filteredFiles.map((f) => f.id));
      setSelectedFileIds((prev) => prev.filter((id) => !filteredSet.has(id)));
    } else {
      const next = new Set(selectedFileIds);
      filteredFiles.forEach((f) => next.add(f.id));
      setSelectedFileIds(Array.from(next));
    }
  };

  const renderKindIcon = (item: MadrasahBerkas, sizeClass = 'w-5 h-5') => {
    if (item.fileKind === 'image') {
      return <ImageIcon className={`${sizeClass} text-emerald-600`} />;
    }
    if (item.fileKind === 'pdf') {
      return <FileText className={`${sizeClass} text-rose-600`} />;
    }
    if (isSpreadsheetFile(item)) {
      return <FileSpreadsheet className={`${sizeClass} text-teal-600`} />;
    }
    return <FileIcon className={`${sizeClass} text-blue-600`} />;
  };

  return (
    <div
      className="space-y-6 max-w-7xl mx-auto pb-12"
      onDragOver={(e) => {
        if (!canManage) return;
        e.preventDefault();
        setIsDraggingOver(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) {
          setIsDraggingOver(false);
        }
      }}
      onDrop={handleDropOnZone}
    >
      {/* Hidden shared file input */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept={ACCEPT_FILE_ATTR}
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            stageFilesForUpload(e.target.files);
          }
        }}
      />

      {/* Page Header */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-700 shrink-0">
            <FolderOpen className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
              Berkas Madrasah
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 font-medium mt-0.5">
              Arsip terpusat dengan pengelompokan folder untuk gambar, PDF, dan dokumen madrasah — siap dilihat, dicetak, dan diunduh kembali.
            </p>
          </div>
        </div>

        {canManage && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => openCreateFolderModal()}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-emerald-600 bg-white hover:bg-emerald-50 text-emerald-700 text-xs font-extrabold uppercase tracking-wider transition-colors cursor-pointer whitespace-nowrap"
            >
              <FolderPlus className="w-4 h-4" />
              <span>Buat Folder</span>
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold uppercase tracking-wider transition-colors cursor-pointer whitespace-nowrap"
            >
              <Upload className="w-4 h-4" />
              <span>{currentFolder ? `Upload ke ${currentFolder.name}` : 'Upload Berkas'}</span>
            </button>
          </div>
        )}
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Total Berkas &amp; Folder
          </div>
          <div className="mt-1.5 flex items-baseline justify-between">
            <span className="text-2xl font-black text-slate-900 font-mono tabular-nums">
              {stats.total}
            </span>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {stats.foldersCount} folder · {formatBytes(stats.totalBytes)}
            </span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            File Gambar
          </div>
          <div className="mt-1.5 flex items-baseline justify-between">
            <span className="text-2xl font-black text-emerald-700 font-mono tabular-nums">
              {stats.images}
            </span>
            <span className="text-xs text-slate-500 font-medium">JPG · PNG · WebP</span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Dokumen PDF
          </div>
          <div className="mt-1.5 flex items-baseline justify-between">
            <span className="text-2xl font-black text-rose-700 font-mono tabular-nums">
              {stats.pdfs}
            </span>
            <span className="text-xs text-slate-500 font-medium">Siap Pratinjau &amp; Cetak</span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Dokumen Lainnya
          </div>
          <div className="mt-1.5 flex items-baseline justify-between">
            <span className="text-2xl font-black text-blue-700 font-mono tabular-nums">
              {stats.documents}
            </span>
            <span className="text-xs text-slate-500 font-medium">Word · Excel · PPT</span>
          </div>
        </div>
      </div>

      {/* Admin Quick Dropzone */}
      {canManage && (
        <div
          onClick={() => fileInputRef.current?.click()}
          className={`rounded-2xl border-2 border-dashed px-5 py-4 flex flex-col sm:flex-row items-center justify-between gap-3 transition-colors cursor-pointer ${
            isDraggingOver
              ? 'border-emerald-500 bg-emerald-50/70'
              : 'border-slate-300 bg-white hover:border-emerald-400 hover:bg-slate-50/60'
          }`}
        >
          <div className="flex items-center gap-3 text-center sm:text-left">
            <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
              <Upload className="w-4 h-4" />
            </div>
            <div>
              <div className="text-xs sm:text-sm font-bold text-slate-800">
                Seret &amp; lepas file ke sini, atau klik untuk memilih berkas
              </div>
              <div className="text-[11px] text-slate-500 font-medium">
                Mendukung Gambar (JPG/PNG), PDF, Word, Excel, PowerPoint, &amp; TXT · Sinkron Cloud hingga 4 MB (Lokal hingga 50 MB)
              </div>
            </div>
          </div>
          <span className="text-xs font-bold text-emerald-700 whitespace-nowrap shrink-0">
            Pilih File →
          </span>
        </div>
      )}

      {/* Folder Navigation, Breadcrumbs & Scope Switcher */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          {/* Breadcrumbs */}
          <div className="flex flex-wrap items-center gap-1.5 text-xs font-bold">
            {currentFolderId && browseScope === 'folder' && (
              <button
                type="button"
                onClick={() =>
                  setCurrentFolderId(
                    currentFolder?.parentId && folderMap.has(currentFolder.parentId)
                      ? currentFolder.parentId
                      : null
                  )
                }
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 mr-1 cursor-pointer"
                title="Kembali ke folder sebelumnya"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Kembali</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setBrowseScope('folder');
                setCurrentFolderId(null);
              }}
              onDragOver={(e) => {
                if (!canManage || !draggingFileId) return;
                e.preventDefault();
                setDragOverFolderId('__ROOT__');
              }}
              onDragLeave={() => {
                if (dragOverFolderId === '__ROOT__') setDragOverFolderId(null);
              }}
              onDrop={(e) => handleDropFileOnFolder(e, undefined)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer ${
                dragOverFolderId === '__ROOT__'
                  ? 'bg-emerald-100 text-emerald-800 ring-2 ring-emerald-500'
                  : browseScope === 'folder' && !currentFolderId
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <FolderOpen className="w-3.5 h-3.5" />
              <span>Arsip Utama</span>
            </button>

            {browseScope === 'folder' &&
              folderBreadcrumbs.map((crumb, idx) => {
                const isLast = idx === folderBreadcrumbs.length - 1;
                return (
                  <React.Fragment key={crumb.id}>
                    <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <button
                      type="button"
                      onClick={() => setCurrentFolderId(crumb.id)}
                      onDragOver={(e) => {
                        if (!canManage || !draggingFileId) return;
                        e.preventDefault();
                        setDragOverFolderId(crumb.id);
                      }}
                      onDragLeave={() => {
                        if (dragOverFolderId === crumb.id) setDragOverFolderId(null);
                      }}
                      onDrop={(e) => handleDropFileOnFolder(e, crumb.id)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer ${
                        dragOverFolderId === crumb.id
                          ? 'bg-emerald-100 text-emerald-800 ring-2 ring-emerald-500'
                          : isLast
                          ? 'bg-emerald-600 text-white'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      }`}
                    >
                      <Folder className="w-3.5 h-3.5" />
                      <span>{crumb.name}</span>
                    </button>
                  </React.Fragment>
                );
              })}
          </div>

          {/* Scope Toggle (Mode Folder vs Semua Berkas) */}
          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1 self-start sm:self-auto shrink-0">
            <button
              type="button"
              onClick={() => setBrowseScope('folder')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                browseScope === 'folder'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <Folder className="w-3.5 h-3.5" />
              <span>Per Folder</span>
            </button>
            <button
              type="button"
              onClick={() => setBrowseScope('all')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                browseScope === 'all'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Semua Berkas ({files.length})</span>
            </button>
          </div>
        </div>

        {/* Folder Cards Grid */}
        {(visibleFolders.length > 0 || (browseScope === 'folder' && !hasActiveFilter)) && (
          <div className="pt-2 border-t border-slate-100">
            <div className="flex items-center justify-between gap-2 mb-2.5">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                {searchQuery.trim()
                  ? `Folder Cocok (${visibleFolders.length})`
                  : currentFolder
                  ? `Subfolder dalam "${currentFolder.name}" (${visibleFolders.length})`
                  : `Daftar Folder (${visibleFolders.length})`}
              </div>
              {canManage && !searchQuery.trim() && (
                <button
                  type="button"
                  onClick={() => openCreateFolderModal(currentFolderId || '')}
                  className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 hover:text-emerald-800 cursor-pointer"
                >
                  <FolderPlus className="w-3.5 h-3.5" />
                  <span>{currentFolder ? 'Tambah Subfolder' : 'Buat Folder Baru'}</span>
                </button>
              )}
            </div>

            {visibleFolders.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs text-slate-500">
                <span>
                  {currentFolder
                    ? 'Belum ada subfolder di dalam folder ini.'
                    : 'Belum ada folder dibuat. Buat folder untuk mengelompokkan berkas berdasarkan kegiatan, tahun, atau jenis arsip.'}
                </span>
                {canManage && (
                  <button
                    type="button"
                    onClick={() => openCreateFolderModal(currentFolderId || '')}
                    className="inline-flex items-center gap-1.5 font-bold text-emerald-700 hover:text-emerald-800 cursor-pointer whitespace-nowrap self-start sm:self-auto"
                  >
                    <FolderPlus className="w-3.5 h-3.5" />
                    <span>+ Buat Folder</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                {visibleFolders.map((folder) => {
                  const colorCfg = FOLDER_COLOR_MAP[folder.color] || FOLDER_COLOR_MAP.emerald;
                  const fStats = folderStatsMap.get(folder.id) || {
                    directFiles: 0,
                    totalFiles: 0,
                    subfolders: 0,
                    totalBytes: 0,
                  };
                  const isDropTarget = dragOverFolderId === folder.id;
                  const isFolderBusy = busyId === folder.id;

                  return (
                    <div
                      key={folder.id}
                      onDragOver={(e) => {
                        if (!canManage || !draggingFileId) return;
                        e.preventDefault();
                        e.stopPropagation();
                        setDragOverFolderId(folder.id);
                      }}
                      onDragLeave={() => {
                        if (dragOverFolderId === folder.id) setDragOverFolderId(null);
                      }}
                      onDrop={(e) => handleDropFileOnFolder(e, folder.id)}
                      className={`group rounded-xl border p-3.5 transition-all flex items-start justify-between gap-2.5 ${
                        isDropTarget
                          ? 'border-emerald-500 bg-emerald-50 ring-2 ring-emerald-500/40'
                          : 'border-slate-200 bg-white hover:border-emerald-300 hover:bg-slate-50/70'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setBrowseScope('folder');
                          setCurrentFolderId(folder.id);
                          if (searchQuery.trim()) setSearchQuery('');
                        }}
                        className="flex items-start gap-3 min-w-0 flex-1 text-left cursor-pointer"
                      >
                        <div
                          className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${colorCfg.iconBoxClass}`}
                        >
                          <Folder className="w-5 h-5" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-xs sm:text-sm font-extrabold text-slate-900 truncate group-hover:text-emerald-700">
                            {folder.name}
                          </div>
                          <div className="text-[11px] font-semibold text-slate-500 mt-0.5">
                            {fStats.totalFiles} berkas
                            {fStats.subfolders > 0 ? ` · ${fStats.subfolders} subfolder` : ''}
                            {fStats.totalBytes > 0 ? ` · ${formatBytes(fStats.totalBytes)}` : ''}
                          </div>
                          {folder.description && (
                            <div className="text-[11px] text-slate-400 truncate mt-0.5">
                              {folder.description}
                            </div>
                          )}
                        </div>
                      </button>

                      {canManage && (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={isFolderBusy}
                            onClick={() => openEditFolderModal(folder)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                            title="Edit Folder"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={isFolderBusy}
                            onClick={() => handleDeleteFolder(folder)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                            title="Hapus Folder"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Search, Filter & View Controls */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center gap-3">
          {/* Search Input */}
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari judul berkas, nama file, nama folder, atau keterangan..."
              className="w-full pl-10 pr-9 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm font-medium text-slate-900 focus:bg-white focus:outline-hidden focus:border-emerald-600"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="p-1 text-slate-400 hover:text-slate-700 absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer"
                aria-label="Hapus pencarian"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Category & Year & View Switcher */}
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as 'all' | BerkasCategory)}
              className="px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 focus:outline-hidden focus:border-emerald-600 cursor-pointer"
            >
              <option value="all">Semua Kategori</option>
              {BERKAS_CATEGORY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>

            <select
              value={yearFilter}
              onChange={(e) => setYearFilter(e.target.value)}
              className="px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 focus:outline-hidden focus:border-emerald-600 cursor-pointer"
            >
              <option value="all">Semua Tahun</option>
              {availableYears.map((yr) => (
                <option key={yr} value={yr}>
                  TA {yr}
                </option>
              ))}
            </select>

            <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1">
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  viewMode === 'table'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <List className="w-3.5 h-3.5" />
                <span>Tabel</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  viewMode === 'grid'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <Grid className="w-3.5 h-3.5" />
                <span>Galeri</span>
              </button>
            </div>
          </div>
        </div>

        {/* Segmented Kind Tabs + Reset */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { key: 'all', label: 'Semua', count: scopedFilesBase.length },
              {
                key: 'image',
                label: 'Gambar',
                count: scopedFilesBase.filter((f) => f.fileKind === 'image').length,
              },
              {
                key: 'pdf',
                label: 'PDF',
                count: scopedFilesBase.filter((f) => f.fileKind === 'pdf').length,
              },
              {
                key: 'document',
                label: 'Dokumen',
                count: scopedFilesBase.filter((f) => f.fileKind === 'document').length,
              },
            ].map((tab) => {
              const active = kindFilter === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setKindFilter(tab.key as 'all' | BerkasFileKind)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {tab.label} ({tab.count})
                </button>
              );
            })}
          </div>

          {hasActiveFilter && (
            <button
              type="button"
              onClick={resetFilters}
              className="text-xs font-bold text-rose-600 hover:text-rose-700 cursor-pointer whitespace-nowrap"
            >
              Reset Filter
            </button>
          )}
        </div>
      </div>

      {/* Multi-select Bulk Move Toolbar */}
      {canManage && selectedFileIds.length > 0 && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs sm:text-sm font-bold text-emerald-900">
            {selectedFileIds.length} berkas dipilih
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                const selectedSet = new Set(selectedFileIds);
                openMoveFilesModal(files.filter((f) => selectedSet.has(f.id)));
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer whitespace-nowrap"
            >
              <FolderInput className="w-4 h-4" />
              <span>Pindahkan ke Folder</span>
            </button>
            <button
              type="button"
              onClick={() => setSelectedFileIds([])}
              className="px-3 py-2 rounded-xl border border-emerald-300 bg-white hover:bg-emerald-100/60 text-emerald-800 text-xs font-bold cursor-pointer"
            >
              Batal Pilihan
            </button>
          </div>
        </div>
      )}

      {/* Main Content Area: Loading / Empty / Filtered Empty / Table / Grid */}
      {isLoading && files.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center space-y-3">
          <Loader2 className="w-7 h-7 animate-spin text-emerald-600 mx-auto" />
          <p className="text-sm font-bold text-slate-700">Memuat arsip berkas madrasah...</p>
        </div>
      ) : files.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 sm:p-14 text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-500 mx-auto">
            <FolderOpen className="w-7 h-7" />
          </div>
          <div className="max-w-md mx-auto space-y-1.5">
            <h3 className="text-base font-black text-slate-900">Belum Ada Berkas Diunggah</h3>
            <p className="text-xs sm:text-sm text-slate-500 font-medium">
              {canManage
                ? 'Unggah SK madrasah, dokumen akreditasi, SPJ BOS, jadwal, foto kegiatan, atau arsip PDF/Word/Excel dan kelompokkan ke dalam folder.'
                : 'Belum ada berkas madrasah yang diunggah oleh Admin.'}
            </p>
          </div>
          {canManage && (
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => openCreateFolderModal()}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-emerald-600 text-emerald-700 hover:bg-emerald-50 text-xs font-extrabold uppercase tracking-wider cursor-pointer"
              >
                <FolderPlus className="w-4 h-4" />
                <span>Buat Folder</span>
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold uppercase tracking-wider cursor-pointer"
              >
                <Upload className="w-4 h-4" />
                <span>Upload Berkas Pertama</span>
              </button>
            </div>
          )}
        </div>
      ) : filteredFiles.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-3">
          <h3 className="text-sm font-black text-slate-900">
            {hasActiveFilter
              ? 'Tidak ada berkas yang cocok dengan filter'
              : currentFolder
              ? `Belum ada berkas langsung di folder "${currentFolder.name}"`
              : 'Tidak ada berkas di luar folder'}
          </h3>
          <p className="text-xs text-slate-500 font-medium">
            {hasActiveFilter
              ? 'Coba ubah kata kunci pencarian atau pilih kategori dan tahun ajaran lain.'
              : currentFolder
              ? 'Upload berkas baru langsung ke folder ini atau pindahkan berkas yang sudah ada.'
              : 'Semua berkas Anda saat ini sudah dikelompokkan ke dalam folder, atau klik "Semua Berkas" untuk melihat seluruhnya.'}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            {hasActiveFilter ? (
              <button
                type="button"
                onClick={resetFilters}
                className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Tampilkan Semua Berkas
              </button>
            ) : (
              <>
                {canManage && currentFolder && (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Upload ke Folder Ini</span>
                  </button>
                )}
                {!currentFolder && (
                  <button
                    type="button"
                    onClick={() => setBrowseScope('all')}
                    className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Lihat Semua Berkas ({files.length})
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      ) : viewMode === 'table' ? (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-extrabold uppercase tracking-wider text-slate-600">
                  {canManage && (
                    <th className="py-3 pl-4 pr-2 w-10">
                      <input
                        type="checkbox"
                        checked={allFilteredSelected}
                        onChange={toggleSelectAllFiltered}
                        className="w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                        aria-label="Pilih semua berkas"
                      />
                    </th>
                  )}
                  <th className="py-3 px-4 w-12">No</th>
                  <th className="py-3 px-4">Berkas</th>
                  <th className="py-3 px-4">Jenis &amp; Ukuran</th>
                  <th className="py-3 px-4">Folder / Kategori</th>
                  <th className="py-3 px-4">Diunggah</th>
                  <th className="py-3 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredFiles.map((item, idx) => {
                  const thumb = thumbUrls[item.id];
                  const isBusy = busyId === item.id;
                  const isSelected = selectedFileIds.includes(item.id);
                  const folderObj = item.folderId ? folderMap.get(item.folderId) : undefined;
                  const folderColorCfg = folderObj
                    ? FOLDER_COLOR_MAP[folderObj.color] || FOLDER_COLOR_MAP.emerald
                    : null;
                  return (
                    <tr
                      key={item.id}
                      draggable={canManage}
                      onDragStart={(e) => {
                        if (!canManage) return;
                        e.dataTransfer.setData('application/x-berkas-id', item.id);
                        e.dataTransfer.effectAllowed = 'move';
                        setDraggingFileId(item.id);
                      }}
                      onDragEnd={() => {
                        setDraggingFileId(null);
                        setDragOverFolderId(null);
                      }}
                      className={`transition-colors ${
                        isSelected ? 'bg-emerald-50/50' : 'hover:bg-slate-50/70'
                      }`}
                    >
                      {canManage && (
                        <td className="py-3.5 pl-4 pr-2">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleSelectFile(item.id)}
                            className="w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                            aria-label={`Pilih ${item.title}`}
                          />
                        </td>
                      )}
                      <td className="py-3.5 px-4 font-mono tabular-nums text-slate-500 font-semibold">
                        {idx + 1}
                      </td>
                      <td className="py-3.5 px-4 max-w-xs">
                        <div className="flex items-center gap-3 min-w-0">
                          {item.fileKind === 'image' && thumb ? (
                            <img
                              src={thumb}
                              alt={item.title}
                              className="w-10 h-10 rounded-lg object-cover border border-slate-200 shrink-0"
                            />
                          ) : (
                            <div className="w-10 h-10 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0">
                              {renderKindIcon(item)}
                            </div>
                          )}
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={() => handleOpenPreview(item)}
                              className="font-bold text-slate-900 hover:text-emerald-700 text-left truncate block max-w-full cursor-pointer"
                            >
                              {item.title}
                            </button>
                            <div className="text-[11px] text-slate-500 truncate">
                              {item.fileName}
                              {item.notes ? ` · ${item.notes}` : ''}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap text-slate-700">
                        <span className="font-semibold">{getKindLabel(item)}</span>
                        <span className="text-slate-400"> · </span>
                        <span className="font-mono tabular-nums text-slate-600">
                          {formatBytes(item.fileSize)}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap text-slate-700">
                        <div className="flex flex-col items-start gap-1">
                          {folderObj && folderColorCfg && (
                            <button
                              type="button"
                              onClick={() => {
                                setBrowseScope('folder');
                                setCurrentFolderId(folderObj.id);
                              }}
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-bold cursor-pointer ${folderColorCfg.badgeClass}`}
                              title={`Buka folder ${folderObj.name}`}
                            >
                              <Folder className="w-3 h-3" />
                              <span className="max-w-[140px] truncate">{folderObj.name}</span>
                            </button>
                          )}
                          <div>
                            <span className="font-semibold">
                              {CATEGORY_LABEL_MAP[item.category] || 'Lainnya'}
                            </span>
                            <span className="text-slate-400"> · </span>
                            <span className="font-mono tabular-nums text-slate-600">
                              {item.academicYear}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap text-slate-600">
                        <div className="font-mono tabular-nums">
                          {formatDateTimeId(item.uploadedAt)}
                        </div>
                        <div className="text-[11px] text-slate-400 truncate max-w-[140px]">
                          {item.uploadedBy}
                          {!item.hasCloudBlob ? ' · Lokal' : ''}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleOpenPreview(item)}
                            disabled={isBusy}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 font-bold text-[11px] cursor-pointer whitespace-nowrap"
                            title="Lihat Berkas"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>Lihat</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handlePrint(item)}
                            disabled={isBusy}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 font-bold text-[11px] cursor-pointer whitespace-nowrap"
                            title="Cetak Berkas"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            <span>Cetak</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDownload(item)}
                            disabled={isBusy}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] cursor-pointer whitespace-nowrap"
                            title="Download Berkas"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>Unduh</span>
                          </button>
                          {canManage && (
                            <>
                              <button
                                type="button"
                                onClick={() => openMoveFilesModal([item])}
                                disabled={isBusy}
                                className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 cursor-pointer"
                                title="Pindahkan ke Folder"
                              >
                                <FolderInput className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => openEditModal(item)}
                                disabled={isBusy}
                                className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 cursor-pointer"
                                title="Edit Judul, Folder & Kategori"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDelete(item)}
                                disabled={isBusy}
                                className="p-1.5 rounded-lg border border-rose-200 bg-white hover:bg-rose-50 text-rose-600 cursor-pointer"
                                title="Hapus Berkas"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredFiles.map((item) => {
            const thumb = thumbUrls[item.id];
            const isBusy = busyId === item.id;
            const isSelected = selectedFileIds.includes(item.id);
            const folderObj = item.folderId ? folderMap.get(item.folderId) : undefined;
            const folderColorCfg = folderObj
              ? FOLDER_COLOR_MAP[folderObj.color] || FOLDER_COLOR_MAP.emerald
              : null;
            return (
              <div
                key={item.id}
                draggable={canManage}
                onDragStart={(e) => {
                  if (!canManage) return;
                  e.dataTransfer.setData('application/x-berkas-id', item.id);
                  e.dataTransfer.effectAllowed = 'move';
                  setDraggingFileId(item.id);
                }}
                onDragEnd={() => {
                  setDraggingFileId(null);
                  setDragOverFolderId(null);
                }}
                className={`bg-white border rounded-2xl overflow-hidden flex flex-col relative ${
                  isSelected ? 'border-emerald-500 ring-2 ring-emerald-500/20' : 'border-slate-200'
                }`}
              >
                {canManage && (
                  <label className="absolute top-2.5 left-2.5 z-10 inline-flex items-center justify-center w-6 h-6 rounded-md bg-white/90 border border-slate-300 shadow-xs cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => toggleSelectFile(item.id)}
                      className="w-3.5 h-3.5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                      aria-label={`Pilih ${item.title}`}
                    />
                  </label>
                )}

                {/* Thumbnail / File Type Cover */}
                <button
                  type="button"
                  onClick={() => handleOpenPreview(item)}
                  className="h-40 w-full bg-slate-100 border-b border-slate-200 flex items-center justify-center overflow-hidden relative group cursor-pointer"
                >
                  {item.fileKind === 'image' && thumb ? (
                    <img
                      src={thumb}
                      alt={item.title}
                      className="w-full h-full object-cover group-hover:scale-103 transition-transform duration-200"
                    />
                  ) : (
                    <div className="flex flex-col items-center gap-2 px-4 text-center">
                      <div className="w-12 h-12 rounded-2xl bg-white border border-slate-200 flex items-center justify-center">
                        {renderKindIcon(item, 'w-6 h-6')}
                      </div>
                      <span className="text-[11px] font-bold text-slate-600 uppercase tracking-wider">
                        {getKindLabel(item)}
                      </span>
                    </div>
                  )}
                </button>

                {/* Body */}
                <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                  <div className="space-y-1">
                    {folderObj && folderColorCfg && (
                      <button
                        type="button"
                        onClick={() => {
                          setBrowseScope('folder');
                          setCurrentFolderId(folderObj.id);
                        }}
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-bold mb-1 cursor-pointer ${folderColorCfg.badgeClass}`}
                      >
                        <Folder className="w-3 h-3" />
                        <span className="truncate max-w-[180px]">{folderObj.name}</span>
                      </button>
                    )}
                    <h3
                      onClick={() => handleOpenPreview(item)}
                      className="text-sm font-extrabold text-slate-900 line-clamp-2 hover:text-emerald-700 cursor-pointer"
                    >
                      {item.title}
                    </h3>
                    <div className="text-[11px] text-slate-500 font-medium truncate">
                      {item.fileName}
                    </div>
                    <div className="text-[11px] text-slate-600 font-semibold pt-1">
                      {CATEGORY_LABEL_MAP[item.category]} · {item.academicYear} ·{' '}
                      <span className="font-mono tabular-nums">{formatBytes(item.fileSize)}</span>
                    </div>
                    {item.notes && (
                      <p className="text-[11px] text-slate-500 line-clamp-2 pt-0.5">
                        {item.notes}
                      </p>
                    )}
                  </div>

                  {/* Card Actions */}
                  <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-1.5">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleOpenPreview(item)}
                        disabled={isBusy}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700 font-bold text-[11px] cursor-pointer whitespace-nowrap"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Lihat</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handlePrint(item)}
                        disabled={isBusy}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700 font-bold text-[11px] cursor-pointer whitespace-nowrap"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>Cetak</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDownload(item)}
                        disabled={isBusy}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] cursor-pointer whitespace-nowrap"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Unduh</span>
                      </button>
                    </div>

                    {canManage && (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openMoveFilesModal([item])}
                          disabled={isBusy}
                          className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-600 cursor-pointer"
                          title="Pindahkan ke Folder"
                        >
                          <FolderInput className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(item)}
                          disabled={isBusy}
                          className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-600 cursor-pointer"
                          title="Edit"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(item)}
                          disabled={isBusy}
                          className="p-1.5 rounded-lg border border-rose-200 hover:bg-rose-50 text-rose-600 cursor-pointer"
                          title="Hapus"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Upload Modal */}
      {isUploadModalOpen && canManage && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget && !isUploading) setIsUploadModalOpen(false);
          }}
        >
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-base font-black text-slate-900">Upload Berkas Madrasah</h3>
                <p className="text-xs text-slate-500 font-medium">
                  {pendingFiles.length} file dipilih siap disimpan ke arsip
                </p>
              </div>
              <button
                type="button"
                onClick={() => !isUploading && setIsUploadModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleUploadSubmit} className="p-6 space-y-4">
              {/* Selected files list */}
              <div className="max-h-36 overflow-y-auto space-y-1.5 bg-slate-50 border border-slate-200 rounded-xl p-3">
                {pendingFiles.map((f, index) => {
                  const isCloudEligible = f.size <= MAX_CLOUD_FILE_BYTES;
                  return (
                    <div
                      key={`${f.name}-${index}`}
                      className="flex items-center justify-between gap-2 text-xs"
                    >
                      <span className="font-bold text-slate-800 truncate">{f.name}</span>
                      <span className="font-mono tabular-nums text-[11px] text-slate-500 whitespace-nowrap shrink-0">
                        {formatBytes(f.size)} · {isCloudEligible ? 'Cloud + Lokal' : 'Lokal saja'}
                      </span>
                    </div>
                  );
                })}
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                  {pendingFiles.length > 1
                    ? 'Awalan Judul (Opsional, otomatis mengikuti nama file)'
                    : 'Judul Berkas'}
                </label>
                <input
                  type="text"
                  value={uploadTitle}
                  onChange={(e) => setUploadTitle(e.target.value)}
                  placeholder="Contoh: SK Kemenkumham / Foto Gedung / Dokumen Akreditasi"
                  required={pendingFiles.length === 1}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm font-semibold text-slate-900 focus:bg-white focus:outline-hidden focus:border-emerald-600"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                    Simpan ke Folder
                  </label>
                  <button
                    type="button"
                    onClick={() => openCreateFolderModal(uploadFolderId)}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 hover:text-emerald-800 cursor-pointer"
                  >
                    <FolderPlus className="w-3 h-3" />
                    <span>+ Folder Baru</span>
                  </button>
                </div>
                <select
                  value={uploadFolderId}
                  onChange={(e) => setUploadFolderId(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-900 focus:bg-white focus:outline-hidden focus:border-emerald-600 cursor-pointer"
                >
                  <option value="">Utama (Tanpa Folder)</option>
                  {folderOptions.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                    Kategori
                  </label>
                  <select
                    value={uploadCategory}
                    onChange={(e) => setUploadCategory(e.target.value as BerkasCategory)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-900 focus:bg-white focus:outline-hidden focus:border-emerald-600 cursor-pointer"
                  >
                    {BERKAS_CATEGORY_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                    Tahun Ajaran
                  </label>
                  <select
                    value={uploadYear}
                    onChange={(e) => setUploadYear(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-900 focus:bg-white focus:outline-hidden focus:border-emerald-600 cursor-pointer"
                  >
                    {availableYears.map((yr) => (
                      <option key={yr} value={yr}>
                        {yr}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                  Keterangan (Opsional)
                </label>
                <textarea
                  rows={2}
                  value={uploadNotes}
                  onChange={(e) => setUploadNotes(e.target.value)}
                  placeholder="Catatan tambahan terkait isi berkas..."
                  className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-900 focus:bg-white focus:outline-hidden focus:border-emerald-600"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  disabled={isUploading}
                  onClick={() => setIsUploadModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700 font-bold text-xs hover:bg-slate-50 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isUploading}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs uppercase tracking-wider cursor-pointer disabled:opacity-60"
                >
                  {isUploading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Mengunggah...</span>
                    </>
                  ) : (
                    <>
                      <Upload className="w-4 h-4" />
                      <span>Simpan Berkas</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Metadata Modal */}
      {editingItem && canManage && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget && !isSavingEdit) setEditingItem(null);
          }}
        >
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-black text-slate-900">Edit Informasi Berkas</h3>
              <button
                type="button"
                onClick={() => !isSavingEdit && setEditingItem(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                  Judul Berkas
                </label>
                <input
                  type="text"
                  required
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm font-semibold text-slate-900 focus:bg-white focus:outline-hidden focus:border-emerald-600"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                  Folder
                </label>
                <select
                  value={editFolderId}
                  onChange={(e) => setEditFolderId(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-900 cursor-pointer"
                >
                  <option value="">Utama (Tanpa Folder)</option>
                  {folderOptions.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                    Kategori
                  </label>
                  <select
                    value={editCategory}
                    onChange={(e) => setEditCategory(e.target.value as BerkasCategory)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-900 cursor-pointer"
                  >
                    {BERKAS_CATEGORY_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                    Tahun Ajaran
                  </label>
                  <select
                    value={editYear}
                    onChange={(e) => setEditYear(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-900 cursor-pointer"
                  >
                    {availableYears.map((yr) => (
                      <option key={yr} value={yr}>
                        {yr}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                  Keterangan
                </label>
                <textarea
                  rows={2}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-900 focus:bg-white focus:outline-hidden focus:border-emerald-600"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  disabled={isSavingEdit}
                  onClick={() => setEditingItem(null)}
                  className="px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700 font-bold text-xs hover:bg-slate-50 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSavingEdit}
                  className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs uppercase tracking-wider cursor-pointer disabled:opacity-60"
                >
                  {isSavingEdit ? 'Menyimpan...' : 'Simpan Perubahan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Move Files to Folder Modal */}
      {isMoveModalOpen && canManage && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget && !isMovingFiles) setIsMoveModalOpen(false);
          }}
        >
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-base font-black text-slate-900">Pindahkan Berkas ke Folder</h3>
                <p className="text-xs text-slate-500 font-medium">
                  {moveTargets.length === 1
                    ? moveTargets[0].title
                    : `${moveTargets.length} berkas dipilih`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => !isMovingFiles && setIsMoveModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleConfirmMoveFiles} className="p-6 space-y-4">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                    Pilih Folder Tujuan
                  </label>
                  <button
                    type="button"
                    onClick={() => openCreateFolderModal(moveDestFolderId)}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 hover:text-emerald-800 cursor-pointer"
                  >
                    <FolderPlus className="w-3 h-3" />
                    <span>+ Buat Folder Baru</span>
                  </button>
                </div>

                <div className="max-h-60 overflow-y-auto border border-slate-200 rounded-xl divide-y divide-slate-100">
                  <button
                    type="button"
                    onClick={() => setMoveDestFolderId('')}
                    className={`w-full px-3.5 py-2.5 text-left text-xs font-bold flex items-center justify-between gap-2 cursor-pointer ${
                      moveDestFolderId === ''
                        ? 'bg-emerald-50 text-emerald-800'
                        : 'bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2">
                      <FolderOpen className="w-4 h-4 text-slate-500" />
                      <span>Utama (Di Luar Folder)</span>
                    </span>
                    {moveDestFolderId === '' && <Check className="w-4 h-4 text-emerald-600" />}
                  </button>

                  {folderOptions.map((opt) => {
                    const colorCfg =
                      FOLDER_COLOR_MAP[opt.folder.color] || FOLDER_COLOR_MAP.emerald;
                    const active = moveDestFolderId === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setMoveDestFolderId(opt.id)}
                        className={`w-full px-3.5 py-2.5 text-left text-xs font-bold flex items-center justify-between gap-2 cursor-pointer ${
                          active
                            ? 'bg-emerald-50 text-emerald-800'
                            : 'bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <span
                          className="inline-flex items-center gap-2 min-w-0"
                          style={{ paddingLeft: `${opt.depth * 14}px` }}
                        >
                          <Folder className={`w-4 h-4 shrink-0 ${colorCfg.iconBoxClass.split(' ').pop()}`} />
                          <span className="truncate">{opt.folder.name}</span>
                        </span>
                        {active && <Check className="w-4 h-4 text-emerald-600 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  disabled={isMovingFiles}
                  onClick={() => setIsMoveModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700 font-bold text-xs hover:bg-slate-50 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isMovingFiles}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs uppercase tracking-wider cursor-pointer disabled:opacity-60"
                >
                  {isMovingFiles ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Memindahkan...</span>
                    </>
                  ) : (
                    <>
                      <FolderInput className="w-4 h-4" />
                      <span>Pindahkan</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Create / Edit Folder Modal */}
      {isFolderModalOpen && canManage && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget && !isSavingFolder) setIsFolderModalOpen(false);
          }}
        >
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-700">
                  <FolderPlus className="w-4 h-4" />
                </div>
                <h3 className="text-base font-black text-slate-900">
                  {editingFolder ? 'Edit Folder' : 'Buat Folder Baru'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => !isSavingFolder && setIsFolderModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveFolder} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                  Nama Folder
                </label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={folderNameInput}
                  onChange={(e) => setFolderNameInput(e.target.value)}
                  placeholder="Contoh: SPJ BOS 2026 / SK Guru / Foto Akreditasi"
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm font-semibold text-slate-900 focus:bg-white focus:outline-hidden focus:border-emerald-600"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                  Lokasi Induk Folder
                </label>
                <select
                  value={folderParentInput}
                  onChange={(e) => setFolderParentInput(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-900 cursor-pointer"
                >
                  <option value="">Arsip Utama (Folder Teratas)</option>
                  {folderOptions
                    .filter((opt) => {
                      if (!editingFolder) return true;
                      const excluded = getDescendantFolderIds(editingFolder.id);
                      return !excluded.has(opt.id);
                    })
                    .map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                  Warna Label Folder
                </label>
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                  {FOLDER_COLOR_OPTIONS.map((opt) => {
                    const selected = folderColorInput === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setFolderColorInput(opt.value)}
                        className={`px-2 py-2 rounded-xl border text-[11px] font-bold flex flex-col items-center gap-1 cursor-pointer transition-all ${
                          selected
                            ? 'border-slate-900 bg-slate-50 ring-2 ring-slate-900/15'
                            : 'border-slate-200 bg-white hover:bg-slate-50'
                        }`}
                      >
                        <span className={`w-4 h-4 rounded-full ${opt.dotClass}`} />
                        <span className="text-slate-700">{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                  Keterangan (Opsional)
                </label>
                <textarea
                  rows={2}
                  maxLength={300}
                  value={folderDescInput}
                  onChange={(e) => setFolderDescInput(e.target.value)}
                  placeholder="Catatan singkat isi kelompok berkas..."
                  className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-900 focus:bg-white focus:outline-hidden focus:border-emerald-600"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  disabled={isSavingFolder}
                  onClick={() => setIsFolderModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700 font-bold text-xs hover:bg-slate-50 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSavingFolder}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs uppercase tracking-wider cursor-pointer disabled:opacity-60"
                >
                  {isSavingFolder ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Menyimpan...</span>
                    </>
                  ) : (
                    <span>{editingFolder ? 'Simpan Perubahan' : 'Buat Folder'}</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Preview Modal */}
      {previewItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-950/75 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget) handleClosePreview();
          }}
        >
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
            {/* Modal Header */}
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4 shrink-0">
              <div className="min-w-0">
                <h3 className="text-base font-black text-slate-900 truncate">
                  {previewItem.title}
                </h3>
                <p className="text-xs text-slate-500 font-medium truncate">
                  {previewItem.folderId ? `${getFolderPathLabel(previewItem.folderId)} · ` : ''}
                  {previewItem.fileName} · {CATEGORY_LABEL_MAP[previewItem.category]} · TA{' '}
                  {previewItem.academicYear} · {formatBytes(previewItem.fileSize)}
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {((previewItem.fileKind === 'image' && previewUrl) ||
                  (previewItem.fileKind === 'pdf' &&
                    previewPdfPages &&
                    previewPdfPages.length > 0)) && (
                  <div className="hidden sm:flex items-center gap-1 border border-slate-200 rounded-lg p-1 bg-slate-50">
                    <button
                      type="button"
                      onClick={() => setImageZoom((z) => Math.max(50, z - 25))}
                      className="p-1.5 rounded text-slate-600 hover:bg-white cursor-pointer"
                      title="Perkecil"
                    >
                      <ZoomOut className="w-4 h-4" />
                    </button>
                    <span className="px-1.5 text-[11px] font-mono tabular-nums font-bold text-slate-700">
                      {imageZoom}%
                    </span>
                    <button
                      type="button"
                      onClick={() => setImageZoom((z) => Math.min(200, z + 25))}
                      className="p-1.5 rounded text-slate-600 hover:bg-white cursor-pointer"
                      title="Perbesar"
                    >
                      <ZoomIn className="w-4 h-4" />
                    </button>
                    {previewItem.fileKind === 'image' && (
                      <button
                        type="button"
                        onClick={() => setImageRotate((r) => (r + 90) % 360)}
                        className="p-1.5 rounded text-slate-600 hover:bg-white cursor-pointer"
                        title="Putar 90°"
                      >
                        <RotateCw className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                )}

                {previewUrl && (
                  <a
                    href={previewUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-bold whitespace-nowrap"
                    title="Buka berkas di tab baru browser"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Buka di Tab Baru</span>
                  </a>
                )}

                <button
                  type="button"
                  onClick={handleClosePreview}
                  className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                  aria-label="Tutup pratinjau"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Modal Body */}
            <div className="flex-1 min-h-0 overflow-auto bg-slate-100 p-4 sm:p-5 flex flex-col">
              {previewLoading ? (
                <div className="m-auto text-center space-y-3 py-12">
                  <Loader2 className="w-8 h-8 animate-spin text-emerald-600 mx-auto" />
                  <p className="text-xs sm:text-sm font-bold text-slate-600">
                    Memuat isi berkas...
                  </p>
                </div>
              ) : previewError ? (
                <div className="m-auto max-w-md bg-white border border-slate-200 rounded-2xl p-6 text-center space-y-3">
                  <p className="text-sm font-bold text-slate-800">{previewError}</p>
                </div>
              ) : previewItem.fileKind === 'image' && previewUrl ? (
                <div className="m-auto flex items-center justify-center overflow-auto w-full h-full">
                  <img
                    src={previewUrl}
                    alt={previewItem.title}
                    style={{
                      transform: `scale(${imageZoom / 100}) rotate(${imageRotate}deg)`,
                      transformOrigin: 'center center',
                    }}
                    className="max-h-[66vh] max-w-full object-contain rounded-lg shadow-md bg-white transition-transform duration-150"
                  />
                </div>
              ) : previewItem.fileKind === 'pdf' &&
                previewPdfPages &&
                previewPdfPages.length > 0 ? (
                <div className="space-y-4 mx-auto w-full flex flex-col items-center">
                  <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                    Menampilkan {previewPdfPages.length} halaman PDF
                  </div>
                  {previewPdfPages.map((page) => (
                    <div
                      key={page.pageNumber}
                      style={{ width: `${Math.round((780 * imageZoom) / 100)}px`, maxWidth: '100%' }}
                      className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden"
                    >
                      <div className="px-3 py-1.5 bg-slate-50 border-b border-slate-100 text-[11px] font-mono tabular-nums font-semibold text-slate-500 flex items-center justify-between">
                        <span>Halaman {page.pageNumber}</span>
                        <span>{previewPdfPages.length} hal</span>
                      </div>
                      <img
                        src={page.dataUrl}
                        alt={`${previewItem.title} - Halaman ${page.pageNumber}`}
                        className="w-full h-auto block"
                      />
                    </div>
                  ))}
                </div>
              ) : previewItem.fileKind === 'pdf' && pdfPreviewFallback ? (
                <div className="m-auto max-w-md bg-white border border-slate-200 rounded-2xl p-6 text-center space-y-4">
                  <div className="w-12 h-12 rounded-2xl bg-rose-50 border border-rose-200 flex items-center justify-center mx-auto">
                    <FileText className="w-6 h-6 text-rose-600" />
                  </div>
                  <div className="space-y-1">
                    <h4 className="text-sm font-black text-slate-900">
                      Pratinjau PDF Dalam Halaman Tidak Tersedia
                    </h4>
                    <p className="text-xs text-slate-500 font-medium">
                      Silakan buka berkas PDF ini di tab baru browser atau unduh file untuk membukanya langsung.
                    </p>
                  </div>
                  {previewUrl && (
                    <a
                      href={previewUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold whitespace-nowrap"
                    >
                      <ExternalLink className="w-4 h-4" />
                      <span>Buka PDF di Tab Baru</span>
                    </a>
                  )}
                </div>
              ) : previewSheets && previewSheets.length > 0 ? (
                <div className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col flex-1 min-h-0">
                  {previewSheets.length > 1 && (
                    <div className="px-3 py-2 border-b border-slate-200 bg-slate-50 flex items-center gap-1.5 overflow-x-auto shrink-0">
                      {previewSheets.map((s, sIdx) => (
                        <button
                          key={s.name}
                          type="button"
                          onClick={() => setActiveSheetIdx(sIdx)}
                          className={`px-3 py-1 rounded-lg text-xs font-bold whitespace-nowrap cursor-pointer ${
                            activeSheetIdx === sIdx
                              ? 'bg-emerald-600 text-white'
                              : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                          }`}
                        >
                          {s.name}
                        </button>
                      ))}
                    </div>
                  )}
                  <div className="overflow-auto flex-1 max-h-[62vh]">
                    <table className="w-full border-collapse text-xs">
                      <tbody>
                        {(previewSheets[activeSheetIdx]?.rows || []).map((row, rIdx) => (
                          <tr
                            key={rIdx}
                            className={rIdx === 0 ? 'bg-slate-100 font-bold' : 'hover:bg-slate-50'}
                          >
                            {row.map((cell, cIdx) => (
                              <td
                                key={cIdx}
                                className="border border-slate-200 px-2.5 py-1.5 whitespace-nowrap text-slate-800"
                              >
                                {cell}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : previewText !== null ? (
                <pre className="bg-white border border-slate-200 rounded-xl p-4 text-xs font-mono text-slate-800 whitespace-pre-wrap break-words overflow-auto max-h-[65vh]">
                  {previewText}
                </pre>
              ) : (
                <div className="m-auto max-w-md bg-white border border-slate-200 rounded-2xl p-6 text-center space-y-4">
                  <div className="w-12 h-12 rounded-2xl bg-blue-50 border border-blue-200 flex items-center justify-center mx-auto">
                    {renderKindIcon(previewItem, 'w-6 h-6')}
                  </div>
                  <div className="space-y-1">
                    <h4 className="text-sm font-black text-slate-900">
                      Pratinjau Dokumen {getFileExtension(previewItem.fileName).toUpperCase()}
                    </h4>
                    <p className="text-xs text-slate-500 font-medium">
                      Format dokumen ini dibuka paling baik dengan membuka di tab baru atau mengunduh file ke perangkat Anda.
                    </p>
                  </div>
                  {previewUrl && (
                    <a
                      href={previewUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-800 text-xs font-bold whitespace-nowrap"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Buka di Tab Baru</span>
                    </a>
                  )}
                  {previewItem.notes && (
                    <div className="text-left bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs text-slate-700">
                      <span className="font-bold">Keterangan:</span> {previewItem.notes}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="px-5 py-3.5 border-t border-slate-200 bg-white flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div className="text-xs text-slate-500 font-medium">
                Diunggah {formatDateTimeId(previewItem.uploadedAt)} oleh {previewItem.uploadedBy}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {previewUrl && (
                  <a
                    href={previewUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-bold whitespace-nowrap"
                  >
                    <ExternalLink className="w-4 h-4" />
                    <span>Buka di Tab Baru</span>
                  </a>
                )}
                <button
                  type="button"
                  disabled={!previewBlob}
                  onClick={() => handlePrint(previewItem, previewBlob)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-bold cursor-pointer disabled:opacity-50 whitespace-nowrap"
                >
                  <Printer className="w-4 h-4" />
                  <span>Cetak</span>
                </button>
                <button
                  type="button"
                  disabled={!previewBlob}
                  onClick={() => handleDownload(previewItem, previewBlob)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer disabled:opacity-50 whitespace-nowrap"
                >
                  <Download className="w-4 h-4" />
                  <span>Download File</span>
                </button>
                <button
                  type="button"
                  onClick={handleClosePreview}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 text-xs font-bold cursor-pointer whitespace-nowrap"
                >
                  Tutup
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
