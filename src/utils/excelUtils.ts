import * as XLSX from 'xlsx';
import {
  ClassRoom,
  ImportPreviewResult,
  ImportValidationError,
  SchoolSettings,
  Student,
  Teacher,
} from '../types';
import { convertGoogleDriveUrl } from './googleDriveUtils';

/**
 * Downloads a standardized Excel template for student data import
 */
export function downloadStudentExcelTemplate() {
  const sampleData = [
    {
      NIS: '20260191',
      NAMA: 'Ahmad Fauzi Rahman',
      RFID: 'E2809901',
      KELAS: 'Kelas 1A',
      'JENIS KELAMIN': 'L',
      'LINK FOTO / GOOGLE DRIVE': 'https://drive.google.com/file/d/1ExamplePhotoId1/view?usp=sharing',
    },
    {
      NIS: '20260192',
      NAMA: 'Siti Nur Azizah',
      RFID: 'E2809902',
      KELAS: 'Kelas 1A',
      'JENIS KELAMIN': 'P',
      'LINK FOTO / GOOGLE DRIVE': '',
    },
    {
      NIS: '20260193',
      NAMA: 'Muhammad Bintang Pratama',
      RFID: 'E2809903',
      KELAS: 'Kelas 1B',
      'JENIS KELAMIN': 'L',
      'LINK FOTO / GOOGLE DRIVE': '',
    },
  ];

  const ws = XLSX.utils.json_to_sheet(sampleData);

  // Styling / column widths
  ws['!cols'] = [
    { wch: 14 }, // NIS
    { wch: 32 }, // NAMA
    { wch: 16 }, // RFID
    { wch: 14 }, // KELAS
    { wch: 16 }, // JENIS KELAMIN
    { wch: 40 }, // LINK FOTO / GOOGLE DRIVE
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Template Siswa');

  XLSX.writeFile(wb, 'Template_Data_Siswa_MI_Rowosari.xlsx');
}

/**
 * Parses and validates student import Excel file
 */
export async function parseAndValidateStudentExcel(
  file: File,
  existingStudents: Student[],
  validClassNames: string[]
): Promise<ImportPreviewResult> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = (e) => {
      try {
        const data = new Uint8Array(e.target?.result as ArrayBuffer);
        const workbook = XLSX.read(data, { type: 'array' });

        const firstSheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[firstSheetName];

        // Parse raw rows
        const rawJson: any[] = XLSX.utils.sheet_to_json(worksheet, { defval: '' });

        if (!rawJson || rawJson.length === 0) {
          resolve({
            totalRows: 0,
            validRows: [],
            errorRows: [
              {
                row: 1,
                message: 'File Excel kosong atau tidak memiliki data pada sheet pertama.',
              },
            ],
            duplicateCount: 0,
          });
          return;
        }

        const validRows: Omit<Student, 'id' | 'createdAt'>[] = [];
        const errorRows: ImportValidationError[] = [];
        let duplicateCount = 0;

        const seenNisInFile = new Set<string>();
        const seenRfidInFile = new Set<string>();

        // Set of existing DB values for quick duplicate checking
        const existingNisMap = new Map<string, string>(); // nis -> studentName
        const existingRfidMap = new Map<string, string>(); // rfid -> studentName

        existingStudents.forEach((s) => {
          if (s.nis) existingNisMap.set(s.nis.trim().toLowerCase(), s.name);
          if (s.rfidUid) existingRfidMap.set(s.rfidUid.trim().toUpperCase(), s.name);
        });

        // Loop over each row in the Excel sheet
        rawJson.forEach((row, idx) => {
          const rowNumber = idx + 2; // Excel header is row 1, data starts at row 2

          // Normalize keys (handle case-insensitive and spacing)
          const getVal = (possibleKeys: string[]) => {
            for (const key of Object.keys(row)) {
              const cleanKey = key.trim().toLowerCase();
              if (possibleKeys.some((pk) => cleanKey === pk.toLowerCase())) {
                return String(row[key]).trim();
              }
            }
            return '';
          };

          const rawNis = getVal(['nis', 'nomor induk', 'no induk']);
          const rawName = getVal(['nama', 'nama siswa', 'nama lengkap']);
          const rawRfid = getVal(['rfid', 'rfid uid', 'uid', 'no rfid', 'kartu rfid']);
          const rawKelas = getVal(['kelas', 'class', 'rombel']);
          const rawGender = getVal(['jenis kelamin', 'jk', 'gender', 'l/p']);
          const rawPhoto = getVal(['link foto', 'foto', 'google drive', 'drive', 'foto url', 'photo', 'photo url']);

          // 1. Check required NIS
          if (!rawNis) {
            errorRows.push({
              row: rowNumber,
              message: `Baris ${rowNumber}: NIS tidak boleh kosong.`,
            });
            return;
          }

          // 2. Check required NAMA
          if (!rawName) {
            errorRows.push({
              row: rowNumber,
              nis: rawNis,
              message: `Baris ${rowNumber}: Nama siswa tidak boleh kosong.`,
            });
            return;
          }

          // 3. Check required RFID
          if (!rawRfid) {
            errorRows.push({
              row: rowNumber,
              nis: rawNis,
              name: rawName,
              message: `Baris ${rowNumber}: No RFID tidak boleh kosong.`,
            });
            return;
          }

          // 4. Validate and normalize KELAS
          let matchedClass = '';
          const normalizedInputClass = rawKelas.toLowerCase().replace(/\s+/g, '');
          
          for (const vc of validClassNames) {
            const normalizedValidClass = vc.toLowerCase().replace(/\s+/g, '');
            if (
              normalizedInputClass === normalizedValidClass ||
              normalizedInputClass === normalizedValidClass.replace('kelas', '') ||
              `kelas${normalizedInputClass}` === normalizedValidClass
            ) {
              matchedClass = vc;
              break;
            }
          }

          if (!matchedClass) {
            errorRows.push({
              row: rowNumber,
              nis: rawNis,
              name: rawName,
              className: rawKelas,
              message: `Baris ${rowNumber}: Kelas '${rawKelas || '(kosong)'}' tidak valid. Pilihan: ${validClassNames.join(', ')}.`,
            });
            return;
          }

          // 5. Validate and normalize JENIS KELAMIN
          let normalizedGender: 'L' | 'P' = 'L';
          const genderLower = rawGender.toLowerCase().trim();
          if (genderLower === 'l' || genderLower === 'laki-laki' || genderLower === 'laki' || genderLower === 'pria') {
            normalizedGender = 'L';
          } else if (genderLower === 'p' || genderLower === 'perempuan' || genderLower === 'wanita') {
            normalizedGender = 'P';
          } else if (rawGender === '') {
            normalizedGender = 'L'; // default
          } else {
            errorRows.push({
              row: rowNumber,
              nis: rawNis,
              name: rawName,
              gender: rawGender,
              message: `Baris ${rowNumber}: Jenis kelamin '${rawGender}' tidak valid (harus L atau P).`,
            });
            return;
          }

          // 6. Check Duplicate NIS in file
          const cleanNisLower = rawNis.toLowerCase();
          if (seenNisInFile.has(cleanNisLower)) {
            duplicateCount++;
            errorRows.push({
              row: rowNumber,
              nis: rawNis,
              name: rawName,
              message: `Baris ${rowNumber}: NIS '${rawNis}' duplikat di dalam file Excel.`,
            });
            return;
          }

          // 7. Check Duplicate RFID in file
          const cleanRfidUpper = rawRfid.toUpperCase();
          if (seenRfidInFile.has(cleanRfidUpper)) {
            duplicateCount++;
            errorRows.push({
              row: rowNumber,
              nis: rawNis,
              rfidUid: rawRfid,
              name: rawName,
              message: `Baris ${rowNumber}: RFID '${rawRfid}' duplikat di dalam file Excel.`,
            });
            return;
          }

          // 8. Check Duplicate NIS in existing database
          if (existingNisMap.has(cleanNisLower)) {
            duplicateCount++;
            errorRows.push({
              row: rowNumber,
              nis: rawNis,
              name: rawName,
              message: `Baris ${rowNumber}: NIS '${rawNis}' sudah digunakan oleh siswa '${existingNisMap.get(cleanNisLower)}'.`,
            });
            return;
          }

          // 9. Check Duplicate RFID in existing database
          if (existingRfidMap.has(cleanRfidUpper)) {
            duplicateCount++;
            errorRows.push({
              row: rowNumber,
              nis: rawNis,
              rfidUid: rawRfid,
              name: rawName,
              message: `Baris ${rowNumber}: RFID '${rawRfid}' sudah digunakan oleh siswa '${existingRfidMap.get(cleanRfidUpper)}'.`,
            });
            return;
          }

          // Mark as seen in this file
          seenNisInFile.add(cleanNisLower);
          seenRfidInFile.add(cleanRfidUpper);

          // All good -> push to valid rows
          const finalPhoto = rawPhoto
            ? convertGoogleDriveUrl(rawPhoto)
            : `https://api.dicebear.com/7.x/bottts/svg?seed=${rawNis}`;

          validRows.push({
            nis: rawNis,
            name: rawName,
            rfidUid: cleanRfidUpper,
            className: matchedClass,
            gender: normalizedGender,
            parentName: getVal(['nama orang tua', 'wali', 'orang tua']) || `Wali dari ${rawName}`,
            parentPhone: getVal(['no hp', 'telepon', 'whatsapp', 'no telepon']) || '081234567890',
            address: getVal(['alamat', 'desa', 'kelurahan']) || 'Rowosari, Kendal',
            photoUrl: finalPhoto,
            status: 'aktif',
          });
        });

        resolve({
          totalRows: rawJson.length,
          validRows,
          errorRows,
          duplicateCount,
        });
      } catch (err: any) {
        reject(err);
      }
    };

    reader.onerror = (err) => reject(err);
    reader.readAsArrayBuffer(file);
  });
}

export type StudentExcelSortMode = 'class_az' | 'name_az' | 'name_za';
export type StudentExcelSheetMode = 'combined' | 'per_class' | 'per_alphabet';

export interface ExportStudentsExcelOptions {
  students: Student[];
  classes: ClassRoom[];
  teachers: Teacher[];
  settings: SchoolSettings;
  filterLabel?: string;
  classFilter?: string;
  sortMode?: StudentExcelSortMode;
  alphabetFilter?: string; // 'all' | 'A'..'Z' | 'A-F' | 'G-L' | 'M-R' | 'S-Z'
  sheetMode?: StudentExcelSheetMode;
}

export function matchesAlphabetFilter(name: string, alphabetFilter: string = 'all'): boolean {
  if (!alphabetFilter || alphabetFilter === 'all') return true;
  const firstChar = (name || '').trim().charAt(0).toUpperCase();
  if (!firstChar) return false;

  if (alphabetFilter.includes('-') && alphabetFilter.length === 3) {
    const [start, end] = alphabetFilter.split('-');
    return firstChar >= start.toUpperCase() && firstChar <= end.toUpperCase();
  }

  return firstChar === alphabetFilter.toUpperCase();
}

function sortStudentsForExcel(students: Student[], sortMode: StudentExcelSortMode): Student[] {
  return [...students].sort((a, b) => {
    const nameA = (a.name || '').trim();
    const nameB = (b.name || '').trim();
    if (sortMode === 'name_az') {
      return nameA.localeCompare(nameB, 'id');
    }
    if (sortMode === 'name_za') {
      return nameB.localeCompare(nameA, 'id');
    }
    // Default: class_az
    const classCmp = (a.className || '').localeCompare(b.className || '', 'id', {
      numeric: true,
    });
    if (classCmp !== 0) return classCmp;
    return nameA.localeCompare(nameB, 'id');
  });
}

function sanitizeSheetName(raw: string, usedNames: Set<string>): string {
  const cleaned = (raw || 'Sheet')
    .replace(/[\\/*?:[\]]/g, '')
    .trim()
    .slice(0, 31) || 'Sheet';
  let candidate = cleaned;
  let counter = 2;
  while (usedNames.has(candidate.toLowerCase())) {
    const suffix = ` (${counter})`;
    candidate = `${cleaned.slice(0, 31 - suffix.length)}${suffix}`;
    counter++;
  }
  usedNames.add(candidate.toLowerCase());
  return candidate;
}

function buildStudentTableWorksheet({
  rows,
  settings,
  schoolName,
  academicYear,
  todayFormatted,
  title,
  subMeta,
}: {
  rows: Student[];
  settings: SchoolSettings;
  schoolName: string;
  academicYear: string;
  todayFormatted: string;
  title: string;
  subMeta: string;
}): XLSX.WorkSheet {
  const maleCount = rows.filter((s) => s.gender === 'L').length;
  const femaleCount = rows.filter((s) => s.gender === 'P').length;
  const activeCount = rows.filter((s) => s.status === 'aktif').length;
  const inactiveCount = rows.length - activeCount;

  const headerRows: (string | number)[][] = [
    ['LEMBAGA PENDIDIKAN MA’ARIF NU'],
    [`"${schoolName}"`],
    [`NSM: ${settings.nsm || '111233250075'} | NPSN: ${settings.npsn || '60713227'}`],
    [
      `Alamat: ${
        settings.address || 'Jl. Masjid Adiloko, No.03, Rt.04/Rw.04, Rowosari, Limpung, Batang'
      }`,
    ],
    [],
    [title],
    [`Tahun Ajaran: ${academicYear} | ${subMeta} | Dicetak: ${todayFormatted}`],
    [
      `Total: ${rows.length} Siswa | Laki-laki (L): ${maleCount} | Perempuan (P): ${femaleCount} | Aktif: ${activeCount}` +
        (inactiveCount > 0 ? ` | Nonaktif: ${inactiveCount}` : ''),
    ],
    [],
  ];

  const tableColumns = [
    'No',
    'NIS',
    'NISN',
    'Nama Lengkap Siswa',
    'Kelas / Rombel',
    'L/P',
    'No. RFID',
    'Nama Orang Tua / Wali',
    'No. HP / WA',
    'Alamat',
    'Status',
  ];

  const tableRows: (string | number)[][] = rows.map((s, idx) => [
    idx + 1,
    s.nis || '-',
    s.nisn || '-',
    s.name || '-',
    s.className || '-',
    s.gender === 'P' ? 'P' : 'L',
    s.rfidUid || '-',
    s.parentName || '-',
    s.parentPhone || '-',
    s.address || '-',
    s.status === 'nonaktif' ? 'NONAKTIF' : 'AKTIF',
  ]);

  const summaryFooterRow: (string | number)[] = [
    '',
    'TOTAL',
    '',
    `${rows.length} Siswa (L: ${maleCount}, P: ${femaleCount})`,
    '',
    '',
    '',
    '',
    '',
    '',
    `${activeCount} Aktif`,
  ];

  const ws = XLSX.utils.aoa_to_sheet([
    ...headerRows,
    tableColumns,
    ...tableRows,
    [],
    summaryFooterRow,
  ]);

  ws['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 10 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: 10 } },
    { s: { r: 2, c: 0 }, e: { r: 2, c: 10 } },
    { s: { r: 3, c: 0 }, e: { r: 3, c: 10 } },
    { s: { r: 5, c: 0 }, e: { r: 5, c: 10 } },
    { s: { r: 6, c: 0 }, e: { r: 6, c: 10 } },
    { s: { r: 7, c: 0 }, e: { r: 7, c: 10 } },
  ];

  ws['!cols'] = [
    { wch: 5 }, // No
    { wch: 14 }, // NIS
    { wch: 14 }, // NISN
    { wch: 32 }, // Nama Lengkap Siswa
    { wch: 15 }, // Kelas / Rombel
    { wch: 6 }, // L/P
    { wch: 16 }, // No. RFID
    { wch: 24 }, // Nama Orang Tua / Wali
    { wch: 16 }, // No. HP / WA
    { wch: 28 }, // Alamat
    { wch: 11 }, // Status
  ];

  return ws;
}

/**
 * Exports student list to a formatted Excel (.xlsx) workbook supporting class & alphabet filtering,
 * alphabetical sorting, and multi-sheet grouping by class or alphabet.
 */
export function exportStudentsToExcel({
  students,
  classes,
  teachers,
  settings,
  filterLabel = 'Semua Kelas',
  classFilter = 'all',
  sortMode = 'class_az',
  alphabetFilter = 'all',
  sheetMode = 'combined',
}: ExportStudentsExcelOptions): string {
  const filteredByAlphabet = students.filter((s) =>
    matchesAlphabetFilter(s.name, alphabetFilter)
  );
  const sortedStudents = sortStudentsForExcel(filteredByAlphabet, sortMode);

  const schoolName = (settings.schoolName || 'MI ISLAMIYAH ROWOSARI').toUpperCase();
  const academicYear = settings.activeAcademicYear || classes[0]?.academicYear || '2026/2027';

  const findWaliKelas = (className: string) => {
    const clsObj = classes.find((c) => c.name === className);
    return clsObj
      ? teachers.find((t) => t.id === clsObj.homeroomTeacherId) ||
          teachers.find((t) => t.assignedClass === clsObj.name)
      : teachers.find((t) => t.assignedClass === className);
  };

  const singleClassTeacher =
    classFilter && classFilter !== 'all' ? findWaliKelas(classFilter) : undefined;

  const todayFormatted = new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date());

  const sortLabel =
    sortMode === 'name_az'
      ? 'Urut Abjad A-Z'
      : sortMode === 'name_za'
      ? 'Urut Abjad Z-A'
      : 'Urut Kelas & Abjad A-Z';
  const abjadLabel =
    alphabetFilter && alphabetFilter !== 'all' ? ` | Abjad: ${alphabetFilter}` : '';

  const titleSuffix =
    classFilter && classFilter !== 'all' ? ` - ${classFilter.toUpperCase()}` : '';
  const abjadTitleSuffix =
    alphabetFilter && alphabetFilter !== 'all' ? ` (ABJAD ${alphabetFilter.toUpperCase()})` : '';

  const mainWs = buildStudentTableWorksheet({
    rows: sortedStudents,
    settings,
    schoolName,
    academicYear,
    todayFormatted,
    title: `DAFTAR DATA SISWA${titleSuffix}${abjadTitleSuffix}`,
    subMeta:
      `Filter: ${filterLabel}${abjadLabel} | ${sortLabel}` +
      (singleClassTeacher ? ` | Wali Kelas: ${singleClassTeacher.name}` : ''),
  });

  const wb = XLSX.utils.book_new();
  const usedSheetNames = new Set<string>();

  const defaultSheetRaw =
    classFilter && classFilter !== 'all' && sheetMode === 'combined'
      ? classFilter
      : sheetMode === 'per_class' || sheetMode === 'per_alphabet'
      ? 'Semua Siswa'
      : 'Data Siswa';
  XLSX.utils.book_append_sheet(wb, mainWs, sanitizeSheetName(defaultSheetRaw, usedSheetNames));

  // Sheet mode: per_class -> 1 sheet per class (sorted by selected sortMode)
  if (sheetMode === 'per_class') {
    const classOrder = classes.map((c) => c.name);
    const presentClasses = Array.from(
      new Set(sortedStudents.map((s) => s.className).filter(Boolean))
    ).sort((a, b) => {
      const idxA = classOrder.indexOf(a);
      const idxB = classOrder.indexOf(b);
      if (idxA !== -1 && idxB !== -1) return idxA - idxB;
      if (idxA !== -1) return -1;
      if (idxB !== -1) return 1;
      return a.localeCompare(b, 'id', { numeric: true });
    });

    presentClasses.forEach((clsName) => {
      const clsStudents = sortStudentsForExcel(
        sortedStudents.filter((s) => s.className === clsName),
        sortMode === 'name_za' ? 'name_za' : 'name_az'
      );
      if (clsStudents.length === 0) return;

      const wali = findWaliKelas(clsName);
      const clsWs = buildStudentTableWorksheet({
        rows: clsStudents,
        settings,
        schoolName,
        academicYear,
        todayFormatted,
        title: `DAFTAR DATA SISWA - ${clsName.toUpperCase()}${abjadTitleSuffix}`,
        subMeta:
          `Kelas: ${clsName}${abjadLabel} | ${sortMode === 'name_za' ? 'Urut Z-A' : 'Urut A-Z'}` +
          (wali ? ` | Wali Kelas: ${wali.name}` : ''),
      });
      XLSX.utils.book_append_sheet(wb, clsWs, sanitizeSheetName(clsName, usedSheetNames));
    });
  }

  // Sheet mode: per_alphabet -> Summary "Rekap Per Abjad" + 1 sheet per active starting letter
  if (sheetMode === 'per_alphabet') {
    const letterGroups = new Map<string, Student[]>();
    sortedStudents.forEach((s) => {
      const ch = (s.name || '').trim().charAt(0).toUpperCase();
      const letter = /[A-Z]/.test(ch) ? ch : '#';
      const existing = letterGroups.get(letter) || [];
      existing.push(s);
      letterGroups.set(letter, existing);
    });

    const letters = Array.from(letterGroups.keys()).sort((a, b) =>
      sortMode === 'name_za' ? b.localeCompare(a, 'id') : a.localeCompare(b, 'id')
    );

    // Rekap Per Abjad sheet
    const abjadHeader: (string | number)[][] = [
      [`REKAPITULASI DATA SISWA PER ABJAD - ${schoolName}`],
      [`Tahun Ajaran: ${academicYear} | Filter: ${filterLabel}${abjadLabel} | Dicetak: ${todayFormatted}`],
      [],
      ['No', 'Abjad Awal Nama', 'Laki-laki (L)', 'Perempuan (P)', 'Total Siswa', 'Siswa Aktif'],
    ];
    let grandL = 0;
    let grandP = 0;
    let grandTotal = 0;
    let grandAktif = 0;
    const abjadRows = letters.map((letter, idx) => {
      const group = letterGroups.get(letter) || [];
      const l = group.filter((s) => s.gender === 'L').length;
      const p = group.filter((s) => s.gender === 'P').length;
      const aktif = group.filter((s) => s.status === 'aktif').length;
      grandL += l;
      grandP += p;
      grandTotal += group.length;
      grandAktif += aktif;
      return [idx + 1, `Huruf ${letter}`, l, p, group.length, aktif];
    });
    const abjadGrandRow = ['', 'TOTAL KESELURUHAN', grandL, grandP, grandTotal, grandAktif];
    const abjadSummaryWs = XLSX.utils.aoa_to_sheet([
      ...abjadHeader,
      ...abjadRows,
      [],
      abjadGrandRow,
    ]);
    abjadSummaryWs['!merges'] = [
      { s: { r: 0, c: 0 }, e: { r: 0, c: 5 } },
      { s: { r: 1, c: 0 }, e: { r: 1, c: 5 } },
    ];
    abjadSummaryWs['!cols'] = [
      { wch: 6 },
      { wch: 18 },
      { wch: 14 },
      { wch: 14 },
      { wch: 14 },
      { wch: 14 },
    ];
    XLSX.utils.book_append_sheet(
      wb,
      abjadSummaryWs,
      sanitizeSheetName('Rekap Per Abjad', usedSheetNames)
    );

    // Individual sheets per starting letter
    letters.forEach((letter) => {
      const group = sortStudentsForExcel(
        letterGroups.get(letter) || [],
        sortMode === 'name_za' ? 'name_za' : 'name_az'
      );
      if (group.length === 0) return;
      const letterWs = buildStudentTableWorksheet({
        rows: group,
        settings,
        schoolName,
        academicYear,
        todayFormatted,
        title: `DAFTAR DATA SISWA - ABJAD "${letter}"${titleSuffix}`,
        subMeta: `Huruf Awal Nama: ${letter} | Filter: ${filterLabel} | ${sortLabel}`,
      });
      XLSX.utils.book_append_sheet(
        wb,
        letterWs,
        sanitizeSheetName(`Abjad ${letter}`, usedSheetNames)
      );
    });
  }

  // Add "Rekap Per Kelas" sheet when exporting multiple classes or all classes
  const representedClassNames = Array.from(
    new Set(sortedStudents.map((s) => s.className).filter(Boolean))
  );
  if ((classFilter === 'all' || representedClassNames.length > 1) && classes.length > 0) {
    const classNamesToSummarize =
      classFilter === 'all'
        ? classes
        : classes.filter((c) => representedClassNames.includes(c.name));

    const summaryHeaderRows: (string | number)[][] = [
      [`REKAPITULASI DATA SISWA PER ROMBEL - ${schoolName}`],
      [`Tahun Ajaran: ${academicYear}${abjadLabel} | Dicetak: ${todayFormatted}`],
      [],
      [
        'No',
        'Kelas / Rombel',
        'Tingkat',
        'Wali Kelas',
        'Laki-laki (L)',
        'Perempuan (P)',
        'Total Siswa',
        'Aktif',
        'Tahun Ajaran',
      ],
    ];

    let totalL = 0;
    let totalP = 0;
    let totalAll = 0;
    let totalAktif = 0;

    const summaryBodyRows = classNamesToSummarize.map((cls, idx) => {
      const clsStudents = sortedStudents.filter((s) => s.className === cls.name);
      const l = clsStudents.filter((s) => s.gender === 'L').length;
      const p = clsStudents.filter((s) => s.gender === 'P').length;
      const aktif = clsStudents.filter((s) => s.status === 'aktif').length;
      const wali = findWaliKelas(cls.name);

      totalL += l;
      totalP += p;
      totalAll += clsStudents.length;
      totalAktif += aktif;

      return [
        idx + 1,
        cls.name,
        cls.grade,
        wali ? wali.name : 'Belum Ditentukan',
        l,
        p,
        clsStudents.length,
        aktif,
        cls.academicYear || academicYear,
      ];
    });

    const summaryGrandRow = [
      '',
      'TOTAL KESELURUHAN',
      '',
      `${classNamesToSummarize.length} Rombel`,
      totalL,
      totalP,
      totalAll,
      totalAktif,
      '',
    ];

    const summaryWs = XLSX.utils.aoa_to_sheet([
      ...summaryHeaderRows,
      ...summaryBodyRows,
      [],
      summaryGrandRow,
    ]);
    summaryWs['!merges'] = [
      { s: { r: 0, c: 0 }, e: { r: 0, c: 8 } },
      { s: { r: 1, c: 0 }, e: { r: 1, c: 8 } },
    ];
    summaryWs['!cols'] = [
      { wch: 5 },
      { wch: 16 },
      { wch: 9 },
      { wch: 28 },
      { wch: 14 },
      { wch: 14 },
      { wch: 12 },
      { wch: 10 },
      { wch: 15 },
    ];

    XLSX.utils.book_append_sheet(
      wb,
      summaryWs,
      sanitizeSheetName('Rekap Per Kelas', usedSheetNames)
    );
  }

  const cleanDate = new Date().toISOString().slice(0, 10);
  const safeScope = (classFilter && classFilter !== 'all' ? classFilter : filterLabel || 'Semua_Kelas')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  const abjadSlug =
    alphabetFilter && alphabetFilter !== 'all' ? `_Abjad_${alphabetFilter.replace(/[^A-Z0-9]/g, '')}` : '';
  const modeSlug =
    sheetMode === 'per_class'
      ? '_PerKelas'
      : sheetMode === 'per_alphabet'
      ? '_PerAbjad'
      : '';
  const fileName = `Data_Siswa_MI_Islamiyah_Rowosari_${safeScope}${abjadSlug}${modeSlug}_${cleanDate}.xlsx`;

  XLSX.writeFile(wb, fileName);
  return fileName;
}
