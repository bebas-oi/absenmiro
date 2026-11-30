import React, { useState, useMemo, useEffect } from 'react';
import {
  ClipboardCheck,
  Save,
  Printer,
  Download,
  FileSpreadsheet,
  RotateCcw,
  Copy,
  CheckCircle2,
  Plus,
  Search,
  Users,
  GraduationCap,
  Award,
  Activity,
  ChevronRight,
  Info,
  Wallet,
  X,
  FileText,
  FileType,
  Layers,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { useApp } from '../context/AppContext';
import {
  EdmAspectKey,
  EdmDocument,
  EdmIndicatorItem,
  OfficialDocumentDraft,
} from '../types';
import {
  createDefaultEdmDocument,
  EDM_ASPECTS,
  hydrateEdmDocument,
} from '../data/edmPkkmTemplates';
import { buildEdmDraftForCode } from '../data/edmPkkmDrafts';
import { showConfirmDialog, showSuccessToast } from '../utils/alerts';
import { buildOfficialKopHtml, downloadF4PortraitPdf, printHtmlDocument } from '../utils/printUtils';

const SCORE_LABELS: Record<1 | 2 | 3 | 4, { label: string; short: string; colorClass: string; badgeClass: string }> = {
  1: {
    label: 'Level 1 - Belum/Kurang',
    short: '1 (Kurang)',
    colorClass: 'bg-rose-600 text-white border-rose-600',
    badgeClass: 'bg-rose-100 text-rose-800 border-rose-300',
  },
  2: {
    label: 'Level 2 - Mulai Berkembang',
    short: '2 (Sedang)',
    colorClass: 'bg-amber-500 text-white border-amber-500',
    badgeClass: 'bg-amber-100 text-amber-900 border-amber-300',
  },
  3: {
    label: 'Level 3 - Berkembang / Baik',
    short: '3 (Baik)',
    colorClass: 'bg-blue-600 text-white border-blue-600',
    badgeClass: 'bg-blue-100 text-blue-900 border-blue-300',
  },
  4: {
    label: 'Level 4 - Membudaya / Sangat Baik',
    short: '4 (Sangat Baik)',
    colorClass: 'bg-emerald-600 text-white border-emerald-600',
    badgeClass: 'bg-emerald-100 text-emerald-900 border-emerald-300',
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

const formatRupiah = (amount: number) =>
  new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(amount || 0);

const formatDraftContentHtml = (text: string) =>
  escapeHtml(text || '')
    .replace(/ {2}/g, ' &nbsp;')
    .replace(/\r?\n/g, '<br/>');

export const EdmView: React.FC = () => {
  const {
    activeAcademicYear,
    academicYears,
    edmDocuments,
    saveEdmDocument,
    resetEdmDocument,
    copyEdmFromYear,
    settings,
    students,
    teachers,
    attendance,
    achievements,
    isGuru,
  } = useApp();

  const [draft, setDraft] = useState<EdmDocument>(() => {
    const base =
      edmDocuments[activeAcademicYear] ||
      createDefaultEdmDocument(activeAcademicYear, {
        schoolName: settings.schoolName,
        headmasterName: settings.headmaster,
        headmasterNip: settings.headmasterNip,
      });
    return hydrateEdmDocument(base, {
      schoolName: settings.schoolName,
      headmasterName: settings.headmaster,
      headmasterNip: settings.headmasterNip,
    });
  });

  const [activeAspect, setActiveAspect] = useState<'ALL' | EdmAspectKey>('ALL');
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
      edmDocuments[activeAcademicYear] ||
      createDefaultEdmDocument(activeAcademicYear, {
        schoolName: settings.schoolName,
        headmasterName: settings.headmaster,
        headmasterNip: settings.headmasterNip,
      });
    const hydrated = hydrateEdmDocument(rawDoc, {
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
    edmDocuments,
    settings.schoolName,
    settings.headmaster,
    settings.headmasterNip,
  ]);

  // Filtered items
  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return draft.items.filter((item) => {
      if (activeAspect !== 'ALL' && item.aspect !== activeAspect) return false;
      if (!q) return true;
      return (
        item.code.toLowerCase().includes(q) ||
        item.indicator.toLowerCase().includes(q) ||
        item.conditionDesc.toLowerCase().includes(q) ||
        item.rkamNeed.toLowerCase().includes(q)
      );
    });
  }, [draft.items, activeAspect, searchQuery]);

  // Keep selectedItemId valid
  useEffect(() => {
    if (filteredItems.length > 0 && !filteredItems.some((i) => i.id === selectedItemId)) {
      setSelectedItemId(filteredItems[0].id);
    }
  }, [filteredItems, selectedItemId]);

  const selectedItem = useMemo(
    () => draft.items.find((i) => i.id === selectedItemId) || filteredItems[0] || null,
    [draft.items, selectedItemId, filteredItems]
  );

  // Aspect & Overall Calculations
  const metrics = useMemo(() => {
    const totalItems = draft.items.length;
    const totalScore = draft.items.reduce((acc, i) => acc + i.score, 0);
    const maxScore = totalItems * 4;
    const skmPercent = maxScore > 0 ? Math.round((totalScore / maxScore) * 1000) / 10 : 0;

    let category = 'Kurang';
    let categoryColor = 'text-rose-700 bg-rose-100 border-rose-300';
    if (skmPercent >= 85) {
      category = 'Sangat Baik';
      categoryColor = 'text-emerald-800 bg-emerald-100 border-emerald-300';
    } else if (skmPercent >= 70) {
      category = 'Baik';
      categoryColor = 'text-blue-800 bg-blue-100 border-blue-300';
    } else if (skmPercent >= 55) {
      category = 'Cukup';
      categoryColor = 'text-amber-800 bg-amber-100 border-amber-300';
    }

    const totalEvidences = draft.items.reduce((acc, i) => acc + i.evidenceList.length, 0);
    const checkedEvidences = draft.items.reduce((acc, i) => acc + i.selectedEvidences.length, 0);
    const totalBudget = draft.items.reduce((acc, i) => acc + (Number(i.estimatedBudget) || 0), 0);

    const byAspect = EDM_ASPECTS.map((asp) => {
      const items = draft.items.filter((i) => i.aspect === asp.key);
      const score = items.reduce((a, b) => a + b.score, 0);
      const max = items.length * 4;
      const pct = max > 0 ? Math.round((score / max) * 1000) / 10 : 0;
      return {
        ...asp,
        count: items.length,
        score,
        max,
        pct,
        budget: items.reduce((a, b) => a + (Number(b.estimatedBudget) || 0), 0),
      };
    });

    return {
      totalItems,
      totalScore,
      maxScore,
      skmPercent,
      category,
      categoryColor,
      totalEvidences,
      checkedEvidences,
      totalBudget,
      byAspect,
    };
  }, [draft.items]);

  // Live madrasah figures from app
  const liveInsights = useMemo(() => {
    const activeStudents = students.filter((s) => s.status === 'aktif').length;
    const totalTeachers = teachers.length;
    const totalAtt = attendance.length;
    const hadirCount = attendance.filter((a) => a.status === 'HADIR' || a.status === 'TERLAMBAT').length;
    const hadirPct = totalAtt > 0 ? Math.round((hadirCount / totalAtt) * 1000) / 10 : 100;
    const achCount = achievements.length;
    return { activeStudents, totalTeachers, hadirPct, achCount };
  }, [students, teachers, attendance, achievements]);

  const updateItemField = <K extends keyof EdmIndicatorItem>(
    itemId: string,
    field: K,
    value: EdmIndicatorItem[K]
  ) => {
    if (isGuru) return;
    setDraft((prev) => ({
      ...prev,
      items: prev.items.map((item) => (item.id === itemId ? { ...item, [field]: value } : item)),
    }));
    setHasUnsavedChanges(true);
  };

  const getActiveItemDraft = (item: EdmIndicatorItem): OfficialDocumentDraft => {
    if (item.documentDraft) return item.documentDraft;
    return buildEdmDraftForCode(item.code, {
      academicYear: draft.academicYear,
      schoolName: settings.schoolName,
      headmasterName: settings.headmaster,
      headmasterNip: settings.headmasterNip,
      teamChair: draft.teamChair,
      date: draft.assessmentDate,
    });
  };

  const updateItemDraftField = <K extends keyof OfficialDocumentDraft>(
    item: EdmIndicatorItem,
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

  const handleResetSingleDraft = async (item: EdmIndicatorItem) => {
    if (isGuru) return;
    const ok = await showConfirmDialog(
      `Reset Draf Dokumen ${item.code}?`,
      `Kembalikan draf dokumen indikator ${item.code} ke template standar awal?`
    );
    if (!ok) return;
    const freshDraft = buildEdmDraftForCode(item.code, {
      academicYear: draft.academicYear,
      schoolName: settings.schoolName,
      headmasterName: settings.headmaster,
      headmasterNip: settings.headmasterNip,
      teamChair: draft.teamChair,
      date: draft.assessmentDate,
    });
    updateItemField(item.id, 'documentDraft', freshDraft);
    showSuccessToast(`Draf dokumen ${item.code} berhasil direset ke template standar.`);
  };

  const toggleEvidence = (item: EdmIndicatorItem, evidenceLabel: string) => {
    if (isGuru) return;
    const exists = item.selectedEvidences.includes(evidenceLabel);
    const nextSelected = exists
      ? item.selectedEvidences.filter((e) => e !== evidenceLabel)
      : [...item.selectedEvidences, evidenceLabel];
    updateItemField(item.id, 'selectedEvidences', nextSelected);
  };

  const handleAddCustomEvidence = (item: EdmIndicatorItem) => {
    if (isGuru) return;
    const clean = customEvidenceInput.trim();
    if (!clean) return;
    if (!item.evidenceList.includes(clean)) {
      updateItemField(item.id, 'evidenceList', [...item.evidenceList, clean]);
    }
    if (!item.selectedEvidences.includes(clean)) {
      updateItemField(item.id, 'selectedEvidences', [...item.selectedEvidences, clean]);
    }
    setCustomEvidenceInput('');
  };

  const handleSave = () => {
    if (isGuru) return;
    saveEdmDocument(draft);
    setHasUnsavedChanges(false);
  };

  const handleReset = async () => {
    if (isGuru) return;
    const ok = await showConfirmDialog(
      'Reset Instrumen EDM?',
      `Kembalikan seluruh isian EDM Tahun Ajaran ${activeAcademicYear} ke template standar Kemenag?`
    );
    if (ok) {
      const fresh = resetEdmDocument(activeAcademicYear);
      setDraft(fresh);
      setHasUnsavedChanges(false);
    }
  };

  const handleExportExcel = () => {
    const wb = XLSX.utils.book_new();

    const summaryRows = [
      ['EVALUASI DIRI MADRASAH (EDM)'],
      [settings.schoolName || 'MI Islamiyah Rowosari'],
      [`Tahun Ajaran: ${draft.academicYear}`, `Tanggal: ${draft.assessmentDate}`],
      [`Ketua TPM: ${draft.teamChair}`, `Sekretaris TPM: ${draft.teamSecretary}`],
      [],
      ['Aspek Budaya Mutu', 'Jumlah Indikator', 'Skor Perolehan', 'Skor Maksimal', 'Capaian (%)', 'Estimasi Kebutuhan RKAM'],
      ...metrics.byAspect.map((a) => [a.title, a.count, a.score, a.max, `${a.pct}%`, a.budget]),
      [],
      ['TOTAL SKOR KINERJA MADRASAH (SKM)', metrics.totalItems, metrics.totalScore, metrics.maxScore, `${metrics.skmPercent}% (${metrics.category})`, metrics.totalBudget],
    ];
    const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
    XLSX.utils.book_append_sheet(wb, wsSummary, 'Rekapitulasi SKM');

    const detailHeader = [
      'Kode',
      'Aspek',
      'Indikator Budaya Mutu',
      'Skor (1-4)',
      'Kategori',
      'Kondisi Nyata Madrasah',
      'Bukti Fisik Tersedia',
      'Catatan Bukti',
      'Rekomendasi Tindak Lanjut',
      'Kebutuhan RKAM',
      'Estimasi Anggaran (Rp)',
    ];
    const detailRows = draft.items.map((item) => [
      item.code,
      item.aspectTitle,
      item.indicator,
      item.score,
      SCORE_LABELS[item.score].short,
      item.conditionDesc,
      item.selectedEvidences.join('; '),
      item.evidenceNote,
      item.recommendation,
      item.rkamNeed,
      item.estimatedBudget || 0,
    ]);
    const wsDetail = XLSX.utils.aoa_to_sheet([detailHeader, ...detailRows]);
    XLSX.utils.book_append_sheet(wb, wsDetail, 'Rincian Indikator EDM');

    XLSX.writeFile(wb, `EDM_MI_Rowosari_${draft.academicYear.replace(/\//g, '-')}.xlsx`);
    showSuccessToast('File Excel EDM berhasil diunduh!');
  };

  const generatePrintHtml = () => {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const kopHtml = buildOfficialKopHtml(origin, { compact: true });
    const headmasterName = settings.headmaster || 'H. Ahmad Muzakki, M.Pd.I';
    const headmasterNip = settings.headmasterNip || '19780512 200501 1 003';

    const aspectSummaryRows = metrics.byAspect
      .map(
        (a) => `
      <tr>
        <td style="padding:6px 8px;border:1px solid #cbd5e1;font-weight:bold;">${escapeHtml(a.title)}</td>
        <td style="padding:6px 8px;border:1px solid #cbd5e1;text-align:center;">${a.count}</td>
        <td style="padding:6px 8px;border:1px solid #cbd5e1;text-align:center;font-weight:bold;">${a.score} / ${a.max}</td>
        <td style="padding:6px 8px;border:1px solid #cbd5e1;text-align:center;font-weight:bold;color:#047857;">${a.pct}%</td>
        <td style="padding:6px 8px;border:1px solid #cbd5e1;text-align:right;">${formatRupiah(a.budget)}</td>
      </tr>
    `
      )
      .join('');

    const itemRows = draft.items
      .map(
        (item) => `
      <tr>
        <td style="padding:6px;border:1px solid #cbd5e1;text-align:center;font-weight:bold;vertical-align:top;">${escapeHtml(item.code)}</td>
        <td style="padding:6px;border:1px solid #cbd5e1;vertical-align:top;">
          <div style="font-weight:bold;font-size:10.5px;color:#0f172a;">${escapeHtml(item.indicator)}</div>
          <div style="font-size:9.5px;color:#475569;margin-top:3px;"><strong>Kondisi:</strong> ${escapeHtml(item.conditionDesc)}</div>
          <div style="font-size:9.5px;color:#047857;margin-top:2px;"><strong>Bukti:</strong> ${escapeHtml(item.selectedEvidences.join(', ') || '-')}</div>
        </td>
        <td style="padding:6px;border:1px solid #cbd5e1;text-align:center;font-weight:bold;vertical-align:top;font-size:12px;">${item.score}</td>
        <td style="padding:6px;border:1px solid #cbd5e1;vertical-align:top;font-size:9.5px;">
          <div><strong>Rekomendasi:</strong> ${escapeHtml(item.recommendation || '-')}</div>
          <div style="margin-top:3px;color:#1e40af;"><strong>RKAM:</strong> ${escapeHtml(item.rkamNeed || '-')} (${formatRupiah(item.estimatedBudget || 0)})</div>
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
          <title>Laporan Evaluasi Diri Madrasah (EDM) - TA ${escapeHtml(draft.academicYear)}</title>
          <style>
            @page { size: 215mm 330mm; margin: 12mm; }
            body { font-family: 'Times New Roman', serif; color: #0f172a; margin: 0; padding: 12px; font-size: 11px; line-height: 1.38; }
            .sub-doc-page { width: 100%; background: #fff; }
            h2 { text-align: center; text-transform: uppercase; margin: 8px 0 2px 0; font-size: 14px; letter-spacing: 0.4px; }
            p.subtitle { text-align: center; font-size: 11px; font-weight: bold; margin: 0 0 12px 0; color: #047857; }
            .meta-grid { width: 100%; margin-bottom: 10px; border-collapse: collapse; font-size: 10.5px; }
            .meta-grid td { padding: 3px 6px; }
            table.data { width: 100%; border-collapse: collapse; margin-top: 6px; margin-bottom: 14px; }
            table.data th { background: #047857 !important; color: #fff !important; padding: 7px 6px; border: 1px solid #047857; font-size: 10px; text-transform: uppercase; }
            .footer-signs { margin-top: 26px; display: flex; justify-content: space-between; page-break-inside: avoid; }
            .sign-col { text-align: center; width: 220px; font-size: 11px; }
          </style>
        </head>
        <body>
          <div class="sub-doc-page">
            ${kopHtml}
            <h2>INSTRUMEN & LAPORAN EVALUASI DIRI MADRASAH (EDM)</h2>
            <p class="subtitle">TAHUN AJARAN ${escapeHtml(draft.academicYear)} &bull; SKOR KINERJA MADRASAH (SKM): ${metrics.skmPercent}% (${metrics.category.toUpperCase()})</p>

            <table class="meta-grid">
              <tr>
                <td style="width:18%;font-weight:bold;">Nama Madrasah</td><td style="width:32%;">: ${escapeHtml(settings.schoolName || 'MI Islamiyah Rowosari')}</td>
                <td style="width:18%;font-weight:bold;">Ketua TPM</td><td style="width:32%;">: ${escapeHtml(draft.teamChair)}</td>
              </tr>
              <tr>
                <td style="font-weight:bold;">NSM / NPSN</td><td>: ${escapeHtml(settings.nsm || '-')} / ${escapeHtml(settings.npsn || '-')}</td>
                <td style="font-weight:bold;">Sekretaris TPM</td><td>: ${escapeHtml(draft.teamSecretary)}</td>
              </tr>
              <tr>
                <td style="font-weight:bold;">Tanggal Penilaian</td><td>: ${draft.assessmentDate ? new Date(draft.assessmentDate).toLocaleDateString('id-ID', { dateStyle: 'long' }) : '-'}</td>
                <td style="font-weight:bold;">Total Kebutuhan RKAM</td><td>: <strong>${formatRupiah(metrics.totalBudget)}</strong></td>
              </tr>
            </table>

            <table class="data">
              <thead>
                <tr>
                  <th>Rekapitulasi 5 Aspek Budaya Mutu</th>
                  <th style="width:65px;">Indikator</th>
                  <th style="width:85px;">Skor</th>
                  <th style="width:75px;">Capaian</th>
                  <th style="width:120px;">Kebutuhan RKAM</th>
                </tr>
              </thead>
              <tbody>
                ${aspectSummaryRows}
                <tr style="background:#f1f5f9;font-weight:bold;">
                  <td style="padding:7px 8px;border:1px solid #cbd5e1;">TOTAL SKOR KINERJA MADRASAH (SKM)</td>
                  <td style="padding:7px 8px;border:1px solid #cbd5e1;text-align:center;">${metrics.totalItems}</td>
                  <td style="padding:7px 8px;border:1px solid #cbd5e1;text-align:center;">${metrics.totalScore} / ${metrics.maxScore}</td>
                  <td style="padding:7px 8px;border:1px solid #cbd5e1;text-align:center;color:#047857;">${metrics.skmPercent}%</td>
                  <td style="padding:7px 8px;border:1px solid #cbd5e1;text-align:right;">${formatRupiah(metrics.totalBudget)}</td>
                </tr>
              </tbody>
            </table>

            <table class="data">
              <thead>
                <tr>
                  <th style="width:42px;">Kode</th>
                  <th>Indikator, Kondisi Nyata &amp; Bukti Fisik</th>
                  <th style="width:45px;">Skor</th>
                  <th style="width:230px;">Rekomendasi &amp; Rencana Kebutuhan RKAM</th>
                </tr>
              </thead>
              <tbody>
                ${itemRows}
              </tbody>
            </table>

            <div class="footer-signs">
              <div class="sign-col">
                <p style="margin:0;">Mengetahui,</p>
                <p style="margin:2px 0 55px 0;font-weight:bold;">Kepala Madrasah</p>
                <p style="margin:0;font-weight:bold;text-decoration:underline;">${escapeHtml(headmasterName)}</p>
                <p style="margin:2px 0 0 0;">NIP. ${escapeHtml(headmasterNip)}</p>
              </div>
              <div class="sign-col">
                <p style="margin:0;">Rowosari, ${draft.assessmentDate ? new Date(draft.assessmentDate).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }) : new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}</p>
                <p style="margin:2px 0 55px 0;font-weight:bold;">Ketua Tim Penjamin Mutu (TPM)</p>
                <p style="margin:0;font-weight:bold;text-decoration:underline;">${escapeHtml(draft.teamChair)}</p>
                <p style="margin:2px 0 0 0;">Tim Penjamin Mutu Madrasah</p>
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
      `Laporan_EDM_MI_Rowosari_${draft.academicYear.replace(/\//g, '-')}.pdf`
    );
    showSuccessToast('PDF Laporan EDM (F4) berhasil diunduh!');
  };

  const generateDraftSectionHtml = (item: EdmIndicatorItem, kopHtml: string) => {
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
            Dokumen Bukti Fisik EDM Indikator ${escapeHtml(item.code)} &bull; Tahun Ajaran ${escapeHtml(draft.academicYear)}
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

  const generateDraftsDocumentHtml = (itemsToPrint: EdmIndicatorItem[], title: string) => {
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

  const handlePrintSingleDraft = (item: EdmIndicatorItem) => {
    const docDraft = getActiveItemDraft(item);
    printHtmlDocument(generateDraftsDocumentHtml([item], `${item.code} - ${docDraft.docTitle}`));
  };

  const handleDownloadSingleDraftPdf = async (item: EdmIndicatorItem) => {
    const docDraft = getActiveItemDraft(item);
    await downloadF4PortraitPdf(
      generateDraftsDocumentHtml([item], `${item.code} - ${docDraft.docTitle}`),
      `Draf_EDM_${item.code.replace(/\./g, '')}_${draft.academicYear.replace(/\//g, '-')}.pdf`
    );
    showSuccessToast(`PDF F4 Draf Dokumen ${item.code} berhasil diunduh!`);
  };

  const handleDownloadSingleDraftWord = (item: EdmIndicatorItem) => {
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
    link.download = `Draf_EDM_${item.code.replace(/\./g, '')}_${draft.academicYear.replace(/\//g, '-')}.doc`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showSuccessToast(`File Word (.doc) Draf ${item.code} berhasil diunduh!`);
  };

  const handlePrintAllDrafts = () => {
    printHtmlDocument(
      generateDraftsDocumentHtml(
        draft.items,
        `Bundel Draf Dokumen EDM TA ${draft.academicYear}`
      )
    );
  };

  return (
    <div className="space-y-6 w-full font-['Plus_Jakarta_Sans',sans-serif]">
      {/* Header Banner */}
      <div className="bg-white rounded-3xl border border-slate-200 p-5 sm:p-6 shadow-xs flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2 text-xs font-black uppercase tracking-wider text-emerald-700">
            <ClipboardCheck className="w-4 h-4" />
            <span>Evaluasi Diri Madrasah • 5 Aspek Budaya Mutu Kemenag</span>
            <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-900 text-[10px]">
              TA {activeAcademicYear}
            </span>
          </div>
          <h2 className="text-xl sm:text-2xl font-black text-slate-900 uppercase tracking-tight mt-1">
            Evaluasi Diri Madrasah (EDM) &amp; Rencana RKAM
          </h2>
          <p className="text-xs text-slate-500 font-medium mt-0.5">
            Penilaian kondisi nyata madrasah pada 5 aspek budaya mutu sebagai dasar penyusunan e-RKAM Tahun Ajaran {activeAcademicYear}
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
                Tim TPM &amp; Tanggal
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
            <span>Cetak EDM</span>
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
              <span>{hasUnsavedChanges ? 'Simpan Perubahan*' : 'Simpan EDM'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Live App Insights Banner for EDM Evidence */}
      <div className="bg-gradient-to-r from-emerald-900 to-slate-900 rounded-3xl p-4 sm:p-5 text-white shadow-sm flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex items-start space-x-3">
          <div className="p-2.5 rounded-2xl bg-emerald-500/20 text-emerald-300 shrink-0">
            <Info className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs font-black uppercase tracking-wider text-emerald-300">
              Data Real-Time Pendukung Bukti Fisik EDM
            </div>
            <p className="text-xs text-slate-300 mt-0.5">
              Statistik riil dari database madrasah otomatis tersedia sebagai referensi pengisian skor Aspek A, C, &amp; Prestasi.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 shrink-0">
          <div className="bg-white/10 rounded-2xl px-3.5 py-2 border border-white/10">
            <div className="flex items-center space-x-1.5 text-[10px] text-emerald-300 font-bold uppercase">
              <Users className="w-3.5 h-3.5" />
              <span>Siswa Aktif</span>
            </div>
            <div className="text-base font-black mt-0.5">{liveInsights.activeStudents} Siswa</div>
          </div>
          <div className="bg-white/10 rounded-2xl px-3.5 py-2 border border-white/10">
            <div className="flex items-center space-x-1.5 text-[10px] text-emerald-300 font-bold uppercase">
              <GraduationCap className="w-3.5 h-3.5" />
              <span>Dewan Guru</span>
            </div>
            <div className="text-base font-black mt-0.5">{liveInsights.totalTeachers} Guru</div>
          </div>
          <div className="bg-white/10 rounded-2xl px-3.5 py-2 border border-white/10">
            <div className="flex items-center space-x-1.5 text-[10px] text-emerald-300 font-bold uppercase">
              <Activity className="w-3.5 h-3.5" />
              <span>Kehadiran RFID</span>
            </div>
            <div className="text-base font-black mt-0.5">{liveInsights.hadirPct}%</div>
          </div>
          <div className="bg-white/10 rounded-2xl px-3.5 py-2 border border-white/10">
            <div className="flex items-center space-x-1.5 text-[10px] text-emerald-300 font-bold uppercase">
              <Award className="w-3.5 h-3.5" />
              <span>Prestasi</span>
            </div>
            <div className="text-base font-black mt-0.5">{liveInsights.achCount} Data</div>
          </div>
        </div>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white p-4 sm:p-5 rounded-3xl border border-slate-200 shadow-xs">
          <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">
            Skor Kinerja Madrasah (SKM)
          </div>
          <div className="flex items-baseline space-x-2 mt-1">
            <span className="text-2xl sm:text-3xl font-black text-emerald-700">{metrics.skmPercent}%</span>
            <span className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase border ${metrics.categoryColor}`}>
              {metrics.category}
            </span>
          </div>
          <div className="text-[11px] text-slate-500 font-bold mt-1">Rata-rata 5 Aspek Budaya Mutu</div>
        </div>

        <div className="bg-white p-4 sm:p-5 rounded-3xl border border-slate-200 shadow-xs">
          <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">
            Total Skor Capaian
          </div>
          <div className="text-2xl sm:text-3xl font-black text-slate-900 mt-1">
            {metrics.totalScore} <span className="text-base text-slate-400 font-bold">/ {metrics.maxScore}</span>
          </div>
          <div className="text-[11px] text-slate-500 font-bold mt-1">{metrics.totalItems} Indikator Budaya Mutu</div>
        </div>

        <div className="bg-white p-4 sm:p-5 rounded-3xl border border-blue-200 shadow-xs">
          <div className="text-[10px] font-black uppercase tracking-wider text-blue-700">
            Kelengkapan Bukti Fisik
          </div>
          <div className="text-2xl sm:text-3xl font-black text-blue-700 mt-1">
            {metrics.checkedEvidences} <span className="text-base text-blue-400 font-bold">/ {metrics.totalEvidences}</span>
          </div>
          <div className="text-[11px] text-blue-600 font-bold mt-1">Dokumen fisik terverifikasi</div>
        </div>

        <div className="bg-white p-4 sm:p-5 rounded-3xl border border-amber-200 shadow-xs">
          <div className="text-[10px] font-black uppercase tracking-wider text-amber-700 flex items-center space-x-1">
            <Wallet className="w-3.5 h-3.5" />
            <span>Estimasi Rencana RKAM</span>
          </div>
          <div className="text-xl sm:text-2xl font-black text-amber-800 mt-1 truncate">
            {formatRupiah(metrics.totalBudget)}
          </div>
          <div className="text-[11px] text-amber-600 font-bold mt-1">Akumulasi kebutuhan 5 aspek</div>
        </div>
      </div>

      {/* Aspect Selector Tabs + Progress */}
      <div className="bg-white rounded-3xl border border-slate-200 p-4 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveAspect('ALL')}
            className={`px-4 py-2 rounded-2xl text-xs font-black uppercase tracking-wider transition-all cursor-pointer ${
              activeAspect === 'ALL'
                ? 'bg-slate-900 text-white shadow-sm'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            Semua Aspek ({draft.items.length})
          </button>

          {metrics.byAspect.map((asp) => (
            <button
              key={asp.key}
              type="button"
              onClick={() => setActiveAspect(asp.key)}
              className={`px-3.5 py-2 rounded-2xl text-xs font-bold transition-all cursor-pointer flex items-center space-x-2 ${
                activeAspect === asp.key
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'bg-slate-100 text-slate-700 hover:bg-emerald-50 hover:text-emerald-900'
              }`}
            >
              <span className="font-black">Aspek {asp.key}: {asp.shortTitle}</span>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                  activeAspect === asp.key ? 'bg-white/20 text-white' : 'bg-white text-emerald-700'
                }`}
              >
                {asp.pct}%
              </span>
            </button>
          ))}
        </div>

        {/* Search Input */}
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Cari kode indikator, pernyataan mutu, kondisi nyata, atau rencana RKAM..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs sm:text-sm font-semibold text-slate-900 focus:bg-white focus:outline-hidden focus:border-emerald-600"
          />
        </div>
      </div>

      {/* Main Split View: Left Indicator List + Right Detail Editor */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: List of EDM Indicators */}
        <div className="lg:col-span-6 space-y-3 max-h-[780px] overflow-y-auto pr-1">
          {filteredItems.map((item) => {
            const isSelected = selectedItem?.id === item.id;
            const scoreStyle = SCORE_LABELS[item.score];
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
                      Aspek {item.aspect}
                    </span>
                  </div>
                  <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black border ${scoreStyle.badgeClass}`}>
                    Skor {item.score} / 4
                  </span>
                </div>

                <h4 className="text-xs sm:text-sm font-extrabold text-slate-900 leading-snug">
                  {item.indicator}
                </h4>

                <p className="text-[11px] text-slate-500 font-medium mt-1.5 line-clamp-2">
                  {item.conditionDesc}
                </p>

                <div className="mt-3 pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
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
                            ? SCORE_LABELS[sc].colorClass
                            : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                        } ${isGuru ? 'cursor-default' : 'cursor-pointer'}`}
                        title={SCORE_LABELS[sc].label}
                      >
                        {sc}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center space-x-2 text-[11px] font-bold text-slate-500">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedItemId(item.id);
                        setRightTab('draft');
                      }}
                      className="px-2 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-[10px] font-black flex items-center space-x-1 cursor-pointer transition-colors"
                      title="Buka & Edit Draf Dokumen Indikator Ini"
                    >
                      <FileText className="w-3 h-3" />
                      <span>Draf</span>
                    </button>
                    <span className="text-emerald-700">
                      Bukti: {item.selectedEvidences.length}/{item.evidenceList.length}
                    </span>
                    <span className="text-amber-700 font-mono hidden sm:inline">
                      {formatRupiah(item.estimatedBudget || 0)}
                    </span>
                    <ChevronRight className="w-4 h-4 text-slate-400" />
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Right: Detail Editor Panel */}
        <div className="lg:col-span-6 sticky top-6">
          {selectedItem ? (
            <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="bg-slate-900 text-white p-4 sm:p-5 flex items-center justify-between">
                <div>
                  <span className="text-[10px] font-black uppercase tracking-widest text-emerald-400">
                    {selectedItem.aspectTitle}
                  </span>
                  <h3 className="text-sm sm:text-base font-black tracking-tight mt-0.5">
                    Indikator {selectedItem.code}
                  </h3>
                </div>
                <span className={`px-3 py-1 rounded-full text-xs font-black border ${SCORE_LABELS[selectedItem.score].badgeClass}`}>
                  {SCORE_LABELS[selectedItem.score].short}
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
                  <ClipboardCheck className="w-3.5 h-3.5" />
                  <span>Penilaian &amp; RKAM</span>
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
                    {selectedItem.indicator}
                  </div>

                  {/* Tingkat Capaian Score Picker */}
                  <div>
                    <label className="block uppercase tracking-wider text-[11px] text-slate-500 mb-2">
                      Tingkat Capaian / Skor Budaya Mutu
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
                              ? SCORE_LABELS[sc].colorClass + ' shadow-sm'
                              : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                          } ${isGuru ? 'cursor-default' : 'cursor-pointer'}`}
                        >
                          <div className="text-base font-black">{sc}</div>
                          <div className="text-[10px] font-bold">
                            {sc === 1 ? 'Kurang' : sc === 2 ? 'Sedang' : sc === 3 ? 'Baik' : 'Sangat Baik'}
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Deskripsi Kondisi Nyata */}
                  <div>
                    <label className="block uppercase tracking-wider text-[11px] text-slate-500 mb-1.5">
                      Deskripsi Kondisi Nyata Madrasah
                    </label>
                    <textarea
                      rows={3}
                      disabled={isGuru}
                      value={selectedItem.conditionDesc}
                      onChange={(e) => updateItemField(selectedItem.id, 'conditionDesc', e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-semibold text-slate-900 focus:bg-white focus:outline-hidden focus:border-emerald-600"
                    />
                  </div>

                  {/* Checklist Bukti Fisik */}
                  <div>
                    <label className="block uppercase tracking-wider text-[11px] text-slate-500 mb-2">
                      Bukti Fisik Pendukung ({selectedItem.selectedEvidences.length}/{selectedItem.evidenceList.length} Tersedia)
                    </label>
                    <div className="space-y-2">
                      {selectedItem.evidenceList.map((ev) => {
                        const checked = selectedItem.selectedEvidences.includes(ev);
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
                          placeholder="Tambah bukti fisik lainnya..."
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

                  {/* Catatan Bukti / Link Arsip */}
                  <div>
                    <label className="block uppercase tracking-wider text-[11px] text-slate-500 mb-1.5">
                      Catatan / Lokasi Arsip Bukti Fisik
                    </label>
                    <input
                      type="text"
                      disabled={isGuru}
                      value={selectedItem.evidenceNote}
                      onChange={(e) => updateItemField(selectedItem.id, 'evidenceNote', e.target.value)}
                      placeholder="Contoh: Tersedia di Tata Usaha / Google Drive..."
                      className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-900"
                    />
                  </div>

                  {/* Rekomendasi */}
                  <div>
                    <label className="block uppercase tracking-wider text-[11px] text-slate-500 mb-1.5">
                      Rekomendasi Peningkatan Mutu
                    </label>
                    <textarea
                      rows={2}
                      disabled={isGuru}
                      value={selectedItem.recommendation}
                      onChange={(e) => updateItemField(selectedItem.id, 'recommendation', e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-semibold text-slate-900"
                    />
                  </div>

                  {/* Rencana RKAM & Anggaran */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 bg-amber-50/70 border border-amber-200 rounded-2xl">
                    <div className="sm:col-span-2">
                      <label className="block uppercase tracking-wider text-[10px] text-amber-800 mb-1">
                        Rencana Kebutuhan Kegiatan (e-RKAM)
                      </label>
                      <input
                        type="text"
                        disabled={isGuru}
                        value={selectedItem.rkamNeed}
                        onChange={(e) => updateItemField(selectedItem.id, 'rkamNeed', e.target.value)}
                        className="w-full px-3 py-2 bg-white border border-amber-200 rounded-xl text-xs font-bold text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block uppercase tracking-wider text-[10px] text-amber-800 mb-1">
                        Estimasi Anggaran (Rp)
                      </label>
                      <input
                        type="number"
                        min={0}
                        step={50000}
                        disabled={isGuru}
                        value={selectedItem.estimatedBudget || 0}
                        onChange={(e) => updateItemField(selectedItem.id, 'estimatedBudget', Number(e.target.value) || 0)}
                        className="w-full px-3 py-2 bg-white border border-amber-200 rounded-xl text-xs font-mono font-bold text-slate-900"
                      />
                    </div>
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
                          Draf Dokumen Resmi • Indikator {selectedItem.code}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {!isGuru && (
                            <button
                              type="button"
                              onClick={() => handleResetSingleDraft(selectedItem)}
                              className="px-2.5 py-1.5 bg-white hover:bg-rose-50 text-rose-700 border border-rose-200 rounded-xl text-[11px] font-bold flex items-center space-x-1 cursor-pointer"
                              title="Kembalikan draf poin ini ke template bawaan"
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
                            title="Cetak seluruh 24 draf dokumen EDM dalam 1 bundel F4"
                          >
                            <Layers className="w-3.5 h-3.5" />
                            <span>Bundel ({draft.items.length})</span>
                          </button>
                        </div>
                      </div>

                      {/* Metadata Dokumen */}
                      <div>
                        <label className="block uppercase tracking-wider text-[10px] text-slate-500 mb-1">
                          Judul Dokumen / Surat Keputusan / Pedoman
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
                          <span>Simpan Perubahan Draf &amp; EDM</span>
                        </button>
                      )}
                    </div>
                  );
                })()
              )}
            </div>
          ) : (
            <div className="bg-white rounded-3xl border border-slate-200 p-12 text-center text-slate-400">
              Tidak ada indikator yang cocok dengan filter.
            </div>
          )}
        </div>
      </div>

      {/* Modal Metadata Tim Penjamin Mutu */}
      {isMetadataOpen && !isGuru && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsMetadataOpen(false);
          }}
        >
          <div className="bg-white rounded-3xl shadow-2xl max-w-md w-full overflow-hidden border border-slate-200">
            <div className="bg-slate-900 text-white p-5 flex items-center justify-between">
              <h3 className="text-base font-black uppercase tracking-tight">
                Tim Penjamin Mutu (TPM) &amp; Pengesahan
              </h3>
              <button
                type="button"
                onClick={() => setIsMetadataOpen(false)}
                className="p-1.5 rounded-xl hover:bg-white/10 text-slate-300 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-4 text-xs font-bold text-slate-700">
              <div>
                <label className="block uppercase tracking-wider mb-1">Ketua Tim Penjamin Mutu (TPM)</label>
                <input
                  type="text"
                  value={draft.teamChair}
                  onChange={(e) => {
                    setDraft({ ...draft, teamChair: e.target.value });
                    setHasUnsavedChanges(true);
                  }}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold text-slate-900"
                />
              </div>
              <div>
                <label className="block uppercase tracking-wider mb-1">Sekretaris / Operator TPM</label>
                <input
                  type="text"
                  value={draft.teamSecretary}
                  onChange={(e) => {
                    setDraft({ ...draft, teamSecretary: e.target.value });
                    setHasUnsavedChanges(true);
                  }}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold text-slate-900"
                />
              </div>
              <div>
                <label className="block uppercase tracking-wider mb-1">Tanggal Penetapan EDM</label>
                <input
                  type="date"
                  value={draft.assessmentDate}
                  onChange={(e) => {
                    setDraft({ ...draft, assessmentDate: e.target.value });
                    setHasUnsavedChanges(true);
                  }}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold text-slate-900"
                />
              </div>
              <div>
                <label className="block uppercase tracking-wider mb-1">Catatan Umum EDM</label>
                <textarea
                  rows={3}
                  value={draft.notes}
                  onChange={(e) => {
                    setDraft({ ...draft, notes: e.target.value });
                    setHasUnsavedChanges(true);
                  }}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-900"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  saveEdmDocument(draft);
                  setHasUnsavedChanges(false);
                  setIsMetadataOpen(false);
                }}
                className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black uppercase tracking-wider text-xs cursor-pointer"
              >
                Simpan Pengaturan TPM
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Salin EDM dari Tahun Ajaran Lain */}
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
                Salin Data EDM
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
              Salin isian EDM, bukti fisik, dan estimasi RKAM dari tahun ajaran sebelumnya ke TA {activeAcademicYear}.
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
                      Tahun Ajaran {y} {edmDocuments[y] ? '(Tersedia)' : '(Kosong)'}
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
                  if (copyEdmFromYear(copySourceYear, activeAcademicYear)) {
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
