import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Calendar,
  CheckCircle2,
  Download,
  Edit3,
  ExternalLink,
  FileText,
  PenTool,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Settings2,
  Stamp,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import {
  LetterAgendaConfig,
  LetterAgendaDirection,
  LetterAgendaEntry,
  LetterCategory,
  SchoolLetter,
  SharedSchoolAssets,
} from '../types';
import { showConfirmDialog, showSuccessToast, showWarningToast } from '../utils/alerts';
import { printHtmlDocument } from '../utils/printUtils';

const MI_LOGO_PATH = '/assets/aistudio/Logo_MI_Rowosari_2_b88f498f.png';

const CATEGORY_LABELS: Record<LetterCategory, string> = {
  pemberitahuan: 'Pemberitahuan',
  undangan: 'Undangan',
  surat_tugas: 'Surat Tugas',
  keterangan: 'Surat Keterangan',
  edaran: 'Surat Edaran',
  lainnya: 'Lainnya',
};

const escapeHtml = (str: string | number | undefined | null): string => {
  if (str === undefined || str === null) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
};

function formatDateDdMmYyyy(dateStr?: string): string {
  if (!dateStr) return '';
  const parts = dateStr.split('-');
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  return dateStr;
}

function formatDateIndonesianShort(dateStr?: string): string {
  if (!dateStr) return '';
  const parts = dateStr.split('-');
  if (parts.length === 3) {
    const year = Number(parts[0]);
    const month = Number(parts[1]) - 1;
    const day = Number(parts[2]);
    const months = [
      'Jan',
      'Feb',
      'Mar',
      'Apr',
      'Mei',
      'Jun',
      'Jul',
      'Agu',
      'Sep',
      'Okt',
      'Nov',
      'Des',
    ];
    if (!Number.isNaN(year) && months[month] && !Number.isNaN(day)) {
      return `${day} ${months[month]} ${year}`;
    }
  }
  return dateStr;
}

function formatDateIndonesianFull(dateStr?: string): string {
  if (!dateStr) return '';
  const parts = dateStr.split('-');
  if (parts.length === 3) {
    const year = Number(parts[0]);
    const month = Number(parts[1]) - 1;
    const day = Number(parts[2]);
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
    if (!Number.isNaN(year) && months[month] && !Number.isNaN(day)) {
      return `${String(day).padStart(2, '0')} ${months[month]} ${year}`;
    }
  }
  return dateStr;
}

export function createDefaultAgendaConfig(
  headmasterName?: string,
  headmasterNip?: string
): LetterAgendaConfig {
  const cleanHead = (headmasterName || 'Muhamad Mansyur, S.Pd.').trim();
  const displayHead = cleanHead.endsWith('.') || !cleanHead.includes('S.Pd') ? cleanHead : `${cleanHead}.`;
  const cleanNip = (headmasterNip || '198106172007101001').replace(/\s+/g, '');
  return {
    id: 'default',
    pengelolaArsip: 'Petugas Administrasi',
    tuTitleLine1: 'Mengetahui,',
    tuTitleLine2: 'Petugas Administrasi / Tata Usaha,',
    tuName: 'Ali Mas’ud, S.Pd.',
    headDateText: `Rowosari, ......................... ${new Date().getFullYear()}`,
    headTitleLine1: 'Mengesahkan,',
    headTitleLine2: 'Kepala Madrasah,',
    headName: displayHead || 'Muhamad Mansyur, S.Pd.',
    headNip: cleanNip || '198106172007101001',
    showStamp: true,
    showHeadSignature: true,
    showTuSignature: true,
    stampOffsetX: 6,
    stampOffsetY: -14,
    stampSize: 92,
    headSignOffsetX: 48,
    headSignOffsetY: 2,
    headSignScale: 100,
    tuSignOffsetX: 48,
    tuSignOffsetY: 2,
    tuSignScale: 100,
    updatedAt: 0,
  };
}

export function buildNextAgendaNumber(
  rows: Array<{ agendaNumber: string }>,
  padWidth = 3
): string {
  let maxSeq = 0;
  for (const r of rows) {
    const match = String(r.agendaNumber || '')
      .trim()
      .match(/^(\d+)/);
    if (match) {
      const n = parseInt(match[1], 10);
      if (!Number.isNaN(n) && n > maxSeq) maxSeq = n;
    }
  }
  return String(maxSeq + 1).padStart(padWidth, '0');
}

export interface MergedAgendaRow {
  id: string;
  direction: LetterAgendaDirection;
  academicYear: string;
  agendaNumber: string;
  agendaDate: string;
  senderOrRecipient: string;
  letterNumber: string;
  letterDate: string;
  subject: string;
  disposition: string;
  notesParaf: string;
  sourceLetterId?: string;
  isVirtualFromLetter?: boolean;
  updatedAt: number;
}

interface LetterAgendaSectionProps {
  direction: LetterAgendaDirection;
  academicYear: string;
  letters: SchoolLetter[];
  agendaEntries: LetterAgendaEntry[];
  agendaConfig: LetterAgendaConfig;
  sharedAssets: SharedSchoolAssets | null;
  searchQuery: string;
  openCreateSignal?: number;
  onSaveAgendaEntry: (entry: LetterAgendaEntry) => Promise<void>;
  onDeleteAgendaEntry: (id: string) => Promise<void>;
  onSaveAgendaConfig: (config: LetterAgendaConfig) => Promise<void>;
  onUploadSharedAsset: (
    field: 'customStampUrl' | 'customSignatureUrl' | 'customTuSignatureUrl',
    file?: File
  ) => Promise<void>;
  onRemoveSharedAsset: (
    field: 'customStampUrl' | 'customSignatureUrl' | 'customTuSignatureUrl'
  ) => Promise<void>;
  onOpenLetterInEditor: (letterId: string) => void;
  onCreateOutgoingLetter: () => void;
}

export const LetterAgendaSection: React.FC<LetterAgendaSectionProps> = ({
  direction,
  academicYear,
  letters,
  agendaEntries,
  agendaConfig,
  sharedAssets,
  searchQuery,
  openCreateSignal = 0,
  onSaveAgendaEntry,
  onDeleteAgendaEntry,
  onSaveAgendaConfig,
  onUploadSharedAsset,
  onRemoveSharedAsset,
  onOpenLetterInEditor,
  onCreateOutgoingLetter,
}) => {
  const [showAllYears, setShowAllYears] = useState(false);
  const [showSettingsPanel, setShowSettingsPanel] = useState(false);
  const [editingEntry, setEditingEntry] = useState<LetterAgendaEntry | null>(null);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [isSavingForm, setIsSavingForm] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [localConfig, setLocalConfig] = useState<LetterAgendaConfig>(agendaConfig);

  const stampUploadRef = useRef<HTMLInputElement | null>(null);
  const headSignUploadRef = useRef<HTMLInputElement | null>(null);
  const tuSignUploadRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setLocalConfig(agendaConfig);
  }, [agendaConfig]);

  // Build unified agenda rows for the selected direction & academic year
  const mergedRows = useMemo<MergedAgendaRow[]>(() => {
    const dirEntries = agendaEntries.filter((e) => e.direction === direction);

    if (direction === 'masuk') {
      return dirEntries
        .filter((e) => showAllYears || !e.academicYear || e.academicYear === academicYear)
        .map((e) => ({
          id: e.id,
          direction: 'masuk' as const,
          academicYear: e.academicYear || academicYear,
          agendaNumber: e.agendaNumber || '',
          agendaDate: e.agendaDate || '',
          senderOrRecipient: e.senderOrRecipient || '',
          letterNumber: e.letterNumber || '',
          letterDate: e.letterDate || '',
          subject: e.subject || '',
          disposition: e.disposition || '',
          notesParaf: e.notesParaf || '',
          updatedAt: e.updatedAt || 0,
        }))
        .sort(
          (a, b) =>
            (a.agendaNumber || '').localeCompare(b.agendaNumber || '', undefined, {
              numeric: true,
            }) || (a.agendaDate || '').localeCompare(b.agendaDate || '')
        );
    }

    // For Surat Keluar: auto-populate from all SchoolLetters + any standalone/linked LetterAgendaEntry
    const bySourceId = new Map<string, LetterAgendaEntry>();
    const standaloneEntries: LetterAgendaEntry[] = [];
    dirEntries.forEach((e) => {
      if (e.sourceLetterId) {
        bySourceId.set(e.sourceLetterId, e);
      } else {
        standaloneEntries.push(e);
      }
    });

    const filteredLetters = letters
      .filter((l) => showAllYears || !l.academicYear || l.academicYear === academicYear)
      .slice()
      .sort(
        (a, b) =>
          (a.letterDate || '').localeCompare(b.letterDate || '') ||
          (a.letterNumber || '').localeCompare(b.letterNumber || '', undefined, {
            numeric: true,
          })
      );

    // Pre-calculate fallback sequence numbers avoiding collisions with saved agenda entries
    const usedNumbers = new Set<number>();
    dirEntries.forEach((e) => {
      const m = String(e.agendaNumber || '').match(/^(\d+)/);
      if (m) usedNumbers.add(parseInt(m[1], 10));
    });
    let nextVirtualSeq = 1;
    const takeNextVirtualNumber = () => {
      while (usedNumbers.has(nextVirtualSeq)) {
        nextVirtualSeq += 1;
      }
      const val = String(nextVirtualSeq).padStart(3, '0');
      usedNumbers.add(nextVirtualSeq);
      nextVirtualSeq += 1;
      return val;
    };

    const letterRows: MergedAgendaRow[] = filteredLetters.map((lt) => {
      const linked = bySourceId.get(lt.id);
      const safeDocId = `keluar_${lt.id.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
      const recipientText = [lt.recipientLine1, lt.recipientLine2]
        .map((x) => (x || '').replace(/^Kepada\s+Yth\.\s*/i, '').trim())
        .filter(Boolean)
        .join('\n');
      return {
        id: linked?.id || safeDocId,
        direction: 'keluar',
        academicYear: lt.academicYear || academicYear,
        agendaNumber: linked?.agendaNumber || takeNextVirtualNumber(),
        agendaDate: linked?.agendaDate || lt.letterDate || '',
        senderOrRecipient: linked?.senderOrRecipient || recipientText || lt.recipientLine1 || '-',
        letterNumber: linked?.letterNumber || lt.letterNumber || '-',
        letterDate: linked?.letterDate || lt.letterDate || '',
        subject: linked?.subject || lt.subject || '-',
        disposition: linked?.disposition || CATEGORY_LABELS[lt.category] || 'Surat Keluar',
        notesParaf: linked?.notesParaf || '',
        sourceLetterId: lt.id,
        isVirtualFromLetter: !linked,
        updatedAt: Math.max(lt.updatedAt || 0, linked?.updatedAt || 0),
      };
    });

    const extraRows: MergedAgendaRow[] = standaloneEntries
      .filter((e) => showAllYears || !e.academicYear || e.academicYear === academicYear)
      .map((e) => ({
        id: e.id,
        direction: 'keluar',
        academicYear: e.academicYear || academicYear,
        agendaNumber: e.agendaNumber || '',
        agendaDate: e.agendaDate || '',
        senderOrRecipient: e.senderOrRecipient || '',
        letterNumber: e.letterNumber || '',
        letterDate: e.letterDate || '',
        subject: e.subject || '',
        disposition: e.disposition || '',
        notesParaf: e.notesParaf || '',
        updatedAt: e.updatedAt || 0,
      }));

    return [...letterRows, ...extraRows].sort(
      (a, b) =>
        (a.agendaDate || '').localeCompare(b.agendaDate || '') ||
        (a.agendaNumber || '').localeCompare(b.agendaNumber || '', undefined, {
          numeric: true,
        })
    );
  }, [agendaEntries, letters, direction, academicYear, showAllYears]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return mergedRows;
    return mergedRows.filter(
      (r) =>
        r.agendaNumber.toLowerCase().includes(q) ||
        r.letterNumber.toLowerCase().includes(q) ||
        r.senderOrRecipient.toLowerCase().includes(q) ||
        r.subject.toLowerCase().includes(q) ||
        r.disposition.toLowerCase().includes(q) ||
        r.notesParaf.toLowerCase().includes(q)
    );
  }, [mergedRows, searchQuery]);

  // Open new entry modal automatically when triggered from quick-create button
  const prevSignalRef = useRef(openCreateSignal);
  useEffect(() => {
    if (openCreateSignal > prevSignalRef.current) {
      prevSignalRef.current = openCreateSignal;
      if (direction === 'masuk') {
        openNewEntryModal();
      }
    }
  });

  const openNewEntryModal = () => {
    const today = new Date().toISOString().split('T')[0];
    const nextNo = buildNextAgendaNumber(mergedRows);
    setEditingEntry({
      id: `${direction}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      direction,
      academicYear,
      agendaNumber: nextNo,
      agendaDate: today,
      senderOrRecipient: '',
      letterNumber: '',
      letterDate: today,
      subject: '',
      disposition: direction === 'masuk' ? 'Kepala Madrasah / Tata Usaha' : 'Pemberitahuan',
      notesParaf: '',
      updatedAt: Date.now(),
    });
    setIsFormOpen(true);
  };

  const openEditEntryModal = (row: MergedAgendaRow) => {
    setEditingEntry({
      id: row.id,
      direction: row.direction,
      academicYear: row.academicYear,
      agendaNumber: row.agendaNumber,
      agendaDate: row.agendaDate,
      senderOrRecipient: row.senderOrRecipient,
      letterNumber: row.letterNumber,
      letterDate: row.letterDate,
      subject: row.subject,
      disposition: row.disposition,
      notesParaf: row.notesParaf,
      ...(row.sourceLetterId ? { sourceLetterId: row.sourceLetterId } : {}),
      updatedAt: Date.now(),
    });
    setIsFormOpen(true);
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingEntry) return;
    if (!editingEntry.senderOrRecipient.trim()) {
      showWarningToast(
        editingEntry.direction === 'masuk'
          ? 'Isi Asal Surat / Pengirim terlebih dahulu.'
          : 'Isi Tujuan / Penerima Surat terlebih dahulu.'
      );
      return;
    }
    if (!editingEntry.subject.trim()) {
      showWarningToast('Isi Perihal / Ringkasan Isi surat terlebih dahulu.');
      return;
    }
    setIsSavingForm(true);
    try {
      await onSaveAgendaEntry({
        ...editingEntry,
        agendaNumber: editingEntry.agendaNumber.trim() || buildNextAgendaNumber(mergedRows),
        letterNumber: editingEntry.letterNumber.trim() || '-',
        senderOrRecipient: editingEntry.senderOrRecipient.trim(),
        subject: editingEntry.subject.trim(),
        disposition: (editingEntry.disposition || '').trim(),
        notesParaf: (editingEntry.notesParaf || '').trim(),
        updatedAt: Date.now(),
      });
      setIsFormOpen(false);
      setEditingEntry(null);
      showSuccessToast(
        editingEntry.direction === 'masuk'
          ? 'Surat Masuk tersimpan ke server & otomatis masuk ke Buku Agenda!'
          : 'Catatan Buku Agenda Surat Keluar tersimpan di server!'
      );
    } catch {
      showWarningToast('Gagal menyimpan catatan agenda ke server Cloud Firestore.');
    } finally {
      setIsSavingForm(false);
    }
  };

  const handleDeleteRow = async (row: MergedAgendaRow) => {
    if (row.sourceLetterId) {
      showWarningToast(
        'Baris ini terhubung otomatis dengan Surat Keluar. Hapus surat sumbernya di tab Kumpulan Surat atau edit keterangannya saja.'
      );
      return;
    }
    const ok = await showConfirmDialog(
      'Hapus Baris Buku Agenda?',
      `Catatan "${row.subject || row.letterNumber}" akan dihapus permanen dari Buku Agenda.`
    );
    if (!ok) return;
    try {
      await onDeleteAgendaEntry(row.id);
      showSuccessToast('Baris Buku Agenda dihapus dari server.');
    } catch {
      showWarningToast('Gagal menghapus baris dari server.');
    }
  };

  const handleSaveConfigExplicit = async () => {
    try {
      await onSaveAgendaConfig({
        ...localConfig,
        id: 'default',
        updatedAt: Date.now(),
      });
      showSuccessToast('Pengaturan TTD, Stempel & Penandatangan Buku Agenda tersimpan di server!');
    } catch {
      showWarningToast('Gagal menyimpan pengaturan Buku Agenda ke server.');
    }
  };

  // Format academic year cleanly e.g. "2026 / 2027"
  const formattedAcademicYear = useMemo(() => {
    const clean = (academicYear || '2026/2027').trim();
    if (clean.includes('/') && !clean.includes(' / ')) {
      return clean.replace(/\s*\/\s*/g, ' / ');
    }
    return clean;
  }, [academicYear]);

  // Pad rows to minimum 11 numbered rows matching reference template image_8f7578e9.png
  const displaySheetRows = useMemo(() => {
    const minRows = 11;
    const total = Math.max(minRows, filteredRows.length);
    const result: Array<{ index: number; row: MergedAgendaRow | null }> = [];
    for (let i = 0; i < total; i += 1) {
      result.push({ index: i + 1, row: filteredRows[i] || null });
    }
    return result;
  }, [filteredRows]);

  const buildAgendaPrintHtml = (forWord = false) => {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const logoUrl = `${origin}${MI_LOGO_PATH}`;
    const isMasuk = direction === 'masuk';
    const docTitle = isMasuk
      ? 'BUKU AGENDA / TABEL SURAT MASUK'
      : 'BUKU AGENDA / TABEL SURAT KELUAR';

    const colHeaders = isMasuk
      ? [
          'No.',
          'No. Agenda',
          'Tgl. Diterima',
          'Asal Surat / Pengirim',
          'Nomor &amp; Tanggal Surat',
          'Perihal / Ringkasan Isi',
          'Disposisi / Tujuan',
          'Ket. / Paraf',
        ]
      : [
          'No.',
          'No. Agenda',
          'Tgl. Keluar',
          'Nomor Surat',
          'Tujuan Surat / Penerima',
          'Perihal / Ringkasan Isi',
          'Lampiran / Sifat',
          'Ket. / Arsip',
        ];

    const colWidths = isMasuk
      ? ['4%', '9%', '10%', '17%', '17%', '21%', '13%', '9%']
      : ['4%', '8%', '12%', '16%', '19%', '21%', '12%', '8%'];

    const rowsHtml = displaySheetRows
      .map(({ index, row }) => {
        if (!row) {
          return `
            <tr style="height:24px;">
              <td style="text-align:center;border:1px solid #334155;padding:3px 5px;">${index}</td>
              <td style="border:1px solid #334155;padding:3px 5px;">&nbsp;</td>
              <td style="border:1px solid #334155;padding:3px 5px;">&nbsp;</td>
              <td style="border:1px solid #334155;padding:3px 5px;">&nbsp;</td>
              <td style="border:1px solid #334155;padding:3px 5px;">&nbsp;</td>
              <td style="border:1px solid #334155;padding:3px 5px;">&nbsp;</td>
              <td style="border:1px solid #334155;padding:3px 5px;">&nbsp;</td>
              <td style="border:1px solid #334155;padding:3px 5px;">&nbsp;</td>
            </tr>
          `;
        }
        const tglAgenda = isMasuk
          ? formatDateDdMmYyyy(row.agendaDate)
          : formatDateIndonesianFull(row.agendaDate);
        const recipientHtml = escapeHtml(row.senderOrRecipient).replace(/\n/g, '<br/>');
        const nomorDanTanggal = [
          escapeHtml(row.letterNumber),
          row.letterDate ? escapeHtml(formatDateIndonesianShort(row.letterDate)) : '',
        ]
          .filter(Boolean)
          .join('<br/>');

        const col4Html = isMasuk ? recipientHtml : escapeHtml(row.letterNumber);
        const col5Html = isMasuk ? nomorDanTanggal : recipientHtml;

        return `
          <tr style="min-height:24px;">
            <td style="text-align:center;border:1px solid #334155;padding:4px 5px;vertical-align:top;">${index}</td>
            <td style="text-align:center;border:1px solid #334155;padding:4px 5px;vertical-align:top;font-weight:700;">${escapeHtml(row.agendaNumber)}</td>
            <td style="text-align:center;border:1px solid #334155;padding:4px 5px;vertical-align:top;">${escapeHtml(tglAgenda)}</td>
            <td style="border:1px solid #334155;padding:4px 6px;vertical-align:top;">${col4Html}</td>
            <td style="border:1px solid #334155;padding:4px 6px;vertical-align:top;">${col5Html}</td>
            <td style="border:1px solid #334155;padding:4px 6px;vertical-align:top;">${escapeHtml(row.subject)}</td>
            <td style="border:1px solid #334155;padding:4px 6px;vertical-align:top;${!isMasuk ? 'text-align:center;' : ''}">${escapeHtml(row.disposition)}</td>
            <td style="border:1px solid #334155;padding:4px 6px;vertical-align:top;">${escapeHtml(row.notesParaf)}</td>
          </tr>
        `;
      })
      .join('');

    const stampImgHtml =
      localConfig.showStamp && sharedAssets?.customStampUrl
        ? `<img src="${sharedAssets.customStampUrl}" alt="Stempel" style="position:absolute;left:${localConfig.stampOffsetX}px;top:${localConfig.stampOffsetY}px;width:${localConfig.stampSize}px;height:${localConfig.stampSize}px;object-fit:contain;opacity:0.86;mix-blend-mode:multiply;pointer-events:none;z-index:2;" />`
        : '';

    const headSignH = Math.round((50 * localConfig.headSignScale) / 100);
    const headSignMaxW = Math.round((140 * localConfig.headSignScale) / 100);
    const headSignImgHtml =
      localConfig.showHeadSignature && sharedAssets?.customSignatureUrl
        ? `<img src="${sharedAssets.customSignatureUrl}" alt="TTD Kepala Madrasah" style="position:absolute;left:${localConfig.headSignOffsetX}px;top:${localConfig.headSignOffsetY}px;height:${headSignH}px;max-width:${headSignMaxW}px;object-fit:contain;pointer-events:none;z-index:3;" />`
        : '';

    const tuSignH = Math.round((50 * localConfig.tuSignScale) / 100);
    const tuSignMaxW = Math.round((140 * localConfig.tuSignScale) / 100);
    const tuSignImgHtml =
      localConfig.showTuSignature && sharedAssets?.customTuSignatureUrl
        ? `<img src="${sharedAssets.customTuSignatureUrl}" alt="TTD Petugas Administrasi" style="position:absolute;left:${localConfig.tuSignOffsetX}px;top:${localConfig.tuSignOffsetY}px;height:${tuSignH}px;max-width:${tuSignMaxW}px;object-fit:contain;pointer-events:none;z-index:3;" />`
        : '';

    const sheetInnerHtml = `
      <div class="agenda-sheet">
        <!-- KOP SURAT (Exact match to reference screenshot) -->
        <table style="width:100%;border-collapse:collapse;margin-bottom:2px;">
          <tr>
            <td style="width:78px;vertical-align:middle;text-align:left;padding:0;">
              <img src="${logoUrl}" alt="Logo MI Islamiyah Rowosari" style="width:68px;height:68px;object-fit:contain;" />
            </td>
            <td style="text-align:center;vertical-align:middle;padding:0 54px 0 0;line-height:1.22;">
              <div style="font-size:13px;font-weight:700;letter-spacing:0.2px;text-transform:uppercase;color:#000000;">LEMBAGA PENDIDIKAN MA’ARIF NU</div>
              <div style="font-size:18px;font-weight:700;letter-spacing:0.3px;text-transform:uppercase;color:#14532d;margin:1px 0;">“MI ISLAMIYAH ROWOSARI”</div>
              <div style="font-size:12px;font-weight:700;text-transform:uppercase;color:#000000;">BADAN HUKUM PERKUMPULAN NAHDLATUL ULAMA</div>
              <div style="font-size:10.5px;font-weight:700;color:#000000;margin-top:1px;">SK MENKUMHAM NO. AHU-119.AH.01.08 TAHUN 2013</div>
              <div style="font-size:9px;font-weight:400;color:#000000;margin-top:1px;">
                Status : Terakreditasi B, NSM : 111233250075, NPSN : 60713227 | e-mail : miirowosari@yahoo.co.id / miirowosari@gmail.com
              </div>
              <div style="font-size:9px;font-weight:400;color:#000000;margin-top:1px;">
                Alamat : Jl. Masjid Adiloko, No.03, Rt.04/Rw.04, Rowosari, Limpung, Batang
              </div>
            </td>
          </tr>
        </table>
        <div style="border-top:1.8px solid #000000;border-bottom:0.8px solid #000000;height:3px;margin:4px 0 10px 0;"></div>

        <!-- JUDUL -->
        <div style="text-align:center;margin-bottom:10px;line-height:1.3;">
          <div style="font-size:12.5px;font-weight:700;text-transform:uppercase;">${docTitle}</div>
          <div style="font-size:12.5px;font-weight:700;text-transform:uppercase;">MI ISLAMIYAH ROWOSARI</div>
        </div>

        <!-- IDENTITAS ARSIP -->
        <table style="width:100%;border-collapse:collapse;margin-bottom:10px;font-size:11px;">
          <tr>
            <td style="width:17%;font-weight:700;padding:1.5px 0;">Satuan Pendidikan</td>
            <td style="width:33%;padding:1.5px 0;">: MI Islamiyah Rowosari</td>
            <td style="width:16%;font-weight:700;padding:1.5px 0;">Tahun Pelajaran</td>
            <td style="width:34%;padding:1.5px 0;">: ${escapeHtml(formattedAcademicYear)}</td>
          </tr>
          <tr>
            <td style="font-weight:700;padding:1.5px 0;">NSM / NPSN</td>
            <td style="padding:1.5px 0;">: 111233250075 / 60713227</td>
            <td style="font-weight:700;padding:1.5px 0;">Pengelola Arsip</td>
            <td style="padding:1.5px 0;">: ${escapeHtml(localConfig.pengelolaArsip)}</td>
          </tr>
        </table>

        <!-- TABEL AGENDA -->
        <table style="width:100%;border-collapse:collapse;font-size:10px;line-height:1.32;table-layout:fixed;">
          <thead>
            <tr style="background:#eaf2ec;">
              ${colHeaders
                .map(
                  (h, i) =>
                    `<th style="width:${colWidths[i]};background:#eaf2ec !important;color:#000000 !important;border:1px solid #334155;padding:6px 4px;text-align:center;font-weight:700;vertical-align:middle;">${h}</th>`
                )
                .join('')}
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
        </table>

        <!-- BLOK TANDA TANGAN (Exact match to reference screenshot 2) -->
        <div style="margin-top:20px;page-break-inside:avoid;break-inside:avoid;">
          <table style="width:100%;border-collapse:collapse;font-size:11px;line-height:1.38;">
            <tr>
              <td style="width:50%;text-align:center;vertical-align:top;padding:0 12px;">
                <div>&nbsp;</div>
                <div>${escapeHtml(localConfig.tuTitleLine1)}</div>
                <div>${escapeHtml(localConfig.tuTitleLine2)}</div>
                <div style="height:54px;width:230px;margin:4px auto;position:relative;">
                  ${tuSignImgHtml}
                </div>
                <div style="font-weight:700;">${escapeHtml(localConfig.tuName)}</div>
              </td>
              <td style="width:50%;text-align:center;vertical-align:top;padding:0 12px;">
                <div>${escapeHtml(localConfig.headDateText)}</div>
                <div>${escapeHtml(localConfig.headTitleLine1)}</div>
                <div>${escapeHtml(localConfig.headTitleLine2)}</div>
                <div style="height:54px;width:230px;margin:4px auto;position:relative;">
                  ${stampImgHtml}
                  ${headSignImgHtml}
                </div>
                <div style="font-weight:700;">${escapeHtml(localConfig.headName)}</div>
                ${
                  localConfig.headNip
                    ? `<div>NIP. ${escapeHtml(localConfig.headNip)}</div>`
                    : ''
                }
              </td>
            </tr>
          </table>
        </div>
      </div>
    `;

    if (forWord) {
      return `
        <html xmlns:o="urn:schemas-microsoft-com:office:office"
              xmlns:w="urn:schemas-microsoft-com:office:word"
              xmlns="http://www.w3.org/TR/REC-html40">
          <head>
            <meta charset="utf-8">
            <title>${docTitle} - ${escapeHtml(formattedAcademicYear)}</title>
            <style>
              @page WordSection1 { size: 297mm 210mm; mso-page-orientation: landscape; margin: 1.2cm 1.2cm 1.2cm 1.2cm; }
              div.WordSection1 { page: WordSection1; }
              body { font-family: 'Bookman Old Style', Georgia, 'Times New Roman', serif; color: #000000; margin: 0; }
            </style>
          </head>
          <body>
            <div class="WordSection1">${sheetInnerHtml}</div>
          </body>
        </html>
      `;
    }

    return `
      <!DOCTYPE html>
      <html lang="id">
        <head>
          <meta charset="utf-8">
          <title>${docTitle} - ${escapeHtml(formattedAcademicYear)}</title>
          <style>
            @page { size: A4 landscape; margin: 10mm 12mm; }
            * { box-sizing: border-box; }
            html, body {
              margin: 0;
              padding: 0;
              background: #ffffff;
              color: #000000;
              font-family: 'Bookman Old Style', Georgia, 'Times New Roman', serif;
              -webkit-print-color-adjust: exact;
              print-color-adjust: exact;
            }
            @media screen {
              body { background: #e2e8f0; padding: 16px 0; }
              .agenda-sheet {
                width: 297mm;
                min-height: 210mm;
                margin: 0 auto;
                padding: 10mm 12mm;
                background: #ffffff;
                box-shadow: 0 6px 24px rgba(15, 23, 42, 0.16);
              }
            }
            @media print {
              html, body { background: #ffffff !important; }
              .agenda-sheet { width: 100%; margin: 0; padding: 0; box-shadow: none !important; }
            }
          </style>
        </head>
        <body>
          ${sheetInnerHtml}
        </body>
      </html>
    `;
  };

  const handlePrintAgenda = () => {
    printHtmlDocument(buildAgendaPrintHtml(false));
  };

  const handleDownloadPdf = async () => {
    setIsExportingPdf(true);
    const iframe = document.createElement('iframe');
    iframe.setAttribute('aria-hidden', 'true');
    iframe.style.cssText = 'position:fixed;left:-10000px;top:0;width:1300px;height:1000px;border:0;';
    document.body.appendChild(iframe);
    try {
      const doc = iframe.contentDocument || iframe.contentWindow?.document;
      if (!doc) throw new Error('Iframe PDF tidak tersedia');
      doc.open();
      doc.write(buildAgendaPrintHtml(false));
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
      await new Promise((r) => setTimeout(r, 180));
      const target = doc.querySelector<HTMLElement>('.agenda-sheet') || doc.body;
      const canvas = await html2canvas(target, {
        scale: 2,
        backgroundColor: '#ffffff',
        useCORS: true,
        logging: false,
      });
      const pdf = new jsPDF({
        orientation: 'landscape',
        unit: 'mm',
        format: 'a4',
        compress: true,
      });
      const pageW = 297;
      const pageH = 210;
      const imgH = (canvas.height * pageW) / canvas.width;
      let offsetY = 0;
      let page = 0;
      const slicePxH = Math.floor((pageH * canvas.width) / pageW);
      while (offsetY < canvas.height) {
        const h = Math.min(slicePxH, canvas.height - offsetY);
        const sliceCanvas = document.createElement('canvas');
        sliceCanvas.width = canvas.width;
        sliceCanvas.height = h;
        const ctx = sliceCanvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, sliceCanvas.width, sliceCanvas.height);
          ctx.drawImage(canvas, 0, offsetY, canvas.width, h, 0, 0, canvas.width, h);
        }
        if (page > 0) pdf.addPage('a4', 'landscape');
        const drawMmH = (h * pageW) / canvas.width;
        pdf.addImage(sliceCanvas.toDataURL('image/jpeg', 0.94), 'JPEG', 0, 0, pageW, Math.min(drawMmH, pageH));
        offsetY += h;
        page += 1;
        if (imgH <= pageH) break;
      }
      const label = direction === 'masuk' ? 'Surat_Masuk' : 'Surat_Keluar';
      pdf.save(`Buku_Agenda_${label}_${academicYear.replace(/[^a-zA-Z0-9]/g, '_')}.pdf`);
      showSuccessToast(`PDF Buku Agenda ${direction === 'masuk' ? 'Surat Masuk' : 'Surat Keluar'} berhasil diunduh.`);
    } catch (err) {
      console.error('[Agenda PDF]', err);
      showWarningToast('Gagal membuat PDF Buku Agenda.');
    } finally {
      iframe.remove();
      setIsExportingPdf(false);
    }
  };

  const handleDownloadWord = () => {
    const html = buildAgendaPrintHtml(true);
    const blob = new Blob(['\ufeff', html], { type: 'application/msword' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const label = direction === 'masuk' ? 'Surat_Masuk' : 'Surat_Keluar';
    a.download = `Buku_Agenda_${label}_${academicYear.replace(/[^a-zA-Z0-9]/g, '_')}.doc`;
    a.click();
    URL.revokeObjectURL(url);
    showSuccessToast('File Word (.doc) Buku Agenda berhasil diunduh.');
  };

  const isMasuk = direction === 'masuk';

  return (
    <div className="space-y-5">
      {/* Control Card */}
      <div className="bg-white rounded-3xl border border-slate-200 p-5 shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div>
            <div className="flex items-center space-x-2">
              <BookOpen className="w-5 h-5 text-emerald-600" />
              <h2 className="text-base sm:text-lg font-black uppercase tracking-tight text-slate-900">
                {isMasuk ? 'Buku Agenda Surat Masuk' : 'Buku Agenda Surat Keluar'} ({filteredRows.length})
              </h2>
              <span className="inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-black">
                <CheckCircle2 className="w-3 h-3" />
                <span>Otomatis &amp; Cloud Sync</span>
              </span>
            </div>
            <p className="text-xs text-slate-500 font-medium mt-0.5">
              {isMasuk
                ? 'Setiap Surat Masuk yang dicatat otomatis masuk ke Buku Agenda & tersimpan di server.'
                : 'Setiap Surat Keluar yang dibuat di tab Buat & Edit Surat otomatis terisi di Buku Agenda ini.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isMasuk ? (
              <button
                type="button"
                onClick={openNewEntryModal}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black flex items-center space-x-1.5 cursor-pointer shadow-xs"
              >
                <Plus className="w-4 h-4" />
                <span>Catat Surat Masuk Baru</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={onCreateOutgoingLetter}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black flex items-center space-x-1.5 cursor-pointer shadow-xs"
                >
                  <Plus className="w-4 h-4" />
                  <span>Buat Surat Keluar</span>
                </button>
                <button
                  type="button"
                  onClick={openNewEntryModal}
                  className="px-3.5 py-2 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 text-xs font-bold flex items-center space-x-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Catat Baris Manual</span>
                </button>
              </>
            )}

            <label className="flex items-center space-x-1.5 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={showAllYears}
                onChange={(e) => setShowAllYears(e.target.checked)}
                className="rounded accent-emerald-600"
              />
              <span>Semua TA</span>
            </label>

            <button
              type="button"
              onClick={() => setShowSettingsPanel((v) => !v)}
              className={`px-3.5 py-2 rounded-xl border text-xs font-black flex items-center space-x-1.5 cursor-pointer transition-colors ${
                showSettingsPanel
                  ? 'bg-amber-50 border-amber-300 text-amber-900'
                  : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-800'
              }`}
            >
              <Settings2 className="w-3.5 h-3.5" />
              <span>Atur TTD &amp; Stempel Server</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadWord}
              className="px-3 py-2 rounded-xl bg-blue-700 hover:bg-blue-600 text-white text-xs font-black flex items-center space-x-1 cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Word</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={isExportingPdf}
              className="px-3 py-2 rounded-xl bg-slate-700 hover:bg-slate-600 disabled:opacity-60 text-white text-xs font-black flex items-center space-x-1 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isExportingPdf ? 'Proses...' : 'PDF'}</span>
            </button>

            <button
              type="button"
              onClick={handlePrintAgenda}
              className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black flex items-center space-x-1.5 cursor-pointer shadow-xs"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Cetak Agenda</span>
            </button>
          </div>
        </div>

        {/* TTD & Stempel Server Drawer */}
        {showSettingsPanel && (
          <div className="p-4 sm:p-5 bg-slate-50 rounded-2xl border border-slate-200 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200">
              <div>
                <h3 className="text-xs sm:text-sm font-black uppercase tracking-tight text-slate-900">
                  Pengaturan Tanda Tangan &amp; Stempel Buku Agenda (Tersimpan Permanen di Server Cloud)
                </h3>
                <p className="text-[11px] text-slate-500 font-medium">
                  Seluruh gambar TTD &amp; Stempel yang diunggah disimpan di server Firestore (<code className="bg-slate-200 px-1 rounded">school_assets</code>) sehingga tidak hilang saat ganti perangkat atau refresh browser.
                </p>
              </div>
              <button
                type="button"
                onClick={handleSaveConfigExplicit}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black flex items-center space-x-1.5 cursor-pointer shadow-xs"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Simpan Pengaturan ke Server</span>
              </button>
            </div>

            {/* Metadata Fields */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <div>
                <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                  Pengelola Arsip (Header)
                </label>
                <input
                  type="text"
                  value={localConfig.pengelolaArsip}
                  onChange={(e) =>
                    setLocalConfig((p) => ({ ...p, pengelolaArsip: e.target.value }))
                  }
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl font-bold text-slate-900"
                />
              </div>
              <div>
                <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                  Petugas Administrasi / Tata Usaha (Kiri)
                </label>
                <input
                  type="text"
                  value={localConfig.tuName}
                  onChange={(e) => setLocalConfig((p) => ({ ...p, tuName: e.target.value }))}
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl font-bold text-slate-900"
                />
              </div>
              <div>
                <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                  Tempat &amp; Tanggal (Kanan Atas TTD)
                </label>
                <input
                  type="text"
                  value={localConfig.headDateText}
                  onChange={(e) =>
                    setLocalConfig((p) => ({ ...p, headDateText: e.target.value }))
                  }
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl font-bold text-slate-900"
                />
              </div>
              <div>
                <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                  Nama Kepala Madrasah (Kanan)
                </label>
                <input
                  type="text"
                  value={localConfig.headName}
                  onChange={(e) => setLocalConfig((p) => ({ ...p, headName: e.target.value }))}
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl font-bold text-slate-900"
                />
              </div>
              <div>
                <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                  NIP Kepala Madrasah
                </label>
                <input
                  type="text"
                  value={localConfig.headNip}
                  onChange={(e) => setLocalConfig((p) => ({ ...p, headNip: e.target.value }))}
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl font-mono font-bold text-slate-900"
                />
              </div>
              <div>
                <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                  Jabatan Kiri
                </label>
                <input
                  type="text"
                  value={localConfig.tuTitleLine2}
                  onChange={(e) =>
                    setLocalConfig((p) => ({ ...p, tuTitleLine2: e.target.value }))
                  }
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl font-bold text-slate-900"
                />
              </div>
            </div>

            {/* 3 Upload Cards: TTD TU, TTD Kepala, Stempel */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 text-xs">
              {/* 1. TTD Petugas TU */}
              <div className="bg-white p-3.5 rounded-2xl border border-slate-200 space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="flex items-center space-x-2 font-black text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={localConfig.showTuSignature}
                      onChange={(e) =>
                        setLocalConfig((p) => ({ ...p, showTuSignature: e.target.checked }))
                      }
                      className="rounded accent-emerald-600"
                    />
                    <PenTool className="w-3.5 h-3.5 text-emerald-700" />
                    <span>TTD Petugas TU</span>
                  </label>
                  <span
                    className={`text-[10px] font-black px-2 py-0.5 rounded-full ${
                      sharedAssets?.customTuSignatureUrl
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    {sharedAssets?.customTuSignatureUrl ? 'Tersimpan di Server' : 'Belum diupload'}
                  </span>
                </div>
                {sharedAssets?.customTuSignatureUrl && (
                  <div className="h-12 bg-slate-50 rounded-xl border border-slate-200 flex items-center justify-center p-1">
                    <img
                      src={sharedAssets.customTuSignatureUrl}
                      alt="TTD Petugas TU"
                      className="max-h-10 object-contain"
                    />
                  </div>
                )}
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => tuSignUploadRef.current?.click()}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[10px] font-black flex items-center space-x-1 cursor-pointer"
                  >
                    <Upload className="w-3 h-3" />
                    <span>{sharedAssets?.customTuSignatureUrl ? 'Ganti PNG TTD TU' : 'Upload TTD TU'}</span>
                  </button>
                  {sharedAssets?.customTuSignatureUrl && (
                    <button
                      type="button"
                      onClick={() => onRemoveSharedAsset('customTuSignatureUrl')}
                      className="px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 text-[10px] font-bold cursor-pointer"
                    >
                      Hapus
                    </button>
                  )}
                  <input
                    ref={tuSignUploadRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      onUploadSharedAsset('customTuSignatureUrl', e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />
                </div>
                <div className="grid grid-cols-3 gap-2 text-[10px] text-slate-600 pt-1">
                  <label>
                    X ({localConfig.tuSignOffsetX})
                    <input
                      type="range"
                      min={-60}
                      max={140}
                      value={localConfig.tuSignOffsetX}
                      onChange={(e) =>
                        setLocalConfig((p) => ({ ...p, tuSignOffsetX: Number(e.target.value) }))
                      }
                      className="w-full accent-emerald-600"
                    />
                  </label>
                  <label>
                    Y ({localConfig.tuSignOffsetY})
                    <input
                      type="range"
                      min={-40}
                      max={40}
                      value={localConfig.tuSignOffsetY}
                      onChange={(e) =>
                        setLocalConfig((p) => ({ ...p, tuSignOffsetY: Number(e.target.value) }))
                      }
                      className="w-full accent-emerald-600"
                    />
                  </label>
                  <label>
                    Skala ({localConfig.tuSignScale}%)
                    <input
                      type="range"
                      min={50}
                      max={180}
                      step={5}
                      value={localConfig.tuSignScale}
                      onChange={(e) =>
                        setLocalConfig((p) => ({ ...p, tuSignScale: Number(e.target.value) }))
                      }
                      className="w-full accent-emerald-600"
                    />
                  </label>
                </div>
              </div>

              {/* 2. TTD Kepala Madrasah */}
              <div className="bg-white p-3.5 rounded-2xl border border-slate-200 space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="flex items-center space-x-2 font-black text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={localConfig.showHeadSignature}
                      onChange={(e) =>
                        setLocalConfig((p) => ({ ...p, showHeadSignature: e.target.checked }))
                      }
                      className="rounded accent-emerald-600"
                    />
                    <PenTool className="w-3.5 h-3.5 text-slate-800" />
                    <span>TTD Kepala Madrasah</span>
                  </label>
                  <span
                    className={`text-[10px] font-black px-2 py-0.5 rounded-full ${
                      sharedAssets?.customSignatureUrl
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    {sharedAssets?.customSignatureUrl ? 'Tersimpan di Server' : 'Belum diupload'}
                  </span>
                </div>
                {sharedAssets?.customSignatureUrl && (
                  <div className="h-12 bg-slate-50 rounded-xl border border-slate-200 flex items-center justify-center p-1">
                    <img
                      src={sharedAssets.customSignatureUrl}
                      alt="TTD Kepala Madrasah"
                      className="max-h-10 object-contain"
                    />
                  </div>
                )}
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => headSignUploadRef.current?.click()}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[10px] font-black flex items-center space-x-1 cursor-pointer"
                  >
                    <Upload className="w-3 h-3" />
                    <span>
                      {sharedAssets?.customSignatureUrl ? 'Ganti PNG TTD Kepala' : 'Upload TTD Kepala'}
                    </span>
                  </button>
                  {sharedAssets?.customSignatureUrl && (
                    <button
                      type="button"
                      onClick={() => onRemoveSharedAsset('customSignatureUrl')}
                      className="px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 text-[10px] font-bold cursor-pointer"
                    >
                      Hapus
                    </button>
                  )}
                  <input
                    ref={headSignUploadRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      onUploadSharedAsset('customSignatureUrl', e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />
                </div>
                <div className="grid grid-cols-3 gap-2 text-[10px] text-slate-600 pt-1">
                  <label>
                    X ({localConfig.headSignOffsetX})
                    <input
                      type="range"
                      min={-60}
                      max={140}
                      value={localConfig.headSignOffsetX}
                      onChange={(e) =>
                        setLocalConfig((p) => ({
                          ...p,
                          headSignOffsetX: Number(e.target.value),
                        }))
                      }
                      className="w-full accent-emerald-600"
                    />
                  </label>
                  <label>
                    Y ({localConfig.headSignOffsetY})
                    <input
                      type="range"
                      min={-40}
                      max={40}
                      value={localConfig.headSignOffsetY}
                      onChange={(e) =>
                        setLocalConfig((p) => ({
                          ...p,
                          headSignOffsetY: Number(e.target.value),
                        }))
                      }
                      className="w-full accent-emerald-600"
                    />
                  </label>
                  <label>
                    Skala ({localConfig.headSignScale}%)
                    <input
                      type="range"
                      min={50}
                      max={180}
                      step={5}
                      value={localConfig.headSignScale}
                      onChange={(e) =>
                        setLocalConfig((p) => ({
                          ...p,
                          headSignScale: Number(e.target.value),
                        }))
                      }
                      className="w-full accent-emerald-600"
                    />
                  </label>
                </div>
              </div>

              {/* 3. Stempel Madrasah */}
              <div className="bg-white p-3.5 rounded-2xl border border-slate-200 space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="flex items-center space-x-2 font-black text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={localConfig.showStamp}
                      onChange={(e) =>
                        setLocalConfig((p) => ({ ...p, showStamp: e.target.checked }))
                      }
                      className="rounded accent-blue-700"
                    />
                    <Stamp className="w-3.5 h-3.5 text-blue-700" />
                    <span>Stempel Madrasah</span>
                  </label>
                  <span
                    className={`text-[10px] font-black px-2 py-0.5 rounded-full ${
                      sharedAssets?.customStampUrl
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    {sharedAssets?.customStampUrl ? 'Tersimpan di Server' : 'Belum diupload'}
                  </span>
                </div>
                {sharedAssets?.customStampUrl && (
                  <div className="h-12 bg-slate-50 rounded-xl border border-slate-200 flex items-center justify-center p-1">
                    <img
                      src={sharedAssets.customStampUrl}
                      alt="Stempel Madrasah"
                      className="max-h-10 object-contain"
                    />
                  </div>
                )}
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => stampUploadRef.current?.click()}
                    className="px-2.5 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-600 text-white text-[10px] font-black flex items-center space-x-1 cursor-pointer"
                  >
                    <Upload className="w-3 h-3" />
                    <span>{sharedAssets?.customStampUrl ? 'Ganti PNG Stempel' : 'Upload Stempel'}</span>
                  </button>
                  {sharedAssets?.customStampUrl && (
                    <button
                      type="button"
                      onClick={() => onRemoveSharedAsset('customStampUrl')}
                      className="px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 text-[10px] font-bold cursor-pointer"
                    >
                      Hapus
                    </button>
                  )}
                  <input
                    ref={stampUploadRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      onUploadSharedAsset('customStampUrl', e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />
                </div>
                <div className="grid grid-cols-3 gap-2 text-[10px] text-slate-600 pt-1">
                  <label>
                    X ({localConfig.stampOffsetX})
                    <input
                      type="range"
                      min={-60}
                      max={140}
                      value={localConfig.stampOffsetX}
                      onChange={(e) =>
                        setLocalConfig((p) => ({ ...p, stampOffsetX: Number(e.target.value) }))
                      }
                      className="w-full accent-blue-700"
                    />
                  </label>
                  <label>
                    Y ({localConfig.stampOffsetY})
                    <input
                      type="range"
                      min={-40}
                      max={40}
                      value={localConfig.stampOffsetY}
                      onChange={(e) =>
                        setLocalConfig((p) => ({ ...p, stampOffsetY: Number(e.target.value) }))
                      }
                      className="w-full accent-blue-700"
                    />
                  </label>
                  <label>
                    Ukuran ({localConfig.stampSize}px)
                    <input
                      type="range"
                      min={50}
                      max={140}
                      step={2}
                      value={localConfig.stampSize}
                      onChange={(e) =>
                        setLocalConfig((p) => ({ ...p, stampSize: Number(e.target.value) }))
                      }
                      className="w-full accent-blue-700"
                    />
                  </label>
                </div>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => {
                  const reset = createDefaultAgendaConfig(localConfig.headName, localConfig.headNip);
                  setLocalConfig((p) => ({
                    ...p,
                    stampOffsetX: reset.stampOffsetX,
                    stampOffsetY: reset.stampOffsetY,
                    stampSize: reset.stampSize,
                    headSignOffsetX: reset.headSignOffsetX,
                    headSignOffsetY: reset.headSignOffsetY,
                    headSignScale: reset.headSignScale,
                    tuSignOffsetX: reset.tuSignOffsetX,
                    tuSignOffsetY: reset.tuSignOffsetY,
                    tuSignScale: reset.tuSignScale,
                  }));
                }}
                className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-[11px] font-bold text-slate-700 flex items-center space-x-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset Posisi TTD &amp; Stempel</span>
              </button>
            </div>
          </div>
        )}

        {/* Quick Data Table (Interactive Row Actions) */}
        {filteredRows.length > 0 && (
          <div className="bg-slate-50 rounded-2xl border border-slate-200 p-3.5 space-y-2">
            <div className="text-[11px] font-black uppercase tracking-wider text-slate-600 flex items-center justify-between">
              <span>Daftar Baris Terisi ({filteredRows.length}) — Klik Edit untuk melengkapi Disposisi / Ket. Paraf</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="text-[10px] font-black uppercase text-slate-500 border-b border-slate-200">
                    <th className="py-2 px-2">No. Agenda</th>
                    <th className="py-2 px-2">{isMasuk ? 'Tgl. Diterima' : 'Tgl. Keluar'}</th>
                    {isMasuk ? (
                      <>
                        <th className="py-2 px-2">Asal Surat</th>
                        <th className="py-2 px-2">Nomor &amp; Tanggal</th>
                      </>
                    ) : (
                      <>
                        <th className="py-2 px-2">Nomor Surat</th>
                        <th className="py-2 px-2">Tujuan Surat / Penerima</th>
                      </>
                    )}
                    <th className="py-2 px-2">Perihal</th>
                    <th className="py-2 px-2">{isMasuk ? 'Disposisi' : 'Lampiran / Sifat'}</th>
                    <th className="py-2 px-2 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70">
                  {filteredRows.map((row) => (
                    <tr key={row.id} className="hover:bg-white transition-colors">
                      <td className="py-2 px-2 font-mono font-black text-emerald-800 whitespace-nowrap">
                        {row.agendaNumber}
                      </td>
                      <td className="py-2 px-2 font-semibold text-slate-700 whitespace-nowrap">
                        {isMasuk
                          ? formatDateDdMmYyyy(row.agendaDate)
                          : formatDateIndonesianFull(row.agendaDate)}
                      </td>
                      {isMasuk ? (
                        <>
                          <td className="py-2 px-2 font-bold text-slate-900 max-w-[180px] whitespace-pre-line">
                            {row.senderOrRecipient}
                          </td>
                          <td className="py-2 px-2 text-slate-700 max-w-[180px] truncate">
                            <div className="font-mono font-bold truncate">{row.letterNumber}</div>
                            {row.letterDate && (
                              <div className="text-[10px] text-slate-500">
                                {formatDateIndonesianShort(row.letterDate)}
                              </div>
                            )}
                          </td>
                        </>
                      ) : (
                        <>
                          <td className="py-2 px-2 font-mono font-bold text-slate-800 max-w-[180px] truncate">
                            {row.letterNumber}
                          </td>
                          <td className="py-2 px-2 font-bold text-slate-900 max-w-[200px] whitespace-pre-line">
                            {row.senderOrRecipient}
                          </td>
                        </>
                      )}
                      <td className="py-2 px-2 font-semibold text-slate-800 max-w-[200px] truncate">
                        {row.subject}
                      </td>
                      <td className="py-2 px-2 text-slate-600 max-w-[160px] truncate">
                        {row.disposition || '-'}
                      </td>
                      <td className="py-2 px-2">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => openEditEntryModal(row)}
                            className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-black flex items-center space-x-1 cursor-pointer"
                          >
                            <Edit3 className="w-3 h-3" />
                            <span>Edit Agenda</span>
                          </button>
                          {row.sourceLetterId && (
                            <button
                              type="button"
                              onClick={() => onOpenLetterInEditor(row.sourceLetterId!)}
                              className="px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[10px] font-bold flex items-center space-x-1 cursor-pointer"
                              title="Buka di Editor Surat"
                            >
                              <ExternalLink className="w-3 h-3" />
                              <span>Surat</span>
                            </button>
                          )}
                          {!row.sourceLetterId && (
                            <button
                              type="button"
                              onClick={() => handleDeleteRow(row)}
                              className="p-1 rounded-lg bg-white hover:bg-rose-50 text-slate-500 hover:text-rose-700 border border-slate-200 cursor-pointer"
                              title="Hapus baris"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* LIVE WYSIWYG BUKU AGENDA PAPER SHEET (Matches reference screenshots) */}
      <div className="bg-slate-200/80 rounded-3xl p-3 sm:p-6 border border-slate-300 overflow-x-auto">
        <div
          className="bg-white text-black mx-auto shadow-xl border border-slate-300"
          style={{
            width: '1040px',
            minHeight: '735px',
            padding: '28px 34px',
            fontFamily: "'Bookman Old Style', Georgia, 'Times New Roman', serif",
          }}
        >
          {/* KOP SURAT */}
          <div className="flex items-center pb-1">
            <div className="w-[74px] h-[74px] shrink-0 flex items-center justify-center">
              <img
                src={MI_LOGO_PATH}
                alt="Logo MI Islamiyah Rowosari"
                className="w-[68px] h-[68px] object-contain"
              />
            </div>
            <div className="flex-1 text-center pr-[54px] leading-[1.22]">
              <div className="text-[13px] font-bold uppercase tracking-[0.2px] text-black">
                LEMBAGA PENDIDIKAN MA’ARIF NU
              </div>
              <div className="text-[19px] font-bold uppercase tracking-[0.3px] text-[#14532d] my-[1px]">
                “MI ISLAMIYAH ROWOSARI”
              </div>
              <div className="text-[12px] font-bold uppercase text-black">
                BADAN HUKUM PERKUMPULAN NAHDLATUL ULAMA
              </div>
              <div className="text-[10.5px] font-bold text-black mt-[1px]">
                SK MENKUMHAM NO. AHU-119.AH.01.08 TAHUN 2013
              </div>
              <div className="text-[9.5px] font-normal text-black mt-[1px]">
                Status : Terakreditasi B, NSM : 111233250075, NPSN : 60713227 | e-mail : miirowosari@yahoo.co.id / miirowosari@gmail.com
              </div>
              <div className="text-[9.5px] font-normal text-black mt-[1px]">
                Alamat : Jl. Masjid Adiloko, No.03, Rt.04/Rw.04, Rowosari, Limpung, Batang
              </div>
            </div>
          </div>
          <div
            className="mt-1 mb-2.5"
            style={{
              borderTop: '1.8px solid #000000',
              borderBottom: '0.8px solid #000000',
              height: '3px',
            }}
          />

          {/* JUDUL */}
          <div className="text-center mb-2.5 leading-[1.3]">
            <div className="text-[13px] font-bold uppercase">
              {isMasuk ? 'BUKU AGENDA / TABEL SURAT MASUK' : 'BUKU AGENDA / TABEL SURAT KELUAR'}
            </div>
            <div className="text-[13px] font-bold uppercase">MI ISLAMIYAH ROWOSARI</div>
          </div>

          {/* IDENTITAS */}
          <div className="grid grid-cols-2 gap-4 mb-2.5 text-[11.5px]">
            <div className="space-y-0.5">
              <div className="flex">
                <span className="w-[140px] font-bold shrink-0">Satuan Pendidikan</span>
                <span>: MI Islamiyah Rowosari</span>
              </div>
              <div className="flex">
                <span className="w-[140px] font-bold shrink-0">NSM / NPSN</span>
                <span>: 111233250075 / 60713227</span>
              </div>
            </div>
            <div className="space-y-0.5">
              <div className="flex">
                <span className="w-[130px] font-bold shrink-0">Tahun Pelajaran</span>
                <span>: {formattedAcademicYear}</span>
              </div>
              <div className="flex">
                <span className="w-[130px] font-bold shrink-0">Pengelola Arsip</span>
                <span>: {localConfig.pengelolaArsip}</span>
              </div>
            </div>
          </div>

          {/* TABEL 8 KOLOM */}
          <table className="w-full border-collapse text-[10.5px] leading-[1.32] table-fixed">
            <thead>
              <tr style={{ backgroundColor: '#eaf2ec' }}>
                <th className="w-[4%] border border-slate-700 py-2 px-1 text-center font-bold">
                  No.
                </th>
                <th
                  className={`${isMasuk ? 'w-[9%]' : 'w-[8%]'} border border-slate-700 py-2 px-1 text-center font-bold`}
                >
                  No. Agenda
                </th>
                <th
                  className={`${isMasuk ? 'w-[10%]' : 'w-[12%]'} border border-slate-700 py-2 px-1 text-center font-bold`}
                >
                  {isMasuk ? 'Tgl. Diterima' : 'Tgl. Keluar'}
                </th>
                {isMasuk ? (
                  <>
                    <th className="w-[17%] border border-slate-700 py-2 px-1.5 text-center font-bold">
                      Asal Surat / Pengirim
                    </th>
                    <th className="w-[17%] border border-slate-700 py-2 px-1.5 text-center font-bold">
                      Nomor &amp; Tanggal Surat
                    </th>
                  </>
                ) : (
                  <>
                    <th className="w-[16%] border border-slate-700 py-2 px-1.5 text-center font-bold">
                      Nomor Surat
                    </th>
                    <th className="w-[19%] border border-slate-700 py-2 px-1.5 text-center font-bold">
                      Tujuan Surat / Penerima
                    </th>
                  </>
                )}
                <th className="w-[21%] border border-slate-700 py-2 px-1.5 text-center font-bold">
                  Perihal / Ringkasan Isi
                </th>
                <th
                  className={`${isMasuk ? 'w-[13%]' : 'w-[12%]'} border border-slate-700 py-2 px-1.5 text-center font-bold`}
                >
                  {isMasuk ? 'Disposisi / Tujuan' : 'Lampiran / Sifat'}
                </th>
                <th
                  className={`${isMasuk ? 'w-[9%]' : 'w-[8%]'} border border-slate-700 py-2 px-1 text-center font-bold`}
                >
                  {isMasuk ? 'Ket. / Paraf' : 'Ket. / Arsip'}
                </th>
              </tr>
            </thead>
            <tbody>
              {displaySheetRows.map(({ index, row }) => (
                <tr
                  key={row ? row.id : `empty-${index}`}
                  onClick={() => (row ? openEditEntryModal(row) : undefined)}
                  className={row ? 'hover:bg-emerald-50/40 cursor-pointer' : ''}
                  style={{ height: '27px' }}
                >
                  <td className="border border-slate-700 py-1 px-1 text-center align-top">
                    {index}
                  </td>
                  <td className="border border-slate-700 py-1 px-1 text-center align-top font-bold">
                    {row?.agendaNumber || ''}
                  </td>
                  <td className="border border-slate-700 py-1 px-1 text-center align-top">
                    {row
                      ? isMasuk
                        ? formatDateDdMmYyyy(row.agendaDate)
                        : formatDateIndonesianFull(row.agendaDate)
                      : ''}
                  </td>
                  {isMasuk ? (
                    <>
                      <td className="border border-slate-700 py-1 px-1.5 align-top break-words whitespace-pre-line">
                        {row?.senderOrRecipient || ''}
                      </td>
                      <td className="border border-slate-700 py-1 px-1.5 align-top break-words">
                        {row ? (
                          <>
                            <div>{row.letterNumber}</div>
                            {row.letterDate && (
                              <div className="text-[9.5px] text-slate-700">
                                {formatDateIndonesianShort(row.letterDate)}
                              </div>
                            )}
                          </>
                        ) : (
                          ''
                        )}
                      </td>
                    </>
                  ) : (
                    <>
                      <td className="border border-slate-700 py-1 px-1.5 align-top break-words">
                        {row?.letterNumber || ''}
                      </td>
                      <td className="border border-slate-700 py-1 px-1.5 align-top break-words whitespace-pre-line">
                        {row?.senderOrRecipient || ''}
                      </td>
                    </>
                  )}
                  <td className="border border-slate-700 py-1 px-1.5 align-top break-words">
                    {row?.subject || ''}
                  </td>
                  <td
                    className={`border border-slate-700 py-1 px-1.5 align-top break-words ${
                      !isMasuk ? 'text-center' : ''
                    }`}
                  >
                    {row?.disposition || ''}
                  </td>
                  <td className="border border-slate-700 py-1 px-1.5 align-top break-words">
                    {row?.notesParaf || ''}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {/* SIGNATURE FOOTER BLOCK (Exact match to reference image_802823e0.png) */}
          <div className="grid grid-cols-2 gap-6 mt-7 text-[11.5px] leading-[1.38]">
            {/* Left Column: Petugas Administrasi / Tata Usaha */}
            <div className="text-center">
              <div>&nbsp;</div>
              <div>{localConfig.tuTitleLine1}</div>
              <div>{localConfig.tuTitleLine2}</div>
              <div className="h-[56px] w-[230px] mx-auto my-1 relative">
                {localConfig.showTuSignature && sharedAssets?.customTuSignatureUrl && (
                  <img
                    src={sharedAssets.customTuSignatureUrl}
                    alt="TTD Petugas Administrasi"
                    style={{
                      left: `${localConfig.tuSignOffsetX}px`,
                      top: `${localConfig.tuSignOffsetY}px`,
                      height: `${Math.round((50 * localConfig.tuSignScale) / 100)}px`,
                      maxWidth: `${Math.round((140 * localConfig.tuSignScale) / 100)}px`,
                    }}
                    className="absolute object-contain pointer-events-none z-20"
                  />
                )}
              </div>
              <div className="font-bold">{localConfig.tuName}</div>
            </div>

            {/* Right Column: Kepala Madrasah */}
            <div className="text-center">
              <div>{localConfig.headDateText}</div>
              <div>{localConfig.headTitleLine1}</div>
              <div>{localConfig.headTitleLine2}</div>
              <div className="h-[56px] w-[230px] mx-auto my-1 relative">
                {localConfig.showStamp && sharedAssets?.customStampUrl && (
                  <img
                    src={sharedAssets.customStampUrl}
                    alt="Stempel Madrasah"
                    style={{
                      left: `${localConfig.stampOffsetX}px`,
                      top: `${localConfig.stampOffsetY}px`,
                      width: `${localConfig.stampSize}px`,
                      height: `${localConfig.stampSize}px`,
                    }}
                    className="absolute object-contain opacity-85 mix-blend-multiply pointer-events-none z-10"
                  />
                )}
                {localConfig.showHeadSignature && sharedAssets?.customSignatureUrl && (
                  <img
                    src={sharedAssets.customSignatureUrl}
                    alt="TTD Kepala Madrasah"
                    style={{
                      left: `${localConfig.headSignOffsetX}px`,
                      top: `${localConfig.headSignOffsetY}px`,
                      height: `${Math.round((50 * localConfig.headSignScale) / 100)}px`,
                      maxWidth: `${Math.round((140 * localConfig.headSignScale) / 100)}px`,
                    }}
                    className="absolute object-contain pointer-events-none z-20"
                  />
                )}
              </div>
              <div className="font-bold">{localConfig.headName}</div>
              {localConfig.headNip && <div>NIP. {localConfig.headNip}</div>}
            </div>
          </div>
        </div>
      </div>

      {/* MODAL FORM: BUAT / EDIT AGENDA SURAT MASUK ATAU KELUAR */}
      {isFormOpen && editingEntry && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-xl overflow-hidden">
            <div className="bg-slate-900 text-white px-5 py-4 flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <Calendar className="w-4 h-4 text-emerald-400" />
                <h3 className="text-sm font-black uppercase tracking-tight">
                  {editingEntry.direction === 'masuk'
                    ? 'Catat / Edit Surat Masuk (Otomatis ke Buku Agenda)'
                    : 'Edit Baris Buku Agenda Surat Keluar'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setIsFormOpen(false);
                  setEditingEntry(null);
                }}
                className="p-1 rounded-lg hover:bg-slate-800 text-slate-300 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitForm} className="p-5 space-y-3.5 text-xs font-bold text-slate-700">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[10px] uppercase text-slate-500 mb-1">
                    No. Agenda
                  </label>
                  <input
                    type="text"
                    required
                    value={editingEntry.agendaNumber}
                    onChange={(e) =>
                      setEditingEntry((p) => (p ? { ...p, agendaNumber: e.target.value } : p))
                    }
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-mono font-black text-emerald-800"
                  />
                </div>
                <div>
                  <label className="block text-[10px] uppercase text-slate-500 mb-1">
                    {editingEntry.direction === 'masuk' ? 'Tgl. Diterima' : 'Tgl. Keluar'}
                  </label>
                  <input
                    type="date"
                    required
                    value={editingEntry.agendaDate}
                    onChange={(e) =>
                      setEditingEntry((p) => (p ? { ...p, agendaDate: e.target.value } : p))
                    }
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-[10px] uppercase text-slate-500 mb-1">
                    Tahun Pelajaran
                  </label>
                  <input
                    type="text"
                    required
                    value={editingEntry.academicYear}
                    onChange={(e) =>
                      setEditingEntry((p) => (p ? { ...p, academicYear: e.target.value } : p))
                    }
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-900"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[10px] uppercase text-slate-500 mb-1">
                  {editingEntry.direction === 'masuk'
                    ? 'Asal Surat / Pengirim'
                    : 'Tujuan Surat / Penerima'}
                </label>
                <textarea
                  rows={2}
                  required
                  placeholder={
                    editingEntry.direction === 'masuk'
                      ? 'Contoh: Kemenag Kab. Batang / KKG MI Kec. Limpung'
                      : 'Contoh:\nBapak/Ibu Wali Murid\nMI Islamiyah Rowosari'
                  }
                  value={editingEntry.senderOrRecipient}
                  onChange={(e) =>
                    setEditingEntry((p) => (p ? { ...p, senderOrRecipient: e.target.value } : p))
                  }
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-900"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] uppercase text-slate-500 mb-1">
                    Nomor Surat
                  </label>
                  <input
                    type="text"
                    placeholder="Contoh: 008/KKG-MI/X/2026"
                    value={editingEntry.letterNumber}
                    onChange={(e) =>
                      setEditingEntry((p) => (p ? { ...p, letterNumber: e.target.value } : p))
                    }
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-mono font-bold text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-[10px] uppercase text-slate-500 mb-1">
                    Tanggal Surat Asli
                  </label>
                  <input
                    type="date"
                    value={editingEntry.letterDate || ''}
                    onChange={(e) =>
                      setEditingEntry((p) => (p ? { ...p, letterDate: e.target.value } : p))
                    }
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-900"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[10px] uppercase text-slate-500 mb-1">
                  Perihal / Ringkasan Isi
                </label>
                <textarea
                  rows={2}
                  required
                  placeholder="Ringkasan perihal atau isi pokok surat..."
                  value={editingEntry.subject}
                  onChange={(e) =>
                    setEditingEntry((p) => (p ? { ...p, subject: e.target.value } : p))
                  }
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold text-slate-900"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] uppercase text-slate-500 mb-1">
                    {editingEntry.direction === 'masuk'
                      ? 'Disposisi / Tujuan'
                      : 'Lampiran / Sifat'}
                  </label>
                  <input
                    type="text"
                    placeholder={
                      editingEntry.direction === 'masuk'
                        ? 'Contoh: Kepala Madrasah / Waka Kurikulum'
                        : 'Contoh: Pemberitahuan / -'
                    }
                    value={editingEntry.disposition || ''}
                    onChange={(e) =>
                      setEditingEntry((p) => (p ? { ...p, disposition: e.target.value } : p))
                    }
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-[10px] uppercase text-slate-500 mb-1">
                    {editingEntry.direction === 'masuk' ? 'Ket. / Paraf' : 'Ket. / Arsip'}
                  </label>
                  <input
                    type="text"
                    placeholder="Contoh: Diarsipkan / Selesai"
                    value={editingEntry.notesParaf || ''}
                    onChange={(e) =>
                      setEditingEntry((p) => (p ? { ...p, notesParaf: e.target.value } : p))
                    }
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-900"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    setIsFormOpen(false);
                    setEditingEntry(null);
                  }}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSavingForm}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-black flex items-center space-x-1.5 cursor-pointer shadow-xs"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{isSavingForm ? 'Menyimpan...' : 'Simpan ke Buku Agenda'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
