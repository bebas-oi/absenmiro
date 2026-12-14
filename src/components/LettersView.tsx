import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Mail,
  Plus,
  Printer,
  Download,
  Copy,
  Trash2,
  Search,
  RotateCcw,
  Bold,
  FileText,
  Sparkles,
  Hash,
  Upload,
  Edit3,
  Stamp,
  PenTool,
  Move,
  Save,
  Archive,
  FileImage,
  Inbox,
  Send,
  CheckCircle2,
} from 'lucide-react';
import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import { useApp } from '../context/AppContext';
import {
  LetterAgendaConfig,
  LetterAgendaEntry,
  LetterCategory,
  SchoolLetter,
  SharedSchoolAssets,
} from '../types';
import {
  batchSaveCloudLetters,
  deleteCloudLetter,
  deleteCloudLetterAgenda,
  saveCloudLetter,
  saveCloudLetterAgenda,
  saveCloudLetterAgendaConfig,
  saveCloudSchoolAssets,
  seedArchivedKeluarAgenda2026Once,
  subscribeCloudLetterAgenda,
  subscribeCloudLetterAgendaConfig,
  subscribeCloudLetters,
  subscribeCloudSchoolAssets,
} from '../services/firestoreService';
import {
  compressDataUrlForCloud,
  compressStampOrSignatureFile,
} from '../utils/imageCompression';
import { showConfirmDialog, showSuccessToast, showWarningToast } from '../utils/alerts';
import { printHtmlDocument } from '../utils/printUtils';
import {
  LetterAgendaSection,
  buildNextAgendaNumber,
  createDefaultAgendaConfig,
} from './LetterAgendaSection';

const MI_LOGO_PATH = '/assets/aistudio/Logo_MI_Rowosari_2_b88f498f.png';

const DEFAULT_STAMP_X = -52;
const DEFAULT_STAMP_Y = -20;
const DEFAULT_STAMP_SIZE = 112;
const DEFAULT_SIGN_X = 12;
const DEFAULT_SIGN_Y = 2;
const DEFAULT_SIGN_SCALE = 100;

// 96 DPI physical paper dimensions (1 mm ≈ 3.7795 px, 1.5 cm = 15 mm ≈ 57 px)
const PAPER_SPEC = {
  A4: {
    widthMm: 210,
    heightMm: 297,
    widthPx: 794,
    heightPx: 1123,
    padTopPx: 57,
    padSidePx: 57,
  },
  F4: {
    widthMm: 215,
    heightMm: 330,
    widthPx: 813,
    heightPx: 1247,
    padTopPx: 57,
    padSidePx: 57,
  },
} as const;

const ROMAN_MONTHS = [
  'I',
  'II',
  'III',
  'IV',
  'V',
  'VI',
  'VII',
  'VIII',
  'IX',
  'X',
  'XI',
  'XII',
];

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

function formatDateIndonesian(dateStr: string): string {
  if (!dateStr) return '-';
  try {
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
        return `${day} ${months[month]} ${year}`;
      }
    }
    return new Date(dateStr).toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  } catch {
    return dateStr;
  }
}

function getRomanMonthAndYear(dateStr: string): { roman: string; year: string } {
  const fallbackNow = new Date();
  if (!dateStr) {
    return {
      roman: ROMAN_MONTHS[fallbackNow.getMonth()] || 'I',
      year: String(fallbackNow.getFullYear()),
    };
  }
  const parts = dateStr.split('-');
  if (parts.length === 3) {
    const yr = parts[0];
    const mo = Math.max(1, Math.min(12, Number(parts[1]) || 1));
    return {
      roman: ROMAN_MONTHS[mo - 1] || 'I',
      year: yr,
    };
  }
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) {
    return {
      roman: ROMAN_MONTHS[fallbackNow.getMonth()] || 'I',
      year: String(fallbackNow.getFullYear()),
    };
  }
  return {
    roman: ROMAN_MONTHS[d.getMonth()] || 'I',
    year: String(d.getFullYear()),
  };
}

interface SequenceMeta {
  maxSeq: number;
  padWidth: number;
  orgCode: string;
  latestLetterNumber: string;
}

function extractLetterSequenceMeta(letters: SchoolLetter[]): SequenceMeta {
  let maxSeq = 0;
  let padWidth = 3;
  let orgCode = 'MII.075/LPMNU';
  let latestLetterNumber = '';

  const sortedByUpdated = [...letters].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  if (sortedByUpdated.length > 0) {
    latestLetterNumber = sortedByUpdated[0].letterNumber || '';
  }

  for (const item of letters) {
    const raw = (item.letterNumber || '').trim();
    const match = raw.match(/^(\d+)\s*\/\s*(.+)$/);
    if (match) {
      const seq = parseInt(match[1], 10);
      if (!Number.isNaN(seq) && seq >= maxSeq) {
        maxSeq = seq;
        padWidth = Math.max(3, match[1].length);
        // Extract institution segment before month/year if structured as ORG/ROMAN/YEAR
        const restParts = match[2].split('/');
        if (restParts.length >= 3) {
          orgCode = restParts.slice(0, restParts.length - 2).join('/') || orgCode;
        }
      }
    }
  }

  return { maxSeq, padWidth, orgCode, latestLetterNumber };
}

function buildNextLetterNumber(letters: SchoolLetter[], dateStr: string): string {
  const meta = extractLetterSequenceMeta(letters);
  const nextSeq = meta.maxSeq + 1;
  const padded = String(nextSeq).padStart(meta.padWidth, '0');
  const { roman, year } = getRomanMonthAndYear(dateStr);
  return `${padded}/${meta.orgCode}/${roman}/${year}`;
}

/**
 * Converts **bold text** markers into clean React nodes or HTML
 */
function renderInlineBoldReact(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-bold">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function renderInlineBoldHtml(text: string): string {
  const escaped = escapeHtml(text);
  return escaped.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
}

function buildStampSvgHtml(uid = 'print-stamp', size = DEFAULT_STAMP_SIZE): string {
  return `
    <svg width="${size}" height="${size}" viewBox="0 0 220 220" xmlns="http://www.w3.org/2000/svg" style="display:block;">
      <defs>
        <path id="${uid}-top" d="M 32,110 A 78,78 0 1,1 188,110" />
        <path id="${uid}-bot" d="M 27,112 A 83,83 0 0,0 193,112" />
      </defs>
      <circle cx="110" cy="110" r="98" fill="none" stroke="#1e3a8a" stroke-width="3.2" />
      <circle cx="110" cy="110" r="92" fill="none" stroke="#1e3a8a" stroke-width="1.3" />
      <circle cx="110" cy="110" r="64" fill="none" stroke="#1e3a8a" stroke-width="1.8" />
      <circle cx="110" cy="110" r="60" fill="none" stroke="#1e3a8a" stroke-width="0.9" />
      <text fill="#1e3a8a" font-family="'Century Gothic', Arial, sans-serif" font-size="13.5" font-weight="700" letter-spacing="0.8">
        <textPath href="#${uid}-top" startOffset="50%" text-anchor="middle">LEMBAGA PENDIDIKAN MA'ARIF NU</textPath>
      </text>
      <text fill="#1e3a8a" font-family="'Century Gothic', Arial, sans-serif" font-size="13" font-weight="700" letter-spacing="1.4">
        <textPath href="#${uid}-bot" startOffset="50%" text-anchor="middle">KABUPATEN BATANG</textPath>
      </text>
      <text x="33" y="114" fill="#1e3a8a" font-size="13" text-anchor="middle">★</text>
      <text x="187" y="114" fill="#1e3a8a" font-size="13" text-anchor="middle">★</text>
      <ellipse cx="110" cy="110" rx="22" ry="22" fill="none" stroke="#1e3a8a" stroke-width="1.2" opacity="0.65" />
      <path d="M 62,108 Q 110,80 158,108" fill="none" stroke="#1e3a8a" stroke-width="1.3" opacity="0.7" />
      <path d="M 62,113 Q 110,141 158,113" fill="none" stroke="#1e3a8a" stroke-width="1.3" opacity="0.7" />
      <text x="110" y="76" fill="#1e3a8a" font-size="12" text-anchor="middle">★</text>
      <text x="86" y="84" fill="#1e3a8a" font-size="10" text-anchor="middle">★</text>
      <text x="134" y="84" fill="#1e3a8a" font-size="10" text-anchor="middle">★</text>
      <text x="90" y="143" fill="#1e3a8a" font-size="10" text-anchor="middle">★</text>
      <text x="130" y="143" fill="#1e3a8a" font-size="10" text-anchor="middle">★</text>
      <text x="110" y="149" fill="#1e3a8a" font-size="11" text-anchor="middle">★</text>
      <rect x="44" y="99" width="132" height="22" fill="#ffffff" fill-opacity="0.78" stroke="#1e3a8a" stroke-width="1.6" />
      <text x="110" y="114" fill="#1e3a8a" font-family="'Century Gothic', Arial, sans-serif" font-size="10.2" font-weight="800" text-anchor="middle" letter-spacing="0.4">MI ISLAMIYAH ROWOSARI</text>
    </svg>
  `;
}

function buildSignatureSvgHtml(scale = DEFAULT_SIGN_SCALE): string {
  const w = Math.round((135 * scale) / 100);
  const h = Math.round((56 * scale) / 100);
  return `
    <svg width="${w}" height="${h}" viewBox="0 0 220 95" xmlns="http://www.w3.org/2000/svg" style="display:block;">
      <path d="M 22,58 C 32,34 45,22 50,36 C 54,48 34,62 28,58 C 24,55 44,32 58,28 C 66,26 56,52 62,53 C 68,54 78,34 86,32 C 92,31 85,48 92,48 C 98,48 104,35 110,36 C 114,37 112,50 118,48 C 126,45 138,14 148,14 C 156,14 134,76 126,84 C 122,88 130,68 142,52 C 152,39 168,38 176,42 C 184,46 172,54 168,49 C 165,45 182,36 202,38" fill="none" stroke="#0f172a" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" />
      <path d="M 74,18 Q 84,12 94,18" fill="none" stroke="#0f172a" stroke-width="2.4" stroke-linecap="round" />
    </svg>
  `;
}

const MadrasahStampSvg: React.FC<{ uid: string; size?: number; className?: string }> = ({
  uid,
  size = DEFAULT_STAMP_SIZE,
  className,
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 220 220"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
  >
    <defs>
      <path id={`${uid}-top`} d="M 32,110 A 78,78 0 1,1 188,110" />
      <path id={`${uid}-bot`} d="M 27,112 A 83,83 0 0,0 193,112" />
    </defs>
    <circle cx="110" cy="110" r="98" fill="none" stroke="#1e3a8a" strokeWidth="3.2" />
    <circle cx="110" cy="110" r="92" fill="none" stroke="#1e3a8a" strokeWidth="1.3" />
    <circle cx="110" cy="110" r="64" fill="none" stroke="#1e3a8a" strokeWidth="1.8" />
    <circle cx="110" cy="110" r="60" fill="none" stroke="#1e3a8a" strokeWidth="0.9" />
    <text
      fill="#1e3a8a"
      fontFamily="'Century Gothic', Arial, sans-serif"
      fontSize="13.5"
      fontWeight="700"
      letterSpacing="0.8"
    >
      <textPath href={`#${uid}-top`} startOffset="50%" textAnchor="middle">
        LEMBAGA PENDIDIKAN MA&apos;ARIF NU
      </textPath>
    </text>
    <text
      fill="#1e3a8a"
      fontFamily="'Century Gothic', Arial, sans-serif"
      fontSize="13"
      fontWeight="700"
      letterSpacing="1.4"
    >
      <textPath href={`#${uid}-bot`} startOffset="50%" textAnchor="middle">
        KABUPATEN BATANG
      </textPath>
    </text>
    <text x="33" y="114" fill="#1e3a8a" fontSize="13" textAnchor="middle">
      ★
    </text>
    <text x="187" y="114" fill="#1e3a8a" fontSize="13" textAnchor="middle">
      ★
    </text>
    <ellipse cx="110" cy="110" rx="22" ry="22" fill="none" stroke="#1e3a8a" strokeWidth="1.2" opacity="0.65" />
    <path d="M 62,108 Q 110,80 158,108" fill="none" stroke="#1e3a8a" strokeWidth="1.3" opacity="0.7" />
    <path d="M 62,113 Q 110,141 158,113" fill="none" stroke="#1e3a8a" strokeWidth="1.3" opacity="0.7" />
    <text x="110" y="76" fill="#1e3a8a" fontSize="12" textAnchor="middle">
      ★
    </text>
    <text x="86" y="84" fill="#1e3a8a" fontSize="10" textAnchor="middle">
      ★
    </text>
    <text x="134" y="84" fill="#1e3a8a" fontSize="10" textAnchor="middle">
      ★
    </text>
    <text x="90" y="143" fill="#1e3a8a" fontSize="10" textAnchor="middle">
      ★
    </text>
    <text x="130" y="143" fill="#1e3a8a" fontSize="10" textAnchor="middle">
      ★
    </text>
    <text x="110" y="149" fill="#1e3a8a" fontSize="11" textAnchor="middle">
      ★
    </text>
    <rect
      x="44"
      y="99"
      width="132"
      height="22"
      fill="#ffffff"
      fillOpacity="0.78"
      stroke="#1e3a8a"
      strokeWidth="1.6"
    />
    <text
      x="110"
      y="114"
      fill="#1e3a8a"
      fontFamily="'Century Gothic', Arial, sans-serif"
      fontSize="10.2"
      fontWeight="800"
      textAnchor="middle"
      letterSpacing="0.4"
    >
      MI ISLAMIYAH ROWOSARI
    </text>
  </svg>
);

const MadrasahSignatureSvg: React.FC<{ scale?: number; className?: string }> = ({
  scale = DEFAULT_SIGN_SCALE,
  className,
}) => (
  <svg
    width={Math.round((135 * scale) / 100)}
    height={Math.round((56 * scale) / 100)}
    viewBox="0 0 220 95"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
  >
    <path
      d="M 22,58 C 32,34 45,22 50,36 C 54,48 34,62 28,58 C 24,55 44,32 58,28 C 66,26 56,52 62,53 C 68,54 78,34 86,32 C 92,31 85,48 92,48 C 98,48 104,35 110,36 C 114,37 112,50 118,48 C 126,45 138,14 148,14 C 156,14 134,76 126,84 C 122,88 130,68 142,52 C 152,39 168,38 176,42 C 184,46 172,54 168,49 C 165,45 182,36 202,38"
      fill="none"
      stroke="#0f172a"
      strokeWidth="3"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M 74,18 Q 84,12 94,18"
      fill="none"
      stroke="#0f172a"
      strokeWidth="2.4"
      strokeLinecap="round"
    />
  </svg>
);

function createInitialSampleLetter(
  academicYear: string,
  headmasterName?: string,
  headmasterNip?: string
): SchoolLetter {
  return {
    id: 'letter-sample-048',
    academicYear,
    category: 'pemberitahuan',
    showTopMaarifLine: false,
    kopLine1: 'LEMBAGA PENDIDIKAN MA’ARIF NU',
    kopTitle: '“MI ISLAMIYAH ROWOSARI”',
    kopSubTitle: 'BADAN HUKUM PERKUMPULAN NAHDLATUL ULAMA',
    kopSkLine:
      'SK MENKUMHAM NO. AHU-119.AH.01.08 TAHUN 2013 | Status : Terakreditasi B, NSM : 111233250075, NPSN : 60713227',
    kopEmailLine: 'miirowosari@yahoo.co.id / miirowosari@gmail.com',
    kopAddressLine:
      'Alamat : Jl. Masjid Adiloko, No.03, Rt.04/Rw.04, Rowosari, Limpung, Batang',
    letterNumber: '048/MII.075/LPMNU/X/2026',
    attachment: '',
    subject: 'Pemberitahuan',
    recipientLine1: 'Kepada Yth. Bapak/Ibu/Wali Murid',
    recipientLine2: 'MI Islamiyah Rowosari',
    recipientLine3: 'Di - Tempat',
    openingGreeting: "Assalamu'alaikum Warahmatullahi Wabarakatuh.",
    bodyContent:
      "Salam silaturrakhim kami sampaikan, teriring do'a semoga rahmat dan ridho Allah SWT senantiasa menyertai langkah dan aktivitas kita.\n\n" +
      'Berdasarkan surat Edaran Nomor 008/KKG-MI/X/2026 dari KKG MI Kecamatan Limpung **bahwa pada hari Sabtu tanggal 24 Oktober 2026 semua Guru akan mengikuti Kegiatan Workshop Pembuatan Perangkat Pembelajaran Berbasis AI (Artificial Intellegence).**\n\n' +
      'Maka dengan ini kami beritahukan kepada **Bapak/Ibu/Wali Murid MI Islamiyah Rowosari** bahwa :',
    detailRows: [
      { id: 'det-1', label: 'Hari', value: 'Sabtu' },
      { id: 'det-2', label: 'Tanggal', value: '24 Oktober 2026' },
      {
        id: 'det-3',
        label: 'Perihal',
        value: 'Semua Siswa MI Islamiyah Rowosari\nmelakukan kegiatan belajar dirumah (daring)',
      },
    ],
    closingParagraph:
      'Demikian pemberitahuan ini disampaikan.\nAtas perhatiannya kami ucapkan terima kasih.',
    closingMotto: 'Wallahul muwaffiq ilaa aqwamith thariq',
    closingGreeting: "Wassalamu'alaikum Warahmatullahi Wabarakatuh",
    city: 'Rowosari',
    letterDate: '2026-10-23',
    signerTitle: 'Kepala Madrasah',
    signerName: headmasterName || 'Muhamad Mansyur, S.Pd',
    signerNip: headmasterNip || '19810617 200710 1 001',
    showStamp: true,
    showSignature: true,
    stampOffsetX: DEFAULT_STAMP_X,
    stampOffsetY: DEFAULT_STAMP_Y,
    stampSize: DEFAULT_STAMP_SIZE,
    signatureOffsetX: DEFAULT_SIGN_X,
    signatureOffsetY: DEFAULT_SIGN_Y,
    signatureScale: DEFAULT_SIGN_SCALE,
    paperSize: 'A4',
    updatedAt: Date.now(),
  };
}

function createLetterFromTemplate(
  category: LetterCategory,
  academicYear: string,
  nextLetterNumber: string,
  dateStr: string,
  headmasterName?: string,
  headmasterNip?: string
): SchoolLetter {
  const base = createInitialSampleLetter(academicYear, headmasterName, headmasterNip);
  const formattedDate = formatDateIndonesian(dateStr);
  const id = `letter-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

  switch (category) {
    case 'undangan':
      return {
        ...base,
        id,
        category: 'undangan',
        letterNumber: nextLetterNumber,
        letterDate: dateStr,
        subject: 'Undangan Rapat Wali Murid',
        recipientLine1: 'Kepada Yth. Bapak/Ibu/Wali Murid Kelas I - VI',
        recipientLine2: 'MI Islamiyah Rowosari',
        recipientLine3: 'Di - Tempat',
        bodyContent:
          "Salam silaturrakhim kami sampaikan, teriring do'a semoga rahmat dan ridho Allah SWT senantiasa menyertai langkah dan aktivitas kita.\n\n" +
          'Sehubungan dengan akan dilaksanakannya rapat koordinasi program madrasah semester berjalan, kami mengharap kehadiran **Bapak/Ibu/Wali Murid MI Islamiyah Rowosari** besok pada :',
        detailRows: [
          { id: `d1-${id}`, label: 'Hari', value: 'Sabtu' },
          { id: `d2-${id}`, label: 'Tanggal', value: formattedDate },
          { id: `d3-${id}`, label: 'Waktu', value: 'Pukul 08.30 WIB - Selesai' },
          { id: `d4-${id}`, label: 'Tempat', value: 'Aula MI Islamiyah Rowosari' },
          { id: `d5-${id}`, label: 'Acara', value: 'Rapat Koordinasi Program Madrasah & Komite' },
        ],
        closingParagraph:
          'Demikian undangan ini kami sampaikan. Mengingat pentingnya acara tersebut, dimohon hadir tepat pada waktunya.\nAtas perhatian dan kehadirannya kami ucapkan terima kasih.',
        updatedAt: Date.now(),
      };
    case 'surat_tugas':
      return {
        ...base,
        id,
        category: 'surat_tugas',
        letterNumber: nextLetterNumber,
        letterDate: dateStr,
        subject: 'Surat Tugas Mengikuti Kegiatan',
        recipientLine1: 'Kepada Yth. Bapak/Ibu Guru / Pegawai',
        recipientLine2: 'MI Islamiyah Rowosari',
        recipientLine3: 'Di - Tempat',
        bodyContent:
          "Salam silaturrakhim kami sampaikan, teriring do'a semoga rahmat dan ridho Allah SWT senantiasa menyertai langkah dan aktivitas kita.\n\n" +
          'Yang bertanda tangan di bawah ini Kepala MI Islamiyah Rowosari Kecamatan Limpung Kabupaten Batang, menugaskan kepada **Guru / Pegawai MI Islamiyah Rowosari** untuk mengikuti kegiatan sebagaimana rincian berikut :',
        detailRows: [
          { id: `d1-${id}`, label: 'Nama / Jabatan', value: 'Dewan Guru MI Islamiyah Rowosari' },
          { id: `d2-${id}`, label: 'Hari / Tanggal', value: formattedDate },
          { id: `d3-${id}`, label: 'Tempat', value: 'KKG MI Kecamatan Limpung' },
          { id: `d4-${id}`, label: 'Keperluan', value: 'Mengikuti Bimbingan Teknis / Workshop Pendidikan' },
        ],
        closingParagraph:
          'Demikian surat tugas ini dibuat untuk dilaksanakan dengan penuh tanggung jawab serta melaporkan hasilnya setelah selesai bertugas.\nAtas perhatiannya kami ucapkan terima kasih.',
        updatedAt: Date.now(),
      };
    case 'keterangan':
      return {
        ...base,
        id,
        category: 'keterangan',
        letterNumber: nextLetterNumber,
        letterDate: dateStr,
        subject: 'Surat Keterangan Aktif Siswa',
        recipientLine1: 'Kepada Yth. Bapak/Ibu/Instansi Terkait',
        recipientLine2: 'Di - Tempat',
        recipientLine3: '',
        bodyContent:
          "Salam silaturrakhim kami sampaikan, teriring do'a semoga rahmat dan ridho Allah SWT senantiasa menyertai langkah dan aktivitas kita.\n\n" +
          'Yang bertanda tangan di bawah ini Kepala **MI Islamiyah Rowosari** Kecamatan Limpung Kabupaten Batang menerangkan dengan sesungguhnya bahwa :',
        detailRows: [
          { id: `d1-${id}`, label: 'Nama Siswa', value: 'Ahmad Fauzan' },
          { id: `d2-${id}`, label: 'NIS / NISN', value: '20250101 / 0134567890' },
          { id: `d3-${id}`, label: 'Kelas', value: 'Kelas 6A' },
          {
            id: `d4-${id}`,
            label: 'Keterangan',
            value: `Benar-benar tercatat sebagai siswa aktif di MI Islamiyah Rowosari pada Tahun Ajaran ${academicYear}`,
          },
        ],
        closingParagraph:
          'Demikian surat keterangan ini dibuat dengan sebenarnya agar dapat dipergunakan sebagaimana mestinya.\nAtas perhatiannya kami ucapkan terima kasih.',
        updatedAt: Date.now(),
      };
    case 'edaran':
      return {
        ...base,
        id,
        category: 'edaran',
        letterNumber: nextLetterNumber,
        letterDate: dateStr,
        subject: 'Edaran Kegiatan Madrasah',
        recipientLine1: 'Kepada Yth. Bapak/Ibu/Wali Murid',
        recipientLine2: 'MI Islamiyah Rowosari',
        recipientLine3: 'Di - Tempat',
        bodyContent:
          "Salam silaturrakhim kami sampaikan, teriring do'a semoga rahmat dan ridho Allah SWT senantiasa menyertai langkah dan aktivitas kita.\n\n" +
          'Menindaklanjuti kalender pendidikan madrasah Tahun Ajaran ' +
          academicYear +
          ', bersama ini kami beritahukan kepada **seluruh Bapak/Ibu/Wali Murid MI Islamiyah Rowosari** beberapa hal penting sebagai berikut :',
        detailRows: [
          { id: `d1-${id}`, label: 'Tanggal Mulai', value: formattedDate },
          {
            id: `d2-${id}`,
            label: 'Keterangan',
            value: 'Kegiatan belajar mengajar dilaksanakan sesuai jadwal efektif madrasah.',
          },
        ],
        closingParagraph:
          'Demikian edaran ini kami sampaikan untuk menjadi maklum.\nAtas perhatian dan kerjasamanya kami ucapkan terima kasih.',
        updatedAt: Date.now(),
      };
    case 'pemberitahuan':
    default:
      return {
        ...base,
        id,
        category: category === 'lainnya' ? 'lainnya' : 'pemberitahuan',
        letterNumber: nextLetterNumber,
        letterDate: dateStr,
        detailRows: base.detailRows.map((r, i) => ({
          ...r,
          id: `det-${i}-${id}`,
          value: r.label === 'Tanggal' ? formattedDate : r.value,
        })),
        updatedAt: Date.now(),
      };
  }
}

export const LettersView: React.FC = () => {
  const { activeAcademicYear, settings } = useApp();

  const [letters, setLetters] = useState<SchoolLetter[]>(() => [
    createInitialSampleLetter(
      activeAcademicYear,
      settings.headmaster || 'Muhamad Mansyur, S.Pd',
      settings.headmasterNip || '19810617 200710 1 001'
    ),
  ]);
  const [sharedAssets, setSharedAssets] = useState<SharedSchoolAssets | null>(null);
  const [agendaEntries, setAgendaEntries] = useState<LetterAgendaEntry[]>([]);
  const [agendaConfig, setAgendaConfig] = useState<LetterAgendaConfig>(() =>
    createDefaultAgendaConfig(settings.headmaster, settings.headmasterNip)
  );
  const [incomingModalSignal, setIncomingModalSignal] = useState(0);

  const lettersRef = useRef<SchoolLetter[]>(letters);
  lettersRef.current = letters;
  const agendaEntriesRef = useRef<LetterAgendaEntry[]>(agendaEntries);
  agendaEntriesRef.current = agendaEntries;
  const letterSaveTimersRef = useRef<Record<string, number>>({});
  const hasHandledInitialCloudLettersRef = useRef(false);
  const hasTriggeredKeluarSeedRef = useRef(false);

  const [selectedLetterId, setSelectedLetterId] = useState<string>(() => letters[0]?.id || '');
  const [viewModeTab, setViewModeTab] = useState<
    'editor' | 'agenda_masuk' | 'agenda_keluar' | 'archive'
  >('editor');
  const [archiveCategoryFilter, setArchiveCategoryFilter] = useState<'all' | LetterCategory>('all');
  const [archiveShowAllYears, setArchiveShowAllYears] = useState(false);
  const [editorSection, setEditorSection] = useState<'isi' | 'rincian' | 'kop_ttd'>('isi');
  const [searchQuery, setSearchQuery] = useState('');
  const [mobileMode, setMobileMode] = useState<'split' | 'preview'>('split');
  const [draggingTarget, setDraggingTarget] = useState<'stamp' | 'signature' | null>(null);
  const [previewScale, setPreviewScale] = useState(1);
  const [contentFitScale, setContentFitScale] = useState(1);

  const bodyTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const stampInputRef = useRef<HTMLInputElement | null>(null);
  const signInputRef = useRef<HTMLInputElement | null>(null);
  const previewWrapperRef = useRef<HTMLDivElement | null>(null);
  const previewContentRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<{
    target: 'stamp' | 'signature';
    letterId: string;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
    dragScale: number;
  } | null>(null);

  // Sync outgoing letter automatically into Buku Agenda Surat Keluar on Cloud Firestore
  const syncOutgoingLetterToAgenda = async (letter: SchoolLetter) => {
    const safeLetterId = letter.id.replace(/[^a-zA-Z0-9_-]/g, '_');
    const agendaId = `keluar_${safeLetterId}`.slice(0, 160);
    const currentEntries = agendaEntriesRef.current;
    const existing = currentEntries.find(
      (e) => e.id === agendaId || e.sourceLetterId === letter.id
    );
    const outgoingRows = currentEntries.filter((e) => e.direction === 'keluar');
    const recipientText = [letter.recipientLine1, letter.recipientLine2]
      .map((x) => (x || '').replace(/^Kepada\s+Yth\.\s*/i, '').trim())
      .filter(Boolean)
      .join('\n');

    const nextEntry: LetterAgendaEntry = {
      id: existing?.id || agendaId,
      direction: 'keluar',
      academicYear: letter.academicYear || activeAcademicYear,
      agendaNumber: existing?.agendaNumber || buildNextAgendaNumber(outgoingRows),
      agendaDate: letter.letterDate || existing?.agendaDate || new Date().toISOString().split('T')[0],
      senderOrRecipient: recipientText || letter.recipientLine1 || '-',
      letterNumber: letter.letterNumber || '-',
      letterDate: letter.letterDate || '',
      subject: letter.subject || '-',
      disposition: existing?.disposition || CATEGORY_LABELS[letter.category] || 'Surat Keluar',
      notesParaf: existing?.notesParaf || '',
      sourceLetterId: letter.id,
      updatedAt: Date.now(),
    };

    // Skip redundant write if synced fields are identical
    if (
      existing &&
      existing.academicYear === nextEntry.academicYear &&
      existing.agendaDate === nextEntry.agendaDate &&
      existing.senderOrRecipient === nextEntry.senderOrRecipient &&
      existing.letterNumber === nextEntry.letterNumber &&
      existing.letterDate === nextEntry.letterDate &&
      existing.subject === nextEntry.subject
    ) {
      return;
    }

    await saveCloudLetterAgenda(nextEntry);
  };

  const scheduleCloudSaveLetter = (letter: SchoolLetter, delayMs = 450) => {
    const prevTimer = letterSaveTimersRef.current[letter.id];
    if (prevTimer) window.clearTimeout(prevTimer);
    letterSaveTimersRef.current[letter.id] = window.setTimeout(() => {
      delete letterSaveTimersRef.current[letter.id];
      Promise.all([
        saveCloudLetter(letter),
        syncOutgoingLetterToAgenda(letter),
      ]).catch((err) => {
        console.warn('[Letters] Cloud save deferred/failed:', err);
      });
    }, delayMs);
  };

  // Sync letters, shared school Stamp/TTD, and Buku Agenda exclusively from Cloud Firestore server
  useEffect(() => {
    const shrinkLetterImages = async (ltr: SchoolLetter): Promise<SchoolLetter> => {
      const next = { ...ltr };
      if (next.customStampUrl && next.customStampUrl.length > 165000) {
        next.customStampUrl = await compressDataUrlForCloud(next.customStampUrl, {
          maxDim: 300,
          maxChars: 155000,
        });
      }
      if (next.customSignatureUrl && next.customSignatureUrl.length > 165000) {
        next.customSignatureUrl = await compressDataUrlForCloud(next.customSignatureUrl, {
          maxDim: 300,
          maxChars: 155000,
        });
      }
      return next;
    };

    const unsubLetters = subscribeCloudLetters((cloudLetters) => {
      const isInitial = !hasHandledInitialCloudLettersRef.current;
      hasHandledInitialCloudLettersRef.current = true;

      if (cloudLetters.length === 0) {
        if (isInitial) {
          const initialList = lettersRef.current;
          if (initialList.length > 0) {
            Promise.all(initialList.map(shrinkLetterImages))
              .then((safeList) => batchSaveCloudLetters(safeList))
              .catch((err) => console.warn('[Letters] Initial cloud seed warning:', err));
          }
        }
        return;
      }

      setLetters((prev) => {
        const prevMap = new Map<string, SchoolLetter>(prev.map((p) => [p.id, p]));
        return cloudLetters.map((cl) => {
          const local = prevMap.get(cl.id);
          if (local && letterSaveTimersRef.current[cl.id] && (local.updatedAt || 0) > (cl.updatedAt || 0)) {
            return local;
          }
          return cl;
        });
      });
    });

    const unsubAssets = subscribeCloudSchoolAssets((assets) => {
      setSharedAssets(assets);
    });

    const unsubAgenda = subscribeCloudLetterAgenda((entries) => {
      setAgendaEntries(entries);
    });

    const unsubAgendaConfig = subscribeCloudLetterAgendaConfig((cfg) => {
      if (cfg) {
        setAgendaConfig(cfg);
      }
    });

    if (!hasTriggeredKeluarSeedRef.current) {
      hasTriggeredKeluarSeedRef.current = true;
      seedArchivedKeluarAgenda2026Once().catch((err) => {
        console.warn('[Letters] Archived keluar agenda seed warning:', err);
      });
    }

    return () => {
      unsubLetters();
      unsubAssets();
      unsubAgenda();
      unsubAgendaConfig();
      Object.keys(letterSaveTimersRef.current).forEach((id) => {
        window.clearTimeout(letterSaveTimersRef.current[id]);
      });
    };
  }, []);

  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      const drag = dragStateRef.current;
      if (!drag) return;
      const scaleDivisor = drag.dragScale > 0 ? drag.dragScale : 1;
      const dx = Math.round((e.clientX - drag.startClientX) / scaleDivisor);
      const dy = Math.round((e.clientY - drag.startClientY) / scaleDivisor);
      const nextX = Math.max(-260, Math.min(140, drag.origX + dx));
      const nextY = Math.max(-160, Math.min(140, drag.origY + dy));

      setLetters((prev) =>
        prev.map((l) => {
          if (l.id !== drag.letterId) return l;
          if (drag.target === 'stamp') {
            return { ...l, stampOffsetX: nextX, stampOffsetY: nextY, updatedAt: Date.now() };
          }
          return { ...l, signatureOffsetX: nextX, signatureOffsetY: nextY, updatedAt: Date.now() };
        })
      );
    };

    const handlePointerUp = () => {
      if (dragStateRef.current) {
        const dragLetterId = dragStateRef.current.letterId;
        dragStateRef.current = null;
        setDraggingTarget(null);
        const latestLetter = lettersRef.current.find((l) => l.id === dragLetterId);
        if (latestLetter) {
          scheduleCloudSaveLetter(latestLetter, 250);
        }
      }
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, []);

  const startDragOverlay = (
    e: React.PointerEvent,
    target: 'stamp' | 'signature',
    letter: SchoolLetter
  ) => {
    e.preventDefault();
    e.stopPropagation();
    const origX =
      target === 'stamp'
        ? letter.stampOffsetX ?? DEFAULT_STAMP_X
        : letter.signatureOffsetX ?? DEFAULT_SIGN_X;
    const origY =
      target === 'stamp'
        ? letter.stampOffsetY ?? DEFAULT_STAMP_Y
        : letter.signatureOffsetY ?? DEFAULT_SIGN_Y;

    dragStateRef.current = {
      target,
      letterId: letter.id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX,
      origY,
      dragScale: previewScale * contentFitScale,
    };
    setDraggingTarget(target);
  };

  // Keep filtered list for the active academic year
  const yearLetters = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return letters
      .filter((l) => l.academicYear === activeAcademicYear || !l.academicYear)
      .filter((l) => {
        if (!q) return true;
        return (
          l.letterNumber.toLowerCase().includes(q) ||
          l.subject.toLowerCase().includes(q) ||
          l.recipientLine1.toLowerCase().includes(q) ||
          l.bodyContent.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  }, [letters, activeAcademicYear, searchQuery]);

  const outgoingAgendaCount = useMemo(() => {
    const letterIdSet = new Set(letters.map((l) => l.id));
    const standaloneCount = agendaEntries.filter(
      (e) => e.direction === 'keluar' && (!e.sourceLetterId || !letterIdSet.has(e.sourceLetterId))
    ).length;
    return letters.length + standaloneCount;
  }, [letters, agendaEntries]);

  // Archive collection (supports all academic years toggle & category filter)
  const archiveLetters = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return letters
      .filter((l) => archiveShowAllYears || l.academicYear === activeAcademicYear || !l.academicYear)
      .filter((l) => archiveCategoryFilter === 'all' || l.category === archiveCategoryFilter)
      .filter((l) => {
        if (!q) return true;
        return (
          l.letterNumber.toLowerCase().includes(q) ||
          l.subject.toLowerCase().includes(q) ||
          l.recipientLine1.toLowerCase().includes(q) ||
          l.bodyContent.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  }, [letters, archiveShowAllYears, activeAcademicYear, archiveCategoryFilter, searchQuery]);

  // Seed sample if year has no letters yet when switching academic year (only on initial empty)
  const selectedLetter = useMemo(() => {
    return yearLetters.find((l) => l.id === selectedLetterId) || yearLetters[0] || null;
  }, [yearLetters, selectedLetterId]);

  const activePaperSpec = useMemo(() => {
    return selectedLetter?.paperSize === 'F4' ? PAPER_SPEC.F4 : PAPER_SPEC.A4;
  }, [selectedLetter?.paperSize]);

  // Fit full physical A4/F4 page neatly inside right-hand preview container
  useEffect(() => {
    const el = previewWrapperRef.current;
    if (!el) return;
    const updateScale = () => {
      const w = el.clientWidth;
      if (w > 0) {
        const next = Math.min(1, Math.max(0.35, (w - 24) / activePaperSpec.widthPx));
        setPreviewScale(Math.round(next * 1000) / 1000);
      }
    };
    updateScale();
    const ro = new ResizeObserver(updateScale);
    ro.observe(el);
    return () => ro.disconnect();
  }, [activePaperSpec.widthPx, viewModeTab, mobileMode, selectedLetter?.id]);

  // Auto-fit letter content vertically so it never overflows 1 physical page
  useEffect(() => {
    const inner = previewContentRef.current;
    if (!inner) {
      setContentFitScale(1);
      return;
    }
    const maxContentPx = activePaperSpec.heightPx - activePaperSpec.padTopPx * 2;
    const prevTransform = inner.style.transform;
    const prevWidth = inner.style.width;
    inner.style.transform = 'none';
    inner.style.width = '100%';
    const naturalH = inner.scrollHeight;
    inner.style.transform = prevTransform;
    inner.style.width = prevWidth;

    if (naturalH > maxContentPx && naturalH > 0) {
      const nextFit = Math.max(0.68, Math.floor((maxContentPx / naturalH) * 1000) / 1000);
      setContentFitScale(nextFit);
    } else {
      setContentFitScale(1);
    }
  }, [selectedLetter, activePaperSpec, viewModeTab, mobileMode]);

  // Compute global next letter number from all existing letters
  const seqMeta = useMemo(() => extractLetterSequenceMeta(letters), [letters]);
  const nextAutoNumberPreview = useMemo(() => {
    const todayStr = new Date().toISOString().split('T')[0];
    return buildNextLetterNumber(letters, todayStr);
  }, [letters]);

  const handleSaveLetterExplicit = async (letter: SchoolLetter) => {
    const now = Date.now();
    const updatedLetter = { ...letter, updatedAt: now };
    const updatedList = letters.map((l) => (l.id === letter.id ? updatedLetter : l));
    setLetters(updatedList);
    if (letterSaveTimersRef.current[letter.id]) {
      window.clearTimeout(letterSaveTimersRef.current[letter.id]);
      delete letterSaveTimersRef.current[letter.id];
    }
    try {
      await Promise.all([
        saveCloudLetter(updatedLetter),
        syncOutgoingLetterToAgenda(updatedLetter),
      ]);
      showSuccessToast(
        `Surat "${letter.letterNumber}" tersimpan di Server Cloud & otomatis terisi ke Buku Agenda Surat Keluar!`
      );
    } catch {
      showWarningToast('Sinkronisasi ke Server Cloud Firestore gagal. Periksa koneksi internet.');
    }
  };

  const handleCreateLetter = (category: LetterCategory) => {
    const todayStr = new Date().toISOString().split('T')[0];
    const nextNumber = buildNextLetterNumber(letters, todayStr);
    const createdBase = createLetterFromTemplate(
      category,
      activeAcademicYear,
      nextNumber,
      todayStr,
      settings.headmaster || 'Muhamad Mansyur, S.Pd',
      settings.headmasterNip || '19810617 200710 1 001'
    );
    const created: SchoolLetter = {
      ...createdBase,
      ...(sharedAssets?.customStampUrl ? { customStampUrl: sharedAssets.customStampUrl } : {}),
      ...(sharedAssets?.customSignatureUrl ? { customSignatureUrl: sharedAssets.customSignatureUrl } : {}),
    };
    setLetters((prev) => [created, ...prev]);
    setSelectedLetterId(created.id);
    setViewModeTab('editor');
    setEditorSection('isi');
    Promise.all([
      saveCloudLetter(created),
      syncOutgoingLetterToAgenda(created),
    ]).catch((err) => console.warn('[Letters] Cloud create warning:', err));
    showSuccessToast(`Surat baru dibuat (${nextNumber}) & otomatis tercatat di Buku Agenda Surat Keluar.`);
  };

  const handleDuplicateLetter = (src: SchoolLetter) => {
    const todayStr = src.letterDate || new Date().toISOString().split('T')[0];
    const nextNumber = buildNextLetterNumber(letters, todayStr);
    const copy: SchoolLetter = {
      ...src,
      id: `letter-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      academicYear: activeAcademicYear,
      letterNumber: nextNumber,
      detailRows: src.detailRows.map((d) => ({
        ...d,
        id: `det-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      })),
      updatedAt: Date.now(),
    };
    setLetters((prev) => [copy, ...prev]);
    setSelectedLetterId(copy.id);
    Promise.all([
      saveCloudLetter(copy),
      syncOutgoingLetterToAgenda(copy),
    ]).catch((err) => console.warn('[Letters] Cloud duplicate warning:', err));
    showSuccessToast(`Surat diduplikasi (${nextNumber}) & otomatis tercatat di Buku Agenda.`);
  };

  const handleDeleteLetter = async (id: string) => {
    const ok = await showConfirmDialog(
      'Hapus Surat?',
      'Surat yang dipilih beserta entri otomatisnya di Buku Agenda Surat Keluar akan dihapus permanen.'
    );
    if (!ok) return;
    setLetters((prev) => prev.filter((l) => l.id !== id));
    const safeAgendaId = `keluar_${id.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
    Promise.all([
      deleteCloudLetter(id),
      deleteCloudLetterAgenda(safeAgendaId).catch(() => undefined),
    ]).catch((err) => console.warn('[Letters] Cloud delete warning:', err));
    showSuccessToast('Surat berhasil dihapus dari server.');
  };

  const updateLetterField = <K extends keyof SchoolLetter>(
    id: string,
    field: K,
    value: SchoolLetter[K]
  ) => {
    const now = Date.now();
    let updatedTarget: SchoolLetter | null = null;
    setLetters((prev) =>
      prev.map((l) => {
        if (l.id !== id) return l;
        updatedTarget = { ...l, [field]: value, updatedAt: now };
        return updatedTarget;
      })
    );
    if (updatedTarget) {
      scheduleCloudSaveLetter(updatedTarget);
    }
  };

  const handleApplyNextNumberToCurrent = (letter: SchoolLetter) => {
    const others = letters.filter((l) => l.id !== letter.id);
    const nextNum = buildNextLetterNumber(others, letter.letterDate);
    updateLetterField(letter.id, 'letterNumber', nextNum);
    showSuccessToast(`Nomor surat diperbarui otomatis menjadi ${nextNum}`);
  };

  const handleBoldSelection = () => {
    if (!selectedLetter || !bodyTextareaRef.current) return;
    const el = bodyTextareaRef.current;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const val = selectedLetter.bodyContent;
    if (start === end) {
      showWarningToast('Blok/pilih terlebih dahulu kalimat di kotak isi surat yang ingin ditebalkan.');
      return;
    }
    const selectedText = val.slice(start, end);
    let nextVal = '';
    if (selectedText.startsWith('**') && selectedText.endsWith('**') && selectedText.length > 4) {
      nextVal = val.slice(0, start) + selectedText.slice(2, -2) + val.slice(end);
    } else {
      nextVal = val.slice(0, start) + `**${selectedText}**` + val.slice(end);
    }
    updateLetterField(selectedLetter.id, 'bodyContent', nextVal);
  };

  const handleAddDetailRow = (letterId: string) => {
    let updatedTarget: SchoolLetter | null = null;
    setLetters((prev) =>
      prev.map((l) => {
        if (l.id !== letterId) return l;
        updatedTarget = {
          ...l,
          detailRows: [
            ...l.detailRows,
            {
              id: `det-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
              label: 'Waktu',
              value: 'Pukul 08.00 WIB - Selesai',
            },
          ],
          updatedAt: Date.now(),
        };
        return updatedTarget;
      })
    );
    if (updatedTarget) scheduleCloudSaveLetter(updatedTarget);
  };

  const handleUpdateDetailRow = (
    letterId: string,
    rowId: string,
    field: 'label' | 'value',
    value: string
  ) => {
    let updatedTarget: SchoolLetter | null = null;
    setLetters((prev) =>
      prev.map((l) => {
        if (l.id !== letterId) return l;
        updatedTarget = {
          ...l,
          detailRows: l.detailRows.map((r) => (r.id === rowId ? { ...r, [field]: value } : r)),
          updatedAt: Date.now(),
        };
        return updatedTarget;
      })
    );
    if (updatedTarget) scheduleCloudSaveLetter(updatedTarget);
  };

  const handleRemoveDetailRow = (letterId: string, rowId: string) => {
    let updatedTarget: SchoolLetter | null = null;
    setLetters((prev) =>
      prev.map((l) => {
        if (l.id !== letterId) return l;
        updatedTarget = {
          ...l,
          detailRows: l.detailRows.filter((r) => r.id !== rowId),
          updatedAt: Date.now(),
        };
        return updatedTarget;
      })
    );
    if (updatedTarget) scheduleCloudSaveLetter(updatedTarget);
  };

  // Server-authoritative Stamp & Signature Upload (stored in Cloud Firestore school_assets/default, never localStorage)
  const handleUploadSharedAsset = async (
    field: 'customStampUrl' | 'customSignatureUrl' | 'customTuSignatureUrl',
    file: File | undefined,
    letterIdToAttach?: string
  ) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      showWarningToast('Pilih file gambar (PNG, JPG, atau WEBP).');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      showWarningToast('Ukuran gambar maksimal 8 MB.');
      return;
    }

    try {
      const compressedUrl = await compressStampOrSignatureFile(file, {
        maxDim: 300,
        maxChars: 155000,
      });
      const now = Date.now();
      await saveCloudSchoolAssets({ [field]: compressedUrl, updatedAt: now });
      setSharedAssets((prev) => ({
        id: 'default',
        ...(prev || {}),
        [field]: compressedUrl,
        updatedAt: now,
      }));

      if (letterIdToAttach && (field === 'customStampUrl' || field === 'customSignatureUrl')) {
        const target = lettersRef.current.find((l) => l.id === letterIdToAttach);
        if (target) {
          const updatedLetter: SchoolLetter = {
            ...target,
            [field]: compressedUrl,
            ...(field === 'customStampUrl' ? { showStamp: true } : { showSignature: true }),
            updatedAt: now,
          };
          setLetters((prev) => prev.map((l) => (l.id === letterIdToAttach ? updatedLetter : l)));
          if (letterSaveTimersRef.current[letterIdToAttach]) {
            window.clearTimeout(letterSaveTimersRef.current[letterIdToAttach]);
            delete letterSaveTimersRef.current[letterIdToAttach];
          }
          await saveCloudLetter(updatedLetter);
        }
      }

      const labelMap = {
        customStampUrl: 'Gambar stempel tersimpan permanen di Server Cloud.',
        customSignatureUrl: 'Gambar TTD Kepala Madrasah tersimpan permanen di Server Cloud.',
        customTuSignatureUrl: 'Gambar TTD Petugas Administrasi / TU tersimpan permanen di Server Cloud.',
      };
      showSuccessToast(labelMap[field]);
    } catch (err) {
      console.error('[Letters] Upload/cloud save error:', err);
      showWarningToast(
        err instanceof Error && err.message.includes('Ukuran')
          ? err.message
          : 'Gagal menyimpan gambar ke Server Cloud Firestore. Periksa koneksi internet Anda.'
      );
    }
  };

  const handleRemoveSharedAsset = async (
    field: 'customStampUrl' | 'customSignatureUrl' | 'customTuSignatureUrl',
    letterIdToClear?: string
  ) => {
    const labelMap = {
      customStampUrl: 'Stempel Madrasah',
      customSignatureUrl: 'TTD Kepala Madrasah',
      customTuSignatureUrl: 'TTD Petugas Administrasi / TU',
    };
    const ok = await showConfirmDialog(
      `Hapus ${labelMap[field]} dari Server?`,
      `${labelMap[field]} akan dihapus dari penyimpanan Server Cloud untuk dokumen persuratan.`
    );
    if (!ok) return;
    const now = Date.now();
    try {
      await saveCloudSchoolAssets({ [field]: undefined, updatedAt: now });
      setSharedAssets((prev) => {
        if (!prev) return prev;
        const copy = { ...prev, updatedAt: now };
        delete copy[field];
        return copy;
      });

      if (letterIdToClear && (field === 'customStampUrl' || field === 'customSignatureUrl')) {
        const target = lettersRef.current.find((l) => l.id === letterIdToClear);
        if (target && target[field]) {
          const updatedLetter: SchoolLetter = { ...target, updatedAt: now };
          delete updatedLetter[field];
          setLetters((prev) => prev.map((l) => (l.id === letterIdToClear ? updatedLetter : l)));
          await saveCloudLetter(updatedLetter);
        }
      }
      showSuccessToast(`${labelMap[field]} dihapus dari Server Cloud.`);
    } catch {
      showWarningToast('Gagal menghapus aset dari Server Cloud Firestore.');
    }
  };

  const handleImageUpload = async (
    letterId: string,
    field: 'customStampUrl' | 'customSignatureUrl',
    file: File | undefined
  ) => {
    await handleUploadSharedAsset(field, file, letterId);
  };

  const renderEmailHtml = (emailLine: string) => {
    const parts = emailLine.split('/').map((p) => p.trim()).filter(Boolean);
    if (parts.length === 0) return '';
    return (
      'e-mail : ' +
      parts
        .map(
          (em) =>
            `<a href="mailto:${escapeHtml(em)}" style="color:#1d4ed8;text-decoration:underline;">${escapeHtml(em)}</a>`
        )
        .join(' / ')
    );
  };

  const buildLetterPrintHtml = (letter: SchoolLetter, forWord = false) => {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const logoUrl = `${origin}${MI_LOGO_PATH}`;
    const spec = letter.paperSize === 'F4' ? PAPER_SPEC.F4 : PAPER_SPEC.A4;

    const paragraphs = letter.bodyContent
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .filter(Boolean);

    const paragraphsHtml = paragraphs
      .map(
        (p) =>
          `<p style="margin:0 0 12px 0;text-align:justify;line-height:1.48;">${renderInlineBoldHtml(p).replace(/\n/g, '<br/>')}</p>`
      )
      .join('');

    const detailsHtml =
      letter.detailRows.length > 0
        ? `
        <table style="border-collapse:collapse;margin:10px 0 14px 0;width:100%;font-size:14px;">
          ${letter.detailRows
            .map(
              (row) => `
            <tr>
              <td style="width:108px;font-weight:700;vertical-align:top;padding:2.5px 0;">${escapeHtml(row.label)}</td>
              <td style="width:16px;font-weight:700;vertical-align:top;padding:2.5px 0;">:</td>
              <td style="font-weight:700;vertical-align:top;padding:2.5px 0;white-space:pre-line;">${escapeHtml(row.value)}</td>
            </tr>
          `
            )
            .join('')}
        </table>
      `
        : '';

    const stampX = letter.stampOffsetX ?? DEFAULT_STAMP_X;
    const stampY = letter.stampOffsetY ?? DEFAULT_STAMP_Y;
    const stampSize = letter.stampSize ?? DEFAULT_STAMP_SIZE;
    const signX = letter.signatureOffsetX ?? DEFAULT_SIGN_X;
    const signY = letter.signatureOffsetY ?? DEFAULT_SIGN_Y;
    const signScale = letter.signatureScale ?? DEFAULT_SIGN_SCALE;
    const signCustomHeight = Math.round((54 * signScale) / 100);
    const signCustomMaxWidth = Math.round((140 * signScale) / 100);

    const effectiveStampUrl = sharedAssets?.customStampUrl || letter.customStampUrl || '';
    const effectiveSignatureUrl = sharedAssets?.customSignatureUrl || letter.customSignatureUrl || '';

    const stampHtml = letter.showStamp
      ? effectiveStampUrl
        ? `<img src="${effectiveStampUrl}" alt="Stempel" style="position:absolute;left:${stampX}px;top:${stampY}px;width:${stampSize}px;height:${stampSize}px;object-fit:contain;opacity:0.88;mix-blend-mode:multiply;pointer-events:none;z-index:2;" />`
        : `<div style="position:absolute;left:${stampX}px;top:${stampY}px;width:${stampSize}px;height:${stampSize}px;opacity:0.86;transform:rotate(-6deg);pointer-events:none;z-index:2;">${buildStampSvgHtml('print-stamp', stampSize)}</div>`
      : '';

    const signatureHtml = letter.showSignature
      ? effectiveSignatureUrl
        ? `<img src="${effectiveSignatureUrl}" alt="Tanda Tangan" style="position:absolute;left:${signX}px;top:${signY}px;height:${signCustomHeight}px;max-width:${signCustomMaxWidth}px;object-fit:contain;z-index:3;" />`
        : `<div style="position:absolute;left:${signX}px;top:${signY}px;z-index:3;">${buildSignatureSvgHtml(signScale)}</div>`
      : '';

    const sheetContentHtml = `
      <div class="letter-inner">
        <!-- KOP SURAT -->
        <div class="kop-wrap">
          <div class="kop-logo">
            <img src="${logoUrl}" alt="Logo MI Islamiyah Rowosari" style="width:100%;height:100%;object-fit:contain;" />
          </div>
          <div class="kop-text">
            ${
              letter.showTopMaarifLine && letter.kopLine1
                ? `<div style="font-size:14px;font-weight:700;text-transform:uppercase;letter-spacing:0.3px;">${escapeHtml(letter.kopLine1)}</div>`
                : ''
            }
            <div style="font-size:22px;font-weight:700;text-transform:uppercase;letter-spacing:0.3px;line-height:1.18;">${escapeHtml(letter.kopTitle)}</div>
            <div style="font-size:14px;font-weight:700;text-transform:uppercase;margin-top:2px;">${escapeHtml(letter.kopSubTitle)}</div>
            <div style="font-size:9.3px;font-weight:600;margin-top:2.5px;line-height:1.25;">${escapeHtml(letter.kopSkLine)}</div>
            <div style="font-size:12px;font-weight:600;color:#1d4ed8;margin-top:2px;">${renderEmailHtml(letter.kopEmailLine)}</div>
            <div style="font-size:12px;font-weight:600;font-style:italic;margin-top:1.5px;">${escapeHtml(letter.kopAddressLine)}</div>
          </div>
        </div>
        <div class="kop-rule"></div>

        <!-- NOMOR & HAL (Flush Left) -->
        <table style="border-collapse:collapse;margin-bottom:18px;font-size:14px;">
          <tr>
            <td style="width:68px;padding:1.5px 0;vertical-align:top;">Nomor</td>
            <td style="width:14px;padding:1.5px 0;vertical-align:top;">:</td>
            <td style="padding:1.5px 0;vertical-align:top;">${escapeHtml(letter.letterNumber)}</td>
          </tr>
          ${
            letter.attachment.trim()
              ? `
            <tr>
              <td style="width:68px;padding:1.5px 0;vertical-align:top;">Lamp.</td>
              <td style="width:14px;padding:1.5px 0;vertical-align:top;">:</td>
              <td style="padding:1.5px 0;vertical-align:top;">${escapeHtml(letter.attachment)}</td>
            </tr>
          `
              : ''
          }
          <tr>
            <td style="width:68px;padding:1.5px 0;vertical-align:top;">Hal</td>
            <td style="width:14px;padding:1.5px 0;vertical-align:top;">:</td>
            <td style="padding:1.5px 0;vertical-align:top;">${escapeHtml(letter.subject)}</td>
          </tr>
        </table>

        <!-- ISI SURAT TERINDENTASI (Persis seperti contoh surat) -->
        <div style="padding-left:42px;font-size:14px;">
          <!-- TUJUAN -->
          <div style="font-weight:700;line-height:1.42;margin-bottom:16px;">
            <div>${escapeHtml(letter.recipientLine1)}</div>
            ${letter.recipientLine2 ? `<div>${escapeHtml(letter.recipientLine2)}</div>` : ''}
            ${letter.recipientLine3 ? `<div style="padding-left:42px;">${escapeHtml(letter.recipientLine3)}</div>` : ''}
          </div>

          <!-- SALAM PEMBUKA -->
          ${
            letter.openingGreeting
              ? `<div style="font-style:italic;margin-bottom:14px;">${escapeHtml(letter.openingGreeting)}</div>`
              : ''
          }

          <!-- PARAGRAF ISI -->
          ${paragraphsHtml}

          <!-- TABEL RINCIAN -->
          ${detailsHtml}

          <!-- PARAGRAF PENUTUP -->
          ${
            letter.closingParagraph
              ? `<div style="margin-bottom:16px;white-space:pre-line;line-height:1.48;">${renderInlineBoldHtml(letter.closingParagraph)}</div>`
              : ''
          }

          <!-- SALAM PENUTUP -->
          <div style="margin-bottom:16px;">
            ${
              letter.closingMotto
                ? `<div style="font-style:italic;text-decoration:underline;">${escapeHtml(letter.closingMotto)}</div>`
                : ''
            }
            ${
              letter.closingGreeting
                ? `<div style="font-style:italic;">${escapeHtml(letter.closingGreeting)}</div>`
                : ''
            }
          </div>
        </div>

        <!-- TANDA TANGAN & STEMPEL -->
        <div style="display:flex;justify-content:flex-end;margin-top:10px;page-break-inside:avoid;font-size:14px;">
          <div style="width:255px;position:relative;line-height:1.38;">
            <div style="font-weight:700;position:relative;z-index:3;">${escapeHtml(letter.city)}, ${formatDateIndonesian(letter.letterDate)}</div>
            <div style="position:relative;z-index:3;">${escapeHtml(letter.signerTitle)}</div>
            <div style="height:60px;position:relative;">
              ${stampHtml}
              ${signatureHtml}
            </div>
            <div style="font-weight:700;text-decoration:underline;position:relative;z-index:3;">${escapeHtml(letter.signerName)}</div>
            ${
              letter.signerNip
                ? `<div style="font-weight:700;position:relative;z-index:3;">NIP : ${escapeHtml(letter.signerNip)}</div>`
                : ''
            }
          </div>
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
            <title>${escapeHtml(letter.subject)} - ${escapeHtml(letter.letterNumber)}</title>
            <style>
              @page WordSection1 { size: ${spec.widthMm}mm ${spec.heightMm}mm; margin: 1.5cm 1.5cm 1.5cm 1.5cm; }
              div.WordSection1 { page: WordSection1; }
              body { font-family: 'Century Gothic', 'Trebuchet MS', Arial, Helvetica, sans-serif; font-size: 14px; line-height: 1.48; color: #000000; margin: 0; }
              .kop-wrap { position: relative; width: 100%; min-height: 86px; display: flex; align-items: center; padding-bottom: 6px; }
              .kop-logo { position: absolute; left: 0; top: 4px; width: 74px; height: 74px; }
              .kop-text { width: 100%; padding-left: 92px; text-align: center; line-height: 1.24; }
              .kop-rule { border-top: 2.5px solid #000000; border-bottom: 1px solid #000000; height: 4px; margin: 4px 0 12px 0; }
            </style>
          </head>
          <body>
            <div class="WordSection1">
              ${sheetContentHtml}
            </div>
          </body>
        </html>
      `;
    }

    return `
      <!DOCTYPE html>
      <html lang="id">
        <head>
          <meta charset="utf-8">
          <title>${escapeHtml(letter.subject)} - ${escapeHtml(letter.letterNumber)}</title>
          <style>
            @page { size: ${spec.widthMm}mm ${spec.heightMm}mm; margin: 0; }
            * { box-sizing: border-box; }
            html, body {
              margin: 0;
              padding: 0;
              background: #ffffff;
              color: #000000;
              font-family: 'Century Gothic', 'Trebuchet MS', Arial, Helvetica, sans-serif;
              font-size: 14px;
              line-height: 1.48;
              -webkit-print-color-adjust: exact;
              print-color-adjust: exact;
            }
            .letter-sheet {
              width: ${spec.widthMm}mm;
              height: ${spec.heightMm}mm;
              padding: 15mm;
              margin: 0 auto;
              background: #ffffff;
              position: relative;
              overflow: hidden;
            }
            .letter-inner {
              width: 100%;
              transform-origin: top left;
            }
            @media screen {
              body { background: #e2e8f0; padding: 16px 0; }
              .letter-sheet {
                box-shadow: 0 6px 24px rgba(15, 23, 42, 0.16);
              }
            }
            @media print {
              html, body {
                width: ${spec.widthMm}mm !important;
                height: ${spec.heightMm}mm !important;
                margin: 0 !important;
                padding: 0 !important;
                background: #ffffff !important;
                overflow: hidden !important;
              }
              .letter-sheet {
                width: ${spec.widthMm}mm !important;
                height: ${spec.heightMm}mm !important;
                margin: 0 !important;
                box-shadow: none !important;
                page-break-after: avoid !important;
                break-after: avoid !important;
              }
            }
            .kop-wrap {
              width: 100%;
              min-height: 86px;
              display: flex;
              align-items: center;
              gap: 18px;
              padding-bottom: 6px;
            }
            .kop-logo {
              width: 74px;
              height: 74px;
              flex-shrink: 0;
              display: flex;
              align-items: center;
              justify-content: center;
            }
            .kop-text {
              flex: 1;
              min-width: 0;
              padding-right: 4px;
              text-align: center;
              line-height: 1.24;
            }
            .kop-rule {
              border-top: 2.5px solid #000000;
              border-bottom: 1px solid #000000;
              height: 4px;
              margin: 4px 0 12px 0;
            }
          </style>
        </head>
        <body>
          <div class="letter-sheet">
            ${sheetContentHtml}
          </div>
          <script>
            (function() {
              function fitOnePage() {
                var sheet = document.querySelector('.letter-sheet');
                var inner = document.querySelector('.letter-inner');
                if (!sheet || !inner) return;
                inner.style.transform = 'none';
                inner.style.width = '100%';
                var cs = window.getComputedStyle(sheet);
                var padTop = parseFloat(cs.paddingTop) || 0;
                var padBot = parseFloat(cs.paddingBottom) || 0;
                var maxH = sheet.clientHeight - padTop - padBot;
                var h = inner.scrollHeight;
                if (maxH > 0 && h > maxH) {
                  var scale = Math.max(0.68, Math.floor((maxH / h) * 1000) / 1000);
                  inner.style.transform = 'scale(' + scale + ')';
                  inner.style.width = (100 / scale).toFixed(3) + '%';
                }
              }
              document.addEventListener('DOMContentLoaded', fitOnePage);
              window.addEventListener('load', fitOnePage);
            })();
          </script>
        </body>
      </html>
    `;
  };

  const applyOnePageFitToIframe = (doc: Document) => {
    const sheet = doc.querySelector<HTMLElement>('.letter-sheet');
    const inner = doc.querySelector<HTMLElement>('.letter-inner');
    if (!sheet || !inner) return;
    inner.style.transform = 'none';
    inner.style.width = '100%';
    const cs = doc.defaultView?.getComputedStyle(sheet);
    const padTop = cs ? parseFloat(cs.paddingTop) || 0 : 0;
    const padBot = cs ? parseFloat(cs.paddingBottom) || 0 : 0;
    const maxH = sheet.clientHeight - padTop - padBot;
    const naturalH = inner.scrollHeight;
    if (maxH > 0 && naturalH > maxH) {
      const scale = Math.max(0.68, Math.floor((maxH / naturalH) * 1000) / 1000);
      inner.style.transform = `scale(${scale})`;
      inner.style.width = `${(100 / scale).toFixed(3)}%`;
    }
  };

  const handlePrintLetter = (letter: SchoolLetter) => {
    printHtmlDocument(buildLetterPrintHtml(letter));
  };

  const handleDownloadLetterPdf = async (letter: SchoolLetter) => {
    const iframe = document.createElement('iframe');
    iframe.setAttribute('aria-hidden', 'true');
    iframe.style.cssText = 'position:fixed;left:-10000px;top:0;width:960px;height:1400px;border:0;';
    document.body.appendChild(iframe);
    try {
      const doc = iframe.contentDocument || iframe.contentWindow?.document;
      if (!doc) throw new Error('Iframe PDF error');
      doc.open();
      doc.write(buildLetterPrintHtml(letter));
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
      applyOnePageFitToIframe(doc);
      const target = doc.querySelector<HTMLElement>('.letter-sheet') || doc.body;
      const canvas = await html2canvas(target, {
        scale: 2,
        backgroundColor: '#ffffff',
        useCORS: true,
        logging: false,
      });
      const spec = letter.paperSize === 'F4' ? PAPER_SPEC.F4 : PAPER_SPEC.A4;
      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: [spec.widthMm, spec.heightMm],
        compress: true,
      });
      // .letter-sheet already renders exact full-page A4/F4 margins (13mm x 17mm)
      pdf.addImage(
        canvas.toDataURL('image/jpeg', 0.96),
        'JPEG',
        0,
        0,
        spec.widthMm,
        spec.heightMm
      );
      const safeNum = letter.letterNumber.replace(/[/\\:*?"<>|]/g, '_');
      pdf.save(`Surat_${safeNum}.pdf`);
      showSuccessToast('PDF Surat 1 halaman presisi berhasil diunduh!');
    } finally {
      iframe.remove();
    }
  };

  const handleDownloadLetterJpg = async (letter: SchoolLetter) => {
    const iframe = document.createElement('iframe');
    iframe.setAttribute('aria-hidden', 'true');
    iframe.style.cssText = 'position:fixed;left:-10000px;top:0;width:960px;height:1400px;border:0;';
    document.body.appendChild(iframe);
    try {
      const doc = iframe.contentDocument || iframe.contentWindow?.document;
      if (!doc) throw new Error('Iframe JPG error');
      doc.open();
      doc.write(buildLetterPrintHtml(letter));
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
      applyOnePageFitToIframe(doc);
      const target = doc.querySelector<HTMLElement>('.letter-sheet') || doc.body;
      const canvas = await html2canvas(target, {
        scale: 2.2,
        backgroundColor: '#ffffff',
        useCORS: true,
        logging: false,
      });
      const dataUrl = canvas.toDataURL('image/jpeg', 0.96);
      const a = document.createElement('a');
      a.href = dataUrl;
      const safeNum = letter.letterNumber.replace(/[/\\:*?"<>|]/g, '_');
      a.download = `Surat_${safeNum}.jpg`;
      a.click();
      showSuccessToast('Gambar JPG Surat 1 halaman presisi berhasil diunduh!');
    } finally {
      iframe.remove();
    }
  };

  const handleDownloadLetterWord = (letter: SchoolLetter) => {
    const html = buildLetterPrintHtml(letter, true);
    const blob = new Blob(['\ufeff', html], { type: 'application/msword' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const safeNum = letter.letterNumber.replace(/[/\\:*?"<>|]/g, '_');
    a.download = `Surat_${safeNum}.doc`;
    a.click();
    URL.revokeObjectURL(url);
    showSuccessToast('File Word (.doc) Surat berhasil diunduh!');
  };

  const handlePrintAgendaRekap = () => {
    setViewModeTab('agenda_keluar');
    showSuccessToast('Dibuka di Buku Agenda Surat Keluar format resmi (siap cetak & tanda tangan).');
  };

  const renderPreviewEmailLinks = (emailLine: string) => {
    const parts = emailLine.split('/').map((p) => p.trim()).filter(Boolean);
    return (
      <>
        <span>e-mail : </span>
        {parts.map((em, i) => (
          <React.Fragment key={em}>
            {i > 0 && <span> / </span>}
            <span className="text-blue-700 underline">{em}</span>
          </React.Fragment>
        ))}
      </>
    );
  };

  return (
    <div className="space-y-6 pb-10">
      {/* Header Banner */}
      <div className="bg-slate-900 text-white rounded-3xl p-6 shadow-md border border-slate-800 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2 text-emerald-400 text-xs font-black uppercase tracking-widest mb-1">
            <Mail className="w-4 h-4" />
            <span>Persuratan Resmi Madrasah • TA {activeAcademicYear}</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-black tracking-tight">
            Surat-Surat Madrasah (Nomor Otomatis)
          </h1>
          <p className="text-xs sm:text-sm text-slate-300 mt-1 max-w-2xl">
            Buat dan edit surat resmi MI Islamiyah Rowosari. Setiap kali membuat surat baru, nomor surat otomatis naik ke nomor urut berikutnya dari surat terakhir.
          </p>
        </div>

        {/* Auto-Increment Indicator Pill */}
        <div className="bg-slate-800/90 border border-slate-700 rounded-2xl px-4 py-3 flex items-center space-x-3 shrink-0">
          <div className="p-2 rounded-xl bg-emerald-500/20 text-emerald-300">
            <Hash className="w-5 h-5" />
          </div>
          <div>
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Nomor Surat Berikutnya (Otomatis)
            </div>
            <div className="text-xs sm:text-sm font-mono font-black text-emerald-300">
              {nextAutoNumberPreview}
            </div>
            {seqMeta.latestLetterNumber && (
              <div className="text-[10px] text-slate-400 font-medium">
                Terakhir: <span className="font-mono text-slate-200">{seqMeta.latestLetterNumber}</span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Main Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5 bg-white p-1.5 rounded-2xl border border-slate-200 shadow-xs">
          <button
            type="button"
            onClick={() => setViewModeTab('editor')}
            className={`px-3.5 py-2 rounded-xl text-xs font-black flex items-center space-x-2 transition-all cursor-pointer ${
              viewModeTab === 'editor'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <Edit3 className="w-3.5 h-3.5" />
            <span>Buat &amp; Edit Surat</span>
          </button>
          <button
            type="button"
            onClick={() => setViewModeTab('agenda_masuk')}
            className={`px-3.5 py-2 rounded-xl text-xs font-black flex items-center space-x-2 transition-all cursor-pointer ${
              viewModeTab === 'agenda_masuk'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <Inbox className="w-3.5 h-3.5" />
            <span>
              Buku Agenda Surat Masuk ({agendaEntries.filter((e) => e.direction === 'masuk').length})
            </span>
          </button>
          <button
            type="button"
            onClick={() => setViewModeTab('agenda_keluar')}
            className={`px-3.5 py-2 rounded-xl text-xs font-black flex items-center space-x-2 transition-all cursor-pointer ${
              viewModeTab === 'agenda_keluar'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <Send className="w-3.5 h-3.5" />
            <span>
              Buku Agenda Surat Keluar ({outgoingAgendaCount})
            </span>
          </button>
          <button
            type="button"
            onClick={() => setViewModeTab('archive')}
            className={`px-3.5 py-2 rounded-xl text-xs font-black flex items-center space-x-2 transition-all cursor-pointer ${
              viewModeTab === 'archive'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <Archive className="w-3.5 h-3.5" />
            <span>Kumpulan Surat ({letters.length})</span>
          </button>
        </div>
      </div>

      {/* Quick Create Bar & Search */}
      <div className="bg-white rounded-3xl border border-slate-200 p-4 shadow-xs flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handleCreateLetter('pemberitahuan')}
            className="px-4 py-2 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black flex items-center space-x-1.5 shadow-sm cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Buat Surat Keluar</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setViewModeTab('agenda_masuk');
              setIncomingModalSignal((n) => n + 1);
            }}
            className="px-4 py-2 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black flex items-center space-x-1.5 shadow-sm cursor-pointer"
          >
            <Inbox className="w-4 h-4 text-emerald-400" />
            <span>+ Catat Surat Masuk</span>
          </button>
          <button
            type="button"
            onClick={() => handleCreateLetter('undangan')}
            className="px-3.5 py-2 rounded-2xl bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 text-xs font-bold flex items-center space-x-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Undangan</span>
          </button>
          <button
            type="button"
            onClick={() => handleCreateLetter('surat_tugas')}
            className="px-3.5 py-2 rounded-2xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-xs font-bold flex items-center space-x-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Surat Tugas</span>
          </button>
          <button
            type="button"
            onClick={() => handleCreateLetter('keterangan')}
            className="px-3.5 py-2 rounded-2xl bg-purple-50 hover:bg-purple-100 text-purple-800 border border-purple-200 text-xs font-bold flex items-center space-x-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Surat Keterangan</span>
          </button>
          <button
            type="button"
            onClick={() => handleCreateLetter('edaran')}
            className="px-3.5 py-2 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 text-xs font-bold flex items-center space-x-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Surat Edaran</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative flex-1 xl:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Cari nomor / hal / pengirim..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-10 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-semibold text-slate-900 focus:bg-white focus:outline-hidden focus:border-emerald-600"
            />
          </div>
          {viewModeTab === 'editor' && (
            <div className="flex xl:hidden items-center bg-slate-100 p-1 rounded-xl">
              <button
                type="button"
                onClick={() => setMobileMode('split')}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer ${
                  mobileMode === 'split' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                Editor
              </button>
              <button
                type="button"
                onClick={() => setMobileMode('preview')}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer ${
                  mobileMode === 'preview' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                Pratinjau
              </button>
            </div>
          )}
        </div>
      </div>

      {/* ===================================================================== */}
      {/* BUKU AGENDA SURAT MASUK & KELUAR                                      */}
      {/* ===================================================================== */}
      {(viewModeTab === 'agenda_masuk' || viewModeTab === 'agenda_keluar') && (
        <LetterAgendaSection
          direction={viewModeTab === 'agenda_masuk' ? 'masuk' : 'keluar'}
          academicYear={activeAcademicYear}
          letters={letters}
          agendaEntries={agendaEntries}
          agendaConfig={agendaConfig}
          sharedAssets={sharedAssets}
          searchQuery={searchQuery}
          openCreateSignal={incomingModalSignal}
          onSaveAgendaEntry={saveCloudLetterAgenda}
          onDeleteAgendaEntry={deleteCloudLetterAgenda}
          onSaveAgendaConfig={saveCloudLetterAgendaConfig}
          onUploadSharedAsset={(field, file) => handleUploadSharedAsset(field, file)}
          onRemoveSharedAsset={(field) => handleRemoveSharedAsset(field)}
          onOpenLetterInEditor={(letterId) => {
            setSelectedLetterId(letterId);
            setViewModeTab('editor');
          }}
          onCreateOutgoingLetter={() => handleCreateLetter('pemberitahuan')}
        />
      )}

      {/* ===================================================================== */}
      {/* TAB 2: KUMPULAN SURAT TERSIMPAN (ARSIP AGENDA SURAT)                  */}
      {/* ===================================================================== */}
      {viewModeTab === 'archive' && (
        <div className="bg-white rounded-3xl border border-slate-200 p-5 sm:p-6 shadow-xs space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-100">
            <div>
              <h2 className="text-base sm:text-lg font-black uppercase tracking-tight text-slate-900 flex items-center space-x-2">
                <Archive className="w-5 h-5 text-emerald-600" />
                <span>Kumpulan Surat Tersimpan ({archiveLetters.length})</span>
              </h2>
              <p className="text-xs text-slate-500 font-medium mt-0.5">
                Seluruh surat yang telah dibuat dan disimpan tersusun rapi. Klik Edit, Cetak, atau Unduh (JPG / PDF / Word) kapan saja.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={archiveCategoryFilter}
                onChange={(e) =>
                  setArchiveCategoryFilter(e.target.value as 'all' | LetterCategory)
                }
                className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 cursor-pointer"
              >
                <option value="all">Semua Kategori</option>
                {(Object.keys(CATEGORY_LABELS) as LetterCategory[]).map((cat) => (
                  <option key={cat} value={cat}>
                    {CATEGORY_LABELS[cat]}
                  </option>
                ))}
              </select>

              <label className="flex items-center space-x-1.5 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={archiveShowAllYears}
                  onChange={(e) => setArchiveShowAllYears(e.target.checked)}
                  className="rounded accent-emerald-600"
                />
                <span>Semua Tahun Ajaran</span>
              </label>

              <button
                type="button"
                onClick={handlePrintAgendaRekap}
                className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black flex items-center space-x-1.5 cursor-pointer shadow-xs"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Cetak Agenda Surat</span>
              </button>
            </div>
          </div>

          {archiveLetters.length === 0 ? (
            <div className="p-10 text-center bg-slate-50 rounded-2xl border border-dashed border-slate-300 space-y-2">
              <p className="text-sm font-bold text-slate-600">
                Belum ada surat tersimpan yang sesuai dengan filter.
              </p>
              <button
                type="button"
                onClick={() => handleCreateLetter('pemberitahuan')}
                className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-black cursor-pointer"
              >
                + Buat Surat Baru
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-100 text-slate-600 uppercase text-[10px] font-black tracking-wider">
                    <th className="py-3 px-3 rounded-tl-xl">No</th>
                    <th className="py-3 px-3">Nomor Surat</th>
                    <th className="py-3 px-3">Kategori</th>
                    <th className="py-3 px-3">Hal &amp; Tujuan</th>
                    <th className="py-3 px-3">Tanggal</th>
                    <th className="py-3 px-3 text-right rounded-tr-xl">Aksi &amp; Unduh</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {archiveLetters.map((lt, idx) => (
                    <tr key={lt.id} className="hover:bg-slate-50/90 transition-colors">
                      <td className="py-3 px-3 font-bold text-slate-500">{idx + 1}</td>
                      <td className="py-3 px-3">
                        <div className="font-mono font-black text-emerald-800">
                          {lt.letterNumber}
                        </div>
                        <div className="text-[10px] text-slate-400 font-semibold">
                          TA {lt.academicYear}
                        </div>
                      </td>
                      <td className="py-3 px-3 font-bold text-slate-700">
                        {CATEGORY_LABELS[lt.category]}
                      </td>
                      <td className="py-3 px-3 max-w-xs">
                        <div className="font-extrabold text-slate-900 truncate">{lt.subject}</div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {lt.recipientLine1}
                        </div>
                      </td>
                      <td className="py-3 px-3 font-semibold text-slate-700 whitespace-nowrap">
                        {formatDateIndonesian(lt.letterDate)}
                      </td>
                      <td className="py-3 px-3">
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedLetterId(lt.id);
                              setViewModeTab('editor');
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black flex items-center space-x-1 cursor-pointer"
                          >
                            <Edit3 className="w-3 h-3" />
                            <span>Buka &amp; Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handlePrintLetter(lt)}
                            className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold flex items-center space-x-1 cursor-pointer"
                            title="Cetak Surat"
                          >
                            <Printer className="w-3 h-3" />
                            <span>Cetak</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDownloadLetterJpg(lt)}
                            className="px-2.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold flex items-center space-x-1 cursor-pointer"
                            title="Unduh Gambar JPG"
                          >
                            <FileImage className="w-3 h-3" />
                            <span>JPG</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDownloadLetterPdf(lt)}
                            className="px-2.5 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 text-white text-[11px] font-bold flex items-center space-x-1 cursor-pointer"
                            title="Unduh PDF"
                          >
                            <Download className="w-3 h-3" />
                            <span>PDF</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDownloadLetterWord(lt)}
                            className="px-2.5 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-600 text-white text-[11px] font-bold flex items-center space-x-1 cursor-pointer"
                            title="Unduh Word"
                          >
                            <FileText className="w-3 h-3" />
                            <span>Word</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDuplicateLetter(lt)}
                            className="p-1.5 rounded-lg bg-slate-100 hover:bg-blue-50 text-slate-600 hover:text-blue-700 cursor-pointer"
                            title="Duplikat Nomor Berikutnya"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteLetter(lt.id)}
                            className="p-1.5 rounded-lg bg-slate-100 hover:bg-rose-50 text-slate-600 hover:text-rose-700 cursor-pointer"
                            title="Hapus Surat"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 1: BUAT & EDIT SURAT (SPLIT VIEW)                                 */}
      {/* ===================================================================== */}
      {viewModeTab === 'editor' && (
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* LEFT: Daftar Surat + Editor Isi Surat */}
        <div
          className={`xl:col-span-5 space-y-5 ${
            mobileMode === 'preview' ? 'hidden xl:block' : 'block'
          }`}
        >
          {/* Daftar Surat Tersimpan */}
          <div className="bg-white rounded-3xl border border-slate-200 p-4 shadow-xs">
            <div className="flex items-center justify-between mb-3">
              <div className="text-[11px] font-black uppercase tracking-wider text-slate-500">
                Daftar Surat Tersimpan ({yearLetters.length})
              </div>
              <span className="text-[10px] font-bold text-emerald-700">
                Urutan No. Terakhir: {String(seqMeta.maxSeq).padStart(seqMeta.padWidth, '0')}
              </span>
            </div>

            {yearLetters.length === 0 ? (
              <div className="p-6 text-center bg-slate-50 rounded-2xl border border-dashed border-slate-300 space-y-2">
                <p className="text-xs font-bold text-slate-600">
                  Belum ada surat pada pencarian atau tahun ajaran ini.
                </p>
                <button
                  type="button"
                  onClick={() => handleCreateLetter('pemberitahuan')}
                  className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-black cursor-pointer"
                >
                  + Buat Surat Pertama
                </button>
              </div>
            ) : (
              <div className="space-y-2 max-h-[240px] overflow-y-auto pr-1">
                {yearLetters.map((lt) => {
                  const isSel = selectedLetter?.id === lt.id;
                  return (
                    <div
                      key={lt.id}
                      onClick={() => setSelectedLetterId(lt.id)}
                      className={`p-3 rounded-2xl border transition-all cursor-pointer flex items-start justify-between gap-2 ${
                        isSel
                          ? 'bg-emerald-50/80 border-emerald-600 ring-2 ring-emerald-500/20'
                          : 'bg-slate-50 border-slate-200 hover:bg-white hover:border-slate-300'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center flex-wrap gap-1.5 text-[10px]">
                          <span className="font-mono font-black text-emerald-800">
                            {lt.letterNumber}
                          </span>
                          <span className="text-slate-400">•</span>
                          <span className="font-bold text-slate-500 uppercase">
                            {CATEGORY_LABELS[lt.category]}
                          </span>
                        </div>
                        <div className="text-xs font-extrabold text-slate-900 truncate mt-0.5">
                          Hal: {lt.subject}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate mt-0.5">
                          {lt.recipientLine1} • {formatDateIndonesian(lt.letterDate)}
                        </div>
                      </div>
                      <div className="flex items-center space-x-1 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDuplicateLetter(lt);
                          }}
                          className="p-1.5 rounded-lg bg-white hover:bg-blue-50 text-slate-600 hover:text-blue-700 border border-slate-200 cursor-pointer"
                          title="Duplikat dengan Nomor Berikutnya"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteLetter(lt.id);
                          }}
                          className="p-1.5 rounded-lg bg-white hover:bg-rose-50 text-slate-600 hover:text-rose-700 border border-slate-200 cursor-pointer"
                          title="Hapus Surat"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Form Edit Surat */}
          {selectedLetter && (
            <div className="bg-white rounded-3xl border border-slate-200 p-5 shadow-xs space-y-4 text-xs font-bold text-slate-700">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                <div>
                  <h3 className="text-sm font-black uppercase tracking-tight text-slate-900 flex items-center space-x-1.5">
                    <Edit3 className="w-4 h-4 text-emerald-600" />
                    <span>Edit Isi Surat</span>
                  </h3>
                  <p className="text-[11px] text-slate-500 font-medium">
                    Setiap perubahan langsung tampil pada pratinjau surat di sebelah kanan.
                  </p>
                </div>
                <div className="flex items-center space-x-1.5">
                  <button
                    type="button"
                    onClick={() => handleSaveLetterExplicit(selectedLetter)}
                    className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black flex items-center space-x-1 cursor-pointer shadow-xs"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>Simpan Surat</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const resetSample = createInitialSampleLetter(
                        activeAcademicYear,
                        settings.headmaster || 'Muhamad Mansyur, S.Pd',
                        settings.headmasterNip || '19810617 200710 1 001'
                      );
                      setLetters((prev) =>
                        prev.map((l) =>
                          l.id === selectedLetter.id
                            ? { ...resetSample, id: l.id, letterNumber: l.letterNumber }
                            : l
                        )
                      );
                      showSuccessToast('Isi surat dikembalikan ke format contoh.');
                    }}
                    className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold flex items-center space-x-1 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Reset Contoh</span>
                  </button>
                </div>
              </div>

              {/* Editor Section Sub-tabs */}
              <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-2xl">
                <button
                  type="button"
                  onClick={() => setEditorSection('isi')}
                  className={`py-2 px-2 rounded-xl text-[11px] font-black transition-all cursor-pointer ${
                    editorSection === 'isi'
                      ? 'bg-white text-emerald-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  1. Nomor &amp; Isi
                </button>
                <button
                  type="button"
                  onClick={() => setEditorSection('rincian')}
                  className={`py-2 px-2 rounded-xl text-[11px] font-black transition-all cursor-pointer ${
                    editorSection === 'rincian'
                      ? 'bg-white text-emerald-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  2. Rincian &amp; Penutup
                </button>
                <button
                  type="button"
                  onClick={() => setEditorSection('kop_ttd')}
                  className={`py-2 px-2 rounded-xl text-[11px] font-black transition-all cursor-pointer ${
                    editorSection === 'kop_ttd'
                      ? 'bg-white text-emerald-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  3. Kop &amp; Stempel
                </button>
              </div>

              {/* SECTION 1: NOMOR, TUJUAN & ISI SURAT */}
              {editorSection === 'isi' && (
                <div className="space-y-3.5">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="uppercase tracking-wider text-[10px] text-slate-500">
                        Nomor Surat
                      </label>
                      <button
                        type="button"
                        onClick={() => handleApplyNextNumberToCurrent(selectedLetter)}
                        className="text-[10px] font-black text-emerald-700 hover:underline flex items-center space-x-1 cursor-pointer"
                      >
                        <Sparkles className="w-3 h-3" />
                        <span>Pakai Nomor Berikutnya</span>
                      </button>
                    </div>
                    <input
                      type="text"
                      value={selectedLetter.letterNumber}
                      onChange={(e) =>
                        updateLetterField(selectedLetter.id, 'letterNumber', e.target.value)
                      }
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-bold text-slate-900 focus:bg-white focus:outline-hidden focus:border-emerald-600"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block uppercase tracking-wider text-[10px] text-slate-500 mb-1">
                        Hal / Perihal Surat
                      </label>
                      <input
                        type="text"
                        value={selectedLetter.subject}
                        onChange={(e) =>
                          updateLetterField(selectedLetter.id, 'subject', e.target.value)
                        }
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block uppercase tracking-wider text-[10px] text-slate-500 mb-1">
                        Lampiran (Opsional)
                      </label>
                      <input
                        type="text"
                        placeholder="Kosongkan jika tidak ada"
                        value={selectedLetter.attachment}
                        onChange={(e) =>
                          updateLetterField(selectedLetter.id, 'attachment', e.target.value)
                        }
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-900"
                      />
                    </div>
                  </div>

                  <div className="p-3 bg-slate-50 rounded-2xl border border-slate-200 space-y-2.5">
                    <div className="text-[10px] font-black uppercase tracking-wider text-slate-500">
                      Tujuan Surat
                    </div>
                    <input
                      type="text"
                      placeholder="Kepada Yth. ..."
                      value={selectedLetter.recipientLine1}
                      onChange={(e) =>
                        updateLetterField(selectedLetter.id, 'recipientLine1', e.target.value)
                      }
                      className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-900"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        placeholder="Instansi / Madrasah"
                        value={selectedLetter.recipientLine2}
                        onChange={(e) =>
                          updateLetterField(selectedLetter.id, 'recipientLine2', e.target.value)
                        }
                        className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-900"
                      />
                      <input
                        type="text"
                        placeholder="Di - Tempat"
                        value={selectedLetter.recipientLine3}
                        onChange={(e) =>
                          updateLetterField(selectedLetter.id, 'recipientLine3', e.target.value)
                        }
                        className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-900"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block uppercase tracking-wider text-[10px] text-slate-500 mb-1">
                      Salam Pembuka
                    </label>
                    <input
                      type="text"
                      value={selectedLetter.openingGreeting}
                      onChange={(e) =>
                        updateLetterField(selectedLetter.id, 'openingGreeting', e.target.value)
                      }
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs italic font-semibold text-slate-900"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="uppercase tracking-wider text-[10px] text-slate-500">
                        Paragraf Isi Surat
                      </label>
                      <button
                        type="button"
                        onClick={handleBoldSelection}
                        className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[10px] font-black flex items-center space-x-1 cursor-pointer"
                        title="Blok teks di kotak bawah lalu klik untuk menebalkan (**teks**)"
                      >
                        <Bold className="w-3 h-3" />
                        <span>Tebalkan Pilihan</span>
                      </button>
                    </div>
                    <textarea
                      ref={bodyTextareaRef}
                      rows={8}
                      value={selectedLetter.bodyContent}
                      onChange={(e) =>
                        updateLetterField(selectedLetter.id, 'bodyContent', e.target.value)
                      }
                      className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-medium text-slate-900 leading-relaxed focus:bg-white focus:outline-hidden focus:border-emerald-600"
                    />
                    <p className="text-[10px] text-slate-500 mt-1 font-medium">
                      Tip: Pisahkan paragraf dengan Enter 2x. Gunakan <code className="bg-slate-100 px-1 rounded">**teks**</code> atau blok teks lalu klik <strong>Tebalkan Pilihan</strong>.
                    </p>
                  </div>
                </div>
              )}

              {/* SECTION 2: RINCIAN ACARA/HAL & PENUTUP */}
              {editorSection === 'rincian' && (
                <div className="space-y-4">
                  <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-200 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-black uppercase tracking-wider text-slate-600">
                        Daftar Rincian (Hari, Tanggal, Perihal, dll.)
                      </span>
                      <button
                        type="button"
                        onClick={() => handleAddDetailRow(selectedLetter.id)}
                        className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-black flex items-center space-x-1 cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                        <span>Tambah Baris</span>
                      </button>
                    </div>

                    {selectedLetter.detailRows.length === 0 && (
                      <div className="text-[11px] text-slate-500 italic py-2 text-center">
                        Tidak ada baris rincian. Klik &quot;+ Tambah Baris&quot; jika diperlukan.
                      </div>
                    )}

                    <div className="space-y-2">
                      {selectedLetter.detailRows.map((row) => (
                        <div
                          key={row.id}
                          className="grid grid-cols-12 gap-2 items-start bg-white p-2 rounded-xl border border-slate-200"
                        >
                          <div className="col-span-4">
                            <input
                              type="text"
                              placeholder="Label (mis: Hari)"
                              value={row.label}
                              onChange={(e) =>
                                handleUpdateDetailRow(
                                  selectedLetter.id,
                                  row.id,
                                  'label',
                                  e.target.value
                                )
                              }
                              className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-slate-900"
                            />
                          </div>
                          <div className="col-span-7">
                            <textarea
                              rows={row.value.includes('\n') ? 2 : 1}
                              placeholder="Isi keterangan..."
                              value={row.value}
                              onChange={(e) =>
                                handleUpdateDetailRow(
                                  selectedLetter.id,
                                  row.id,
                                  'value',
                                  e.target.value
                                )
                              }
                              className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-slate-900"
                            />
                          </div>
                          <div className="col-span-1 flex justify-end">
                            <button
                              type="button"
                              onClick={() => handleRemoveDetailRow(selectedLetter.id, row.id)}
                              className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                              title="Hapus baris"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block uppercase tracking-wider text-[10px] text-slate-500 mb-1">
                      Paragraf Penutup
                    </label>
                    <textarea
                      rows={3}
                      value={selectedLetter.closingParagraph}
                      onChange={(e) =>
                        updateLetterField(selectedLetter.id, 'closingParagraph', e.target.value)
                      }
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-900 leading-relaxed"
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-3">
                    <div>
                      <label className="block uppercase tracking-wider text-[10px] text-slate-500 mb-1">
                        Kalimat Penutup (Wallahul muwaffiq...)
                      </label>
                      <input
                        type="text"
                        value={selectedLetter.closingMotto}
                        onChange={(e) =>
                          updateLetterField(selectedLetter.id, 'closingMotto', e.target.value)
                        }
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs italic underline font-semibold text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block uppercase tracking-wider text-[10px] text-slate-500 mb-1">
                        Salam Penutup
                      </label>
                      <input
                        type="text"
                        value={selectedLetter.closingGreeting}
                        onChange={(e) =>
                          updateLetterField(selectedLetter.id, 'closingGreeting', e.target.value)
                        }
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs italic font-semibold text-slate-900"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-100">
                    <div>
                      <label className="block uppercase tracking-wider text-[10px] text-slate-500 mb-1">
                        Tempat Surat
                      </label>
                      <input
                        type="text"
                        value={selectedLetter.city}
                        onChange={(e) =>
                          updateLetterField(selectedLetter.id, 'city', e.target.value)
                        }
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block uppercase tracking-wider text-[10px] text-slate-500 mb-1">
                        Tanggal Surat
                      </label>
                      <input
                        type="date"
                        value={selectedLetter.letterDate}
                        onChange={(e) =>
                          updateLetterField(selectedLetter.id, 'letterDate', e.target.value)
                        }
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-900"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* SECTION 3: KOP SURAT, STEMPEL & TANDA TANGAN */}
              {editorSection === 'kop_ttd' && (
                <div className="space-y-3.5">
                  <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-200 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-black uppercase tracking-wider text-slate-600">
                        Pengaturan Kop Surat
                      </span>
                      <label className="flex items-center space-x-1.5 text-[11px] font-bold cursor-pointer">
                        <input
                          type="checkbox"
                          checked={selectedLetter.showTopMaarifLine}
                          onChange={(e) =>
                            updateLetterField(
                              selectedLetter.id,
                              'showTopMaarifLine',
                              e.target.checked
                            )
                          }
                          className="rounded accent-emerald-600"
                        />
                        <span>Baris LP Ma&apos;arif NU</span>
                      </label>
                    </div>
                    {selectedLetter.showTopMaarifLine && (
                      <input
                        type="text"
                        value={selectedLetter.kopLine1}
                        onChange={(e) =>
                          updateLetterField(selectedLetter.id, 'kopLine1', e.target.value)
                        }
                        className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-900"
                      />
                    )}
                    <input
                      type="text"
                      value={selectedLetter.kopTitle}
                      onChange={(e) =>
                        updateLetterField(selectedLetter.id, 'kopTitle', e.target.value)
                      }
                      className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-900"
                    />
                    <input
                      type="text"
                      value={selectedLetter.kopSubTitle}
                      onChange={(e) =>
                        updateLetterField(selectedLetter.id, 'kopSubTitle', e.target.value)
                      }
                      className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-900"
                    />
                    <input
                      type="text"
                      value={selectedLetter.kopSkLine}
                      onChange={(e) =>
                        updateLetterField(selectedLetter.id, 'kopSkLine', e.target.value)
                      }
                      className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-[11px] font-semibold text-slate-900"
                    />
                    <input
                      type="text"
                      value={selectedLetter.kopEmailLine}
                      onChange={(e) =>
                        updateLetterField(selectedLetter.id, 'kopEmailLine', e.target.value)
                      }
                      className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-[11px] font-semibold text-blue-700"
                    />
                    <input
                      type="text"
                      value={selectedLetter.kopAddressLine}
                      onChange={(e) =>
                        updateLetterField(selectedLetter.id, 'kopAddressLine', e.target.value)
                      }
                      className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-[11px] italic font-semibold text-slate-900"
                    />
                  </div>

                  {/* Signer */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div>
                      <label className="block uppercase tracking-wider text-[10px] text-slate-500 mb-1">
                        Jabatan Penandatangan
                      </label>
                      <input
                        type="text"
                        value={selectedLetter.signerTitle}
                        onChange={(e) =>
                          updateLetterField(selectedLetter.id, 'signerTitle', e.target.value)
                        }
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block uppercase tracking-wider text-[10px] text-slate-500 mb-1">
                        Nama Kepala Madrasah
                      </label>
                      <input
                        type="text"
                        value={selectedLetter.signerName}
                        onChange={(e) =>
                          updateLetterField(selectedLetter.id, 'signerName', e.target.value)
                        }
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block uppercase tracking-wider text-[10px] text-slate-500 mb-1">
                        NIP
                      </label>
                      <input
                        type="text"
                        value={selectedLetter.signerNip}
                        onChange={(e) =>
                          updateLetterField(selectedLetter.id, 'signerNip', e.target.value)
                        }
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-bold text-slate-900"
                      />
                    </div>
                  </div>

                  {/* Stamp & Signature Toggles + Server Cloud Upload */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 bg-emerald-50/60 rounded-2xl border border-emerald-200">
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-1">
                        <label className="flex items-center space-x-2 text-xs font-black text-slate-800 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={selectedLetter.showStamp}
                            onChange={(e) =>
                              updateLetterField(selectedLetter.id, 'showStamp', e.target.checked)
                            }
                            className="rounded accent-emerald-600"
                          />
                          <Stamp className="w-3.5 h-3.5 text-blue-700" />
                          <span>Tampilkan Stempel</span>
                        </label>
                        {(sharedAssets?.customStampUrl || selectedLetter.customStampUrl) && (
                          <span className="inline-flex items-center space-x-1 text-[9.5px] font-black text-emerald-700 bg-white px-2 py-0.5 rounded-full border border-emerald-200">
                            <CheckCircle2 className="w-2.5 h-2.5" />
                            <span>Server Cloud</span>
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => stampInputRef.current?.click()}
                          className="px-2.5 py-1 rounded-lg bg-white border border-slate-300 text-[10px] font-bold text-slate-700 hover:bg-slate-50 flex items-center space-x-1 cursor-pointer"
                        >
                          <Upload className="w-3 h-3" />
                          <span>Ganti PNG Stempel (Server)</span>
                        </button>
                        {(sharedAssets?.customStampUrl || selectedLetter.customStampUrl) && (
                          <button
                            type="button"
                            onClick={() =>
                              handleRemoveSharedAsset('customStampUrl', selectedLetter.id)
                            }
                            className="px-2 py-1 rounded-lg bg-rose-50 text-rose-700 text-[10px] font-bold cursor-pointer"
                          >
                            Hapus Stempel Server
                          </button>
                        )}
                      </div>
                      <input
                        ref={stampInputRef}
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          handleImageUpload(
                            selectedLetter.id,
                            'customStampUrl',
                            e.target.files?.[0]
                          );
                          e.target.value = '';
                        }}
                      />
                    </div>

                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-1">
                        <label className="flex items-center space-x-2 text-xs font-black text-slate-800 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={selectedLetter.showSignature}
                            onChange={(e) =>
                              updateLetterField(selectedLetter.id, 'showSignature', e.target.checked)
                            }
                            className="rounded accent-emerald-600"
                          />
                          <PenTool className="w-3.5 h-3.5 text-slate-800" />
                          <span>Tampilkan Tanda Tangan</span>
                        </label>
                        {(sharedAssets?.customSignatureUrl || selectedLetter.customSignatureUrl) && (
                          <span className="inline-flex items-center space-x-1 text-[9.5px] font-black text-emerald-700 bg-white px-2 py-0.5 rounded-full border border-emerald-200">
                            <CheckCircle2 className="w-2.5 h-2.5" />
                            <span>Server Cloud</span>
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => signInputRef.current?.click()}
                          className="px-2.5 py-1 rounded-lg bg-white border border-slate-300 text-[10px] font-bold text-slate-700 hover:bg-slate-50 flex items-center space-x-1 cursor-pointer"
                        >
                          <Upload className="w-3 h-3" />
                          <span>Ganti PNG TTD (Server)</span>
                        </button>
                        {(sharedAssets?.customSignatureUrl || selectedLetter.customSignatureUrl) && (
                          <button
                            type="button"
                            onClick={() =>
                              handleRemoveSharedAsset('customSignatureUrl', selectedLetter.id)
                            }
                            className="px-2 py-1 rounded-lg bg-rose-50 text-rose-700 text-[10px] font-bold cursor-pointer"
                          >
                            Hapus TTD Server
                          </button>
                        )}
                      </div>
                      <input
                        ref={signInputRef}
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          handleImageUpload(
                            selectedLetter.id,
                            'customSignatureUrl',
                            e.target.files?.[0]
                          );
                          e.target.value = '';
                        }}
                      />
                    </div>
                  </div>

                  {/* Manual Position & Size Controls for Stamp & Signature */}
                  <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-200 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[10px] font-black uppercase tracking-wider text-slate-700 flex items-center space-x-1.5">
                        <Move className="w-3.5 h-3.5 text-emerald-600" />
                        <span>Posisi &amp; Ukuran Stempel &amp; Tanda Tangan</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const now = Date.now();
                          const updatedTarget: SchoolLetter = {
                            ...selectedLetter,
                            stampOffsetX: DEFAULT_STAMP_X,
                            stampOffsetY: DEFAULT_STAMP_Y,
                            stampSize: DEFAULT_STAMP_SIZE,
                            signatureOffsetX: DEFAULT_SIGN_X,
                            signatureOffsetY: DEFAULT_SIGN_Y,
                            signatureScale: DEFAULT_SIGN_SCALE,
                            updatedAt: now,
                          };
                          setLetters((prev) =>
                            prev.map((l) => (l.id === selectedLetter.id ? updatedTarget : l))
                          );
                          scheduleCloudSaveLetter(updatedTarget);
                          showSuccessToast(
                            'Posisi & ukuran stempel dan tanda tangan dikembalikan ke awal.'
                          );
                        }}
                        className="px-2.5 py-1 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 text-[10px] font-bold text-slate-700 flex items-center space-x-1 cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Reset Posisi &amp; Ukuran</span>
                      </button>
                    </div>

                    <p className="text-[10px] text-slate-500 font-medium">
                      Anda bisa menyeret langsung stempel atau tanda tangan pada pratinjau surat di kanan, serta mengubah ukuran maupun koordinatnya di bawah ini:
                    </p>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[10.5px]">
                      <div className="bg-white p-2.5 rounded-xl border border-slate-200 space-y-2">
                        <div className="font-black text-blue-800 uppercase">Stempel</div>
                        <div>
                          <div className="flex justify-between text-slate-600 mb-0.5">
                            <span>Ukuran Stempel</span>
                            <span className="font-mono font-bold">
                              {selectedLetter.stampSize ?? DEFAULT_STAMP_SIZE}px
                            </span>
                          </div>
                          <input
                            type="range"
                            min={60}
                            max={200}
                            step={2}
                            value={selectedLetter.stampSize ?? DEFAULT_STAMP_SIZE}
                            onChange={(e) =>
                              updateLetterField(
                                selectedLetter.id,
                                'stampSize',
                                Number(e.target.value)
                              )
                            }
                            className="w-full accent-blue-700 cursor-pointer"
                          />
                        </div>
                        <div>
                          <div className="flex justify-between text-slate-600 mb-0.5">
                            <span>Kiri / Kanan (X)</span>
                            <span className="font-mono font-bold">
                              {selectedLetter.stampOffsetX ?? DEFAULT_STAMP_X}px
                            </span>
                          </div>
                          <input
                            type="range"
                            min={-240}
                            max={120}
                            value={selectedLetter.stampOffsetX ?? DEFAULT_STAMP_X}
                            onChange={(e) =>
                              updateLetterField(
                                selectedLetter.id,
                                'stampOffsetX',
                                Number(e.target.value)
                              )
                            }
                            className="w-full accent-blue-700 cursor-pointer"
                          />
                        </div>
                        <div>
                          <div className="flex justify-between text-slate-600 mb-0.5">
                            <span>Atas / Bawah (Y)</span>
                            <span className="font-mono font-bold">
                              {selectedLetter.stampOffsetY ?? DEFAULT_STAMP_Y}px
                            </span>
                          </div>
                          <input
                            type="range"
                            min={-140}
                            max={120}
                            value={selectedLetter.stampOffsetY ?? DEFAULT_STAMP_Y}
                            onChange={(e) =>
                              updateLetterField(
                                selectedLetter.id,
                                'stampOffsetY',
                                Number(e.target.value)
                              )
                            }
                            className="w-full accent-blue-700 cursor-pointer"
                          />
                        </div>
                      </div>

                      <div className="bg-white p-2.5 rounded-xl border border-slate-200 space-y-2">
                        <div className="font-black text-emerald-800 uppercase">Tanda Tangan</div>
                        <div>
                          <div className="flex justify-between text-slate-600 mb-0.5">
                            <span>Ukuran Tanda Tangan</span>
                            <span className="font-mono font-bold">
                              {selectedLetter.signatureScale ?? DEFAULT_SIGN_SCALE}%
                            </span>
                          </div>
                          <input
                            type="range"
                            min={50}
                            max={200}
                            step={5}
                            value={selectedLetter.signatureScale ?? DEFAULT_SIGN_SCALE}
                            onChange={(e) =>
                              updateLetterField(
                                selectedLetter.id,
                                'signatureScale',
                                Number(e.target.value)
                              )
                            }
                            className="w-full accent-emerald-600 cursor-pointer"
                          />
                        </div>
                        <div>
                          <div className="flex justify-between text-slate-600 mb-0.5">
                            <span>Kiri / Kanan (X)</span>
                            <span className="font-mono font-bold">
                              {selectedLetter.signatureOffsetX ?? DEFAULT_SIGN_X}px
                            </span>
                          </div>
                          <input
                            type="range"
                            min={-240}
                            max={120}
                            value={selectedLetter.signatureOffsetX ?? DEFAULT_SIGN_X}
                            onChange={(e) =>
                              updateLetterField(
                                selectedLetter.id,
                                'signatureOffsetX',
                                Number(e.target.value)
                              )
                            }
                            className="w-full accent-emerald-600 cursor-pointer"
                          />
                        </div>
                        <div>
                          <div className="flex justify-between text-slate-600 mb-0.5">
                            <span>Atas / Bawah (Y)</span>
                            <span className="font-mono font-bold">
                              {selectedLetter.signatureOffsetY ?? DEFAULT_SIGN_Y}px
                            </span>
                          </div>
                          <input
                            type="range"
                            min={-140}
                            max={120}
                            value={selectedLetter.signatureOffsetY ?? DEFAULT_SIGN_Y}
                            onChange={(e) =>
                              updateLetterField(
                                selectedLetter.id,
                                'signatureOffsetY',
                                Number(e.target.value)
                              )
                            }
                            className="w-full accent-emerald-600 cursor-pointer"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* RIGHT: LIVE WYSIWYG LETTER PREVIEW (Matches Reference Image) */}
        <div
          className={`xl:col-span-7 sticky top-4 ${
            mobileMode === 'split' ? 'hidden xl:block' : 'block'
          }`}
        >
          {selectedLetter && (
            <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
              {/* Toolbar Header */}
              <div className="bg-slate-900 text-white p-4 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-[10px] font-black uppercase tracking-widest text-emerald-400">
                    Pratinjau Dokumen Surat ({selectedLetter.paperSize})
                  </div>
                  <div className="text-sm font-black truncate max-w-xs sm:max-w-md">
                    {selectedLetter.letterNumber} — {selectedLetter.subject}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center bg-slate-800 rounded-xl p-0.5 text-[11px] font-black">
                    {(['A4', 'F4'] as const).map((sz) => (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => updateLetterField(selectedLetter.id, 'paperSize', sz)}
                        className={`px-2.5 py-1.5 rounded-lg transition-all cursor-pointer ${
                          selectedLetter.paperSize === sz
                            ? 'bg-emerald-500 text-white'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        {sz}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => handleDownloadLetterJpg(selectedLetter)}
                    className="px-3 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-black flex items-center space-x-1 cursor-pointer"
                    title="Unduh Gambar JPG"
                  >
                    <FileImage className="w-3.5 h-3.5" />
                    <span>JPG</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleDownloadLetterWord(selectedLetter)}
                    className="px-3 py-2 rounded-xl bg-blue-700 hover:bg-blue-600 text-white text-xs font-black flex items-center space-x-1 cursor-pointer"
                    title="Unduh Word (.doc)"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>Word</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleDownloadLetterPdf(selectedLetter)}
                    className="px-3 py-2 rounded-xl bg-slate-700 hover:bg-slate-600 text-white text-xs font-black flex items-center space-x-1 cursor-pointer"
                    title="Unduh PDF"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>PDF</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handlePrintLetter(selectedLetter)}
                    className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black flex items-center space-x-1 cursor-pointer shadow-md"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Cetak Surat</span>
                  </button>
                </div>
              </div>

              {/* Drag & Page Precision Helper Bar */}
              <div className="px-4 py-2 bg-slate-800 border-t border-slate-700 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-300">
                <div className="flex flex-wrap items-center gap-2 font-semibold">
                  <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-[10px] font-black">
                    <span>
                      Presisi 1 Halaman • Margin 1,5 cm • {selectedLetter.paperSize} ({activePaperSpec.widthMm}×{activePaperSpec.heightMm} mm)
                      {contentFitScale < 1 ? ` • Auto-Fit ${Math.round(contentFitScale * 100)}%` : ''}
                    </span>
                  </span>
                  <span className="flex items-center space-x-1.5">
                    <Move className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span>
                      Geser langsung <strong>Stempel / TTD</strong> di kertas.
                    </span>
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setLetters((prev) =>
                      prev.map((l) =>
                        l.id === selectedLetter.id
                          ? {
                              ...l,
                              stampOffsetX: DEFAULT_STAMP_X,
                              stampOffsetY: DEFAULT_STAMP_Y,
                              stampSize: DEFAULT_STAMP_SIZE,
                              signatureOffsetX: DEFAULT_SIGN_X,
                              signatureOffsetY: DEFAULT_SIGN_Y,
                              signatureScale: DEFAULT_SIGN_SCALE,
                              updatedAt: Date.now(),
                            }
                          : l
                      )
                    );
                    showSuccessToast('Posisi & ukuran stempel serta TTD direset.');
                  }}
                  className="px-2.5 py-1 rounded-lg bg-slate-700 hover:bg-slate-600 text-white text-[10px] font-bold flex items-center space-x-1 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reset Posisi &amp; Ukuran</span>
                </button>
              </div>

              {/* Paper Sheet Canvas (Exact 1-Page Physical Paper Proportions, 1.5cm margins) */}
              <div
                ref={previewWrapperRef}
                className="p-3 sm:p-5 bg-slate-200/85 overflow-hidden flex justify-center"
              >
                <div
                  style={{
                    width: `${Math.round(activePaperSpec.widthPx * previewScale)}px`,
                    height: `${Math.round(activePaperSpec.heightPx * previewScale)}px`,
                  }}
                  className="relative bg-white shadow-xl border border-slate-300 overflow-hidden shrink-0"
                >
                  <div
                    style={{
                      width: `${activePaperSpec.widthPx}px`,
                      height: `${activePaperSpec.heightPx}px`,
                      padding: `${activePaperSpec.padTopPx}px ${activePaperSpec.padSidePx}px`,
                      transform: `scale(${previewScale})`,
                      transformOrigin: 'top left',
                      fontFamily: "'Century Gothic', 'Trebuchet MS', Arial, Helvetica, sans-serif",
                      fontSize: '14px',
                      lineHeight: 1.48,
                    }}
                    className="bg-white text-black box-border relative overflow-hidden"
                  >
                    <div
                      ref={previewContentRef}
                      style={
                        contentFitScale < 1
                          ? {
                              transform: `scale(${contentFitScale})`,
                              transformOrigin: 'top left',
                              width: `${(100 / contentFitScale).toFixed(3)}%`,
                            }
                          : undefined
                      }
                    >
                      {/* KOP SURAT */}
                      <div className="flex items-center gap-[18px] min-h-[86px] pb-1.5">
                        <div className="w-[74px] h-[74px] shrink-0 flex items-center justify-center">
                          <img
                            src={MI_LOGO_PATH}
                            alt="Logo MI Islamiyah Rowosari"
                            className="w-full h-full object-contain"
                          />
                        </div>
                        <div className="flex-1 min-w-0 pr-1 text-center leading-[1.24]">
                          {selectedLetter.showTopMaarifLine && selectedLetter.kopLine1 && (
                            <div className="text-[14px] font-bold uppercase tracking-[0.3px]">
                              {selectedLetter.kopLine1}
                            </div>
                          )}
                          <div className="text-[22px] font-bold uppercase tracking-[0.3px] leading-[1.18]">
                            {selectedLetter.kopTitle}
                          </div>
                          <div className="text-[14px] font-bold uppercase mt-0.5">
                            {selectedLetter.kopSubTitle}
                          </div>
                          <div className="text-[9.3px] font-semibold mt-[2.5px] leading-[1.25]">
                            {selectedLetter.kopSkLine}
                          </div>
                          <div className="text-[12px] font-semibold mt-0.5">
                            {renderPreviewEmailLinks(selectedLetter.kopEmailLine)}
                          </div>
                          <div className="text-[12px] font-semibold italic mt-[1.5px]">
                            {selectedLetter.kopAddressLine}
                          </div>
                        </div>
                      </div>
                      <div
                        className="mt-1 mb-3"
                        style={{
                          borderTop: '2.5px solid #000000',
                          borderBottom: '1px solid #000000',
                          height: '4px',
                        }}
                      />

                      {/* NOMOR & HAL */}
                      <table className="border-collapse mb-[18px] text-[14px]">
                        <tbody>
                          <tr>
                            <td className="w-[68px] align-top py-[1.5px]">Nomor</td>
                            <td className="w-[14px] align-top py-[1.5px]">:</td>
                            <td className="align-top py-[1.5px]">{selectedLetter.letterNumber}</td>
                          </tr>
                          {selectedLetter.attachment.trim() && (
                            <tr>
                              <td className="w-[68px] align-top py-[1.5px]">Lamp.</td>
                              <td className="w-[14px] align-top py-[1.5px]">:</td>
                              <td className="align-top py-[1.5px]">{selectedLetter.attachment}</td>
                            </tr>
                          )}
                          <tr>
                            <td className="w-[68px] align-top py-[1.5px]">Hal</td>
                            <td className="w-[14px] align-top py-[1.5px]">:</td>
                            <td className="align-top py-[1.5px]">{selectedLetter.subject}</td>
                          </tr>
                        </tbody>
                      </table>

                      {/* INDENTED LETTER BODY */}
                      <div className="pl-[42px] text-[14px]">
                        {/* TUJUAN SURAT */}
                        <div className="font-bold leading-[1.42] mb-[16px]">
                          <div>{selectedLetter.recipientLine1}</div>
                          {selectedLetter.recipientLine2 && (
                            <div>{selectedLetter.recipientLine2}</div>
                          )}
                          {selectedLetter.recipientLine3 && (
                            <div className="pl-[42px]">{selectedLetter.recipientLine3}</div>
                          )}
                        </div>

                        {/* SALAM PEMBUKA */}
                        {selectedLetter.openingGreeting && (
                          <div className="italic mb-[14px]">{selectedLetter.openingGreeting}</div>
                        )}

                        {/* PARAGRAF ISI */}
                        {selectedLetter.bodyContent
                          .split(/\n{2,}/)
                          .map((p) => p.trim())
                          .filter(Boolean)
                          .map((p, idx) => (
                            <p
                              key={idx}
                              className="mb-[12px] text-justify leading-[1.48] whitespace-pre-line"
                            >
                              {renderInlineBoldReact(p)}
                            </p>
                          ))}

                        {/* RINCIAN */}
                        {selectedLetter.detailRows.length > 0 && (
                          <table className="w-full border-collapse mt-[10px] mb-[14px] text-[14px]">
                            <tbody>
                              {selectedLetter.detailRows.map((row) => (
                                <tr key={row.id}>
                                  <td className="w-[108px] font-bold align-top py-[2.5px]">
                                    {row.label}
                                  </td>
                                  <td className="w-[16px] font-bold align-top py-[2.5px]">:</td>
                                  <td className="font-bold align-top py-[2.5px] whitespace-pre-line">
                                    {row.value}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        )}

                        {/* PARAGRAF PENUTUP */}
                        {selectedLetter.closingParagraph && (
                          <div className="mb-[16px] whitespace-pre-line leading-[1.48]">
                            {renderInlineBoldReact(selectedLetter.closingParagraph)}
                          </div>
                        )}

                        {/* SALAM PENUTUP */}
                        <div className="mb-[16px]">
                          {selectedLetter.closingMotto && (
                            <div className="italic underline">{selectedLetter.closingMotto}</div>
                          )}
                          {selectedLetter.closingGreeting && (
                            <div className="italic">{selectedLetter.closingGreeting}</div>
                          )}
                        </div>
                      </div>

                      {/* TANDA TANGAN & STEMPEL */}
                      <div className="flex justify-end mt-2.5 text-[14px]">
                        <div className="w-[255px] relative leading-[1.38]">
                          <div className="font-bold relative z-10">
                            {selectedLetter.city}, {formatDateIndonesian(selectedLetter.letterDate)}
                          </div>
                          <div className="relative z-10">{selectedLetter.signerTitle}</div>

                          <div className="h-[58px] relative">
                            {selectedLetter.showStamp && (
                              <div
                                onPointerDown={(e) => startDragOverlay(e, 'stamp', selectedLetter)}
                                style={{
                                  left: `${selectedLetter.stampOffsetX ?? DEFAULT_STAMP_X}px`,
                                  top: `${selectedLetter.stampOffsetY ?? DEFAULT_STAMP_Y}px`,
                                  width: `${selectedLetter.stampSize ?? DEFAULT_STAMP_SIZE}px`,
                                  height: `${selectedLetter.stampSize ?? DEFAULT_STAMP_SIZE}px`,
                                }}
                                title="Klik & geser posisi stempel"
                                className={`absolute z-20 cursor-grab active:cursor-grabbing select-none touch-none rounded-full transition-shadow ${
                                  draggingTarget === 'stamp'
                                    ? 'ring-2 ring-blue-500 ring-dashed bg-blue-50/10'
                                    : 'hover:outline-1 hover:outline-dashed hover:outline-blue-500'
                                }`}
                              >
                                {(sharedAssets?.customStampUrl || selectedLetter.customStampUrl) ? (
                                  <img
                                    src={sharedAssets?.customStampUrl || selectedLetter.customStampUrl}
                                    alt="Stempel"
                                    draggable={false}
                                    className="w-full h-full object-contain opacity-85 mix-blend-multiply pointer-events-none"
                                  />
                                ) : (
                                  <MadrasahStampSvg
                                    uid={`preview-stamp-${selectedLetter.id}`}
                                    size={selectedLetter.stampSize ?? DEFAULT_STAMP_SIZE}
                                    className="w-full h-full opacity-85 -rotate-6 pointer-events-none"
                                  />
                                )}
                              </div>
                            )}

                            {selectedLetter.showSignature && (
                              <div
                                onPointerDown={(e) =>
                                  startDragOverlay(e, 'signature', selectedLetter)
                                }
                                style={{
                                  left: `${selectedLetter.signatureOffsetX ?? DEFAULT_SIGN_X}px`,
                                  top: `${selectedLetter.signatureOffsetY ?? DEFAULT_SIGN_Y}px`,
                                }}
                                title="Klik & geser posisi tanda tangan"
                                className={`absolute z-30 cursor-grab active:cursor-grabbing select-none touch-none rounded-md transition-shadow ${
                                  draggingTarget === 'signature'
                                    ? 'ring-2 ring-emerald-600 ring-dashed bg-emerald-50/15'
                                    : 'hover:outline-1 hover:outline-dashed hover:outline-emerald-600'
                                }`}
                              >
                                {(sharedAssets?.customSignatureUrl || selectedLetter.customSignatureUrl) ? (
                                  <img
                                    src={sharedAssets?.customSignatureUrl || selectedLetter.customSignatureUrl}
                                    alt="Tanda Tangan"
                                    draggable={false}
                                    style={{
                                      height: `${Math.round(
                                        (54 * (selectedLetter.signatureScale ?? DEFAULT_SIGN_SCALE)) /
                                          100
                                      )}px`,
                                      maxWidth: `${Math.round(
                                        (140 *
                                          (selectedLetter.signatureScale ?? DEFAULT_SIGN_SCALE)) /
                                          100
                                      )}px`,
                                    }}
                                    className="object-contain pointer-events-none"
                                  />
                                ) : (
                                  <MadrasahSignatureSvg
                                    scale={selectedLetter.signatureScale ?? DEFAULT_SIGN_SCALE}
                                    className="pointer-events-none"
                                  />
                                )}
                              </div>
                            )}
                          </div>

                          <div className="font-bold underline relative z-20">
                            {selectedLetter.signerName}
                          </div>
                          {selectedLetter.signerNip && (
                            <div className="font-bold relative z-20">
                              NIP : {selectedLetter.signerNip}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
      )}
    </div>
  );
};
