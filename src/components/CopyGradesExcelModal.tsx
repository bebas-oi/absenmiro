import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckSquare,
  Copy,
  FileSpreadsheet,
  Square,
  Table2,
  X,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { ClassRoom, GradeKatrolEntry, GradeKatrolSheet, Student } from '../types';
import { copyTextToClipboard } from '../utils/clipboardUtils';
import { showErrorToast, showSuccessToast, showWarningToast } from '../utils/alerts';

export interface ActiveDraftForCopy {
  assessmentType: 'Nilai SAS' | 'Nilai Sumatif (Harian)' | 'Nilai Praktik';
  className: string;
  subject: string;
  topicLabel: string;
  rows: Array<{
    student: Student;
    rawScore: number | null;
    finalScore: number | null;
  }>;
}

interface CopyGradesExcelModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialClassName: string;
  initialSubject: string;
  accessibleClasses: ClassRoom[];
  allStudents: Student[];
  savedSheets: GradeKatrolSheet[];
  activeDraft: ActiveDraftForCopy;
}

interface ScoreColumnSource {
  id: string;
  kind: 'sas' | 'harian' | 'praktik';
  label: string;
  subLabel: string;
  entriesMap: Map<string, { raw: number | null; final: number | null }>;
  entriesByNis: Map<string, { raw: number | null; final: number | null }>;
  entriesByName: Map<string, { raw: number | null; final: number | null }>;
}

const normalizeCategory = (val?: string): 'sas' | 'harian' | 'praktik' => {
  const lower = (val || '').toLowerCase();
  if (
    lower.includes('praktik') ||
    lower.includes('praktek') ||
    lower.includes('psikomotor') ||
    lower.includes('keterampilan')
  ) {
    return 'praktik';
  }
  if (lower.includes('harian') || (lower.includes('sumatif') && !lower.includes('akhir'))) {
    return 'harian';
  }
  return 'sas';
};

export const CopyGradesExcelModal: React.FC<CopyGradesExcelModalProps> = ({
  isOpen,
  onClose,
  initialClassName,
  initialSubject,
  accessibleClasses,
  allStudents,
  savedSheets,
  activeDraft,
}) => {
  const [targetClass, setTargetClass] = useState<string>(initialClassName);
  const [selectedSasId, setSelectedSasId] = useState<string>('');
  const [selectedHarianIds, setSelectedHarianIds] = useState<string[]>([]);
  const [selectedPraktikIds, setSelectedPraktikIds] = useState<string[]>([]);
  const [scoreFieldMode, setScoreFieldMode] = useState<'final' | 'raw' | 'both'>('final');
  const [identityMode, setIdentityMode] = useState<'values_only' | 'name_values' | 'full_table'>(
    'name_values'
  );
  const [includeHeader, setIncludeHeader] = useState<boolean>(true);
  const [includeAverage, setIncludeAverage] = useState<boolean>(false);
  const [useCommaDecimal, setUseCommaDecimal] = useState<boolean>(false);
  const [sortBy, setSortBy] = useState<'name' | 'nis'>('name');
  const [justCopied, setJustCopied] = useState<boolean>(false);

  useEffect(() => {
    if (isOpen) {
      setTargetClass(initialClassName);
      setJustCopied(false);
    }
  }, [isOpen, initialClassName]);

  // Build available SAS, Harian, and Praktik sources for targetClass
  const { sasSources, harianSources, praktikSources } = useMemo(() => {
    const sasList: ScoreColumnSource[] = [];
    const harianList: ScoreColumnSource[] = [];
    const praktikList: ScoreColumnSource[] = [];

    const buildFromEntries = (
      id: string,
      kind: 'sas' | 'harian' | 'praktik',
      label: string,
      subLabel: string,
      entries: GradeKatrolEntry[]
    ): ScoreColumnSource => {
      const entriesMap = new Map<string, { raw: number | null; final: number | null }>();
      const entriesByNis = new Map<string, { raw: number | null; final: number | null }>();
      const entriesByName = new Map<string, { raw: number | null; final: number | null }>();

      entries.forEach((e) => {
        const pair = {
          raw: e.rawScore ?? null,
          final: e.finalScore ?? null,
        };
        if (e.studentId) entriesMap.set(e.studentId, pair);
        if (e.nis) entriesByNis.set(e.nis.trim().toLowerCase(), pair);
        if (e.studentName) entriesByName.set(e.studentName.trim().toLowerCase(), pair);
      });

      return { id, kind, label, subLabel, entriesMap, entriesByNis, entriesByName };
    };

    // Include active unsaved draft first if matching targetClass
    if (activeDraft.className === targetClass) {
      const draftKind: 'sas' | 'harian' | 'praktik' =
        activeDraft.assessmentType === 'Nilai SAS'
          ? 'sas'
          : activeDraft.assessmentType === 'Nilai Praktik'
            ? 'praktik'
            : 'harian';
      const draftEntries: GradeKatrolEntry[] = activeDraft.rows.map((r) => ({
        studentId: r.student.id,
        nis: r.student.nis || '',
        nisn: r.student.nisn || '',
        studentName: r.student.name,
        gender: r.student.gender,
        rawScore: r.rawScore,
        finalScore: r.finalScore,
      }));
      const hasAnyValue = draftEntries.some((e) => e.rawScore !== null || e.finalScore !== null);
      if (hasAnyValue) {
        const draftLabel =
          draftKind === 'sas'
            ? `ASAS (${activeDraft.subject || 'Aktif'})`
            : draftKind === 'praktik'
              ? `Praktik${activeDraft.topicLabel ? ` - ${activeDraft.topicLabel}` : ''} (${activeDraft.subject || 'Aktif'})`
              : `Harian${activeDraft.topicLabel ? ` - ${activeDraft.topicLabel}` : ''} (${activeDraft.subject || 'Aktif'})`;
        const draftSource = buildFromEntries(
          '__active_draft__',
          draftKind,
          draftLabel,
          'Lembar Aktif di Layar',
          draftEntries
        );
        if (draftKind === 'sas') {
          sasList.push(draftSource);
        } else if (draftKind === 'praktik') {
          praktikList.push(draftSource);
        } else {
          harianList.push(draftSource);
        }
      }
    }

    // Add saved sheets for targetClass
    savedSheets
      .filter((s) => s.className === targetClass)
      .forEach((sheet) => {
        const kind = normalizeCategory(sheet.assessmentType);
        const label =
          kind === 'sas'
            ? `ASAS - ${sheet.subject}`
            : kind === 'praktik'
              ? `Praktik${sheet.topicLabel ? ` (${sheet.topicLabel})` : ''} - ${sheet.subject}`
              : `Harian${sheet.topicLabel ? ` (${sheet.topicLabel})` : ''} - ${sheet.subject}`;
        const subLabel = `${sheet.semester} ${sheet.academicYear}`;
        const src = buildFromEntries(sheet.id, kind, label, subLabel, sheet.entries || []);
        if (kind === 'sas') {
          sasList.push(src);
        } else if (kind === 'praktik') {
          praktikList.push(src);
        } else {
          harianList.push(src);
        }
      });

    return { sasSources: sasList, harianSources: harianList, praktikSources: praktikList };
  }, [targetClass, savedSheets, activeDraft]);

  // Auto-select sensible defaults whenever targetClass or initialSubject changes
  useEffect(() => {
    if (!isOpen) return;
    const subjLower = (initialSubject || '').trim().toLowerCase();

    const matchedSas =
      sasSources.find((s) => s.id === '__active_draft__') ||
      sasSources.find((s) => s.label.toLowerCase().includes(subjLower)) ||
      sasSources[0];
    setSelectedSasId(matchedSas ? matchedSas.id : '');

    const matchingHarians = harianSources.filter(
      (h) => h.id === '__active_draft__' || h.label.toLowerCase().includes(subjLower)
    );
    if (matchingHarians.length > 0) {
      setSelectedHarianIds(matchingHarians.map((h) => h.id));
    } else if (harianSources[0]) {
      setSelectedHarianIds([harianSources[0].id]);
    } else {
      setSelectedHarianIds([]);
    }

    const matchingPraktik = praktikSources.filter(
      (p) => p.id === '__active_draft__' || p.label.toLowerCase().includes(subjLower)
    );
    if (matchingPraktik.length > 0) {
      setSelectedPraktikIds(matchingPraktik.map((p) => p.id));
    } else if (praktikSources[0]) {
      setSelectedPraktikIds([praktikSources[0].id]);
    } else {
      setSelectedPraktikIds([]);
    }
  }, [isOpen, targetClass, initialSubject, sasSources, harianSources, praktikSources]);

  const classStudents = useMemo(() => {
    const filtered = allStudents.filter(
      (s) => s.className === targetClass && s.status === 'aktif'
    );
    return [...filtered].sort((a, b) => {
      if (sortBy === 'nis') {
        return (a.nis || '').localeCompare(b.nis || '', 'id', { numeric: true });
      }
      return a.name.localeCompare(b.name, 'id', { sensitivity: 'base' });
    });
  }, [allStudents, targetClass, sortBy]);

  const selectedSources = useMemo(() => {
    const list: ScoreColumnSource[] = [];
    selectedHarianIds.forEach((id) => {
      const found = harianSources.find((h) => h.id === id);
      if (found) list.push(found);
    });
    if (selectedSasId) {
      const foundSas = sasSources.find((s) => s.id === selectedSasId);
      if (foundSas) list.push(foundSas);
    }
    selectedPraktikIds.forEach((id) => {
      const found = praktikSources.find((p) => p.id === id);
      if (found) list.push(found);
    });
    return list;
  }, [selectedHarianIds, selectedSasId, selectedPraktikIds, harianSources, sasSources, praktikSources]);

  const formatNum = (val: number | null | undefined): string => {
    if (val === null || val === undefined || Number.isNaN(val)) return '';
    const str = Number.isInteger(val) ? String(val) : String(Number(val.toFixed(2)));
    return useCommaDecimal ? str.replace('.', ',') : str;
  };

  const getScoreFromSource = (
    src: ScoreColumnSource,
    st: Student
  ): { raw: number | null; final: number | null } => {
    const byId = src.entriesMap.get(st.id);
    if (byId) return byId;
    if (st.nis) {
      const byNis = src.entriesByNis.get(st.nis.trim().toLowerCase());
      if (byNis) return byNis;
    }
    const byName = src.entriesByName.get(st.name.trim().toLowerCase());
    if (byName) return byName;
    return { raw: null, final: null };
  };

  // Build tabular matrix (headers + rows) used for preview, clipboard TSV, and XLSX
  const { headers, matrixRows } = useMemo(() => {
    const cols: string[] = [];
    if (identityMode === 'name_values') {
      cols.push('Nama Siswa');
    } else if (identityMode === 'full_table') {
      cols.push('No', 'NISN', 'NIS', 'Nama Siswa', 'L/P');
    }

    selectedSources.forEach((src) => {
      if (scoreFieldMode === 'both') {
        cols.push(`${src.label} (Murni)`, `${src.label} (Katrol)`);
      } else {
        cols.push(src.label);
      }
    });

    if (includeAverage && selectedSources.length > 0) {
      cols.push('Rata-rata');
    }

    const body = classStudents.map((st, idx) => {
      const cells: string[] = [];
      if (identityMode === 'name_values') {
        cells.push(st.name);
      } else if (identityMode === 'full_table') {
        cells.push(
          String(idx + 1),
          st.nisn || '-',
          st.nis || '-',
          st.name,
          st.gender
        );
      }

      const avgPool: number[] = [];

      selectedSources.forEach((src) => {
        const pair = getScoreFromSource(src, st);
        if (scoreFieldMode === 'both') {
          cells.push(formatNum(pair.raw), formatNum(pair.final));
          if (pair.final !== null) avgPool.push(pair.final);
          else if (pair.raw !== null) avgPool.push(pair.raw);
        } else if (scoreFieldMode === 'raw') {
          cells.push(formatNum(pair.raw));
          if (pair.raw !== null) avgPool.push(pair.raw);
        } else {
          cells.push(formatNum(pair.final));
          if (pair.final !== null) avgPool.push(pair.final);
        }
      });

      if (includeAverage && selectedSources.length > 0) {
        const avg =
          avgPool.length > 0
            ? Math.round((avgPool.reduce((a, b) => a + b, 0) / avgPool.length) * 100) / 100
            : null;
        cells.push(formatNum(avg));
      }

      return cells;
    });

    return { headers: cols, matrixRows: body };
  }, [
    identityMode,
    selectedSources,
    scoreFieldMode,
    includeAverage,
    classStudents,
    useCommaDecimal,
  ]);

  const toggleHarian = (id: string) => {
    setSelectedHarianIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const togglePraktik = (id: string) => {
    setSelectedPraktikIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleCopyTsv = async () => {
    if (selectedSources.length === 0) {
      showWarningToast('Pilih minimal 1 sumber nilai (Harian, ASAS, atau Praktik) untuk disalin.');
      return;
    }
    if (matrixRows.length === 0) {
      showWarningToast(`Belum ada siswa aktif di ${targetClass}.`);
      return;
    }

    const lines: string[] = [];
    if (includeHeader) {
      lines.push(headers.join('\t'));
    }
    matrixRows.forEach((row) => {
      lines.push(row.join('\t'));
    });

    const tsv = lines.join('\n');
    const ok = await copyTextToClipboard(tsv);
    if (ok) {
      setJustCopied(true);
      setTimeout(() => setJustCopied(false), 2500);
      showSuccessToast(
        `${matrixRows.length} baris nilai berhasil disalin! Buka Excel lalu tekan Ctrl+V.`
      );
    } else {
      showErrorToast('Gagal menyalin otomatis. Silakan gunakan tombol Export Excel.');
    }
  };

  const handleDownloadCombinedExcel = () => {
    if (selectedSources.length === 0 || matrixRows.length === 0) {
      showWarningToast('Pilih minimal 1 sumber nilai terlebih dahulu.');
      return;
    }
    const aoa: (string | number)[][] = [
      headers,
      ...matrixRows.map((row) =>
        row.map((cell) => {
          if (!useCommaDecimal && cell !== '' && /^-?\d+(\.\d+)?$/.test(cell)) {
            return Number(cell);
          }
          return cell;
        })
      ),
    ];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Nilai Gabungan');
    const safeCls = targetClass.replace(/[^a-zA-Z0-9_-]+/g, '-');
    XLSX.writeFile(wb, `Nilai-ASAS-Harian-Praktik-${safeCls}.xlsx`);
    showSuccessToast(`File Excel gabungan ${targetClass} berhasil diunduh.`);
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-900/70 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white rounded-3xl shadow-2xl max-w-5xl w-full max-h-[92vh] flex flex-col overflow-hidden border border-slate-200">
        {/* Modal Header */}
        <div className="bg-slate-900 text-white p-5 flex items-center justify-between shrink-0">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-2xl bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center text-emerald-400 shrink-0">
              <Table2 className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-black text-sm sm:text-base uppercase tracking-wider">
                Salin Nilai ASAS, Harian &amp; Praktik ke Excel
              </h3>
              <p className="text-xs text-slate-300 font-medium mt-0.5">
                Gabungkan kolom Nilai Harian, ASAS/SAS, dan Praktik lalu salin sekali klik — langsung Ctrl+V di Excel atau RDM.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-5 sm:p-6 overflow-y-auto space-y-5 text-xs flex-1">
          {/* Row 1: Pilih Kelas & Sumber Nilai */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-4 space-y-3 bg-slate-50 p-4 rounded-2xl border border-slate-200">
              <div>
                <label className="block text-[11px] font-black uppercase tracking-wider text-slate-600 mb-1">
                  1. Pilih Kelas
                </label>
                <select
                  value={targetClass}
                  onChange={(e) => setTargetClass(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl font-bold text-slate-900 cursor-pointer"
                >
                  {accessibleClasses.map((cls) => (
                    <option key={cls.id} value={cls.name}>
                      {cls.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-black uppercase tracking-wider text-slate-600 mb-1">
                  2. Pilih Nilai ASAS / SAS
                </label>
                <select
                  value={selectedSasId}
                  onChange={(e) => setSelectedSasId(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl font-bold text-slate-900 cursor-pointer"
                >
                  <option value="">-- Tidak Disertakan --</option>
                  {sasSources.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label} ({s.subLabel})
                    </option>
                  ))}
                </select>
                {sasSources.length === 0 && (
                  <p className="text-[11px] text-amber-700 font-semibold mt-1">
                    Belum ada nilai SAS tersimpan/terisi di {targetClass}.
                  </p>
                )}
              </div>
            </div>

            <div className="lg:col-span-8 bg-slate-50 p-4 rounded-2xl border border-slate-200 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-[11px] font-black uppercase tracking-wider text-slate-600">
                  3. Pilih Nilai Sumatif (Harian) — Bisa Pilih Lebih dari 1
                </label>
                {harianSources.length > 0 && (
                  <div className="flex items-center gap-2 text-[11px] font-bold">
                    <button
                      type="button"
                      onClick={() => setSelectedHarianIds(harianSources.map((h) => h.id))}
                      className="text-emerald-700 hover:underline cursor-pointer"
                    >
                      Pilih Semua
                    </button>
                    <span className="text-slate-300">|</span>
                    <button
                      type="button"
                      onClick={() => setSelectedHarianIds([])}
                      className="text-slate-500 hover:underline cursor-pointer"
                    >
                      Kosongkan
                    </button>
                  </div>
                )}
              </div>

              {harianSources.length === 0 ? (
                <div className="p-4 rounded-xl bg-white border border-dashed border-slate-300 text-slate-500 font-medium text-center">
                  Belum ada data Nilai Sumatif (Harian) untuk {targetClass}. Anda tetap dapat menyalin Nilai ASAS atau Praktik.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-36 overflow-y-auto pr-1">
                  {harianSources.map((h) => {
                    const checked = selectedHarianIds.includes(h.id);
                    return (
                      <button
                        key={h.id}
                        type="button"
                        onClick={() => toggleHarian(h.id)}
                        className={`p-2.5 rounded-xl border text-left flex items-start space-x-2.5 transition-colors cursor-pointer ${
                          checked
                            ? 'bg-emerald-50 border-emerald-400 text-emerald-950'
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {checked ? (
                          <CheckSquare className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                        ) : (
                          <Square className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                        )}
                        <div className="min-w-0">
                          <div className="font-bold truncate">{h.label}</div>
                          <div className="text-[10px] text-slate-500 truncate">{h.subLabel}</div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Praktik Selector */}
              <div className="pt-2 border-t border-slate-200 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-[11px] font-black uppercase tracking-wider text-slate-600">
                    4. Pilih Nilai Praktik — Bisa Pilih Lebih dari 1
                  </label>
                  {praktikSources.length > 0 && (
                    <div className="flex items-center gap-2 text-[11px] font-bold">
                      <button
                        type="button"
                        onClick={() => setSelectedPraktikIds(praktikSources.map((p) => p.id))}
                        className="text-emerald-700 hover:underline cursor-pointer"
                      >
                        Pilih Semua
                      </button>
                      <span className="text-slate-300">|</span>
                      <button
                        type="button"
                        onClick={() => setSelectedPraktikIds([])}
                        className="text-slate-500 hover:underline cursor-pointer"
                      >
                        Kosongkan
                      </button>
                    </div>
                  )}
                </div>

                {praktikSources.length === 0 ? (
                  <div className="p-3 rounded-xl bg-white border border-dashed border-slate-300 text-slate-500 font-medium text-center">
                    Belum ada data Nilai Praktik tersimpan untuk {targetClass}.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-32 overflow-y-auto pr-1">
                    {praktikSources.map((p) => {
                      const checked = selectedPraktikIds.includes(p.id);
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => togglePraktik(p.id)}
                          className={`p-2.5 rounded-xl border text-left flex items-start space-x-2.5 transition-colors cursor-pointer ${
                            checked
                              ? 'bg-emerald-50 border-emerald-400 text-emerald-950'
                              : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          {checked ? (
                            <CheckSquare className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                          ) : (
                            <Square className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                          )}
                          <div className="min-w-0">
                            <div className="font-bold truncate">{p.label}</div>
                            <div className="text-[10px] text-slate-500 truncate">{p.subLabel}</div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Row 2: Format Pengaturan Copy Excel */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-black uppercase tracking-wider text-slate-600 mb-1">
                  Kolom yang Disalin
                </label>
                <select
                  value={identityMode}
                  onChange={(e) =>
                    setIdentityMode(
                      e.target.value as 'values_only' | 'name_values' | 'full_table'
                    )
                  }
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-900 cursor-pointer"
                >
                  <option value="values_only">
                    Hanya Angka Nilai (Paste ke Kolom Nilai Excel/RDM)
                  </option>
                  <option value="name_values">Nama Siswa + Kolom Nilai</option>
                  <option value="full_table">Tabel Lengkap (No, NISN, NIS, Nama, L/P + Nilai)</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-black uppercase tracking-wider text-slate-600 mb-1">
                  Sumber Angka Nilai
                </label>
                <select
                  value={scoreFieldMode}
                  onChange={(e) => setScoreFieldMode(e.target.value as 'final' | 'raw' | 'both')}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-900 cursor-pointer"
                >
                  <option value="final">Nilai Katrol (Hasil Akhir)</option>
                  <option value="raw">Nilai Murni (Asli)</option>
                  <option value="both">Keduanya (Murni &amp; Katrol)</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-black uppercase tracking-wider text-slate-600 mb-1">
                  Urutan Daftar Siswa
                </label>
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as 'name' | 'nis')}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-900 cursor-pointer"
                >
                  <option value="name">Abjad Nama Siswa (A–Z)</option>
                  <option value="nis">Nomor Induk Siswa (NIS)</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4 pt-2 border-t border-slate-100">
              <label className="inline-flex items-center space-x-2 cursor-pointer font-bold text-slate-700">
                <input
                  type="checkbox"
                  checked={includeHeader}
                  onChange={(e) => setIncludeHeader(e.target.checked)}
                  className="w-4 h-4 rounded accent-emerald-600 cursor-pointer"
                />
                <span>Sertakan Baris Judul Kolom (Header)</span>
              </label>

              <label className="inline-flex items-center space-x-2 cursor-pointer font-bold text-slate-700">
                <input
                  type="checkbox"
                  checked={includeAverage}
                  onChange={(e) => setIncludeAverage(e.target.checked)}
                  className="w-4 h-4 rounded accent-emerald-600 cursor-pointer"
                />
                <span>Tambah Kolom Rata-rata</span>
              </label>

              <label className="inline-flex items-center space-x-2 cursor-pointer font-bold text-slate-700">
                <input
                  type="checkbox"
                  checked={useCommaDecimal}
                  onChange={(e) => setUseCommaDecimal(e.target.checked)}
                  className="w-4 h-4 rounded accent-emerald-600 cursor-pointer"
                />
                <span>Gunakan Koma Desimal (,)</span>
              </label>
            </div>
          </div>

          {/* Row 3: Live Excel Preview */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-black uppercase tracking-wider text-slate-600">
                Pratinjau Data Siap Paste ({matrixRows.length} Siswa &bull; {headers.length} Kolom)
              </span>
              <span className="text-[11px] text-slate-500 font-medium">
                Format pemisah Tab (TSV) — otomatis masuk rapi ke sel Excel
              </span>
            </div>

            <div className="border border-slate-200 rounded-2xl overflow-x-auto max-h-60 overflow-y-auto">
              <table className="w-full text-left border-collapse text-xs">
                {includeHeader && (
                  <thead className="bg-emerald-700 text-white sticky top-0 z-10">
                    <tr>
                      <th className="py-2 px-2.5 text-center w-10 border-r border-emerald-600 font-mono text-[10px]">
                        #
                      </th>
                      {headers.map((h, i) => (
                        <th
                          key={i}
                          className="py-2 px-3 font-black whitespace-nowrap border-r border-emerald-600 last:border-r-0"
                        >
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                )}
                <tbody className="divide-y divide-slate-100 bg-white">
                  {matrixRows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={Math.max(2, headers.length + 1)}
                        className="py-8 text-center text-slate-400 font-semibold"
                      >
                        Tidak ada siswa aktif di {targetClass}.
                      </td>
                    </tr>
                  ) : (
                    matrixRows.map((row, rIdx) => (
                      <tr key={rIdx} className="hover:bg-slate-50">
                        <td className="py-1.5 px-2.5 text-center font-mono text-[10px] text-slate-400 bg-slate-50 border-r border-slate-200">
                          {rIdx + 1}
                        </td>
                        {row.map((cell, cIdx) => (
                          <td
                            key={cIdx}
                            className={`py-1.5 px-3 border-r border-slate-100 last:border-r-0 tabular-nums ${
                              /^-?\d+([.,]\d+)?$/.test(cell) || cell === ''
                                ? 'text-center font-mono font-bold text-slate-900'
                                : 'font-semibold text-slate-800 whitespace-nowrap'
                            }`}
                          >
                            {cell === '' ? <span className="text-slate-300">-</span> : cell}
                          </td>
                        ))}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-4 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={handleDownloadCombinedExcel}
            className="px-4 py-2.5 rounded-xl bg-teal-50 hover:bg-teal-100 text-teal-800 border border-teal-200 font-black uppercase tracking-wider text-xs flex items-center space-x-2 cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>Unduh Gabungan (.xlsx)</span>
          </button>

          <div className="flex items-center space-x-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-700 font-black uppercase tracking-wider text-xs hover:bg-slate-100 cursor-pointer"
            >
              Tutup
            </button>
            <button
              type="button"
              onClick={handleCopyTsv}
              className={`px-5 py-2.5 rounded-xl font-black uppercase tracking-wider text-xs flex items-center space-x-2 shadow-md cursor-pointer transition-colors ${
                justCopied
                  ? 'bg-emerald-700 text-white'
                  : 'bg-emerald-600 hover:bg-emerald-700 text-white'
              }`}
            >
              {justCopied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              <span>
                {justCopied
                  ? 'Tersalin! Tekan Ctrl+V di Excel'
                  : 'Salin ke Clipboard (Paste Excel)'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
