import React, { useState, useMemo, useEffect } from 'react';
import {
  UserCheck,
  Save,
  Printer,
  Download,
  FileSpreadsheet,
  RotateCcw,
  Copy,
  CheckCircle2,
  Plus,
  Search,
  Award,
  ChevronRight,
  Link2,
  X,
  Users,
  ShieldCheck,
  RefreshCw,
  FileText,
  FileType,
  Layers,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { useApp } from '../context/AppContext';
import {
  OfficialDocumentDraft,
  PkkmComponentKey,
  PkkmDocument,
  PkkmIndicatorItem,
  PkkmPeriodType,
} from '../types';
import {
  createDefaultPkkmDocument,
  hydratePkkmDocument,
  PKKM_COMPONENTS,
} from '../data/edmPkkmTemplates';
import { buildPkkmDraftForCode } from '../data/edmPkkmDrafts';
import { showConfirmDialog, showSuccessToast } from '../utils/alerts';
import { buildOfficialKopHtml, downloadF4PortraitPdf, printHtmlDocument } from '../utils/printUtils';

const PKKM_PERIODS: PkkmPeriodType[] = [
  'Tahunan (Tahun ke-1)',
  'Tahunan (Tahun ke-2)',
  'Tahunan (Tahun ke-3)',
  'Empat Tahunan (Tahun ke-4)',
];

const SCORE_STYLES: Record<1 | 2 | 3 | 4, { label: string; short: string; btn: string; badge: string }> = {
  1: {
    label: '1 - Kurang',
    short: 'Kurang',
    btn: 'bg-rose-600 text-white border-rose-600',
    badge: 'bg-rose-100 text-rose-800 border-rose-300',
  },
  2: {
    label: '2 - Cukup',
    short: 'Cukup',
    btn: 'bg-amber-500 text-white border-amber-500',
    badge: 'bg-amber-100 text-amber-900 border-amber-300',
  },
  3: {
    label: '3 - Baik',
    short: 'Baik',
    btn: 'bg-blue-600 text-white border-blue-600',
    badge: 'bg-blue-100 text-blue-900 border-blue-300',
  },
  4: {
    label: '4 - Sangat Baik',
    short: 'Sangat Baik',
    btn: 'bg-emerald-600 text-white border-emerald-600',
    badge: 'bg-emerald-100 text-emerald-900 border-emerald-300',
  },
};

const escapeHtml = (str: string) => {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
};

function getPkkmPredicate(scorePercent: number) {
  if (scorePercent >= 91) {
    return { label: 'Amat Baik', colorClass: 'bg-emerald-100 text-emerald-900 border-emerald-300' };
  }
  if (scorePercent >= 76) {
    return { label: 'Baik', colorClass: 'bg-blue-100 text-blue-900 border-blue-300' };
  }
  if (scorePercent >= 61) {
    return { label: 'Cukup', colorClass: 'bg-amber-100 text-amber-900 border-amber-300' };
  }
  if (scorePercent >= 51) {
    return { label: 'Sedang', colorClass: 'bg-orange-100 text-orange-900 border-orange-300' };
  }
  return { label: 'Kurang', colorClass: 'bg-rose-100 text-rose-800 border-rose-300' };
}

const formatDraftContentHtml = (text: string) =>
  escapeHtml(text || '')
    .replace(/ {2}/g, ' &nbsp;')
    .replace(/\r?\n/g, '<br/>');

export const PkkmView: React.FC = () => {
  const {
    activeAcademicYear,
    academicYears,
    pkkmDocuments,
    savePkkmDocument,
    resetPkkmDocument,
    copyPkkmFromYear,
    settings,
    isGuru,
  } = useApp();

  const [draft, setDraft] = useState<PkkmDocument>(() => {
    const base =
      pkkmDocuments[activeAcademicYear] ||
      createDefaultPkkmDocument(activeAcademicYear, {
        headmasterName: settings.headmaster,
        headmasterNip: settings.headmasterNip,
        schoolName: settings.schoolName,
      });
    return hydratePkkmDocument(base, {
      schoolName: settings.schoolName,
      headmasterName: settings.headmaster,
      headmasterNip: settings.headmasterNip,
    });
  });

  const [activeComponent, setActiveComponent] = useState<'ALL' | PkkmComponentKey>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedItemId, setSelectedItemId] = useState<string>('');
  const [rightTab, setRightTab] = useState<'assessment' | 'draft'>('assessment');
  const [customEvidenceInput, setCustomEvidenceInput] = useState('');
  const [isMetadataOpen, setIsMetadataOpen] = useState(false);
  const [isCopyModalOpen, setIsCopyModalOpen] = useState(false);
  const [copySourceYear, setCopySourceYear] = useState<string>(
    academicYears.find((y) => y !== activeAcademicYear) || activeAcademicYear
  );
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);

  // Sync draft when activeAcademicYear changes
  useEffect(() => {
    const rawDoc =
      pkkmDocuments[activeAcademicYear] ||
      createDefaultPkkmDocument(activeAcademicYear, {
        headmasterName: settings.headmaster,
        headmasterNip: settings.headmasterNip,
        schoolName: settings.schoolName,
      });
    const hydrated = hydratePkkmDocument(rawDoc, {
      schoolName: settings.schoolName,
      headmasterName: settings.headmaster,
      headmasterNip: settings.headmasterNip,
    });
    setDraft(hydrated);
    setSelectedItemId((prev) =>
      prev && hydrated.items.some((i) => i.id === prev) ? prev : hydrated.items[0]?.id || ''
    );
    setHasUnsavedChanges(false);
  }, [
    activeAcademicYear,
    pkkmDocuments,
    settings.headmaster,
    settings.headmasterNip,
    settings.schoolName,
  ]);

  const activeItems = useMemo(() => {
    return draft.items.filter((i) => draft.includeComponent5 || i.component !== '5');
  }, [draft.items, draft.includeComponent5]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activeItems.filter((item) => {
      if (activeComponent !== 'ALL' && item.component !== activeComponent) return false;
      if (!q) return true;
      return (
        item.code.toLowerCase().includes(q) ||
        item.criteria.toLowerCase().includes(q) ||
        item.assessorNote.toLowerCase().includes(q) ||
        item.expectedEvidence.some((e) => e.toLowerCase().includes(q))
      );
    });
  }, [activeItems, activeComponent, searchQuery]);

  useEffect(() => {
    if (filteredItems.length > 0 && !filteredItems.some((i) => i.id === selectedItemId)) {
      setSelectedItemId(filteredItems[0].id);
    }
  }, [filteredItems, selectedItemId]);

  const selectedItem = useMemo(
    () => activeItems.find((i) => i.id === selectedItemId) || filteredItems[0] || null,
    [activeItems, selectedItemId, filteredItems]
  );

  // Component & Final PKKM Calculations
  const metrics = useMemo(() => {
    const visibleComponents = PKKM_COMPONENTS.filter((c) => draft.includeComponent5 || c.key !== '5');

    const byComponent = visibleComponents.map((comp) => {
      const items = activeItems.filter((i) => i.component === comp.key);
      const score = items.reduce((a, b) => a + b.score, 0);
      const max = items.length * 4;
      const pct = max > 0 ? Math.round((score / max) * 1000) / 10 : 0;
      return {
        ...comp,
        count: items.length,
        score,
        max,
        pct,
        predicate: getPkkmPredicate(pct),
      };
    });

    const totalItems = activeItems.length;
    const totalScore = activeItems.reduce((a, b) => a + b.score, 0);
    const maxScore = totalItems * 4;
    const finalNilai = maxScore > 0 ? Math.round((totalScore / maxScore) * 10000) / 100 : 0;
    const finalPredicate = getPkkmPredicate(finalNilai);

    const totalEvidences = activeItems.reduce((a, b) => a + b.expectedEvidence.length, 0);
    const checkedEvidences = activeItems.reduce((a, b) => a + b.checkedEvidences.length, 0);

    return {
      visibleComponents,
      byComponent,
      totalItems,
      totalScore,
      maxScore,
      finalNilai,
      finalPredicate,
      totalEvidences,
      checkedEvidences,
    };
  }, [activeItems, draft.includeComponent5]);

  const updateItemField = <K extends keyof PkkmIndicatorItem>(
    itemId: string,
    field: K,
    value: PkkmIndicatorItem[K]
  ) => {
    if (isGuru) return;
    setDraft((prev) => ({
      ...prev,
      items: prev.items.map((item) => (item.id === itemId ? { ...item, [field]: value } : item)),
    }));
    setHasUnsavedChanges(true);
  };

  const getActiveItemDraft = (item: PkkmIndicatorItem): OfficialDocumentDraft => {
    if (item.documentDraft) return item.documentDraft;
    return buildPkkmDraftForCode(item.code, {
      academicYear: draft.academicYear,
      schoolName: settings.schoolName,
      headmasterName: draft.headmasterName || settings.headmaster,
      headmasterNip: draft.headmasterNip || settings.headmasterNip,
      date: draft.assessmentDate,
    });
  };

  const updateItemDraftField = <K extends keyof OfficialDocumentDraft>(
    item: PkkmIndicatorItem,
    field: K,
    value: OfficialDocumentDraft[K]
  ) => {
    if (isGuru) return;
    const currentDraft = getActiveItemDraft(item);
    updateItemField(item.id, 'documentDraft', {
      ...currentDraft,
      [field]: value,
    });
  };

  const handleResetSingleDraft = async (item: PkkmIndicatorItem) => {
    if (isGuru) return;
    const ok = await showConfirmDialog(
      `Reset Draf Dokumen ${item.code}?`,
      `Kembalikan draf dokumen bukti PKKM butir ${item.code} ke template standar awal?`
    );
    if (!ok) return;
    const freshDraft = buildPkkmDraftForCode(item.code, {
      academicYear: draft.academicYear,
      schoolName: settings.schoolName,
      headmasterName: draft.headmasterName || settings.headmaster,
      headmasterNip: draft.headmasterNip || settings.headmasterNip,
      date: draft.assessmentDate,
    });
    updateItemField(item.id, 'documentDraft', freshDraft);
    showSuccessToast(`Draf dokumen butir ${item.code} berhasil direset ke template standar.`);
  };

  const toggleEvidence = (item: PkkmIndicatorItem, evLabel: string) => {
    if (isGuru) return;
    const exists = item.checkedEvidences.includes(evLabel);
    const next = exists
      ? item.checkedEvidences.filter((e) => e !== evLabel)
      : [...item.checkedEvidences, evLabel];
    updateItemField(item.id, 'checkedEvidences', next);
  };

  const handleAddCustomEvidence = (item: PkkmIndicatorItem) => {
    if (isGuru) return;
    const clean = customEvidenceInput.trim();
    if (!clean) return;
    if (!item.expectedEvidence.includes(clean)) {
      updateItemField(item.id, 'expectedEvidence', [...item.expectedEvidence, clean]);
    }
    if (!item.checkedEvidences.includes(clean)) {
      updateItemField(item.id, 'checkedEvidences', [...item.checkedEvidences, clean]);
    }
    setCustomEvidenceInput('');
  };

  const handlePeriodChange = (period: PkkmPeriodType) => {
    if (isGuru) return;
    const isFourYear = period === 'Empat Tahunan (Tahun ke-4)';
    setDraft((prev) => ({
      ...prev,
      periodType: period,
      includeComponent5: isFourYear,
    }));
    if (!isFourYear && activeComponent === '5') {
      setActiveComponent('ALL');
    }
    setHasUnsavedChanges(true);
  };

  const handleSyncHeadmaster = () => {
    if (isGuru) return;
    setDraft((prev) => ({
      ...prev,
      headmasterName: settings.headmaster || prev.headmasterName,
      headmasterNip: settings.headmasterNip || prev.headmasterNip,
    }));
    setHasUnsavedChanges(true);
    showSuccessToast('Nama & NIP Kepala Madrasah disinkronkan dengan Pengaturan Aplikasi.');
  };

  const handleSave = () => {
    if (isGuru) return;
    savePkkmDocument(draft);
    setHasUnsavedChanges(false);
  };

  const handleReset = async () => {
    if (isGuru) return;
    const ok = await showConfirmDialog(
      'Reset Instrumen PKKM?',
      `Kembalikan seluruh instrumen PKKM Tahun Ajaran ${activeAcademicYear} ke template standar PMA 58/2017?`
    );
    if (ok) {
      const fresh = resetPkkmDocument(activeAcademicYear);
      setDraft(fresh);
      setHasUnsavedChanges(false);
    }
  };

  const handleExportExcel = () => {
    const wb = XLSX.utils.book_new();

    const summaryRows = [
      ['PENILAIAN KINERJA KEPALA MADRASAH (PKKM)'],
      [settings.schoolName || 'MI Islamiyah Rowosari'],
      [`Tahun Ajaran: ${draft.academicYear}`, `Periode: ${draft.periodType}`, `Tanggal: ${draft.assessmentDate}`],
      [`Kepala Madrasah: ${draft.headmasterName}`, `NIP: ${draft.headmasterNip}`],
      [`Penilai I: ${draft.assessor1Name}`, `Penilai II: ${draft.assessor2Name}`],
      [],
      ['Komponen Penilaian', 'Jumlah Butir', 'Skor Perolehan', 'Skor Maksimal', 'Nilai (%)', 'Predikat'],
      ...metrics.byComponent.map((c) => [c.title, c.count, c.score, c.max, c.pct, c.predicate.label]),
      [],
      ['NILAI AKHIR PKKM', metrics.totalItems, metrics.totalScore, metrics.maxScore, metrics.finalNilai, metrics.finalPredicate.label],
    ];
    const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
    XLSX.utils.book_append_sheet(wb, wsSummary, 'Rekap Nilai PKKM');

    const detailHeader = [
      'Kode',
      'Komponen',
      'Unsur Tugas Utama / Kriteria Kinerja',
      'Skor (1-4)',
      'Predikat Butir',
      'Bukti Fisik Terpenuhi',
      'Catatan Penilai / Pengawas',
      'Tautan Arsip Bukti',
    ];
    const detailRows = activeItems.map((item) => [
      item.code,
      item.componentTitle,
      item.criteria,
      item.score,
      SCORE_STYLES[item.score].short,
      item.checkedEvidences.join('; '),
      item.assessorNote,
      item.evidenceLink || '-',
    ]);
    const wsDetail = XLSX.utils.aoa_to_sheet([detailHeader, ...detailRows]);
    XLSX.utils.book_append_sheet(wb, wsDetail, 'Instrumen Butir PKKM');

    XLSX.writeFile(wb, `PKKM_MI_Rowosari_${draft.academicYear.replace(/\//g, '-')}.xlsx`);
    showSuccessToast('File Excel PKKM berhasil diunduh!');
  };

  const generatePrintHtml = () => {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const kopHtml = buildOfficialKopHtml(origin, { compact: true });

    const componentRows = metrics.byComponent
      .map(
        (c) => `
      <tr>
        <td style="padding:6px 8px;border:1px solid #cbd5e1;font-weight:bold;">${escapeHtml(c.title)}</td>
        <td style="padding:6px 8px;border:1px solid #cbd5e1;text-align:center;">${c.count}</td>
        <td style="padding:6px 8px;border:1px solid #cbd5e1;text-align:center;font-weight:bold;">${c.score} / ${c.max}</td>
        <td style="padding:6px 8px;border:1px solid #cbd5e1;text-align:center;font-weight:bold;color:#047857;">${c.pct}</td>
        <td style="padding:6px 8px;border:1px solid #cbd5e1;text-align:center;font-weight:bold;">${escapeHtml(c.predicate.label)}</td>
      </tr>
    `
      )
      .join('');

    const itemRows = activeItems
      .map(
        (item) => `
      <tr>
        <td style="padding:5px 6px;border:1px solid #cbd5e1;text-align:center;font-weight:bold;vertical-align:top;">${escapeHtml(item.code)}</td>
        <td style="padding:5px 6px;border:1px solid #cbd5e1;vertical-align:top;">
          <div style="font-weight:bold;font-size:10.5px;">${escapeHtml(item.criteria)}</div>
          <div style="font-size:9.5px;color:#047857;margin-top:2px;"><strong>Bukti Terverifikasi (${item.checkedEvidences.length}/${item.expectedEvidence.length}):</strong> ${escapeHtml(item.checkedEvidences.join(', ') || '-')}</div>
        </td>
        <td style="padding:5px 6px;border:1px solid #cbd5e1;text-align:center;font-weight:bold;font-size:12px;vertical-align:top;">${item.score}</td>
        <td style="padding:5px 6px;border:1px solid #cbd5e1;vertical-align:top;font-size:9.5px;color:#334155;">
          ${escapeHtml(item.assessorNote || '-')}
        </td>
      </tr>
    `
      )
      .join('');

    return `
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8">
          <title>Rekap &amp; Instrumen PKKM - ${escapeHtml(draft.headmasterName)}</title>
          <style>
            @page { size: 215mm 330mm; margin: 12mm; }
            body { font-family: 'Times New Roman', serif; color: #0f172a; margin: 0; padding: 12px; font-size: 11px; line-height: 1.38; }
            .sub-doc-page { width: 100%; background: #fff; }
            h2 { text-align: center; text-transform: uppercase; margin: 8px 0 2px 0; font-size: 14px; }
            p.subtitle { text-align: center; font-size: 11px; font-weight: bold; margin: 0 0 12px 0; color: #047857; }
            .meta-grid { width: 100%; margin-bottom: 10px; border-collapse: collapse; font-size: 10.5px; }
            .meta-grid td { padding: 3px 6px; }
            table.data { width: 100%; border-collapse: collapse; margin-top: 6px; margin-bottom: 14px; }
            table.data th { background: #047857 !important; color: #fff !important; padding: 7px 6px; border: 1px solid #047857; font-size: 10px; text-transform: uppercase; }
            .footer-signs { margin-top: 28px; display: flex; justify-content: space-between; page-break-inside: avoid; }
            .sign-col { text-align: center; width: 31%; font-size: 10.5px; }
          </style>
        </head>
        <body>
          <div class="sub-doc-page">
            ${kopHtml}
            <h2>BERITA ACARA &amp; HASIL PENILAIAN KINERJA KEPALA MADRASAH (PKKM)</h2>
            <p class="subtitle">${escapeHtml(draft.periodType.toUpperCase())} &bull; TAHUN AJARAN ${escapeHtml(draft.academicYear)}</p>

            <table class="meta-grid">
              <tr>
                <td style="width:20%;font-weight:bold;">Nama Kepala Madrasah</td><td style="width:30%;">: <strong>${escapeHtml(draft.headmasterName)}</strong></td>
                <td style="width:18%;font-weight:bold;">Nama Madrasah</td><td style="width:32%;">: ${escapeHtml(settings.schoolName || 'MI Islamiyah Rowosari')}</td>
              </tr>
              <tr>
                <td style="font-weight:bold;">NIP Kepala Madrasah</td><td>: ${escapeHtml(draft.headmasterNip || '-')}</td>
                <td style="font-weight:bold;">NSM / NPSN</td><td>: ${escapeHtml(settings.nsm || '-')} / ${escapeHtml(settings.npsn || '-')}</td>
              </tr>
              <tr>
                <td style="font-weight:bold;">Tanggal Penilaian</td><td>: ${draft.assessmentDate ? new Date(draft.assessmentDate).toLocaleDateString('id-ID', { dateStyle: 'long' }) : '-'}</td>
                <td style="font-weight:bold;">Nilai Akhir / Predikat</td><td>: <strong style="color:#047857;font-size:12px;">${metrics.finalNilai} (${escapeHtml(metrics.finalPredicate.label.toUpperCase())})</strong></td>
              </tr>
            </table>

            <table class="data">
              <thead>
                <tr>
                  <th>Komponen Tugas Utama Kepala Madrasah</th>
                  <th style="width:65px;">Butir</th>
                  <th style="width:85px;">Skor</th>
                  <th style="width:70px;">Nilai</th>
                  <th style="width:105px;">Predikat</th>
                </tr>
              </thead>
              <tbody>
                ${componentRows}
                <tr style="background:#f1f5f9;font-weight:bold;">
                  <td style="padding:7px 8px;border:1px solid #cbd5e1;">REKAPITULASI NILAI AKHIR PKKM</td>
                  <td style="padding:7px 8px;border:1px solid #cbd5e1;text-align:center;">${metrics.totalItems}</td>
                  <td style="padding:7px 8px;border:1px solid #cbd5e1;text-align:center;">${metrics.totalScore} / ${metrics.maxScore}</td>
                  <td style="padding:7px 8px;border:1px solid #cbd5e1;text-align:center;color:#047857;">${metrics.finalNilai}</td>
                  <td style="padding:7px 8px;border:1px solid #cbd5e1;text-align:center;color:#047857;">${escapeHtml(metrics.finalPredicate.label.toUpperCase())}</td>
                </tr>
              </tbody>
            </table>

            <table class="data">
              <thead>
                <tr>
                  <th style="width:42px;">Kode</th>
                  <th>Unsur Tugas Utama &amp; Verifikasi Bukti Fisik</th>
                  <th style="width:45px;">Skor</th>
                  <th style="width:200px;">Catatan Tim Penilai</th>
                </tr>
              </thead>
              <tbody>
                ${itemRows}
              </tbody>
            </table>

            <p style="font-size:10.5px;margin-top:8px;"><strong>Catatan Umum Tim Penilai:</strong> ${escapeHtml(draft.generalNotes || '-')}</p>

            <div class="footer-signs">
              <div class="sign-col">
                <p style="margin:0;">&nbsp;</p>
                <p style="margin:2px 0 55px 0;font-weight:bold;">${escapeHtml(draft.assessor1Role || 'Penilai I')}</p>
                <p style="margin:0;font-weight:bold;text-decoration:underline;">${escapeHtml(draft.assessor1Name)}</p>
                <p style="margin:2px 0 0 0;">NIP. ${escapeHtml(draft.assessor1Nip || '-')}</p>
              </div>
              <div class="sign-col">
                <p style="margin:0;">&nbsp;</p>
                <p style="margin:2px 0 55px 0;font-weight:bold;">${escapeHtml(draft.assessor2Role || 'Penilai II')}</p>
                <p style="margin:0;font-weight:bold;text-decoration:underline;">${escapeHtml(draft.assessor2Name)}</p>
                <p style="margin:2px 0 0 0;">NIP. ${escapeHtml(draft.assessor2Nip || '-')}</p>
              </div>
              <div class="sign-col">
                <p style="margin:0;">Rowosari, ${draft.assessmentDate ? new Date(draft.assessmentDate).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }) : new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}</p>
                <p style="margin:2px 0 55px 0;font-weight:bold;">Kepala Madrasah yang Dinilai</p>
                <p style="margin:0;font-weight:bold;text-decoration:underline;">${escapeHtml(draft.headmasterName)}</p>
                <p style="margin:2px 0 0 0;">NIP. ${escapeHtml(draft.headmasterNip || '-')}</p>
              </div>
            </div>
          </div>
        </body>
      </html>
    `;
  };

  const handlePrint = () => {
    printHtmlDocument(generatePrintHtml());
  };

  const handleDownloadPdf = async () => {
    await downloadF4PortraitPdf(
      generatePrintHtml(),
      `PKKM_MI_Rowosari_${draft.academicYear.replace(/\//g, '-')}.pdf`
    );
    showSuccessToast('PDF Instrumen & Rekap PKKM (F4) berhasil diunduh!');
  };

  const generateDraftSectionHtml = (item: PkkmIndicatorItem, kopHtml: string) => {
    const docDraft = getActiveItemDraft(item);
    const formattedDate = docDraft.docDate
      ? new Date(docDraft.docDate).toLocaleDateString('id-ID', {
          day: 'numeric',
          month: 'long',
          year: 'numeric',
        })
      : new Date().toLocaleDateString('id-ID', {
          day: 'numeric',
          month: 'long',
          year: 'numeric',
        });

    return `
      <div class="sub-doc-page" style="page-break-after: always;">
        ${kopHtml}
        <div style="text-align:center;margin:12px 0 14px 0;">
          <div style="font-size:13.5px;font-weight:bold;text-transform:uppercase;text-decoration:underline;letter-spacing:0.3px;">
            ${escapeHtml(docDraft.docTitle)}
          </div>
          <div style="font-size:11px;margin-top:3px;font-weight:bold;">
            Nomor: ${escapeHtml(docDraft.docNumber)}
          </div>
          <div style="font-size:10px;color:#047857;margin-top:2px;font-weight:bold;">
            Dokumen Bukti Fisik PKKM Butir ${escapeHtml(item.code)} &bull; Tahun Ajaran ${escapeHtml(draft.academicYear)}
          </div>
        </div>
        <div style="font-size:11.5px;line-height:1.65;text-align:justify;margin-top:10px;">
          ${formatDraftContentHtml(docDraft.content)}
        </div>
        <div style="margin-top:32px;display:flex;justify-content:flex-end;page-break-inside:avoid;">
          <div style="width:240px;text-align:center;font-size:11.5px;">
            <p style="margin:0;">Rowosari, ${formattedDate}</p>
            <p style="margin:3px 0 58px 0;font-weight:bold;">${escapeHtml(docDraft.signerTitle || 'Kepala Madrasah')}</p>
            <p style="margin:0;font-weight:bold;text-decoration:underline;">${escapeHtml(docDraft.signerName)}</p>
            <p style="margin:2px 0 0 0;">NIP. ${escapeHtml(docDraft.signerNip || '-')}</p>
          </div>
        </div>
      </div>
    `;
  };

  const generateDraftsDocumentHtml = (itemsToPrint: PkkmIndicatorItem[], title: string) => {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const kopHtml = buildOfficialKopHtml(origin, { compact: true });
    const pages = itemsToPrint.map((it) => generateDraftSectionHtml(it, kopHtml)).join('');
    return `
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8">
          <title>${escapeHtml(title)}</title>
          <style>
            @page { size: 215mm 330mm; margin: 14mm; }
            body { font-family: 'Times New Roman', serif; color: #0f172a; margin: 0; padding: 14px; }
            .sub-doc-page:last-child { page-break-after: auto !important; }
          </style>
        </head>
        <body>${pages}</body>
      </html>
    `;
  };

  const handlePrintSingleDraft = (item: PkkmIndicatorItem) => {
    const docDraft = getActiveItemDraft(item);
    printHtmlDocument(generateDraftsDocumentHtml([item], `${item.code} - ${docDraft.docTitle}`));
  };

  const handleDownloadSingleDraftPdf = async (item: PkkmIndicatorItem) => {
    const docDraft = getActiveItemDraft(item);
    await downloadF4PortraitPdf(
      generateDraftsDocumentHtml([item], `${item.code} - ${docDraft.docTitle}`),
      `Draf_PKKM_${item.code.replace(/\./g, '')}_${draft.academicYear.replace(/\//g, '-')}.pdf`
    );
    showSuccessToast(`PDF F4 Draf PKKM ${item.code} berhasil diunduh!`);
  };

  const handleDownloadSingleDraftWord = (item: PkkmIndicatorItem) => {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const kopHtml = buildOfficialKopHtml(origin, { compact: true });
    const docDraft = getActiveItemDraft(item);
    const formattedDate = docDraft.docDate
      ? new Date(docDraft.docDate).toLocaleDateString('id-ID', {
          day: 'numeric',
          month: 'long',
          year: 'numeric',
        })
      : new Date().toLocaleDateString('id-ID', {
          day: 'numeric',
          month: 'long',
          year: 'numeric',
        });

    const wordHtml = `
      <html xmlns:o="urn:schemas-microsoft-com:office:office"
            xmlns:w="urn:schemas-microsoft-com:office:word"
            xmlns="http://www.w3.org/TR/REC-html40">
        <head>
          <meta charset="utf-8">
          <title>${escapeHtml(docDraft.docTitle)}</title>
          <style>
            @page { size: 21.5cm 33.0cm; margin: 1.5cm; }
            body { font-family: 'Times New Roman', serif; font-size: 12pt; color: #000000; line-height: 1.5; }
          </style>
        </head>
        <body>
          ${kopHtml}
          <p style="text-align:center;font-weight:bold;text-decoration:underline;font-size:13pt;margin:12pt 0 2pt 0;">
            ${escapeHtml(docDraft.docTitle)}
          </p>
          <p style="text-align:center;font-weight:bold;font-size:11pt;margin:0 0 12pt 0;">
            Nomor: ${escapeHtml(docDraft.docNumber)}
          </p>
          <div style="font-size:11.5pt;text-align:justify;">
            ${formatDraftContentHtml(docDraft.content)}
          </div>
          <br/><br/>
          <table style="width:100%;border:none;">
            <tr>
              <td style="width:55%;"></td>
              <td style="width:45%;text-align:center;font-size:11.5pt;">
                Rowosari, ${formattedDate}<br/>
                <strong>${escapeHtml(docDraft.signerTitle || 'Kepala Madrasah')}</strong><br/><br/><br/><br/>
                <strong style="text-decoration:underline;">${escapeHtml(docDraft.signerName)}</strong><br/>
                NIP. ${escapeHtml(docDraft.signerNip || '-')}
              </td>
            </tr>
          </table>
        </body>
      </html>
    `;

    const blob = new Blob(['\ufeff', wordHtml], { type: 'application/msword' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Draf_PKKM_${item.code.replace(/\./g, '')}_${draft.academicYear.replace(/\//g, '-')}.doc`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showSuccessToast(`File Word (.doc) Draf PKKM ${item.code} berhasil diunduh!`);
  };

  const handlePrintAllDrafts = () => {
    printHtmlDocument(
      generateDraftsDocumentHtml(
        activeItems,
        `Bundel Draf Dokumen PKKM TA ${draft.academicYear}`
      )
    );
  };

  return (
    <div className="space-y-6 w-full font-['Plus_Jakarta_Sans',sans-serif]">
      {/* Header Banner */}
      <div className="bg-white rounded-3xl border border-slate-200 p-5 sm:p-6 shadow-xs flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2 text-xs font-black uppercase tracking-wider text-emerald-700">
            <UserCheck className="w-4 h-4" />
            <span>PMA No. 58 Tahun 2017 • Kemenag RI</span>
            <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-900 text-[10px]">
              TA {activeAcademicYear}
            </span>
          </div>
          <h2 className="text-xl sm:text-2xl font-black text-slate-900 uppercase tracking-tight mt-1">
            Penilaian Kinerja Kepala Madrasah (PKKM)
          </h2>
          <p className="text-xs text-slate-500 font-medium mt-0.5">
            Kepala Madrasah Dinilai: <strong className="text-slate-800">{draft.headmasterName}</strong> (NIP. {draft.headmasterNip || '-'})
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!isGuru && (
            <>
              <button
                type="button"
                onClick={() => setIsMetadataOpen(true)}
                className="px-3.5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-2xl font-bold text-xs transition-all cursor-pointer"
              >
                Data Penilai &amp; Kepala
              </button>
              <button
                type="button"
                onClick={() => setIsCopyModalOpen(true)}
                className="px-3.5 py-2.5 bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 rounded-2xl font-bold text-xs flex items-center space-x-1.5 transition-all cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Salin TA Lain</span>
              </button>
              <button
                type="button"
                onClick={handleReset}
                className="px-3.5 py-2.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-2xl font-bold text-xs flex items-center space-x-1.5 transition-all cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={handleExportExcel}
            className="px-3.5 py-2.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-2xl font-black text-xs uppercase tracking-wider flex items-center space-x-1.5 cursor-pointer transition-all"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>Excel</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadPdf}
            className="px-3.5 py-2.5 bg-slate-700 hover:bg-slate-800 text-white rounded-2xl font-black text-xs uppercase tracking-wider flex items-center space-x-1.5 cursor-pointer transition-all"
          >
            <Download className="w-4 h-4" />
            <span>PDF F4</span>
          </button>

          <button
            type="button"
            onClick={handlePrint}
            className="px-4 py-2.5 bg-slate-900 hover:bg-slate-950 text-white rounded-2xl font-black text-xs uppercase tracking-wider shadow-md flex items-center space-x-1.5 cursor-pointer transition-all"
          >
            <Printer className="w-4 h-4" />
            <span>Cetak PKKM</span>
          </button>

          {!isGuru && (
            <button
              type="button"
              onClick={handleSave}
              className={`px-5 py-2.5 rounded-2xl font-black text-xs uppercase tracking-wider shadow-md flex items-center space-x-1.5 cursor-pointer transition-all ${
                hasUnsavedChanges
                  ? 'bg-amber-500 hover:bg-amber-600 text-white animate-pulse'
                  : 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-emerald-700/20'
              }`}
            >
              <Save className="w-4 h-4" />
              <span>{hasUnsavedChanges ? 'Simpan Perubahan*' : 'Simpan PKKM'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Period & Identity Quick Bar */}
      <div className="bg-gradient-to-r from-slate-900 to-emerald-950 rounded-3xl p-4 sm:p-5 text-white flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="p-2.5 rounded-2xl bg-emerald-500/20 text-emerald-300">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <div className="text-[10px] font-black uppercase tracking-widest text-emerald-300">
              Jenis Siklus Penilaian PKKM
            </div>
            <div className="flex flex-wrap items-center gap-2 mt-1">
              {PKKM_PERIODS.map((p) => (
                <button
                  key={p}
                  type="button"
                  disabled={isGuru}
                  onClick={() => handlePeriodChange(p)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                    draft.periodType === p
                      ? 'bg-emerald-500 text-slate-950 font-black shadow-md'
                      : 'bg-white/10 text-slate-200 hover:bg-white/20'
                  } ${isGuru ? 'cursor-default' : 'cursor-pointer'}`}
                >
                  {p}
                </button>
              ))}
            </div>
          </div>
        </div>

        {!isGuru && (
          <button
            type="button"
            onClick={handleSyncHeadmaster}
            className="px-3.5 py-2 bg-white/10 hover:bg-white/20 border border-white/15 rounded-2xl text-xs font-bold text-emerald-200 flex items-center space-x-1.5 self-start md:self-auto cursor-pointer transition-all"
            title="Sinkronkan Nama & NIP Kepala Madrasah dari Pengaturan"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Sinkron Nama Kepala</span>
          </button>
        )}
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white p-4 sm:p-5 rounded-3xl border border-slate-200 shadow-xs">
          <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">
            Nilai Akhir PKKM
          </div>
          <div className="flex items-baseline space-x-2 mt-1">
            <span className="text-2xl sm:text-3xl font-black text-emerald-700">{metrics.finalNilai}</span>
            <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase border ${metrics.finalPredicate.colorClass}`}>
              {metrics.finalPredicate.label}
            </span>
          </div>
          <div className="text-[11px] text-slate-500 font-bold mt-1">Skala 0 – 100 (Kemenag)</div>
        </div>

        <div className="bg-white p-4 sm:p-5 rounded-3xl border border-slate-200 shadow-xs">
          <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">
            Total Skor Butir
          </div>
          <div className="text-2xl sm:text-3xl font-black text-slate-900 mt-1">
            {metrics.totalScore} <span className="text-base text-slate-400 font-bold">/ {metrics.maxScore}</span>
          </div>
          <div className="text-[11px] text-slate-500 font-bold mt-1">{metrics.totalItems} Butir Indikator Aktif</div>
        </div>

        <div className="bg-white p-4 sm:p-5 rounded-3xl border border-blue-200 shadow-xs">
          <div className="text-[10px] font-black uppercase tracking-wider text-blue-700">
            Verifikasi Bukti Fisik
          </div>
          <div className="text-2xl sm:text-3xl font-black text-blue-700 mt-1">
            {metrics.checkedEvidences} <span className="text-base text-blue-400 font-bold">/ {metrics.totalEvidences}</span>
          </div>
          <div className="text-[11px] text-blue-600 font-bold mt-1">Dokumen terverifikasi pengawas</div>
        </div>

        <div className="bg-white p-4 sm:p-5 rounded-3xl border border-amber-200 shadow-xs">
          <div className="text-[10px] font-black uppercase tracking-wider text-amber-700 flex items-center space-x-1">
            <Award className="w-3.5 h-3.5" />
            <span>Komponen Penilaian</span>
          </div>
          <div className="text-2xl sm:text-3xl font-black text-amber-800 mt-1">
            {metrics.visibleComponents.length} Komponen
          </div>
          <div className="text-[11px] text-amber-600 font-bold mt-1">
            {draft.includeComponent5 ? 'Termasuk Hasil Kinerja (4-Tahunan)' : 'Siklus Tahunan (Komponen 1–4)'}
          </div>
        </div>
      </div>

      {/* Component Tabs + Search */}
      <div className="bg-white rounded-3xl border border-slate-200 p-4 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveComponent('ALL')}
            className={`px-4 py-2 rounded-2xl text-xs font-black uppercase tracking-wider transition-all cursor-pointer ${
              activeComponent === 'ALL'
                ? 'bg-slate-900 text-white shadow-sm'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            Semua Komponen ({activeItems.length})
          </button>

          {metrics.byComponent.map((comp) => (
            <button
              key={comp.key}
              type="button"
              onClick={() => setActiveComponent(comp.key)}
              className={`px-3.5 py-2 rounded-2xl text-xs font-bold transition-all cursor-pointer flex items-center space-x-2 ${
                activeComponent === comp.key
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'bg-slate-100 text-slate-700 hover:bg-emerald-50 hover:text-emerald-900'
              }`}
            >
              <span className="font-black">K.{comp.key}: {comp.shortTitle}</span>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                  activeComponent === comp.key ? 'bg-white/20 text-white' : 'bg-white text-emerald-700'
                }`}
              >
                {comp.pct}%
              </span>
            </button>
          ))}
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Cari kode butir, unsur tugas utama, bukti fisik, atau catatan penilai..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs sm:text-sm font-semibold text-slate-900 focus:bg-white focus:outline-hidden focus:border-emerald-600"
          />
        </div>
      </div>

      {/* Main Split View: Left Indicator List + Right Evidence & Score Editor */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left List */}
        <div className="lg:col-span-6 space-y-3 max-h-[780px] overflow-y-auto pr-1">
          {filteredItems.map((item) => {
            const isSelected = selectedItem?.id === item.id;
            const style = SCORE_STYLES[item.score];
            return (
              <div
                key={item.id}
                onClick={() => setSelectedItemId(item.id)}
                className={`bg-white rounded-2xl border p-4 shadow-xs transition-all cursor-pointer ${
                  isSelected
                    ? 'border-emerald-600 ring-2 ring-emerald-500/20 bg-emerald-50/25'
                    : 'border-slate-200 hover:border-slate-300 hover:bg-slate-50/50'
                }`}
              >
                <div className="flex items-start justify-between gap-2 mb-2">
                  <div className="flex items-center space-x-2">
                    <span className="px-2.5 py-0.5 rounded-lg bg-slate-900 text-white font-mono text-xs font-black">
                      {item.code}
                    </span>
                    <span className="text-[10px] font-black uppercase tracking-wider text-emerald-700">
                      Komponen {item.component}
                    </span>
                  </div>
                  <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black border ${style.badge}`}>
                    Skor {item.score} ({style.short})
                  </span>
                </div>

                <h4 className="text-xs sm:text-sm font-extrabold text-slate-900 leading-snug">
                  {item.criteria}
                </h4>

                <p className="text-[11px] text-slate-500 font-medium mt-1.5 line-clamp-2">
                  {item.assessorNote || 'Belum ada catatan penilai.'}
                </p>

                <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2">
                  <div className="flex items-center space-x-1">
                    {([1, 2, 3, 4] as const).map((sc) => (
                      <button
                        key={sc}
                        type="button"
                        disabled={isGuru}
                        onClick={(e) => {
                          e.stopPropagation();
                          updateItemField(item.id, 'score', sc);
                        }}
                        className={`w-7 h-7 rounded-lg text-xs font-black border transition-all ${
                          item.score === sc
                            ? SCORE_STYLES[sc].btn
                            : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                        } ${isGuru ? 'cursor-default' : 'cursor-pointer'}`}
                        title={SCORE_STYLES[sc].label}
                      >
                        {sc}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center space-x-2 text-[11px] font-bold text-emerald-700">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedItemId(item.id);
                        setRightTab('draft');
                      }}
                      className="px-2 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-[10px] font-black flex items-center space-x-1 cursor-pointer transition-colors"
                      title="Buka & Edit Draf Dokumen Butir Ini"
                    >
                      <FileText className="w-3 h-3" />
                      <span>Draf</span>
                    </button>
                    <span>
                      Bukti: {item.checkedEvidences.length}/{item.expectedEvidence.length}
                    </span>
                    <ChevronRight className="w-4 h-4 text-slate-400" />
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Right Detail Panel */}
        <div className="lg:col-span-6 sticky top-6">
          {selectedItem ? (
            <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="bg-slate-900 text-white p-4 sm:p-5 flex items-center justify-between">
                <div>
                  <span className="text-[10px] font-black uppercase tracking-widest text-emerald-400">
                    {selectedItem.componentTitle}
                  </span>
                  <h3 className="text-sm sm:text-base font-black tracking-tight mt-0.5">
                    Butir Penilaian {selectedItem.code}
                  </h3>
                </div>
                <span className={`px-3 py-1 rounded-full text-xs font-black border ${SCORE_STYLES[selectedItem.score].badge}`}>
                  Skor {selectedItem.score} - {SCORE_STYLES[selectedItem.score].short}
                </span>
              </div>

              {/* Right Panel Mode Tabs */}
              <div className="px-4 sm:px-6 pt-3 bg-slate-50 border-b border-slate-200 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setRightTab('assessment')}
                  className={`px-4 py-2.5 rounded-t-2xl text-xs font-black uppercase tracking-wider border-b-2 transition-all cursor-pointer flex items-center space-x-1.5 ${
                    rightTab === 'assessment'
                      ? 'bg-white text-emerald-800 border-emerald-600 shadow-xs'
                      : 'text-slate-500 border-transparent hover:text-slate-800'
                  }`}
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  <span>Penilaian &amp; Bukti</span>
                </button>
                <button
                  type="button"
                  onClick={() => setRightTab('draft')}
                  className={`px-4 py-2.5 rounded-t-2xl text-xs font-black uppercase tracking-wider border-b-2 transition-all cursor-pointer flex items-center space-x-1.5 ${
                    rightTab === 'draft'
                      ? 'bg-white text-indigo-800 border-indigo-600 shadow-xs'
                      : 'text-slate-500 border-transparent hover:text-slate-800'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Draf Dokumen</span>
                  <span className="px-1.5 py-0.5 rounded-full bg-indigo-100 text-indigo-800 text-[9px]">
                    Siap Edit
                  </span>
                </button>
              </div>

              {rightTab === 'assessment' ? (
                <div className="p-5 sm:p-6 space-y-5 text-xs font-bold text-slate-700 max-h-[680px] overflow-y-auto">
                  <div className="p-3.5 bg-emerald-50/70 border border-emerald-200 rounded-2xl text-slate-900 text-xs sm:text-sm font-extrabold leading-relaxed">
                    {selectedItem.criteria}
                  </div>

                  {/* Skor Picker */}
                  <div>
                    <label className="block uppercase tracking-wider text-[11px] text-slate-500 mb-2">
                      Skor Kinerja Unsur Tugas Utama
                    </label>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {([1, 2, 3, 4] as const).map((sc) => (
                        <button
                          key={sc}
                          type="button"
                          disabled={isGuru}
                          onClick={() => updateItemField(selectedItem.id, 'score', sc)}
                          className={`p-2.5 rounded-xl border text-center transition-all ${
                            selectedItem.score === sc
                              ? SCORE_STYLES[sc].btn + ' shadow-sm'
                              : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                          } ${isGuru ? 'cursor-default' : 'cursor-pointer'}`}
                        >
                          <div className="text-base font-black">{sc}</div>
                          <div className="text-[10px] font-bold">{SCORE_STYLES[sc].short}</div>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Evidence Checklist */}
                  <div>
                    <label className="block uppercase tracking-wider text-[11px] text-slate-500 mb-2">
                      Verifikasi Bukti Fisik Kinerja ({selectedItem.checkedEvidences.length}/{selectedItem.expectedEvidence.length})
                    </label>
                    <div className="space-y-2">
                      {selectedItem.expectedEvidence.map((ev) => {
                        const checked = selectedItem.checkedEvidences.includes(ev);
                        return (
                          <label
                            key={ev}
                            className={`flex items-center space-x-2.5 p-2.5 rounded-xl border transition-all ${
                              checked
                                ? 'bg-emerald-50 border-emerald-300 text-emerald-950'
                                : 'bg-slate-50 border-slate-200 text-slate-700'
                            } ${isGuru ? 'cursor-default' : 'cursor-pointer'}`}
                          >
                            <input
                              type="checkbox"
                              disabled={isGuru}
                              checked={checked}
                              onChange={() => toggleEvidence(selectedItem, ev)}
                              className="w-4 h-4 accent-emerald-600 rounded"
                            />
                            <span className="text-xs font-bold flex-1">{ev}</span>
                            {checked && <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />}
                          </label>
                        );
                      })}
                    </div>

                    {!isGuru && (
                      <div className="mt-2.5 flex items-center space-x-2">
                        <input
                          type="text"
                          placeholder="Tambah bukti fisik pendukung baru..."
                          value={customEvidenceInput}
                          onChange={(e) => setCustomEvidenceInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleAddCustomEvidence(selectedItem);
                            }
                          }}
                          className="flex-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-900"
                        />
                        <button
                          type="button"
                          onClick={() => handleAddCustomEvidence(selectedItem)}
                          className="px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black flex items-center space-x-1 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Tambah</span>
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Assessor Note */}
                  <div>
                    <label className="block uppercase tracking-wider text-[11px] text-slate-500 mb-1.5">
                      Catatan Tim Penilai / Pengawas Madrasah
                    </label>
                    <textarea
                      rows={3}
                      disabled={isGuru}
                      value={selectedItem.assessorNote}
                      onChange={(e) => updateItemField(selectedItem.id, 'assessorNote', e.target.value)}
                      placeholder="Tulis catatan hasil verifikasi bukti fisik & observasi..."
                      className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-semibold text-slate-900 focus:bg-white focus:outline-hidden focus:border-emerald-600"
                    />
                  </div>

                  {/* Evidence Link */}
                  <div>
                    <label className="block uppercase tracking-wider text-[11px] text-slate-500 mb-1.5 flex items-center space-x-1">
                      <Link2 className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Tautan Arsip Digital / Google Drive (Opsional)</span>
                    </label>
                    <input
                      type="text"
                      disabled={isGuru}
                      value={selectedItem.evidenceLink || ''}
                      onChange={(e) => updateItemField(selectedItem.id, 'evidenceLink', e.target.value)}
                      placeholder="https://drive.google.com/..."
                      className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-900"
                    />
                  </div>
                </div>
              ) : (
                (() => {
                  const docDraft = getActiveItemDraft(selectedItem);
                  return (
                    <div className="p-5 sm:p-6 space-y-4 text-xs font-bold text-slate-700 max-h-[680px] overflow-y-auto">
                      {/* Action Bar */}
                      <div className="p-3 bg-indigo-50/80 border border-indigo-200 rounded-2xl flex flex-wrap items-center justify-between gap-2">
                        <div className="text-[11px] text-indigo-900 font-extrabold">
                          Draf Dokumen Resmi • Butir {selectedItem.code}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {!isGuru && (
                            <button
                              type="button"
                              onClick={() => handleResetSingleDraft(selectedItem)}
                              className="px-2.5 py-1.5 bg-white hover:bg-rose-50 text-rose-700 border border-rose-200 rounded-xl text-[11px] font-bold flex items-center space-x-1 cursor-pointer"
                              title="Kembalikan draf butir ini ke template bawaan"
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>Reset Draf</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleDownloadSingleDraftWord(selectedItem)}
                            className="px-2.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-[11px] font-black flex items-center space-x-1 cursor-pointer"
                          >
                            <FileType className="w-3.5 h-3.5" />
                            <span>Word (.doc)</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDownloadSingleDraftPdf(selectedItem)}
                            className="px-2.5 py-1.5 bg-slate-700 hover:bg-slate-800 text-white rounded-xl text-[11px] font-black flex items-center space-x-1 cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>PDF F4</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handlePrintSingleDraft(selectedItem)}
                            className="px-3 py-1.5 bg-slate-900 hover:bg-slate-950 text-white rounded-xl text-[11px] font-black flex items-center space-x-1 cursor-pointer"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            <span>Cetak Draf</span>
                          </button>
                          <button
                            type="button"
                            onClick={handlePrintAllDrafts}
                            className="px-2.5 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-[11px] font-black flex items-center space-x-1 cursor-pointer"
                            title="Cetak seluruh draf dokumen PKKM aktif dalam 1 bundel F4"
                          >
                            <Layers className="w-3.5 h-3.5" />
                            <span>Bundel ({activeItems.length})</span>
                          </button>
                        </div>
                      </div>

                      {/* Metadata Dokumen */}
                      <div>
                        <label className="block uppercase tracking-wider text-[10px] text-slate-500 mb-1">
                          Judul Dokumen / SK / Program Kerja / Berita Acara
                        </label>
                        <input
                          type="text"
                          disabled={isGuru}
                          value={docDraft.docTitle}
                          onChange={(e) => updateItemDraftField(selectedItem, 'docTitle', e.target.value)}
                          className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-extrabold text-slate-900 focus:bg-white focus:outline-hidden focus:border-indigo-600"
                        />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block uppercase tracking-wider text-[10px] text-slate-500 mb-1">
                            Nomor Dokumen / Surat
                          </label>
                          <input
                            type="text"
                            disabled={isGuru}
                            value={docDraft.docNumber}
                            onChange={(e) => updateItemDraftField(selectedItem, 'docNumber', e.target.value)}
                            className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-bold text-slate-900 focus:bg-white focus:outline-hidden focus:border-indigo-600"
                          />
                        </div>
                        <div>
                          <label className="block uppercase tracking-wider text-[10px] text-slate-500 mb-1">
                            Tanggal Penetapan Dokumen
                          </label>
                          <input
                            type="date"
                            disabled={isGuru}
                            value={docDraft.docDate}
                            onChange={(e) => updateItemDraftField(selectedItem, 'docDate', e.target.value)}
                            className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-900 focus:bg-white focus:outline-hidden focus:border-indigo-600"
                          />
                        </div>
                      </div>

                      {/* Isi Draf Dokumen */}
                      <div>
                        <label className="block uppercase tracking-wider text-[10px] text-slate-500 mb-1">
                          Isi Naskah Draf Dokumen (Dapat Diedit Langsung)
                        </label>
                        <textarea
                          rows={13}
                          disabled={isGuru}
                          value={docDraft.content}
                          onChange={(e) => updateItemDraftField(selectedItem, 'content', e.target.value)}
                          className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-medium leading-relaxed text-slate-900 focus:bg-white focus:outline-hidden focus:border-indigo-600"
                        />
                      </div>

                      {/* Pengesahan */}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 bg-slate-50 border border-slate-200 rounded-2xl">
                        <div>
                          <label className="block uppercase tracking-wider text-[10px] text-slate-500 mb-1">
                            Jabatan Penandatangan
                          </label>
                          <input
                            type="text"
                            disabled={isGuru}
                            value={docDraft.signerTitle}
                            onChange={(e) => updateItemDraftField(selectedItem, 'signerTitle', e.target.value)}
                            className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-900"
                          />
                        </div>
                        <div>
                          <label className="block uppercase tracking-wider text-[10px] text-slate-500 mb-1">
                            Nama Penandatangan
                          </label>
                          <input
                            type="text"
                            disabled={isGuru}
                            value={docDraft.signerName}
                            onChange={(e) => updateItemDraftField(selectedItem, 'signerName', e.target.value)}
                            className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-900"
                          />
                        </div>
                        <div>
                          <label className="block uppercase tracking-wider text-[10px] text-slate-500 mb-1">
                            NIP Penandatangan
                          </label>
                          <input
                            type="text"
                            disabled={isGuru}
                            value={docDraft.signerNip}
                            onChange={(e) => updateItemDraftField(selectedItem, 'signerNip', e.target.value)}
                            className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-900"
                          />
                        </div>
                      </div>

                      {!isGuru && hasUnsavedChanges && (
                        <button
                          type="button"
                          onClick={handleSave}
                          className="w-full py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs uppercase tracking-wider flex items-center justify-center space-x-2 cursor-pointer shadow-md"
                        >
                          <Save className="w-4 h-4" />
                          <span>Simpan Perubahan Draf &amp; PKKM</span>
                        </button>
                      )}
                    </div>
                  );
                })()
              )}
            </div>
          ) : (
            <div className="bg-white rounded-3xl border border-slate-200 p-12 text-center text-slate-400">
              Tidak ada butir penilaian yang cocok dengan filter.
            </div>
          )}
        </div>
      </div>

      {/* Modal Data Kepala Madrasah & Tim Penilai */}
      {isMetadataOpen && !isGuru && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsMetadataOpen(false);
          }}
        >
          <div className="bg-white rounded-3xl shadow-2xl max-w-lg w-full max-h-[90vh] flex flex-col overflow-hidden border border-slate-200">
            <div className="bg-slate-900 text-white p-5 flex items-center justify-between shrink-0">
              <div className="flex items-center space-x-2">
                <Users className="w-5 h-5 text-emerald-400" />
                <h3 className="text-base font-black uppercase tracking-tight">
                  Data Kepala Madrasah &amp; Tim Penilai PKKM
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsMetadataOpen(false)}
                className="p-1.5 rounded-xl hover:bg-white/10 text-slate-300 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-xs font-bold text-slate-700 overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block uppercase tracking-wider mb-1">Kepala Madrasah Dinilai</label>
                  <input
                    type="text"
                    value={draft.headmasterName}
                    onChange={(e) => {
                      setDraft({ ...draft, headmasterName: e.target.value });
                      setHasUnsavedChanges(true);
                    }}
                    className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-900"
                  />
                </div>
                <div>
                  <label className="block uppercase tracking-wider mb-1">NIP Kepala Madrasah</label>
                  <input
                    type="text"
                    value={draft.headmasterNip}
                    onChange={(e) => {
                      setDraft({ ...draft, headmasterNip: e.target.value });
                      setHasUnsavedChanges(true);
                    }}
                    className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-900"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
                <div>
                  <label className="block uppercase tracking-wider mb-1">Nama Penilai I (Pengawas)</label>
                  <input
                    type="text"
                    value={draft.assessor1Name}
                    onChange={(e) => {
                      setDraft({ ...draft, assessor1Name: e.target.value });
                      setHasUnsavedChanges(true);
                    }}
                    className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-900"
                  />
                </div>
                <div>
                  <label className="block uppercase tracking-wider mb-1">NIP Penilai I</label>
                  <input
                    type="text"
                    value={draft.assessor1Nip}
                    onChange={(e) => {
                      setDraft({ ...draft, assessor1Nip: e.target.value });
                      setHasUnsavedChanges(true);
                    }}
                    className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-900"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
                <div>
                  <label className="block uppercase tracking-wider mb-1">Nama Penilai II</label>
                  <input
                    type="text"
                    value={draft.assessor2Name}
                    onChange={(e) => {
                      setDraft({ ...draft, assessor2Name: e.target.value });
                      setHasUnsavedChanges(true);
                    }}
                    className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-900"
                  />
                </div>
                <div>
                  <label className="block uppercase tracking-wider mb-1">NIP Penilai II</label>
                  <input
                    type="text"
                    value={draft.assessor2Nip}
                    onChange={(e) => {
                      setDraft({ ...draft, assessor2Nip: e.target.value });
                      setHasUnsavedChanges(true);
                    }}
                    className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-900"
                  />
                </div>
              </div>

              <div>
                <label className="block uppercase tracking-wider mb-1">Tanggal Pelaksanaan PKKM</label>
                <input
                  type="date"
                  value={draft.assessmentDate}
                  onChange={(e) => {
                    setDraft({ ...draft, assessmentDate: e.target.value });
                    setHasUnsavedChanges(true);
                  }}
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-900"
                />
              </div>

              <div>
                <label className="block uppercase tracking-wider mb-1">Catatan Umum / Rekomendasi Penilai</label>
                <textarea
                  rows={3}
                  value={draft.generalNotes}
                  onChange={(e) => {
                    setDraft({ ...draft, generalNotes: e.target.value });
                    setHasUnsavedChanges(true);
                  }}
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-900"
                />
              </div>

              <button
                type="button"
                onClick={() => {
                  savePkkmDocument(draft);
                  setHasUnsavedChanges(false);
                  setIsMetadataOpen(false);
                }}
                className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black uppercase tracking-wider text-xs cursor-pointer"
              >
                Simpan Data Penilai &amp; Kepala
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Salin PKKM dari Tahun Ajaran Lain */}
      {isCopyModalOpen && !isGuru && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsCopyModalOpen(false);
          }}
        >
          <div className="bg-white rounded-3xl shadow-2xl max-w-sm w-full p-6 space-y-4 border border-slate-200">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black uppercase tracking-tight text-slate-900">
                Salin Data PKKM
              </h3>
              <button
                type="button"
                onClick={() => setIsCopyModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-slate-500 font-medium">
              Salin instrumen, bukti fisik, dan catatan penilai PKKM dari tahun ajaran lain ke TA {activeAcademicYear}.
            </p>
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                Pilih Tahun Ajaran Sumber
              </label>
              <select
                value={copySourceYear}
                onChange={(e) => setCopySourceYear(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-900"
              >
                {academicYears
                  .filter((y) => y !== activeAcademicYear)
                  .map((y) => (
                    <option key={y} value={y}>
                      Tahun Ajaran {y} {pkkmDocuments[y] ? '(Tersedia)' : '(Kosong)'}
                    </option>
                  ))}
              </select>
            </div>
            <div className="flex items-center space-x-2 pt-2">
              <button
                type="button"
                onClick={() => setIsCopyModalOpen(false)}
                className="flex-1 py-2.5 rounded-xl border border-slate-300 text-slate-700 text-xs font-black uppercase cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  if (copyPkkmFromYear(copySourceYear, activeAcademicYear)) {
                    setIsCopyModalOpen(false);
                  }
                }}
                className="flex-1 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black uppercase cursor-pointer"
              >
                Salin Sekarang
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
