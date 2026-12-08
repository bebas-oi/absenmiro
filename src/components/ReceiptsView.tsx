import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Receipt,
  FileText,
  Plus,
  Printer,
  Download,
  Copy,
  Trash2,
  Smartphone,
  Wifi,
  Zap,
  Sparkles,
  ShoppingBag,
  Coffee,
  Wrench,
  Search,
  CheckCircle2,
  RotateCcw,
} from 'lucide-react';
import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import { useApp } from '../context/AppContext';
import { NotaDocument, NotaLineItem, StrukReceipt, StrukType } from '../types';
import {
  batchSaveCloudNotas,
  batchSaveCloudStruks,
  deleteCloudNota,
  deleteCloudStruk,
  saveCloudNota,
  saveCloudStruk,
  subscribeCloudNotas,
  subscribeCloudStruks,
} from '../services/firestoreService';
import { showConfirmDialog, showSuccessToast } from '../utils/alerts';
import { printHtmlDocument } from '../utils/printUtils';

const STRUK_STORAGE_KEY = 'mi_rowosari_struk_v1';
const NOTA_STORAGE_KEY = 'mi_rowosari_nota_v1';

const escapeHtml = (str: string | number | undefined | null) => {
  if (str === undefined || str === null) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
};

const formatCurrency = (val: number) =>
  new Intl.NumberFormat('id-ID', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(Math.round(val || 0));

const formatRupiah = (val: number) => `Rp ${formatCurrency(val)}`;

function terbilangAngka(n: number): string {
  const angka = Math.floor(Math.abs(n));
  if (angka === 0) return 'Nol';
  const satuan = [
    '',
    'Satu',
    'Dua',
    'Tiga',
    'Empat',
    'Lima',
    'Enam',
    'Tujuh',
    'Delapan',
    'Sembilan',
    'Sepuluh',
    'Sebelas',
  ];

  const convert = (x: number): string => {
    if (x < 12) return satuan[x];
    if (x < 20) return `${convert(x - 10)} Belas`;
    if (x < 100) {
      const puluhan = satuan[Math.floor(x / 10)] + ' Puluh';
      const sisa = x % 10;
      return sisa ? `${puluhan} ${convert(sisa)}` : puluhan;
    }
    if (x < 200) {
      const sisa = x - 100;
      return sisa ? `Seratus ${convert(sisa)}` : 'Seratus';
    }
    if (x < 1000) {
      const ratusan = satuan[Math.floor(x / 100)] + ' Ratus';
      const sisa = x % 100;
      return sisa ? `${ratusan} ${convert(sisa)}` : ratusan;
    }
    if (x < 2000) {
      const sisa = x - 1000;
      return sisa ? `Seribu ${convert(sisa)}` : 'Seribu';
    }
    if (x < 1000000) {
      const ribuan = convert(Math.floor(x / 1000)) + ' Ribu';
      const sisa = x % 1000;
      return sisa ? `${ribuan} ${convert(sisa)}` : ribuan;
    }
    if (x < 1000000000) {
      const jutaan = convert(Math.floor(x / 1000000)) + ' Juta';
      const sisa = x % 1000000;
      return sisa ? `${jutaan} ${convert(sisa)}` : jutaan;
    }
    const miliaran = convert(Math.floor(x / 1000000000)) + ' Miliar';
    const sisa = x % 1000000000;
    return sisa ? `${miliaran} ${convert(sisa)}` : miliaran;
  };

  return convert(angka).replace(/\s+/g, ' ').trim();
}

function terbilangRupiah(n: number): string {
  if (!n || n <= 0) return 'Nol Rupiah';
  return `${terbilangAngka(n)} Rupiah`;
}

function formatDateIndonesian(dateStr: string): string {
  if (!dateStr) return '-';
  try {
    return new Date(dateStr).toLocaleDateString('id-ID', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    });
  } catch {
    return dateStr;
  }
}

function generateRandomRef(prefix: string): string {
  const num = Math.floor(10000000 + Math.random() * 90000000);
  return `${prefix}-${num}`;
}

function createStrukFromTemplate(
  type: StrukType,
  academicYear: string,
  schoolName: string
): StrukReceipt {
  const today = new Date().toISOString().split('T')[0];
  const nowTime = new Date().toTimeString().slice(0, 8);
  const id = `struk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

  if (type === 'pulsa') {
    return {
      id,
      academicYear,
      type: 'pulsa',
      providerTitle: 'BERKAH CELL & PPOB',
      providerSubtitle: 'Agen Pulsa All Operator & Paket Data',
      providerAddress: 'Jl. Raya Rowosari, Limpung, Batang • Telp. 0852-2610-4455',
      transactionTitle: 'STRUK PEMBELIAN PULSA / PAKET DATA',
      receiptNumber: generateRandomRef('PLS'),
      transactionDate: today,
      transactionTime: nowTime,
      customerIdLabel: 'No. Handphone',
      customerIdValue: '0852-9012-3456',
      customerName: schoolName || 'MI ISLAMIYAH ROWOSARI',
      productLabel: 'Telkomsel Pulsa / Paket Data 100.000',
      periodOrSnLabel: 'SN / Ref',
      periodOrSnValue: '0491827364551029',
      baseAmount: 100000,
      adminFee: 2500,
      discount: 0,
      paymentMethod: 'TUNAI',
      cashierName: 'Kasir / Agen',
      statusLabel: 'TRANSAKSI BERHASIL',
      footerNote: 'Simpan struk ini sebagai bukti transaksi yang sah.\nTerima kasih telah bertransaksi.',
      paperSize: '58mm',
      updatedAt: Date.now(),
    };
  }

  if (type === 'internet') {
    return {
      id,
      academicYear,
      type: 'internet',
      providerTitle: 'LOKET PEMBAYARAN PPOB MANDIRI',
      providerSubtitle: 'Pembayaran Tagihan Internet & Telepon',
      providerAddress: 'Jl. Masjid Adiloko, Rowosari, Limpung, Batang',
      transactionTitle: 'STRUK PEMBAYARAN INTERNET / WI-FI',
      receiptNumber: generateRandomRef('NET'),
      transactionDate: today,
      transactionTime: nowTime,
      customerIdLabel: 'ID Pelanggan',
      customerIdValue: '142500881920',
      customerName: schoolName || 'MI ISLAMIYAH ROWOSARI',
      productLabel: 'IndiHome / Internet Madrasah 50 Mbps',
      periodOrSnLabel: 'Periode Bln',
      periodOrSnValue: new Date().toLocaleDateString('id-ID', { month: 'long', year: 'numeric' }).toUpperCase(),
      baseAmount: 350000,
      adminFee: 3500,
      discount: 0,
      paymentMethod: 'TUNAI / BOS',
      cashierName: 'Loket PPOB',
      statusLabel: 'PEMBAYARAN LUNAS',
      footerNote: 'Struk ini merupakan bukti pembayaran tagihan internet yang sah.\nCocok dilampirkan untuk SPJ Dana BOS.',
      paperSize: '80mm',
      updatedAt: Date.now(),
    };
  }

  if (type === 'listrik') {
    return {
      id,
      academicYear,
      type: 'listrik',
      providerTitle: 'LOKET PPOB RESMI PLN',
      providerSubtitle: 'Pembelian Token & Pembayaran Listrik',
      providerAddress: 'Kec. Limpung, Kab. Batang, Jawa Tengah',
      transactionTitle: 'STRUK PEMBELIAN TOKEN LISTRIK PLN',
      receiptNumber: generateRandomRef('PLN'),
      transactionDate: today,
      transactionTime: nowTime,
      customerIdLabel: 'IDPEL / No Meter',
      customerIdValue: '521048829103',
      customerName: schoolName || 'MI ISLAMIYAH ROWOSARI',
      productLabel: 'Token Listrik PLN Prabayar (R1/2200VA)',
      periodOrSnLabel: 'NO. TOKEN',
      periodOrSnValue: '4821-9034-1182-7745-2091',
      baseAmount: 200000,
      adminFee: 3000,
      discount: 0,
      paymentMethod: 'TUNAI',
      cashierName: 'Loket PLN',
      statusLabel: 'TRANSAKSI SUKSES',
      footerNote: 'Informasi hub. Call Center PLN 123.\nSimpan struk ini untuk arsip keuangan madrasah.',
      paperSize: '80mm',
      updatedAt: Date.now(),
    };
  }

  return {
    id,
    academicYear,
    type: 'custom',
    providerTitle: 'LOKET TRANSAKSI & PEMBAYARAN',
    providerSubtitle: 'Bukti Transaksi Pembayaran Resmi',
    providerAddress: 'Rowosari, Limpung, Kabupaten Batang',
    transactionTitle: 'STRUK BUKTI PEMBAYARAN',
    receiptNumber: generateRandomRef('TRX'),
    transactionDate: today,
    transactionTime: nowTime,
    customerIdLabel: 'ID / Referensi',
    customerIdValue: '001/MII-RWS/2026',
    customerName: schoolName || 'MI ISLAMIYAH ROWOSARI',
    productLabel: 'Pembayaran Jasa / Layanan',
    periodOrSnLabel: 'Keterangan',
    periodOrSnValue: 'Pembayaran Lunas',
    baseAmount: 150000,
    adminFee: 0,
    discount: 0,
    paymentMethod: 'TUNAI',
    cashierName: 'Kasir / Petugas',
    statusLabel: 'LUNAS',
    footerNote: 'Terima kasih atas kepercayaan Anda.',
    paperSize: '80mm',
    updatedAt: Date.now(),
  };
}

function createNotaFromTemplate(
  preset: 'atk' | 'konsumsi' | 'sarpras',
  academicYear: string,
  schoolName: string
): NotaDocument {
  const today = new Date().toISOString().split('T')[0];
  const id = `nota-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

  if (preset === 'atk') {
    return {
      id,
      academicYear,
      notaNumber: `ATK/${Math.floor(100 + Math.random() * 900)}/${new Date().getFullYear()}`,
      notaDate: today,
      storeName: 'TOKO ATK & PERCETAKAN MAJU JAYA',
      storeTagline: 'Menyediakan Alat Tulis Kantor, Kertas, Tinta Printer & Fotokopi',
      storeAddress: 'Jl. Raya Limpung No. 28, Kab. Batang',
      storePhone: '0852-2700-8899',
      buyerName: `Bendahara ${schoolName || 'MI Islamiyah Rowosari'}`,
      buyerAddress: 'Jl. Masjid Adiloko No. 03, Rowosari, Limpung',
      paymentStatus: 'LUNAS',
      items: [
        { id: 'it-1', itemName: 'Kertas HVS F4 70gr Sinar Dunia', qty: 4, unit: 'Rim', unitPrice: 55000 },
        { id: 'it-2', itemName: 'Tinta Printer Epson 003 (Hitam & Warna)', qty: 2, unit: 'Botol', unitPrice: 95000 },
        { id: 'it-3', itemName: 'Spidol Boardmarker Snowman Hitam', qty: 1, unit: 'Lusin', unitPrice: 84000 },
        { id: 'it-4', itemName: 'Map Plastik Kancing & Amplop Dinas', qty: 2, unit: 'Pak', unitPrice: 30000 },
      ],
      discount: 0,
      notes: 'Barang yang sudah dibeli sesuai pesanan madrasah. Terima kasih.',
      sellerName: 'Bagus / Kasir Toko',
      receiverName: 'Bendahara Madrasah',
      accentColor: 'blue',
      paperSize: 'A5',
      updatedAt: Date.now(),
    };
  }

  if (preset === 'konsumsi') {
    return {
      id,
      academicYear,
      notaNumber: `KNS/${Math.floor(100 + Math.random() * 900)}/${new Date().getFullYear()}`,
      notaDate: today,
      storeName: 'CATERING & SNACK BAROKAH',
      storeTagline: 'Melayani Nasi Box, Snack Rapat, & Konsumsi Acara Sekolah',
      storeAddress: 'Desa Rowosari RT 02 RW 01, Kec. Limpung, Batang',
      storePhone: '0856-4122-3344',
      buyerName: `Panitia Kegiatan ${schoolName || 'MI Islamiyah Rowosari'}`,
      buyerAddress: 'Rowosari, Limpung, Batang',
      paymentStatus: 'LUNAS',
      items: [
        { id: 'it-1', itemName: 'Snack Box Rapat Dewan Guru & Komite', qty: 25, unit: 'Kotak', unitPrice: 12000 },
        { id: 'it-2', itemName: 'Nasi Box Ayam Bakar + Lalapan', qty: 25, unit: 'Kotak', unitPrice: 25000 },
        { id: 'it-3', itemName: 'Air Mineral Gelas 240ml', qty: 2, unit: 'Dus', unitPrice: 22000 },
      ],
      discount: 0,
      notes: 'Pesanan konsumsi rapat penyusunan EDM & RKAM madrasah.',
      sellerName: 'Hj. Siti Aminah',
      receiverName: 'Bendahara BOS',
      accentColor: 'emerald',
      paperSize: 'A5',
      updatedAt: Date.now(),
    };
  }

  return {
    id,
    academicYear,
    notaNumber: `TB/${Math.floor(100 + Math.random() * 900)}/${new Date().getFullYear()}`,
    notaDate: today,
    storeName: 'TB. SUMBER REJEKI',
    storeTagline: 'Bahan Bangunan, Cat, Alat Kebersihan & Peralatan Listrik',
    storeAddress: 'Jl. Raya Bawang - Limpung Km. 2, Batang',
    storePhone: '0813-2500-7766',
    buyerName: schoolName || 'MI Islamiyah Rowosari',
    buyerAddress: 'Rowosari, Limpung, Batang',
    paymentStatus: 'TUNAI',
    items: [
      { id: 'it-1', itemName: 'Lampu LED Philips 18 Watt Putih', qty: 6, unit: 'Pcs', unitPrice: 42000 },
      { id: 'it-2', itemName: 'Sapu Lantai Ijuk & Pel Lantai Gagang', qty: 4, unit: 'Set', unitPrice: 45000 },
      { id: 'it-3', itemName: 'Tempat Sampah Terpilah Organik/Anorganik', qty: 3, unit: 'Unit', unitPrice: 75000 },
    ],
    discount: 0,
    notes: 'Pengadaan kebersihan & pemeliharaan ringan ruang kelas.',
    sellerName: 'H. Sudirman',
    receiverName: 'Sarpras Madrasah',
    accentColor: 'slate',
    paperSize: 'A5',
    updatedAt: Date.now(),
  };
}

const NOTA_THEME_STYLES: Record<
  NotaDocument['accentColor'],
  { border: string; headerBg: string; headerHex: string; badge: string; softBg: string }
> = {
  slate: {
    border: 'border-slate-700',
    headerBg: 'bg-slate-800',
    headerHex: '#1e293b',
    badge: 'text-slate-800 border-slate-700',
    softBg: '#f8fafc',
  },
  emerald: {
    border: 'border-emerald-700',
    headerBg: 'bg-emerald-700',
    headerHex: '#047857',
    badge: 'text-emerald-800 border-emerald-700',
    softBg: '#ecfdf5',
  },
  blue: {
    border: 'border-blue-800',
    headerBg: 'bg-blue-800',
    headerHex: '#1e40af',
    badge: 'text-blue-900 border-blue-800',
    softBg: '#eff6ff',
  },
  rose: {
    border: 'border-rose-700',
    headerBg: 'bg-rose-700',
    headerHex: '#be123c',
    badge: 'text-rose-800 border-rose-700',
    softBg: '#fff1f2',
  },
};

export const ReceiptsView: React.FC = () => {
  const { activeAcademicYear, settings } = useApp();
  const schoolName = settings.schoolName || 'MI Islamiyah Rowosari';

  const [activeSubTab, setActiveSubTab] = useState<'struk' | 'nota'>('struk');
  const [searchQuery, setSearchQuery] = useState('');

  const hadLocalStrukRef = useRef(false);
  const hadLocalNotaRef = useRef(false);

  // Load Struk list
  const [strukList, setStrukList] = useState<StrukReceipt[]>(() => {
    try {
      const saved = localStorage.getItem(STRUK_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          hadLocalStrukRef.current = true;
          return parsed;
        }
      }
    } catch {
      // ignore
    }
    return [
      createStrukFromTemplate('pulsa', activeAcademicYear, schoolName),
      createStrukFromTemplate('internet', activeAcademicYear, schoolName),
      createStrukFromTemplate('listrik', activeAcademicYear, schoolName),
    ];
  });

  // Load Nota list
  const [notaList, setNotaList] = useState<NotaDocument[]>(() => {
    try {
      const saved = localStorage.getItem(NOTA_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          hadLocalNotaRef.current = true;
          return parsed;
        }
      }
    } catch {
      // ignore
    }
    return [
      createNotaFromTemplate('atk', activeAcademicYear, schoolName),
      createNotaFromTemplate('konsumsi', activeAcademicYear, schoolName),
    ];
  });

  const strukListRef = useRef<StrukReceipt[]>(strukList);
  strukListRef.current = strukList;
  const notaListRef = useRef<NotaDocument[]>(notaList);
  notaListRef.current = notaList;
  const strukSaveTimersRef = useRef<Record<string, number>>({});
  const notaSaveTimersRef = useRef<Record<string, number>>({});
  const hasHandledInitialCloudStruksRef = useRef(false);
  const hasHandledInitialCloudNotasRef = useRef(false);

  const scheduleSaveStruk = (struk: StrukReceipt) => {
    const prevTimer = strukSaveTimersRef.current[struk.id];
    if (prevTimer) window.clearTimeout(prevTimer);
    strukSaveTimersRef.current[struk.id] = window.setTimeout(() => {
      delete strukSaveTimersRef.current[struk.id];
      saveCloudStruk(struk).catch((err) => console.warn('[Receipts] Struk cloud save warning:', err));
    }, 450);
  };

  const scheduleSaveNota = (nota: NotaDocument) => {
    const prevTimer = notaSaveTimersRef.current[nota.id];
    if (prevTimer) window.clearTimeout(prevTimer);
    notaSaveTimersRef.current[nota.id] = window.setTimeout(() => {
      delete notaSaveTimersRef.current[nota.id];
      saveCloudNota(nota).catch((err) => console.warn('[Receipts] Nota cloud save warning:', err));
    }, 450);
  };

  useEffect(() => {
    const unsubStruks = subscribeCloudStruks((cloudStruks) => {
      const isInitial = !hasHandledInitialCloudStruksRef.current;
      hasHandledInitialCloudStruksRef.current = true;

      if (cloudStruks.length === 0) {
        if (isInitial && hadLocalStrukRef.current && strukListRef.current.length > 0) {
          batchSaveCloudStruks(strukListRef.current).catch((err) =>
            console.warn('[Receipts] Initial struk seed warning:', err)
          );
        }
        return;
      }

      if (isInitial && hadLocalStrukRef.current) {
        const cloudMap = new Map(cloudStruks.map((c) => [c.id, c]));
        const unsynced = strukListRef.current.filter((ls) => {
          const cs = cloudMap.get(ls.id);
          return !cs || (ls.updatedAt || 0) > (cs.updatedAt || 0);
        });
        if (unsynced.length > 0) {
          batchSaveCloudStruks(unsynced).catch((err) =>
            console.warn('[Receipts] Push unsynced struk warning:', err)
          );
        }
      }

      setStrukList((prev) => {
        const prevMap = new Map<string, StrukReceipt>(prev.map((p) => [p.id, p]));
        return cloudStruks.map((cs) => {
          const local = prevMap.get(cs.id);
          if (local && strukSaveTimersRef.current[cs.id] && (local.updatedAt || 0) > (cs.updatedAt || 0)) {
            return local;
          }
          return cs;
        });
      });
    });

    const unsubNotas = subscribeCloudNotas((cloudNotas) => {
      const isInitial = !hasHandledInitialCloudNotasRef.current;
      hasHandledInitialCloudNotasRef.current = true;

      if (cloudNotas.length === 0) {
        if (isInitial && hadLocalNotaRef.current && notaListRef.current.length > 0) {
          batchSaveCloudNotas(notaListRef.current).catch((err) =>
            console.warn('[Receipts] Initial nota seed warning:', err)
          );
        }
        return;
      }

      if (isInitial && hadLocalNotaRef.current) {
        const cloudMap = new Map<string, NotaDocument>(cloudNotas.map((c) => [c.id, c]));
        const unsynced = notaListRef.current.filter((ln) => {
          const cn = cloudMap.get(ln.id);
          return !cn || (ln.updatedAt || 0) > (cn.updatedAt || 0);
        });
        if (unsynced.length > 0) {
          batchSaveCloudNotas(unsynced).catch((err) =>
            console.warn('[Receipts] Push unsynced nota warning:', err)
          );
        }
      }

      setNotaList((prev) => {
        const prevMap = new Map<string, NotaDocument>(prev.map((p) => [p.id, p]));
        return cloudNotas.map((cn) => {
          const local = prevMap.get(cn.id);
          if (local && notaSaveTimersRef.current[cn.id] && (local.updatedAt || 0) > (cn.updatedAt || 0)) {
            return local;
          }
          return cn;
        });
      });
    });

    return () => {
      unsubStruks();
      unsubNotas();
      Object.keys(strukSaveTimersRef.current).forEach((id) => {
        window.clearTimeout(strukSaveTimersRef.current[id]);
      });
      Object.keys(notaSaveTimersRef.current).forEach((id) => {
        window.clearTimeout(notaSaveTimersRef.current[id]);
      });
    };
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(STRUK_STORAGE_KEY, JSON.stringify(strukList));
    } catch {
      // ignore
    }
  }, [strukList]);

  useEffect(() => {
    try {
      localStorage.setItem(NOTA_STORAGE_KEY, JSON.stringify(notaList));
    } catch {
      // ignore
    }
  }, [notaList]);

  // Seed active academic year automatically if user switches to a year with zero items (only after initial cloud check)
  useEffect(() => {
    if (!hasHandledInitialCloudStruksRef.current) return;
    const hasYearStruk = strukList.some((s) => s.academicYear === activeAcademicYear);
    if (!hasYearStruk) {
      const defaults = [
        createStrukFromTemplate('pulsa', activeAcademicYear, schoolName),
        createStrukFromTemplate('internet', activeAcademicYear, schoolName),
      ];
      setStrukList((prev) => [...defaults, ...prev]);
      batchSaveCloudStruks(defaults).catch(() => {});
    }
    if (!hasHandledInitialCloudNotasRef.current) return;
    const hasYearNota = notaList.some((n) => n.academicYear === activeAcademicYear);
    if (!hasYearNota) {
      const defNota = createNotaFromTemplate('atk', activeAcademicYear, schoolName);
      setNotaList((prev) => [defNota, ...prev]);
      saveCloudNota(defNota).catch(() => {});
    }
  }, [activeAcademicYear, schoolName]); // eslint-disable-line react-hooks/exhaustive-deps

  // Filtered per active year
  const yearStruks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return strukList.filter((s) => {
      if (s.academicYear !== activeAcademicYear) return false;
      if (!q) return true;
      return (
        s.transactionTitle.toLowerCase().includes(q) ||
        s.providerTitle.toLowerCase().includes(q) ||
        s.productLabel.toLowerCase().includes(q) ||
        s.receiptNumber.toLowerCase().includes(q) ||
        s.customerIdValue.toLowerCase().includes(q)
      );
    });
  }, [strukList, activeAcademicYear, searchQuery]);

  const yearNotas = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return notaList.filter((n) => {
      if (n.academicYear !== activeAcademicYear) return false;
      if (!q) return true;
      return (
        n.storeName.toLowerCase().includes(q) ||
        n.notaNumber.toLowerCase().includes(q) ||
        n.buyerName.toLowerCase().includes(q) ||
        n.items.some((i) => i.itemName.toLowerCase().includes(q))
      );
    });
  }, [notaList, activeAcademicYear, searchQuery]);

  const [selectedStrukId, setSelectedStrukId] = useState<string>('');
  const [selectedNotaId, setSelectedNotaId] = useState<string>('');

  useEffect(() => {
    if (yearStruks.length > 0 && !yearStruks.some((s) => s.id === selectedStrukId)) {
      setSelectedStrukId(yearStruks[0].id);
    }
  }, [yearStruks, selectedStrukId]);

  useEffect(() => {
    if (yearNotas.length > 0 && !yearNotas.some((n) => n.id === selectedNotaId)) {
      setSelectedNotaId(yearNotas[0].id);
    }
  }, [yearNotas, selectedNotaId]);

  const selectedStruk = useMemo(
    () => yearStruks.find((s) => s.id === selectedStrukId) || yearStruks[0] || null,
    [yearStruks, selectedStrukId]
  );

  const selectedNota = useMemo(
    () => yearNotas.find((n) => n.id === selectedNotaId) || yearNotas[0] || null,
    [yearNotas, selectedNotaId]
  );

  // =========================================================================
  // STRUK HANDLERS
  // =========================================================================
  const handleAddStruk = (type: StrukType) => {
    const created = createStrukFromTemplate(type, activeAcademicYear, schoolName);
    setStrukList((prev) => [created, ...prev]);
    setSelectedStrukId(created.id);
    saveCloudStruk(created).catch(() => {});
    showSuccessToast(`Template ${created.transactionTitle} ditambahkan.`);
  };

  const handleDuplicateStruk = (src: StrukReceipt) => {
    const copy: StrukReceipt = {
      ...src,
      id: `struk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      receiptNumber: generateRandomRef(src.type === 'internet' ? 'NET' : src.type === 'pulsa' ? 'PLS' : 'TRX'),
      updatedAt: Date.now(),
    };
    setStrukList((prev) => [copy, ...prev]);
    setSelectedStrukId(copy.id);
    saveCloudStruk(copy).catch(() => {});
    showSuccessToast('Struk berhasil diduplikasi.');
  };

  const handleDeleteStruk = async (id: string) => {
    const ok = await showConfirmDialog('Hapus Struk?', 'Struk yang dipilih akan dihapus permanen.');
    if (!ok) return;
    setStrukList((prev) => prev.filter((s) => s.id !== id));
    deleteCloudStruk(id).catch(() => {});
    showSuccessToast('Struk berhasil dihapus.');
  };

  const updateStrukField = <K extends keyof StrukReceipt>(
    id: string,
    field: K,
    value: StrukReceipt[K]
  ) => {
    let updatedTarget: StrukReceipt | null = null;
    setStrukList((prev) =>
      prev.map((s) => {
        if (s.id !== id) return s;
        updatedTarget = { ...s, [field]: value, updatedAt: Date.now() };
        return updatedTarget;
      })
    );
    if (updatedTarget) scheduleSaveStruk(updatedTarget);
  };

  const buildStrukHtml = (struk: StrukReceipt) => {
    const totalPay = Math.max(0, (Number(struk.baseAmount) || 0) + (Number(struk.adminFee) || 0) - (Number(struk.discount) || 0));
    const formattedDate = struk.transactionDate
      ? new Date(struk.transactionDate).toLocaleDateString('id-ID', {
          day: '2-digit',
          month: '2-digit',
          year: 'numeric',
        })
      : '-';

    if (struk.paperSize === '11x20cm') {
      return `
        <!DOCTYPE html>
        <html lang="id">
          <head>
            <meta charset="utf-8">
            <title>${escapeHtml(struk.transactionTitle)} - ${escapeHtml(struk.receiptNumber)}</title>
            <style>
              @page { size: 200mm 110mm; margin: 5mm; }
              * { box-sizing: border-box; }
              body {
                font-family: 'Courier New', Courier, monospace;
                color: #000000;
                margin: 0;
                padding: 4px;
                background: #ffffff;
                display: flex;
                justify-content: center;
                align-items: center;
              }
              .struk-box {
                width: 188mm;
                min-height: 94mm;
                max-height: 99mm;
                border: 1.5px solid #1e293b;
                border-radius: 4px;
                padding: 10px 14px;
                font-size: 11px;
                line-height: 1.38;
                display: flex;
                flex-direction: column;
                justify-content: space-between;
                background: #ffffff;
              }
              .wide-header {
                display: flex;
                justify-content: space-between;
                align-items: flex-start;
                gap: 16px;
                border-bottom: 1.5px dashed #000000;
                padding-bottom: 7px;
                margin-bottom: 8px;
              }
              .wide-provider-title {
                font-size: 13.5px;
                font-weight: bold;
                text-transform: uppercase;
                letter-spacing: 0.4px;
              }
              .wide-tx-box {
                text-align: right;
                min-width: 68mm;
              }
              .wide-tx-title {
                font-size: 12.5px;
                font-weight: bold;
                text-transform: uppercase;
                margin-bottom: 3px;
              }
              .wide-meta-line {
                font-size: 10px;
                line-height: 1.35;
              }
              .wide-body {
                display: grid;
                grid-template-columns: 1.15fr 0.85fr;
                gap: 14px;
                flex: 1;
              }
              .wide-col-left {
                border-right: 1px dashed #64748b;
                padding-right: 12px;
              }
              .wide-col-title {
                font-size: 9.5px;
                font-weight: bold;
                text-transform: uppercase;
                letter-spacing: 0.5px;
                color: #334155;
                border-bottom: 1px dotted #94a3b8;
                padding-bottom: 2px;
                margin-bottom: 6px;
              }
              .row {
                display: flex;
                justify-content: space-between;
                align-items: flex-start;
                gap: 8px;
                margin-bottom: 3.5px;
              }
              .row-label { color: #1e293b; white-space: nowrap; }
              .row-val { text-align: right; font-weight: bold; word-break: break-word; }
              .wide-total-box {
                border: 1.5px solid #000000;
                background: #f1f5f9;
                padding: 5px 8px;
                margin: 6px 0 4px 0;
                display: flex;
                justify-content: space-between;
                align-items: center;
                font-size: 13px;
                font-weight: bold;
              }
              .wide-footer {
                border-top: 1.5px dashed #000000;
                padding-top: 7px;
                margin-top: 8px;
                display: flex;
                justify-content: space-between;
                align-items: center;
                gap: 12px;
              }
              .wide-status-box {
                border: 1.5px solid #000000;
                padding: 4px 10px;
                font-weight: bold;
                text-transform: uppercase;
                letter-spacing: 0.6px;
                font-size: 10.5px;
                white-space: nowrap;
              }
              .wide-note {
                flex: 1;
                text-align: center;
                font-size: 9.5px;
                color: #1e293b;
                white-space: pre-line;
              }
              .wide-sign {
                min-width: 112px;
                text-align: center;
                font-size: 9.5px;
              }
              .wide-sign-name {
                margin-top: 14px;
                font-weight: bold;
                border-top: 1px dotted #334155;
                padding-top: 2px;
              }
            </style>
          </head>
          <body>
            <div class="struk-box">
              <div class="wide-header">
                <div>
                  <div class="wide-provider-title">${escapeHtml(struk.providerTitle)}</div>
                  ${struk.providerSubtitle ? `<div style="font-size:10.5px;font-weight:bold;">${escapeHtml(struk.providerSubtitle)}</div>` : ''}
                  ${struk.providerAddress ? `<div style="font-size:9.5px;color:#334155;margin-top:2px;">${escapeHtml(struk.providerAddress)}</div>` : ''}
                </div>
                <div class="wide-tx-box">
                  <div class="wide-tx-title">${escapeHtml(struk.transactionTitle)}</div>
                  <div class="wide-meta-line">NO. REF : <strong>${escapeHtml(struk.receiptNumber)}</strong></div>
                  <div class="wide-meta-line">TGL/JAM : <strong>${formattedDate} ${escapeHtml(struk.transactionTime)}</strong></div>
                  <div class="wide-meta-line">KASIR &nbsp;&nbsp;: <strong>${escapeHtml(struk.cashierName)}</strong></div>
                </div>
              </div>

              <div class="wide-body">
                <div class="wide-col-left">
                  <div class="wide-col-title">Detail Pelanggan &amp; Layanan</div>
                  <div class="row"><span class="row-label">${escapeHtml(struk.customerIdLabel)}</span><span class="row-val">${escapeHtml(struk.customerIdValue)}</span></div>
                  <div class="row"><span class="row-label">NAMA PELANGGAN</span><span class="row-val">${escapeHtml(struk.customerName)}</span></div>
                  <div class="row"><span class="row-label">PRODUK / LAYANAN</span><span class="row-val">${escapeHtml(struk.productLabel)}</span></div>
                  ${struk.periodOrSnValue ? `<div class="row"><span class="row-label">${escapeHtml(struk.periodOrSnLabel)}</span><span class="row-val">${escapeHtml(struk.periodOrSnValue)}</span></div>` : ''}
                </div>

                <div class="wide-col-right">
                  <div class="wide-col-title">Rincian Pembayaran</div>
                  <div class="row"><span class="row-label">NOMINAL / TAGIHAN</span><span class="row-val">${formatRupiah(struk.baseAmount)}</span></div>
                  <div class="row"><span class="row-label">BIAYA ADMIN</span><span class="row-val">${formatRupiah(struk.adminFee)}</span></div>
                  ${Number(struk.discount) > 0 ? `<div class="row"><span class="row-label">POTONGAN</span><span class="row-val">-${formatRupiah(struk.discount)}</span></div>` : ''}
                  <div class="wide-total-box">
                    <span>TOTAL BAYAR</span>
                    <span>${formatRupiah(totalPay)}</span>
                  </div>
                  <div class="row"><span class="row-label">METODE BAYAR</span><span class="row-val">${escapeHtml(struk.paymentMethod)}</span></div>
                </div>
              </div>

              <div class="wide-footer">
                <div class="wide-status-box">*** ${escapeHtml(struk.statusLabel)} ***</div>
                <div class="wide-note">${escapeHtml(struk.footerNote)}</div>
                <div class="wide-sign">
                  <div>Petugas / Loket</div>
                  <div class="wide-sign-name">${escapeHtml(struk.cashierName || 'Kasir')}</div>
                </div>
              </div>
            </div>
          </body>
        </html>
      `;
    }

    const widthMm = struk.paperSize === '58mm' ? '58mm' : struk.paperSize === '80mm' ? '80mm' : '210mm';
    const boxWidth = struk.paperSize === '58mm' ? '52mm' : struk.paperSize === '80mm' ? '72mm' : '105mm';
    const fontSize = struk.paperSize === '58mm' ? '10px' : '11.5px';

    return `
      <!DOCTYPE html>
      <html lang="id">
        <head>
          <meta charset="utf-8">
          <title>${escapeHtml(struk.transactionTitle)} - ${escapeHtml(struk.receiptNumber)}</title>
          <style>
            @page { size: ${struk.paperSize === 'A4' ? 'A4 portrait' : `${widthMm} auto`}; margin: ${struk.paperSize === 'A4' ? '16mm' : '3mm'}; }
            body {
              font-family: 'Courier New', Courier, monospace;
              color: #000000;
              margin: 0;
              padding: ${struk.paperSize === 'A4' ? '20px' : '4px'};
              background: #ffffff;
              display: flex;
              justify-content: center;
            }
            .struk-box {
              width: ${boxWidth};
              font-size: ${fontSize};
              line-height: 1.45;
              ${struk.paperSize === 'A4' ? 'border: 1.5px dashed #334155; padding: 18px 20px; border-radius: 6px;' : ''}
            }
            .center { text-align: center; }
            .bold { font-weight: bold; }
            .dash { border-top: 1px dashed #000000; margin: 7px 0; }
            .double-dash { border-top: 2px dashed #000000; margin: 8px 0; }
            .row { display: flex; justify-content: space-between; align-items: flex-start; gap: 6px; margin-bottom: 2px; }
            .row-label { color: #1e293b; white-space: nowrap; }
            .row-val { text-align: right; font-weight: bold; word-break: break-word; }
            .total-row { font-size: ${struk.paperSize === '58mm' ? '12px' : '13.5px'}; font-weight: bold; margin-top: 4px; }
            .status-box {
              text-align: center;
              font-weight: bold;
              border: 1px solid #000;
              padding: 4px 6px;
              margin: 8px 0;
              text-transform: uppercase;
              letter-spacing: 0.5px;
            }
          </style>
        </head>
        <body>
          <div class="struk-box">
            <div class="center">
              <div class="bold" style="font-size:1.15em;text-transform:uppercase;">${escapeHtml(struk.providerTitle)}</div>
              ${struk.providerSubtitle ? `<div style="font-size:0.9em;">${escapeHtml(struk.providerSubtitle)}</div>` : ''}
              ${struk.providerAddress ? `<div style="font-size:0.85em;">${escapeHtml(struk.providerAddress)}</div>` : ''}
            </div>
            <div class="double-dash"></div>
            <div class="center bold" style="text-transform:uppercase;margin-bottom:4px;">
              ${escapeHtml(struk.transactionTitle)}
            </div>
            <div class="dash"></div>

            <div class="row"><span class="row-label">TGL / JAM</span><span class="row-val">${formattedDate} ${escapeHtml(struk.transactionTime)}</span></div>
            <div class="row"><span class="row-label">NO. REF</span><span class="row-val">${escapeHtml(struk.receiptNumber)}</span></div>
            <div class="row"><span class="row-label">KASIR</span><span class="row-val">${escapeHtml(struk.cashierName)}</span></div>
            <div class="dash"></div>

            <div class="row"><span class="row-label">${escapeHtml(struk.customerIdLabel)}</span><span class="row-val">${escapeHtml(struk.customerIdValue)}</span></div>
            <div class="row"><span class="row-label">NAMA</span><span class="row-val">${escapeHtml(struk.customerName)}</span></div>
            <div class="row"><span class="row-label">PRODUK</span><span class="row-val">${escapeHtml(struk.productLabel)}</span></div>
            ${struk.periodOrSnValue ? `<div class="row"><span class="row-label">${escapeHtml(struk.periodOrSnLabel)}</span><span class="row-val">${escapeHtml(struk.periodOrSnValue)}</span></div>` : ''}

            <div class="dash"></div>
            <div class="row"><span class="row-label">NOMINAL / TAG</span><span class="row-val">${formatRupiah(struk.baseAmount)}</span></div>
            <div class="row"><span class="row-label">BIAYA ADMIN</span><span class="row-val">${formatRupiah(struk.adminFee)}</span></div>
            ${Number(struk.discount) > 0 ? `<div class="row"><span class="row-label">POTONGAN</span><span class="row-val">-${formatRupiah(struk.discount)}</span></div>` : ''}
            <div class="dash"></div>
            <div class="row total-row"><span>TOTAL BAYAR</span><span>${formatRupiah(totalPay)}</span></div>
            <div class="row"><span class="row-label">METODE BAYAR</span><span class="row-val">${escapeHtml(struk.paymentMethod)}</span></div>

            <div class="status-box">*** ${escapeHtml(struk.statusLabel)} ***</div>

            <div class="center" style="font-size:0.88em;white-space:pre-line;margin-top:6px;">
              ${escapeHtml(struk.footerNote)}
            </div>
          </div>
        </body>
      </html>
    `;
  };

  const handlePrintStruk = (struk: StrukReceipt) => {
    printHtmlDocument(buildStrukHtml(struk));
  };

  const handleDownloadStrukPdf = async (struk: StrukReceipt) => {
    const iframe = document.createElement('iframe');
    iframe.setAttribute('aria-hidden', 'true');
    iframe.style.cssText = 'position:fixed;left:-10000px;top:0;width:960px;height:1400px;border:0;';
    document.body.appendChild(iframe);
    try {
      const doc = iframe.contentDocument || iframe.contentWindow?.document;
      if (!doc) throw new Error('Iframe PDF error');
      doc.open();
      doc.write(buildStrukHtml(struk));
      doc.close();
      await new Promise((r) => setTimeout(r, 150));
      const target = doc.querySelector<HTMLElement>('.struk-box') || doc.body;
      const canvas = await html2canvas(target, { scale: 2, backgroundColor: '#ffffff', logging: false });

      if (struk.paperSize === '11x20cm') {
        const pageW = 200;
        const pageH = 110;
        const margin = 5;
        let imgW = pageW - margin * 2;
        let imgH = (canvas.height * imgW) / canvas.width;
        const maxH = pageH - margin * 2;
        if (imgH > maxH) {
          const scale = maxH / imgH;
          imgH = maxH;
          imgW = imgW * scale;
        }
        const pdf = new jsPDF({
          orientation: 'landscape',
          unit: 'mm',
          format: [pageW, pageH],
          compress: true,
        });
        const startX = (pageW - imgW) / 2;
        const startY = (pageH - imgH) / 2;
        pdf.addImage(canvas.toDataURL('image/jpeg', 0.95), 'JPEG', startX, startY, imgW, imgH);
        pdf.save(`Struk_${struk.type}_${struk.receiptNumber}_11x20cm.pdf`);
        showSuccessToast('PDF Struk (11 x 20 cm) berhasil diunduh!');
        return;
      }

      const pdfWidth = struk.paperSize === '58mm' ? 58 : struk.paperSize === '80mm' ? 80 : 210;
      const margin = struk.paperSize === 'A4' ? 15 : 3;
      const imgW = struk.paperSize === 'A4' ? 110 : pdfWidth - margin * 2;
      const imgH = (canvas.height * imgW) / canvas.width;
      const pageH = struk.paperSize === 'A4' ? 297 : Math.max(imgH + margin * 2 + 4, 80);
      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: [pdfWidth, pageH],
        compress: true,
      });
      const startX = struk.paperSize === 'A4' ? (210 - imgW) / 2 : margin;
      pdf.addImage(canvas.toDataURL('image/jpeg', 0.95), 'JPEG', startX, margin, imgW, imgH);
      pdf.save(`Struk_${struk.type}_${struk.receiptNumber}.pdf`);
      showSuccessToast('PDF Struk berhasil diunduh!');
    } finally {
      iframe.remove();
    }
  };

  // =========================================================================
  // NOTA HANDLERS
  // =========================================================================
  const handleAddNota = (preset: 'atk' | 'konsumsi' | 'sarpras') => {
    const created = createNotaFromTemplate(preset, activeAcademicYear, schoolName);
    setNotaList((prev) => [created, ...prev]);
    setSelectedNotaId(created.id);
    saveCloudNota(created).catch(() => {});
    showSuccessToast(`Nota baru (${created.storeName}) ditambahkan.`);
  };

  const handleDuplicateNota = (src: NotaDocument) => {
    const copy: NotaDocument = {
      ...src,
      id: `nota-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      notaNumber: `COPY-${src.notaNumber}`,
      items: src.items.map((it) => ({ ...it, id: `it-${Date.now()}-${Math.random().toString(36).slice(2, 6)}` })),
      updatedAt: Date.now(),
    };
    setNotaList((prev) => [copy, ...prev]);
    setSelectedNotaId(copy.id);
    saveCloudNota(copy).catch(() => {});
    showSuccessToast('Nota berhasil diduplikasi.');
  };

  const handleDeleteNota = async (id: string) => {
    const ok = await showConfirmDialog('Hapus Nota?', 'Nota pembelian yang dipilih akan dihapus permanen.');
    if (!ok) return;
    setNotaList((prev) => prev.filter((n) => n.id !== id));
    deleteCloudNota(id).catch(() => {});
    showSuccessToast('Nota berhasil dihapus.');
  };

  const updateNotaField = <K extends keyof NotaDocument>(
    id: string,
    field: K,
    value: NotaDocument[K]
  ) => {
    let updatedTarget: NotaDocument | null = null;
    setNotaList((prev) =>
      prev.map((n) => {
        if (n.id !== id) return n;
        updatedTarget = { ...n, [field]: value, updatedAt: Date.now() };
        return updatedTarget;
      })
    );
    if (updatedTarget) scheduleSaveNota(updatedTarget);
  };

  const updateNotaItem = (
    notaId: string,
    itemId: string,
    field: keyof NotaLineItem,
    value: string | number
  ) => {
    let updatedTarget: NotaDocument | null = null;
    setNotaList((prev) =>
      prev.map((n) => {
        if (n.id !== notaId) return n;
        updatedTarget = {
          ...n,
          items: n.items.map((it) => (it.id === itemId ? { ...it, [field]: value } : it)),
          updatedAt: Date.now(),
        };
        return updatedTarget;
      })
    );
    if (updatedTarget) scheduleSaveNota(updatedTarget);
  };

  const addNotaItemRow = (notaId: string) => {
    let updatedTarget: NotaDocument | null = null;
    setNotaList((prev) =>
      prev.map((n) => {
        if (n.id !== notaId) return n;
        updatedTarget = {
          ...n,
          items: [
            ...n.items,
            {
              id: `it-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
              itemName: 'Item Barang / Jasa Baru',
              qty: 1,
              unit: 'Pcs',
              unitPrice: 10000,
            },
          ],
          updatedAt: Date.now(),
        };
        return updatedTarget;
      })
    );
    if (updatedTarget) scheduleSaveNota(updatedTarget);
  };

  const removeNotaItemRow = (notaId: string, itemId: string) => {
    let updatedTarget: NotaDocument | null = null;
    setNotaList((prev) =>
      prev.map((n) => {
        if (n.id !== notaId) return n;
        if (n.items.length <= 1) return n;
        updatedTarget = {
          ...n,
          items: n.items.filter((it) => it.id !== itemId),
          updatedAt: Date.now(),
        };
        return updatedTarget;
      })
    );
    if (updatedTarget) scheduleSaveNota(updatedTarget);
  };

  const computeNotaTotals = (nota: NotaDocument) => {
    const subtotal = nota.items.reduce(
      (acc, it) => acc + (Number(it.qty) || 0) * (Number(it.unitPrice) || 0),
      0
    );
    const discount = Number(nota.discount) || 0;
    const grandTotal = Math.max(0, subtotal - discount);
    return { subtotal, discount, grandTotal };
  };

  const buildNotaSheetSection = (nota: NotaDocument) => {
    const theme = NOTA_THEME_STYLES[nota.accentColor || 'blue'];
    const { subtotal, discount, grandTotal } = computeNotaTotals(nota);
    const formattedDate = formatDateIndonesian(nota.notaDate);

    const rowsHtml = nota.items
      .map(
        (it, idx) => `
        <tr>
          <td style="text-align:center;">${idx + 1}</td>
          <td style="text-align:center;">${it.qty} ${escapeHtml(it.unit)}</td>
          <td style="font-weight:600;">${escapeHtml(it.itemName)}</td>
          <td style="text-align:right;">${formatCurrency(it.unitPrice)}</td>
          <td style="text-align:right;font-weight:700;">${formatCurrency((Number(it.qty) || 0) * (Number(it.unitPrice) || 0))}</td>
        </tr>
      `
      )
      .join('');

    const emptyPaddingRows =
      nota.items.length < 5
        ? Array.from({ length: 5 - nota.items.length })
            .map(
              () => `
            <tr>
              <td>&nbsp;</td><td></td><td></td><td></td><td></td>
            </tr>
          `
            )
            .join('')
        : '';

    return `
      <div class="nota-card" style="border:2px solid ${theme.headerHex};padding:14px 16px;background:#fff;position:relative;page-break-inside:avoid;">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid ${theme.headerHex};padding-bottom:8px;margin-bottom:10px;gap:12px;">
          <div style="flex:1;">
            <div style="font-size:15px;font-weight:900;color:${theme.headerHex};text-transform:uppercase;letter-spacing:0.3px;">
              ${escapeHtml(nota.storeName)}
            </div>
            ${nota.storeTagline ? `<div style="font-size:10px;color:#334155;font-weight:600;margin-top:1px;">${escapeHtml(nota.storeTagline)}</div>` : ''}
            <div style="font-size:10px;color:#475569;margin-top:2px;">
              ${escapeHtml(nota.storeAddress)}${nota.storePhone ? ` &bull; Telp: ${escapeHtml(nota.storePhone)}` : ''}
            </div>
          </div>

          <div style="min-width:215px;font-size:10.5px;border:1px solid #cbd5e1;padding:6px 8px;background:${theme.softBg};">
            <div style="font-weight:900;font-size:12px;color:${theme.headerHex};text-align:center;border-bottom:1px solid #cbd5e1;padding-bottom:3px;margin-bottom:4px;">
              NOTA KONTAN / PEMBELIAN
            </div>
            <div><strong>No. Nota:</strong> ${escapeHtml(nota.notaNumber)}</div>
            <div><strong>Tanggal :</strong> ${escapeHtml(formattedDate)}</div>
            <div><strong>Kepada  :</strong> ${escapeHtml(nota.buyerName)}</div>
            ${nota.buyerAddress ? `<div style="font-size:9.5px;color:#475569;">${escapeHtml(nota.buyerAddress)}</div>` : ''}
          </div>
        </div>

        <table class="nota-table">
          <thead>
            <tr>
              <th style="width:32px;background:${theme.headerHex} !important;">No</th>
              <th style="width:82px;background:${theme.headerHex} !important;">Banyaknya</th>
              <th style="background:${theme.headerHex} !important;">Nama Barang / Uraian</th>
              <th style="width:95px;background:${theme.headerHex} !important;">Harga (Rp)</th>
              <th style="width:105px;background:${theme.headerHex} !important;">Jumlah (Rp)</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
            ${emptyPaddingRows}
          </tbody>
          <tfoot>
            ${
              discount > 0
                ? `
              <tr>
                <td colspan="4" style="text-align:right;font-weight:700;">Subtotal</td>
                <td style="text-align:right;font-weight:700;">${formatRupiah(subtotal)}</td>
              </tr>
              <tr>
                <td colspan="4" style="text-align:right;font-weight:700;">Potongan / Diskon</td>
                <td style="text-align:right;font-weight:700;">-${formatRupiah(discount)}</td>
              </tr>
            `
                : ''
            }
            <tr>
              <td colspan="4" style="text-align:right;font-weight:900;font-size:11.5px;background:${theme.softBg} !important;color:${theme.headerHex};">
                TOTAL PEMBAYARAN
              </td>
              <td style="text-align:right;font-weight:900;font-size:12px;background:${theme.softBg} !important;color:${theme.headerHex};">
                ${formatRupiah(grandTotal)}
              </td>
            </tr>
          </tfoot>
        </table>

        <div style="display:flex;justify-content:space-between;align-items:center;margin-top:8px;padding:6px 8px;background:${theme.softBg};border:1px dashed ${theme.headerHex};font-size:10.5px;">
          <div>
            <strong>Terbilang:</strong> <em>${escapeHtml(terbilangRupiah(grandTotal))}</em>
          </div>
          <div style="border:2px solid ${nota.paymentStatus === 'BELUM LUNAS' ? '#b91c1c' : theme.headerHex};color:${nota.paymentStatus === 'BELUM LUNAS' ? '#b91c1c' : theme.headerHex};padding:2px 10px;font-weight:900;font-size:11px;letter-spacing:1px;">
            ${escapeHtml(nota.paymentStatus)}
          </div>
        </div>

        ${nota.notes ? `<div style="font-size:9.5px;color:#475569;margin-top:6px;"><strong>Catatan:</strong> ${escapeHtml(nota.notes)}</div>` : ''}

        <div style="display:flex;justify-content:space-between;margin-top:14px;font-size:10.5px;padding:0 16px;">
          <div style="text-align:center;width:190px;">
            <div>Penerima / Pembeli,</div>
            <div style="height:42px;"></div>
            <div style="font-weight:bold;text-decoration:underline;">${escapeHtml(nota.receiverName)}</div>
          </div>
          <div style="text-align:center;width:190px;">
            <div>Hormat Kami / Toko,</div>
            <div style="height:42px;"></div>
            <div style="font-weight:bold;text-decoration:underline;">${escapeHtml(nota.sellerName)}</div>
          </div>
        </div>
      </div>
    `;
  };

  const buildNotaDocumentHtml = (notasToPrint: NotaDocument[], paperSize: NotaDocument['paperSize'], title: string) => {
    const pageSpec =
      paperSize === 'A5'
        ? 'A5 landscape'
        : paperSize === 'F4'
        ? '215mm 330mm'
        : 'A4 portrait';

    const sections = notasToPrint
      .map(
        (n, i) =>
          `<div class="nota-page" style="${
            i < notasToPrint.length - 1 && paperSize === 'A5' ? 'page-break-after:always;' : 'margin-bottom:18px;'
          }">${buildNotaSheetSection(n)}</div>`
      )
      .join('');

    return `
      <!DOCTYPE html>
      <html lang="id">
        <head>
          <meta charset="utf-8">
          <title>${escapeHtml(title)}</title>
          <style>
            @page { size: ${pageSpec}; margin: 10mm; }
            *, *::before, *::after {
              box-sizing: border-box;
              -webkit-print-color-adjust: exact !important;
              print-color-adjust: exact !important;
              color-adjust: exact !important;
            }
            body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; margin: 0; padding: 8px; background: #fff; }
            .nota-table { width: 100%; border-collapse: collapse; font-size: 10.5px; }
            .nota-table th { color: #ffffff !important; padding: 6px; border: 1px solid #475569; text-transform: uppercase; font-size: 9.5px; }
            .nota-table td { padding: 5px 6px; border: 1px solid #94a3b8; }
          </style>
        </head>
        <body>${sections}</body>
      </html>
    `;
  };

  const handlePrintNota = (nota: NotaDocument) => {
    printHtmlDocument(buildNotaDocumentHtml([nota], nota.paperSize, `Nota ${nota.notaNumber} - ${nota.storeName}`));
  };

  const handlePrintAllNotas = () => {
    if (yearNotas.length === 0) return;
    printHtmlDocument(
      buildNotaDocumentHtml(yearNotas, 'F4', `Kumpulan Nota Belanja TA ${activeAcademicYear}`)
    );
  };

  const handleDownloadNotaPdf = async (nota: NotaDocument) => {
    const iframe = document.createElement('iframe');
    iframe.setAttribute('aria-hidden', 'true');
    iframe.style.cssText = 'position:fixed;left:-10000px;top:0;width:960px;height:1400px;border:0;';
    document.body.appendChild(iframe);
    try {
      const doc = iframe.contentDocument || iframe.contentWindow?.document;
      if (!doc) throw new Error('Iframe PDF error');
      doc.open();
      doc.write(buildNotaDocumentHtml([nota], nota.paperSize, `Nota ${nota.notaNumber}`));
      doc.close();
      await new Promise((r) => setTimeout(r, 150));
      const target = doc.querySelector<HTMLElement>('.nota-card') || doc.body;
      const canvas = await html2canvas(target, { scale: 2, backgroundColor: '#ffffff', logging: false });
      const isA5 = nota.paperSize === 'A5';
      const pdf = new jsPDF({
        orientation: isA5 ? 'landscape' : 'portrait',
        unit: 'mm',
        format: isA5 ? 'a5' : nota.paperSize === 'F4' ? [215, 330] : 'a4',
        compress: true,
      });
      const pageW = isA5 ? 210 : nota.paperSize === 'F4' ? 215 : 210;
      const pageH = isA5 ? 148 : nota.paperSize === 'F4' ? 330 : 297;
      const margin = 10;
      const maxW = pageW - margin * 2;
      const maxH = pageH - margin * 2;
      let imgW = maxW;
      let imgH = (canvas.height * imgW) / canvas.width;
      if (imgH > maxH) {
        imgH = maxH;
        imgW = (canvas.width * imgH) / canvas.height;
      }
      pdf.addImage(canvas.toDataURL('image/jpeg', 0.94), 'JPEG', (pageW - imgW) / 2, margin, imgW, imgH);
      pdf.save(`Nota_${nota.notaNumber.replace(/[/\\]/g, '-')}.pdf`);
      showSuccessToast('PDF Nota berhasil diunduh!');
    } finally {
      iframe.remove();
    }
  };

  return (
    <div className="space-y-6 w-full font-['Plus_Jakarta_Sans',sans-serif]">
      {/* Header */}
      <div className="bg-white rounded-3xl border border-slate-200 p-5 sm:p-6 shadow-xs flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2 text-xs font-black uppercase tracking-wider text-emerald-700">
            <Receipt className="w-4 h-4" />
            <span>Administrasi Bukti Pembayaran &amp; SPJ Madrasah</span>
            <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-900 text-[10px]">
              TA {activeAcademicYear}
            </span>
          </div>
          <h2 className="text-xl sm:text-2xl font-black text-slate-900 uppercase tracking-tight mt-1">
            Cetak Struk &amp; Nota-Nota Pembelian
          </h2>
          <p className="text-xs text-slate-500 font-medium mt-0.5">
            Buat, edit, dan cetak struk pembelian pulsa, pembayaran internet/PLN, serta nota kontan belanja yang siap pakai.
          </p>
        </div>

        {/* Sub Tab Switcher */}
        <div className="flex items-center bg-slate-100 p-1.5 rounded-2xl border border-slate-200 self-start xl:self-auto shrink-0">
          <button
            type="button"
            onClick={() => setActiveSubTab('struk')}
            className={`px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider transition-all cursor-pointer flex items-center space-x-1.5 ${
              activeSubTab === 'struk'
                ? 'bg-white text-emerald-800 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Receipt className="w-4 h-4" />
            <span>Struk Pulsa &amp; Internet ({yearStruks.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('nota')}
            className={`px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider transition-all cursor-pointer flex items-center space-x-1.5 ${
              activeSubTab === 'nota'
                ? 'bg-white text-blue-800 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <FileText className="w-4 h-4" />
            <span>Nota-Nota Belanja ({yearNotas.length})</span>
          </button>
        </div>
      </div>

      {/* Quick Template Creator & Search Bar */}
      <div className="bg-white rounded-3xl border border-slate-200 p-4 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        {activeSubTab === 'struk' ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-black uppercase tracking-wider text-slate-500 mr-1">
              Buat Template Struk:
            </span>
            <button
              type="button"
              onClick={() => handleAddStruk('pulsa')}
              className="px-3.5 py-2 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black flex items-center space-x-1.5 cursor-pointer shadow-xs"
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span>+ Struk Pulsa</span>
            </button>
            <button
              type="button"
              onClick={() => handleAddStruk('internet')}
              className="px-3.5 py-2 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black flex items-center space-x-1.5 cursor-pointer shadow-xs"
            >
              <Wifi className="w-3.5 h-3.5" />
              <span>+ Struk Internet</span>
            </button>
            <button
              type="button"
              onClick={() => handleAddStruk('listrik')}
              className="px-3.5 py-2 rounded-2xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-black flex items-center space-x-1.5 cursor-pointer shadow-xs"
            >
              <Zap className="w-3.5 h-3.5" />
              <span>+ Token PLN</span>
            </button>
            <button
              type="button"
              onClick={() => handleAddStruk('custom')}
              className="px-3.5 py-2 rounded-2xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-black flex items-center space-x-1.5 cursor-pointer shadow-xs"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>+ Struk Custom</span>
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-black uppercase tracking-wider text-slate-500 mr-1">
              Buat Template Nota:
            </span>
            <button
              type="button"
              onClick={() => handleAddNota('atk')}
              className="px-3.5 py-2 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black flex items-center space-x-1.5 cursor-pointer shadow-xs"
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              <span>+ Nota ATK</span>
            </button>
            <button
              type="button"
              onClick={() => handleAddNota('konsumsi')}
              className="px-3.5 py-2 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black flex items-center space-x-1.5 cursor-pointer shadow-xs"
            >
              <Coffee className="w-3.5 h-3.5" />
              <span>+ Nota Konsumsi</span>
            </button>
            <button
              type="button"
              onClick={() => handleAddNota('sarpras')}
              className="px-3.5 py-2 rounded-2xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-black flex items-center space-x-1.5 cursor-pointer shadow-xs"
            >
              <Wrench className="w-3.5 h-3.5" />
              <span>+ Nota Sarpras / Toko</span>
            </button>
            {yearNotas.length > 0 && (
              <button
                type="button"
                onClick={handlePrintAllNotas}
                className="px-3.5 py-2 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 text-xs font-black flex items-center space-x-1.5 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5 text-emerald-700" />
                <span>Cetak Bundel ({yearNotas.length})</span>
              </button>
            )}
          </div>
        )}

        <div className="relative w-full lg:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder={
              activeSubTab === 'struk'
                ? 'Cari no. ref, produk, HP, ID...'
                : 'Cari toko, nomor nota, barang...'
            }
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-10 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-semibold text-slate-900 focus:bg-white focus:outline-hidden focus:border-emerald-600"
          />
        </div>
      </div>

      {/* ===================================================================== */}
      {/* TAB 1: STRUK PULSA, INTERNET, LISTRIK                                 */}
      {/* ===================================================================== */}
      {activeSubTab === 'struk' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Left: List & Editor */}
          <div className="xl:col-span-7 space-y-5">
            {/* Saved Struk Selector Cards */}
            <div className="bg-white rounded-3xl border border-slate-200 p-4 shadow-xs">
              <div className="text-[11px] font-black uppercase tracking-wider text-slate-500 mb-3">
                Daftar Struk Tersimpan ({yearStruks.length})
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[260px] overflow-y-auto pr-1">
                {yearStruks.map((st) => {
                  const isSel = selectedStruk?.id === st.id;
                  const total = Math.max(0, (Number(st.baseAmount) || 0) + (Number(st.adminFee) || 0) - (Number(st.discount) || 0));
                  return (
                    <div
                      key={st.id}
                      onClick={() => setSelectedStrukId(st.id)}
                      className={`p-3 rounded-2xl border transition-all cursor-pointer flex items-start justify-between gap-2 ${
                        isSel
                          ? 'bg-emerald-50/70 border-emerald-600 ring-2 ring-emerald-500/20'
                          : 'bg-slate-50 border-slate-200 hover:bg-white hover:border-slate-300'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center space-x-1.5">
                          <span className="px-2 py-0.5 rounded-md bg-slate-900 text-white text-[9px] font-black uppercase">
                            {st.type}
                          </span>
                          <span className="text-[10px] font-mono text-slate-500 truncate">
                            {st.receiptNumber}
                          </span>
                        </div>
                        <div className="text-xs font-extrabold text-slate-900 truncate mt-1">
                          {st.productLabel}
                        </div>
                        <div className="text-[11px] font-black text-emerald-700 mt-0.5">
                          {formatRupiah(total)} • {formatDateIndonesian(st.transactionDate)}
                        </div>
                      </div>
                      <div className="flex items-center space-x-1 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDuplicateStruk(st);
                          }}
                          className="p-1.5 rounded-lg bg-white hover:bg-blue-50 text-slate-600 hover:text-blue-700 border border-slate-200 cursor-pointer"
                          title="Duplikat Struk"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteStruk(st.id);
                          }}
                          className="p-1.5 rounded-lg bg-white hover:bg-rose-50 text-slate-600 hover:text-rose-700 border border-slate-200 cursor-pointer"
                          title="Hapus Struk"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Struk Form Editor */}
            {selectedStruk && (
              <div className="bg-white rounded-3xl border border-slate-200 p-5 sm:p-6 shadow-xs space-y-4 text-xs font-bold text-slate-700">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                  <div>
                    <h3 className="text-sm font-black uppercase tracking-tight text-slate-900">
                      Edit Isi Struk Transaksi
                    </h3>
                    <p className="text-[11px] text-slate-500 font-medium">
                      Semua teks &amp; angka di bawah ini langsung tampil pada pratinjau cetak di samping.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const resetObj = createStrukFromTemplate(selectedStruk.type, activeAcademicYear, schoolName);
                      setStrukList((prev) =>
                        prev.map((s) => (s.id === selectedStruk.id ? { ...resetObj, id: s.id } : s))
                      );
                      showSuccessToast('Isian struk direset ke contoh bawaan.');
                    }}
                    className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold flex items-center space-x-1 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Reset Contoh</span>
                  </button>
                </div>

                {/* Identitas Outlet / Loket */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block uppercase tracking-wider text-[10px] text-slate-500 mb-1">
                      Nama Konter / Loket / Outlet
                    </label>
                    <input
                      type="text"
                      value={selectedStruk.providerTitle}
                      onChange={(e) => updateStrukField(selectedStruk.id, 'providerTitle', e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-extrabold text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block uppercase tracking-wider text-[10px] text-slate-500 mb-1">
                      Sub-Judul Loket
                    </label>
                    <input
                      type="text"
                      value={selectedStruk.providerSubtitle}
                      onChange={(e) => updateStrukField(selectedStruk.id, 'providerSubtitle', e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-900"
                    />
                  </div>
                </div>

                <div>
                  <label className="block uppercase tracking-wider text-[10px] text-slate-500 mb-1">
                    Alamat / Kontak Konter
                  </label>
                  <input
                    type="text"
                    value={selectedStruk.providerAddress}
                    onChange={(e) => updateStrukField(selectedStruk.id, 'providerAddress', e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-900"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block uppercase tracking-wider text-[10px] text-slate-500 mb-1">
                      Judul Struk Transaksi
                    </label>
                    <input
                      type="text"
                      value={selectedStruk.transactionTitle}
                      onChange={(e) => updateStrukField(selectedStruk.id, 'transactionTitle', e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-extrabold text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block uppercase tracking-wider text-[10px] text-slate-500 mb-1">
                      Ukuran Kertas Cetak
                    </label>
                    <select
                      value={selectedStruk.paperSize}
                      onChange={(e) =>
                        updateStrukField(
                          selectedStruk.id,
                          'paperSize',
                          e.target.value as StrukReceipt['paperSize']
                        )
                      }
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-900 cursor-pointer"
                    >
                      <option value="58mm">Thermal 58mm</option>
                      <option value="80mm">Thermal 80mm</option>
                      <option value="A4">Kertas A4 (SPJ)</option>
                      <option value="11x20cm">Lebar Kesamping (11 x 20 cm)</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block uppercase tracking-wider text-[10px] text-slate-500 mb-1">
                      Nomor Referensi / Resi
                    </label>
                    <input
                      type="text"
                      value={selectedStruk.receiptNumber}
                      onChange={(e) => updateStrukField(selectedStruk.id, 'receiptNumber', e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-bold text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block uppercase tracking-wider text-[10px] text-slate-500 mb-1">
                      Tanggal Transaksi
                    </label>
                    <input
                      type="date"
                      value={selectedStruk.transactionDate}
                      onChange={(e) => updateStrukField(selectedStruk.id, 'transactionDate', e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block uppercase tracking-wider text-[10px] text-slate-500 mb-1">
                      Jam Transaksi
                    </label>
                    <input
                      type="text"
                      value={selectedStruk.transactionTime}
                      onChange={(e) => updateStrukField(selectedStruk.id, 'transactionTime', e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-bold text-slate-900"
                    />
                  </div>
                </div>

                {/* Pelanggan & Produk */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 bg-slate-50 rounded-2xl border border-slate-200">
                  <div>
                    <label className="block uppercase tracking-wider text-[10px] text-slate-500 mb-1">
                      Label Nomor / ID (Mis: No. HP / ID Pelanggan)
                    </label>
                    <input
                      type="text"
                      value={selectedStruk.customerIdLabel}
                      onChange={(e) => updateStrukField(selectedStruk.id, 'customerIdLabel', e.target.value)}
                      className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block uppercase tracking-wider text-[10px] text-slate-500 mb-1">
                      Isi Nomor HP / ID Pelanggan
                    </label>
                    <input
                      type="text"
                      value={selectedStruk.customerIdValue}
                      onChange={(e) => updateStrukField(selectedStruk.id, 'customerIdValue', e.target.value)}
                      className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-mono font-bold text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block uppercase tracking-wider text-[10px] text-slate-500 mb-1">
                      Nama Pelanggan / Pembeli
                    </label>
                    <input
                      type="text"
                      value={selectedStruk.customerName}
                      onChange={(e) => updateStrukField(selectedStruk.id, 'customerName', e.target.value)}
                      className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block uppercase tracking-wider text-[10px] text-slate-500 mb-1">
                      Nama Produk / Paket Layanan
                    </label>
                    <input
                      type="text"
                      value={selectedStruk.productLabel}
                      onChange={(e) => updateStrukField(selectedStruk.id, 'productLabel', e.target.value)}
                      className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block uppercase tracking-wider text-[10px] text-slate-500 mb-1">
                      Label SN / Periode / Token
                    </label>
                    <input
                      type="text"
                      value={selectedStruk.periodOrSnLabel}
                      onChange={(e) => updateStrukField(selectedStruk.id, 'periodOrSnLabel', e.target.value)}
                      className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block uppercase tracking-wider text-[10px] text-slate-500 mb-1">
                      Nilai SN / Periode / Token
                    </label>
                    <input
                      type="text"
                      value={selectedStruk.periodOrSnValue}
                      onChange={(e) => updateStrukField(selectedStruk.id, 'periodOrSnValue', e.target.value)}
                      className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-mono font-bold text-slate-900"
                    />
                  </div>
                </div>

                {/* Nominal & Biaya */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 bg-emerald-50/60 rounded-2xl border border-emerald-200">
                  <div>
                    <label className="block uppercase tracking-wider text-[10px] text-emerald-900 mb-1">
                      Nominal / Tagihan (Rp)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={selectedStruk.baseAmount}
                      onChange={(e) => updateStrukField(selectedStruk.id, 'baseAmount', Number(e.target.value) || 0)}
                      className="w-full px-3 py-2 bg-white border border-emerald-200 rounded-xl text-xs font-mono font-black text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block uppercase tracking-wider text-[10px] text-emerald-900 mb-1">
                      Biaya Admin (Rp)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={selectedStruk.adminFee}
                      onChange={(e) => updateStrukField(selectedStruk.id, 'adminFee', Number(e.target.value) || 0)}
                      className="w-full px-3 py-2 bg-white border border-emerald-200 rounded-xl text-xs font-mono font-black text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block uppercase tracking-wider text-[10px] text-emerald-900 mb-1">
                      Potongan / Diskon (Rp)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={selectedStruk.discount}
                      onChange={(e) => updateStrukField(selectedStruk.id, 'discount', Number(e.target.value) || 0)}
                      className="w-full px-3 py-2 bg-white border border-emerald-200 rounded-xl text-xs font-mono font-black text-slate-900"
                    />
                  </div>
                </div>

                {/* Kasir, Metode & Catatan */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block uppercase tracking-wider text-[10px] text-slate-500 mb-1">
                      Metode Bayar
                    </label>
                    <input
                      type="text"
                      value={selectedStruk.paymentMethod}
                      onChange={(e) => updateStrukField(selectedStruk.id, 'paymentMethod', e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block uppercase tracking-wider text-[10px] text-slate-500 mb-1">
                      Nama Kasir / Agen
                    </label>
                    <input
                      type="text"
                      value={selectedStruk.cashierName}
                      onChange={(e) => updateStrukField(selectedStruk.id, 'cashierName', e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block uppercase tracking-wider text-[10px] text-slate-500 mb-1">
                      Status Struk
                    </label>
                    <input
                      type="text"
                      value={selectedStruk.statusLabel}
                      onChange={(e) => updateStrukField(selectedStruk.id, 'statusLabel', e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-extrabold text-emerald-700"
                    />
                  </div>
                </div>

                <div>
                  <label className="block uppercase tracking-wider text-[10px] text-slate-500 mb-1">
                    Catatan Kaki Struk
                  </label>
                  <textarea
                    rows={2}
                    value={selectedStruk.footerNote}
                    onChange={(e) => updateStrukField(selectedStruk.id, 'footerNote', e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-900"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Right: Live Thermal / Wide Slip Receipt Preview */}
          <div className="xl:col-span-5 sticky top-6">
            {selectedStruk && (
              <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="bg-slate-900 text-white p-4 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-[10px] font-black uppercase tracking-widest text-emerald-400">
                      Pratinjau Struk (
                      {selectedStruk.paperSize === '11x20cm'
                        ? '11 x 20 cm • Lebar Kesamping'
                        : selectedStruk.paperSize}
                      )
                    </div>
                    <div className="text-sm font-black">
                      {selectedStruk.paperSize === '11x20cm'
                        ? 'Model Lebar Kesamping 20 x 11 cm'
                        : 'Siap Cetak Thermal / PDF'}
                    </div>
                  </div>
                  <div className="flex items-center space-x-2">
                    <button
                      type="button"
                      onClick={() => handleDownloadStrukPdf(selectedStruk)}
                      className="px-3 py-2 rounded-xl bg-slate-700 hover:bg-slate-600 text-white text-xs font-black flex items-center space-x-1 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>PDF</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handlePrintStruk(selectedStruk)}
                      className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black flex items-center space-x-1 cursor-pointer shadow-md"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>Cetak Struk</span>
                    </button>
                  </div>
                </div>

                {/* Quick paper format selector */}
                <div className="px-4 py-2.5 bg-slate-800 border-t border-slate-700 flex flex-wrap items-center gap-1.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mr-1">
                    Model Kertas:
                  </span>
                  {(
                    [
                      { value: '58mm', label: '58mm' },
                      { value: '80mm', label: '80mm' },
                      { value: 'A4', label: 'A4 (SPJ)' },
                      { value: '11x20cm', label: 'Lebar 11 x 20 cm' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => updateStrukField(selectedStruk.id, 'paperSize', opt.value)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-black transition-all cursor-pointer ${
                        selectedStruk.paperSize === opt.value
                          ? 'bg-emerald-500 text-white shadow-xs'
                          : 'bg-slate-700 text-slate-300 hover:bg-slate-600'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <div className="p-5 bg-slate-100 flex justify-center overflow-x-auto">
                  {(() => {
                    const totalPay = Math.max(
                      0,
                      (Number(selectedStruk.baseAmount) || 0) +
                        (Number(selectedStruk.adminFee) || 0) -
                        (Number(selectedStruk.discount) || 0)
                    );

                    if (selectedStruk.paperSize === '11x20cm') {
                      return (
                        <div className="w-full min-w-[540px] max-w-[660px] bg-white text-slate-900 p-4 shadow-md border-2 border-slate-700 rounded-md font-mono text-[10.5px] leading-snug">
                          {/* Wide Header */}
                          <div className="flex justify-between items-start gap-4 border-b-2 border-dashed border-slate-800 pb-2.5 mb-2.5">
                            <div>
                              <div className="font-black text-xs uppercase tracking-wide">
                                {selectedStruk.providerTitle}
                              </div>
                              {selectedStruk.providerSubtitle && (
                                <div className="text-[10px] font-bold text-slate-700">
                                  {selectedStruk.providerSubtitle}
                                </div>
                              )}
                              {selectedStruk.providerAddress && (
                                <div className="text-[9px] text-slate-500 mt-0.5">
                                  {selectedStruk.providerAddress}
                                </div>
                              )}
                            </div>
                            <div className="text-right shrink-0">
                              <div className="font-black uppercase text-[11.5px] text-slate-900">
                                {selectedStruk.transactionTitle}
                              </div>
                              <div className="text-[9.5px] text-slate-600 mt-0.5">
                                NO. REF: <span className="font-bold text-slate-900">{selectedStruk.receiptNumber}</span>
                              </div>
                              <div className="text-[9.5px] text-slate-600">
                                TGL/JAM: <span className="font-bold text-slate-900">{selectedStruk.transactionDate} {selectedStruk.transactionTime}</span>
                              </div>
                              <div className="text-[9.5px] text-slate-600">
                                KASIR: <span className="font-bold text-slate-900">{selectedStruk.cashierName}</span>
                              </div>
                            </div>
                          </div>

                          {/* 2-Column Body */}
                          <div className="grid grid-cols-12 gap-3.5">
                            <div className="col-span-7 border-r border-dashed border-slate-400 pr-3 space-y-1">
                              <div className="text-[9px] font-black uppercase tracking-wider text-slate-500 border-b border-dotted border-slate-300 pb-0.5 mb-1">
                                Detail Pelanggan &amp; Layanan
                              </div>
                              <div className="flex justify-between gap-2">
                                <span className="text-slate-600">{selectedStruk.customerIdLabel}</span>
                                <span className="font-bold text-right">{selectedStruk.customerIdValue}</span>
                              </div>
                              <div className="flex justify-between gap-2">
                                <span className="text-slate-600">NAMA PELANGGAN</span>
                                <span className="font-bold text-right">{selectedStruk.customerName}</span>
                              </div>
                              <div className="flex justify-between gap-2">
                                <span className="text-slate-600">PRODUK / LAYANAN</span>
                                <span className="font-bold text-right">{selectedStruk.productLabel}</span>
                              </div>
                              {selectedStruk.periodOrSnValue && (
                                <div className="flex justify-between gap-2">
                                  <span className="text-slate-600">{selectedStruk.periodOrSnLabel}</span>
                                  <span className="font-bold text-right break-all">
                                    {selectedStruk.periodOrSnValue}
                                  </span>
                                </div>
                              )}
                            </div>

                            <div className="col-span-5 space-y-1">
                              <div className="text-[9px] font-black uppercase tracking-wider text-slate-500 border-b border-dotted border-slate-300 pb-0.5 mb-1">
                                Rincian Pembayaran
                              </div>
                              <div className="flex justify-between gap-2">
                                <span className="text-slate-600">NOMINAL / TAG</span>
                                <span className="font-bold">{formatRupiah(selectedStruk.baseAmount)}</span>
                              </div>
                              <div className="flex justify-between gap-2">
                                <span className="text-slate-600">BIAYA ADMIN</span>
                                <span className="font-bold">{formatRupiah(selectedStruk.adminFee)}</span>
                              </div>
                              {Number(selectedStruk.discount) > 0 && (
                                <div className="flex justify-between gap-2 text-rose-700">
                                  <span>POTONGAN</span>
                                  <span className="font-bold">-{formatRupiah(selectedStruk.discount)}</span>
                                </div>
                              )}
                              <div className="flex justify-between items-center bg-slate-100 border border-slate-900 px-2 py-1 my-1 font-black text-[11px]">
                                <span>TOTAL BAYAR</span>
                                <span>{formatRupiah(totalPay)}</span>
                              </div>
                              <div className="flex justify-between gap-2">
                                <span className="text-slate-600">METODE</span>
                                <span className="font-bold">{selectedStruk.paymentMethod}</span>
                              </div>
                            </div>
                          </div>

                          {/* Wide Footer */}
                          <div className="border-t-2 border-dashed border-slate-800 pt-2.5 mt-3 flex items-center justify-between gap-3">
                            <div className="px-2.5 py-1 border border-slate-900 font-black uppercase text-[9.5px] tracking-wider whitespace-nowrap">
                              *** {selectedStruk.statusLabel} ***
                            </div>
                            <div className="text-center text-[9px] text-slate-600 whitespace-pre-line flex-1">
                              {selectedStruk.footerNote}
                            </div>
                            <div className="text-center text-[9px] min-w-[95px] shrink-0">
                              <div className="text-slate-500">Petugas / Loket</div>
                              <div className="mt-3 pt-0.5 border-t border-dotted border-slate-400 font-bold text-slate-900">
                                {selectedStruk.cashierName || 'Kasir'}
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    }

                    const previewWidthClass =
                      selectedStruk.paperSize === '58mm' ? 'max-w-[270px]' : 'max-w-[340px]';
                    return (
                      <div
                        className={`w-full ${previewWidthClass} bg-white text-slate-900 p-5 shadow-md border border-slate-200 font-mono text-[11px] leading-relaxed`}
                      >
                        <div className="text-center">
                          <div className="font-black text-xs uppercase tracking-wide">
                            {selectedStruk.providerTitle}
                          </div>
                          {selectedStruk.providerSubtitle && (
                            <div className="text-[10px] text-slate-600">{selectedStruk.providerSubtitle}</div>
                          )}
                          {selectedStruk.providerAddress && (
                            <div className="text-[9.5px] text-slate-500 mt-0.5">{selectedStruk.providerAddress}</div>
                          )}
                        </div>

                        <div className="border-t-2 border-dashed border-slate-800 my-2.5" />
                        <div className="text-center font-black uppercase text-[11px]">
                          {selectedStruk.transactionTitle}
                        </div>
                        <div className="border-t border-dashed border-slate-500 my-2" />

                        <div className="space-y-1">
                          <div className="flex justify-between gap-2">
                            <span className="text-slate-600">TGL / JAM</span>
                            <span className="font-bold text-right">
                              {selectedStruk.transactionDate} {selectedStruk.transactionTime}
                            </span>
                          </div>
                          <div className="flex justify-between gap-2">
                            <span className="text-slate-600">NO. REF</span>
                            <span className="font-bold text-right">{selectedStruk.receiptNumber}</span>
                          </div>
                          <div className="flex justify-between gap-2">
                            <span className="text-slate-600">KASIR</span>
                            <span className="font-bold text-right">{selectedStruk.cashierName}</span>
                          </div>
                        </div>

                        <div className="border-t border-dashed border-slate-500 my-2" />

                        <div className="space-y-1">
                          <div className="flex justify-between gap-2">
                            <span className="text-slate-600">{selectedStruk.customerIdLabel}</span>
                            <span className="font-bold text-right">{selectedStruk.customerIdValue}</span>
                          </div>
                          <div className="flex justify-between gap-2">
                            <span className="text-slate-600">NAMA</span>
                            <span className="font-bold text-right">{selectedStruk.customerName}</span>
                          </div>
                          <div className="flex justify-between gap-2">
                            <span className="text-slate-600">PRODUK</span>
                            <span className="font-bold text-right">{selectedStruk.productLabel}</span>
                          </div>
                          {selectedStruk.periodOrSnValue && (
                            <div className="flex justify-between gap-2">
                              <span className="text-slate-600">{selectedStruk.periodOrSnLabel}</span>
                              <span className="font-bold text-right break-all">
                                {selectedStruk.periodOrSnValue}
                              </span>
                            </div>
                          )}
                        </div>

                        <div className="border-t border-dashed border-slate-500 my-2" />

                        <div className="space-y-1">
                          <div className="flex justify-between">
                            <span className="text-slate-600">NOMINAL / TAG</span>
                            <span className="font-bold">{formatRupiah(selectedStruk.baseAmount)}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-slate-600">BIAYA ADMIN</span>
                            <span className="font-bold">{formatRupiah(selectedStruk.adminFee)}</span>
                          </div>
                          {Number(selectedStruk.discount) > 0 && (
                            <div className="flex justify-between text-rose-700">
                              <span>POTONGAN</span>
                              <span className="font-bold">-{formatRupiah(selectedStruk.discount)}</span>
                            </div>
                          )}
                          <div className="border-t border-dashed border-slate-500 my-1.5" />
                          <div className="flex justify-between text-xs font-black">
                            <span>TOTAL BAYAR</span>
                            <span>{formatRupiah(totalPay)}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-slate-600">METODE</span>
                            <span className="font-bold">{selectedStruk.paymentMethod}</span>
                          </div>
                        </div>

                        <div className="my-3 py-1.5 px-2 border border-slate-900 text-center font-black uppercase text-[10.5px] tracking-wider">
                          *** {selectedStruk.statusLabel} ***
                        </div>

                        <div className="text-center text-[9.5px] text-slate-600 whitespace-pre-line">
                          {selectedStruk.footerNote}
                        </div>
                      </div>
                    );
                  })()}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 2: NOTA-NOTA PEMBELIAN / BELANJA                                  */}
      {/* ===================================================================== */}
      {activeSubTab === 'nota' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Left: Nota List & Editor */}
          <div className="xl:col-span-6 space-y-5">
            {/* Saved Nota List */}
            <div className="bg-white rounded-3xl border border-slate-200 p-4 shadow-xs">
              <div className="text-[11px] font-black uppercase tracking-wider text-slate-500 mb-3">
                Daftar Nota Tersimpan ({yearNotas.length})
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[240px] overflow-y-auto pr-1">
                {yearNotas.map((nt) => {
                  const isSel = selectedNota?.id === nt.id;
                  const { grandTotal } = computeNotaTotals(nt);
                  return (
                    <div
                      key={nt.id}
                      onClick={() => setSelectedNotaId(nt.id)}
                      className={`p-3 rounded-2xl border transition-all cursor-pointer flex items-start justify-between gap-2 ${
                        isSel
                          ? 'bg-blue-50/70 border-blue-600 ring-2 ring-blue-500/20'
                          : 'bg-slate-50 border-slate-200 hover:bg-white hover:border-slate-300'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center space-x-1.5">
                          <span className="px-2 py-0.5 rounded-md bg-blue-700 text-white text-[9px] font-black uppercase">
                            {nt.paymentStatus}
                          </span>
                          <span className="text-[10px] font-mono text-slate-500 truncate">
                            {nt.notaNumber}
                          </span>
                        </div>
                        <div className="text-xs font-extrabold text-slate-900 truncate mt-1">
                          {nt.storeName}
                        </div>
                        <div className="text-[11px] font-black text-blue-700 mt-0.5">
                          {formatRupiah(grandTotal)} • {nt.items.length} Item
                        </div>
                      </div>
                      <div className="flex items-center space-x-1 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDuplicateNota(nt);
                          }}
                          className="p-1.5 rounded-lg bg-white hover:bg-blue-50 text-slate-600 hover:text-blue-700 border border-slate-200 cursor-pointer"
                          title="Duplikat Nota"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteNota(nt.id);
                          }}
                          className="p-1.5 rounded-lg bg-white hover:bg-rose-50 text-slate-600 hover:text-rose-700 border border-slate-200 cursor-pointer"
                          title="Hapus Nota"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Nota Editor Form */}
            {selectedNota && (
              <div className="bg-white rounded-3xl border border-slate-200 p-5 sm:p-6 shadow-xs space-y-4 text-xs font-bold text-slate-700">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                  <div>
                    <h3 className="text-sm font-black uppercase tracking-tight text-slate-900">
                      Edit Nota Pembelian
                    </h3>
                    <p className="text-[11px] text-slate-500 font-medium">
                      Ubah toko, pembeli, baris barang, harga, status lunas, dan ukuran kertas.
                    </p>
                  </div>
                  <div className="flex items-center space-x-1.5">
                    {(['blue', 'emerald', 'slate', 'rose'] as const).map((clr) => (
                      <button
                        key={clr}
                        type="button"
                        onClick={() => updateNotaField(selectedNota.id, 'accentColor', clr)}
                        className={`w-6 h-6 rounded-full border-2 cursor-pointer ${
                          clr === 'blue'
                            ? 'bg-blue-700'
                            : clr === 'emerald'
                            ? 'bg-emerald-700'
                            : clr === 'slate'
                            ? 'bg-slate-800'
                            : 'bg-rose-700'
                        } ${selectedNota.accentColor === clr ? 'ring-2 ring-offset-2 ring-slate-900' : 'border-white'}`}
                        title={`Tema Warna Nota (${clr})`}
                      />
                    ))}
                  </div>
                </div>

                {/* Toko Info */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block uppercase tracking-wider text-[10px] text-slate-500 mb-1">
                      Nama Toko / Penyedia
                    </label>
                    <input
                      type="text"
                      value={selectedNota.storeName}
                      onChange={(e) => updateNotaField(selectedNota.id, 'storeName', e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-extrabold text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block uppercase tracking-wider text-[10px] text-slate-500 mb-1">
                      Telepon / WA Toko
                    </label>
                    <input
                      type="text"
                      value={selectedNota.storePhone}
                      onChange={(e) => updateNotaField(selectedNota.id, 'storePhone', e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-900"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block uppercase tracking-wider text-[10px] text-slate-500 mb-1">
                      Keterangan Usaha / Tagline
                    </label>
                    <input
                      type="text"
                      value={selectedNota.storeTagline}
                      onChange={(e) => updateNotaField(selectedNota.id, 'storeTagline', e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block uppercase tracking-wider text-[10px] text-slate-500 mb-1">
                      Alamat Toko
                    </label>
                    <input
                      type="text"
                      value={selectedNota.storeAddress}
                      onChange={(e) => updateNotaField(selectedNota.id, 'storeAddress', e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-900"
                    />
                  </div>
                </div>

                {/* Nomor, Tanggal, Status, Kertas */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div>
                    <label className="block uppercase tracking-wider text-[10px] text-slate-500 mb-1">
                      No. Nota
                    </label>
                    <input
                      type="text"
                      value={selectedNota.notaNumber}
                      onChange={(e) => updateNotaField(selectedNota.id, 'notaNumber', e.target.value)}
                      className="w-full px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-bold text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block uppercase tracking-wider text-[10px] text-slate-500 mb-1">
                      Tanggal Nota
                    </label>
                    <input
                      type="date"
                      value={selectedNota.notaDate}
                      onChange={(e) => updateNotaField(selectedNota.id, 'notaDate', e.target.value)}
                      className="w-full px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block uppercase tracking-wider text-[10px] text-slate-500 mb-1">
                      Status Bayar
                    </label>
                    <select
                      value={selectedNota.paymentStatus}
                      onChange={(e) =>
                        updateNotaField(
                          selectedNota.id,
                          'paymentStatus',
                          e.target.value as NotaDocument['paymentStatus']
                        )
                      }
                      className="w-full px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-900 cursor-pointer"
                    >
                      <option value="LUNAS">LUNAS</option>
                      <option value="TUNAI">TUNAI</option>
                      <option value="BELUM LUNAS">BELUM LUNAS</option>
                    </select>
                  </div>
                  <div>
                    <label className="block uppercase tracking-wider text-[10px] text-slate-500 mb-1">
                      Ukuran Cetak
                    </label>
                    <select
                      value={selectedNota.paperSize}
                      onChange={(e) =>
                        updateNotaField(
                          selectedNota.id,
                          'paperSize',
                          e.target.value as NotaDocument['paperSize']
                        )
                      }
                      className="w-full px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-900 cursor-pointer"
                    >
                      <option value="A5">A5 (Nota Toko)</option>
                      <option value="F4">F4 Portrait</option>
                      <option value="A4">A4 Portrait</option>
                    </select>
                  </div>
                </div>

                {/* Pembeli */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block uppercase tracking-wider text-[10px] text-slate-500 mb-1">
                      Kepada Yth / Pembeli
                    </label>
                    <input
                      type="text"
                      value={selectedNota.buyerName}
                      onChange={(e) => updateNotaField(selectedNota.id, 'buyerName', e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block uppercase tracking-wider text-[10px] text-slate-500 mb-1">
                      Alamat Pembeli
                    </label>
                    <input
                      type="text"
                      value={selectedNota.buyerAddress}
                      onChange={(e) => updateNotaField(selectedNota.id, 'buyerAddress', e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-900"
                    />
                  </div>
                </div>

                {/* Line Items Table */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="uppercase tracking-wider text-[10px] text-slate-500">
                      Daftar Barang / Jasa ({selectedNota.items.length} Baris)
                    </label>
                    <button
                      type="button"
                      onClick={() => addNotaItemRow(selectedNota.id)}
                      className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black flex items-center space-x-1 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Tambah Baris</span>
                    </button>
                  </div>

                  <div className="space-y-2 max-h-[260px] overflow-y-auto pr-1">
                    {selectedNota.items.map((item, idx) => (
                      <div
                        key={item.id}
                        className="p-2.5 bg-slate-50 border border-slate-200 rounded-2xl grid grid-cols-12 gap-2 items-center"
                      >
                        <div className="col-span-12 sm:col-span-5">
                          <input
                            type="text"
                            placeholder={`Nama Barang #${idx + 1}`}
                            value={item.itemName}
                            onChange={(e) =>
                              updateNotaItem(selectedNota.id, item.id, 'itemName', e.target.value)
                            }
                            className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-bold text-slate-900"
                          />
                        </div>
                        <div className="col-span-3 sm:col-span-2">
                          <input
                            type="number"
                            min={1}
                            placeholder="Qty"
                            value={item.qty}
                            onChange={(e) =>
                              updateNotaItem(selectedNota.id, item.id, 'qty', Number(e.target.value) || 0)
                            }
                            className="w-full px-2 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-mono font-bold text-slate-900 text-center"
                          />
                        </div>
                        <div className="col-span-3 sm:col-span-2">
                          <input
                            type="text"
                            placeholder="Satuan"
                            value={item.unit}
                            onChange={(e) =>
                              updateNotaItem(selectedNota.id, item.id, 'unit', e.target.value)
                            }
                            className="w-full px-2 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-bold text-slate-900 text-center"
                          />
                        </div>
                        <div className="col-span-4 sm:col-span-2">
                          <input
                            type="number"
                            min={0}
                            placeholder="Harga"
                            value={item.unitPrice}
                            onChange={(e) =>
                              updateNotaItem(
                                selectedNota.id,
                                item.id,
                                'unitPrice',
                                Number(e.target.value) || 0
                              )
                            }
                            className="w-full px-2 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-mono font-bold text-slate-900 text-right"
                          />
                        </div>
                        <div className="col-span-2 sm:col-span-1 flex justify-end">
                          <button
                            type="button"
                            disabled={selectedNota.items.length <= 1}
                            onClick={() => removeNotaItemRow(selectedNota.id, item.id)}
                            className="p-1.5 rounded-lg bg-white hover:bg-rose-50 text-rose-600 border border-slate-200 disabled:opacity-40 cursor-pointer"
                            title="Hapus Baris"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Diskon, Penandatangan, Catatan */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block uppercase tracking-wider text-[10px] text-slate-500 mb-1">
                      Diskon / Potongan (Rp)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={selectedNota.discount}
                      onChange={(e) =>
                        updateNotaField(selectedNota.id, 'discount', Number(e.target.value) || 0)
                      }
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-bold text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block uppercase tracking-wider text-[10px] text-slate-500 mb-1">
                      Nama Penerima / Pembeli
                    </label>
                    <input
                      type="text"
                      value={selectedNota.receiverName}
                      onChange={(e) => updateNotaField(selectedNota.id, 'receiverName', e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block uppercase tracking-wider text-[10px] text-slate-500 mb-1">
                      Nama Kasir / Toko
                    </label>
                    <input
                      type="text"
                      value={selectedNota.sellerName}
                      onChange={(e) => updateNotaField(selectedNota.id, 'sellerName', e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-900"
                    />
                  </div>
                </div>

                <div>
                  <label className="block uppercase tracking-wider text-[10px] text-slate-500 mb-1">
                    Catatan Nota
                  </label>
                  <input
                    type="text"
                    value={selectedNota.notes}
                    onChange={(e) => updateNotaField(selectedNota.id, 'notes', e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-900"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Right: Live Nota Preview */}
          <div className="xl:col-span-6 sticky top-6">
            {selectedNota && (
              <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="bg-slate-900 text-white p-4 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-[10px] font-black uppercase tracking-widest text-emerald-400">
                      Pratinjau Nota Kontan ({selectedNota.paperSize})
                    </div>
                    <div className="text-sm font-black">{selectedNota.storeName}</div>
                  </div>
                  <div className="flex items-center space-x-2">
                    <button
                      type="button"
                      onClick={() => handleDownloadNotaPdf(selectedNota)}
                      className="px-3 py-2 rounded-xl bg-slate-700 hover:bg-slate-600 text-white text-xs font-black flex items-center space-x-1 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>PDF</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handlePrintNota(selectedNota)}
                      className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black flex items-center space-x-1 cursor-pointer shadow-md"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>Cetak Nota</span>
                    </button>
                  </div>
                </div>

                <div className="p-4 sm:p-6 bg-slate-100 overflow-x-auto">
                  {(() => {
                    const theme = NOTA_THEME_STYLES[selectedNota.accentColor || 'blue'];
                    const { subtotal, discount, grandTotal } = computeNotaTotals(selectedNota);
                    return (
                      <div className={`bg-white border-2 ${theme.border} p-4 sm:p-5 shadow-md text-slate-900 min-w-[460px]`}>
                        {/* Store & Buyer Header */}
                        <div className={`flex justify-between items-start gap-3 pb-3 mb-3 border-b-2 ${theme.border}`}>
                          <div className="flex-1">
                            <h4
                              className="text-base font-black uppercase tracking-tight"
                              style={{ color: theme.headerHex }}
                            >
                              {selectedNota.storeName}
                            </h4>
                            {selectedNota.storeTagline && (
                              <p className="text-[10px] font-semibold text-slate-600 mt-0.5">
                                {selectedNota.storeTagline}
                              </p>
                            )}
                            <p className="text-[10px] text-slate-500 mt-0.5">
                              {selectedNota.storeAddress}
                              {selectedNota.storePhone ? ` • Telp: ${selectedNota.storePhone}` : ''}
                            </p>
                          </div>

                          <div
                            className="w-52 p-2 border border-slate-300 text-[10px] space-y-0.5 shrink-0"
                            style={{ backgroundColor: theme.softBg }}
                          >
                            <div
                              className="font-black text-[11px] text-center pb-1 mb-1 border-b border-slate-300"
                              style={{ color: theme.headerHex }}
                            >
                              NOTA KONTAN / PEMBELIAN
                            </div>
                            <div>
                              <strong>No. Nota:</strong> {selectedNota.notaNumber}
                            </div>
                            <div>
                              <strong>Tanggal :</strong> {formatDateIndonesian(selectedNota.notaDate)}
                            </div>
                            <div>
                              <strong>Kepada  :</strong> {selectedNota.buyerName}
                            </div>
                            {selectedNota.buyerAddress && (
                              <div className="text-[9.5px] text-slate-500">{selectedNota.buyerAddress}</div>
                            )}
                          </div>
                        </div>

                        {/* Items Table */}
                        <table className="w-full border-collapse text-[10.5px]">
                          <thead>
                            <tr style={{ backgroundColor: theme.headerHex }} className="text-white uppercase text-[9.5px]">
                              <th className="p-1.5 border border-slate-600 w-8 text-center">No</th>
                              <th className="p-1.5 border border-slate-600 w-20 text-center">Banyaknya</th>
                              <th className="p-1.5 border border-slate-600 text-left">Nama Barang / Uraian</th>
                              <th className="p-1.5 border border-slate-600 w-24 text-right">Harga (Rp)</th>
                              <th className="p-1.5 border border-slate-600 w-24 text-right">Jumlah (Rp)</th>
                            </tr>
                          </thead>
                          <tbody>
                            {selectedNota.items.map((it, idx) => (
                              <tr key={it.id}>
                                <td className="p-1.5 border border-slate-300 text-center">{idx + 1}</td>
                                <td className="p-1.5 border border-slate-300 text-center">
                                  {it.qty} {it.unit}
                                </td>
                                <td className="p-1.5 border border-slate-300 font-semibold">{it.itemName}</td>
                                <td className="p-1.5 border border-slate-300 text-right font-mono">
                                  {formatCurrency(it.unitPrice)}
                                </td>
                                <td className="p-1.5 border border-slate-300 text-right font-mono font-bold">
                                  {formatCurrency((Number(it.qty) || 0) * (Number(it.unitPrice) || 0))}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                          <tfoot>
                            {discount > 0 && (
                              <>
                                <tr>
                                  <td colSpan={4} className="p-1.5 border border-slate-300 text-right font-bold">
                                    Subtotal
                                  </td>
                                  <td className="p-1.5 border border-slate-300 text-right font-mono font-bold">
                                    {formatRupiah(subtotal)}
                                  </td>
                                </tr>
                                <tr>
                                  <td colSpan={4} className="p-1.5 border border-slate-300 text-right font-bold text-rose-700">
                                    Potongan / Diskon
                                  </td>
                                  <td className="p-1.5 border border-slate-300 text-right font-mono font-bold text-rose-700">
                                    -{formatRupiah(discount)}
                                  </td>
                                </tr>
                              </>
                            )}
                            <tr style={{ backgroundColor: theme.softBg, color: theme.headerHex }}>
                              <td colSpan={4} className="p-2 border border-slate-400 text-right font-black text-xs">
                                TOTAL PEMBAYARAN
                              </td>
                              <td className="p-2 border border-slate-400 text-right font-mono font-black text-xs">
                                {formatRupiah(grandTotal)}
                              </td>
                            </tr>
                          </tfoot>
                        </table>

                        {/* Terbilang & Status Stamp */}
                        <div
                          className="mt-2.5 p-2 border border-dashed flex items-center justify-between gap-2 text-[10px]"
                          style={{ backgroundColor: theme.softBg, borderColor: theme.headerHex }}
                        >
                          <div>
                            <strong>Terbilang:</strong> <em>{terbilangRupiah(grandTotal)}</em>
                          </div>
                          <div
                            className={`px-2.5 py-0.5 border-2 font-black uppercase tracking-wider shrink-0 flex items-center space-x-1 ${
                              selectedNota.paymentStatus === 'BELUM LUNAS'
                                ? 'border-rose-700 text-rose-700'
                                : theme.badge
                            }`}
                          >
                            <CheckCircle2 className="w-3 h-3" />
                            <span>{selectedNota.paymentStatus}</span>
                          </div>
                        </div>

                        {selectedNota.notes && (
                          <div className="text-[10px] text-slate-600 mt-2">
                            <strong>Catatan:</strong> {selectedNota.notes}
                          </div>
                        )}

                        {/* Signatures */}
                        <div className="flex justify-between mt-5 px-6 text-[10.5px]">
                          <div className="text-center w-40">
                            <div>Penerima / Pembeli,</div>
                            <div className="h-10" />
                            <div className="font-bold underline">{selectedNota.receiverName}</div>
                          </div>
                          <div className="text-center w-40">
                            <div>Hormat Kami / Toko,</div>
                            <div className="h-10" />
                            <div className="font-bold underline">{selectedNota.sellerName}</div>
                          </div>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
